import { createBaselineState, type PatientState } from '../../engine/patient'
import type { SimulationPhase } from '../../engine/physiology'
import type { DoseEntry } from '../../engine/doseLedger'
import type {
  ActionLogEntry,
  ErrorCode,
  RemotePatientSnapshot,
  RosterEntry,
  ScenarioMetadataMessage,
  ServerMessage,
  SessionSummaryMessage,
} from '../../shared/protocol'
import type { WebSocketConnectionStatus } from '../network/WebSocketClient'
import { describeServerError } from '../network/errorMessages'

export interface SessionError {
  code: ErrorCode
  message: string
  /** True when the error arrived before the session was established — the
   * user can't recover without going back to the lobby. */
  fatal: boolean
}

/** How a `state` snapshot should be applied relative to what we've already seen. */
export type RemoteStateApplication = 'reject' | 'reset' | 'write' | 'skip-waveforms'

export function shouldResetRemoteWaveforms(
  previousPhase: SimulationPhase,
  snapshot: Pick<RemotePatientSnapshot, 'phase' | 'elapsedSeconds'>,
  pendingRunStart = false,
): boolean {
  return (pendingRunStart || previousPhase !== 'running')
    && snapshot.phase === 'running'
    && snapshot.elapsedSeconds <= 1
}

export function getRemoteStateApplication({
  latestElapsedSeconds,
  hasReceivedState,
  previousPhase,
  pendingRunStart,
  snapshot,
}: {
  latestElapsedSeconds: number
  hasReceivedState: boolean
  previousPhase: SimulationPhase
  pendingRunStart: boolean
  snapshot: Pick<RemotePatientSnapshot, 'phase' | 'elapsedSeconds'>
}): RemoteStateApplication {
  // A new-run snapshot (restart in the same session) legitimately rewinds
  // elapsedSeconds to 0 — check for a run start before the staleness guard.
  if (shouldResetRemoteWaveforms(previousPhase, snapshot, pendingRunStart)) return 'reset'
  if (snapshot.elapsedSeconds < latestElapsedSeconds) return 'reject'
  if (!hasReceivedState) return 'reset'
  if (snapshot.elapsedSeconds === latestElapsedSeconds) return 'skip-waveforms'
  return 'write'
}

export function snapshotToState(snapshot: RemotePatientSnapshot, previous: PatientState): PatientState {
  return {
    ...previous,
    ...snapshot,
    nibp: { ...snapshot.nibp },
    art: snapshot.art ? { ...snapshot.art } : null,
  }
}

/**
 * All React-observable remote-session state. The reducer is the single source
 * of truth for these; the provider keeps only side-effect concerns (waveform
 * store, audio callbacks, and refs that must be read synchronously inside the
 * socket callback) outside it.
 */
export interface RemoteSessionState {
  role: 'trainer' | 'trainee' | null
  sessionCode: string | null
  roster: RosterEntry[]
  scenarioMetadata: ScenarioMetadataMessage | null
  connectionStatus: WebSocketConnectionStatus
  paused: boolean
  currentPhaseId: string | null
  completedPhaseIds: string[]
  forcedPhaseId: string | null
  sessionError: SessionError | null
  actionLog: ActionLogEntry[]
  sessionSummary: SessionSummaryMessage | null
  debriefOpen: boolean
  hasState: boolean
  eventLog: string[]
  phase: SimulationPhase
  elapsedSeconds: number
  doseLedger: ReadonlyMap<string, DoseEntry>
  patientState: PatientState
  /** True once a session_created/joined has been seen (drives error fatality). */
  sessionEstablished: boolean
}

export function createInitialRemoteSessionState(): RemoteSessionState {
  return {
    role: null,
    sessionCode: null,
    roster: [],
    scenarioMetadata: null,
    connectionStatus: 'connecting',
    paused: false,
    currentPhaseId: null,
    completedPhaseIds: [],
    forcedPhaseId: null,
    sessionError: null,
    actionLog: [],
    sessionSummary: null,
    debriefOpen: false,
    hasState: false,
    eventLog: [],
    phase: 'idle',
    elapsedSeconds: 0,
    doseLedger: new Map(),
    patientState: createBaselineState(),
    sessionEstablished: false,
  }
}

export type RemoteSessionAction =
  | { type: 'connection_status'; status: WebSocketConnectionStatus }
  | { type: 'clear_error' }
  /**
   * A server message. For 'state' messages, `stateApplication` is the decision
   * computed by the provider (which owns the synchronous refs) and tells the
   * reducer whether/how to apply the snapshot.
   */
  | { type: 'server'; message: ServerMessage; stateApplication?: RemoteStateApplication }

export function remoteSessionReducer(state: RemoteSessionState, action: RemoteSessionAction): RemoteSessionState {
  if (action.type === 'connection_status') {
    return { ...state, connectionStatus: action.status }
  }
  if (action.type === 'clear_error') {
    return state.sessionError === null ? state : { ...state, sessionError: null }
  }

  const message = action.message
  switch (message.type) {
    case 'session_created':
    case 'session_joined':
      return {
        ...state,
        sessionEstablished: true,
        connectionStatus: 'connected',
        role: message.role,
        sessionCode: message.sessionCode,
        sessionError: null,
      }
    case 'session_info':
      return {
        ...state,
        role: message.role,
        sessionCode: message.sessionCode,
        roster: message.roster,
        phase: message.phase,
      }
    case 'event_log_snapshot':
      return { ...state, eventLog: message.events }
    case 'state': {
      if (action.stateApplication === 'reject') return state
      return {
        ...state,
        hasState: true,
        elapsedSeconds: message.snapshot.elapsedSeconds,
        phase: message.snapshot.phase,
        paused: message.snapshot.paused,
        currentPhaseId: message.snapshot.currentPhaseId,
        completedPhaseIds: message.snapshot.completedPhaseIds,
        forcedPhaseId: message.snapshot.forcedPhaseId,
        patientState: snapshotToState(message.snapshot, state.patientState),
      }
    }
    case 'event':
      return { ...state, eventLog: [...state.eventLog, message.text] }
    case 'phase_change': {
      // A fresh run (idle/terminal → running) returns to standby and clears the
      // previous run's debrief artifacts.
      if (state.phase !== 'running' && message.phase === 'running') {
        return { ...state, phase: message.phase, hasState: false, sessionSummary: null, debriefOpen: false }
      }
      return { ...state, phase: message.phase }
    }
    case 'dose_ledger':
      return {
        ...state,
        doseLedger: new Map(message.entries.map(entry => [
          entry.id,
          { count: entry.count, lastAppliedSec: entry.lastAppliedSec },
        ])),
      }
    case 'action':
      return { ...state, actionLog: [...state.actionLog, message.entry] }
    case 'action_log_snapshot':
      return { ...state, actionLog: message.entries }
    case 'session_summary':
      return { ...state, sessionSummary: message }
    case 'debrief_open':
      return { ...state, debriefOpen: true }
    case 'error':
      return {
        ...state,
        sessionError: {
          code: message.code,
          message: describeServerError(message.code, message.message),
          // A version mismatch is always fatal — the client can't recover
          // without a page refresh, regardless of session state.
          fatal: message.code === 'protocol_mismatch' || !state.sessionEstablished,
        },
      }
    case 'scenario_metadata':
      return { ...state, scenarioMetadata: message }
    default:
      return state
  }
}
