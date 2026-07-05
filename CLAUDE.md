# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working in this repository.

`AGENTS.md` is the source of truth for project context, conventions, and commands — read it
first. Before making changes, also read the relevant files under `docs/`:

- `docs/architecture.md` — engine, scenario DSL, server, and UI internals and invariants.
- `docs/current-state.md` — what currently works, what's partial, known limitations.
- `docs/product.md` — what SimGas is for and who it's for.
- `docs/api.md` — the trainer-trainee WebSocket protocol.
- `docs/decisions.md` — why past architectural decisions were made.
- `tasks/active.md` — what's currently being worked on.

After any significant change, update the relevant doc: `docs/current-state.md` for behaviour
changes, `docs/architecture.md` for architecture changes, `docs/decisions.md` (append-only) for
significant design decisions, and `docs/roadmap.md`/`tasks/active.md` as scope progresses.
