import { describe, it, expect } from 'vitest'
import { alarmGlyph, alarmSeverityWord, escalatedAlarms } from './alarmPresentation'
import type { AlarmPriority } from '../../../engine/alarms'
import type { NumericId } from '../../../engine/monitor/layout'

describe('alarm presentation', () => {
  it('maps severity to the IEC-style glyph and a severity word', () => {
    expect(alarmGlyph('red')).toBe('***')
    expect(alarmGlyph('yellow')).toBe('**')
    expect(alarmGlyph('cyan')).toBe('*')
    expect(alarmGlyph('none')).toBe('')
    expect(alarmSeverityWord('red')).toBe('critical')
    expect(alarmSeverityWord('yellow')).toBe('warning')
    expect(alarmSeverityWord('cyan')).toBe('advisory')
  })
})

describe('escalatedAlarms', () => {
  const m = (entries: Array<[NumericId, AlarmPriority]>) => new Map<NumericId, AlarmPriority>(entries)

  it('reports a newly-appearing alarm', () => {
    expect(escalatedAlarms(m([]), m([['spo2', 'yellow']]))).toEqual([{ id: 'spo2', level: 'yellow' }])
  })

  it('reports an escalation to a higher priority', () => {
    expect(escalatedAlarms(m([['spo2', 'yellow']]), m([['spo2', 'red']]))).toEqual([{ id: 'spo2', level: 'red' }])
  })

  it('does not report a steady alarm (no spam on drift)', () => {
    expect(escalatedAlarms(m([['hr', 'yellow']]), m([['hr', 'yellow']]))).toEqual([])
  })

  it('does not report a de-escalation or a clear', () => {
    expect(escalatedAlarms(m([['hr', 'red']]), m([['hr', 'yellow']]))).toEqual([])
    expect(escalatedAlarms(m([['hr', 'red']]), m([]))).toEqual([])
  })
})
