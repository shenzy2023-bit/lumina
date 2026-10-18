export type LuminautoEvent = {
  v?: number
  type: string
  run_id?: string
  [key: string]: unknown
}

export interface LuminautoHandlers {
  onEvent?: (event: LuminautoEvent) => void
  onToken?: (text: string) => void
  onError?: (message: string) => void
  onFinish?: (event: LuminautoEvent) => void
}

/**
 * Streams a Luminauto agent run from `/api/agent/run/stream` and dispatches
 * each SSE v2 event to the provided handlers.
 */
export async function streamLuminauto(
  body: Record<string, unknown>,
  headers: Record<string, string>,
  signal: AbortSignal | undefined,
  handlers: LuminautoHandlers
): Promise<void> {
  const response = await fetch('/api/agent/run/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal
  })

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    throw new Error(errorData.detail || `HTTP ${response.status}`)
  }
  if (!response.body) throw new Error('No response body')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      const jsonStr = line.slice(6).trim()
      if (!jsonStr) continue

      let event: LuminautoEvent
      try {
        event = JSON.parse(jsonStr)
      } catch {
        continue
      }

      handlers.onEvent?.(event)
      if (event.type === 'token' && typeof event.text === 'string') {
        handlers.onToken?.(event.text)
      } else if (event.type === 'error') {
        handlers.onError?.(String(event.message || 'Bilinmeyen hata'))
      } else if (event.type === 'run_finished') {
        handlers.onFinish?.(event)
      }
    }
  }
}

export async function decideAgentRun(
  runId: string,
  callId: string,
  approved: boolean,
  headers: Record<string, string>
): Promise<void> {
  await fetch(`/api/agent/runs/${runId}/decision`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ call_id: callId, approved })
  })
}

export async function cancelAgentRun(runId: string, headers: Record<string, string>): Promise<void> {
  await fetch(`/api/agent/runs/${runId}/cancel`, { method: 'POST', headers })
}

export async function fetchAgentRuns(headers: Record<string, string>): Promise<AgentRunSummary[]> {
  const res = await fetch('/api/agent/runs', { headers })
  if (!res.ok) return []
  const data = await res.json()
  return data.runs || []
}

export interface AgentRunSummary {
  id: string
  goal: string
  model: string
  status: string
  answer: string
  started_at?: string
}
