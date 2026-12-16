import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PerformanceChordView, type PerformanceGroupActionChange } from '../../src/components/performance-chord-view/performance-chord-view.js';
import type { ActionRulesConfigData } from '../../src/models/action-rules.js';
import type { ChordModeMap } from '../../src/models/chord-mode.js';
import type { ActionButton } from '@spectrum-web-components/action-button';
import type { Tab, Tabs } from '@spectrum-web-components/tabs';
import type { ActionMenu } from '@spectrum-web-components/action-menu';
import type { Picker } from '@spectrum-web-components/picker';
import type { NumberField } from '@spectrum-web-components/number-field';
import defaultConfig from '../../public/configs/default.json';
import { MidiStrummerConfig } from '../../src/models/midi-strummer-config.js';
import { resolveChordModeEntry } from '../../src/models/chord-mode.js';

const chordModes: ChordModeMap = {
  major: [
    { degree: 1, alteration: 0, quality: 'major', extension: 'none', display: 'I' },
    { degree: 2, alteration: 0, quality: 'minor', extension: 'none', display: 'ii' },
    { degree: 7, alteration: -1, quality: 'major', extension: '7', display: 'bVII7' },
  ],
};

function rules(): ActionRulesConfigData {
  return {
    rules: [{ id: 'individual', button: 'button:primary', action: 'toggle-repeater', trigger: 'hold' }],
    groups: [
      { id: 'fixed', name: 'Fixed keys', buttons: ['key:a', 'key:z'] },
      { id: 'relative', name: 'Relative keys', buttons: ['key:9', 'key:1', 'code:70', 'key:2', 'key:0'] },
    ],
    groupRules: [
      { id: 'relative-rule', name: 'Relative rule', groupId: 'relative', trigger: 'press',
        action: { type: 'chord-mode' } },
      { id: 'fixed-rule', name: 'Fixed rule', groupId: 'fixed', trigger: 'hold',
        action: { type: 'chord-progression', progression: 'pop', octave: 3 } },
    ],
    startupRules: [{ id: 'startup', name: 'Starting chord', action: ['set-strum-chord', 'C'] }],
  };
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', vi.fn(() => Object.assign(new EventTarget(), { matches: false })));
});

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mount() {
  const view = new PerformanceChordView();
  view.actionRules = rules();
  view.chordModes = chordModes;
  view.chordProgressions = { pop: ['Am', 'F'], jazz: ['Dm7', 'G7', 'Cmaj7'] };
  view.connected = true;
  document.body.append(view);
  await view.updateComplete;
  return view;
}

function select(view: PerformanceChordView, label: string, value: string) {
  const element = view.shadowRoot!.querySelector<Picker>(`sp-picker[aria-label="${label}"]`)!;
  element.value = value;
  element.dispatchEvent(new Event('change'));
}

function toggle(view: PerformanceChordView) {
  const tabs = view.shadowRoot!.querySelector<Tabs>('.mode-tabs')!;
  tabs.querySelector<Tab>(`sp-tab[value="${tabs.selected === 'harmonics' ? 'progressions' : 'harmonics'}"]`)!.click();
}

function applyAction(view: PerformanceChordView, detail: PerformanceGroupActionChange) {
  view.actionRules = {
    ...view.actionRules!,
    groupRules: view.actionRules!.groupRules.map(rule => rule.id === detail.ruleId ? { ...rule, action: detail.action } : rule),
  };
}

function chords(view: PerformanceChordView) {
  return [...view.shadowRoot!.querySelectorAll('.cell-chord')].map(cell => cell.textContent);
}

describe('independent performance chord view', () => {
  it.each([
    ['major', ['Em', 'G', 'Bdim', 'F', 'C', 'Bb', 'Am', 'Dm', 'D7']],
    ['minor', ['Eb', 'Gm', 'Bb', 'Fm', 'Cm', 'G', 'Ab', 'Ddim', 'F']],
    ['jazz', ['Em7', 'G7', 'Bm7', 'Fmaj7', 'Cmaj7', 'Bbmaj7', 'Am7', 'Dm7', 'D7']],
    ['blues', ['G9', 'G7', 'Bb', 'F7', 'C7', 'C9', 'Cm', 'F9', 'Fm']],
    ['power', ['Ab5', 'Bb5', 'B5', 'Eb5', 'F5', 'G5', 'C5', 'Db5', 'D5']],
  ] as const)('renders all nine bundled default %s chords without unassigned slots', async (mode, expected) => {
    const view = await mount();
    const config = MidiStrummerConfig.fromDict(defaultConfig);
    view.chordModes = config.strummer.chordModes!;
    view.modeName = mode;
    view.actionRules = {
      ...rules(),
      groups: [{
        id: 'relative', name: 'Default keys',
        buttons: Array.from({ length: 9 }, (_, index) => `key:${index + 1}` as const),
      }],
    };
    await view.updateComplete;
    const entries = view.chordModes[view.modeName];
    expect(entries).toHaveLength(9);
    expect(entries.every(entry => resolveChordModeEntry(entry) !== null)).toBe(true);
    expect(chords(view)).toEqual(expected.map(chord => `${chord} (oct 4)`));
    expect([...view.shadowRoot!.querySelectorAll('.cell-degree')].map(cell => cell.textContent))
      .toEqual(entries.map(entry => entry.display));
    expect(view.shadowRoot!.querySelector('.cell.unassigned')).toBeNull();
  });

  it('keeps root and progression controls outside the full-width mapping panel', async () => {
    const view = await mount();
    for (const action of [
      { type: 'chord-mode' },
      { type: 'chord-progression', progression: 'pop' },
    ] as const) {
      applyAction(view, { ruleId: 'relative-rule', action });
      await view.updateComplete;
      const root = view.shadowRoot!;
      const panel = root.querySelector('.mapping-panel')!;
      const grid = root.querySelector('.grid')!;
      const context = root.querySelector('.context')!;
      expect(grid.parentElement).toBe(panel);
      expect(context.parentNode).toBe(root);
      expect(panel.nextElementSibling).toBe(context);
      expect([...grid.querySelectorAll('.cell')].every(cell => cell.parentElement?.parentElement === grid)).toBe(true);
    }
  });

  it('keeps the scrollable mode tabs authoritative and disables unavailable modes', async () => {
    const view = await mount();
    const tabs = view.shadowRoot!.querySelector<Tabs>('.mode-tabs')!;
    const progression = tabs.querySelector<Tab>('sp-tab[value="progressions"]')!;
    expect(view.shadowRoot!.querySelector('.mode-picker')).toBeNull();
    expect(tabs.enableTabsScroll).toBe(true);
    const changes: PerformanceGroupActionChange[] = [];
    view.addEventListener('group-action-change', event => {
      changes.push((event as CustomEvent<PerformanceGroupActionChange>).detail);
    });
    expect(tabs.selected).toBe('harmonics');
    progression.click();
    await Promise.resolve();
    expect(tabs.selected).toBe('harmonics');
    expect(changes).toEqual([{ ruleId: 'relative-rule', action: { type: 'chord-progression', progression: 'pop' } }]);
    applyAction(view, changes[0]);
    await view.updateComplete;
    expect(tabs.selected).toBe('progressions');
    view.connected = false;
    await view.updateComplete;
    expect(progression.disabled).toBe(true);
    tabs.querySelector<Tab>('sp-tab[value="harmonics"]')!.click();
    await Promise.resolve();
    expect(changes).toHaveLength(1);
    expect(tabs.selected).toBe('progressions');

    applyAction(view, { ruleId: 'relative-rule', action: { type: 'chord-mode' } });
    view.chordProgressions = {};
    await view.updateComplete;
    expect(progression.disabled).toBe(true);
  });

  it('requests chord mode changes while waiting for the backend to confirm the selection', async () => {
    const view = await mount();
    view.chordModes = { ...chordModes, minor: chordModes.major, jazz: chordModes.major };
    await view.updateComplete;
    const changes = vi.fn();
    view.addEventListener('performance-control-change', changes);
    const buttons = [...view.shadowRoot!.querySelectorAll<ActionButton>('sp-action-button.mode-pill')];
    expect(buttons.map(button => button.textContent)).toEqual(['major', 'minor', 'jazz']);
    expect(buttons.map(button => button.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    expect(buttons.every(button => button.type === 'button' && button.title.includes('Change to'))).toBe(true);
    const modes = view.shadowRoot!.querySelector('.chord-modes')!;
    expect(modes.getAttribute('aria-label')).toBe('Harmonic chord modes');
    expect(modes.previousElementSibling?.querySelector('.root-control')).not.toBeNull();
    expect(buttons.every(button => button.parentElement === modes)).toBe(true);

    const before = chords(view);
    buttons[1].click();
    await view.updateComplete;
    expect(view.modeName).toBe('major');
    expect(chords(view)).toEqual(before);
    expect(buttons.map(button => button.selected)).toEqual([true, false, false]);
    expect(changes.mock.calls[0][0].detail).toEqual({ control: 'mode', value: 'minor' });
    view.modeName = 'minor';
    await view.updateComplete;
    expect(buttons.map(button => button.selected)).toEqual([false, true, false]);
    buttons[1].click();
    expect(changes).toHaveBeenCalledOnce();
  });

  it('does not toggle disconnected Spectrum mapping buttons', async () => {
    const view = await mount();
    view.connected = false;
    await view.updateComplete;
    const changes = vi.fn();
    view.addEventListener('group-action-change', changes);
    const inactive = view.shadowRoot!.querySelector<Tab>('.mode-tabs sp-tab:not([selected])')!;
    inactive.click();
    await inactive.updateComplete;
    expect(inactive.disabled).toBe(true);
    expect(inactive.selected).toBe(false);
    expect(changes).not.toHaveBeenCalled();
  });

  it('omits explanatory copy in both modes while retaining the controls and chord grid', async () => {
    const view = await mount();
    expect(view.shadowRoot!.querySelector('p')).toBeNull();
    expect(view.shadowRoot!.querySelector('.preview-note')).toBeNull();
    expect(view.shadowRoot!.querySelector('[aria-describedby]')).toBeNull();
    expect(view.shadowRoot!.querySelector('[aria-label="Root"]')).not.toBeNull();
    expect(view.shadowRoot!.querySelectorAll('.cell')).toHaveLength(5);
    expect(view.shadowRoot!.querySelector('.mapping-panel')?.nextElementSibling?.classList.contains('context')).toBe(true);
    expect(view.shadowRoot!.querySelector('.grid')?.getAttribute('tabindex')).toBe('0');
    expect(view.shadowRoot!.querySelector('.grid .context, .grid .toolbar')).toBeNull();

    applyAction(view, { ruleId: 'relative-rule', action: { type: 'chord-progression', progression: 'pop' } });
    await view.updateComplete;
    expect(view.shadowRoot!.querySelector('p')).toBeNull();
    expect(view.shadowRoot!.querySelector('[aria-label="Progression"]')).not.toBeNull();
    expect(view.shadowRoot!.querySelectorAll('.cell')).toHaveLength(5);
    expect(view.shadowRoot!.querySelectorAll('.context')).toHaveLength(1);
    expect(view.shadowRoot!.querySelector('.mapping-panel')?.nextElementSibling?.classList.contains('context')).toBe(true);
  });

  it('uses mode buttons on the left of the toolbar and does not reapply the active mode', async () => {
    const view = await mount();
    const toolbar = view.shadowRoot!.querySelector('.toolbar')!;
    const modes = toolbar.querySelector<Tabs>('.mode-tabs')!;
    const changes: PerformanceGroupActionChange[] = [];
    view.addEventListener('group-action-change', event => {
      const detail = (event as CustomEvent<PerformanceGroupActionChange>).detail;
      changes.push(detail);
      applyAction(view, detail);
    });

    expect(toolbar.firstElementChild).toBe(modes);
    expect(toolbar.lastElementChild?.classList.contains('layout-controls')).toBe(true);
    expect(modes.getAttribute('label')).toBe('Chord mode');
    expect([...modes.querySelectorAll('sp-tab')].map(button => button.textContent))
      .toEqual(['Harmonics', 'Progressions']);
    expect(view.shadowRoot!.querySelector('input[type="checkbox"]')).toBeNull();
    modes.querySelector<Tab>(`sp-tab[value="${modes.selected}"]`)!.click();
    expect(changes).toHaveLength(0);

    toggle(view);
    await view.updateComplete;
    expect(changes).toHaveLength(1);
    select(view, 'Progression', 'jazz');
    await view.updateComplete;
    expect(changes).toHaveLength(2);
    modes.querySelector<Tab>(`sp-tab[value="${modes.selected}"]`)!.click();
    expect(changes).toHaveLength(2);
    expect(view.shadowRoot!.querySelector<Picker>('[aria-label="Progression"]')!.value).toBe('jazz');

    toggle(view);
    await view.updateComplete;
    expect(changes[2]).toEqual({ ruleId: 'relative-rule', action: { type: 'chord-mode' } });
    expect(view.shadowRoot!.querySelector('[aria-label="Root"]')).not.toBeNull();
  });

  it('keeps config button order and corner triggers in every layout without changing mappings', async () => {
    const view = await mount();
    const original = structuredClone(view.actionRules);
    const changes = vi.fn();
    view.addEventListener('group-action-change', changes);
    const layoutButtons = [...view.shadowRoot!.querySelectorAll<ActionButton>('.layouts sp-action-button')];
    expect(layoutButtons.map(button => button.label)).toEqual(['List', '2 columns', '3 columns']);
    expect(layoutButtons.every(button => button.textContent?.trim() === '' && button.querySelector('[slot="icon"]'))).toBe(true);

    for (const [index, layout] of layoutButtons.entries()) {
      layout.click();
      await view.updateComplete;
      expect(view.shadowRoot!.querySelector<HTMLElement>('.grid')!.style.getPropertyValue('--chord-columns'))
        .toBe(String(index + 1));
      expect([...view.shadowRoot!.querySelectorAll('.cell-key')].map(key => key.textContent))
        .toEqual(['9', '1', '70', '2', '0']);
      expect(view.shadowRoot!.querySelectorAll('.layouts sp-action-button[aria-pressed="true"]')).toHaveLength(1);
    }

    expect(view.actionRules).toEqual(original);
    expect(changes).not.toHaveBeenCalled();
    expect(view.shadowRoot!.querySelector('dashboard-panel')).toBeNull();
    expect(chords(view)).toEqual([
      'C (oct 4)', 'Dm (oct 4)', 'Bb7 (oct 4)', 'No chord at this position', 'No chord at this position',
    ]);
  });

  it('keeps the mobile icon menu and desktop buttons synchronized without changing mappings', async () => {
    const view = await mount();
    const original = structuredClone(view.actionRules);
    const changes = vi.fn();
    view.addEventListener('group-action-change', changes);
    const dropdown = view.shadowRoot!.querySelector<ActionMenu>('sp-action-menu.layout-select')!;
    const options = [...dropdown.querySelectorAll('sp-menu-item')];
    expect(dropdown.label).toBe('Chord layout');
    expect(dropdown.selects).toBe('single');
    expect(dropdown.hasAttribute('force-popover')).toBe(true);
    expect(options.map(option => option.getAttribute('aria-label'))).toEqual(['List', '2 columns', '3 columns']);
    expect(options.every(option => option.textContent?.trim() === '' && option.querySelector('[slot="icon"]'))).toBe(true);
    expect(dropdown.querySelector('sp-icon-view-column')).not.toBeNull();

    for (const [index, option] of options.entries()) {
      dropdown.value = option.value;
      dropdown.dispatchEvent(new Event('change'));
      await view.updateComplete;
      expect(view.shadowRoot!.querySelector<HTMLElement>('.grid')!.style.getPropertyValue('--chord-columns'))
        .toBe(String(index + 1));
      expect(view.shadowRoot!.querySelector<ActionButton>('.layouts sp-action-button[aria-pressed="true"]')?.label)
        .toBe(option.getAttribute('aria-label'));
    }
    view.shadowRoot!.querySelector<ActionButton>('.layouts sp-action-button')!.click();
    await view.updateComplete;
    expect(dropdown.querySelector('sp-icon-view-list')).not.toBeNull();
    expect(dropdown.value).toBe('1');
    dropdown.open = true;
    window.dispatchEvent(new Event('resize'));
    expect(dropdown.open).toBe(false);
    expect(view.actionRules).toEqual(original);
    expect(changes).not.toHaveBeenCalled();
  });

  it('automatically chooses the first progression, then allows choosing a different one', async () => {
    const view = await mount();
    const original = structuredClone(view.actionRules);
    const changes: PerformanceGroupActionChange[] = [];
    view.addEventListener('group-action-change', event => {
      changes.push((event as CustomEvent<PerformanceGroupActionChange>).detail);
    });

    toggle(view);
    await view.updateComplete;
    expect(changes).toEqual([{
      ruleId: 'relative-rule', action: { type: 'chord-progression', progression: 'pop' },
    }]);
    expect(view.shadowRoot!.querySelector('.mode-tabs sp-tab[selected]')?.textContent).toBe('Harmonics');
    expect(view.actionRules).toEqual(original);

    applyAction(view, changes[0]);
    await view.updateComplete;
    expect(view.shadowRoot!.querySelector('.mode-tabs sp-tab[selected]')?.textContent).toBe('Progressions');
    expect(view.shadowRoot!.querySelector<Picker>('[aria-label="Progression"]')!.value).toBe('pop');
    expect(view.shadowRoot!.querySelectorAll('.context sp-picker[aria-label="Progression"]')).toHaveLength(1);
    expect(view.shadowRoot!.querySelector('.controls select')).toBeNull();
    expect(view.shadowRoot!.querySelector('[aria-label="Root"]')).toBeNull();
    expect(view.shadowRoot!.querySelector('[aria-label="Button group"]')).toBeNull();
    expect(view.shadowRoot!.querySelectorAll('.cell')).toHaveLength(5);

    select(view, 'Progression', 'jazz');
    await view.updateComplete;
    expect(changes[1]).toEqual({
      ruleId: 'relative-rule', action: { type: 'chord-progression', progression: 'jazz' },
    });

    applyAction(view, changes[1]);
    await view.updateComplete;
    expect(view.shadowRoot!.querySelector<Picker>('[aria-label="Progression"]')!.value).toBe('jazz');
  });

  it('skips empty progressions and keeps the same first configured group after reloading fixed mode', async () => {
    const view = await mount();
    view.chordProgressions = { empty: [], ...view.chordProgressions };
    const changes: PerformanceGroupActionChange[] = [];
    view.addEventListener('group-action-change', event => {
      const detail = (event as CustomEvent<PerformanceGroupActionChange>).detail;
      changes.push(detail);
      applyAction(view, detail);
    });
    toggle(view);
    await view.updateComplete;
    expect(changes[0]).toEqual({
      ruleId: 'relative-rule', action: { type: 'chord-progression', progression: 'pop' },
    });
    const reloaded = new PerformanceChordView();
    reloaded.actionRules = structuredClone(view.actionRules);
    reloaded.chordProgressions = view.chordProgressions;
    document.body.append(reloaded);
    await reloaded.updateComplete;
    expect(reloaded.shadowRoot!.querySelectorAll('.cell')).toHaveLength(5);
    expect(reloaded.shadowRoot!.querySelector('.cell-key')?.textContent).toBe('9');
  });

  it('keeps the Spectrum progression selection authoritative until config acknowledges it', async () => {
    const view = await mount();
    applyAction(view, { ruleId: 'relative-rule', action: { type: 'chord-progression', progression: 'pop' } });
    view.chordProgressions = { ...view.chordProgressions, empty: [] };
    await view.updateComplete;
    const picker = view.shadowRoot!.querySelector<Picker>('sp-picker[label="Progression"]')!;
    const before = chords(view);
    const changes: PerformanceGroupActionChange[] = [];
    view.addEventListener('group-action-change', event => {
      changes.push((event as CustomEvent<PerformanceGroupActionChange>).detail);
    });
    expect(picker.querySelector('sp-menu-item[value="empty"]')?.hasAttribute('disabled')).toBe(true);

    select(view, 'Progression', 'jazz');
    await view.updateComplete;
    expect(changes).toEqual([{ ruleId: 'relative-rule', action: { type: 'chord-progression', progression: 'jazz' } }]);
    expect(picker.value).toBe('pop');
    expect(chords(view)).toEqual(before);
    applyAction(view, changes[0]);
    await view.updateComplete;
    expect(picker.value).toBe('jazz');

    select(view, 'Progression', 'empty');
    await view.updateComplete;
    expect(changes).toHaveLength(1);
    expect(picker.value).toBe('jazz');
    view.connected = false;
    await view.updateComplete;
    expect(picker.disabled).toBe(true);
    select(view, 'Progression', 'pop');
    await view.updateComplete;
    expect(changes).toHaveLength(1);
    expect(picker.value).toBe('jazz');
  });

  it('mirrors Python progression wrapping and ignores harmonic root in fixed mode', async () => {
    const view = await mount();
    applyAction(view, { ruleId: 'relative-rule', action: { type: 'chord-progression', progression: 'pop', octave: 3 } });
    await view.updateComplete;
    view.root = 'F#';
    await view.updateComplete;

    expect(chords(view)).toEqual(['Am (oct 3)', 'F (oct 3)', 'Am (oct 3)', 'F (oct 3)', 'Am (oct 3)']);
    view.pitchOffset = -14;
    await view.updateComplete;
    expect(chords(view)).toEqual(['Gm (oct 2)', 'D# (oct 2)', 'Gm (oct 2)', 'D# (oct 2)', 'Gm (oct 2)']);
  });

  it('resolves relative entries from the root, preserving accidentals and octave crossings', async () => {
    const view = await mount();
    view.root = 'B';
    view.pitchOffset = 2;
    await view.updateComplete;
    expect(chords(view).slice(0, 3)).toEqual(['C# (oct 5)', 'D#m (oct 4)', 'B7 (oct 4)']);
    expect(view.shadowRoot!.querySelector<Picker>('.context [aria-label="Root"]')?.value).toBe('C#');
    view.root = 'Db';
    view.pitchOffset = -2;
    await view.updateComplete;
    expect(chords(view)[0]).toBe('B (oct 3)');
  });

  it('requests root changes without changing chords before the backend acknowledges them', async () => {
    const view = await mount();
    const before = chords(view);
    const original = structuredClone(view.actionRules);
    const changes = vi.fn();
    view.addEventListener('performance-control-change', changes);
    const root = view.shadowRoot!.querySelector<Picker>('.context sp-picker[aria-label="Root"]')!;
    expect(root.value).toBe('C');
    expect([...root.querySelectorAll('sp-menu-item')].map(option => option.value)).toEqual(expect.arrayContaining(['C', 'C#', 'Db', 'Bb', 'B']));
    expect(view.shadowRoot!.querySelector('select')).toBeNull();
    expect(view.shadowRoot!.querySelector('.controls select')).toBeNull();
    expect(root.title).toBe('Change the harmonic root');
    expect(root.hasAttribute('aria-describedby')).toBe(false);

    select(view, 'Root', 'Db');
    await view.updateComplete;
    expect(root.value).toBe('C');
    expect(view.root).toBe('C');
    expect(chords(view)).toEqual(before);
    expect(view.actionRules).toEqual(original);
    expect(changes.mock.calls[0][0].detail).toEqual({ control: 'root', value: 'Db' });
    view.root = 'Db';
    await view.updateComplete;
    expect(root.value).toBe('Db');
    expect(chords(view)[0]).toBe('Db (oct 4)');
  });

  it.each(['press', 'release', 'hold'] as const)('clicks assigned chord cells with the configured %s trigger', async trigger => {
    const view = await mount();
    view.actionRules!.groupRules[0].trigger = trigger;
    const requests = vi.fn();
    view.addEventListener('performance-button-trigger', requests);
    const buttons = [...view.shadowRoot!.querySelectorAll<HTMLButtonElement>('button.cell')];
    buttons[0].click();
    expect(requests.mock.calls[0][0].detail).toEqual({ button: 'key:9', trigger });
    expect(buttons[3].disabled).toBe(true);
    buttons[3].click();
    expect(requests).toHaveBeenCalledOnce();
    view.connected = false;
    await view.updateComplete;
    expect(buttons.every(button => button.disabled)).toBe(true);
    buttons[0].click();
    expect(requests).toHaveBeenCalledOnce();
  });

  it('compensates root selection for existing transposition and displays the effective octave', async () => {
    const view = await mount();
    view.root = 'B';
    view.pitchOffset = 2;
    await view.updateComplete;
    const change = vi.fn();
    view.addEventListener('performance-control-change', change);
    expect(view.shadowRoot!.querySelector<NumberField>('sp-number-field')!.value).toBe(5);
    select(view, 'Root', 'Eb');
    await Promise.resolve();
    expect(change.mock.calls[0][0].detail).toEqual({ control: 'root', value: 'Db' });
    expect(view.shadowRoot!.querySelector<Picker>('[aria-label="Root"]')!.value).toBe('C#');
  });

  it('transposes octave in whole octaves, preserves semitone offsets, and limits edits to 0-8', async () => {
    const view = await mount();
    view.pitchOffset = 2;
    await view.updateComplete;
    const change = vi.fn();
    view.addEventListener('performance-control-change', change);
    const root = view.shadowRoot!;
    const field = root.querySelector<NumberField>('sp-number-field')!;
    expect(field.value).toBe(4);
    root.querySelector<HTMLElement>('[label="Raise octave"]')!.click();
    expect(change.mock.calls[0][0].detail).toEqual({ control: 'pitch-offset', value: 14 });
    view.pitchOffset = 14;
    await view.updateComplete;
    expect(field.value).toBe(5);
    root.querySelector<HTMLElement>('[label="Lower octave"]')!.click();
    expect(change.mock.calls[1][0].detail).toEqual({ control: 'pitch-offset', value: 2 });
    for (const value of [0, 8]) {
      field.value = value;
      field.dispatchEvent(new Event('change'));
      await Promise.resolve();
      expect(change.mock.calls.at(-1)![0].detail).toEqual({ control: 'pitch-offset', value: 14 + (value - 5) * 12 });
    }
    for (const value of [-1, 9]) {
      field.value = value;
      expect(field.value).toBe(value < 0 ? 0 : 8);
      field.dispatchEvent(new Event('change'));
      await Promise.resolve();
      expect(change.mock.calls.at(-1)![0].detail).toEqual({
        control: 'pitch-offset', value: 14 + ((value < 0 ? 0 : 8) - 5) * 12,
      });
    }
    const count = change.mock.calls.length;
    for (const value of [NaN, 4.5]) {
      field.value = value;
      field.dispatchEvent(new Event('change'));
      await Promise.resolve();
    }
    expect(change).toHaveBeenCalledTimes(count);
    view.pitchOffset = -48;
    await view.updateComplete;
    expect(root.querySelector('[label="Lower octave"]')?.hasAttribute('disabled')).toBe(true);
    view.pitchOffset = 48;
    await view.updateComplete;
    expect(root.querySelector('[label="Raise octave"]')?.hasAttribute('disabled')).toBe(true);
    view.connected = false;
    await view.updateComplete;
    expect(field.disabled).toBe(true);
    select(view, 'Root', 'G');
    root.querySelector<HTMLElement>('[label="Raise octave"]')!.click();
    expect(change).toHaveBeenCalledTimes(count);
  });

  it('preserves a progression octave override when switching back and forth', async () => {
    const view = await mount();
    view.actionRules = { ...rules(), groupRules: rules().groupRules.filter(rule => rule.id === 'fixed-rule') };
    await view.updateComplete;
    const changes: PerformanceGroupActionChange[] = [];
    view.addEventListener('group-action-change', event => {
      const detail = (event as CustomEvent<PerformanceGroupActionChange>).detail;
      changes.push(detail);
      applyAction(view, detail);
    });

    toggle(view);
    await view.updateComplete;
    expect(changes[0]).toEqual({ ruleId: 'fixed-rule', action: { type: 'chord-mode' } });
    toggle(view);
    await view.updateComplete;
    expect(changes[1]).toEqual({
      ruleId: 'fixed-rule', action: { type: 'chord-progression', progression: 'pop', octave: 3 },
    });
    select(view, 'Progression', 'jazz');
    await view.updateComplete;
    expect(changes[2]).toEqual({
      ruleId: 'fixed-rule', action: { type: 'chord-progression', progression: 'jazz', octave: 3 },
    });
  });

  it('handles empty/missing configurations and disables mapping changes without backend support data', async () => {
    const view = await mount();
    view.chordProgressions = {};
    await view.updateComplete;
    expect(view.shadowRoot!.querySelector<Tab>('.mode-tabs sp-tab[aria-selected="false"]')!.disabled).toBe(true);
    expect(view.shadowRoot!.querySelector<Tab>('.mode-tabs sp-tab[aria-selected="false"]')!.title)
      .toContain('Add a chord progression');
    view.connected = false;
    view.chordProgressions = { pop: ['C'] };
    await view.updateComplete;
    expect([...view.shadowRoot!.querySelectorAll<Tab>('.mode-tabs sp-tab')].every(button => button.disabled)).toBe(true);
    expect(view.shadowRoot!.querySelector<ActionButton>('.layouts sp-action-button')!.disabled).toBe(false);

    view.connected = true;
    applyAction(view, { ruleId: 'relative-rule', action: { type: 'chord-progression', progression: 'missing' } });
    view.chordModes = {};
    await view.updateComplete;
    expect(view.shadowRoot!.querySelector('[role="status"]')?.textContent).toContain('missing or empty');
    expect(view.shadowRoot!.querySelector<Tab>('.mode-tabs sp-tab[aria-selected="false"]')!.disabled).toBe(true);
    expect(view.shadowRoot!.querySelectorAll('.cell.unassigned')).toHaveLength(5);

    view.actionRules = null;
    await view.updateComplete;
    expect(view.shadowRoot!.textContent).toContain('No chord button group configured');
    expect(view.shadowRoot!.querySelector<NumberField>('sp-number-field')!.value).toBe(4);
    const changes = vi.fn();
    view.addEventListener('performance-control-change', changes);
    view.shadowRoot!.querySelector<HTMLElement>('[label="Raise octave"]')!.click();
    expect(changes.mock.calls[0][0].detail).toEqual({ control: 'pitch-offset', value: 12 });
  });

  it('highlights only the matching group and button, including fixed progression actions', async () => {
    const view = await mount();
    view.activeAction = {
      action: 'set-chord-from-mode', params: [1], ruleId: 'relative-rule', timestamp: 1,
    };
    await view.updateComplete;
    expect(view.shadowRoot!.querySelector('.cell.active .cell-key')?.textContent).toBe('1');
    view.activeAction = { ...view.activeAction, ruleId: 'fixed-rule' };
    await view.updateComplete;
    expect(view.shadowRoot!.querySelector('.cell.active')).toBeNull();
    view.pressedButtons = new Set(['code:70']);
    await view.updateComplete;
    expect(view.shadowRoot!.querySelector('.cell.active .cell-key')?.textContent).toBe('70');
    view.pressedButtons = new Set();
    view.actionRules = { ...rules(), groupRules: rules().groupRules.filter(rule => rule.id === 'fixed-rule') };
    view.activeAction = {
      action: 'set-chord-in-progression', params: ['pop', 1], ruleId: 'fixed-rule', timestamp: 2,
    };
    await view.updateComplete;
    expect(view.shadowRoot!.querySelector('.cell.active .cell-key')?.textContent).toBe('z');
    view.connected = false;
    await view.updateComplete;
    expect(view.shadowRoot!.querySelector('.cell.active')).toBeNull();
  });
});
