import type { AlarmPriority } from '../../../engine/alarms'
import type { NumericId } from '../../../engine/monitor/layout'

/**
 * Non-colour alarm signalling. Real monitors prefix alarm text with `***`/`**`/`*`
 * by priority (IEC 60601-1-8) — a clinically authentic, colourblind-safe marker.
 */
export function alarmGlyph(level: AlarmPriority): string {
  switch (level) {
    case 'red': return '***'
    case 'yellow': return '**'
    case 'cyan': return '*'
    case 'none': return ''
  }
}

/** Human severity word for accessible labels/announcements. */
export function alarmSeverityWord(level: AlarmPriority): string {
  switch (level) {
    case 'red': return 'critical'
    case 'yellow': return 'warning'
    case 'cyan': return 'advisory'
    case 'none': return ''
  }
}

const RANK: Record<AlarmPriority, number> = { none: 0, cyan: 1, yellow: 2, red: 3 }

/**
 * Given the previous and current per-numeric alarm severities, return the
 * numerics whose alarm newly appeared or ESCALATED (higher priority). De-
 * escalations and clears are intentionally not announced, so a drifting value
 * that oscillates near a threshold doesn't spam assistive tech.
 */
export function escalatedAlarms(
  previous: ReadonlyMap<NumericId, AlarmPriority>,
  current: ReadonlyMap<NumericId, AlarmPriority>,
): Array<{ id: NumericId; level: AlarmPriority }> {
  const out: Array<{ id: NumericId; level: AlarmPriority }> = []
  for (const [id, level] of current) {
    const prev = previous.get(id) ?? 'none'
    if (RANK[level] > RANK[prev]) out.push({ id, level })
  }
  return out
}
