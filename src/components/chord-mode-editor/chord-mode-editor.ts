import { LitElement, css, nothing } from 'lit';
import { html } from 'lit/static-html.js';
import { customElement, property, state } from 'lit/decorators.js';
import { confirmationDialog, controlIcon, fieldValue, spectrumFormStyles } from '../../design-system/spectrum-controls.js';
import {
  resolveChordModeEntry, type ChordModeEntry, type ChordModeMap,
  type ChordModeQuality, type ChordModeExtension,
} from '../../models/chord-mode.js';

const qualities: { value: ChordModeQuality; label: string }[] = [
  { value: 'major', label: 'Major' }, { value: 'minor', label: 'Minor' },
  { value: 'diminished', label: 'Diminished' }, { value: 'half-diminished', label: 'Half-diminished' },
  { value: 'augmented', label: 'Augmented' }, { value: 'sus2', label: 'Suspended 2' },
  { value: 'sus4', label: 'Suspended 4' }, { value: 'power', label: 'Power' },
];
const extensions: ChordModeExtension[] = ['none', '6', '7', 'maj7', '9', 'maj9', 'add9', 'm7b5'];

@customElement('chord-mode-editor')
export class ChordModeEditor extends LitElement {
  @property({ type: Boolean, reflect: true }) spectrum = true;
  @property({ type: Object }) chordModes: ChordModeMap = {};
  @property({ type: Array }) protectedModes: string[] = [];

  @state() private selectedKey = '';
  @state() private name = '';
  @state() private entries: ChordModeEntry[] = [];
  @state() private degree = '1';
  @state() private alteration = '0';
  @state() private quality: ChordModeQuality = 'major';
  @state() private extension: ChordModeExtension = 'none';
  @state() private display = '';
  @state() private spelling: NonNullable<ChordModeEntry['spelling']> = 'auto';
  @state() private message = '';
  @state() private confirmation: { message: string; label: string; action: () => void } | null = null;
  private confirmationTrigger: HTMLElement | null = null;
  private initialized = false;

  static styles = [css`
    :host { display: block; min-width: 0; }
    .editor { display: grid; gap: 12px; padding: 4px; min-width: 0; }
    .library { display: grid; grid-template-columns: minmax(0, 1fr) 48px 48px; gap: 8px; align-items: end; }
    .name-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: end; }
    .fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px var(--sketch-form-column-gap, 24px); }
    .field { min-width: 0; }
    sp-field-label { display: block; }
    .hint { margin: 0; font-size: var(--spectrum-body-size-xs); color: var(--spectrum-neutral-subdued-content-color-default); }
    details summary { cursor: pointer; min-height: 48px; display: list-item; align-content: center; }
    details summary:focus-visible { outline: 2px solid var(--spectrum-focus-indicator-color); outline-offset: 2px; }
    .add-chord { justify-self: start; }
    .sequence { border-top: 1px solid var(--spectrum-gray-300); padding-top: 16px; }
    .sequence-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
    .builder > .fields { margin-bottom: 12px; }
    .builder > .hint { margin-bottom: 12px; }
    .builder .add-chord { margin-top: 12px; }
    h3 { margin: 0; font-size: var(--spectrum-heading-size-xs); }
    ol { list-style: none; padding: 0; margin: 12px 0 0; }
    li { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; gap: 8px; align-items: center; padding: 4px 0; border-bottom: 1px solid var(--spectrum-gray-300); }
    li:last-child { border-bottom: 0; }
    .entry-label { min-width: 0; overflow-wrap: anywhere; }
    .entry-label strong, .entry-label span { display: block; }
    .entry-actions { display: flex; }
    .position, .entry-label span { color: var(--spectrum-neutral-subdued-content-color-default); font-size: var(--spectrum-body-size-xs); }
  `, spectrumFormStyles];

  protected willUpdate() {
    if (!this.initialized && Object.keys(this.chordModes).length > 0) {
      const current = this.protectedModes.find(key => Object.prototype.hasOwnProperty.call(this.chordModes, key));
      this.load(current ?? Object.keys(this.chordModes)[0]);
    }
  }

  private load(key: string) {
    this.initialized = true;
    this.selectedKey = key;
    this.name = key;
    this.entries = (this.chordModes[key] ?? []).map(entry => ({ ...entry }));
    this.message = '';
  }

  private get validExtensions() {
    return extensions.filter(extension => resolveChordModeEntry({
      degree: Number(this.degree), alteration: Number(this.alteration), quality: this.quality, extension,
    }));
  }

  private get deletionBlocked() {
    return this.protectedModes.includes(this.selectedKey) || Object.keys(this.chordModes).length <= 1;
  }

  private confirm(message: string, label: string, action: () => void) {
    this.confirmationTrigger = this.shadowRoot?.activeElement instanceof HTMLElement ? this.shadowRoot.activeElement : null;
    this.confirmation = { message, label, action };
  }

  private publish(chordModes: ChordModeMap) {
    this.chordModes = chordModes;
    this.dispatchEvent(new CustomEvent('chord-modes-change', {
      detail: { chordModes }, bubbles: true, composed: true,
    }));
  }

  private save(confirmed = false) {
    const name = this.name.trim();
    this.message = '';
    if (!name || this.entries.length === 0) {
      this.message = 'Enter a list name and add at least one chord.';
      return;
    }
    const invalid = this.entries.findIndex(entry => !resolveChordModeEntry(entry));
    if (invalid >= 0) {
      this.message = `Chord ${invalid + 1} is invalid. Remove or replace it before saving.`;
      return;
    }
    if (!confirmed && name !== this.selectedKey && Object.prototype.hasOwnProperty.call(this.chordModes, name)) {
      this.confirm(`A list named "${name}" already exists. Overwrite it?`, 'Overwrite', () => this.save(true));
      return;
    }
    this.publish({ ...this.chordModes, [name]: this.entries.map(entry => ({ ...entry })) });
    this.load(name);
  }

  private removeList() {
    if (!this.selectedKey || this.deletionBlocked) {
      this.message = 'Keep at least one list and switch away from any list in use before deleting it.';
      return;
    }
    const key = this.selectedKey;
    this.confirm(`Delete harmonic chord list "${key}"?`, 'Delete', () => {
      if (this.protectedModes.includes(key) || Object.keys(this.chordModes).length <= 1) {
        this.message = 'This list is now in use or is the last list. It cannot be deleted.';
        return;
      }
      const updated = { ...this.chordModes };
      delete updated[key];
      this.publish(updated);
      this.load('');
    });
  }

  private move(index: number, direction: number) {
    const next = [...this.entries];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    this.entries = next;
  }

  render() {
    const keys = Object.keys(this.chordModes);
    const saveLabel = this.selectedKey && this.name.trim() === this.selectedKey ? 'Update'
      : this.selectedKey ? 'Save as' : 'Save';
    return html`
      <div class="editor">
        <div class="library">
          <sp-picker id="saved-modes" label="Harmonic chord lists" size="l" .value=${this.selectedKey}
            ?disabled=${keys.length === 0} @change=${(event: Event) => this.load(fieldValue(event))}>
            ${keys.map(key => html`<sp-menu-item value=${key}>${key}</sp-menu-item>`)}
          </sp-picker>
          <sp-action-button quiet size="l" label="New harmonic chord list" title="New list" @click=${() => this.load('')}>
            ${controlIcon(true, 'add')}
          </sp-action-button>
          <sp-action-button quiet size="l" label="Delete harmonic chord list" title="Delete list"
            ?disabled=${!this.selectedKey || this.deletionBlocked} @click=${this.removeList}>
            ${controlIcon(true, 'delete')}
          </sp-action-button>
        </div>
        <div class="name-row">
          <div class="field">
            <sp-field-label for="mode-name">List name</sp-field-label>
            <sp-textfield id="mode-name" size="l" .value=${this.name}
              @input=${(event: Event) => { this.name = fieldValue(event); }}></sp-textfield>
          </div>
          <sp-button class="save-list" size="l" variant="primary" aria-label="${saveLabel} harmonic chord list"
            ?disabled=${!this.name.trim() || this.entries.length === 0} @click=${() => this.save()}>${saveLabel}</sp-button>
        </div>
        ${this.message ? html`<sp-help-text variant="negative" icon role="alert">${this.message}</sp-help-text>` : nothing}
        <details class="builder">
          <summary>Add a chord</summary>
        <p class="hint">Degrees follow the root in Perform.</p>
        <div class="fields">
          <div class="field">
            <sp-field-label for="degree">Degree</sp-field-label>
            <sp-picker id="degree" size="l" label="Degree" .value=${this.degree}
              @change=${(event: Event) => { this.degree = fieldValue(event); }}>
              ${[1, 2, 3, 4, 5, 6, 7].map(degree => html`<sp-menu-item value=${String(degree)}>${degree}</sp-menu-item>`)}
            </sp-picker>
          </div>
          <div class="field">
            <sp-field-label for="alteration">Accidental</sp-field-label>
            <sp-picker id="alteration" size="l" label="Accidental" .value=${this.alteration}
              @change=${(event: Event) => { this.alteration = fieldValue(event); }}>
              ${[['-2', 'Double flat'], ['-1', 'Flat'], ['0', 'Natural'], ['1', 'Sharp'], ['2', 'Double sharp']].map(([value, label]) => html`<sp-menu-item value=${value}>${label}</sp-menu-item>`)}
            </sp-picker>
          </div>
          <div class="field">
            <sp-field-label for="quality">Quality</sp-field-label>
            <sp-picker id="quality" size="l" label="Quality" .value=${this.quality} @change=${(event: Event) => {
              this.quality = fieldValue(event) as ChordModeQuality;
              if (!this.validExtensions.includes(this.extension)) this.extension = this.validExtensions[0];
            }}>
              ${qualities.map(option => html`<sp-menu-item value=${option.value}>${option.label}</sp-menu-item>`)}
            </sp-picker>
          </div>
          <div class="field">
            <sp-field-label for="extension">Extension</sp-field-label>
            <sp-picker id="extension" size="l" label="Extension" .value=${this.extension}
              ?disabled=${this.validExtensions.length === 1} @change=${(event: Event) => { this.extension = fieldValue(event) as ChordModeExtension; }}>
              ${this.validExtensions.map(extension => html`<sp-menu-item value=${extension}>${extension === 'none' ? 'None' : extension}</sp-menu-item>`)}
            </sp-picker>
          </div>
        </div>
        <details>
          <summary>Chord label and spelling</summary>
          <div class="fields">
            <div class="field">
              <sp-field-label for="display">Label (optional)</sp-field-label>
              <sp-textfield id="display" size="l" .value=${this.display}
                @input=${(event: Event) => { this.display = fieldValue(event); }}></sp-textfield>
            </div>
            <div class="field">
              <sp-field-label for="spelling">Note spelling</sp-field-label>
              <sp-picker id="spelling" size="l" label="Note spelling" .value=${this.spelling}
                @change=${(event: Event) => { this.spelling = fieldValue(event) as typeof this.spelling; }}>
                <sp-menu-item value="auto">Auto</sp-menu-item>
                <sp-menu-item value="flat">Flats</sp-menu-item>
                <sp-menu-item value="sharp">Sharps</sp-menu-item>
              </sp-picker>
            </div>
          </div>
        </details>
        <sp-button class="add-chord" size="l" variant="accent" @click=${() => {
          this.entries = [...this.entries, {
            degree: Number(this.degree), alteration: Number(this.alteration), quality: this.quality,
            extension: this.extension, ...(this.display.trim() ? { display: this.display.trim() } : {}),
            spelling: this.spelling,
          }];
        }}>Add chord</sp-button>
        </details>
        <section class="sequence" aria-label="Chord order">
          <div class="sequence-header">
            <h3>Chords (${this.entries.length})</h3>
            ${this.selectedKey && this.deletionBlocked ? html`
              <span class="hint">${this.protectedModes.includes(this.selectedKey) ? 'In use' : 'Last remaining list'}</span>` : nothing}
          </div>
          ${this.entries.length === 0 ? html`<p class="hint">Add chords in the order you want to play them.</p>` : nothing}
          <ol>
            ${this.entries.map((entry, index) => {
              const degree = resolveChordModeEntry({ ...entry, display: undefined })?.display ?? 'Invalid chord';
              return html`
                <li>
                  <span class="position" aria-hidden="true">${index + 1}</span>
                  <div class="entry-label">
                    <strong>${entry.display || degree}</strong>
                    <span>${qualities.find(option => option.value === entry.quality)?.label ?? entry.quality}${entry.extension === 'none' ? '' : ` ${entry.extension}`}</span>
                  </div>
                  <div class="entry-actions">
                    <sp-action-button quiet size="l" label="Move chord ${index + 1} up" ?disabled=${index === 0}
                      @click=${() => this.move(index, -1)}><sp-icon-chevron-up slot="icon" aria-hidden="true"></sp-icon-chevron-up></sp-action-button>
                    <sp-action-button quiet size="l" label="Move chord ${index + 1} down" ?disabled=${index === this.entries.length - 1}
                      @click=${() => this.move(index, 1)}><sp-icon-chevron-down slot="icon" aria-hidden="true"></sp-icon-chevron-down></sp-action-button>
                    <sp-action-button quiet size="l" label="Remove chord ${index + 1}"
                      @click=${() => { this.entries = this.entries.filter((_, position) => position !== index); }}>
                      ${controlIcon(true, 'close')}
                    </sp-action-button>
                  </div>
                </li>
              `;
            })}
          </ol>
        </section>
      </div>
      ${confirmationDialog(Boolean(this.confirmation), 'Confirm harmonic chord list change',
        this.confirmation?.message ?? '', this.confirmation?.label ?? 'Confirm',
        () => { const action = this.confirmation?.action; this.confirmation = null; action?.(); },
        () => { this.confirmation = null; }, this.confirmationTrigger)}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chord-mode-editor': ChordModeEditor;
  }
}
