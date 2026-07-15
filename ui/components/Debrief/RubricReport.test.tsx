import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import RubricReport from './RubricReport'
import type { ScenarioRubric } from '../../../engine/scenario'

const rubric: ScenarioRubric = {
  critical_actions: [{ id: 'adrenaline-1', label: 'Give adrenaline', within_sec: 60 }],
}

describe('RubricReport', () => {
  it('renders a Missed row when a critical action was never performed', () => {
    render(<RubricReport rubric={rubric} interventionEvents={[]} />)
    expect(screen.getByText('Give adrenaline')).toBeInTheDocument()
    expect(screen.getByText('Missed')).toBeInTheDocument()
  })

  it('renders a Done row when the action was performed within the window', () => {
    render(<RubricReport rubric={rubric} interventionEvents={[{ id: 'adrenaline-1', atSec: 30 }]} />)
    expect(screen.getByText(/^Done/)).toBeInTheDocument()
  })

  it('renders a Late row when the action was performed after the window', () => {
    render(<RubricReport rubric={rubric} interventionEvents={[{ id: 'adrenaline-1', atSec: 120 }]} />)
    expect(screen.getByText(/^Late/)).toBeInTheDocument()
  })
})
