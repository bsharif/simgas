import { describe, it, expect } from 'vitest'
import { createBaselineState } from './patient'
import { applyDrift, applyModifier, invertModifierDeltas } from './interventions'

describe('applyDrift MAP semantics', () => {
  it('preserves an explicitly-set MAP when sys/dia do not drift this tick', () => {
    const state = createBaselineState()
    // sys/dia targets equal current, so they will not move.
    state.scenarioBaseline = { nibp: { sys: state.nibp.sys, dia: state.nibp.dia } }
    state.driftBaseline = { nibp: { sys: state.nibp.sys, dia: state.nibp.dia } }
    // A snapped narrow-pulse-pressure MAP that is NOT dia+(sys-dia)/3.
    state.nibp.map = 40

    applyDrift(state, 0.1)
    applyDrift(state, 0.1)

    // Old behaviour recomputed MAP every tick, clobbering the snap.
    expect(state.nibp.map).toBe(40)
  })

  it('recomputes MAP when sys/dia actually drift', () => {
    const state = createBaselineState()
    state.nibp = { sys: 120, dia: 80, map: 40 }
    // Drift sys/dia downward toward a hypotensive target.
    state.scenarioBaseline = { nibp: { sys: 60, dia: 40 } }
    state.driftBaseline = { nibp: { sys: 120, dia: 80 } }

    applyDrift(state, 1)

    // sys/dia moved, so MAP is re-derived from the new sys/dia (no longer 40).
    expect(state.nibp.map).not.toBe(40)
    expect(state.nibp.map).toBe(Math.round(state.nibp.dia + (state.nibp.sys - state.nibp.dia) / 3))
  })
})

describe('invertModifierDeltas', () => {
  it('negates every *Delta field and drops absolute/baseline fields', () => {
    const inverted = invertModifierDeltas({
      hrDelta: 15,
      spo2Delta: 3,
      etco2Delta: -0.3,
      rrDelta: 4,
      tempDelta: -0.5,
      nibpDelta: { sys: 25, dia: 10, map: 15 },
      // Absolute / baseline fields must NOT be reversed.
      hr: 120,
      ecgRhythm: 'sinus',
      consciousness: 'unconscious',
      baseline: { hr: 140 },
    })
    expect(inverted).toEqual({
      hrDelta: -15,
      spo2Delta: -3,
      etco2Delta: 0.3,
      rrDelta: -4,
      tempDelta: 0.5,
      nibpDelta: { sys: -25, dia: -10, map: -15 },
    })
  })

  it('applying a delta then its inverse returns state to the start', () => {
    const state = createBaselineState()
    const startHr = state.hr
    const startSys = state.nibp.sys
    const effect = { hrDelta: 20, nibpDelta: { sys: 25, map: 15 } }
    applyModifier(state, effect)
    expect(state.hr).toBe(startHr + 20)
    applyModifier(state, invertModifierDeltas(effect))
    expect(state.hr).toBe(startHr)
    expect(state.nibp.sys).toBe(startSys)
  })
})

describe('applyModifier baseline', () => {
  it('writes baseline fields into state.scenarioBaseline', () => {
    const state = createBaselineState()
    applyModifier(state, { baseline: { hr: 140, spo2: 80, nibp: { sys: 70, dia: 50 } } })
    expect(state.scenarioBaseline.hr).toBe(140)
    expect(state.scenarioBaseline.spo2).toBe(80)
    expect(state.scenarioBaseline.nibp).toEqual({ sys: 70, dia: 50 })
  })

  it('leaves state vitals unchanged when only baseline is set', () => {
    const state = createBaselineState()
    const hrBefore = state.hr
    applyModifier(state, { baseline: { hr: 140 } })
    expect(state.hr).toBe(hrBefore)
  })

  it('applies immediate hrDelta on top of any baseline', () => {
    const state = createBaselineState()
    applyModifier(state, { baseline: { hr: 140 } })
    applyModifier(state, { hrDelta: 15 })
    expect(state.hr).toBe(78 + 15)
    expect(state.scenarioBaseline.hr).toBe(140)
  })
})

describe('applyDrift', () => {
  it('drifts state.hr toward driftBaseline.hr at the configured rate', () => {
    const state = createBaselineState()
    state.hr = 78
    state.driftBaseline.hr = 138
    applyDrift(state, 10) // 10 sec at 0.75 BPM/sec = +7.5
    expect(state.hr).toBeCloseTo(85.5, 5)
  })

  it('snaps to target when remaining gap is less than one step', () => {
    const state = createBaselineState()
    state.hr = 79.5
    state.driftBaseline.hr = 80
    applyDrift(state, 1) // 1 sec at 0.75 BPM/sec = +0.75, gap is 0.5
    expect(state.hr).toBe(80)
  })

  it('does nothing for fields with no drift baseline target', () => {
    const state = createBaselineState()
    state.hr = 78
    applyDrift(state, 5)
    expect(state.hr).toBe(78)
  })

  it('persists drug deltas across drift ticks (regression for Phase 1.4)', () => {
    const state = createBaselineState()
    state.hr = 100
    state.driftBaseline.hr = 130

    applyModifier(state, { hrDelta: 15 })
    expect(state.hr).toBe(115)

    // One sec of drift: gap is 130-115=15, drift step 0.75 → 115.75.
    applyDrift(state, 1)
    expect(state.hr).toBeCloseTo(115.75, 5)
  })

  it('smooths driftBaseline toward scenarioBaseline before drifting state', () => {
    const state = createBaselineState()
    state.hr = 78
    state.scenarioBaseline.hr = 130
    applyDrift(state, 10) // 10 sec of smoothing at 2.0 BPM/sec: +20 toward 130
    // driftBaseline initializes from current state (78), then smooths toward 130
    expect(state.driftBaseline.hr).toBeCloseTo(98, 5)
    expect(state.driftBaseline.hr).toBeLessThan(130)
    // State drifts at 0.75 BPM/sec toward the moving driftBaseline
    expect(state.hr).toBeGreaterThan(78)
    expect(state.hr).toBeLessThan(100)
  })
})
