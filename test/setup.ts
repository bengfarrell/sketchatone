import { beforeAll, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';

if (typeof CSS.supports !== 'function') CSS.supports = () => false;
if (typeof ResizeObserver === 'undefined') {
  Object.assign(globalThis, {
    ResizeObserver: class implements ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
}

// Setup for web components testing
beforeAll(() => {
  // Any global setup for tests
});

afterEach(() => {
  // Cleanup after each test
  document.body.innerHTML = '';
});
