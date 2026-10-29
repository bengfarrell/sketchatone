import { describe, expect, it, vi } from 'vitest';
import { MockStrummerClient } from '../../src/utils/mock-strummer-client.js';
import { validateCompleteConfig } from '../../src/utils/config-validation.js';
import { SketchatoneDashboard } from '../../src/components/sketchatone-dashboard/sketchatone-dashboard.js';
import { resolveChordModeEntry } from '../../src/models/chord-mode.js';

describe('mock complete configuration editing', () => {
  it('populates the dashboard chord mode panel with valid layouts and keypad labels', async () => {
    const url = window.location.href;
    window.history.replaceState(null, '', '?mock=1');
    const dashboard = new SketchatoneDashboard();
    try {
      document.body.append(dashboard);
      await Promise.resolve();
      await dashboard.updateComplete;
      const panel = dashboard.shadowRoot!.querySelector('chord-mode-performance')!;
      expect(panel).not.toBeNull();
      await panel.updateComplete;

      expect(panel.modeName).toBe('major');
      expect(panel.root).toBe('C');
      expect(panel.octave).toBe(4);
      expect(panel.buttons).toEqual(['key:7', 'key:8', 'key:9', 'key:4', 'key:5', 'key:6', 'key:1', 'key:2', 'key:3']);
      expect(panel.allModeNames).toEqual(['major', 'minor', 'jazz']);
      for (const mode of panel.allModeNames) {
        expect(panel.chordModes[mode]).toHaveLength(9);
        expect(panel.chordModes[mode].every(entry => resolveChordModeEntry(entry) !== null)).toBe(true);
        panel.modeName = mode;
        await panel.updateComplete;
        expect(panel.shadowRoot!.querySelectorAll('.cell')).toHaveLength(9);
        expect(panel.shadowRoot!.querySelectorAll('.mode-pill')).toHaveLength(3);
        expect(panel.shadowRoot!.querySelectorAll('.mode-pill.current')).toHaveLength(1);
        expect([...panel.shadowRoot!.querySelectorAll('.cell-key')].map(key => key.textContent))
          .toEqual(['7', '8', '9', '4', '5', '6', '1', '2', '3']);
        expect(panel.shadowRoot!.textContent).not.toContain('No chord mode configured');
        expect(panel.shadowRoot!.textContent).not.toContain('?');
      }
    } finally {
      dashboard.remove();
      window.history.replaceState(null, '', url);
    }
  });

  it('renames in memory, broadcasts the new identity and reports explicit errors', async () => {
    const client = new MockStrummerClient();
    let current: any;
    const result = vi.fn();
    client.onConfig(config => { current = config; });
    client.on('rename-config-result', result);
    client.connect();
    await Promise.resolve();
    const base = structuredClone(current.config);
    client.renameConfig('mock.json', 'renamed');
    expect(current.currentConfigName).toBe('renamed.json');
    expect(current.availableConfigs).toEqual(['renamed.json']);
    expect(current.config).toEqual(base);
    expect(result).toHaveBeenLastCalledWith({ oldName: 'mock.json', newName: 'renamed.json', success: true });
    client.renameConfig('missing.json', 'other');
    expect(result.mock.calls.at(-1)?.[0].success).toBe(false);
    client.cleanup();
  });

  it('provides a valid template, applies full config and acknowledges preview-only persistence', async () => {
    const client = new MockStrummerClient();
    let current: any;
    const result = vi.fn();
    client.onConfig(config => { current = config; });
    client.on('apply-config-result', result);
    client.connect();
    await Promise.resolve();
    expect(validateCompleteConfig(current.config, current.configValidationTemplate)).toEqual([]);
    const base = JSON.parse(JSON.stringify(current.config));
    const config = { ...base, keyboard: { enabled: false } };
    client.applyConfig(config, 'mock.json', base, 'request');
    expect(current.config).toEqual(config);
    expect(result).toHaveBeenLastCalledWith({
      requestId: 'request', success: true, message: 'Mock configuration applied (preview only; not saved to disk).',
    });
    client.applyConfig(config, 'mock.json', base, 'stale');
    expect(result.mock.calls.at(-1)?.[0].success).toBe(false);
    client.cleanup();
  });
});
