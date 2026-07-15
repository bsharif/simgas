import { useEffect, useRef, useState } from 'react'
import type { AlarmPriority } from '../../engine/alarms'
import type { NumericId } from '../../engine/monitor/layout'
import { escalatedAlarms, alarmSeverityWord } from '../components/Monitor/alarmPresentation'

export interface AlarmDescribe {
  (id: NumericId): { label: string; value: string } | undefined
}

/**
 * Produce a screen-reader announcement string when an alarm newly appears or
 * escalates. Returns the current message for a polite/assertive live region.
 * De-escalations and clears are not announced, and routine drift never changes
 * `byNumeric`'s contents so assistive tech is not spammed (see escalatedAlarms).
 */
export function useAlarmAnnouncements(
  byNumeric: ReadonlyMap<NumericId, AlarmPriority>,
  describe: AlarmDescribe,
): string {
  const previousRef = useRef<ReadonlyMap<NumericId, AlarmPriority>>(new Map())
  const [message, setMessage] = useState('')

  // `describe` should be memoized by the caller (useCallback) so this only
  // re-runs on real state/alarm changes. escalatedAlarms compares the previous
  // vs current severities, so steady/drifting values never re-announce.
  useEffect(() => {
    const escalations = escalatedAlarms(previousRef.current, byNumeric)
    previousRef.current = byNumeric
    if (escalations.length === 0) return
    const parts = escalations.map(({ id, level }) => {
      const info = describe(id)
      const name = info?.label ?? id
      const value = info?.value ? ` ${info.value}` : ''
      return `${name}${value}, ${alarmSeverityWord(level)} alarm`
    })
    setMessage(parts.join('. '))
  }, [byNumeric, describe])

  return message
}
