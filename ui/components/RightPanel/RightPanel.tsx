import { useState, useRef, useEffect, useId, type FC, type KeyboardEvent } from 'react'
import { INTERVENTIONS } from '../../../engine/interventions'
import { useSimulationBridge } from '../../context/SimulationBridge'
import type { InterventionCategory } from '../../../engine/interventions'
import MachinePanel from './MachinePanel'
import { syringeLabels } from './syringeLabels'
import { describeCooldown, eventLogEntryClassName } from './cooldowns'

type TabId = 'drug' | 'airway' | 'ventilation' | 'procedure' | 'machine'

interface RightPanelProps {
  compact?: boolean
  trayMode?: boolean
}

const tabs: { id: TabId; label: string }[] = [
  { id: 'drug', label: 'Drugs' },
  { id: 'airway', label: 'Airway' },
  { id: 'ventilation', label: 'Ventilation' },
  { id: 'procedure', label: 'Procedures' },
  { id: 'machine', label: 'Machine' },
]

const RightPanel: FC<RightPanelProps> = ({ compact = false, trayMode = false }) => {
  const { applyIntervention, eventLog, doseLedger, elapsedSeconds, phase, commandsAvailable } = useSimulationBridge()
  const [activeTab, setActiveTab] = useState<TabId>('drug')
  const [cooldownTick, setCooldownTick] = useState(0)
  const [eventLogCollapsed, setEventLogCollapsed] = useState(compact || trayMode)
  const logRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({})
  const eventLogToggleVisible = compact || trayMode
  const idPrefix = useId()

  // Tick at 5 Hz while running so cooldown timers count down smoothly without
  // tying every button to the simulation state.
  useEffect(() => {
    if (phase !== 'running') return
    const id = window.setInterval(() => setCooldownTick(c => c + 1), 200)
    return () => window.clearInterval(id)
  }, [phase])

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight
    }
  }, [eventLog])

  const panelClassName = [
    'right-panel',
    compact ? 'right-panel--compact' : null,
    trayMode ? 'right-panel--tray-mode' : null,
  ].filter(Boolean).join(' ')

  const focusTab = (tabId: TabId) => {
    setActiveTab(tabId)
    tabRefs.current[tabId]?.focus()
  }

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, tabId: TabId) => {
    const currentIndex = tabs.findIndex(tab => tab.id === tabId)
    let nextIndex: number | null = null

    if (event.key === 'ArrowLeft') nextIndex = (currentIndex + tabs.length - 1) % tabs.length
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length
    if (event.key === 'Home') nextIndex = 0
    if (event.key === 'End') nextIndex = tabs.length - 1

    if (nextIndex === null) return

    event.preventDefault()
    focusTab(tabs[nextIndex].id)
  }

  return (
    <div className={panelClassName}>
      <div className="right-panel__tabs" role="tablist">
        {tabs.map(tab => {
          const tabActive = activeTab === tab.id

          return (
            <button
              key={tab.id}
              id={`${idPrefix}-${tab.id}-tab`}
              type="button"
              role="tab"
              aria-selected={tabActive}
              aria-controls={`${idPrefix}-${tab.id}-panel`}
              tabIndex={tabActive ? 0 : -1}
              ref={element => {
                tabRefs.current[tab.id] = element
              }}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={event => handleTabKeyDown(event, tab.id)}
              className={tabActive ? 'right-panel__tab right-panel__tab--active' : 'right-panel__tab'}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {tabs.map(tab => {
        const tabActive = activeTab === tab.id
        const paneClassName = tabActive ? 'right-panel__pane right-panel__pane--active' : 'right-panel__pane'

        if (tab.id === 'machine') {
          return (
            <div
              key={tab.id}
              id={`${idPrefix}-${tab.id}-panel`}
              role="tabpanel"
              aria-labelledby={`${idPrefix}-${tab.id}-tab`}
              className={paneClassName}
              aria-hidden={!tabActive}
            >
              <MachinePanel />
            </div>
          )
        }

        const items = INTERVENTIONS.filter(i => i.category === tab.id as InterventionCategory)
        const gridClassName = tab.id === 'drug' ? 'action-grid action-grid--drugs' : 'action-grid'

        return (
          <div
            key={tab.id}
            id={`${idPrefix}-${tab.id}-panel`}
            role="tabpanel"
            aria-labelledby={`${idPrefix}-${tab.id}-tab`}
            className={paneClassName}
            aria-hidden={!tabActive}
          >
            <div className={gridClassName}>
              {items.map(item => {
                const entry = doseLedger.get(item.id)
                const { onCooldown, remainingSec, maxedOut } = describeCooldown(item, entry, elapsedSeconds)
                // Reference cooldownTick so React re-renders this row on each tick.
                void cooldownTick
                const disabled = onCooldown || maxedOut || !commandsAvailable
                const badge = entry ? `× ${entry.count}` : null
                const subtitle = maxedOut
                  ? `Max ${item.maxDoses} doses reached`
                  : onCooldown
                    ? `Cooldown ${remainingSec.toFixed(0)}s`
                    : item.description

                return (
                  <button
                    key={item.id}
                    onClick={() => applyIntervention(item.id)}
                    disabled={disabled}
                    className={tab.id === 'drug' ? 'action-button drug-action-button' : 'action-button'}
                  >
                    {badge && (
                      <span className="action-button__badge">
                        {badge}
                      </span>
                    )}
                    {tab.id === 'drug' && syringeLabels[item.id] ? (
                      <>
                        <div className={`syringe-label ${syringeLabels[item.id].className}`}>
                          <div className="syringe-label__name">{syringeLabels[item.id].drugName}</div>
                          <div className="syringe-label__dose">
                            <span />
                            <strong>{syringeLabels[item.id].dose}</strong>
                          </div>
                        </div>
                        <div className="drug-action-button__description">{subtitle}</div>
                      </>
                    ) : (
                      <>
                        <div className="action-button__label">{item.label}</div>
                        <div className="action-button__description">
                          {subtitle}
                        </div>
                      </>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
      {activeTab !== 'machine' && !commandsAvailable && (
        <p className="command-unavailable">Commands unavailable while reconnecting.</p>
      )}

      <div className={eventLogCollapsed ? 'event-log event-log--collapsed' : 'event-log'}>
        {/* Announce the most recent event to assistive tech (polite). */}
        <div className="sr-only" aria-live="polite">{eventLog.length > 0 ? eventLog[eventLog.length - 1] : ''}</div>
        <div className="event-log__header">
          <span>Event Log</span>
          {eventLogToggleVisible && (
            <button
              type="button"
              className="event-log__toggle"
              aria-expanded={!eventLogCollapsed}
              onClick={() => setEventLogCollapsed(collapsed => !collapsed)}
            >
              Events {eventLog.length > 0 ? `(${eventLog.length})` : ''}
            </button>
          )}
        </div>
        <div
          ref={logRef}
          className="event-log__body"
        >
          {eventLog.length === 0 && (
            <div className="event-log__empty">
              No events yet.
            </div>
          )}
          {eventLog.map((event, i) => (
            <div
              key={i}
              className={eventLogEntryClassName(event)}
            >
              {event}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default RightPanel
