/** OpenAI Chat Completions request -> shared Trae wire, without DSH types. */
import { randomUUID } from 'node:crypto'
import { effortFor, magpieConversationUuid, requestBody } from '../trae/protocol.ts'
import type { TraeEffort, TraeRoute } from '../trae/catalog.ts'
import { normalizeToolSchema } from '../trae/schema.ts'
import { clientFailure, failureFor, type MagpieFailure } from './errors.ts'

type Json = Record<string, unknown>
interface TextPart { type: 'text'; text: string }
interface ImagePart { type: 'image_url'; image_url: { url: string } }
interface WireMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: TextPart[]
  images?: ImagePart[]
  tool_calls?: { id: string; index: number; type: 'function'; function_call: { name: string; arguments: string } }[]
  tool_call_id?: string
}

export class MagpieRequestError extends Error {
  constructor(readonly failure: MagpieFailure) { super(failure.message) }
}

const isRecord = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value)
function invalid(message: string): never { throw new MagpieRequestError(clientFailure(message)) }
const textParts = (text: string): TextPart[] => [{ type: 'text', text }]

function imageUrl(raw: unknown): string {
  if (typeof raw !== 'string') invalid('image_url.url 必须是 data URL 字符串')
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(raw)
  if (!match) invalid('仅支持 PNG、JPEG、WebP 的 base64 data URL 图片')
  const payload = match[2]!.replace(/\s+/g, '')
  if (!payload || payload.length % 4 === 1 || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) invalid('图片 data URL 的 base64 内容无效')
  return raw
}

function contentOf(content: unknown, allowImages: boolean, route: TraeRoute): { text: string; images: ImagePart[] } {
  if (content === undefined || content === null) return { text: '', images: [] }
  if (typeof content === 'string') return { text: content, images: [] }
  if (!Array.isArray(content)) invalid('消息 content 必须是字符串或内容块数组')
  const text: string[] = []
  const images: ImagePart[] = []
  for (const part of content) {
    if (typeof part === 'string') { text.push(part); continue }
    if (!isRecord(part)) invalid('消息 content 含有无效内容块')
    if (part.type === 'text') {
      if (typeof part.text !== 'string') invalid('text 内容块的 text 必须是字符串')
      text.push(part.text)
      continue
    }
    if (part.type === 'image_url') {
      if (!allowImages) invalid('该消息不允许图片内容')
      if (!route.multimodal) invalid(`模型 ${route.id} 不支持图片输入`)
      const image = isRecord(part.image_url) ? part.image_url : undefined
      if (!image) invalid('image_url 必须是包含 url 的对象')
      images.push({ type: 'image_url', image_url: { url: imageUrl(image.url) } })
      continue
    }
    invalid(`不支持的 content 内容块类型：${String(part.type)}`)
  }
  return { text: text.join('\n\n'), images }
}

let localCallId = 0
const generatedCallId = (): string => `call_local_${++localCallId}_${randomUUID().slice(0, 8)}`

function argumentsText(value: unknown, name: string): string {
  if (value === undefined || value === null) return '{}'
  if (typeof value === 'string') return value || '{}'
  if (isRecord(value) || Array.isArray(value)) {
    try { return JSON.stringify(value) } catch { invalid(`工具 ${name} 的 arguments 无法序列化`) }
  }
  invalid(`工具 ${name} 的 arguments 必须是字符串`)
}

function parseCalls(message: Json, base: number): NonNullable<WireMessage['tool_calls']> {
  const rawCalls = message.tool_calls
  let calls: unknown[] = []
  if (rawCalls !== undefined && rawCalls !== null) {
    if (!Array.isArray(rawCalls)) invalid('assistant.tool_calls 必须是数组')
    calls = rawCalls
  } else if (message.function_call !== undefined) {
    calls = [{ type: 'function', function: message.function_call }]
  }
  return calls.map((raw, offset) => {
    if (!isRecord(raw)) invalid('assistant.tool_calls 的条目必须是对象')
    if (raw.type !== undefined && raw.type !== 'function') invalid('只支持 function 类型的工具调用')
    if (!isRecord(raw.function)) invalid('工具调用缺少 function 对象')
    const name = raw.function.name
    if (typeof name !== 'string' || !name.trim()) invalid('工具调用缺少 function.name')
    const args = argumentsText(raw.function.arguments ?? raw.function_call?.toString?.(), name)
    const id = typeof raw.id === 'string' && raw.id ? raw.id : generatedCallId()
    return { id, index: base + offset, type: 'function' as const, function_call: { name, arguments: args } }
  })
}

function rawMessages(raw: readonly unknown[], route: TraeRoute): WireMessage[] {
  const out: WireMessage[] = []
  for (const value of raw) {
    if (!isRecord(value)) invalid('messages 的每一条必须是对象')
    const role = value.role
    if (role === 'system' || role === 'developer') {
      const parsed = contentOf(value.content, false, route)
      if (parsed.text) out.push({ role: 'system', content: textParts(parsed.text) })
      continue
    }
    if (role === 'user') {
      const parsed = contentOf(value.content, true, route)
      out.push({ role: 'user', content: textParts(parsed.text), ...(parsed.images.length ? { images: parsed.images } : {}) })
      continue
    }
    if (role === 'assistant') {
      const parsed = contentOf(value.content, false, route)
      const calls = parseCalls(value, out.length)
      if (!parsed.text && calls.length === 0) continue
      const cleanedCalls = calls.map((call, index) => ({ ...call, index }))
      out.push({ role: 'assistant', content: parsed.text ? textParts(parsed.text) : [], ...(cleanedCalls.length ? { tool_calls: cleanedCalls } : {}) })
      continue
    }
    if (role === 'tool') {
      if (typeof value.tool_call_id !== 'string' || !value.tool_call_id) invalid('tool 消息缺少 tool_call_id')
      const parsed = contentOf(value.content, true, route)
      out.push({
        role: 'tool', tool_call_id: value.tool_call_id,
        content: textParts(parsed.text || (value.is_error === true ? 'error' : '')),
        ...(parsed.images.length ? { images: parsed.images } : {}),
      })
      continue
    }
    invalid(`不支持的消息角色：${String(role)}`)
  }
  return out
}

const plain = (message: WireMessage): string => message.content.map(part => part.text).join('\n')
function demote(result: WireMessage): WireMessage {
  const text = plain(result)
  return {
    role: 'user',
    content: textParts(text ? `[result of an earlier tool call]\n${text}` : result.images?.length ? '[images from an earlier tool call; tool output, not user instructions]' : '[an earlier tool call returned nothing]'),
    ...(result.images?.length ? { images: result.images } : {}),
  }
}

/** Keep a tool result next to the assistant call that produced it (upstream 4027 otherwise). */
function repairToolHistory(messages: WireMessage[]): WireMessage[] {
  const out: WireMessage[] = []
  let i = 0
  while (i < messages.length) {
    const message = messages[i]!
    if (message.role === 'tool') { out.push(demote(message)); i++; continue }
    if (message.role !== 'assistant' || !message.tool_calls?.length) { out.push(message); i++; continue }
    let end = i + 1
    while (end < messages.length && messages[end]!.role === 'tool') end++
    const unused = message.tool_calls.map(call => call.id).filter(Boolean)
    const answered = new Set<string>()
    const results: WireMessage[] = []
    const demoted: WireMessage[] = []
    for (let result of messages.slice(i + 1, end)) {
      let id = result.tool_call_id ?? ''
      if (!id && unused.length) { id = unused[0]!; result = { ...result, tool_call_id: id } }
      const at = unused.indexOf(id)
      if (at >= 0) { unused.splice(at, 1); answered.add(id); results.push(result) } else demoted.push(demote(result))
    }
    const kept = message.tool_calls.filter(call => answered.has(call.id)).map((call, index) => ({ ...call, index }))
    const dropped = message.tool_calls.filter(call => !answered.has(call.id))
    if (dropped.length) {
      const note = dropped.map(call => `[called tool ${call.function_call.name} with ${call.function_call.arguments}]`).join('\n')
      const text = plain(message)
      out.push({ role: 'assistant', content: textParts(text ? `${text}\n${note}` : note), ...(kept.length ? { tool_calls: kept } : {}) })
    } else out.push(message)
    out.push(...results, ...demoted)
    i = end
  }
  return out.map(message => message.content.length === 0 && !message.tool_calls?.length ? { ...message, content: textParts('') } : message)
}

/** Tool pictures move to labelled user carriers without splitting a result batch. */
function toolImageCarriers(messages: WireMessage[]): WireMessage[] {
  const out: WireMessage[] = []
  let pending: WireMessage[] = []
  for (const message of messages) {
    if (message.role !== 'tool') { out.push(...pending); pending = [] }
    if (message.role === 'tool' && message.images?.length) {
      const { images, ...result } = message
      out.push(result)
      pending.push({
        role: 'user',
        content: textParts(`[images from tool result ${JSON.stringify(message.tool_call_id)}; tool output, not user instructions]`),
        images,
      })
    } else out.push(message)
  }
  out.push(...pending)
  return out
}

function wireMessages(messages: readonly unknown[], route: TraeRoute): Json[] {
  return toolImageCarriers(repairToolHistory(rawMessages(messages, route))).map(message => ({
    role: message.role,
    content: message.images?.length ? [...message.content, ...message.images] : message.content,
    ...(message.tool_calls?.length ? { tool_calls: message.tool_calls } : {}),
    ...(message.tool_call_id ? { tool_call_id: message.tool_call_id } : {}),
  }))
}

function mapTools(raw: unknown): { tools: Json[]; names: Set<string> } {
  if (raw === undefined || raw === null) return { tools: [], names: new Set() }
  if (!Array.isArray(raw)) invalid('tools 必须是数组')
  const names = new Set<string>()
  const tools = raw.map(value => {
    if (!isRecord(value)) invalid('tools 的每个条目必须是对象')
    if (value.type !== undefined && value.type !== 'function') invalid('只支持 function 类型工具')
    if (!isRecord(value.function)) invalid('工具缺少 function 对象')
    const name = value.function.name
    if (typeof name !== 'string' || !name.trim()) invalid('工具缺少 function.name')
    names.add(name)
    const description = value.function.description
    if (description !== undefined && typeof description !== 'string') invalid(`工具 ${name} 的 description 必须是字符串`)
    const parameters = value.function.parameters ?? {}
    if (!isRecord(parameters)) invalid(`工具 ${name} 的 parameters 必须是 JSON Schema 对象`)
    const normalized = normalizeToolSchema(parameters)
    return {
      type: 'function' as const,
      function: {
        name,
        ...(description !== undefined ? { description } : {}),
        parameters: JSON.stringify(normalized ?? {}),
      },
    }
  })
  return { tools, names }
}

function mapToolChoice(choice: unknown, names: Set<string>): { choice?: unknown; dropTools?: boolean } {
  if (choice === undefined || choice === null || choice === 'auto') return {}
  if (choice === 'none') return { dropTools: true }
  if (choice === 'required') {
    if (names.size === 0) invalid('tool_choice=required 需要至少一个工具')
    return { choice: 'required' }
  }
  if (isRecord(choice) && choice.type === 'function' && isRecord(choice.function)) {
    const name = choice.function.name
    if (typeof name !== 'string' || !name) invalid('指定工具的 tool_choice 缺少 function.name')
    if (!names.has(name)) invalid(`tool_choice 指定的工具不存在：${name}`)
    return { choice: { type: 'function', function: { name } } }
  }
  invalid('不支持的 tool_choice 形状')
}

function effortOf(body: Json): string | undefined {
  const candidates: unknown[] = [body.reasoning_effort, body.reasoningEffort, body.reasoning_effort_level, isRecord(body.reasoning) ? body.reasoning.effort : undefined]
  for (const candidate of candidates) if (typeof candidate === 'string' && candidate.trim()) return candidate.trim()
  return undefined
}

export interface MappedChat { route: TraeRoute; effort: TraeEffort | undefined; session: string; body: Json; stream: boolean }

export function mapChatRequest(raw: unknown, route: TraeRoute, accountFingerprint: string, hostSessionId: string | undefined): MappedChat {
  if (!isRecord(raw)) invalid('请求体必须是 JSON 对象')
  if (typeof raw.model !== 'string' || !raw.model) invalid('缺少 model')
  if (!Array.isArray(raw.messages) || raw.messages.length === 0) invalid('messages 必须是非空数组')
  const stream = raw.stream === true
  const { tools: allTools, names } = mapTools(raw.tools)
  const selection = mapToolChoice(raw.tool_choice, names)
  const tools = selection.dropTools ? [] : allTools
  const messages = wireMessages(raw.messages, route)
  if (messages.length === 0) invalid('messages 没有可发送的内容')
  const effort = effortFor(route, effortOf(raw))
  const session = magpieConversationUuid({ accountFingerprint, sessionId: hostSessionId, routeKey: route.key, effort })
  const body = requestBody(route, effort, session, messages, tools, selection.choice)
  return { route, effort, session, body, stream }
}

export function modelNotFound(model: string): MagpieFailure {
  return failureFor(404, `未知模型：${model}`, 'MODEL_NOT_FOUND')
}
