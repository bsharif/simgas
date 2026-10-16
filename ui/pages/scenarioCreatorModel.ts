import type { ScenarioSpec, Snap, Baseline } from '../../engine/scenarios/dsl/schema'

/**
 * Pure spec <-> form model for the scenario creator. No React — the creator
 * component is a thin editor over these types + conversions, and this module is
 * round-trip tested against the built-in scenarios (see scenarioCreatorModel.test.ts).
 */

// ── form state types ──────────────────────────────────────────────────────────

export interface SnapForm {
  hr: string; spo2: string; etco2: string; rr: string; temp: string
  nibp_sys: string; nibp_dia: string
  ecgRhythm: '' | 'sinus' | 'vf' | 'vt' | 'asystole' | 'svt'
  tubePosition: '' | 'none' | 'trachea' | 'oesophagus'
  fio2: string; sevoflurane: string
}

export interface BaselineForm {
  hr: string; spo2: string; etco2: string; rr: string; temp: string
  nibp_sys: string; nibp_dia: string
}

export type ConditionSubject =
  | 'time' | 'phase_elapsed'
  | 'hr' | 'spo2' | 'etco2' | 'rr' | 'temp'
  | 'tube_position'
  | 'intervention_given' | 'intervention_not_given' | 'intervention_count'
  | 'phase_done'

export type ConditionOp = '>' | '<' | '>=' | '<=' | '==' | '!='

export interface ConditionRow {
  key: string
  subject: ConditionSubject | ''
  op: ConditionOp | ''
  value: string
  refId: string
}

export interface ConditionField {
  mode: 'builder' | 'raw'
  rows: ConditionRow[]
  join: 'AND' | 'OR'
  raw: string
}

export interface PhaseSnapForm {
  ecgRhythm: '' | 'sinus' | 'vf' | 'vt' | 'asystole' | 'svt'
  tubePosition: '' | 'none' | 'trachea' | 'oesophagus'
}

export interface PhaseForm {
  id: string
  enter_when: ConditionField
  snap: PhaseSnapForm
  baseline: BaselineForm
  events: Array<{ at: string; text: string }>
  resolve_when: ConditionField
  resolve_snap: SnapForm
  fail_when: ConditionField
  fail_snap: SnapForm
  hints_if_missing: Array<{ id: string; hint: string }>
}

export interface CreatorState {
  id: string; label: string; description: string
  difficulty: 'easy' | 'medium' | 'hard'
  hints: string[]
  initial_state: SnapForm
  initial_baseline: BaselineForm
  phases: PhaseForm[]
  debriefBody: string
}

// ── helpers ───────────────────────────────────────────────────────────────────

function parseNum(s: string): number | undefined {
  const n = parseFloat(s)
  return isNaN(n) ? undefined : n
}

export function baselineFormToSpec(f: BaselineForm): Baseline | undefined {
  const obj: Baseline = {}
  const hr = parseNum(f.hr); if (hr !== undefined) obj.hr = hr
  const spo2 = parseNum(f.spo2); if (spo2 !== undefined) obj.spo2 = spo2
  const etco2 = parseNum(f.etco2); if (etco2 !== undefined) obj.etco2 = etco2
  const rr = parseNum(f.rr); if (rr !== undefined) obj.rr = rr
  const temp = parseNum(f.temp); if (temp !== undefined) obj.temp = temp
  const sys = parseNum(f.nibp_sys); const dia = parseNum(f.nibp_dia)
  if (sys !== undefined || dia !== undefined) obj.nibp = { sys, dia }
  return Object.keys(obj).length > 0 ? obj : undefined
}

export function phaseSnapFormToSpec(f: PhaseSnapForm): Snap | undefined {
  const s: Partial<Snap> = {}
  if (f.ecgRhythm) s.ecgRhythm = f.ecgRhythm
  if (f.tubePosition) s.tubePosition = f.tubePosition
  return Object.keys(s).length > 0 ? s as Snap : undefined
}

export function snapFormToSpec(f: SnapForm): Snap | undefined {
  const base = baselineFormToSpec(f)
  const obj: Snap = base ? { ...base } : {}
  if (f.ecgRhythm) obj.ecgRhythm = f.ecgRhythm
  if (f.tubePosition) obj.tubePosition = f.tubePosition
  const fio2 = parseNum(f.fio2); if (fio2 !== undefined) obj.fio2 = fio2
  const sevo = parseNum(f.sevoflurane); if (sevo !== undefined) obj.sevoflurane = sevo
  return Object.keys(obj).length > 0 ? obj : undefined
}

// ── condition field helpers ───────────────────────────────────────────────────

export const NUMERIC_SUBJECTS = new Set([
  'time', 'phase_elapsed', 'hr', 'spo2', 'etco2', 'rr', 'temp',
])

export const OP_LABELS: Record<string, string> = {
  '>': 'is more than',
  '<': 'is less than',
  '>=': 'is at least',
  '<=': 'is at most',
  '==': 'equals',
  '!=': 'does not equal',
}

export const REF_SUBJECTS = new Set(['intervention_given', 'intervention_not_given', 'intervention_count', 'phase_done'])

export function emptyRow(): ConditionRow {
  return { key: String(Math.random()), subject: '', op: '', value: '', refId: '' }
}

export function emptyConditionField(): ConditionField {
  return { mode: 'builder', rows: [], join: 'AND', raw: '' }
}

export function conditionRowToStr(row: ConditionRow): string {
  switch (row.subject) {
    case 'time': case 'phase_elapsed':
    case 'hr': case 'spo2': case 'etco2': case 'rr': case 'temp':
      if (!row.op || !row.value) return ''
      return `${row.subject} ${row.op} ${row.value}`
    case 'tube_position':
      if (!row.op || !row.value) return ''
      return `tube_position ${row.op} '${row.value}'`
    case 'intervention_given':
      if (!row.refId) return ''
      return `any('${row.refId}')`
    case 'intervention_not_given':
      if (!row.refId) return ''
      return `!any('${row.refId}')`
    case 'intervention_count':
      if (!row.refId || !row.op || !row.value) return ''
      return `count('${row.refId}') ${row.op} ${row.value}`
    case 'phase_done':
      if (!row.refId) return ''
      return `phase_done('${row.refId}')`
    default: return ''
  }
}

export function conditionFieldToStr(f: ConditionField): string | undefined {
  if (f.mode === 'raw') return f.raw.trim() || undefined
  const parts = f.rows.map(conditionRowToStr).filter(Boolean)
  if (!parts.length) return undefined
  return parts.join(f.join === 'AND' ? ' && ' : ' || ')
}

function parseConditionPart(part: string): ConditionRow | null {
  const key = String(Math.random())
  const anyM = part.match(/^any\('([^']+)'\)$/)
  if (anyM) return { key, subject: 'intervention_given', op: '', value: '', refId: anyM[1] }
  const notAnyM = part.match(/^!any\('([^']+)'\)$/)
  if (notAnyM) return { key, subject: 'intervention_not_given', op: '', value: '', refId: notAnyM[1] }
  const countM = part.match(/^count\('([^']+)'\)\s*(>=|<=|==|!=|>|<)\s*(\d+(?:\.\d+)?)$/)
  if (countM) return { key, subject: 'intervention_count', op: countM[2] as ConditionOp, value: countM[3], refId: countM[1] }
  const phaseM = part.match(/^phase_done\('([^']+)'\)$/)
  if (phaseM) return { key, subject: 'phase_done', op: '', value: '', refId: phaseM[1] }
  const tubeM = part.match(/^tube_position\s*(==|!=)\s*'([^']+)'$/)
  if (tubeM) return { key, subject: 'tube_position', op: tubeM[1] as ConditionOp, value: tubeM[2], refId: '' }
  const numM = part.match(/^(time|phase_elapsed|hr|spo2|etco2|rr|temp)\s*(>=|<=|==|!=|>|<)\s*(\d+(?:\.\d+)?)$/)
  if (numM) return { key, subject: numM[1] as ConditionSubject, op: numM[2] as ConditionOp, value: numM[3], refId: '' }
  return null
}

export function parseConditionStr(str: string | undefined): ConditionField {
  if (!str) return emptyConditionField()
  const hasAnd = str.includes(' && ')
  const hasOr = str.includes(' || ')
  if (hasAnd && hasOr) return { mode: 'raw', rows: [], join: 'AND', raw: str }
  const join: 'AND' | 'OR' = hasOr ? 'OR' : 'AND'
  const parts = hasAnd ? str.split(' && ') : hasOr ? str.split(' || ') : [str]
  const rows: ConditionRow[] = []
  for (const p of parts) {
    const row = parseConditionPart(p.trim())
    if (!row) return { mode: 'raw', rows: [], join: 'AND', raw: str }
    rows.push(row)
  }
  return { mode: 'builder', rows, join, raw: str }
}

export function creatorStateToSpec(s: CreatorState): ScenarioSpec {
  return {
    id: s.id.trim() || 'untitled',
    label: s.label.trim() || 'Untitled',
    description: s.description.trim(),
    difficulty: s.difficulty,
    hints: s.hints.filter(Boolean),
    initial_state: snapFormToSpec(s.initial_state),
    initial_baseline: baselineFormToSpec(s.initial_baseline),
    phases: s.phases.map(p => ({
      id: p.id.trim() || 'phase',
      enter_when: conditionFieldToStr(p.enter_when),
      snap: phaseSnapFormToSpec(p.snap),
      baseline: baselineFormToSpec(p.baseline),
      events: p.events.filter(e => e.at && e.text),
      resolve_when: conditionFieldToStr(p.resolve_when),
      resolve_snap: snapFormToSpec(p.resolve_snap),
      resolve_events: [],
      fail_when: conditionFieldToStr(p.fail_when),
      fail_snap: snapFormToSpec(p.fail_snap),
      fail_events: [],
      hints_if_missing: Object.fromEntries(
        p.hints_if_missing.filter(h => h.id && h.hint).map(h => [h.id, h.hint])
      ),
    })),
  }
}

export function snapToForm(snap?: Snap): SnapForm {
  return {
    hr: snap?.hr?.toString() ?? '', spo2: snap?.spo2?.toString() ?? '',
    etco2: snap?.etco2?.toString() ?? '', rr: snap?.rr?.toString() ?? '',
    temp: snap?.temp?.toString() ?? '',
    nibp_sys: snap?.nibp?.sys?.toString() ?? '', nibp_dia: snap?.nibp?.dia?.toString() ?? '',
    ecgRhythm: (snap?.ecgRhythm ?? '') as SnapForm['ecgRhythm'],
    tubePosition: (snap?.tubePosition ?? '') as SnapForm['tubePosition'],
    fio2: snap?.fio2?.toString() ?? '', sevoflurane: snap?.sevoflurane?.toString() ?? '',
  }
}

export function baselineToForm(b?: Baseline): BaselineForm {
  return {
    hr: b?.hr?.toString() ?? '', spo2: b?.spo2?.toString() ?? '',
    etco2: b?.etco2?.toString() ?? '', rr: b?.rr?.toString() ?? '',
    temp: b?.temp?.toString() ?? '',
    nibp_sys: b?.nibp?.sys?.toString() ?? '', nibp_dia: b?.nibp?.dia?.toString() ?? '',
  }
}

export function specToCreatorState(spec: ScenarioSpec, body: string): CreatorState {
  return {
    id: spec.id, label: spec.label, description: spec.description,
    difficulty: spec.difficulty, hints: [...spec.hints],
    initial_state: snapToForm(spec.initial_state),
    initial_baseline: baselineToForm(spec.initial_baseline),
    phases: spec.phases.map(p => ({
      id: p.id,
      enter_when: parseConditionStr(p.enter_when),
      snap: { ecgRhythm: (p.snap?.ecgRhythm ?? '') as PhaseSnapForm['ecgRhythm'], tubePosition: (p.snap?.tubePosition ?? '') as PhaseSnapForm['tubePosition'] },
      baseline: baselineToForm(p.baseline),
      events: [...p.events],
      resolve_when: parseConditionStr(p.resolve_when),
      resolve_snap: snapToForm(p.resolve_snap),
      fail_when: parseConditionStr(p.fail_when),
      fail_snap: snapToForm(p.fail_snap),
      hints_if_missing: Object.entries(p.hints_if_missing).map(([id, hint]) => ({ id, hint })),
    })),
    debriefBody: body,
  }
}

// ── constants ─────────────────────────────────────────────────────────────────

export const INTERVENTION_IDS = [
  'adrenaline-1', 'adrenaline-10', 'metaraminol', 'ephedrine', 'propofol', 'dantrolene',
  'intubate', 're-intubate', 'extubate', 'jaw-thrust', 'guedel', 'sga', 'suction',
  'increase-fio2', 'increase-tv', 'increase-rr', 'peep-up', 'manual-vent',
  'fluid-bolus', 'defibrillate', 'cpr', 'chest-decompression',
  'arterial-line', 'cvp-line', 'bis-monitor',
]

export const EMPTY_SNAP: SnapForm = snapToForm()
export const EMPTY_BASELINE: BaselineForm = baselineToForm()

export const EMPTY_PHASE: PhaseForm = {
  id: '',
  enter_when: emptyConditionField(),
  snap: { ecgRhythm: '', tubePosition: '' },
  baseline: { ...EMPTY_BASELINE },
  events: [],
  resolve_when: emptyConditionField(),
  resolve_snap: { ...EMPTY_SNAP },
  fail_when: emptyConditionField(),
  fail_snap: { ...EMPTY_SNAP },
  hints_if_missing: [],
}

export const INITIAL_STATE: CreatorState = {
  id: '', label: '', description: '', difficulty: 'medium',
  hints: [],
  initial_state: { ...EMPTY_SNAP },
  initial_baseline: { ...EMPTY_BASELINE },
  phases: [{ ...EMPTY_PHASE, id: 'onset' }],
  debriefBody: '',
}
