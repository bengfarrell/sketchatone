/**
 * Strummer WebSocket Client
 *
 * A WebSocket client that connects to the server and provides
 * tablet and strum event data to frontend components.
 */

import { EventEmitter } from './event-emitter.js';
import { BluetoothTransport } from './bluetooth-transport.js';
import type {
  TabletEventData,
  StrumEventData,
  CombinedEventData,
  ServerConfigData,
  TabletVisualizerData,
  ClientMessage,
  DeviceStatus,
  DeviceStatusData,
  ApplyConfigResult,
  RescanUsbDevicesResult,
} from '../types/tablet-events.js';
import type { MidiPassthroughConnection } from '../models/midi-strummer-config.js';
import type { TriggerType } from '../models/action-rules.js';
import type {
  NetworkSettingsData,
  NetworkStatusData,
  NetworkSettingsResult,
  SubmittedNetworkConfig,
} from '../types/network-settings.js';

/**
 * How long the client keeps retrying (ignoring maxReconnectAttempts) after the
 * server accepts network settings, since the device may drop off the network
 * while it switches Wi-Fi / hotspot modes.
 */
export const NETWORK_APPLY_RECONNECT_WINDOW_MS = 3 * 60 * 1000;

/** MIDI input port info from server */
export interface ServerMidiInputPort {
  id: number;
  name: string;
}

/** MIDI input event from server */
export interface ServerMidiInputEvent {
  notes: string[];
  added?: string;
  removed?: string;
  portName?: string;
  availablePorts: ServerMidiInputPort[];
  connectedPort?: string | null;
}

/** MIDI input status from server */
export interface ServerMidiInputStatus {
  connected: boolean;
  availablePorts: ServerMidiInputPort[];
  connectedPort?: string | null;
  currentNotes: string[];
}

// MidiPassthroughConnection is defined in `../models/midi-strummer-config.js`.

/** MIDI devices list from server */
export interface ServerMidiDevices {
  inputPorts: ServerMidiInputPort[];
  outputPorts: ServerMidiInputPort[];
  currentInputPorts: number[];
  currentOutputPort: number | null;
  passthroughConnections?: MidiPassthroughConnection[];
  /**
   * Connected input port ids whose (normalized) name matches the current
   * output port name — signals an active MIDI loopback that would feed
   * our own strums back into the input handler.
   */
  loopbackInputPortIds?: number[];
}

/** Action event from server */
export interface ServerActionEvent {
  action: string;
  params: unknown[];
  button?: string;
  trigger?: string;
  timestamp: number;
  ruleId?: string;
  isStartup?: boolean;
}

/**
 * Connection state
 */
export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

/**
 * Events emitted by the WebSocket client
 */
export interface StrummerWebSocketClientEvents {
  'connection-state': ConnectionState;
  'device-status': DeviceStatusData;
  'tablet': TabletEventData;
  'strum': StrumEventData;
  'combined': CombinedEventData;
  'config': ServerConfigData;
  'apply-config-result': ApplyConfigResult;
  'notes-changed': { notes: Array<{ notation: string; octave: number }> };
  'midi-input': ServerMidiInputEvent;
  'midi-input-status': ServerMidiInputStatus;
  'midi-devices': ServerMidiDevices;
  'rescan-usb-devices-result': RescanUsbDevicesResult;
  'action-event': ServerActionEvent;
  'network-settings': NetworkSettingsData;
  'network-status': NetworkStatusData;
  'network-settings-result': NetworkSettingsResult;
  'error': Error;
}

/**
 * Options for the WebSocket client
 */
export interface StrummerWebSocketClientOptions {
  /** WebSocket server URL (default: ws://localhost:8081) */
  url?: string;
  /** Auto-reconnect on disconnect (default: true) */
  autoReconnect?: boolean;
  /** Reconnect delay in milliseconds (default: 2000) */
  reconnectDelay?: number;
  /** Maximum reconnect attempts (default: 10, 0 = infinite) */
  maxReconnectAttempts?: number;
}

export function getDefaultWebSocketUrl(page: Pick<URL, 'protocol' | 'hostname'>): string {
  const secure = page.protocol === 'https:';
  return `${secure ? 'wss:' : 'ws:'}//${page.hostname}:${secure ? 8082 : 8081}`;
}

/**
 * WebSocket client for connecting to the server
 */
export class StrummerWebSocketClient extends EventEmitter {
  private ws: WebSocket | null = null;
  private bluetooth: BluetoothTransport | null = null;
  private _transport: 'websocket' | 'bluetooth' = 'websocket';
  private bluetoothGeneration = 0;
  private url: string;
  private autoReconnect: boolean;
  private reconnectDelay: number;
  private maxReconnectAttempts: number;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private _connectionState: ConnectionState = 'disconnected';
  private _deviceStatus: DeviceStatusData | null = null;
  private _config: ServerConfigData | null = null;
  private _networkSettings: NetworkSettingsData | null = null;
  private _networkStatus: NetworkStatusData | null = null;
  private pendingNetworkRequests = new Set<string>();
  private extendedReconnectUntil = 0;
  private _lastTabletData: TabletVisualizerData = {
    x: 0,
    y: 0,
    pressure: 0,
    tiltX: 0,
    tiltY: 0,
    tiltXY: 0,
    primaryButtonPressed: false,
    secondaryButtonPressed: false,
  };

  constructor(options: StrummerWebSocketClientOptions = {}) {
    super();
    this.url = options.url ?? 'ws://localhost:8081';
    this.autoReconnect = options.autoReconnect ?? true;
    this.reconnectDelay = options.reconnectDelay ?? 2000;
    this.maxReconnectAttempts = options.maxReconnectAttempts ?? 10;
  }

  /**
   * Get the current connection state
   */
  get connectionState(): ConnectionState {
    return this._connectionState;
  }

  get transport(): 'websocket' | 'bluetooth' { return this._transport; }

  get bluetoothDeviceName(): string | null { return this.bluetooth?.name ?? null; }

  /**
   * Get the server config (available after connection)
   */
  get config(): ServerConfigData | null {
    return this._config;
  }

  /** Last device network settings received from the server (passwords redacted). */
  get networkSettings(): NetworkSettingsData | null {
    return this._networkSettings;
  }

  /** Last device network status received from the server. */
  get networkStatus(): NetworkStatusData | null {
    return this._networkStatus;
  }

  /**
   * Get the last received tablet data (for visualization)
   */
  get lastTabletData(): TabletVisualizerData {
    return this._lastTabletData;
  }

  /**
   * Check if connected to the WebSocket server
   */
  get isConnected(): boolean {
    return this._connectionState === 'connected';
  }

  /**
   * Get the device status (available after connection)
   */
  get deviceStatus(): DeviceStatusData | null {
    return this._deviceStatus;
  }

  /**
   * Check if the tablet device is connected to the server
   */
  get isDeviceConnected(): boolean {
    return this._deviceStatus?.deviceConnected ?? false;
  }

  /**
   * Set the WebSocket URL
   */
  setUrl(url: string): void {
    this.url = url;
  }

  /** Enable or disable automatic retries, cancelling any pending retry when disabled. */
  setAutoReconnect(enabled: boolean): void {
    this.autoReconnect = enabled;
    if (!enabled) this.cancelReconnect();
  }

  /**
   * Connect to the WebSocket server
   * @param url Optional URL to connect to (overrides the constructor URL)
   */
  connect(url?: string): void {
    if (this._transport === 'bluetooth') {
      const autoReconnect = this.autoReconnect;
      this.disconnect();
      this.autoReconnect = autoReconnect;
    }
    this._transport = 'websocket';
    if (url) {
      this.url = url;
    }

    if (this.ws && (this.ws.readyState === WebSocket.CONNECTING || this.ws.readyState === WebSocket.OPEN)) {
      return; // Already connecting or connected
    }

    this.setConnectionState('connecting');
    
    try {
      const ws = this.ws = new WebSocket(this.url);
      
      this.ws.onopen = () => {
        if (this.ws !== ws) return;
        this.reconnectAttempts = 0;
        this.setConnectionState('connected');
      };

      this.ws.onclose = () => {
        if (this.ws !== ws) return;
        if (this.pendingNetworkRequests.size > 0) {
          // A network apply may have been accepted just before the link dropped.
          this.pendingNetworkRequests.clear();
          this.extendReconnectWindow();
        }
        this.setConnectionState('disconnected');
        this.scheduleReconnect();
      };

      this.ws.onerror = (event) => {
        if (this.ws !== ws) return;
        const error = new Error('WebSocket error');
        this.emit<Error>('error', error);
        this.setConnectionState('error');
      };

      this.ws.onmessage = (event) => {
        if (this.ws !== ws) return;
        this.handleMessage(event.data);
      };
    } catch (error) {
      this.setConnectionState('error');
      this.emit<Error>('error', error instanceof Error ? error : new Error(String(error)));
      this.scheduleReconnect();
    }
  }

  async connectBluetooth(selectDevice = true, preferSaved = true): Promise<void> {
    if (selectDevice) {
      this.disconnect();
      this._transport = 'bluetooth';
      this.bluetooth = new BluetoothTransport(
        message => this.handleMessage(message),
        () => {
          if (this.pendingNetworkRequests.size > 0) {
            this.pendingNetworkRequests.clear();
            this.extendReconnectWindow();
          }
          this.setConnectionState('disconnected');
          this.scheduleReconnect();
        },
        error => this.emit<Error>('error', error),
      );
    }
    const bluetooth = this.bluetooth;
    if (!bluetooth || this._transport !== 'bluetooth') return;
    const generation = ++this.bluetoothGeneration;
    this.setConnectionState('connecting');
    try {
      const connected = await bluetooth.connect(selectDevice, preferSaved);
      if (!connected || generation !== this.bluetoothGeneration) return;
      this.reconnectAttempts = 0;
      this.setConnectionState('connected');
      this.setAutoReconnect(true);
    } catch (error) {
      if (generation !== this.bluetoothGeneration) return;
      this.setConnectionState('error');
      this.emit<Error>('error', error instanceof Error ? error : new Error(String(error)));
      if (!selectDevice) this.scheduleReconnect();
    }
  }

  /**
   * Disconnect from the WebSocket server
   */
  disconnect(): void {
    ++this.bluetoothGeneration;
    this.autoReconnect = false; // Prevent auto-reconnect
    this.cancelReconnect();
    
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      ws.close();
    }
    this.bluetooth?.disconnect();
    this.pendingNetworkRequests.clear();
    this._networkSettings = null;
    this._networkStatus = null;
    this._config = null;
    this._deviceStatus = null;
    
    this.setConnectionState('disconnected');
  }

  /**
   * Set the throttle interval
   */
  setThrottle(throttleMs: number): void {
    this.send({ type: 'set-throttle', throttleMs });
  }

  /**
   * Set the current mode
   */
  setMode(mode: string): void {
    this.send({ type: 'set-mode', mode });
  }

  /**
   * Update a config value on the server
   * @param path Dot-notation path to the config property (e.g., 'strummer.strumming.pluckVelocityScale')
   * @param value The new value for the property
   */
  updateConfig(path: string, value: unknown): void {
    this.send({ type: 'update-config', path, value });
  }

  triggerButton(button: string, trigger: TriggerType): void {
    this.send({ type: 'trigger-button', button, trigger });
  }

  applyConfig(config: unknown, configName: string | null, baseConfig: unknown, requestId: string): void {
    if (!this.isConnected) {
      this.emit('apply-config-result', { requestId, success: false, error: 'Not connected to the server.' });
      return;
    }
    this.send({ type: 'apply-config', config, configName, baseConfig, requestId });
  }

  /** Request device-level network settings (separate from musical config). */
  requestNetworkSettings(): void {
    this.send({ type: 'get-network-settings' });
  }

  /** Request the current device network status. */
  requestNetworkStatus(): void {
    this.send({ type: 'get-network-status' });
  }

  /**
   * Submit device network settings. The server replies with a correlated
   * 'network-settings-result'. Success means the settings were accepted and
   * saved; the network transition happens afterwards and may drop this
   * connection, so the reconnect window is extended automatically.
   */
  applyNetworkSettings(settings: SubmittedNetworkConfig, revision: string, requestId: string): void {
    if (!this.isConnected) {
      this.emit<NetworkSettingsResult>('network-settings-result', {
        requestId, success: false, error: 'Not connected to the server.',
      });
      return;
    }
    this.pendingNetworkRequests.add(requestId);
    this.send({ type: 'apply-network-settings', requestId, revision, settings });
  }

  /**
   * Keep reconnecting for `durationMs` regardless of maxReconnectAttempts.
   * Used only after an accepted network change; it expires on its own.
   */
  extendReconnectWindow(durationMs: number = NETWORK_APPLY_RECONNECT_WINDOW_MS): void {
    this.extendedReconnectUntil = Math.max(this.extendedReconnectUntil, Date.now() + durationMs);
  }

  /** Whether an extended post-network-change reconnect window is active. */
  get isReconnectWindowExtended(): boolean {
    return Date.now() < this.extendedReconnectUntil;
  }

  /**
   * Save the current configuration to the server's config file
   * This overwrites the original config file that was loaded
   */
  saveConfig(): void {
    this.send({ type: 'save-config' });
  }

  /**
   * Load a config file by name
   */
  loadConfig(configName: string): void {
    this.send({ type: 'load-config', configName });
  }

  /**
   * Create a new config file with default values
   */
  createConfig(configName: string): void {
    this.send({ type: 'create-config', configName });
  }

  /**
   * Rename a config file
   */
  renameConfig(oldName: string, newName: string): void {
    this.send({ type: 'rename-config', oldName, newName });
  }

  /**
   * Upload a config file (save uploaded data as a new config)
   */
  uploadConfig(configName: string, configData: unknown): void {
    this.send({ type: 'upload-config', configName, configData });
  }

  /**
   * Delete a config file
   */
  deleteConfig(configName: string): void {
    this.send({ type: 'delete-config', configName });
  }

  /**
   * Restart the systemd service
   * The server will respond with either 'restart-service-ack' or 'restart-service-error'
   */
  restartService(): void {
    this.send({ type: 'restart-service' });
  }

  /**
   * Toggle the server's ephemeral button-detection flag. When enabled, aux
   * codes seen in the tablet stream that aren't already in the device buttons
   * list are auto-appended and persisted. Server broadcasts the resulting
   * state via 'button-detection-state'.
   */
  setButtonDetection(enabled: boolean): void {
    this.send({ type: 'set-button-detection', enabled });
  }

  /**
   * Subscribe to combined events (tablet + optional strum merged)
   */
  onCombinedEvent(callback: (data: CombinedEventData) => void): () => void {
    this.on<CombinedEventData>('combined', callback);
    return () => this.off('combined', callback as any);
  }

  /**
   * Subscribe to tablet events (backward compatibility)
   */
  onTabletEvent(callback: (data: TabletEventData) => void): () => void {
    this.on<TabletEventData>('tablet', callback);
    return () => this.off('tablet', callback as any);
  }

  /**
   * Subscribe to strum events (emitted when strum data is present in combined event)
   */
  onStrumEvent(callback: (data: StrumEventData) => void): () => void {
    this.on<StrumEventData>('strum', callback);
    return () => this.off('strum', callback as any);
  }

  /**
   * Subscribe to connection state changes
   */
  onConnectionStateChange(callback: (state: ConnectionState) => void): () => void {
    this.on<ConnectionState>('connection-state', callback);
    return () => this.off('connection-state', callback as any);
  }

  /**
   * Subscribe to config updates
   */
  onConfig(callback: (config: ServerConfigData) => void): () => void {
    this.on<ServerConfigData>('config', callback);
    return () => this.off('config', callback as any);
  }

  /**
   * Subscribe to mode change events
   */
  onModeChange(callback: (mode: string) => void): () => void {
    this.on<string>('mode-change', callback);
    return () => this.off('mode-change', callback as any);
  }

  /**
   * Subscribe to device status changes (tablet connected/disconnected from server)
   */
  onDeviceStatus(callback: (status: DeviceStatusData) => void): () => void {
    this.on<DeviceStatusData>('device-status', callback);
    return () => this.off('device-status', callback as any);
  }

  /**
   * Subscribe to MIDI input events from server
   */
  onMidiInput(callback: (event: ServerMidiInputEvent) => void): () => void {
    this.on<ServerMidiInputEvent>('midi-input', callback);
    return () => this.off('midi-input', callback as any);
  }

  /**
   * Subscribe to MIDI input status from server
   */
  onMidiInputStatus(callback: (status: ServerMidiInputStatus) => void): () => void {
    this.on<ServerMidiInputStatus>('midi-input-status', callback);
    return () => this.off('midi-input-status', callback as any);
  }

  /**
   * Subscribe to MIDI devices list from server
   */
  onMidiDevices(callback: (devices: ServerMidiDevices) => void): () => void {
    this.on<ServerMidiDevices>('midi-devices', callback);
    return () => this.off('midi-devices', callback as any);
  }

  /**
   * Subscribe to notes-changed events (lightweight chord updates from MIDI)
   */
  onNotesChanged(callback: (data: { notes: Array<{ notation: string; octave: number }> }) => void): () => void {
    this.on('notes-changed', callback);
    return () => this.off('notes-changed', callback as any);
  }

  /**
   * Subscribe to action events from server
   */
  onActionEvent(callback: (event: ServerActionEvent) => void): () => void {
    this.on<ServerActionEvent>('action-event', callback);
    return () => this.off('action-event', callback as any);
  }

  onNetworkSettings(callback: (data: NetworkSettingsData) => void): () => void {
    this.on<NetworkSettingsData>('network-settings', callback);
    return () => this.off('network-settings', callback as any);
  }

  onNetworkStatus(callback: (data: NetworkStatusData) => void): () => void {
    this.on<NetworkStatusData>('network-status', callback);
    return () => this.off('network-status', callback as any);
  }

  onNetworkSettingsResult(callback: (result: NetworkSettingsResult) => void): () => void {
    this.on<NetworkSettingsResult>('network-settings-result', callback);
    return () => this.off('network-settings-result', callback as any);
  }

  /**
   * Request MIDI devices list from server
   */
  requestMidiDevices(): void {
    this.send({ type: 'get-midi-devices' });
  }

  rescanUsbDevices(requestId: string): void {
    this.send({ type: 'rescan-usb-devices', requestId });
  }

  protected setConnectionState(state: ConnectionState): void {
    if (this._connectionState !== state) {
      this._connectionState = state;
      this.emit<ConnectionState>('connection-state', state);
    }
  }

  private send(message: ClientMessage): void {
    if (this._transport === 'bluetooth') {
      if (!this.isConnected || !this.bluetooth) {
        this.emit<Error>('error', new Error('Bluetooth is not connected.'));
        return;
      }
      const bluetooth = this.bluetooth;
      const generation = this.bluetoothGeneration;
      void bluetooth.send(JSON.stringify(message)).catch(error => {
        if (generation !== this.bluetoothGeneration || this._transport !== 'bluetooth') return;
        this.emit<Error>('error', error instanceof Error ? error : new Error(String(error)));
        this.disconnect();
      });
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  private handleMessage(data: string): void {
    try {
      const message = JSON.parse(data);

      switch (message.type) {
        case 'ble-error':
          this.emit<Error>('error', new Error(typeof message.error === 'string' ? message.error : 'Bluetooth transfer failed.'));
          this.disconnect();
          break;
        case 'tablet-data':
          // Server sends combined tablet+strum data with type 'tablet-data'
          // The data is spread directly into the message, not nested under 'data'
          this.handleCombinedEvent(message);
          break;
        case 'tablet':
          // Handle tablet-only messages with nested data property
          if (message.data) {
            this._lastTabletData = message.data;
            this.emit('tablet', message.data);
          }
          break;
        case 'strum':
          // Handle strum messages with nested data property
          if (message.data) {
            this.emit('strum', message.data);
          }
          break;
        case 'mode-change':
          // Handle mode change messages
          if (message.data && message.data.mode) {
            this.emit('mode-change', message.data.mode);
          }
          break;
        case 'config':
          this._config = message.data;
          this.emit<ServerConfigData>('config', message.data);
          break;
        case 'status':
          this._deviceStatus = {
            status: message.status,
            deviceConnected: message.deviceConnected,
            message: message.message,
            timestamp: message.timestamp
          };
          this.emit<DeviceStatusData>('device-status', this._deviceStatus);
          break;
        case 'midi-input':
          // MIDI input event from server (notes changed)
          this.emit<ServerMidiInputEvent>('midi-input', {
            notes: message.notes ?? [],
            added: message.added,
            removed: message.removed,
            portName: message.portName,
            availablePorts: message.availablePorts ?? [],
            connectedPort: message.connectedPort ?? null,
          });
          break;
        case 'midi-input-status':
          // MIDI input status from server (initial state on connect)
          this.emit<ServerMidiInputStatus>('midi-input-status', {
            connected: message.connected ?? false,
            availablePorts: message.availablePorts ?? [],
            connectedPort: message.connectedPort ?? null,
            currentNotes: message.currentNotes ?? [],
          });
          break;
        case 'rescan-usb-devices-result':
          if (message.data) this.emit<RescanUsbDevicesResult>('rescan-usb-devices-result', message.data);
          break;
        case 'midi-devices':
          // MIDI devices list from server (available and connected devices)
          if (message.data) {
            this.emit<ServerMidiDevices>('midi-devices', {
              inputPorts: message.data.inputPorts ?? [],
              outputPorts: message.data.outputPorts ?? [],
              currentInputPorts: message.data.currentInputPorts ?? [],
              currentOutputPort: message.data.currentOutputPort ?? null,
              passthroughConnections: message.data.passthroughConnections ?? [],
              loopbackInputPortIds: message.data.loopbackInputPortIds ?? [],
            });
          }
          break;
        case 'action-event':
          // Action event from server (button pressed, action executed)
          this.emit<ServerActionEvent>('action-event', {
            action: message.action ?? '',
            params: message.params ?? [],
            button: message.button,
            trigger: message.trigger,
            timestamp: message.timestamp ?? Date.now(),
            ruleId: message.ruleId,
            isStartup: message.isStartup,
          });
          break;
        case 'network-settings':
          if (message.data && typeof message.data === 'object') {
            this._networkSettings = {
              settings: message.data.settings ?? null,
              revision: typeof message.data.revision === 'string' ? message.data.revision : '',
              supported: message.data.supported === true,
              reason: typeof message.data.reason === 'string' ? message.data.reason : undefined,
              ...(typeof message.data.bluetoothSupported === 'boolean'
                ? { bluetoothSupported: message.data.bluetoothSupported } : {}),
              ...(typeof message.data.bluetoothReason === 'string'
                ? { bluetoothReason: message.data.bluetoothReason } : {}),
            };
            this.emit<NetworkSettingsData>('network-settings', this._networkSettings);
          }
          break;
        case 'network-status':
          if (message.data && typeof message.data === 'object') {
            this._networkStatus = message.data;
            this.emit<NetworkStatusData>('network-status', message.data);
          }
          break;
        case 'network-settings-result':
          if (message.data && typeof message.data.requestId === 'string') {
            const result = message.data as NetworkSettingsResult;
            const ours = this.pendingNetworkRequests.delete(result.requestId);
            if (ours && result.success) this.extendReconnectWindow();
            this.emit<NetworkSettingsResult>('network-settings-result', result);
          }
          break;
        case 'apply-config-result':
          this.emit('apply-config-result', message.data);
          break;
        case 'rename-config-result':
          this.emit('rename-config-result', message.data ?? message);
          break;
        case 'rename-config-error':
          this.emit('rename-config-result', { ...(message.data ?? message), success: false });
          break;
        case 'rename-config-ack':
          this.emit('rename-config-result', { ...(message.data ?? message), success: true });
          break;
        case 'restart-service-ack':
          // Service restart acknowledged
          this.emit('restart-service-ack', { message: message.message });
          break;
        case 'restart-service-error':
          // Service restart error
          this.emit('restart-service-error', { error: message.error });
          break;
        case 'button-detection-state':
          // Server broadcast of current ephemeral detection flag
          this.emit<{ enabled: boolean }>('button-detection-state', {
            enabled: Boolean(message.enabled),
          });
          break;
        case 'notes-changed':
          // Lightweight chord update — mutate the cached config so callers
          // reading client.config.notes always see the current notes without
          // waiting for a full config broadcast.
          if (this._config) {
            this._config = { ...this._config, notes: message.notes ?? [] };
          }
          this.emit<{ notes: Array<{ notation: string; octave: number }> }>(
            'notes-changed', { notes: message.notes ?? [] });
          break;
      }
    } catch (error) {
      console.error('Failed to process server message:', error);
      this.emit<Error>('error', error instanceof Error ? error : new Error(String(error)));
    }
  }

  private handleCombinedEvent(data: CombinedEventData): void {
    // Update last tablet data for visualization
    this._lastTabletData = {
      x: data.x,
      y: data.y,
      pressure: data.pressure,
      tiltX: data.tiltX,
      tiltY: data.tiltY,
      tiltXY: data.tiltXY,
      primaryButtonPressed: data.primaryButtonPressed,
      secondaryButtonPressed: data.secondaryButtonPressed,
    };

    // Emit combined event
    this.emit<CombinedEventData>('combined', data);

    // Also emit individual events for backward compatibility
    this.emit<TabletEventData>('tablet', data);

    // Emit strum event if present
    if (data.strum) {
      this.emit<StrumEventData>('strum', data.strum);
    }
  }

  private scheduleReconnect(): void {
    if (!this.autoReconnect) return;
    if (!this.isReconnectWindowExtended && this.maxReconnectAttempts > 0 &&
        this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.warn('Max reconnect attempts reached');
      return;
    }

    this.cancelReconnect();
    
    this.reconnectTimer = setTimeout(() => {
      this.reconnectAttempts++;
      console.log(`Reconnecting... (attempt ${this.reconnectAttempts})`);
      if (this._transport === 'bluetooth') void this.connectBluetooth(false);
      else this.connect();
    }, this.reconnectDelay);
  }

  private cancelReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  /**
   * Clean up resources
   */
  cleanup(): void {
    this.disconnect();
    this.clear();
  }
}

/**
 * Create a singleton instance for easy access
 */
let _sharedClient: StrummerWebSocketClient | null = null;

/**
 * Get or create the shared WebSocket client instance
 */
export function getSharedStrummerClient(options?: StrummerWebSocketClientOptions): StrummerWebSocketClient {
  if (!_sharedClient) {
    _sharedClient = new StrummerWebSocketClient(options);
  }
  return _sharedClient;
}

/**
 * Reset the shared client (useful for testing)
 */
export function resetSharedStrummerClient(): void {
  if (_sharedClient) {
    _sharedClient.cleanup();
    _sharedClient = null;
  }
}
