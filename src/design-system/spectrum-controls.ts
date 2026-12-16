import { css } from 'lit';
import { html, literal } from 'lit/static-html.js';
import { Textfield } from '@spectrum-web-components/textfield';
import { NumberField } from '@spectrum-web-components/number-field';
import { Picker } from '@spectrum-web-components/picker';
import { Checkbox } from '@spectrum-web-components/checkbox';
import { Switch } from '@spectrum-web-components/switch';
import type { Tabs } from '@spectrum-web-components/tabs';
import '@spectrum-web-components/button/sp-button.js';
import '@spectrum-web-components/action-button/sp-action-button.js';
import '@spectrum-web-components/textfield/sp-textfield.js';
import '@spectrum-web-components/number-field/sp-number-field.js';
import '@spectrum-web-components/checkbox/sp-checkbox.js';
import '@spectrum-web-components/switch/sp-switch.js';
import '@spectrum-web-components/picker/sp-picker.js';
import '@spectrum-web-components/menu/sp-menu-item.js';
import '@spectrum-web-components/field-label/sp-field-label.js';
import '@spectrum-web-components/help-text/sp-help-text.js';
import '@spectrum-web-components/dialog/sp-dialog-wrapper.js';
import '@spectrum-web-components/overlay/sp-overlay.js';
import '@spectrum-web-components/tabs/sp-tabs.js';
import '@spectrum-web-components/tabs/sp-tab.js';
import './components/sketch-tabs-overflow.js';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-add.js';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-edit.js';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-delete.js';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-close.js';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-chevron-left.js';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-chevron-up.js';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-chevron-down.js';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-refresh.js';

const legacyTags = {
  button: literal`sketch-button`, action: literal`button`,
  quietButton: literal`sketch-button`,
  text: literal`input`, number: literal`input`, checkbox: literal`input`,
  switch: literal`sketch-switch`, picker: literal`select`, option: literal`option`,
  label: literal`label`, textarea: literal`textarea`,
};
const spectrumTags = {
  button: literal`sp-button`, action: literal`sp-action-button`,
  quietButton: literal`sp-action-button`,
  text: literal`sp-textfield`, number: literal`sp-number-field`, checkbox: literal`sp-checkbox`,
  switch: literal`sp-switch`, picker: literal`sp-picker`, option: literal`sp-menu-item`,
  label: literal`sp-field-label`, textarea: literal`sp-textfield`,
};

// Static tag choices let shared editors keep their legacy dashboard rendering.
export const controlTags = (spectrum: boolean) => spectrum ? spectrumTags : legacyTags;

export function fieldValue(event: Event): string {
  const field = event.currentTarget;
  if (field instanceof NumberField) return Number.isNaN(field.value) ? '' : String(field.value);
  if (field instanceof Textfield || field instanceof Picker ||
      field instanceof HTMLInputElement || field instanceof HTMLSelectElement ||
      field instanceof HTMLTextAreaElement) return field.value;
  throw new TypeError('Expected a text, number, or picker control.');
}

export function fieldChecked(event: Event): boolean {
  const field = event.currentTarget;
  if (field instanceof Checkbox || field instanceof Switch || field instanceof HTMLInputElement ||
      (field instanceof HTMLElement && field.localName === 'sketch-switch' && 'checked' in field)) {
    return Boolean(field.checked);
  }
  throw new TypeError('Expected a checkbox or switch control.');
}

export const numberValue = (spectrum: boolean, value: unknown) =>
  spectrum ? value === '' || value === null ? NaN : Number(value) : value;

const icons = {
  add: literal`sp-icon-add`, edit: literal`sp-icon-edit`, delete: literal`sp-icon-delete`,
  close: literal`sp-icon-close`, 'arrow-left': literal`sp-icon-chevron-left`,
};
export function controlIcon(spectrum: boolean, name: keyof typeof icons) {
  if (!spectrum) return html`<sketch-icon slot="icon" name=${name}></sketch-icon>`;
  const tag = icons[name];
  return html`<${tag} slot="icon" aria-hidden="true"></${tag}>`;
}

export function viewNavigation<T extends string>(
  className: string, label: string, items: readonly { id: T; label: string }[],
  selected: T, select: (value: T) => void, panelId?: string,
) {
  const change = (event: Event) => {
    const value = (event.currentTarget as Tabs).selected;
    const item = items.find(item => item.id === value);
    if (!item) throw new RangeError(`Unknown view: ${value}`);
    if (item.id !== selected) select(item.id);
  };
  return html`
    <nav aria-label=${label} class="${className} performance-view-navigation">
      <sketch-tabs-overflow>
        <sp-tabs class="view-tabs" label=${label} .enableTabsScroll=${true} .selected=${selected} @change=${change}>
          ${items.map(item => html`
            <sp-tab id="${className}-${item.id}-tab" value=${item.id}
              ?selected=${selected === item.id}
              aria-controls=${panelId ?? `${className}-${item.id}-panel`}>${item.label}</sp-tab>
          `)}
        </sp-tabs>
      </sketch-tabs-overflow>
    </nav>
  `;
}

export function confirmationDialog(open: boolean, headline: string, message: string, confirmLabel: string,
  confirm: () => void, cancel: () => void, trigger: HTMLElement | null) {
  return html`
    <sp-overlay type="modal" .open=${open} .triggerElement=${trigger} @sp-closed=${cancel}>
      <sp-dialog-wrapper headline=${headline} confirm-label=${confirmLabel} cancel-label="Cancel"
        @confirm=${confirm} @cancel=${cancel}>
        ${message}
      </sp-dialog-wrapper>
    </sp-overlay>
  `;
}

export const spectrumFormStyles = css`
  :host([spectrum]) {
    font-family: var(--spectrum-sans-font-family-stack);
    font-size: var(--spectrum-body-size-s);
    line-height: var(--spectrum-body-line-height);
    color: var(--spectrum-neutral-content-color-default);
  }
  :host([spectrum]) sp-picker,
  :host([spectrum]) sp-textfield,
  :host([spectrum]) sp-number-field {
    width: 100%;
    min-width: 0;
    max-width: 100%;
  }
  :host([spectrum]) sp-field-label {
    color: var(--spectrum-neutral-content-color-default);
  }
  :host([spectrum]) .form-field,
  :host([spectrum]) .range-field,
  :host([spectrum]) .row {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: var(--spectrum-spacing-75);
  }
  :host([spectrum]) .rules-list,
  :host([spectrum]) .device-list {
    max-height: none;
    overflow: visible;
  }
  :host([spectrum]) .form-body,
  :host([spectrum]) .form,
  :host([spectrum]) .creator-container,
  :host([spectrum]) .container {
    gap: var(--spectrum-spacing-200);
    font-size: var(--spectrum-body-size-s);
  }
  :host([spectrum]) .button-chip,
  :host([spectrum]) .option-button,
  :host([spectrum]) .detect-btn {
    padding: 0;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
  }
  :host([spectrum]) .button-chip.selected,
  :host([spectrum]) .option-button.selected,
  :host([spectrum]) .detect-btn.active {
    background: none;
    border: none;
    color: inherit;
  }
  :host([spectrum]) .option-button:hover,
  :host([spectrum]) .option-button:active,
  :host([spectrum]) .option-button:disabled,
  :host([spectrum]) .option-button:disabled:hover {
    background: none;
    border: none;
    color: inherit;
    transform: none;
    opacity: 1;
  }
  :host([spectrum]) .detect-btn.active .dot {
    background: var(--spectrum-positive-color-900);
    animation: none;
  }
  :host([spectrum]) .button-group,
  :host([spectrum]) .actions,
  :host([spectrum]) .form-actions,
  :host([spectrum]) .action-buttons,
  :host([spectrum]) .listening-row,
  :host([spectrum]) .progression-input-group {
    flex-wrap: wrap;
    gap: var(--spectrum-spacing-100);
  }
  :host([spectrum]) .button-row { flex-wrap: wrap; }
  :host([spectrum]) .rule-top-row { flex-wrap: wrap; }
  :host([spectrum]) .action-buttons { gap: var(--spectrum-spacing-100); margin: 0; }
  :host([spectrum]) .form-actions { margin-top: var(--spectrum-spacing-200); }
  :host([spectrum]) .controls-grid { gap: var(--spectrum-spacing-200); }
  :host([spectrum]) .controls-grid,
  :host([spectrum]) .form-body,
  :host([spectrum]) .panels-row,
  :host([spectrum]) .status {
    column-gap: var(--sketch-form-column-gap, 24px);
  }
  :host([spectrum]) .control-selector-top { align-items: stretch; }
  :host([spectrum]) .option-button { min-width: 48px; }
  :host([spectrum]) .button-row sp-textfield { flex: 1; min-width: 120px; }
  :host([spectrum]) .section-title,
  :host([spectrum]) .section-label,
  :host([spectrum]) .builder-label,
  :host([spectrum]) .preview-label {
    text-transform: none;
    letter-spacing: normal;
    font-size: var(--spectrum-heading-size-xs);
  }
  :host([spectrum]) .device-item,
  :host([spectrum]) .device-item.connected,
  :host([spectrum]) .device-item.loopback,
  :host([spectrum]) .rule-type-badge,
  :host([spectrum]) .virtual-badge {
    background: var(--spectrum-background-layer-2-color);
    color: var(--spectrum-neutral-content-color-default);
    border-color: var(--spectrum-gray-400);
  }
  :host([spectrum]) .loopback-banner,
  :host([spectrum]) .notice {
    background: var(--spectrum-background-layer-2-color);
    color: var(--spectrum-neutral-content-color-default);
    border: var(--spectrum-border-width-100) solid var(--spectrum-gray-400);
    border-radius: var(--spectrum-corner-radius-100);
    font-size: var(--spectrum-body-size-s);
  }
  :host([spectrum]) .loopback-banner strong,
  :host([spectrum]) .device-item.loopback .device-name,
  :host([spectrum]) .device-item.loopback .device-index,
  :host([spectrum]) .device-item.loopback .passthrough-label {
    color: var(--spectrum-neutral-content-color-default);
  }
  :host([spectrum]) .hint,
  :host([spectrum]) .listening-hint,
  :host([spectrum]) .rule-action,
  :host([spectrum]) .device-index { font-size: var(--spectrum-body-size-xs); }
`;
