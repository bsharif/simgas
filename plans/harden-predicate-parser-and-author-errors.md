# Harden the predicate parser and improve scenario-author error messages

## Objective

Close the predicate DSL's authoring foot-guns — no negative numbers, silently-misparsed
numeric literals, position-only error messages, seconds-only durations, and
first-tick-instead-of-load-time validation — so non-developer scenario authors (the
product's stated audience) get fast, clear feedback.

## Rationale

The DSL (`engine/scenarios/dsl/`) is the educator-facing surface of the product. Current
gaps, all confirmed in code:

1. **No negative numbers or subtraction** (`predicate.ts` tokenizer): `temp > -1` or any
   `a - b` throws `unexpected character "-"`. Authors cannot express negative literals at
   all.
2. **Malformed numbers parse silently** (`predicate.ts` ~lines 94–101): the tokenizer
   consumes any run of digits and dots, so `1.2.3` tokenizes as one number and `parseFloat`
   silently yields `1.2` — a typo becomes a wrong-but-valid predicate.
3. **Position-only errors**: failures read like `unexpected token ")" at 14 in: <expr>` — a
   character offset with no caret/visual pointer, hard to map back into multi-line YAML.
4. **Durations only accept seconds** (`schema.ts` ~lines 12–13, `parseDurationSec`): a
   2-minute event must be written `120s`; writing `2m` fails with a message that doesn't
   say minutes are unsupported.
5. **Unknown predicate variables throw at first evaluation tick, not at load**
   (`engine/scenarios/index.ts` runs schema + interpret only): a schema-valid predicate
   referencing a typo'd variable explodes mid-teaching-session instead of at load/lint time.
   `inspectPredicate` exists and the linter uses it — the runtime loader should too.
6. **`==`/`!=` are strict float equality** (`predicate.ts` ~lines 352–353): `fio2 == 1`
   against drifted values is fragile. Authors currently use inequalities, but nothing warns
   against `==` on numerics.

## Proposed solution

- Tokenizer: support a leading `-` on numeric literals (unary minus at minimum; binary
  `-`/`+` optional but cheap once unary works); validate numeric slices (single dot) and
  throw on malformed numbers.
- Errors: include the source expression with a caret line under the offending column, e.g.
  ```
  enter_when: time > 30 && any('adrenaline-*'
                                              ^ expected ")"
  ```
  and thread the frontmatter field name (`enter_when` of phase `untreated`) into the error.
- Durations: accept `ms`, `s`, `m` suffixes in the schema regex and `parseDurationSec`;
  update the error message to enumerate accepted units.
- Load-time validation: in `specToScenario` (or `loadAll` in `engine/scenarios/index.ts`),
  run `inspectPredicate` against `KNOWN_PREDICATE_VARIABLES`/`FUNCTIONS` and throw a clear
  error naming the scenario id, phase id, and unknown identifier.
- Numeric equality: either apply an epsilon (`Math.abs(a-b) < 1e-6`) for number-number
  comparisons, or have the linter warn on `==`/`!=` between a drifted variable and a numeric
  literal. Pick one and document it.

## Implementation steps

1. Extend `engine/scenarios/dsl/predicate.ts` tokenizer (unary minus, numeric validation)
   with tests in the predicate test file: `-1`, `1.2.3` (throws), `temp > -0.5`,
   unterminated string, empty expression.
2. Add a `formatPredicateError(expr, offset, message)` helper producing the caret rendering;
   use it in both the parser and `parse.ts`'s error paths. Snapshot-test the rendering.
3. Extend the duration regex/parsing in `engine/scenarios/dsl/schema.ts`; update
   `scripts/lint-scenarios.ts` if it re-validates durations.
4. Wire `inspectPredicate` validation into `specToScenario`
   (`engine/scenarios/dsl/interpret.ts`), throwing scenario/phase-qualified errors; add a
   test loading a spec with a typo'd variable and asserting the error message content.
5. Implement the chosen `==` policy; document operators/units in the scenario authoring
   reference (`CONTRIBUTING.md` or wherever the DSL is documented for authors).
6. Run `npm run lint:scenarios` and the full test suite; all 15 scenarios must still parse.

## Affected files/components

- `engine/scenarios/dsl/predicate.ts` (tokenizer, parser, error formatting, equality)
- `engine/scenarios/dsl/schema.ts` (duration units)
- `engine/scenarios/dsl/interpret.ts` (load-time `inspectPredicate` validation)
- `engine/scenarios/dsl/parse.ts` (error threading)
- `scripts/lint-scenarios.ts` (reuse the caret formatter for lint output)
- DSL test files (`predicate` and `parse` tests)
- `CONTRIBUTING.md` / authoring docs

## Acceptance criteria

- `temp > -1` parses; `1.2.3` is a parse error, not `1.2`.
- A predicate syntax error prints the expression with a caret and names the scenario,
  phase, and field.
- `at: 2m` works and equals 120 s; `at: 2h` fails with a message listing accepted units.
- A scenario with an unknown predicate variable fails at load (and lint) with a clear
  message, never at mid-run evaluation.
- All existing scenarios parse and integration tests pass.

## Complexity estimate

**M** — several small, well-isolated changes across the DSL plus tests; ~1–2 days.

## Risks / dependencies

- Grammar additions (unary minus) must not change precedence of existing expressions —
  cover with regression tests on current scenario predicates.
- None of this changes runtime scenario behaviour, so no clinical review needed unless
  scenario files are edited to use new units.
