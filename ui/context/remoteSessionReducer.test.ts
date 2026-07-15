import { describe, it, expect } from 'vitest'
import {
  createInitialRemoteSessionState,
  remoteSessionReducer,
  type RemoteSessionState,
} from './remoteSessionReducer'
import type { RemotePatientSnapshot, ServerMessage } from '../../shared/protocol'

function makeSnapshot(over: Partial<RemotePatientSnapshot> = {}): RemotePatientSnapshot {
  return {
    hr: 80, spo2: 98, nibp: { sys: 120, dia: 80, map: 93 }, art: null, cvp: null, bis: null,
    etco2: 5, rr: 12, temp: 36.8, fio2: 0.5, vt: 500, peep: 5, gasFlow: 2, sevoflurane: 1.5,
    ventilationMode: 'ventilator', manualVentilationActive: false, consciousness: 'unconscious',
    ecgRhythm: 'sinus', capnographyShape: 'normal', tubePosition: 'trachea',
    phase: 'running', elapsedSeconds: 10, paused: false,
    currentPhaseId: 'onset', completedPhaseIds: [], forcedPhaseId: null,
    ...over,
  }
}

// Apply a server message with an optional pre-computed state application.
function server(state: RemoteSessionState, message: ServerMessage, stateApplication?: 'reject' | 'reset' | 'write' | 'skip-waveforms') {
  return remoteSessionReducer(state, { type: 'server', message, stateApplication })
}

describe('remoteSessionReducer', () => {
  const init = createInitialRemoteSessionState()

  it('session_created marks the session established and connected', () => {
    const s = server(init, { type: 'session_created', sessionCode: '7K3M9P', token: 't', role: 'trainer' })
    expect(s).toMatchObject({ sessionEstablished: true, connectionStatus: 'connected', role: 'trainer', sessionCode: '7K3M9P', sessionError: null })
  })

  it('session_info sets role/code/roster/phase', () => {
    const roster = [{ id: 'trainer-1', name: 'T', role: 'trainer' as const, connected: true }]
    const s = server(init, { type: 'session_info', sessionCode: '7K3M9P', role: 'trainee', roster, phase: 'running', scenarioId: 'anaphylaxis' })
    expect(s).toMatchObject({ role: 'trainee', sessionCode: '7K3M9P', roster, phase: 'running' })
  })

  it('event_log_snapshot replaces, event appends', () => {
    const a = server(init, { type: 'event_log_snapshot', events: ['one', 'two'] })
    expect(a.eventLog).toEqual(['one', 'two'])
    const b = server(a, { type: 'event', text: 'three' })
    expect(b.eventLog).toEqual(['one', 'two', 'three'])
  })

  it('state (write) applies the snapshot and sets hasState', () => {
    const s = server(init, { type: 'state', snapshot: makeSnapshot({ hr: 130, elapsedSeconds: 20, phase: 'running', paused: true }) }, 'write')
    expect(s.hasState).toBe(true)
    expect(s.elapsedSeconds).toBe(20)
    expect(s.paused).toBe(true)
    expect(s.patientState.hr).toBe(130)
    expect(s.phase).toBe('running')
  })

  it('state (reject) leaves state unchanged', () => {
    const primed = server(init, { type: 'state', snapshot: makeSnapshot({ hr: 100 }) }, 'write')
    const rejected = server(primed, { type: 'state', snapshot: makeSnapshot({ hr: 55 }) }, 'reject')
    expect(rejected).toBe(primed)
    expect(rejected.patientState.hr).toBe(100)
  })

  it('phase_change idle→running returns to standby and clears debrief artifacts', () => {
    const withSummary: RemoteSessionState = {
      ...init, phase: 'idle', hasState: true,
      sessionSummary: { type: 'session_summary', outcome: 'failed', vitalsHistory: [], interventionEvents: [] },
      debriefOpen: true,
    }
    const s = server(withSummary, { type: 'phase_change', phase: 'running' })
    expect(s).toMatchObject({ phase: 'running', hasState: false, sessionSummary: null, debriefOpen: false })
  })

  it('phase_change running→resolved only updates phase', () => {
    const running: RemoteSessionState = { ...init, phase: 'running', hasState: true }
    const s = server(running, { type: 'phase_change', phase: 'resolved' })
    expect(s.phase).toBe('resolved')
    expect(s.hasState).toBe(true)
  })

  it('dose_ledger builds the mirror map', () => {
    const s = server(init, { type: 'dose_ledger', entries: [{ id: 'adrenaline-1', count: 2, lastAppliedSec: 30 }] })
    expect(s.doseLedger.get('adrenaline-1')).toEqual({ count: 2, lastAppliedSec: 30 })
  })

  it('action appends, action_log_snapshot replaces', () => {
    const entry = { actorName: 'Ada', actorRole: 'trainee' as const, kind: 'intervention' as const, text: 'Adrenaline', atSec: 5 }
    const a = server(init, { type: 'action', entry })
    expect(a.actionLog).toEqual([entry])
    const b = server(a, { type: 'action_log_snapshot', entries: [] })
    expect(b.actionLog).toEqual([])
  })

  it('session_summary and debrief_open', () => {
    const summary: ServerMessage = { type: 'session_summary', outcome: 'resolved', vitalsHistory: [], interventionEvents: [] }
    const a = server(init, summary)
    expect(a.sessionSummary).toBe(summary)
    expect(server(a, { type: 'debrief_open' }).debriefOpen).toBe(true)
  })

  it('error is fatal before the session is established, non-fatal after', () => {
    const before = server(init, { type: 'error', code: 'not_found' })
    expect(before.sessionError).toMatchObject({ code: 'not_found', fatal: true })

    const established = server(init, { type: 'session_created', sessionCode: '7K3M9P', token: 't', role: 'trainer' })
    const after = server(established, { type: 'error', code: 'unauthorized' })
    expect(after.sessionError?.fatal).toBe(false)
  })

  it('protocol_mismatch is always fatal, even after establishment', () => {
    const established = server(init, { type: 'session_created', sessionCode: '7K3M9P', token: 't', role: 'trainer' })
    const s = server(established, { type: 'error', code: 'protocol_mismatch' })
    expect(s.sessionError?.fatal).toBe(true)
  })

  it('scenario_metadata is stored', () => {
    const meta: ServerMessage = { type: 'scenario_metadata', scenarioId: 'anaphylaxis', label: 'Anaphylaxis', phases: [] }
    expect(server(init, meta).scenarioMetadata).toBe(meta)
  })

  it('connection_status and clear_error control actions', () => {
    expect(remoteSessionReducer(init, { type: 'connection_status', status: 'disconnected' }).connectionStatus).toBe('disconnected')
    const withErr = server(init, { type: 'error', code: 'not_found' })
    expect(remoteSessionReducer(withErr, { type: 'clear_error' }).sessionError).toBeNull()
  })

  it('reconnect catch-up ordering: info(phase) → state → summary lands coherently', () => {
    let s = createInitialRemoteSessionState()
    s = server(s, { type: 'session_joined', sessionCode: '7K3M9P', token: 't', role: 'trainee' })
    s = server(s, { type: 'event_log_snapshot', events: ['Started'] })
    s = server(s, { type: 'state', snapshot: makeSnapshot({ phase: 'failed', elapsedSeconds: 90 }) }, 'reset')
    s = server(s, { type: 'session_summary', outcome: 'failed', vitalsHistory: [], interventionEvents: [] })
    expect(s.phase).toBe('failed')
    expect(s.hasState).toBe(true)
    expect(s.eventLog).toEqual(['Started'])
    expect(s.sessionSummary?.outcome).toBe('failed')
  })

  it('ignores an unrecognized message type', () => {
    const s = remoteSessionReducer(init, { type: 'server', message: { type: 'totally_unknown' } as unknown as ServerMessage })
    expect(s).toBe(init)
  })
})
