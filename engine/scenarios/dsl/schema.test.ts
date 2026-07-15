import { describe, it, expect } from 'vitest'
import { parseDurationSec } from './schema'

describe('parseDurationSec', () => {
  it('parses seconds', () => {
    expect(parseDurationSec('30s')).toBe(30)
    expect(parseDurationSec('1.5s')).toBe(1.5)
  })

  it('parses milliseconds', () => {
    expect(parseDurationSec('500ms')).toBeCloseTo(0.5, 6)
  })

  it('parses minutes (2m === 120s)', () => {
    expect(parseDurationSec('2m')).toBe(120)
  })

  it('rejects unsupported units, listing the accepted ones', () => {
    expect(() => parseDurationSec('2h')).toThrow(/accepted units: ms, s, m/)
    expect(() => parseDurationSec('30')).toThrow(/accepted units/)
  })
})
