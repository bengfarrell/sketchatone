import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Textfield } from '@spectrum-web-components/textfield';
import { DeviceButtonsPanel } from '../../src/components/device-buttons-panel/device-buttons-panel.js';

beforeEach(() => {
  vi.stubGlobal('matchMedia', vi.fn(() => Object.assign(new EventTarget(), { matches: false })));
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mount(spectrum = true) {
  const panel = new DeviceButtonsPanel();
  panel.spectrum = spectrum;
  document.body.append(panel);
  await panel.updateComplete;
  return panel;
}

async function click(panel: DeviceButtonsPanel, selector: string) {
  panel.shadowRoot!.querySelector<HTMLElement>(selector)!.click();
  await panel.updateComplete;
}

describe('compact Spectrum device inputs', () => {
  it('explains empty groups and disables their clear controls', async () => {
    const panel = await mount();
    const root = panel.shadowRoot!;
    expect(root.querySelector('.compact-device-inputs')).not.toBeNull();
    expect(root.querySelectorAll('.input-empty')).toHaveLength(2);
    expect(root.querySelectorAll('.input-row')).toHaveLength(0);
    for (const control of root.querySelectorAll('.input-group-header sp-action-button')) {
      expect(control.hasAttribute('disabled')).toBe(true);
    }
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Detection is off');
    expect(root.querySelector('.detection-help')?.textContent).toContain('on the device');
  });

  it('requests detection changes without pretending the server has acknowledged them', async () => {
    const panel = await mount();
    const toggle = vi.fn();
    panel.addEventListener('toggle-button-detection', toggle);
    await click(panel, '.detection-toggle');
    expect(toggle.mock.calls[0][0].detail).toEqual({ enabled: true });
    expect(panel.detecting).toBe(false);
    panel.detecting = true;
    await panel.updateComplete;
    expect(panel.shadowRoot!.querySelector('[role="status"]')?.textContent).toContain('Listening for inputs');
    expect(panel.shadowRoot!.querySelector('.detection-toggle')?.textContent?.trim()).toBe('Stop');
    await click(panel, '.detection-toggle');
    expect(toggle.mock.calls[1][0].detail).toEqual({ enabled: false });
  });

  it('labels inputs by physical identity and saves names through the original config paths', async () => {
    const panel = await mount();
    panel.buttons = [{ code: 10, name: 'Previous' }, { code: 20, name: 'Next' }];
    panel.keys = [{ key: 'a', name: 'First chord' }];
    await panel.updateComplete;
    const update = vi.fn();
    panel.addEventListener('update-config', update);
    const root = panel.shadowRoot!;
    expect(root.querySelector('sp-field-label[for="device-buttons-0"]')?.textContent).toBe('Button 10');
    expect(root.querySelector('sp-field-label[for="device-keys-0"]')?.textContent).toBe('Key a');
    const button = root.querySelector<Textfield>('#device-buttons-0')!;
    button.value = 'Back';
    button.dispatchEvent(new Event('change', { bubbles: true }));
    expect(update.mock.calls[0][0].detail).toEqual({
      path: 'deviceButtons.buttons', value: [{ code: 10, name: 'Back' }, { code: 20, name: 'Next' }],
    });
    const key = root.querySelector<Textfield>('#device-keys-0')!;
    key.value = '';
    key.dispatchEvent(new Event('change', { bubbles: true }));
    expect(update.mock.calls[1][0].detail).toEqual({
      path: 'deviceButtons.keys', value: [{ key: 'a', name: 'Key A' }],
    });
    button.value = '';
    button.dispatchEvent(new Event('change', { bubbles: true }));
    expect(update.mock.calls[2][0].detail.value[0]).toEqual({ code: 10, name: 'Button 10' });
    expect(panel.buttons[0].name).toBe('Previous');
    expect(panel.keys[0].name).toBe('First chord');
    expect(update.mock.calls[0][0].bubbles).toBe(true);
    expect(update.mock.calls[0][0].composed).toBe(true);
  });

  it('deletes only the selected entry while retaining order and the other input type', async () => {
    const panel = await mount();
    panel.buttons = [{ code: 10, name: 'First' }, { code: 20, name: 'Second' }, { code: 30, name: 'Third' }];
    panel.keys = [{ key: 'a', name: 'First key' }, { key: 'b', name: 'Second key' }];
    await panel.updateComplete;
    const update = vi.fn();
    panel.addEventListener('update-config', update);
    await click(panel, '[label="Delete button 20"]');
    expect(update.mock.calls[0][0].detail).toEqual({
      path: 'deviceButtons.buttons', value: [{ code: 10, name: 'First' }, { code: 30, name: 'Third' }],
    });
    await click(panel, '[label="Delete key a"]');
    expect(update.mock.calls[1][0].detail).toEqual({
      path: 'deviceButtons.keys', value: [{ key: 'b', name: 'Second key' }],
    });
    expect(panel.buttons).toHaveLength(3);
    expect(panel.keys).toHaveLength(2);
  });

  it('confirms clearing each group and does not clear anything on cancellation', async () => {
    const panel = await mount();
    panel.buttons = [{ code: 10, name: 'First' }];
    panel.keys = [{ key: 'a', name: 'First key' }];
    await panel.updateComplete;
    const update = vi.fn();
    panel.addEventListener('update-config', update);
    for (const [label, path] of [
      ['Clear tablet buttons', 'deviceButtons.buttons'], ['Clear keyboard keys', 'deviceButtons.keys'],
    ]) {
      await click(panel, `[label="${label}"]`);
      expect(update).not.toHaveBeenCalled();
      panel.shadowRoot!.querySelector('sp-dialog-wrapper')!.dispatchEvent(new Event('cancel'));
      await panel.updateComplete;
      expect(update).not.toHaveBeenCalled();
      await click(panel, `[label="${label}"]`);
      panel.shadowRoot!.querySelector('sp-dialog-wrapper')!.dispatchEvent(new Event('confirm'));
      await panel.updateComplete;
      expect(update.mock.calls[0][0].detail).toEqual({ path, value: [] });
      update.mockClear();
    }
  });

  it('preserves the original dashboard controls and immediate clear behavior', async () => {
    const panel = await mount(false);
    panel.buttons = [{ code: 10, name: 'First' }];
    await panel.updateComplete;
    expect(panel.shadowRoot!.querySelector('.compact-device-inputs')).toBeNull();
    expect(panel.shadowRoot!.querySelector('.detect-btn')?.localName).toBe('button');
    expect(panel.shadowRoot!.querySelector('input.name-input')?.getAttribute('label')).toBe('Name for button 10');
    const update = vi.fn();
    panel.addEventListener('update-config', update);
    await click(panel, '.footer sketch-button');
    expect(update.mock.calls[0][0].detail).toEqual({ path: 'deviceButtons.buttons', value: [] });
  });
});
