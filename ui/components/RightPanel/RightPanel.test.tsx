import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import RightPanel from './RightPanel'
import { SimulationBridgeProvider, type SimulationBridgeValue } from '../../context/SimulationBridge'
import { createBaselineState } from '../../../engine/patient'

function bridge(overrides: Partial<SimulationBridgeValue> = {}): SimulationBridgeValue {
  // waveformSource/audioSource aren't exercised by these DOM assertions; a cast
  // keeps the fixture focused on the fields RightPanel actually reads.
  return {
    state: createBaselineState(),
    scenario: null,
    phase: 'running',
    elapsedSeconds: 0,
    eventLog: [],
    doseLedger: new Map(),
    commandsAvailable: true,
    applyIntervention: vi.fn(),
    updateMachineSettings: vi.fn(),
    setManualVentilation: vi.fn(),
    togglePause: vi.fn(),
    waveformSource: {} as SimulationBridgeValue['waveformSource'],
    ...overrides,
  }
}

function renderPanel(value: SimulationBridgeValue) {
  return render(
    <SimulationBridgeProvider value={value}>
      <RightPanel />
    </SimulationBridgeProvider>,
  )
}

describe('RightPanel', () => {
  it('renders interactive controls under the simulation bridge', () => {
    renderPanel(bridge())
    // The tab bar + drug grid render a set of buttons.
    expect(screen.getAllByRole('button').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/drugs/i).length).toBeGreaterThan(0)
  })

  it('surfaces the commands-unavailable gate only when commands are unavailable', () => {
    const { rerender } = renderPanel(bridge({ commandsAvailable: true }))
    expect(screen.queryAllByText(/commands unavailable/i)).toHaveLength(0)

    rerender(
      <SimulationBridgeProvider value={bridge({ commandsAvailable: false })}>
        <RightPanel />
      </SimulationBridgeProvider>,
    )
    expect(screen.getAllByText(/commands unavailable/i).length).toBeGreaterThan(0)
  })
})
