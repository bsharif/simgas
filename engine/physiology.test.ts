import { describe, expect, it } from 'vitest'
import { SimulationEngine } from './physiology'
import type { Scenario } from './scenario'
import type { Intervention } from './interventions'

function createScenario(): Scenario {
  return {
    id: 'runtime-test',
    label: 'Runtime Test',
    description: 'Runtime test scenario',
    difficulty: 'easy',
    hints: [],
    initialModifiers: {},
    check: () => ({ modifiers: {}, events: [], resolved: false, failed: false }),
  }
}

function createRuntime() {
  let nowMs = 0
  let nextHandle = 1
  const callbacks = new Map<number, (timestamp: number) => void>()
  const cancelled: number[] = []

  return {
    runtime: {
      now: () => nowMs,
      scheduleFrame: (callback: (timestamp: number) => void) => {
        const handle = nextHandle++
        callbacks.set(handle, callback)
        return handle
      },
      cancelFrame: (handle: unknown) => {
        cancelled.push(Number(handle))
        callbacks.delete(Number(handle))
      },
    },
    setNow: (value: number) => {
      nowMs = value
    },
    runFrame: (handle: number, timestamp: number) => {
      callbacks.get(handle)?.(timestamp)
    },
    scheduledHandles: () => [...callbacks.keys()],
    cancelledHandles: () => cancelled,
  }
}

/** Advance the sim clock by ~`ms` in <=100ms tick steps (advances elapsedMs). */
function advanceSimMs(fake: ReturnType<typeof createRuntime>, ms: number): void {
  let remaining = ms
  while (remaining > 0) {
    const step = Math.min(100, remaining)
    const [handle] = fake.scheduledHandles()
    if (handle === undefined) break
    fake.setNow(fake.runtime.now() + step)
    fake.runFrame(handle, fake.runtime.now())
    remaining -= step
  }
}

describe('SimulationEngine runtime injection', () => {
  it('start schedules a frame with the injected runtime', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime })

    engine.start(createScenario())

    expect(fake.scheduledHandles()).toHaveLength(1)
  })

  it('stop cancels the scheduled runtime frame', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime })

    engine.start(createScenario())
    const [handle] = fake.scheduledHandles()
    engine.stop()

    expect(fake.cancelledHandles()).toEqual([handle])
  })

  it('togglePause uses the injected clock when resuming', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime })

    engine.start(createScenario())
    engine.togglePause()
    fake.setNow(5_000)
    engine.togglePause()

    const [handle] = fake.scheduledHandles()
    fake.runFrame(handle, 5_016)

    expect(engine.elapsedSeconds).toBeCloseTo(0.016, 3)
  })

  it('runtime tick delta clamps long delays at 100 ms', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime })

    engine.start(createScenario())

    const [handle] = fake.scheduledHandles()
    fake.runFrame(handle, 10_000)

    expect(engine.elapsedSeconds).toBeCloseTo(0.1, 3)
  })

  it('timeScale multiplies elapsed time (clamp applies before scaling)', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime, timeScale: 10 })

    engine.start(createScenario())
    const [handle] = fake.scheduledHandles()

    // 16 ms real frame → 0.16 s of sim time at 10×.
    fake.runFrame(handle, 16)
    expect(engine.elapsedSeconds).toBeCloseTo(0.16, 3)

    // A long delay clamps to 100 ms real first, then scales: +1.0 s.
    fake.runFrame(handle, 10_000)
    expect(engine.elapsedSeconds).toBeCloseTo(1.16, 3)
  })
})

describe('SimulationEngine modifier hook', () => {
  it('applies hook modifiers after scenario modifiers before broadcast', () => {
    const fake = createRuntime()
    const scenario = createScenario()
    scenario.check = () => ({
      modifiers: { hr: 80 },
      events: [],
      resolved: false,
      failed: false,
    })
    const seenHr: number[] = []
    const engine = new SimulationEngine({
      runtime: fake.runtime,
      modifierHook: () => ({ hr: 123 }),
    })
    engine.subscribe(state => seenHr.push(state.hr))

    engine.start(scenario)
    const [handle] = fake.scheduledHandles()
    fake.runFrame(handle, 16)

    expect(engine.state.hr).toBe(123)
    expect(seenHr.at(-1)).toBe(123)
  })
})

describe('SimulationEngine intervention history and manual ventilation', () => {
  it('records timestamped intervention events', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime })
    engine.start(createScenario())
    const [handle] = fake.scheduledHandles()
    fake.runFrame(handle, 16)

    engine.applyIntervention({
      id: 'test-drug',
      label: 'Test Drug',
      category: 'drug',
      description: '',
      effect: { hrDelta: 5 },
      durationMs: 0,
      onsetMs: 0,
    })

    const events = engine.getInterventionEvents()
    expect(events).toHaveLength(1)
    expect(events[0].id).toBe('test-drug')
    expect(events[0].atSec).toBeCloseTo(0.016, 3)
  })

  it('records realistic bag breaths as manual-vent interventions', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime })
    engine.start(createScenario())

    engine.setManualVentilation(true)
    engine.setManualVentilation(false)
    // Within the debounce window (sim time) — no second breath recorded.
    advanceSimMs(fake, 100)
    engine.setManualVentilation(true)
    engine.setManualVentilation(false)
    // Past the debounce window (sim time) — second breath recorded.
    advanceSimMs(fake, 600)
    engine.setManualVentilation(true)

    expect(engine.interventionList.filter(id => id === 'manual-vent')).toHaveLength(2)
    expect(engine.getDoseLedger().get('manual-vent')?.count).toBe(2)
  })
})

describe('SimulationEngine learning modes', () => {
  it('free play ignores scripted resolve/fail terminal states', () => {
    const fake = createRuntime()
    const scenario = createScenario()
    scenario.check = () => ({ modifiers: {}, events: [], resolved: true, failed: false })
    const engine = new SimulationEngine({ runtime: fake.runtime })
    engine.setMode('free')

    engine.start(scenario)
    const [handle] = fake.scheduledHandles()
    fake.runFrame(handle, 16)

    expect(engine.phase).toBe('running')
    // And the loop was not frozen (freeze() would cancel the frame).
    expect(fake.cancelledHandles()).toHaveLength(0)
  })

  it('passes freePlay and suppressHints flags to the scenario context', () => {
    const fake = createRuntime()
    const scenario = createScenario()
    const seenCtx: Array<{ freePlay?: boolean; suppressHints?: boolean }> = []
    scenario.check = (_elapsed, _interventions, ctx) => {
      seenCtx.push({ freePlay: ctx?.freePlay, suppressHints: ctx?.suppressHints })
      return { modifiers: {}, events: [], resolved: false, failed: false }
    }
    const engine = new SimulationEngine({ runtime: fake.runtime })
    engine.setMode('exam')

    engine.start(scenario)
    const [handle] = fake.scheduledHandles()
    fake.runFrame(handle, 16)

    expect(seenCtx.at(-1)).toEqual({ freePlay: false, suppressHints: true })
  })
})

describe('SimulationEngine vitals history', () => {
  it('records a sample on the terminal tick so the replay ends on the final state', () => {
    const fake = createRuntime()
    const scenario = createScenario()
    scenario.check = (elapsed) => ({
      modifiers: {},
      events: [],
      resolved: elapsed > 0.05,
      failed: false,
    })
    const engine = new SimulationEngine({ runtime: fake.runtime })

    engine.start(scenario)
    const [handle] = fake.scheduledHandles()
    fake.runFrame(handle, 16)
    const [handle2] = fake.scheduledHandles()
    fake.runFrame(handle2, 80)

    expect(engine.phase).toBe('resolved')
    const history = engine.getVitalsHistory()
    expect(history.length).toBeGreaterThan(0)
    expect(history.at(-1)!.hr).toBe(engine.state.hr)
  })
})

describe('SimulationEngine obstructed airway', () => {
  it('records but does not oxygenate bag breaths while the airway is obstructed', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime })
    engine.start(createScenario())
    engine.state.airwayObstructed = true
    engine.state.spo2 = 80
    engine.state.fio2 = 1.0

    engine.setManualVentilation(true)

    expect(engine.interventionList).toContain('manual-vent')
    expect(engine.state.spo2).toBe(80)

    // Once the obstruction clears (e.g. cricothyroidotomy), breaths work again.
    engine.setManualVentilation(false)
    engine.state.airwayObstructed = false
    advanceSimMs(fake, 700) // past the sim-clock debounce window
    engine.state.spo2 = 80 // reset after drift so the assertion isolates the breath
    engine.setManualVentilation(true)
    expect(engine.state.spo2).toBeGreaterThan(80)
  })
})

describe('pause gates learner actions', () => {
  const drug = {
    id: 'test-pressor',
    label: 'Test Pressor',
    category: 'drug' as const,
    description: '',
    effect: { hrDelta: 20 },
    durationMs: 0,
    onsetMs: 0,
  }

  it('records no intervention and changes no state while paused; resuming restores it', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime })
    engine.start(createScenario())
    const baselineHr = engine.state.hr

    engine.togglePause()
    engine.applyIntervention(drug)
    expect(engine.getInterventionEvents()).toHaveLength(0)
    expect(engine.state.hr).toBe(baselineHr)

    engine.togglePause()
    engine.applyIntervention(drug)
    expect(engine.getInterventionEvents()).toHaveLength(1)
    expect(engine.state.hr).toBe(baselineHr + 20)
  })

  it('manual breaths while paused move no gas and log nothing', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime })
    engine.start(createScenario())
    engine.state.spo2 = 80
    engine.state.fio2 = 1.0

    engine.togglePause()
    engine.setManualVentilation(true)

    expect(engine.state.spo2).toBe(80)
    expect(engine.interventionList).not.toContain('manual-vent')
  })

  it('machine settings changes are ignored while paused', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime })
    engine.start(createScenario())
    const fio2Before = engine.state.fio2

    engine.togglePause()
    engine.updateMachineSettings({ fio2: 0.6 })
    expect(engine.state.fio2).toBe(fio2Before)
  })

  it('debounce window is invariant in sim-time under timeScale', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime, timeScale: 10 })
    engine.start(createScenario())

    engine.setManualVentilation(true) // breath 1 (sim clock 0)
    engine.setManualVentilation(false)
    // advanceSimMs advances WALL time; at 10x that is 10x sim time.
    advanceSimMs(fake, 30) // 30ms wall = 300ms sim — within the 600ms sim window
    engine.setManualVentilation(true)
    engine.setManualVentilation(false)
    expect(engine.interventionList.filter(id => id === 'manual-vent')).toHaveLength(1)

    advanceSimMs(fake, 40) // +40ms wall = +400ms sim → 700ms sim total (> 600)
    engine.setManualVentilation(true)
    // The old wall-clock debounce (70ms wall < 600ms) would have blocked this;
    // the sim-clock debounce correctly lets it through at 700ms sim.
    expect(engine.interventionList.filter(id => id === 'manual-vent')).toHaveLength(2)
  })
})

describe('timed effect expiry', () => {
  function timedIntervention(id: string, hrDelta: number, onsetMs: number, durationMs: number): Intervention {
    return {
      id,
      label: id,
      category: 'drug',
      description: id,
      effect: { hrDelta },
      onsetMs,
      durationMs,
    }
  }

  function drive(fake: ReturnType<typeof createRuntime>, totalMs: number, stepMs = 16): void {
    let now = 0
    const target = now + totalMs
    while (now < target) {
      const [handle] = fake.scheduledHandles()
      if (handle === undefined) break
      now += stepMs
      fake.setNow(now)
      fake.runFrame(handle, now)
    }
  }

  it('raises HR at onset and returns to the drift trajectory after expiry', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime })
    engine.start(createScenario())
    const baselineHr = engine.state.hr

    engine.applyIntervention(timedIntervention('pressor', 20, 100, 1000))

    // Past onset: the delta is applied on top of the (flat) drift baseline.
    drive(fake, 300)
    expect(engine.state.hr).toBeGreaterThan(baselineHr + 15)

    // Past expiry: the additive contribution is reversed; drift holds baseline.
    drive(fake, 1200)
    expect(engine.state.hr).toBeCloseTo(baselineHr, 0)
  })

  it('only reverses its own contribution when another effect is still active', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime })
    engine.start(createScenario())
    const baselineHr = engine.state.hr

    // Short effect (+10, expires ~500ms) and a long one (+30, expires ~5s).
    engine.applyIntervention(timedIntervention('short', 10, 50, 500))
    engine.applyIntervention(timedIntervention('long', 30, 50, 5000))

    drive(fake, 200)
    expect(engine.state.hr).toBeGreaterThan(baselineHr + 35)

    // After the short one wears off, only its +10 is removed; +30 remains.
    drive(fake, 600)
    expect(engine.state.hr).toBeGreaterThan(baselineHr + 25)
    expect(engine.state.hr).toBeLessThan(baselineHr + 31)
  })

  it('advances and expires all effects with no iteration cap (>20 simultaneous)', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime })
    engine.start(createScenario())
    const baselineHr = engine.state.hr

    // 25 distinct effects, each +2 HR — more than the old hard-coded cap of 20.
    for (let i = 0; i < 25; i++) {
      engine.applyIntervention(timedIntervention(`eff-${i}`, 2, 50, 1000))
    }

    // All 25 fire: HR climbs well past baseline + 20*2 (the old capped loop
    // would have stopped advancing at 20 effects, leaving HR at +40 or less).
    drive(fake, 200)
    expect(engine.state.hr).toBeGreaterThan(baselineHr + 45)

    // All 25 expire and reverse — nothing leaks, HR returns to baseline.
    drive(fake, 1200)
    expect(engine.state.hr).toBeCloseTo(baselineHr, 0)
  })
})

describe('generateWaveforms option (server mode)', () => {
  // Scenario that moves scalars over time and emits an event + resolves, so the
  // comparison exercises drift, 1 Hz history sampling, events, and a terminal.
  function dynamicScenario(): Scenario {
    return {
      id: 'wave-flag',
      label: 'Waveform Flag',
      description: 'scalar dynamics for the waveform-flag equality test',
      difficulty: 'easy',
      hints: [],
      initialModifiers: { hr: 80, spo2: 98, etco2: 5, rr: 12 },
      check: (elapsed: number) => ({
        // Drift HR upward so scalar physiology genuinely moves each tick.
        modifiers: { baseline: { hr: 140 } },
        events: elapsed >= 1 && elapsed < 1.05 ? ['HR climbing'] : [],
        resolved: false,
        failed: elapsed >= 3,
      }),
    }
  }

  function runToEnd(generateWaveforms: boolean) {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime, generateWaveforms })
    const events: string[] = []
    engine.onEvent(event => events.push(event))
    engine.start(dynamicScenario())

    const scalars: Array<Record<string, number>> = []
    let now = 0
    // ~4 s at 16 ms ticks — crosses the 3 s fail threshold and many 1 Hz samples.
    for (let i = 0; i < 250; i++) {
      const [handle] = fake.scheduledHandles()
      if (handle === undefined) break // engine froze at terminal
      now += 16
      fake.setNow(now)
      fake.runFrame(handle, now)
      scalars.push({
        hr: engine.state.hr,
        spo2: engine.state.spo2,
        etco2: engine.state.etco2,
        rr: engine.state.rr,
        nibpSys: engine.state.nibp.sys,
        nibpDia: engine.state.nibp.dia,
      })
    }

    return {
      scalars,
      events,
      phase: engine.phase,
      elapsedSeconds: engine.elapsedSeconds,
      history: engine.getVitalsHistory().map(sample => ({ ...sample })),
    }
  }

  it('produces identical scalar physiology, history, events, and phase with waveforms on vs off', () => {
    const withWaveforms = runToEnd(true)
    const withoutWaveforms = runToEnd(false)

    expect(withoutWaveforms.scalars).toEqual(withWaveforms.scalars)
    expect(withoutWaveforms.history).toEqual(withWaveforms.history)
    expect(withoutWaveforms.events).toEqual(withWaveforms.events)
    expect(withoutWaveforms.phase).toBe(withWaveforms.phase)
    expect(withoutWaveforms.elapsedSeconds).toBeCloseTo(withWaveforms.elapsedSeconds, 6)
    // Sanity: the scenario actually exercised dynamics and reached its terminal.
    expect(withWaveforms.phase).toBe('failed')
    expect(withWaveforms.history.length).toBeGreaterThan(0)
    expect(withWaveforms.events).toContain('HR climbing')
  })

  it('leaves the waveform buffers untouched when generateWaveforms is false', () => {
    const fake = createRuntime()
    const engine = new SimulationEngine({ runtime: fake.runtime, generateWaveforms: false })
    engine.start(dynamicScenario())
    for (let i = 0, now = 0; i < 20; i++) {
      const [handle] = fake.scheduledHandles()
      if (handle === undefined) break
      now += 16
      fake.setNow(now)
      fake.runFrame(handle, now)
    }
    // No samples were written, so the ring-buffer write cursor never advanced.
    expect(engine.state.bufferWritePos).toBe(0)
    expect(engine.state.ecgBuffer.every(value => value === 0)).toBe(true)
  })
})
