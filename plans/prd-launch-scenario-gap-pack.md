# Author the missing PRD launch scenarios as a new content pack

## Objective

Close the gap between the PRD's launch scenario list and the 15 scenarios that exist,
adding the missing crises as clinically reviewed `.md` scenario content. More coherent
curriculum coverage is the highest-leverage product growth available — the DSL, rubric,
packs, and lint tooling all exist; this is content, not code.

## Rationale

`scenarios/` today: air-embolism, anaphylaxis, aspiration, bradycardia, bronchospasm, cico,
haemorrhagic-shock, high-spinal, laryngospasm, last, malignant-hyperthermia,
oesophageal-intubation, svt, tension-pneumothorax, vf-cardiac-arrest.

The PRD (§5.3, "Included at Launch") also lists, currently absent:

- **Airway**: difficult airway (distinct from CICO), circuit disconnection
- **Respiratory**: hypoxia (as a diagnostic-uncertainty case), pulmonary embolism
- **Metabolic**: hyperkalaemia, hypoglycaemia
- **Obstetric**: amniotic fluid embolism, PPH (the deep-dive review also proposed an
  obstetric pack)

Circuit disconnection, hyperkalaemia, and PE in particular are bread-and-butter exam/drill
cases educators will look for; obstetric emergencies would open the tool to a whole
teaching audience currently unserved.

## Proposed solution

Author the scenarios in two waves, each as a proper pack with full rubric metadata:

1. **Wave 1 (no engine changes needed)**: circuit disconnection, hyperkalaemia,
   hypoglycaemia, pulmonary embolism, difficult airway. Verify first against
   `engine/patient.ts`/`predicate.ts` that required signals exist (e.g. circuit
   disconnection can be modelled with existing capnography-shape + vent state; hyperkalaemia
   needs an ECG rhythm/morphology check — a peaked-T/broad-complex `EcgRhythm` variant may
   be the one small engine addition, which is an established extension point).
2. **Wave 2 (obstetric pack)**: amniotic fluid embolism, PPH — may need a couple of
   interventions (e.g. uterotonics) added to `INTERVENTIONS`, also an established extension
   point.

Each scenario follows the existing authoring pipeline: YAML frontmatter phase machine +
debrief body, full rubric fields (`learning_objectives`, `critical_actions`,
`supporting_actions`, `dangerous_actions`, `references`, `author`, `last_reviewed`,
`pack`, `qrh`), `npm run lint:scenarios` clean, integration regression tests for
success/failure paths, and the `CONTRIBUTING.md` clinical review checklist (guideline
references: AAGBI/RCoA QRH sections, ALS hyperkalaemia algorithm, OAA/AAGBI obstetric
guidelines).

## Implementation steps

1. Gap analysis per scenario: for each, list the predicate variables, interventions, ECG
   rhythms, and capnography shapes it needs; diff against what exists; produce the (small)
   engine-extension list.
2. Land any engine extensions first via the documented extension points (new `EcgRhythm`
   variant + `generateECGSample` branch; new `INTERVENTIONS` entries + RightPanel wiring),
   each with engine tests.
3. Author Wave 1 scenarios one PR each: scenario file + integration test in
   `engine/scenarios/scenarios.integration.test.ts` + clinical checklist sign-off.
4. Author Wave 2 (obstetric pack) the same way; add the pack to the scenario picker's pack
   grouping (content-driven; verify the pack selector picks it up automatically).
5. Update `docs/current-state.md` (scenario count/packs) and `docs/roadmap.md`.

## Affected files/components

- `scenarios/*.md` (new files — the bulk of the work)
- `engine/patient.ts`, `engine/waveforms.ts`, `engine/interventions.ts` (small, per gap
  analysis), `ui/components/RightPanel/` (wiring new interventions)
- `engine/scenarios/scenarios.integration.test.ts`
- `docs/current-state.md`, `docs/roadmap.md`

## Acceptance criteria

- Each new scenario: lints clean, has success and failure integration tests, has complete
  rubric metadata, and has passed the `CONTRIBUTING.md` clinical review checklist with a
  named reviewer and references.
- Playable end-to-end in guided, exam, and free-play modes.
- PRD §5.3 launch list fully represented (or a recorded decision in `docs/decisions.md`
  for any deliberately dropped case).

## Complexity estimate

**L** — 7–8 scenarios each needing clinical authoring + review + tests, plus small engine
extensions; multi-week elapsed (review-gated), though each scenario is individually small.

## Risks / dependencies

- Clinical review capacity is the bottleneck — the checklist requires clinician sign-off;
  sequence scenarios so review happens in parallel with authoring the next.
- Hyperkalaemia's ECG morphology is the main engine risk (new waveform work); prototype it
  first.
- Independent of all engineering plans; benefits from
  `harden-predicate-parser-and-author-errors.md` landing first (better authoring errors)
  but does not require it.
