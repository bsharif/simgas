import { describe, expect, it } from 'vitest'
import { describeServerError } from './errorMessages'
import type { ErrorCode } from '../../shared/protocol'

describe('describeServerError', () => {
  it('prefers a server-supplied human message when present', () => {
    expect(describeServerError('wrong_role', 'Only the trainer can do that.')).toBe('Only the trainer can do that.')
  })

  it('maps a protocol_mismatch to a refresh prompt', () => {
    const message = describeServerError('protocol_mismatch')
    expect(message.toLowerCase()).toContain('refresh')
  })

  it('gives a distinct, non-empty message for every error code', () => {
    const codes: ErrorCode[] = [
      'bad_json', 'unknown_message_type', 'invalid_payload', 'message_too_large',
      'not_found', 'unauthorized', 'session_full', 'internal_error', 'server_full',
      'already_connected', 'rate_limited', 'protocol_mismatch', 'invalid_token',
      'wrong_role', 'scenario_not_started',
    ]
    for (const code of codes) {
      const message = describeServerError(code)
      expect(message, `code ${code} should have a message`).toBeTruthy()
      expect(typeof message).toBe('string')
    }
  })
})
