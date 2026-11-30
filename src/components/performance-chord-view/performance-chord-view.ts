import { LitElement, html, css } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { ActionRulesConfigData, ButtonId, GroupAction, GroupRule, TriggerType } from '../../models/action-rules.js';
import { chordModePrefersFlat, chordModeSemitones, resolveChordModeEntry, type ChordModeMap } from '../../models/chord-mode.js';
import { Note } from '../../models/note.js';
import type { ServerActionEvent } from '../../utils/strummer-websocket-client.js';
import '@spectrum-web-components/action-button/sp-action-button.js';
import '@spectrum-web-components/action-menu/sp-action-menu.js';
import '@spectrum-web-components/menu/sp-menu-item.js';
import '@spectrum-web-components/picker/sp-picker.js';
import type { ActionMenu } from '@spectrum-web-components/action-menu';
import type { Picker } from '@spectrum-web-components/picker';
import type { NumberField } from '@spectrum-web-components/number-field';
import '@spectrum-web-components/number-field/sp-number-field.js';
import type { Tabs } from '@spectrum-web-components/tabs';
import '@spectrum-web-components/tabs/sp-tabs.js';
import '@spectrum-web-components/tabs/sp-tab.js';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-view-list.js';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-column-two-a.js';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-view-column.js';

export interface PerformanceGroupActionChange {
  ruleId: string;
  action: GroupAction;
}

export type PerformanceControlChange =
  | { control: 'root' | 'mode'; value: string }
  | { control: 'pitch-offset'; value: number };

export interface PerformanceButtonTrigger {
  button: ButtonId;
  trigger: TriggerType;
}

@customElement('performance-chord-view')
export class PerformanceChordView extends LitElement {
  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
      color: var(--spectrum-neutral-content-color-default);
      font-family: var(--spectrum-sans-font-family-stack);
      font-size: var(--spectrum-body-size-s);
      line-height: var(--spectrum-body-line-height);
    }

    .toolbar, .mode-tabs, .layouts, .context, .chord-modes {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--spectrum-spacing-200);
    }

    .toolbar {
      justify-content: space-between;
      flex-shrink: 0;
      margin-bottom: var(--spectrum-spacing-200);
    }

    h1 { margin: 0; font-size: var(--spectrum-heading-size-s); }
    .root-control { display: flex; align-items: center; gap: var(--spectrum-spacing-100); }
    .context-controls { display: flex; flex-wrap: wrap; align-items: center; gap: var(--spectrum-spacing-200); }
    .octave-control { display: flex; align-items: center; gap: var(--spectrum-spacing-75); }
    .octave-control sp-number-field { width: 72px; min-width: 0; }
    sp-picker { min-width: 0; max-width: 100%; }

    /* Intentional performance touch-target exception to Spectrum's large scale. */
    sp-action-button, sp-action-menu, sp-picker {
      min-height: 48px;
      min-width: 48px;
      --mod-actionbutton-height: 48px;
      --mod-picker-block-size: 48px;
    }

    .layouts, .mode-tabs { gap: var(--spectrum-spacing-75); }
    .mode-tabs {
      min-width: 0;
      --mod-tabs-item-height: calc(48px + var(--mod-tabs-divider-size, var(--spectrum-border-width-200)));
      --mod-tabs-item-horizontal-spacing: var(--spectrum-spacing-400);
    }
    .layout-controls { margin-left: auto; }
    .layout-select { display: none; }
    .layouts sp-action-button, .layout-select { width: 48px; }

    .context {
      flex-shrink: 0;
      flex-direction: column;
      align-items: stretch;
      margin: var(--spectrum-spacing-200) 0 0;
      gap: var(--spectrum-spacing-100);
    }
    .context-controls > sp-picker { align-self: flex-start; }
    .chord-modes { gap: var(--spectrum-spacing-100); }
    .mode-pill {
      text-transform: capitalize;
    }
    .empty { flex-shrink: 0; color: var(--spectrum-neutral-subdued-content-color-default); padding: var(--spectrum-spacing-300) 0; }

    .grid {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      display: grid;
      align-content: start;
      grid-template-columns: repeat(var(--chord-columns, 3), minmax(0, 1fr));
      gap: var(--spectrum-spacing-200);
    }
    .mapping-panel {
      display: flex;
      flex: 1;
      min-height: 0;
      min-width: 0;
    }
    .grid.two-columns {
      column-gap: var(--sketch-form-column-gap, 24px);
    }

    .cell {
      position: relative;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      min-width: 0;
      min-height: 76px;
      padding: var(--spectrum-spacing-400) var(--spectrum-spacing-100) var(--spectrum-spacing-300);
      border: var(--spectrum-border-width-100) solid var(--spectrum-gray-400);
      border-radius: var(--spectrum-corner-radius-200);
      background: var(--spectrum-background-layer-2-color);
      text-align: center;
      overflow-wrap: anywhere;
      transition: background 750ms ease, color 750ms ease;
      width: 100%;
      height: 100%;
      box-sizing: border-box;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    .cell-item { min-width: 0; }
    .cell:disabled { cursor: default; }
    .cell:focus-visible { outline: 2px solid var(--sketch-color-focus); outline-offset: -3px; }

    .cell-key {
      position: absolute;
      top: var(--spectrum-spacing-75);
      right: var(--spectrum-spacing-100);
      max-width: calc(100% - 2 * var(--spectrum-spacing-100));
      font-family: var(--spectrum-code-font-family-stack);
      font-size: var(--spectrum-detail-size-s);
      font-weight: var(--spectrum-bold-font-weight);
      color: var(--spectrum-neutral-subdued-content-color-default);
    }

    .cell-degree { font-size: var(--spectrum-heading-size-l); font-weight: var(--spectrum-heading-sans-serif-font-weight); line-height: var(--spectrum-heading-line-height); }
    .cell-chord { margin-top: var(--spectrum-spacing-75); color: var(--spectrum-neutral-subdued-content-color-default); font-size: var(--spectrum-body-size-xs); }
    .cell.active {
      background: var(--system-action-button-background-color-selected);
      border-color: var(--spectrum-neutral-content-color-default);
      color: var(--system-action-button-content-color-selected);
      transition-duration: 50ms;
    }
    .cell.active :is(.cell-key, .cell-chord) { color: inherit; }
    .cell.unassigned { border-style: dashed; }
    .cell.unassigned:not(.active) { background: var(--spectrum-background-layer-1-color); }

    @media (max-width: 640px) {
      .mode-tabs { flex: 1; }
      .layouts { display: none; }
      .layout-select { display: inline-flex; }
      .toolbar {
        flex-wrap: nowrap;
        gap: var(--spectrum-spacing-100);
        margin-top: calc(-1 * var(--performance-content-block-padding, 16px));
        margin-inline: calc(-1 * var(--performance-content-inline-padding, 12px));
        padding-inline: var(--performance-content-inline-padding, 12px);
        background: var(--spectrum-background-layer-2-color);
      }
      .grid { gap: var(--spectrum-spacing-100); }
    }

    @media (prefers-reduced-motion: reduce) {
      .cell { transition: none; }
    }

    @media (max-height: 600px) {
      .toolbar { margin-bottom: var(--spectrum-spacing-100); }
      .context { margin-top: var(--spectrum-spacing-100); }
    }
  `;

  @property({ attribute: false }) actionRules: ActionRulesConfigData | null = null;
  @property({ attribute: false }) chordModes: ChordModeMap = {};
  @property({ attribute: false }) chordProgressions: Record<string, string[]> = {};
  @property({ type: String }) modeName = 'major';
  @property({ type: String }) root = 'C';
  @property({ type: Number }) octave = 4;
  @property({ type: Number }) pitchOffset = 0;
  @property({ type: Boolean }) connected = false;
  @property({ attribute: false }) pressedButtons: Set<ButtonId> = new Set();
  @property({ attribute: false }) activeAction: ServerActionEvent | null = null;

  @state() private columns: 1 | 2 | 3 = 3;
  private fixedActions = new Map<string, GroupAction>();

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('resize', this.closeLayoutMenu);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('resize', this.closeLayoutMenu);
  }

  private closeLayoutMenu = () => {
    const menu = this.renderRoot.querySelector<ActionMenu>('.layout-select');
    if (menu) menu.open = false;
  };

  private layoutIcon(columns: 1 | 2 | 3) {
    if (columns === 1) return html`<sp-icon-view-list slot="icon" aria-hidden="true"></sp-icon-view-list>`;
    if (columns === 2) return html`<sp-icon-column-two-a slot="icon" aria-hidden="true"></sp-icon-column-two-a>`;
    return html`<sp-icon-view-column slot="icon" aria-hidden="true"></sp-icon-view-column>`;
  }

  private renderLayoutButtons() {
    return ([1, 2, 3] as const).map(columns => {
      const label = columns === 1 ? 'List' : `${columns} columns`;
      return html`
        <sp-action-button type="button" toggles ?selected=${this.columns === columns}
          label=${label} title=${label} @change=${this.preserveSelection}
          @click=${() => { this.columns = columns; }}>${this.layoutIcon(columns)}</sp-action-button>
      `;
    });
  }

  private preserveSelection(event: Event) {
    event.preventDefault();
  }

  private get chordRule(): GroupRule | undefined {
    return this.actionRules?.groupRules.find(rule =>
      (rule.action.type === 'chord-mode' || rule.action.type === 'chord-progression') &&
      this.actionRules?.groups.some(group => group.id === rule.groupId));
  }

  private get usableProgressions(): string[] {
    return Object.keys(this.chordProgressions).filter(name => this.chordProgressions[name].length > 0);
  }

  private changeAction(rule: GroupRule, action: GroupAction) {
    if (!this.connected) return;
    this.dispatchEvent(new CustomEvent<PerformanceGroupActionChange>('group-action-change', {
      detail: { ruleId: rule.id, action }, bubbles: true, composed: true,
    }));
  }

  private selectMode(relative: boolean) {
    const rule = this.chordRule;
    if (!rule || !this.connected || relative === (rule.action.type === 'chord-mode')) return;
    if (relative) {
      if (!this.chordModes[this.modeName]?.length) return;
      this.fixedActions.set(rule.id, { ...rule.action });
      this.changeAction(rule, { type: 'chord-mode' });
    } else {
      const progression = this.usableProgressions[0];
      if (progression) this.setProgression(rule, progression);
    }
  }

  private selectProgression(event: Event) {
    const rule = this.chordRule;
    const picker = event.currentTarget as Picker;
    const progression = picker.value;
    // Configuration acknowledgements, not local picker selection, are authoritative.
    queueMicrotask(() => { picker.value = this.chordRule?.action.progression ?? ''; });
    if (!rule || !this.connected || !this.chordProgressions[progression]?.length) return;
    this.setProgression(rule, progression);
  }

  private setProgression(rule: GroupRule, progression: string) {
    const previous = rule.action.type === 'chord-progression' ? rule.action : this.fixedActions.get(rule.id);
    const action: GroupAction = { type: 'chord-progression', progression };
    if (previous?.octave !== undefined) action.octave = previous.octave;
    this.fixedActions.set(rule.id, action);
    this.changeAction(rule, action);
  }

  private get effectiveRoot() {
    const index = Note.indexOfNotation(this.root);
    return index < 0 ? this.root : Note.notationAtIndex(
      ((index + this.pitchOffset) % 12 + 12) % 12, this.root.includes('b'));
  }

  private get effectiveOctave() {
    const rule = this.chordRule;
    const base = rule?.action.type === 'chord-progression' ? rule.action.octave ?? this.octave : this.octave;
    const rootIndex = rule?.action.type === 'chord-mode' ? Math.max(0, Note.indexOfNotation(this.root)) : 0;
    return base + Math.floor((rootIndex + this.pitchOffset) / 12);
  }

  private changeControl(detail: PerformanceControlChange) {
    if (!this.connected) return;
    this.dispatchEvent(new CustomEvent<PerformanceControlChange>('performance-control-change', {
      detail, bubbles: true, composed: true,
    }));
  }

  private selectRoot(event: Event) {
    const picker = event.currentTarget as Picker;
    const value = picker.value;
    queueMicrotask(() => { picker.value = this.effectiveRoot; });
    const index = Note.indexOfNotation(value);
    if (index < 0 || value === this.effectiveRoot) return;
    const root = Note.notationAtIndex(((index - this.pitchOffset) % 12 + 12) % 12, value.includes('b'));
    this.changeControl({ control: 'root', value: root });
  }

  private selectChordMode(mode: string) {
    if (mode !== this.modeName && this.chordModes[mode]?.length) {
      this.changeControl({ control: 'mode', value: mode });
    }
  }

  private selectOctave(value: number) {
    if (!Number.isInteger(value) || value < 0 || value > 8 || value === this.effectiveOctave) return;
    this.changeControl({ control: 'pitch-offset', value: this.pitchOffset + (value - this.effectiveOctave) * 12 });
  }

  private triggerButton(rule: GroupRule, button: ButtonId) {
    if (!this.connected) return;
    this.dispatchEvent(new CustomEvent<PerformanceButtonTrigger>('performance-button-trigger', {
      detail: { button, trigger: rule.trigger ?? 'release' }, bubbles: true, composed: true,
    }));
  }

  private renderOctaveControl() {
    return html`
      <div class="octave-control" role="group" aria-label="Octave">
        <span id="octave-label">Octave</span>
        <sp-action-button type="button" label="Lower octave" title="Lower octave"
          ?disabled=${!this.connected || this.effectiveOctave <= 0}
          @click=${() => this.selectOctave(this.effectiveOctave - 1)}>-</sp-action-button>
        <sp-number-field label="Octave" aria-label="Octave" aria-labelledby="octave-label"
          hide-stepper min="0" max="8" step="1" .value=${this.effectiveOctave} ?disabled=${!this.connected}
          @change=${(event: Event) => {
            const field = event.currentTarget as NumberField;
            this.selectOctave(field.value);
            queueMicrotask(() => { field.value = this.effectiveOctave; });
          }}></sp-number-field>
        <sp-action-button type="button" label="Raise octave" title="Raise octave"
          ?disabled=${!this.connected || this.effectiveOctave >= 8}
          @click=${() => this.selectOctave(this.effectiveOctave + 1)}>+</sp-action-button>
      </div>
    `;
  }

  private chordLabel(chord: string, octave: number, preferFlat: boolean): string {
    const root = chord.match(/^[A-G][#b]?/)?.[0];
    if (!root || Note.indexOfNotation(root) < 0) return `Invalid chord: ${chord}`;
    const shifted = Note.indexOfNotation(root) + this.pitchOffset;
    const notation = Note.notationAtIndex(((shifted % 12) + 12) % 12, preferFlat);
    return `${notation}${chord.slice(root.length)} (oct ${octave + Math.floor(shifted / 12)})`;
  }

  private isActive(rule: GroupRule, button: ButtonId, index: number): boolean {
    if (!this.connected) return false;
    if (this.pressedButtons.has(button)) return true;
    const action = this.activeAction;
    if (!action || (action.ruleId && action.ruleId !== rule.id)) return false;
    if (action.button) return action.button === button;
    return rule.action.type === 'chord-mode'
      ? action.action === 'set-chord-from-mode' && action.params[0] === index
      : action.action === 'set-chord-in-progression' &&
        action.params[0] === rule.action.progression && action.params[1] === index;
  }

  render() {
    const rule = this.chordRule;
    const group = this.actionRules?.groups.find(group => group.id === rule?.groupId);
    const relative = rule?.action.type === 'chord-mode';
    const entries = this.chordModes[this.modeName] ?? [];
    const progressionNames = Object.keys(this.chordProgressions);
    const progression = this.chordProgressions[rule?.action.progression ?? ''] ?? [];
    const rootIndex = Note.indexOfNotation(this.root);
    const effectiveRoot = this.effectiveRoot;
    const rootNames = [...new Set([...Note.sharpNotations, ...Note.flatNotations, effectiveRoot])]
      .sort((a, b) => Note.indexOfNotation(a) - Note.indexOfNotation(b));

    return html`
      <div class="toolbar">
        ${rule && group ? html`
          <sp-tabs class="mode-tabs" label="Chord mode" .enableTabsScroll=${true}
            .selected=${relative ? 'harmonics' : 'progressions'}
            @change=${(event: Event) => {
              event.preventDefault();
              this.selectMode((event.currentTarget as Tabs).selected === 'harmonics');
            }}>
            <sp-tab value="harmonics" id="harmonics-tab" aria-controls="chord-mappings" ?selected=${relative}
              title=${!this.connected ? 'Connect to the backend to change modes'
                : !relative && entries.length === 0 ? 'Configure a chord mode in the dashboard to enable Harmonics'
                  : 'Root-relative chords; mode changes are saved to the configuration'}
              ?disabled=${!this.connected || (!relative && entries.length === 0)}
              >Harmonics</sp-tab>
            <sp-tab value="progressions" id="progressions-tab" aria-controls="chord-mappings" ?selected=${!relative}
              title=${!this.connected ? 'Connect to the backend to change modes'
                : relative && this.usableProgressions.length === 0 ? 'Add a chord progression in the dashboard to enable Progressions'
                  : 'Fixed progression chords; mode changes are saved to the configuration'}
              ?disabled=${!this.connected || (relative && this.usableProgressions.length === 0)}
              >Progressions</sp-tab>
          </sp-tabs>
        ` : html`<h1>Chords</h1>`}
        <div class="layout-controls">
          <div class="layouts" role="group" aria-label="Chord layout">
            ${this.renderLayoutButtons()}
          </div>
          <sp-action-menu quiet force-popover placement="bottom-end" class="layout-select" label="Chord layout"
            selects="single" .value=${String(this.columns)}
            title=${`Chord layout: ${this.columns === 1 ? 'List' : `${this.columns} columns`}`}
            @change=${(event: Event) => {
              const value = Number((event.currentTarget as ActionMenu).value);
              if (value === 1 || value === 2 || value === 3) this.columns = value;
            }}>
            ${this.layoutIcon(this.columns)}
            ${([1, 2, 3] as const).map(columns => html`
              <sp-menu-item value=${String(columns)} aria-label=${columns === 1 ? 'List' : `${columns} columns`}
                title=${columns === 1 ? 'List' : `${columns} columns`}>
                ${this.layoutIcon(columns)}
              </sp-menu-item>
            `)}
          </sp-action-menu>
        </div>
      </div>
      ${rule && group ? html`
        ${relative && entries.length === 0 ? html`<p class="empty" role="status">No chords configured for mode "${this.modeName}".</p>` : ''}
        ${!relative && progression.length === 0 ? html`<p class="empty" role="status">The selected progression is missing or empty.</p>` : ''}
        <div class="mapping-panel" id="chord-mappings" role="tabpanel" aria-labelledby=${relative ? 'harmonics-tab' : 'progressions-tab'}>
        <div class=${this.columns === 2 ? 'grid two-columns' : 'grid'} role="list" aria-label="Configured chord mappings" tabindex="0" style=${`--chord-columns: ${this.columns}`}>
          ${group.buttons.map((button, index) => {
            const entry = relative ? resolveChordModeEntry(entries[index]) : null;
            const chord = relative
              ? entry && rootIndex >= 0
                ? `${Note.notationAtIndex((rootIndex + chordModeSemitones(entry)) % 12, chordModePrefersFlat(entry, this.root))}${entry.chordSuffix}` : null
              : progression.length ? progression[index % progression.length] : null;
            const preferFlat = entry ? chordModePrefersFlat(entry, effectiveRoot) : Boolean(chord?.match(/^[A-G]b/));
            const octave = relative ? this.octave : rule.action.octave ?? this.octave;
            return html`
              <div role="listitem" class="cell-item">
                <button type="button" class="cell ${this.isActive(rule, button, index) ? 'active' : ''} ${!chord ? 'unassigned' : ''}"
                  ?disabled=${!this.connected || !chord}
                  @click=${() => { if (chord) this.triggerButton(rule, button); }}>
                  <span class="cell-key">${button.slice(button.indexOf(':') + 1)}</span>
                  <span class="cell-degree">${relative ? entry?.display ?? 'Unassigned' : chord ?? 'Unassigned'}</span>
                  <span class="cell-chord">${chord ? this.chordLabel(chord, octave, preferFlat) : 'No chord at this position'}</span>
                </button>
              </div>
            `;
          })}
        </div>
        </div>
        ${group.buttons.length === 0 ? html`<p class="empty">No buttons in this group.</p>` : ''}
        <div class="context">
          <div class="context-controls">
          ${relative ? html`
            <div class="root-control">
              <span id="root-label">Root</span>
              <sp-picker label="Root" aria-label="Root" aria-labelledby="root-label" .value=${effectiveRoot}
                ?disabled=${!this.connected} @change=${this.selectRoot}
                title="Change the harmonic root">
                ${rootNames.map(root => html`
                  <sp-menu-item value=${root}>${root}</sp-menu-item>
                `)}
              </sp-picker>
            </div>
          ` : html`
            <sp-picker label="Progression" aria-label="Progression" ?disabled=${!this.connected}
              .value=${rule.action.progression ?? ''}
              @change=${this.selectProgression}>
              ${rule.action.progression && !progressionNames.includes(rule.action.progression) ? html`
                <sp-menu-item value=${rule.action.progression} disabled>${rule.action.progression} (missing)</sp-menu-item>
              ` : ''}
              ${progressionNames.map(name => html`
                <sp-menu-item value=${name}
                  ?disabled=${this.chordProgressions[name].length === 0}>${name}</sp-menu-item>
              `)}
            </sp-picker>
          `}
            ${this.renderOctaveControl()}
          </div>
          ${relative ? html`
            <div class="chord-modes" role="group" aria-label="Harmonic chord modes">
              ${Object.keys(this.chordModes).map(mode => html`
                <sp-action-button type="button" toggles class="mode-pill ${mode === this.modeName ? 'current' : ''}"
                  ?selected=${mode === this.modeName} @change=${this.preserveSelection}
                  ?disabled=${!this.connected || !this.chordModes[mode].length}
                  @click=${() => this.selectChordMode(mode)}
                  title="Change to ${mode} chords">${mode}</sp-action-button>
              `)}
            </div>
          ` : ''}
        </div>
      ` : html`
        <p class="empty">No chord button group configured. Add a chord-mode or chord-progression group rule in the dashboard.</p>
        <div class="context"><div class="context-controls">${this.renderOctaveControl()}</div></div>
      `}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'performance-chord-view': PerformanceChordView;
  }
}
