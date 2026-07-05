import type { ServerMessage } from '../shared/protocol'
import WebSocket from 'ws'

const DEFAULT_TIMEOUT_MS = 10_000

export function openWs(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    const timeout = setTimeout(() => {
      ws.close()
      reject(new Error('timed out waiting for WebSocket to open'))
    }, DEFAULT_TIMEOUT_MS)
    ws.once('open', () => {
      clearTimeout(timeout)
      resolve(ws)
    })
    ws.once('error', err => {
      clearTimeout(timeout)
      reject(err)
    })
  })
}

export function waitForMessage(ws: WebSocket): Promise<ServerMessage> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error('timed out waiting for message')),
      DEFAULT_TIMEOUT_MS,
    )
    ws.once('message', data => {
      clearTimeout(timeout)
      resolve(JSON.parse(data.toString()) as ServerMessage)
    })
    ws.once('close', () => {
      clearTimeout(timeout)
      reject(new Error('socket closed before receiving message'))
    })
    ws.once('error', err => {
      clearTimeout(timeout)
      reject(err)
    })
  })
}

export function collectMessages(ws: WebSocket): ServerMessage[] {
  const messages: ServerMessage[] = []
  ws.on('message', data => messages.push(JSON.parse(data.toString()) as ServerMessage))
  return messages
}

export function waitForMessageCount(
  messages: ServerMessage[],
  count: number,
  ws: WebSocket,
): Promise<void> {
  if (messages.length >= count) return Promise.resolve()

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup()
      reject(
        new Error(
          `timed out waiting for ${count} messages (received ${messages.length})`,
        ),
      )
    }, DEFAULT_TIMEOUT_MS)

    const onMessage = () => {
      if (messages.length >= count) {
        cleanup()
        resolve()
      }
    }
    const onClose = () => {
      cleanup()
      reject(
        new Error(
          `socket closed before receiving ${count} messages (received ${messages.length})`,
        ),
      )
    }
    const onError = (err: Error) => {
      cleanup()
      reject(err)
    }
    const cleanup = () => {
      clearTimeout(timeout)
      ws.off('message', onMessage)
      ws.off('close', onClose)
      ws.off('error', onError)
    }

    ws.on('message', onMessage)
    ws.on('close', onClose)
    ws.on('error', onError)
  })
}
