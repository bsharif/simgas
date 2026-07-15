import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import MonitorStandby from './MonitorStandby'

describe('MonitorStandby', () => {
  it('shows the honest probe-disconnected standby treatment, not fabricated vitals', () => {
    render(<MonitorStandby />)
    expect(screen.getByText('-?-')).toBeInTheDocument()
    expect(screen.getByText(/waiting for vitals/i)).toBeInTheDocument()
    // Announced politely to assistive tech rather than silently blank.
    expect(screen.getByRole('status')).toBeInTheDocument()
  })
})
