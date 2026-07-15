import { useMemo, type FC, type ReactNode } from 'react'
import type { ActionLogEntry, ScenarioMetadataMessage, SessionSummaryMessage } from '../../../shared/protocol'
import { renderDebriefMarkdown } from './markdown'
import { exportRubricSummary } from './summaryExport'
import DebriefLayout from './DebriefLayout'
import { debriefSectionHeadingStyle } from './debriefStyles'

/**
 * Trainer-trainee debrief — a thin adapter mapping the terminal session_summary
 * + scenario_metadata onto the shared DebriefLayout, adding the trainer-only
 * "who did what" and "trainer notes" sections plus a group Copy-summary footer.
 */
interface RemoteDebriefProps {
  metadata: ScenarioMetadataMessage
  summary: SessionSummaryMessage
  /** Attributed action log — pass only on the trainer side. */
  actionLog?: ActionLogEntry[]
  trainerExtras?: ReactNode
  onClose: () => void
}

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

const RemoteDebrief: FC<RemoteDebriefProps> = ({ metadata, summary, actionLog, trainerExtras, onClose }) => {
  const html = useMemo(
    () => (metadata.debriefBody ? renderDebriefMarkdown(metadata.debriefBody) : ''),
    [metadata.debriefBody],
  )
  const notes = (actionLog ?? []).filter(entry => entry.kind === 'note' || entry.kind === 'teaching-moment')
  const actions = (actionLog ?? []).filter(entry => entry.kind !== 'note' && entry.kind !== 'teaching-moment')

  return (
    <DebriefLayout
      ariaLabel="Session debrief"
      outcome={summary.outcome}
      title={metadata.label}
      description={metadata.description}
      qrh={metadata.qrh}
      learningObjectives={metadata.rubric?.learning_objectives}
      rubric={metadata.rubric}
      interventionEvents={summary.interventionEvents}
      vitalsHistory={summary.vitalsHistory}
      debriefHtml={html}
      onClose={onClose}
      extraSections={
        <>
          {actions.length > 0 && (
            <section style={{ marginBottom: 22 }}>
              <h2 style={debriefSectionHeadingStyle}>Who did what</h2>
              <ul style={{ margin: 0, padding: 0, listStyle: 'none', maxHeight: 220, overflowY: 'auto' }}>
                {actions.map((entry, index) => (
                  <li key={index} style={{ display: 'flex', gap: 10, fontSize: 13, padding: '4px 0', borderBottom: '1px solid #f0f0ea' }}>
                    <span style={{ color: '#999', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{formatClock(entry.atSec)}</span>
                    <strong style={{ color: '#1a5276', whiteSpace: 'nowrap' }}>{entry.actorName}</strong>
                    <span style={{ color: '#444' }}>{entry.text}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {notes.length > 0 && (
            <section style={{ marginBottom: 22 }}>
              <h2 style={debriefSectionHeadingStyle}>Trainer notes &amp; teaching moments</h2>
              <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
                {notes.map((entry, index) => (
                  <li key={index} style={{ display: 'flex', gap: 10, fontSize: 13, padding: '4px 0', borderBottom: '1px solid #f0f0ea' }}>
                    <span style={{ color: '#999', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{formatClock(entry.atSec)}</span>
                    <span style={{ color: entry.kind === 'teaching-moment' ? '#9c6500' : '#444' }}>
                      {entry.kind === 'teaching-moment' ? '★ ' : ''}{entry.text}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      }
      footer={
        <>
          {actionLog && (
            <button
              onClick={() => {
                const lines = exportRubricSummary(metadata.label, summary.outcome, metadata.rubric, summary.interventionEvents)
                const attributed = [
                  '',
                  '## Attributed actions',
                  '',
                  ...actions.map(entry => `- ${formatClock(entry.atSec)} — ${entry.actorName}: ${entry.text}`),
                  ...(notes.length > 0
                    ? ['', '## Trainer notes', '', ...notes.map(entry => `- ${formatClock(entry.atSec)} — ${entry.kind === 'teaching-moment' ? '★ ' : ''}${entry.text}`)]
                    : []),
                ]
                void navigator.clipboard?.writeText(lines + attributed.join('\n'))
              }}
              style={{ padding: '9px 18px', border: '1px solid #d8d4ca', borderRadius: 6, background: '#fff', cursor: 'pointer', fontSize: 14, color: '#666' }}
            >
              Copy session summary
            </button>
          )}
          {trainerExtras}
          <button
            onClick={onClose}
            style={{ padding: '9px 18px', border: '1px solid #d8d4ca', borderRadius: 6, background: '#fff', cursor: 'pointer', fontSize: 14, color: '#666' }}
          >
            Close
          </button>
        </>
      }
    />
  )
}

export default RemoteDebrief
