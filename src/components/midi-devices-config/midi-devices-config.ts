/**
 * MIDI Devices Configuration Component
 * 
 * Displays available MIDI input and output devices and allows selection.
 */

import { LitElement, html, css } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { fieldChecked, spectrumFormStyles } from '../../design-system/spectrum-controls.js';
import type { MidiDevicePort } from '../../types/tablet-events.js';
import type { MidiPassthroughConnection } from '../../models/midi-strummer-config.js';

@customElement('midi-devices-config')
export class MidiDevicesConfig extends LitElement {
  @property({ type: Boolean, reflect: true })
  spectrum = false;

  static styles = [css`
    :host {
      display: block;
      font-family: var(--sketch-font-sans, system-ui, -apple-system, sans-serif);
    }

    .devices-container {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .device-section {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--sketch-color-gray-300);
    }

    .section-title {
      font-size: 1rem;
      font-weight: 600;
      color: var(--sketch-color-gray-900);
    }

    .refresh-icon-button {
      background: none;
      border: none;
      padding: 4px;
      cursor: pointer;
      color: var(--sketch-color-gray-600);
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 4px;
      transition: all 0.15s ease;
    }

    .refresh-icon-button:hover {
      background: var(--sketch-color-gray-200);
      color: var(--sketch-color-gray-900);
    }

    .refresh-icon-button:active {
      background: var(--sketch-color-gray-300);
    }

    .refresh-icon-button svg {
      width: 16px;
      height: 16px;
    }

    .device-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-height: 200px;
      overflow-y: auto;
    }

    .device-item {
      padding: 10px 12px;
      background: var(--sketch-color-gray-100);
      border: 2px solid var(--sketch-color-gray-300);
      border-radius: 6px;
      transition: all 0.15s ease;
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .device-item:hover {
      background: var(--sketch-color-gray-200);
      border-color: var(--sketch-color-gray-400);
    }

    .device-item.connected {
      background: var(--sketch-color-green-100);
      border-color: var(--sketch-color-green-500);
    }

    /* MIDI loopback: connected input whose name matches the current
       output (would feed our own strums back into the note handler)
       and, for symmetry, the offending output row itself. */
    .device-item.loopback,
    .device-item.loopback.connected {
      background: #7f1d1d;
      border-color: #b91c1c;
      color: #fecaca;
    }

    .device-item.loopback .device-name,
    .device-item.loopback .device-index,
    .device-item.loopback .passthrough-label {
      color: #fecaca;
    }

    .loopback-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 12px;
      background: #7f1d1d;
      color: #fecaca;
      border: 1px solid #b91c1c;
      border-radius: 6px;
      font-size: 0.8125rem;
      line-height: 1.35;
    }

    .loopback-banner strong {
      color: #fff;
    }

    /* Toggle Switch Styles */
    .device-toggle {
      position: relative;
      width: 40px;
      height: 22px;
      flex-shrink: 0;
      cursor: pointer;
    }

    .device-toggle input {
      opacity: 0;
      width: 0;
      height: 0;
    }

    .toggle-slider {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background-color: var(--sketch-color-gray-400);
      border-radius: 22px;
      transition: 0.2s;
    }

    .toggle-slider:before {
      position: absolute;
      content: "";
      height: 16px;
      width: 16px;
      left: 3px;
      bottom: 3px;
      background-color: white;
      border-radius: 50%;
      transition: 0.2s;
    }

    .device-toggle input:checked + .toggle-slider {
      background-color: var(--sketch-color-green-600);
    }

    .device-toggle input:checked + .toggle-slider:before {
      transform: translateX(18px);
    }

    .device-toggle:hover .toggle-slider {
      background-color: var(--sketch-color-gray-500);
    }

    .device-toggle input:checked:hover + .toggle-slider {
      background-color: var(--sketch-color-green-700);
    }

    .device-info {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .device-name {
      font-size: 0.875rem;
      color: var(--sketch-color-gray-900);
    }

    .device-index {
      font-size: 0.75rem;
      color: var(--sketch-color-gray-600);
      font-family: monospace;
    }

    .passthrough-label {
      font-size: 0.75rem;
      color: var(--sketch-color-gray-700);
      margin-left: 4px;
    }

    .passthrough-toggle-container {
      display: flex;
      align-items: center;
      margin-top: 4px;
      gap: 4px;
    }

    .empty-message {
      padding: 20px;
      text-align: center;
      color: var(--sketch-color-gray-700);
      font-style: italic;
    }

    .virtual-badge {
      display: inline-block;
      font-size: 0.65rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      padding: 1px 6px;
      border-radius: 4px;
      background: var(--sketch-color-green-100);
      color: var(--sketch-color-green-700);
      border: 1px solid var(--sketch-color-green-300);
    }
  `, spectrumFormStyles];

  @property({ type: Array })
  inputPorts: MidiDevicePort[] = [];

  @property({ type: Array })
  outputPorts: MidiDevicePort[] = [];

  @property({ type: Array })
  currentInputPorts: (string | number)[] = [];  // Array of connected input port IDs

  @property()
  currentOutputPort: string | number | null = null;

  @property({ type: Array })
  passthroughConnections: MidiPassthroughConnection[] = [];

  /**
   * Ids of currently-connected input ports whose name matches the
   * current output port (i.e. an active MIDI loopback). Set from the
   * backend's ``loopbackInputPortIds`` field.
   */
  @property({ type: Array })
  loopbackInputPortIds: (string | number)[] = [];

  private handleInputToggle(portId: string | number, event: Event): void {
    event.stopPropagation();
    const checked = fieldChecked(event);

    // Build array of selected ports
    let newInputPorts: (string | number)[];
    if (checked) {
      // Add this port to the selected list
      newInputPorts = [...this.currentInputPorts, portId];
    } else {
      // Remove this port from the selected list
      newInputPorts = this.currentInputPorts.filter(id => id !== portId);
    }

    this.dispatchEvent(new CustomEvent('apply-devices', {
      bubbles: true,
      composed: true,
      detail: {
        inputPorts: newInputPorts,  // Send array of port IDs
        // Don't change output port when toggling input
      },
    }));
  }

  private handleOutputToggle(portId: string | number, event: Event): void {
    event.stopPropagation();
    const checked = fieldChecked(event);

    // If turning on, apply this port. If turning off, apply null (port 0)
    const newOutputPort = checked ? portId : null;

    this.dispatchEvent(new CustomEvent('apply-devices', {
      bubbles: true,
      composed: true,
      detail: {
        // Don't change input port when toggling output
        outputPort: newOutputPort,
      },
    }));
  }

  private handlePassthroughToggle(inputPortId: string | number, event: Event): void {
    event.stopPropagation();
    const checked = fieldChecked(event);

    let newPassthroughConnections: MidiPassthroughConnection[];
    if (checked) {
      // Add passthrough connection for this input port
      // Since we're doing "all or nothing", we forward to the current output port
      if (this.currentOutputPort !== null) {
        newPassthroughConnections = [
          ...this.passthroughConnections,
          { inputPort: inputPortId, outputPort: this.currentOutputPort }
        ];
      } else {
        // No output port selected, can't enable passthrough
        this.requestUpdate();
        return;
      }
    } else {
      // Remove passthrough connection for this input port
      newPassthroughConnections = this.passthroughConnections.filter(
        conn => conn.inputPort !== inputPortId
      );
    }

    this.dispatchEvent(new CustomEvent('apply-devices', {
      bubbles: true,
      composed: true,
      detail: {
        passthroughConnections: newPassthroughConnections,
      },
    }));
  }

  private handleRefresh(): void {
    this.dispatchEvent(new CustomEvent('refresh-devices', {
      bubbles: true,
      composed: true,
    }));
  }

  render() {
    const refreshIcon = html`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2"/>
      </svg>
    `;

    const hasLoopback = this.loopbackInputPortIds.length > 0;

    return html`
      <div class="devices-container">
        ${hasLoopback ? this.spectrum ? html`
          <sp-help-text variant="negative" icon role="alert">
            Warning: Sketchatone's MIDI output is also being used as input, which can cause a feedback loop.
          </sp-help-text>
        ` : html`
          <div class="loopback-banner" role="alert">
            <strong>Warning:</strong>
            Sketchatone's MIDI output is also being used as input which can cause a
            feedback loop and cause problems.
          </div>
        ` : ''}
        <!-- MIDI Input Devices -->
        <div class="device-section">
          <div class="section-header">
            <span class="section-title">MIDI Input Devices</span>
            ${this.spectrum ? html`
              <sp-action-button quiet size="xl" label="Refresh devices" @click=${this.handleRefresh}>
                <sp-icon-refresh slot="icon" aria-hidden="true"></sp-icon-refresh>
              </sp-action-button>
            ` : html`<button class="refresh-icon-button" @click=${this.handleRefresh} title="Refresh devices">
              ${refreshIcon}
            </button>`}
          </div>
          <div class="device-list">
            ${this.inputPorts.length === 0 ? html`
              <div class="empty-message">No MIDI input devices found</div>
            ` : this.inputPorts.map(port => {
              const isConnected = this.currentInputPorts.includes(port.id);
              const hasPassthrough = this.passthroughConnections.some(
                conn => conn.inputPort === port.id
              );
              const isLoopback = this.loopbackInputPortIds.includes(port.id);
              const cls = ['device-item'];
              if (isConnected) cls.push('connected');
              if (isLoopback) cls.push('loopback');
              return html`
                <div class="${cls.join(' ')}">
                  ${this.spectrum ? html`
                    <sp-switch size="xl" id=${`midi-input-${port.id}`} .checked=${isConnected}
                      @change=${(event: Event) => this.handleInputToggle(port.id, event)}></sp-switch>
                  ` : html`<label class="device-toggle" @click=${(e: Event) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      .checked=${isConnected}
                      @change=${(e: Event) => this.handleInputToggle(port.id, e)}
                    />
                    <span class="toggle-slider"></span>
                  </label>`}
                  <div class="device-info">
                    ${this.spectrum ? html`<sp-field-label for=${`midi-input-${port.id}`}>Input ${port.name}</sp-field-label>`
                      : html`<span class="device-name">${port.name}</span>`}
                    <span class="device-index">Index: ${port.id}</span>
                    ${isConnected && this.currentOutputPort !== null ? html`
                      <div class="passthrough-toggle-container">
                        ${this.spectrum ? html`
                          <sp-switch size="xl" id=${`midi-passthrough-${port.id}`} .checked=${hasPassthrough}
                            @change=${(event: Event) => this.handlePassthroughToggle(port.id, event)}></sp-switch>
                        ` : html`<label class="device-toggle" @click=${(e: Event) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            .checked=${hasPassthrough}
                            @change=${(e: Event) => this.handlePassthroughToggle(port.id, e)}
                          />
                          <span class="toggle-slider"></span>
                        </label>`}
                        ${this.spectrum ? html`<sp-field-label for=${`midi-passthrough-${port.id}`}>Passthrough from ${port.name}</sp-field-label>`
                          : html`<span class="passthrough-label">Passthrough</span>`}
                      </div>
                    ` : ''}
                  </div>
                </div>
              `;
            })}
          </div>
        </div>

        <!-- MIDI Output Devices -->
        <div class="device-section">
          <div class="section-header">
            <span class="section-title">MIDI Output Devices</span>
            ${this.spectrum ? html`
              <sp-action-button quiet size="xl" label="Refresh devices" @click=${this.handleRefresh}>
                <sp-icon-refresh slot="icon" aria-hidden="true"></sp-icon-refresh>
              </sp-action-button>
            ` : html`<button class="refresh-icon-button" @click=${this.handleRefresh} title="Refresh devices">
              ${refreshIcon}
            </button>`}
          </div>
          <div class="device-list">
            ${this.outputPorts.length === 0 ? html`
              <div class="empty-message">No MIDI output devices found</div>
            ` : this.outputPorts.map(port => {
              const isConnected = this.currentOutputPort === port.id;
              // Mirror the header warning: flag the active output row when
              // any input loopback is detected so users can see both sides
              // of the cycle at a glance.
              const outputLoopback = isConnected && hasLoopback;
              if (port.virtual) {
                const vCls = ['device-item', 'connected'];
                if (outputLoopback) vCls.push('loopback');
                return html`
                  <div class="${vCls.join(' ')}">
                    <div class="device-info">
                      <span class="device-name">${port.name}</span>
                      <span class="device-index"><span class="virtual-badge">Virtual</span></span>
                    </div>
                  </div>
                `;
              }
              const oCls = ['device-item'];
              if (isConnected) oCls.push('connected');
              if (outputLoopback) oCls.push('loopback');
              return html`
                <div class="${oCls.join(' ')}">
                  ${this.spectrum ? html`
                    <sp-switch size="xl" id=${`midi-output-${port.id}`} .checked=${isConnected}
                      @change=${(event: Event) => this.handleOutputToggle(port.id, event)}></sp-switch>
                  ` : html`<label class="device-toggle" @click=${(e: Event) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      .checked=${isConnected}
                      @change=${(e: Event) => this.handleOutputToggle(port.id, e)}
                    />
                    <span class="toggle-slider"></span>
                  </label>`}
                  <div class="device-info">
                    ${this.spectrum ? html`<sp-field-label for=${`midi-output-${port.id}`}>Output ${port.name}</sp-field-label>`
                      : html`<span class="device-name">${port.name}</span>`}
                    <span class="device-index">Index: ${port.id}</span>
                  </div>
                </div>
              `;
            })}
          </div>
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'midi-devices-config': MidiDevicesConfig;
  }
}
