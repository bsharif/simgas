# Product

## Purpose

SimGas reproduces the feel of an anaesthetic theatre monitor in a browser. A simulated patient
(ECG, SpO₂, NIBP, capnography, respiratory trace) is driven by a physiology engine that responds
to drugs, ventilator changes, and procedures the way a real patient would (approximately — this is
a teaching tool, not a medical device). A **scenario** plays out a clinical emergency in real time;
doing the right things in time resolves it, and the run ends with a structured debrief.

It is explicitly **not** for clinical use, diagnosis, treatment, or patient monitoring.

## Target users

- Anaesthetic trainees and consultants drilling crisis recognition and management algorithms.
- Medical students and ICU/ED trainees learning to read a monitor and recognise deterioration
  patterns.
- Simulation faculty who want a low-friction, high-fidelity case generator for a laptop or
  projector, without needing a sim centre.
- ODPs, anaesthetic nurses, and theatre teams rehearsing emergency drills.

## Core workflows

1. **Solo play** — pick a scenario and mode (guided / exam / free play), run it entirely in the
   browser with no backend or network.
2. **Trainer-trainee sessions** — a trainer hosts a room on their laptop; trainees join from
   phones via a 6-character code or QR code. The trainer controls scenario start, can override
   physiology, inject events, take notes, and open a shared debrief when the case ends. See
   `docs/local-network-setup.md`.
3. **Debrief and review** — after a scenario ends, a structured debrief shows the clinical rubric
   assessment (critical actions done/late/missed, dangerous actions, time-to-first-action), a
   replayable vitals timeline with intervention markers, the full event log, and the scenario's
   teaching content. One click copies a markdown summary for teaching records.
4. **Scenario authoring** — educators write new scenarios as Markdown files (YAML frontmatter +
   debrief body) with no programming required; `npm run lint:scenarios` validates mechanics, and
   `CONTRIBUTING.md`'s clinical review checklist governs content quality.

## Key features

- Realistic monitor UI: ECG, plethysmograph, capnography, respiratory trace, optional arterial
  line, all standard numerics.
- Interventions across drugs, airway manoeuvres, ventilation changes, and procedures (arterial
  line, fluid bolus, defibrillation, CPR, chest decompression).
- Anaesthetic machine controls: FiO₂, tidal volume, PEEP, gas flow, RR, sevoflurane, manual bag
  ventilation.
- Priority-escalating audio alarms (cyan → yellow → red) with a two-minute mute.
- Fifteen built-in scenarios grouped into teaching packs, with clinically coherent completion
  bundles and physiological consequences for harmful actions (e.g. unsynchronised shock on SVT
  can induce VF).
- Three modes with real semantics: guided (progressive hints), exam (no hints, scored
  afterwards), free play (sandbox, no scripted ending).
- Configurable monitor layout (toggle traces, Default/Cardiac/Neuro presets), persisted locally.

## Product philosophy

- **Local-first and offline-capable.** Solo play needs nothing but a browser. Trainer-trainee mode
  runs over a local network with no cloud dependency.
- **Educator-owned content.** Scenarios are plain Markdown, not code — clinicians author and
  review them without a developer in the loop.
- **Clinically coherent, not "magic button."** Scenario completion requires a bundle of correct
  actions, not a single trigger, and harmful actions have real consequences — see
  `CONTRIBUTING.md`'s clinical review checklist.
- **Swift-portable core.** The physiology engine is pure TypeScript with no framework
  dependencies, so it can be re-implemented for a native iOS app without a rewrite of the
  simulation logic.
