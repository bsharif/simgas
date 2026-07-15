import type { PatientState, DriftBaseline, TubePosition, ArterialReading, CapnographyShape } from './patient'

export type InterventionCategory = 'drug' | 'airway' | 'ventilation' | 'procedure'

export interface PatientModifier {
  hr?: number
  hrDelta?: number
  spo2?: number
  spo2Delta?: number
  nibp?: { sys?: number; dia?: number; map?: number }
  nibpDelta?: { sys?: number; dia?: number; map?: number }
  etco2?: number
  etco2Delta?: number
  rr?: number
  rrDelta?: number
  temp?: number
  tempDelta?: number
  fio2?: number
  vt?: number
  peep?: number
  gasFlow?: number
  sevoflurane?: number
  ventilationMode?: PatientState['ventilationMode']
  manualVentilationActive?: boolean
  airwayObstructed?: boolean
  ecgRhythm?: string
  consciousness?: string
  capnographyShape?: CapnographyShape
  tubePosition?: TubePosition
  /** Insert / remove invasive monitoring. null clears the reading. */
  art?: ArterialReading | null
  cvp?: number | null
  bis?: number | null
  /**
   * Drift targets. When set, the engine smoothly lerps `state.<field>` toward
   * the corresponding `baseline.<field>` each tick (Phase 1.4). Use this for
   * scenario-driven physiology trajectories. Immediate fields above (`hr`,
   * `hrDelta`, etc.) write to `state` directly and sit on top of the drift.
   */
  baseline?: DriftBaseline
}

export interface Intervention {
  id: string
  label: string
  category: InterventionCategory
  description: string
  effect: PatientModifier
  durationMs: number
  onsetMs: number
  /**
   * Optional gate evaluated by the engine before the effect applies. If it
   * returns false, the engine fires `preconditionFailureEvent` and does NOT
   * record the intervention in its history.
   */
  precondition?: (state: PatientState) => boolean
  preconditionFailureEvent?: string
  /**
   * Minimum interval between successive applications of this intervention.
   * Engine blocks rapid re-clicks and fires a cooldown event.
   */
  cooldownMs?: number
  /**
   * Maximum total applications allowed in a single scenario run.
   * Engine blocks further attempts after this.
   */
  maxDoses?: number
}

export interface ActiveEffect {
  intervention: Intervention
  remainingMs: number
  elapsedMs: number
  /** True once the onset delta has been applied to state — gates the reversal. */
  onsetApplied: boolean
}

/**
 * Upper bound on concurrently-active timed effects. Enforced at queue time
 * (oldest is dropped) so the tick loop can always iterate the full array —
 * never an iteration cap, which would silently leak effects past the bound.
 */
export const MAX_ACTIVE_EFFECTS = 64

export function createActiveEffect(intervention: Intervention): ActiveEffect {
  return {
    intervention,
    remainingMs: intervention.durationMs,
    elapsedMs: 0,
    onsetApplied: false,
  }
}

/**
 * Return a modifier that negates only the additive `*Delta` contributions of
 * `mod`, dropping every absolute/baseline field. Applied when a timed effect
 * expires so a drug bolus wears off instead of raising vitals forever.
 * Absolute fields (e.g. `ecgRhythm`, `consciousness`) are deliberately NOT
 * reversed — a rhythm converted by a drug should stay converted.
 */
export function invertModifierDeltas(mod: PatientModifier): PatientModifier {
  const inverted: PatientModifier = {}
  if (mod.hrDelta) inverted.hrDelta = -mod.hrDelta
  if (mod.spo2Delta) inverted.spo2Delta = -mod.spo2Delta
  if (mod.etco2Delta) inverted.etco2Delta = -mod.etco2Delta
  if (mod.rrDelta) inverted.rrDelta = -mod.rrDelta
  if (mod.tempDelta) inverted.tempDelta = -mod.tempDelta
  if (mod.nibpDelta) {
    const nibpDelta: { sys?: number; dia?: number; map?: number } = {}
    if (mod.nibpDelta.sys) nibpDelta.sys = -mod.nibpDelta.sys
    if (mod.nibpDelta.dia) nibpDelta.dia = -mod.nibpDelta.dia
    if (mod.nibpDelta.map !== undefined) nibpDelta.map = -mod.nibpDelta.map
    inverted.nibpDelta = nibpDelta
  }
  return inverted
}

export function applyModifier(state: PatientState, mod: PatientModifier): void {
  if (mod.hr !== undefined) state.hr = mod.hr
  if (mod.hrDelta) state.hr += mod.hrDelta
  if (mod.spo2 !== undefined) state.spo2 = mod.spo2
  if (mod.spo2Delta) state.spo2 += mod.spo2Delta
  if (mod.nibp) {
    if (mod.nibp.sys !== undefined) state.nibp.sys = mod.nibp.sys
    if (mod.nibp.dia !== undefined) state.nibp.dia = mod.nibp.dia
    if (mod.nibp.map !== undefined) state.nibp.map = mod.nibp.map
    else state.nibp.map = Math.round(state.nibp.dia + (state.nibp.sys - state.nibp.dia) / 3)
  }
  if (mod.nibpDelta) {
    if (mod.nibpDelta.sys) state.nibp.sys += mod.nibpDelta.sys
    if (mod.nibpDelta.dia) state.nibp.dia += mod.nibpDelta.dia
    if (mod.nibpDelta.map !== undefined) state.nibp.map += mod.nibpDelta.map
    else state.nibp.map = Math.round(state.nibp.dia + (state.nibp.sys - state.nibp.dia) / 3)
  }
  if (mod.etco2 !== undefined) state.etco2 = mod.etco2
  if (mod.etco2Delta) state.etco2 += mod.etco2Delta
  if (mod.rr !== undefined) state.rr = mod.rr
  if (mod.rrDelta) state.rr += mod.rrDelta
  if (mod.temp !== undefined) state.temp = mod.temp
  if (mod.tempDelta) state.temp += mod.tempDelta
  if (mod.fio2 !== undefined) state.fio2 = mod.fio2
  if (mod.vt !== undefined) state.vt = mod.vt
  if (mod.peep !== undefined) state.peep = mod.peep
  if (mod.gasFlow !== undefined) state.gasFlow = mod.gasFlow
  if (mod.sevoflurane !== undefined) state.sevoflurane = mod.sevoflurane
  if (mod.ventilationMode !== undefined) state.ventilationMode = mod.ventilationMode
  if (mod.manualVentilationActive !== undefined) state.manualVentilationActive = mod.manualVentilationActive
  if (mod.airwayObstructed !== undefined) state.airwayObstructed = mod.airwayObstructed
  if (mod.ecgRhythm !== undefined) state.ecgRhythm = mod.ecgRhythm as PatientState['ecgRhythm']
  if (mod.consciousness !== undefined) state.consciousness = mod.consciousness as PatientState['consciousness']
  if (mod.capnographyShape !== undefined) state.capnographyShape = mod.capnographyShape
  if (mod.tubePosition !== undefined) state.tubePosition = mod.tubePosition
  if (mod.art !== undefined) state.art = mod.art === null ? null : { ...mod.art }
  if (mod.cvp !== undefined) state.cvp = mod.cvp
  if (mod.bis !== undefined) state.bis = mod.bis

  if (mod.baseline) {
    const dst = state.scenarioBaseline
    const src = mod.baseline
    if (src.hr !== undefined) dst.hr = src.hr
    if (src.spo2 !== undefined) dst.spo2 = src.spo2
    if (src.etco2 !== undefined) dst.etco2 = src.etco2
    if (src.rr !== undefined) dst.rr = src.rr
    if (src.temp !== undefined) dst.temp = src.temp
    if (src.nibp) {
      if (!dst.nibp) dst.nibp = {}
      if (src.nibp.sys !== undefined) dst.nibp.sys = src.nibp.sys
      if (src.nibp.dia !== undefined) dst.nibp.dia = src.nibp.dia
      if (src.nibp.map !== undefined) dst.nibp.map = src.nibp.map
    }
  }
}

/**
 * Lerp each vital toward its drift target. Constant rates per second so
 * scenario phases reach their targets in predictable times (e.g. HR target 130
 * from baseline 78 with rate 0.75 BPM/sec reaches target in ~69s).
 */
const DRIFT_RATE_PER_SEC = {
  hr: 0.75,       // BPM/sec
  spo2: 0.375,    // %/sec
  etco2: 0.0375,  // kPa/sec
  rr: 0.375,      // breaths/min/sec
  temp: 0.015,    // °C/sec
  nibpSys: 0.75,  // mmHg/sec
  nibpDia: 0.525, // mmHg/sec
} as const

/**
 * Smoothing rate for driftBaseline → scenarioBaseline. Faster than drift
 * (~2.5–3x) so phase-switch targets settle quickly while vitals follow at
 * a measured pace.
 */
const BASELINE_SMOOTH_RATE_PER_SEC = {
  hr: 2.0,
  spo2: 1.0,
  etco2: 0.1,
  rr: 1.0,
  temp: 0.04,
  nibpSys: 2.0,
  nibpDia: 1.5,
} as const

function driftToward(current: number, target: number, ratePerSec: number, dtSec: number): number {
  const gap = target - current
  const maxStep = ratePerSec * dtSec
  if (Math.abs(gap) <= maxStep) return target
  return current + Math.sign(gap) * maxStep
}

export function applyDrift(state: PatientState, dtSec: number): void {
  const s = state.scenarioBaseline
  const d = state.driftBaseline

  // Stage 1: smooth driftBaseline toward scenarioBaseline.
  // Initialize from current vitals (not scenario target) so the very first
  // frame starts a smooth pull from where the patient actually is.
  if (s.hr !== undefined) {
    if (d.hr === undefined) d.hr = state.hr
    d.hr = driftToward(d.hr, s.hr, BASELINE_SMOOTH_RATE_PER_SEC.hr, dtSec)
  }
  if (s.spo2 !== undefined) {
    if (d.spo2 === undefined) d.spo2 = state.spo2
    d.spo2 = driftToward(d.spo2, s.spo2, BASELINE_SMOOTH_RATE_PER_SEC.spo2, dtSec)
  }
  if (s.etco2 !== undefined) {
    if (d.etco2 === undefined) d.etco2 = state.etco2
    d.etco2 = driftToward(d.etco2, s.etco2, BASELINE_SMOOTH_RATE_PER_SEC.etco2, dtSec)
  }
  if (s.rr !== undefined) {
    if (d.rr === undefined) d.rr = state.rr
    d.rr = driftToward(d.rr, s.rr, BASELINE_SMOOTH_RATE_PER_SEC.rr, dtSec)
  }
  if (s.temp !== undefined) {
    if (d.temp === undefined) d.temp = state.temp
    d.temp = driftToward(d.temp, s.temp, BASELINE_SMOOTH_RATE_PER_SEC.temp, dtSec)
  }
  if (s.nibp) {
    if (!d.nibp) d.nibp = {}
    if (s.nibp.sys !== undefined) {
      if (d.nibp.sys === undefined) d.nibp.sys = state.nibp.sys
      d.nibp.sys = driftToward(d.nibp.sys, s.nibp.sys, BASELINE_SMOOTH_RATE_PER_SEC.nibpSys, dtSec)
    }
    if (s.nibp.dia !== undefined) {
      if (d.nibp.dia === undefined) d.nibp.dia = state.nibp.dia
      d.nibp.dia = driftToward(d.nibp.dia, s.nibp.dia, BASELINE_SMOOTH_RATE_PER_SEC.nibpDia, dtSec)
    }
    if (s.nibp.map !== undefined) {
      if (d.nibp.map === undefined) d.nibp.map = state.nibp.map
      d.nibp.map = driftToward(d.nibp.map, s.nibp.map, BASELINE_SMOOTH_RATE_PER_SEC.nibpSys, dtSec)
    }
  }

  // Stage 2: lerp actual vitals toward the smoothed driftBaseline
  const b = d
  if (b.hr !== undefined) state.hr = driftToward(state.hr, b.hr, DRIFT_RATE_PER_SEC.hr, dtSec)
  if (b.spo2 !== undefined) state.spo2 = driftToward(state.spo2, b.spo2, DRIFT_RATE_PER_SEC.spo2, dtSec)
  if (b.etco2 !== undefined) state.etco2 = driftToward(state.etco2, b.etco2, DRIFT_RATE_PER_SEC.etco2, dtSec)
  if (b.rr !== undefined) state.rr = driftToward(state.rr, b.rr, DRIFT_RATE_PER_SEC.rr, dtSec)
  if (b.temp !== undefined) state.temp = driftToward(state.temp, b.temp, DRIFT_RATE_PER_SEC.temp, dtSec)
  if (b.nibp) {
    const sysBefore = state.nibp.sys
    const diaBefore = state.nibp.dia
    if (b.nibp.sys !== undefined) state.nibp.sys = driftToward(state.nibp.sys, b.nibp.sys, DRIFT_RATE_PER_SEC.nibpSys, dtSec)
    if (b.nibp.dia !== undefined) state.nibp.dia = driftToward(state.nibp.dia, b.nibp.dia, DRIFT_RATE_PER_SEC.nibpDia, dtSec)
    if (b.nibp.map !== undefined) {
      // An explicit MAP drift target is first-class.
      state.nibp.map = driftToward(state.nibp.map, b.nibp.map, DRIFT_RATE_PER_SEC.nibpSys, dtSec)
    } else if (state.nibp.sys !== sysBefore || state.nibp.dia !== diaBefore) {
      // Only auto-derive MAP when sys/dia actually moved this tick — otherwise a
      // snapped/explicitly-set MAP (e.g. narrow pulse pressure) is preserved
      // instead of being overwritten every tick.
      state.nibp.map = Math.round(state.nibp.dia + (state.nibp.sys - state.nibp.dia) / 3)
    }
  }
}

export const INTERVENTIONS: Intervention[] = [
  {
    id: 'adrenaline-1',
    label: 'Adrenaline 1mcg',
    category: 'drug',
    description: 'IV adrenaline 1 microgram',
    effect: { hrDelta: 15, nibpDelta: { sys: 15, map: 10 } },
    durationMs: 120000,
    onsetMs: 5000,
    cooldownMs: 10000,
  },
  {
    id: 'adrenaline-10',
    label: 'Adrenaline 10mcg',
    category: 'drug',
    description: 'IV adrenaline 10 micrograms',
    effect: { hrDelta: 30, nibpDelta: { sys: 30, map: 20 } },
    durationMs: 180000,
    onsetMs: 5000,
    cooldownMs: 15000,
  },
  {
    id: 'adrenaline-cardiac',
    label: 'Adrenaline 1mg (Arrest)',
    category: 'drug',
    description: 'ALS arrest dose. NOT for a patient with a pulse — causes severe hypertension/arrhythmia.',
    effect: { hrDelta: 40, nibpDelta: { sys: 40, map: 25 } },
    durationMs: 180000,
    onsetMs: 5000,
    cooldownMs: 60000,
  },
  {
    id: 'metaraminol',
    label: 'Metaraminol 1mg',
    category: 'drug',
    description: 'IV metaraminol 1mg',
    effect: { nibpDelta: { sys: 25, map: 15 } },
    durationMs: 120000,
    onsetMs: 3000,
    cooldownMs: 8000,
  },
  {
    id: 'ephedrine',
    label: 'Ephedrine 3mg',
    category: 'drug',
    description: 'IV ephedrine 3mg',
    effect: { hrDelta: 20, nibpDelta: { sys: 20, map: 12 } },
    durationMs: 90000,
    onsetMs: 3000,
    cooldownMs: 10000,
  },
  {
    id: 'propofol',
    label: 'Propofol 50mg',
    category: 'drug',
    description: 'IV propofol 50mg',
    effect: { hrDelta: -5, nibpDelta: { sys: -15, map: -10 }, consciousness: 'unconscious' },
    durationMs: 300000,
    onsetMs: 2000,
    cooldownMs: 5000,
  },
  {
    id: 'dantrolene',
    label: 'Dantrolene 2.5mg/kg',
    category: 'drug',
    description: 'IV dantrolene',
    effect: { tempDelta: -0.5 },
    durationMs: 300000,
    onsetMs: 60000,
    cooldownMs: 30000,
    maxDoses: 5,
  },
  {
    id: 'adenosine',
    label: 'Adenosine 6mg IV',
    category: 'drug',
    description: 'First-line for SVT. Temporarily blocks AV node conduction.',
    effect: { ecgRhythm: 'sinus', hrDelta: -30 },
    durationMs: 0,
    onsetMs: 1500,
    precondition: (s) => s.ecgRhythm === 'svt',
    preconditionFailureEvent: '⚠ Adenosine: no SVT detected — rhythm is already sinus',
    cooldownMs: 15000,
    maxDoses: 3,
  },
  {
    id: 'salbutamol',
    label: 'Salbutamol 5mg neb',
    category: 'drug',
    description: 'Bronchodilator. First-line for bronchospasm.',
    effect: { spo2Delta: 3, etco2Delta: -0.3 },
    durationMs: 0,
    onsetMs: 15000,
    cooldownMs: 20000,
  },
  {
    id: 'intralipid',
    label: 'Intralipid 20% bolus',
    category: 'drug',
    description: 'Lipid rescue for local anaesthetic systemic toxicity (LAST).',
    effect: { hrDelta: 15, nibpDelta: { sys: 25, dia: 10 }, ecgRhythm: 'sinus' },
    durationMs: 0,
    onsetMs: 5000,
    cooldownMs: 30000,
  },
  {
    id: 'suxamethonium',
    label: 'Suxamethonium 1mg/kg',
    category: 'drug',
    description: 'Depolarising relaxant. Breaks refractory laryngospasm; enables intubation.',
    effect: {},
    durationMs: 0,
    onsetMs: 0,
    cooldownMs: 30000,
    maxDoses: 2,
  },
  {
    id: 'midazolam',
    label: 'Midazolam 2mg',
    category: 'drug',
    description: 'Benzodiazepine. First-line for seizures (e.g. LAST prodrome).',
    effect: {},
    durationMs: 0,
    onsetMs: 3000,
    cooldownMs: 15000,
    maxDoses: 3,
  },
  {
    id: 'amiodarone',
    label: 'Amiodarone 300mg',
    category: 'drug',
    description: 'Antiarrhythmic. ALS: after the 3rd shock in refractory VF/VT.',
    effect: {},
    durationMs: 0,
    onsetMs: 10000,
    cooldownMs: 60000,
    maxDoses: 2,
  },
  {
    id: 'atropine',
    label: 'Atropine 600mcg',
    category: 'drug',
    description: 'Antimuscarinic. First-line for symptomatic bradycardia.',
    effect: { hrDelta: 25 },
    durationMs: 0,
    onsetMs: 2000,
    cooldownMs: 10000,
    maxDoses: 3,
  },
  {
    id: 'txa',
    label: 'Tranexamic Acid 1g',
    category: 'drug',
    description: 'Antifibrinolytic. Give early in major haemorrhage.',
    effect: {},
    durationMs: 0,
    onsetMs: 0,
    maxDoses: 2,
    cooldownMs: 30000,
  },
  {
    id: 'intubate',
    label: 'Intubate',
    category: 'airway',
    description: 'Endotracheal intubation',
    effect: { tubePosition: 'trachea' },
    durationMs: 0,
    onsetMs: 0,
    precondition: (s) => s.tubePosition === 'none',
    preconditionFailureEvent: '⚠ Tube already in place — extubate first',
  },
  {
    id: 're-intubate',
    label: 'Re-intubate',
    category: 'airway',
    description: 'Re-attempt endotracheal intubation (extubates first if needed)',
    effect: { tubePosition: 'trachea' },
    durationMs: 0,
    onsetMs: 0,
  },
  {
    id: 'extubate',
    label: 'Extubate',
    category: 'airway',
    description: 'Remove the endotracheal tube',
    effect: { tubePosition: 'none' },
    durationMs: 0,
    onsetMs: 0,
    precondition: (s) => s.tubePosition !== 'none',
    preconditionFailureEvent: '⚠ No tube to extubate',
  },
  {
    id: 'jaw-thrust',
    label: 'Jaw Thrust',
    category: 'airway',
    description: 'Perform jaw thrust manoeuvre',
    effect: {},
    durationMs: 0,
    onsetMs: 0,
  },
  {
    id: 'guedel',
    label: 'Guedel Airway',
    category: 'airway',
    description: 'Insert oropharyngeal airway',
    effect: {},
    durationMs: 0,
    onsetMs: 0,
  },
  {
    id: 'sga',
    label: 'SGA Insertion',
    category: 'airway',
    description: 'Insert supraglottic airway device',
    effect: {},
    durationMs: 0,
    onsetMs: 0,
  },
  {
    id: 'suction',
    label: 'Suction',
    category: 'airway',
    description: 'Suction airway',
    effect: {},
    durationMs: 0,
    onsetMs: 0,
  },
  {
    id: 'cricothyroidotomy',
    label: 'Front-of-Neck Access',
    category: 'airway',
    description: 'Scalpel cricothyroidotomy — CICO rescue. Secures an infraglottic airway.',
    effect: { tubePosition: 'trachea', capnographyShape: 'normal' },
    durationMs: 0,
    onsetMs: 0,
    maxDoses: 1,
  },
  {
    id: 'increase-fio2',
    label: '100% O₂',
    category: 'ventilation',
    description: 'Increase FiO₂ to 1.0',
    effect: { fio2: 1.0 },
    durationMs: 0,
    onsetMs: 1000,
  },
  {
    id: 'increase-tv',
    label: '↑ Tidal Volume',
    category: 'ventilation',
    description: 'Increase tidal volume',
    effect: {},
    durationMs: 0,
    onsetMs: 0,
  },
  {
    id: 'increase-rr',
    label: '↑ RR',
    category: 'ventilation',
    description: 'Increase respiratory rate',
    effect: { rrDelta: 4 },
    durationMs: 0,
    onsetMs: 0,
  },
  {
    id: 'peep-up',
    label: 'PEEP 10',
    category: 'ventilation',
    description: 'Set PEEP to 10 cmH₂O (also adjustable on the machine)',
    effect: { peep: 10 },
    durationMs: 0,
    onsetMs: 0,
  },
  {
    id: 'manual-vent',
    label: 'Manual Ventilation',
    category: 'ventilation',
    description: 'Manual bag-valve-mask ventilation',
    effect: {},
    durationMs: 0,
    onsetMs: 0,
  },
  {
    id: 'fluid-bolus',
    label: 'Fluid Bolus 500mL',
    category: 'procedure',
    description: 'IV fluid bolus 500mL',
    effect: { nibpDelta: { sys: 20, map: 12 } },
    durationMs: 120000,
    onsetMs: 15000,
  },
  {
    id: 'defibrillate',
    label: 'Defibrillate',
    category: 'procedure',
    description: 'Unsynchronised shock 200J biphasic — for VF / pulseless VT',
    effect: { ecgRhythm: 'sinus' },
    durationMs: 0,
    onsetMs: 0,
  },
  {
    id: 'sync-cardioversion',
    label: 'Sync Cardioversion',
    category: 'procedure',
    description: 'Synchronised DC shock — for unstable tachyarrhythmia with a pulse',
    effect: { ecgRhythm: 'sinus' },
    durationMs: 0,
    onsetMs: 0,
    precondition: (s) => s.ecgRhythm === 'svt' || s.ecgRhythm === 'vt',
    preconditionFailureEvent: '⚠ Synchronised cardioversion: no shockable tachyarrhythmia — sync cannot find an R wave',
    cooldownMs: 10000,
    maxDoses: 3,
  },
  {
    id: 'vagal-manoeuvres',
    label: 'Vagal Manoeuvres',
    category: 'procedure',
    description: 'Valsalva / carotid sinus massage — first-line for stable SVT',
    effect: {},
    durationMs: 0,
    onsetMs: 0,
    cooldownMs: 10000,
  },
  {
    id: 'call-help',
    label: 'Call for Help',
    category: 'procedure',
    description: 'Declare the emergency — senior help, crash trolley, assign roles',
    effect: {},
    durationMs: 0,
    onsetMs: 0,
    maxDoses: 1,
  },
  {
    id: 'stop-trigger',
    label: 'Stop Trigger',
    category: 'procedure',
    description: 'Stop the offending agent — infusion, antibiotic, insufflation, transfusion',
    effect: {},
    durationMs: 0,
    onsetMs: 0,
    maxDoses: 1,
  },
  {
    id: 'blood-transfusion',
    label: 'Transfuse Blood',
    category: 'procedure',
    description: 'Packed red cells via rapid infuser — activate major haemorrhage protocol',
    effect: { nibpDelta: { sys: 25, map: 15 } },
    durationMs: 180000,
    onsetMs: 20000,
    cooldownMs: 30000,
  },
  {
    id: 'chest-drain',
    label: 'Insert Chest Drain',
    category: 'procedure',
    description: 'Intercostal drain — definitive management after needle decompression',
    effect: {},
    durationMs: 0,
    onsetMs: 0,
    maxDoses: 1,
  },
  {
    id: 'cpr',
    label: 'Start CPR',
    category: 'procedure',
    description: 'Start chest compressions',
    effect: { nibpDelta: { sys: 30, map: 15 } },
    durationMs: 0,
    onsetMs: 0,
  },
  {
    id: 'chest-decompression',
    label: 'Chest Decompression',
    category: 'procedure',
    description: 'Needle decompression of chest',
    effect: {},
    durationMs: 0,
    onsetMs: 0,
  },
  {
    id: 'arterial-line',
    label: 'Insert Art Line',
    category: 'procedure',
    description: 'Insert radial arterial line for invasive BP monitoring',
    effect: { art: { sys: 125, dia: 78, map: 94 } },
    durationMs: 0,
    onsetMs: 0,
    precondition: (s) => s.art === null,
    preconditionFailureEvent: '⚠ Arterial line already in place',
  },
  {
    id: 'cvp-line',
    label: 'Insert CVP Line',
    category: 'procedure',
    description: 'Insert central venous catheter',
    effect: { cvp: 8 },
    durationMs: 0,
    onsetMs: 0,
    precondition: (s) => s.cvp === null,
    preconditionFailureEvent: '⚠ Central line already in place',
  },
  {
    id: 'bis-monitor',
    label: 'Attach BIS Monitor',
    category: 'procedure',
    description: 'Apply bispectral index forehead electrodes',
    effect: { bis: 45 },
    durationMs: 0,
    onsetMs: 0,
    precondition: (s) => s.bis === null,
    preconditionFailureEvent: '⚠ BIS monitor already attached',
  },
]

export const INTERVENTION_MAP = new Map(INTERVENTIONS.map(i => [i.id, i]))
