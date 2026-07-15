import { useEffect, useRef } from 'react'
import { useSimulationBridge } from '../../context/SimulationBridge'
import { machineControls } from './machineControls'
import {
  initialManualVentilationReleaseState,
  manualVentilationCommandsAvailable,
  manualVentilationCommandsUnavailable,
  manualVentilationPointerDown,
  manualVentilationPointerRelease,
} from './manualVentilationRelease'

/** Anaesthetic-machine controls: mode, sliders, and the hold-to-ventilate bag. */
export default function MachinePanel() {
  const { state, updateMachineSettings, setManualVentilation, commandsAvailable } = useSimulationBridge()
  const isManual = state.ventilationMode === 'manual'
  const manualVentilationReleaseRef = useRef(initialManualVentilationReleaseState)

  useEffect(() => {
    const next = commandsAvailable
      ? manualVentilationCommandsAvailable(manualVentilationReleaseRef.current)
      : manualVentilationCommandsUnavailable(manualVentilationReleaseRef.current)
    manualVentilationReleaseRef.current = next.state
    if (next.command !== null) setManualVentilation(next.command)
  }, [commandsAvailable, setManualVentilation])

  const releaseManualVentilation = (commandsAvailableNow: boolean): boolean => {
    const next = manualVentilationPointerRelease(manualVentilationReleaseRef.current, commandsAvailableNow)
    manualVentilationReleaseRef.current = next.state
    if (next.command !== null) setManualVentilation(next.command)
    return next.command !== null
  }

  return (
    <div className="machine-panel">
      <div className="machine-panel__header">
        <span>Anaesthetic Machine</span>
        <strong>Ventilator</strong>
      </div>
      <div className="machine-panel__display">
        <div>
          <span>Mode</span>
          <strong>{isManual ? 'Manual' : 'VCV'}</strong>
        </div>
        <div>
          <span>Agent</span>
          <strong>Sevo</strong>
        </div>
        <div>
          <span>Fresh Gas</span>
          <strong>{state.gasFlow.toFixed(1)} L/min</strong>
        </div>
      </div>
      <div className="machine-mode">
        <button
          className={!isManual ? 'machine-mode__button machine-mode__button--active' : 'machine-mode__button'}
          disabled={!commandsAvailable}
          onClick={() => updateMachineSettings({ ventilationMode: 'ventilator' })}
        >
          Ventilator
        </button>
        <button
          className={isManual ? 'machine-mode__button machine-mode__button--active' : 'machine-mode__button'}
          disabled={!commandsAvailable}
          onClick={() => updateMachineSettings({ ventilationMode: 'manual' })}
        >
          Manual
        </button>
      </div>
      <div className="machine-control-grid">
        {machineControls.map(control => {
          const stateValue = state[control.key] as number
          const sliderValue = control.fromState ? control.fromState(stateValue) : stateValue

          return (
            <label className="machine-control" key={control.key}>
              <span className="machine-control__label">{control.label}</span>
              <span className="machine-control__value">
                {control.display(stateValue)} <small>{control.unit}</small>
              </span>
              <input
                type="range"
                min={control.min}
                max={control.max}
                step={control.step}
                value={sliderValue}
                aria-label={control.label}
                aria-valuetext={`${control.display(stateValue)} ${control.unit}`}
                disabled={!commandsAvailable}
                onChange={event => {
                  const rawValue = Number(event.currentTarget.value)
                  const nextValue = control.toState ? control.toState(rawValue) : rawValue
                  updateMachineSettings({ [control.key]: nextValue })
                }}
              />
            </label>
          )
        })}
      </div>
      {isManual && (
        <div className="manual-ventilator">
          <button
            className={state.manualVentilationActive ? 'bag-control bag-control--active' : 'bag-control'}
            disabled={!commandsAvailable}
            onPointerDown={event => {
              const next = manualVentilationPointerDown(manualVentilationReleaseRef.current, commandsAvailable)
              manualVentilationReleaseRef.current = next.state
              if (next.command !== null) {
                event.currentTarget.setPointerCapture(event.pointerId)
                setManualVentilation(next.command)
              }
            }}
            onPointerUp={event => {
              const released = releaseManualVentilation(commandsAvailable)
              if (released) event.currentTarget.releasePointerCapture(event.pointerId)
            }}
            onPointerCancel={() => releaseManualVentilation(commandsAvailable)}
            onPointerLeave={() => releaseManualVentilation(commandsAvailable)}
          >
            <span className="bag-control__mask" />
            <span className="bag-control__neck" />
            <span className="bag-control__bag" />
            <span className="bag-control__label">Hold to ventilate</span>
          </button>
        </div>
      )}
      {!commandsAvailable && <p className="command-unavailable">Commands unavailable while reconnecting.</p>}
    </div>
  )
}
