/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import { createBaselineState, type PatientState } from '../../engine/patient'
import type { Scenario } from '../../engine/scenario'
import type {
  ClientMessage,
  MachineSettingsUpdate,
  RosterEntry,
  ScenarioMetadataMessage,
  SessionSummaryMessage,
  ActionLogEntry,
} from '../../shared/protocol'
import { RemoteWaveformStore } from '../remote/RemoteWaveformStore'
import type { WebSocketClient, WebSocketConnectionStatus } from '../network/WebSocketClient'
import { SimulationBridgeProvider, type SimulationBridgeValue } from './SimulationBridge'
import {
  createInitialRemoteSessionState,
  getRemoteStateApplication,
  remoteSessionReducer,
  snapshotToState,
} from './remoteSessionReducer'

// Re-exported so existing consumers/tests keep importing from here.
export type { SessionError } from './remoteSessionReducer'
export { getRemoteStateApplication, shouldResetRemoteWaveforms } from './remoteSessionReducer'
import type { SessionError } from './remoteSessionReducer'

interface RemoteSimulationContextValue {
  role: 'trainer' | 'trainee' | null
  sessionCode: string | null
  roster: RosterEntry[]
  scenarioMetadata: ScenarioMetadataMessage | null
  connectionStatus: WebSocketConnectionStatus
  paused: boolean
  currentPhaseId: string | null
  completedPhaseIds: string[]
  forcedPhaseId: string | null
  commandsAvailable: boolean
  sessionError: SessionError | null
  clearSessionError: () => void
  actionLog: ActionLogEntry[]
  sessionSummary: SessionSummaryMessage | null
  /** Set when the trainer opens the shared debrief for the group. */
  debriefOpen: boolean
  /**
   * False until the first authoritative `state` snapshot has been applied (and
   * again briefly after a restart). While false the client is showing seeded
   * baseline vitals, not real ones — monitor surfaces render a standby
   * treatment instead of a fabricated healthy patient.
   */
  hasState: boolean
  send: (message: ClientMessage) => boolean
}

const RemoteSimulationContext = createContext<RemoteSimulationContextValue | null>(null)

function scenarioFromMetadata(metadata: ScenarioMetadataMessage): Scenario {
  return {
    id: metadata.scenarioId,
    label: metadata.label,
    description: metadata.description ?? '',
    difficulty: 'medium',
    hints: [],
    debriefBody: metadata.debriefBody,
    qrh: metadata.qrh,
    rubric: metadata.rubric,
    initialModifiers: {},
    check: () => ({ modifiers: {}, events: [], resolved: false, failed: false }),
  }
}

export function RemoteSimulationProvider({
  client,
  initialMessage,
  children,
}: { client: WebSocketClient; initialMessage?: ClientMessage; children: ReactNode }) {
  const [waveformStore] = useState(() => new RemoteWaveformStore())
  // All React-observable state lives in the reducer; the provider keeps only
  // side-effect concerns (waveform store, audio callbacks) and the synchronous
  // refs the socket callback needs to decide how to apply a snapshot.
  const [sessionState, dispatch] = useReducer(remoteSessionReducer, undefined, createInitialRemoteSessionState)

  const audioSubscribers = useRef(new Set<(state: PatientState) => void>())
  const stateRef = useRef<PatientState>(createBaselineState())
  const latestElapsedSecondsRef = useRef(0)
  const phaseRef = useRef(sessionState.phase)
  const resetWaveformsOnNextStateRef = useRef(false)
  const hasReceivedStateRef = useRef(false)

  useEffect(() => {
    waveformStore.startTick()
    return () => waveformStore.stopTick()
  }, [waveformStore])

  useEffect(() => {
    const unsubscribeStatus = client.onStatusChange(status => dispatch({ type: 'connection_status', status }))
    client.connect()
    if (initialMessage) client.send(initialMessage)
    const unsubscribe = client.onMessage(message => {
      if (message.type === 'state') {
        // The application decision needs synchronous, up-to-the-message values —
        // hence the refs rather than reducer state (which lags to render).
        const stateApplication = getRemoteStateApplication({
          latestElapsedSeconds: latestElapsedSecondsRef.current,
          hasReceivedState: hasReceivedStateRef.current,
          previousPhase: phaseRef.current,
          pendingRunStart: resetWaveformsOnNextStateRef.current,
          snapshot: message.snapshot,
        })
        if (stateApplication === 'reject') return
        if (stateApplication === 'reset') {
          waveformStore.reset(message.snapshot)
        } else if (stateApplication === 'write') {
          waveformStore.writeSnapshot(message.snapshot)
        }
        hasReceivedStateRef.current = true
        resetWaveformsOnNextStateRef.current = false
        latestElapsedSecondsRef.current = message.snapshot.elapsedSeconds
        phaseRef.current = message.snapshot.phase
        const next = snapshotToState(message.snapshot, stateRef.current)
        stateRef.current = next
        dispatch({ type: 'server', message, stateApplication })
        audioSubscribers.current.forEach(cb => cb(next))
        return
      }
      if (message.type === 'phase_change') {
        if (phaseRef.current !== 'running' && message.phase === 'running') {
          resetWaveformsOnNextStateRef.current = true
        }
        phaseRef.current = message.phase
        dispatch({ type: 'server', message })
        return
      }
      dispatch({ type: 'server', message })
    })
    return () => {
      unsubscribe()
      unsubscribeStatus()
      client.close()
      dispatch({ type: 'connection_status', status: 'disconnected' })
    }
  }, [client, initialMessage, waveformStore])

  const {
    role, sessionCode, roster, scenarioMetadata, connectionStatus, paused,
    currentPhaseId, completedPhaseIds, forcedPhaseId, sessionError, actionLog,
    sessionSummary, debriefOpen, hasState, eventLog, phase, elapsedSeconds,
    doseLedger, patientState,
  } = sessionState

  const commandsAvailable = connectionStatus === 'connected'
  const send = useCallback((message: ClientMessage) => client.send(message), [client])
  const clearSessionError = useCallback(() => dispatch({ type: 'clear_error' }), [])
  const scenario = useMemo(
    () => (scenarioMetadata ? scenarioFromMetadata(scenarioMetadata) : null),
    [scenarioMetadata],
  )

  const audioSource = useMemo(() => ({
    subscribe: (cb: (state: PatientState) => void) => {
      audioSubscribers.current.add(cb)
      return () => { audioSubscribers.current.delete(cb) }
    },
    getElapsedSeconds: () => latestElapsedSecondsRef.current,
  }), [])

  const bridgeValue = useMemo<SimulationBridgeValue>(() => ({
    state: patientState,
    scenario,
    phase,
    elapsedSeconds,
    eventLog,
    doseLedger,
    waveformSource: waveformStore.source,
    connectionStatus,
    commandsAvailable,
    audioSource,
    applyIntervention: id => { if (commandsAvailable) send({ type: 'intervene', interventionId: id }) },
    updateMachineSettings: (settings: MachineSettingsUpdate) => { if (commandsAvailable) send({ type: 'update_machine_settings', settings }) },
    setManualVentilation: active => { if (commandsAvailable) send({ type: 'set_manual_ventilation', active }) },
    togglePause: () => { if (commandsAvailable) send({ type: 'pause' }) },
  }), [patientState, scenario, phase, elapsedSeconds, eventLog, doseLedger, waveformStore, connectionStatus, commandsAvailable, audioSource, send])

  return (
    <RemoteSimulationContext.Provider value={{
      role,
      sessionCode,
      roster,
      scenarioMetadata,
      connectionStatus,
      paused,
      currentPhaseId,
      completedPhaseIds,
      forcedPhaseId,
      commandsAvailable,
      sessionError,
      clearSessionError,
      actionLog,
      sessionSummary,
      debriefOpen,
      hasState,
      send,
    }}>
      <SimulationBridgeProvider value={bridgeValue}>{children}</SimulationBridgeProvider>
    </RemoteSimulationContext.Provider>
  )
}

export function useRemoteSimulation(): RemoteSimulationContextValue {
  const ctx = useContext(RemoteSimulationContext)
  if (!ctx) throw new Error('useRemoteSimulation must be used within RemoteSimulationProvider')
  return ctx
}
