/**
 * Decode the Trae raw-chat SSE stream into JSON data payloads.
 *
 * `data:` lines belonging to one event may be split over several lines.
 * Some upstream deployments also omit the blank line between events, so a
 * buffered payload is emitted as soon as joining its data lines yields one
 * JSON object. A malformed or incomplete event is discarded; it never
 * terminates a healthy stream.
 */
export interface TraeEvent { event: string; data: Record<string, unknown> }
export async function* traeEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<TraeEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let event = ''
  let data: string[] = []
  let payload: { event: string; data: Record<string, unknown> } | undefined

  const drain = (): void => {
    while (payload) {
      const next = payload
      payload = undefined
      yieldQueue.push(next)
    }
  }
  // A tiny queue lets line handling stay synchronous while the generator
  // yields between complete events.
  const yieldQueue: { event: string; data: Record<string, unknown> }[] = []
  const flush = (discardRemnant: boolean): void => {
    const text = data.join('\n').trim()
    if (!text || text === '[DONE]') { data = []; return }
    try {
      const parsed: unknown = JSON.parse(text)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        data = []
        payload = { event: event || 'message', data: parsed as Record<string, unknown> }
        drain()
        return
      }
      data = []
    } catch {
      // Keep an incomplete multi-line payload until the next data line.
      // A real event boundary or EOF discards a truly malformed remnant.
      if (discardRemnant) data = []
    }
  }
  const line = (raw: string): void => {
    const text = raw.endsWith('\r') ? raw.slice(0, -1) : raw
    if (text === '') {
      if (data.length) flush(true)
      event = ''
      return
    }
    if (text.startsWith(':')) return
    if (text.startsWith('event:')) {
      // A new event starts before the previous block had a blank line.
      // Anything still buffered was incomplete; do not attach it to this one.
      data = []
      event = text.slice(6).trim()
      return
    }
    if (!text.startsWith('data:')) return
    let part = text.slice(5)
    if (part.startsWith(' ')) part = part.slice(1)
    const alone = part.trim()
    if (!data.length && (alone === '[DONE]' || !alone)) {
      event = ''
      return
    }
    data.push(part)
    flush(false)
    if (data.length === 0) event = ''
  }

  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let nl = buffer.indexOf('\n')
      while (nl >= 0) {
        line(buffer.slice(0, nl))
        buffer = buffer.slice(nl + 1)
        while (yieldQueue.length) yield yieldQueue.shift()!
        nl = buffer.indexOf('\n')
      }
    }
    buffer += decoder.decode()
    if (buffer) line(buffer)
    // EOF closes an event even without the final blank line.
    if (data.length) flush(true)
    while (yieldQueue.length) yield yieldQueue.shift()!
  } finally {
    reader.releaseLock()
  }
}
