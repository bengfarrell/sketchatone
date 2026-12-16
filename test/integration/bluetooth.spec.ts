import { expect, test } from '@playwright/test';

test.use({ channel: 'chrome' });

test('Bluetooth connects, streams, controls, reconnects and switches transport on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => {
    const serviceUuid = '9f4c0001-6d8a-4f5c-9b2e-3a7d8c1e5f60';
    const rxUuid = '9f4c0002-6d8a-4f5c-9b2e-3a7d8c1e5f60';
    const messages: Array<{ type: string }> = [];
    Reflect.set(window, 'bleCommands', messages);
    Reflect.set(window, 'bleChoosers', 0);
    Reflect.set(window, 'bleFailReadOnce', true);
    let id = 0;
    const tx = Object.assign(new EventTarget(), {
      value: new DataView(new ArrayBuffer(0)),
      async startNotifications() { return tx; },
    });
    function notify(message: unknown) {
      const bytes = new TextEncoder().encode(JSON.stringify(message));
      const count = Math.ceil(bytes.length / 238);
      for (let sequence = 0; sequence < count; sequence++) {
        const payload = bytes.subarray(sequence * 238, (sequence + 1) * 238);
        const frame = new Uint8Array(6 + payload.length);
        const view = new DataView(frame.buffer);
        view.setUint8(0, 1);
        view.setUint8(1, (sequence === 0 ? 1 : 0) | (sequence === count - 1 ? 2 : 0));
        view.setUint16(2, id, true);
        view.setUint16(4, sequence, true);
        frame.set(payload, 6);
        tx.value = view;
        tx.dispatchEvent(new Event('characteristicvaluechanged'));
      }
      id++;
    }
    let pending: number[] = [];
    const rx = {
      async readValue() {
        if (Reflect.get(window, 'bleFailReadOnce')) {
          Reflect.set(window, 'bleFailReadOnce', false);
          throw new DOMException('Unsupported device.', 'NotSupportedError');
        }
        return new DataView(new Uint8Array([244, 0]).buffer);
      },
      async writeValueWithResponse(frame: Uint8Array) {
        pending.push(...frame.slice(6));
        if (!(frame[1] & 2)) return;
        const command = JSON.parse(new TextDecoder().decode(new Uint8Array(pending))) as { type: string };
        pending = [];
        messages.push(command);
        if (command.type !== 'ble-hello') return;
        notify({ type: 'config', data: { notes: [], throttleMs: 33, config: {}, currentConfigName: 'ble.json' } });
        notify({ type: 'status', status: 'connected', deviceConnected: true, timestamp: Date.now() });
        notify({
          type: 'tablet-data', x: 0.3, y: 0.4, pressure: 0.7, tiltX: 0, tiltY: 0, tiltXY: 0,
          primaryButtonPressed: false, secondaryButtonPressed: false, auxCodes: [], state: 'contact',
        });
      },
    };
    const device = Object.assign(new EventTarget(), {
      id: 'working-pi-browser-id',
      name: 'Sketchatone Pi',
      gatt: {
        connected: false,
        async connect() { device.gatt.connected = true; return device.gatt; },
        disconnect() {
          device.gatt.connected = false;
          device.dispatchEvent(new Event('gattserverdisconnected'));
        },
        async getPrimaryService(uuid: string) {
          if (uuid !== serviceUuid) throw new Error('Wrong service UUID');
          return { async getCharacteristic(uuid: string) { return uuid === rxUuid ? rx : tx; } };
        },
      },
    });
    Reflect.set(window, 'bleDevice', device);
    Object.defineProperty(navigator, 'bluetooth', {
      configurable: true,
      value: {
        async getDevices() {
          return [
            { ...device, id: 'stale-pi-browser-id', gatt: { ...device.gatt, async connect() {
              throw new DOMException('Unsupported device.', 'NotSupportedError');
            } } },
            device,
          ];
        },
        async requestDevice() {
          Reflect.set(window, 'bleChoosers', Number(Reflect.get(window, 'bleChoosers')) + 1);
          return device;
        },
      },
    });
    const OriginalWebSocket = window.WebSocket;
    window.WebSocket = class extends OriginalWebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        if (String(url).includes(':8081') || String(url).includes(':8082')) {
          throw new Error('Test Wi-Fi backend unavailable');
        }
        super(url, protocols);
      }
    };
  });
  await page.clock.install();
  await page.goto('/perform');
  const prompt = page.locator('.performance-disconnected');
  const bluetooth = prompt.getByRole('button', { name: 'Connect Bluetooth', exact: true });
  await expect(bluetooth).toBeVisible();
  await expect(bluetooth).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await bluetooth.click();
  await expect(prompt.locator('.connection-error')).toContainText(
    'Bluetooth failed while reading transport capabilities: Unsupported device.',
  );
  await expect(prompt.locator('.connection-error')).toContainText('Retry the connection.');
  await expect(prompt.locator('.connection-error')).toContainText('browser ID: working-pi-browser-id');
  await expect(bluetooth).toBeEnabled();
  await bluetooth.click();
  await expect(prompt).toHaveCount(0);
  await expect(page.locator('.performance-connection-label')).toHaveText('Backend connected (Bluetooth)');
  await expect.poll(() => page.locator('sketchatone-dashboard').evaluate(host => Reflect.get(host, 'packetCount'))).toBe(1);
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'bleCommands')))
    .toContainEqual({ type: 'get-midi-devices' });
  await page.evaluate(() => {
    const device = Reflect.get(window, 'bleDevice') as { gatt: { disconnect(): void } };
    device.gatt.disconnect();
  });
  await expect(prompt).toBeVisible();
  await page.clock.runFor(2500);
  await expect(prompt).toHaveCount(0);
  expect(await page.evaluate(() => Reflect.get(window, 'bleChoosers'))).toBe(2);
  await page.getByRole('button', { name: 'Disconnect backend', exact: true }).click();
  await expect(prompt).toBeVisible();
  await expect(bluetooth).toBeVisible();
  await expect(prompt.getByRole('button', { name: 'Connect', exact: true })).toBeEnabled();
  await page.clock.runFor(5000);
  await expect(prompt).toBeVisible();
  await page.reload();
  // The new page will try the saved device, so don't inject the first-run read failure again.
  await page.evaluate(() => Reflect.set(window, 'bleFailReadOnce', false));
  await expect(bluetooth).toBeVisible();
  await bluetooth.click();
  await expect(prompt).toHaveCount(0);
  expect(await page.evaluate(() => Reflect.get(window, 'bleChoosers'))).toBe(0);
  await page.getByRole('button', { name: 'Disconnect backend', exact: true }).click();
  await expect(prompt.getByRole('button', { name: 'Choose another Bluetooth device', exact: true })).toHaveCount(0);
  await bluetooth.click();
  await expect(prompt).toHaveCount(0);
  expect(await page.evaluate(() => Reflect.get(window, 'bleChoosers'))).toBe(0);
});
