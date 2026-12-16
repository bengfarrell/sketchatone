import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StrummerWebSocketServer } from '../../src/cli/server.js';

let publicDir: string;

beforeEach(async () => {
  publicDir = await mkdtemp(join(tmpdir(), 'sketchatone-routes-'));
  await writeFile(join(publicDir, 'index.html'), '<html>Sketchatone</html>');
  await writeFile(join(publicDir, 'app.js'), 'export {};');
});

afterEach(async () => {
  await rm(publicDir, { recursive: true, force: true });
});

async function request(url: string) {
  const writeHead = vi.fn();
  const body = await new Promise<string | Buffer>(resolve => {
    Reflect.apply(
      Reflect.get(StrummerWebSocketServer.prototype, 'handleHttpRequest'),
      { publicDir },
      [{ url }, { writeHead, end: resolve }],
    );
  });
  return { writeHead, body: body.toString() };
}

describe('Node HTTP app routes', () => {
  it.each(['/', '/?mock=1', '/index.html', '/perform', '/perform?mock=1', '/strum-settings', '/strum-settings?mock=1', '/system', '/system?mock=1', '/actions', '/actions?mock=1', '/chords', '/chords?mock=1', '/panels', '/panels?mock=1'])(
    'serves the app shell at %s',
    async path => {
      const { writeHead, body } = await request(path);
      expect(writeHead).toHaveBeenCalledWith(200, { 'Content-Type': 'text/html' });
      expect(body).toBe('<html>Sketchatone</html>');
    },
  );

  it('serves static assets with query strings', async () => {
    const { writeHead, body } = await request('/app.js?v=1');
    expect(writeHead).toHaveBeenCalledWith(200, { 'Content-Type': 'application/javascript' });
    expect(body).toBe('export {};');
  });

  it.each(['/missing.js', '/perform/missing.js', '/test', '/test?mock=1', '/test/missing.js', '/strum-settings/missing.js', '/system/missing.js', '/midi', '/midi?mock=1', '/network', '/network?mock=1', '/actions/missing.js', '/chords/missing.js', '/panels/missing.js', '/performance', '/unknown'])(
    'keeps missing resources as 404 responses at %s',
    async path => {
      const { writeHead, body } = await request(path);
      expect(writeHead).toHaveBeenCalledWith(404, { 'Content-Type': 'text/plain' });
      expect(body).toBe('Not Found');
    },
  );
});
