import '@testing-library/jest-dom/vitest';

// Tests marked `@vitest-environment node` have no DOM to shim.
if (typeof window !== 'undefined') {
  await import('./dom-shims');
}
