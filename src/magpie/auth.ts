/** One isolated Magpie account: PAT -> JWT, catalog, and raw-chat transport. */
import { TraeAuth, CLI_CLIENT_ID } from '../trae/auth.ts'
import { CATALOG_PATH, TraeCatalog } from '../trae/catalog-source.ts'
import { TraeError } from '../trae/errors.ts'
import { TRAE_HOST, TRAE_CHAT_PATH, createTraeIdentity, traeHeaders, type TraeIdentity } from '../trae/protocol.ts'
import { failureFor, failureFromError, failureFromUpstream, errorResponse, clientFailure, type MagpieFailure } from './errors.ts'
import { MagpieRequestError, mapChatRequest, modelNotFound } from './request.ts'
import { streamCompletion, bufferedCompletion } from './stream.ts'

export const INTERNAL_SESSION_HEADER = 'x-trae-magpie-session'
export type GetAuth = () => unknown | Promise<unknown>
export interface MagpieAccountOptions {
  /** Loader credential reader, owned by this account closure only. */
  getAuth: GetAuth
  /** Injected transport for account-scoped hosts and tests. */
  fetchImpl?: typeof fetch
  /** Internal override; production always uses the shared Trae host. */
  host?: string
}

const MISSING_CREDENTIAL_MESSAGE = 'Trae：尚未配置企业版个人访问令牌（PAT）。请在 Magpie 的 Trae Enterprise (PAT) 登录中填写。'

export function credentialSecret(credential: unknown): string {
  const record = credential && typeof credential === 'object' ? credential as Record<string, unknown> : undefined
  if (!record || record.type !== 'api' || typeof record.key !== 'string' || !record.key.trim()) {
    throw new TraeError(MISSING_CREDENTIAL_MESSAGE, 'MISSING_CREDENTIAL')
  }
  return record.key.trim()
}

function abortError(signal: AbortSignal | undefined): Error {
  const reason = signal?.reason
  if (reason instanceof Error) return reason
  const error = new Error('The operation was aborted')
  error.name = 'AbortError'
  return error
}

async function discard(response: Response): Promise<void> {
  try { await response.body?.cancel() } catch { /* already closed */ }
}

function requestHeader(headers: HeadersInit | undefined, name: string): string | undefined {
  try {
    const value = new Headers(headers).get(name)
    return value ?? undefined
  } catch {
    return undefined
  }
}

function requestJson(body: BodyInit | null | undefined): unknown {
  let text: string
  if (typeof body === 'string') text = body
  else if (body instanceof Uint8Array) text = new TextDecoder('utf-8').decode(body)
  else if (body instanceof ArrayBuffer) text = new TextDecoder('utf-8').decode(body)
  else throw new MagpieRequestError(clientFailure('请求体必须是 JSON 对象'))
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new MagpieRequestError(clientFailure('请求体不是有效的 JSON'))
  }
}

type Json = Record<string, unknown>

/**
 * No account lookup or shared mutable client lives here. A Magpie loader owns
 * one instance; JWT cache, catalog cooldown, and refresh coordination are all
 * fields of that instance.
 */
export class MagpieAccount {
  readonly identity: TraeIdentity
  readonly auth: TraeAuth
  readonly catalog: TraeCatalog
  private readonly host: string
  private readonly fetchImpl?: typeof fetch

  constructor(options: MagpieAccountOptions) {
    this.host = options.host ?? TRAE_HOST
    this.fetchImpl = options.fetchImpl
    this.identity = createTraeIdentity()
    this.auth = new TraeAuth({
      host: this.host,
      clientId: CLI_CLIENT_ID,
      userAgent: this.identity.userAgent,
      readSecret: async () => credentialSecret(await options.getAuth()),
      ...(this.fetchImpl ? { fetchImpl: this.fetchImpl } : {}),
    })
    this.catalog = new TraeCatalog({
      mode: 'auto',
      cacheFile: '',
      functions: ['chat'],
      fetchUpstream: (signal, body) => this.fetchCatalog(signal, body),
    })
  }

  private transport(): typeof fetch {
    return this.fetchImpl ?? globalThis.fetch
  }

  /** One catalog POST for this account, refreshing its JWT at most once. */
  private async fetchCatalog(signal: AbortSignal, payload: Json): Promise<unknown> {
    let session = await this.auth.get()
    for (let attempt = 0; ; attempt++) {
      if (signal.aborted) throw abortError(signal)
      let response: Response
      try {
        response = await this.transport()(`${this.host}${CATALOG_PATH}`, {
          method: 'POST',
          headers: traeHeaders(this.identity, session.token, 'application/json'),
          body: JSON.stringify(payload),
          signal,
        })
      } catch (error) {
        if (signal.aborted) throw abortError(signal)
        throw new TraeError('Trae：无法连接模型目录服务', 'TRANSPORT', { cause: error })
      }
      if ((response.status === 401 || response.status === 403) && attempt === 0) {
        await discard(response)
        session = await this.auth.get(true)
        continue
      }
      if (!response.ok) {
        await discard(response)
        throw new TraeError(`Trae 模型目录返回 HTTP ${response.status}`, 'PROVIDER_HTTP_ERROR', { status: response.status })
      }
      try {
        return await response.json() as unknown
      } catch (error) {
        if (signal.aborted) throw abortError(signal)
        throw new TraeError('Trae 模型目录返回的不是有效 JSON', 'PROVIDER_HTTP_ERROR', { status: response.status, cause: error })
      }
    }
  }

  /** Custom OpenAI-compatible fetch. Incoming SDK headers (including the PAT) are never forwarded. */
  readonly fetch = async (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const signal = init?.signal ?? undefined
    try {
      return await this.respond(init, signal)
    } catch (error) {
      if (signal?.aborted) throw abortError(signal)
      if (error instanceof MagpieRequestError) return errorResponse(error.failure)
      return errorResponse(failureFromError(error))
    }
  }

  private async respond(init: RequestInit | undefined, signal: AbortSignal | undefined): Promise<Response> {
    if (signal?.aborted) throw abortError(signal)
    const raw = requestJson(init?.body)
    const hostSessionId = requestHeader(init?.headers, INTERNAL_SESSION_HEADER)?.trim() || undefined
    const session = await this.auth.get()
    const fingerprint = session.credentialFingerprint
    if (!fingerprint) throw new TraeError('Trae：无法为当前登录派生账号标识', 'MISSING_CREDENTIAL')
    const snapshot = await this.catalog.ready(signal)
    if (signal?.aborted) throw abortError(signal)
    // The catalog may have refreshed the JWT after a 401/403. Use the current
    // credential for both the session fingerprint and the chat request.
    const current = await this.auth.get()
    const currentFingerprint = current.credentialFingerprint
    if (!currentFingerprint) throw new TraeError('Trae：无法为当前登录派生账号标识', 'MISSING_CREDENTIAL')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || typeof (raw as Json).model !== 'string' || !(raw as Json).model) {
      throw new MagpieRequestError(clientFailure('缺少 model'))
    }
    const model = (raw as Json).model as string
    const route = snapshot.find(model)
    if (!route) throw new MagpieRequestError(modelNotFound(model))
    const mapped = mapChatRequest(raw, route, currentFingerprint, hostSessionId)
    const payload = JSON.stringify(mapped.body)
    let jwt = current.token
    let refreshed = false
    for (;;) {
      if (signal?.aborted) throw abortError(signal)
      let response: Response
      try {
        response = await this.transport()(`${this.host}${TRAE_CHAT_PATH}`, {
          method: 'POST',
          headers: traeHeaders(this.identity, jwt, mapped.stream ? 'text/event-stream' : 'application/json'),
          body: payload,
          ...(signal ? { signal } : {}),
        })
      } catch (error) {
        if (signal?.aborted) throw abortError(signal)
        return errorResponse(failureFromError(error))
      }
      if ((response.status === 401 || response.status === 403) && !refreshed) {
        await discard(response)
        refreshed = true
        if (signal?.aborted) throw abortError(signal)
        jwt = (await this.auth.get(true)).token
        continue
      }
      if (!response.ok) {
        let text = ''
        try { text = await response.text() } catch { /* status still maps */ }
        if (signal?.aborted) throw abortError(signal)
        return errorResponse(failureFromUpstream(response.status, text))
      }
      if (!response.body) {
        return errorResponse(failureFor(502, 'Trae 上游未返回响应体', 'EMPTY_RESPONSE'))
      }
      const options = signal ? { signal } : {}
      const completion = mapped.stream
        ? await streamCompletion(response.body, route.id, options)
        : await bufferedCompletion(response.body, route.id, options)
      return completion.ok ? completion.response : errorResponse(completion.failure)
    }
  }
}

/** Build a one-account runtime from any credential source (loader or models hook). */
export function createMagpieAccount(options: MagpieAccountOptions): MagpieAccount {
  return new MagpieAccount(options)
}
