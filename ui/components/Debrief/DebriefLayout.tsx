import type { FC, ReactNode } from 'react'
import type { ScenarioRubric } from '../../../engine/scenario'
import type { InterventionEvent, VitalsSample } from '../../../engine/physiology'
import RubricReport from './RubricReport'
import VitalsTimeline from './VitalsTimeline'
import { useModalDialog } from './useModalDialog'
import { debriefSectionHeadingStyle as sectionHeading } from './debriefStyles'

interface DebriefLayoutProps {
  ariaLabel: string
  outcome: 'resolved' | 'failed'
  title: string
  description?: string
  /** QRH section reference shown under the title (remote debrief). */
  qrh?: string
  learningObjectives?: string[]
  /** Rubric + the events it scores; the shared RubricReport renders if present. */
  rubric?: ScenarioRubric
  interventionEvents: readonly InterventionEvent[]
  vitalsHistory: readonly VitalsSample[]
  /** Pre-rendered, escaped markdown HTML for the scenario debrief body. */
  debriefHtml: string
  /** View-specific sections (solo interventions/event-log; remote actions/notes). */
  extraSections?: ReactNode
  footer: ReactNode
  onClose: () => void
}

/**
 * Shared presentational shell for both the solo (`DebriefView`) and remote
 * (`RemoteDebrief`) debriefs — dialog chrome + focus management, outcome badge,
 * learning objectives, rubric report, vitals timeline, and the markdown body.
 * The two views are thin adapters that map their data source (live engine vs
 * `session_summary`) onto these props and supply their own `extraSections` and
 * `footer`.
 */
const DebriefLayout: FC<DebriefLayoutProps> = ({
  ariaLabel, outcome, title, description, qrh, learningObjectives, rubric,
  interventionEvents, vitalsHistory, debriefHtml, extraSections, footer, onClose,
}) => {
  const dialogRef = useModalDialog<HTMLDivElement>(onClose)
  const failed = outcome === 'failed'

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      tabIndex={-1}
      style={{
        position: 'fixed', inset: 0, zIndex: 300,
        background: 'rgba(0,0,0,0.55)',
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
        padding: '32px 16px',
        overflowY: 'auto',
      }}
    >
      <div style={{
        width: '100%', maxWidth: 880,
        background: '#fff', borderRadius: 12,
        boxShadow: '0 20px 60px rgba(0,0,0,0.4)',
        padding: '28px 36px',
        color: '#2c2c2c',
      }}>
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18 }}>
          <div>
            <div style={{
              display: 'inline-block', padding: '3px 10px', borderRadius: 4,
              fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1,
              color: failed ? '#cc0000' : '#1a6e4c',
              background: failed ? '#fbecec' : '#ecf6f0',
              marginBottom: 8,
            }}>
              {failed ? '✗ Scenario failed' : '✓ Scenario complete'}
            </div>
            <h1 style={{ margin: 0, fontSize: 24 }}>{title}</h1>
            {description && <p style={{ margin: '6px 0 0', color: '#666', fontSize: 14 }}>{description}</p>}
            {qrh && <p style={{ margin: '4px 0 0', color: '#999', fontSize: 12 }}>QRH reference: {qrh}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Close debrief"
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#bbb', fontSize: 24, padding: '0 6px' }}
          >×</button>
        </header>

        {learningObjectives && learningObjectives.length > 0 && (
          <section style={{ marginBottom: 22 }}>
            <h2 style={sectionHeading}>Learning objectives</h2>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: '#333', lineHeight: 1.6 }}>
              {learningObjectives.map((objective, index) => <li key={index}>{objective}</li>)}
            </ul>
          </section>
        )}

        {rubric && <RubricReport rubric={rubric} interventionEvents={interventionEvents} />}

        {vitalsHistory.length > 1 && (
          <section style={{ marginBottom: 22 }}>
            <h2 style={sectionHeading}>Timeline replay</h2>
            <VitalsTimeline history={[...vitalsHistory]} interventions={[...interventionEvents]} />
          </section>
        )}

        {extraSections}

        {debriefHtml && (
          <section className="debrief-body" style={{ marginBottom: 22, fontSize: 14, lineHeight: 1.55, color: '#333' }}>
            <div dangerouslySetInnerHTML={{ __html: debriefHtml }} />
          </section>
        )}

        <footer style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          {footer}
        </footer>
      </div>
    </div>
  )
}

export default DebriefLayout
