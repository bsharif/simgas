import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import NumericTile from './NumericTile'
import type { MonitorNumeric } from '../../../engine/monitor/layout'

const HR: MonitorNumeric = {
  id: 'hr', label: 'HR', color: '#65f36f', enabled: true, alarmLo: 50, alarmHi: 120, muted: false,
}

describe('NumericTile', () => {
  it('renders the label and value', () => {
    render(<NumericTile numeric={HR} value="72" />)
    expect(screen.getByText('HR')).toBeInTheDocument()
    expect(screen.getByText('72')).toBeInTheDocument()
  })

  it('maps alarm severity to a modifier class', () => {
    const { container, rerender } = render(<NumericTile numeric={HR} value="130" alarmLevel="yellow" />)
    expect(container.querySelector('.numeric-tile')).toHaveClass('numeric--alarm', 'numeric--alarm-yellow')

    rerender(<NumericTile numeric={HR} value="40" alarmLevel="red" />)
    expect(container.querySelector('.numeric-tile')).toHaveClass('numeric--alarm-red')
  })

  it('adds no alarm class when the level is none or absent', () => {
    const { container } = render(<NumericTile numeric={HR} value="72" alarmLevel="none" />)
    expect(container.querySelector('.numeric-tile')).not.toHaveClass('numeric--alarm')
  })

  it('shows an em dash and hint when the invasive line is not active', () => {
    render(<NumericTile numeric={HR} value="72" lineActive={false} />)
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.getByText('insert line')).toBeInTheDocument()
    expect(screen.queryByText('72')).not.toBeInTheDocument()
  })
})
