import { expect, test, type Locator, type Page, type WebSocketRoute } from '@playwright/test';
import type { NetworkSettingsPanel } from '../../src/components/network-settings-panel/network-settings-panel.js';

async function pick(control: Locator, value: string) {
  await control.scrollIntoViewIfNeeded();
  await control.click();
  await control.locator(`sp-menu-item[value="${value}"]`).click();
  await expect.poll(() => control.evaluate((element: HTMLElement & { value: string }) => element.value)).toBe(value);
  await expect.poll(() => control.evaluate(element => {
    const overlay = element.shadowRoot?.querySelector<HTMLElement & { state: string }>('sp-overlay');
    return !overlay || overlay.state === 'closed';
  })).toBe(true);
}

test.use({ channel: 'chrome' });

for (const width of [320, 800, 1280]) {
  test(`disconnected body gates navigation and restores status at ${width}px`, async ({ page }) => {
    const url = 'ws://connection-test.invalid:9443';
    const sockets: WebSocketRoute[] = [];
    await page.routeWebSocket(url, socket => { sockets.push(socket); });
    await page.addInitScript(allowedUrl => {
      sessionStorage.setItem('startup-ws-attempts', '0');
      const OriginalWebSocket = window.WebSocket;
      window.WebSocket = class extends OriginalWebSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          if (String(url) !== allowedUrl) {
            const target = new URL(url);
            if (target.port === '8081' || target.port === '8082') {
              sessionStorage.setItem('startup-ws-attempts',
                String(Number(sessionStorage.getItem('startup-ws-attempts')) + 1));
            }
            throw new Error('Test backend unavailable');
          }
          super(url, protocols);
        }
      };
    }, url);
    await page.clock.install();
    await page.setViewportSize({ width, height: 568 });

    for (const path of ['/', '/system']) {
      await page.goto(`${path}?source=test#connect`);
      const prompt = page.locator('.performance-disconnected');
      const content = page.locator('.performance-connected-content');
      const footer = page.locator('.performance-footer');
      await expect(prompt).toBeVisible();
      await expect(prompt).toContainText('Not connected');
      await expect(prompt).toContainText('Connect to Sketchatone');
      await page.clock.runFor(15000);
      expect(await page.evaluate(() => sessionStorage.getItem('startup-ws-attempts'))).toBe('1');
      await expect(content).toBeHidden();
      await expect(footer).toBeInViewport();
      await expect(footer.locator('sp-textfield')).toHaveCount(0);
      await expect(footer.locator('.performance-connection-label')).toHaveText('Backend disconnected');
      const links = page.locator('.performance-nav a');
      await expect(links).toHaveCount(6);
      for (const link of await links.all()) {
        await expect(link).toHaveAttribute('aria-disabled', 'true');
        await expect(link).not.toHaveAttribute('href');
        expect(await link.evaluate(element => getComputedStyle(element).opacity)).toBe('0.4');
        await link.evaluate((element: HTMLElement) => element.click());
      }
      expect(new URL(page.url()).pathname).toBe(path);
      const menu = page.locator('.performance-menu-toggle');
      await expect(menu).toHaveAttribute('disabled', '');
      await expect(menu.locator('sp-menu-item[disabled]')).toHaveCount(6);
      if (width <= 800) await expect(menu.locator('sp-action-button')).toBeDisabled();
      await prompt.locator('sp-textfield input').fill(url);
      await expect(prompt.locator('sp-textfield')).toBeInViewport({ ratio: 1 });
      const button = prompt.getByRole('button', { name: 'Connect', exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (path === '/') await button.click();
      else await prompt.locator('sp-textfield input').press('Enter');
      await expect(prompt).toHaveCount(0);
      await expect(content).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${path === '/' ? '/perform' : '/system'}\\?source=test#connect$`));
      await expect(menu).not.toHaveAttribute('disabled');
      await expect(links.first()).toHaveAttribute('href', '/perform?source=test');
      await expect(footer.locator('.performance-connection-label')).toHaveText('Backend connected');
      sockets.at(-1)!.close();
      await expect(prompt).toBeVisible();
      await expect(prompt.locator('sp-textfield input')).toHaveValue(url);
      await expect(content).toBeHidden();
      await expect(menu).toHaveAttribute('disabled', '');
      await expect(footer.locator('.performance-connection-label')).toHaveText('Backend disconnected');
    }
  });
}

test('same-host startup connects automatically and retains reconnection after success', async ({ page }) => {
  const sockets: WebSocketRoute[] = [];
  await page.routeWebSocket(/ws:\/\/[^/]+:8081\/?$/, socket => { sockets.push(socket); });
  await page.clock.install();
  await page.goto('/?source=startup');
  await expect(page).toHaveURL(/\/perform\?source=startup$/);
  await expect(page.locator('.performance-disconnected')).toHaveCount(0);
  expect(sockets).toHaveLength(1);
  expect(sockets[0].url()).toBe('ws://localhost:8081/');
  sockets[0].close();
  await expect(page.locator('.performance-disconnected sp-textfield')).toBeVisible();
  await page.clock.runFor(2500);
  await expect(page.locator('.performance-disconnected')).toHaveCount(0);
  expect(sockets).toHaveLength(2);
  await expect(page).toHaveURL(/\/perform\?source=startup$/);
});

function sectionHeading(page: Page) {
  return page.locator('.performance-nav a[aria-current="page"]:visible, .performance-section-label:visible');
}

async function selectSection(page: Page, label: string) {
  const menu = page.locator('.performance-menu-toggle');
  if (await menu.isVisible()) {
    await menu.click();
    await menu.locator(`sp-menu-item[value="${label}"]`).click();
  } else {
    await page.locator('.performance-nav').getByRole('link', { name: label, exact: true }).click();
  }
}

function viewTab(navigation: Locator, label: string) {
  return navigation.locator('sp-tab').filter({ hasText: label });
}

async function selectView(navigation: Locator, label: string) {
  await navigation.getByRole('tab', { name: label, exact: true }).click();
}

async function selectChordMode(view: Locator, label: 'Harmonics' | 'Progressions') {
  await view.getByRole('tab', { name: label, exact: true }).click();
}

for (const width of [320, 390, 1280]) {
  test(`harmonic chord lists support editing, copying, ordering and shared Perform configuration at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    await page.goto('/chords?mock=1');
    await selectView(page.locator('.performance-chords-tabs'), 'Harmonics');
    const editor = page.locator('chord-mode-editor');
    await expect(editor.locator('li')).toHaveCount(9);
    await expect(editor.getByRole('button', { name: 'Delete harmonic chord list', exact: true })).toBeDisabled();
    expect(await editor.locator('.builder').evaluate((element: HTMLDetailsElement) => element.open)).toBe(false);
    await expect(editor.locator('li').first()).toBeInViewport();
    const firstChord = (await editor.locator('li').first().boundingBox())!;
    expect(firstChord.y + firstChord.height).toBeLessThanOrEqual((await page.locator('.performance-footer').boundingBox())!.y);
    await editor.getByRole('button', { name: 'New harmonic chord list', exact: true }).click();
    await editor.locator('#mode-name input').fill(`Mobile harmony ${width}`);
    await editor.locator('.builder > summary').click();
    await pick(editor.locator('#degree'), '3');
    await pick(editor.locator('#alteration'), '-1');
    await pick(editor.locator('#quality'), 'minor');
    await pick(editor.locator('#extension'), '7');
    await editor.locator('.builder details > summary').click();
    await editor.locator('#display input').fill('bIII');
    await pick(editor.locator('#spelling'), 'flat');
    await editor.getByRole('button', { name: 'Add chord', exact: true }).click();
    await editor.locator('#display input').fill('');
    await pick(editor.locator('#degree'), '7');
    await pick(editor.locator('#alteration'), '0');
    await pick(editor.locator('#quality'), 'half-diminished');
    await expect(editor.locator('#extension button#button')).toBeDisabled();
    await editor.getByRole('button', { name: 'Add chord', exact: true }).click();
    await editor.getByRole('button', { name: 'Move chord 2 up', exact: true }).click();
    await expect(editor.locator('li .entry-label strong').last()).toHaveText('bIII');
    await editor.getByRole('button', { name: 'Remove chord 1', exact: true }).click();
    await editor.locator('.builder > summary').click();
    await selectView(page.locator('.performance-chords-tabs'), 'Progressions');
    await selectView(page.locator('.performance-chords-tabs'), 'Harmonics');
    await expect(editor.locator('#mode-name input')).toHaveValue(`Mobile harmony ${width}`);
    await expect(editor.locator('li')).toHaveCount(1);
    await editor.getByRole('button', { name: 'Save harmonic chord list', exact: true }).click();
    await expect.poll(() => editor.locator('#saved-modes').evaluate((element: HTMLElement & { value: string }) => element.value))
      .toBe(`Mobile harmony ${width}`);
    await editor.locator('#mode-name input').fill(`Copy ${width}`);
    await editor.getByRole('button', { name: 'Save as harmonic chord list', exact: true }).click();
    await expect(editor.locator(`#saved-modes sp-menu-item[value="Mobile harmony ${width}"]`)).toHaveCount(1);
    await editor.getByRole('button', { name: 'Delete harmonic chord list', exact: true }).click();
    await editor.locator('sp-dialog-wrapper').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(editor.locator(`#saved-modes sp-menu-item[value="Copy ${width}"]`)).toHaveCount(0);
    await expect(editor.locator('sp-dialog-wrapper')).toBeHidden();
    await pick(editor.locator('#saved-modes'), `Mobile harmony ${width}`);
    await expect(editor.locator('li .entry-label strong')).toHaveText('bIII');
    for (const button of await editor.locator('sp-action-button:visible, sp-button:visible').all()) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }
    expect(await editor.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual((await editor.boundingBox())!.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await selectSection(page, 'Perform');
    await expect(page.locator('performance-chord-view').getByRole('button', { name: `Mobile harmony ${width}`, exact: true })).toBeVisible();
  });
}

test('navigation stays compact and touch-friendly across phone, tablet and desktop widths', async ({ page }) => {
  for (const width of [320, 390, 640, 768, 960, 1024, 1440]) {
    await page.setViewportSize({ width, height: 568 });
    for (const [route, label, navigationClass] of [
      ['perform', 'Perform', null],
      ['strum-settings', 'Strum', 'performance-settings-tabs'],
      ['system', 'System', 'performance-system-tabs'],
      ['actions', 'Controls', 'performance-actions-tabs'],
      ['chords', 'Chords', 'performance-chords-tabs'],
    ] as const) {
      await page.goto(`/${route}?mock=1`);
      await expect(sectionHeading(page)).toHaveText(label);
      const header = page.locator('.performance-header');
      expect((await header.boundingBox())!.height).toBeLessThanOrEqual(72);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const menu = page.locator('.performance-menu-toggle');
      if (width <= 800) {
        await expect(menu).toBeVisible();
        await expect(menu.locator('.performance-section-label')).toBeInViewport();
        expect((await menu.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      } else {
        await expect(menu).toBeHidden();
        const links = page.locator('.performance-nav a');
        await expect(links).toHaveCount(6);
        for (const link of await links.all()) {
          await expect(link).toBeInViewport();
          expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(48);
        }
      }
      if (navigationClass) {
        const navigation = page.locator(`.${navigationClass}`);
        const visible = navigation.locator('.view-tabs');
        await expect(visible).toBeVisible();
        await expect(navigation.locator('.view-picker')).toHaveCount(0);
        expect((await navigation.boundingBox())!.height).toBeLessThanOrEqual(60);
        expect((await visible.boundingBox())!.height).toBeGreaterThanOrEqual(48);
        await expect(navigation.getByRole('button')).toHaveCount(0);
        const navigationBox = (await navigation.boundingBox())!;
        const tabsBox = (await visible.boundingBox())!;
        const padding = await navigation.evaluate(element => {
          const style = getComputedStyle(element);
          return { left: parseFloat(style.paddingLeft), right: parseFloat(style.paddingRight) };
        });
        expect(tabsBox.x).toBeCloseTo(navigationBox.x + padding.left);
        expect(tabsBox.width).toBeCloseTo(navigationBox.width - padding.left - padding.right);
        if (width <= 800) {
          const bar = (await (route === 'system'
            ? page.locator('.system-device-actions') : navigation).boundingBox())!;
          const headerBox = (await header.boundingBox())!;
          expect(bar.x).toBeCloseTo(0);
          expect(bar.width).toBeCloseTo(width);
          expect(bar.y).toBeCloseTo(headerBox.y + headerBox.height);
        }
        let previousRight = -Infinity;
        for (const tab of await navigation.locator('sp-tab').all()) {
          if (route !== 'strum-settings' || width >= 390) await expect(tab).toBeInViewport({ ratio: 1 });
          const box = (await tab.boundingBox())!;
          expect(box.height).toBeGreaterThanOrEqual(48);
          expect(box.width).toBeGreaterThanOrEqual(48);
          expect(box.x - previousRight).toBeGreaterThanOrEqual(24);
          previousRight = box.x + box.width;
        }
        await expect(navigation.locator('sp-tab[selected]')).toBeInViewport();
      } else {
        const view = page.locator('performance-chord-view');
        await expect(view.locator('.cell')).toHaveCount(9);
        const navigation = view.locator('.mode-tabs');
        await expect(navigation).toBeVisible();
        await expect(view.locator('.mode-picker')).toHaveCount(0);
        expect((await navigation.boundingBox())!.height).toBeGreaterThanOrEqual(48);
        if (width <= 640) {
          await expect(view.locator('.layout-select')).toBeVisible();
          const bar = (await view.locator('.toolbar').boundingBox())!;
          const headerBox = (await header.boundingBox())!;
          expect(bar.x).toBeCloseTo(0);
          expect(bar.width).toBeCloseTo(width);
          expect(bar.y).toBeCloseTo(headerBox.y + headerBox.height);
          for (const tab of await navigation.locator('sp-tab').all()) {
            await expect(tab).toBeInViewport();
            expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(48);
          }
        }
      }
    }
  }
});

test('arrow-free mobile tabs retain keyboard scrolling and selected views when resized', async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/strum-settings?mock=1');
    const navigation = page.locator('.performance-settings-tabs');
    const tabs = navigation.locator('.view-tabs');
    await expect(navigation.getByRole('button')).toHaveCount(0);
    const overflowWidth = await tabs.evaluate(element => {
      const list = element.shadowRoot!.querySelector('#list')!;
      return list.scrollWidth - list.clientWidth;
    });
    if (width === 320) expect(overflowWidth).toBeGreaterThan(0);
    else expect(overflowWidth).toBe(0);
    const first = navigation.getByRole('tab', { name: 'Velocity', exact: true });
    await first.click();
    for (let index = 1; index < 4; index++) {
      await page.keyboard.press('ArrowRight');
      await expect(navigation.getByRole('tab').nth(index)).toBeInViewport({ ratio: 1 });
    }
    const last = navigation.getByRole('tab', { name: 'Settings', exact: true });
    await expect(last).toBeFocused();
    await expect(last).toBeInViewport({ ratio: 1 });
    const scrollLeft = await tabs.evaluate(element => element.shadowRoot!.querySelector('#list')!.scrollLeft);
    if (width === 320) expect(scrollLeft).toBeGreaterThan(0);
    else expect(scrollLeft).toBe(0);
    await expect(first).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(last).toHaveAttribute('aria-selected', 'true');
    const note = page.locator('.performance-settings-content [aria-label="MIDI Note"] input');
    await note.fill('42');
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(last).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width, height: 844 });
    await expect(last).toBeInViewport({ ratio: 1 });
    await expect(note).toHaveValue('42');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
  }
});

test('mobile curve settings avoid horizontal scrolling and fit ordinary phone heights', async ({ page }) => {
  for (const [width, height] of [[320, 568], [360, 800], [390, 844], [640, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/strum-settings?mock=1');
    const navigation = page.locator('.performance-settings-tabs');
    const panel = page.locator('.performance-settings-content');
    for (const label of ['Velocity', 'Duration', 'Pitch Bend']) {
      await selectView(navigation, label);
      const curve = panel.locator('curve-visualizer');
      await expect(curve.getByRole('textbox', { name: 'Multiplier', exact: true })).toBeVisible();
      await expect(curve.locator('.controls-grid')).toHaveCSS('column-gap', '24px');
      await curve.locator('sp-picker').first().focus();
      await expect.poll(() => panel.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
      if (height >= 800) {
        await expect.poll(() => panel.evaluate(element => element.scrollHeight - element.clientHeight)).toBe(0);
        await expect(curve.getByRole('textbox', { name: 'Multiplier', exact: true })).toBeInViewport({ ratio: 1 });
      }
      expect((await curve.locator('.curve-svg').boundingBox())!.height).toBeGreaterThanOrEqual(120);
      for (const control of await curve.locator('sp-picker, sp-number-field').all()) {
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      }
    }
  }
});

for (const width of [320, 390, 1280]) {
  test(`diagrams use fine non-scaling strokes and theme-aware feedback at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await page.goto('/strum-settings?mock=1');
      const navigation = page.locator('.performance-settings-tabs');
      for (const [label, curveLabel] of [
        ['Velocity', 'Note Velocity'],
        ['Duration', 'Note Duration'],
        ['Pitch Bend', 'Pitch Bend'],
      ]) {
        await selectView(navigation, label);
        const curve = page.locator('curve-visualizer');
        await expect(curve.getByRole('img', { name: `${curveLabel} response curve`, exact: true })).toBeVisible();
        await expect(curve.locator('.curve-line')).toHaveCSS('vector-effect', 'non-scaling-stroke');
        await expect(curve.locator('.curve-line')).toHaveCSS('stroke-width', '1.75px');
        for (const axis of await curve.locator('.axis').all()) await expect(axis).toHaveCSS('stroke-width', '1px');
        await pick(curve.locator('#field-1'), 'yaxis');
        await expect(curve.locator('.curve-position')).toBeVisible();
        await expect(curve.locator('.live-guide')).toHaveCSS('stroke-width', '1px');
        const diagram = (await curve.locator('.curve-svg').boundingBox())!;
        expect(diagram.height).toBeLessThanOrEqual(200);
        expect(await curve.locator('.curve-line').evaluate(element => {
          const points = element.getAttribute('points')!;
          return !points.includes('NaN') && !points.includes('Infinity');
        })).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
      await page.goto('/system?mock=1');
      await selectView(page.locator('.performance-system-tabs'), 'Diagnostics');
      const pad = page.locator('strum-visualizer');
      await expect(pad).toHaveAttribute('spectrum', '');
      await expect(pad.getByRole('img', { name: 'Tablet position and strum strings', exact: true })).toBeVisible();
      await expect(pad.locator('.tablet-body')).toHaveCSS('stroke-width', '1px');
      await expect(pad.locator('.tablet-body')).toHaveCSS('vector-effect', 'non-scaling-stroke');
      for (const line of await pad.locator('.string-line').all()) {
        expect(await line.evaluate(element => parseFloat(getComputedStyle(element).strokeWidth))).toBeLessThanOrEqual(1.75);
      }
      await selectView(page.locator('.performance-diagnostics-tabs'), 'Stylus');
      const stylus = page.locator('tablet-visualizer');
      await expect(stylus.getByRole('img', { name: 'Stylus tilt and pressure', exact: true })).toBeVisible();
      await expect(stylus.locator('.tilt-axis')).toHaveCount(2);
      for (const ring of await stylus.locator('.pressure-ring').all()) {
        await expect(ring).toHaveCSS('vector-effect', 'non-scaling-stroke');
        expect(await ring.evaluate(element => parseFloat(getComputedStyle(element).strokeWidth))).toBeLessThanOrEqual(1.25);
      }
      expect((await stylus.locator('svg').boundingBox())!.height).toBeLessThanOrEqual(240);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(page.locator('.performance-footer')).toBeInViewport();
    }
  });
}

test('mobile Settings pairs strum and release fields without horizontal scrolling', async ({ page }) => {
  for (const [width, height] of [[320, 568], [360, 800], [390, 844], [640, 844]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/strum-settings?mock=1');
    await selectView(page.locator('.performance-settings-tabs'), 'Settings');
    const panel = page.locator('.performance-settings-content');
    const form = panel.locator('.strumming-settings');
    const rows = form.locator('.mode-settings .setting-row');
    const shared = form.getByRole('group', { name: 'Mode and common settings', exact: true });
    await expect(form.getByRole('textbox', { name: 'Lower Note Spread', exact: true })).toBeVisible();
    await form.locator('sp-picker').focus();
    await expect.poll(() => panel.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
    for (let index = 0; index < 4; index += 2) {
      const left = (await rows.nth(index).boundingBox())!;
      const right = (await rows.nth(index + 1).boundingBox())!;
      expect(Math.abs(left.y - right.y)).toBeLessThanOrEqual(1);
      expect(right.x - (left.x + left.width)).toBeGreaterThanOrEqual(24);
    }
    await expect(shared.getByRole('heading')).toHaveCount(0);
    await expect(shared.locator('sp-picker[aria-label="Mode"]')).toBeVisible();
    await expect(shared.getByRole('textbox', { name: 'MIDI Channel', exact: true })).toBeVisible();
    const sharedRows = shared.locator('.setting-row');
    const midiBox = (await sharedRows.nth(0).boundingBox())!;
    const reverseBox = (await sharedRows.nth(1).boundingBox())!;
    expect(Math.abs(midiBox.y - reverseBox.y)).toBeLessThanOrEqual(1);
    expect(reverseBox.x - (midiBox.x + midiBox.width)).toBeGreaterThanOrEqual(24);
    const modePickerBox = (await sharedRows.nth(2).boundingBox())!;
    expect(modePickerBox.y).toBeGreaterThanOrEqual(midiBox.y + midiBox.height);
    expect(modePickerBox.y).toBeGreaterThanOrEqual(reverseBox.y + reverseBox.height);
    const modeBox = (await form.locator('.mode-settings').boundingBox())!;
    const divider = form.getByRole('separator');
    const dividerBox = (await divider.boundingBox())!;
    const sharedBox = (await shared.boundingBox())!;
    expect(dividerBox.y - (sharedBox.y + sharedBox.height)).toBeGreaterThanOrEqual(12);
    expect(modeBox.y - (dividerBox.y + dividerBox.height)).toBeGreaterThanOrEqual(12);
    expect(await divider.evaluate(element => parseFloat(getComputedStyle(element).borderTopWidth))).toBeGreaterThanOrEqual(1);
    const reverse = form.getByRole('switch', { name: 'Reverse Direction', exact: true });
    await reverse.scrollIntoViewIfNeeded();
    await expect(reverse).toBeInViewport({ ratio: 1 });
    const spread = form.getByRole('textbox', { name: 'Lower Note Spread', exact: true });
    await spread.scrollIntoViewIfNeeded();
    await expect(spread).toBeInViewport({ ratio: 1 });
    for (const control of await form.locator('sp-picker, sp-number-field, sp-switch').all()) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }
    await pick(form.locator('sp-picker[aria-label="Mode"]'), 'slide');
    await expect(form.getByRole('textbox', { name: 'Max Bend (semitones)', exact: true })).toBeVisible();
    await expect(form.getByRole('textbox', { name: 'Pressure Buffer Size', exact: true })).toHaveCount(0);
    await expect(shared.getByRole('textbox', { name: 'MIDI Channel', exact: true })).toBeVisible();
    await expect(shared.getByRole('switch', { name: 'Reverse Direction', exact: true })).toBeVisible();
    await pick(form.locator('sp-picker[aria-label="Pressure Modulation"]'), 'cc');
    await expect(form.getByRole('textbox', { name: 'CC Number', exact: true })).toBeVisible();
    await expect.poll(() => panel.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
    const release = panel.locator('.performance-strum-release');
    await expect(release.getByRole('heading', { name: 'Strum Release', exact: true })).toBeVisible();
    const note = release.getByRole('textbox', { name: 'MIDI Note', exact: true });
    await note.scrollIntoViewIfNeeded();
    await expect(note).toBeInViewport({ ratio: 1 });
    await expect(release.locator('.settings-form')).toHaveCSS('column-gap', '24px');
    const releaseRows = release.locator('.setting-row');
    for (let index = 0; index < 4; index += 2) {
      const left = (await releaseRows.nth(index).boundingBox())!;
      const right = (await releaseRows.nth(index + 1).boundingBox())!;
      expect(left.y).toBe(right.y);
      expect(right.x - left.x - left.width).toBeGreaterThanOrEqual(24);
    }
    await expect.poll(() => panel.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
    await expect(page.locator('.performance-settings-tabs')).toBeInViewport();
    await expect(page.locator('.performance-footer')).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }
});

test('tabs support keyboard activation and retain mobile selections and drafts when resizing', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/actions?mock=1');
  const navigation = page.locator('.performance-actions-tabs');
  await selectView(navigation, 'Groups');
  await page.locator('.performance-actions-editor-toolbar').getByRole('button', { name: 'Add Group', exact: true }).click();
  const name = page.getByRole('textbox', { name: 'Group Name', exact: true });
  await name.fill('Retained navigation draft');
  await page.setViewportSize({ width: 1440, height: 900 });
  const groups = navigation.getByRole('tab', { name: 'Groups', exact: true });
  await expect(groups).toHaveAttribute('aria-selected', 'true');
  await groups.focus();
  await page.keyboard.press('ArrowRight');
  const buttons = navigation.getByRole('tab', { name: 'Device Buttons', exact: true });
  await expect(buttons).toBeFocused();
  await expect(groups).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(buttons).toHaveAttribute('aria-selected', 'true');
  const panelId = await buttons.getAttribute('aria-controls');
  await expect(page.locator(`#${panelId}`)).toHaveRole('tabpanel');
  await expect(page.locator(`#${panelId}`)).toBeVisible();
  await selectView(navigation, 'Groups');
  await expect(name).toHaveValue('Retained navigation draft');
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(navigation.locator('.view-tabs')).toBeVisible();
  await expect(groups).toHaveAttribute('aria-selected', 'true');
  await expect(groups).toBeInViewport();
  await expect(name).toHaveValue('Retained navigation draft');
});

test('new route editors render Spectrum controls instead of legacy or native controls', async ({ page }) => {
  for (const path of ['/perform', '/strum-settings', '/system', '/actions', '/chords']) {
    await page.goto(`${path}?mock=1`);
    await expect(page.locator('.performance-header')).toBeVisible();
    const legacy = () => page.locator('sketchatone-dashboard').evaluate(host => {
      const found: string[] = [];
      const walk = (root: ShadowRoot) => {
        for (const element of root.querySelectorAll('*')) {
          if (['input', 'select', 'textarea', 'button', 'sketch-button', 'sketch-switch', 'sketch-dialog', 'sketch-icon'].includes(element.localName)) {
            found.push(element.localName);
          }
          if (element.shadowRoot && !element.localName.startsWith('sp-')) walk(element.shadowRoot);
        }
      };
      walk(host.shadowRoot!);
      return found;
    });
    if (path === '/actions') {
      await page.locator('.performance-actions-editor-toolbar').getByRole('button', { name: 'Add Action', exact: true }).click();
      await expect(page.locator('#actions-config sp-picker')).not.toHaveCount(0);
      await expect(page.locator('#actions-config .form-body')).toHaveCSS('column-gap', '24px');
    }
    await expect.poll(legacy).toEqual([]);
  }
});

test('System USB rescan works across tabs without overflowing mobile layouts', async ({ page }) => {
  for (const width of [320, 390, 800, 1280]) {
    await page.setViewportSize({ width, height: 568 });
    await page.goto('/system?mock=1');
    for (const tab of ['MIDI', 'Networking', 'Diagnostics']) {
      await selectView(page.locator('.performance-system-tabs'), tab);
      const button = page.getByRole('button', { name: 'Rescan USB Devices', exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      if (width >= 800) {
        const diagnostics = await page.getByRole('tab', { name: 'Diagnostics', exact: true }).boundingBox();
        const rescan = await button.boundingBox();
        expect(rescan!.x).toBeGreaterThanOrEqual(diagnostics!.x + diagnostics!.width);
        expect(Math.abs(rescan!.y + rescan!.height / 2 - diagnostics!.y - diagnostics!.height / 2))
          .toBeLessThanOrEqual(2);
      }
      await button.click();
      await expect(page.locator('.usb-rescan-status')).toContainText('no USB hardware was scanned');
      await expect(button).toBeEnabled();
      await expect(page.locator('.performance-footer')).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});

test('Spectrum networking confirmation keeps edits local until Apply is confirmed', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/system?mock=1');
  await selectView(page.locator('.performance-system-tabs'), 'Networking');
  const panel = page.locator('network-settings-panel');
  await expect(panel.locator('.status')).toHaveCSS('column-gap', '24px');
  await panel.evaluate((element: NetworkSettingsPanel) => {
    const client = element.client!;
    const apply = client.applyNetworkSettings.bind(client);
    element.dataset.applies = '0';
    client.applyNetworkSettings = (...args: Parameters<typeof apply>) => {
      element.dataset.applies = String(Number(element.dataset.applies) + 1);
      element.dataset.payload = JSON.stringify(args[0]);
      apply(...args);
    };
  });
  const ssid = panel.getByRole('textbox', { name: 'Hotspot SSID', exact: true });
  const apply = panel.getByRole('button', { name: 'Apply network settings', exact: true });
  await ssid.fill('');
  await expect(apply).toBeDisabled();
  await expect(panel.locator('sp-help-text.validation')).toContainText('Hotspot SSID must be 1-32 bytes');
  await ssid.fill('Spectrum hotspot');
  await apply.click();
  const dialog = panel.locator('sp-dialog-wrapper');
  await expect(dialog).toBeVisible();
  await expect(panel).toHaveAttribute('data-applies', '0');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(apply).toBeFocused();
  await expect(panel).toHaveAttribute('data-applies', '0');
  await apply.click();
  await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(panel).toHaveAttribute('data-applies', '1');
  const payload = JSON.parse((await panel.getAttribute('data-payload'))!);
  expect(payload.wifi.hotspot.ssid).toBe('Spectrum hotspot');
  expect(payload.wifi.hotspot).not.toHaveProperty('password');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('Groups uses compact checkboxes and preserves selection order, edits and drafts', async ({ page }) => {
  test.setTimeout(60_000);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/actions?mock=1');
    const navigation = page.locator('.performance-actions-tabs');
    await selectView(navigation, 'Groups');
    const groups = page.locator('#groups-config');
    const name = `Group ${'long-name-'.repeat(6)}${width}`;
    await page.getByRole('button', { name: 'Add Group', exact: true }).click();
    await groups.getByRole('textbox', { name: 'Group Name', exact: true }).fill(name);
    await groups.getByRole('checkbox', { name: 'Key 3', exact: true }).check();
    await groups.getByRole('checkbox', { name: 'Key 1', exact: true }).check();
    await expect(groups.locator('.group-member-label')).toHaveText(['Key 3', 'Key 1']);
    await selectView(navigation, 'Actions');
    await selectView(navigation, 'Groups');
    await expect(groups.getByRole('textbox', { name: 'Group Name', exact: true })).toHaveValue(name);
    const third = groups.getByRole('checkbox', { name: 'Key 3', exact: true });
    await third.focus();
    await page.keyboard.press('Space');
    await expect(third).not.toBeChecked();
    await third.check();
    await expect(groups.locator('.group-member-label')).toHaveText(['Key 1', 'Key 3']);
    await expect(groups.getByRole('button', { name: 'Move Key 1 up', exact: true })).toBeDisabled();
    await expect(groups.getByRole('button', { name: 'Move Key 3 down', exact: true })).toBeDisabled();
    await groups.getByRole('button', { name: 'Move Key 3 up', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(groups.locator('.group-member-label')).toHaveText(['Key 3', 'Key 1']);
    await groups.getByRole('button', { name: 'Move Key 3 down', exact: true }).click();
    await expect(groups.locator('.group-member-label')).toHaveText(['Key 1', 'Key 3']);
    await expect(groups.locator('.group-input-options')).toHaveCSS('column-gap', '24px');
    for (const checkbox of await groups.locator('sp-checkbox').all()) {
      expect((await checkbox.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }
    await groups.getByRole('button', { name: 'Save', exact: true }).scrollIntoViewIfNeeded();
    await expect(groups.getByRole('button', { name: 'Save', exact: true })).toBeInViewport({ ratio: 1 });
    await groups.getByRole('button', { name: 'Save', exact: true }).click();
    const summary = groups.locator('.group-summary').filter({ hasText: name });
    await expect(summary.locator('.group-member-label')).toHaveText(['Key 1', 'Key 3']);
    await expect(summary.locator('.group-summary-heading .group-help')).toHaveText('2 inputs');
    await summary.getByRole('button', { name: `Edit ${name}`, exact: true }).click();
    await groups.getByRole('button', { name: 'Move Key 3 up', exact: true }).click();
    await expect(groups.locator('.group-member-label')).toHaveText(['Key 3', 'Key 1']);
    await groups.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(summary.locator('.group-member-label')).toHaveText(['Key 3', 'Key 1']);
    await summary.getByRole('button', { name: `Edit ${name}`, exact: true }).click();
    await groups.getByRole('button', { name: 'Move Key 3 down', exact: true }).click();
    await groups.getByRole('checkbox', { name: 'Key 1', exact: true }).uncheck();
    await groups.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(summary.locator('.group-member-label')).toHaveText(['Key 3', 'Key 1']);
    expect(await groups.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
    expect(await page.locator('.performance-actions-content').evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
    await expect(navigation).toBeInViewport();
    await expect(page.locator('.performance-footer')).toBeInViewport();
  }
});

test('Groups supports drag and drop alongside arrows and saved drafts', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/actions?mock=1');
    await selectView(page.locator('.performance-actions-tabs'), 'Groups');
    const groups = page.locator('#groups-config');
    await page.getByRole('button', { name: 'Add Group', exact: true }).click();
    await groups.getByRole('textbox', { name: 'Group Name', exact: true }).fill('Drag group');
    for (const key of [1, 2, 3]) await groups.getByRole('checkbox', { name: `Key ${key}`, exact: true }).check();
    const row = (key: number) => groups.locator('.group-member').filter({
      has: page.locator('.group-member-label', { hasText: `Key ${key}` }),
    });
    await groups.getByTitle('Drag Key 1 to reorder', { exact: true }).dragTo(row(3),
      { targetPosition: { x: 20, y: 55 } });
    await expect(groups.locator('.group-member-label')).toHaveText(['Key 2', 'Key 3', 'Key 1']);
    await groups.getByTitle('Drag Key 1 to reorder', { exact: true }).dragTo(row(2),
      { targetPosition: { x: 20, y: 4 } });
    await expect(groups.locator('.group-member-label')).toHaveText(['Key 1', 'Key 2', 'Key 3']);
    await groups.getByTitle('Drag Key 3 to reorder', { exact: true }).dragTo(row(1),
      { targetPosition: { x: 20, y: 4 } });
    await expect(groups.locator('.group-member-label')).toHaveText(['Key 3', 'Key 1', 'Key 2']);
    await groups.getByRole('button', { name: 'Move Key 3 down', exact: true }).click();
    await expect(groups.locator('.group-member-label')).toHaveText(['Key 1', 'Key 3', 'Key 2']);
    await groups.getByRole('button', { name: 'Save', exact: true }).click();
    const summary = groups.locator('.group-summary').filter({ hasText: 'Drag group' });
    await expect(summary.locator('.group-member-label')).toHaveText(['Key 1', 'Key 3', 'Key 2']);
    await expect(summary.locator('[draggable="true"]')).toHaveCount(0);
    await summary.getByRole('button', { name: 'Edit Drag group', exact: true }).click();
    await groups.getByTitle('Drag Key 2 to reorder', { exact: true }).dragTo(row(1),
      { targetPosition: { x: 20, y: 4 } });
    await expect(groups.locator('.group-member-label')).toHaveText(['Key 2', 'Key 1', 'Key 3']);
    await groups.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(summary.locator('.group-member-label')).toHaveText(['Key 1', 'Key 3', 'Key 2']);
    expect(await groups.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
  }
});

test('Actions stays mobile-friendly while editing button, group and startup mappings', async ({ page }) => {
  test.setTimeout(120_000);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/actions?mock=1');
    const editor = page.locator('#actions-config');
    const content = page.locator('.performance-actions-content');
    const name = `Scale ${'long-name-'.repeat(6)}${width}`;
    const save = () => editor.getByRole('button', { name: 'Save', exact: true }).click();
    const fits = async () => {
      expect(await content.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
      expect(await editor.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
      await expect(editor.locator('.form-body')).toHaveCSS('column-gap', '24px');
      for (const control of await editor.locator(
        '.form-field > sp-picker, .form-field > sp-textfield, .form-field > sp-number-field, .form-actions > sp-button',
      ).all()) {
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      }
    };
    await expect(editor.locator('.action-summary')).toHaveCount(4);
    await page.getByRole('button', { name: 'Add Action', exact: true }).click();
    expect((await editor.boundingBox())!.height).toBeLessThanOrEqual(460);
    await expect(editor.getByRole('button', { name: 'Save', exact: true })).toBeInViewport({ ratio: 1 });
    await pick(editor.locator('#field-6'), 'key:1');
    await pick(editor.locator('#field-8'), 'hold');
    await pick(editor.locator('#field-7'), 'set-strum-scale');
    await pick(editor.locator('#param-0'), 'D');
    await pick(editor.locator('#param-1'), 'minor');
    await editor.getByRole('textbox', { name: 'Octave', exact: true }).fill('3');
    await page.keyboard.press('Tab');
    await editor.getByRole('textbox', { name: 'Name (optional)', exact: true }).fill(name);
    await fits();
    await save();
    const button = editor.locator('.action-summary').filter({ hasText: name });
    await expect(button.locator('.action-description')).toHaveText('Set Strum Scale (D:minor, 3)');
    await expect(button.locator('.action-meta')).toContainText('While held');
    await button.locator('sp-action-button').first().click();
    await expect(editor.locator('#field-5')).toHaveAttribute('disabled', '');
    await pick(editor.locator('#field-8'), 'press');
    await save();
    await expect(button.locator('.action-meta')).toContainText('On press');
    await expect(button.locator('.action-description')).toHaveText('Set Strum Scale (D:minor, 3)');
    await page.getByRole('button', { name: 'Add Action', exact: true }).click();
    await pick(editor.locator('#field-5'), 'group');
    await pick(editor.locator('#field-10'), 'chord-mode');
    await expect(editor.locator('#field-11')).toHaveCount(0);
    await expect(editor.locator('#field-12')).toHaveCount(0);
    await editor.getByRole('textbox', { name: 'Name (optional)', exact: true }).fill(`Group mapping ${width}`);
    await save();
    const group = editor.locator('.action-summary').filter({ hasText: `Group mapping ${width}` });
    await expect(group.locator('.action-description')).toHaveText('Chord Mode');
    await group.locator('sp-action-button').first().click();
    await pick(editor.locator('#field-10'), 'chord-progression');
    await editor.getByRole('textbox', { name: 'Octave (optional override)', exact: true }).fill('0');
    await page.keyboard.press('Tab');
    await fits();
    await save();
    await expect(group.locator('.action-description')).toContainText('(Octave 0)');
    await page.getByRole('button', { name: 'Add Action', exact: true }).click();
    await pick(editor.locator('#field-5'), 'startup');
    await expect(editor.locator('#field-6')).toHaveCount(0);
    await expect(editor.locator('#field-8')).toHaveCount(0);
    await pick(editor.locator('#field-14'), 'transpose');
    await editor.getByRole('textbox', { name: 'Semitones', exact: true }).fill('-12');
    await page.keyboard.press('Tab');
    await editor.getByRole('textbox', { name: 'Name (optional)', exact: true }).fill(`Startup mapping ${width}`);
    await fits();
    await save();
    const startup = editor.locator('.action-summary').filter({ hasText: `Startup mapping ${width}` });
    await expect(startup.locator('.action-description')).toHaveText('Transpose (-12)');
    await expect(startup.locator('.action-meta')).toHaveText('Startup');
    for (const summary of [startup, group, button]) {
      await summary.locator('sp-action-button').last().click();
      await expect(summary).toHaveCount(0);
    }
    await expect(editor.locator('.action-summary')).toHaveCount(4);
    expect(await content.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
    await expect(page.locator('.performance-actions-tabs')).toBeInViewport();
    await expect(page.locator('.performance-footer')).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }
});

test('device inputs stay compact on mobile and preserve naming, deletion and clear behavior', async ({ page }) => {
  for (const [width, height] of [[320, 568], [390, 844], [800, 480], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/actions?mock=1');
    const navigation = page.locator('.performance-actions-tabs');
    await selectView(navigation, 'Device Buttons');
    const panel = page.locator('device-buttons-panel');
    const content = page.locator('.performance-actions-content');
    await expect(panel.locator('.input-empty')).toHaveCount(2);
    expect((await panel.boundingBox())!.height).toBeLessThanOrEqual(420);
    await expect(panel.getByRole('button', { name: 'Clear tablet buttons', exact: true })).toBeDisabled();
    await expect(panel.getByRole('button', { name: 'Clear keyboard keys', exact: true })).toBeDisabled();
    await panel.evaluate(element => {
      for (const [path, value] of [
        ['deviceButtons.buttons', [{ code: 10, name: 'A very long tablet button name that must fit on a small phone' },
          { code: 20, name: 'Next progression' }]],
        ['deviceButtons.keys', [{ key: 'a', name: 'Previous chord' }, { key: 'media_volume_up', name: 'Volume' }]],
      ]) {
        element.dispatchEvent(new CustomEvent('update-config', { bubbles: true, composed: true, detail: { path, value } }));
      }
    });
    await expect(panel.locator('.input-row')).toHaveCount(4);
    const buttonName = panel.getByRole('textbox', { name: 'Button 10', exact: true });
    await expect(buttonName).toHaveValue('A very long tablet button name that must fit on a small phone');
    await buttonName.fill('Back');
    await page.keyboard.press('Tab');
    await selectView(navigation, 'Actions');
    await selectView(navigation, 'Device Buttons');
    await expect(buttonName).toHaveValue('Back');
    const keyName = panel.getByRole('textbox', { name: 'Key a', exact: true });
    await keyName.fill('First chord');
    await page.keyboard.press('Tab');
    await expect(keyName).toHaveValue('First chord');
    await panel.getByRole('button', { name: 'Delete button 20', exact: true }).click();
    await expect(panel.locator('[data-kind="buttons"] .input-row')).toHaveCount(1);
    await expect(keyName).toHaveValue('First chord');
    await panel.getByRole('button', { name: 'Clear keyboard keys', exact: true }).click();
    const dialog = panel.locator('sp-dialog-wrapper');
    await expect(dialog).toBeVisible();
    await expect.poll(() => panel.locator('sp-overlay[type="modal"]').evaluate(
      (element: HTMLElement & { state: string }) => element.state)).toBe('opened');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(panel.getByRole('button', { name: 'Clear keyboard keys', exact: true })).toBeFocused();
    await expect(panel.locator('[data-kind="keys"] .input-row')).toHaveCount(2);
    await panel.getByRole('button', { name: 'Clear keyboard keys', exact: true }).click();
    await dialog.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(panel.locator('[data-kind="keys"] .input-empty')).toBeVisible();
    await expect(buttonName).toHaveValue('Back');
    await buttonName.focus();
    await expect.poll(() => content.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
    expect(await panel.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
    const groups = panel.locator('.input-groups');
    if (width >= 700) {
      await expect(groups).toHaveCSS('column-gap', '24px');
      const buttons = (await panel.locator('[data-kind="buttons"]').boundingBox())!;
      const keys = (await panel.locator('[data-kind="keys"]').boundingBox())!;
      expect(buttons.y).toBe(keys.y);
      expect(keys.x - buttons.x - buttons.width).toBe(24);
    }
    for (const control of await panel.locator('sp-textfield:visible, sp-button:visible, sp-action-button:visible').all()) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }
    await expect(navigation).toBeInViewport();
    await expect(page.locator('.performance-footer')).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }
});

test('minimal progression editor stays compact and supports complete mobile editing', async ({ page }) => {
  for (const [width, height] of [[320, 568], [390, 844], [800, 480], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/chords?mock=1');
    await selectView(page.locator('.performance-chords-tabs'), 'Progressions');
    const creator = page.locator('chord-progression-creator');
    const panel = page.locator('.performance-chords-content');
    const name = `Mobile progression with a long name ${width}`;
    await expect(creator.locator('.option-button')).toHaveCount(0);
    expect((await creator.boundingBox())!.height).toBeLessThanOrEqual(480);
    await expect(creator.locator('#chord-quality')).toContainText('Major');
    await expect(creator.locator('#chord-extension')).toContainText('None');
    await creator.getByRole('textbox', { name: 'Progression name', exact: true }).fill(name);
    await pick(creator.locator('#chord-root'), 'Db');
    await pick(creator.locator('#chord-quality'), 'm');
    await pick(creator.locator('#chord-extension'), '7');
    await creator.getByRole('button', { name: 'Add Dbm7', exact: true }).click();
    await pick(creator.locator('#chord-root'), 'G');
    await pick(creator.locator('#chord-quality'), 'sus4');
    await expect(creator.locator('#chord-extension')).toHaveAttribute('disabled', '');
    await expect.poll(() => creator.locator('#chord-extension').evaluate(
      (element: HTMLElement & { value: string }) => element.value)).toBe('none');
    await creator.getByRole('button', { name: 'Add Gsus4', exact: true }).click();
    await creator.getByRole('button', { name: 'Remove Dbm7, chord 1', exact: true }).click();
    await creator.getByRole('button', { name: 'Save Progression', exact: true }).click();
    await creator.getByRole('button', { name: 'New progression', exact: true }).click();
    await expect(creator.getByRole('textbox', { name: 'Progression name', exact: true })).toHaveValue('');
    await pick(creator.locator('#saved-progressions'), name);
    await expect(creator.getByRole('textbox', { name: 'Progression name', exact: true })).toHaveValue(name);
    await expect(creator.locator('.chord-chip > span')).toHaveText(['Gsus4']);
    await pick(creator.locator('#chord-root'), 'Bb');
    await pick(creator.locator('#chord-quality'), 'dim');
    await pick(creator.locator('#chord-extension'), 'maj7');
    await creator.getByRole('button', { name: 'Add Bbdimmaj7', exact: true }).click();
    await expect(creator.locator('.chord-chip > span')).toHaveText(['Gsus4', 'Bbdimmaj7']);
    await expect.poll(() => panel.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
    expect(await creator.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0);
    const builder = creator.locator('.builder-fields');
    await expect(builder).toHaveCSS('column-gap', '24px');
    for (const control of await creator.locator('sp-picker:visible, sp-button:visible, sp-action-button:visible').all()) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    }
    await expect(page.locator('.performance-chords-tabs')).toBeInViewport();
    await expect(page.locator('.performance-footer')).toBeInViewport();
  }
});

test('minimal progression pickers work by keyboard and delete uses a focus-restoring dialog', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/chords?mock=1');
  await selectView(page.locator('.performance-chords-tabs'), 'Progressions');
  const creator = page.locator('chord-progression-creator');
  const root = creator.locator('#chord-root');
  await root.scrollIntoViewIfNeeded();
  await root.focus();
  await page.keyboard.press('Space');
  await expect.poll(() => root.evaluate(element =>
    element.shadowRoot?.querySelector<HTMLElement & { state: string }>('sp-overlay')?.state)).toBe('opened');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect.poll(() => root.evaluate((element: HTMLElement & { value: string }) => element.value)).toBe('D');
  await expect.poll(() => root.evaluate(element => {
    const overlay = element.shadowRoot?.querySelector<HTMLElement & { state: string }>('sp-overlay');
    return !overlay || overlay.state === 'closed';
  })).toBe(true);
  await creator.getByRole('textbox', { name: 'Progression name', exact: true }).fill('Spectrum progression');
  await creator.getByRole('button', { name: 'Add D', exact: true }).click();
  await creator.getByRole('button', { name: 'Save Progression', exact: true }).click();
  await creator.getByRole('button', { name: 'Delete', exact: true }).click();
  const dialog = creator.locator('sp-dialog-wrapper');
  await expect(dialog).toBeVisible();
  await expect.poll(() => creator.locator('sp-overlay[type="modal"]').evaluate(
    (element: HTMLElement & { state: string }) => element.state)).toBe('opened');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(creator.getByRole('button', { name: 'Delete', exact: true })).toBeFocused();
  await expect(creator.getByRole('textbox', { name: 'Progression name', exact: true })).toHaveValue('Spectrum progression');
  await creator.getByRole('button', { name: 'Delete', exact: true }).click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(creator.getByRole('textbox', { name: 'Progression name', exact: true })).toHaveValue('');
});

test('live strum rail uses Spectrum surfaces and keeps its compact size in both themes', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/perform?mock=1');
      const strip = page.locator('.performance-live-strum');
      const rail = strip.locator('.ps-container');
      await expect(rail).toHaveRole('img');
      await expect(rail).toHaveAccessibleName(/^Strum strings: E2, A2, D3, G3, B3, E4\./);
      await expect(strip.locator('.ps-label')).toHaveCount(6);
      expect((await strip.boundingBox())!.height).toBeLessThanOrEqual(81);
      expect((await rail.boundingBox())!.height).toBe(64);
      await expect(strip.locator('.ps-string').first()).toHaveCSS('transition-duration', '0s');
      await expect(strip.locator('.ps-indicator')).toBeVisible();
      const state = await rail.evaluate(element => {
        const indicator = element.querySelector<HTMLElement>('.ps-indicator')!;
        const dot = indicator.getBoundingClientRect();
        const box = element.getBoundingClientRect();
        const style = getComputedStyle(indicator);
        return {
          contained: dot.left >= box.left + 3 && dot.right <= box.right - 3,
          sameColor: style.backgroundColor === (indicator.classList.contains('contact')
            ? style.borderTopColor : getComputedStyle(element).backgroundColor),
          size: dot.width,
        };
      });
      expect(state.contained).toBe(true);
      expect(state.sameColor).toBe(true);
      expect(state.size).toBeGreaterThanOrEqual(10);
      expect(state.size).toBeLessThanOrEqual(20);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});

test('Spectrum performance controls preserve mobile layout, previews, themes, and footer', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/perform?mock=1');

  const view = page.locator('performance-chord-view');
  const theme = page.locator('sp-theme.performance-theme');
  const layout = view.locator('sp-action-menu.layout-select');
  const navigation = page.locator('sp-action-menu.performance-menu-toggle');
  await expect(view.locator('.cell')).toHaveCount(9);
  await expect(theme).toHaveAttribute('color', 'dark');
  await expect(view.locator('select, [popover]')).toHaveCount(0);
  await expect(view.locator('.layouts')).toBeHidden();
  await expect(layout).toBeVisible();
  expect(await layout.boundingBox()).toMatchObject({ width: 48, height: 48 });

  await layout.click();
  await expect.poll(() => layout.evaluate((menu: HTMLElement & { open: boolean }) => menu.open)).toBe(true);
  await layout.locator('sp-menu-item[value="2"]').click();
  await expect(view.locator('.grid')).toHaveCSS('grid-template-columns', /.+ .+/);
  await expect(view.locator('.grid')).toHaveAttribute('style', '--chord-columns: 2');
  await expect(view.locator('.grid')).toHaveCSS('column-gap', '24px');
  await expect.poll(() => layout.evaluate((menu: HTMLElement & { open: boolean }) => menu.open)).toBe(false);
  await expect(layout.locator('sp-icon-column-two-a').first()).toBeVisible();

  await layout.click();
  await page.keyboard.press('Escape');
  await expect.poll(() => layout.evaluate((menu: HTMLElement & { open: boolean }) => menu.open)).toBe(false);
  await expect(layout.locator('sp-action-button')).toBeFocused();
  await layout.click();
  await page.locator('.performance-brand').click();
  await expect.poll(() => layout.evaluate((menu: HTMLElement & { open: boolean }) => menu.open)).toBe(false);

  await navigation.click();
  await expect(navigation.locator('sp-menu-item').first()).toBeVisible();
  await expect(navigation.locator('sp-menu-item')).toHaveText(['Perform', 'Strum', 'System', 'Controls', 'Chords', 'Panels']);
  await expect(navigation.locator('sp-menu-item[disabled]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(navigation.locator('sp-action-button')).toBeFocused();
  await navigation.click();
  await navigation.locator('sp-menu-item[value="Perform"]').click();
  await expect.poll(() => navigation.evaluate((menu: HTMLElement & { open: boolean }) => menu.open)).toBe(false);
  await navigation.click();
  await page.locator('.performance-brand').click();
  await expect.poll(() => navigation.evaluate((menu: HTMLElement & { open: boolean }) => menu.open)).toBe(false);

  const before = await view.locator('.cell-chord').allTextContents();
  const root = view.locator('sp-picker[label="Root"]');
  await root.locator('button#button').focus();
  await page.keyboard.press('ArrowDown');
  await root.locator('sp-menu-item[value="Db"]').click();
  await expect.poll(() => root.evaluate((picker: HTMLElement & { value: string }) => picker.value)).toBe('Db');
  expect(await view.locator('.cell-chord').allTextContents()).toEqual(before);
  await view.locator('sp-action-button.mode-pill').nth(1).click();
  expect(await view.locator('.cell-chord').allTextContents()).toEqual(before);
  expect(await view.locator('.context').evaluate(context => context.previousElementSibling?.classList.contains('mapping-panel'))).toBe(true);

  await page.locator('.performance-appearance sp-action-button').click();
  await expect(theme).toHaveAttribute('color', 'light');
  await page.reload();
  await expect(theme).toHaveAttribute('color', 'light');
  await expect(page.locator('.performance-appearance sp-action-button')).toHaveCount(1);
  expect(await page.evaluate(() => localStorage.getItem('sketchatone-performance-theme'))).toBe('light');

  const footer = page.locator('.performance-footer');
  await expect(footer.locator('sketch-icon')).toHaveCount(0);
  await expect(footer.locator('sp-icon-chevron-left')).toHaveCount(1);
  await expect(footer.locator('sp-icon-chevron-right')).toHaveCount(1);
  await footer.locator('.next').click();
  await expect(footer.locator('.performance-footer-page').nth(1)).toBeVisible();
  await expect(footer.locator('.performance-footer-page').first()).toBeHidden();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await footer.locator('.performance-footer-button').first().click();
    for (let index = 0; index < 3; index++) {
      const visiblePage = footer.locator('.performance-footer-page:not([hidden])');
      await expect(visiblePage).toHaveAttribute('aria-label', `Connection information, page ${index + 1} of 3`);
      expect(await visiblePage.locator('dl > div, .performance-connection').count()).toBe(2);
      const items = await visiblePage.locator('dl > div, .performance-connection').all();
      const first = (await items[0].boundingBox())!;
      const second = (await items[1].boundingBox())!;
      expect(first.x + first.width).toBeLessThanOrEqual(second.x);
      expect(Math.abs(first.width - second.width)).toBeLessThan(1);
      if (index === 0) {
        await expect(visiblePage.locator('.performance-connection')).toHaveCSS('justify-content', 'center');
      }
      for (const entry of await visiblePage.locator('dl > div').all()) {
        const label = (await entry.locator('dt').boundingBox())!;
        const value = (await entry.locator('dd').boundingBox())!;
        expect(label.y).toBeLessThan(value.y);
        await expect(entry.locator('dt')).toHaveCSS('text-align', 'center');
        await expect(entry.locator('dd')).toHaveCSS('text-align', 'center');
        await expect(entry.locator('dd')).toHaveCSS('white-space', 'nowrap');
      }
      if (index < 2) await footer.locator('.next').click();
    }
    await footer.locator('.performance-footer-button').first().click();
  }
  expect(errors).toEqual([]);
});

test('System Diagnostics has working Pad, Stylus, and Events tabs on mobile and desktop', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 568 });
    await page.goto('/perform?mock=1');
    const chordView = page.locator('performance-chord-view');
    await expect(sectionHeading(page)).toHaveText('Perform');
    await expect(sectionHeading(page)).toBeVisible();
    await expect(sectionHeading(page)).toBeInViewport();
    const goTo = async (label: 'Perform' | 'System') => {
      if (width <= 640) {
        const menu = page.locator('.performance-menu-toggle');
        await menu.click();
        await menu.locator(`sp-menu-item[value="${label}"]`).click();
        await expect.poll(() => menu.evaluate((element: HTMLElement & { open: boolean }) => element.open)).toBe(false);
      } else {
        await page.locator('.performance-nav').getByRole('link', { name: label, exact: true }).click();
      }
    };
    await goTo('System');
    await expect(page).toHaveURL(/\/system\?mock=1$/);
    await expect(sectionHeading(page)).toHaveText('System');
    await expect(sectionHeading(page)).toBeVisible();
    await expect(sectionHeading(page)).toBeInViewport();
    await expect(chordView).toBeHidden();
    await expect(page.locator('.performance-live-strum')).toHaveCount(0);
    const systemTabs = page.locator('.performance-system-tabs');
    await selectView(systemTabs, 'Diagnostics');
    const view = page.locator('.performance-diagnostics');
    const tabs = page.locator('.performance-diagnostics-tabs');
    await expect(viewTab(tabs, 'Pad')).toHaveAttribute('aria-selected', 'true');
    await expect(view.locator('strum-visualizer svg')).toBeVisible();
    await expect(view.locator('.data-label')).toHaveText(['X', 'Y', 'Btn']);
    const content = page.locator('.performance-system-content');
    const systemTabsBefore = await systemTabs.boundingBox();
    const tabsBefore = await tabs.boundingBox();
    await content.hover();
    await page.mouse.wheel(0, 800);
    await expect.poll(() => systemTabs.boundingBox()).toEqual(systemTabsBefore);
    await expect.poll(() => tabs.boundingBox()).toEqual(tabsBefore);
    if (await content.evaluate(element => element.scrollHeight > element.clientHeight)) {
      await expect.poll(() => content.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    } else {
      expect(await content.evaluate(element => element.scrollTop)).toBe(0);
    }
    await selectView(tabs, 'Stylus');
    await expect(view.locator('tablet-visualizer svg')).toBeVisible();
    await expect(view.locator('.data-label')).toHaveText(['Pressure', 'Tilt X', 'Tilt Y']);
    await selectView(tabs, 'Events');
    await expect(view.locator('strum-events-display .event-count')).toBeVisible();
    await expect(view.locator('strum-events-display .source-badge.mock')).toHaveText('mock');
    await selectView(systemTabs, 'MIDI');
    await expect(view).toBeHidden();
    await expect(tabs).toHaveCount(0);
    await selectView(systemTabs, 'Diagnostics');
    await expect(viewTab(tabs, 'Events')).toHaveAttribute('aria-selected', 'true');
    await expect(view.locator('strum-events-display .source-badge.mock')).toHaveText('mock');
    await expect(tabs).toBeInViewport();
    await expect(page.locator('.performance-footer')).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.reload();
    await expect(sectionHeading(page)).toHaveText('System');
    await selectView(systemTabs, 'Diagnostics');
    await expect(view.locator('strum-visualizer svg')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/perform\?mock=1$/);
    await page.goForward();
    await expect(page).toHaveURL(/\/system\?mock=1$/);
    await goTo('Perform');
    await expect(page).toHaveURL(/\/perform\?mock=1$/);
    await expect(chordView).toBeVisible();
    await expect(chordView.locator('.cell')).toHaveCount(9);
    await expect(page.locator('.performance-live-strum')).toBeVisible();
    await expect(view).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test('Strum tabs combine mode and release controls in Settings and keep navigation fixed', async ({ page }) => {
  const labels = ['Velocity', 'Duration', 'Pitch Bend', 'Settings'];
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const viewport of [
    { width: 320, height: 568 }, { width: 800, height: 480 }, { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/perform?mock=1');
    if (await page.locator('.performance-menu-toggle').isVisible()) {
      await page.locator('.performance-menu-toggle').click();
      await page.locator('.performance-menu-toggle sp-menu-item[value="Strum"]').click();
    } else {
      await page.locator('.performance-nav').getByRole('link', { name: 'Strum', exact: true }).click();
    }
    await expect(sectionHeading(page)).toHaveText('Strum');
    await expect(page).toHaveURL(/\/strum-settings\?mock=1$/);
    await expect(sectionHeading(page)).toBeVisible();
    const view = page.locator('.performance-strum-settings');
    const tabs = view.locator('.performance-settings-tabs');
    const content = view.locator('.performance-settings-content');
    await expect(tabs.locator('sp-tab')).toHaveText(labels);
    for (const [index, label] of labels.entries()) {
      await selectView(tabs, label);
      await expect(content).toHaveAttribute('aria-label', label);
      await expect(viewTab(tabs, label)).toHaveAttribute('aria-selected', 'true');
      await expect(tabs).toBeInViewport();
      await expect(page.locator('.performance-footer')).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      if (index < 3) {
        const curve = content.locator('curve-visualizer');
        await expect(curve.locator('svg.curve-svg')).toBeVisible();
        await pick(curve.locator('.control-selector-top sp-picker'), 'tiltX');
        const multiplier = curve.locator('.range-field').filter({ hasText: 'Multiplier' }).locator('input');
        await multiplier.fill('1.5');
        await multiplier.press('Tab');
        await expect(multiplier).toHaveValue('1.5');
      } else if (index === 3) {
        await content.getByRole('textbox', { name: 'Pressure Threshold', exact: true }).fill('0.2');
        await content.getByRole('textbox', { name: 'Pressure Threshold', exact: true }).press('Tab');
        await expect(content.getByRole('textbox', { name: 'Pressure Threshold', exact: true })).toHaveValue('0.2');
        await expect(content.getByRole('switch', { name: 'Reverse Direction', exact: true })).toBeVisible();
        await pick(content.locator('sp-picker[aria-label="Mode"]'), 'slide');
        await expect(content.getByRole('textbox', { name: 'Upper Note Spread', exact: true })).toHaveCount(0);
        await expect(content.getByRole('textbox', { name: 'Max Bend (semitones)', exact: true })).toBeVisible();
        await pick(content.locator('sp-picker[aria-label="Pressure Modulation"]'), 'cc');
        await expect(content.getByRole('textbox', { name: 'CC Number', exact: true })).toBeVisible();
        await pick(content.locator('sp-picker[aria-label="Pressure Modulation"]'), 'none');
        await expect(content.getByRole('textbox', { name: 'CC Number', exact: true })).toHaveCount(0);
        await expect(content.getByRole('textbox', { name: 'Modulation Max', exact: true })).toHaveCount(0);
        await pick(content.locator('sp-picker[aria-label="Mode"]'), 'strum');
        await expect(content.getByRole('textbox', { name: 'Pressure Threshold', exact: true })).toHaveValue('0.2');
        await expect(content.getByRole('textbox', { name: 'Max Bend (semitones)', exact: true })).toHaveCount(0);
        const release = content.locator('.performance-strum-release');
        await expect(release.getByRole('heading', { name: 'Strum Release', exact: true })).toBeVisible();
        const toggle = release.getByRole('button', { name: 'Enable strum release', exact: true });
        const previous = await toggle.getAttribute('aria-pressed');
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-pressed', previous === 'true' ? 'false' : 'true');
        const note = release.getByRole('textbox', { name: 'MIDI Note', exact: true });
        await note.fill('40');
        await note.press('Tab');
        const channel = release.getByRole('textbox', { name: 'MIDI Channel', exact: true });
        await channel.fill('5');
        await channel.press('Tab');
        await selectView(tabs, 'Velocity');
        await selectView(tabs, 'Settings');
        await expect(note).toHaveValue('40');
        await expect(channel).toHaveValue('5');
      }
      const before = await tabs.boundingBox();
      await content.hover();
      await page.mouse.wheel(0, 800);
      await expect.poll(() => tabs.boundingBox()).toEqual(before);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    }
    await page.reload();
    await expect(sectionHeading(page)).toHaveText('Strum');
    await expect(content.locator('curve-visualizer svg.curve-svg')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/perform\?mock=1$/);
    await page.goForward();
    await expect(page).toHaveURL(/\/strum-settings\?mock=1$/);
  }
  expect(errors).toEqual([]);
});

test('System route combines MIDI devices and live input with working controls, reload and history navigation', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const viewport of [{ width: 320, height: 568 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/perform?mock=1');
    const goTo = async (label: 'Perform' | 'System') => {
      const menu = page.locator('.performance-menu-toggle');
      if (await menu.isVisible()) {
        await menu.click();
        await menu.locator(`sp-menu-item[value="${label}"]`).click();
      } else {
        await page.locator('.performance-nav').getByRole('link', { name: label, exact: true }).click();
      }
    };
    await goTo('System');
    await expect(page).toHaveURL(/\/system\?mock=1$/);
    await expect(sectionHeading(page)).toHaveText('System');
    await expect(sectionHeading(page)).toBeVisible();
    const view = page.locator('.performance-system');
    const tabs = view.locator('.performance-system-tabs');
    await expect(tabs.locator('sp-tab')).toHaveText(['MIDI', 'Networking', 'Diagnostics']);
    const mode = view.locator('sp-picker[aria-label="Input Mode"]');
    const midi = view.locator('#performance-system-tabs-devices-panel');
    await expect(midi.locator('midi-devices-config')).toBeVisible();
    await expect(midi.getByRole('heading', { name: 'MIDI Input', exact: true })).toBeVisible();
    await expect(midi.locator('.midi-notes-value')).toBeVisible();
    await pick(mode, 'minorScale');
    const devices = view.locator('midi-devices-config');
    await expect(devices.locator('.section-title')).toHaveText(['MIDI Input Devices', 'MIDI Output Devices']);
    await expect(devices.locator('.device-info > sp-field-label')).toHaveText(['Input Mock MIDI In', 'Output Mock MIDI Out']);
    const input = devices.getByRole('switch', { name: 'Input Mock MIDI In', exact: true });
    await expect(input).toBeVisible();
    await expect(devices.getByRole('switch', { name: 'Output Mock MIDI Out', exact: true })).toBeVisible();
    const wasChecked = await input.isChecked();
    await input.click();
    await expect.poll(() => input.isChecked()).toBe(!wasChecked);
    await input.click();
    await expect.poll(() => input.isChecked()).toBe(wasChecked);
    await devices.getByRole('button', { name: 'Refresh devices', exact: true }).first().click();
    await expect(devices.locator('.device-info > sp-field-label')).toHaveCount(2);
    await expect(tabs).toBeInViewport();
    await expect(page.locator('.performance-footer')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await goTo('Perform');
    await expect(page).toHaveURL(/\/perform\?mock=1$/);
    await expect(page.locator('performance-chord-view')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/system\?mock=1$/);
    await expect(view).toBeVisible();
    await expect(viewTab(tabs, 'MIDI')).toHaveAttribute('aria-selected', 'true');
    await page.reload();
    await expect(sectionHeading(page)).toHaveText('System');
    await selectView(tabs, 'MIDI');
    await expect(mode).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(/\/perform\?mock=1$/);
    await expect(page.locator('performance-chord-view')).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('System Networking tab preserves drafts and supports direct reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const viewport of [{ width: 320, height: 568 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/perform?mock=1');
    const goTo = async (label: 'Perform' | 'System') => {
      const menu = page.locator('.performance-menu-toggle');
      if (await menu.isVisible()) {
        await menu.click();
        await menu.locator(`sp-menu-item[value="${label}"]`).click();
      } else {
        await page.locator('.performance-nav').getByRole('link', { name: label, exact: true }).click();
      }
    };
    await goTo('System');
    await expect(page).toHaveURL(/\/system\?mock=1$/);
    await expect(sectionHeading(page)).toHaveText('System');
    await expect(sectionHeading(page)).toBeVisible();
    const tabs = page.locator('.performance-system-tabs');
    await selectView(tabs, 'Networking');
    const panel = page.locator('.performance-system network-settings-panel');
    await expect(panel.getByLabel('Manage device networking', { exact: true })).toBeVisible();
    await expect(panel.locator('.apply')).toHaveAttribute('disabled', '');
    const content = page.locator('.performance-system-content');
    expect(await content.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    const before = await page.locator('.performance-header').boundingBox();
    await content.hover();
    await page.mouse.wheel(0, 600);
    await expect.poll(() => page.locator('.performance-header').boundingBox()).toEqual(before);
    await expect(page.locator('.performance-footer')).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await panel.locator('.toggle-json').click();
    await expect(panel.getByRole('textbox', { name: 'Network settings JSON', exact: true })).toBeVisible();
    await panel.locator('.toggle-json').click();
    await expect(panel.getByLabel('Manage device networking', { exact: true })).toBeVisible();
    await panel.getByRole('textbox', { name: 'Hotspot SSID', exact: true }).fill('Draft hotspot');
    await selectView(tabs, 'MIDI');
    await expect(panel).toBeHidden();
    await selectView(tabs, 'Networking');
    await expect(panel.getByRole('textbox', { name: 'Hotspot SSID', exact: true })).toHaveValue('Draft hotspot');
    await page.reload();
    await selectView(tabs, 'Networking');
    await expect(panel.getByLabel('Manage device networking', { exact: true })).toBeVisible();
    await goTo('Perform');
    await expect(page).toHaveURL(/\/perform\?mock=1$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/system\?mock=1$/);
    await selectView(tabs, 'Networking');
    await expect(panel).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('Controls and Chords routes expose working editors and preserve drafts between sections', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const viewport of [{ width: 320, height: 568 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/perform?mock=1');
    await selectSection(page, 'Controls');
    await expect(page).toHaveURL(/\/actions\?mock=1$/);
    await expect(sectionHeading(page)).toHaveText('Controls');
    const view = page.locator('.performance-actions');
    const tabs = view.locator('.performance-actions-tabs');
    const toolbar = view.locator('.performance-actions-editor-toolbar');
    await expect(tabs.locator('sp-tab')).toHaveText(['Actions', 'Groups', 'Device Buttons']);
    await expect(view.locator('chord-progression-creator, chord-mode-editor')).toHaveCount(0);
    await toolbar.getByRole('button', { name: 'Add Action', exact: true }).click();
    await expect(toolbar.getByRole('button', { name: 'Back to actions', exact: true })).toBeVisible();
    await expect(toolbar.locator(':scope > span')).toHaveText('Add Action');
    await selectView(tabs, 'Groups');
    await selectView(tabs, 'Actions');
    await expect(view.locator('#actions-config .form-view')).toBeVisible();
    await toolbar.getByRole('button', { name: 'Back to actions', exact: true }).click();
    await expect(toolbar.getByRole('button', { name: 'Add Action', exact: true })).toBeVisible();
    await selectView(tabs, 'Groups');
    await toolbar.getByRole('button', { name: 'Add Group', exact: true }).click();
    const groups = view.locator('#groups-config');
    await groups.getByRole('textbox', { name: 'Group Name', exact: true }).fill('Preview Group');
    await groups.locator('.group-buttons .button-chip').first().click();
    await groups.locator('.form-actions sp-button[variant="accent"]').click();
    await expect(groups.locator('.group-name').filter({ hasText: 'Preview Group' })).toBeVisible();
    await selectView(tabs, 'Device Buttons');
    await expect(view.locator('device-buttons-panel .detection-toggle')).toBeVisible();
    await expect(view.locator('#actions-config')).toBeHidden();
    await expect(view.locator('#groups-config')).toBeHidden();
    await selectSection(page, 'Chords');
    await expect(page).toHaveURL(/\/chords\?mock=1$/);
    await expect(sectionHeading(page)).toHaveText('Chords');
    await expect(view).toBeHidden();
    const chords = page.locator('.performance-chords');
    const chordTabs = chords.locator('.performance-chords-tabs');
    await expect(chordTabs.locator('sp-tab')).toHaveText(['Progressions', 'Harmonics']);
    const creator = chords.locator('chord-progression-creator');
    await expect(creator).toBeVisible();
    await expect(chords.locator('.performance-actions-editor-toolbar')).toHaveCount(0);
    await creator.getByRole('textbox', { name: 'Progression name', exact: true }).fill('Preview Progression');
    await creator.getByRole('button', { name: 'Add C', exact: true }).click();
    await selectView(chordTabs, 'Harmonics');
    await selectSection(page, 'Controls');
    await expect(tabs.getByRole('tab', { name: 'Device Buttons', exact: true })).toHaveAttribute('aria-selected', 'true');
    await selectView(tabs, 'Groups');
    await expect(groups.locator('.group-name').filter({ hasText: 'Preview Group' })).toBeVisible();
    await selectSection(page, 'Chords');
    await expect(chordTabs.getByRole('tab', { name: 'Harmonics', exact: true })).toHaveAttribute('aria-selected', 'true');
    await selectView(chordTabs, 'Progressions');
    await expect(creator.getByRole('textbox', { name: 'Progression name', exact: true })).toHaveValue('Preview Progression');
    await expect(creator.locator('.chord-chip')).toHaveCount(1);
    await creator.getByRole('button', { name: 'Save Progression', exact: true }).click();
    await expect(creator.getByRole('button', { name: 'Update Progression', exact: true })).toBeVisible();
    expect(await chords.locator('.performance-chords-content').evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    await expect(chordTabs).toBeInViewport();
    await expect(page.locator('.performance-footer')).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.reload();
    await expect(sectionHeading(page)).toHaveText('Chords');
    await expect(chords).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/actions\?mock=1$/);
    await expect(sectionHeading(page)).toHaveText('Controls');
  }
  expect(errors).toEqual([]);
});

test('footer expands from two to four to six columns without wrapping', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/perform?mock=1');
  const footer = page.locator('.performance-footer');
  const visibleGroups = footer.locator('.performance-footer-page:not([hidden])');
  const entries = visibleGroups.locator('dl > div, .performance-connection');
  for (const [width, columns] of [[320, 2], [767, 2], [768, 4], [1199, 4], [1200, 6], [1440, 6]]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(entries).toHaveCount(columns);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const bounds = await Promise.all((await entries.all()).map(entry => entry.boundingBox()));
    const widths = bounds.map(bound => bound!.width);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
    for (let index = 1; index < bounds.length; index++) {
      expect(bounds[index - 1]!.x + bounds[index - 1]!.width).toBeLessThanOrEqual(bounds[index]!.x);
    }
    if (columns === 6) {
      await expect(footer.locator('.performance-footer-button').first()).toBeHidden();
      await expect(footer.locator('.next')).toBeHidden();
    } else {
      await expect(footer.locator('.next')).toBeVisible();
    }
  }
  await page.setViewportSize({ width: 800, height: 844 });
  await footer.locator('.next').click();
  await expect(entries).toHaveCount(2);
  await expect(visibleGroups.locator('dt')).toHaveText(['Tablet', 'Config']);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(visibleGroups).toHaveAttribute('aria-label', 'Connection information, page 3 of 3');
  await page.setViewportSize({ width: 1280, height: 844 });
  await expect(entries).toHaveCount(6);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(entries).toHaveCount(2);
  await expect(visibleGroups).toHaveAttribute('aria-label', 'Connection information, page 1 of 3');
});

test('Spectrum progression picker waits for authoritative config and leaves the original dashboard intact', async ({ page }) => {
  await page.goto('/perform?mock=1');
  const view = page.locator('performance-chord-view');
  await view.locator('.mode-tabs sp-tab').nth(1).click();
  const progression = view.locator('sp-picker[label="Progression"]');
  await expect(progression).toBeVisible();
  await expect(view.locator('sp-picker[label="Root"]')).toHaveCount(0);
  const current = await progression.evaluate((picker: HTMLElement & { value: string }) => picker.value);
  const next = progression.locator(`sp-menu-item:not([value="${current}"]):not([disabled])`).first();
  const nextValue = await next.getAttribute('value');
  await progression.click();
  await next.click();
  await expect.poll(() => progression.evaluate((picker: HTMLElement & { value: string }) => picker.value)).toBe(nextValue);
  await expect(view.locator('.mode-tabs sp-tab').nth(1)).toHaveAttribute('selected', '');

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator('.performance-nav')).toBeVisible();
  await expect(page.locator('sp-action-menu.performance-menu-toggle')).toBeHidden();
  await expect(view.locator('.layouts')).toBeVisible();
  await expect(view.locator('sp-action-menu.layout-select')).toBeHidden();
  await view.locator('.layouts sp-action-button').first().click();
  await expect(view.locator('.grid')).toHaveAttribute('style', '--chord-columns: 1');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(view.locator('.layout-select > sp-icon-view-list')).toBeVisible();

  await page.goto('/panels?mock=1');
  await expect(page.locator('.dashboard-header')).toBeVisible();
  await expect(page.locator('chord-mode-performance')).toHaveCount(1);
  await expect(page.locator('performance-chord-view, sp-theme.performance-theme')).toHaveCount(0);
  expect(await page.locator('dashboard-panel').count()).toBeGreaterThan(1);
});

test('Perform clicks, root, chord modes, progressions and octave controls update the system', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/perform?mock=1');
    const view = page.locator('performance-chord-view');
    const tonic = view.locator('button.cell').nth(4);
    await tonic.focus();
    await page.keyboard.press('Enter');
    await expect(tonic).toHaveClass(/active/);
    await pick(view.locator('sp-picker[aria-label="Root"]'), 'G');
    await expect(tonic.locator('.cell-chord')).toHaveText('G (oct 4)');
    await view.getByRole('button', { name: 'minor', exact: true }).click();
    await expect(tonic.locator('.cell-chord')).toHaveText('Gm (oct 4)');
    await expect(view.getByRole('button', { name: 'minor', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const octave = view.locator('sp-number-field');
    await expect.poll(() => octave.evaluate((field: HTMLElement & { value: number }) => field.value)).toBe(4);
    await view.getByRole('button', { name: 'Raise octave', exact: true }).click();
    await expect(tonic.locator('.cell-chord')).toHaveText('Gm (oct 5)');
    await expect.poll(() => octave.evaluate((field: HTMLElement & { value: number }) => field.value)).toBe(5);
    await view.getByRole('button', { name: 'Lower octave', exact: true }).click();
    await expect(tonic.locator('.cell-chord')).toHaveText('Gm (oct 4)');
    await octave.getByRole('textbox').fill('8');
    await octave.getByRole('textbox').press('Tab');
    await expect.poll(() => octave.evaluate((field: HTMLElement & { value: number }) => field.value)).toBe(8);
    await expect(view.getByRole('button', { name: 'Raise octave', exact: true })).toBeDisabled();
    await octave.getByRole('textbox').fill('0');
    await octave.getByRole('textbox').press('Tab');
    await expect.poll(() => octave.evaluate((field: HTMLElement & { value: number }) => field.value)).toBe(0);
    await expect(view.getByRole('button', { name: 'Lower octave', exact: true })).toBeDisabled();
    await octave.getByRole('textbox').fill('4');
    await octave.getByRole('textbox').press('Tab');
    await selectChordMode(view, 'Progressions');
    await pick(view.locator('sp-picker[aria-label="Progression"]'), 'c-major-basic');
    await expect(tonic.locator('.cell-chord')).toHaveText('C (oct 4)');
    await expect(tonic).toHaveClass(/active/);
    await view.locator('button.cell').nth(1).click();
    await expect(view.locator('button.cell').nth(1)).toHaveClass(/active/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('only chord mappings scroll while every performance control remains fixed', async ({ page }) => {
  for (const [width, height] of [[320, 568], [390, 844], [800, 480], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/perform?mock=1');
    const view = page.locator('performance-chord-view');
    const grid = view.locator('.grid');
    await expect(view.locator('.cell')).toHaveCount(9);
    const root = (await view.locator('.root-control').boundingBox())!;
    const modes = (await view.locator('.chord-modes').boundingBox())!;
    expect(modes.y).toBeGreaterThanOrEqual(root.y + root.height);
    expect((await grid.boundingBox())!.height).toBeGreaterThan(0);

    for (const mode of ['Harmonics', 'Progressions'] as const) {
      await selectChordMode(view, mode);
      const gridBox = (await grid.boundingBox())!;
      const contextBox = (await view.locator('.context').boundingBox())!;
      const viewBox = (await view.boundingBox())!;
      expect(contextBox.y).toBeGreaterThanOrEqual(gridBox.y + gridBox.height);
      expect(gridBox.width).toBeGreaterThanOrEqual(viewBox.width - 1);
      if (width <= 640) {
        const menu = view.locator('.layout-select');
        await menu.click();
        await menu.locator('sp-menu-item[value="1"]').click();
      } else {
        await view.locator('.layouts').getByRole('button', { name: 'List', exact: true }).click();
      }
      const fixed = page.locator('.performance-header, .performance-live-strum, .performance-footer')
        .or(view.locator('.toolbar, .context'));
      const before = await fixed.evaluateAll(elements => elements.map(element => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return { x, y, width, height };
      }));
      await grid.evaluate(element => { element.scrollTop = 0; });
      await grid.hover();
      await page.mouse.wheel(0, 600);
      await expect.poll(() => grid.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
      expect(await fixed.evaluateAll(elements => elements.map(element => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return { x, y, width, height };
      }))).toEqual(before);
      expect(await page.locator('.performance-content').evaluate(element => element.scrollTop)).toBe(0);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await expect(view.locator('.context sp-picker')).toBeInViewport();
      await grid.focus();
      await page.keyboard.press('End');
      await expect.poll(() => grid.evaluate(element =>
        Math.abs(element.scrollHeight - element.clientHeight - element.scrollTop))).toBeLessThanOrEqual(1);
    }
  }
});

test.describe('touch hardware', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

  test('touch scrolling moves chords without moving the root or mode controls', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/perform?mock=1');
    const view = page.locator('performance-chord-view');
    const layout = view.locator('.layout-select');
    await layout.tap();
    await layout.locator('sp-menu-item[value="1"]').tap();
    const grid = view.locator('.grid');
    const bounds = (await grid.boundingBox())!;
    const contextBefore = await view.locator('.context').boundingBox();
    const session = await page.context().newCDPSession(page);
    const x = bounds.x + bounds.width / 2;
    const startY = bounds.y + bounds.height - 16;
    const endY = bounds.y + 16;
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: startY }] });
    for (let step = 1; step <= 6; step++) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x, y: startY + (endY - startY) * step / 6 }],
      });
      await page.waitForTimeout(16);
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => grid.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    expect(await view.locator('.context').boundingBox()).toEqual(contextBefore);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expect(view.locator('sp-picker[label="Root"]')).toBeInViewport();
    await expect(view.locator('.chord-modes')).toBeInViewport();
    await session.detach();
  });

  test('uses the standard Spectrum Picker tray and a real 48px primary touch target', async ({ page }) => {
    await page.goto('/perform?mock=1');
    const root = page.locator('performance-chord-view sp-picker[label="Root"]');
    await expect(root).toBeVisible();
    expect((await root.locator('button#button').boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await root.click();
    await expect(root.locator('sp-tray')).toBeVisible();
    await root.locator('sp-menu-item[value="Db"]').click();
    await expect.poll(() => root.evaluate((picker: HTMLElement & { value: string }) => picker.value)).toBe('Db');
    await expect(root.locator('sp-tray')).toBeHidden();

    const layout = page.locator('performance-chord-view sp-action-menu.layout-select');
    await layout.click();
    await expect(layout.locator('sp-popover')).toBeVisible();
    await layout.locator('sp-menu-item[value="1"]').click();
    await expect(page.locator('performance-chord-view .grid')).toHaveAttribute('style', '--chord-columns: 1');
  });
});
