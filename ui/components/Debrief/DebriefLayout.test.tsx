import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import DebriefLayout from './DebriefLayout'

const base = {
  ariaLabel: 'Scenario debrief',
  outcome: 'failed' as const,
  title: 'Anaphylaxis',
  interventionEvents: [],
  vitalsHistory: [],
  debriefHtml: '',
  onClose: () => undefined,
}

describe('DebriefLayout', () => {
  it('renders the outcome badge, title, extra sections, and footer', () => {
    render(
      <DebriefLayout
        {...base}
        description="A crisis"
        learningObjectives={['Recognise it']}
        extraSections={<section>Custom section</section>}
        footer={<button>Close</button>}
      />,
    )
    expect(screen.getByRole('dialog', { name: 'Scenario debrief' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Anaphylaxis' })).toBeInTheDocument()
    expect(screen.getByText(/scenario failed/i)).toBeInTheDocument()
    expect(screen.getByText('Recognise it')).toBeInTheDocument()
    expect(screen.getByText('Custom section')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
  })

  it('shows the resolved badge for a resolved outcome', () => {
    render(<DebriefLayout {...base} outcome="resolved" footer={null} />)
    expect(screen.getByText(/scenario complete/i)).toBeInTheDocument()
  })

  it('close (×) button invokes onClose', async () => {
    const onClose = vi.fn()
    render(<DebriefLayout {...base} onClose={onClose} footer={null} />)
    await userEvent.click(screen.getByRole('button', { name: 'Close debrief' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
