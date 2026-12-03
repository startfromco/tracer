import { type FormEvent, useEffect, useState } from 'react'
import type { CapturedRequest } from '../domain/captured-request'
import {
  type BackgroundMessage,
  monitorPortName,
  type PanelMessage,
  PING_INTERVAL_MS,
} from '../domain/messages'
import { getCapturedRequest } from '../storage/db'
import { saveMatchPatternConfig } from '../storage/match-patterns'

// shortcut: walking skeleton UI; later tickets replace the input and the display.
export function App({ tabId }: { tabId: number }) {
  const [requests, setRequests] = useState<CapturedRequest[]>([])
  const [pattern, setPattern] = useState('')

  useEffect(() => {
    let port: chrome.runtime.Port
    const onMessage = async (message: BackgroundMessage) => {
      if (message.type !== 'REQUEST_CAPTURED') return
      const request = await getCapturedRequest(message.id)
      if (request) setRequests((current) => [...current, request])
    }
    // The background only drops the port when its service worker stops; connecting wakes it.
    const connect = () => {
      port = chrome.runtime.connect({ name: monitorPortName(tabId) })
      port.onMessage.addListener(onMessage)
      port.onDisconnect.addListener(connect)
    }
    connect()
    // An open port alone no longer keeps the service worker alive; messages do.
    const ping: PanelMessage = { type: 'PING' }
    const timer = setInterval(() => port.postMessage(ping), PING_INTERVAL_MS)
    return () => {
      clearInterval(timer)
      port.onDisconnect.removeListener(connect)
      port.disconnect()
    }
  }, [tabId])

  function savePattern(event: FormEvent) {
    event.preventDefault()
    const custom = pattern.trim()
    if (custom) void saveMatchPatternConfig({ custom: [custom] })
  }

  return (
    <main>
      <h1>Tracer</h1>
      <form onSubmit={savePattern}>
        <label>
          Custom pattern
          <input value={pattern} onChange={(event) => setPattern(event.target.value)} />
        </label>
      </form>
      {requests.length === 0 ? (
        <p>No requests captured yet.</p>
      ) : (
        <ul>
          {requests.map((request) => (
            <li key={request.id}>
              <span>{request.method}</span> <span>{request.url}</span> <code>{request.query}</code>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
