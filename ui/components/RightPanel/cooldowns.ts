import type { Intervention } from '../../../engine/interventions'
import type { DoseEntry } from '../../../engine/doseLedger'

export interface CooldownState {
  onCooldown: boolean
  remainingSec: number
  maxedOut: boolean
}

/**
 * Derive the cooldown/max-dose state for an intervention button from its dose
 * ledger entry. Pure — unit-tested independently of React.
 */
export function describeCooldown(
  intervention: Intervention,
  entry: DoseEntry | undefined,
  elapsedSeconds: number,
): CooldownState {
  if (!entry) return { onCooldown: false, remainingSec: 0, maxedOut: false }
  const maxedOut = intervention.maxDoses !== undefined && entry.count >= intervention.maxDoses
  if (maxedOut) return { onCooldown: false, remainingSec: 0, maxedOut: true }
  if (!intervention.cooldownMs) return { onCooldown: false, remainingSec: 0, maxedOut: false }
  const elapsedSinceLast = (elapsedSeconds - entry.lastAppliedSec) * 1000
  const remaining = intervention.cooldownMs - elapsedSinceLast
  return { onCooldown: remaining > 0, remainingSec: remaining / 1000, maxedOut: false }
}

/** Map an event-log line's leading glyph to its severity CSS class. */
export function eventLogEntryClassName(event: string): string {
  if (event.startsWith('⚠')) return 'event-log__entry event-log__entry--warning'
  if (event.startsWith('✓') || event.startsWith('→')) return 'event-log__entry event-log__entry--success'
  if (event.startsWith('✗') || event.startsWith('❌')) return 'event-log__entry event-log__entry--error'
  if (event.startsWith('▶')) return 'event-log__entry event-log__entry--neutral'
  return 'event-log__entry'
}
