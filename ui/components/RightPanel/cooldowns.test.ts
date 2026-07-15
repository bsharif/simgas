import { describe, it, expect } from 'vitest'
import { describeCooldown, eventLogEntryClassName } from './cooldowns'
import type { Intervention } from '../../../engine/interventions'
import type { DoseEntry } from '../../../engine/doseLedger'

const drug: Intervention = {
  id: 'metaraminol', label: 'Metaraminol', category: 'drug', description: '',
  effect: {}, durationMs: 0, onsetMs: 0, cooldownMs: 10_000, maxDoses: 3,
}
const entry = (over: Partial<DoseEntry> = {}): DoseEntry => ({ count: 1, lastAppliedSec: 0, ...over })

describe('describeCooldown', () => {
  it('reports no cooldown for a never-given drug', () => {
    expect(describeCooldown(drug, undefined, 5)).toEqual({ onCooldown: false, remainingSec: 0, maxedOut: false })
  })

  it('reports on-cooldown with remaining time within the window', () => {
    const r = describeCooldown(drug, entry({ lastAppliedSec: 0 }), 4) // 4s since last, 10s cooldown
    expect(r.onCooldown).toBe(true)
    expect(r.remainingSec).toBeCloseTo(6, 5)
    expect(r.maxedOut).toBe(false)
  })

  it('reports off-cooldown once the window has elapsed', () => {
    expect(describeCooldown(drug, entry({ lastAppliedSec: 0 }), 11).onCooldown).toBe(false)
  })

  it('reports maxedOut once max doses are reached (and not on cooldown)', () => {
    const r = describeCooldown(drug, entry({ count: 3, lastAppliedSec: 10 }), 10.5)
    expect(r.maxedOut).toBe(true)
    expect(r.onCooldown).toBe(false)
  })

  it('has no cooldown when the drug defines none', () => {
    const noCd: Intervention = { ...drug, cooldownMs: undefined, maxDoses: undefined }
    expect(describeCooldown(noCd, entry({ lastAppliedSec: 0 }), 1).onCooldown).toBe(false)
  })
})

describe('eventLogEntryClassName', () => {
  it('maps leading glyphs to severity classes', () => {
    expect(eventLogEntryClassName('⚠ warn')).toContain('event-log__entry--warning')
    expect(eventLogEntryClassName('✓ ok')).toContain('event-log__entry--success')
    expect(eventLogEntryClassName('→ done')).toContain('event-log__entry--success')
    expect(eventLogEntryClassName('❌ fail')).toContain('event-log__entry--error')
    expect(eventLogEntryClassName('▶ start')).toContain('event-log__entry--neutral')
    expect(eventLogEntryClassName('plain')).toBe('event-log__entry')
  })
})
