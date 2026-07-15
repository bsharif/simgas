// ui/components/Monitor/NumericTile.tsx
import { memo, type FC } from 'react'
import type { MonitorNumeric } from '../../../engine/monitor/layout'
import type { AlarmPriority } from '../../../engine/alarms'
import { alarmGlyph, alarmSeverityWord } from './alarmPresentation'

interface NumericTileProps {
  numeric: MonitorNumeric
  value: string
  alarmLevel?: AlarmPriority
  /** False when the invasive line for this parameter is not yet inserted. */
  lineActive?: boolean
}

const NumericTile: FC<NumericTileProps> = ({ numeric, value, alarmLevel, lineActive = true }) => {
  const alarming = alarmLevel !== undefined && alarmLevel !== 'none'
  const alarmClass = alarming ? ` numeric--alarm numeric--alarm-${alarmLevel}` : ''
  // Non-colour severity marker + a spoken accessible name, so colourblind and
  // screen-reader users can tell critical from advisory without hue/blink.
  const glyph = alarming ? alarmGlyph(alarmLevel) : ''
  const ariaLabel = lineActive
    ? `${numeric.label} ${value}${alarming ? `, ${alarmSeverityWord(alarmLevel)} alarm` : ''}`
    : `${numeric.label}, line not inserted`

  return (
    <div
      className={`numeric-tile${alarmClass}`}
      style={{ color: numeric.color, borderLeftColor: numeric.color }}
      role="group"
      aria-label={ariaLabel}
    >
      {glyph && <span className="numeric-tile__alarm-glyph" aria-hidden="true">{glyph}</span>}
      <span className="numeric-tile__label">{numeric.label}</span>
      <span
        className={`numeric-tile__value${!lineActive ? ' numeric-tile__value--inactive' : ''}`}
        style={{ color: numeric.color }}
      >
        {lineActive ? value : '—'}
      </span>
      {!lineActive && (
        <span className="numeric-tile__inactive-hint">insert line</span>
      )}
      {lineActive && (numeric.alarmLo !== null || numeric.alarmHi !== null) && (
        <span className="numeric-tile__limits">
          {numeric.alarmLo ?? '—'} – {numeric.alarmHi ?? '—'}
        </span>
      )}
    </div>
  )
}

// Memoized: skips re-render on state flushes where this tile's props (value,
// alarm level, line state) are unchanged — the common case for stable vitals.
export default memo(NumericTile)
