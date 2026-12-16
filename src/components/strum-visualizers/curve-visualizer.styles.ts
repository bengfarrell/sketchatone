import { css } from 'lit';

export const styles = css`
    :host {
        display: flex;
        flex-direction: column;
        gap: 12px;
    }

    .controls-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px 16px;
    }

    .control-selector-top {
        display: flex;
        flex-direction: column;
        gap: 4px;
        grid-column: span 2;
    }

    .control-selector-label {
        font-size: 11px;
        color: var(--sketch-color-gray-700);
        font-weight: 500;
    }

    .control-selector-top select.sketch-select {
        width: 100%;
    }

    .range-field {
        display: flex;
        flex-direction: column;
        gap: 4px;
    }

    .range-label {
        font-size: 11px;
        color: var(--sketch-color-gray-700);
        font-weight: 500;
    }

    .range-field input.sketch-input,
    .range-field select.sketch-select {
        width: 100%;
    }

    .graph-bg {
        fill: var(--sketch-color-gray-100);
        stroke: var(--sketch-color-gray-300);
        stroke-width: 1;
    }

    .axis {
        stroke: var(--sketch-color-gray-600);
        stroke-width: 1.5;
    }

    .axis-label {
        font-size: 10px;
        fill: var(--sketch-color-gray-800);
    }

    .curve-line {
        fill: none;
        stroke-linecap: round;
        stroke-linejoin: round;
    }

    .curve-svg {
        width: 100%;
        height: auto;
        display: block;
    }

    .curve-meta {
        font-size: 12px;
        color: var(--sketch-color-gray-700);
        margin: 0;
    }

    :host([spectrum]) .curve-svg {
        max-height: 200px;
        font-family: var(--spectrum-sans-font-family-stack);
    }

    :host([spectrum]) .curve-svg :is(rect, line, polyline, circle) {
        vector-effect: non-scaling-stroke;
    }

    :host([spectrum]) .graph-bg {
        fill: var(--spectrum-background-layer-2-color);
        stroke: var(--spectrum-gray-300);
        stroke-width: 1;
    }

    :host([spectrum]) .axis {
        stroke: var(--spectrum-gray-400);
        stroke-width: 1;
    }

    :host([spectrum]) .axis-label {
        fill: var(--spectrum-neutral-subdued-content-color-default);
    }

    :host([spectrum]) .curve-line {
        stroke: var(--spectrum-accent-content-color-default);
        stroke-width: 1.75;
    }

    :host([spectrum]) .center-guide {
        stroke: var(--spectrum-gray-400);
        stroke-width: 1;
        opacity: 1;
    }

    :host([spectrum]) .live-guide {
        stroke: var(--spectrum-accent-content-color-default);
        stroke-width: 1;
        opacity: 0.6;
    }

    :host([spectrum]) .live-value {
        fill: var(--spectrum-accent-content-color-default);
        font-size: 10px;
        font-weight: 500;
    }

    :host([spectrum]) .curve-position {
        fill: var(--spectrum-background-layer-2-color);
        stroke: var(--spectrum-accent-content-color-default);
        stroke-width: 1.75;
    }

    :host([spectrum]) .controls-grid {
        box-sizing: border-box;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        /* Keep Spectrum's outward focus rings inside the scrollable panel. */
        padding: 4px;
    }

    :host([spectrum]) .range-field,
    :host([spectrum]) .control-selector-top {
        min-width: 0;
    }

    @media (max-width: 640px) {
        :host([spectrum]:not([compact])) {
            height: 100%;
            gap: var(--spectrum-spacing-100);
        }

        :host([spectrum]:not([compact])) .curve-svg {
            min-height: 120px;
        }

        :host([spectrum]:not([compact])) .controls-grid {
            flex-shrink: 0;
            gap: var(--spectrum-spacing-100);
            column-gap: var(--sketch-form-column-gap, 24px);
        }

        :host([spectrum]:not([compact])) .range-field {
            gap: var(--spectrum-spacing-50);
        }
    }

    /* Compact layout: SVG on the left, controls on the right.
       Used by sketchatone-dashboard when running with ?compact=1 on small
       displays (e.g. 800x480 Raspberry Pi). */
    :host([compact]) {
        flex-direction: row;
        align-items: stretch;
        gap: 12px;
    }

    :host([compact]) .curve-svg {
        flex: 0 0 auto;
        width: auto;
        height: auto;
        max-height: 100%;
        max-width: 50%;
        align-self: center;
    }

    :host([compact]) .curve-meta {
        display: none;
    }

    :host([compact]) .controls-grid {
        flex: 1 1 0;
        min-width: 0;
        align-content: start;
    }
`;
