# Current state

Snapshot as of 2026-07-05 (session lifecycle hardening). Update this file
whenever behaviour changes; it should always reflect what actually works today, not what's
planned.

## What works

- **Solo play**: full physiology engine, 15 built-in scenarios across teaching packs, guided/exam/
  free-play modes, configurable monitor layout, Web Audio alarms with priority escalation. Timed
  drug effects now wear off when their `durationMs` expires (a bolus no longer props vitals up
  forever); the additive delta is reversed at expiry on top of the drift trajectory. Pausing
  fully gates learner actions — no dosing, machine-setting changes, or manual-breath physiology
  while paused — and the manual-breath debounce runs on the sim clock.
- **Scenario DSL**: markdown scenarios with YAML frontmatter, predicate mini-language
  (`enter_when`/`resolve_when`/`fail_when`), `npm run lint:scenarios` validation (schema,
  references, reachability).
- **Debrief**: clinical rubric assessment (critical/supporting/dangerous actions, time-to-action),
  replayable vitals timeline, event log, markdown export.
- **Trainer-trainee mode**: WebSocket rooms with join codes/QR invites, waiting-room-until-start
  flow, authoritative server engine, trainer overrides, event injection, reconnect tokens, synced
  dose ledger, actor-attributed action log, shared trainer-controlled debrief reveal. Remote
  monitor surfaces show a `-?-` standby treatment until the first authoritative snapshot
  (and briefly after a restart) so trainees never see a fabricated healthy patient. Terminal
  state broadcasts bypass the routine 10 Hz throttle to avoid trainee/trainer desync (see
  `docs/architecture.md` and `docs/reviews/2026-06-11-simgas-deep-dive-review.md`).
  Session lifecycle is hardened: a periodic cleanup interval reaps expired rooms, empty rooms
  pause their engine to near-zero CPU, the 100-room cap returns a client-visible `server_full`
  error, and the message handler is guarded against uncaught throws (see `docs/decisions.md`).
- **Test coverage**: Vitest unit/integration tests for engine and server, Playwright E2E specs
  (`e2e/room.spec.ts`, `e2e/solo.spec.ts`) covering fast-forward and debrief flows, coverage
  reporting (`npm run coverage`), CI running lint/typecheck/test/build + a separate E2E job.
- **Accessibility**: core screens meet WCAG AA contrast (per `3c97717`).
- **Mobile**: trainee session viewport uses `dvh` so content isn't clipped on mobile browsers
  (per `36a99e0`).

## Partially implemented / known limitations

- UI component testing is bootstrapped — Vitest runs a jsdom project for `ui/**/*.test.tsx`
  (Testing Library) alongside the node project, with seed tests for NumericTile,
  SessionErrorScreen, RubricReport, and RightPanel. Coverage is still thin (a seed suite, not
  broad component coverage) and canvas waveform drawing remains E2E/manual territory.
- Solo mode is responsive: on phone/tablet viewports the monitor stacks above a full-width
  control panel (dvh-aware) instead of the desktop 62% split, so the zero-friction entry point
  works on handhelds. Desktop layout unchanged; a mobile-viewport E2E covers the flow.
- Debrief dialogs are proper modals: focus moves in on open, is trapped (Tab/Shift-Tab cycle
  within), Escape closes via the same dismiss path, and focus returns to the trigger on close
  (`useModalDialog`, `aria-modal`). E2E covers the focus trap + Escape.
- Accessible alarms: numeric tiles carry a non-colour severity glyph (`***`/`**`/`*`) and an
  accessible name ("HR 130, critical alarm"); a live region announces alarm onset/escalation to
  screen readers (throttled to real severity changes); machine sliders expose aria-valuetext and
  decorative emoji are `aria-hidden`. Colourblind-safe + VoiceOver/NVDA-legible.
- Reduced motion: a `prefers-reduced-motion: reduce` CSS block replaces the infinite alarm
  blink/pulse animations with steady high-visibility states (waveform sweep is content motion
  and is preserved). An optional in-app "reduce waveform motion" toggle was deferred (backlog).
- No native iOS app yet — the engine is designed to be portable to Swift, but that port hasn't
  started (see `docs/product.md` philosophy note and the PRD's iOS launch target).
- Optional/future PRD parameters (CVP display beyond basic support, BIS, neuromuscular monitoring,
  cardiac output, ICP, EEG, ventilator loops) are not fully modelled — check `engine/patient.ts`
  for what's currently tracked before assuming a parameter exists.
- No authentication or persistence beyond localStorage (monitor layout) and in-memory session
  state — trainer-trainee rooms don't survive a server restart.

## Current priorities

Recent work (per git history) has focused on hardening trainer-trainee reliability, adding a
clinical rubric layer, expanding test coverage (E2E/regression/server-integration), and closing
accessibility/mobile gaps. See `tasks/active.md` for what's actively being worked on and
`docs/roadmap.md` for longer-range direction.
