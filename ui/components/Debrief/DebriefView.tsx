import type { FC } from 'react'
import { useSimulation } from '../../context/SimulationContext'
import { INTERVENTION_MAP } from '../../../engine/interventions'
import { renderDebriefMarkdown } from './markdown'
import { exportRubricSummary } from './summaryExport'
import DebriefLayout from './DebriefLayout'
import { debriefSectionHeadingStyle } from './debriefStyles'

/**
 * Solo post-scenario debrief — a thin adapter that maps the frozen live engine
 * onto the shared DebriefLayout, adding the solo-only "interventions applied"
 * and "event log" sections plus the Replay footer.
 */
const DebriefView: FC<{ onClose: () => void }> = ({ onClose }) => {
  const { phase, scenario, engine, doseLedger, eventLog, startScenario } = useSimulation()
  if (!scenario) return null

  const failed = phase === 'failed'
  // engine.interventionList is the canonical full-history list (React state may
  // have been throttled). Snapshot once for stable rendering.
  const interventionList = Array.from(engine.interventionList)
  const interventionEvents = engine.getInterventionEvents()
  const vitalsHistory = engine.getVitalsHistory()
  const html = scenario.debriefBody ? renderDebriefMarkdown(scenario.debriefBody) : ''

  return (
    <DebriefLayout
      ariaLabel="Scenario debrief"
      outcome={failed ? 'failed' : 'resolved'}
      title={scenario.label}
      description={scenario.description}
      learningObjectives={scenario.rubric?.learning_objectives}
      rubric={scenario.rubric}
      interventionEvents={interventionEvents}
      vitalsHistory={vitalsHistory}
      debriefHtml={html}
      onClose={onClose}
      extraSections={
        <>
          <section style={{ marginBottom: 22 }}>
            <h2 style={debriefSectionHeadingStyle}>Interventions applied</h2>
            {interventionList.length === 0 ? (
              <p style={{ color: '#888', fontStyle: 'italic', fontSize: 13 }}>
                No interventions applied this run.
              </p>
            ) : (
              <ul style={{
                margin: 0, padding: 0, listStyle: 'none',
                display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '4px 18px',
              }}>
                {interventionList.map((id, idx) => {
                  const intervention = INTERVENTION_MAP.get(id)
                  const entry = doseLedger.get(id)
                  return (
                    <li key={`${id}-${idx}`} style={{ fontSize: 13, color: '#333', padding: '4px 0', borderBottom: '1px solid #f0f0ea' }}>
                      <strong style={{ color: '#1a5276' }}>{intervention?.label ?? id}</strong>
                      {entry && entry.count > 1 && <span style={{ color: '#888', marginLeft: 6 }}>× {entry.count}</span>}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section style={{ marginBottom: 22 }}>
            <h2 style={debriefSectionHeadingStyle}>Event log</h2>
            <div style={{
              maxHeight: 180, overflowY: 'auto',
              background: '#fafafa', border: '1px solid #eeece5', borderRadius: 6,
              padding: '8px 12px', fontFamily: '"Courier New", monospace', fontSize: 12,
            }}>
              {eventLog.length === 0 && <em style={{ color: '#aaa' }}>(empty)</em>}
              {eventLog.map((event, i) => (
                <div key={i} style={{ padding: '2px 0', color: '#555' }}>{event}</div>
              ))}
            </div>
          </section>
        </>
      }
      footer={
        <>
          <button
            onClick={() => {
              const summary = exportRubricSummary(scenario.label, failed ? 'failed' : 'resolved', scenario.rubric, interventionEvents)
              void navigator.clipboard?.writeText(summary)
            }}
            style={{ padding: '9px 18px', border: '1px solid #d8d4ca', borderRadius: 6, background: '#fff', cursor: 'pointer', fontSize: 14, color: '#666' }}
          >
            Copy summary
          </button>
          <button
            onClick={onClose}
            style={{ padding: '9px 18px', border: '1px solid #d8d4ca', borderRadius: 6, background: '#fff', cursor: 'pointer', fontSize: 14, color: '#666' }}
          >
            Close
          </button>
          <button
            onClick={() => { startScenario(scenario.id); onClose() }}
            style={{ padding: '9px 18px', border: '1px solid #1a5276', borderRadius: 6, background: '#1a5276', cursor: 'pointer', fontSize: 14, color: '#fff', fontWeight: 600 }}
          >
            Replay scenario
          </button>
        </>
      }
    />
  )
}

export default DebriefView
