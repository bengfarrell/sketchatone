import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NumberField } from '@spectrum-web-components/number-field';
import { Textfield } from '@spectrum-web-components/textfield';
import { Picker } from '@spectrum-web-components/picker';
import { Switch } from '@spectrum-web-components/switch';
import { render } from 'lit';
import { Tabs } from '@spectrum-web-components/tabs';
import { SketchTabsOverflow } from '../../src/design-system/components/sketch-tabs-overflow.js';
import { fieldValue, fieldChecked, numberValue, viewNavigation } from '../../src/design-system/spectrum-controls.js';

beforeEach(() => {
  vi.stubGlobal('matchMedia', (media: string) => Object.assign(new EventTarget(), { media, matches: false }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('Spectrum control adapters', () => {
  it('uses scrollable text tabs at every size without changing selection behavior', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const select = vi.fn();
    render(viewNavigation('example-tabs', 'Example views', [
      { id: 'first', label: 'First' }, { id: 'second', label: 'Second' },
      { id: 'third', label: 'Third' }, { id: 'fourth', label: 'Fourth' },
    ], 'first', select), host);
    const tabs = host.querySelector<Tabs>('.view-tabs')!;
    await tabs.updateComplete;
    expect(host.querySelector('nav')?.getAttribute('aria-label')).toBe('Example views');
    expect(tabs.parentElement?.localName).toBe('sketch-tabs-overflow');
    const overflow = tabs.parentElement as SketchTabsOverflow;
    await overflow.updateComplete;
    expect(overflow.shadowRoot!.querySelector('sp-action-button')).toBeNull();
    expect(host.querySelector('.view-picker')).toBeNull();
    expect(tabs.enableTabsScroll).toBe(true);
    expect(tabs.selected).toBe('first');
    tabs.dispatchEvent(new Event('change'));
    expect(select).not.toHaveBeenCalled();
    tabs.selected = 'second';
    tabs.dispatchEvent(new Event('change'));
    expect(select).toHaveBeenCalledOnce();
    expect(select).toHaveBeenCalledWith('second');
    host.remove();
  });

  it.each([0, 0.25, -1, 127])('preserves the numeric value %s without normalization', value => {
    expect(numberValue(true, String(value))).toBe(value);
    const field = new NumberField();
    field.value = value;
    field.addEventListener('change', event => expect(fieldValue(event)).toBe(String(value)));
    field.dispatchEvent(new Event('change'));
  });

  it('rounds fractional focus scrolling outward so tab labels are fully visible', async () => {
    const overflow = new SketchTabsOverflow();
    const tabs = new Tabs();
    const tab = document.createElement('sp-tab');
    tabs.append(tab);
    overflow.append(tabs);
    document.body.append(overflow);
    try {
      await tabs.updateComplete;
      await overflow.updateComplete;
      vi.spyOn(tabs, 'getBoundingClientRect').mockReturnValue(new DOMRect(68, 0, 184, 48));
      const bounds = vi.spyOn(tab, 'getBoundingClientRect')
        .mockReturnValue(new DOMRect(100, 0, 152.25, 48));
      const scroll = vi.spyOn(tabs, 'scrollTabs').mockImplementation(() => {});
      tab.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
      expect(scroll).toHaveBeenLastCalledWith(1, 'auto');
      bounds.mockReturnValue(new DOMRect(67.75, 0, 100, 48));
      tab.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
      expect(scroll).toHaveBeenLastCalledWith(-1, 'auto');
    } finally {
      overflow.remove();
    }
  });

  it('represents an optional empty number as NaN and reads it back as empty text', () => {
    const field = new NumberField();
    field.value = Number(numberValue(true, ''));
    expect(Number.isNaN(field.value)).toBe(true);
    field.addEventListener('change', event => expect(fieldValue(event)).toBe(''));
    field.dispatchEvent(new Event('change'));
    expect(numberValue(false, '')).toBe('');
  });

  it('reads native and Spectrum text/picker values through the same handler', () => {
    for (const field of [new Textfield(), new Picker(), document.createElement('input')]) {
      field.value = 'minorScale';
      field.addEventListener('change', event => expect(fieldValue(event)).toBe('minorScale'));
      field.dispatchEvent(new Event('change'));
    }
  });

  it.each([true, false])('preserves the checked state %s', checked => {
    for (const field of [new Switch(), document.createElement('input')]) {
      field.checked = checked;
      field.addEventListener('change', event => expect(fieldChecked(event)).toBe(checked));
      field.dispatchEvent(new Event('change'));
    }
  });

  it('rejects an event that did not originate from a supported control', () => {
    expect(() => fieldValue(new Event('change'))).toThrow(TypeError);
    expect(() => fieldChecked(new Event('change'))).toThrow(TypeError);
  });
});
