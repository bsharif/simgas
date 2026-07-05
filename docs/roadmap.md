# Roadmap

Historical detail lives under `docs/superpowers/plans/`. This file tracks the high-level
direction; keep it in sync with `tasks/active.md` and `docs/current-state.md` as work lands.

## Completed

- **v0.1.0 — Foundations.** CI, pre-commit hooks, branching conventions.
- **v0.2.0 — Engine + UI bug fixes.** Pause respect, persistent rAF, drift-baseline scenarios,
  tube-position state, scenario phase first-class, throttled React updates.
- **v0.3.0 — Scenario DSL.** YAML frontmatter + markdown body, predicate mini-language,
  interpreter, lint CLI.
- **v0.4.0 — Configurable monitor + extras.** Runtime-toggleable traces, dose tracking with
  cooldown, Web Audio alarms with priority escalation, post-scenario debrief view.
- **v0.5.0 — Realtime multi-user.** Server-backed trainer-trainee rooms over WebSocket, join
  codes/QR invites, authoritative server engine, trainer overrides/event injection, reconnect
  tokens, deterministic local waveform regeneration.
- **v0.6.0 — Teaching workflow.** Waiting room with explicit case start, synced dose ledger and
  roster state, attributed action timeline, trainer notes/teaching moments, shared remote
  debrief, clinical rubric layer, vitals timeline replay, bundle-based scenario completion,
  real guided/exam/free-play semantics, stricter scenario linting.
- **Reliability & QA hardening (2026-06).** Trainer-trainee terminal-state desync fix, E2E/
  regression/server-integration test layers, coverage reporting, scenario pack selector, WCAG AA
  contrast pass on core screens, fast-forward + debrief E2E coverage, mobile viewport (`dvh`) fix.

## In progress

- See `tasks/active.md` for what's currently being worked on.

## Planned

- Expand UI-level automated testing beyond E2E (current Vitest coverage is `engine/`/`server/`
  only).
- Continue closing gaps identified in
  `docs/reviews/2026-06-11-simgas-deep-dive-review.md` not yet addressed by the reliability
  hardening pass above — re-review that doc against `docs/current-state.md` to find what remains.

## Future ideas

- Native iOS implementation of the physiology engine (per the PRD's original launch target),
  reusing the pure-TypeScript engine as a design reference.
- Additional PRD-listed monitor parameters not yet modelled: CVP depth, BIS, neuromuscular
  monitoring, cardiac output, ICP, EEG, ventilator loops.
- Pause/rewind/replay tooling for educators beyond the current debrief timeline replay.
- Custom scenario configuration UI for educators who don't want to hand-edit Markdown.
