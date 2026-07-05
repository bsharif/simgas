import express from 'express'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { WebSocketServer } from 'ws'
import { parseClientMessage } from './protocolValidation'
import { SessionManager } from './SessionManager'
import { PROTOCOL_VERSION, type ServerMessage } from '../shared/protocol'
import { freshRateLimiterState, rateLimiterConsume, type RateLimiterState } from './rateLimit'
import { initScenarioCache, resolveScenariosDir } from './loadScenarios'

const DEFAULT_PORT = 4174
const PING_EVERY_MS = 20_000
const STALE_AFTER_MS = 45_000
const CLEANUP_EVERY_MS = 30_000
const WS_MAX_PAYLOAD = 32_000
const SOCKET_MSG_BURST = 40
const SOCKET_MSG_RATE_PER_SEC = 20
const JOIN_MAX_PER_MINUTE = 10
const JOIN_REFILL_PER_SEC = JOIN_MAX_PER_MINUTE / 60
const STRIKE_LIMIT = 5

interface HeartbeatSocket {
  ping: () => void
  terminate: () => void
}

interface HeartbeatOptions {
  now?: () => number
  pingEveryMs?: number
  staleAfterMs?: number
}

export interface OriginCheckOptions {
  allowNoOrigin?: boolean
  allowedOrigins?: string[]
}

export function createHeartbeatTracker(options: HeartbeatOptions = {}) {
  const now = options.now ?? Date.now
  const pingEveryMs = options.pingEveryMs ?? PING_EVERY_MS
  const staleAfterMs = options.staleAfterMs ?? STALE_AFTER_MS
  const sockets = new Map<HeartbeatSocket, { lastSeen: number; lastPing: number }>()

  return {
    track(socket: HeartbeatSocket) {
      sockets.set(socket, { lastSeen: now(), lastPing: now() })
    },
    markAlive(socket: HeartbeatSocket) {
      const entry = sockets.get(socket)
      if (entry) entry.lastSeen = now()
    },
    untrack(socket: HeartbeatSocket) {
      sockets.delete(socket)
    },
    check() {
      const current = now()
      for (const [socket, entry] of sockets.entries()) {
        if (current - entry.lastSeen >= staleAfterMs) {
          socket.terminate()
          sockets.delete(socket)
          continue
        }
        if (current - entry.lastPing >= pingEveryMs) {
          socket.ping()
          entry.lastPing = current
        }
      }
    },
  }
}

function sendJson(ws: { send: (data: string) => void }, message: ServerMessage): void {
  ws.send(JSON.stringify(message))
}

/** Send an already-serialized message. Used by broadcast to serialize once. */
function sendRaw(ws: { send: (data: string) => void }, data: string): void {
  ws.send(data)
}

export function checkOrigin(
  origin: string | undefined,
  host: string | undefined,
  options: OriginCheckOptions = {},
): { allowed: boolean; code: number; message: string } {
  if (!origin || origin === 'null') {
    return {
      allowed: options.allowNoOrigin === true,
      code: 403,
      message: options.allowNoOrigin ? '' : 'Origin required',
    }
  }

  let originHostname: string
  try {
    originHostname = new URL(origin).hostname
  } catch {
    return { allowed: false, code: 403, message: 'Invalid origin' }
  }

  if (host) {
    const hostName = host.split(':')[0]
    if (originHostname === hostName) return { allowed: true, code: 0, message: '' }
  }

  if (
    originHostname === 'localhost' ||
    originHostname === '127.0.0.1' ||
    originHostname === '::1' ||
    originHostname === '[::1]'
  ) {
    return { allowed: true, code: 0, message: '' }
  }

  if (options.allowedOrigins?.includes(originHostname)) {
    return { allowed: true, code: 0, message: '' }
  }

  return { allowed: false, code: 403, message: 'Origin not allowed' }
}

function readOriginOptions(): OriginCheckOptions {
  const envOrigins = process.env.ALLOWED_ORIGINS
  const allowNoOrigin = process.env.ALLOW_NO_ORIGIN === 'true'
  const allowedOrigins = envOrigins ? envOrigins.split(',').map(s => s.trim()).filter(Boolean) : []
  return { allowNoOrigin, allowedOrigins }
}

export function createApp(): express.Express {
  const app = express()
  const serverDir = dirname(fileURLToPath(import.meta.url))
  const distDir = join(serverDir, '..')

  app.get('/health', (_req, res) => {
    res.status(200).send('ok')
  })

  app.use(express.static(distDir))
  app.get(/.*/, (_req, res) => {
    res.sendFile(join(distDir, 'index.html'))
  })

  return app
}

export function createHttpServer(
  sessions?: SessionManager,
  originOptions?: OriginCheckOptions,
): ReturnType<typeof createServer> {
  const app = createApp()
  const server = createServer(app)
  const originCheck = originOptions ?? readOriginOptions()

  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: WS_MAX_PAYLOAD,
    verifyClient: (info, cb) => {
      const origin = info.origin
      const host = info.req.headers.host
      const result = checkOrigin(origin, host, originCheck)
      cb(result.allowed, result.code, result.message)
    },
  })

  const sessionsManager = sessions ?? new SessionManager()
  const connections = new Map<object, { sessionCode: string; clientId: string }>()
  const ipBySocket = new Map<object, string>()
  const socketLimiter = new Map<object, { state: RateLimiterState; strikes: number }>()
  const joinLimitByIp = new Map<string, RateLimiterState>()

  const heartbeat = createHeartbeatTracker()
  const heartbeatInterval = setInterval(() => heartbeat.check(), PING_EVERY_MS)
  const cleanupInterval = setInterval(() => sessionsManager.cleanup(), CLEANUP_EVERY_MS)
  wss.on('close', () => {
    clearInterval(heartbeatInterval)
    clearInterval(cleanupInterval)
  })
  server.on('close', () => {
    clearInterval(heartbeatInterval)
    clearInterval(cleanupInterval)
    wss.close()
  })

  wss.on('connection', (ws, req) => {
    const ip = req.socket.remoteAddress ?? 'unknown'
    ipBySocket.set(ws, ip)
    heartbeat.track(ws)
    ws.on('pong', () => heartbeat.markAlive(ws))
    // `ws` emits 'error' on protocol violations such as an oversized frame
    // (maxPayload breach → RangeError, socket then auto-closes with 1009).
    // Without a listener Node rethrows it as an uncaught exception and takes
    // the whole server down — the opposite of what maxPayload is for.
    ws.on('error', err => {
      console.error('socket error:', err instanceof Error ? err.message : err)
    })

    ws.on('message', data => {
      try {
        const record = socketLimiter.get(ws) ?? { state: freshRateLimiterState(SOCKET_MSG_BURST), strikes: 0 }
        if (!socketLimiter.has(ws)) socketLimiter.set(ws, record)

        if (!rateLimiterConsume(record.state, SOCKET_MSG_BURST, SOCKET_MSG_RATE_PER_SEC, Date.now())) {
          record.strikes++
          sendJson(ws, { type: 'error', code: 'rate_limited', message: 'Too many messages' })
          if (record.strikes >= STRIKE_LIMIT) {
            ws.close(1008, 'Rate limit exceeded')
          }
          return
        }
        record.strikes = 0

        const parsed = parseClientMessage(data.toString())
        if (!parsed.ok) {
          sendJson(ws, { type: 'error', code: parsed.code })
          return
        }

        const message = parsed.message

        if (message.type === 'create_session' || message.type === 'join_session' || message.type === 'reconnect') {
          // Version skew check: a stale cached SPA talking to an upgraded server
          // is rejected with a code the client turns into a refresh prompt. A
          // legacy client that omits the version is accepted (backward compat).
          if (message.protocolVersion !== undefined && message.protocolVersion !== PROTOCOL_VERSION) {
            sendJson(ws, {
              type: 'error',
              code: 'protocol_mismatch',
              serverProtocolVersion: PROTOCOL_VERSION,
            })
            return
          }

          if (connections.has(ws)) {
            sendJson(ws, { type: 'error', code: 'already_connected' })
            return
          }

          const joinState = joinLimitByIp.get(ip) ?? freshRateLimiterState(JOIN_MAX_PER_MINUTE)
          if (!joinLimitByIp.has(ip)) joinLimitByIp.set(ip, joinState)
          if (!rateLimiterConsume(joinState, JOIN_MAX_PER_MINUTE, JOIN_REFILL_PER_SEC, Date.now())) {
            sendJson(ws, { type: 'error', code: 'rate_limited', message: 'Too many join attempts' })
            return
          }
        }

        if (message.type === 'create_session') {
          let session
          try {
            session = sessionsManager.createSession({ trainerName: message.name, scenarioId: message.scenarioId })
          } catch (err) {
            if (err instanceof Error && err.message === 'max sessions reached') {
              sendJson(ws, { type: 'error', code: 'server_full' })
              return
            }
            throw err
          }
          const connection = session.connectTrainer(
            serverMessage => sendJson(ws, serverMessage),
            data => sendRaw(ws, data),
          )
          connections.set(ws, { sessionCode: session.code, clientId: connection.clientId })
          return
        }

        if (message.type === 'join_session') {
          const session = sessionsManager.getSession(message.sessionCode)
          if (!session) {
            sendJson(ws, { type: 'error', code: 'not_found' })
            return
          }
          const result = session.joinTrainee(
            message.name,
            serverMessage => sendJson(ws, serverMessage),
            data => sendRaw(ws, data),
          )
          if (!result.ok) {
            sendJson(ws, { type: 'error', code: result.code })
            return
          }
          connections.set(ws, { sessionCode: session.code, clientId: result.clientId })
          return
        }

        if (message.type === 'reconnect') {
          const session = sessionsManager.getSession(message.sessionCode)
          if (!session) {
            sendJson(ws, { type: 'error', code: 'not_found' })
            return
          }
          const result = session.reconnect(
            message.token,
            serverMessage => sendJson(ws, serverMessage),
            data => sendRaw(ws, data),
          )
          if (!result.ok) {
            sendJson(ws, { type: 'error', code: result.code })
            return
          }
          connections.set(ws, { sessionCode: session.code, clientId: result.clientId })
          return
        }

        const connection = connections.get(ws)
        const session = connection ? sessionsManager.getSession(connection.sessionCode) : undefined
        if (!connection || !session) {
          sendJson(ws, { type: 'error', code: 'unauthorized' })
          return
        }
        session.handleClientMessage(connection.clientId, message)
      } catch (err) {
        console.error('message handler error:', err)
        try {
          sendJson(ws, { type: 'error', code: 'internal_error' })
        } catch {
          // socket may already be closed
        }
      }
    })

    ws.on('close', () => {
      heartbeat.untrack(ws)
      socketLimiter.delete(ws)
      ipBySocket.delete(ws)
      const connection = connections.get(ws)
      if (!connection) return
      connections.delete(ws)
      sessionsManager.getSession(connection.sessionCode)?.disconnect(connection.clientId)
    })
  })

  return server
}

function shouldStartServer(): boolean {
  const entry = process.argv[1]
  return entry !== undefined && import.meta.url === pathToFileURL(entry).href
}

if (shouldStartServer()) {
  // Fail fast at boot on a malformed scenario rather than when a trainer
  // clicks Start mid-lesson; also amortizes all scenario disk I/O + parsing.
  try {
    const count = initScenarioCache()
    console.log(`Loaded ${count} scenarios from ${resolveScenariosDir()}`)
  } catch (err) {
    console.error(`Failed to load scenarios: ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  }

  const port = Number(process.env.PORT ?? DEFAULT_PORT)
  createHttpServer().listen(port, () => {
    console.log(`SimGas server listening on ${port}`)
  })
}
