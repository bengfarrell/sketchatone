import { LitElement, css } from 'lit';

import { html } from 'lit/static-html.js';
import { confirmationDialog, controlTags, controlIcon, fieldValue, spectrumFormStyles } from '../../design-system/spectrum-controls.js';
import { customElement, property, state } from 'lit/decorators.js';
import { formStyles } from '../../design-system/form-styles.js';
import '../../design-system/components/sketch-button.js';
import '../../design-system/components/sketch-icon.js';
import type { DeviceButtonData, DeviceKeyData } from '../../models/midi-strummer-config.js';

/**
 * Device Buttons Panel
 *
 * Manages the persisted list of physical tablet buttons and keyboard keys
 * observed on the device.
 * - Start/Stop detection to auto-add newly-pressed buttons and keys (ephemeral
 *   flag on the server; not saved between runs).
 * - Edit each entry's name.
 * - Delete a single entry or clear all.
 */
@customElement('device-buttons-panel')
export class DeviceButtonsPanel extends LitElement {

  @property({ type: Boolean, reflect: true })
  spectrum = false;

  private get tags() { return controlTags(this.spectrum); }

  static styles = [formStyles, css`
    :host { display: block; }

    .container { display: flex; flex-direction: column; gap: 12px; padding: 4px 0; }

    .listening-row {
      display: flex; align-items: center; justify-content: space-between;
      gap: 12px; padding: 8px 10px;
      background: var(--sketch-color-gray-100);
      border: 1px solid var(--sketch-color-gray-300);
      border-radius: 4px;
    }
    .listening-row label { font-size: 13px; color: var(--sketch-color-gray-800); font-weight: 500; }
    .listening-hint { font-size: 11px; color: var(--sketch-color-gray-600); margin-top: 2px; }

    .detect-btn {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 6px 12px; font-size: 12px; font-weight: 500;
      border: 1px solid var(--sketch-color-gray-400);
      border-radius: 4px; cursor: pointer; flex-shrink: 0;
      background: var(--sketch-color-gray-50);
      color: var(--sketch-color-gray-900);
      transition: background 0.15s, border-color 0.15s;
    }
    .detect-btn:hover { background: var(--sketch-color-gray-200); }
    .detect-btn.active {
      background: var(--sketch-color-red-600, #dc2626);
      border-color: var(--sketch-color-red-700, #b91c1c);
      color: white;
    }
    .detect-btn.active:hover { background: var(--sketch-color-red-700, #b91c1c); }
    .detect-btn .dot {
      width: 8px; height: 8px; border-radius: 50%;
      background: var(--sketch-color-gray-500);
    }
    .detect-btn.active .dot {
      background: white;
      animation: pulse 1.2s ease-in-out infinite;
    }
    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.35; }
    }

    .section-label {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      font-weight: 600;
      color: var(--sketch-color-gray-700);
      margin-top: 4px;
    }

    .button-list { display: flex; flex-direction: column; gap: 6px; }
    .empty-state {
      padding: 12px; text-align: center;
      font-size: 12px; color: var(--sketch-color-gray-600);
      background: var(--sketch-color-gray-100);
      border-radius: 4px;
    }

    .button-row {
      display: flex; align-items: center; gap: 8px;
      padding: 6px 8px;
      background: var(--sketch-color-gray-100);
      border: 1px solid var(--sketch-color-gray-300);
      border-radius: 4px;
    }
    .button-row .code {
      font-family: var(--sketch-font-family-mono, monospace);
      font-size: 11px; color: var(--sketch-color-gray-600);
      min-width: 60px;
    }
    .button-row input.name-input {
      flex: 1; font-size: 13px; padding: 4px 6px;
      color: var(--sketch-color-gray-900);
      background: var(--sketch-color-gray-50);
      border: 1px solid var(--sketch-color-gray-300);
      border-radius: 3px;
    }
    .button-row input.name-input:focus {
      outline: none;
      border-color: var(--sketch-color-informative, var(--sketch-color-gray-600));
    }
    .button-row input.name-input::placeholder {
      color: var(--sketch-color-gray-500);
    }

    .footer {
      display: flex; justify-content: flex-end; gap: 8px;
      padding-top: 8px; border-top: 1px solid var(--sketch-color-gray-300);
    }

    .compact-device-inputs {
      display: grid;
      gap: 24px;
      min-width: 0;
      padding: 4px;
    }
    .capture-toolbar,
    .input-group-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .capture-toolbar h2,
    .input-group-header h3 {
      margin: 0;
      font-size: var(--spectrum-heading-size-xs);
      font-weight: 600;
    }
    .detection-status,
    .detection-help,
    .input-empty,
    .input-count {
      color: var(--spectrum-neutral-subdued-content-color-default);
    }
    .detection-status,
    .detection-help,
    .input-empty { font-size: var(--spectrum-body-size-xs); }
    .detection-status {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 4px 0 0;
    }
    .status-dot {
      width: 8px;
      height: 8px;
      flex: 0 0 8px;
      border-radius: 50%;
      background: var(--spectrum-gray-500);
    }
    .status-dot.active { background: var(--spectrum-positive-color-900); }
    .detection-help { margin: 12px 0 0; }
    .input-groups,
    .input-list {
      display: grid;
      gap: 24px;
      min-width: 0;
    }
    .input-group {
      min-width: 0;
      border-top: 1px solid var(--spectrum-gray-300);
      padding-top: 12px;
    }
    .input-count { font-weight: 400; }
    .input-list {
      list-style: none;
      padding: 0;
      margin: 8px 0 0;
      gap: 12px;
    }
    .input-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 48px;
      align-items: end;
      column-gap: 8px;
    }
    .input-name { min-width: 0; }
    .input-name sp-field-label {
      display: block;
      overflow-wrap: anywhere;
    }
    .input-empty { margin: 8px 0 0; }
    .detection-toggle,
    .input-group-header sp-action-button { flex-shrink: 0; }
    @media (min-width: 700px) {
      .input-groups {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        column-gap: var(--sketch-form-column-gap, 24px);
        align-items: start;
      }
    }
  `, spectrumFormStyles];

  /** Ordered list of persisted device buttons */
  @property({ type: Array })
  buttons: DeviceButtonData[] = [];

  /** Ordered list of persisted keyboard keys */
  @property({ type: Array })
  keys: DeviceKeyData[] = [];

  /** Server-driven flag: whether the server is currently auto-adding new buttons/keys */
  @property({ type: Boolean })
  detecting: boolean = false;

  @state()
  private pendingClear: 'buttons' | 'keys' | null = null;

  private confirmationTrigger: HTMLElement | null = null;

  render() {
    if (this.spectrum) return this.renderSpectrum();
    const active = this.detecting;
    return html`
      <div class="container">
        <div class="listening-row">
          <div>
            <${this.tags.label}>Input Detection</${this.tags.label}>
            <div class="listening-hint">
              ${active
                ? 'Listening… press a tablet button or keyboard key to add it.'
                : 'Press Start, then press any tablet button or keyboard key to capture it.'}
            </div>
          </div>
          <${this.tags.action} class="detect-btn ${active ? 'active' : ''}"
            type="button"
            @click=${this.handleDetectToggle}
            title=${active ? 'Stop detecting new inputs' : 'Start detecting new inputs'} size=${this.spectrum ? 'xl' : undefined}>
            <span class="dot"></span>
            ${active ? 'Stop Detecting' : 'Detect New Inputs'}
          </${this.tags.action}>
        </div>

        <div class="section-label">Tablet Buttons</div>
        <div class="button-list">
          ${this.buttons.length === 0
            ? html`<div class="empty-state">No buttons observed yet. Press a button on your tablet to add one.</div>`
            : this.buttons.map((btn, i) => html`
                <div class="button-row">
                  <span class="code">code:${btn.code}</span>
                  <${this.tags.text} class="name-input" type="text" .value=${btn.name} label=${`Name for button ${btn.code}`}
                    @change=${(e: Event) => this.handleNameChange(i, fieldValue(e))} size=${this.spectrum ? 'xl' : undefined}></${this.tags.text}>
                  <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} title="Delete"
                    @click=${() => this.handleDelete(i)} aria-label="Delete">
                    ${controlIcon(this.spectrum, 'delete')}
                  </${this.tags.quietButton}>
                </div>
              `)}
        </div>

        <div class="section-label">Keyboard Keys</div>
        <div class="button-list">
          ${this.keys.length === 0
            ? html`<div class="empty-state">No keys observed yet. Press a keyboard key to add one.</div>`
            : this.keys.map((k, i) => html`
                <div class="button-row">
                  <span class="code">key:${k.key}</span>
                  <${this.tags.text} class="name-input" type="text" .value=${k.name} label=${`Name for key ${k.key}`}
                    @change=${(e: Event) => this.handleKeyNameChange(i, fieldValue(e))} size=${this.spectrum ? 'xl' : undefined}></${this.tags.text}>
                  <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} title="Delete"
                    @click=${() => this.handleKeyDelete(i)} aria-label="Delete">
                    ${controlIcon(this.spectrum, 'delete')}
                  </${this.tags.quietButton}>
                </div>
              `)}
        </div>

        ${(this.buttons.length > 0 || this.keys.length > 0) ? html`
          <div class="footer">
            ${this.buttons.length > 0 ? html`
              <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} @click=${this.handleClearAll}>
                Clear Buttons
              </${this.tags.quietButton}>
            ` : ''}
            ${this.keys.length > 0 ? html`
              <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} @click=${this.handleClearAllKeys}>
                Clear Keys
              </${this.tags.quietButton}>
            ` : ''}
          </div>
        ` : ''}
      </div>
    `;
  }

  private renderSpectrum() {
    return html`
      <div class="compact-device-inputs">
        <section aria-labelledby="detection-heading">
          <div class="capture-toolbar">
            <div>
              <h2 id="detection-heading">Input detection</h2>
              <p class="detection-status" role="status">
                <span class="status-dot ${this.detecting ? 'active' : ''}" aria-hidden="true"></span>
                ${this.detecting ? 'Listening for inputs' : 'Detection is off'}
              </p>
            </div>
            <sp-button class="detection-toggle" size="l" variant=${this.detecting ? 'secondary' : 'accent'}
              aria-label=${this.detecting ? 'Stop detecting new inputs' : 'Start detecting new inputs'}
              @click=${this.handleDetectToggle}>${this.detecting ? 'Stop' : 'Start'}</sp-button>
          </div>
          <p class="detection-help">
            ${this.detecting
              ? 'Press a tablet button or key on the device to add it below.'
              : 'Start, then press a tablet button or key on the device.'}
            Name changes apply automatically.
          </p>
        </section>
        <div class="input-groups">
          ${this.renderInputGroup('buttons')}
          ${this.renderInputGroup('keys')}
        </div>
      </div>
      ${confirmationDialog(this.pendingClear !== null, 'Clear captured inputs',
        `Remove all captured ${this.pendingClear === 'buttons' ? 'tablet buttons' : 'keyboard keys'}? This cannot be undone.`,
        'Clear', () => {
          const kind = this.pendingClear;
          this.pendingClear = null;
          if (kind === 'buttons') this.handleClearAll();
          else if (kind === 'keys') this.handleClearAllKeys();
        }, () => { this.pendingClear = null; }, this.confirmationTrigger)}
    `;
  }

  private renderInputGroup(kind: 'buttons' | 'keys') {
    const tablet = kind === 'buttons';
    const title = tablet ? 'Tablet buttons' : 'Keyboard keys';
    const entries = tablet
      ? this.buttons.map(button => ({ identity: String(button.code), name: button.name }))
      : this.keys.map(key => ({ identity: key.key, name: key.name }));
    return html`
      <section class="input-group" data-kind=${kind} aria-labelledby="${kind}-heading">
        <div class="input-group-header">
          <h3 id="${kind}-heading">${title} <span class="input-count" aria-hidden="true">(${entries.length})</span></h3>
          <sp-action-button quiet size="l" label="Clear ${title.toLowerCase()}"
            ?disabled=${entries.length === 0} @click=${(event: Event) => {
              this.confirmationTrigger = event.currentTarget as HTMLElement;
              this.pendingClear = kind;
            }}>Clear</sp-action-button>
        </div>
        ${entries.length === 0
          ? html`<p class="input-empty">No inputs captured yet.</p>`
          : html`
            <ul class="input-list">
              ${entries.map((entry, index) => {
                const label = `${tablet ? 'Button' : 'Key'} ${entry.identity}`;
                const id = `device-${kind}-${index}`;
                return html`
                  <li class="input-row">
                    <div class="input-name">
                      <sp-field-label for=${id}>${label}</sp-field-label>
                      <sp-textfield id=${id} size="l" .value=${entry.name}
                        @change=${(event: Event) => tablet
                          ? this.handleNameChange(index, fieldValue(event))
                          : this.handleKeyNameChange(index, fieldValue(event))}></sp-textfield>
                    </div>
                    <sp-action-button quiet size="l" label="Delete ${label.toLowerCase()}"
                      title="Delete ${label.toLowerCase()}"
                      @click=${() => tablet ? this.handleDelete(index) : this.handleKeyDelete(index)}>
                      ${controlIcon(true, 'delete')}
                    </sp-action-button>
                  </li>
                `;
              })}
            </ul>
          `}
      </section>
    `;
  }

  private emitUpdate(path: string, value: unknown) {
    this.dispatchEvent(new CustomEvent('update-config', {
      bubbles: true, composed: true,
      detail: { path, value },
    }));
  }

  private handleDetectToggle() {
    this.dispatchEvent(new CustomEvent('toggle-button-detection', {
      bubbles: true, composed: true,
      detail: { enabled: !this.detecting },
    }));
  }

  private handleNameChange(index: number, name: string) {
    const next = this.buttons.map((b, i) => i === index ? { ...b, name: name || `Button ${b.code}` } : b);
    this.emitUpdate('deviceButtons.buttons', next);
  }

  private handleDelete(index: number) {
    const next = this.buttons.filter((_, i) => i !== index);
    this.emitUpdate('deviceButtons.buttons', next);
  }

  private handleClearAll() {
    this.emitUpdate('deviceButtons.buttons', []);
  }

  private handleKeyNameChange(index: number, name: string) {
    const next = this.keys.map((k, i) => i === index ? { ...k, name: name || `Key ${k.key.toUpperCase()}` } : k);
    this.emitUpdate('deviceButtons.keys', next);
  }

  private handleKeyDelete(index: number) {
    const next = this.keys.filter((_, i) => i !== index);
    this.emitUpdate('deviceButtons.keys', next);
  }

  private handleClearAllKeys() {
    this.emitUpdate('deviceButtons.keys', []);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'device-buttons-panel': DeviceButtonsPanel;
  }
}
