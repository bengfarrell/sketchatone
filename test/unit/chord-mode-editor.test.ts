import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Picker } from '@spectrum-web-components/picker';
import type { Textfield } from '@spectrum-web-components/textfield';
import { ChordModeEditor } from '../../src/components/chord-mode-editor/chord-mode-editor.js';
import { resolveChordModeEntry, type ChordModeMap } from '../../src/models/chord-mode.js';

const modes: ChordModeMap = {
  major: [{ degree: 1, alteration: 0, quality: 'major', extension: 'none', display: 'I', spelling: 'sharp' }],
  minor: [{ degree: 3, alteration: -1, quality: 'minor', extension: '7', display: 'iii', spelling: 'flat' }],
};

beforeEach(() => {
  vi.stubGlobal('matchMedia', vi.fn(() => Object.assign(new EventTarget(), { matches: false })));
});
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mount(chordModes = modes, protectedModes = ['major']) {
  const editor = new ChordModeEditor();
  editor.chordModes = structuredClone(chordModes);
  editor.protectedModes = protectedModes;
  document.body.append(editor);
  await editor.updateComplete;
  return editor;
}

async function click(editor: ChordModeEditor, selector: string) {
  editor.shadowRoot!.querySelector<HTMLElement>(selector)!.click();
  await editor.updateComplete;
}

async function pick(editor: ChordModeEditor, id: string, value: string) {
  const picker = editor.shadowRoot!.querySelector<Picker>(`#${id}`)!;
  picker.value = value;
  picker.dispatchEvent(new Event('change', { bubbles: true }));
  await editor.updateComplete;
}

async function name(editor: ChordModeEditor, value: string) {
  const field = editor.shadowRoot!.querySelector<Textfield>('#mode-name')!;
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await editor.updateComplete;
}

async function respond(editor: ChordModeEditor, response: 'confirm' | 'cancel') {
  editor.shadowRoot!.querySelector('sp-dialog-wrapper')!.dispatchEvent(new Event(response));
  await editor.updateComplete;
}

describe('harmonic chord lists', () => {
  it('loads the configured mode and preserves metadata when updating or saving a copy', async () => {
    const editor = await mount();
    const update = vi.fn();
    editor.addEventListener('chord-modes-change', update);
    expect(editor.shadowRoot!.querySelector<Picker>('#saved-modes')!.value).toBe('major');
    await click(editor, '.save-list');
    expect(update.mock.calls[0][0].detail.chordModes.major).toEqual(modes.major);
    await name(editor, 'Jazz copy');
    expect(editor.shadowRoot!.querySelector('.save-list')?.textContent?.trim()).toBe('Save as');
    await click(editor, '.save-list');
    expect(editor.chordModes['Jazz copy']).toEqual(modes.major);
    expect(editor.chordModes.major).toEqual(modes.major);
    expect(update.mock.calls[1][0].bubbles).toBe(true);
    expect(update.mock.calls[1][0].composed).toBe(true);
  });

  it('builds valid relative chords and constrains extensions using the shared resolver', async () => {
    const editor = await mount({});
    await name(editor, 'Altered');
    await pick(editor, 'degree', '3');
    await pick(editor, 'alteration', '-1');
    await pick(editor, 'quality', 'minor');
    await pick(editor, 'extension', '7');
    await click(editor, '.add-chord');
    await pick(editor, 'quality', 'half-diminished');
    expect(editor.shadowRoot!.querySelector<Picker>('#extension')!.value).toBe('m7b5');
    expect(editor.shadowRoot!.querySelector('#extension')!.hasAttribute('disabled')).toBe(true);
    await click(editor, '.add-chord');
    await pick(editor, 'quality', 'sus4');
    expect(editor.shadowRoot!.querySelector<Picker>('#extension')!.value).toBe('none');
    await click(editor, '.add-chord');
    await click(editor, '.save-list');
    expect(editor.chordModes.Altered).toHaveLength(3);
    expect(editor.chordModes.Altered[0]).toMatchObject({ degree: 3, alteration: -1, quality: 'minor', extension: '7' });
    expect(editor.chordModes.Altered.every(entry => resolveChordModeEntry(entry))).toBe(true);
  });

  it('reorders and removes entries without mutating saved data until Update', async () => {
    const editor = await mount();
    await pick(editor, 'degree', '5');
    await click(editor, '.add-chord');
    await click(editor, '[label="Move chord 2 up"]');
    expect(editor.chordModes.major).toEqual(modes.major);
    await click(editor, '.save-list');
    expect(editor.chordModes.major.map(entry => entry.degree)).toEqual([5, 1]);
    await click(editor, '[label="Remove chord 1"]');
    await click(editor, '.save-list');
    expect(editor.chordModes.major).toEqual(modes.major);
  });

  it('confirms collisions and deletion while protecting modes in use and the final list', async () => {
    const editor = await mount();
    expect(editor.shadowRoot!.querySelector('[label="Delete harmonic chord list"]')!.hasAttribute('disabled')).toBe(true);
    await name(editor, 'minor');
    await click(editor, '.save-list');
    await respond(editor, 'cancel');
    expect(editor.chordModes.minor).toEqual(modes.minor);
    await click(editor, '.save-list');
    await respond(editor, 'confirm');
    expect(editor.chordModes.minor).toEqual(modes.major);
    await click(editor, '[label="Delete harmonic chord list"]');
    await respond(editor, 'cancel');
    expect(editor.chordModes.minor).toEqual(modes.major);
    await click(editor, '[label="Delete harmonic chord list"]');
    await respond(editor, 'confirm');
    expect(Object.keys(editor.chordModes)).toEqual(['major']);
    await pick(editor, 'saved-modes', 'major');
    expect(editor.shadowRoot!.querySelector('[label="Delete harmonic chord list"]')!.hasAttribute('disabled')).toBe(true);
  });

  it('rechecks deletion protection after the confirmation opens', async () => {
    const editor = await mount();
    await pick(editor, 'saved-modes', 'minor');
    await click(editor, '[label="Delete harmonic chord list"]');
    editor.protectedModes = ['major', 'minor'];
    await editor.updateComplete;
    await respond(editor, 'confirm');
    expect(editor.chordModes.minor).toEqual(modes.minor);
    expect(editor.shadowRoot!.querySelector('[role="alert"]')?.textContent).toContain('now in use');
  });

  it('preserves new drafts across incoming configuration and rejects invalid stored entries', async () => {
    const editor = await mount();
    await click(editor, '[label="New harmonic chord list"]');
    await name(editor, 'Draft');
    await click(editor, '.add-chord');
    editor.chordModes = { ...modes, other: modes.major };
    await editor.updateComplete;
    expect(editor.shadowRoot!.querySelector<Textfield>('#mode-name')!.value).toBe('Draft');
    expect(editor.shadowRoot!.querySelectorAll('li')).toHaveLength(1);
    const invalid = await mount({ broken: [{ degree: 8, alteration: 0, quality: 'major', extension: 'none' }] }, []);
    await click(invalid, '.save-list');
    expect(invalid.shadowRoot!.querySelector('[role="alert"]')?.textContent).toContain('Chord 1 is invalid');
  });
});
