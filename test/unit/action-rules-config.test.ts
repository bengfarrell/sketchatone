/**
 * Unit tests for the private helpers on ActionRulesConfigComponent:
 *   - formatButtonLabel: renders friendly labels for stylus, key:*, code:*.
 *   - getAvailableButtons: merges stylus buttons, known aux codes/keys, and
 *     any codes/keys referenced by existing rules or groups.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { Checkbox } from '@spectrum-web-components/checkbox';
import type { Textfield } from '@spectrum-web-components/textfield';
import type { Picker } from '@spectrum-web-components/picker';
import type { NumberField } from '@spectrum-web-components/number-field';

import { ActionRulesConfigComponent } from '../../src/components/action-rules-config/action-rules-config.js';
import { ActionRulesConfig, type ButtonId } from '../../src/models/action-rules.js';

// Cast helper so tests can reach the private methods without leaking `any` everywhere.
type Helpers = {
  formatButtonLabel: (id: ButtonId) => string;
  getAvailableButtons: () => ButtonId[];
};
const helpers = (c: ActionRulesConfigComponent): Helpers => c as unknown as Helpers;

describe('ActionRulesConfigComponent.formatButtonLabel', () => {
  let component: ActionRulesConfigComponent;

  beforeEach(() => {
    component = new ActionRulesConfigComponent();
  });

  it('returns friendly stylus labels for button:primary and button:secondary', () => {
    expect(helpers(component).formatButtonLabel('button:primary')).toBe('Stylus Primary');
    expect(helpers(component).formatButtonLabel('button:secondary')).toBe('Stylus Secondary');
  });

  it('formats key:<char> as "Key <UPPER>"', () => {
    expect(helpers(component).formatButtonLabel('key:a')).toBe('Key A');
    expect(helpers(component).formatButtonLabel('key:1')).toBe('Key 1');
    expect(helpers(component).formatButtonLabel('key:space')).toBe('Key SPACE');
  });

  it('falls back to the raw id for code:* when no mapping is present', () => {
    expect(helpers(component).formatButtonLabel('code:66049' as ButtonId)).toBe('code:66049');
  });

  it('prefers an explicit buttonLabels mapping over the default formatting', () => {
    component.buttonLabels = { 'key:a': 'Left Pedal', 'code:66049': 'Ring 1' };
    expect(helpers(component).formatButtonLabel('key:a')).toBe('Left Pedal');
    expect(helpers(component).formatButtonLabel('code:66049' as ButtonId)).toBe('Ring 1');
  });
});

describe('ActionRulesConfigComponent.getAvailableButtons', () => {
  let component: ActionRulesConfigComponent;

  beforeEach(() => {
    component = new ActionRulesConfigComponent();
  });

  describe('Spectrum action and group presentation', () => {
    beforeEach(() => {
      vi.stubGlobal('matchMedia', vi.fn(() => Object.assign(new EventTarget(), { matches: false })));
    });

    afterEach(() => {
      document.body.replaceChildren();
      vi.unstubAllGlobals();
    });

    async function mount(config = new ActionRulesConfig(), spectrum = true, mode: 'actions' | 'groups' = 'groups') {
      const component = new ActionRulesConfigComponent();
      component.spectrum = spectrum;
      component.mode = mode;
      component.config = config;
      document.body.append(component);
      await component.updateComplete;
      return component;
    }

    async function select(component: ActionRulesConfigComponent, label: string) {
      const checkbox = [...component.shadowRoot!.querySelectorAll<Checkbox>('sp-checkbox')]
        .find(control => control.textContent?.trim() === label)!;
      checkbox.checked = !checkbox.checked;
      checkbox.dispatchEvent(new Event('change', { bubbles: true }));
      await component.updateComplete;
    }

    async function pick(component: ActionRulesConfigComponent, id: string, value: string) {
      const picker = component.shadowRoot!.querySelector<Picker>(`#${id}`)!;
      picker.value = value;
      picker.dispatchEvent(new Event('change', { bubbles: true }));
      await component.updateComplete;
    }

    async function number(component: ActionRulesConfigComponent, id: string, value: number) {
      const field = component.shadowRoot!.querySelector<NumberField>(`#${id}`)!;
      field.value = value;
      field.dispatchEvent(new Event('change', { bubbles: true }));
      await component.updateComplete;
    }

    async function save(component: ActionRulesConfigComponent) {
      component.shadowRoot!.querySelector<HTMLElement>('.form-actions sp-button[variant="accent"]')!.click();
      await component.updateComplete;
    }

    it('summarizes every action type with readable labels, targets, triggers and activity', async () => {
      const component = await mount(new ActionRulesConfig({
        rules: [{ id: 'button-rule', name: 'Raise octave', button: 'key:a', trigger: 'hold', action: ['transpose', 12] }],
        groups: [{ id: 'chords', name: 'Chord inputs', buttons: ['key:b'] }],
        groupRules: [{ id: 'group-rule', groupId: 'chords', trigger: 'press',
          action: { type: 'chord-progression', progression: 'custom-progression', octave: 0 } }],
        startupRules: [{ id: 'startup-rule', name: 'Initial pitch', action: ['transpose', -12] }],
      }), true, 'actions');
      component.buttonLabels = { 'key:a': 'Footswitch' };
      component.triggeredActions = new Map([['button-rule', Date.now()]]);
      await component.updateComplete;
      const root = component.shadowRoot!;
      const button = root.querySelector('[data-rule-id="button-rule"]')!;
      expect(button.querySelector('.action-title')?.textContent).toBe('Raise octave');
      expect(button.querySelector('.action-description')?.textContent).toBe('Transpose (12)');
      expect(button.querySelector('.action-meta')?.textContent).toContain('Footswitch');
      expect(button.querySelector('.action-meta')?.textContent).toContain('While held');
      expect(button.querySelector('.status-dot.active')).not.toBeNull();
      const group = root.querySelector('[data-rule-id="group-rule"]')!;
      expect(group.querySelector('.action-title')?.textContent).toBe('Chord Progression: custom-progression (Octave 0)');
      expect(group.querySelector('.action-meta')?.textContent).toContain('Chord inputs');
      expect(group.querySelector('.action-meta')?.textContent).toContain('On press');
      expect(root.querySelector('[data-rule-id="startup-rule"] .action-description')?.textContent).toBe('Transpose (-12)');
      expect(root.querySelector('[data-rule-id="startup-rule"] .status-dot.active')).not.toBeNull();
    });

    it('saves button targets, trigger changes and compound scale parameters unchanged', async () => {
      const component = await mount(new ActionRulesConfig(), true, 'actions');
      component.knownKeys = new Set(['a']);
      component.openAddAction();
      await component.updateComplete;
      await pick(component, 'field-6', 'key:a');
      await pick(component, 'field-8', 'hold');
      await pick(component, 'field-7', 'set-strum-scale');
      expect(component.shadowRoot!.querySelector('.action-parameters legend')?.textContent).toBe('Parameters');
      await pick(component, 'param-0', 'G#');
      await pick(component, 'param-1', 'minor');
      await number(component, 'param-2', 5);
      await save(component);
      expect(component.config!.rules).toEqual([
        expect.objectContaining({ button: 'key:a', trigger: 'hold', action: ['set-strum-scale', 'G#:minor', 5] }),
      ]);
    });

    it('preserves group selection, chord mode, optional octave and group trigger semantics', async () => {
      const config = new ActionRulesConfig({ groups: [{ id: 'chords', name: 'Chords', buttons: ['key:a'] }] });
      const component = await mount(config, true, 'actions');
      component.chordProgressions = { custom: ['C', 'G'] };
      component.openAddAction();
      await component.updateComplete;
      await pick(component, 'field-5', 'group');
      await pick(component, 'field-11', 'custom');
      await pick(component, 'field-13', 'press');
      await number(component, 'field-12', 0);
      await save(component);
      expect(config.groupRules[0]).toMatchObject({
        groupId: 'chords', trigger: 'press', action: { type: 'chord-progression', progression: 'custom', octave: 0 },
      });
      const root = component.shadowRoot!;
      root.querySelector<HTMLElement>('.action-summary sp-action-button')!.click();
      await component.updateComplete;
      expect(root.querySelector('#field-5')?.hasAttribute('disabled')).toBe(true);
      await number(component, 'field-12', NaN);
      await save(component);
      expect(config.groupRules[0].action).toEqual({ type: 'chord-progression', progression: 'custom' });
      root.querySelector<HTMLElement>('.action-summary sp-action-button')!.click();
      await component.updateComplete;
      await pick(component, 'field-10', 'chord-mode');
      expect(root.querySelector('#field-11')).toBeNull();
      expect(root.querySelector('#field-12')).toBeNull();
      await save(component);
      expect(config.groupRules[0]).toMatchObject({ groupId: 'chords', trigger: 'press', action: { type: 'chord-mode' } });
    });

    it('saves startup actions without adding an input or trigger', async () => {
      const component = await mount(new ActionRulesConfig(), true, 'actions');
      component.openAddAction();
      await component.updateComplete;
      await pick(component, 'field-5', 'startup');
      await pick(component, 'field-14', 'transpose');
      await number(component, 'param-0', -12);
      expect(component.shadowRoot!.querySelector('#field-6')).toBeNull();
      expect(component.shadowRoot!.querySelector('#field-8')).toBeNull();
      expect(component.shadowRoot!.querySelector('#field-13')).toBeNull();
      await save(component);
      expect(component.config!.startupRules[0]).toMatchObject({ name: 'Unnamed Startup Rule', action: ['transpose', -12] });
      expect(component.config!.rules).toEqual([]);
      expect(component.config!.groupRules).toEqual([]);
    });

    it('keeps unavailable bound inputs editable and does not apply cancelled action edits', async () => {
      const config = new ActionRulesConfig({
        rules: [{ id: 'existing', button: 'button:primary', action: ['transpose', 12], trigger: 'release' }],
      });
      const component = await mount(config, true, 'actions');
      component.hasPrimaryButton = false;
      await component.updateComplete;
      component.shadowRoot!.querySelector<HTMLElement>('.action-summary sp-action-button')!.click();
      await component.updateComplete;
      const root = component.shadowRoot!;
      expect(root.querySelector('#field-6 sp-menu-item[value="button:primary"]')).not.toBeNull();
      expect(root.querySelector('#field-5')?.hasAttribute('disabled')).toBe(true);
      await pick(component, 'field-8', 'press');
      await number(component, 'param-0', 24);
      component.closeForm();
      await component.updateComplete;
      expect(config.rules[0]).toEqual({ id: 'existing', button: 'button:primary', action: ['transpose', 12], trigger: 'release' });
      root.querySelector<HTMLElement>('.action-summary sp-action-button')!.click();
      await component.updateComplete;
      await pick(component, 'field-8', 'hold');
      await save(component);
      expect(config.rules[0]).toMatchObject({ button: 'button:primary', trigger: 'hold', action: ['transpose', 12] });
    });

    it('shows ordered membership, counts, friendly names and physical press feedback', async () => {
      const component = await mount(new ActionRulesConfig({
        groups: [{ id: 'group-one', name: 'Chords', buttons: ['key:b', 'key:a'] }],
      }));
      component.buttonLabels = { 'key:b': 'Next', 'key:a': 'Previous' };
      component.pressedButtons = new Set(['key:a']);
      await component.updateComplete;
      const root = component.shadowRoot!;
      expect(root.querySelector('.group-name')?.textContent).toBe('Chords');
      expect(root.querySelector('.group-summary-heading .group-help')?.textContent).toBe('2 inputs');
      expect([...root.querySelectorAll('.group-member-label')].map(element => element.textContent)).toEqual(['Next', 'Previous']);
      expect([...root.querySelectorAll('.group-position')].map(element => element.textContent)).toEqual(['1', '2']);
      expect(root.querySelector('.group-member.pressed .group-member-label')?.textContent).toBe('Previous');
      expect(root.querySelector('[label="Edit Chords"]')).not.toBeNull();
      expect(root.querySelector('[label="Delete Chords"]')).not.toBeNull();
    });

    it('saves checkbox selections in selection order without changing their identifiers', async () => {
      const component = await mount();
      component.knownKeys = new Set(['a', 'b']);
      component.buttonLabels = { 'key:a': 'Previous', 'key:b': 'Next' };
      component.openAddGroup();
      await component.updateComplete;
      const root = component.shadowRoot!;
      const update = vi.fn();
      component.addEventListener('config-change', update);
      const name = root.querySelector<Textfield>('#group-name')!;
      name.value = 'Performance';
      name.dispatchEvent(new Event('input', { bubbles: true }));
      await select(component, 'Next');
      await select(component, 'Previous');
      await select(component, 'Next');
      await select(component, 'Next');
      expect([...root.querySelectorAll('.group-member-label')].map(element => element.textContent)).toEqual(['Previous', 'Next']);
      root.querySelector<HTMLElement>('.form-actions sp-button[variant="accent"]')!.click();
      await component.updateComplete;
      expect(component.config!.groups).toEqual([
        expect.objectContaining({ name: 'Performance', buttons: ['key:a', 'key:b'] }),
      ]);
      expect(update.mock.calls[0][0].detail.actionRules.groups[0].buttons).toEqual(['key:a', 'key:b']);
      expect(root.querySelector('.group-form')).toBeNull();
    });

    it('keeps existing unavailable inputs editable and discards cancelled edits', async () => {
      const config = new ActionRulesConfig({
        groups: [{ id: 'existing', name: 'Existing', buttons: ['button:primary', 'key:a'] }],
      });
      const component = await mount(config);
      component.hasPrimaryButton = false;
      await component.updateComplete;
      component.shadowRoot!.querySelector<HTMLElement>('[label="Edit Existing"]')!.click();
      await component.updateComplete;
      const primary = [...component.shadowRoot!.querySelectorAll<Checkbox>('sp-checkbox')]
        .find(control => control.textContent?.trim() === 'Stylus Primary')!;
      expect(primary.checked).toBe(true);
      await select(component, 'Stylus Primary');
      component.shadowRoot!.querySelector<HTMLElement>('.form-actions sp-button[variant="secondary"]')!.click();
      await component.updateComplete;
      expect(config.groups[0]).toEqual({ id: 'existing', name: 'Existing', buttons: ['button:primary', 'key:a'] });
      component.shadowRoot!.querySelector<HTMLElement>('[label="Edit Existing"]')!.click();
      await component.updateComplete;
      await select(component, 'Stylus Primary');
      component.shadowRoot!.querySelector<HTMLElement>('.form-actions sp-button[variant="accent"]')!.click();
      await component.updateComplete;
      expect(config.groups[0]).toEqual({ id: 'existing', name: 'Existing', buttons: ['key:a'] });
    });

    it('retains the existing deletion and associated group-action cleanup', async () => {
      const component = await mount(new ActionRulesConfig({
        groups: [{ id: 'one', name: 'First', buttons: ['key:a'] }, { id: 'two', name: 'Second', buttons: ['key:b'] }],
        groupRules: [{ id: 'group-rule', groupId: 'one', action: { type: 'chord-mode' } }],
      }));
      component.shadowRoot!.querySelector<HTMLElement>('[label="Delete First"]')!.click();
      await component.updateComplete;
      expect(component.config!.groups.map(group => group.id)).toEqual(['two']);
      expect(component.config!.groupRules).toEqual([]);
    });

    it('keeps the original dashboard group presentation unchanged', async () => {
      const component = await mount(new ActionRulesConfig({
        groups: [{ id: 'one', name: 'First', buttons: ['key:a'] }],
      }), false);
      expect(component.shadowRoot!.querySelector('.group-item')).not.toBeNull();
      expect(component.shadowRoot!.querySelector('.compact-groups-list')).toBeNull();
      component.openAddGroup();
      await component.updateComplete;
      expect(component.shadowRoot!.querySelector('input[placeholder="e.g., Main Chords"]')).not.toBeNull();
      expect(component.shadowRoot!.querySelectorAll('sp-checkbox')).toHaveLength(0);
    });
  });

  it('includes both stylus buttons by default', () => {
    expect(helpers(component).getAvailableButtons()).toEqual(['button:primary', 'button:secondary']);
  });

  it('omits stylus buttons when the flags say the stylus lacks them', () => {
    component.hasPrimaryButton = false;
    component.hasSecondaryButton = false;
    expect(helpers(component).getAvailableButtons()).toEqual([]);
  });

  it('appends known aux codes sorted numerically after stylus buttons', () => {
    component.knownAuxCodes = new Set([66051, 66049, 66050]);
    expect(helpers(component).getAvailableButtons()).toEqual([
      'button:primary',
      'button:secondary',
      'code:66049',
      'code:66050',
      'code:66051',
    ]);
  });

  it('appends known keys sorted after aux codes', () => {
    component.knownKeys = new Set(['b', 'a', '1']);
    expect(helpers(component).getAvailableButtons()).toEqual([
      'button:primary',
      'button:secondary',
      'key:1',
      'key:a',
      'key:b',
    ]);
  });

  it('merges knownKeys with keys referenced by existing rules and groups', () => {
    component.knownKeys = new Set(['a']);
    component.config = new ActionRulesConfig({
      rules: [
        { id: 'r1', button: 'key:c' as ButtonId, action: 'none' },
        { id: 'r2', button: 'code:66050' as ButtonId, action: 'none' },
      ],
      groups: [
        { id: 'g1', name: 'Group', buttons: ['key:b' as ButtonId, 'code:66049' as ButtonId] },
      ],
    });

    const result = helpers(component).getAvailableButtons();
    expect(result).toEqual([
      'button:primary',
      'button:secondary',
      'code:66049',
      'code:66050',
      'key:a',
      'key:b',
      'key:c',
    ]);
  });

  it('ignores empty key ids referenced in rules', () => {
    component.config = new ActionRulesConfig({
      rules: [{ id: 'r1', button: 'key:' as ButtonId, action: 'none' }],
      groups: [],
    });
    expect(helpers(component).getAvailableButtons()).toEqual(['button:primary', 'button:secondary']);
  });

  it('deduplicates keys shared between knownKeys and rules', () => {
    component.knownKeys = new Set(['a']);
    component.config = new ActionRulesConfig({
      rules: [{ id: 'r1', button: 'key:a' as ButtonId, action: 'none' }],
      groups: [],
    });
    const result = helpers(component).getAvailableButtons();
    expect(result.filter((b) => b === 'key:a')).toHaveLength(1);
  });
});
