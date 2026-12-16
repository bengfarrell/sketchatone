import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BLE_SERVICE_UUID, BLE_RX_UUID, BLE_TX_UUID, BLE_MAX_MESSAGE_BYTES,
  BleMessageDecoder, BluetoothTransport, encodeBleMessage, isWebBluetoothSupported,
  BluetoothConnectionError,
  LAST_BLUETOOTH_DEVICE_KEY,
  type BleCharacteristic, type BleDevice,
} from '../../src/utils/bluetooth-transport.js';
import { StrummerWebSocketClient } from '../../src/utils/strummer-websocket-client.js';

class Characteristic extends EventTarget implements BleCharacteristic {
  value?: DataView;
  readValue = vi.fn(async () => new DataView(new Uint8Array([244, 0]).buffer));
  startNotifications = vi.fn(async () => this);
  writeValueWithResponse = vi.fn(async (frame: Uint8Array) => {
    const message = this.decoder.push(new DataView(frame.buffer, frame.byteOffset, frame.byteLength));
    if (message !== null) this.messages.push(JSON.parse(message));
  });
  decoder = new BleMessageDecoder();
  messages: unknown[] = [];

  notify(message: unknown) {
    for (const frame of encodeBleMessage(JSON.stringify(message), 9)) {
      this.value = new DataView(frame.buffer);
      this.dispatchEvent(new Event('characteristicvaluechanged'));
    }
  }
}

let rx: Characteristic;
let tx: Characteristic;
let device: BleDevice;
let requestDevice: ReturnType<typeof vi.fn>;
let connect: ReturnType<typeof vi.fn>;
let disconnect: ReturnType<typeof vi.fn>;
let getCharacteristic: ReturnType<typeof vi.fn>;
let getPrimaryService: ReturnType<typeof vi.fn>;
let clients: StrummerWebSocketClient[] = [];

beforeEach(() => {
  rx = new Characteristic();
  tx = new Characteristic();
  localStorage.removeItem(LAST_BLUETOOTH_DEVICE_KEY);
  device = Object.assign(new EventTarget(), { id: 'working-device', name: 'Sketchatone Pi' });
  getCharacteristic = vi.fn(async (uuid: string) => {
    if (uuid === BLE_RX_UUID) return rx;
    if (uuid === BLE_TX_UUID) return tx;
    throw new Error('Unknown characteristic');
  });
  const service = { getCharacteristic };
  getPrimaryService = vi.fn(async (uuid: string) => {
    expect(uuid).toBe(BLE_SERVICE_UUID);
    return service;
  });
  const server = {
    connected: false,
    connect: async () => server,
    disconnect: () => {},
    getPrimaryService,
  };
  connect = vi.fn(async () => { server.connected = true; return server; });
  disconnect = vi.fn(() => {
    if (!server.connected) return;
    server.connected = false;
    device.dispatchEvent(new Event('gattserverdisconnected'));
  });
  server.connect = connect;
  server.disconnect = disconnect;
  device.gatt = server;
  requestDevice = vi.fn(async () => device);
  vi.stubGlobal('navigator', { bluetooth: { requestDevice } });
  vi.stubGlobal('isSecureContext', true);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

afterEach(() => {
  localStorage.removeItem(LAST_BLUETOOTH_DEVICE_KEY);
  clients.forEach(client => client.cleanup());
  clients = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function client() {
  const result = new StrummerWebSocketClient({ reconnectDelay: 10 });
  clients.push(result);
  return result;
}

describe('BLE wire format', () => {
  it('matches the Python little-endian frame contract', () => {
    expect([...encodeBleMessage('abc', 0x1234)[0]]).toEqual([1, 3, 0x34, 0x12, 0, 0, 97, 98, 99]);
  });

  it('round-trips Unicode and large config messages with minimum-MTU frames', () => {
    const text = JSON.stringify({ chord: 'C\u266f', config: 'x'.repeat(20000) });
    const frames = encodeBleMessage(text, 65535);
    expect(frames.every(frame => frame.length <= 20)).toBe(true);
    const decoder = new BleMessageDecoder();
    const messages = frames.map(frame => decoder.push(new DataView(frame.buffer))).filter(value => value !== null);
    expect(messages).toEqual([text]);
    expect(decoder.pending).toBe(false);
  });

  it('uses negotiated MTU payload size without changing the wire contract', () => {
    const text = 'x'.repeat(20000);
    const frames = encodeBleMessage(text, 5, 244);
    expect(frames).toHaveLength(Math.ceil(20000 / 238));
    expect(frames.every(frame => frame.length <= 244)).toBe(true);
    const decoder = new BleMessageDecoder();
    expect(frames.map(frame => decoder.push(new DataView(frame.buffer))).filter(value => value !== null)).toEqual([text]);
    expect(() => encodeBleMessage(text, 5, 513)).toThrow(/size/);
  });
  it('rejects invalid versions, flags, ordering, interleaving, UTF-8 and oversized messages', () => {
    const decoder = new BleMessageDecoder();
    const frames = encodeBleMessage('x'.repeat(50), 1);
    expect(() => decoder.push(new DataView(frames[1].buffer))).toThrow(/sequence/);
    decoder.push(new DataView(frames[0].buffer));
    expect(() => decoder.push(new DataView(frames[0].buffer))).toThrow(/start/);
    for (const frame of [new Uint8Array([2, 3, 0, 0, 0, 0]), new Uint8Array([1, 4, 0, 0, 0, 0])]) {
      expect(() => decoder.push(new DataView(frame.buffer))).toThrow(/header/);
    }
    expect(() => decoder.push(new DataView(new Uint8Array([1, 3, 1, 0, 0, 0, 255]).buffer))).toThrow();
    expect(() => encodeBleMessage('x'.repeat(BLE_MAX_MESSAGE_BYTES + 1), 0)).toThrow(/large/);
    expect(decoder.pending).toBe(false);
  });
});

it('matches Python sequence wrapping for a 1 MiB message at minimum MTU', () => {
  const text = 'x'.repeat(BLE_MAX_MESSAGE_BYTES);
  const frames = encodeBleMessage(text, 1);
  expect(frames.length).toBeGreaterThan(65536);
  expect(new DataView(frames[65536].buffer).getUint16(4, true)).toBe(0);
  const decoder = new BleMessageDecoder();
  let decoded: string | null = null;
  for (const frame of frames) decoded = decoder.push(new DataView(frame.buffer));
  expect(decoded).toBe(text);
});
describe('Web Bluetooth capability', () => {
  it('uses API capability and HTTPS, not user-agent sniffing', () => {
    expect(isWebBluetoothSupported()).toBe(true);
    vi.stubGlobal('isSecureContext', false);
    expect(isWebBluetoothSupported()).toBe(false);
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('navigator', { userAgent: 'Chrome' });
    expect(isWebBluetoothSupported()).toBe(false);
  });
});

describe('Bluetooth client', () => {
  it('remembers only a successful device and reuses its ID among identical names after a new client is created', async () => {
    const first = client();
    expect(localStorage.getItem(LAST_BLUETOOTH_DEVICE_KEY)).toBeNull();
    await first.connectBluetooth();
    expect(localStorage.getItem(LAST_BLUETOOTH_DEVICE_KEY)).toBe(device.id);
    first.disconnect();
    const stale = Object.assign(new EventTarget(), {
      id: 'stale-device', name: device.name,
      gatt: { ...device.gatt!, connect: vi.fn().mockRejectedValue(new Error('Unsupported device.')) },
    });
    const getDevices = vi.fn(async () => [stale, device]);
    vi.stubGlobal('navigator', { bluetooth: { requestDevice, getDevices } });
    const second = client();
    await second.connectBluetooth();
    expect(second.isConnected).toBe(true);
    expect(getDevices).toHaveBeenCalledOnce();
    expect(requestDevice).toHaveBeenCalledOnce();
    expect(stale.gatt.connect).not.toHaveBeenCalled();
    expect(console.info).toHaveBeenCalledWith('Bluetooth connected:', {
      name: device.name, browserDeviceId: device.id,
    });
  });

  it('lets the user explicitly choose another device without overwriting the successful ID on failure', async () => {
    localStorage.setItem(LAST_BLUETOOTH_DEVICE_KEY, 'known-good-device');
    const getDevices = vi.fn(async () => []);
    vi.stubGlobal('navigator', { bluetooth: { requestDevice, getDevices } });
    connect.mockRejectedValueOnce(new Error('Unsupported device.'));
    const connection = client();
    const errors = vi.fn();
    connection.on('error', errors);
    await connection.connectBluetooth(true, false);
    expect(requestDevice).toHaveBeenCalledOnce();
    expect(getDevices).not.toHaveBeenCalled();
    expect(localStorage.getItem(LAST_BLUETOOTH_DEVICE_KEY)).toBe('known-good-device');
    expect(errors.mock.calls[0][0]).toMatchObject({ deviceId: device.id, deviceName: device.name });
    expect(errors.mock.calls[0][0].message).toContain(`browser ID: ${device.id}`);
  });

  it('offers explicit selection when saved permission is revoked instead of opening a chooser without a user gesture', async () => {
    localStorage.setItem(LAST_BLUETOOTH_DEVICE_KEY, 'revoked-id');
    const getDevices = vi.fn(async () => []);
    vi.stubGlobal('navigator', { bluetooth: { requestDevice, getDevices } });
    const connection = client();
    const errors = vi.fn();
    connection.on('error', errors);
    await connection.connectBluetooth();
    expect(connection.isConnected).toBe(false);
    expect(requestDevice).not.toHaveBeenCalled();
    expect(errors.mock.calls[0][0].message).toContain('saved device permission is no longer available');
    await connection.connectBluetooth(true, false);
    expect(connection.isConnected).toBe(true);
    expect(requestDevice).toHaveBeenCalledOnce();
    expect(localStorage.getItem(LAST_BLUETOOTH_DEVICE_KEY)).toBe(device.id);
  });

  it('uses the chooser directly when getDevices is unavailable', async () => {
    localStorage.setItem(LAST_BLUETOOTH_DEVICE_KEY, 'previous-id');
    const connection = client();
    const pending = connection.connectBluetooth();
    expect(requestDevice).toHaveBeenCalledOnce();
    await pending;
    expect(connection.isConnected).toBe(true);
  });

  it('logs storage errors without preventing a successful connection', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('Storage blocked'); });
    const connection = client();
    await connection.connectBluetooth();
    expect(connection.isConnected).toBe(true);
    expect(warning).toHaveBeenCalledWith('Connected, but could not remember the Bluetooth device:', expect.any(Error));
  });

  it('subscribes before hello, uses existing commands and emits live/config/network events', async () => {
    const connection = client();
    const combined = vi.fn();
    const config = vi.fn();
    connection.onCombinedEvent(combined);
    connection.onConfig(config);
    await connection.connectBluetooth();
    expect(requestDevice).toHaveBeenCalledWith({ filters: [{ services: [BLE_SERVICE_UUID] }] });
    expect(tx.startNotifications).toHaveBeenCalledOnce();
    expect(rx.readValue).toHaveBeenCalledOnce();
    expect(rx.messages).toEqual([{ type: 'ble-hello' }]);
    expect(tx.startNotifications.mock.invocationCallOrder[0])
      .toBeLessThan(rx.writeValueWithResponse.mock.invocationCallOrder[0]);
    expect(connection.transport).toBe('bluetooth');
    expect(connection.bluetoothDeviceName).toBe('Sketchatone Pi');
    expect(connection.isConnected).toBe(true);
    const tablet = { type: 'tablet-data', x: 0.2, y: 0.3, pressure: 0.5, strum: { type: 'strum', notes: [] } };
    tx.notify(tablet);
    tx.notify({ type: 'config', data: { notes: [], throttleMs: 33, config: { large: 'x'.repeat(4000) } } });
    tx.notify({ type: 'network-settings', data: {
      supported: true, bluetoothSupported: true, revision: 'r1', settings: { bluetooth: { enabled: true } },
    } });
    expect(combined).toHaveBeenCalledWith(tablet);
    expect(config).toHaveBeenCalledWith(expect.objectContaining({ throttleMs: 33 }));
    expect(connection.networkSettings?.bluetoothSupported).toBe(true);
    connection.updateConfig('strummer.mode', 'slide');
    connection.requestNetworkStatus();
    await vi.waitFor(() => expect(rx.messages).toContainEqual({ type: 'get-network-status' }));
    expect(rx.messages).toContainEqual({ type: 'update-config', path: 'strummer.mode', value: 'slide' });
  });

  it('reports failed selection or unsupported browser without claiming connection', async () => {
    const connection = client();
    const errors = vi.fn();
    connection.on('error', errors);
    requestDevice.mockRejectedValueOnce(new Error('No device selected.'));
    await connection.connectBluetooth();
    expect(connection.isConnected).toBe(false);
    expect(errors).toHaveBeenCalledWith(expect.objectContaining({
      message: expect.stringContaining('choosing a device: No device selected.'),
    }));
    vi.stubGlobal('isSecureContext', false);
    await connection.connectBluetooth();
    expect(errors).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/HTTPS/) }));
  });

  it.each([
    ['selection', 'choosing a device'],
    ['gatt', 'connecting to the device'],
    ['service', 'discovering the Sketchatone service'],
    ['rx', 'discovering the command characteristic'],
    ['tx', 'discovering the notification characteristic'],
    ['capabilities', 'reading transport capabilities'],
    ['notifications', 'subscribing to live updates'],
    ['hello', 'sending the connection handshake'],
  ])('reports the exact %s failure without claiming hardware incompatibility', async (target, step) => {
    const original = new DOMException('Unsupported device.', 'NotSupportedError');
    switch (target) {
      case 'selection': requestDevice.mockRejectedValueOnce(original); break;
      case 'gatt': connect.mockRejectedValueOnce(original); break;
      case 'service': getPrimaryService.mockRejectedValueOnce(original); break;
      case 'rx': getCharacteristic.mockRejectedValueOnce(original); break;
      case 'tx':
        getCharacteristic.mockResolvedValueOnce(rx).mockRejectedValueOnce(original);
        break;
      case 'capabilities': rx.readValue.mockRejectedValueOnce(original); break;
      case 'notifications': tx.startNotifications.mockRejectedValueOnce(original); break;
      case 'hello': rx.writeValueWithResponse.mockRejectedValueOnce(original); break;
    }
    const connection = client();
    const errors = vi.fn();
    connection.on('error', errors);
    await connection.connectBluetooth();
    expect(connection.isConnected).toBe(false);
    const failure = errors.mock.calls[0][0];
    expect(failure).toBeInstanceOf(BluetoothConnectionError);
    expect(failure.step).toBe(step);
    expect(failure.cause).toBe(original);
    expect(failure.message).toContain(`Bluetooth failed while ${step}: Unsupported device.`);
    expect(failure.message).toMatch(/Retry|try again/);
    expect(console.error).toHaveBeenCalledWith(failure.message, original);
  });

  it('gives permission guidance without replacing the original platform error', async () => {
    const original = new DOMException('Access denied.', 'SecurityError');
    rx.readValue.mockRejectedValueOnce(original);
    const connection = client();
    const errors = vi.fn();
    connection.on('error', errors);
    await connection.connectBluetooth();
    expect(errors).toHaveBeenCalledWith(expect.objectContaining({
      message: expect.stringContaining('reading transport capabilities: Access denied.'),
      cause: original,
    }));
    expect(errors.mock.calls[0][0].message).toContain('Check browser Bluetooth permission');
  });

  it('identifies the step that timed out and allows a subsequent retry', async () => {
    vi.useFakeTimers();
    rx.readValue.mockImplementationOnce(() => new Promise<DataView>(() => {}));
    const connection = client();
    const errors = vi.fn();
    connection.on('error', errors);
    const pending = connection.connectBluetooth();
    await vi.advanceTimersByTimeAsync(15000);
    await pending;
    expect(errors).toHaveBeenCalledWith(expect.objectContaining({
      message: expect.stringContaining('reading transport capabilities: Bluetooth operation timed out.'),
    }));
    await connection.connectBluetooth();
    expect(connection.isConnected).toBe(true);
  });

  it('reconnects to the remembered device without opening another chooser', async () => {
    vi.useFakeTimers();
    const connection = client();
    await connection.connectBluetooth();
    disconnect();
    expect(connection.connectionState).toBe('disconnected');
    await vi.advanceTimersByTimeAsync(10);
    expect(connection.isConnected).toBe(true);
    expect(requestDevice).toHaveBeenCalledOnce();
    expect(connect).toHaveBeenCalledTimes(2);
    connection.disconnect();
    await vi.advanceTimersByTimeAsync(100);
    expect(connect).toHaveBeenCalledTimes(2);
  });

  it('does not connect after cancellation while the chooser is open', async () => {
    let choose!: (value: BleDevice) => void;
    requestDevice.mockImplementationOnce(() => new Promise<BleDevice>(resolve => { choose = resolve; }));
    const connection = client();
    const pending = connection.connectBluetooth();
    connection.disconnect();
    choose(device);
    await pending;
    expect(connect).not.toHaveBeenCalled();
    expect(connection.isConnected).toBe(false);
  });

  it('surfaces write failures and disconnects rather than silently losing commands', async () => {
    const connection = client();
    const errors = vi.fn();
    connection.on('error', errors);
    await connection.connectBluetooth();
    rx.writeValueWithResponse.mockRejectedValueOnce(new Error('Radio write failed.'));
    connection.saveConfig();
    await vi.waitFor(() => expect(connection.connectionState).toBe('disconnected'));
    expect(errors).toHaveBeenCalledWith(expect.objectContaining({ message: 'Radio write failed.' }));
  });

  it('surfaces server-reported BLE transfer failures instead of ignoring them', async () => {
    const connection = client();
    const errors = vi.fn();
    connection.on('error', errors);
    await connection.connectBluetooth();
    tx.notify({ type: 'ble-error', error: 'Incomplete BLE message timed out.' });
    expect(errors).toHaveBeenCalledWith(expect.objectContaining({ message: 'Incomplete BLE message timed out.' }));
    expect(connection.isConnected).toBe(false);
  });
  it('does not let a late BLE write failure disconnect a new WebSocket connection', async () => {
    class Socket {
      static OPEN = 1;
      static CONNECTING = 0;
      readyState = 0;
      onopen?: () => void;
      onclose?: () => void;
      onerror?: () => void;
      onmessage?: () => void;
      send() {}
      close() { this.readyState = 3; this.onclose?.(); }
      constructor() { sockets.push(this); }
    }
    const sockets: Socket[] = [];
    vi.stubGlobal('WebSocket', Socket);
    const connection = client();
    const errors = vi.fn();
    connection.on('error', errors);
    await connection.connectBluetooth();
    let fail!: (error: Error) => void;
    rx.writeValueWithResponse.mockImplementationOnce(() => new Promise<void>((_, reject) => { fail = reject; }));
    connection.saveConfig();
    await vi.waitFor(() => expect(fail).toBeDefined());
    connection.connect('ws://example:8081');
    sockets[0].readyState = Socket.OPEN;
    sockets[0].onopen?.();
    fail(new Error('Old Bluetooth write failed.'));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(connection.transport).toBe('websocket');
    expect(connection.isConnected).toBe(true);
    expect(errors).not.toHaveBeenCalled();
  });

  it('times out incomplete notifications and releases subscription listeners', async () => {
    vi.useFakeTimers();
    const errors = vi.fn();
    const messages = vi.fn();
    const closed = vi.fn();
    const transport = new BluetoothTransport(messages, closed, errors);
    await transport.connect(true);
    tx.value = new DataView(encodeBleMessage('x'.repeat(100), 10)[0].buffer);
    tx.dispatchEvent(new Event('characteristicvaluechanged'));
    await vi.advanceTimersByTimeAsync(10000);
    expect(errors).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/timed out/) }));
    expect(closed).toHaveBeenCalledOnce();
    tx.notify({ type: 'ignored' });
    expect(messages).not.toHaveBeenCalled();
    transport.disconnect();
  });

  it('does not time out an active fragmented transfer spanning over ten seconds', async () => {
    vi.useFakeTimers();
    const errors = vi.fn();
    const messages = vi.fn();
    const transport = new BluetoothTransport(messages, vi.fn(), errors);
    await transport.connect(true);
    const text = JSON.stringify({ type: 'config', data: 'x'.repeat(20) });
    const frames = encodeBleMessage(text, 10);
    for (const frame of frames) {
      tx.value = new DataView(frame.buffer);
      tx.dispatchEvent(new Event('characteristicvaluechanged'));
      await vi.advanceTimersByTimeAsync(4000);
    }
    expect(messages).toHaveBeenCalledWith(text);
    expect(errors).not.toHaveBeenCalled();
    transport.disconnect();
  });
});
