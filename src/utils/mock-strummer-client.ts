/**
 * Mock Strummer Client
 *
 * A drop-in replacement for StrummerWebSocketClient that emits synthetic
 * tablet, strum, config, and MIDI events without opening a real WebSocket.
 * Used for previewing the dashboard UI in the browser without a server.
 */

import {
  StrummerWebSocketClient,
  type ServerMidiDevices,
  type ServerMidiInputStatus,
  type ServerActionEvent,
} from './strummer-websocket-client.js';
import type {
  CombinedEventData,
  DeviceStatusData,
  ServerConfigData,
  StrumEventData,
  RescanUsbDevicesResult,
} from '../types/tablet-events.js';
import type {
  NetworkSettingsData,
  NetworkSettingsResult,
  NetworkStatusData,
  PublicNetworkConfig,
  SubmittedNetworkConfig,
} from '../types/network-settings.js';
import { configFingerprint, configValidationTemplate, validateCompleteConfig } from './config-validation.js';
import type { ChordModeMap } from '../models/chord-mode.js';
import type { StrummerConfigData } from '../models/strummer-config.js';
import { ActionRulesConfig, type TriggerType } from '../models/action-rules.js';
import { Actions } from '../core/actions.js';
import { Strummer } from '../core/strummer.js';
import { Note } from '../models/note.js';

const MOCK_NOTES = [
  { notation: 'E', octave: 2, midiNote: 40 },
  { notation: 'A', octave: 2, midiNote: 45 },
  { notation: 'D', octave: 3, midiNote: 50 },
  { notation: 'G', octave: 3, midiNote: 55 },
  { notation: 'B', octave: 3, midiNote: 59 },
  { notation: 'E', octave: 4, midiNote: 64 },
];

function buildMockConfig(): ServerConfigData {
  const chordModes: ChordModeMap = {
    major: [
      { degree: 3, alteration: 0, quality: 'minor', extension: 'none', display: 'iii' },
      { degree: 6, alteration: 0, quality: 'minor', extension: 'none', display: 'vi' },
      { degree: 2, alteration: 0, quality: 'minor', extension: 'none', display: 'ii' },
      { degree: 4, alteration: 0, quality: 'major', extension: 'none', display: 'IV' },
      { degree: 1, alteration: 0, quality: 'major', extension: 'none', display: 'I' },
      { degree: 5, alteration: 0, quality: 'major', extension: 'none', display: 'V' },
      { degree: 2, alteration: 0, quality: 'minor', extension: '7', display: 'ii7' },
      { degree: 5, alteration: 0, quality: 'major', extension: '7', display: 'V7' },
      { degree: 7, alteration: 0, quality: 'diminished', extension: 'none', display: 'vii dim' },
    ],
    minor: [
      { degree: 3, alteration: -1, quality: 'major', extension: 'none', display: 'bIII' },
      { degree: 6, alteration: -1, quality: 'major', extension: 'none', display: 'bVI' },
      { degree: 2, alteration: 0, quality: 'diminished', extension: 'none', display: 'ii dim' },
      { degree: 4, alteration: 0, quality: 'minor', extension: 'none', display: 'iv' },
      { degree: 1, alteration: 0, quality: 'minor', extension: 'none', display: 'i' },
      { degree: 5, alteration: 0, quality: 'minor', extension: 'none', display: 'v' },
      { degree: 7, alteration: -1, quality: 'major', extension: 'none', display: 'bVII' },
      { degree: 5, alteration: 0, quality: 'major', extension: '7', display: 'V7' },
      { degree: 2, alteration: 0, quality: 'half-diminished', extension: 'm7b5', display: 'ii m7b5' },
    ],
    jazz: [
      { degree: 3, alteration: 0, quality: 'minor', extension: '7', display: 'iii7' },
      { degree: 6, alteration: 0, quality: 'minor', extension: '7', display: 'vi7' },
      { degree: 2, alteration: 0, quality: 'minor', extension: '7', display: 'ii7' },
      { degree: 4, alteration: 0, quality: 'major', extension: 'maj7', display: 'IVmaj7' },
      { degree: 1, alteration: 0, quality: 'major', extension: 'maj7', display: 'Imaj7' },
      { degree: 5, alteration: 0, quality: 'major', extension: '9', display: 'V9' },
      { degree: 2, alteration: 0, quality: 'minor', extension: '9', display: 'ii9' },
      { degree: 5, alteration: 0, quality: 'major', extension: '7', display: 'V7' },
      { degree: 7, alteration: 0, quality: 'half-diminished', extension: 'm7b5', display: 'vii m7b5' },
    ],
  };
  const config: Record<string, unknown> = {
    strummer: {
      mode: 'strum',
      pitch: { startingOffset: 0, startingOctave: 4 },
      harmonicContext: { startingRoot: 'C', startingMode: 'major' },
      chordModes,
      noteDuration: { min: 0.15, max: 1.5, multiplier: 1, curve: 1, spread: 'inverse', control: 'tiltXY', default: 1 },
      pitchBend: { min: -1, max: 1, multiplier: 1, curve: 4, spread: 'central', control: 'yaxis', default: 0 },
      noteVelocity: { min: 0, max: 127, multiplier: 1, curve: 4, spread: 'direct', control: 'pressure', default: 64 },
      strumming: {
        pluckVelocityScale: 4, pressureThreshold: 0.1, pressureBufferSize: 10,
        midiChannel: 1, initialNotes: ['E2','A2','D3','G3','B3','E4'], chord: 'Em',
        upperNoteSpread: 3, lowerNoteSpread: 3, invertX: false,
      },
      slide: {
        pressureThreshold: 0.1, maxBendSemitones: 24,
        pressureModulation: { type: 'aftertouch', ccNumber: 11, minValue: 0, maxValue: 127 },
      },
      strumRelease: { active: false, midiNote: 38, midiChannel: 10, maxDuration: 0.25, velocityMultiplier: 1 },
      actionRules: {
        rules: [
          { id: 'mock-primary', name: 'Toggle Transpose', button: 'button:primary', action: 'toggle-transpose', trigger: 'press' },
          { id: 'mock-secondary', name: 'Toggle Repeater', button: 'button:secondary', action: 'toggle-repeater', trigger: 'press' },
        ],
        groups: [
          { id: 'chord-buttons', name: 'Chord Buttons', buttons: ['button:1','button:2','button:3','button:4'] },
          { id: 'chord-mode-buttons', name: 'Chord Mode Keypad', buttons: ['key:7','key:8','key:9','key:4','key:5','key:6','key:1','key:2','key:3'] },
        ],
        groupRules: [
          { id: 'mock-chord-mode', name: 'Harmonic Chords', groupId: 'chord-mode-buttons', trigger: 'press',
            action: { type: 'chord-mode' } },
          { id: 'mock-progression', name: 'Chord Progression', groupId: 'chord-buttons', trigger: 'press',
            action: { type: 'chord-progression', progression: 'a-minor-pop', octave: 4 } },
        ],
        startupRules: [],
      },
      chordProgressions: {
        'a-minor-pop': ['Am','F','C','G'],
        'c-major-basic': ['C','F','G','Am'],
      },
    },
    midi: { midiOutputBackend: 'rtmidi', midiOutputId: null, midiInputId: null, defaultNoteDuration: 1.5 },
    server: { device: 'devices', httpPort: 80, wsPort: 8081, httpsPort: 443, wssPort: 8082, wsMessageThrottle: 150 },
  };
  return {
    throttleMs: 50,
    notes: MOCK_NOTES.map(n => ({ notation: n.notation, octave: n.octave })),
    chord: 'Em',
    config,
    configValidationTemplate: configValidationTemplate(config),
    serverVersion: 'mock',
    currentConfigName: 'mock.json',
    availableConfigs: ['mock.json'],
    isSavedState: true,
  };
}

interface MockStoredNetworkConfig {
  enabled: boolean;
  wifi: {
    enabled: boolean;
    interface: string;
    connectionTimeout: number;
    reconnectGrace: number;
    networks: Array<{ id: string; ssid: string; hidden: boolean; password: string | null }>;
    hotspot: { ssid: string; password: string | null; address: string };
  };
  usb: { enabled: boolean };
  bluetooth: { enabled: boolean };
}

function buildMockNetworkConfig(): MockStoredNetworkConfig {
  return {
    enabled: false,
    wifi: {
      enabled: true,
      interface: 'wlan0',
      connectionTimeout: 15,
      reconnectGrace: 10,
      networks: [],
      hotspot: { ssid: 'Sketchatone', password: null, address: '192.168.50.1/24' },
    },
    usb: { enabled: false },
    bluetooth: { enabled: false },
  };
}

function publicMockNetworkConfig(config: MockStoredNetworkConfig): PublicNetworkConfig {
  return {
    enabled: config.enabled,
    wifi: {
      enabled: config.wifi.enabled,
      interface: config.wifi.interface,
      connectionTimeout: config.wifi.connectionTimeout,
      reconnectGrace: config.wifi.reconnectGrace,
      networks: config.wifi.networks.map(({ id, ssid, hidden, password }) => ({
        id, ssid, hidden, passwordSet: Boolean(password),
      })),
      hotspot: {
        ssid: config.wifi.hotspot.ssid,
        address: config.wifi.hotspot.address,
        passwordSet: Boolean(config.wifi.hotspot.password),
      },
    },
    usb: { enabled: config.usb.enabled },
    bluetooth: { enabled: config.bluetooth.enabled },
  };
}

export class MockStrummerClient extends StrummerWebSocketClient {
  private mockNetwork: MockStoredNetworkConfig = buildMockNetworkConfig();
  private mockNetworkRevision = 1;
  private mockConfig: ServerConfigData = buildMockConfig();
  private mockStrummer = new Strummer();
  private mockActions = new Actions({}, this.mockStrummer);
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private startTime = 0;
  private lastStrumTime = 0;

  constructor() {
    super({ autoReconnect: false });
    this.mockStrummer.notes = MOCK_NOTES.map(note => Note.parseNotation(`${note.notation}${note.octave}`));
    this.syncMockActions();
    this.mockActions.on<ServerActionEvent>('action_executed', event => this.emit('action-event', event));
    this.mockActions.on('config_changed', () => {
      this.mockConfig = {
        ...this.mockConfig,
        pitchOffset: this.mockActions.getPitchOffset(),
        harmonicContextMode: this.mockActions.getHarmonicContext().mode,
      };
      this.emit<ServerConfigData>('config', this.mockConfig);
    });
    this.mockStrummer.on('notes_changed', () => {
      const notes = this.mockStrummer.notes.map(({ notation, octave }) => ({ notation, octave }));
      this.mockConfig = { ...this.mockConfig, notes };
      this.emit('notes-changed', { notes });
    });
  }

  private syncMockActions(path?: string) {
    const strummer = this.mockConfig.config!.strummer as StrummerConfigData;
    this.mockActions.setConfig({
      lowerSpread: strummer.strumming?.lowerNoteSpread ?? 0,
      upperSpread: strummer.strumming?.upperNoteSpread ?? 0,
    });
    if (!path || path === 'strummer.actionRules') this.mockActions.setActionRulesConfig(new ActionRulesConfig(strummer.actionRules));
    if (!path || path === 'strummer.chordModes') this.mockActions.setChordModes(strummer.chordModes ?? {});
    if (!path || path === 'strummer.chordProgressions') this.mockActions.setChordProgressions(strummer.chordProgressions ?? {});
    if (!path || path === 'strummer.pitch') this.mockActions.setPitchStartingConfig(strummer.pitch ?? {});
    if (!path || path === 'strummer.harmonicContext') this.mockActions.setHarmonicContextStartingConfig(strummer.harmonicContext ?? {});
    this.mockConfig = {
      ...this.mockConfig,
      pitchOffset: this.mockActions.getPitchOffset(),
      harmonicContextMode: this.mockActions.getHarmonicContext().mode,
    };
  }

  override triggerButton(button: string, trigger: TriggerType): void {
    if (!this.isConnected) return;
    const rules = this.mockActions.getActionRulesConfig()!;
    const configured = rules.groups.flatMap(group => group.buttons).find(input => input === button)
      ?? rules.rules.find(rule => rule.button === button)?.button;
    if (!configured || !rules.getRuleForButtonEvent(configured, trigger)) {
      this.emit('error', new Error('Invalid or unconfigured button trigger'));
      return;
    }
    this.mockActions.handleButtonEvent(configured, trigger);
  }

  override applyConfig(config: unknown, configName: string | null, baseConfig: unknown, requestId: string): void {
    const errors = validateCompleteConfig(config, this.mockConfig.configValidationTemplate!);
    const conflict = configName !== this.mockConfig.currentConfigName ||
      configFingerprint(baseConfig) !== configFingerprint(this.mockConfig.config);
    if (conflict || errors.length) {
      this.emit('apply-config-result', { requestId, success: false, error: conflict ? 'Configuration changed. Reset to current.' : errors.join('\n') });
      return;
    }
    this.mockConfig = { ...this.mockConfig, config: JSON.parse(JSON.stringify(config)) };
    this.syncMockActions();
    this.emit('config', this.mockConfig);
    this.emit('apply-config-result', { requestId, success: true, message: 'Mock configuration applied (preview only; not saved to disk).' });
  }

  private mockNetworkSettings(): NetworkSettingsData {
    return {
      settings: publicMockNetworkConfig(this.mockNetwork),
      revision: `mock-${this.mockNetworkRevision}`,
      supported: true,
      bluetoothSupported: true,
      bluetoothReason: 'Mock preview: no Bluetooth hardware is configured.',
      reason: 'Mock preview: settings are kept in memory only.',
    };
  }

  private mockNetworkStatus(): NetworkStatusData {
    const network: NetworkStatusData = this.mockNetwork.enabled
      ? { supported: true, mode: 'hotspot', enabled: true, connected: true,
          interface: this.mockNetwork.wifi.interface, activeConnection: this.mockNetwork.wifi.hotspot.ssid,
          addresses: [this.mockNetwork.wifi.hotspot.address], message: 'Mock hotspot active.' }
      : { supported: true, mode: 'disabled', enabled: false, connected: false,
          message: 'Network management is disabled.' };
    return {
      ...network,
      bluetooth: {
        enabled: this.mockNetwork.bluetooth.enabled,
        mode: this.mockNetwork.bluetooth.enabled ? 'mock' : 'disabled',
        message: 'Mock preview: no BLE radio is active.',
      },
    };
  }

  override requestNetworkSettings(): void {
    queueMicrotask(() => this.emit<NetworkSettingsData>('network-settings', this.mockNetworkSettings()));
  }

  override requestMidiDevices(): void {
    queueMicrotask(() => this.emit<ServerMidiDevices>('midi-devices', {
      inputPorts: [{ id: 0, name: 'Mock MIDI In' }],
      outputPorts: [{ id: 0, name: 'Mock MIDI Out' }],
      currentInputPorts: [], currentOutputPort: null, passthroughConnections: [],
    }));
  }

  override rescanUsbDevices(requestId: string): void {
    this.requestMidiDevices();
    queueMicrotask(() => this.emit<RescanUsbDevicesResult>('rescan-usb-devices-result', {
      requestId, success: true, message: 'Mock preview: no USB hardware was scanned. Mock MIDI list refreshed.',
    }));
  }

  override requestNetworkStatus(): void {
    queueMicrotask(() => this.emit<NetworkStatusData>('network-status', this.mockNetworkStatus()));
  }

  override applyNetworkSettings(settings: SubmittedNetworkConfig, revision: string, requestId: string): void {
    const fail = (error: string) => this.emit<NetworkSettingsResult>('network-settings-result', { requestId, success: false, error });
    if (revision !== `mock-${this.mockNetworkRevision}`) {
      fail('Network settings changed. Reload them before applying.');
      return;
    }
    const oldById = new Map(this.mockNetwork.wifi.networks.map(n => [n.id, n]));
    const hotspotPassword = settings.wifi.hotspot.password || this.mockNetwork.wifi.hotspot.password;
    if (settings.enabled && settings.wifi.enabled && !hotspotPassword) {
      fail('A hotspot password is required before enabling Wi-Fi management.');
      return;
    }
    this.mockNetwork = {
      enabled: settings.enabled,
      wifi: {
        enabled: settings.wifi.enabled,
        interface: settings.wifi.interface,
        connectionTimeout: settings.wifi.connectionTimeout,
        reconnectGrace: settings.wifi.reconnectGrace,
        networks: settings.wifi.networks.map(n => ({
          id: n.id, ssid: n.ssid, hidden: n.hidden,
          password: n.password || oldById.get(n.id)?.password || null,
        })),
        hotspot: { ssid: settings.wifi.hotspot.ssid, address: settings.wifi.hotspot.address, password: hotspotPassword },
      },
      usb: { enabled: settings.usb.enabled },
      bluetooth: { enabled: settings.bluetooth?.enabled ?? this.mockNetwork.bluetooth.enabled },
    };
    this.mockNetworkRevision++;
    const saved = this.mockNetworkSettings();
    this.emit<NetworkSettingsResult>('network-settings-result', {
      requestId, success: true, settings: saved.settings!, revision: saved.revision,
    });
    this.emit<NetworkSettingsData>('network-settings', saved);
    this.emit<NetworkStatusData>('network-status', this.mockNetworkStatus());
  }

  override renameConfig(oldName: string, newName: string): void {
    if (!newName.endsWith('.json')) newName += '.json';
    const availableConfigs = this.mockConfig.availableConfigs ?? [];
    if (!availableConfigs.includes(oldName) || availableConfigs.includes(newName) || /[\\/]/.test(newName)) {
      this.emit('rename-config-result', { oldName, newName, success: false, error: 'Cannot rename configuration: invalid or existing filename.' });
      return;
    }
    this.mockConfig = {
      ...this.mockConfig,
      currentConfigName: this.mockConfig.currentConfigName === oldName ? newName : this.mockConfig.currentConfigName,
      availableConfigs: availableConfigs.map(name => name === oldName ? newName : name),
    };
    this.emit('config', this.mockConfig);
    this.emit('rename-config-result', { oldName, newName, success: true });
  }

  override connect(_url?: string): void {
    if (this.tickTimer) return;
    this.startTime = performance.now();
    this.lastStrumTime = this.startTime;
    queueMicrotask(() => {
      this.setConnectionState('connected');
      this.emit<DeviceStatusData>('device-status', {
        status: 'connected', deviceConnected: true,
        message: 'Mock tablet connected', timestamp: Date.now(),
      });
      this.emit<ServerConfigData>('config', this.mockConfig);
      this.emit<ServerMidiInputStatus>('midi-input-status', {
        connected: false, availablePorts: [], connectedPort: null, currentNotes: [],
      });
      this.emit<ServerMidiDevices>('midi-devices', {
        inputPorts: [{ id: 0, name: 'Mock MIDI In' }],
        outputPorts: [{ id: 0, name: 'Mock MIDI Out' }],
        currentInputPorts: [], currentOutputPort: null, passthroughConnections: [],
      });
    });
    this.tickTimer = setInterval(() => this.tick(), 50);
  }

  override disconnect(): void {
    if (this.tickTimer) { clearInterval(this.tickTimer); this.tickTimer = null; }
    this.setConnectionState('disconnected');
  }

  override updateConfig(path: string, value: unknown): void {
    const segments = path.split('.');
    const root = this.mockConfig.config ? JSON.parse(JSON.stringify(this.mockConfig.config)) as Record<string, unknown> : undefined;
    if (!root) return;
    let node: Record<string, unknown> = root;
    for (let i = 0; i < segments.length - 1; i++) {
      const key = segments[i];
      if (typeof node[key] !== 'object' || node[key] === null) node[key] = {};
      node = node[key] as Record<string, unknown>;
    }
    node[segments[segments.length - 1]] = value;
    this.mockConfig = { ...this.mockConfig, config: root, isSavedState: false };
    this.syncMockActions(path);
    this.emit<ServerConfigData>('config', this.mockConfig);
  }

  private tick(): void {
    const t = (performance.now() - this.startTime) / 1000;
    const x = 0.5 + 0.4 * Math.sin(t * 0.7);
    const y = 0.5 + 0.4 * Math.sin(t * 1.1 + 0.5);
    const pressure = Math.max(0, Math.sin(t * 0.9) * 0.6 + 0.3);
    const tiltX = Math.sin(t * 0.4) * 0.6;
    const tiltY = Math.cos(t * 0.5) * 0.6;
    const event: CombinedEventData = {
      x, y, pressure, tiltX, tiltY,
      tiltXY: Math.min(1, Math.max(-1, Math.sqrt(tiltX * tiltX + tiltY * tiltY) * Math.sign(tiltX * tiltY || 1))),
      primaryButtonPressed: false, secondaryButtonPressed: false,
      state: pressure > 0.1 ? 'contact' : 'hover',
      timestamp: Date.now(),
      auxCodes: [],
    };
    const now = performance.now();
    if (pressure > 0.4 && now - this.lastStrumTime > 700) {
      this.lastStrumTime = now;
      const strum: StrumEventData = {
        type: 'strum',
        notes: this.mockStrummer.notes.map(note => ({
          note: { ...note, midiNote: (note.octave + 1) * 12 + Note.indexOfNotation(note.notation) },
          velocity: Math.round(40 + pressure * 80),
        })),
        velocity: Math.round(40 + pressure * 80),
        timestamp: event.timestamp,
      };
      event.strum = strum;
    }
    this.emit<CombinedEventData>('combined', event);
    this.emit<CombinedEventData>('tablet', event);
    if (event.strum) this.emit<StrumEventData>('strum', event.strum);
  }
}
