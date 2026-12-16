export const BLE_SERVICE_UUID = '9f4c0001-6d8a-4f5c-9b2e-3a7d8c1e5f60';
export const BLE_RX_UUID = '9f4c0002-6d8a-4f5c-9b2e-3a7d8c1e5f60';
export const BLE_TX_UUID = '9f4c0003-6d8a-4f5c-9b2e-3a7d8c1e5f60';
export const BLE_MAX_MESSAGE_BYTES = 1024 * 1024;
const HEADER_BYTES = 6;
const FRAME_BYTES = 20;
const OPERATION_TIMEOUT_MS = 15000;
const MESSAGE_TIMEOUT_MS = 10000;
export const LAST_BLUETOOTH_DEVICE_KEY = 'sketchatone-last-bluetooth-device';

export interface BleCharacteristic extends EventTarget {
  value?: DataView;
  readValue(): Promise<DataView>;
  startNotifications(): Promise<BleCharacteristic>;
  writeValueWithResponse(value: Uint8Array): Promise<void>;
}

interface BleService {
  getCharacteristic(uuid: string): Promise<BleCharacteristic>;
}

interface BleServer {
  connected: boolean;
  connect(): Promise<BleServer>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<BleService>;
}

export interface BleDevice extends EventTarget {
  id: string;
  name?: string;
  gatt?: BleServer;
}

interface WebBluetooth {
  requestDevice(options: { filters: Array<{ services: string[] }> }): Promise<BleDevice>;
  getDevices?(): Promise<BleDevice[]>;
}

function deviceStorage() {
  return (globalThis as typeof globalThis & {
    localStorage?: { getItem(key: string): string | null; setItem(key: string, value: string): void };
  }).localStorage;
}

function savedDeviceId(): string | null {
  try {
    return deviceStorage()?.getItem(LAST_BLUETOOTH_DEVICE_KEY) ?? null;
  } catch (error) {
    console.warn('Could not read the last successful Bluetooth device:', error);
    return null;
  }
}

function webBluetooth(): WebBluetooth | undefined {
  return (globalThis as typeof globalThis & { navigator?: { bluetooth?: WebBluetooth } }).navigator?.bluetooth;
}

export function isWebBluetoothSupported(): boolean {
  return (globalThis as typeof globalThis & { isSecureContext?: boolean }).isSecureContext === true
    && typeof webBluetooth()?.requestDevice === 'function';
}

export function encodeBleMessage(message: string, messageId: number, frameBytes = FRAME_BYTES): Uint8Array[] {
  if (!Number.isInteger(frameBytes) || frameBytes < 20 || frameBytes > 512) {
    throw new Error('Invalid Bluetooth frame size.');
  }
  const bytes = new TextEncoder().encode(message);
  const payloadBytes = frameBytes - HEADER_BYTES;
  const count = Math.max(1, Math.ceil(bytes.length / payloadBytes));
  if (bytes.length > BLE_MAX_MESSAGE_BYTES) {
    throw new Error('Bluetooth message is too large.');
  }
  return Array.from({ length: count }, (_, sequence) => {
    const payload = bytes.subarray(sequence * payloadBytes, (sequence + 1) * payloadBytes);
    const frame = new Uint8Array(HEADER_BYTES + payload.length);
    const header = new DataView(frame.buffer);
    header.setUint8(0, 1);
    header.setUint8(1, (sequence === 0 ? 1 : 0) | (sequence === count - 1 ? 2 : 0));
    header.setUint16(2, messageId, true);
    header.setUint16(4, sequence & 65535, true);
    frame.set(payload, HEADER_BYTES);
    return frame;
  });
}

export class BleMessageDecoder {
  private chunks: Uint8Array[] = [];
  private size = 0;
  private id: number | null = null;
  private sequence = 0;

  reset(): void {
    this.chunks = [];
    this.size = 0;
    this.id = null;
    this.sequence = 0;
  }

  get pending(): boolean { return this.id !== null; }

  push(frame: DataView): string | null {
    try {
      if (frame.byteLength < HEADER_BYTES || frame.byteLength > 512 ||
          frame.getUint8(0) !== 1 || frame.getUint8(1) & ~3) {
        throw new Error('Invalid Bluetooth frame header.');
      }
      const flags = frame.getUint8(1);
      const id = frame.getUint16(2, true);
      const sequence = frame.getUint16(4, true);
      if (flags & 1) {
        if (this.pending || sequence !== 0) throw new Error('Unexpected Bluetooth message start.');
        this.id = id;
      }
      if (this.id !== id || sequence !== this.sequence) throw new Error('Bluetooth frame sequence mismatch.');
      this.sequence = (this.sequence + 1) & 65535;
      const payload = new Uint8Array(frame.buffer, frame.byteOffset + HEADER_BYTES, frame.byteLength - HEADER_BYTES);
      this.size += payload.length;
      if (this.size > BLE_MAX_MESSAGE_BYTES) throw new Error('Bluetooth message is too large.');
      this.chunks.push(payload.slice());
      if (!(flags & 2)) return null;
      const bytes = new Uint8Array(this.size);
      let offset = 0;
      for (const chunk of this.chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      const result = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      this.reset();
      return result;
    } catch (error) {
      this.reset();
      throw error;
    }
  }
}

async function withTimeout<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Bluetooth operation timed out.')), OPERATION_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

type BluetoothConnectionStep =
  | 'finding the last successful device'
  | 'choosing a device'
  | 'connecting to the device'
  | 'discovering the Sketchatone service'
  | 'discovering the command characteristic'
  | 'discovering the notification characteristic'
  | 'reading transport capabilities'
  | 'subscribing to live updates'
  | 'sending the connection handshake';

export class BluetoothConnectionError extends Error {
  readonly cause: unknown;

  constructor(readonly step: BluetoothConnectionStep, cause: unknown, readonly deviceId?: string, readonly deviceName?: string) {
    const detail = typeof cause === 'object' && cause !== null && 'message' in cause &&
      typeof cause.message === 'string' ? cause.message : String(cause);
    const permissionError = typeof cause === 'object' && cause !== null && 'name' in cause &&
      typeof cause.name === 'string' &&
      ['NotAllowedError', 'SecurityError', 'NotPermittedError'].includes(cause.name);
    const guidance = permissionError
      ? ' Check browser Bluetooth permission. Sketchatone does not require OS pairing.'
      : step === 'choosing a device'
        ? ' Select the Pi when it is advertising, or try again when ready.'
        : ' Retry the connection. If it keeps failing, check the Pi Bluetooth status and whether another device is connected.';
    const identity = deviceId ? ` Device: ${deviceName || 'Unnamed'} (browser ID: ${deviceId}).` : '';
    super(`Bluetooth failed while ${step}: ${detail}${identity}${guidance}`);
    this.name = 'BluetoothConnectionError';
    this.cause = cause;
  }
}

/** One BLE connection; the existing client still owns commands, events, and retry policy. */
export class BluetoothTransport {
  private device: BleDevice | null = null;
  private rx: BleCharacteristic | null = null;
  private tx: BleCharacteristic | null = null;
  private decoder = new BleMessageDecoder();
  private receiveTimer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;
  private messageId = 0;
  private frameBytes = FRAME_BYTES;
  private writeTail: Promise<void> = Promise.resolve();
  private queuedBytes = 0;
  private queuedMessages = 0;

  constructor(
    private onMessage: (message: string) => void,
    private onClose: () => void,
    private onError: (error: Error) => void,
  ) {}

  get name(): string { return this.device?.name ?? 'Sketchatone'; }

  async connect(selectDevice: boolean, preferSaved = true): Promise<boolean> {
    const generation = ++this.generation;
    const api = webBluetooth();
    if (!isWebBluetoothSupported() || !api) {
      throw new Error('Bluetooth requires a supported browser and a secure HTTPS page.');
    }
    let step: BluetoothConnectionStep = selectDevice ? 'choosing a device' : 'connecting to the device';
    let selectedDevice: BleDevice | null = null;
    try {
      const savedId = selectDevice && preferSaved && api.getDevices ? savedDeviceId() : null;
      if (savedId && api.getDevices) {
        step = 'finding the last successful device';
        const devices = await withTimeout(api.getDevices());
        if (generation !== this.generation) return false;
        selectedDevice = devices.find(device => device.id === savedId) ?? null;
        if (!selectedDevice) {
          throw new Error('The saved device permission is no longer available. Clear this site\'s saved data to select a Bluetooth device again.');
        }
      } else {
        // Keep a new chooser in the user's click; don't open it after an async lookup.
        selectedDevice = selectDevice
          ? await api.requestDevice({ filters: [{ services: [BLE_SERVICE_UUID] }] })
          : this.device;
      }
      if (generation !== this.generation) return false;
      const device = selectedDevice;
      step = 'connecting to the device';
      if (!device?.gatt) throw new Error('No Bluetooth device is available. Choose a device again.');
      this.device = device;
      device.addEventListener('gattserverdisconnected', this.handleDisconnect);
      const connection = device.gatt.connect();
      void connection.then(server => {
        if (generation !== this.generation) server.disconnect();
      }, () => { /* The awaited connection reports the error. */ });
      const server = await withTimeout(connection);
      if (generation !== this.generation) { server.disconnect(); return false; }
      step = 'discovering the Sketchatone service';
      const service = await withTimeout(server.getPrimaryService(BLE_SERVICE_UUID));
      if (generation !== this.generation) return false;
      step = 'discovering the command characteristic';
      const rx = await withTimeout(service.getCharacteristic(BLE_RX_UUID));
      if (generation !== this.generation) return false;
      step = 'discovering the notification characteristic';
      const tx = await withTimeout(service.getCharacteristic(BLE_TX_UUID));
      if (generation !== this.generation) return false;
      step = 'reading transport capabilities';
      const capabilities = await withTimeout(rx.readValue());
      if (generation !== this.generation) return false;
      if (capabilities.byteLength !== 2) throw new Error('Invalid Bluetooth transport capabilities.');
      const frameBytes = capabilities.getUint16(0, true);
      if (frameBytes < 20 || frameBytes > 512) throw new Error('Invalid Bluetooth frame size.');
      this.frameBytes = frameBytes;
      this.rx = rx;
      this.tx = tx;
      tx.addEventListener('characteristicvaluechanged', this.handleNotification);
      step = 'subscribing to live updates';
      await withTimeout(tx.startNotifications());
      if (generation !== this.generation) return false;
      step = 'sending the connection handshake';
      await this.send(JSON.stringify({ type: 'ble-hello' }));
      if (generation !== this.generation) return false;
      try {
        deviceStorage()?.setItem(LAST_BLUETOOTH_DEVICE_KEY, device.id);
      } catch (error) {
        console.warn('Connected, but could not remember the Bluetooth device:', error);
      }
      console.info('Bluetooth connected:', { name: device.name, browserDeviceId: device.id });
      return true;
    } catch (error) {
      const failure = new BluetoothConnectionError(step, error, selectedDevice?.id, selectedDevice?.name);
      if (generation === this.generation) {
        console.error(failure.message, error);
        this.disconnect();
      }
      throw failure;
    }
  }

  disconnect(): void {
    ++this.generation;
    this.device?.removeEventListener('gattserverdisconnected', this.handleDisconnect);
    this.tx?.removeEventListener('characteristicvaluechanged', this.handleNotification);
    this.rx = null;
    this.tx = null;
    this.device?.gatt?.disconnect();
    clearTimeout(this.receiveTimer ?? undefined);
    this.receiveTimer = null;
    this.decoder.reset();
    this.frameBytes = FRAME_BYTES;
    this.writeTail = Promise.resolve();
    this.queuedBytes = 0;
    this.queuedMessages = 0;
  }

  private handleDisconnect = () => {
    this.disconnect();
    this.onClose();
  };

  private handleNotification = () => {
    try {
      if (!this.tx?.value) throw new Error('Bluetooth notification has no data.');
      const message = this.decoder.push(this.tx.value);
      if (message !== null) {
        clearTimeout(this.receiveTimer ?? undefined);
        this.receiveTimer = null;
        this.onMessage(message);
      } else {
        clearTimeout(this.receiveTimer ?? undefined);
        this.receiveTimer = setTimeout(() => {
          this.receiveTimer = null;
          this.fail(new Error('Bluetooth message transfer timed out.'));
        }, MESSAGE_TIMEOUT_MS);
      }
    } catch (error) {
      this.fail(error instanceof Error ? error : new Error(String(error)));
    }
  };

  private fail(error: Error): void {
    this.disconnect();
    this.onError(error);
    this.onClose();
  }

  async send(message: string): Promise<void> {
    const rx = this.rx;
    if (!rx) return Promise.reject(new Error('Bluetooth is not connected.'));
    const frames = encodeBleMessage(message, this.messageId++ & 65535, this.frameBytes);
    const bytes = new TextEncoder().encode(message).length;
    if (this.queuedMessages >= 32 || this.queuedBytes + bytes > BLE_MAX_MESSAGE_BYTES) {
      return Promise.reject(new Error('Bluetooth command queue is full. Reconnect before retrying.'));
    }
    const generation = this.generation;
    this.queuedMessages++;
    this.queuedBytes += bytes;
    const result = this.writeTail.then(async () => {
      for (const frame of frames) {
        if (generation !== this.generation) throw new Error('Bluetooth disconnected during command transfer.');
        await withTimeout(rx.writeValueWithResponse(frame));
      }
    }).finally(() => {
      if (generation === this.generation) {
        this.queuedMessages--;
        this.queuedBytes -= bytes;
      }
    });
    // Keep failures in the chain: subsequent commands must not continue a broken transfer.
    this.writeTail = result;
    return result;
  }
}
