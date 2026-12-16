import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SketchatoneTabletApp } from '../../src/components/sketchatone-tablet-app/sketchatone-tablet-app.js';
import { StrummerWebSocketClient } from '../../src/utils/strummer-websocket-client.js';
import { MockStrummerClient } from '../../src/utils/mock-strummer-client.js';
import { loadPanelVisibility, savePanelVisibility } from '../../src/components/sketchatone-dashboard/panel-visibility.js';
import type { ActionButton } from '@spectrum-web-components/action-button';
import type { Tab } from '@spectrum-web-components/tabs';
import type { ActionMenu } from '@spectrum-web-components/action-menu';
import type { Picker } from '@spectrum-web-components/picker';
import type { StrumVisualizer } from '../../src/components/strum-visualizers/strum-visualizer.js';
import type { TabletVisualizer } from '../../src/components/tablet-visualizer/tablet-visualizer.js';
import type { StrumEventsDisplay } from '../../src/components/strum-visualizers/strum-events-display.js';
import type { CombinedEventData, ServerConfigData } from '../../src/types/tablet-events.js';
import type { ActionRulesConfigComponent } from '../../src/components/action-rules-config/action-rules-config.js';
import { NumberField } from '@spectrum-web-components/number-field';
import type { Textfield } from '@spectrum-web-components/textfield';
import type { Switch } from '@spectrum-web-components/switch';

const originalUrl = window.location.href;
const themeKey = 'sketchatone-performance-theme';
let systemTheme: EventTarget & { matches: boolean };

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class implements ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  vi.stubGlobal('innerWidth', 390);
  localStorage.clear();
  systemTheme = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', vi.fn((query: string) => query === '(prefers-color-scheme: dark)'
    ? systemTheme : Object.assign(new EventTarget(), { matches: false })));
});

afterEach(() => {
  document.body.replaceChildren();
  window.history.replaceState(null, '', originalUrl);
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function mount(path: string) {
  window.history.replaceState(null, '', path);
  const app = new SketchatoneTabletApp();
  document.body.append(app);
  await app.updateComplete;
  const dashboard = app.shadowRoot!.querySelector('sketchatone-dashboard')!;
  await Promise.resolve();
  await dashboard.updateComplete;
  return { app, dashboard };
}

describe('app routes', () => {
  it.each([true, false])('offers Bluetooth only with secure browser support (%s)', async supported => {
    vi.stubGlobal('isSecureContext', supported);
    vi.stubGlobal('navigator', {
      bluetooth: { requestDevice: vi.fn() },
      language: navigator.language,
      languages: navigator.languages,
      userAgent: navigator.userAgent,
    });
    vi.spyOn(StrummerWebSocketClient.prototype, 'connect').mockImplementation(() => {});
    const connections = vi.spyOn(StrummerWebSocketClient.prototype, 'onConnectionStateChange');
    const bluetooth = vi.spyOn(StrummerWebSocketClient.prototype, 'connectBluetooth').mockResolvedValue();
    const { dashboard } = await mount('/perform');
    connections.mock.calls[0][0]('error');
    await dashboard.updateComplete;
    const button = dashboard.shadowRoot!.querySelector<HTMLElement>('.connect-bluetooth');
    expect(Boolean(button)).toBe(supported);
    button?.click();
    expect(bluetooth).toHaveBeenCalledTimes(supported ? 1 : 0);
  });

  it('rescans from System and identifies mock hardware feedback', async () => {
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    const rescan = vi.spyOn(MockStrummerClient.prototype, 'rescanUsbDevices');
    const { dashboard } = await mount('/system?mock=1');
    const button = dashboard.shadowRoot!.querySelector<HTMLButtonElement>('.rescan-usb-devices')!;
    expect(button.disabled).toBe(false);
    button.click();
    await Promise.resolve();
    await dashboard.updateComplete;
    expect(rescan).toHaveBeenCalledOnce();
    expect(dashboard.shadowRoot!.querySelector('.usb-rescan-status')?.textContent).toContain('no USB hardware was scanned');
    expect(button.disabled).toBe(false);
  });

  it('disables repeat rescans and displays partial failure, timeout, and disconnect outcomes', async () => {
    const rescan = vi.spyOn(MockStrummerClient.prototype, 'rescanUsbDevices').mockImplementation(() => {});
    const { dashboard } = await mount('/system?mock=1');
    const button = dashboard.shadowRoot!.querySelector<HTMLButtonElement>('.rescan-usb-devices')!;
    const mock = Reflect.get(dashboard, 'client') as MockStrummerClient;
    button.click();
    await dashboard.updateComplete;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain('Rescanning');
    mock.emit('rescan-usb-devices-result', { requestId: 'unrelated', success: true, message: 'Wrong request' });
    await dashboard.updateComplete;
    expect(button.disabled).toBe(true);
    mock.emit('rescan-usb-devices-result', {
      requestId: rescan.mock.lastCall![0], success: false, message: 'Keyboard: Permission denied. MIDI: List refreshed.',
    });
    await dashboard.updateComplete;
    expect(button.disabled).toBe(false);
    expect(dashboard.shadowRoot!.querySelector('.usb-rescan-status')?.textContent).toContain('Permission denied');
    vi.useFakeTimers();
    button.click();
    await vi.advanceTimersByTimeAsync(15000);
    await dashboard.updateComplete;
    expect(button.disabled).toBe(false);
    expect(dashboard.shadowRoot!.querySelector('.usb-rescan-status')?.textContent).toContain('timed out');
    button.click();
    mock.disconnect();
    await dashboard.updateComplete;
    expect(button.disabled).toBe(true);
    expect(dashboard.shadowRoot!.querySelector('.usb-rescan-status')?.textContent).toContain('Connection lost');
  });

  it.each([false, true])('follows the system theme by default (dark: %s) and tracks changes', async dark => {
    systemTheme.matches = dark;
    const { dashboard } = await mount('/perform?mock=1');
    const theme = dashboard.shadowRoot!.querySelector('sp-theme')!;
    const toggle = dashboard.shadowRoot!.querySelector<ActionButton>('.performance-appearance sp-action-button')!;
    expect(theme.getAttribute('color')).toBe(dark ? 'dark' : 'light');
    expect(toggle.label).toBe(dark ? 'Switch to light theme' : 'Switch to dark theme');
    expect(toggle.quiet).toBe(true);
    expect(toggle.querySelector(dark ? 'sp-icon-light' : 'sp-icon-moon')?.getAttribute('slot')).toBe('icon');
    expect(dashboard.shadowRoot!.querySelectorAll('.performance-appearance sp-action-button')).toHaveLength(1);
    expect(localStorage.getItem(themeKey)).toBeNull();

    systemTheme.matches = !dark;
    systemTheme.dispatchEvent(Object.assign(new Event('change'), { matches: !dark }));
    await dashboard.updateComplete;
    expect(theme.getAttribute('color')).toBe(dark ? 'light' : 'dark');
    expect(toggle.label).toBe(dark ? 'Switch to dark theme' : 'Switch to light theme');
  });

  it('saves a manual theme across remounts and ignores system changes once chosen', async () => {
    const { app, dashboard } = await mount('/perform?mock=1');
    const toggle = dashboard.shadowRoot!.querySelector<ActionButton>('.performance-appearance sp-action-button')!;
    toggle.click();
    await dashboard.updateComplete;
    expect(localStorage.getItem(themeKey)).toBe('dark');
    expect(dashboard.shadowRoot!.querySelector('sp-theme')?.getAttribute('color')).toBe('dark');
    expect(localStorage.getItem('sketchatone-theme')).toBeNull();

    app.remove();
    const restored = await mount('/perform?mock=1');
    const theme = restored.dashboard.shadowRoot!.querySelector('sp-theme')!;
    expect(theme.getAttribute('color')).toBe('dark');
    const restoredToggle = restored.dashboard.shadowRoot!.querySelector<ActionButton>('.performance-appearance sp-action-button')!;
    restoredToggle.click();
    await restored.dashboard.updateComplete;
    expect(theme.getAttribute('color')).toBe('light');
    expect(localStorage.getItem(themeKey)).toBe('light');
    restoredToggle.click();
    await restored.dashboard.updateComplete;
    expect(localStorage.getItem(themeKey)).toBe('dark');
    systemTheme.dispatchEvent(Object.assign(new Event('change'), { matches: false }));
    await restored.dashboard.updateComplete;
    expect(theme.getAttribute('color')).toBe('dark');

    systemTheme.dispatchEvent(Object.assign(new Event('change'), { matches: true }));
    await restored.dashboard.updateComplete;
    expect(theme.getAttribute('color')).toBe('dark');
  });

  it('restores a saved light override against a dark system and cleans up its theme listener', async () => {
    systemTheme.matches = true;
    localStorage.setItem(themeKey, 'light');
    const removeListener = vi.spyOn(systemTheme, 'removeEventListener');
    const { app, dashboard } = await mount('/perform?mock=1');
    expect(dashboard.shadowRoot!.querySelector('sp-theme')?.getAttribute('color')).toBe('light');
    window.history.pushState(null, '', '/panels?mock=1');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await app.updateComplete;
    await dashboard.updateComplete;
    expect(removeListener).toHaveBeenCalledWith('change', expect.any(Function));
    expect(dashboard.shadowRoot!.querySelector('sp-theme')).toBeNull();
  });

  it('rejects invalid theme preferences and reports a persistence failure without breaking the theme button', async () => {
    localStorage.setItem(themeKey, 'invalid');
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { dashboard } = await mount('/perform?mock=1');
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('Invalid performance theme'), 'invalid');
    expect(dashboard.shadowRoot!.querySelector('sp-theme')?.getAttribute('color')).toBe('light');

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Storage unavailable'); });
    dashboard.shadowRoot!.querySelector<ActionButton>('.performance-appearance sp-action-button')!.click();
    await dashboard.updateComplete;
    expect(dashboard.shadowRoot!.querySelector('sp-theme')?.getAttribute('color')).toBe('dark');
    expect(dashboard.shadowRoot!.querySelector('.performance-theme-error')?.textContent).toContain('could not be saved');
    expect(warning).toHaveBeenCalledWith('Failed to save performance theme preference:', expect.any(DOMException));
  });

  it('reports an unreadable saved preference and still follows the system theme', async () => {
    const getItem = Storage.prototype.getItem;
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
      if (key === themeKey) throw new DOMException('Storage unavailable');
      return getItem.call(this, key);
    });
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    systemTheme.matches = true;
    const { dashboard } = await mount('/perform?mock=1');
    expect(dashboard.shadowRoot!.querySelector('sp-theme')?.getAttribute('color')).toBe('dark');
    expect(dashboard.shadowRoot!.querySelector('.performance-theme-error')?.textContent).toContain('could not be loaded');
    expect(warning).toHaveBeenCalledWith('Failed to load performance theme preference:', expect.any(DOMException));
  });

  it('keeps the full dashboard at /panels', async () => {
    const { dashboard } = await mount('/panels?mock=1');

    expect(dashboard.view).toBe('dashboard');
    expect(dashboard.shadowRoot!.querySelector('.dashboard-header')).not.toBeNull();
    expect(dashboard.shadowRoot!.querySelectorAll('dashboard-panel').length).toBeGreaterThan(1);
    expect(dashboard.shadowRoot!.querySelector('chord-mode-performance')).not.toBeNull();
    expect(dashboard.shadowRoot!.querySelector('performance-chord-view')).toBeNull();
    expect(dashboard.shadowRoot!.querySelector('sp-theme')).toBeNull();
  });

  it('shows the independent chord view at /perform regardless of compact mode or hidden panels', async () => {
    savePanelVisibility({ ...loadPanelVisibility(), chordModePerformance: false });
    const { dashboard } = await mount('/perform?mock=1&compact=1');
    const panels = dashboard.shadowRoot!.querySelectorAll('dashboard-panel');
    const chordMode = dashboard.shadowRoot!.querySelector('performance-chord-view')!;
    await chordMode.updateComplete;

    expect(dashboard.view).toBe('performance');
    const theme = dashboard.shadowRoot!.querySelector('sp-theme')!;
    expect(theme.getAttribute('system')).toBe('spectrum');
    expect(theme.getAttribute('scale')).toBe('large');
    expect(theme.contains(chordMode)).toBe(true);
    expect(panels).toHaveLength(0);
    expect(dashboard.shadowRoot!.querySelector('chord-mode-performance')).toBeNull();
    expect(dashboard.shadowRoot!.querySelector('.dashboard-header')).toBeNull();
    expect(dashboard.shadowRoot!.querySelector('panel-toggle-bar')).toBeNull();
    expect(dashboard.shadowRoot!.querySelector('.compact-nav')).toBeNull();
    expect(dashboard.shadowRoot!.querySelector('network-settings-panel')).toBeNull();
    expect(chordMode.shadowRoot!.querySelectorAll('.cell')).toHaveLength(9);
    expect(chordMode.shadowRoot!.querySelector('[aria-label="Button group"]')).toBeNull();
    expect(dashboard.shadowRoot!.querySelector('.ps-container')).not.toBeNull();
    const strip = dashboard.shadowRoot!.querySelector('.performance-live-strum')!;
    expect(strip.querySelector('.ps-container')).not.toBeNull();
    expect(strip.previousElementSibling?.tagName).toBe('MAIN');
    expect(strip.nextElementSibling?.tagName).toBe('FOOTER');
    expect(dashboard.shadowRoot!.querySelector('main .ps-container')).toBeNull();
    expect(loadPanelVisibility().chordModePerformance).toBe(false);
  });

  it('keeps the styled live strum rail wired to notes, plucks, hover, contact and empty states', async () => {
    vi.useFakeTimers();
    const configs = vi.spyOn(StrummerWebSocketClient.prototype, 'onConfig');
    const combined = vi.spyOn(StrummerWebSocketClient.prototype, 'onCombinedEvent');
    const { dashboard } = await mount('/perform?mock=1');
    const root = dashboard.shadowRoot!;
    configs.mock.calls[0][0]({ throttleMs: 0, notes: [{ notation: 'E', octave: 2 }, { notation: 'A', octave: 2 }] });
    const data: CombinedEventData = {
      x: 0, y: 0.5, pressure: 1, tiltX: 0, tiltY: 0, tiltXY: 0,
      primaryButtonPressed: false, secondaryButtonPressed: false, auxCodes: [],
      state: 'contact', timestamp: Date.now(),
      strum: {
        type: 'strum', notes: [{ note: { notation: 'E', octave: 2, midiNote: 40 }, velocity: 95 }],
        velocity: 95, timestamp: Date.now(),
      },
    };
    combined.mock.calls[0][0](data);
    await dashboard.updateComplete;
    const rail = root.querySelector('.performance-live-strum .ps-container')!;
    expect(rail.getAttribute('role')).toBe('img');
    expect(rail.getAttribute('aria-label')).toBe('Strum strings: E2, A2. Stylus touching.');
    expect([...rail.querySelectorAll('.ps-label')].map(label => label.textContent)).toEqual(['E2', 'A2']);
    expect(rail.querySelector('.ps-label.plucked')?.textContent).toBe('E2');
    const contact = rail.querySelector<HTMLElement>('.ps-indicator.contact')!;
    expect(contact.getAttribute('style')).toContain('clamp(14px, 0.00%');
    expect(contact.style.getPropertyValue('--strum-pressure')).toBe('1');

    combined.mock.calls[0][0]({ ...data, x: 1, pressure: 0, state: 'hover', strum: undefined });
    await dashboard.updateComplete;
    expect(rail.getAttribute('aria-label')).toContain('Stylus hovering.');
    expect(rail.querySelector('.ps-indicator.hover')?.getAttribute('style')).toContain('100.00%');
    expect(rail.querySelector('.ps-indicator.contact')).toBeNull();

    combined.mock.calls[0][0]({ ...data, x: 0, y: 0, pressure: 0, state: 'out-of-range', strum: undefined });
    await dashboard.updateComplete;
    expect(rail.querySelector('.ps-indicator')).toBeNull();
    expect(rail.getAttribute('aria-label')).toContain('Stylus not detected.');
    configs.mock.calls[0][0]({ throttleMs: 0, notes: [] });
    await dashboard.updateComplete;
    expect(root.querySelector('.performance-live-strum .performance-strip-empty')?.textContent).toBe('No strings configured');
  });

  it('updates views on history navigation without replacing the connected dashboard', async () => {
    const { app, dashboard } = await mount('/panels?mock=1');
    window.history.pushState(null, '', '/perform?mock=1');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await app.updateComplete;
    await dashboard.updateComplete;

    expect(app.shadowRoot!.querySelector('sketchatone-dashboard')).toBe(dashboard);
    expect(dashboard.view).toBe('performance');
    expect(dashboard.shadowRoot!.querySelectorAll('dashboard-panel')).toHaveLength(0);
    expect(dashboard.shadowRoot!.querySelector('performance-chord-view')).not.toBeNull();

    window.history.replaceState(null, '', '/panels?mock=1');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await app.updateComplete;
    await dashboard.updateComplete;

    expect(app.shadowRoot!.querySelector('sketchatone-dashboard')).toBe(dashboard);
    expect(dashboard.view).toBe('dashboard');
    expect(dashboard.shadowRoot!.querySelector('.dashboard-header')).not.toBeNull();
    expect(dashboard.shadowRoot!.querySelector('.performance-header')).toBeNull();
    expect(dashboard.shadowRoot!.querySelector('.performance-footer')).toBeNull();
  });

  it('shows the implemented navigation sections including Panels', async () => {
    const { dashboard } = await mount('/perform?mock=1');
    const header = dashboard.shadowRoot!.querySelector('header')!;
    const nav = header.querySelector('nav')!;
    const buttons = [...nav.querySelectorAll<HTMLAnchorElement>('a')];

    expect(header.querySelector('img')?.alt).toBe('Sketchatone');
    expect(header.querySelector('.performance-section-label')?.textContent).toBe('Perform');
    expect(nav.getAttribute('aria-label')).toBe('Sketchatone navigation');
    expect(buttons.map(button => button.textContent?.trim()))
      .toEqual(['Perform', 'Strum', 'System', 'Controls', 'Chords', 'Panels']);
    expect(buttons[0].getAttribute('aria-current')).toBe('page');
    expect(buttons.map(button => button.getAttribute('href')))
      .toEqual(['/perform?mock=1', '/strum-settings?mock=1', '/system?mock=1', '/actions?mock=1', '/chords?mock=1', '/panels?mock=1']);
    expect(dashboard.shadowRoot!.querySelector('main performance-chord-view')).not.toBeNull();
    expect(dashboard.shadowRoot!.querySelector('footer')?.textContent).toContain('Mock preview');
  });

  it.each(['desktop', 'mobile'])('opens Panels from %s navigation and returns without reconnecting', async surface => {
    const connect = vi.spyOn(MockStrummerClient.prototype, 'connect');
    const { app, dashboard } = await mount('/perform?mock=1');
    const root = dashboard.shadowRoot!;
    if (surface === 'desktop') {
      root.querySelector<HTMLAnchorElement>('.performance-nav a[href="/panels?mock=1"]')!.click();
    } else {
      const menu = root.querySelector<ActionMenu>('.performance-menu-toggle')!;
      menu.value = 'Panels';
      menu.dispatchEvent(new Event('change'));
    }
    await app.updateComplete;
    await dashboard.updateComplete;
    expect(window.location.pathname).toBe('/panels');
    expect(dashboard.view).toBe('dashboard');
    expect(root.querySelectorAll('dashboard-panel').length).toBeGreaterThan(1);
    root.querySelector<HTMLAnchorElement>('.panels-navigation a[href="/perform?mock=1"]')!.click();
    await app.updateComplete;
    await dashboard.updateComplete;
    expect(window.location.pathname).toBe('/perform');
    expect(window.location.search).toBe('?mock=1');
    expect(app.shadowRoot!.querySelector('sketchatone-dashboard')).toBe(dashboard);
    expect(dashboard.view).toBe('performance');
    expect(connect).toHaveBeenCalledOnce();
  });

  it('uses a standard Spectrum mobile navigation menu with the same implemented sections', async () => {
    const { dashboard } = await mount('/perform?mock=1');
    const root = dashboard.shadowRoot!;
    const toggle = root.querySelector<ActionMenu>('sp-action-menu.performance-menu-toggle')!;
    const items = [...toggle.querySelectorAll('sp-menu-item')];
    expect(toggle.label).toBe('Navigation: Perform');
    expect(toggle.hasAttribute('quiet')).toBe(true);
    expect(toggle.hasAttribute('force-popover')).toBe(true);
    expect(toggle.previousElementSibling?.classList.contains('performance-appearance')).toBe(true);
    expect(items.map(item => item.textContent?.trim())).toEqual(['Perform', 'Strum', 'System', 'Controls', 'Chords', 'Panels']);
    expect(items[0].getAttribute('aria-current')).toBe('page');
    expect(items[0].disabled).toBe(false);
    expect(items[1].disabled).toBe(false);
    expect(items[2].disabled).toBe(false);
    expect(items[3].disabled).toBe(false);
    expect(items.every(item => !item.disabled)).toBe(true);
    toggle.open = true;
    window.dispatchEvent(new Event('resize'));
    expect(toggle.open).toBe(false);
  });

  it.each([
    ['/perform', 'Perform', 'performance'],
    ['/strum-settings', 'Strum', 'strum-settings'],
    ['/system', 'System', 'system'],
    ['/actions', 'Controls', 'actions'],
    ['/chords', 'Chords', 'chords'],
  ])('loads %s with a matching heading and selected desktop/mobile navigation', async (path, label, view) => {
    const { dashboard } = await mount(`${path}?mock=1`);
    const root = dashboard.shadowRoot!;
    expect(dashboard.view).toBe(view);
    expect(root.querySelector('.performance-section-label')?.textContent).toBe(label);
    expect(root.querySelector('.performance-nav [aria-current="page"]')?.textContent?.trim()).toBe(label);
    expect(root.querySelector('.performance-menu-toggle [aria-current="page"]')?.textContent?.trim()).toBe(label);
  });

  it.each(['desktop', 'mobile'])('matches every %s navigation button to its own route without reconnecting', async surface => {
    const connect = vi.spyOn(MockStrummerClient.prototype, 'connect');
    const { app, dashboard } = await mount('/perform?mock=1&compact=1');
    const root = dashboard.shadowRoot!;
    for (const [section, label] of [
      ['strum-settings', 'Strum'], ['system', 'System'],
      ['actions', 'Controls'], ['chords', 'Chords'], ['perform', 'Perform'],
    ]) {
      if (surface === 'desktop') {
        [...root.querySelectorAll<HTMLAnchorElement>('.performance-nav a')]
          .find(button => button.textContent?.trim() === label)!.click();
      } else {
        const menu = root.querySelector<ActionMenu>('.performance-menu-toggle')!;
        menu.value = label;
        menu.dispatchEvent(new Event('change'));
      }
      await app.updateComplete;
      await dashboard.updateComplete;
      expect(window.location.pathname).toBe(`/${section}`);
      expect(window.location.search).toBe('?mock=1&compact=1');
      expect(root.querySelector('.performance-section-label')?.textContent).toBe(label);
      expect(app.shadowRoot!.querySelector('sketchatone-dashboard')).toBe(dashboard);
    }
    expect(connect).toHaveBeenCalledOnce();
  });

  it('shares live tablet Diagnostics data in System without replacing the connection or Perform controls', async () => {
    vi.useFakeTimers();
    const combinedEvents = vi.spyOn(StrummerWebSocketClient.prototype, 'onCombinedEvent');
    const connect = vi.spyOn(MockStrummerClient.prototype, 'connect');
    const { app, dashboard } = await mount('/perform?mock=1');
    const root = dashboard.shadowRoot!;
    const chordView = root.querySelector('performance-chord-view')!;
    await chordView.updateComplete;
    chordView.shadowRoot!.querySelector<ActionButton>('.layouts sp-action-button')!.click();
    await chordView.updateComplete;
    const nav = root.querySelector('nav')!;
    nav.querySelectorAll<HTMLAnchorElement>('a')[2].click();
    await app.updateComplete;
    await dashboard.updateComplete;
    expect(window.location.pathname).toBe('/system');
    expect(root.querySelector('.performance-section-label')?.textContent).toBe('System');
    expect(chordView.hidden).toBe(true);
    expect(root.querySelector('.performance-live-strum')).toBeNull();
    expect(root.querySelectorAll('dashboard-panel')).toHaveLength(0);
    const systemTabs = root.querySelectorAll<Tab>('.performance-system-tabs sp-tab');
    systemTabs[2].click();
    await dashboard.updateComplete;
    const tabs = [...root.querySelectorAll<Tab>('.performance-diagnostics-tabs sp-tab')];
    expect(tabs.map(tab => tab.textContent?.trim())).toEqual(['Pad', 'Stylus', 'Events']);
    expect(tabs.map(tab => tab.selected)).toEqual([true, false, false]);
    const strum = root.querySelector<StrumVisualizer>('.performance-diagnostics strum-visualizer')!;
    expect(strum.mode).toBe('tablet');
    expect(strum.socketMode).toBe(true);
    expect(strum.notes.length).toBeGreaterThan(0);

    const data: CombinedEventData = {
      x: 0.25, y: 0.75, pressure: 0.5, tiltX: 0.2, tiltY: 0.3, tiltXY: 0.36,
      primaryButtonPressed: true, secondaryButtonPressed: false,
      state: 'contact', timestamp: Date.now(), auxCodes: [1],
      strum: {
        type: 'strum', notes: [{ note: { notation: 'C', octave: 4, midiNote: 60 }, velocity: 95 }],
        velocity: 95, timestamp: Date.now(),
      },
    };
    combinedEvents.mock.calls[0][0](data);
    await dashboard.updateComplete;
    expect(strum.externalTabletData).toMatchObject({ x: 0.25, y: 0.75, pressure: 0.5 });
    expect(strum.externalPressedButtons.has(1)).toBe(true);
    expect([...root.querySelectorAll('.performance-diagnostics .data-label')].map(label => label.textContent))
      .toEqual(['X', 'Y', 'Btn']);

    tabs[1].click();
    await dashboard.updateComplete;
    expect(tabs.map(tab => tab.selected)).toEqual([false, true, false]);
    expect(root.querySelector('.performance-diagnostics strum-visualizer')).toBeNull();
    const tablet = root.querySelector<TabletVisualizer>('.performance-diagnostics tablet-visualizer')!;
    expect(tablet.mode).toBe('tilt');
    expect(tablet.externalTabletData).toEqual(strum.externalTabletData);
    expect([...root.querySelectorAll('.performance-diagnostics .data-label')].map(label => label.textContent))
      .toEqual(['Pressure', 'Tilt X', 'Tilt Y']);

    tabs[2].click();
    await dashboard.updateComplete;
    const events = root.querySelector<StrumEventsDisplay>('.performance-diagnostics strum-events-display')!;
    expect(events.events).toHaveLength(1);
    expect(events.events[0]).toMatchObject({ x: data.x, pressure: data.pressure });
    expect(events.lastStrumEvent).toEqual(data.strum);
    expect(events.deviceInfo).toEqual({ packetCount: 1, isMock: true, isTranslated: true });
    combinedEvents.mock.calls[0][0]({ ...data, x: 0.8 });
    await dashboard.updateComplete;
    expect(events.events).toHaveLength(2);
    expect(events.deviceInfo?.packetCount).toBe(2);
    systemTabs[0].click();
    await dashboard.updateComplete;
    expect(root.querySelector('.performance-diagnostics')?.hasAttribute('hidden')).toBe(true);
    expect(root.querySelector('.performance-diagnostics-tabs')).toBeNull();
    systemTabs[2].click();
    await dashboard.updateComplete;
    expect(root.querySelectorAll<Tab>('.performance-diagnostics-tabs sp-tab')[2].selected).toBe(true);
    expect(root.querySelector('.performance-diagnostics strum-events-display')).toBe(events);
    expect(events.events).toHaveLength(2);

    nav.querySelectorAll<HTMLAnchorElement>('a')[0].click();
    await app.updateComplete;
    await dashboard.updateComplete;
    expect(root.querySelector('.performance-section-label')?.textContent).toBe('Perform');
    expect(root.querySelector('performance-chord-view')).toBe(chordView);
    expect(chordView.hidden).toBe(false);
    expect(chordView.shadowRoot!.querySelector('.grid')?.getAttribute('style')).toBe('--chord-columns: 1');
    expect(root.querySelector('.performance-live-strum')).not.toBeNull();
    expect(root.querySelector('.performance-diagnostics')).toBeNull();
    expect(connect).toHaveBeenCalledOnce();
  });

  it('exposes four Strum tabs with combined Settings wired to the existing mode and release config handlers', async () => {
    vi.useFakeTimers();
    const updateConfig = vi.spyOn(MockStrummerClient.prototype, 'updateConfig');
    const { app, dashboard } = await mount('/perform?mock=1');
    const root = dashboard.shadowRoot!;
    root.querySelectorAll<HTMLAnchorElement>('.performance-nav a')[1].click();
    await app.updateComplete;
    await dashboard.updateComplete;
    expect(root.querySelector('.performance-section-label')?.textContent).toBe('Strum');
    expect(root.querySelector('performance-chord-view')?.hidden).toBe(true);
    const tabs = [...root.querySelectorAll<Tab>('.performance-settings-tabs sp-tab')];
    expect(tabs.map(tab => tab.textContent?.trim()))
      .toEqual(['Velocity', 'Duration', 'Pitch Bend', 'Settings']);
    expect(tabs.map(tab => tab.selected)).toEqual([true, false, false, false]);
    expect(root.querySelector('.performance-settings-tabs sp-menu-item[value="slide"]')).toBeNull();
    for (const [index, key] of ['noteVelocity', 'noteDuration', 'pitchBend'].entries()) {
      tabs[index].click();
      await dashboard.updateComplete;
      const curve = root.querySelector('curve-visualizer')!;
      expect(curve.parameterKey).toBe(key);
      await curve.updateComplete;
      expect(curve.shadowRoot!.querySelector('.curve-meta')).toBeNull();
      const controlLabel = ['Note velocity controlled by', 'Note duration controlled by', 'Pitch bend controlled by'][index];
      expect(curve.shadowRoot!.querySelector(`[aria-label="${controlLabel}"]`)).not.toBeNull();
      expect(curve.shadowRoot!.querySelector('.control-selector-top sp-field-label')?.textContent?.trim()).toBe(controlLabel);
      curve.dispatchEvent(new CustomEvent('config-change', {
        detail: { [`${key}.multiplier`]: 1.5 }, bubbles: true, composed: true,
      }));
      curve.dispatchEvent(new CustomEvent('control-change', {
        detail: { parameterKey: key, control: 'tiltX' }, bubbles: true, composed: true,
      }));
      await dashboard.updateComplete;
      expect(updateConfig).toHaveBeenCalledWith(`strummer.${key}.multiplier`, 1.5);
      expect(updateConfig).toHaveBeenCalledWith(`strummer.${key}.control`, 'tiltX');
      expect(curve.config.multiplier).toBe(1.5);
      expect(curve.control).toBe('tiltX');
    }
    const change = async (label: string, value: string, scope = '.performance-settings-content') => {
      const field = root.querySelector<NumberField | Picker>(
        `${scope} [aria-label="${label}"]`
      )!;
      if (field instanceof NumberField) field.value = Number(value);
      else field.value = value;
      field.dispatchEvent(new Event('change', { bubbles: true }));
      await dashboard.updateComplete;
    };
    tabs[3].click();
    await dashboard.updateComplete;
    const shared = root.querySelector('.shared-settings')!;
    expect(shared.getAttribute('aria-label')).toBe('Mode and common settings');
    expect(shared.querySelector('h3')).toBeNull();
    expect(shared.querySelector('[aria-label="MIDI Channel"]')).not.toBeNull();
    expect(shared.querySelector('[title="Reverse Direction"]')).not.toBeNull();
    expect(shared.querySelector('[aria-label="Pressure Threshold"]')).toBeNull();
    expect(shared.querySelector('[aria-label="Mode"]')).not.toBeNull();
    expect([...shared.querySelectorAll('.setting-row')].map(row => row.querySelector('sp-field-label')?.textContent))
      .toEqual(['MIDI Channel', 'Reverse Direction', 'Mode']);
    expect(shared.nextElementSibling?.matches('hr.strum-settings-divider')).toBe(true);
    expect(shared.nextElementSibling?.nextElementSibling?.classList.contains('mode-settings')).toBe(true);
    await change('Pressure Threshold', '0.2');
    expect(updateConfig).toHaveBeenCalledWith('strummer.strumming.pressureThreshold', 0.2);
    await change('Mode', 'slide');
    expect(updateConfig).toHaveBeenCalledWith('strummer.mode', 'slide');
    expect(root.querySelector('[aria-label="Max Bend (semitones)"]')).not.toBeNull();
    expect(root.querySelector('[aria-label="Pressure Buffer Size"]')).toBeNull();
    expect(root.querySelector('[aria-label="Upper Note Spread"]')).toBeNull();
    expect(root.querySelector('.shared-settings')).toBe(shared);
    expect(shared.querySelector('[aria-label="MIDI Channel"]')).not.toBeNull();
    expect(shared.querySelector('[title="Reverse Direction"]')).not.toBeNull();
    await change('Pressure Threshold', '0.3');
    expect(updateConfig).toHaveBeenCalledWith('strummer.slide.pressureThreshold', 0.3);
    await change('MIDI Channel', '2');
    expect(updateConfig).toHaveBeenCalledWith('strummer.strumming.midiChannel', 2);
    await change('Mode', 'strum');
    expect(root.querySelector<NumberField>('[aria-label="Pressure Threshold"]')?.value).toBe(0.2);
    expect(root.querySelector('[aria-label="Pressure Buffer Size"]')).not.toBeNull();
    expect(root.querySelector('[aria-label="Max Bend (semitones)"]')).toBeNull();
    await change('Mode', 'slide');
    expect(root.querySelector<NumberField>('[aria-label="Pressure Threshold"]')?.value).toBe(0.3);
    const reverse = root.querySelector<Switch>('sp-switch[title="Reverse Direction"]')!;
    reverse.checked = true;
    reverse.dispatchEvent(new Event('change', { bubbles: true }));
    expect(updateConfig).toHaveBeenCalledWith('strummer.strumming.invertX', true);

    expect(root.querySelector('.performance-settings-content')?.getAttribute('aria-label')).toBe('Settings');
    expect(root.querySelector('.performance-strum-release h2')?.textContent).toBe('Strum Release');
    const release = root.querySelector<ActionButton>('[label="Enable strum release"]')!;
    const previousActive = release.selected;
    release.click();
    await dashboard.updateComplete;
    expect(updateConfig).toHaveBeenCalledWith('strummer.strumRelease.active', !previousActive);
    expect(release.selected).toBe(!previousActive);
    await change('MIDI Note', '40');
    expect(updateConfig).toHaveBeenCalledWith('strummer.strumRelease.midiNote', 40);
    await change('MIDI Channel', '5', '.performance-strum-release');
    expect(updateConfig).toHaveBeenCalledWith('strummer.strumRelease.midiChannel', 5);
    expect(root.querySelector<NumberField>('.shared-settings [aria-label="MIDI Channel"]')?.value).toBe(2);

    tabs[3].click();
    await dashboard.updateComplete;
    await change('Max Bend (semitones)', '12');
    await change('Pressure Modulation', 'cc');
    expect(updateConfig).toHaveBeenCalledWith('strummer.slide.maxBendSemitones', 12);
    expect(root.querySelector('[aria-label="CC Preset"]')).not.toBeNull();
    await change('CC Number', '13');
    expect(updateConfig).toHaveBeenCalledWith('strummer.slide.pressureModulation.ccNumber', 13);
    expect(root.querySelector<HTMLSelectElement>('[aria-label="CC Preset"]')?.value).toBe('');
    await change('Modulation Max', '100');
    expect(updateConfig).toHaveBeenCalledWith('strummer.slide.pressureModulation.maxValue', 100);
    await change('Pressure Modulation', 'none');
    expect(root.querySelector('[aria-label="CC Number"]')).toBeNull();
    expect(root.querySelector('[aria-label="Modulation Max"]')).toBeNull();

    root.querySelectorAll<HTMLAnchorElement>('.performance-nav a')[0].click();
    await app.updateComplete;
    await dashboard.updateComplete;
    root.querySelectorAll<HTMLAnchorElement>('.performance-nav a')[1].click();
    await app.updateComplete;
    await dashboard.updateComplete;
    expect(root.querySelectorAll<Tab>('.performance-settings-tabs sp-tab')[3].selected).toBe(true);
    expect(root.querySelector<Picker>('[aria-label="Mode"]')?.value).toBe('slide');
    expect(root.querySelector('[aria-label="Max Bend (semitones)"]')).not.toBeNull();
  });

  it('retains the original six settings panels and their compact curve layout', async () => {
    const visibility = loadPanelVisibility();
    savePanelVisibility({
      ...visibility, noteVelocity: true, noteDuration: true, pitchBend: true,
      strummingSettings: true, strumRelease: true, slide: true,
    });
    const { dashboard } = await mount('/panels?mock=1&compact=1');
    const root = dashboard.shadowRoot!;
    for (const [id, label] of [
      ['noteVelocity', 'Velocity'], ['noteDuration', 'Duration'], ['pitchBend', 'Pitch'],
      ['strummingSettings', 'Strumming'], ['strumRelease', 'Release'], ['slide', 'Slide'],
    ]) {
      root.querySelector<HTMLButtonElement>(`.compact-nav-item[title="${label}"]`)!.click();
      await dashboard.updateComplete;
      const panel = root.querySelector('dashboard-panel')!;
      expect(panel.panelId).toBe(id);
      expect(panel.closable).toBe(true);
      if (id === 'strumRelease') expect(panel.hasActiveControl).toBe(true);
      if (id === 'slide') expect(panel.querySelector('[aria-label="Pressure Modulation"]')).not.toBeNull();
      for (const curve of root.querySelectorAll('curve-visualizer')) {
        expect(curve.compact).toBe(true);
        await curve.updateComplete;
        expect(curve.shadowRoot!.querySelector('.curve-meta')?.textContent)
          .toBe(`Label: ${curve.label} | Control: ${curve.control}`);
      }
    }
  });

  it('loads /system with a combined MIDI tab wired to the existing live input and device handlers', async () => {
    vi.useFakeTimers();
    const midiEvents = vi.spyOn(StrummerWebSocketClient.prototype, 'onMidiInput');
    const deviceEvents = vi.spyOn(StrummerWebSocketClient.prototype, 'onMidiDevices');
    const updateConfig = vi.spyOn(MockStrummerClient.prototype, 'updateConfig');
    const refresh = vi.spyOn(MockStrummerClient.prototype, 'requestMidiDevices');
    const { dashboard } = await mount('/system?mock=1');
    const root = dashboard.shadowRoot!;
    expect(dashboard.view).toBe('system');
    expect(root.querySelector('.performance-section-label')?.textContent).toBe('System');
    expect(root.querySelector('performance-chord-view')?.hidden).toBe(true);
    expect(root.querySelectorAll('dashboard-panel')).toHaveLength(0);
    expect(root.querySelector('.performance-live-strum')).toBeNull();
    const tabs = [...root.querySelectorAll<Tab>('.performance-system-tabs sp-tab')];
    expect(tabs.map(tab => tab.textContent?.trim())).toEqual(['MIDI', 'Networking', 'Diagnostics']);
    expect(tabs.map(tab => tab.selected)).toEqual([true, false, false]);
    const midi = root.querySelector('#performance-system-tabs-devices-panel')!;
    expect(midi.querySelector('midi-devices-config')).not.toBeNull();
    expect(midi.querySelector('.performance-midi-input h2')?.textContent).toBe('MIDI Input');
    expect(midi.querySelector('.midi-panel-content')).not.toBeNull();
    expect(root.querySelector('#performance-system-tabs-input-panel')).toBeNull();
    midiEvents.mock.calls[0][0]({
      notes: ['C4', 'E4'], portName: 'Keyboard', availablePorts: [{ id: 1, name: 'Keyboard' }],
    });
    await dashboard.updateComplete;
    expect(root.querySelector('.performance-system .midi-notes-value')?.textContent).toBe('C4, E4');
    expect(root.querySelector('.performance-system .midi-source')?.textContent).toBe('from: Keyboard');
    const mode = root.querySelector<HTMLSelectElement>('.performance-system [aria-label="Input Mode"]')!;
    mode.value = 'majorScale';
    mode.dispatchEvent(new Event('change', { bubbles: true }));
    await dashboard.updateComplete;
    expect(updateConfig).toHaveBeenCalledWith('midi.inputMode', 'majorScale');
    expect(mode.value).toBe('majorScale');
    tabs[0].click();
    await dashboard.updateComplete;
    const devices = root.querySelector('midi-devices-config')!;
    deviceEvents.mock.calls[0][0]({
      inputPorts: [{ id: 1, name: 'Keyboard' }], outputPorts: [{ id: 2, name: 'Synth' }],
      currentInputPorts: [1], currentOutputPort: 2,
      passthroughConnections: [{ inputPort: 1, outputPort: 2 }], loopbackInputPortIds: [1],
    });
    await dashboard.updateComplete;
    expect(devices.inputPorts).toEqual([{ id: 1, name: 'Keyboard' }]);
    expect(devices.outputPorts).toEqual([{ id: 2, name: 'Synth' }]);
    expect(devices.currentInputPorts).toEqual([1]);
    expect(devices.currentOutputPort).toBe(2);
    expect(devices.passthroughConnections).toEqual([{ inputPort: 1, outputPort: 2 }]);
    expect(devices.loopbackInputPortIds).toEqual([1]);
    const refreshCount = refresh.mock.calls.length;
    devices.dispatchEvent(new CustomEvent('refresh-devices', { bubbles: true, composed: true }));
    expect(refresh).toHaveBeenCalledTimes(refreshCount + 1);
    devices.dispatchEvent(new CustomEvent('apply-devices', {
      detail: { inputPorts: [], outputPort: 3, passthroughConnections: [] },
      bubbles: true, composed: true,
    }));
    expect(updateConfig).toHaveBeenCalledWith('midi.midiInputId', []);
    expect(updateConfig).toHaveBeenCalledWith('midi.midiOutputId', 3);
    expect(updateConfig).toHaveBeenCalledWith('midi.midiPassthrough', []);
    tabs[1].click();
    await dashboard.updateComplete;
    expect(midi.hasAttribute('hidden')).toBe(true);
    tabs[0].click();
    await dashboard.updateComplete;
    expect(midi.hasAttribute('hidden')).toBe(false);
    expect(root.querySelector('.performance-system .midi-notes-value')?.textContent).toBe('C4, E4');
    expect(root.querySelector<Picker>('.performance-system [aria-label="Input Mode"]')?.value).toBe('majorScale');
    expect(root.querySelector('midi-devices-config')).toBe(devices);
  });

  it('navigates between /perform and /system without replacing the dashboard or reconnecting', async () => {
    const connect = vi.spyOn(StrummerWebSocketClient.prototype, 'connect').mockImplementation(() => {});
    const connections = vi.spyOn(StrummerWebSocketClient.prototype, 'onConnectionStateChange');
    const { app, dashboard } = await mount('/perform?compact=1');
    connections.mock.calls[0][0]('connected');
    await app.updateComplete;
    await dashboard.updateComplete;
    const chordView = dashboard.shadowRoot!.querySelector('performance-chord-view');
    const navigate = async (index: number) => {
      dashboard.shadowRoot!.querySelectorAll<HTMLAnchorElement>('.performance-nav a')[index].click();
      await app.updateComplete;
      await dashboard.updateComplete;
    };
    await navigate(2);
    expect(window.location.pathname).toBe('/system');
    expect(window.location.search).toBe('?compact=1');
    expect(dashboard.view).toBe('system');
    expect(app.shadowRoot!.querySelector('sketchatone-dashboard')).toBe(dashboard);
    expect(connect).toHaveBeenCalledOnce();
    await navigate(1);
    expect(window.location.pathname).toBe('/strum-settings');
    expect(dashboard.shadowRoot!.querySelector('.performance-section-label')?.textContent).toBe('Strum');
    await navigate(0);
    expect(dashboard.shadowRoot!.querySelector('performance-chord-view')).toBe(chordView);
    window.history.replaceState(null, '', '/system?compact=1');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await app.updateComplete;
    await dashboard.updateComplete;
    expect(dashboard.view).toBe('system');
    expect(connect).toHaveBeenCalledOnce();
  });

  it('keeps networking drafts when changing System tabs without applying networking', async () => {
    const settings = vi.spyOn(MockStrummerClient.prototype, 'requestNetworkSettings');
    const status = vi.spyOn(MockStrummerClient.prototype, 'requestNetworkStatus');
    const apply = vi.spyOn(MockStrummerClient.prototype, 'applyNetworkSettings');
    const connect = vi.spyOn(MockStrummerClient.prototype, 'connect');
    const { app, dashboard } = await mount('/system?mock=1');
    const panel = dashboard.shadowRoot!.querySelector('network-settings-panel')!;
    await panel.updateComplete;
    expect(dashboard.view).toBe('system');
    expect(dashboard.shadowRoot!.querySelector('.performance-section-label')?.textContent).toBe('System');
    expect(panel.client).toBeInstanceOf(MockStrummerClient);
    expect(settings).toHaveBeenCalled();
    expect(status).toHaveBeenCalled();
    expect(panel.shadowRoot!.querySelector('.editor')).not.toBeNull();
    expect(apply).not.toHaveBeenCalled();
    const tabs = dashboard.shadowRoot!.querySelectorAll<Tab>('.performance-system-tabs sp-tab');
    tabs[1].click();
    await dashboard.updateComplete;
    const hotspot = panel.shadowRoot!.querySelector<HTMLInputElement>('#hotspot-ssid')!;
    hotspot.value = 'Draft hotspot';
    hotspot.dispatchEvent(new Event('input', { bubbles: true }));
    await panel.updateComplete;
    tabs[2].click();
    await dashboard.updateComplete;
    expect(window.location.pathname).toBe('/system');
    expect(window.location.search).toBe('?mock=1');
    expect(dashboard.shadowRoot!.querySelector('network-settings-panel')).toBe(panel);
    tabs[1].click();
    await dashboard.updateComplete;
    expect(hotspot.value).toBe('Draft hotspot');
    expect(connect).toHaveBeenCalledOnce();
    expect(apply).not.toHaveBeenCalled();
    expect(app.shadowRoot!.querySelector('sketchatone-dashboard')).toBe(dashboard);
  });

  it('loads /actions with working rule/group editors, preserved tab drafts, and device-button handlers', async () => {
    vi.useFakeTimers();
    const update = vi.spyOn(MockStrummerClient.prototype, 'updateConfig');
    const detect = vi.spyOn(StrummerWebSocketClient.prototype, 'setButtonDetection').mockImplementation(() => {});
    const { dashboard } = await mount('/actions?mock=1');
    const root = dashboard.shadowRoot!;
    expect(dashboard.view).toBe('actions');
    expect(root.querySelector('.performance-section-label')?.textContent).toBe('Controls');
    const tabs = [...root.querySelectorAll<Tab>('.performance-actions-tabs sp-tab')];
    expect(tabs.map(tab => tab.textContent?.trim())).toEqual(['Actions', 'Groups', 'Device Buttons']);
    expect(root.querySelector('.performance-actions chord-progression-creator')).toBeNull();
    expect(root.querySelector('.performance-actions chord-mode-editor')).toBeNull();
    const actions = root.querySelector<ActionRulesConfigComponent>('#actions-config')!;
    const groups = root.querySelector<ActionRulesConfigComponent>('#groups-config')!;
    await actions.updateComplete;
    await groups.updateComplete;
    expect(actions.mode).toBe('actions');
    expect(groups.mode).toBe('groups');
    expect(actions.chordModes).toHaveProperty('major');
    expect(actions.knownAuxCodes).toEqual(groups.knownAuxCodes);
    const ruleCount = actions.config!.rules.length;
    const addAction = root.querySelector<ActionButton>('.performance-actions-editor-toolbar .add-action')!;
    expect(addAction.quiet).toBe(true);
    expect(addAction.querySelector('sp-icon-add[slot="icon"][aria-hidden="true"]')).not.toBeNull();
    expect(addAction.textContent?.trim()).toBe('Add Action');
    addAction.click();
    await actions.updateComplete;
    await dashboard.updateComplete;
    expect(root.querySelector('.performance-actions-editor-toolbar span')?.textContent).toBe('Add Action');
    expect(root.querySelector('[label="Back to actions"]')).not.toBeNull();
    tabs[1].click();
    await dashboard.updateComplete;
    tabs[0].click();
    await dashboard.updateComplete;
    expect(actions.shadowRoot!.querySelector('.form-view')).not.toBeNull();
    actions.shadowRoot!.querySelector<HTMLElement>('.form-actions sp-button[variant="accent"]')!.click();
    await actions.updateComplete;
    await dashboard.updateComplete;
    expect(update).toHaveBeenCalledWith('strummer.actionRules', expect.objectContaining({
      rules: expect.any(Array),
    }));
    expect(actions.config!.rules).toHaveLength(ruleCount + 1);
    tabs[1].click();
    await dashboard.updateComplete;
    const groupCount = groups.config!.groups.length;
    root.querySelector<ActionButton>('.performance-actions-editor-toolbar sp-action-button')!.click();
    await groups.updateComplete;
    await dashboard.updateComplete;
    const name = groups.shadowRoot!.querySelector<Textfield>('sp-textfield[placeholder="e.g., Main Chords"]')!;
    name.value = 'Test Group';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    groups.shadowRoot!.querySelector<HTMLElement>('.group-buttons .button-chip')!.click();
    await groups.updateComplete;
    groups.shadowRoot!.querySelector<HTMLElement>('.form-actions sp-button[variant="accent"]')!.click();
    await groups.updateComplete;
    await dashboard.updateComplete;
    expect(groups.config!.groups).toHaveLength(groupCount + 1);
    expect(groups.config!.groups.some(group => group.name === 'Test Group')).toBe(true);
    tabs[2].click();
    await dashboard.updateComplete;
    const device = root.querySelector('device-buttons-panel')!;
    device.dispatchEvent(new CustomEvent('toggle-button-detection', {
      detail: { enabled: true }, bubbles: true, composed: true,
    }));
    expect(detect).toHaveBeenCalledWith(true);
    device.dispatchEvent(new CustomEvent('update-config', {
      detail: { path: 'deviceButtons.buttons', value: [{ code: 99, name: 'Footswitch' }] },
      bubbles: true, composed: true,
    }));
    await dashboard.updateComplete;
    expect(update).toHaveBeenCalledWith('deviceButtons.buttons', [{ code: 99, name: 'Footswitch' }]);
    expect(device.buttons).toEqual([{ code: 99, name: 'Footswitch' }]);
  });

  it('shares the progression editor config handler and preserves its draft between Chords tabs and Controls', async () => {
    const update = vi.spyOn(MockStrummerClient.prototype, 'updateConfig');
    const connect = vi.spyOn(MockStrummerClient.prototype, 'connect');
    const { app, dashboard } = await mount('/chords?mock=1');
    const root = dashboard.shadowRoot!;
    const tabs = root.querySelectorAll<Tab>('.performance-chords-tabs sp-tab');
    expect([...tabs].map(tab => tab.textContent?.trim())).toEqual(['Progressions', 'Harmonics']);
    expect(root.querySelector('.performance-actions')?.hasAttribute('hidden')).toBe(true);
    const creator = root.querySelector('chord-progression-creator')!;
    await creator.updateComplete;
    expect(Object.keys(creator.chordProgressions).length).toBeGreaterThan(0);
    const name = creator.shadowRoot!.querySelector<Textfield>('sp-textfield')!;
    name.value = 'Test progression';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    creator.shadowRoot!.querySelector<HTMLElement>('.add-chord')!.click();
    await creator.updateComplete;
    tabs[1].click();
    await dashboard.updateComplete;
    root.querySelector<HTMLAnchorElement>('.performance-nav a[href="/actions?mock=1"]')!.click();
    await app.updateComplete;
    await dashboard.updateComplete;
    expect(root.querySelector('.performance-chords')?.hasAttribute('hidden')).toBe(true);
    root.querySelector<HTMLAnchorElement>('.performance-nav a[href="/chords?mock=1"]')!.click();
    await app.updateComplete;
    await dashboard.updateComplete;
    expect(tabs[1].selected).toBe(true);
    tabs[0].click();
    await dashboard.updateComplete;
    expect(root.querySelector('chord-progression-creator')).toBe(creator);
    expect(name.value).toBe('Test progression');
    expect(creator.shadowRoot!.querySelectorAll('.chord-chip')).toHaveLength(1);
    expect(app.shadowRoot!.querySelector('sketchatone-dashboard')).toBe(dashboard);
    expect(connect).toHaveBeenCalledOnce();
    creator.shadowRoot!.querySelector<HTMLElement>('.save-progression')!.click();
    await creator.updateComplete;
    await dashboard.updateComplete;
    expect(update).toHaveBeenCalledWith('strummer.chordProgressions', expect.objectContaining({
      'Test progression': ['C'],
    }));
    expect(root.querySelector<ActionRulesConfigComponent>('#actions-config')!.chordProgressions)
      .toHaveProperty('Test progression', ['C']);
    expect(root.querySelector<ActionRulesConfigComponent>('#groups-config')!.chordProgressions)
      .toHaveProperty('Test progression', ['C']);
  });

  it('edits harmonic lists through the existing config path and shares saved lists with Perform', async () => {
    const update = vi.spyOn(MockStrummerClient.prototype, 'updateConfig');
    const { app, dashboard } = await mount('/chords?mock=1');
    const root = dashboard.shadowRoot!;
    const tabs = root.querySelectorAll<Tab>('.performance-chords-tabs sp-tab');
    tabs[1].click();
    await dashboard.updateComplete;
    const editor = root.querySelector('chord-mode-editor')!;
    await editor.updateComplete;
    editor.shadowRoot!.querySelector<HTMLElement>('[label="New harmonic chord list"]')!.click();
    await editor.updateComplete;
    const name = editor.shadowRoot!.querySelector<Textfield>('#mode-name')!;
    name.value = 'Custom harmony';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    editor.shadowRoot!.querySelector<HTMLElement>('.add-chord')!.click();
    await editor.updateComplete;
    tabs[0].click();
    await dashboard.updateComplete;
    tabs[1].click();
    await dashboard.updateComplete;
    expect(root.querySelector('chord-mode-editor')).toBe(editor);
    expect(name.value).toBe('Custom harmony');
    editor.shadowRoot!.querySelector<HTMLElement>('.save-list')!.click();
    await editor.updateComplete;
    await dashboard.updateComplete;
    expect(update).toHaveBeenCalledWith('strummer.chordModes', expect.objectContaining({
      'Custom harmony': [{ degree: 1, alteration: 0, quality: 'major', extension: 'none', spelling: 'auto' }],
    }));
    expect(root.querySelector<ActionRulesConfigComponent>('#actions-config')!.chordModes).toHaveProperty('Custom harmony');
    root.querySelector<HTMLAnchorElement>('.performance-nav a[href="/perform?mock=1"]')!.click();
    await app.updateComplete;
    await dashboard.updateComplete;
    expect(root.querySelector('performance-chord-view')!.chordModes).toHaveProperty('Custom harmony');
  });

  it('shows live device and MIDI status and does not report stale connections after a disconnect', async () => {
    const connectionEvents = vi.spyOn(StrummerWebSocketClient.prototype, 'onConnectionStateChange');
    const deviceEvents = vi.spyOn(StrummerWebSocketClient.prototype, 'onDeviceStatus');
    const midiEvents = vi.spyOn(StrummerWebSocketClient.prototype, 'onMidiDevices');
    const { dashboard } = await mount('/perform?mock=1');
    const footer = () => dashboard.shadowRoot!.querySelector('footer')!;
    const value = (label: string) => [...footer().querySelectorAll('dl > div')]
      .find(item => item.querySelector('dt')?.textContent === label)?.querySelector('dd')?.textContent;

    expect(value('IP / host')).toBe(window.location.hostname);
    expect(value('Tablet')).toBe('Connected');
    expect(value('MIDI out')).toBe('Not connected');
    expect(value('MIDI in')).toBe('Not connected');
    expect(value('Config')).not.toBe('None');

    midiEvents.mock.calls[0][0]({
      inputPorts: [{ id: 1, name: 'Keyboard' }, { id: 2, name: 'Controller' }],
      outputPorts: [{ id: 0, name: 'Synthesizer' }],
      currentInputPorts: [1, 2], currentOutputPort: 0,
    });
    await dashboard.updateComplete;
    expect(value('MIDI out')).toBe('Synthesizer');
    expect(value('MIDI in')).toBe('Keyboard, Controller');

    deviceEvents.mock.calls[0][0]({
      status: 'disconnected', deviceConnected: false, message: 'Unplugged', timestamp: Date.now(),
    });
    await dashboard.updateComplete;
    expect(value('Tablet')).toBe('Not connected');

    connectionEvents.mock.calls[0][0]('disconnected');
    await dashboard.updateComplete;
    for (const label of ['Tablet', 'MIDI out', 'MIDI in', 'Config']) {
      expect(value(label)).toBe('Unavailable');
    }
    expect(footer().querySelector('sp-textfield')).toBeNull();
    expect(footer().querySelector('.performance-footer-button')).not.toBeNull();
    expect(footer().querySelector('.performance-connection.connected')).toBeNull();
  });

  it('pages the single-line footer between three groups of two items', async () => {
    const midiEvents = vi.spyOn(StrummerWebSocketClient.prototype, 'onMidiDevices');
    const { dashboard } = await mount('/perform?mock=1');
    const footer = dashboard.shadowRoot!.querySelector('footer')!;
    const pages = [...footer.querySelectorAll<HTMLElement>('.performance-footer-page')];
    const back = footer.querySelector<ActionButton>('[aria-label="Previous connection information"]')!;
    const next = footer.querySelector<ActionButton>('[aria-label="Next connection information"]')!;

    expect(pages.map(page => page.hidden)).toEqual([false, true, true]);
    expect(footer.querySelector('sp-icon-chevron-left')).not.toBeNull();
    expect(footer.querySelector('sp-icon-chevron-right')).not.toBeNull();
    expect(pages.map(page => page.getAttribute('aria-label'))).toEqual([
      'Connection information, page 1 of 3',
      'Connection information, page 2 of 3',
      'Connection information, page 3 of 3',
    ]);
    expect(pages[0].querySelector('.performance-connection')).not.toBeNull();
    expect([...pages[0].querySelectorAll('dt')].map(label => label.textContent)).toEqual(['IP / host']);
    expect(back.disabled).toBe(true);
    expect(next.disabled).toBe(false);

    next.click();
    await dashboard.updateComplete;
    expect(pages.map(page => page.hidden)).toEqual([true, false, true]);
    expect([...pages[1].querySelectorAll('dt')].map(label => label.textContent)).toEqual(['MIDI out', 'MIDI in']);
    expect(back.disabled).toBe(false);
    expect(next.disabled).toBe(false);

    const portName = 'Long MIDI device name that should remain available in full';
    midiEvents.mock.calls[0][0]({
      inputPorts: [], outputPorts: [{ id: 0, name: portName }],
      currentInputPorts: [], currentOutputPort: 0,
    });
    await dashboard.updateComplete;
    expect(pages.map(page => page.hidden)).toEqual([true, false, true]);
    expect(pages[1].querySelector('dd')?.textContent).toBe(portName);
    expect(pages[1].querySelector('dd')?.title).toBe(portName);

    next.click();
    await dashboard.updateComplete;
    expect(pages.map(page => page.hidden)).toEqual([true, true, false]);
    expect([...pages[2].querySelectorAll('dt')].map(label => label.textContent)).toEqual(['Tablet', 'Config']);
    expect(back.disabled).toBe(false);
    expect(next.disabled).toBe(true);

    back.click();
    await dashboard.updateComplete;
    expect(pages.map(page => page.hidden)).toEqual([true, false, true]);
    expect(next.disabled).toBe(false);
    back.click();
    await dashboard.updateComplete;
    expect(pages.map(page => page.hidden)).toEqual([false, true, true]);
    expect(back.disabled).toBe(true);
    expect(next.disabled).toBe(false);
  });

  it('expands footer columns on resize while keeping the current pair visible', async () => {
    const { app, dashboard } = await mount('/perform?mock=1');
    const footer = dashboard.shadowRoot!.querySelector('footer')!;
    const pages = [...footer.querySelectorAll<HTMLElement>('.performance-footer-page')];
    const next = footer.querySelector<ActionButton>('.next')!;
    const resize = async (width: number) => {
      vi.stubGlobal('innerWidth', width);
      window.dispatchEvent(new Event('resize'));
      await dashboard.updateComplete;
    };
    next.click();
    await dashboard.updateComplete;
    next.click();
    await dashboard.updateComplete;
    await resize(768);
    expect(pages.map(page => page.hidden)).toEqual([true, true, false]);
    expect(pages[2].getAttribute('aria-label')).toBe('Connection information, page 2 of 2');
    await resize(1200);
    expect(pages.map(page => page.hidden)).toEqual([false, false, false]);
    expect([...footer.querySelectorAll<HTMLElement>('.performance-footer-button')].every(button => button.hidden)).toBe(true);
    await resize(1199);
    expect(pages.map(page => page.hidden)).toEqual([false, false, true]);
    await resize(767);
    expect(pages.map(page => page.hidden)).toEqual([false, true, true]);
    app.remove();
    await resize(1200);
    expect(pages.map(page => page.hidden)).toEqual([false, true, true]);
  });

  it.each(['/', '/index.html'])('automatically connects at %s and replaces the entry route only once connected', async path => {
    const connect = vi.spyOn(StrummerWebSocketClient.prototype, 'connect').mockImplementation(() => {});
    const connections = vi.spyOn(StrummerWebSocketClient.prototype, 'onConnectionStateChange');
    const replace = vi.spyOn(window.history, 'replaceState');
    const { app, dashboard } = await mount(`${path}?target=pi#connect`);
    replace.mockClear();
    expect(window.location.pathname).toBe(path);
    expect(connect).toHaveBeenCalledOnce();
    expect(connect).toHaveBeenCalledWith(`ws://${window.location.hostname}:8081`);
    expect(dashboard.shadowRoot!.querySelector('main sp-textfield')).toBeNull();
    expect(dashboard.shadowRoot!.querySelector('.performance-disconnected')?.textContent)
      .toContain('Checking WebSocket connection');
    expect(dashboard.shadowRoot!.querySelector('footer sp-textfield')).toBeNull();
    connections.mock.calls[0][0]('connecting');
    await app.updateComplete;
    expect(window.location.pathname).toBe(path);
    connections.mock.calls[0][0]('connected');
    await app.updateComplete;
    await dashboard.updateComplete;
    expect(window.location.pathname).toBe('/perform');
    expect(window.location.search).toBe('?target=pi');
    expect(window.location.hash).toBe('#connect');
    expect(replace).toHaveBeenCalledOnce();
    expect(connect).toHaveBeenCalledOnce();
    expect(dashboard.shadowRoot!.querySelector('main sp-textfield')).toBeNull();
    connections.mock.calls[0][0]('disconnected');
    await app.updateComplete;
    await dashboard.updateComplete;
    expect(window.location.pathname).toBe('/perform');
    expect(dashboard.shadowRoot!.querySelector('main sp-textfield')).not.toBeNull();
  });

  it('routes a connected mock entry directly to Perform', async () => {
    const { dashboard } = await mount('/?mock=1');
    expect(window.location.pathname).toBe('/perform');
    expect(window.location.search).toBe('?mock=1');
    expect(dashboard.view).toBe('performance');
    expect(dashboard.shadowRoot!.querySelector('.performance-disconnected')).toBeNull();
  });

  it.each(['/perform', '/strum-settings', '/system', '/actions', '/chords'])(
    'connects from the disconnected body at %s and gates navigation without changing routes', async path => {
      const connect = vi.spyOn(StrummerWebSocketClient.prototype, 'connect').mockImplementation(() => {});
      const connectionEvents = vi.spyOn(StrummerWebSocketClient.prototype, 'onConnectionStateChange');
      const { dashboard } = await mount(path);
      const root = dashboard.shadowRoot!;
      expect(root.querySelector('main sp-textfield')).toBeNull();
      connectionEvents.mock.calls[0][0]('error');
      await dashboard.updateComplete;
      const url = 'wss://strummer.example:9443';
      const field = root.querySelector<Textfield>('main sp-textfield[aria-label="WebSocket server URL"]')!;
      expect(field.getAttribute('aria-label')).toBe('WebSocket server URL');
      expect(field.value).toBe(`ws://${window.location.hostname}:8081`);
      expect(root.textContent).not.toContain('Connecting to backend');
      expect(root.querySelector('.performance-disconnected')?.textContent).toContain('Not connected');
      expect(root.querySelector('.performance-disconnected')?.textContent).toContain('Connect to Sketchatone');
      expect(root.querySelector<HTMLElement>('.performance-connected-content')!.hidden).toBe(true);
      expect(root.querySelector('footer .performance-footer-page')).not.toBeNull();
      expect(root.querySelector('footer sp-textfield')).toBeNull();
      const links = [...root.querySelectorAll<HTMLAnchorElement>('.performance-nav a')];
      const menu = root.querySelector<ActionMenu>('.performance-menu-toggle')!;
      expect(menu.disabled).toBe(true);
      expect([...menu.querySelectorAll('sp-menu-item')].every(item => item.disabled)).toBe(true);
      const navigate = vi.fn();
      dashboard.addEventListener('navigate', navigate);
      for (const link of links) {
        expect(link.getAttribute('aria-disabled')).toBe('true');
        expect(link.tabIndex).toBe(-1);
        expect(link.hasAttribute('href')).toBe(false);
        link.click();
        link.dispatchEvent(new MouseEvent('click', { ctrlKey: true, bubbles: true, cancelable: true }));
      }
      menu.value = 'System';
      menu.dispatchEvent(new Event('change'));
      expect(navigate).not.toHaveBeenCalled();
      expect(window.location.pathname).toBe(path);
      field.value = url;
      field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      await dashboard.updateComplete;
      connect.mockClear();
      root.querySelector<HTMLElement>('.performance-disconnected sp-button')!.click();
      expect(connect).toHaveBeenCalledOnce();
      expect(connect).toHaveBeenCalledWith(url);
      expect(window.location.pathname).toBe(path);

      connect.mockClear();
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true }));
      expect(connect).toHaveBeenCalledOnce();
      expect(connect).toHaveBeenCalledWith(url);

      connectionEvents.mock.calls[0][0]('connected');
      await dashboard.updateComplete;
      expect(root.querySelector('.performance-disconnected')).toBeNull();
      expect(root.querySelector<HTMLElement>('.performance-connected-content')!.hidden).toBe(false);
      expect(root.querySelector('footer .performance-connection.connected')).not.toBeNull();
      expect(links.every(link => link.getAttribute('aria-disabled') === 'false' && link.hasAttribute('href'))).toBe(true);
      expect(menu.disabled).toBe(false);
      expect([...menu.querySelectorAll('sp-menu-item')].every(item => !item.disabled)).toBe(true);
      menu.open = true;

      connectionEvents.mock.calls[0][0]('disconnected');
      await dashboard.updateComplete;
      expect(root.querySelector<Textfield>('.performance-disconnected sp-textfield')!.value).toBe(url);
      expect(root.querySelector('footer dl')).not.toBeNull();
      expect(root.querySelector('footer .performance-footer-button')).not.toBeNull();
      expect(menu.open).toBe(false);
      expect(menu.disabled).toBe(true);
      expect(window.location.pathname).toBe(path);
    },
  );

  it('keeps the original dashboard URL field and manual connection controls', async () => {
    const connect = vi.spyOn(StrummerWebSocketClient.prototype, 'connect').mockImplementation(() => {});
    const connectionEvents = vi.spyOn(StrummerWebSocketClient.prototype, 'onConnectionStateChange');
    const { app, dashboard } = await mount('/panels');
    const root = dashboard.shadowRoot!;
    expect(connect).toHaveBeenCalledOnce();
    expect(root.querySelector('input[aria-label="WebSocket server URL"]')).toBeNull();
    connectionEvents.mock.calls[0][0]('error');
    await dashboard.updateComplete;
    connect.mockClear();
    const field = root.querySelector<HTMLInputElement>('input[aria-label="WebSocket server URL"]')!;
    expect(root.querySelector('sp-textfield')).toBeNull();
    field.value = 'ws://192.168.1.42:8081';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await dashboard.updateComplete;
    const button = [...root.querySelectorAll<HTMLElement>('.connection-group sketch-button')]
      .find(button => button.textContent?.trim() === 'Connect')!;
    button.click();
    expect(connect).toHaveBeenCalledOnce();
    expect(connect).toHaveBeenCalledWith(field.value);
    expect(window.location.pathname).toBe('/panels');
    connectionEvents.mock.calls[0][0]('connected');
    await app.updateComplete;
    await dashboard.updateComplete;
    expect(window.location.pathname).toBe('/panels');
    expect(root.querySelector('.dashboard-header')).not.toBeNull();
    root.querySelector<HTMLAnchorElement>('.panels-navigation a')!.click();
    await app.updateComplete;
    await dashboard.updateComplete;
    expect(window.location.pathname).toBe('/perform');
    expect(connect).toHaveBeenCalledOnce();
  });

  it('tries startup only once after a failed handshake and allows a manual URL afterward', async () => {
    vi.useFakeTimers();
    const webSocket = vi.fn(() => { throw new Error('Server unavailable'); });
    vi.stubGlobal('WebSocket', webSocket);
    const reconnect = vi.spyOn(StrummerWebSocketClient.prototype, 'setAutoReconnect');
    const { dashboard } = await mount('/');
    expect(webSocket).toHaveBeenCalledOnce();
    expect(reconnect).toHaveBeenCalledWith(false);
    expect(window.location.pathname).toBe('/');
    const root = dashboard.shadowRoot!;
    const field = root.querySelector<Textfield>('main sp-textfield')!;
    expect(field).not.toBeNull();
    vi.advanceTimersByTime(30000);
    await dashboard.updateComplete;
    expect(webSocket).toHaveBeenCalledOnce();
    field.value = 'wss://manual.example:9443';
    field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    root.querySelector<HTMLElement>('.performance-disconnected sp-button')!.click();
    expect(webSocket).toHaveBeenCalledTimes(2);
    expect(webSocket).toHaveBeenLastCalledWith(field.value);
    expect(reconnect).toHaveBeenLastCalledWith(true);
  });

  it('shows the manual URL view after a five-second startup timeout without retrying', async () => {
    vi.useFakeTimers();
    const connect = vi.spyOn(StrummerWebSocketClient.prototype, 'connect').mockImplementation(() => {});
    const disconnect = vi.spyOn(StrummerWebSocketClient.prototype, 'disconnect');
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { dashboard } = await mount('/');
    vi.advanceTimersByTime(4999);
    await dashboard.updateComplete;
    expect(dashboard.shadowRoot!.querySelector('main sp-textfield')).toBeNull();
    vi.advanceTimersByTime(1);
    await dashboard.updateComplete;
    expect(dashboard.shadowRoot!.querySelector('main sp-textfield')).not.toBeNull();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('timed out'));
    vi.advanceTimersByTime(30000);
    expect(connect).toHaveBeenCalledOnce();
    expect(window.location.pathname).toBe('/');
  });

  it.each(['connected', 'removed'])('cancels the startup timeout when %s', async outcome => {
    vi.useFakeTimers();
    vi.spyOn(StrummerWebSocketClient.prototype, 'connect').mockImplementation(() => {});
    const connections = vi.spyOn(StrummerWebSocketClient.prototype, 'onConnectionStateChange');
    const reconnect = vi.spyOn(StrummerWebSocketClient.prototype, 'setAutoReconnect');
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { app, dashboard } = await mount('/');
    if (outcome === 'connected') {
      connections.mock.calls[0][0]('connected');
      await app.updateComplete;
      await dashboard.updateComplete;
      expect(reconnect).toHaveBeenLastCalledWith(true);
      expect(window.location.pathname).toBe('/perform');
    } else {
      app.remove();
    }
    vi.advanceTimersByTime(10000);
    expect(warning).not.toHaveBeenCalledWith(expect.stringContaining('timed out'));
    expect(dashboard.shadowRoot!.querySelector('main sp-textfield')).toBeNull();
  });

  it('keeps live chord highlights in the performance view', async () => {
    vi.useFakeTimers();
    const actionEvents = vi.spyOn(StrummerWebSocketClient.prototype, 'onActionEvent');
    const { dashboard } = await mount('/perform?mock=1');
    const chordMode = dashboard.shadowRoot!.querySelector('performance-chord-view')!;
    const onAction = actionEvents.mock.calls[0][0];
    onAction({ action: 'set-chord-from-mode', params: [4], trigger: 'press', timestamp: Date.now() });
    await dashboard.updateComplete;
    await chordMode.updateComplete;

    expect(chordMode.activeAction?.params[0]).toBe(4);
    expect(chordMode.shadowRoot!.querySelectorAll('.cell.active')).toHaveLength(1);

    vi.advanceTimersByTime(750);
    await dashboard.updateComplete;
    await chordMode.updateComplete;
    expect(chordMode.shadowRoot!.querySelector('.cell.active')).toBeNull();
  });

  it('saves only the selected group action through the Python-supported config update API', async () => {
    const updateConfig = vi.spyOn(MockStrummerClient.prototype, 'updateConfig');
    const { dashboard } = await mount('/perform?mock=1');
    const chordView = dashboard.shadowRoot!.querySelector('performance-chord-view')!;
    await chordView.updateComplete;
    const before = structuredClone(chordView.actionRules!);
    chordView.shadowRoot!.querySelector<Tab>('.mode-tabs sp-tab[aria-selected="false"]')!.click();
    await dashboard.updateComplete;
    await chordView.updateComplete;

    const expected = {
      ...before,
      groupRules: before.groupRules.map(rule => rule.id === 'mock-chord-mode'
        ? { ...rule, action: { type: 'chord-progression', progression: 'a-minor-pop' } } : rule),
    };
    expect(updateConfig).toHaveBeenCalledWith('strummer.actionRules', expected);
    expect(chordView.shadowRoot!.querySelector<Picker>('[aria-label="Progression"]')!.value).toBe('a-minor-pop');
    expect(chordView.actionRules).toEqual(expected);
    expect(chordView.shadowRoot!.querySelectorAll('.cell')).toHaveLength(9);
    expect([...chordView.shadowRoot!.querySelectorAll('.cell-degree')].map(cell => cell.textContent))
      .toEqual(['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G', 'Am']);
  });

  it('connects Perform clicks, root, mode, progression and octave controls to the system', async () => {
    const trigger = vi.spyOn(MockStrummerClient.prototype, 'triggerButton');
    const update = vi.spyOn(MockStrummerClient.prototype, 'updateConfig');
    const { dashboard } = await mount('/perform?mock=1');
    const view = dashboard.shadowRoot!.querySelector('performance-chord-view')!;
    await view.updateComplete;
    const root = view.shadowRoot!;
    const settle = async () => {
      await dashboard.updateComplete;
      await view.updateComplete;
    };
    const pick = async (label: string, value: string) => {
      const picker = root.querySelector<Picker>(`[aria-label="${label}"]`)!;
      picker.value = value;
      picker.dispatchEvent(new Event('change'));
      await settle();
    };
    root.querySelectorAll<HTMLButtonElement>('button.cell')[4].click();
    await settle();
    expect(trigger).toHaveBeenLastCalledWith('key:5', 'press');
    expect(view.activeAction).toMatchObject({ action: 'set-chord-from-mode', params: [4], button: 'key:5' });
    const current = () => Reflect.get(dashboard, 'strummerConfig') as ServerConfigData;
    const expectNotes = (notes: string[]) => {
      expect(current().notes.map(note => note.notation)).toEqual([...notes, ...notes, ...notes]);
    };
    expectNotes(['C', 'E', 'G']);
    await pick('Root', 'G');
    expect(update).toHaveBeenLastCalledWith('strummer.harmonicContext', { startingRoot: 'G', startingMode: 'major' });
    expect(view.root).toBe('G');
    expectNotes(['G', 'B', 'D']);
    [...root.querySelectorAll<HTMLElement>('.mode-pill')].find(button => button.textContent === 'minor')!.click();
    await settle();
    expect(view.modeName).toBe('minor');
    expectNotes(['G', 'A#', 'D']);
    root.querySelector<HTMLElement>('[label="Raise octave"]')!.click();
    await settle();
    expect(update).toHaveBeenLastCalledWith('strummer.pitch', { startingOctave: 4, startingOffset: 12 });
    expect(current().pitchOffset).toBe(12);
    expect(root.querySelector<NumberField>('sp-number-field')!.value).toBe(5);
    root.querySelector<HTMLElement>('[label="Lower octave"]')!.click();
    await settle();
    expect(current().pitchOffset).toBe(0);
    view.shadowRoot!.querySelector<Tab>('sp-tab[value="progressions"]')!.click();
    await settle();
    await pick('Progression', 'c-major-basic');
    expect(view.actionRules!.groupRules[0].action.progression).toBe('c-major-basic');
    expectNotes(['C', 'E', 'G']);
    expect(trigger).toHaveBeenLastCalledWith('key:5', 'press');
  });

  it('keeps fixed progression action highlights independent of the original chord-mode panel', async () => {
    vi.useFakeTimers();
    const actionEvents = vi.spyOn(StrummerWebSocketClient.prototype, 'onActionEvent');
    const { dashboard } = await mount('/perform?mock=1');
    const view = dashboard.shadowRoot!.querySelector('performance-chord-view')!;
    await view.updateComplete;
    view.shadowRoot!.querySelector<Tab>('.mode-tabs sp-tab[aria-selected="false"]')!.click();
    await dashboard.updateComplete;
    await view.updateComplete;
    actionEvents.mock.calls[0][0]({
      action: 'set-chord-in-progression', params: ['a-minor-pop', 2, 4],
      ruleId: 'mock-chord-mode', trigger: 'press', timestamp: Date.now(),
    });
    await dashboard.updateComplete;
    await view.updateComplete;
    expect(view.shadowRoot!.querySelector('.cell.active .cell-key')?.textContent).toBe('9');

    vi.advanceTimersByTime(750);
    await dashboard.updateComplete;
    await view.updateComplete;
    expect(view.shadowRoot!.querySelector('.cell.active')).toBeNull();
  });
});
