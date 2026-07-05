import type { ErrorCode } from '../../shared/protocol'

/**
 * Translate server error codes into actionable, human-readable messages
 * (review: "Join and create errors are not visible enough").
 */
export function describeServerError(code: ErrorCode, message?: string): string {
  if (message) return message
  switch (code) {
    case 'not_found':
      return 'Session not found. Check the 6-character code with your trainer — the room may also have expired.'
    case 'session_full':
      return 'This session is full. Ask the trainer to start another room.'
    case 'unauthorized':
      return 'You are not authorized for this session. Try rejoining with the session code.'
    case 'invalid_payload':
    case 'bad_json':
    case 'unknown_message_type':
    case 'message_too_large':
      return 'The server rejected the request. Refresh the page and try again.'
    case 'internal_error':
      return 'The server hit an internal error. Try again in a moment.'
    case 'server_full':
      return 'The server is at capacity. Please try again in a few minutes.'
    case 'already_connected':
      return 'This connection is already in a session. Open a new tab to join or create another.'
    case 'rate_limited':
      return 'You are sending requests too quickly. Please slow down and try again.'
    case 'protocol_mismatch':
      return 'This page is out of date. Refresh the page to get the latest version, then rejoin.'
    case 'invalid_token':
      return 'Your session link has expired. Go back and rejoin with the session code.'
    case 'wrong_role':
      return 'Only the trainer can do that.'
    case 'scenario_not_started':
      return "The case hasn't started yet — wait for the trainer to begin."
  }
}
