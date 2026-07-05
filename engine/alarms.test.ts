import { describe, it, expect } from 'vitest'
import { detectAlarms } from './alarms'
import { createBaselineState } from './patient'
import { DEFAULT_LAYOUT } from './monitor/layout'

describe('detectAlarms', () => {
  it('returns none when all vitals are in range', () => {
    const state = createBaselineState()
    const r = detectAlarms(state, DEFAULT_LAYOUT.numerics)
    expect(r.priority).toBe('none')
    expect(r.byNumeric.size).toBe(0)
  })

  it('classifies modest excursion as cyan', () => {
    const state = createBaselineState()
    state.hr = 122 // alarmHi=120, 1.7% over
    const r = detectAlarms(state, DEFAULT_LAYOUT.numerics)
    expect(r.byNumeric.get('hr')).toBe('cyan')
  })

  it('classifies wide excursion as yellow', () => {
    const state = createBaselineState()
    state.hr = 145
    const r = detectAlarms(state, DEFAULT_LAYOUT.numerics)
    expect(r.byNumeric.get('hr')).toBe('yellow')
    expect(r.priority).toBe('yellow')
  })

  it('classifies SpO2 < 85 as red', () => {
    const state = createBaselineState()
    state.spo2 = 80
    const r = detectAlarms(state, DEFAULT_LAYOUT.numerics)
    expect(r.byNumeric.get('spo2')).toBe('red')
    expect(r.priority).toBe('red')
  })

  it('classifies HR=0 (cardiac arrest) as red', () => {
    const state = createBaselineState()
    state.hr = 0
    const r = detectAlarms(state, DEFAULT_LAYOUT.numerics)
    expect(r.byNumeric.get('hr')).toBe('red')
    expect(r.priority).toBe('red')
  })

  it('ignores disabled numerics', () => {
    const state = createBaselineState()
    state.hr = 0
    const layout = DEFAULT_LAYOUT.numerics.map(n => n.id === 'hr' ? { ...n, enabled: false } : n)
    const r = detectAlarms(state, layout)
    expect(r.byNumeric.has('hr')).toBe(false)
  })

  it('ignores muted numerics', () => {
    const state = createBaselineState()
    state.hr = 0
    const layout = DEFAULT_LAYOUT.numerics.map(n => n.id === 'hr' ? { ...n, muted: true } : n)
    const r = detectAlarms(state, layout)
    expect(r.byNumeric.has('hr')).toBe(false)
  })

  it('picks the highest priority across multiple breaches', () => {
    const state = createBaselineState()
    state.hr = 125  // cyan
    state.spo2 = 70 // red
    const r = detectAlarms(state, DEFAULT_LAYOUT.numerics)
    expect(r.priority).toBe('red')
  })

  it('skips invasive numerics with null state', () => {
    const state = createBaselineState()
    // BIS is enabled in layout if user toggled, but state.bis is null.
    const layout = DEFAULT_LAYOUT.numerics.map(n => n.id === 'bis' ? { ...n, enabled: true } : n)
    const r = detectAlarms(state, layout)
    expect(r.byNumeric.has('bis')).toBe(false)
  })

  describe('clinical severity bands (boundary cases)', () => {
    function severityOf(id: 'spo2' | 'temp' | 'etco2' | 'rr' | 'hr', value: number) {
      const state = createBaselineState()
      // Enable the ART numeric case separately; these five are enabled by default.
      switch (id) {
        case 'spo2': state.spo2 = value; break
        case 'temp': state.temp = value; break
        case 'etco2': state.etco2 = value; break
        case 'rr': state.rr = value; break
        case 'hr': state.hr = value; break
      }
      return detectAlarms(state, DEFAULT_LAYOUT.numerics).byNumeric.get(id)
    }

    it('SpO2: 93 none, 91 yellow, 88 yellow, 84 red', () => {
      expect(severityOf('spo2', 93)).toBeUndefined()
      expect(severityOf('spo2', 91)).toBe('yellow')
      expect(severityOf('spo2', 88)).toBe('yellow')
      expect(severityOf('spo2', 84)).toBe('red')
    })

    it('Temp: 38.4 none, 39.5 yellow, 40.1 red; 35.6 none, 35.0 yellow, 33.9 red', () => {
      expect(severityOf('temp', 38.4)).toBeUndefined()
      expect(severityOf('temp', 39.5)).toBe('yellow')
      expect(severityOf('temp', 40.1)).toBe('red')
      expect(severityOf('temp', 35.6)).toBeUndefined()
      expect(severityOf('temp', 35.0)).toBe('yellow')
      expect(severityOf('temp', 33.9)).toBe('red')
    })

    it('ETCO2: 6.4 none, 7.0 yellow, 8.1 red; 4.1 none, 3.5 yellow, 1.9 red', () => {
      expect(severityOf('etco2', 6.4)).toBeUndefined()
      expect(severityOf('etco2', 7.0)).toBe('yellow')
      expect(severityOf('etco2', 8.1)).toBe('red')
      expect(severityOf('etco2', 4.1)).toBeUndefined()
      expect(severityOf('etco2', 3.5)).toBe('yellow')
      expect(severityOf('etco2', 1.9)).toBe('red')
    })

    it('RR: 34 none, 36 yellow, 41 red; 9 none, 7 yellow, 4 red', () => {
      expect(severityOf('rr', 34)).toBeUndefined()
      expect(severityOf('rr', 36)).toBe('yellow')
      expect(severityOf('rr', 41)).toBe('red')
      expect(severityOf('rr', 9)).toBeUndefined()
      expect(severityOf('rr', 7)).toBe('yellow')
      expect(severityOf('rr', 4)).toBe('red')
    })

    it('HR: 118 none, 122 cyan, 135 yellow, 155 red; 52 none, 48 cyan, 40 yellow, 28 red', () => {
      expect(severityOf('hr', 118)).toBeUndefined()
      expect(severityOf('hr', 122)).toBe('cyan')
      expect(severityOf('hr', 135)).toBe('yellow')
      expect(severityOf('hr', 155)).toBe('red')
      expect(severityOf('hr', 52)).toBeUndefined()
      expect(severityOf('hr', 48)).toBe('cyan')
      expect(severityOf('hr', 40)).toBe('yellow')
      expect(severityOf('hr', 28)).toBe('red')
    })

    it('ART MAP: 66 none, 60 yellow, 48 red (when enabled)', () => {
      const layout = DEFAULT_LAYOUT.numerics.map(n => n.id === 'art' ? { ...n, enabled: true } : n)
      const at = (map: number) => {
        const state = createBaselineState()
        state.art = { sys: 120, dia: 70, map }
        return detectAlarms(state, layout).byNumeric.get('art')
      }
      expect(at(66)).toBeUndefined()
      expect(at(60)).toBe('yellow')
      expect(at(48)).toBe('red')
    })
  })
})
