import type { FC } from 'react'

/**
 * Monitor standby treatment shown on remote clients until the first
 * authoritative state snapshot arrives (and briefly after a restart). Real
 * monitors show `-?-` when a probe is disconnected — this is the authentic,
 * honest treatment, avoiding a fabricated healthy patient from the seeded
 * baseline state (see plans/gate-remote-monitor-until-first-state.md).
 */
const MonitorStandby: FC = () => (
  <div
    className="monitor-standby"
    role="status"
    aria-live="polite"
    style={{
      height: '100%', display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center', gap: 12,
      background: '#0b0f12', color: '#5b6b74',
    }}
  >
    <div style={{ fontSize: 40, letterSpacing: 4, fontFamily: 'monospace' }}>-?-</div>
    <div style={{ fontSize: 14 }}>Waiting for vitals…</div>
  </div>
)

export default MonitorStandby
