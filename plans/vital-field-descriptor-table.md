# Collapse the four-way vital field duplication into a descriptor table

## Objective

Make "add a patient vital" a one-place change instead of a 4–6-place change, eliminating the
class of "forgot to wire it up" bugs that the current hand-enumerated field lists invite.

## Rationale

Every vital field is currently hand-enumerated in at least four places:

- `applyModifier` (`engine/interventions.ts` ~lines 84–138) — absolute, delta, and baseline
  handling per field;
- `applyDrift` (`engine/interventions.ts`) — per-field lerp toward `driftBaseline` at a
  per-field rate;
- `applySnap` and `applyBaseline` (`engine/scenarios/dsl/interpret.ts` ~lines 84–103);
- the predicate `var` evaluator switch (`engine/scenarios/dsl/predicate.ts` ~lines 293–315),
  plus alarm `rawValue` lookups in `engine/alarms.ts`.

`docs/architecture.md`'s "New patient field" extension point honestly documents the 5-step
manual wiring. That is a recipe for partial wiring: a field that snaps but doesn't drift, or
drifts but can't be read in predicates. The roadmap explicitly contemplates adding more
parameters (CVP, BIS, cardiac output…), so this duplication will compound.

## Proposed solution

Introduce a single field-descriptor table in `engine/patient.ts` (or a new
`engine/vitalFields.ts`), e.g.:

```ts
interface VitalFieldDescriptor {
  key: keyof PatientState;          // 'hr'
  deltaKey?: string;                // 'hrDelta'
  driftRatePerSec?: number;         // 1.0 BPM/sec
  predicateVar?: string;            // 'hr'
  clamp?: { min: number; max: number };
}
export const VITAL_FIELDS: VitalFieldDescriptor[] = [ ... ];
```

Rewrite `applyModifier`, `applyDrift`, `applySnap`/`applyBaseline`, and the predicate `var`
lookup to iterate/index this table. Nested structures (NIBP sys/dia/map) can be flattened
with accessor functions in the descriptor or handled as a small special case — do not force
the table to be perfectly uniform at the cost of readability. Keep behaviour byte-identical;
this is a pure refactor.

## Implementation steps

1. Write characterization tests first if coverage is thin: snapshot-style tests asserting
   `applyModifier`/`applyDrift`/`applySnap` outcomes for every field (these become the
   refactor safety net).
2. Add the descriptor table with the exact rates/clamps currently hard-coded.
3. Convert `applyDrift`, then `applyModifier`, then `applySnap`/`applyBaseline`, then the
   predicate `var` evaluator, running the engine test suite after each conversion.
4. Update the "New patient field" extension-point section in `docs/architecture.md` to
   describe the single-table workflow.
5. Run the full gate: `npm run lint && npm run typecheck && npm test &&
   npm run lint:scenarios`.

## Affected files/components

- `engine/patient.ts` or new `engine/vitalFields.ts` (descriptor table)
- `engine/interventions.ts` (`applyModifier`, `applyDrift`)
- `engine/scenarios/dsl/interpret.ts` (`applySnap`, `applyBaseline`)
- `engine/scenarios/dsl/predicate.ts` (`var` evaluator)
- `engine/alarms.ts` (value lookup, if applicable)
- Engine test files (characterization + existing suites)
- `docs/architecture.md` (extension point rewrite)

## Acceptance criteria

- Adding a hypothetical new drifting, snappable, predicate-readable numeric requires touching
  only `PatientState`/`createBaselineState` and one descriptor entry (demonstrate in a
  test or a short doc example).
- All engine, scenario integration, and server tests pass unchanged (no behavioural diff).
- No remaining per-field switch/if chains for modifier/drift/snap application.

## Complexity estimate

**M** — mechanical but wide within the engine; the risk is subtle behavioural drift, managed
by characterization tests; ~1–2 days.

## Risks / dependencies

- Coordinate with `fix-drift-baseline-release-semantics.md` and
  `fix-timed-drug-effect-expiry.md` — all three touch `applyModifier`/`applyDrift`. Land the
  two bug fixes first, then this refactor on top (the descriptor table makes future fixes
  easier but refactoring under an in-flight semantic change invites conflicts).
- Swift portability: keep the table plain data + pure functions (no clever TS type
  gymnastics) so the future Swift port can mirror it directly.
