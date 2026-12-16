import { describe, expect, it, vi } from 'vitest';
import { StrummerWebSocketServer } from '../../src/cli/server.js';
import { TabletClient } from '../../src/tablet/tabletClient.js';

function server() {
  const state = {
    usbRescanInProgress: false, applyingConfig: false, tabletDiscoveryRunning: false,
    devMode: true, deviceConnected: false, devicePollTimer: null,
    keyboardButtonStates: new Map([['key:1', true]]),
    keyboardListener: { rescan: vi.fn(async (reset: () => void) => { reset(); return 'Keyboard restarted.'; }) },
    handleGetMidiDevices: vi.fn(async () => true),
    backend: { disconnect: vi.fn() }, midiInput: { disconnect: vi.fn() },
  };
  Object.setPrototypeOf(state, StrummerWebSocketServer.prototype);
  const call = (name: string, ...args: unknown[]) => Reflect.apply(
    Reflect.get(StrummerWebSocketServer.prototype, name), state, args,
  );
  const client = { readyState: 1, send: vi.fn() };
  const result = () => JSON.parse(client.send.mock.lastCall![0]).data;
  return { state, client, call, result };
}

describe('Node USB device rescan', () => {
  it('resets keyboard state, refreshes MIDI, and leaves MIDI connections unchanged', async () => {
    const { state, client, call, result } = server();
    await call('handleRescanUsbDevices', client, { requestId: 'scan-1' });
    expect(result()).toMatchObject({ requestId: 'scan-1', success: true });
    expect(result().message).toContain('connections unchanged');
    expect(state.keyboardButtonStates.size).toBe(0);
    expect(state.handleGetMidiDevices).toHaveBeenCalledWith(client);
    expect(state.backend.disconnect).not.toHaveBeenCalled();
    expect(state.midiInput.disconnect).not.toHaveBeenCalled();
    expect(state.usbRescanInProgress).toBe(false);
  });

  it('continues other scans and reports partial failure', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { state, client, call, result } = server();
    state.keyboardListener.rescan.mockRejectedValue(new Error('Permission denied'));
    await call('handleRescanUsbDevices', client, { requestId: 'scan-1' });
    expect(result().success).toBe(false);
    expect(result().message).toContain('Permission denied');
    expect(state.handleGetMidiDevices).toHaveBeenCalledOnce();
    expect(state.usbRescanInProgress).toBe(false);
    error.mockRestore();
  });

  it('reports MIDI list refresh failure', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { state, client, call, result } = server();
    state.handleGetMidiDevices.mockResolvedValue(false);
    await call('handleRescanUsbDevices', client, { requestId: 'scan-1' });
    expect(result().success).toBe(false);
    expect(result().message).toContain('refresh failed');
    error.mockRestore();
  });

  it.each(['usbRescanInProgress', 'applyingConfig'] as const)('rejects overlapping work: %s', async flag => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { state, client, call, result } = server();
    state[flag] = true;
    await call('handleRescanUsbDevices', client, { requestId: 'scan-1' });
    expect(result().success).toBe(false);
    expect(result().message).toContain('already in progress');
    expect(state.keyboardListener.rescan).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('does not start a second tablet discovery or enable polling', async () => {
    const { state, client, call, result } = server();
    state.devMode = false;
    state.tabletDiscoveryRunning = true;
    await call('handleRescanUsbDevices', client, { requestId: 'scan-1' });
    expect(result().message).toContain('discovery is already running');
    expect(state.devicePollTimer).toBeNull();
  });

  it('performs one tablet discovery when no reader is active', async () => {
    const discover = vi.spyOn(TabletClient, 'discover').mockResolvedValue(null);
    const { state, client, call, result } = server();
    state.devMode = false;
    await call('handleRescanUsbDevices', client, { requestId: 'scan-1' });
    expect(discover).toHaveBeenCalledOnce();
    expect(result().message).toContain('No tablet found');
    expect(state.tabletDiscoveryRunning).toBe(false);
    expect(state.devicePollTimer).toBeNull();
    discover.mockRestore();
  });
});
