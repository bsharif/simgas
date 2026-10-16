# Trainer-Trainee Bugfixes Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix 9 identified bugs in the trainer-trainee collaboration feature, from critical (QR code, shared state) to polish (phase indicator, top bar).

**Architecture:** All fixes are in the `ui/` layer (React components, context providers, and CSS). No engine changes needed. One new npm dependency (`qrcode`). Changes are additive — no existing behavior is broken.

**Tech Stack:** React 19, TypeScript (strict), Vite, `qrcode` (new dep)

**Spec:** `docs/superpowers/specs/2026-05-20-trainer-trainee-collaboration-design.md`

---

## File Map

Files to create:
- (none — all changes are modifications to existing files)

Files to modify:
- `package.json` — add `qrcode` + `@types/qrcode` dev deps
- `ui/pages/LobbyPage.tsx` — fix shared name state, add `initialSessionCode` prop
- `ui/App.tsx` — parse `?join=` query param, pass to LobbyPage
- `ui/pages/TrainerView.tsx` — replace QR placeholder with generated QR, add connection error banner, phase-aware pause/resume, session code display
- `ui/pages/TraineeView.tsx` — add connection error banner
- `ui/context/RemoteSimulationContext.tsx` — add timer-based `audioSource` to bridge
- `ui/remote/RemoteWaveformStore.ts` — pre-fill buffers in constructor with baseline vitals
- `ui/components/Trainer/PhaseTimeline.tsx` — add current-phase indicator
- `ui/index.css` — add connection error banner + session code display styles

---

## Chunk 1: Fix LobbyPage name state + `?join=` query param handling

**Problem:** `LobbyPage` uses a single `const [name, setName]` for both the trainer and trainee form cards. Typing in one overwrites the other. Also, the invite URL (`?join=7K3M9P`) is generated in `TrainerView` but never parsed — scanning a QR code does nothing.

**Files:**
- Modify: `ui/pages/LobbyPage.tsx`
- Modify: `ui/App.tsx`

### Task 1.1: Split name state in LobbyPage

**File:** `ui/pages/LobbyPage.tsx`

- [ ] **Step 1: Replace single `name` state with separate `trainerName` and `traineeName`**

Replace `const [name, setName] = useState('')` with:
```tsx
const [trainerName, setTrainerName] = useState('')
const [traineeName, setTraineeName] = useState('')
```

Replace `const canSubmit = name.trim().length > 0` with:
```tsx
const trainerCanSubmit = trainerName.trim().length > 0
const traineeCanSubmit = traineeName.trim().length > 0
```

- [ ] **Step 2: Update trainer card bindings**

Trainer name input: `value={trainerName} onChange={event => setTrainerName(event.currentTarget.value)}`
Trainer button: `disabled={!trainerCanSubmit} onClick={() => onCreateTrainerSession(trainerName.trim(), scenarioId)}`

- [ ] **Step 3: Update trainee card bindings**

Trainee name input: `value={traineeName} onChange={event => setTraineeName(event.currentTarget.value)}`
Trainee button: `disabled={!traineeCanSubmit || sessionCode.length !== 6} onClick={() => onJoinSession(traineeName.trim(), sessionCode)}`

- [ ] **Step 4: Accept optional `initialSessionCode` prop**

Update `LobbyPageProps`:
```tsx
interface LobbyPageProps {
  onPracticeSolo: () => void
  onCreateTrainerSession: (name: string, scenarioId: string) => void
  onJoinSession: (name: string, sessionCode: string) => void
  initialSessionCode?: string
}
```

Destructure the new prop from props. Add `useEffect`:
```tsx
import { useEffect } from 'react'

useEffect(() => {
  if (initialSessionCode) setSessionCode(initialSessionCode.toUpperCase())
}, [initialSessionCode])
```

- [ ] **Step 5: Run typecheck**

Run: `npx tsc -b`
Expected: PASS.

### Task 1.2: Parse `?join=` in App.tsx

**File:** `ui/App.tsx`

- [ ] **Step 1: Update import**

```tsx
import { useState, useEffect } from 'react'
```

- [ ] **Step 2: Read query param on mount and clean URL**

Inside `AppRouter`, before the rendering logic:
```tsx
const [initialJoinCode] = useState<string | undefined>(() => {
  if (typeof window === 'undefined') return undefined
  const params = new URLSearchParams(window.location.search)
  const code = params.get('join')
  if (code && /^[A-HJ-NP-Z2-9]{6}$/i.test(code)) {
    const url = new URL(window.location.href)
    url.searchParams.delete('join')
    window.history.replaceState({}, '', url.toString())
    return code.toUpperCase()
  }
  return undefined
})
```

- [ ] **Step 3: Pass to LobbyPage**

```tsx
<LobbyPage
  ...
  initialSessionCode={initialJoinCode}
/>
```

- [ ] **Step 4: Run typecheck**

Run: `npx tsc -b`
Expected: PASS.

---

## Chunk 2: Add QR code generation

**Problem:** `TrainerView` has a placeholder `<div className="qr-placeholder">QR</div>` instead of a scannable QR code.

**Files:**
- Modify: `package.json` (add deps)
- Modify: `ui/pages/TrainerView.tsx`

### Task 2.1: Install qrcode dependency

- [ ] **Step 1: Install the package**

```bash
npm install qrcode
npm install -D @types/qrcode
```

- [ ] **Step 2: Verify types compile**

Run: `npx tsc -b`
Expected: PASS.

### Task 2.2: Generate QR canvas in TrainerView

**File:** `ui/pages/TrainerView.tsx`

- [ ] **Step 1: Add imports**

Replace `import type { FC } from 'react'` with:
```tsx
import { useEffect, useRef, useState, type FC } from 'react'
import QRCode from 'qrcode'
```

- [ ] **Step 2: Add QR state, ref, and effect**

After `inviteUrl`:
```tsx
const qrCanvasRef = useRef<HTMLCanvasElement>(null)
const [qrReady, setQrReady] = useState(false)

useEffect(() => {
  if (!sessionCode || !qrCanvasRef.current) return
  QRCode.toCanvas(qrCanvasRef.current, inviteUrl, {
    width: 180,
    margin: 2,
    color: { dark: '#1d83a6', light: '#ffffff' },
  }, (error) => {
    if (error) console.error('QR generation failed:', error)
    else setQrReady(true)
  })
}, [sessionCode, inviteUrl])
```

- [ ] **Step 3: Replace QR placeholder**

Replace:
```tsx
<div className="qr-placeholder">QR</div>
```

With:
```tsx
<div className="qr-placeholder">
  <canvas ref={qrCanvasRef} style={{ display: qrReady ? 'block' : 'none' }} />
  {!qrReady && <span>Generating QR...</span>}
</div>
```

- [ ] **Step 4: Run typecheck**

Run: `npx tsc -b`
Expected: PASS.

---

## Chunk 3: Connection failure UI feedback

**Problem:** If the WebSocket server isn't running, the UI silently retries — no error state is shown to the user.

**Files:**
- Modify: `ui/pages/TrainerView.tsx`
- Modify: `ui/pages/TraineeView.tsx`
- Modify: `ui/index.css`

### Task 3.1: Add connection banner to TrainerView

**File:** `ui/pages/TrainerView.tsx`

- [ ] **Step 1: Read connectionStatus**

Add `connectionStatus` to the destructuring:
```tsx
const { sessionCode, roster, send, connectionStatus } = useRemoteSimulation()
```

- [ ] **Step 2: Add banner after opening div**

After `<div className="remote-session remote-session--trainer">`:
```tsx
{connectionStatus === 'disconnected' && (
  <div className="connection-banner connection-banner--error">
    Connection lost. Trying to reconnect...
  </div>
)}
{connectionStatus === 'connecting' && (
  <div className="connection-banner connection-banner--info">
    Connecting to server...
  </div>
)}
```

### Task 3.2: Add connection banner to TraineeView

**File:** `ui/pages/TraineeView.tsx`

- [ ] **Step 1: Add banner after opening div**

After `<div className="remote-session remote-session--trainee">`:
```tsx
{connectionStatus === 'disconnected' && (
  <div className="connection-banner connection-banner--error">
    Connection lost. Trying to reconnect...
  </div>
)}
```

### Task 3.3: Add CSS styles

**File:** `ui/index.css`

- [ ] **Step 1: Append connection banner styles** (before the `@media` block)

```css
.connection-banner {
  padding: 8px 16px;
  font-size: 13px;
  font-weight: 700;
  text-align: center;
  letter-spacing: 0.5px;
}

.connection-banner--info {
  background: #1d83a6;
  color: #fff;
}

.connection-banner--error {
  background: #cc3333;
  color: #fff;
  animation: alarmPulse 1s ease-in-out infinite;
}
```

---

## Chunk 4: Pre-fill RemoteWaveformStore buffers

**Problem:** `RemoteWaveformStore` initializes all buffers to zero. For the ~100ms before the first server state arrives, waveform canvases draw flat lines.

**Files:**
- Modify: `ui/remote/RemoteWaveformStore.ts`

### Task 4.1: Pre-fill buffers in constructor

**File:** `ui/remote/RemoteWaveformStore.ts`

- [ ] **Step 1: Import baseline state**

Add `createBaselineState` to the patient import:
```tsx
import { BUFFER_SIZE, createBaselineState } from '../../engine/patient'
```

- [ ] **Step 2: Call writeSnapshot in constructor with full buffer fill**

After building `this.source`, add:
```tsx
// Pre-fill with baseline vitals so the first frame shows waveforms.
const baseline = createBaselineState()
this.writeSnapshot({
  hr: baseline.hr,
  spo2: baseline.spo2,
  nibp: baseline.nibp,
  art: null,
  cvp: null,
  bis: null,
  etco2: baseline.etco2,
  rr: baseline.rr,
  temp: baseline.temp,
  fio2: baseline.fio2,
  vt: baseline.vt,
  peep: baseline.peep,
  gasFlow: baseline.gasFlow,
  sevoflurane: baseline.sevoflurane,
  ventilationMode: baseline.ventilationMode,
  manualVentilationActive: false,
  consciousness: baseline.consciousness,
  ecgRhythm: baseline.ecgRhythm,
  capnographyShape: baseline.capnographyShape,
  tubePosition: baseline.tubePosition,
  phase: 'idle' as const,
  elapsedSeconds: 0,
}, BUFFER_SIZE)
```

- [ ] **Step 3: Run existing waveform store test**

Run: `npx vitest run ui/remote/RemoteWaveformStore.test.ts`
Expected: PASS.

---

## Chunk 5: Add audioSource for remote alarms

**Problem:** `RemoteSimulationProvider` doesn't supply `audioSource` on its `SimulationBridgeValue`, so `AlarmsContext` reads `audioSource` as `undefined` and alarm sounds are silent in remote mode.

**Files:**
- Modify: `ui/context/RemoteSimulationContext.tsx`

### Task 5.1: Wire a timer-based audio source

**File:** `ui/context/RemoteSimulationContext.tsx`

- [ ] **Step 1: Add refs for audio subscribers and latest state**

After `const doseLedger = useMemo<...>(...)`:
```tsx
import { useRef } from 'react'

const audioSubscribers = useRef(new Set<(state: PatientState) => void>())
const stateRef = useRef(state)
stateRef.current = state
```

- [ ] **Step 2: Update state message handler to notify audio subscribers**

In the `message.type === 'state'` branch, change:
```tsx
setState(previous => snapshotToState(message, previous))
```
To:
```tsx
setState(previous => {
  const next = snapshotToState(message, previous)
  stateRef.current = next
  return next
})
```

And after that `setState` call, add:
```tsx
audioSubscribers.current.forEach(cb => cb(stateRef.current))
```

- [ ] **Step 3: Create audioSource in a useMemo**

```tsx
const audioSource = useMemo(() => ({
  subscribe: (cb: (state: PatientState) => void) => {
    audioSubscribers.current.add(cb)
    return () => { audioSubscribers.current.delete(cb) }
  },
  getElapsedSeconds: () => elapsedSeconds,
}), [elapsedSeconds])
```

- [ ] **Step 4: Add audioSource to bridge value**

```tsx
const bridgeValue = useMemo<SimulationBridgeValue>(() => ({
  ...
  audioSource,
  ...
}), [...existing deps..., audioSource, ...])
```

- [ ] **Step 5: Run typecheck**

Run: `npx tsc -b`
Expected: PASS.

---

## Chunk 6: Polish

**Problem:** PhaseTimeline doesn't highlight current phase. Top bar shows both Pause/Resume regardless of state. Session code display is small.

**Files:**
- Modify: `ui/components/Trainer/PhaseTimeline.tsx`
- Modify: `ui/pages/TrainerView.tsx`
- Modify: `ui/index.css`

### Task 6.1: Enhance PhaseTimeline

**File:** `ui/components/Trainer/PhaseTimeline.tsx`

- [ ] **Step 1: Add bridge import and read phase**

```tsx
import { useSimulationBridge } from '../../context/SimulationBridge'

const { scenarioMetadata, send } = useRemoteSimulation()
const { phase } = useSimulationBridge()
```

- [ ] **Step 2: Add running indicator**

In the phase card `<strong>`, add an inline style:
```tsx
<strong style={{
  color: phase === 'running' ? '#1d83a6' : undefined,
}}>{phase.id}</strong>
```

### Task 6.2: Disable Pause/Resume by state

**File:** `ui/pages/TrainerView.tsx`

- [ ] **Step 1: Read phase and destructure connectionStatus**

```tsx
import { useSimulationBridge } from '../context/SimulationBridge'

const { sessionCode, roster, send, connectionStatus } = useRemoteSimulation()
const { phase } = useSimulationBridge()
const isRunning = phase === 'running'
```

- [ ] **Step 2: Update buttons**

```tsx
<button onClick={() => send({ type: 'pause' })} disabled={!isRunning}>Pause</button>
<button onClick={() => send({ type: 'resume' })} disabled={isRunning}>Resume</button>
```

### Task 6.3: Make session code prominent

**File:** `ui/pages/TrainerView.tsx` + `ui/index.css`

- [ ] **Step 1: Update session code span**

Replace:
```tsx
<span>Code {sessionCode ?? '...'}</span>
```

With:
```tsx
<span className="session-code-display">
  Code <strong>{sessionCode ?? '...'}</strong>
</span>
```

- [ ] **Step 2: Add CSS**

```css
.session-code-display {
  font-size: 16px;
  letter-spacing: 2px;
}

.session-code-display strong {
  font-family: "Courier New", monospace;
  font-size: 24px;
  color: #1d83a6;
}
```

---

## Chunk 7: Verification

- [ ] **Step 1: Install new dep**

```bash
npm install
```

- [ ] **Step 2: Run all tests**

```bash
npm run test
```
Expected: all existing 117 tests PASS.

- [ ] **Step 3: Run typecheck**

```bash
npx tsc -b
```
Expected: PASS.

- [ ] **Step 4: Run lint**

```bash
npm run lint
```
Expected: PASS.

- [ ] **Step 5: Run build**

```bash
npm run build
```
Expected: PASS (tsc -b + vite build + tsup).

---

## Verification checklist

| # | Test | How |
|---|------|------|
| 1 | Trainer name doesn't affect trainee name | Open lobby, type in trainer field → trainee field stays empty |
| 2 | Trainee name doesn't affect trainer name | Type in trainer field, then type in trainee field → trainer field unchanged |
| 3 | `?join=7K3M9P` auto-fills session code | Open `http://localhost:5173?join=7K3M9P` → code field shows "7K3M9P" |
| 4 | `?join=` removed from URL after read | After page load, URL bar no longer has `?join=` |
| 5 | QR code renders in trainer view | Start trainer session → QR canvas with scannable code appears |
| 6 | Connection error banner shows | While in a session, kill server → "Connection lost" banner appears |
| 7 | Connection info banner shows briefly | Page load shows "Connecting to server..." until connected |
| 8 | Waveforms visible immediately | Start trainer session → waveforms drawn right away, no flat line flash |
| 9 | Alarm sounds work in remote mode | Trigger an alarm in remote session → hear beeps |
| 10 | Pause disabled when not running | Before scenario starts → both Pause/Resume disabled |
| 11 | Session code display is prominent | Top bar shows code in larger blue monospace font |
