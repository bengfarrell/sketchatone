import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChordProgressionCreator } from '../../src/components/chord-progression-creator/chord-progression-creator.js';
import type { Picker } from '@spectrum-web-components/picker';
import type { Textfield } from '@spectrum-web-components/textfield';

beforeEach(() => {
  vi.stubGlobal('matchMedia', vi.fn(() => Object.assign(new EventTarget(), { matches: false })));
});

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function mount(progressions: Record<string, string[]> = {}, spectrum = true) {
  const creator = new ChordProgressionCreator();
  creator.spectrum = spectrum;
  creator.chordProgressions = progressions;
  document.body.append(creator);
  await creator.updateComplete;
  return creator;
}

async function choose(creator: ChordProgressionCreator, id: string, value: string) {
  const picker = creator.shadowRoot!.querySelector<Picker>(`#${id}`)!;
  picker.value = value;
  picker.dispatchEvent(new Event('change', { bubbles: true }));
  await creator.updateComplete;
  await creator.updateComplete;
}

async function name(creator: ChordProgressionCreator, value: string) {
  const field = creator.shadowRoot!.querySelector<Textfield>('#progression-name')!;
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await creator.updateComplete;
}

async function click(creator: ChordProgressionCreator, selector: string) {
  creator.shadowRoot!.querySelector<HTMLElement>(selector)!.click();
  await creator.updateComplete;
}

async function respond(creator: ChordProgressionCreator, response: 'confirm' | 'cancel') {
  creator.shadowRoot!.querySelector('sp-dialog-wrapper')!.dispatchEvent(new Event(response));
  await creator.updateComplete;
}

describe('minimal Spectrum progression editor', () => {
  it('uses compact pickers with visible default choices and all supported root spellings', async () => {
    const creator = await mount();
    const root = creator.shadowRoot!;
    expect(root.querySelector('.minimal-creator')).not.toBeNull();
    expect(root.querySelectorAll('.option-button')).toHaveLength(0);
    expect(root.querySelector<Picker>('#chord-root')?.value).toBe('C');
    expect(root.querySelector<Picker>('#chord-quality')?.value).toBe('major');
    expect(root.querySelector<Picker>('#chord-extension')?.value).toBe('none');
    const roots = [...root.querySelectorAll('#chord-root sp-menu-item')].map(item => item.getAttribute('value'));
    expect(roots).toHaveLength(17);
    expect(roots).toEqual(expect.arrayContaining(['C#', 'Db', 'Bb', 'F#']));
    for (const invalid of ['Cb', 'Fb', 'B#', 'E#']) expect(roots).not.toContain(invalid);
    expect(root.querySelector('#saved-progressions')?.hasAttribute('disabled')).toBe(true);
    expect(root.querySelector('.save-progression')?.hasAttribute('disabled')).toBe(true);
    await name(creator, 'Example');
    expect(root.querySelector('.save-progression')?.hasAttribute('disabled')).toBe(true);
    await click(creator, '.add-chord');
    expect(root.querySelector('.save-progression')?.hasAttribute('disabled')).toBe(false);
  });

  it('builds chords, clears incompatible extensions and saves through the existing event', async () => {
    const creator = await mount();
    const changed = vi.fn();
    creator.addEventListener('progressions-change', changed);
    await choose(creator, 'chord-root', 'Db');
    await choose(creator, 'chord-quality', 'm');
    await choose(creator, 'chord-extension', '7');
    expect(creator.shadowRoot!.querySelector('.add-chord')?.getAttribute('aria-label')).toBe('Add Dbm7');
    await click(creator, '.add-chord');
    await choose(creator, 'chord-root', 'G');
    await choose(creator, 'chord-quality', 'sus4');
    expect(creator.shadowRoot!.querySelector<Picker>('#chord-extension')?.value).toBe('none');
    expect(creator.shadowRoot!.querySelector('#chord-extension')?.hasAttribute('disabled')).toBe(true);
    await click(creator, '.add-chord');
    await choose(creator, 'chord-quality', '5');
    await click(creator, '.add-chord');
    await name(creator, ' Mobile ');
    await click(creator, '.save-progression');
    expect(creator.chordProgressions).toEqual({ Mobile: ['Dbm7', 'Gsus4', 'G5'] });
    expect(changed).toHaveBeenCalledOnce();
    expect(changed.mock.calls[0][0].detail).toEqual({ chordProgressions: creator.chordProgressions });
  });

  it('removes the requested occurrence without reordering duplicate chords', async () => {
    const creator = await mount();
    await click(creator, '.add-chord');
    await choose(creator, 'chord-root', 'D');
    await click(creator, '.add-chord');
    await choose(creator, 'chord-root', 'C');
    await click(creator, '.add-chord');
    await click(creator, 'sp-action-button[label="Remove D, chord 2"]');
    expect([...creator.shadowRoot!.querySelectorAll('.chord-chip > span')].map(chip => chip.textContent)).toEqual(['C', 'C']);
    expect(creator.shadowRoot!.querySelector('sp-action-button[label="Remove C, chord 2"]')).not.toBeNull();
  });

  it('loads, renames, confirms overwrites and deletes without losing other progressions', async () => {
    const initial = { Pop: ['C', 'G'], Jazz: ['Dm7', 'G7'] };
    const creator = await mount(initial);
    await choose(creator, 'saved-progressions', 'Pop');
    await name(creator, 'Renamed');
    await click(creator, '.save-progression');
    expect(creator.chordProgressions).toEqual({ Renamed: ['C', 'G'], Jazz: ['Dm7', 'G7'] });
    expect(initial).toEqual({ Pop: ['C', 'G'], Jazz: ['Dm7', 'G7'] });
    await click(creator, 'sp-action-button[label="New progression"]');
    expect(creator.shadowRoot!.querySelectorAll('.chord-chip')).toHaveLength(0);
    expect(creator.shadowRoot!.querySelector('sp-action-button[label="Delete"]')?.hasAttribute('disabled')).toBe(true);
    await name(creator, 'Jazz');
    await click(creator, '.add-chord');
    await click(creator, '.save-progression');
    expect(creator.chordProgressions.Jazz).toEqual(['Dm7', 'G7']);
    await respond(creator, 'cancel');
    expect(creator.chordProgressions.Jazz).toEqual(['Dm7', 'G7']);
    await click(creator, '.save-progression');
    await respond(creator, 'confirm');
    expect(creator.chordProgressions.Jazz).toEqual(['C']);
    await click(creator, 'sp-action-button[label="Delete"]');
    await respond(creator, 'cancel');
    expect(creator.chordProgressions.Jazz).toEqual(['C']);
    await click(creator, 'sp-action-button[label="Delete"]');
    await respond(creator, 'confirm');
    expect(creator.chordProgressions).toEqual({ Renamed: ['C', 'G'] });
  });

  it('confirms clearing the sequence without deleting the saved progression', async () => {
    const creator = await mount({ Pop: ['C', 'G'] });
    await choose(creator, 'saved-progressions', 'Pop');
    await click(creator, '.sequence-header sp-action-button');
    await respond(creator, 'cancel');
    expect(creator.shadowRoot!.querySelectorAll('.chord-chip')).toHaveLength(2);
    await click(creator, '.sequence-header sp-action-button');
    await respond(creator, 'confirm');
    expect(creator.shadowRoot!.querySelectorAll('.chord-chip')).toHaveLength(0);
    expect(creator.chordProgressions.Pop).toEqual(['C', 'G']);
  });

  it('retains the original dashboard chord buttons and native form controls', async () => {
    const creator = await mount({}, false);
    expect(creator.shadowRoot!.querySelector('.minimal-creator')).toBeNull();
    expect(creator.shadowRoot!.querySelectorAll('.option-button')).toHaveLength(23);
    expect(creator.shadowRoot!.querySelector('input.progression-name-input')).not.toBeNull();
    expect(creator.shadowRoot!.querySelector('sp-picker')).toBeNull();
  });
});
