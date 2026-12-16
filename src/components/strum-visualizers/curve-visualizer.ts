/**
 * Curve Visualizer
 * Shows a configurable curve mapping input to output values
 * Copied from midi-strummer project
 */

import { LitElement, svg } from 'lit';

import { html } from 'lit/static-html.js';
import { controlTags, fieldValue, numberValue, spectrumFormStyles } from '../../design-system/spectrum-controls.js';
import { property } from 'lit/decorators.js';
import { formStyles } from '../../design-system/form-styles.js';
import { styles } from './curve-visualizer.styles.js';
import { sharedTabletInteraction } from '../../controllers/index.js';


export interface CurveConfig {
    min: number;
    max: number;
    curve: number;
    spread: 'direct' | 'inverse' | 'central';
    multiplier: number;
}

export class CurveVisualizer extends LitElement {

  @property({ type: Boolean, reflect: true })
  spectrum = false;

  private get tags() { return controlTags(this.spectrum); }

    static styles = [formStyles, styles, spectrumFormStyles];

    @property({ type: String })
    label = '';

    @property({ type: String })
    parameterKey = '';

    @property({ type: String })
    control = 'yaxis';

    @property({ type: String })
    outputLabel = 'Output';

    @property({ type: Object, hasChanged: () => true })
    config: CurveConfig = {
        min: 0,
        max: 1,
        curve: 1,
        spread: 'direct',
        multiplier: 1
    };

    @property({ type: String })
    color = '#51cf66';

    @property({ type: Number, hasChanged: () => true })
    hoverPosition: number | null = null;

    @property({ type: Boolean, reflect: true })
    compact = false;

    constructor() {
        super();
        // Register with the shared tablet interaction controller
        sharedTabletInteraction.addHost(this);
    }

    /**
     * Calculate hover position based on controller state and control type
     */
    private getHoverPositionFromController(): number | null {
        const state = sharedTabletInteraction.state;

        switch (this.control) {
            case 'yaxis':
                // Y-axis uses tablet Y position (normalized 0-1)
                // Show position even when just hovering (not pressed)
                return state.tabletY;

            case 'pressure':
                // Pressure from pen (0-1) - only show when pressed
                return state.tiltPressed ? state.tiltPressure : null;

            case 'tiltX':
                // Tilt X normalized from -1..1 to 0..1 - only show when pressed
                return state.tiltPressed ? (state.tiltX + 1) / 2 : null;

            case 'tiltY':
                // Tilt Y normalized from -1..1 to 0..1 - only show when pressed
                return state.tiltPressed ? (state.tiltY + 1) / 2 : null;

            case 'tiltXY':
                // Combined tilt magnitude with sign - use value from controller
                // Only show when pressed
                if (state.tiltPressed) {
                    // state.tiltXY ranges from -1 to +1, normalize to 0-1 for display
                    const normalized = (state.tiltXY + 1) / 2;
                    return normalized;
                }
                return null;

            default:
                return null;
        }
    }

    private handleControlChange(e: Event) {
        const value = fieldValue(e);
        if (value) {
            this.dispatchEvent(new CustomEvent('control-change', {
                detail: { parameterKey: this.parameterKey, control: value },
                bubbles: true, composed: true
            }));
        }
    }

    private handleConfigChange(field: string, value: number | string) {
        this.dispatchEvent(new CustomEvent('config-change', {
            detail: { [`${this.parameterKey}.${field}`]: value },
            bubbles: true, composed: true
        }));
    }

    private calculateOutputValue(config: CurveConfig, t: number): number {
        if (config.spread === 'central') {
            const distanceFromCenter = Math.abs(t - 0.5) * 2.0;
            const curvedDistance = Math.pow(distanceFromCenter, config.curve);
            return config.max - (curvedDistance * (config.max - config.min));
        } else if (config.spread === 'inverse') {
            const curved = Math.pow(t, config.curve);
            return config.max - (curved * (config.max - config.min));
        } else {
            const curved = Math.pow(t, config.curve);
            return config.min + (curved * (config.max - config.min));
        }
    }

    private normalizeOutput(config: CurveConfig, value: number): number {
        const range = config.max - config.min;
        return range === 0 ? 0.5 : (value - config.min) / range;
    }

    private generateCurvePath(config: CurveConfig, width: number, height: number): string {
        const points: string[] = [];
        const steps = 50;
        
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const value = this.calculateOutputValue(config, t);
            const normalizedValue = this.normalizeOutput(config, value);
            const x = t * width;
            const y = height - (normalizedValue * height);
            points.push(`${x.toFixed(2)},${y.toFixed(2)}`);
        }
        
        return points.join(' ');
    }

    render() {
        const graphWidth = 200;
        const graphHeight = 150;
        const verticalInset = this.spectrum ? 16 : 0;
        const padding = 35;
        const strokeInset = 3;
        const innerWidth = graphWidth - padding * 2;
        const innerHeight = graphHeight - padding * 2;
        const curveWidth = innerWidth - strokeInset * 2;
        const curveHeight = innerHeight - strokeInset * 2;

        const curvePath = this.generateCurvePath(this.config, curveWidth, curveHeight);

        // Get hover position from controller based on current control type
        const hoverPosition = this.getHoverPositionFromController();

        // Calculate final output value if we have a hover position
        const outputValue = hoverPosition !== null ? this.calculateOutputValue(this.config, hoverPosition) : null;
        const controlLabel = this.spectrum && this.label
            ? `${this.label[0]}${this.label.slice(1).toLowerCase()} controlled by`
            : 'Controlled by:';

        return html`
                    <svg class="curve-svg" role="img" aria-label="${this.label || this.outputLabel} response curve"
                        viewBox="0 ${verticalInset} ${graphWidth} ${graphHeight - verticalInset * 2}">
                        <desc>Maps normalized input from 0 to 1 to ${this.outputLabel.toLowerCase()} from ${this.config.min} to ${this.config.max}.</desc>
                        <rect class="graph-bg" x="${padding}" y="${padding}"
                              width="${innerWidth}" height="${innerHeight}"
                              fill="var(--sketch-color-gray-100)" stroke="var(--sketch-color-gray-300)" stroke-width="1" />

                        <line class="axis" x1="${padding}" y1="${padding}"
                              x2="${padding}" y2="${graphHeight - padding}"
                              stroke="var(--sketch-color-gray-600)" stroke-width="1.5" />
                        <line class="axis" x1="${padding}" y1="${graphHeight - padding}"
                              x2="${graphWidth - padding}" y2="${graphHeight - padding}"
                              stroke="var(--sketch-color-gray-600)" stroke-width="1.5" />

                        <text class="axis-label" x="${padding - 8}" y="${graphHeight - padding + 4}"
                              font-size="10" fill="var(--sketch-color-gray-800)" text-anchor="end">${this.config.min.toFixed(1)}</text>
                        <text class="axis-label" x="${padding - 8}" y="${padding + 4}"
                              font-size="10" fill="var(--sketch-color-gray-800)" text-anchor="end">${this.config.max.toFixed(1)}</text>
                        <text class="axis-label" x="${padding - 12}" y="${padding + innerHeight / 2}"
                              font-size="10" fill="var(--sketch-color-gray-800)" text-anchor="middle"
                              transform="rotate(-90, ${padding - 12}, ${padding + innerHeight / 2})">${this.outputLabel}</text>

                        ${this.spectrum ? svg`
                            <text class="axis-label" x="${padding + strokeInset}" y="${graphHeight - padding + 14}"
                                text-anchor="middle">0</text>
                            <text class="axis-label" x="${graphWidth - padding - strokeInset}" y="${graphHeight - padding + 14}"
                                text-anchor="middle">1</text>
                        ` : ''}

                        <!-- Center line for central spread -->
                        ${this.config.spread === 'central' ? svg`
                            <line class="center-guide" x1="${padding + strokeInset + curveWidth / 2}"
                                  y1="${padding}"
                                  x2="${padding + strokeInset + curveWidth / 2}"
                                  y2="${graphHeight - padding}"
                                  stroke="var(--sketch-color-notice-fg)"
                                  stroke-width="1"
                                  stroke-dasharray="3,3"
                                  opacity="0.5" />
                        ` : ''}

                        <polyline class="curve-line" points="${curvePath}"
                            fill="none" stroke="${this.color}" stroke-width="2.5" stroke-linecap="round"
                            transform="translate(${padding + strokeInset}, ${padding + strokeInset})" />

                        <!-- Hover position indicator -->
                        ${hoverPosition !== null && outputValue !== null ? svg`
                            <line class="live-guide" x1="${padding + strokeInset + (hoverPosition * curveWidth)}"
                                  y1="${padding}"
                                  x2="${padding + strokeInset + (hoverPosition * curveWidth)}"
                                  y2="${graphHeight - padding}"
                                  stroke="var(--sketch-color-positive-fg)"
                                  stroke-width="2"
                                  opacity="0.6"
                                  stroke-dasharray="4,4" />

                            ${this.spectrum ? svg`
                                <circle class="curve-position"
                                    cx="${padding + strokeInset + hoverPosition * curveWidth}"
                                    cy="${padding + strokeInset + curveHeight * (1 - this.normalizeOutput(this.config, outputValue))}"
                                    r="2.5" />
                            ` : ''}

                            <!-- Output value label -->
                            <text class="live-value" x="${padding + strokeInset + (hoverPosition * curveWidth)}"
                                  y="${padding - 8}"
                                  text-anchor="middle"
                                  font-size="11"
                                  fill="var(--sketch-color-positive-fg)"
                                  font-weight="600">
                                ${outputValue.toFixed(3)}
                            </text>
                        ` : ''}
                    </svg>
                ${this.spectrum ? '' : html`<p class="curve-meta">Label: ${this.label} | Control: ${this.control}</p>`}
                
                <div class="controls-grid">
                    <div class="control-selector-top">
                        <${this.tags.label} class=${this.spectrum ? '' : 'control-selector-label'} for="field-1">${controlLabel}</${this.tags.label}>
                        <${this.tags.picker} class=${this.spectrum ? '' : 'sketch-select'} size=${this.spectrum ? 'xl' : 's'} .value=${this.control} @change=${this.handleControlChange} id="field-1" label=${controlLabel} aria-label=${controlLabel}>
                            <${this.tags.option} value="yaxis">Y-Axis Position</${this.tags.option}>
                            <${this.tags.option} value="pressure">Stylus Pressure</${this.tags.option}>
                            <${this.tags.option} value="tiltX">Tilt X</${this.tags.option}>
                            <${this.tags.option} value="tiltY">Tilt Y</${this.tags.option}>
                            <${this.tags.option} value="tiltXY">Tilt X+Y</${this.tags.option}>
                            <${this.tags.option} value="none">None (disabled)</${this.tags.option}>
                        </${this.tags.picker}>
                    </div>
                    
                    <div class="range-field">
                        <${this.tags.label} class=${this.spectrum ? '' : 'range-label'} for="field-2">Spread</${this.tags.label}>
                        <${this.tags.picker} class=${this.spectrum ? '' : 'sketch-select'} size=${this.spectrum ? 'xl' : 's'} .value=${this.config.spread}
                            @change=${(e: Event) => this.handleConfigChange('spread', fieldValue(e))} id="field-2" label="Spread" aria-label="Spread">
                            <${this.tags.option} value="direct">Direct</${this.tags.option}>
                            <${this.tags.option} value="inverse">Inverse</${this.tags.option}>
                            <${this.tags.option} value="central">Central</${this.tags.option}>
                        </${this.tags.picker}>
                    </div>
                    
                    <div class="range-field">
                        <${this.tags.label} class=${this.spectrum ? '' : 'range-label'} for="field-3">Min</${this.tags.label}>
                        <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} size=${this.spectrum ? 'xl' : 's'} .value=${numberValue(this.spectrum, this.config.min)} step="0.1"
                            @change=${(e: Event) => this.handleConfigChange('min', parseFloat(fieldValue(e)))} id="field-3" label="Min" aria-label="Min"></${this.tags.number}>
                    </div>
                    
                    <div class="range-field">
                        <${this.tags.label} class=${this.spectrum ? '' : 'range-label'} for="field-4">Max</${this.tags.label}>
                        <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} size=${this.spectrum ? 'xl' : 's'} .value=${numberValue(this.spectrum, this.config.max)} step="0.1"
                            @change=${(e: Event) => this.handleConfigChange('max', parseFloat(fieldValue(e)))} id="field-4" label="Max" aria-label="Max"></${this.tags.number}>
                    </div>
                    
                    <div class="range-field">
                        <${this.tags.label} class=${this.spectrum ? '' : 'range-label'} for="field-5">Curve</${this.tags.label}>
                        <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} size=${this.spectrum ? 'xl' : 's'} .value=${numberValue(this.spectrum, this.config.curve)} step="0.1" min="0.1"
                            @change=${(e: Event) => this.handleConfigChange('curve', parseFloat(fieldValue(e)))} id="field-5" label="Curve" aria-label="Curve"></${this.tags.number}>
                    </div>
                    
                    <div class="range-field">
                        <${this.tags.label} class=${this.spectrum ? '' : 'range-label'} for="field-6">Multiplier</${this.tags.label}>
                        <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} size=${this.spectrum ? 'xl' : 's'} .value=${numberValue(this.spectrum, this.config.multiplier)} step="0.1" min="0" max="2"
                            @change=${(e: Event) => this.handleConfigChange('multiplier', parseFloat(fieldValue(e)))} id="field-6" label="Multiplier" aria-label="Multiplier"></${this.tags.number}>
                    </div>
                </div>
        `;
    }
}

// Register custom element with HMR-safe check
if (!customElements.get('curve-visualizer')) {
    customElements.define('curve-visualizer', CurveVisualizer);
}

declare global {
    interface HTMLElementTagNameMap {
        'curve-visualizer': CurveVisualizer;
    }
}
