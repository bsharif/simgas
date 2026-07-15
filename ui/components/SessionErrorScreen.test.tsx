import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SessionErrorScreen from './SessionErrorScreen'

describe('SessionErrorScreen', () => {
  it('renders the human-facing error message', () => {
    render(
      <SessionErrorScreen
        error={{ code: 'not_found', message: 'Session not found. Check the code.', fatal: true }}
        onBack={() => undefined}
      />,
    )
    expect(screen.getByText('Session not found. Check the code.')).toBeInTheDocument()
  })

  it('calls onBack when the recovery button is clicked', async () => {
    const onBack = vi.fn()
    render(
      <SessionErrorScreen
        error={{ code: 'server_full', message: 'The server is at capacity.', fatal: true }}
        onBack={onBack}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: /back to lobby/i }))
    expect(onBack).toHaveBeenCalledTimes(1)
  })
})
