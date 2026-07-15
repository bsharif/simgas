import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

// Unmount React trees between tests so the jsdom document stays clean.
afterEach(() => cleanup())

// Canvas is not implemented in jsdom. Component tests target props/DOM
// semantics, not pixels — stub getContext so canvas-mounting components render
// without throwing. Waveform drawing itself stays E2E/manual territory.
const noop = () => undefined
const stubContext = new Proxy(
  {
    canvas: null,
    // Common 2D-context methods return undefined; measureText returns a width.
    measureText: () => ({ width: 0 }),
    getImageData: () => ({ data: [] }),
    createLinearGradient: () => ({ addColorStop: noop }),
  } as Record<string, unknown>,
  { get: (target, prop) => (prop in target ? target[prop as string] : noop) },
)

// @ts-expect-error — partial stub is sufficient for render-only component tests.
HTMLCanvasElement.prototype.getContext = () => stubContext
