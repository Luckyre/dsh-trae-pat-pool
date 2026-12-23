/** Host-neutral Trae request protocol: identity headers, effort, body, sessions. */
import { createHash, randomUUID } from 'node:crypto'
import type { TraeEffort, TraeRoute } from './catalog.ts'

export const TRAE_HOST = 'https://api.enterprise.trae.cn'
export const TRAE_CHAT_PATH = '/api/ide/v2/llm_raw_chat'

export interface TraeIdentity {
  appId: string
  ideFunction: string
  ideVersion: string
  ideVersionCode: string
  clientVersion: string
  originator: string
  userAgent: string
}

export const DEFAULT_TRAE_IDENTITY: Readonly<TraeIdentity> = Object.freeze({
  appId: '7b3f9dc2-8a4e-5c6d-2f1b-9e4a3c5b7df0',
  ideFunction: 'chat',
  ideVersion: '99.99.99',
  ideVersionCode: '20260908',
  clientVersion: '0.206.1-tob',
  originator: 'codex_exec',
  userAgent: 'codex_exec/0.206.1-tob (dsh-trae-pat-pool) unknown (codex_exec; 0.206.1-tob)',
})

export function createTraeIdentity(overrides: Partial<TraeIdentity> = {}): TraeIdentity {
  return { ...DEFAULT_TRAE_IDENTITY, ...overrides }
}

/** Identity headers sent to every Trae endpoint. Never log the result. */
export function traeHeaders(id: TraeIdentity, token: string, accept: string): Record<string, string> {
  return {
    'content-type': 'application/json',
    accept,
    originator: id.originator,
    'user-agent': id.userAgent,
    'x-request-id': randomUUID(),
    authorization: `Cloud-IDE-JWT ${token}`,
    'x-app-id': id.appId,
    'x-ide-function': id.ideFunction,
    'x-ide-version': id.ideVersion,
    'x-ide-version-code': id.ideVersionCode,
    version: id.clientVersion,
  }
}

const EFFORT_LADDER: readonly (readonly TraeEffort[])[] = [
  ['light', 'low'], ['medium'], ['high'], ['extra_high', 'xhigh'], ['max'],
]
const EFFORT_RUNGS: Record<string, number> = {
  none: 0, minimal: 0, light: 0, low: 0,
  medium: 1, high: 2, extra_high: 3, xhigh: 3, max: 4, ultra: 4,
}

/** Requested level mapped onto a rung this route offers; unsupported levels are ignored. */
export function effortFor(route: Pick<TraeRoute, 'efforts'>, requested: string | undefined): TraeEffort | undefined {
  if (!requested || route.efforts.length === 0) return undefined
  const lower = requested.toLowerCase()
  if (route.efforts.includes(lower as TraeEffort)) return lower as TraeEffort
  const rung = EFFORT_RUNGS[lower]
  if (rung === undefined) return undefined
  return EFFORT_LADDER[rung]!.find(name => route.efforts.includes(name))
}

/** One llm_raw_chat request: already-normalized Trae messages/tools. */
export function requestBody(route: TraeRoute, effort: TraeEffort | undefined, session: string, messages: unknown[], tools: unknown[], toolChoice?: unknown): Record<string, unknown> {
  const body: Record<string, unknown> = {
    function: route.wireFunction ?? 'chat',
    config_name: route.configName,
    model_name: route.key,
    user_input: '',
    messages,
    session_id: session,
    conversation_id: session,
    metadata: { agent_type: 'chat', use_prompt_cache_pool: true },
    tools,
    ...(toolChoice === undefined ? {} : { tool_choice: toolChoice }),
    mode_type: 0,
    access_type: 4,
  }
  if (route.maxMarker) {
    body.model_auto_selection = { strategy: 'max' }
    body.context_window_size = route.contextWindow
  }
  if (effort) {
    body.custom_model = {
      config_name: route.configName, model_name: route.key, is_preset: true, use_remote_service: true, reasoning_effort: effort,
    }
    body.reasoning_effort_level = effort
  }
  return body
}

const SESSION_NAMESPACE = '1b9a4f0e-6c2d-5e73-9a41-0d8b3f7c2a56'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Deterministic UUID for a non-UUID harness id; a missing id is always temporary. */
export function sessionUuid(sessionId: string | undefined): string {
  if (!sessionId) return randomUUID()
  if (UUID_RE.test(sessionId)) return sessionId.toLowerCase()
  const hex = createHash('sha1').update(SESSION_NAMESPACE).update(sessionId).digest('hex').slice(0, 32).split('')
  hex[12] = '5'
  hex[16] = ((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16)
  const h = hex.join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** DSH conversation id: one harness session on one model variant at one thinking level. */
export function conversationUuid(sessionId: string | undefined, modelKey: string, effort: string | undefined): string {
  if (!sessionId) return randomUUID()
  return sessionUuid(`${sessionId}\u0000${modelKey}\u0000${effort ?? ''}`)
}

/**
 * Magpie conversation id. The host label, account fingerprint, session, actual
 * route key and effective effort are all bound. Missing/blank session ids are
 * never guessed from messages: each turn gets a temporary id.
 */
export function magpieConversationUuid(input: {
  accountFingerprint: string
  sessionId: string | undefined
  routeKey: string
  effort: string | undefined
}): string {
  const session = input.sessionId?.trim()
  if (!session) return randomUUID()
  return sessionUuid(`dsh-trae-pat-pool/magpie\u0000${input.accountFingerprint}\u0000${session}\u0000${input.routeKey}\u0000${input.effort ?? ''}`)
}
