import { describe, expect, it, vi } from 'vitest'
import { checkOrigin, createApp, createHttpServer, createHeartbeatTracker } from './index'
import { collectMessages, openWs, waitForMessage, waitForMessageCount } from './testUtils'
import { SessionManager } from './SessionManager'
import type { OriginCheckOptions } from './index'
import { PROTOCOL_VERSION } from '../shared/protocol'
import WebSocket from 'ws'

describe('createApp', () => {
  it('returns ok from health endpoint', async () => {
    const app = createApp()
    const server = app.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const response = await fetch(`http://127.0.0.1:${address.port}/health`)
    server.close()

    expect(response.status).toBe(200)
    expect(await response.text()).toBe('ok')
  })

  it('websocket routes create and join session messages', async () => {
    const server = createHttpServer(undefined, { allowNoOrigin: true })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const trainer = await openWs(`ws://127.0.0.1:${address.port}/ws`)
    trainer.send(JSON.stringify({ type: 'create_session', name: 'Trainer', scenarioId: 'anaphylaxis' }))
    const created = await waitForMessage(trainer)
    if (created.type !== 'session_created') throw new Error(`unexpected message: ${created.type}`)

    const trainee = await openWs(`ws://127.0.0.1:${address.port}/ws`)
    const traineeMessages = collectMessages(trainee)
    trainee.send(JSON.stringify({ type: 'join_session', sessionCode: created.sessionCode, name: 'John' }))
    await waitForMessageCount(traineeMessages, 2, trainee)
    const [joined, info] = traineeMessages

    trainee.close()
    trainer.close()
    server.close()

    expect(joined).toMatchObject({ type: 'session_joined', role: 'trainee' })
    expect(info).toMatchObject({
      type: 'session_info',
      sessionCode: created.sessionCode,
      role: 'trainee',
      scenarioId: 'anaphylaxis',
    })
  })

  it('rejects joining an unknown session code', async () => {
    const server = createHttpServer(undefined, { allowNoOrigin: true })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const ws = await openWs(`ws://127.0.0.1:${address.port}/ws`)
    ws.send(JSON.stringify({ type: 'join_session', sessionCode: 'ZZZZZZ', name: 'John' }))
    const reply = await waitForMessage(ws)

    ws.close()
    server.close()

    expect(reply).toEqual({ type: 'error', code: 'not_found' })
  })

  it('rejects a create_session with a mismatched protocol version', async () => {
    const server = createHttpServer(undefined, { allowNoOrigin: true })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const ws = await openWs(`ws://127.0.0.1:${address.port}/ws`)
    ws.send(JSON.stringify({ type: 'create_session', name: 'Trainer', scenarioId: 'anaphylaxis', protocolVersion: 999 }))
    const reply = await waitForMessage(ws)

    ws.close()
    server.close()

    expect(reply).toMatchObject({ type: 'error', code: 'protocol_mismatch', serverProtocolVersion: PROTOCOL_VERSION })
  })

  it('accepts a create_session that omits the protocol version (legacy client)', async () => {
    const server = createHttpServer(undefined, { allowNoOrigin: true })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const ws = await openWs(`ws://127.0.0.1:${address.port}/ws`)
    ws.send(JSON.stringify({ type: 'create_session', name: 'Trainer', scenarioId: 'anaphylaxis' }))
    const reply = await waitForMessage(ws)

    ws.close()
    server.close()

    expect(reply).toMatchObject({ type: 'session_created' })
  })

  it('rejects gameplay commands from a socket with no session', async () => {
    const server = createHttpServer(undefined, { allowNoOrigin: true })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const ws = await openWs(`ws://127.0.0.1:${address.port}/ws`)
    ws.send(JSON.stringify({ type: 'pause' }))
    const reply = await waitForMessage(ws)

    ws.close()
    server.close()

    expect(reply).toEqual({ type: 'error', code: 'unauthorized' })
  })

  it('returns a parse error for malformed JSON', async () => {
    const server = createHttpServer(undefined, { allowNoOrigin: true })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const ws = await openWs(`ws://127.0.0.1:${address.port}/ws`)
    ws.send('not json at all')
    const reply = await waitForMessage(ws)

    ws.close()
    server.close()

    expect(reply).toEqual({ type: 'error', code: 'bad_json' })
  })

  it('reconnecting against an unknown session code is rejected', async () => {
    const server = createHttpServer(undefined, { allowNoOrigin: true })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const ws = await openWs(`ws://127.0.0.1:${address.port}/ws`)
    ws.send(JSON.stringify({ type: 'reconnect', sessionCode: 'ZZZZZZ', token: 'tok_nope' }))
    const reply = await waitForMessage(ws)

    ws.close()
    server.close()

    expect(reply).toEqual({ type: 'error', code: 'not_found' })
  })

  it('heartbeat terminates clients stale for more than 45 seconds', () => {
    let now = 0
    const socket = { ping: vi.fn(), terminate: vi.fn() }
    const heartbeat = createHeartbeatTracker({
      now: () => now,
      staleAfterMs: 45_000,
      pingEveryMs: 20_000,
    })

    heartbeat.track(socket)
    now = 20_000
    heartbeat.check()
    expect(socket.ping).toHaveBeenCalledTimes(1)

    now = 44_999
    heartbeat.check()
    expect(socket.terminate).not.toHaveBeenCalled()

    now = 45_000
    heartbeat.check()
    expect(socket.terminate).toHaveBeenCalledTimes(1)
  })

  it('returns server_full when the session cap is reached', async () => {
    const manager = new SessionManager({ maxSessions: 1 })
    const server = createHttpServer(manager, { allowNoOrigin: true })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const ws1 = await openWs(`ws://127.0.0.1:${address.port}/ws`)
    ws1.send(JSON.stringify({ type: 'create_session', name: 'Trainer1', scenarioId: 'anaphylaxis' }))
    const created = await waitForMessage(ws1)
    expect(created).toMatchObject({ type: 'session_created' })

    const ws2 = await openWs(`ws://127.0.0.1:${address.port}/ws`)
    ws2.send(JSON.stringify({ type: 'create_session', name: 'Trainer2', scenarioId: 'anaphylaxis' }))
    const errMsg = await waitForMessage(ws2)

    ws2.close()
    ws1.close()
    server.close()

    expect(errMsg).toEqual({ type: 'error', code: 'server_full' })
  })

  it('rejects a session-establishing message on an already-bound socket', async () => {
    const server = createHttpServer(undefined, { allowNoOrigin: true })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const ws = await openWs(`ws://127.0.0.1:${address.port}/ws`)
    ws.send(JSON.stringify({ type: 'create_session', name: 'Trainer', scenarioId: 'anaphylaxis' }))
    const created = await waitForMessage(ws)
    expect(created).toMatchObject({ type: 'session_created' })

    // Second create_session on the same socket
    ws.send(JSON.stringify({ type: 'create_session', name: 'Trainer2', scenarioId: 'anaphylaxis' }))
    const errMsg = await waitForMessage(ws)

    ws.close()
    server.close()

    expect(errMsg).toEqual({ type: 'error', code: 'already_connected' })
  })

  it('reaps expired sessions via the cleanup interval', async () => {
    vi.useFakeTimers()
    try {
      const manager = new SessionManager({ maxSessions: 5, ttlMs: 1000, now: () => Date.now() })
      const server = createHttpServer(manager, { allowNoOrigin: true })
      server.listen(0)
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('missing port')

      const ws = await openWs(`ws://127.0.0.1:${address.port}/ws`)
      ws.send(JSON.stringify({ type: 'create_session', name: 'Trainer', scenarioId: 'anaphylaxis' }))
      const created = await waitForMessage(ws)
      if (created.type !== 'session_created') throw new Error('expected session_created')
      const code = created.sessionCode
      ws.close()

      // Mark the session as empty so lastEmptyAt is set, then advance
      // past the cleanup interval to let the periodic reaper fire.
      const session = manager.getSession(code)
      if (!session) throw new Error('session not found')
      session.markEmpty()

      vi.advanceTimersByTime(31_000)

      expect(manager.getSession(code)).toBeUndefined()
      server.close()
    } finally {
      vi.useRealTimers()
    }
  })

  it('message handler catch sends internal_error on unexpected throw', async () => {
    const manager = {
      createSession: () => { throw new Error('unexpected boom') },
      getSession: () => undefined,
      cleanup: () => {},
    } as unknown as SessionManager
    const server = createHttpServer(manager, { allowNoOrigin: true })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const ws = await openWs(`ws://127.0.0.1:${address.port}/ws`)
    ws.send(JSON.stringify({ type: 'create_session', name: 'Trainer', scenarioId: 'anaphylaxis' }))
    const errMsg = await waitForMessage(ws)

    ws.close()
    server.close()

    expect(errMsg).toEqual({ type: 'error', code: 'internal_error' })
  })
})

describe('checkOrigin', () => {
  it('allows same-host origin', () => {
    const result = checkOrigin('http://192.168.1.5:4174', '192.168.1.5:4174')
    expect(result.allowed).toBe(true)
  })

  it('allows same-host origin with different ports', () => {
    const result = checkOrigin('http://192.168.1.5:5173', '192.168.1.5:4174')
    expect(result.allowed).toBe(true)
  })

  it('allows localhost origins regardless of host', () => {
    expect(checkOrigin('http://localhost:5173', '192.168.1.5:4174').allowed).toBe(true)
    expect(checkOrigin('http://127.0.0.1:1234', '10.0.0.1:4174').allowed).toBe(true)
  })

  it('rejects foreign origin by default', () => {
    const result = checkOrigin('http://evil.site', '192.168.1.5:4174')
    expect(result.allowed).toBe(false)
    expect(result.code).toBe(403)
  })

  it('rejects missing origin by default', () => {
    const result = checkOrigin(undefined, '192.168.1.5:4174')
    expect(result.allowed).toBe(false)
  })

  it('rejects null origin by default', () => {
    const result = checkOrigin('null', '192.168.1.5:4174')
    expect(result.allowed).toBe(false)
  })

  it('allows missing origin when allowNoOrigin is true', () => {
    const options: OriginCheckOptions = { allowNoOrigin: true }
    expect(checkOrigin(undefined, '192.168.1.5:4174', options).allowed).toBe(true)
    expect(checkOrigin('null', '192.168.1.5:4174', options).allowed).toBe(true)
  })

  it('allows origins in the allowedOrigins list', () => {
    const options: OriginCheckOptions = { allowedOrigins: ['custom.lan', 'vpn.internal'] }
    expect(checkOrigin('http://custom.lan:8080', '192.168.1.5:4174', options).allowed).toBe(true)
    expect(checkOrigin('https://vpn.internal', '192.168.1.5:4174', options).allowed).toBe(true)
    expect(checkOrigin('http://other.host', '192.168.1.5:4174', options).allowed).toBe(false)
  })

  it('rejects malformed origin URLs', () => {
    const result = checkOrigin('not-a-url', '192.168.1.5:4174')
    expect(result.allowed).toBe(false)
    expect(result.code).toBe(403)
    expect(result.message).toBe('Invalid origin')
  })
})

describe('WebSocket security', () => {
  it('rejects an oversized frame at the transport layer', async () => {
    const server = createHttpServer(undefined, { allowNoOrigin: true })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws`, { maxPayload: 1_000_000 })
    ws.on('error', () => {})
    await new Promise<void>((resolve) => ws.on('open', () => resolve()))

    const closeCodePromise = new Promise<number>((resolve) => {
      ws.on('close', (code) => resolve(code))
    })
    ws.send('x'.repeat(33_000))
    const closeCode = await closeCodePromise

    server.close()

    expect(closeCode).toBe(1009)
  })

  it('accepts connection with same-origin origin header', async () => {
    const server = createHttpServer(undefined, { allowNoOrigin: false })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws`, { origin: `http://127.0.0.1:${address.port}` })
    await new Promise<void>((resolve) => {
      ws.on('open', () => resolve())
    })
    ws.send(JSON.stringify({ type: 'create_session', name: 'Trainer', scenarioId: 'anaphylaxis' }))
    const reply = await waitForMessage(ws)

    ws.close()
    server.close()

    expect(reply).toMatchObject({ type: 'session_created' })
  })

  it('rejects connection with a foreign origin', async () => {
    const server = createHttpServer(undefined, { allowNoOrigin: false })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    let errCount = 0
    const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws`, { origin: 'http://foreign.site' })
    try {
      await new Promise<void>((resolve, reject) => {
        ws.on('open', () => resolve())
        ws.on('error', () => { errCount++; reject(new Error('connection error')) })
      })
    } catch {
      // expected
    }

    server.close()

    expect(errCount).toBeGreaterThan(0)
    expect(ws.readyState).not.toBe(WebSocket.OPEN)
  })

  it('rejects no-origin connections when allowNoOrigin is false', async () => {
    const server = createHttpServer(undefined, { allowNoOrigin: false })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    let errCount = 0
    const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws`, { headers: {} })
    try {
      await new Promise<void>((resolve, reject) => {
        ws.on('open', () => resolve())
        ws.on('error', () => { errCount++; reject(new Error('connection error')) })
      })
    } catch {
      // expected
    }

    server.close()

    expect(errCount).toBeGreaterThan(0)
    expect(ws.readyState).not.toBe(WebSocket.OPEN)
  })

  it('allows no-origin connections when allowNoOrigin is true', async () => {
    const server = createHttpServer(undefined, { allowNoOrigin: true })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const ws = new WebSocket(`ws://127.0.0.1:${address.port}/ws`, { headers: {} })
    await new Promise<void>((resolve) => {
      ws.on('open', () => resolve())
    })
    ws.send(JSON.stringify({ type: 'create_session', name: 'Trainer', scenarioId: 'anaphylaxis' }))
    const reply = await waitForMessage(ws)

    ws.close()
    server.close()

    expect(reply).toMatchObject({ type: 'session_created' })
  })

  it('rate-limits a message flood and sends rate_limited error', async () => {
    const server = createHttpServer(undefined, { allowNoOrigin: true })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const ws = await openWs(`ws://127.0.0.1:${address.port}/ws`)
    ws.send(JSON.stringify({ type: 'create_session', name: 'Trainer', scenarioId: 'anaphylaxis' }))
    const created = await waitForMessage(ws)
    if (created.type !== 'session_created') throw new Error('expected session_created')

    const messages: Array<{ type: string; code?: string }> = []
    ws.on('message', data => messages.push(JSON.parse(data.toString())))

    for (let i = 0; i < 100; i++) {
      ws.send(JSON.stringify({ type: 'pause' }))
    }

    await new Promise<void>((resolve) => {
      const check = () => {
        const rateLimited = messages.find(m => m.type === 'error' && m.code === 'rate_limited')
        if (rateLimited) return resolve()
        if (messages.length >= 60) return resolve()
        setTimeout(check, 50)
      }
      check()
    })

    ws.close()
    server.close()

    const rateLimitedMsgs = messages.filter(m => m.type === 'error' && m.code === 'rate_limited')
    expect(rateLimitedMsgs.length).toBeGreaterThan(0)
  })

  it('rate-limits join attempts per IP', async () => {
    const server = createHttpServer(undefined, { allowNoOrigin: true })
    server.listen(0)
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('missing port')

    const ws = await openWs(`ws://127.0.0.1:${address.port}/ws`)

    for (let i = 0; i < 15; i++) {
      ws.send(JSON.stringify({ type: 'join_session', sessionCode: 'ZZZZZZ', name: 'User' }))
    }

    const messages: Array<{ type: string; code?: string }> = []
    ws.on('message', data => messages.push(JSON.parse(data.toString())))

    await new Promise<void>((resolve) => {
      const check = () => {
        const rateLimited = messages.find(m => m.type === 'error' && m.code === 'rate_limited')
        if (rateLimited) return resolve()
        if (messages.length >= 20) return resolve()
        setTimeout(check, 50)
      }
      check()
    })

    ws.close()
    server.close()

    const rateLimitedMsgs = messages.filter(m => m.type === 'error' && m.code === 'rate_limited')
    const notFoundMsgs = messages.filter(m => m.type === 'error' && m.code === 'not_found')
    expect(rateLimitedMsgs.length).toBeGreaterThan(0)
    expect(notFoundMsgs.length).toBeGreaterThan(0)
  })
})
