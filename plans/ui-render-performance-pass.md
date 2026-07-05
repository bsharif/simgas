# UI render-performance pass (memoization, provider scoping, idle rAF, debrief parsing)

## Objective

Stop the entire Monitor + RightPanel subtree from re-rendering wholesale at 5 Hz with zero
memoization, stop solo-mode providers from running timers during remote sessions, pause
canvas rAF loops when occluded, and memoize debrief parsing — restoring performance headroom
for the low-end tablets and phones the product targets.

## Rationale

Confirmed hot spots (there is currently not a single `React.memo`/`memo(` usage in `ui/`):

1. **5 Hz full-subtree re-render.** `ui/context/SimulationContext.tsx` flushes state every
   200 ms (~lines 99–109) and rebuilds a fresh `bridgeValue` object each flush
   (~lines 168–198), so every `useSimulationBridge` consumer re-renders 5×/s.
   `ui/components/Monitor/Monitor.tsx` (~lines 37–56) recomputes `pairedNumericIds`,
   `bands`, `tiles`, and `new Date()` per render; `RightPanel.tsx` re-runs its full
   tab/intervention/`describeCooldown` mapping (~lines 403–485) 5×/s *plus* an independent
   5 Hz `cooldownTick` interval (~lines 337–341).
2. **Double provider tree.** `ui/App.tsx` (~lines 80–89) mounts
   `SimulationProvider → MonitorLayoutProvider → AlarmsProvider` globally, and remote
   screens mount a second `RemoteSimulationProvider → MonitorLayoutProvider →
   AlarmsProvider` stack (~lines 66–75). During a remote session the *solo* `AlarmsProvider`
   keeps running `useAlarms`' 500 ms interval (`ui/hooks/useAlarms.ts` ~lines 75–78) against
   the idle baseline patient — wasted work and two live `MonitorLayoutContext`s.
3. **Always-on rAF.** Each `MonitorBand` mounts a persistent rAF loop with `active`
   hard-coded `true` (`ui/components/Monitor/ECGCanvas.tsx` ~line 81); loops keep drawing
   when the debrief overlay fully covers the monitor or the tab is hidden.
4. **Unmemoized debrief work.** `DebriefView.tsx` (~lines 26–29) calls
   `engine.getVitalsHistory()`, `getInterventionEvents()`, and `renderDebriefMarkdown(...)`
   in the render body; `RemoteDebrief.tsx` (~line 33) likewise re-parses markdown on every
   parent render.

## Proposed solution

- **Split the bridge context** into a stable-commands context (callbacks, engine ref —
  changes never) and a fast-state context (vitals snapshot, phase, elapsed) so
  command-consuming components stop re-rendering on vitals ticks.
- `React.memo` the leaf/mid components (`NumericTile`, `MonitorBand`, `RightPanel` panes,
  event-log rows) and `useMemo` derived arrays (`bands`, `tiles`, intervention maps) keyed
  on their actual inputs.
- **Scope providers to screens**: mount `SimulationProvider`/`AlarmsProvider` only under
  solo routes/screens and the remote stack only under remote screens (coordinate with
  `client-routing-and-session-recovery.md` which restructures the same tree — if both are
  planned, land routing first and hang providers off routes).
- Drive the `active` prop of `useCanvasRenderer` from visibility: false when
  `document.hidden` or when a full-screen overlay (debrief) is open.
- `useMemo` the debrief markdown/history extraction keyed on run identity.

## Implementation steps

1. Baseline measurement: React DevTools Profiler flamegraph of a running scenario + a
   `chrome-devtools` performance trace on a throttled mobile profile; save numbers.
2. Context split in `SimulationContext.tsx` / `RemoteSimulationContext.tsx` /
   `SimulationBridge.tsx` (keep the `SimulationBridge` consumer API; add a
   `useSimulationCommands()` hook so most consumers migrate mechanically).
3. Memoize Monitor/RightPanel derivations and leaves; remove the redundant `new Date()`
   per render (drive the clock from the existing 5 Hz tick or a dedicated 1 Hz effect).
4. Provider scoping in `App.tsx`.
5. Visibility-driven `active` for canvases (`useCanvasRenderer.ts` already accepts the
   flag; wire it).
6. Debrief memoization.
7. Re-measure; assert render counts via a profiler pass and add a lightweight unit guard
   (e.g. a render-count test on `NumericTile` with unchanged props under jsdom, if the
   component test infrastructure exists — see `ui-component-test-infrastructure.md`).

## Affected files/components

- `ui/context/SimulationContext.tsx`, `ui/context/RemoteSimulationContext.tsx`,
  `ui/context/SimulationBridge.tsx`
- `ui/components/Monitor/Monitor.tsx`, `NumericTile.tsx`, `MonitorBand.tsx`,
  `ECGCanvas.tsx`, `SimpleWaveformCanvas.tsx`
- `ui/components/RightPanel/RightPanel.tsx`
- `ui/components/Debrief/DebriefView.tsx`, `RemoteDebrief.tsx`
- `ui/hooks/useCanvasRenderer.ts`, `ui/hooks/useAlarms.ts`
- `ui/App.tsx`

## Acceptance criteria

- With a scenario running and no user interaction, only components whose displayed values
  changed re-render on a state flush (verified via Profiler; document before/after).
- During a remote session, no solo-mode timers/intervals are running (assertable by
  checking the solo `AlarmsProvider` is unmounted).
- Canvas rAF loops stop while the debrief is open / tab hidden and resume cleanly.
- No behavioural changes: full E2E suite passes; waveforms remain 60 fps when visible.

## Complexity estimate

**M** — mechanical but wide across the UI, needs profiling discipline to prove the win;
~2–3 days.

## Risks / dependencies

- Context splitting risks stale-closure bugs in command callbacks — keep commands in refs
  or stable useCallback identities and rely on the E2E suite.
- Sequence relative to `client-routing-and-session-recovery.md` (provider scoping overlaps
  with route restructuring) and `unify-debrief-views.md` (debrief memoization lands
  naturally inside the shared layout).
- Do not touch `useCanvasRenderer`'s persistent-rAF design (the deps footgun is documented
  in `docs/architecture.md`).
