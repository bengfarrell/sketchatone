import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CurveVisualizer, type CurveConfig } from '../../src/components/strum-visualizers/curve-visualizer.js';
import { StrumVisualizer } from '../../src/components/strum-visualizers/strum-visualizer.js';
import { TabletVisualizer } from '../../src/components/tablet-visualizer/tablet-visualizer.js';
import { sharedTabletInteraction } from '../../src/controllers/index.js';
import type { NumberField } from '@spectrum-web-components/number-field';

beforeEach(() => {
  vi.stubGlobal('matchMedia', vi.fn(() => Object.assign(new EventTarget(), { matches: false })));
  sharedTabletInteraction.setTabletPosition(0, 0, false);
  sharedTabletInteraction.setTiltPressed(false);
});

afterEach(() => {
  for (const curve of document.querySelectorAll('curve-visualizer')) sharedTabletInteraction.removeHost(curve);
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function curve(config: Partial<CurveConfig> = {}, spectrum = true) {
  const element = new CurveVisualizer();
  element.spectrum = spectrum;
  element.label = 'Note Velocity';
  element.config = { min: 0, max: 127, curve: 1, spread: 'direct', multiplier: 1, ...config };
  document.body.append(element);
  await element.updateComplete;
  return element;
}

function points(element: CurveVisualizer) {
  return element.shadowRoot!.querySelector('polyline')!.getAttribute('points')!
    .split(' ').map(point => point.split(',').map(Number));
}

describe('diagram presentation and live geometry', () => {
  it.each([
    ['Note Velocity', 'Note velocity controlled by'],
    ['Note Duration', 'Note duration controlled by'],
    ['Pitch Bend', 'Pitch bend controlled by'],
  ])('names the %s controller explicitly in Spectrum', async (label, controlLabel) => {
    const element = await curve();
    element.label = label;
    await element.updateComplete;
    const picker = element.shadowRoot!.querySelector('#field-1')!;
    expect(picker.getAttribute('aria-label')).toBe(controlLabel);
    expect(picker.getAttribute('label')).toBe(controlLabel);
    expect(element.shadowRoot!.querySelector('sp-field-label[for="field-1"]')?.textContent?.trim()).toBe(controlLabel);
  });

  it.each([
    ['direct', 74, 37, 0],
    ['inverse', 0, 37, 74],
    ['central', 74, 0, 74],
  ] as const)('preserves the %s response curve and describes its input/output range', async (spread, start, middle, end) => {
    const element = await curve({ spread });
    const path = points(element);
    expect(path).toHaveLength(51);
    expect([path[0][1], path[25][1], path[50][1]]).toEqual([start, middle, end]);
    expect(element.shadowRoot!.querySelector('svg')!.getAttribute('aria-label')).toBe('Note Velocity response curve');
    expect(element.shadowRoot!.querySelector('desc')!.textContent).toContain('from 0 to 127');
    expect(Boolean(element.shadowRoot!.querySelector('.center-guide'))).toBe(spread === 'central');
  });

  it('draws a finite constant curve and marker when the output limits are equal', async () => {
    const element = await curve({ min: 5, max: 5 });
    expect(points(element).every(([x, y]) => Number.isFinite(x) && y === 37)).toBe(true);
    expect(element.shadowRoot!.querySelector('.curve-position')!.getAttribute('cy')).toBe('75');
    expect(element.shadowRoot!.querySelector('.live-value')!.textContent?.trim()).toBe('5.000');
  });

  it('keeps the live marker on the configured curve and retains configuration events', async () => {
    sharedTabletInteraction.setTabletPosition(0.5, 0.5, true);
    const element = await curve({ curve: 2 });
    const marker = element.shadowRoot!.querySelector('.curve-position')!;
    expect(marker.getAttribute('cx')).toBe('100');
    expect(marker.getAttribute('cy')).toBe('93.5');
    const update = vi.fn();
    element.addEventListener('config-change', update);
    element.parameterKey = 'noteVelocity';
    const min = element.shadowRoot!.querySelector<NumberField>('#field-3')!;
    min.value = 10;
    min.dispatchEvent(new Event('change'));
    expect(update.mock.calls[0][0].detail).toEqual({ 'noteVelocity.min': 10 });
  });

  it('retains the original dashboard metadata and stroke attributes outside Spectrum', async () => {
    const element = await curve({}, false);
    expect(element.hasAttribute('spectrum')).toBe(false);
    expect(element.shadowRoot!.querySelector('.curve-meta')).not.toBeNull();
    expect(element.shadowRoot!.querySelector('polyline')!.getAttribute('stroke-width')).toBe('2.5');
    expect(element.shadowRoot!.querySelector('.curve-position')).toBeNull();
    expect(element.shadowRoot!.querySelector('#field-1')?.getAttribute('aria-label')).toBe('Controlled by:');
  });

  it('retains pad string positions and distinguishes hover, contact and plucked feedback', async () => {
    const pad = new StrumVisualizer();
    pad.spectrum = true;
    pad.socketMode = true;
    pad.mode = 'tablet';
    pad.stringCount = 2;
    pad.notes = [{ notation: 'C', octave: 4 }, { notation: 'E', octave: 4 }];
    pad.externalLastPluckedString = 1;
    pad.externalTabletData = { ...pad.externalTabletData, x: 0.5, y: 0.25 };
    document.body.append(pad);
    await pad.updateComplete;
    expect(pad.hasAttribute('spectrum')).toBe(true);
    expect(pad.shadowRoot!.querySelectorAll('.string-line')).toHaveLength(2);
    expect(pad.shadowRoot!.querySelector('.string-label.plucked')!.textContent?.trim()).toBe('E4');
    const hover = pad.shadowRoot!.querySelector('.position-indicator')!;
    expect([hover.getAttribute('cx'), hover.getAttribute('cy'), hover.getAttribute('r')]).toEqual(['140', '80', '4']);
    expect(hover.classList.contains('contact')).toBe(false);
    pad.externalTabletData = { ...pad.externalTabletData, pressure: 0.5 };
    await pad.updateComplete;
    expect(pad.shadowRoot!.querySelector('.position-indicator.contact')!.getAttribute('r')).toBe('5');
  });

  it('keeps tilt and pressure geometry while opting only the new views into guide styling', async () => {
    const stylus = new TabletVisualizer();
    stylus.spectrum = true;
    stylus.mode = 'tilt';
    stylus.socketMode = true;
    stylus.externalTabletData = { ...stylus.externalTabletData, tiltX: 0.5, tiltY: -0.5, pressure: 0.4 };
    document.body.append(stylus);
    await stylus.updateComplete;
    expect(stylus.shadowRoot!.querySelectorAll('.pressure-ring')).toHaveLength(5);
    expect(stylus.shadowRoot!.querySelectorAll('.pressure-ring.active')).toHaveLength(3);
    expect(stylus.shadowRoot!.querySelectorAll('.tilt-axis')).toHaveLength(2);
    const vector = stylus.shadowRoot!.querySelector('.tilt-vector')!;
    expect([vector.getAttribute('x2'), vector.getAttribute('y2')]).toEqual(['190', '90']);
    stylus.spectrum = false;
    await stylus.updateComplete;
    expect(stylus.shadowRoot!.querySelectorAll('.tilt-axis')).toHaveLength(0);
    expect(stylus.shadowRoot!.querySelector('.tilt-tip')!.getAttribute('r')).toBe('6');
  });
});
