import { SEVOFLURANE_MAC_CONCENTRATION } from './patient'
import type { PatientState } from './patient'
import type { MonitorNumeric, NumericId } from './monitor/layout'

/**
 * Alarm priority levels, escalating left → right. The detector returns the
 * highest priority across all active numerics; the audio engine picks the
 * tone pattern from the priority.
 *
 * - red: immediate threat (HR=0, SpO2<85)
 * - yellow: significant deviation that needs attention (HR<50/>120, SpO2<92)
 * - cyan: low-priority advisory (FiO2 low, mild tachy)
 * - none: all numerics within range or muted
 */
export type AlarmPriority = 'none' | 'cyan' | 'yellow' | 'red'

const PRIORITY_RANK: Record<AlarmPriority, number> = {
  none: 0, cyan: 1, yellow: 2, red: 3,
}

export interface AlarmDetectionResult {
  /** Highest-priority alarm currently active. */
  priority: AlarmPriority
  /** Per-numeric breaches (id → priority). Useful for visual highlighting. */
  byNumeric: Map<NumericId, AlarmPriority>
}

function rawValue(id: NumericId, state: PatientState): number | null {
  switch (id) {
    case 'hr':    return state.hr
    case 'pulse': return state.hr
    case 'spo2':  return state.spo2
    case 'rr':    return state.rr
    case 'temp':  return state.temp
    case 'etco2': return state.etco2
    case 'fio2':  return state.fio2 * 100
    case 'mac':   return state.sevoflurane / SEVOFLURANE_MAC_CONCENTRATION
    case 'art':   return state.art ? state.art.map : null
    case 'cvp':   return state.cvp
    case 'bis':   return state.bis
  }
}

/**
 * Explicit clinical severity bands per numeric. Severity is a band lookup, not
 * a percentage of the threshold value — the old `gap > threshold * 0.15` rule
 * was dimensionally wrong on offset scales (it rated SpO₂ 88 and temp 39.5°C as
 * advisory cyan). Bands are checked most-severe first: `red*` → red, `yellow*`
 * → yellow, `cyan*` → cyan. Low/high fields bound the low/high side; omit a
 * field where that side/severity doesn't apply.
 *
 * Values reviewed against Philips IntelliVue adult default alarm limits
 * (see docs/decisions.md 2026-07-05). CLINICAL CONTENT — changes go through the
 * CONTRIBUTING.md clinical checklist.
 */
interface SeverityBand {
  cyanLo?: number; cyanHi?: number
  yellowLo?: number; yellowHi?: number
  redLo?: number; redHi?: number
}

const SEVERITY_BANDS: Partial<Record<NumericId, SeverityBand>> = {
  // Mild tachy 100–120 is advisory (cyan); brady/tachy past the alarm bounds is
  // yellow; extremes are red. HR 0 (asystole) is handled as a special case.
  hr:    { cyanLo: 50, cyanHi: 120, yellowLo: 45, yellowHi: 130, redLo: 30, redHi: 150 },
  // Hypoxia is urgent: below the 92 alarm bound is straight to yellow, <85 red.
  spo2:  { yellowLo: 92, redLo: 85 },
  etco2: { yellowLo: 4.0, yellowHi: 6.5, redLo: 2.0, redHi: 8.0 },
  rr:    { yellowLo: 8, yellowHi: 35, redLo: 5, redHi: 40 },
  // Hyperthermia (MH teaching range 39–40°C) must be yellow, ≥40°C red.
  temp:  { yellowLo: 35.5, yellowHi: 38.5, redLo: 34, redHi: 40 },
  // Arterial MAP: hypotension <65 yellow, <50 red; severe hypertension >180 yellow.
  art:   { yellowLo: 65, yellowHi: 180, redLo: 50 },
}

function breachesLow(v: number, lo?: number): boolean {
  return lo !== undefined && v < lo
}
function breachesHigh(v: number, hi?: number): boolean {
  return hi !== undefined && v > hi
}

/**
 * Classify a numeric value into an alarm priority using explicit clinical bands
 * (SEVERITY_BANDS) where defined, else the numeric's user-configurable
 * alarmLo/alarmHi boundary (→ yellow) for numerics without a clinical band.
 */
function classify(id: NumericId, value: number, numeric: MonitorNumeric): AlarmPriority {
  // Asystole is always red regardless of configured bounds.
  if (id === 'hr' && value === 0) return 'red'

  const band = SEVERITY_BANDS[id]
  if (band) {
    if (breachesLow(value, band.redLo) || breachesHigh(value, band.redHi)) return 'red'
    if (breachesLow(value, band.yellowLo) || breachesHigh(value, band.yellowHi)) return 'yellow'
    if (breachesLow(value, band.cyanLo) || breachesHigh(value, band.cyanHi)) return 'cyan'
    return 'none'
  }

  // Un-banded numerics (cvp, bis, …): a configured-bound breach is yellow.
  const { alarmLo, alarmHi } = numeric
  const tooLow = alarmLo !== null && value < alarmLo
  const tooHigh = alarmHi !== null && value > alarmHi
  return tooLow || tooHigh ? 'yellow' : 'none'
}

export function detectAlarms(state: PatientState, numerics: readonly MonitorNumeric[]): AlarmDetectionResult {
  const byNumeric = new Map<NumericId, AlarmPriority>()
  let highest: AlarmPriority = 'none'

  // VF is a shockable arrest rhythm — always RED regardless of numeric values.
  if (state.ecgRhythm === 'vf') {
    byNumeric.set('hr', 'red')
    highest = 'red'
  }

  for (const numeric of numerics) {
    if (!numeric.enabled || numeric.muted) continue
    const v = rawValue(numeric.id, state)
    if (v === null) continue
    const p = classify(numeric.id, v, numeric)
    if (p === 'none') continue
    byNumeric.set(numeric.id, p)
    if (PRIORITY_RANK[p] > PRIORITY_RANK[highest]) highest = p
  }

  return { priority: highest, byNumeric }
}
