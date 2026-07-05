export interface RateLimiterState {
  tokens: number
  lastRefillMs: number
}

export function freshRateLimiterState(maxTokens: number): RateLimiterState {
  return { tokens: maxTokens, lastRefillMs: 0 }
}

export function rateLimiterConsume(
  state: RateLimiterState,
  maxTokens: number,
  refillRatePerSec: number,
  nowMs: number,
  count = 1,
): boolean {
  const elapsedMs = Math.max(0, nowMs - state.lastRefillMs)
  const elapsedSec = elapsedMs / 1000
  state.tokens = Math.min(maxTokens, state.tokens + elapsedSec * refillRatePerSec)
  state.lastRefillMs = nowMs
  if (state.tokens >= count) {
    state.tokens -= count
    return true
  }
  return false
}
