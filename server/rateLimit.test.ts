import { describe, expect, it } from 'vitest'
import { freshRateLimiterState, rateLimiterConsume } from './rateLimit'

describe('rateLimit', () => {
  it('allows consumption within burst', () => {
    const state = freshRateLimiterState(10)
    const now = 1000

    for (let i = 0; i < 10; i++) {
      expect(rateLimiterConsume(state, 10, 1, now)).toBe(true)
    }
  })

  it('rejects consumption when burst is exhausted without refill', () => {
    const state = freshRateLimiterState(5)
    const now = 1000

    for (let i = 0; i < 5; i++) {
      rateLimiterConsume(state, 5, 1, now)
    }
    expect(rateLimiterConsume(state, 5, 1, now)).toBe(false)
  })

  it('refills tokens over time', () => {
    const state = freshRateLimiterState(10)
    let now = 1000

    for (let i = 0; i < 10; i++) {
      rateLimiterConsume(state, 10, 10, now)
    }
    expect(rateLimiterConsume(state, 10, 10, now)).toBe(false)

    now = 1100
    expect(rateLimiterConsume(state, 10, 10, now)).toBe(true)
  })

  it('refill rate controls token regeneration speed', () => {
    const state = freshRateLimiterState(10)
    let now = 1000

    for (let i = 0; i < 10; i++) {
      rateLimiterConsume(state, 10, 5, now)
    }
    expect(rateLimiterConsume(state, 10, 5, now)).toBe(false)

    now = 1200
    // 200ms * 5/s = 1 token refilled
    expect(rateLimiterConsume(state, 10, 5, now)).toBe(true)
    expect(rateLimiterConsume(state, 10, 5, now)).toBe(false)
  })

  it('caps at maxTokens even after long idle', () => {
    const state = freshRateLimiterState(3)
    let now = 1000

    for (let i = 0; i < 3; i++) {
      rateLimiterConsume(state, 3, 10, now)
    }
    now = 5000
    rateLimiterConsume(state, 3, 10, now)
    expect(state.tokens).toBeLessThanOrEqual(3)
  })

  it('consumes multi-token requests atomically', () => {
    const state = freshRateLimiterState(10)
    const now = 1000

    expect(rateLimiterConsume(state, 10, 1, now, 3)).toBe(true)
    expect(rateLimiterConsume(state, 10, 1, now, 3)).toBe(true)
    expect(rateLimiterConsume(state, 10, 1, now, 3)).toBe(true)
    expect(rateLimiterConsume(state, 10, 1, now, 3)).toBe(false)
  })

  it('handles zero time elapsed gracefully', () => {
    const state = freshRateLimiterState(2)
    const now = 1000

    rateLimiterConsume(state, 2, 10, now)
    rateLimiterConsume(state, 2, 10, now)
    expect(rateLimiterConsume(state, 2, 10, now)).toBe(false)
  })

  it('handles negative time skip (clock drift) gracefully', () => {
    const state = freshRateLimiterState(2)
    let now = 1000

    rateLimiterConsume(state, 2, 10, now)
    expect(rateLimiterConsume(state, 2, 10, now)).toBe(true)
    now = 500
    expect(rateLimiterConsume(state, 2, 10, now)).toBe(false)
  })

  it('join rate limiter: 10 per minute refill', () => {
    const state = freshRateLimiterState(10)
    const refillRate = 10 / 60
    let now = 0

    for (let i = 0; i < 10; i++) {
      expect(rateLimiterConsume(state, 10, refillRate, now)).toBe(true)
    }
    expect(rateLimiterConsume(state, 10, refillRate, now)).toBe(false)

    now = 6_000
    expect(rateLimiterConsume(state, 10, refillRate, now)).toBe(true)
    expect(rateLimiterConsume(state, 10, refillRate, now)).toBe(false)

    now = 66_000
    // 60s * 10/60 = 10 tokens
    for (let i = 0; i < 10; i++) {
      expect(rateLimiterConsume(state, 10, refillRate, now)).toBe(true)
    }
    expect(rateLimiterConsume(state, 10, refillRate, now)).toBe(false)
  })
})
