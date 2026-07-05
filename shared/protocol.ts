import type { CapnographyShape, EcgRhythm, PatientState } from '../engine/patient'
import type { InterventionEvent, SimulationPhase, VitalsSample } from '../engine/physiology'
import type { ScenarioRubric } from '../engine/scenario'
import type { ScenarioSpec } from '../engine/scenarios/dsl/schema'

export type SessionRole = 'trainer' | 'trainee'

/**
 * Wire-protocol version. Clients send it on the session-establishing messages
 * (create_session/join_session/reconnect); the server rejects a mismatch with
 * a `protocol_mismatch` error so a stale, aggressively-cached SPA talking to an
 * upgraded server fails loudly (refresh prompt) instead of silently mis-parsing.
 *
 * BUMP THIS in any PR that changes ClientMessage/ServerMessage shapes. See the
 * "Adding a message type" checklist in docs/api.md.
 */
export const PROTOCOL_VERSION = 1

/** Phase entry from the scenario spec, reused so metadata carries no `unknown`. */
type ScenarioPhaseSpec = ScenarioSpec['phases'][number]

export type MachineSettingsUpdate = Partial<Pick<
  PatientState,
  'fio2' | 'vt' | 'peep' | 'gasFlow' | 'rr' | 'sevoflurane' | 'ventilationMode'
>>

export interface RemotePatientSnapshot {
  hr: number
  spo2: number
  nibp: PatientState['nibp']
  art: PatientState['art']
  cvp: PatientState['cvp']
  bis: PatientState['bis']
  etco2: number
  rr: number
  temp: number
  fio2: number
  vt: number
  peep: number
  gasFlow: number
  sevoflurane: number
  ventilationMode: PatientState['ventilationMode']
  manualVentilationActive: boolean
  consciousness: PatientState['consciousness']
  ecgRhythm: EcgRhythm
  capnographyShape: CapnographyShape
  tubePosition: PatientState['tubePosition']
  phase: SimulationPhase
  elapsedSeconds: number
  paused: boolean
  currentPhaseId: string | null
  completedPhaseIds: string[]
  forcedPhaseId: string | null
}

export interface ScenarioMetadataMessage {
  type: 'scenario_metadata'
  scenarioId: string
  label: string
  description?: string
  /** Markdown debrief body — safe teaching content, sent to every client. */
  debriefBody?: string
  /** QRH section reference, e.g. "3-4 Bronchospasm". */
  qrh?: string
  /** Clinical rubric used by remote debrief views. */
  rubric?: ScenarioRubric
  phases: Array<{
    id: string
    label?: string
    enterWhen?: string
    enterDescription?: string
    resolveWhen?: string
    resolveDescription?: string
    failWhen?: string
    failDescription?: string
    events?: Array<{ atSec: number; text: string }>
    baseline?: ScenarioPhaseSpec['baseline']
    snap?: ScenarioPhaseSpec['snap']
  }>
}

/** One attributed entry on the shared session action timeline. */
export interface ActionLogEntry {
  actorName: string
  actorRole: SessionRole | 'system'
  kind: 'intervention' | 'machine' | 'manual-vent' | 'note' | 'teaching-moment'
  text: string
  /** Simulation time in seconds when the action happened. */
  atSec: number
}

/** Serialized dose ledger entry — drives cooldown/max-dose UI on remote clients. */
export interface DoseLedgerEntryMessage {
  id: string
  count: number
  lastAppliedSec: number
}

/**
 * Sent once when a scenario reaches a terminal state. Carries everything the
 * remote debrief views need: the recorded vitals history and the timestamped
 * intervention list.
 */
export interface SessionSummaryMessage {
  type: 'session_summary'
  outcome: 'resolved' | 'failed'
  vitalsHistory: VitalsSample[]
  interventionEvents: InterventionEvent[]
}

export type ClientMessage =
  | { type: 'create_session'; name: string; scenarioId: string; protocolVersion?: number }
  | { type: 'join_session'; sessionCode: string; name: string; protocolVersion?: number }
  | { type: 'reconnect'; sessionCode: string; token: string; protocolVersion?: number }
  | { type: 'start_scenario'; scenarioId: string }
  | { type: 'intervene'; interventionId: string; requestId?: string }
  | { type: 'update_machine_settings'; settings: MachineSettingsUpdate; requestId?: string }
  | { type: 'set_manual_ventilation'; active: boolean; requestId?: string }
  | {
      type: 'override'
      mode: 'set_now' | 'set_target'
      values: Partial<Pick<PatientState, 'hr' | 'spo2' | 'etco2' | 'rr' | 'temp' | 'ecgRhythm'>> & {
        nibp?: Partial<PatientState['nibp']>
      }
    }
  | { type: 'clear_trainer_overrides' }
  | { type: 'advance_phase'; phaseId: string }
  | { type: 'clear_forced_phase' }
  | { type: 'inject_event'; text: string }
  | { type: 'add_note'; text: string; teaching?: boolean }
  | { type: 'open_debrief' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'end_session' }

export interface RosterEntry {
  id: string
  name: string
  role: SessionRole
  connected: boolean
}

export type ServerMessage =
  | { type: 'session_created'; sessionCode: string; token: string; role: 'trainer' }
  | { type: 'session_joined'; sessionCode: string; token: string; role: 'trainee' }
  | { type: 'session_info'; sessionCode: string; role: SessionRole; roster: RosterEntry[]; phase: SimulationPhase; scenarioId: string | null }
  | { type: 'event_log_snapshot'; events: string[] }
  | { type: 'state'; snapshot: RemotePatientSnapshot }
  | { type: 'event'; text: string }
  | { type: 'phase_change'; phase: SimulationPhase }
  | { type: 'dose_ledger'; entries: DoseLedgerEntryMessage[] }
  | { type: 'action'; entry: ActionLogEntry }
  | { type: 'action_log_snapshot'; entries: ActionLogEntry[] }
  | { type: 'debrief_open' }
  | SessionSummaryMessage
  | ScenarioMetadataMessage
  | {
      type: 'error'
      code: ErrorCode
      /** Human-facing only. Clients must switch on `code`, never parse this. */
      message?: string
      /** Echoes the triggering command's `requestId`, when it had one. */
      requestId?: string
      /** Present on `protocol_mismatch` so the client can report both versions. */
      serverProtocolVersion?: number
    }

export type ErrorCode =
  | 'bad_json'
  | 'unknown_message_type'
  | 'invalid_payload'
  | 'message_too_large'
  | 'not_found'
  | 'unauthorized'
  | 'session_full'
  | 'internal_error'
  | 'server_full'
  | 'already_connected'
  | 'rate_limited'
  | 'protocol_mismatch'
  | 'invalid_token'
  | 'wrong_role'
  | 'scenario_not_started'
