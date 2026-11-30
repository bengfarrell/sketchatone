/**
 * Action Rules Configuration Component
 * 
 * A compact, rule-based UI for configuring button-to-action mappings.
 * Supports:
 * - Individual button rules with triggers (press/release/hold)
 * - Button groups for chord progressions
 * - Startup rules (button-less actions)
 * - Button detection for easy setup
 */

import { LitElement, PropertyValues, nothing } from 'lit';

import { html } from 'lit/static-html.js';
import { controlTags, controlIcon, fieldValue, numberValue, spectrumFormStyles } from '../../design-system/spectrum-controls.js';
import { customElement, property, state } from 'lit/decorators.js';
import { formStyles } from '../../design-system/form-styles.js';
import '../../design-system/components/sketch-button.js';
import '../../design-system/components/sketch-icon.js';
import { live } from 'lit/directives/live.js';
import { cache } from 'lit/directives/cache.js';
import { repeat } from 'lit/directives/repeat.js';
import { styles } from './action-rules-config.styles.js';
import {
  ActionRulesConfig,
  ActionRule,
  ButtonGroup,
  GroupRule,
  StartupRule,
  ButtonId,
  TriggerType,
  GroupAction,
  GroupActionType,
  generateRuleId,
} from '../../models/action-rules.js';
import { ActionDefinition } from '../../core/actions.js';
import { getAllChordProgressionNames } from '../../models/strummer-features.js';
import { Note } from '../../models/note.js';
import type { ChordModeMap } from '../../models/chord-mode.js';

// Root note options for scale picker (chromatic, sharp notation)
const ROOT_NOTE_OPTIONS: { value: string; label: string }[] = Note.sharpNotations.map((n) => ({ value: n, label: n }));

// Scale type options for scale picker (derived from Note.scaleIntervals)
const SCALE_TYPE_OPTIONS: { value: string; label: string }[] = Object.keys(Note.scaleIntervals).map((k) => ({ value: k, label: k }));

// Import Spectrum components


/**
 * Parameter definition for actions
 */
interface ParamDef {
  key: string;
  label: string;
  type: 'number' | 'text' | 'select';
  min?: number;
  max?: number;
  step?: number;
  defaultValue: unknown;
  options?: { value: string; label: string }[];
}

/**
 * Action definition with optional parameters
 */
interface ActionDef {
  value: string;
  label: string;
  params?: ParamDef[];
}

type FormMode = 'none' | 'add-action' | 'edit-action' | 'add-group' | 'edit-group';
type ActionTargetType = 'button' | 'group' | 'startup';

@customElement('action-rules-config')
export class ActionRulesConfigComponent extends LitElement {

  @property({ type: Boolean, reflect: true })
  spectrum = false;

  private get tags() { return controlTags(this.spectrum); }

  static styles = [formStyles, styles, spectrumFormStyles];

  @property({ type: Object })
  config?: ActionRulesConfig;

  /** Display mode: 'all' shows both panels, 'actions' shows only actions, 'groups' shows only groups */
  @property({ type: String })
  mode: 'all' | 'actions' | 'groups' = 'all';

  /** Set of currently pressed button IDs for visual feedback */
  @property({ type: Object })
  pressedButtons: Set<ButtonId> = new Set();

  /** HID scan codes for auxiliary tablet buttons the user has already observed
   * (either currently pressed or referenced by loaded rules/groups). Shown in the
   * button dropdown alongside stylus buttons so users can edit existing bindings
   * without having to re-detect the physical press. */
  @property({ type: Object })
  knownAuxCodes: Set<number> = new Set();

  /** Normalized keyboard characters the user has already observed. Shown in the
   * button dropdown alongside tablet buttons so `key:<char>` bindings can be
   * edited without having to re-press the key. */
  @property({ type: Object })
  knownKeys: Set<string> = new Set();

  /** Map from button ID (e.g. "code:66049", "key:a") to a friendly display
   * label. When a mapping is present, the UI shows the friendly name in chips
   * and dropdown options instead of the raw identifier. */
  @property({ type: Object })
  buttonLabels: Record<string, string> = {};

  /** Whether stylus has primary button */
  @property({ type: Boolean })
  hasPrimaryButton: boolean = true;

  /** Whether stylus has secondary button */
  @property({ type: Boolean })
  hasSecondaryButton: boolean = true;

  /** Chord progressions from config */
  @property({ type: Object })
  chordProgressions: Record<string, string[]> = {};

  /** Chord modes from config */
  @property({ type: Object })
  chordModes: ChordModeMap = {};

  /** Map of triggered action rule IDs to timestamps (for status dot display) */
  @property({ type: Object })
  triggeredActions: Map<string, number> = new Map();

  @state()
  private formMode: FormMode = 'none';

  @state()
  private editingId: string | null = null;

  // Unified action form state
  @state()
  private formTargetType: ActionTargetType = 'button';

  @state()
  private formButton: ButtonId = 'button:primary';

  @state()
  private formGroupId: string = '';

  @state()
  private formAction: string = 'none';

  @state()
  private formTrigger: TriggerType = 'release';

  @state()
  private formName: string = '';

  @state()
  private formParams: unknown[] = [];

  // Group action specific
  @state()
  private formGroupActionType: GroupActionType = 'chord-progression';

  @state()
  private formGroupProgression: string = 'c-major-pop';

  // Optional octave override for chord-progression. null means "use pitch state".
  @state()
  private formGroupOctave: number | null = null;

  @state()
  private formGroupTrigger: TriggerType = 'release';

  // Form state for groups (just name and buttons)
  @state()
  private formGroupName: string = '';

  @state()
  private formGroupButtons: ButtonId[] = [];

  @state()
  private draggedGroupButton: ButtonId | null = null;

  @state()
  private groupDropTarget: { button: ButtonId; after: boolean } | null = null;

  // Get progression names from config
  private get progressionNames(): string[] {
    return getAllChordProgressionNames(this.chordProgressions);
  }

  // Available actions
  private readonly actions: ActionDef[] = [
    { value: 'none', label: 'None' },
    {
      value: 'toggle-repeater',
      label: 'Toggle Note Repeater',
      params: [
        { key: 'pressureMultiplier', label: 'Pressure Multiplier', type: 'number', min: 0.1, max: 10, step: 0.1, defaultValue: 2.0 },
        { key: 'frequencyMultiplier', label: 'Frequency Multiplier', type: 'number', min: 0.1, max: 10, step: 0.1, defaultValue: 1.5 },
      ],
    },
    {
      value: 'toggle-transpose',
      label: 'Toggle Transpose',
      params: [{ key: 'semitones', label: 'Semitones', type: 'number', min: -24, max: 24, step: 1, defaultValue: 12 }],
    },
    {
      value: 'transpose',
      label: 'Transpose',
      params: [{ key: 'semitones', label: 'Semitones', type: 'number', min: -24, max: 24, step: 1, defaultValue: 12 }],
    },
    {
      value: 'set-strum-chord',
      label: 'Set Strum Chord',
      params: [
        { key: 'chord', label: 'Chord', type: 'text', defaultValue: 'C' },
        { key: 'octave', label: 'Octave', type: 'number', min: 0, max: 8, step: 1, defaultValue: 4 },
      ],
    },
    {
      value: 'set-strum-scale',
      label: 'Set Strum Scale',
      params: [
        { key: 'root', label: 'Root Note', type: 'select', defaultValue: 'C', options: ROOT_NOTE_OPTIONS },
        { key: 'scaleType', label: 'Scale Type', type: 'select', defaultValue: 'major', options: SCALE_TYPE_OPTIONS },
        { key: 'octave', label: 'Octave', type: 'number', min: 0, max: 8, step: 1, defaultValue: 4 },
      ],
    },
    {
      value: 'set-group-progression',
      label: 'Set Group Progression',
      params: [
        { key: 'groupId', label: 'Group ID', type: 'text', defaultValue: '' },
        {
          key: 'progression',
          label: 'Progression',
          type: 'select',
          defaultValue: 'c-major-pop',
          // Note: Options are populated dynamically from config in renderParamFields()
          options: [],
        },
      ],
    },
    {
      value: 'cycle-chord-mode',
      label: 'Cycle Chord Mode',
      params: [
        {
          key: 'direction',
          label: 'Direction',
          type: 'select',
          defaultValue: '1',
          options: [
            { label: 'Next', value: '1' },
            { label: 'Previous', value: '-1' },
          ],
        },
      ],
    },
  ];

  updated(changedProperties: PropertyValues) {
    super.updated(changedProperties);

    // Notify parent when form open/close state or title changes so the
    // host can swap the panel header (e.g., show back button + form title).
    if (changedProperties.has('formMode') || changedProperties.has('formTargetType')) {
      const open = this.formMode !== 'none';
      this.dispatchEvent(new CustomEvent('form-state-change', {
        detail: { open, title: open ? this.getFormTitle() : '' },
        bubbles: true,
        composed: true,
      }));
    }
  }

  private getFormTitle(): string {
    const isEdit = this.formMode === 'edit-action';
    if (this.formMode === 'add-group') return 'Add Group';
    if (this.formMode === 'edit-group') return 'Edit Group';
    if (isEdit) {
      switch (this.formTargetType) {
        case 'button': return 'Edit Button Action';
        case 'group': return 'Edit Group Action';
        case 'startup': return 'Edit Startup Action';
      }
    }
    return 'Add Action';
  }

  /** Get the human-readable label for a button ID (falls back to the raw ID). */
  private formatButtonLabel(id: ButtonId): string {
    const mapped = this.buttonLabels[id];
    if (mapped) return mapped;
    if (id === 'button:primary') return 'Stylus Primary';
    if (id === 'button:secondary') return 'Stylus Secondary';
    if (id.startsWith('key:')) return `Key ${id.slice(4).toUpperCase()}`;
    return id;
  }

  private getAvailableButtons(): ButtonId[] {
    const buttons: ButtonId[] = [];
    if (this.hasPrimaryButton) buttons.push('button:primary');
    if (this.hasSecondaryButton) buttons.push('button:secondary');
    // Collect aux HID codes and key characters from known sets plus any
    // referenced by existing rules/groups so previously-bound entries remain
    // editable even when the source device isn't currently attached.
    const codes = new Set<number>(this.knownAuxCodes);
    const keys = new Set<string>(this.knownKeys);
    if (this.config) {
      const collect = (id: ButtonId) => {
        if (id.startsWith('code:')) {
          const n = parseInt(id.slice(5), 10);
          if (!isNaN(n)) codes.add(n);
        } else if (id.startsWith('key:')) {
          const k = id.slice(4);
          if (k) keys.add(k);
        }
      };
      for (const rule of this.config.rules) collect(rule.button);
      for (const group of this.config.groups) for (const b of group.buttons) collect(b);
    }
    for (const code of Array.from(codes).sort((a, b) => a - b)) {
      buttons.push(`code:${code}` as ButtonId);
    }
    for (const key of Array.from(keys).sort()) {
      buttons.push(`key:${key}` as ButtonId);
    }
    return buttons;
  }

  private formatAction(action: ActionDefinition): string {
    if (!action || action === 'none') return 'None';
    if (typeof action === 'string') return action;
    if (Array.isArray(action)) {
      const [name, ...params] = action;
      if (params.length > 0) {
        return `${name}(${params.join(', ')})`;
      }
      return name as string;
    }
    return String(action);
  }

  private buildActionDefinition(actionName: string, params: unknown[]): ActionDefinition {
    if (actionName === 'none' || !actionName) return null;
    if (actionName === 'cycle-chord-mode') {
      const direction = Number(params[0] ?? 1);
      return ['cycle-chord-mode', direction];
    }
    // set-strum-scale form stores [root, scaleType, octave]; combine into notation "root:scaleType"
    if (actionName === 'set-strum-scale') {
      const root = (params[0] as string) ?? 'C';
      const scaleType = (params[1] as string) ?? 'major';
      const octave = (params[2] as number) ?? 4;
      return ['set-strum-scale', `${root}:${scaleType}`, octave];
    }
    if (params.length === 0) return actionName;
    return [actionName, ...params] as [string, ...unknown[]];
  }

  // Convert stored action params back into form params for editing.
  // For set-strum-scale, split "root:scaleType" back into [root, scaleType, octave].
  private actionParamsToFormParams(actionName: string, params: unknown[]): unknown[] {
    if (actionName === 'set-strum-scale') {
      const notation = (params[0] as string) ?? 'C:major';
      const octave = (params[1] as number) ?? 4;
      let root = 'C';
      let scaleType = 'major';
      if (notation.includes(':')) {
        const [r, s] = notation.split(':');
        root = r || 'C';
        scaleType = s || 'major';
      } else if (notation.length >= 2 && (notation[1] === '#' || notation[1] === 'b')) {
        root = notation.slice(0, 2);
        scaleType = notation.slice(2) || 'major';
      } else {
        root = notation[0] || 'C';
        scaleType = notation.slice(1) || 'major';
      }
      return [root, scaleType, octave];
    }
    if (actionName === 'cycle-chord-mode') {
      return [String(params[0] ?? '1')];
    }
    return params;
  }

  // Event dispatching
  private dispatchConfigChange() {
    if (!this.config) return;
    this.dispatchEvent(
      new CustomEvent('config-change', {
        detail: { actionRules: this.config.toDict() },
        bubbles: true,
        composed: true,
      })
    );
  }

  // Form handlers
  private openAddActionForm(targetType: ActionTargetType = 'button') {
    this.formMode = 'add-action';
    this.editingId = null;
    this.formTargetType = targetType;
    this.formButton = 'button:primary';
    this.formGroupId = this.config?.groups[0]?.id ?? '';
    this.formAction = 'none';
    this.formTrigger = 'release';
    this.formName = '';
    this.formParams = [];
    // Group action defaults
    this.formGroupActionType = 'chord-progression';
    this.formGroupProgression = 'c-major-pop';
    this.formGroupOctave = null;
    this.formGroupTrigger = 'release';
  }

  private openEditButtonRuleForm(rule: ActionRule) {
    this.formMode = 'edit-action';
    this.editingId = rule.id;
    this.formTargetType = 'button';
    this.formButton = rule.button;
    this.formTrigger = rule.trigger ?? 'release';
    this.formName = rule.name ?? '';

    // Parse action
    if (typeof rule.action === 'string') {
      this.formAction = rule.action;
      this.formParams = [];
    } else if (Array.isArray(rule.action)) {
      this.formAction = rule.action[0] as string;
      this.formParams = this.actionParamsToFormParams(this.formAction, rule.action.slice(1));
    } else {
      this.formAction = 'none';
      this.formParams = [];
    }
  }

  private openEditGroupRuleForm(rule: GroupRule) {
    this.formMode = 'edit-action';
    this.editingId = rule.id;
    this.formTargetType = 'group';
    this.formGroupId = rule.groupId;
    this.formName = rule.name ?? '';
    this.formGroupActionType = rule.action.type;
    this.formGroupProgression = rule.action.progression ?? this.progressionNames[0] ?? 'c-major-pop';
    this.formGroupOctave = typeof rule.action.octave === 'number' ? rule.action.octave : null;
    this.formGroupTrigger = rule.trigger ?? 'release';
  }

  private openEditStartupRuleForm(rule: StartupRule) {
    this.formMode = 'edit-action';
    this.editingId = rule.id;
    this.formTargetType = 'startup';
    this.formName = rule.name;

    if (typeof rule.action === 'string') {
      this.formAction = rule.action;
      this.formParams = [];
    } else if (Array.isArray(rule.action)) {
      this.formAction = rule.action[0] as string;
      this.formParams = this.actionParamsToFormParams(this.formAction, rule.action.slice(1));
    } else {
      this.formAction = 'none';
      this.formParams = [];
    }
  }

  private openAddGroupForm() {
    this.clearGroupDrag();
    this.formMode = 'add-group';
    this.editingId = null;
    this.formGroupName = '';
    this.formGroupButtons = [];
  }

  private openEditGroupForm(group: ButtonGroup) {
    this.clearGroupDrag();
    this.formMode = 'edit-group';
    this.editingId = group.id;
    this.formGroupName = group.name;
    this.formGroupButtons = [...group.buttons];
  }

  public closeForm() {
    this.clearGroupDrag();
    this.formMode = 'none';
    this.editingId = null;
  }

  private handleActionChange(e: Event) {
    this.formAction = fieldValue(e);

    // Initialize params with defaults
    const actionDef = this.actions.find((a) => a.value === this.formAction);
    if (actionDef?.params) {
      this.formParams = actionDef.params.map((p) => p.defaultValue);
    } else {
      this.formParams = [];
    }
  }

  private handleParamChange(index: number, value: unknown) {
    const newParams = [...this.formParams];
    newParams[index] = value;
    this.formParams = newParams;
  }

  private toggleGroupButton(buttonId: ButtonId) {
    this.clearGroupDrag();
    const index = this.formGroupButtons.indexOf(buttonId);
    if (index >= 0) {
      this.formGroupButtons = this.formGroupButtons.filter((b) => b !== buttonId);
    } else {
      this.formGroupButtons = [...this.formGroupButtons, buttonId];
    }
  }

  private moveGroupButton(index: number, direction: -1 | 1) {
    const buttons = [...this.formGroupButtons];
    [buttons[index], buttons[index + direction]] = [buttons[index + direction], buttons[index]];
    this.formGroupButtons = buttons;
  }

  private clearGroupDrag() {
    this.draggedGroupButton = null;
    this.groupDropTarget = null;
  }

  private startGroupDrag(event: DragEvent, button: ButtonId) {
    event.stopPropagation();
    if (!event.dataTransfer) return;
    this.draggedGroupButton = button;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', button);
  }

  private groupDropAfter(event: DragEvent) {
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    return event.clientY >= bounds.top + bounds.height / 2;
  }

  private overGroupButton(event: DragEvent, button: ButtonId) {
    if (!this.draggedGroupButton) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    this.groupDropTarget = button === this.draggedGroupButton
      ? null : { button, after: this.groupDropAfter(event) };
  }

  private leaveGroupButton(event: DragEvent, button: ButtonId) {
    const row = event.currentTarget as HTMLElement;
    if (event.relatedTarget instanceof Node && row.contains(event.relatedTarget)) return;
    if (this.groupDropTarget?.button === button) this.groupDropTarget = null;
  }

  private dropGroupButton(event: DragEvent, button: ButtonId) {
    if (!this.draggedGroupButton) return;
    event.preventDefault();
    event.stopPropagation();
    const dragged = this.draggedGroupButton;
    if (dragged !== button && this.formGroupButtons.includes(dragged) && this.formGroupButtons.includes(button)) {
      const buttons = this.formGroupButtons.filter(input => input !== dragged);
      buttons.splice(buttons.indexOf(button) + (this.groupDropAfter(event) ? 1 : 0), 0, dragged);
      this.formGroupButtons = buttons;
    }
    this.clearGroupDrag();
  }

  private saveRule() {
    if (!this.config) return;

    // Route to appropriate save based on target type
    if (this.formTargetType === 'button') {
      this.saveButtonRule();
    } else if (this.formTargetType === 'group') {
      this.saveGroupRule();
    } else if (this.formTargetType === 'startup') {
      this.saveStartupRule();
    }
  }

  private saveButtonRule() {
    if (!this.config) return;

    const action = this.buildActionDefinition(this.formAction, this.formParams);

    if (this.formMode === 'add-action') {
      this.config.addRule({
        button: this.formButton,
        action,
        trigger: this.formTrigger,
        name: this.formName || undefined,
      });
    } else if (this.formMode === 'edit-action' && this.editingId) {
      this.config.updateRule(this.editingId, {
        button: this.formButton,
        action,
        trigger: this.formTrigger,
        name: this.formName || undefined,
      });
    }

    this.dispatchConfigChange();
    this.closeForm();
  }

  private saveGroupRule() {
    if (!this.config) return;

    // Build the group action based on the selected type
    const groupAction: GroupAction =
      this.formGroupActionType === 'chord-mode'
        ? { type: 'chord-mode' }
        : {
            type: 'chord-progression',
            progression: this.formGroupProgression,
            ...(this.formGroupOctave !== null ? { octave: this.formGroupOctave } : {}),
          };

    if (this.formMode === 'add-action') {
      this.config.addGroupRule({
        groupId: this.formGroupId,
        name: this.formName || undefined,
        action: groupAction,
        trigger: this.formGroupTrigger,
      });
    } else if (this.formMode === 'edit-action' && this.editingId) {
      this.config.updateGroupRule(this.editingId, {
        groupId: this.formGroupId,
        name: this.formName || undefined,
        action: groupAction,
        trigger: this.formGroupTrigger,
      });
    }

    this.dispatchConfigChange();
    this.closeForm();
  }

  private saveStartupRule() {
    if (!this.config) return;

    const action = this.buildActionDefinition(this.formAction, this.formParams);

    if (this.formMode === 'add-action') {
      this.config.addStartupRule({
        name: this.formName || 'Unnamed Startup Rule',
        action,
      });
    } else if (this.formMode === 'edit-action' && this.editingId) {
      const rule = this.config.startupRules.find((r) => r.id === this.editingId);
      if (rule) {
        rule.name = this.formName || 'Unnamed Startup Rule';
        rule.action = action;
      }
    }

    this.dispatchConfigChange();
    this.closeForm();
  }

  private saveGroup() {
    if (!this.config) return;

    if (this.formMode === 'add-group') {
      this.config.addGroup({
        name: this.formGroupName || 'Unnamed Group',
        buttons: this.formGroupButtons,
      });
    } else if (this.formMode === 'edit-group' && this.editingId) {
      this.config.updateGroup(this.editingId, {
        name: this.formGroupName || 'Unnamed Group',
        buttons: this.formGroupButtons,
      });
    }

    this.dispatchConfigChange();
    this.closeForm();
  }

  private deleteRule(ruleId: string) {
    if (!this.config) return;
    this.config.removeRule(ruleId);
    this.dispatchConfigChange();
  }

  private deleteGroup(groupId: string) {
    if (!this.config) return;
    // Also remove any group rules that reference this group
    const groupRule = this.config.getGroupRuleForGroup(groupId);
    if (groupRule) {
      this.config.removeGroupRule(groupRule.id);
    }
    this.config.removeGroup(groupId);
    this.dispatchConfigChange();
  }

  private deleteGroupRule(ruleId: string) {
    if (!this.config) return;
    this.config.removeGroupRule(ruleId);
    this.dispatchConfigChange();
  }

  private deleteStartupRule(ruleId: string) {
    if (!this.config) return;
    this.config.removeStartupRule(ruleId);
    this.dispatchConfigChange();
  }

  // Public method to open add action form (for external trigger from header button)
  public openAddAction() {
    this.openAddActionForm();
  }

  // Public method to open add group form (for external trigger from header button)
  public openAddGroup() {
    this.openAddGroupForm();
  }

  // Helper to check if a rule is currently triggered (for status dot)
  private isRuleTriggered(ruleId: string): boolean {
    return this.triggeredActions.has(ruleId);
  }

  // Render methods
  private renderActionsListContent() {
    if (this.spectrum) return this.renderSpectrumActionsList();
    const rules = this.config?.rules ?? [];
    const groupRules = this.config?.groupRules ?? [];
    const startupRules = this.config?.startupRules ?? [];
    const groups = this.config?.groups ?? [];

    const hasAnyActions = rules.length > 0 || groupRules.length > 0 || startupRules.length > 0;

    return html`
      <div class="rules-list">
        ${!hasAnyActions
          ? html`<div class="empty-state">No actions configured</div>`
          : html`
              ${rules.map(
                (rule) => html`
                  <div class="rule-item">
                    <div class="rule-top-row">
                      <span class="status-dot ${this.isRuleTriggered(rule.id) ? 'active' : ''}"></span>
                      <span class="rule-type-badge button">Button</span>
                      <span class="rule-button-id">${this.formatButtonLabel(rule.button)}</span>
                      <span class="rule-trigger">${rule.trigger ?? 'release'}</span>
                      <div class="rule-actions">
                        <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} @click=${() => this.openEditButtonRuleForm(rule)} aria-label="Edit">
                          ${controlIcon(this.spectrum, 'edit')}
                        </${this.tags.quietButton}>
                        <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} @click=${() => this.deleteRule(rule.id)} aria-label="Delete">
                          ${controlIcon(this.spectrum, 'delete')}
                        </${this.tags.quietButton}>
                      </div>
                    </div>
                    <span class="rule-action">${this.formatAction(rule.action)}</span>
                    ${rule.name ? html`<span class="rule-name">${rule.name}</span>` : ''}
                  </div>
                `
              )}
              ${groupRules.map((rule) => {
                const group = groups.find((g) => g.id === rule.groupId);
                return html`
                  <div class="rule-item">
                    <div class="rule-top-row">
                      <span class="status-dot ${this.isRuleTriggered(rule.id) ? 'active' : ''}"></span>
                      <span class="rule-type-badge group">Group</span>
                      <span class="rule-button-id">${group?.name ?? 'Unknown Group'}</span>
                      <span class="rule-trigger">${rule.trigger ?? 'release'}</span>
                      <div class="rule-actions">
                        <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} @click=${() => this.openEditGroupRuleForm(rule)} aria-label="Edit">
                          ${controlIcon(this.spectrum, 'edit')}
                        </${this.tags.quietButton}>
                        <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} @click=${() => this.deleteGroupRule(rule.id)} aria-label="Delete">
                          ${controlIcon(this.spectrum, 'delete')}
                        </${this.tags.quietButton}>
                      </div>
                    </div>
                    <span class="rule-action">${rule.action.type === 'chord-mode'
                      ? 'chord-mode'
                      : `chord-progression: ${rule.action.progression ?? ''}${typeof rule.action.octave === 'number' ? ` (Oct ${rule.action.octave})` : ''}`}</span>
                    ${rule.name ? html`<span class="rule-name">${rule.name}</span>` : ''}
                  </div>
                `;
              })}
              ${startupRules.map(
                (rule) => html`
                  <div class="rule-item">
                    <span class="status-dot active permanent"></span>
                    <span class="rule-type-badge startup">Startup</span>
                    <span class="startup-icon">⚡</span>
                    <span class="rule-action">${rule.name}: ${this.formatAction(rule.action)}</span>
                    <div class="rule-actions">
                      <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} @click=${() => this.openEditStartupRuleForm(rule)} aria-label="Edit">
                        ${controlIcon(this.spectrum, 'edit')}
                      </${this.tags.quietButton}>
                      <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} @click=${() => this.deleteStartupRule(rule.id)} aria-label="Delete">
                        ${controlIcon(this.spectrum, 'delete')}
                      </${this.tags.quietButton}>
                    </div>
                  </div>
                `
              )}
            `}
      </div>
    `;
  }

  private describeAction(action: ActionDefinition): string {
    if (!action) return 'None';
    const name = Array.isArray(action) ? action[0] : action;
    const label = this.actions.find(item => item.value === name)?.label ?? name;
    return Array.isArray(action) && action.length > 1
      ? `${label} (${action.slice(1).join(', ')})` : label;
  }

  private renderSpectrumActionsList() {
    const triggers: Record<TriggerType, string> = { press: 'On press', release: 'On release', hold: 'While held' };
    const summaries = [
      ...(this.config?.rules ?? []).map(rule => ({
        id: rule.id, name: rule.name, kind: 'Button', target: this.formatButtonLabel(rule.button),
        trigger: triggers[rule.trigger ?? 'release'], action: this.describeAction(rule.action),
        active: this.isRuleTriggered(rule.id),
        edit: () => this.openEditButtonRuleForm(rule), remove: () => this.deleteRule(rule.id),
      })),
      ...(this.config?.groupRules ?? []).map(rule => ({
        id: rule.id, name: rule.name, kind: 'Group',
        target: this.config?.groups.find(group => group.id === rule.groupId)?.name ?? 'Unknown Group',
        trigger: triggers[rule.trigger ?? 'release'],
        action: rule.action.type === 'chord-mode' ? 'Chord Mode'
          : `Chord Progression: ${rule.action.progression ?? ''}${typeof rule.action.octave === 'number' ? ` (Octave ${rule.action.octave})` : ''}`,
        active: this.isRuleTriggered(rule.id),
        edit: () => this.openEditGroupRuleForm(rule), remove: () => this.deleteGroupRule(rule.id),
      })),
      ...(this.config?.startupRules ?? []).map(rule => ({
        id: rule.id, name: rule.name, kind: 'Startup', target: '', trigger: '',
        action: this.describeAction(rule.action), active: true,
        edit: () => this.openEditStartupRuleForm(rule), remove: () => this.deleteStartupRule(rule.id),
      })),
    ];
    return html`
      <div class="compact-actions-list" role="list" aria-label="Actions">
        ${summaries.length === 0
          ? html`<p class="group-help">No actions yet. Use Add Action to map an input or choose Startup.</p>`
          : summaries.map(summary => {
            const title = summary.name || summary.action;
            const description = summary.target ? `${title} for ${summary.target}` : title;
            return html`
              <article class="action-summary" role="listitem" data-rule-id=${summary.id}>
                <div class="action-summary-header">
                  <div class="action-summary-heading">
                    <span class="status-dot ${summary.active ? 'active' : ''}" aria-hidden="true"></span>
                    <h3 class="action-title">${title}</h3>
                  </div>
                  <div class="rule-actions">
                    <sp-action-button quiet size="l" label="Edit ${description}" title="Edit ${description}" @click=${summary.edit}>
                      ${controlIcon(true, 'edit')}
                    </sp-action-button>
                    <sp-action-button quiet size="l" label="Delete ${description}" title="Delete ${description}" @click=${summary.remove}>
                      ${controlIcon(true, 'delete')}
                    </sp-action-button>
                  </div>
                </div>
                <div class="action-meta">
                  <span>${summary.kind}</span>
                  ${summary.target ? html`<span>${summary.target}</span>` : nothing}
                  ${summary.trigger ? html`<span>${summary.trigger}</span>` : nothing}
                </div>
                ${title !== summary.action ? html`<p class="action-description">${summary.action}</p>` : nothing}
              </article>
            `;
          })}
      </div>
    `;
  }

  private renderActionsList() {
    return html`
      <div class="panel">
        <div class="section-header">
          <span class="section-title">Actions</span>
          <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} @click=${() => this.openAddActionForm()}>
            ${controlIcon(this.spectrum, 'add')}
            Add Action
          </${this.tags.quietButton}>
        </div>
        ${this.renderActionsListContent()}
      </div>
    `;
  }

  private renderGroupsListContent() {
    const groups = this.config?.groups ?? [];

    if (this.spectrum) {
      return html`
        <div class="compact-groups-list" role="list" aria-label="Button groups">
          ${groups.length === 0
            ? html`<p class="group-help">No groups yet. Use Add Group to collect buttons or keys.</p>`
            : repeat(groups, group => group.id, group => html`
              <article class="group-summary" role="listitem" data-group-id=${group.id}>
                <div class="group-summary-header">
                  <div class="group-summary-heading">
                    <h3 class="group-name">${group.name}</h3>
                    <span class="group-help">${group.buttons.length} ${group.buttons.length === 1 ? 'input' : 'inputs'}</span>
                  </div>
                  <div class="rule-actions">
                    <sp-action-button quiet size="l" label="Edit ${group.name}" title="Edit ${group.name}"
                      @click=${() => this.openEditGroupForm(group)}>
                      ${controlIcon(true, 'edit')}
                    </sp-action-button>
                    <sp-action-button quiet size="l" label="Delete ${group.name}" title="Delete ${group.name}"
                      @click=${() => this.deleteGroup(group.id)}>
                      ${controlIcon(true, 'delete')}
                    </sp-action-button>
                  </div>
                </div>
                ${group.buttons.length > 0
                  ? this.renderGroupOrder(group.buttons)
                  : html`<p class="group-help">No inputs assigned.</p>`}
              </article>
            `)}
        </div>
      `;
    }

    return html`
      <div class="rules-list">
        ${groups.length === 0
          ? html`<div class="empty-state">No button groups configured</div>`
          : groups.map(
              (group) => html`
                <div class="group-item">
                  <div class="group-header">
                    <span class="group-name">${group.name}</span>
                    <div class="rule-actions">
                      <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} @click=${() => this.openEditGroupForm(group)} aria-label="Edit">
                        ${controlIcon(this.spectrum, 'edit')}
                      </${this.tags.quietButton}>
                      <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} @click=${() => this.deleteGroup(group.id)} aria-label="Delete">
                        ${controlIcon(this.spectrum, 'delete')}
                      </${this.tags.quietButton}>
                    </div>
                  </div>
                  <div class="group-buttons">
                    ${group.buttons.map((btn) => {
                      const isPressed = this.pressedButtons.has(btn);
                      return html`<span class="button-chip ${isPressed ? 'pressed' : ''}"
                        >${this.formatButtonLabel(btn)}</span
                      >`;
                    })}
                  </div>
                </div>
              `
            )}
      </div>
    `;
  }

  private renderGroupsList() {
    return html`
      <div class="panel">
        <div class="section-header">
          <span class="section-title">Button Groups</span>
          <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} @click=${this.openAddGroupForm}>
            ${controlIcon(this.spectrum, 'add')}
            Add Group
          </${this.tags.quietButton}>
        </div>
        ${this.renderGroupsListContent()}
      </div>
    `;
  }

  private renderParamFields() {
    const actionDef = this.actions.find((a) => a.value === this.formAction);
    if (!actionDef?.params) return '';

    const fields = actionDef.params.map((param, index) => {
      const value = this.formParams[index] ?? param.defaultValue;

      if (param.type === 'select' && param.options) {
        // Special handling for progression parameter - use custom progressions
        const options = param.key === 'progression'
          ? this.progressionNames.map((n) => ({ value: n, label: n }))
          : param.options;

        return html`
          <div class="form-field">
            <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'} for=${`param-${index}`}>${param.label}</${this.tags.label}>
            <${this.tags.picker}
              class=${this.spectrum ? '' : 'native-select'}
              .value=${live(String(value))}
              @change=${(e: Event) => this.handleParamChange(index, fieldValue(e))}
             id=${`param-${index}`} label="${param.label}" aria-label="${param.label}" size=${this.spectrum ? 'l' : undefined}>
              ${options.map((opt) => html`<${this.tags.option} value="${opt.value}" ?selected=${opt.value === value}>${opt.label}</${this.tags.option}>`)}
            </${this.tags.picker}>
          </div>
        `;
      }

      if (param.type === 'number') {
        return html`
          <div class="form-field">
            <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'} for=${`param-${index}`}>${param.label}</${this.tags.label}>
            <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'}
              .value=${numberValue(this.spectrum, value)}
              min=${param.min ?? nothing}
              max=${param.max ?? nothing}
              step=${param.step ?? nothing}
              @change=${(e: Event) => this.handleParamChange(index, Number(fieldValue(e)))}
             id=${`param-${index}`} label="${param.label}" aria-label="${param.label}" size=${this.spectrum ? 'l' : undefined}></${this.tags.number}>
          </div>
        `;
      }

      return html`
        <div class="form-field">
          <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'} for=${`param-${index}`}>${param.label}</${this.tags.label}>
          <${this.tags.text} type="text" class=${this.spectrum ? '' : 'sketch-input'} .value=${value} @change=${(e: Event) => this.handleParamChange(index, fieldValue(e))} id=${`param-${index}`} label="${param.label}" aria-label="${param.label}" size=${this.spectrum ? 'l' : undefined}></${this.tags.text}>
        </div>
      `;
    });
    return this.spectrum ? html`
      <fieldset class="action-parameters">
        <legend>Parameters</legend>
        <div class="action-parameter-grid">${fields}</div>
      </fieldset>
    ` : fields;
  }

  private handleTargetTypeChange(e: Event) {
    const newTargetType = fieldValue(e) as ActionTargetType;
    this.formTargetType = newTargetType;
    // Reset action-specific fields when changing target type
    this.formAction = 'none';
    this.formParams = [];
    this.formGroupActionType = 'chord-progression';
    this.formGroupProgression = 'c-major-pop';
    this.formGroupOctave = null;
    this.formGroupTrigger = 'release';
  }

  private renderActionForm() {
    const isEdit = this.formMode === 'edit-action';
    const availableButtons = this.spectrum && isEdit
      ? [...new Set([...this.getAvailableButtons(), this.formButton])] : this.getAvailableButtons();
    const groups = this.config?.groups ?? [];

    return html`
      <div class="form-view ${this.spectrum ? 'action-form' : ''}">
        ${this.mode === 'all' ? html`
          <div class="form-header">
            <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} @click=${this.closeForm} title="Back" aria-label="Back">
              ${controlIcon(this.spectrum, 'arrow-left')}
            </${this.tags.quietButton}>
            <span class="form-title">${this.getFormTitle()}</span>
          </div>
        ` : ''}
        <div class="form-body">

          ${!isEdit || this.spectrum ? html`
            <div class="form-field ${this.formTargetType === 'startup' ? 'action-wide-field' : ''}">
              <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'} for="field-5">Target Type</${this.tags.label}>
              <${this.tags.picker} class=${this.spectrum ? '' : 'native-select'} .value=${live(this.formTargetType)} @change=${this.handleTargetTypeChange} ?disabled=${this.spectrum && isEdit} id="field-5" label="Target Type" aria-label="Target Type" size=${this.spectrum ? 'l' : undefined}>
                <${this.tags.option} value="button" ?selected=${this.formTargetType === 'button'}>Button</${this.tags.option}>
                <${this.tags.option} value="group" ?disabled=${groups.length === 0} ?selected=${this.formTargetType === 'group'}>Group${groups.length === 0 ? ' (create a group first)' : ''}</${this.tags.option}>
                <${this.tags.option} value="startup" ?selected=${this.formTargetType === 'startup'}>Startup</${this.tags.option}>
              </${this.tags.picker}>
            </div>
          ` : ''}

          ${this.spectrum && this.formTargetType !== 'startup' ? html`
            <div class="form-field">
              <sp-field-label for=${this.formTargetType === 'group' ? 'field-13' : 'field-8'}>Trigger</sp-field-label>
              <sp-picker id=${this.formTargetType === 'group' ? 'field-13' : 'field-8'} label="Trigger" size="l"
                .value=${live(this.formTargetType === 'group' ? this.formGroupTrigger : this.formTrigger)}
                @change=${(event: Event) => {
                  const trigger = fieldValue(event) as TriggerType;
                  if (this.formTargetType === 'group') this.formGroupTrigger = trigger;
                  else this.formTrigger = trigger;
                }}>
                <sp-menu-item value="release">Release</sp-menu-item>
                <sp-menu-item value="press">Press</sp-menu-item>
                <sp-menu-item value="hold">Hold</sp-menu-item>
              </sp-picker>
            </div>
          ` : nothing}

          <!-- Button-specific fields -->
          ${this.formTargetType === 'button' ? html`
            <div class="form-field action-wide-field">
              <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'} for="field-6">Button</${this.tags.label}>
              <${this.tags.picker} class=${this.spectrum ? '' : 'native-select'} .value=${live(this.formButton)} @change=${(e: Event) => (this.formButton = fieldValue(e) as ButtonId)} id="field-6" label="Button" aria-label="Button" size=${this.spectrum ? 'l' : undefined}>
                ${availableButtons.map((btn) => html`<${this.tags.option} value="${btn}" ?selected=${btn === this.formButton}>${this.formatButtonLabel(btn)}</${this.tags.option}>`)}
              </${this.tags.picker}>
            </div>

            <div class="form-field action-wide-field">
              <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'} for="field-7">Action</${this.tags.label}>
              <${this.tags.picker} class=${this.spectrum ? '' : 'native-select'} .value=${live(this.formAction)} @change=${this.handleActionChange} id="field-7" label="Action" aria-label="Action" size=${this.spectrum ? 'l' : undefined}>
                ${this.actions.map((action) => html`<${this.tags.option} value="${action.value}" ?selected=${action.value === this.formAction}>${action.label}</${this.tags.option}>`)}
              </${this.tags.picker}>
            </div>

            ${this.renderParamFields()}

            ${!this.spectrum ? html`<div class="form-field">
              <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'} for="field-8">Trigger</${this.tags.label}>
              <${this.tags.picker} class=${this.spectrum ? '' : 'native-select'} .value=${live(this.formTrigger)} @change=${(e: Event) => (this.formTrigger = fieldValue(e) as TriggerType)} id="field-8" label="Trigger" aria-label="Trigger" size=${this.spectrum ? 'xl' : undefined}>
                <${this.tags.option} value="release" ?selected=${this.formTrigger === 'release'}>On Release (default)</${this.tags.option}>
                <${this.tags.option} value="press" ?selected=${this.formTrigger === 'press'}>On Press</${this.tags.option}>
                <${this.tags.option} value="hold" ?selected=${this.formTrigger === 'hold'}>While Held</${this.tags.option}>
              </${this.tags.picker}>
            </div>` : nothing}
          ` : ''}

          <!-- Group-specific fields -->
          ${this.formTargetType === 'group' ? html`
            <div class="form-field action-wide-field">
              <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'} for="field-9">Group</${this.tags.label}>
              <${this.tags.picker} class=${this.spectrum ? '' : 'native-select'} .value=${live(this.formGroupId)} @change=${(e: Event) => (this.formGroupId = fieldValue(e))} id="field-9" label="Group" aria-label="Group" size=${this.spectrum ? 'l' : undefined}>
                ${groups.map((group) => html`<${this.tags.option} value="${group.id}" ?selected=${group.id === this.formGroupId}>${group.name}</${this.tags.option}>`)}
              </${this.tags.picker}>
            </div>

            <div class="form-field action-wide-field">
              <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'} for="field-10">Action Type</${this.tags.label}>
              <${this.tags.picker} class=${this.spectrum ? '' : 'native-select'} .value=${live(this.formGroupActionType)} @change=${(e: Event) => (this.formGroupActionType = fieldValue(e) as GroupActionType)} id="field-10" label="Action Type" aria-label="Action Type" size=${this.spectrum ? 'l' : undefined}>
                <${this.tags.option} value="chord-progression" ?selected=${this.formGroupActionType === 'chord-progression'}>Chord Progression</${this.tags.option}>
                <${this.tags.option} value="chord-mode" ?selected=${this.formGroupActionType === 'chord-mode'}>Chord Mode</${this.tags.option}>
              </${this.tags.picker}>
            </div>

            ${this.formGroupActionType === 'chord-progression' ? html`
            <div class="form-field action-wide-field">
              <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'} for="field-11">Chord Progression</${this.tags.label}>
              <${this.tags.picker}
                class=${this.spectrum ? '' : 'native-select'}
                .value=${live(this.formGroupProgression)}
                @change=${(e: Event) => { this.formGroupProgression = fieldValue(e); }}
               id="field-11" label="Chord Progression" aria-label="Chord Progression" size=${this.spectrum ? 'l' : undefined}>
                ${this.progressionNames.map((name) => html`<${this.tags.option} value="${name}" ?selected=${name === this.formGroupProgression}>${name}</${this.tags.option}>`)}
              </${this.tags.picker}>
            </div>
            <div class="form-field action-wide-field">
              <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'} for="field-12">Octave (optional override)</${this.tags.label}>
              <${this.tags.number}
                type="number"
                class=${this.spectrum ? '' : 'sketch-input'}
                .value=${numberValue(this.spectrum, this.formGroupOctave === null ? '' : String(this.formGroupOctave))}
                placeholder="Use pitch state default"
                min="0" max="8" step="1"
                @change=${(e: Event) => {
                  const v = fieldValue(e);
                  this.formGroupOctave = v === '' ? null : Number(v);
                }} id="field-12" label="Octave (optional override)" aria-label="Octave (optional override)" size=${this.spectrum ? 'l' : undefined}></${this.tags.number}>
            </div>
            ` : ''}

            ${!this.spectrum ? html`<div class="form-field">
              <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'} for="field-13">Trigger</${this.tags.label}>
              <${this.tags.picker} class=${this.spectrum ? '' : 'native-select'} .value=${live(this.formGroupTrigger)} @change=${(e: Event) => (this.formGroupTrigger = fieldValue(e) as TriggerType)} id="field-13" label="Trigger" aria-label="Trigger" size=${this.spectrum ? 'xl' : undefined}>
                <${this.tags.option} value="release" ?selected=${this.formGroupTrigger === 'release'}>On Release (default)</${this.tags.option}>
                <${this.tags.option} value="press" ?selected=${this.formGroupTrigger === 'press'}>On Press</${this.tags.option}>
                <${this.tags.option} value="hold" ?selected=${this.formGroupTrigger === 'hold'}>While Held</${this.tags.option}>
              </${this.tags.picker}>
            </div>` : nothing}
          ` : ''}

          <!-- Startup-specific fields -->
          ${this.formTargetType === 'startup' ? html`
            <div class="form-field action-wide-field">
              <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'} for="field-14">Action</${this.tags.label}>
              <${this.tags.picker} class=${this.spectrum ? '' : 'native-select'} .value=${live(this.formAction)} @change=${this.handleActionChange} id="field-14" label="Action" aria-label="Action" size=${this.spectrum ? 'l' : undefined}>
                ${this.actions.map((action) => html`<${this.tags.option} value="${action.value}" ?selected=${action.value === this.formAction}>${action.label}</${this.tags.option}>`)}
              </${this.tags.picker}>
            </div>

            ${this.renderParamFields()}
          ` : ''}

          <!-- Common name field -->
          <div class="form-field action-wide-field">
            <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'} for="field-15">Name (optional)</${this.tags.label}>
            <${this.tags.text} type="text" class=${this.spectrum ? '' : 'sketch-input'} placeholder="e.g., My Action" .value=${this.formName} @input=${(e: Event) => (this.formName = fieldValue(e))} id="field-15" label="Name (optional)" aria-label="Name (optional)" size=${this.spectrum ? 'l' : undefined}></${this.tags.text}>
          </div>

          <div class="form-actions">
            <${this.tags.button} variant="secondary" @click=${this.closeForm} size=${this.spectrum ? 'l' : undefined}>Cancel</${this.tags.button}>
            <${this.tags.button} variant="accent" @click=${this.saveRule} size=${this.spectrum ? 'l' : undefined}>Save</${this.tags.button}>
          </div>
        </div>
      </div>
    `;
  }

  private renderGroupForm() {
    if (this.spectrum) return this.renderSpectrumGroupForm();
    const availableButtons = this.getAvailableButtons();

    return html`
      <div class="form-view">
        ${this.mode === 'all' ? html`
          <div class="form-header">
            <${this.tags.quietButton} variant="quiet" size=${this.spectrum ? 'xl' : 's'} @click=${this.closeForm} title="Back" aria-label="Back">
              ${controlIcon(this.spectrum, 'arrow-left')}
            </${this.tags.quietButton}>
            <span class="form-title">${this.getFormTitle()}</span>
          </div>
        ` : ''}
        <div class="form-body">

          <div class="form-field">
            <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'} for="field-16">Group Name</${this.tags.label}>
            <${this.tags.text} type="text" class=${this.spectrum ? '' : 'sketch-input'} placeholder="e.g., Main Chords" .value=${this.formGroupName} @input=${(e: Event) => (this.formGroupName = fieldValue(e))} id="field-16" label="Group Name" aria-label="Group Name" size=${this.spectrum ? 'xl' : undefined}></${this.tags.text}>
          </div>

          <div class="form-field">
            <${this.tags.label} class=${this.spectrum ? '' : 'sketch-label'}>Buttons (click to toggle)</${this.tags.label}>
            <p class="group-help">Drag inputs or use Up and Down to change their order, then Save to apply.</p>
            ${this.formGroupButtons.length > 0 ? this.renderGroupOrder(this.formGroupButtons, true) : nothing}
            <div class="group-buttons">
              ${availableButtons.map((btn) => {
                const isSelected = this.formGroupButtons.includes(btn);
                return this.spectrum ? html`
                  <sp-action-button class="button-chip" size="xl"
                    ?selected=${isSelected} @change=${(event: Event) => event.preventDefault()}
                    @click=${() => this.toggleGroupButton(btn)}>
                    ${this.formatButtonLabel(btn)}
                  </sp-action-button>
                ` : html`
                  <span class="button-chip ${isSelected ? 'selected' : ''}" @click=${() => this.toggleGroupButton(btn)} style="cursor: pointer">
                    ${this.formatButtonLabel(btn)}
                  </span>
                `;
              })}
            </div>
          </div>

          <div class="form-actions">
            <${this.tags.button} variant="secondary" @click=${this.closeForm} size=${this.spectrum ? 'xl' : undefined}>Cancel</${this.tags.button}>
            <${this.tags.button} variant="accent" @click=${this.saveGroup} size=${this.spectrum ? 'xl' : undefined}>Save</${this.tags.button}>
          </div>
        </div>
      </div>
    `;
  }

  private renderGroupOrder(buttons: ButtonId[], editable = false) {
    return html`
      <ol class="group-order ${editable ? 'editable' : ''}" aria-label="Input order">
        ${repeat(buttons, button => button, (button, index) => html`
          <li class="group-member ${this.pressedButtons.has(button) ? 'pressed' : ''}
              ${editable && this.draggedGroupButton === button ? 'dragging' : ''}
              ${editable && this.groupDropTarget?.button === button ? this.groupDropTarget.after ? 'drop-after' : 'drop-before' : ''}"
            @dragover=${editable ? (event: DragEvent) => this.overGroupButton(event, button) : null}
            @dragleave=${editable ? (event: DragEvent) => this.leaveGroupButton(event, button) : null}
            @drop=${editable ? (event: DragEvent) => this.dropGroupButton(event, button) : null}>
            ${editable && buttons.length > 1 ? html`
              <span class="group-drag-handle" draggable="true" title="Drag ${this.formatButtonLabel(button)} to reorder"
                aria-hidden="true" @dragstart=${(event: DragEvent) => this.startGroupDrag(event, button)}
                @dragend=${(event: DragEvent) => { event.stopPropagation(); this.clearGroupDrag(); }}>
                <svg viewBox="0 0 12 20" width="12" height="20" fill="currentColor">
                  <circle cx="3" cy="4" r="1.5"></circle><circle cx="9" cy="4" r="1.5"></circle>
                  <circle cx="3" cy="10" r="1.5"></circle><circle cx="9" cy="10" r="1.5"></circle>
                  <circle cx="3" cy="16" r="1.5"></circle><circle cx="9" cy="16" r="1.5"></circle>
                </svg>
              </span>
            ` : nothing}
            <span class="group-position" aria-hidden="true">${index + 1}</span>
            <span class="group-member-label">${this.formatButtonLabel(button)}</span>
            ${editable ? html`
              <div class="rule-actions">
                <${this.tags.quietButton} quiet variant="quiet" size=${this.spectrum ? 'l' : 's'}
                  label="Move ${this.formatButtonLabel(button)} up" aria-label="Move ${this.formatButtonLabel(button)} up"
                  title="Move up" ?disabled=${index === 0} @click=${() => this.moveGroupButton(index, -1)}>
                  ${this.spectrum ? html`<sp-icon-chevron-up slot="icon" aria-hidden="true"></sp-icon-chevron-up>` : 'Up'}
                </${this.tags.quietButton}>
                <${this.tags.quietButton} quiet variant="quiet" size=${this.spectrum ? 'l' : 's'}
                  label="Move ${this.formatButtonLabel(button)} down" aria-label="Move ${this.formatButtonLabel(button)} down"
                  title="Move down" ?disabled=${index === buttons.length - 1} @click=${() => this.moveGroupButton(index, 1)}>
                  ${this.spectrum ? html`<sp-icon-chevron-down slot="icon" aria-hidden="true"></sp-icon-chevron-down>` : 'Down'}
                </${this.tags.quietButton}>
              </div>
            ` : nothing}
          </li>
        `)}
      </ol>
    `;
  }

  private renderSpectrumGroupForm() {
    const availableButtons = [...new Set([...this.getAvailableButtons(), ...this.formGroupButtons])];
    return html`
      <div class="form-view group-form">
        ${this.mode === 'all' ? html`
          <div class="form-header">
            <sp-action-button quiet size="l" label="Back" @click=${this.closeForm}>
              ${controlIcon(true, 'arrow-left')}
            </sp-action-button>
            <span class="form-title">${this.getFormTitle()}</span>
          </div>
        ` : nothing}
        <div class="form-body">
          <div class="form-field">
            <sp-field-label for="group-name">Group Name</sp-field-label>
            <sp-textfield id="group-name" size="l" placeholder="e.g., Main Chords" .value=${this.formGroupName}
              @input=${(event: Event) => { this.formGroupName = fieldValue(event); }}></sp-textfield>
          </div>
          <fieldset class="group-input-fieldset" aria-describedby="group-input-help">
            <legend>Inputs <span class="group-help">(${this.formGroupButtons.length} selected)</span></legend>
            <p class="group-help" id="group-input-help">Select buttons or keys. Drag inputs or use Up and Down to change their order, then Save to apply.</p>
            ${this.formGroupButtons.length > 0 ? this.renderGroupOrder(this.formGroupButtons, true) : nothing}
            <div class="group-buttons group-input-options">
              ${availableButtons.map(button => html`
                <sp-checkbox class="button-chip" size="l" .checked=${this.formGroupButtons.includes(button)}
                  @change=${() => this.toggleGroupButton(button)}>
                  ${this.formatButtonLabel(button)}
                </sp-checkbox>
              `)}
            </div>
            ${availableButtons.length === 0
              ? html`<p class="group-help">No inputs available. Capture them in Device Buttons.</p>` : nothing}
          </fieldset>
          <div class="form-actions">
            <sp-button variant="secondary" size="l" @click=${this.closeForm}>Cancel</sp-button>
            <sp-button variant="accent" size="l" @click=${this.saveGroup}>Save</sp-button>
          </div>
        </div>
      </div>
    `;
  }

  render() {
    const showActions = this.mode === 'all' || this.mode === 'actions';
    const showGroups = this.mode === 'all' || this.mode === 'groups';
    const showActionForm = this.formMode === 'add-action' || this.formMode === 'edit-action';
    const showGroupForm = this.formMode === 'add-group' || this.formMode === 'edit-group';

    return html`
      <div class="config-section ${this.mode !== 'all' ? 'single-panel' : ''}">
        ${this.mode === 'all' ? html`
          <div class="panels-row">
            ${showActionForm
              ? html`<div class="panel">${this.renderActionForm()}</div>`
              : this.renderActionsList()}
            ${showGroupForm
              ? html`<div class="panel">${this.renderGroupForm()}</div>`
              : this.renderGroupsList()}
          </div>
        ` : html`
          ${showActions ? (showActionForm ? this.renderActionForm() : this.renderActionsListContent()) : ''}
          ${showGroups ? (showGroupForm ? this.renderGroupForm() : this.renderGroupsListContent()) : ''}
        `}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'action-rules-config': ActionRulesConfigComponent;
  }
}
