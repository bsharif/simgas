# Extract and test the ScenarioCreator's spec↔form model

## Objective

Break the 1083-line `ScenarioCreator.tsx` — the largest file in the UI — into a pure,
unit-tested serialization/parsing model plus a thin form view, so the scenario-authoring
tool (a flagship educator-facing feature) stops being untested regex-heavy monolith code.

## Rationale

`ui/components/Scenario/ScenarioCreator.tsx` currently mixes three concerns in one file:

- spec ↔ form-state serialization (~lines 77–282),
- hand-rolled regex parsing of predicate/condition strings (~lines 168–201),
- a very large form UI (with ~122 inline `style={{}}` sites).

None of it is covered by any test. The regex condition parsing effectively re-implements a
fragment of the DSL grammar (`engine/scenarios/dsl/predicate.ts`) by pattern-matching — a
correctness risk that silently diverges from the real parser as the DSL evolves (e.g. when
`harden-predicate-parser-and-author-errors.md` adds negative numbers, the creator's regexes
won't know). Educators trust this tool to produce valid scenarios; a bug here produces
broken content with no feedback.

## Proposed solution

- Extract all pure logic into `ui/components/Scenario/scenarioCreatorModel.ts`:
  `specToFormState(spec)`, `formStateToSpec(form)`, and the condition parse/format helpers.
  No React imports, no DOM — plain functions over plain data.
- Replace the regex condition parsing with the engine's own DSL utilities where possible:
  `inspectPredicate` and the exported tokenizer/parser from
  `engine/scenarios/dsl/predicate.ts` are already importable from `ui/` (the one-way
  dependency allows it). Parse with the real grammar; keep regex only for the
  form-friendly round-tripping the real parser can't express, and document why.
- Unit-test the model heavily: round-trip (`spec → form → spec` is identity for every
  built-in scenario spec in `scenarios/`), condition parsing edge cases, and validation
  errors surfaced to the form.
- Slim the component to form state + rendering. (Inline-style cleanup belongs to
  `design-tokens-and-styling-consolidation.md`, not here — don't bundle.)

## Implementation steps

1. Read `ScenarioCreator.tsx` fully; catalogue every pure function and every regex.
2. Create `scenarioCreatorModel.ts`; move logic verbatim first (no behaviour change), and
   point the component at it. Commit.
3. Write the round-trip test using the real scenario specs (load via the DSL's `parse.ts`
   against the raw files in `scenarios/`, feed each spec through `specToFormState` →
   `formStateToSpec`, assert equivalence modulo intentional normalization).
4. Swap regex condition handling for the DSL parser/inspector; fix the divergences the
   round-trip test exposes.
5. Add targeted tests for the condition helpers (globs, `any()`/`count()`/`phase_done()`,
   operator precedence cases).

## Affected files/components

- `ui/components/Scenario/ScenarioCreator.tsx` (slimmed)
- new `ui/components/Scenario/scenarioCreatorModel.ts` + `scenarioCreatorModel.test.ts`
- imports from `engine/scenarios/dsl/predicate.ts` / `parse.ts`

## Acceptance criteria

- `ScenarioCreator.tsx` contains no serialization or parsing logic — only form state and
  rendering.
- Round-trip test passes for all 15 built-in scenarios.
- Condition parsing uses the engine DSL grammar (or documents precisely why a fragment
  can't); a DSL grammar change breaks a creator test rather than silently breaking the
  creator.
- `npm test` picks up the new tests (they're pure functions — the existing node
  environment suffices, no jsdom needed).

## Complexity estimate

**M** — a large extraction with meaningful test authoring, but zero intended behaviour
change; ~1–2 days.

## Risks / dependencies

- The round-trip test will likely expose existing creator bugs (fields dropped or
  mangled); fixing them is in scope but may grow the work — timebox and file follow-ups.
- Sequence relative to `harden-predicate-parser-and-author-errors.md`: after it, the
  creator inherits the improved grammar automatically via the shared parser.
