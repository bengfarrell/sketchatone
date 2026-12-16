/**
 * Sketchatone Dashboard
 * Network/Bluetooth tablet viewer with strum-specific visualizers
 */

import { LitElement, nothing, type PropertyValues } from 'lit';

import { html } from 'lit/static-html.js';
import { controlTags, fieldValue, fieldChecked, numberValue, viewNavigation } from '../../design-system/spectrum-controls.js';
import { customElement, property, state } from 'lit/decorators.js';
import { formStyles } from '../../design-system/form-styles.js';
import '../../design-system/components/sketch-button.js';
import '../../design-system/components/sketch-icon.js';
import '../../design-system/components/sketch-switch.js';
import { styles } from './sketchatone-dashboard.styles.js';
import '@spectrum-web-components/theme/sp-theme.js';
import '@spectrum-web-components/theme/theme-light.js';
import '@spectrum-web-components/theme/theme-dark.js';
import '@spectrum-web-components/theme/scale-large.js';
import '@spectrum-web-components/action-button/sp-action-button.js';
import '@spectrum-web-components/action-menu/sp-action-menu.js';
import '@spectrum-web-components/menu/sp-menu-item.js';
import type { ActionMenu } from '@spectrum-web-components/action-menu';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-chevron-left.js';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-chevron-right.js';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-light.js';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-moon.js';
import '@spectrum-web-components/icons-workflow/icons/sp-icon-chevron-down.js';

// Spectrum components
import '../../design-system/components/sketch-dialog.js';

// Tablet visualizer component
import '../tablet-visualizer/tablet-visualizer.js';

// Strum visualizer components
import '../strum-visualizers/curve-visualizer.js';
import '../strum-visualizers/dashboard-panel.js';
import '../strum-visualizers/strum-visualizer.js';
import '../strum-visualizers/strum-events-display.js';
// import '../strum-visualizers/piano-keys.js'; // TODO: Add back later

// Action rules config component
import '../action-rules-config/action-rules-config.js';
import { ActionRulesConfigComponent } from '../action-rules-config/action-rules-config.js';
import { ActionRulesConfig, type ButtonId, type GroupAction } from '../../models/action-rules.js';

// MIDI devices config component
import '../midi-devices-config/midi-devices-config.js';

// Server settings component
import '../server-settings-panel/server-settings-panel.js';
import '../network-settings-panel/network-settings-panel.js';

// Chord progressions component
import '../chord-progression-creator/chord-progression-creator.js';
import '../chord-mode-editor/chord-mode-editor.js';

// Chord mode performance panel
import '../chord-mode-performance/chord-mode-performance.js';
import '../performance-chord-view/performance-chord-view.js';
import type { PerformanceGroupActionChange, PerformanceControlChange, PerformanceButtonTrigger } from '../performance-chord-view/performance-chord-view.js';

// Device buttons management panel
import '../device-buttons-panel/device-buttons-panel.js';

// Panel visibility management
import './panel-toggle-bar.js';
import {
  PANELS,
  type PanelId,
  type PanelInfo,
  type PanelVisibility,
  loadPanelVisibility,
  savePanelVisibility
} from './panel-visibility.js';

// Tablet data utilities
import {
  normalizeTabletData,
  formatValue,
  type TabletData,
} from '../../utils/tablet-data.js';

// Local WebSocket client with config update support
import {
  StrummerWebSocketClient,
  getDefaultWebSocketUrl,
  type ServerMidiInputEvent,
  type ServerMidiInputStatus,
  type ServerMidiDevices,
  type ServerActionEvent,
} from '../../utils/strummer-websocket-client.js';
import { MockStrummerClient } from '../../utils/mock-strummer-client.js';
import { isWebBluetoothSupported } from '../../utils/bluetooth-transport.js';
import '../config-json-editor/config-json-editor.js';
import type { ConfigJsonEditor } from '../config-json-editor/config-json-editor.js';
import type { ApplyConfigResult, RescanUsbDevicesResult } from '../../types/tablet-events.js';
import type { StrumEventData, ServerConfigData, CombinedEventData } from '../../types/tablet-events.js';
import type { StrumTabletEvent } from '../strum-visualizers/strum-events-display.js';
import type { MidiStrummerConfigData } from '../../models/midi-strummer-config.js';
import { Note, type NoteObject } from '../../models/note.js';
import { resolveChordModeEntry, type ChordModeMap } from '../../models/chord-mode.js';
import { PRESSURE_MODULATION_CC_PRESETS } from '../../models/strummer-features.js';

// Shared tablet interaction controller for curve visualizers
import { sharedTabletInteraction } from '../../controllers/index.js';

const PERFORMANCE_THEME_KEY = 'sketchatone-performance-theme';
const INITIAL_CONNECTION_TIMEOUT_MS = 5000;
const STRUM_SETTINGS_TABS = [
  { id: 'noteVelocity', label: 'Velocity' },
  { id: 'noteDuration', label: 'Duration' },
  { id: 'pitchBend', label: 'Pitch Bend' },
  { id: 'strummingSettings', label: 'Settings' },
] as const;
type StrumSettingsTab = typeof STRUM_SETTINGS_TABS[number]['id'];

/**
 * Sketchatone Dashboard - WebSocket mode tablet viewer
 */
@customElement('sketchatone-dashboard')
export class SketchatoneDashboard extends LitElement {

  private get spectrum() { return this.view !== 'dashboard'; }
  private get tags() { return controlTags(this.spectrum); }
  static styles = [formStyles, styles];

  @property({ type: String, attribute: 'app-title' })
  appTitle = 'Sketchatone Dashboard';

  @property({ type: String })
  themeColor: 'light' | 'dark' = 'light';

  @property({ type: String })
  view: 'dashboard' | 'performance' | 'strum-settings' | 'system' | 'actions' | 'chords' = 'dashboard';

  @property({ type: Boolean, attribute: 'auto-connect' })
  autoConnect = false;

  @state()
  private performanceDiagnosticsView: 'strum' | 'tablet' | 'events' = 'strum';

  @state()
  private performanceStrumSettingsTab: StrumSettingsTab = 'noteVelocity';

  @state()
  private performanceSystemTab: 'devices' | 'network' | 'diagnostics' = 'devices';

  @state()
  private usbRescanRequest: string | null = null;

  @state()
  private usbRescanResult: RescanUsbDevicesResult | null = null;

  private usbRescanTimeout: ReturnType<typeof setTimeout> | null = null;

  @state()
  private performanceActionsTab: 'actions' | 'groups' | 'device-buttons' = 'actions';

  @state()
  private performanceChordsTab: 'progressions' | 'harmonics' = 'progressions';

  private selectPerformanceSection(section: 'perform' | 'strum-settings' | 'system' | 'actions' | 'chords' | 'panels') {
    if (!this.websocketConnected) return;
    this.closePerformanceNavigation();
    this.dispatchEvent(new CustomEvent('navigate', {
      detail: { path: `/${section}` },
      bubbles: true, composed: true,
    }));
  }

  private renderRouteLink(section: 'perform' | 'strum-settings' | 'system' | 'actions' | 'chords' | 'panels', label: string, current: boolean) {
    return html`
      <a role="link" href=${this.websocketConnected ? `/${section}${window.location.search}` : nothing}
        aria-current=${current ? 'page' : 'false'}
        aria-disabled=${this.websocketConnected ? 'false' : 'true'}
        tabindex=${this.websocketConnected ? 0 : -1}
        @click=${(event: MouseEvent) => {
          if (!this.websocketConnected) {
            event.preventDefault();
            return;
          }
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          this.selectPerformanceSection(section);
        }}>${label}</a>
    `;
  }

  @state()
  private performanceFooterPage = 0;

  @state()
  private performanceFooterGroupsPerPage = 1;

  private resizePerformanceFooter = () => {
    const groupsPerPage = window.innerWidth >= 1200 ? 3 : window.innerWidth >= 768 ? 2 : 1;
    if (groupsPerPage === this.performanceFooterGroupsPerPage) return;
    this.performanceFooterPage = Math.floor(
      this.performanceFooterPage * this.performanceFooterGroupsPerPage / groupsPerPage
    );
    this.performanceFooterGroupsPerPage = groupsPerPage;
  };

  private closePerformanceNavigation = () => {
    const menu = this.renderRoot.querySelector<ActionMenu>('.performance-menu-toggle');
    if (menu) menu.open = false;
  };

  @state()
  private performanceThemePreference: 'light' | 'dark' | null = null;

  @state()
  private performanceSystemDark = false;

  @state()
  private performanceThemeError = '';

  private performanceThemeMedia: MediaQueryList | null = null;

  private get performanceThemeColor(): 'light' | 'dark' {
    return this.performanceThemePreference ?? (this.performanceSystemDark ? 'dark' : 'light');
  }

  private handlePerformanceSystemTheme = (event: MediaQueryListEvent) => {
    this.performanceSystemDark = event.matches;
  };

  private startPerformanceTheme() {
    if (this.performanceThemeMedia) return;
    this.performanceThemeError = '';
    try {
      const saved = localStorage.getItem(PERFORMANCE_THEME_KEY);
      this.performanceThemePreference = saved === 'light' || saved === 'dark' ? saved : null;
      if (saved !== null && saved !== 'light' && saved !== 'dark') {
        console.warn('Invalid performance theme preference; following system settings:', saved);
      }
    } catch (error) {
      console.warn('Failed to load performance theme preference:', error);
      this.performanceThemePreference = null;
      this.performanceThemeError = 'Theme preference could not be loaded; following system settings.';
    }
    this.performanceThemeMedia = window.matchMedia('(prefers-color-scheme: dark)');
    this.performanceSystemDark = this.performanceThemeMedia.matches;
    this.performanceThemeMedia.addEventListener('change', this.handlePerformanceSystemTheme);
  }

  private stopPerformanceTheme() {
    this.performanceThemeMedia?.removeEventListener('change', this.handlePerformanceSystemTheme);
    this.performanceThemeMedia = null;
  }

  private setPerformanceTheme(preference: 'light' | 'dark') {
    this.performanceThemePreference = preference;
    this.performanceThemeError = '';
    try {
      localStorage.setItem(PERFORMANCE_THEME_KEY, preference);
    } catch (error) {
      console.warn('Failed to save performance theme preference:', error);
      this.performanceThemeError = 'Theme changed for this session, but the preference could not be saved.';
    }
  }

  // WebSocket state
  @state()
  private websocketConnected = false;

  @state() private connectionPending = false;
  @state() private connectionError = '';

  @state()
  private initialConnectionPending = false;

  private initialConnectionAttempted = false;
  private initialConnectionTimer: ReturnType<typeof setTimeout> | null = null;

  @state()
  private tabletConnected = false;

  @state()
  private websocketUrl = typeof window !== 'undefined'
    ? getDefaultWebSocketUrl(window.location)
    : 'ws://localhost:8081';

  @state()
  private websocketServerInfo = '';

  // Visualization state
  @state()
  private tabletData: TabletData = {
    x: 0, y: 0, pressure: 0,
    tiltX: 0, tiltY: 0, tiltXY: 0,
    primaryButtonPressed: false,
    secondaryButtonPressed: false
  };

  @state()
  private pressedButtons: Set<number> = new Set();

  @state()
  private pressedKeys: Set<string> = new Set();

  @state()
  private lastPressedButton: number | null = null;

  @state()
  private tabletEvents: StrumTabletEvent[] = [];

  @state()
  private lastStrumEvent: StrumEventData | null = null;

  @state()
  private lastChordChange: { chord: string; timestamp: number } | null = null;

  @state()
  private packetCount = 0;

  @state()
  private strummerConfig: ServerConfigData | null = null;

  // Config management state
  @state()
  private currentConfigName: string | undefined;

  @state()
  private availableConfigs: string[] = [];

  @state()
  private showNewConfigDialog = false;

  @state()
  private editingConfig = false;

  @state() private editorFilename = '';
  @state() private editorApplying = false;
  @state() private renameStatus = '';
  @state() private pendingRename: { oldName: string; newName: string } | null = null;
  private renameTimeout: ReturnType<typeof setTimeout> | null = null;
  private editorOriginalName = '';

  @state()
  private newConfigName = '';

  // Panel visibility state (persisted to localStorage)
  @state()
  private panelVisibility: PanelVisibility = loadPanelVisibility();

  // Compact (single-panel) mode for small screens (e.g. 800x480 Pi displays)
  private isCompactMode = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('compact') === '1';

  @state()
  private currentPanelId: PanelId = PANELS[0].id;

  @state()
  private compactSettingsOpen = false;

  // Server MIDI input state (from Node.js server)
  @state()
  private serverMidiConnected = false;

  @state()
  private serverMidiNotes: NoteObject[] = [];

  @state()
  private lastMidiPortName: string | null = null;

  // MIDI devices state
  @state()
  private midiInputPorts: Array<{ id: number; name: string }> = [];

  @state()
  private midiOutputPorts: Array<{ id: number; name: string }> = [];

  @state()
  private currentMidiInputPorts: number[] = [];  // Array of connected input port IDs

  @state()
  private currentMidiOutputPort: string | number | null = null;

  @state()
  private midiPassthroughConnections: Array<{ inputPort: number | string; outputPort: number | string }> = [];

  @state()
  private loopbackInputPortIds: Array<number | string> = [];

  // Version info
  @state()
  private serverVersion: string | null = null;

  // Recently triggered action rule IDs (for status dot display)
  // Maps rule ID to timestamp when it was triggered
  @state()
  private triggeredActions: Map<string, number> = new Map();

  // Index of the last-pressed chord mode button (for performance panel highlight)
  @state()
  private chordModeActiveIndex: number | null = null;
  private chordModeClearTimer: ReturnType<typeof setTimeout> | null = null;

  @state()
  private performanceChordAction: ServerActionEvent | null = null;
  private lastPerformanceChordAction: ServerActionEvent | null = null;
  private performanceChordClearTimer: ReturnType<typeof setTimeout> | null = null;

  // Form state for the Actions/Groups panels (drives the panel header swap)
  @state()
  private actionsFormState: { open: boolean; title: string } = { open: false, title: '' };

  @state()
  private groupsFormState: { open: boolean; title: string } = { open: false, title: '' };

  // Ephemeral server-side flag mirrored from 'button-detection-state' broadcasts.
  // When true, the server is auto-appending unknown aux codes to deviceButtons.
  @state()
  private detectingDeviceButtons: boolean = false;

  // UI version injected at build time
  private readonly uiVersion = __UI_VERSION__;

  // Getters for action-rules-config component refs
  private get actionsConfigRef(): ActionRulesConfigComponent | null {
    return this.renderRoot.querySelector('#actions-config') as ActionRulesConfigComponent | null;
  }

  private get groupsConfigRef(): ActionRulesConfigComponent | null {
    return this.renderRoot.querySelector('#groups-config') as ActionRulesConfigComponent | null;
  }

  // WebSocket client instance
  private client: StrummerWebSocketClient;
  @state() private configApplyResult: ApplyConfigResult | null = null;
  private isMockMode = typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('mock') === '1';

  constructor() {
    super();
    this.client = this.isMockMode ? new MockStrummerClient() : new StrummerWebSocketClient();
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('resize', this.closePerformanceNavigation);
    window.addEventListener('resize', this.resizePerformanceFooter);
    this.resizePerformanceFooter();
    if (this.view !== 'dashboard') this.startPerformanceTheme();
    window.addEventListener('beforeunload', this.handleEditorBeforeUnload);
    this.setupClient();
    if (this.isMockMode) {
      this.client.connect();
    } else if (this.autoConnect || this.view !== 'dashboard') {
      this.connectInitialWebSocket();
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('resize', this.closePerformanceNavigation);
    window.removeEventListener('resize', this.resizePerformanceFooter);
    this.closePerformanceNavigation();
    this.stopPerformanceTheme();
    this.finishInitialConnection();
    window.removeEventListener('beforeunload', this.handleEditorBeforeUnload);
    if (this.renameTimeout) clearTimeout(this.renameTimeout);
    if (this.chordModeClearTimer) clearTimeout(this.chordModeClearTimer);
    if (this.performanceChordClearTimer) clearTimeout(this.performanceChordClearTimer);
    if (this.usbRescanTimeout) clearTimeout(this.usbRescanTimeout);
    this.client.cleanup();
  }

  protected updated(changedProperties: PropertyValues<this>) {
    if (changedProperties.has('view')) {
      if (this.view !== 'dashboard') this.startPerformanceTheme();
      else {
        this.stopPerformanceTheme();
        this.closePerformanceNavigation();
      }
    }
  }

  private setupClient() {
    this.client.on<Error>('error', error => {
      this.connectionError = error.message;
    });
    this.client.on<RescanUsbDevicesResult>('rescan-usb-devices-result', result => {
      if (result.requestId === this.usbRescanRequest) this.finishUsbRescan(result);
    });
    this.client.onConnectionStateChange((state) => {
      if (this.initialConnectionPending && state !== 'connecting') {
        this.finishInitialConnection();
        if (state === 'connected') this.client.setAutoReconnect(true);
      }
      this.websocketConnected = state === 'connected';
      this.connectionPending = state === 'connecting';
      if (state === 'connected') this.connectionError = '';
      if (!this.websocketConnected && this.usbRescanRequest) {
        this.finishUsbRescan({
          requestId: this.usbRescanRequest, success: false,
          message: 'Connection lost during rescan. Reconnect to inspect device status.',
        });
      }
      if (!this.websocketConnected) this.closePerformanceNavigation();
      this.dispatchEvent(new CustomEvent('connection-change', {
        detail: { connected: this.websocketConnected },
        bubbles: true, composed: true,
      }));
      if (!this.websocketConnected && this.pendingRename) {
        this.finishRename('Connection lost. Rename outcome unknown; reconnect and inspect the filename.');
      }
      if (state === 'connected') {
        // Request MIDI devices list when connected
        this.client.requestMidiDevices();
      } else if (state === 'disconnected') {
        this.websocketServerInfo = '';
        this.strummerConfig = null;
        this.serverVersion = null;
      }
    });

    this.client.onConfig((config: ServerConfigData) => {
      if (this.pendingRename && config.currentConfigName === this.pendingRename.newName &&
          !(config.availableConfigs ?? []).includes(this.pendingRename.oldName)) {
        this.configEditor?.acceptRename(this.pendingRename.oldName, this.pendingRename.newName, config.config);
        this.editorFilename = this.pendingRename.newName;
        this.editorOriginalName = this.pendingRename.newName;
        this.finishRename('Filename saved.');
      }
      this.websocketServerInfo = `${config.notes?.length ?? 0} strings`;
      this.strummerConfig = config;
      this.serverVersion = config.serverVersion ?? null;
      // Update config management state
      this.currentConfigName = config.currentConfigName;
      this.availableConfigs = config.availableConfigs ?? [];
    });
    this.client.on('apply-config-result', (result: ApplyConfigResult) => {
      this.configApplyResult = result;
    });
    this.client.on('rename-config-result', (result: any) => {
      if (!this.pendingRename) return;
      if (result.oldName && result.oldName !== this.pendingRename.oldName) return;
      if (result.newName && result.newName !== this.pendingRename.newName) return;
      if (result.success === false) this.finishRename(result.error ?? 'Rename failed.');
      // Success is finalized by the authoritative configuration broadcast.
    });

    this.client.onNotesChanged((data) => {
      if (this.strummerConfig) {
        this.strummerConfig = { ...this.strummerConfig, notes: data.notes };
      }
    });

    this.client.onDeviceStatus((status) => {
      this.tabletConnected = status.deviceConnected;
    });

    this.client.onCombinedEvent((data: CombinedEventData) => {
      this.handleTabletData(data);
    });

    // Listen for server MIDI input status (sent on connect)
    this.client.onMidiInputStatus((status: ServerMidiInputStatus) => {
      this.serverMidiConnected = status.connected;
      this.serverMidiNotes = status.currentNotes.map((n) => Note.parseNotation(n));
    });

    // Listen for server MIDI input events (notes changed)
    this.client.onMidiInput((event: ServerMidiInputEvent) => {
      this.serverMidiNotes = event.notes.map((n) => Note.parseNotation(n));
      this.lastMidiPortName = event.portName ?? null;
      this.serverMidiConnected = true;
    });

    // Listen for MIDI devices list updates
    this.client.onMidiDevices((devices: ServerMidiDevices) => {
      console.log('[Dashboard] Received MIDI devices update:', devices);
      this.midiInputPorts = devices.inputPorts;
      this.midiOutputPorts = devices.outputPorts;
      this.currentMidiInputPorts = devices.currentInputPorts;
      this.currentMidiOutputPort = devices.currentOutputPort;
      this.midiPassthroughConnections = devices.passthroughConnections ?? [];
      this.loopbackInputPortIds = devices.loopbackInputPortIds ?? [];

      // Update MIDI Input panel status based on whether any input ports are connected
      this.serverMidiConnected = devices.currentInputPorts.length > 0;
    });

    // Listen for action events (button presses and their actions)
    this.client.onActionEvent((event: ServerActionEvent) => {
      if (event.action === 'set-chord-from-mode' || event.action === 'set-chord-in-progression') {
        this.lastPerformanceChordAction = event;
        if (this.performanceChordClearTimer) clearTimeout(this.performanceChordClearTimer);
        this.performanceChordAction = event;
        this.performanceChordClearTimer = setTimeout(() => {
          this.performanceChordAction = null;
          this.performanceChordClearTimer = null;
        }, 750);
      }

      // Track active chord mode button index for performance panel.
      // Clear on release if the event arrives; otherwise fall back to a 750ms fade.
      if (event.action === 'set-chord-from-mode') {
        if (event.trigger === 'release') {
          if (this.chordModeClearTimer) clearTimeout(this.chordModeClearTimer);
          this.chordModeClearTimer = null;
          this.chordModeActiveIndex = null;
        } else if (typeof event.params[0] === 'number') {
          if (this.chordModeClearTimer) clearTimeout(this.chordModeClearTimer);
          this.chordModeActiveIndex = event.params[0] as number;
          this.chordModeClearTimer = setTimeout(() => {
            this.chordModeActiveIndex = null;
            this.chordModeClearTimer = null;
          }, 750);
        }
      }

      // Track triggered action by rule ID for status dot display
      if (event.ruleId) {
        const newMap = new Map(this.triggeredActions);
        newMap.set(event.ruleId, event.timestamp);
        this.triggeredActions = newMap;

        // Schedule removal after 1 second (unless it's a startup rule)
        if (!event.isStartup) {
          setTimeout(() => {
            const currentTimestamp = this.triggeredActions.get(event.ruleId!);
            // Only remove if the timestamp hasn't been updated
            if (currentTimestamp === event.timestamp) {
              const newMap = new Map(this.triggeredActions);
              newMap.delete(event.ruleId!);
              this.triggeredActions = newMap;
            }
          }, 1000);
        }
      }

      // Extract chord changes from chord-related actions (not from MIDI input)
      const chordName = this.extractChordFromAction(event);
      if (chordName) {
        this.lastChordChange = {
          chord: chordName,
          timestamp: event.timestamp
        };
      }
    });

    // Listen for restart service acknowledgment
    this.client.on('restart-service-ack', (data: any) => {
      console.log('[Dashboard] Service restart acknowledged:', data.message);
      // Show success message in server settings panel
      const panel = this.shadowRoot?.querySelector('server-settings-panel');
      if (panel) {
        (panel as any).showRestartSuccess(data.message);
      }
    });

    // Listen for restart service error
    this.client.on('restart-service-error', (data: any) => {
      console.error('[Dashboard] Service restart error:', data.error);
      // Show error message in server settings panel
      const panel = this.shadowRoot?.querySelector('server-settings-panel');
      if (panel) {
        (panel as any).showRestartError(data.error);
      }
    });

    // Mirror the server's ephemeral button-detection flag so the panel button
    // reflects the true state (including across multiple browser tabs).
    this.client.on('button-detection-state', (data: any) => {
      this.detectingDeviceButtons = Boolean(data?.enabled);
    });

  }

  private handleTabletData(data: CombinedEventData) {
    this.packetCount++;

    // Normalize and update tablet data
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.tabletData = normalizeTabletData(data as any);

    // Extract pressed auxiliary tablet buttons from the auxCodes array (HID scan codes)
    this.pressedButtons = this.extractButtonsFromData(data);

    // Extract pressed keyboard keys from the pressedKeys array
    this.pressedKeys = this.extractKeysFromData(data);

    // Track last pressed button for display
    if (this.pressedButtons.size > 0) {
      this.lastPressedButton = Array.from(this.pressedButtons)[0];
    }

    // Update the shared tablet interaction controller so curve visualizers react
    const isPressed = this.tabletData.pressure > 0;
    sharedTabletInteraction.setTabletPosition(this.tabletData.x, this.tabletData.y, isPressed);
    sharedTabletInteraction.setTiltPosition(
      this.tabletData.tiltX,
      this.tabletData.tiltY,
      this.tabletData.pressure,
      isPressed,
      this.tabletData.tiltXY
    );
    sharedTabletInteraction.setPrimaryButton(this.tabletData.primaryButtonPressed);
    sharedTabletInteraction.setSecondaryButton(this.tabletData.secondaryButtonPressed);

    // Create event for display
    const event: StrumTabletEvent = {
      type: 'tablet-data',
      timestamp: Date.now(),
      x: this.tabletData.x,
      y: this.tabletData.y,
      pressure: this.tabletData.pressure,
      tiltX: this.tabletData.tiltX,
      tiltY: this.tabletData.tiltY,
      tiltXY: this.tabletData.tiltXY,
      primaryButtonPressed: this.tabletData.primaryButtonPressed,
      secondaryButtonPressed: this.tabletData.secondaryButtonPressed,
      state: data.state === 'out-of-range' ? 'none' : data.state,
      auxCodes: Array.isArray(data.auxCodes) ? [...data.auxCodes] : [],
    };

    // Check for strum data in the combined event
    if (data.strum) {
      event.strum = data.strum;
      this.lastStrumEvent = data.strum;
    }

    // Add to event stream (keep last 50)
    this.tabletEvents = [...this.tabletEvents, event].slice(-50);
  }

  private handleWebSocketUrlChange(e: Event) {
    this.websocketUrl = fieldValue(e);
  }

  private connectInitialWebSocket() {
    if (this.initialConnectionAttempted || !(this.client instanceof StrummerWebSocketClient)) return;
    this.initialConnectionAttempted = true;
    this.initialConnectionPending = true;
    this.client.setAutoReconnect(false);
    this.initialConnectionTimer = setTimeout(() => {
      console.warn(`Automatic WebSocket connection to ${this.websocketUrl} timed out.`);
      this.finishInitialConnection();
      this.client.disconnect();
    }, INITIAL_CONNECTION_TIMEOUT_MS);
    this.client.connect(this.websocketUrl);
  }

  private finishInitialConnection() {
    if (this.initialConnectionTimer !== null) {
      clearTimeout(this.initialConnectionTimer);
      this.initialConnectionTimer = null;
    }
    this.initialConnectionPending = false;
  }

  private connectWebSocket() {
    if (this.connectionPending && !this.initialConnectionPending) return;
    this.finishInitialConnection();
    this.connectionError = '';
    if (this.client instanceof StrummerWebSocketClient) {
      this.client.setAutoReconnect(true);
      this.client.connect(this.websocketUrl);
    }
  }

  private connectBluetooth() {
    this.finishInitialConnection();
    this.connectionError = '';
    void this.client.connectBluetooth();
  }

  private disconnectWebSocket() {
    this.finishInitialConnection();
    this.client.disconnect();
    this.resetData();
  }

  /**
   * Render connection status with WebSocket URL input and Connect/Disconnect buttons
   */
  private renderConnectionStatus() {
    if (this.initialConnectionPending) return nothing;
    if (this.websocketConnected) {
      // Connected state
      const label = this.isMockMode
        ? `Mock${this.websocketServerInfo ? ` · ${this.websocketServerInfo}` : ''}`
        : `${this.client.transport === 'bluetooth' ? 'Bluetooth · ' : ''}${this.websocketServerInfo || 'Connected'}`;
      return html`
        <div class="connection-group">
          <div class="status-badge connected">
            <span class="status-dot"></span>
            ${label}
          </div>
          ${this.isMockMode ? '' : html`
            <sketch-button size="s" variant="secondary" @click=${this.disconnectWebSocket}>
              Disconnect
            </sketch-button>
          `}
        </div>
      `;
    }

    // Disconnected state - show URL input and Connect button
    return html`
      <div class="connection-group">
        <${this.tags.text} type="text" class=${this.spectrum ? '' : 'sketch-input'}
          aria-label="WebSocket server URL"
          size=${this.spectrum ? 'l' : 's'}
          placeholder="ws://localhost:8081"
          ?disabled=${this.connectionPending}
          .value=${this.websocketUrl}
          @input=${this.handleWebSocketUrlChange}
          @keydown=${(event: KeyboardEvent) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              this.connectWebSocket();
            }
          }}
          style=${this.spectrum ? nothing : 'width: 250px;'}></${this.tags.text}>
        <${this.tags.button} size=${this.spectrum ? 'l' : 's'} variant="primary" @click=${this.connectWebSocket}
          ?disabled=${this.connectionPending}>
          Connect
        </${this.tags.button}>
        ${!this.isMockMode && isWebBluetoothSupported() ? html`
          <${this.tags.button} class="connect-bluetooth" size=${this.spectrum ? 'l' : 's'} variant="secondary"
            ?disabled=${this.connectionPending} @click=${this.connectBluetooth}>Connect Bluetooth</${this.tags.button}>
        ` : nothing}
        ${this.connectionPending ? html`
          <span role="status">Connecting...</span>
          <${this.tags.button} size=${this.spectrum ? 'l' : 's'} variant="secondary"
            @click=${this.disconnectWebSocket}>Cancel</${this.tags.button}>
        ` : nothing}
      </div>
      ${this.connectionError ? html`<p class="connection-error" role="alert">${this.connectionError}</p>` : nothing}
    `;
  }

  /**
   * Render config management dialogs
   */
  private renderConfigDialogs() {
    return html`
      ${this.showNewConfigDialog ? html`
        <sketch-dialog
          headline="New Configuration"
          dismissable
          underlay
          @close=${() => this.showNewConfigDialog = false}>
          <div style="padding: 16px;">
            <input type="text" class=${this.spectrum ? '' : 'sketch-input'}
              placeholder="my-config"
              .value=${this.newConfigName}
              @input=${(e: Event) => this.newConfigName = (e.target as HTMLInputElement).value}
              @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter') this.handleCreateConfig(); }}>
            <div style="margin-top: 16px; display: flex; gap: 8px; justify-content: flex-end;">
              <sketch-button variant="secondary" @click=${() => this.showNewConfigDialog = false}>Cancel</sketch-button>
              <sketch-button variant="primary" @click=${this.handleCreateConfig} ?disabled=${!this.newConfigName.trim()}>Create</sketch-button>
            </div>
          </div>
        </sketch-dialog>
      ` : ''}
    `;
  }

  /**
   * Export configuration as a downloadable JSON file
   */
  private handleExportConfig(): void {
    if (!this.fullConfig) return;
    const json = JSON.stringify(this.fullConfig, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'strummer-config.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  /**
   * Load a config file by name
   */
  private handleLoadConfig(configName: string): void {
    this.client.loadConfig(configName);
  }

  /**
   * Create a new config file
   */
  private handleCreateConfig(): void {
    if (!this.newConfigName.trim()) return;
    this.client.createConfig(this.newConfigName.trim());
    this.newConfigName = '';
    this.showNewConfigDialog = false;
  }

  private get configEditor(): ConfigJsonEditor | null {
    return this.renderRoot.querySelector('config-json-editor');
  }

  private openConfigEditor(): void {
    this.editorFilename = this.currentConfigName ?? '';
    this.editorOriginalName = this.editorFilename;
    this.renameStatus = '';
    this.editorApplying = false;
    this.editingConfig = true;
  }

  private closeConfigEditor(): void {
    if (this.pendingRename || this.editorApplying || this.configEditor?.isApplying) return;
    if ((this.configEditor?.hasUnsavedChanges || this.editorFilename !== this.editorOriginalName) &&
        !window.confirm('Discard unsaved JSON and filename edits and return to the dashboard?')) return;
    this.editingConfig = false;
  }

  private handleEditorBeforeUnload = (event: BeforeUnloadEvent): void => {
    if (this.editingConfig && (this.pendingRename || this.editorApplying ||
        this.configEditor?.hasUnsavedChanges || this.editorFilename !== this.editorOriginalName)) {
      event.preventDefault();
      event.returnValue = '';
    }
  };

  private finishRename(message: string): void {
    if (this.renameTimeout) clearTimeout(this.renameTimeout);
    this.renameTimeout = null;
    this.pendingRename = null;
    this.renameStatus = message;
  }

  private handleRenameConfig(): void {
    if (!this.currentConfigName || !this.websocketConnected || this.pendingRename ||
        this.editorApplying || this.configEditor?.isApplying) return;
    if (this.currentConfigName !== this.editorOriginalName || this.configEditor?.hasConflict) {
      this.renameStatus = 'The server configuration or file changed. Reset to current before renaming.';
      return;
    }
    const name = this.editorFilename.trim();
    if (!name || /[\\/]/.test(name) || name === '.' || name === '..') {
      this.renameStatus = 'Enter a filename without directory separators.';
      return;
    }
    const newName = name.endsWith('.json') ? name : `${name}.json`;
    if (newName === this.currentConfigName) {
      this.editorFilename = newName;
      this.renameStatus = 'Filename unchanged.';
      return;
    }
    if (this.availableConfigs.includes(newName)) {
      this.renameStatus = 'A configuration with that filename already exists.';
      return;
    }
    this.pendingRename = { oldName: this.currentConfigName, newName };
    this.renameStatus = 'Saving filename…';
    this.renameTimeout = setTimeout(() => {
      this.finishRename('No confirmation received. Rename outcome unknown; inspect the current filename before retrying.');
    }, 15000);
    this.client.renameConfig(this.currentConfigName, newName);
  }

  private renderConfigEditor() {
    const busy = !!this.pendingRename || this.editorApplying;
    return html`
      <main class="dashboard config-editor-view" aria-label="Edit configuration">
        <div class="config-editor-heading">
          <sketch-button id="config-editor-back" variant="secondary" ?disabled=${busy}
            @click=${this.closeConfigEditor}>Back to dashboard</sketch-button>
          <h1>Edit configuration</h1>
        </div>
        <div class="config-editor-filename">
          <label for="config-editor-filename">Filename</label>
          <input id="config-editor-filename" class=${this.spectrum ? '' : 'sketch-input'} type="text"
            .value=${this.editorFilename} ?disabled=${busy || !this.websocketConnected}
            @input=${(e: Event) => this.editorFilename = (e.target as HTMLInputElement).value}
            @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter') this.handleRenameConfig(); }}>
          <sketch-button id="config-editor-rename" variant="secondary"
            ?disabled=${busy || !this.websocketConnected || !this.editorFilename.trim()}
            @click=${this.handleRenameConfig}>Save filename</sketch-button>
        </div>
        <p role="status">${this.renameStatus}</p>
        <config-json-editor
          .config=${this.strummerConfig?.config ?? null}
          .template=${this.strummerConfig?.configValidationTemplate ?? null}
          .configName=${this.currentConfigName ?? null}
          .connected=${this.websocketConnected}
          .locked=${!!this.pendingRename}
          .result=${this.configApplyResult}
          @editor-state-change=${(event: CustomEvent) => {
            this.editorApplying = event.detail.pending;
            if (!event.detail.dirty && !this.pendingRename) {
              if (this.editorFilename === this.editorOriginalName) this.editorFilename = this.currentConfigName ?? '';
              this.editorOriginalName = this.currentConfigName ?? '';
            }
          }}
          @apply-config=${(event: CustomEvent) => {
            this.editorApplying = true;
            const { config, configName, baseConfig, requestId } = event.detail;
            this.client.applyConfig(config, configName, baseConfig, requestId);
          }}
        ></config-json-editor>
      </main>`;
  }

  /**
   * Handle file upload for config import
   */
  private handleConfigUpload(e: Event): void {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target?.result as string);
        // Use the filename (without extension) as the config name
        const configName = file.name.replace(/\.json$/i, '') + '.json';
        this.client.uploadConfig(configName, data);
      } catch (error) {
        console.error('[Dashboard] Failed to parse uploaded config:', error);
        alert('Failed to parse configuration file');
      }
    };
    reader.readAsText(file);
    // Reset the input so the same file can be uploaded again
    input.value = '';
  }

  /**
   * Extract chord name from chord-related action events
   * Returns null if the action is not chord-related
   */
  private extractChordFromAction(event: ServerActionEvent): string | null {
    const { action, params } = event;

    // Handle set-strum-chord action: params[0] is the chord notation
    if (action === 'set-strum-chord' && params.length > 0 && typeof params[0] === 'string') {
      return params[0];
    }

    // Handle set-chord-in-progression and increment-chord-in-progression
    // These set a chord from a progression, but we need to look up the actual chord
    // For now, we can't easily determine the chord without the progression data
    // So we'll show the progression name instead
    if (action === 'set-chord-in-progression' && params.length >= 2) {
      const progressionName = params[0] as string;
      const index = params[1] as number;

      // Try to get the actual chord from the progression
      const progressions = (this.strummerConfig?.config as any)?.strummer?.chordProgressions;
      if (progressions && progressionName in progressions) {
        const chords = progressions[progressionName];
        if (Array.isArray(chords) && index >= 0 && index < chords.length) {
          return chords[index];
        }
      }

      return `${progressionName}[${index}]`;
    }

    if (action === 'increment-chord-in-progression' && params.length >= 1) {
      const progressionName = params[0] as string;

      // We don't know the current index, so just show the progression name
      return `${progressionName} (next)`;
    }

    return null;
  }

  /**
   * Send a config update to the server
   */
  private updateConfig(path: string, value: unknown) {
    this.client.updateConfig(path, value);
  }

  private resetData() {
    this.tabletData = {
      x: 0, y: 0, pressure: 0,
      tiltX: 0, tiltY: 0, tiltXY: 0,
      primaryButtonPressed: false,
      secondaryButtonPressed: false
    };
    this.pressedButtons = new Set();
    this.lastPressedButton = null;
    this.tabletEvents = [];
    this.lastStrumEvent = null;
    this.lastChordChange = null;
    this.packetCount = 0;
  }

  private handleThemeToggle() {
    this.dispatchEvent(new CustomEvent('theme-toggle', {
      bubbles: true,
      composed: true
    }));
  }

  /**
   * Get the index of the last plucked string based on the last strum event
   */
  private getLastPluckedStringIndex(): number | null {
    if (!this.lastStrumEvent || !this.strummerConfig?.notes) {
      return null;
    }

    // Get the first note from the strum event
    const strumNote = this.lastStrumEvent.notes[0];
    if (!strumNote) {
      return null;
    }

    // Find the matching string index in the config
    const index = this.strummerConfig.notes.findIndex(
      (n: { notation: string; octave: number }) => n.notation === strumNote.note.notation && n.octave === strumNote.note.octave
    );

    return index >= 0 ? index : null;
  }

  /**
   * Get the full typed config from the strummer config
   */
  private get fullConfig(): MidiStrummerConfigData | null {
    if (!this.strummerConfig?.config) return null;
    return this.strummerConfig.config as unknown as MidiStrummerConfigData;
  }

  /**
   * Extract pressed tablet hardware buttons from combined event data.
   * The server sends `auxCodes: number[]` — raw HID scan codes of the buttons
   * that are currently held.
   */
  private extractButtonsFromData(data: CombinedEventData): Set<number> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const codes = (data as any).auxCodes;
    if (Array.isArray(codes)) {
      return new Set<number>(codes.filter((n) => typeof n === 'number'));
    }
    return new Set<number>();
  }

  /**
   * Extract currently-held keyboard keys from combined event data. The server
   * sends `pressedKeys: string[]` with normalized characters (e.g. "a", "1").
   */
  private extractKeysFromData(data: CombinedEventData): Set<string> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const keys = (data as any).pressedKeys;
    if (Array.isArray(keys)) {
      return new Set<string>(keys.filter((k) => typeof k === 'string' && k.length > 0));
    }
    return new Set<string>();
  }

  /**
   * Handle panel toggle from the toggle bar
   */
  private handlePanelToggle(e: CustomEvent<{ panelId: PanelId; visible: boolean }>) {
    this.panelVisibility = { ...this.panelVisibility, [e.detail.panelId]: e.detail.visible };
    savePanelVisibility(this.panelVisibility);
  }

  /**
   * Handle panel close from dashboard-panel close button
   */
  private handlePanelClose(panelId: PanelId) {
    this.panelVisibility = { ...this.panelVisibility, [panelId]: false };
    savePanelVisibility(this.panelVisibility);
  }

  /**
   * Handle MIDI devices refresh
   */
  private handleMidiDevicesRefresh() {
    this.client.requestMidiDevices();
  }

  private handleUsbRescan() {
    if (!this.websocketConnected || this.usbRescanRequest) return;
    const requestId = `usb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    this.usbRescanRequest = requestId;
    this.usbRescanResult = null;
    this.usbRescanTimeout = setTimeout(() => this.finishUsbRescan({
      requestId, success: false,
      message: 'Rescan response timed out. Device status is unknown; check the connection and server logs.',
    }), 15000);
    this.client.rescanUsbDevices(requestId);
  }

  private finishUsbRescan(result: RescanUsbDevicesResult) {
    if (this.usbRescanTimeout) clearTimeout(this.usbRescanTimeout);
    this.usbRescanTimeout = null;
    this.usbRescanRequest = null;
    this.usbRescanResult = result;
  }

  /**
   * Handle restart service request
   */
  private handleRestartService() {
    console.log('[Dashboard] Initiating service restart...');
    this.client.restartService();
  }

  /**
   * Handle MIDI devices apply
   */
  private handleMidiDevicesApply(e: CustomEvent) {
    const { inputPorts, outputPort, passthroughConnections } = e.detail;

    // Update MIDI input ports if specified (server will reconnect)
    // Array of port IDs = connect to those specific ports
    // Empty array = disconnect all inputs
    if (inputPorts !== undefined) {
      this.client.updateConfig('midi.midiInputId', inputPorts);
    }

    // Update MIDI output port if specified and changed
    if (outputPort !== undefined && outputPort !== this.currentMidiOutputPort) {
      this.client.updateConfig('midi.midiOutputId', outputPort);
    }

    // Update MIDI passthrough connections if specified
    if (passthroughConnections !== undefined) {
      this.client.updateConfig('midi.midiPassthrough', passthroughConnections);
    }
  }

  /**
   * Handle config changes from curve-visualizer components
   */
  private handleCurveConfigChange(e: CustomEvent) {
    const detail = e.detail as Record<string, unknown>;
    // The component emits path-value pairs like { 'noteDuration.multiplier': 2 }
    for (const [path, value] of Object.entries(detail)) {
      this.updateConfig(`strummer.${path}`, value);
    }
  }

  /**
   * Handle control changes from curve-visualizer components
   */
  private handleCurveControlChange(e: CustomEvent) {
    const { parameterKey, control } = e.detail as { parameterKey: string; control: string };
    this.updateConfig(`strummer.${parameterKey}.control`, control);
  }

  /**
   * Get the ActionRulesConfig instance from the full config
   */
  private getActionRulesConfig(): ActionRulesConfig | undefined {
    if (!this.fullConfig?.strummer?.actionRules) return undefined;
    return ActionRulesConfig.fromDict(this.fullConfig.strummer.actionRules as unknown as Record<string, unknown>);
  }

  /**
   * Read the persisted device-buttons list from the loaded config.
   */
  private getDeviceButtons(): { code: number; name: string }[] {
    const raw = (this.fullConfig as any)?.deviceButtons?.buttons;
    if (!Array.isArray(raw)) return [];
    return raw.filter((b: any) => typeof b?.code === 'number').map((b: any) => ({
      code: b.code,
      name: typeof b.name === 'string' && b.name.length > 0 ? b.name : `Button ${b.code}`,
    }));
  }

  /** Set of persisted aux HID codes; used by action-rules-config for chip/dropdown visibility. */
  private getDeviceButtonCodes(): Set<number> {
    return new Set(this.getDeviceButtons().map(b => b.code));
  }

  /**
   * Read the persisted device-keys list from the loaded config.
   */
  private getDeviceKeys(): { key: string; name: string }[] {
    const raw = (this.fullConfig as any)?.deviceButtons?.keys;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((k: any) => typeof k?.key === 'string' && k.key.length > 0)
      .map((k: any) => ({
        key: k.key,
        name: typeof k.name === 'string' && k.name.length > 0 ? k.name : `Key ${(k.key as string).toUpperCase()}`,
      }));
  }

  /** Set of persisted keyboard-key characters; used by action-rules-config for chip/dropdown visibility. */
  private getDeviceKeyChars(): Set<string> {
    return new Set(this.getDeviceKeys().map(k => k.key));
  }

  /** Map from ButtonId (e.g. "code:66049", "key:a") to friendly name. */
  private getDeviceButtonLabels(): Record<string, string> {
    const labels: Record<string, string> = {};
    for (const b of this.getDeviceButtons()) {
      labels[`code:${b.code}`] = b.name;
    }
    for (const k of this.getDeviceKeys()) {
      labels[`key:${k.key}`] = k.name;
    }
    return labels;
  }

  /**
   * Handle update-config events from the device-buttons panel.
   */
  private handleDeviceButtonsUpdate(e: CustomEvent) {
    const { path, value } = e.detail as { path: string; value: unknown };
    this.updateConfig(path, value);
  }

  /**
   * Handle toggle-button-detection events from the device-buttons panel.
   * Sends the request to the server; the resulting state is applied via the
   * 'button-detection-state' broadcast subscription.
   */
  private handleToggleButtonDetection(e: CustomEvent) {
    const { enabled } = e.detail as { enabled: boolean };
    if (this.client instanceof StrummerWebSocketClient) {
      this.client.setButtonDetection(enabled);
    } else {
      this.detectingDeviceButtons = enabled;
    }
  }

  /**
   * Format an ActionDefinition into a short string for display.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private formatActionDef(action: any): string {
    if (!action || action === 'none') return 'None';
    if (typeof action === 'string') return action;
    if (Array.isArray(action)) {
      const [name, ...params] = action;
      if (params.length > 0) return `${name}(${params.join(', ')})`;
      return String(name);
    }
    return String(action);
  }

  /**
   * Build mappings for the Performance panel, split into stylus buttons
   * (shown in a row across the top) and numbered tablet buttons (shown in
   * a 2-column grid). Chord-progression group rules are expanded into one
   * entry per button so each button-to-chord assignment is visible.
   */
  private getConfiguredButtonMappings(): {
    stylus: Array<{ kind: 'primary' | 'secondary'; action: string; active: boolean }>;
    buttons: Array<{ buttonNum: number; action: string; active: boolean }>;
  } {
    const cfg = this.getActionRulesConfig();
    const stylus: Array<{ kind: 'primary' | 'secondary'; action: string; active: boolean }> = [];
    const buttons: Array<{ buttonNum: number; action: string; active: boolean }> = [];
    if (!cfg) return { stylus, buttons };
    const pressed = this.getPressedButtonIds();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const progressions: Record<string, string[]> = (this.fullConfig as any)?.strummer?.chordProgressions ?? {};

    const push = (button: ButtonId, action: string) => {
      const id = button.replace('button:', '');
      const active = pressed.has(button);
      if (id === 'primary' || id === 'secondary') {
        stylus.push({ kind: id, action, active });
      } else {
        const num = parseInt(id, 10);
        if (!isNaN(num)) buttons.push({ buttonNum: num, action, active });
      }
    };

    for (const rule of cfg.rules) {
      push(rule.button, this.formatActionDef(rule.action));
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chordModes: ChordModeMap = (this.fullConfig as any)?.strummer?.chordModes ?? {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const harmonic: { startingMode?: string } = (this.fullConfig as any)?.strummer?.harmonicContext ?? {};
    const activeMode = harmonic.startingMode ?? 'major';

    for (const groupRule of cfg.groupRules) {
      const group = cfg.groups.find((g) => g.id === groupRule.groupId);
      if (!group) continue;
      if (groupRule.action.type === 'chord-progression') {
        const chords = progressions[groupRule.action.progression ?? ''] ?? [];
        for (let i = 0; i < group.buttons.length; i++) {
          push(group.buttons[i], chords[i] ?? '–');
        }
      } else if (groupRule.action.type === 'chord-mode') {
        const entries = chordModes[activeMode] ?? [];
        for (let i = 0; i < group.buttons.length; i++) {
          const entry = entries[i];
          push(group.buttons[i], entry ? resolveChordModeEntry(entry)?.display ?? '?' : '–');
        }
      }
    }

    buttons.sort((a, b) => a.buttonNum - b.buttonNum);
    return { stylus, buttons };
  }

  /**
   * Render a compact strip of strings for the Performance panel.
   * Uses CSS positioning (not SVG) so labels and the indicator stay crisp
   * regardless of panel width. Ignores Y; the pen indicator tracks only X.
   */
  private renderPerformanceStrip(hasActiveConnection: boolean) {
    const notes = this.strummerConfig?.notes ?? [];
    const stringCount = notes.length;
    if (stringCount === 0) {
      return html`<div class="performance-strip-empty">No strings configured</div>`;
    }
    const lastPlucked = this.getLastPluckedStringIndex();
    const penInRange = hasActiveConnection && (this.tabletData.x > 0 || this.tabletData.y > 0);
    const isContact = this.tabletData.pressure > 0;
    const isPerform = this.view === 'performance';
    const dotLeft = `${(this.tabletData.x * 100).toFixed(2)}%`;
    const dotOpacity = isContact ? Math.max(0.4, this.tabletData.pressure) : 0.6;
    const indicatorStyle = isPerform
      ? `left: clamp(14px, ${dotLeft}, calc(100% - 14px)); --strum-pressure: ${this.tabletData.pressure}`
      : `left: ${dotLeft}; opacity: ${dotOpacity}`;
    const description = `Strum strings: ${notes.map(note => `${note.notation}${note.octave}`).join(', ')}. ${
      penInRange ? (isContact ? 'Stylus touching.' : 'Stylus hovering.') : 'Stylus not detected.'
    }`;
    return html`
      <div class="ps-container" role=${isPerform ? 'img' : nothing} aria-label=${isPerform ? description : nothing}>
        ${Array.from({ length: stringCount }, (_, i) => {
          const leftPct = ((i + 1) / (stringCount + 1)) * 100;
          const note = notes[i];
          const label = note ? `${note.notation}${note.octave}` : '';
          const plucked = lastPlucked === i;
          return html`
            <div class="ps-string ${plucked ? 'plucked' : ''}" style="left: ${leftPct}%"></div>
            ${label ? html`
              <div class="ps-label ${plucked ? 'plucked' : ''}" style="left: ${leftPct}%">${label}</div>
            ` : ''}
          `;
        })}
        ${penInRange ? html`
          <div class="ps-indicator ${isContact ? 'contact' : 'hover'}"
            style=${indicatorStyle}></div>
        ` : ''}
      </div>
    `;
  }

  /**
   * Convert pressed buttons (Set<number>) to ButtonId format (Set<ButtonId>)
   */
  private getPressedButtonIds(): Set<ButtonId> {
    const buttonIds = new Set<ButtonId>();
    // Add stylus buttons if pressed
    if (this.tabletData.primaryButtonPressed) {
      buttonIds.add('button:primary');
    }
    if (this.tabletData.secondaryButtonPressed) {
      buttonIds.add('button:secondary');
    }
    // Add auxiliary tablet buttons (identified by raw HID scan code)
    for (const code of this.pressedButtons) {
      buttonIds.add(`code:${code}` as ButtonId);
    }
    // Add keyboard keys (identified by character)
    for (const key of this.pressedKeys) {
      buttonIds.add(`key:${key}` as ButtonId);
    }
    return buttonIds;
  }

  /**
   * Handle config changes from the action rules component
   */
  private handleActionRulesConfigChange(e: CustomEvent) {
    const { actionRules } = e.detail;
    this.updateConfig('strummer.actionRules', actionRules);
  }

  /**
   * Handle chord progressions changes
   */
  private handleChordProgressionsChange(e: CustomEvent) {
    const { chordProgressions } = e.detail;
    this.updateConfig('strummer.chordProgressions', chordProgressions);
  }




  /**
   * Compute the list of panels eligible for compact-mode navigation
   * (only ones the user has left visible in the toggle bar).
   */
  private getVisiblePanels(): PanelInfo[] {
    return PANELS.filter(p => this.panelVisibility[p.id]);
  }

  private handlePrevPanel() {
    const visible = this.getVisiblePanels();
    if (visible.length === 0) return;
    const idx = visible.findIndex(p => p.id === this.currentPanelId);
    const prev = visible[(idx - 1 + visible.length) % visible.length];
    this.currentPanelId = prev.id;
  }

  private handleNextPanel() {
    const visible = this.getVisiblePanels();
    if (visible.length === 0) return;
    const idx = visible.findIndex(p => p.id === this.currentPanelId);
    const next = visible[(idx + 1) % visible.length];
    this.currentPanelId = next.id;
  }

  private handleSelectPanel(id: PanelId) {
    this.currentPanelId = id;
  }

  private toggleCompactSettings() {
    this.compactSettingsOpen = !this.compactSettingsOpen;
  }

  private handleCompactPanelToggle(panelId: PanelId, visible: boolean) {
    this.panelVisibility = { ...this.panelVisibility, [panelId]: visible };
    savePanelVisibility(this.panelVisibility);
  }

  private renderChordModePanel() {
    const strummer = this.fullConfig?.strummer;
    const harmonicContext = strummer?.harmonicContext;
    const actionRules = strummer?.actionRules;
    const groupRule = actionRules?.groupRules?.find(rule => rule.action?.type === 'chord-mode');
    const group = groupRule
      ? actionRules?.groups?.find(group => group.id === groupRule.groupId)
      : undefined;

    return html`
      <dashboard-panel title="Chord Mode" panelId="chordModePerformance"
        .closable=${this.view !== 'performance'} .draggable=${false} .minimizable=${false}
        @panel-close=${() => this.handlePanelClose('chordModePerformance')}>
        <div style="display:flex;flex-direction:column;height:100%">
          <chord-mode-performance
            .chordModes=${strummer?.chordModes ?? {}}
            .modeName=${this.strummerConfig?.harmonicContextMode ?? harmonicContext?.startingMode ?? 'major'}
            .allModeNames=${Object.keys(strummer?.chordModes ?? {})}
            .root=${harmonicContext?.startingRoot ?? 'C'}
            .octave=${strummer?.pitch?.startingOctave ?? 4}
            .pitchOffset=${this.strummerConfig?.pitchOffset ?? 0}
            .buttons=${group?.buttons ?? []}
            .activeIndex=${this.chordModeActiveIndex}>
          </chord-mode-performance>
          <div style="flex:1"></div>
          <div style="margin-top:16px">
            ${this.renderPerformanceStrip(this.websocketConnected)}
          </div>
        </div>
      </dashboard-panel>
    `;
  }

  private renderStrumVisualizerContent(connected: boolean) {
    return html`
      <div class="visualizer-wrapper">
        <strum-visualizer
          .spectrum=${this.spectrum}
          mode="tablet"
          .socketMode=${connected}
          .tabletConnected=${connected}
          .externalTabletData=${this.tabletData}
          .externalPressedButtons=${this.pressedButtons}
          .stringCount=${this.strummerConfig?.notes?.length ?? 6}
          .notes=${this.strummerConfig?.notes ?? []}
          .externalLastPluckedString=${this.getLastPluckedStringIndex()}>
        </strum-visualizer>
      </div>
      <div class="data-values compact">
        <div class="data-item">
          <span class="data-label">X</span>
          <span class="data-value ${this.tabletData.x === 0 ? 'zero' : ''}">${formatValue(this.tabletData.x)}</span>
        </div>
        <div class="data-item">
          <span class="data-label">Y</span>
          <span class="data-value ${this.tabletData.y === 0 ? 'zero' : ''}">${formatValue(this.tabletData.y)}</span>
        </div>
        <div class="data-item">
          <span class="data-label">Btn</span>
          <span class="data-value ${this.pressedButtons.size > 0 ? 'active' : ''}">${this.lastPressedButton !== null ? this.lastPressedButton : '–'}</span>
        </div>
      </div>
    `;
  }

  private renderStylusVisualizerContent(connected: boolean) {
    return html`
      <div class="visualizer-wrapper">
        <tablet-visualizer
          .spectrum=${this.spectrum}
          mode="tilt"
          .socketMode=${connected}
          .tabletConnected=${connected}
          .externalTabletData=${this.tabletData}
          .externalPressedButtons=${this.pressedButtons}>
        </tablet-visualizer>
      </div>
      <div class="data-values compact">
        <div class="data-item">
          <span class="data-label">Pressure</span>
          <span class="data-value ${this.tabletData.pressure === 0 ? 'zero' : ''}">${formatValue(this.tabletData.pressure)}</span>
        </div>
        <div class="data-item">
          <span class="data-label">Tilt X</span>
          <span class="data-value ${this.tabletData.tiltX === 0 ? 'zero' : ''}">${formatValue(this.tabletData.tiltX)}</span>
        </div>
        <div class="data-item">
          <span class="data-label">Tilt Y</span>
          <span class="data-value ${this.tabletData.tiltY === 0 ? 'zero' : ''}">${formatValue(this.tabletData.tiltY)}</span>
        </div>
      </div>
    `;
  }

  private renderEventsContent(isMock = false) {
    return html`
      <strum-events-display
        .events=${this.tabletEvents}
        .isEmpty=${this.tabletEvents.length === 0}
        .lastStrumEvent=${this.lastStrumEvent}
        .lastChordChange=${this.lastChordChange}
        .deviceInfo=${{ packetCount: this.packetCount, isMock, isTranslated: true }}>
      </strum-events-display>
    `;
  }

  private renderPerformanceDiagnosticsTabs() {
    return viewNavigation('performance-diagnostics-tabs', 'Tablet diagnostics views', [
      { id: 'strum', label: 'Pad' }, { id: 'tablet', label: 'Stylus' }, { id: 'events', label: 'Events' },
    ] as const, this.performanceDiagnosticsView, view => { this.performanceDiagnosticsView = view; },
    'performance-diagnostics-panel');
  }

  private renderCurveSettingsContent(key: 'noteVelocity' | 'noteDuration' | 'pitchBend', compact = false) {
    const defaults = {
      noteVelocity: {
        label: 'Note Velocity', control: 'pressure', outputLabel: 'Velocity', color: '#51cf66',
        config: { min: 0, max: 127, curve: 4, spread: 'direct', multiplier: 1 },
      },
      noteDuration: {
        label: 'Note Duration', control: 'tiltXY', outputLabel: 'Duration', color: '#f59f00',
        config: { min: 0.15, max: 1.5, curve: 1, spread: 'inverse', multiplier: 1 },
      },
      pitchBend: {
        label: 'Pitch Bend', control: 'yaxis', outputLabel: 'Bend', color: '#339af0',
        config: { min: -1, max: 1, curve: 4, spread: 'central', multiplier: 1 },
      },
    } as const;
    const settings = defaults[key];
    return html`
      <curve-visualizer
        .spectrum=${this.spectrum}
        label=${settings.label} parameterKey=${key}
        control=${this.fullConfig?.strummer?.[key]?.control ?? settings.control}
        outputLabel=${settings.outputLabel} color=${settings.color} ?compact=${compact}
        .config=${this.fullConfig?.strummer?.[key] ?? settings.config}
        @config-change=${this.handleCurveConfigChange}
        @control-change=${this.handleCurveControlChange}>
      </curve-visualizer>
    `;
  }

  private renderStrummingSettingsContent() {
    const slideMode = this.spectrum && this.fullConfig?.strummer?.mode === 'slide';
    const mode = html`
        <div class="setting-row mode-setting">
          <${this.tags.label} for="field-1">Mode</${this.tags.label}>
          <${this.tags.picker} class=${this.spectrum ? '' : 'sketch-select'} size=${this.spectrum ? 'l' : 's'} aria-label="Mode"
            .value=${this.fullConfig?.strummer?.mode ?? 'strum'}
            @change=${(e: Event) => this.updateConfig('strummer.mode', fieldValue(e))} id="field-1">
            <${this.tags.option} value="strum" ?selected=${(this.fullConfig?.strummer?.mode ?? 'strum') === 'strum'}>Strum</${this.tags.option}>
            <${this.tags.option} value="slide" ?selected=${this.fullConfig?.strummer?.mode === 'slide'}>Slide</${this.tags.option}>
          </${this.tags.picker}>
        </div>
    `;
    const pressureSettings = html`
        <div class="setting-row">
          <${this.tags.label} for="field-2">Pressure Threshold</${this.tags.label}>
          <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} aria-label="Pressure Threshold"
            .value=${numberValue(this.spectrum, this.fullConfig?.strummer?.strumming?.pressureThreshold ?? 0.1)} step="0.01" min="0" max="1"
            @change=${(e: Event) => this.updateConfig('strummer.strumming.pressureThreshold', Number(fieldValue(e)))} id="field-2" size=${this.spectrum ? 'l' : undefined}></${this.tags.number}>
        </div>
        <div class="setting-row">
          <${this.tags.label} for="field-3">Pressure Buffer Size</${this.tags.label}>
          <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} aria-label="Pressure Buffer Size"
            .value=${numberValue(this.spectrum, this.fullConfig?.strummer?.strumming?.pressureBufferSize ?? 10)} step="1" min="2" max="40"
            @change=${(e: Event) => this.updateConfig('strummer.strumming.pressureBufferSize', Number(fieldValue(e)))} id="field-3" size=${this.spectrum ? 'l' : undefined}></${this.tags.number}>
        </div>
    `;
    const midiChannel = html`
        <div class="setting-row">
          <${this.tags.label} for="field-4">MIDI Channel</${this.tags.label}>
          <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} aria-label="MIDI Channel"
            .value=${numberValue(this.spectrum, this.fullConfig?.strummer?.strumming?.midiChannel ?? 1)} step="1" min="1" max="16"
            @change=${(e: Event) => this.updateConfig('strummer.strumming.midiChannel', Number(fieldValue(e)))} id="field-4" size=${this.spectrum ? 'l' : undefined}></${this.tags.number}>
        </div>
    `;
    const spreadSettings = html`
        <div class="setting-row">
          <${this.tags.label} for="field-5">Upper Note Spread</${this.tags.label}>
          <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} aria-label="Upper Note Spread"
            .value=${numberValue(this.spectrum, this.fullConfig?.strummer?.strumming?.upperNoteSpread ?? 3)} step="1" min="0" max="12"
            @change=${(e: Event) => this.updateConfig('strummer.strumming.upperNoteSpread', Number(fieldValue(e)))} id="field-5" size=${this.spectrum ? 'l' : undefined}></${this.tags.number}>
        </div>
        <div class="setting-row">
          <${this.tags.label} for="field-6">Lower Note Spread</${this.tags.label}>
          <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} aria-label="Lower Note Spread"
            .value=${numberValue(this.spectrum, this.fullConfig?.strummer?.strumming?.lowerNoteSpread ?? 3)} step="1" min="0" max="12"
            @change=${(e: Event) => this.updateConfig('strummer.strumming.lowerNoteSpread', Number(fieldValue(e)))} id="field-6" size=${this.spectrum ? 'l' : undefined}></${this.tags.number}>
        </div>
    `;
    const reverseDirection = html`
        <div class="setting-row reverse-direction-setting">
          <${this.tags.label} for="reverse-direction">Reverse Direction</${this.tags.label}>
          <${this.tags.switch} title="Reverse Direction" label="Reverse Direction" size=${this.spectrum ? 'l' : 'xl'}
            id="reverse-direction"
            ?checked=${this.fullConfig?.strummer?.strumming?.invertX ?? false}
            @change=${(e: Event) => this.updateConfig('strummer.strumming.invertX', fieldChecked(e))}>
          </${this.tags.switch}>
        </div>
    `;
    return html`
      <div class="settings-form strumming-settings">
        ${this.spectrum ? html`
          <div class="settings-fields shared-settings" role="group" aria-label="Mode and common settings">
            ${midiChannel}
            ${reverseDirection}
            ${mode}
          </div>
          <hr class="strum-settings-divider">
          <div class="settings-fields mode-settings" role="group" aria-label=${slideMode ? 'Slide settings' : 'Strum settings'}>
            ${slideMode ? this.renderSlideSettingsFields() : html`${pressureSettings}${spreadSettings}`}
          </div>
        ` : html`${mode}${pressureSettings}${midiChannel}${spreadSettings}${reverseDirection}`}
      </div>
    `;
  }

  private renderStrumReleaseContent() {
    return html`
      <div class="settings-form">
        <div class="setting-row">
          <${this.tags.label} for="field-7">MIDI Note</${this.tags.label}>
          <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} aria-label="MIDI Note"
            .value=${numberValue(this.spectrum, this.fullConfig?.strummer?.strumRelease?.midiNote ?? 38)} step="1" min="0" max="127"
            @change=${(e: Event) => this.updateConfig('strummer.strumRelease.midiNote', Number(fieldValue(e)))} id="field-7" size=${this.spectrum ? 'xl' : undefined}></${this.tags.number}>
        </div>
        <div class="setting-row">
          <${this.tags.label} for="field-8">MIDI Channel</${this.tags.label}>
          <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} aria-label="MIDI Channel"
            .value=${numberValue(this.spectrum, this.fullConfig?.strummer?.strumRelease?.midiChannel ?? 10)} step="1" min="1" max="16"
            @change=${(e: Event) => this.updateConfig('strummer.strumRelease.midiChannel', Number(fieldValue(e)))} id="field-8" size=${this.spectrum ? 'xl' : undefined}></${this.tags.number}>
        </div>
        <div class="setting-row">
          <${this.tags.label} for="field-9">Max Duration</${this.tags.label}>
          <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} aria-label="Max Duration"
            .value=${numberValue(this.spectrum, this.fullConfig?.strummer?.strumRelease?.maxDuration ?? 0.25)} step="0.05" min="0.05" max="2"
            @change=${(e: Event) => this.updateConfig('strummer.strumRelease.maxDuration', Number(fieldValue(e)))} id="field-9" size=${this.spectrum ? 'xl' : undefined}></${this.tags.number}>
        </div>
        <div class="setting-row">
          <${this.tags.label} for="field-10">Velocity Multiplier</${this.tags.label}>
          <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} aria-label="Velocity Multiplier"
            .value=${numberValue(this.spectrum, this.fullConfig?.strummer?.strumRelease?.velocityMultiplier ?? 1.0)} step="0.1" min="0.1" max="2"
            @change=${(e: Event) => this.updateConfig('strummer.strumRelease.velocityMultiplier', Number(fieldValue(e)))} id="field-10" size=${this.spectrum ? 'xl' : undefined}></${this.tags.number}>
        </div>
      </div>
    `;
  }

  private renderSlideContent() {
    return html`
      <div class="settings-form">
        ${this.renderSlideSettingsFields()}
      </div>
    `;
  }

  private renderSlideSettingsFields() {
    return html`
        <div class="setting-row">
          <${this.tags.label} for="field-11">Pressure Threshold</${this.tags.label}>
          <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} aria-label="Pressure Threshold"
            .value=${numberValue(this.spectrum, this.fullConfig?.strummer?.slide?.pressureThreshold ?? 0.1)} step="0.01" min="0" max="1"
            @change=${(e: Event) => this.updateConfig('strummer.slide.pressureThreshold', Number(fieldValue(e)))} id="field-11" size=${this.spectrum ? 'l' : undefined}></${this.tags.number}>
        </div>
        <div class="setting-row">
          <${this.tags.label} for="field-12">Max Bend (semitones)</${this.tags.label}>
          <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} aria-label="Max Bend (semitones)"
            .value=${numberValue(this.spectrum, this.fullConfig?.strummer?.slide?.maxBendSemitones ?? 24)} step="0.5" min="1" max="48"
            @change=${(e: Event) => this.updateConfig('strummer.slide.maxBendSemitones', Number(fieldValue(e)))} id="field-12" size=${this.spectrum ? 'l' : undefined}></${this.tags.number}>
        </div>
        <div class="setting-row">
          <${this.tags.label} for="field-13">Pressure Modulation</${this.tags.label}>
          <${this.tags.picker} class=${this.spectrum ? '' : 'sketch-select'} size=${this.spectrum ? 'l' : 's'} aria-label="Pressure Modulation"
            .value=${this.fullConfig?.strummer?.slide?.pressureModulation?.type ?? 'aftertouch'}
            @change=${(e: Event) => this.updateConfig('strummer.slide.pressureModulation.type', fieldValue(e))} id="field-13">
            <${this.tags.option} value="none" ?selected=${this.fullConfig?.strummer?.slide?.pressureModulation?.type === 'none'}>None</${this.tags.option}>
            <${this.tags.option} value="aftertouch" ?selected=${(this.fullConfig?.strummer?.slide?.pressureModulation?.type ?? 'aftertouch') === 'aftertouch'}>Aftertouch</${this.tags.option}>
            <${this.tags.option} value="cc" ?selected=${this.fullConfig?.strummer?.slide?.pressureModulation?.type === 'cc'}>Control Change</${this.tags.option}>
          </${this.tags.picker}>
        </div>
        ${this.fullConfig?.strummer?.slide?.pressureModulation?.type === 'cc' ? html`
          <div class="setting-row">
            <${this.tags.label} for="field-14">CC Preset</${this.tags.label}>
            <${this.tags.picker} class=${this.spectrum ? '' : 'sketch-select'} size=${this.spectrum ? 'l' : 's'} aria-label="CC Preset"
              .value=${String(PRESSURE_MODULATION_CC_PRESETS.find(p => p.ccNumber === (this.fullConfig?.strummer?.slide?.pressureModulation?.ccNumber ?? 11))?.ccNumber ?? '')}
              @change=${(e: Event) => {
                const v = fieldValue(e);
                if (v !== '') this.updateConfig('strummer.slide.pressureModulation.ccNumber', Number(v));
              }} id="field-14">
              ${PRESSURE_MODULATION_CC_PRESETS.map(p => html`
                <${this.tags.option} value=${String(p.ccNumber)} ?selected=${(this.fullConfig?.strummer?.slide?.pressureModulation?.ccNumber ?? 11) === p.ccNumber}>${p.label}</${this.tags.option}>
              `)}
              <${this.tags.option} value="" ?selected=${!PRESSURE_MODULATION_CC_PRESETS.some(p => p.ccNumber === (this.fullConfig?.strummer?.slide?.pressureModulation?.ccNumber ?? 11))}>Custom</${this.tags.option}>
            </${this.tags.picker}>
          </div>
          <div class="setting-row">
            <${this.tags.label} for="field-15">CC Number</${this.tags.label}>
            <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} aria-label="CC Number"
              .value=${numberValue(this.spectrum, this.fullConfig?.strummer?.slide?.pressureModulation?.ccNumber ?? 11)} step="1" min="0" max="127"
              @change=${(e: Event) => this.updateConfig('strummer.slide.pressureModulation.ccNumber', Number(fieldValue(e)))} id="field-15" size=${this.spectrum ? 'l' : undefined}></${this.tags.number}>
          </div>
        ` : ''}
        ${(this.fullConfig?.strummer?.slide?.pressureModulation?.type ?? 'aftertouch') !== 'none' ? html`
          <div class="setting-row">
            <${this.tags.label} for="field-16">Modulation Min</${this.tags.label}>
            <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} aria-label="Modulation Min"
              .value=${numberValue(this.spectrum, this.fullConfig?.strummer?.slide?.pressureModulation?.minValue ?? 0)} step="1" min="0" max="127"
              @change=${(e: Event) => this.updateConfig('strummer.slide.pressureModulation.minValue', Number(fieldValue(e)))} id="field-16" size=${this.spectrum ? 'l' : undefined}></${this.tags.number}>
          </div>
          <div class="setting-row">
            <${this.tags.label} for="field-17">Modulation Max</${this.tags.label}>
            <${this.tags.number} type="number" class=${this.spectrum ? '' : 'sketch-input'} aria-label="Modulation Max"
              .value=${numberValue(this.spectrum, this.fullConfig?.strummer?.slide?.pressureModulation?.maxValue ?? 127)} step="1" min="0" max="127"
              @change=${(e: Event) => this.updateConfig('strummer.slide.pressureModulation.maxValue', Number(fieldValue(e)))} id="field-17" size=${this.spectrum ? 'l' : undefined}></${this.tags.number}>
          </div>
        ` : ''}
    `;
  }

  private renderPerformanceStrumSettings() {
    const tab = this.performanceStrumSettingsTab;
    const label = STRUM_SETTINGS_TABS.find(item => item.id === tab)!.label;
    const releaseActive = this.fullConfig?.strummer?.strumRelease?.active ?? false;
    return html`
      <section class="performance-strum-settings" aria-label="Strum">
        ${viewNavigation('performance-settings-tabs', 'Strum views', STRUM_SETTINGS_TABS,
          tab, value => { this.performanceStrumSettingsTab = value; }, 'performance-settings-panel')}
        <div class="performance-settings-content" id="performance-settings-panel" role="tabpanel"
          aria-labelledby=${`performance-settings-tabs-${tab}-tab`} aria-label=${label} tabindex="0">
          ${tab === 'noteVelocity' || tab === 'noteDuration' || tab === 'pitchBend'
            ? this.renderCurveSettingsContent(tab)
            : html`
                <div class="performance-settings-group">
                  ${this.renderStrummingSettingsContent()}
                  <section class="performance-strum-release" aria-labelledby="performance-strum-release-heading">
                    <div class="performance-release-heading">
                      <h2 id="performance-strum-release-heading">Strum Release</h2>
                      <sp-action-button type="button" toggles ?selected=${releaseActive} label="Enable strum release"
                        ?disabled=${!this.websocketConnected}
                        @change=${(event: Event) => event.preventDefault()}
                        @click=${() => this.updateConfig('strummer.strumRelease.active', !releaseActive)}>
                        ${releaseActive ? 'Enabled' : 'Disabled'}
                      </sp-action-button>
                    </div>
                    ${this.renderStrumReleaseContent()}
                  </section>
                </div>
              `}
        </div>
      </section>
    `;
  }

  private renderMidiInputContent() {
    return html`
      <div class="midi-panel-content">
        <div class="midi-status-row">
          <div class="status-badge small ${this.serverMidiConnected ? 'connected' : 'disconnected'}">
            <span class="status-dot"></span>
            ${this.serverMidiConnected ? 'connected' : 'disconnected'}
          </div>
        </div>
        <div class="midi-notes compact">
          <span class="midi-notes-label">Notes:</span>
          <span class="midi-notes-value">${this.serverMidiNotes.length > 0
            ? this.serverMidiNotes.map((n) => `${n.notation}${n.octave}`).join(', ') : '—'}</span>
        </div>
        <div class="midi-input-mode-row">
          <span class="midi-notes-label">Input Mode:</span>
          <${this.tags.picker} class=${this.spectrum ? '' : 'sketch-select'} size=${this.spectrum ? 'xl' : 's'} aria-label="Input Mode"
            .value=${this.fullConfig?.midi?.inputMode ?? 'direct'}
            @change=${(e: Event) => this.updateConfig('midi.inputMode', fieldValue(e))}>
            <${this.tags.option} value="direct" ?selected=${(this.fullConfig?.midi?.inputMode ?? 'direct') === 'direct'}>Direct</${this.tags.option}>
            <${this.tags.option} value="majorScale" ?selected=${this.fullConfig?.midi?.inputMode === 'majorScale'}>Major Scale</${this.tags.option}>
            <${this.tags.option} value="minorScale" ?selected=${this.fullConfig?.midi?.inputMode === 'minorScale'}>Minor Scale</${this.tags.option}>
            <${this.tags.option} value="autoScale" ?selected=${this.fullConfig?.midi?.inputMode === 'autoScale'}>Auto Scale</${this.tags.option}>
          </${this.tags.picker}>
        </div>
        ${this.lastMidiPortName ? html`<div class="midi-source">from: ${this.lastMidiPortName}</div>` : ''}
      </div>
    `;
  }

  private renderMidiDevicesContent() {
    return html`
      <midi-devices-config
        .spectrum=${this.spectrum}
        .inputPorts=${this.midiInputPorts}
        .outputPorts=${this.midiOutputPorts}
        .currentInputPorts=${this.currentMidiInputPorts}
        .currentOutputPort=${this.currentMidiOutputPort}
        .passthroughConnections=${this.midiPassthroughConnections}
        .loopbackInputPortIds=${this.loopbackInputPortIds}
        @refresh-devices=${this.handleMidiDevicesRefresh}
        @apply-devices=${this.handleMidiDevicesApply}>
      </midi-devices-config>
    `;
  }

  private renderPerformanceSystemView() {
    const labels = { devices: 'MIDI', network: 'Networking', diagnostics: 'Diagnostics' } as const;
    return html`
      <section class="performance-system" aria-label="System">
        <div class="system-device-actions">
          ${viewNavigation('performance-system-tabs', 'System views',
            (['devices', 'network', 'diagnostics'] as const).map(id => ({ id, label: labels[id] })),
            this.performanceSystemTab, value => { this.performanceSystemTab = value; })}
          <${this.tags.button} class="rescan-usb-devices" variant="secondary" size="xl"
            ?disabled=${!this.websocketConnected || !!this.usbRescanRequest}
            @click=${this.handleUsbRescan}>${this.usbRescanRequest ? 'Rescanning...' : 'Rescan USB Devices'}</${this.tags.button}>
        </div>
        <span class="usb-rescan-status" role="status" aria-live="polite"
          ?hidden=${!this.usbRescanRequest && !this.usbRescanResult}>
          ${this.usbRescanRequest ? 'Checking devices...' : this.usbRescanResult
            ? `${this.usbRescanResult.success ? '' : 'Rescan incomplete. '}${this.usbRescanResult.message}` : ''}
        </span>
        ${this.performanceSystemTab === 'diagnostics' ? this.renderPerformanceDiagnosticsTabs() : ''}
        <div class="performance-system-content">
          <div id="performance-system-tabs-devices-panel" role="tabpanel" aria-labelledby="performance-system-tabs-devices-tab"
            tabindex="0" ?hidden=${this.performanceSystemTab !== 'devices'}>
            ${this.renderMidiDevicesContent()}
            <section class="performance-midi-input" aria-labelledby="performance-midi-input-heading">
              <h2 id="performance-midi-input-heading">MIDI Input</h2>
              ${this.renderMidiInputContent()}
            </section>
          </div>
          <div id="performance-system-tabs-network-panel" role="tabpanel" aria-labelledby="performance-system-tabs-network-tab"
            tabindex="0" ?hidden=${this.performanceSystemTab !== 'network'}>
            <network-settings-panel .client=${this.client} .spectrum=${true}></network-settings-panel>
          </div>
          <div class="performance-diagnostics" id="performance-system-tabs-diagnostics-panel" role="tabpanel"
            aria-labelledby="performance-system-tabs-diagnostics-tab" tabindex="0"
            ?hidden=${this.performanceSystemTab !== 'diagnostics'}>
            <div id="performance-diagnostics-panel" role="tabpanel"
              aria-labelledby=${`performance-diagnostics-tabs-${this.performanceDiagnosticsView}-tab`}>
            ${this.performanceDiagnosticsView === 'strum' ? this.renderStrumVisualizerContent(this.websocketConnected)
              : this.performanceDiagnosticsView === 'tablet' ? this.renderStylusVisualizerContent(this.websocketConnected)
                : this.renderEventsContent(this.isMockMode)}
            </div>
          </div>
        </div>
      </section>
    `;
  }

  private renderActionRulesContent(mode: 'actions' | 'groups') {
    return html`
      <action-rules-config
        .spectrum=${this.spectrum}
        id=${mode === 'actions' ? 'actions-config' : 'groups-config'} mode=${mode}
        .config=${this.getActionRulesConfig()}
        .chordProgressions=${this.fullConfig?.strummer?.chordProgressions ?? {}}
        .chordModes=${this.fullConfig?.strummer?.chordModes ?? {}}
        .pressedButtons=${this.getPressedButtonIds()}
        .triggeredActions=${mode === 'actions' ? this.triggeredActions : []}
        .knownAuxCodes=${this.getDeviceButtonCodes()}
        .knownKeys=${this.getDeviceKeyChars()}
        .buttonLabels=${this.getDeviceButtonLabels()}
        .hasPrimaryButton=${true} .hasSecondaryButton=${true}
        @config-change=${this.handleActionRulesConfigChange}
        @form-state-change=${(e: CustomEvent<{ open: boolean; title: string }>) => {
          if (mode === 'actions') this.actionsFormState = e.detail;
          else this.groupsFormState = e.detail;
        }}>
      </action-rules-config>
    `;
  }

  private renderDeviceButtonsContent() {
    return html`
      <device-buttons-panel
        .spectrum=${this.spectrum}
        .buttons=${this.getDeviceButtons()}
        .keys=${this.getDeviceKeys()}
        .detecting=${this.detectingDeviceButtons}
        @update-config=${this.handleDeviceButtonsUpdate}
        @toggle-button-detection=${this.handleToggleButtonDetection}>
      </device-buttons-panel>
    `;
  }

  private renderChordProgressionsContent() {
    return html`
      <chord-progression-creator
        .spectrum=${this.spectrum}
        .chordProgressions=${this.fullConfig?.strummer?.chordProgressions ?? {}}
        @progressions-change=${this.handleChordProgressionsChange}>
      </chord-progression-creator>
    `;
  }

  private renderPerformanceActionsView() {
    const tab = this.performanceActionsTab;
    const form = tab === 'actions' ? this.actionsFormState : this.groupsFormState;
    const editor = () => tab === 'actions' ? this.actionsConfigRef : this.groupsConfigRef;
    return html`
      <section class="performance-actions" aria-label="Controls" ?hidden=${this.view !== 'actions'}>
        ${viewNavigation('performance-actions-tabs', 'Controls views', [
          { id: 'actions', label: 'Actions' }, { id: 'groups', label: 'Groups' },
          { id: 'device-buttons', label: 'Device Buttons' },
        ] as const, tab, value => { this.performanceActionsTab = value; })}
        ${tab === 'actions' || tab === 'groups' ? html`
          <div class="performance-actions-editor-toolbar">
            ${form.open ? html`
              <sp-action-button type="button" quiet label=${tab === 'actions' ? 'Back to actions' : 'Back to groups'}
                @click=${() => editor()?.closeForm()}>
                <sp-icon-chevron-left slot="icon" aria-hidden="true"></sp-icon-chevron-left>
              </sp-action-button>
              <span>${form.title}</span>
            ` : html`
              <sp-action-button type="button" class=${tab === 'actions' ? 'add-action' : ''} ?quiet=${tab === 'actions'}
                @click=${() => tab === 'actions' ? editor()?.openAddAction() : editor()?.openAddGroup()}>
                ${tab === 'actions' ? html`<sp-icon-add slot="icon" aria-hidden="true"></sp-icon-add>` : nothing}
                ${tab === 'actions' ? 'Add Action' : 'Add Group'}
              </sp-action-button>
            `}
          </div>
        ` : ''}
        <div class="performance-actions-content">
          <div id="performance-actions-tabs-actions-panel" role="tabpanel" aria-labelledby="performance-actions-tabs-actions-tab"
            tabindex="0" ?hidden=${tab !== 'actions'}>
            ${this.renderActionRulesContent('actions')}
          </div>
          <div id="performance-actions-tabs-groups-panel" role="tabpanel" aria-labelledby="performance-actions-tabs-groups-tab"
            tabindex="0" ?hidden=${tab !== 'groups'}>
            ${this.renderActionRulesContent('groups')}
          </div>
          <div id="performance-actions-tabs-device-buttons-panel" role="tabpanel" aria-labelledby="performance-actions-tabs-device-buttons-tab"
            tabindex="0" ?hidden=${tab !== 'device-buttons'}>
            ${this.renderDeviceButtonsContent()}
          </div>
        </div>
      </section>
    `;
  }

  private renderPerformanceChordsView() {
    const tab = this.performanceChordsTab;
    return html`
      <section class="performance-chords" aria-label="Chords" ?hidden=${this.view !== 'chords'}>
        ${viewNavigation('performance-chords-tabs', 'Chords views', [
          { id: 'progressions', label: 'Progressions' }, { id: 'harmonics', label: 'Harmonics' },
        ] as const, tab, value => { this.performanceChordsTab = value; })}
        <div class="performance-chords-content">
          <div id="performance-chords-tabs-progressions-panel" role="tabpanel" aria-labelledby="performance-chords-tabs-progressions-tab"
            tabindex="0" ?hidden=${tab !== 'progressions'}>
            ${this.renderChordProgressionsContent()}
          </div>
          <div id="performance-chords-tabs-harmonics-panel" role="tabpanel" aria-labelledby="performance-chords-tabs-harmonics-tab"
            tabindex="0" ?hidden=${tab !== 'harmonics'}>
            <chord-mode-editor
              .chordModes=${this.fullConfig?.strummer?.chordModes ?? {}}
              .protectedModes=${[
                this.fullConfig?.strummer?.harmonicContext?.startingMode ?? 'major',
                this.strummerConfig?.harmonicContextMode ?? this.fullConfig?.strummer?.harmonicContext?.startingMode ?? 'major',
              ]}
              @chord-modes-change=${(event: CustomEvent<{ chordModes: ChordModeMap }>) => this.updateConfig('strummer.chordModes', event.detail.chordModes)}>
            </chord-mode-editor>
          </div>
        </div>
      </section>
    `;
  }

  private renderPerformanceView() {
    const section = this.view === 'performance' ? 'perform' : this.view;
    const connected = this.websocketConnected;
    const strummer = this.fullConfig?.strummer;
    const harmonicContext = strummer?.harmonicContext;
    const output = this.midiOutputPorts.find(port => String(port.id) === String(this.currentMidiOutputPort));
    const inputs = this.midiInputPorts.filter(port => this.currentMidiInputPorts.includes(port.id));
    const midiOutput = !connected ? 'Unavailable'
      : this.currentMidiOutputPort === null ? 'Not connected' : output?.name ?? 'Connected';
    const midiInput = !connected ? 'Unavailable'
      : inputs.length > 0 ? inputs.map(port => port.name).join(', ')
        : this.serverMidiConnected ? this.lastMidiPortName ?? 'Connected' : 'Not connected';
    const connectionLabel = this.isMockMode ? 'Mock preview' : connected
      ? `Backend connected${this.client.transport === 'bluetooth' ? ' (Bluetooth)' : ''}` : 'Backend disconnected';
    const host = window.location.hostname || 'Unknown';
    const tabletStatus = !connected ? 'Unavailable' : this.tabletConnected ? 'Connected' : 'Not connected';
    const configName = connected ? this.currentConfigName ?? 'None' : 'Unavailable';
    const sectionLabel = section === 'perform' ? 'Perform'
      : section === 'system' ? 'System'
        : section === 'actions' ? 'Controls' : section === 'chords' ? 'Chords' : 'Strum';
    const navigationItems = [
      { label: 'Perform', section: 'perform' },
      { label: 'Strum', section: 'strum-settings' },
      { label: 'System', section: 'system' },
      { label: 'Controls', section: 'actions' },
      { label: 'Chords', section: 'chords' },
      { label: 'Panels', section: 'panels' },
    ] as const;
    const footerGroups = [
      html`
        ${connected && !this.isMockMode ? html`
        <sp-action-button quiet class="performance-connection connected"
          label="Disconnect backend" aria-label="Disconnect backend"
          title="Disconnect to choose Wi-Fi or Bluetooth" @click=${this.disconnectWebSocket}>
          <span class="performance-status-dot" aria-hidden="true"></span>
          <span class="performance-connection-label">${connectionLabel}</span>
        </sp-action-button>
        ` : html`<div class="performance-connection ${connected ? 'connected' : ''}" title=${connectionLabel}>
          <span class="performance-status-dot" aria-hidden="true"></span>
          <span class="performance-connection-label">${connectionLabel}</span>
        </div>`}
        <dl><div><dt>IP / host</dt><dd title=${host}>${host}</dd></div></dl>
      `,
      html`<dl>
        <div><dt>MIDI out</dt><dd title=${midiOutput}>${midiOutput}</dd></div>
        <div><dt>MIDI in</dt><dd title=${midiInput}>${midiInput}</dd></div>
      </dl>`,
      html`<dl>
        <div><dt>Tablet</dt><dd title=${tabletStatus}>${tabletStatus}</dd></div>
        <div><dt>Config</dt><dd title=${configName}>${configName}</dd></div>
      </dl>`,
    ];
    const footerPageCount = Math.ceil(footerGroups.length / this.performanceFooterGroupsPerPage);

    return html`
      <sp-theme class="performance-theme" system="spectrum" color=${this.performanceThemeColor} scale="large">
      <div class="dashboard performance-view">
        <header class="performance-header">
          <div class="performance-brand">
            <img src="/sketchatone-logo.svg" alt="Sketchatone" width="120" height="45">
          </div>
          <nav class="performance-nav" aria-label="Sketchatone navigation">
            ${navigationItems.map(item => this.renderRouteLink(item.section, item.label, item.section === section))}
          </nav>
          <div class="performance-header-actions">
            <div class="performance-appearance" role="group" aria-label="Appearance">
            <sp-action-button type="button" quiet
              label=${this.performanceThemeColor === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title=${this.performanceThemeColor === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              @click=${() => this.setPerformanceTheme(this.performanceThemeColor === 'dark' ? 'light' : 'dark')}>
              ${this.performanceThemeColor === 'dark'
                ? html`<sp-icon-light slot="icon" aria-hidden="true"></sp-icon-light>`
                : html`<sp-icon-moon slot="icon" aria-hidden="true"></sp-icon-moon>`}
            </sp-action-button>
            </div>
            <sp-action-menu quiet force-popover placement="bottom-end" class="performance-menu-toggle"
              label=${`Navigation: ${sectionLabel}`} title="Choose section" selects="single" .value=${sectionLabel}
              ?disabled=${!connected}
              @change=${(event: Event) => {
                const value = (event.currentTarget as ActionMenu).value;
                const item = navigationItems.find(item => item.label === value);
                if (item?.section) this.selectPerformanceSection(item.section);
              }}>
              <span slot="label-only" class="performance-section-label">${sectionLabel}<sp-icon-chevron-down aria-hidden="true"></sp-icon-chevron-down></span>
              ${navigationItems.map(item => html`
                <sp-menu-item value=${item.label} aria-current=${item.section === section ? 'page' : 'false'}
                  ?disabled=${!connected}
                  title=${`${item.label} view`}>${item.label}</sp-menu-item>
              `)}
            </sp-action-menu>
          </div>
          ${this.performanceThemeError ? html`<p class="performance-theme-error" role="status">${this.performanceThemeError}</p>` : ''}
        </header>
        <main class="performance-content">
          ${!connected ? html`
            <section class="performance-disconnected" aria-label="Connect to Sketchatone">
              ${this.initialConnectionPending ? html`
                <p role="status">Checking WebSocket connection...</p>
              ` : html`
                <h1>Not connected</h1>
                <p role="status">Connect to Sketchatone over Wi-Fi/WebSocket${isWebBluetoothSupported() ? ' or Bluetooth' : ''}.</p>
                ${this.renderConnectionStatus()}
              `}
            </section>
          ` : ''}
          <div class="performance-connected-content" ?hidden=${!connected}>
            <performance-chord-view
              ?hidden=${section !== 'perform'}
              .actionRules=${strummer?.actionRules ?? null}
              .chordModes=${strummer?.chordModes ?? {}}
              .chordProgressions=${strummer?.chordProgressions ?? {}}
              .modeName=${this.strummerConfig?.harmonicContextMode ?? harmonicContext?.startingMode ?? 'major'}
              .root=${harmonicContext?.startingRoot ?? 'C'}
              .octave=${strummer?.pitch?.startingOctave ?? 4}
              .pitchOffset=${this.strummerConfig?.pitchOffset ?? 0}
              .connected=${connected}
              .pressedButtons=${this.getPressedButtonIds()}
              .activeAction=${this.performanceChordAction}
              @group-action-change=${this.handlePerformanceGroupActionChange}
              @performance-control-change=${this.handlePerformanceControlChange}
              @performance-button-trigger=${this.handlePerformanceButtonTrigger}>
            </performance-chord-view>
            ${section === 'strum-settings' ? this.renderPerformanceStrumSettings() : ''}
            ${section === 'system' ? this.renderPerformanceSystemView() : ''}
            ${section === 'actions' || section === 'chords' ? html`
              ${this.renderPerformanceActionsView()}
              ${this.renderPerformanceChordsView()}
            ` : ''}
          </div>
        </main>
        ${connected && section === 'perform' ? html`<section class="performance-live-strum" aria-label="Live strum indicator">
          ${this.renderPerformanceStrip(connected)}
        </section>` : ''}
        <footer class="performance-footer" aria-label="Connection information">
          <sp-action-button type="button" quiet class="performance-footer-button" label="Previous connection information"
            aria-label="Previous connection information"
            ?hidden=${footerPageCount === 1}
            ?disabled=${this.performanceFooterPage === 0} @click=${() => { this.performanceFooterPage--; }}>
            <sp-icon-chevron-left slot="icon" aria-hidden="true"></sp-icon-chevron-left>
          </sp-action-button>
          ${footerGroups.map((group, index) => {
            const page = Math.floor(index / this.performanceFooterGroupsPerPage);
            return html`
              <div class="performance-footer-page" role="group"
                aria-label=${`Connection information, page ${page + 1} of ${footerPageCount}`}
                ?hidden=${this.performanceFooterPage !== page}>${group}</div>
            `;
          })}
          <sp-action-button type="button" quiet class="performance-footer-button next" label="Next connection information"
            aria-label="Next connection information"
            ?hidden=${footerPageCount === 1}
            ?disabled=${this.performanceFooterPage === footerPageCount - 1} @click=${() => { this.performanceFooterPage++; }}>
            <sp-icon-chevron-right slot="icon" aria-hidden="true"></sp-icon-chevron-right>
          </sp-action-button>
        </footer>
      </div>
      </sp-theme>
    `;
  }

  private handlePerformanceGroupActionChange(event: CustomEvent<PerformanceGroupActionChange>) {
    const actionRules = this.fullConfig?.strummer?.actionRules;
    if (!this.websocketConnected || !actionRules) return;
    const { ruleId, action } = event.detail;
    this.updateConfig('strummer.actionRules', {
      ...actionRules,
      groupRules: actionRules.groupRules.map(rule => rule.id === ruleId ? { ...rule, action } : rule),
    });
    this.reapplyPerformanceChord(ruleId, undefined, action);
  }

  private handlePerformanceButtonTrigger(event: CustomEvent<PerformanceButtonTrigger>) {
    if (!this.websocketConnected) return;
    this.client.triggerButton(event.detail.button, event.detail.trigger);
  }

  private handlePerformanceControlChange(event: CustomEvent<PerformanceControlChange>) {
    const strummer = this.fullConfig?.strummer;
    if (!this.websocketConnected || !strummer) return;
    const { control, value } = event.detail;
    if (control === 'pitch-offset') {
      this.updateConfig('strummer.pitch', {
        startingOctave: strummer.pitch?.startingOctave ?? 4,
        startingOffset: value,
      });
    } else {
      this.updateConfig('strummer.harmonicContext', {
        startingRoot: strummer.harmonicContext?.startingRoot ?? 'C',
        startingMode: this.strummerConfig?.harmonicContextMode ?? strummer.harmonicContext?.startingMode ?? 'major',
        [control === 'root' ? 'startingRoot' : 'startingMode']: value,
      });
      this.reapplyPerformanceChord(undefined, control === 'mode' ? value : undefined);
    }
  }

  private reapplyPerformanceChord(ruleId?: string, modeName?: string, action?: GroupAction) {
    const strummer = this.fullConfig?.strummer;
    const rules = strummer?.actionRules;
    const rule = rules?.groupRules.find(candidate =>
      (!ruleId || candidate.id === ruleId) &&
      (candidate.action.type === 'chord-mode' || candidate.action.type === 'chord-progression') &&
      rules.groups.some(group => group.id === candidate.groupId));
    const group = rules?.groups.find(candidate => candidate.id === rule?.groupId);
    if (!rule || !group?.buttons.length) return;
    const last = this.lastPerformanceChordAction;
    let index = 0;
    if (last?.ruleId === rule.id) {
      const previous = last.button ? group.buttons.findIndex(button => button === last.button)
        : last.action === 'set-chord-from-mode' ? last.params[0] : last.params[1];
      if (typeof previous === 'number' && Number.isInteger(previous) && previous >= 0 && previous < group.buttons.length) {
        index = previous;
      }
    }
    if ((action ?? rule.action).type === 'chord-mode') {
      const mode = modeName ?? this.strummerConfig?.harmonicContextMode ?? strummer?.harmonicContext?.startingMode ?? 'major';
      const entries = strummer?.chordModes?.[mode];
      if (!entries?.length) return;
      if (index >= entries.length) index = 0;
    }
    this.client.triggerButton(group.buttons[index], rule.trigger ?? 'release');
  }

  render() {
    if (this.view !== 'dashboard') {
      return this.renderPerformanceView();
    }
    if (this.editingConfig) return this.renderConfigEditor();
    const hasActiveConnection = this.websocketConnected;
    const compact = this.isCompactMode;
    // In compact mode, render only the current panel; otherwise honor user toggles.
    const visiblePanels = this.getVisiblePanels();
    if (compact && visiblePanels.length > 0 && !visiblePanels.some(p => p.id === this.currentPanelId)) {
      this.currentPanelId = visiblePanels[0].id;
    }
    const vis: PanelVisibility = compact
      ? PANELS.reduce((acc, p) => {
          acc[p.id] = this.panelVisibility[p.id] && p.id === this.currentPanelId;
          return acc;
        }, {} as PanelVisibility)
      : this.panelVisibility;
    // Hide the full header in compact mode once connected, to free vertical space.
    const showHeader = !compact || !hasActiveConnection;

    return html`
      <div class="dashboard ${compact ? 'compact' : ''}">
        <nav class="panels-navigation" aria-label="Sketchatone navigation">
          ${this.renderRouteLink('perform', 'Perform', false)}
          ${this.renderRouteLink('panels', 'Panels', true)}
        </nav>
        ${showHeader ? html`
        <!-- Header -->
        <div class="dashboard-header">
          <div class="header-logo-container">
            <svg class="header-logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 150">
              <rect class="logo-bg" y="0" width="400" height="150" rx="10" ry="10"/>
              <g>
                <path class="logo-title" d="M101.37,67.54c-.57-1.05-1.42-1.99-2.56-2.84-1.14-.84-2.42-1.52-3.85-2.03-1.42-.51-2.91-.89-4.46-1.15-4.6-.68-8.9-2.18-12.89-4.48-.34-.18-.71-.57-1.09-1.16-.39-.59-.58-1.16-.58-1.71,0-2,.34-4.02,1.01-6.03.67-2.02,1.53-3.59,2.58-4.73,1.69-1.89,4.72-3.54,9.11-4.96,4.39-1.41,9.33-2.12,14.82-2.12,3.28,0,5.82.25,7.6.75,1.79.5,2.68,1.28,2.68,2.32,0,1.71-.23,3.03-.7,3.96s-.97,1.55-1.5,1.86c-.54.31-1.48.72-2.82,1.25-1.44.5-2.68,1.03-3.74,1.57s-1.97,1.07-2.72,1.57c-.75.5-1.22.75-1.4.75-.23,0-.34-.09-.34-.27,0-.39.4-.97,1.21-1.76.81-.79,1.81-1.47,2.99-2.07,1.25-.66,1.88-1.08,1.88-1.26,0-.3-.7-.44-2.08-.44-4.22,0-8.11.38-11.69,1.13-3.58.75-6.4,1.74-8.46,2.97-2.06,1.23-3.09,2.48-3.09,3.76,0,.8.43,1.36,1.28,1.69s2.74.88,5.66,1.66c2.92.78,5.53,1.66,7.83,2.67,3.3,1.41,5.75,2.88,7.35,4.41,1.59,1.53,2.39,3.24,2.39,5.13,0,1.3-.31,2.6-.94,3.91-.63,1.31-1.54,2.51-2.75,3.61-1.21,1.09-2.6,1.99-4.17,2.7-1.34.57-3.04,1.1-5.08,1.61-2.04.5-4.25.89-6.63,1.18-2.38.28-4.65.43-6.82.43-3.99,0-7.19-.38-9.62-1.13s-3.64-1.89-3.64-3.42c0-.68.41-1.75,1.23-3.2s1.79-2.42,2.91-2.92c.98-.39,1.93-.61,2.84-.67.91-.06,1.37.05,1.37.33,0,.07-.03.14-.1.21s-.15.13-.24.17c-.09.05-.18.09-.27.14-.46.18-.83.32-1.11.43-.29.1-.51.21-.68.31-.17.1-.26.25-.26.43,0,.48,2.36.72,7.08.72,4.1,0,7.46-.15,10.08-.44,2.62-.3,4.93-.83,6.94-1.61,2-.77,3.83-1.85,5.47-3.21Z"/>
                <path class="logo-title" d="M136.99,66.65v2.29c-2.55,2.99-4.69,5.25-6.43,6.79-1.73,1.54-3.18,2.31-4.34,2.31s-2.12-.33-3.02-.99c-.9-.66-1.71-1.57-2.43-2.73s-1.57-2.78-2.55-4.85c-1.16,1.44-2.21,2.77-3.14,4.02-.93,1.24-1.58,2.07-1.95,2.48-.36.41-.7.62-.99.62-.62,0-1.06-.39-1.33-1.18-.27-.79-.41-1.93-.41-3.44,0-2.05.25-4.03.73-5.93s1.2-3.75,2.12-5.55c.92-1.8,2.11-3.74,3.55-5.83,1.45-2.08,3.07-4.27,4.87-6.54,2.48-3.14,4.63-5.71,6.43-7.71,1.8-1.99,3.37-3.5,4.7-4.51s2.44-1.52,3.33-1.52c1.09,0,1.64.49,1.64,1.47,0,.84-2.02,3.88-6.05,9.11-4.03,5.23-9.91,12.37-17.64,21.41v2.94c5.17-5.54,9.34-9.65,12.49-12.34,3.16-2.69,5.6-4.03,7.33-4.03.71,0,1.25.42,1.64,1.25.39.83.58,1.79.58,2.89,0,2.23-.96,4.3-2.87,6.2-1.91,1.9-4.85,4.08-8.82,6.55.68,1.03,1.29,1.77,1.81,2.24.52.47,1.18.7,1.98.7.71,0,1.47-.24,2.29-.72s1.66-1.08,2.51-1.81c.85-.73,2.17-1.91,3.95-3.55ZM123.49,68.39c.87-.57,1.94-1.45,3.23-2.65,1.29-1.2,2.39-2.44,3.3-3.73.91-1.29,1.37-2.36,1.37-3.23,0-.36-.16-.55-.48-.55-.87,0-2.35.83-4.46,2.5-2.11,1.66-4.16,3.79-6.17,6.39.87,0,1.94.42,3.21,1.26Z"/>
                <path class="logo-title" d="M142.25,67.88v.85c0,1.34.33,2.39.99,3.14.66.75,1.53,1.13,2.6,1.13s2.27-.26,3.47-.79c1.2-.52,2.39-1.22,3.57-2.08,1.18-.87,2.63-2.03,4.34-3.49v2.08c-2.58,3.1-4.99,5.47-7.25,7.13-2.26,1.65-4.55,2.48-6.87,2.48-2.03,0-3.63-.79-4.82-2.36-1.19-1.57-1.78-3.73-1.78-6.46,0-2.39.56-4.56,1.67-6.51,1.12-1.95,2.94-4,5.47-6.17,1.73-1.48,3.45-2.6,5.16-3.35s3.24-1.13,4.58-1.13c1.07,0,1.92.25,2.55.74.63.49.94,1.22.94,2.2,0,1.44-.54,2.87-1.61,4.29-1.07,1.42-2.71,2.84-4.9,4.24-2.2,1.4-4.9,2.75-8.12,4.05ZM142.6,65.66c2.05-.8,3.81-1.79,5.26-2.97,1.46-1.18,2.53-2.32,3.23-3.4.69-1.08,1.04-1.87,1.04-2.38s-.24-.79-.72-.79c-.41,0-1.08.26-2,.79-.92.52-1.86,1.21-2.8,2.05-.95.84-1.79,1.83-2.55,2.97-.75,1.14-1.24,2.38-1.47,3.73Z"/>
                <path class="logo-title" d="M169.22,48.91h1.47c1.21-2.16,2.3-3.7,3.28-4.6.98-.9,2.1-1.35,3.35-1.35s1.88.29,1.88.85c0,.27-.49,1.01-1.47,2.22-.98,1.21-1.72,2.22-2.22,3.04.77.09,1.46.17,2.07.24.6.07,1.08.13,1.42.17-1.3,2.42-2.93,4.89-4.89,7.42-.64-.04-1.17-.09-1.61-.12-.43-.04-.87-.07-1.32-.1-.44-.03-.99-.07-1.62-.12-1.23,1.98-2.26,3.75-3.09,5.31-.83,1.56-1.47,2.99-1.91,4.29s-.67,2.53-.67,3.69c0,1.57.63,2.36,1.88,2.36.87,0,2-.46,3.4-1.38,1.4-.92,3.28-2.34,5.62-4.25v2.29c-6.15,6.68-10.7,10.02-13.64,10.02-1.03,0-1.85-.4-2.48-1.2-.63-.8-.94-1.82-.94-3.08,0-.84.18-1.85.53-3.01.35-1.16.99-2.92,1.9-5.26-.32.27-.62.54-.91.8-.29.26-.55.5-.79.72s-.5.44-.77.68c-.27.24-.55.48-.82.73v-2.36c2.39-2,5.29-5.53,8.68-10.56-.34-.02-.66-.04-.96-.05-.3-.01-.65-.02-1.06-.02-1.34,0-2.35.09-3.01.27-.27.07-.53.14-.77.22s-.4.12-.5.12-.14-.07-.14-.21c0-.75.47-1.88,1.4-3.38.75-1.28,1.46-2.22,2.14-2.84.67-.62,1.49-1.03,2.46-1.25.97-.22,2.33-.32,4.08-.32Z"/>
                <path class="logo-title" d="M195.3,66.72v2.29c-2.44,2.39-4.43,4.25-5.96,5.57-1.54,1.32-2.97,2.35-4.31,3.08s-2.64,1.09-3.91,1.09-2.4-.5-3.45-1.49c-1.05-.99-1.87-2.29-2.46-3.9-.59-1.61-.89-3.31-.89-5.11,0-1.55.34-2.93,1.03-4.14.68-1.21,2-2.77,3.96-4.68,2.32-2.28,4.48-4.04,6.48-5.28,1.99-1.24,3.56-1.86,4.7-1.86.82,0,1.52.29,2.08.85.57.57.85,1.29.85,2.15,0,.73-.38,1.77-1.13,3.11-.75,1.34-1.6,2.51-2.53,3.5-.93.99-1.67,1.49-2.22,1.49-.59,0-.89-.32-.89-.96.02-.18.04-.35.05-.51.01-.16.02-.32.02-.48,0-.27-.1-.43-.29-.46-.19-.03-.43.05-.7.26-2.28,1.6-3.84,2.72-4.68,3.37-.84.65-1.51,1.31-2,1.97-.49.66-.73,1.36-.73,2.08,0,1.34.43,2.44,1.3,3.28.87.84,1.99,1.26,3.38,1.26s3.16-.55,5.18-1.66,4.39-2.72,7.13-4.84Z"/>
                <path class="logo-title" d="M220.73,66.65v2.15c-1.98,2.03-3.7,3.69-5.14,4.97-1.45,1.29-2.71,2.26-3.79,2.92-1.08.66-2,.99-2.75.99-1.78,0-2.67-1.05-2.67-3.15,0-1.69.55-3.64,1.66-5.86,1.1-2.22,2.69-4.84,4.77-7.84-1.03.57-1.99,1.23-2.91,1.97-.91.74-1.72,1.52-2.43,2.32-.71.81-1.3,1.5-1.78,2.07-1.48,1.66-2.91,3.37-4.27,5.11-1.37,1.74-2.29,2.88-2.77,3.4-.48.52-.93.79-1.37.79-1.78,0-2.67-2.19-2.67-6.56,0-1.44.22-3.02.65-4.75.43-1.73,1.59-4.02,3.49-6.87,3.99-5.97,7.4-10.85,10.24-14.65,2.84-3.79,5.19-6.67,7.06-8.61,1.87-1.95,3.12-2.9,3.76-2.85.8.07,1.44.23,1.93.48.49.25.73.54.73.85,0,.57-.39,1.51-1.18,2.82s-2.14,3.36-4.05,6.13c-2.07,2.94-3.54,5.01-4.41,6.2-.87,1.2-2.16,2.89-3.88,5.09s-3.29,4.16-4.72,5.88-3.05,3.58-4.87,5.59v4.1c3.05-3.39,5.7-6.17,7.93-8.34,2.23-2.16,4.12-3.8,5.67-4.9,1.55-1.11,2.69-1.66,3.42-1.66.68,0,1.32.41,1.91,1.21.59.81.89,1.48.89,2,0,.23-.11.51-.34.85-1.64,1.96-2.95,3.58-3.91,4.87-.97,1.29-1.71,2.44-2.24,3.45-.52,1.01-.79,1.89-.79,2.61,0,1.07.51,1.61,1.54,1.61,1.09,0,3.52-1.47,7.28-4.41Z"/>
                <path class="logo-title" d="M224.73,60.53c3.46-3.14,6.82-5.48,10.08-7.01,3.26-1.53,5.78-2.29,7.55-2.29.48,0,.92.2,1.33.6.41.4.73.86.97,1.38.24.52.36.91.36,1.16,0,.41-.16.71-.48.91-.32.19-.88.43-1.67.7.16.37.36.83.62,1.4.25.57.44,1.03.58,1.38s.21.67.21.94c0,.55-.55,1.57-1.66,3.06-1.11,1.49-1.88,2.59-2.32,3.3-.44.71-.67,1.57-.67,2.6,0,1.69.78,2.53,2.32,2.53s4.09-1.49,7.49-4.48v2.08c-5.77,6.4-9.89,9.6-12.37,9.6-.89,0-1.52-.29-1.9-.87-.38-.58-.56-1.44-.56-2.58,0-1.8.65-4.41,1.95-7.83-3.33,3.69-5.8,6.32-7.42,7.88-1.62,1.56-2.95,2.34-4,2.34-.5,0-1.13-.43-1.88-1.3-.75-.87-1.42-1.99-2-3.37-.58-1.38-.87-2.81-.87-4.29,0-1.07.1-1.96.31-2.68.21-.72.6-1.45,1.2-2.2.59-.75,1.54-1.74,2.84-2.97ZM241.1,56.77c-5.93,2.71-10.15,5.01-12.66,6.9-2.52,1.89-3.78,3.84-3.78,5.84,0,.73.12,1.33.38,1.79.25.47.59.7,1.03.7.25,0,.69-.16,1.33-.48,2.39-1.41,4.58-3.25,6.56-5.52s4.36-5.35,7.14-9.25Z"/>
                <path class="logo-title" d="M261.13,48.91h1.47c1.21-2.16,2.3-3.7,3.28-4.6.98-.9,2.1-1.35,3.35-1.35s1.88.29,1.88.85c0,.27-.49,1.01-1.47,2.22-.98,1.21-1.72,2.22-2.22,3.04.77.09,1.46.17,2.07.24.6.07,1.08.13,1.42.17-1.3,2.42-2.93,4.89-4.89,7.42-.64-.04-1.17-.09-1.61-.12-.43-.04-.87-.07-1.32-.1-.44-.03-.99-.07-1.62-.12-1.23,1.98-2.26,3.75-3.09,5.31-.83,1.56-1.47,2.99-1.91,4.29s-.67,2.53-.67,3.69c0,1.57.63,2.36,1.88,2.36.87,0,2-.46,3.4-1.38,1.4-.92,3.28-2.34,5.62-4.25v2.29c-6.15,6.68-10.7,10.02-13.64,10.02-1.03,0-1.85-.4-2.48-1.2s-.94-1.82-.94-3.08c0-.84.18-1.85.53-3.01s.99-2.92,1.9-5.26c-.32.27-.62.54-.91.8-.29.26-.55.5-.79.72s-.5.44-.77.68c-.27.24-.55.48-.82.73v-2.36c2.39-2,5.29-5.53,8.68-10.56-.34-.02-.66-.04-.96-.05-.3-.01-.65-.02-1.06-.02-1.35,0-2.35.09-3.01.27-.27.07-.53.14-.77.22s-.4.12-.5.12-.14-.07-.14-.21c0-.75.47-1.88,1.4-3.38.75-1.28,1.46-2.22,2.14-2.84.67-.62,1.49-1.03,2.46-1.25.97-.22,2.33-.32,4.08-.32Z"/>
                <path class="logo-title" d="M288.61,66.58v2.29c-1.5,1.37-2.71,2.28-3.62,2.73s-2.22.64-3.93.55c-2.96,3.51-5.57,5.26-7.83,5.26-1.28,0-2.44-.42-3.49-1.26-1.05-.84-1.89-1.99-2.51-3.45-.63-1.46-.94-3.09-.94-4.89,0-1.46.48-3.08,1.45-4.85s2.22-3.43,3.76-4.97c1.54-1.54,3.18-2.78,4.94-3.72,1.75-.95,3.38-1.42,4.89-1.42,1.07,0,1.91.17,2.53.5.62.33.92.79.92,1.38,0,.46-.26.98-.79,1.57.87.18,1.46.48,1.78.91.32.42.48,1.19.48,2.31s-.26,2.47-.77,4.14c-.51,1.66-1.21,3.22-2.1,4.68l.62.62h.51c.39,0,.77-.1,1.14-.29.38-.19.71-.4,1.01-.62.3-.22.95-.7,1.95-1.45ZM281.57,57.59c-1.89,1.14-3.51,2.17-4.85,3.09-1.35.92-2.48,1.86-3.42,2.8-.94.95-1.56,1.9-1.88,2.85-.57,2.55-.85,3.93-.85,4.14,0,1.5,1.05,2.26,3.14,2.26.98,0,2.62-.84,4.92-2.53-.39-1.07-.58-2.1-.58-3.08,0-1.44.3-2.9.89-4.39.59-1.49,1.47-3.21,2.63-5.14Z"/>
                <path class="logo-title" d="M311.58,60.46c-4.01,4.47-6.02,7.58-6.02,9.33,0,.98.4,1.47,1.2,1.47.66,0,1.52-.35,2.58-1.04,1.06-.69,2.72-1.93,4.97-3.71v2.36c-3.24,3.19-5.72,5.49-7.45,6.9-1.73,1.41-3.14,2.12-4.24,2.12-1.87,0-2.8-1.23-2.8-3.69,0-.73.11-1.45.34-2.15.23-.71.54-1.44.94-2.2s1.01-1.86,1.83-3.28,1.77-3.04,2.84-4.84c-1.3.66-2.93,1.97-4.89,3.93-1.28,1.23-2.36,2.4-3.25,3.5s-1.84,2.34-2.85,3.69c-1.01,1.36-1.75,2.27-2.22,2.73-.47.47-.94.7-1.42.7-.73,0-1.4-.76-2.02-2.29-.62-1.53-.92-3.3-.92-5.33,0-1.25.14-2.23.43-2.94.28-.71.85-1.71,1.69-3.01,1.57-2.42,2.93-4.19,4.07-5.31,1.14-1.13,2.23-1.69,3.28-1.69.73,0,1.32.13,1.76.38.44.25.67.64.67,1.16,0,.23-.07.47-.21.72-.14.25-.29.48-.46.68s-.53.6-1.08,1.2c-3.6,3.99-5.4,6.57-5.4,7.76,0,.66.22.99.65.99.27,0,.8-.44,1.59-1.32.79-.88,1.8-2.03,3.04-3.45s2.71-2.91,4.41-4.46c1.7-1.55,3.63-3.04,5.79-4.48,1.21-.84,2.21-1.26,3.01-1.26.36,0,.72.5,1.08,1.5.35,1,.53,2.02.53,3.04,0,.5-.49,1.26-1.47,2.29Z"/>
                <path class="logo-title" d="M319.58,67.88v.85c0,1.34.33,2.39.99,3.14.66.75,1.53,1.13,2.6,1.13s2.27-.26,3.47-.79c1.2-.52,2.39-1.22,3.57-2.08,1.19-.87,2.63-2.03,4.34-3.49v2.08c-2.58,3.1-4.99,5.47-7.25,7.13-2.26,1.65-4.55,2.48-6.87,2.48-2.03,0-3.63-.79-4.82-2.36-1.19-1.57-1.78-3.73-1.78-6.46,0-2.39.56-4.56,1.67-6.51,1.12-1.95,2.94-4,5.47-6.17,1.73-1.48,3.45-2.6,5.16-3.35s3.23-1.13,4.58-1.13c1.07,0,1.92.25,2.55.74.63.49.94,1.22.94,2.2,0,1.44-.54,2.87-1.61,4.29-1.07,1.42-2.71,2.84-4.9,4.24-2.2,1.4-4.9,2.75-8.12,4.05ZM319.92,65.66c2.05-.8,3.8-1.79,5.26-2.97,1.46-1.18,2.53-2.32,3.23-3.4.69-1.08,1.04-1.87,1.04-2.38s-.24-.79-.72-.79c-.41,0-1.08.26-2,.79-.92.52-1.86,1.21-2.8,2.05-.95.84-1.79,1.83-2.55,2.97-.75,1.14-1.24,2.38-1.47,3.73Z"/>
              </g>
              <path class="logo-line" fill="none" stroke-width="4" d="M50,89.5c100,6.67,200,6.67,300,0"/>
              <g>
                <path class="logo-subtitle" d="M40.52,123.74h-2.41l-.27,1.44h-2.81l2.7-12.6h3.17l2.7,12.6h-2.81l-.27-1.44ZM40.11,121.4l-.74-4.01-.05-.45-.05.45-.74,4.01h1.58Z"/>
                <path class="logo-subtitle" d="M52.91,116.72v6.16s.02.05.05.05h1.24s.05-.02.05-.05v-6.16h2.43v8.46h-2.39v-.83h-.04c-.13.56-.76.86-1.4.86h-.47c-1.21,0-1.91-.68-1.91-1.91v-6.59h2.43Z"/>
                <path class="logo-subtitle" d="M66.53,125.18c-1.03,0-1.73-.7-1.73-1.73v-4.48h-1.26v-2.25h1.26v-2.52h2.43v2.52h1.62v2.25h-1.62v3.91s.02.05.05.05h1.57v2.25h-2.32Z"/>
                <path class="logo-subtitle" d="M80.28,125.22h-2.75c-1.06,0-1.73-.7-1.73-1.73v-5.08c0-1.06.67-1.73,1.73-1.73h2.75c1.03,0,1.73.7,1.73,1.73v5.08c0,1.03-.7,1.73-1.73,1.73ZM79.53,118.97h-1.24s-.05.02-.05.05v3.85s.02.05.05.05h1.24s.05-.02.05-.05v-3.85s-.02-.05-.05-.05Z"/>
                <path class="logo-subtitle" d="M96.43,125.18v-6.16s-.02-.05-.05-.05h-.97s-.05.02-.05.05v6.16h-2.43v-6.16s-.02-.05-.05-.05h-.97s-.05.02-.05.05v6.16h-2.43v-8.46h2.39v.83h.04c.13-.56.76-.86,1.4-.86h.52c.63,0,1.26.31,1.39.86h.04c.13-.56.74-.86,1.39-.86h.56c1.06,0,1.73.72,1.73,1.76v6.73h-2.43Z"/>
                <path class="logo-subtitle" d="M109.97,125.18v-.68h-.04c-.14.49-.65.72-1.26.72h-.65c-1.17,0-1.87-.67-1.87-1.84v-1.6c0-1.28.67-1.82,1.82-1.82h.7c.61,0,1.12.2,1.26.68h.04l-.04-.68v-.94s-.02-.05-.05-.05h-3.12v-2.25h3.78c1.17,0,1.82.65,1.82,1.82v6.64h-2.4ZM109.88,121.58h-1.24s-.05.02-.05.05v1.42s.02.05.05.05h1.24s.05-.02.05-.05v-1.42s-.02-.05-.05-.05Z"/>
                <path class="logo-subtitle" d="M122.21,125.18c-1.03,0-1.73-.7-1.73-1.73v-4.48h-1.26v-2.25h1.26v-2.52h2.43v2.52h1.62v2.25h-1.62v3.91s.02.05.05.05h1.57v2.25h-2.32Z"/>
                <path class="logo-subtitle" d="M133.91,121.94v.94s.02.05.05.05h3.13v2.25h-3.89c-1.06,0-1.73-.7-1.73-1.73v-5.04c0-1.03.67-1.73,1.73-1.73h2.75c1.03,0,1.73.7,1.73,1.73v3.53h-3.78ZM135.26,118.84s-.02-.05-.05-.05h-1.24s-.05.02-.05.05v1.48h1.35v-1.48Z"/>
                <path class="logo-subtitle" d="M148.88,125.18v-.83h-.04c-.13.56-.76.86-1.4.86h-.65c-1.03,0-1.73-.68-1.73-1.62v-5.29c0-.94.7-1.62,1.73-1.62h.65c.65,0,1.28.31,1.4.86h.04l-.04-.83v-4.14h2.43v12.6h-2.39ZM148.85,122.87v-3.85s-.02-.05-.05-.05h-1.24s-.05.02-.05.05v3.85s.02.05.05.05h1.24s.05-.02.05-.05Z"/>
                <path class="logo-subtitle" d="M172.7,121.45l-3.73-3.67c-.43-.43-.72-1.08-.72-1.89v-1.44c0-1.13.76-1.91,1.91-1.91h3.38c1.13,0,1.91.77,1.91,1.91v2.18h-2.7v-1.48s-.02-.05-.05-.05h-1.69s-.05.02-.05.05v.77c0,.05.02.09.05.13l3.73,3.67c.43.43.72,1.08.72,1.89v1.69c0,1.13-.77,1.91-1.91,1.91h-3.38c-1.15,0-1.91-.77-1.91-1.91v-2.18h2.7v1.48s.02.05.05.05h1.69s.05-.02.05-.05v-1.03c0-.05-.02-.09-.05-.13Z"/>
                <path class="logo-subtitle" d="M187.33,125.22h-2.75c-1.06,0-1.73-.7-1.73-1.73v-5.08c0-1.03.67-1.73,1.73-1.73h2.75c1.03,0,1.73.7,1.73,1.73v1.94h-2.43v-1.33s-.02-.05-.05-.05h-1.24s-.05.02-.05.05v3.85s.02.05.05.05h1.24s.05-.02.05-.05v-1.33h2.43v1.94c0,1.03-.7,1.73-1.73,1.73Z"/>
                <path class="logo-subtitle" d="M198.92,118.97s-.05.02-.05.05v6.16h-2.43v-8.46h2.39v.83h.04c.13-.56.76-.86,1.4-.86h.76v2.29h-2.11Z"/>
                <path class="logo-subtitle" d="M207.63,114.63c0-.79.67-1.46,1.46-1.46s1.46.67,1.46,1.46-.65,1.48-1.46,1.48-1.46-.67-1.46-1.48ZM207.88,125.18v-8.46h2.43v8.46h-2.43Z"/>
                <path class="logo-subtitle" d="M217.71,125.18v-12.6h2.43v4.14l-.04.83h.04c.13-.56.76-.86,1.4-.86h.65c1.03,0,1.73.68,1.73,1.73v5.08c0,1.04-.7,1.73-1.73,1.73h-.65c-.65,0-1.28-.31-1.4-.86h-.04v.83h-2.39ZM221.49,122.87v-3.85s-.02-.05-.05-.05h-1.24s-.05.02-.05.05v3.85s.02.05.05.05h1.24s.05-.02.05-.05Z"/>
                <path class="logo-subtitle" d="M233.73,121.94v.94s.02.05.05.05h3.13v2.25h-3.89c-1.06,0-1.73-.7-1.73-1.73v-5.04c0-1.03.67-1.73,1.73-1.73h2.75c1.03,0,1.73.7,1.73,1.73v3.53h-3.78ZM235.08,118.84s-.02-.05-.05-.05h-1.24s-.05.02-.05.05v1.48h1.35v-1.48Z"/>
                <path class="logo-subtitle" d="M244.44,122.06v-2.25h4.61v2.25h-4.61Z"/>
                <path class="logo-subtitle" d="M255.98,125.18v-12.6h2.7v12.6h-2.7Z"/>
                <path class="logo-subtitle" d="M269.84,125.18v-6.16s-.02-.05-.05-.05h-1.24s-.05.02-.05.05v6.16h-2.43v-8.46h2.39v.83h.04c.13-.56.76-.86,1.4-.86h.65c1.03,0,1.73.68,1.73,1.73v6.77h-2.43Z"/>
                <path class="logo-subtitle" d="M284.15,125.22h-2.75c-1.06,0-1.73-.7-1.73-1.73v-1.19h2.43v.76s.02.05.05.05h1.24s.05-.02.05-.05v-.67s-.04-.07-.07-.09l-2.45-1.15c-.85-.4-1.26-.9-1.26-1.73v-1.01c0-1.03.67-1.73,1.73-1.73h2.75c1.03,0,1.73.67,1.73,1.73v1.1h-2.43v-.67s-.02-.05-.05-.05h-1.24s-.05.02-.05.05v.52c0,.05.04.09.07.11l2.23,1.04c.99.47,1.48.97,1.48,1.76v1.21c0,1.03-.7,1.73-1.73,1.73Z"/>
                <path class="logo-subtitle" d="M295.72,125.18c-1.03,0-1.73-.7-1.73-1.73v-4.48h-1.26v-2.25h1.26v-2.52h2.43v2.52h1.62v2.25h-1.62v3.91s.02.05.05.05h1.57v2.25h-2.32Z"/>
                <path class="logo-subtitle" d="M307.48,118.97s-.05.02-.05.05v6.16h-2.43v-8.46h2.39v.83h.04c.13-.56.76-.86,1.4-.86h.76v2.29h-2.11Z"/>
                <path class="logo-subtitle" d="M318.87,116.72v6.16s.02.05.05.05h1.24s.05-.02.05-.05v-6.16h2.43v8.46h-2.39v-.83h-.04c-.13.56-.76.86-1.4.86h-.47c-1.21,0-1.91-.68-1.91-1.91v-6.59h2.43Z"/>
                <path class="logo-subtitle" d="M337.07,125.18v-6.16s-.02-.05-.05-.05h-.97s-.05.02-.05.05v6.16h-2.43v-6.16s-.02-.05-.05-.05h-.97s-.05.02-.05.05v6.16h-2.43v-8.46h2.39v.83h.04c.13-.56.76-.86,1.4-.86h.52c.63,0,1.26.31,1.39.86h.04c.13-.56.74-.86,1.39-.86h.56c1.06,0,1.73.72,1.73,1.76v6.73h-2.43Z"/>
                <path class="logo-subtitle" d="M349.31,121.94v.94s.02.05.05.05h3.13v2.25h-3.89c-1.06,0-1.73-.7-1.73-1.73v-5.04c0-1.03.67-1.73,1.73-1.73h2.75c1.03,0,1.73.7,1.73,1.73v3.53h-3.78ZM350.66,118.84s-.02-.05-.05-.05h-1.24s-.05.02-.05.05v1.48h1.35v-1.48Z"/>
                <path class="logo-subtitle" d="M364.25,125.18v-6.16s-.02-.05-.05-.05h-1.24s-.05.02-.05.05v6.16h-2.43v-8.46h2.39v.83h.04c.13-.56.76-.86,1.4-.86h.65c1.03,0,1.73.68,1.73,1.73v6.77h-2.43Z"/>
                <path class="logo-subtitle" d="M376.53,125.18c-1.03,0-1.73-.7-1.73-1.73v-4.48h-1.26v-2.25h1.26v-2.52h2.43v2.52h1.62v2.25h-1.62v3.91s.02.05.05.05h1.57v2.25h-2.32Z"/>
              </g>
            </svg>
          </div>
          <div class="header-content">
            <div class="header-row">
              <div class="header-controls">
                <sketch-button variant="quiet"

                  quiet
                  @click=${this.handleThemeToggle}
                  aria-label=${this.themeColor === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}>
                  ${this.themeColor === 'light'
                    ? html`<sketch-icon slot="icon" name="moon"></sketch-icon>`
                    : html`<sketch-icon slot="icon" name="light"></sketch-icon>`}
                </sketch-button>
              </div>
            </div>
            <div class="connection-row">
              ${this.renderConnectionStatus()}
            </div>
            <div class="config-header">
              <span class="config-filename">${this.currentConfigName?.replace(/\.json$/i, '') ?? 'No config loaded'}</span>
            </div>
            <div class="config-separator"></div>
            <div class="config-row">
              <div class="config-management-group">
                ${this.availableConfigs.length > 0 ? html`
                  <select class=${this.spectrum ? '' : 'sketch-select'}
                    size="s"
                    .value=${this.currentConfigName ?? ''}
                    ?disabled=${!this.websocketConnected}
                    @change=${(e: Event) => this.handleLoadConfig((e.target as HTMLSelectElement).value)}>
                    ${this.availableConfigs.map(config => html`
                      <option value=${config} ?selected=${config === this.currentConfigName}>${config}</option>
                    `)}
                  </select>
                ` : ''}
                <sketch-button variant="quiet" size="s" ?disabled=${!this.websocketConnected} @click=${() => { this.newConfigName = ''; this.showNewConfigDialog = true; }} title="New Config">
                  <sketch-icon slot="icon" name="add"></sketch-icon>
                </sketch-button>
                <sketch-button variant="quiet" size="s" ?disabled=${!this.websocketConnected || !this.currentConfigName} @click=${this.openConfigEditor} title="Edit Config" aria-label="Edit configuration">
                  <sketch-icon slot="icon" name="edit"></sketch-icon>
                </sketch-button>
                <input type="file" accept=".json" id="config-upload-input" style="display: none" @change=${this.handleConfigUpload}>
                <sketch-button size="s" variant="secondary" ?disabled=${!this.websocketConnected} @click=${() => this.shadowRoot?.querySelector<HTMLInputElement>('#config-upload-input')?.click()}>
                  Import
                </sketch-button>
                <sketch-button size="s" variant="secondary" ?disabled=${!this.fullConfig} @click=${this.handleExportConfig}>
                  Export
                </sketch-button>
              </div>
            </div>
            ${this.renderConfigDialogs()}
            <div class="version-info">
              <span class="version-label">UI: v${this.uiVersion}</span>
              ${this.serverVersion ? html`<span class="version-label">Server: v${this.serverVersion}</span>` : ''}
            </div>
          </div>
        </div>
        ` : ''}

        ${!hasActiveConnection ? html`
          <div class="disconnected-message">
            <p role="status">${this.initialConnectionPending
              ? 'Checking WebSocket connection...'
              : 'Connect to Sketchatone to view strummer data'}</p>
          </div>
        ` : html`
        ${compact ? html`
          <!-- Compact panel navigation -->
          <div class="compact-nav-row">
            <nav class="compact-nav" aria-label="Panel navigation">
              ${visiblePanels.map(p => html`
                <button
                  class="compact-nav-item ${p.id === this.currentPanelId ? 'active' : ''}"
                  @click=${() => this.handleSelectPanel(p.id)}
                  title=${p.label}>
                  <span class="compact-nav-label">${p.label}</span>
                </button>
              `)}
            </nav>
            <button class="compact-settings-btn ${this.compactSettingsOpen ? 'active' : ''}"
              aria-label="Panel settings"
              aria-expanded=${this.compactSettingsOpen}
              @click=${this.toggleCompactSettings}>⚙</button>
            ${this.compactSettingsOpen ? html`
              <div class="compact-settings-backdrop" @click=${this.toggleCompactSettings}></div>
              <div class="compact-settings-popover" role="menu">
                <div class="compact-settings-header">Show panels</div>
                ${PANELS.map(p => html`
                  <label class="compact-settings-item">
                    <input type="checkbox"
                      .checked=${this.panelVisibility[p.id]}
                      @change=${(e: Event) => this.handleCompactPanelToggle(p.id, (e.target as HTMLInputElement).checked)}>
                    <span>${p.label}</span>
                  </label>
                `)}
              </div>
            ` : ''}
          </div>
        ` : html`
          <!-- Panel Toggle Bar -->
          <panel-toggle-bar
            .visibility=${this.panelVisibility}
            @panel-toggle=${this.handlePanelToggle}>
          </panel-toggle-bar>
        `}

        <!-- All Panels Grid -->
        <div class="panels-grid ${compact ? 'compact' : ''}">
          ${compact ? html`
            <button class="compact-caret prev" aria-label="Previous panel"
              ?disabled=${visiblePanels.length < 2}
              @click=${this.handlePrevPanel}>‹</button>
            <button class="compact-caret next" aria-label="Next panel"
              ?disabled=${visiblePanels.length < 2}
              @click=${this.handleNextPanel}>›</button>
          ` : ''}
          <!-- Performance Panel -->
          ${vis.performance ? html`
            <dashboard-panel title="Performance" panelId="performance" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('performance')}>
              <div class="performance-layout">
                <div class="active-mappings">
                  ${(() => {
                    const { stylus, buttons } = this.getConfiguredButtonMappings();
                    if (stylus.length === 0 && buttons.length === 0) {
                      return html`<div class="active-mappings-empty">No button mappings configured</div>`;
                    }
                    return html`
                      ${stylus.length > 0 ? html`
                        <div class="stylus-row">
                          ${stylus.map((s) => html`
                            <div class="mapping-chip stylus ${s.active ? 'active' : ''}">
                              <span class="mc-badge stylus ${s.kind}">${s.kind === 'primary' ? 'P' : 'S'}</span>
                              <span class="mc-action">${s.action}</span>
                            </div>
                          `)}
                        </div>
                      ` : ''}
                      ${buttons.length > 0 ? html`
                        <div class="buttons-grid">
                          ${buttons.map((b) => html`
                            <div class="mapping-chip ${b.active ? 'active' : ''}">
                              <span class="mc-badge">${b.buttonNum}</span>
                              <span class="mc-action">${b.action}</span>
                            </div>
                          `)}
                        </div>
                      ` : ''}
                    `;
                  })()}
                </div>
                <div class="performance-strip">
                  ${this.renderPerformanceStrip(hasActiveConnection)}
                </div>
              </div>
            </dashboard-panel>
          ` : ''}

          <!-- Tablet Visualizer Panel -->
          ${vis.tabletVisualizer ? html`
            <dashboard-panel title="Tablet Visualizer" panelId="tabletVisualizer" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('tabletVisualizer')}>
              ${this.renderStrumVisualizerContent(hasActiveConnection)}
            </dashboard-panel>
          ` : ''}

          <!-- Stylus Visualizer Panel -->
          ${vis.stylusVisualizer ? html`
            <dashboard-panel title="Stylus Visualizer" panelId="stylusVisualizer" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('stylusVisualizer')}>
              ${this.renderStylusVisualizerContent(hasActiveConnection)}
            </dashboard-panel>
          ` : ''}

          <!-- Events Panel -->
          ${vis.events ? html`
            <dashboard-panel title="Events" panelId="events" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('events')}>
              ${this.renderEventsContent()}
            </dashboard-panel>
          ` : ''}

          <!-- Note Velocity Panel -->
          ${vis.noteVelocity ? html`
            <dashboard-panel title="Note Velocity" panelId="noteVelocity" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('noteVelocity')}>
              ${this.renderCurveSettingsContent('noteVelocity', compact)}
            </dashboard-panel>
          ` : ''}

          <!-- Note Duration Panel -->
          ${vis.noteDuration ? html`
            <dashboard-panel title="Note Duration" panelId="noteDuration" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('noteDuration')}>
              ${this.renderCurveSettingsContent('noteDuration', compact)}
            </dashboard-panel>
          ` : ''}

          <!-- Pitch Bend Panel -->
          ${vis.pitchBend ? html`
            <dashboard-panel title="Pitch Bend" panelId="pitchBend" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('pitchBend')}>
              ${this.renderCurveSettingsContent('pitchBend', compact)}
            </dashboard-panel>
          ` : ''}

          <!-- Strumming Settings Panel -->
          ${vis.strummingSettings ? html`
            <dashboard-panel title="Strumming Settings" panelId="strummingSettings" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('strummingSettings')}>
              ${this.renderStrummingSettingsContent()}
            </dashboard-panel>
          ` : ''}

          <!-- Strum Release Panel -->
          ${vis.strumRelease ? html`
            <dashboard-panel title="Strum Release" panelId="strumRelease" .closable=${true} .draggable=${false} .minimizable=${false}
              .hasActiveControl=${true}
              .active=${this.fullConfig?.strummer?.strumRelease?.active ?? false}
              @active-change=${(e: CustomEvent) => this.updateConfig('strummer.strumRelease.active', e.detail.active)}
              @panel-close=${() => this.handlePanelClose('strumRelease')}>
              ${this.renderStrumReleaseContent()}
            </dashboard-panel>
          ` : ''}

          <!-- Slide Panel -->
          ${vis.slide ? html`
            <dashboard-panel title="Slide" panelId="slide" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('slide')}>
              ${this.renderSlideContent()}
            </dashboard-panel>
          ` : ''}


          <!-- Actions Panel -->
          ${vis.actions ? html`
            <dashboard-panel title="Actions" panelId="actions" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('actions')}>
              ${this.actionsFormState.open ? html`
                <div slot="title" class="panel-form-title">
                  <sketch-button variant="quiet" size="s" @click=${() => this.actionsConfigRef?.closeForm()} title="Back">
                    <sketch-icon slot="icon" name="arrow-left"></sketch-icon>
                  </sketch-button>
                  <h3 class="panel-title">${this.actionsFormState.title}</h3>
                </div>
              ` : html`
                <sketch-button variant="quiet" slot="header-actions" size="s" @click=${() => this.actionsConfigRef?.openAddAction()}>
                  <sketch-icon slot="icon" name="add"></sketch-icon>
                </sketch-button>
              `}
              ${this.renderActionRulesContent('actions')}
            </dashboard-panel>
          ` : ''}

          <!-- Groups Panel -->
          ${vis.groups ? html`
            <dashboard-panel title="Groups" panelId="groups" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('groups')}>
              ${this.groupsFormState.open ? html`
                <div slot="title" class="panel-form-title">
                  <sketch-button variant="quiet" size="s" @click=${() => this.groupsConfigRef?.closeForm()} title="Back">
                    <sketch-icon slot="icon" name="arrow-left"></sketch-icon>
                  </sketch-button>
                  <h3 class="panel-title">${this.groupsFormState.title}</h3>
                </div>
              ` : html`
                <sketch-button variant="quiet" slot="header-actions" size="s" @click=${() => this.groupsConfigRef?.openAddGroup()}>
                  <sketch-icon slot="icon" name="add"></sketch-icon>
                </sketch-button>
              `}
              ${this.renderActionRulesContent('groups')}
            </dashboard-panel>
          ` : ''}

          <!-- Device Buttons Panel -->
          ${vis.deviceButtons ? html`
            <dashboard-panel title="Device Buttons" panelId="deviceButtons" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('deviceButtons')}>
              ${this.renderDeviceButtonsContent()}
            </dashboard-panel>
          ` : ''}

          <!-- MIDI Input Panel -->
          ${vis.midiInput ? html`
            <dashboard-panel title="MIDI Input" panelId="midiInput" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('midiInput')}>
              ${this.renderMidiInputContent()}
            </dashboard-panel>
          ` : ''}

          <!-- MIDI Devices Panel -->
          ${vis.midiDevices ? html`
            <dashboard-panel title="MIDI Devices" panelId="midiDevices" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('midiDevices')}>
              ${this.renderMidiDevicesContent()}
            </dashboard-panel>
          ` : ''}

          <!-- Chord Progressions Panel -->
          ${vis.chordProgressions ? html`
            <dashboard-panel title="Chord Progressions" panelId="chordProgressions" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('chordProgressions')}>
              ${this.renderChordProgressionsContent()}
            </dashboard-panel>
          ` : ''}

          <!-- Chord Mode Performance Panel -->
          ${vis.chordModePerformance ? this.renderChordModePanel() : ''}

          <!-- Server Settings Panel -->
          ${vis.serverSettings ? html`
            <dashboard-panel title="Server Settings" panelId="serverSettings" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('serverSettings')}>
              <server-settings-panel
                .midiBackend=${(this.fullConfig?.midi as any)?.midiOutputBackend ?? 'rtmidi'}
                .httpPort=${this.fullConfig?.server?.httpPort ?? 80}
                .wsPort=${this.fullConfig?.server?.wsPort ?? 8081}
                .httpsPort=${(this.fullConfig?.server as any)?.httpsPort ?? 443}
                .wssPort=${(this.fullConfig?.server as any)?.wssPort ?? 8082}
                @update-config=${(e: CustomEvent) => this.updateConfig(e.detail.path, e.detail.value)}
                @restart-service=${this.handleRestartService}>
              </server-settings-panel>
            </dashboard-panel>
          ` : ''}

          <!-- Device Network Settings Panel (device-level; not part of musical presets) -->
          ${vis.networkSettings ? html`
            <dashboard-panel title="Network Settings" panelId="networkSettings" .closable=${true} .draggable=${false} .minimizable=${false}
              @panel-close=${() => this.handlePanelClose('networkSettings')}>
              <network-settings-panel .client=${this.client}></network-settings-panel>
            </dashboard-panel>
          ` : ''}

        </div>
        `}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sketchatone-dashboard': SketchatoneDashboard;
  }
}
