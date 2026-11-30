import { afterEach, describe, expect, it, vi } from 'vitest';
import { KeyboardListener } from '../../src/utils/keyboard-listener.js';

const native = vi.hoisted(() => ({
  instances: [] as Array<{
    callback?: (event: { name?: string; state: 'DOWN' | 'UP' }) => void;
    kill: ReturnType<typeof vi.fn>;
  }>,
  start: vi.fn(async () => {}),
}));

vi.mock('@futpib/node-global-key-listener', () => ({
  GlobalKeyboardListener: class {
    callback?: (event: { name?: string; state: 'DOWN' | 'UP' }) => void;
    kill = vi.fn();
    constructor() { native.instances.push(this); }
    async addListener(callback: (event: { name?: string; state: 'DOWN' | 'UP' }) => void) {
      this.callback = callback;
      await native.start();
    }
  },
}));

afterEach(() => {
  native.instances.length = 0;
  native.start.mockReset().mockResolvedValue(undefined);
  vi.restoreAllMocks();
});

function listener(enabled = true) {
  const press = vi.fn(), release = vi.fn();
  return { instance: new KeyboardListener({ enabled, onKeyPress: press, onKeyRelease: release }), press, release };
}

describe('keyboard rescan lifecycle', () => {
  it('restarts once, resets held keys, and ignores callbacks from old listeners', async () => {
    const { instance, press, release } = listener();
    await Promise.all([instance.start(), instance.start()]);
    expect(native.instances).toHaveLength(1);
    const old = native.instances[0];
    old.callback?.({ state: 'DOWN' });
    expect(press).not.toHaveBeenCalled();
    old.callback?.({ name: 'NUMPAD_1', state: 'DOWN' });
    expect(press).toHaveBeenCalledWith('1');
    const reset = vi.fn();
    await instance.rescan(reset);
    expect(old.kill).toHaveBeenCalledOnce();
    expect(reset).toHaveBeenCalledOnce();
    old.callback?.({ name: 'NUMPAD_1', state: 'DOWN' });
    native.instances[1].callback?.({ name: 'NUMPAD_1', state: 'DOWN' });
    expect(press).toHaveBeenCalledTimes(2);
    expect(release).not.toHaveBeenCalled();
    await instance.rescan(reset);
    expect(native.instances[1].kill).toHaveBeenCalledOnce();
    instance.stop();
  });

  it('does not create listeners after a pending import is stopped', async () => {
    const { instance } = listener();
    const pending = instance.start();
    instance.stop();
    expect(await pending).toBe(false);
    expect(native.instances).toHaveLength(0);
    expect(await instance.start()).toBe(true);
    instance.stop();
  });

  it('does not activate stale callbacks after a pending native startup is stopped', async () => {
    let finish!: () => void;
    native.start.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
    const { instance, press } = listener();
    const pending = instance.start();
    await vi.waitFor(() => expect(native.instances).toHaveLength(1));
    instance.stop();
    finish();
    expect(await pending).toBe(false);
    native.instances[0].callback?.({ name: '1', state: 'DOWN' });
    expect(press).not.toHaveBeenCalled();
  });

  it('reports startup failures rather than acknowledging a successful rescan', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    native.start.mockRejectedValue(new Error('Permission denied'));
    const { instance } = listener();
    await expect(instance.rescan(vi.fn())).rejects.toThrow('Permission denied');
    expect(native.instances[0].kill).toHaveBeenCalledOnce();
  });

  it('preserves disabled keyboard input', async () => {
    const { instance } = listener(false);
    const reset = vi.fn();
    expect(await instance.rescan(reset)).toContain('disabled');
    expect(native.instances).toHaveLength(0);
    expect(reset).not.toHaveBeenCalled();
  });
});
