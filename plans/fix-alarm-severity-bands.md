# Fix clinically-backwards alarm severity bands

## Objective

Replace the dimensionally wrong alarm severity heuristic with explicit per-numeric severity
bands so alarm priority (cyan/yellow/red) matches clinical reality. This is the single most
impactful clinical-accuracy fix in the alarms path — the whole point of the product is
teaching people to respond to monitor alarms correctly.

## Rationale

`engine/alarms.ts` (~lines 65–74) decides cyan-vs-yellow with
`gap > Math.abs(alarmLo|alarmHi) * 0.15` — i.e. the severity boundary is *15% of the
absolute threshold value*. That rule is meaningless for offset (non-zero-based) scales.
With the bounds in `ui/components/Monitor/layout.ts` (~lines 62–72):

- **SpO₂** alarmLo 92 → yellow only below 92 − 13.8 = **78.2**. An SpO₂ of 79–91 renders as
  advisory cyan. Clinically, SpO₂ 88 is a genuine mid/high-priority alarm.
- **Temp** alarmHi 38.5 → yellow only above **44.3** (incompatible with life); 39–40 °C
  (the malignant hyperthermia teaching range) shows as cyan.
- **ETCO₂** alarmHi 6.5 → yellow only above **7.48**.

A simulator that under-prioritizes hypoxia and hyperthermia alarms actively mis-teaches the
one skill it exists to train.

## Proposed solution

Give each monitor numeric explicit severity thresholds instead of deriving severity from a
ratio. Extend the numeric config with optional `warnLo`/`warnHi` (yellow band) alongside the
existing `alarmLo`/`alarmHi`, and add absolute `critLo`/`critHi` for red where the current
hard-coded criticals live (e.g. SpO₂ < 85). Severity is then a straightforward band lookup:
`crit* breached → red`, `alarm* breached → yellow`, `warn* breached → cyan` (or map
alarm→cyan/warn→yellow — pick one mapping and document it). Thresholds should be reviewed
against a real monitor's default alarm limits (e.g. IntelliVue adult defaults) as part of the
clinical checklist.

## Implementation steps

1. Read `engine/alarms.ts` and `ui/components/Monitor/layout.ts` end-to-end; inventory every
   numeric with `alarmLo`/`alarmHi` and any hard-coded critical constants.
2. Extend the numeric threshold type (wherever `MonitorNumeric`/alarm bounds are declared)
   with explicit band fields; delete the `* 0.15` heuristic in `engine/alarms.ts`.
3. Populate clinically sensible defaults per numeric (HR, SpO₂, ETCO₂, RR, temp, NIBP
   sys/dia/MAP, FiO₂ as applicable). Record the chosen limits and their source in
   `docs/decisions.md` (append-only) since this is a clinical-content decision.
4. Verify the escalation pipeline downstream still works: `ui/hooks/useAlarms.ts` priority
   derivation, audio escalation, and the `alarm--red/yellow/cyan` CSS classes on
   `NumericTile`/`MonitorBand`.
5. Expand `engine/alarms.test.ts` with boundary tests per numeric: value just inside/outside
   each band asserts the expected severity (e.g. SpO₂ 91 → yellow, 84 → red, 93 → none).
6. Run the E2E suite — `e2e/solo.spec.ts` exercises alarm states during scenarios.

## Affected files/components

- `engine/alarms.ts` (severity classification)
- `ui/components/Monitor/layout.ts` (per-numeric threshold config)
- `engine/alarms.test.ts` (boundary coverage)
- `ui/hooks/useAlarms.ts` (verify only; behaviour should be unchanged given severities)
- `docs/decisions.md` (record chosen alarm limits + source)

## Acceptance criteria

- SpO₂ 88 produces at least a yellow (mid-priority) alarm; SpO₂ < 85 produces red.
- Temp 39.5 °C produces a yellow alarm (not cyan).
- No numeric derives severity from a percentage of its threshold value.
- `engine/alarms.test.ts` has explicit boundary tests for every banded numeric and passes.
- Alarm audio escalation and visual classes behave as before for the new severities.

## Complexity estimate

**M** — touches a clinically sensitive path across engine + monitor config with a required
threshold review; the code change itself is modest; ~1–2 days including clinical review.

## Risks / dependencies

- Threshold choices are clinical content — they need review per `CONTRIBUTING.md`'s clinical
  checklist, not just engineering judgment.
- Scenarios tuned to today's (broken) severities may now escalate audio earlier; verify no
  scenario becomes unplayably noisy (the two-minute mute exists as a fallback).
- Pairs well with, but does not depend on, `accessible-alarm-semantics.md` (which changes how
  severity is *presented*; this plan fixes how it is *computed*).
