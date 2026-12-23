/** Translate Trae raw-chat events into OpenAI chat completion (stream and buffered). */
import { randomUUID } from 'node:crypto'
import { traeEvents, type TraeEvent } from '../trae/events.ts'
import { failureFor, failureFromError, failureFromEvent, streamErrorChunk, type MagpieFailure } from './errors.ts'

type Json = Record<string, unknown>
const isRecord = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value)
const encoder = new TextEncoder()

export interface CompletionOptions { signal?: AbortSignal; id?: string; created?: number }
export type CompletionResult = { ok: true; response: Response } | { ok: false; failure: MagpieFailure }

const numberField = (source: Json, key: string): number | undefined => {
  const value = source[key]
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value)) && Number(value) >= 0) return Number(value)
  return undefined
}

/** OpenAI usage from the real token_usage event; no absent counter is invented as zero. */
export function openAIUsage(data: Json): Json | undefined {
  const source = isRecord(data.usage) ? data.usage : data
  const prompt = numberField(source, 'prompt_tokens')
  const completion = numberField(source, 'completion_tokens')
  let total = numberField(source, 'total_tokens')
  const cached = numberField(source, 'cache_read_input_tokens')
  const reasoning = numberField(source, 'reasoning_tokens')
  if (total === undefined && prompt !== undefined && completion !== undefined) total = prompt + completion
  const usage: Json = {}
  if (prompt !== undefined) usage.prompt_tokens = prompt
  if (completion !== undefined) usage.completion_tokens = completion
  if (total !== undefined) usage.total_tokens = total
  if (cached !== undefined) usage.prompt_tokens_details = { cached_tokens: cached }
  if (reasoning !== undefined) usage.completion_tokens_details = { reasoning_tokens: reasoning }
  return Object.keys(usage).length ? usage : undefined
}

interface ToolState { index: number; id: string; name: string; arguments: string }
export interface ToolDelta { index: number; id: string; name?: string; arguments: string }

/** Stable output indices and ids across fragments, independent of upstream gaps. */
export class ToolCallState {
  private next = 0
  private readonly byKey = new Map<string, ToolState>()
  readonly ordered: ToolState[] = []

  private keyOf(call: Json, fc: Json): string {
    const index = call.index
    if (index !== undefined && index !== null && index !== '' && Number.isFinite(Number(index))) return `i:${Number(index) || 0}`
    if (typeof call.id === 'string' && call.id) return `id:${call.id}`
    if (typeof fc.name === 'string' && fc.name) return `name:${fc.name}`
    return this.ordered.length ? `last:${this.ordered[this.ordered.length - 1]!.index}` : 'i:0'
  }

  accept(call: Json): ToolDelta {
    const fc = isRecord(call.function_call) ? call.function_call : isRecord(call.function) ? call.function : {}
    const key = this.keyOf(call, fc)
    let state = this.byKey.get(key)
    if (!state) {
      state = {
        index: this.next++,
        id: typeof call.id === 'string' && call.id ? call.id : `call_${randomUUID().slice(0, 8)}`,
        name: '', arguments: '',
      }
      this.byKey.set(key, state)
      this.ordered.push(state)
    }
    if (typeof fc.name === 'string' && fc.name) state.name = fc.name
    let fragment = ''
    if (typeof fc.arguments === 'string') fragment = fc.arguments
    else if (fc.arguments !== undefined) fragment = JSON.stringify(fc.arguments) ?? ''
    state.arguments += fragment
    return { index: state.index, id: state.id, ...(state.name ? { name: state.name } : {}), arguments: fragment }
  }
}

export interface OutputDelta { reasoning: string; content: string; toolCalls: ToolDelta[] }
export function outputDelta(data: Json, tools: ToolCallState): OutputDelta {
  const reasoning = typeof data.reasoning_content === 'string' ? data.reasoning_content : ''
  const content = typeof data.response === 'string' ? data.response : ''
  const calls = Array.isArray(data.tool_calls) ? data.tool_calls.filter(isRecord).map(call => tools.accept(call)) : []
  return { reasoning, content, toolCalls: calls }
}

export function finishReason(hint: string | undefined, hasTools: boolean): string {
  if (hasTools) return 'tool_calls'
  if (hint === 'length' || hint === 'max_tokens' || hint === 'max-tokens') return 'length'
  if (hint === 'content_filter') return 'content_filter'
  return 'stop'
}

const hasOutput = (data: Json): boolean =>
  (typeof data.response === 'string' && data.response.length > 0)
  || (typeof data.reasoning_content === 'string' && data.reasoning_content.length > 0)
  || (Array.isArray(data.tool_calls) && data.tool_calls.length > 0)
const isErrorEvent = (event: string): boolean => event === 'error' || event === 'biz_error'

function abortError(signal: AbortSignal | undefined): Error {
  const reason = signal?.reason
  if (reason instanceof Error) return reason
  const error = new Error('The operation was aborted')
  error.name = 'AbortError'
  return error
}

async function cancelUpstream(upstream: ReadableStream<Uint8Array>): Promise<void> {
  try { await upstream.cancel() } catch { /* already closed or locked */ }
}

type Preflight =
  | { ok: true; buffered: TraeEvent[]; iterator: AsyncIterator<TraeEvent>; upstream: ReadableStream<Uint8Array> }
  | { ok: false; failure: MagpieFailure }

/** Read up to the first real output so an early error can still be a non-2xx reply. */
async function preflight(upstream: ReadableStream<Uint8Array>, signal?: AbortSignal): Promise<Preflight> {
  const iterator = traeEvents(upstream)[Symbol.asyncIterator]()
  const buffered: TraeEvent[] = []
  const failed = async (failure: MagpieFailure): Promise<Preflight> => {
    try { await iterator.return?.(undefined) } catch { /* already closed */ }
    await cancelUpstream(upstream)
    return { ok: false, failure }
  }
  if (signal?.aborted) { await failed(failureFor(504, 'Trae 请求已取消', 'TIMEOUT')); throw abortError(signal) }
  try {
    for (;;) {
      const next = await iterator.next()
      if (next.done) return await failed(failureFor(502, 'Trae 上游未返回任何输出', 'EMPTY_RESPONSE'))
      const event = next.value
      buffered.push(event)
      if (isErrorEvent(event.event)) return await failed(failureFromEvent(event.data))
      if (event.event === 'output' && hasOutput(event.data)) return { ok: true, buffered, iterator, upstream }
    }
  } catch (error) {
    try { await iterator.return?.(undefined) } catch { /* already closed */ }
    await cancelUpstream(upstream)
    if (signal?.aborted) throw abortError(signal)
    return { ok: false, failure: failureFromError(error) }
  }
}

async function* bufferedEvents(initial: readonly TraeEvent[], iterator: AsyncIterator<TraeEvent>): AsyncGenerator<TraeEvent> {
  try {
    yield* initial
    for (;;) {
      const next = await iterator.next()
      if (next.done) return
      yield next.value
    }
  } finally {
    try { await iterator.return?.(undefined) } catch { /* already closed */ }
  }
}

function encodeChunk(base: { id: string; created: number; model: string }, delta: Json, finish: string | null = null, usage?: Json): Uint8Array {
  const payload: Json = {
    id: base.id, object: 'chat.completion.chunk', created: base.created, model: base.model,
    choices: [{ index: 0, delta, finish_reason: finish }],
  }
  if (usage) payload.usage = usage
  return encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
}

async function* openAIChunks(opened: Extract<Preflight, { ok: true }>, model: string, options: CompletionOptions): AsyncGenerator<Uint8Array> {
  const base = { id: options.id ?? `chatcmpl-${randomUUID()}`, created: options.created ?? Math.floor(Date.now() / 1000), model }
  const tools = new ToolCallState()
  let usage: Json | undefined
  let hint: string | undefined
  let started = false
  let outputSeen = false
  try {
    for await (const event of bufferedEvents(opened.buffered, opened.iterator)) {
      if (isErrorEvent(event.event)) {
        // Only reachable after output: the same error before output was a non-2xx response.
        yield encoder.encode(`data: ${streamErrorChunk(failureFromEvent(event.data))}\n\n`)
        return
      }
      if (event.event === 'output') {
        const delta = outputDelta(event.data, tools)
        const meaningful = delta.reasoning.length > 0 || delta.content.length > 0 || delta.toolCalls.length > 0
        if (meaningful) {
          if (!started) { started = true; yield encodeChunk(base, { role: 'assistant', content: '' }) }
          outputSeen = true
          if (delta.reasoning) yield encodeChunk(base, { reasoning_content: delta.reasoning })
          if (delta.content) yield encodeChunk(base, { content: delta.content })
          for (const call of delta.toolCalls) {
            yield encodeChunk(base, { tool_calls: [{
              index: call.index, id: call.id, type: 'function',
              function: { ...(call.name ? { name: call.name } : {}), arguments: call.arguments },
            }] })
          }
        }
      } else if (event.event === 'token_usage') {
        usage = openAIUsage(event.data) ?? usage
      } else if (event.event === 'done') {
        if (typeof event.data.finish_reason === 'string' && event.data.finish_reason) hint = event.data.finish_reason
      }
    }
    if (!outputSeen) {
      yield encoder.encode(`data: ${streamErrorChunk(failureFor(502, 'Trae 上游未返回任何输出', 'EMPTY_RESPONSE'))}\n\n`)
      return
    }
    yield encodeChunk(base, {}, finishReason(hint, tools.ordered.length > 0), usage)
    yield encoder.encode('data: [DONE]\n\n')
  } catch (error) {
    if (options.signal?.aborted) throw abortError(options.signal)
    yield encoder.encode(`data: ${streamErrorChunk(failureFromError(error))}\n\n`)
  } finally {
    try { await opened.iterator.return?.(undefined) } catch { /* already closed */ }
    await cancelUpstream(opened.upstream)
  }
}

function abortableBytes(source: AsyncGenerator<Uint8Array>, signal?: AbortSignal): ReadableStream<Uint8Array> {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  let removeAbort = (): void => {}
  const stopListening = (): void => { removeAbort(); removeAbort = (): void => {} }
  const stream = new ReadableStream<Uint8Array>({
    start(c) { controller = c },
    async pull(c) {
      try {
        const next = await source.next()
        if (next.done) { stopListening(); c.close() }
        else c.enqueue(next.value)
      } catch (error) { stopListening(); c.error(error) }
    },
    async cancel() {
      stopListening()
      try { await source.return(undefined) } catch { /* already closed */ }
    },
  })
  if (signal) {
    const onAbort = (): void => {
      stopListening()
      try { controller.error(abortError(signal)) } catch { /* stream already closed */ }
      void source.return(undefined).catch(() => {})
    }
    signal.addEventListener('abort', onAbort, { once: true })
    removeAbort = (): void => { signal.removeEventListener('abort', onAbort) }
    if (signal.aborted) onAbort()
  }
  return stream
}

/** Streaming chat completion. Early failures are HTTP errors; later ones are SSE error chunks. */
export async function streamCompletion(upstream: ReadableStream<Uint8Array>, model: string, options: CompletionOptions = {}): Promise<CompletionResult> {
  const opened = await preflight(upstream, options.signal)
  if (!opened.ok) return opened
  const bytes = abortableBytes(openAIChunks(opened, model, options), options.signal)
  return {
    ok: true,
    response: new Response(bytes, { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache' } }),
  }
}

/** Non-streaming request: buffer the same protocol into one chat.completion JSON object. */
export async function bufferedCompletion(upstream: ReadableStream<Uint8Array>, model: string, options: CompletionOptions = {}): Promise<CompletionResult> {
  const opened = await preflight(upstream, options.signal)
  if (!opened.ok) return opened
  const tools = new ToolCallState()
  let content = ''
  let reasoning = ''
  let usage: Json | undefined
  let hint: string | undefined
  let finished = false
  try {
    for await (const event of bufferedEvents(opened.buffered, opened.iterator)) {
      if (isErrorEvent(event.event)) {
        return { ok: false, failure: failureFromEvent(event.data) }
      }
      if (event.event === 'output') {
        const delta = outputDelta(event.data, tools)
        reasoning += delta.reasoning
        content += delta.content
      } else if (event.event === 'token_usage') {
        usage = openAIUsage(event.data) ?? usage
      } else if (event.event === 'done') {
        if (typeof event.data.finish_reason === 'string' && event.data.finish_reason) hint = event.data.finish_reason
      }
    }
    finished = true
    const message: Json = { role: 'assistant', content: tools.ordered.length > 0 && !content ? null : content }
    if (reasoning) message.reasoning_content = reasoning
    if (tools.ordered.length > 0) {
      message.tool_calls = tools.ordered.map(tool => ({
        id: tool.id, type: 'function', function: { name: tool.name, arguments: tool.arguments || '{}' },
      }))
    }
    const completion: Json = {
      id: options.id ?? `chatcmpl-${randomUUID()}`, object: 'chat.completion',
      created: options.created ?? Math.floor(Date.now() / 1000), model,
      choices: [{ index: 0, message, finish_reason: finishReason(hint, tools.ordered.length > 0) }],
    }
    if (usage) completion.usage = usage
    return {
      ok: true,
      response: new Response(JSON.stringify(completion), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } }),
    }
  } catch (error) {
    if (options.signal?.aborted) throw abortError(options.signal)
    return { ok: false, failure: failureFromError(error) }
  } finally {
    try { await opened.iterator.return?.(undefined) } catch { /* already closed */ }
    if (!finished) await cancelUpstream(opened.upstream)
  }
}
