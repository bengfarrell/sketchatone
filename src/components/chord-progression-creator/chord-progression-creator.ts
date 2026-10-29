/**
 * Chord Progression Creator Component
 * 
 * Visual chord selector for creating chord progressions
 */

import { LitElement, css, nothing } from 'lit';

import { html } from 'lit/static-html.js';
import { controlTags, controlIcon, fieldValue, spectrumFormStyles, confirmationDialog } from '../../design-system/spectrum-controls.js';
import { customElement, property, state } from 'lit/decorators.js';
import { formStyles } from '../../design-system/form-styles.js';
import '../../design-system/components/sketch-button.js';
import '../../design-system/components/sketch-icon.js';

// Root notes
const ROOTS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

// Accidentals
const ACCIDENTALS = [
  { label: '♮', value: '' },      // Natural
  { label: '♯', value: '#' },     // Sharp
  { label: '♭', value: 'b' },     // Flat
];

// Chord qualities
const QUALITIES = [
  { label: 'Major', value: '' },
  { label: 'Minor', value: 'm' },
  { label: 'Dim', value: 'dim' },
  { label: 'Aug', value: 'aug' },
  { label: 'Sus2', value: 'sus2' },
  { label: 'Sus4', value: 'sus4' },
  { label: '5', value: '5' },
];

// Extensions
const EXTENSIONS = [
  { label: 'None', value: '' },
  { label: '7', value: '7' },
  { label: 'maj7', value: 'maj7' },
  { label: '9', value: '9' },
  { label: '6', value: '6' },
  { label: 'add9', value: 'add9' },
];

@customElement('chord-progression-creator')
export class ChordProgressionCreator extends LitElement {

  @property({ type: Boolean, reflect: true })
  spectrum = false;

  private get tags() { return controlTags(this.spectrum); }

  @state() private confirmation: { message: string; label: string; action: () => void } | null = null;
  @state() private validationMessage = '';
  private confirmationTrigger: HTMLElement | null = null;

  private requestConfirmation(message: string, label: string, action: () => void) {
    const focused = this.shadowRoot?.activeElement;
    this.confirmationTrigger = focused instanceof HTMLElement ? focused : null;
    this.confirmation = { message, label, action };
  }
  @property({ type: Object })
  chordProgressions: Record<string, string[]> = {};

  @state()
  private progressionName: string = '';

  @state()
  private selectedChords: string[] = [];

  @state()
  private selectedProgressionKey: string | null = null; // null = new progression

  @state()
  private isEditing: boolean = false; // true when editing existing progression

  // Chord builder state
  @state()
  private selectedRoot: string = 'C';

  @state()
  private selectedAccidental: string = '';

  @state()
  private selectedQuality: string = '';

  @state()
  private selectedExtension: string = '';

  @state()
  private dropdownOpen: boolean = false;

  static styles = [formStyles, css`
    :host {
      display: block;
      padding: 16px;
    }

    .creator-container {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .progression-selector {
      background: var(--sketch-color-gray-75);
      border-radius: 8px;
      padding: 16px;
    }

    .selector-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }

    .selector-label {
      font-size: 11px;
      font-weight: 700;
      color: var(--sketch-color-gray-600);
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .name-field {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    /* Combined input group for progression name */
    .progression-input-group {
      display: flex;
      gap: 0;
      align-items: stretch;
      position: relative;
    }

    .progression-name-input {
      flex: 1;
      border-top-right-radius: 0 !important;
      border-bottom-right-radius: 0 !important;
    }

    .dropdown-container {
      position: relative;
      display: flex;
    }

    .dropdown-button {
      min-width: 36px;
      height: 32px;
      border-radius: 0;
      padding: 0 8px;
      background-color: var(--sketch-color-gray-75, #ffffff);
      border: 1px solid var(--sketch-color-gray-400, #b3b3b3);
      border-left: none;
      cursor: pointer;
      transition: background-color 130ms ease-in-out, border-color 130ms ease-in-out;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .dropdown-button:hover {
      background-color: var(--sketch-color-gray-100, #f5f5f5);
      border-color: var(--sketch-color-gray-500, #959595);
    }

    .dropdown-button:active {
      background-color: var(--sketch-color-gray-200, #e0e0e0);
    }

    .dropdown-button svg {
      width: 10px;
      height: 10px;
      fill: var(--sketch-color-gray-700, #6e6e6e);
    }

    .action-buttons {
      display: flex;
      gap: 0;
      margin-left: 8px;
    }

    .action-buttons sketch-button {
      height: 32px;
      border-radius: 0;
    }

    .action-buttons sketch-button:first-child {
      border-top-left-radius: var(--sketch-radius-sm, 4px);
      border-bottom-left-radius: var(--sketch-radius-sm, 4px);
    }

    .action-buttons sketch-button:last-child {
      border-top-right-radius: var(--sketch-radius-sm, 4px);
      border-bottom-right-radius: var(--sketch-radius-sm, 4px);
    }

    /* Dropdown menu */
    .dropdown-menu {
      position: absolute;
      top: calc(100% + 2px);
      left: 0;
      min-width: 250px;
      max-height: 300px;
      overflow-y: auto;
      background: var(--sketch-color-gray-75, #ffffff);
      border: 1px solid var(--sketch-color-gray-400, #b3b3b3);
      border-radius: var(--sketch-radius-sm, 4px);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      z-index: 10;
      margin: 0;
      padding: 4px 0;
    }

    .dropdown-menu-item {
      padding: 8px 12px;
      cursor: pointer;
      list-style: none;
      font-size: var(--sketch-font-size-md, 14px);
      color: var(--sketch-color-gray-800, #4b4b4b);
      transition: background-color 130ms ease-in-out;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .dropdown-menu-item:hover {
      background-color: var(--sketch-color-gray-200, #e0e0e0);
    }

    .dropdown-menu-item.selected {
      background-color: var(--sketch-color-blue-100, #e8f3ff);
      color: var(--sketch-color-blue-900, #0054b6);
      font-weight: 600;
    }

    .dropdown-menu-item .checkmark {
      color: var(--sketch-color-blue-900, #0054b6);
      font-weight: 700;
      margin-left: 8px;
    }

    .chord-builder {
      background: var(--sketch-color-gray-75);
      border-radius: 8px;
      padding: 16px;
    }

    .builder-label {
      font-size: 11px;
      font-weight: 700;
      color: var(--sketch-color-gray-600);
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin-bottom: 12px;
    }

    .builder-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-bottom: 12px;
    }

    .builder-section:last-child {
      margin-bottom: 0;
    }

    .section-label {
      font-size: 10px;
      font-weight: 600;
      color: var(--sketch-color-gray-600);
      text-transform: uppercase;
    }

    .button-group {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .option-button {
      padding: 4px 10px;
      background: var(--sketch-color-gray-200);
      border: 2px solid var(--sketch-color-gray-300);
      border-radius: 6px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
      color: var(--sketch-color-gray-900);
    }

    .option-button:hover {
      background: var(--sketch-color-gray-300);
      border-color: var(--sketch-color-gray-400);
    }

    .option-button.selected {
      background: var(--sketch-color-blue-500);
      border-color: var(--sketch-color-blue-600);
      color: white;
    }

    .option-button:active {
      transform: scale(0.95);
    }

    .option-button:disabled {
      background: var(--sketch-color-gray-100);
      border-color: var(--sketch-color-gray-200);
      color: var(--sketch-color-gray-400);
      cursor: not-allowed;
      opacity: 0.5;
    }

    .option-button:disabled:hover {
      background: var(--sketch-color-gray-100);
      border-color: var(--sketch-color-gray-200);
    }

    .button-divider {
      width: 1px;
      height: 32px;
      background: var(--sketch-color-gray-400);
      margin: 0 8px;
    }

    .progression-preview {
      background: var(--sketch-color-gray-75);
      border-radius: 8px;
      padding: 16px;
      min-height: 80px;
    }

    .preview-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--sketch-color-gray-700);
      margin-bottom: 8px;
    }

    .preview-chords {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }

    .preview-chords.empty {
      justify-content: center;
      align-items: center;
      min-height: 48px;
      color: var(--sketch-color-gray-500);
      font-style: italic;
    }

    .chord-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      background: var(--sketch-color-blue-100);
      border: 1px solid var(--sketch-color-blue-300);
      border-radius: 6px;
      font-weight: 600;
      color: var(--sketch-color-blue-900);
      font-size: 14px;
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .chord-chip:hover {
      background: var(--sketch-color-blue-200);
    }

    .chord-chip sketch-button {
      margin: -4px -6px -4px 0;
    }

    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 12px;
      padding-top: 8px;
      border-top: 1px solid var(--sketch-color-gray-200);
    }

    /* Native select styling to match Spectrum picker */
    .native-select {
      width: 100%;
      box-sizing: border-box;
      height: var(--sketch-control-height-md, 32px);
      padding-inline-start: var(--sketch-spacing-2, 12px);
      padding-inline-end: 28px; /* Space for dropdown arrow */
      font-family: var(--sketch-font-sans, adobe-clean, 'Source Sans Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif);
      font-size: var(--sketch-font-size-md, 14px);
      font-weight: var(--sketch-font-weight-regular, 400);
      line-height: var(--sketch-line-height-md, 1.3);
      border: 1px solid var(--sketch-color-gray-400, #b3b3b3);
      border-radius: var(--sketch-radius-sm, 4px);
      background-color: var(--sketch-color-gray-75, #ffffff);
      color: var(--sketch-color-gray-800, #4b4b4b);
      cursor: pointer;
      appearance: none;
      -webkit-appearance: none;
      -moz-appearance: none;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath fill='%236e6e6e' d='M5 6L0 0h10z'/%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 10px center;
      transition: border-color 130ms ease-in-out, box-shadow 130ms ease-in-out, background-color 130ms ease-in-out;
    }

    .native-select:hover {
      border-color: var(--sketch-color-gray-500, #959595);
      background-color: var(--sketch-color-gray-100, #f5f5f5);
    }

    .native-select:focus {
      outline: none;
      border-color: var(--sketch-color-blue-900, #0054b6);
      box-shadow: 0 0 0 1px var(--sketch-color-blue-900, #0054b6);
    }

    .native-select:focus-visible {
      outline: 2px solid var(--sketch-color-focus, #0054b6);
      outline-offset: 2px;
    }

    :host([spectrum]) {
      padding: 4px;
      box-sizing: border-box;
      min-width: 0;
    }

    .minimal-creator {
      display: flex;
      flex-direction: column;
      gap: var(--spectrum-spacing-200);
      min-width: 0;
    }

    .library-toolbar {
      display: flex;
      align-items: center;
      gap: var(--spectrum-spacing-100);
      min-width: 0;
    }

    .library-toolbar sp-picker {
      flex: 1;
      min-width: 0;
    }

    .library-toolbar sp-action-button {
      flex-shrink: 0;
    }

    .minimal-field {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .builder-fields {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: var(--sketch-form-column-gap, 24px);
      row-gap: var(--spectrum-spacing-100);
      align-items: end;
      padding-block: 4px;
    }

    .builder-fields .add-chord {
      width: 100%;
      min-width: 0;
    }

    .add-chord .chord-name {
      font-family: var(--spectrum-code-font-family-stack);
      font-size: var(--spectrum-body-size-xs);
      overflow-wrap: anywhere;
    }

    .sequence-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--spectrum-spacing-100);
      font-weight: 600;
    }

    .minimal-creator .preview-chords {
      align-items: flex-start;
      gap: var(--spectrum-spacing-100);
    }

    .minimal-creator .chord-chip {
      padding: 0 0 0 var(--spectrum-spacing-100);
      gap: var(--spectrum-spacing-50);
      border: var(--spectrum-border-width-100) solid var(--spectrum-gray-400);
      border-radius: var(--spectrum-corner-radius-100);
      background: var(--spectrum-background-layer-2-color);
      color: var(--spectrum-neutral-content-color-default);
      font-family: var(--spectrum-code-font-family-stack);
      cursor: default;
      transition: none;
    }

    .minimal-creator .chord-chip:hover {
      background: var(--spectrum-background-layer-2-color);
    }

    .sequence-empty {
      margin: 0;
      padding-block: var(--spectrum-spacing-100);
      color: var(--spectrum-neutral-subdued-content-color-default);
    }

    .name-toolbar {
      display: flex;
      align-items: end;
      gap: var(--spectrum-spacing-100);
    }

    .name-toolbar .minimal-field {
      flex: 1;
    }

    .name-toolbar .save-progression {
      flex-shrink: 0;
    }
  `, spectrumFormStyles];

  updated(changedProperties: Map<string, any>) {
    super.updated(changedProperties);

    // Auto-clear extension when selecting power chords or suspended chords
    if (changedProperties.has('selectedQuality')) {
      if (this.selectedQuality === '5' ||
          this.selectedQuality === 'sus2' ||
          this.selectedQuality === 'sus4') {
        this.selectedExtension = '';
      }
    }

    // Auto-clear accidental when changing root if the current accidental becomes invalid
    if (changedProperties.has('selectedRoot')) {
      if (this.selectedAccidental && this.isAccidentalDisabled(this.selectedAccidental)) {
        this.selectedAccidental = '';
      }
    }
  }

  render() {
    if (this.spectrum) return this.renderSpectrum();
    const currentChord = this.getCurrentChord();
    const progressionKeys = Object.keys(this.chordProgressions).sort();

    return html`
      <div class="creator-container">
        ${this.validationMessage ? html`<sp-help-text variant="negative" icon role="alert">${this.validationMessage}</sp-help-text>` : ''}
        <!-- Progression Selector with Combined Input -->
        <div class="progression-selector">
          <div class="progression-input-group">
            <!-- Text input for progression name -->
            ${this.spectrum ? html`<sp-field-label for="progression-name">Progression name</sp-field-label>` : ''}
            <${this.tags.text} type="text" class=${this.spectrum ? 'progression-name-input' : 'sketch-input progression-name-input'}
              label="Progression name" id="progression-name"
              placeholder="Enter progression name..."
              .value=${this.progressionName}
              @input=${(e: Event) => this.progressionName = fieldValue(e)} size=${this.spectrum ? 'xl' : undefined}></${this.tags.text}>

            <!-- Dropdown button -->
            ${this.spectrum ? html`
              <sp-field-label for="saved-progressions">Saved progressions</sp-field-label>
              <sp-picker id="saved-progressions" label="Saved progressions" size="xl" .value=${this.selectedProgressionKey ?? ''}
                @change=${(event: Event) => this.selectFromDropdown(fieldValue(event))}>
                ${progressionKeys.map(key => html`<sp-menu-item value=${key}>${key}</sp-menu-item>`)}
              </sp-picker>
            ` : html`<div class="dropdown-container">
              <${this.tags.action}
                class="dropdown-button"
                @click=${this.toggleDropdown}
                @blur=${() => setTimeout(() => this.closeDropdown(), 200)}
                title="Select existing progression" size=${this.spectrum ? 'xl' : undefined}>
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 6">
                  <path d="M5 6L0 0h10z"/>
                </svg>
              </${this.tags.action}>

              ${this.dropdownOpen ? html`
                <ul class="dropdown-menu">
                  ${progressionKeys.length === 0 ? html`
                    <li class="dropdown-menu-item" style="opacity: 0.6; cursor: default;">
                      No progressions yet
                    </li>
                  ` : progressionKeys.map(
                    (key) => html`
                      <li
                        class="dropdown-menu-item ${key === this.selectedProgressionKey ? 'selected' : ''}"
                        @click=${() => this.selectFromDropdown(key)}>
                        ${key}
                        ${key === this.selectedProgressionKey ? html`<span class="checkmark">✓</span>` : ''}
                      </li>
                    `
                  )}
                </ul>
              ` : ''}
            </div>`}

            <!-- Action buttons (New and Delete) -->
            <div class="action-buttons">
              <${this.tags.button} variant="secondary"
                size=${this.spectrum ? 'xl' : 's'}
                @click=${this.createNew}
                title="Create new progression">
                ${controlIcon(this.spectrum, 'add')}
                New
              </${this.tags.button}>
              <${this.tags.button} variant="secondary"
                size=${this.spectrum ? 'xl' : 's'}
                ?disabled=${!this.isEditing}
                @click=${this.deleteProgression}
                title=${this.isEditing ? `Delete "${this.selectedProgressionKey}"` : 'Select a progression to delete'}>
                ${controlIcon(this.spectrum, 'delete')}
                Delete
              </${this.tags.button}>
            </div>
          </div>
        </div>

        <!-- Progression Preview -->
        <div class="progression-preview">
          <div class="preview-label">Progression (${this.selectedChords.length} chords)</div>
          <div class="preview-chords ${this.selectedChords.length === 0 ? 'empty' : ''}">
            ${this.selectedChords.length === 0
              ? 'Build a chord below and click "Add to Progression"'
              : this.selectedChords.map(
                  (chord, index) => html`
                    <div class="chord-chip">
                      ${chord}
                      <${this.tags.quietButton} variant="quiet"
                        size=${this.spectrum ? 'xl' : 'xs'}
                        quiet
                        @click=${() => this.removeChord(index)} aria-label="Close">
                        ${controlIcon(this.spectrum, 'close')}
                      </${this.tags.quietButton}>
                    </div>
                  `
                )}
          </div>
        </div>

        <!-- Actions -->
        <div class="actions">
          <${this.tags.button}
            variant="accent"
            ?disabled=${this.isInvalidAccidental()}
            @click=${() => this.addChord(currentChord)} size=${this.spectrum ? 'xl' : undefined}>
            Add ${currentChord}
          </${this.tags.button}>
          <${this.tags.button} variant="secondary" @click=${this.clearAll} size=${this.spectrum ? 'xl' : undefined}>Clear All</${this.tags.button}>
          <${this.tags.button}
            variant="primary"
            ?disabled=${this.progressionName.trim() === '' || this.selectedChords.length === 0}
            @click=${this.saveProgression} size=${this.spectrum ? 'xl' : undefined}>
            ${this.isEditing ? 'Update' : 'Save'} Progression
          </${this.tags.button}>
        </div>

        <!-- Chord Builder -->
        <div class="chord-builder">
          <div class="builder-label">Build Chord</div>

          <!-- Root Note & Accidental -->
          <div class="builder-section">
            <div class="section-label">Root & Accidental</div>
            <div class="button-group">
              ${ROOTS.map(
                (root) => html`
                  <${this.tags.action}
                    class="option-button ${this.selectedRoot === root ? 'selected' : ''}"
                    @click=${() => (this.selectedRoot = root)} size=${this.spectrum ? 'xl' : undefined} ?selected=${this.spectrum && (this.selectedRoot === root)} @change=${(event: Event) => event.preventDefault()}>
                    ${root}
                  </${this.tags.action}>
                `
              )}
              <div class="button-divider"></div>
              ${ACCIDENTALS.map((acc) => html`
                <${this.tags.action}
                  class="option-button ${this.selectedAccidental === acc.value ? 'selected' : ''}"
                  ?disabled=${this.isAccidentalDisabled(acc.value)}
                  @click=${() => (this.selectedAccidental = acc.value)} size=${this.spectrum ? 'xl' : undefined} ?selected=${this.spectrum && (this.selectedAccidental === acc.value)} @change=${(event: Event) => event.preventDefault()}>
                  ${acc.label}
                </${this.tags.action}>
              `)}
            </div>
          </div>

          <!-- Quality -->
          <div class="builder-section">
            <div class="section-label">Quality</div>
            <div class="button-group">
              ${QUALITIES.map(
                (qual) => html`
                  <${this.tags.action}
                    class="option-button ${this.selectedQuality === qual.value ? 'selected' : ''}"
                    @click=${() => (this.selectedQuality = qual.value)} size=${this.spectrum ? 'xl' : undefined} ?selected=${this.spectrum && (this.selectedQuality === qual.value)} @change=${(event: Event) => event.preventDefault()}>
                    ${qual.label}
                  </${this.tags.action}>
                `
              )}
            </div>
          </div>

          <!-- Extensions -->
          <div class="builder-section">
            <div class="section-label">Extension</div>
            <div class="button-group">
              ${EXTENSIONS.map((ext) => {
                // Power chords (5) and suspended chords can't have extensions
                const isInvalidExtension = ext.value !== '' &&
                  (this.selectedQuality === '5' ||
                   this.selectedQuality === 'sus2' ||
                   this.selectedQuality === 'sus4');

                return html`
                  <${this.tags.action}
                    class="option-button ${this.selectedExtension === ext.value ? 'selected' : ''}"
                    ?disabled=${isInvalidExtension}
                    @click=${() => (this.selectedExtension = ext.value)} size=${this.spectrum ? 'xl' : undefined} ?selected=${this.spectrum && (this.selectedExtension === ext.value)} @change=${(event: Event) => event.preventDefault()}>
                    ${ext.label}
                  </${this.tags.action}>
                `;
              })}
            </div>
          </div>
        </div>
      </div>
      ${this.spectrum ? confirmationDialog(Boolean(this.confirmation), 'Confirm progression change',
        this.confirmation?.message ?? '', this.confirmation?.label ?? 'Confirm',
        () => { const action = this.confirmation?.action; this.confirmation = null; action?.(); },
        () => { this.confirmation = null; }, this.confirmationTrigger) : ''}
    `;
  }

  private renderSpectrum() {
    const currentChord = this.getCurrentChord();
    const progressionKeys = Object.keys(this.chordProgressions).sort();
    const extensionsDisabled = ['5', 'sus2', 'sus4'].includes(this.selectedQuality);
    return html`
      <div class="minimal-creator">
        ${this.validationMessage ? html`<sp-help-text variant="negative" icon role="alert">${this.validationMessage}</sp-help-text>` : nothing}
        <div class="library-toolbar">
          <sp-picker id="saved-progressions" label="Saved progressions" size="l"
            ?disabled=${progressionKeys.length === 0} .value=${this.selectedProgressionKey ?? ''}
            @change=${(event: Event) => this.selectFromDropdown(fieldValue(event))}>
            ${progressionKeys.map(key => html`<sp-menu-item value=${key}>${key}</sp-menu-item>`)}
          </sp-picker>
          <sp-action-button quiet size="l" label="New progression" title="New progression" @click=${this.createNew}>
            ${controlIcon(true, 'add')}
          </sp-action-button>
          <sp-action-button quiet size="l" label="Delete" title="Delete progression"
            ?disabled=${!this.isEditing} @click=${this.deleteProgression}>
            ${controlIcon(true, 'delete')}
          </sp-action-button>
        </div>
        <div class="name-toolbar">
          <div class="minimal-field">
            <sp-field-label for="progression-name">Progression name</sp-field-label>
            <sp-textfield id="progression-name" label="Progression name" size="l" placeholder="Name this progression"
              .value=${this.progressionName}
              @input=${(event: Event) => { this.progressionName = fieldValue(event); this.validationMessage = ''; }}>
            </sp-textfield>
          </div>
          <sp-button class="save-progression" variant="primary" size="l"
            aria-label=${this.isEditing ? 'Update Progression' : 'Save Progression'}
            ?disabled=${this.progressionName.trim() === '' || this.selectedChords.length === 0} @click=${this.saveProgression}>
            ${this.isEditing ? 'Update' : 'Save'}
          </sp-button>
        </div>
        <div class="builder-fields" role="group" aria-label="Build chord">
          <div class="minimal-field">
            <sp-field-label for="chord-root">Root</sp-field-label>
            <sp-picker id="chord-root" label="Root" size="l" .value=${this.selectedRoot + this.selectedAccidental}
              @change=${(event: Event) => {
                const value = fieldValue(event);
                this.selectedRoot = value.charAt(0);
                this.selectedAccidental = value.slice(1);
              }}>
              ${ROOTS.map(root => ACCIDENTALS.map(accidental => this.isAccidentalDisabled(accidental.value, root) ? nothing : html`
                <sp-menu-item value=${root + accidental.value}>${root}${accidental.value ? accidental.label : ''}</sp-menu-item>
              `))}
            </sp-picker>
          </div>
          <div class="minimal-field">
            <sp-field-label for="chord-quality">Quality</sp-field-label>
            <sp-picker id="chord-quality" label="Quality" size="l" .value=${this.selectedQuality || 'major'}
              @change=${(event: Event) => {
                const value = fieldValue(event);
                this.selectedQuality = value === 'major' ? '' : value;
              }}>
              ${QUALITIES.map(quality => html`<sp-menu-item value=${quality.value || 'major'}>${quality.label}</sp-menu-item>`)}
            </sp-picker>
          </div>
          <div class="minimal-field">
            <sp-field-label for="chord-extension">Extension</sp-field-label>
            <sp-picker id="chord-extension" label="Extension" size="l" ?disabled=${extensionsDisabled}
              .value=${this.selectedExtension || 'none'} @change=${(event: Event) => {
                const value = fieldValue(event);
                this.selectedExtension = value === 'none' ? '' : value;
              }}>
              ${EXTENSIONS.map(extension => html`<sp-menu-item value=${extension.value || 'none'}>${extension.label}</sp-menu-item>`)}
            </sp-picker>
          </div>
          <sp-button class="add-chord" variant="accent" size="l" aria-label=${`Add ${currentChord}`}
            ?disabled=${this.isInvalidAccidental()} @click=${() => this.addChord(currentChord)}>
            Add <span class="chord-name">${currentChord}</span>
          </sp-button>
        </div>
        <div role="group" aria-label="Progression chords">
          <div class="sequence-header">
            <span>Chords (${this.selectedChords.length})</span>
            ${this.selectedChords.length ? html`<sp-action-button quiet size="l" @click=${this.clearAll}>Clear</sp-action-button>` : nothing}
          </div>
          ${this.selectedChords.length === 0 ? html`<p class="sequence-empty">Add chords to build your progression.</p>` : html`
            <div class="preview-chords" role="list" aria-label="Chord sequence">
              ${this.selectedChords.map((chord, index) => html`
                <div class="chord-chip" role="listitem">
                  <span>${chord}</span>
                  <sp-action-button quiet size="l" label=${`Remove ${chord}, chord ${index + 1}`}
                    title=${`Remove ${chord}`} @click=${() => this.removeChord(index)}>
                    ${controlIcon(true, 'close')}
                  </sp-action-button>
                </div>
              `)}
            </div>
          `}
        </div>
      </div>
      ${confirmationDialog(Boolean(this.confirmation), 'Confirm progression change',
        this.confirmation?.message ?? '', this.confirmation?.label ?? 'Confirm',
        () => { const action = this.confirmation?.action; this.confirmation = null; action?.(); },
        () => { this.confirmation = null; }, this.confirmationTrigger)}
    `;
  }

  /**
   * Check if a specific accidental is invalid for the selected root note.
   * E# and B# are enharmonic to F and C (invalid)
   * Fb and Cb are enharmonic to E and B (invalid)
   */
  private isAccidentalDisabled(accidentalValue: string, root = this.selectedRoot): boolean {
    // E# and B# are enharmonic equivalents (E# = F, B# = C)
    if ((root === 'E' || root === 'B') && accidentalValue === '#') {
      return true;
    }

    // Fb and Cb are enharmonic equivalents (Fb = E, Cb = B)
    if ((root === 'F' || root === 'C') && accidentalValue === 'b') {
      return true;
    }

    return false;
  }

  private getCurrentChord(): string {
    let chord = this.selectedRoot + this.selectedAccidental;

    // Power chords (5) can't have extensions
    if (this.selectedQuality === '5') {
      return chord + '5';
    }

    // Suspended chords typically don't have extensions
    if (this.selectedQuality === 'sus2' || this.selectedQuality === 'sus4') {
      return chord + this.selectedQuality;
    }

    // For minor chords, add 'm' before extensions
    if (this.selectedQuality === 'm' && this.selectedExtension) {
      chord += 'm';
      // Handle special cases for extensions with 'm'
      if (this.selectedExtension === '7') {
        chord += '7'; // m7
      } else if (this.selectedExtension === 'maj7') {
        chord += 'maj7'; // mmaj7 (rare but valid)
      } else {
        chord += this.selectedExtension;
      }
    } else {
      // Non-minor or no extension
      chord += this.selectedQuality;
      chord += this.selectedExtension;
    }

    return chord;
  }

  private isInvalidAccidental(): boolean {
    // Check if the current accidental is disabled for the selected root
    return this.selectedAccidental ? this.isAccidentalDisabled(this.selectedAccidental) : false;
  }

  private addChord(chord: string) {
    this.selectedChords = [...this.selectedChords, chord];
  }

  private removeChord(index: number) {
    this.selectedChords = this.selectedChords.filter((_, i) => i !== index);
  }

  private toggleDropdown() {
    this.dropdownOpen = !this.dropdownOpen;
  }

  private closeDropdown() {
    this.dropdownOpen = false;
  }

  private selectFromDropdown(key: string) {
    this.loadProgression(key);
    this.closeDropdown();
  }

  private loadProgression(key: string | null) {
    this.selectedProgressionKey = key;

    if (key === null) {
      // New progression mode
      this.progressionName = '';
      this.selectedChords = [];
      this.isEditing = false;
    } else {
      // Load existing progression
      this.progressionName = key;
      this.selectedChords = [...(this.chordProgressions[key] || [])];
      this.isEditing = true;
    }
  }

  private createNew() {
    this.loadProgression(null);
    this.closeDropdown();
  }

  private deleteProgression(confirmed: boolean | Event = false) {
    if (!this.selectedProgressionKey) return;

    if (this.spectrum && confirmed !== true) {
      this.requestConfirmation(`Delete progression "${this.selectedProgressionKey}"?`, 'Delete', () => this.deleteProgression(true));
      return;
    }
    if (!this.spectrum && !confirm(`Delete progression "${this.selectedProgressionKey}"?`)) return;

    const updated = { ...this.chordProgressions };
    delete updated[this.selectedProgressionKey];

    // Update local property immediately to avoid race condition
    this.chordProgressions = updated;

    this.dispatchEvent(
      new CustomEvent('progressions-change', {
        detail: { chordProgressions: updated },
        bubbles: true,
        composed: true,
      })
    );

    // Switch to new progression mode
    this.loadProgression(null);
  }

  private clearAll(confirmed: boolean | Event = false) {
    if (this.selectedChords.length > 0) {
      if (this.spectrum && confirmed !== true) {
        this.requestConfirmation('Clear all chords from the progression?', 'Clear', () => this.clearAll(true));
        return;
      }
      if (this.spectrum || confirm('Clear all chords from the progression?')) {
        this.selectedChords = [];
      }
    }
  }

  private saveProgression(confirmed: boolean | Event = false) {
    this.validationMessage = '';
    const name = this.progressionName.trim();
    if (!name) {
      if (this.spectrum) { this.validationMessage = 'Please enter a progression name.'; return; }
      alert('Please enter a progression name');
      return;
    }

    if (this.selectedChords.length === 0) {
      if (this.spectrum) { this.validationMessage = 'Please select at least one chord.'; return; }
      alert('Please select at least one chord');
      return;
    }

    // If editing, check if name changed
    const isRenamingExisting = this.isEditing && this.selectedProgressionKey !== name;

    if (name in this.chordProgressions && name !== this.selectedProgressionKey) {
      if (this.spectrum && confirmed !== true) {
        this.requestConfirmation(`A progression named "${name}" already exists. Overwrite it?`, 'Overwrite', () => this.saveProgression(true));
        return;
      }
      if (!this.spectrum && !confirm(`A progression named "${name}" already exists. Overwrite it?`)) return;
    }

    let updated = { ...this.chordProgressions };

    // If renaming, delete old key
    if (isRenamingExisting && this.selectedProgressionKey) {
      delete updated[this.selectedProgressionKey];
    }

    // Add/update progression
    updated[name] = [...this.selectedChords];

    // Update local property immediately to avoid race condition
    // This ensures loadProgression() below reads from the updated data
    this.chordProgressions = updated;

    this.dispatchEvent(
      new CustomEvent('progressions-change', {
        detail: { chordProgressions: updated },
        bubbles: true,
        composed: true,
      })
    );

    // After save, switch to editing mode for the saved progression
    this.loadProgression(name);
  }

  private dispatchChange(newProgressions: Record<string, string[]>) {
    this.dispatchEvent(
      new CustomEvent('progressions-change', {
        detail: { chordProgressions: newProgressions },
        bubbles: true,
        composed: true,
      })
    );
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'chord-progression-creator': ChordProgressionCreator;
  }
}
