/**
 * Host-neutral Trae errors. No @deepseek-ai runtime imports belong here.
 * The DSH adapter maps TraeError to LlmError at its boundary.
 */
export const CONTEXT_WINDOW_EXCEEDED_CODE = 'CONTEXT_WINDOW_EXCEEDED'
export const QUOTA_EXCEEDED_CODE = 'QUOTA'

export interface TraeErrorOptions { status?: number; cause?: unknown }

export class TraeError extends Error {
  readonly code: string
  readonly status?: number
  constructor(message: string, code: string, options: TraeErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'TraeError'
    this.code = code
    if (options.status !== undefined) this.status = options.status
  }
}

// Same provider-neutral vocabulary as dsh-llm, kept local so this core can run
// under Magpie without resolving any DSH package.
export function isContextWindowExceededError(detail: string): boolean {
  return /(?:^|[^a-z0-9])context[\s_-](?:length|window)[\s_-](?:exceed(?:ed|s)?|overflow(?:ed)?|limit[\s_-]exceeded)(?:$|[^a-z0-9])/i.test(detail)
    || /\b(?:maximum|max)(?:\s+(?:allowed|supported))?\s+context\s+(?:length|window)\b/i.test(detail)
    || /\b(?:request|prompt|input|messages?)\s+(?:is\s+|are\s+)?too\s+(?:large|long)\s+for\s+(?:(?:this|the)\s+)?(?:model(?:'s)?\s+)?context(?:\s+window)?\b/i.test(detail)
    || /\b(?:input|prompt|request)\s+(?:is\s+)?too\s+(?:long|large)\s+for\s+(?:this|the)\s+model\b/i.test(detail)
    || /\b(?:input|prompt|request|messages?)\b.{0,40}\b(?:exceed(?:s|ed)?|overflows?|is\s+larger\s+than)\b.{0,40}\b(?:the\s+)?(?:model(?:'s)?\s+)?context(?:\s+(?:length|window))?\b/i.test(detail)
}

export function isQuotaExceededError(detail: string): boolean {
  return /\binsufficient[\s_-]+(?:quota|balance|credits?)\b/i.test(detail)
    || /\b(?:quota|usage[\s_-]+limit)[\s_-]+(?:exceeded|exhausted|reached)\b/i.test(detail)
    || /\bexceed(?:ed|s)?[\s_-]+(?:(?:your|the)[\s_-]+)?(?:current[\s_-]+)?quota\b/i.test(detail)
    || /\b(?:balance|credits?)[\s_-]+(?:exhausted|depleted)\b/i.test(detail)
    || /\bout[\s_-]+of[\s_-]+(?:credits?|budget)\b/i.test(detail)
}

const RATE_LIMIT = ['rate limit', 'rate-limit', 'rate limited', 'too many requests']
const OVERLOADED = ['unavailable', 'all models failed', 'try again']
const TIMED_OUT = ['timeout', 'timed out', 'deadline exceeded']
const PROVIDER_STATUS = /status[ _]?code[:=]\s*(\d{3})/

/** Stable code for a non-2xx Trae endpoint response. */
export function httpCode(status: number, detail: string): string {
  if (status === 401 || status === 403) return 'AUTH'
  const reason = `${status} ${detail}`
  if (isContextWindowExceededError(reason)) return CONTEXT_WINDOW_EXCEEDED_CODE
  if (isQuotaExceededError(reason)) return QUOTA_EXCEEDED_CODE
  if (status === 429) return 'RATE_LIMIT'
  if (status === 408 || status === 504) return 'TIMEOUT'
  if (status >= 500) return 'SERVER'
  return 'PROVIDER_HTTP_ERROR'
}

/** The most useful sanitized line out of an upstream error blob (400 chars). */
export function upstreamMessage(data: Record<string, unknown>): string {
  let detail = ''
  for (const key of ['message', 'error']) {
    const v = data[key]
    if (typeof v === 'string' && v.trim()) { detail = v.trim(); break }
  }
  if (!detail) detail = JSON.stringify(data)
  const chain = data.model_call_chain
  if (Array.isArray(chain)) {
    const first = chain.find(l => l && typeof l === 'object' && (l as Record<string, unknown>).error) as Record<string, unknown> | undefined
    if (first) detail = `${detail}: ${String(first.error).trim()}`
  }
  if (Number(data.code) === 4023) detail += '（上游不认识这个模型名：该模型多半已经下线，或者插件的模型目录和 x-ide-version-code 不同代）'
  return detail.replace(/\n/g, ' ').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 400)
}

/** Map an upstream in-band error to a stable code plus whether retry may help. */
export function classify(data: Record<string, unknown>): { code: string; retryable: boolean } {
  const detail = upstreamMessage(data)
  const reason = detail.toLowerCase()
  const code = Number(data.code) || 0
  const joined = `${code || ''} ${String(data.type ?? '')} ${detail}`
  if (isContextWindowExceededError(joined)) return { code: CONTEXT_WINDOW_EXCEEDED_CODE, retryable: false }
  if (isQuotaExceededError(joined)) return { code: QUOTA_EXCEEDED_CODE, retryable: false }
  const m = PROVIDER_STATUS.exec(reason)
  const status = m ? Number(m[1]) : undefined
  if (status !== undefined && status >= 400 && status <= 599) {
    if (status === 429) return { code: 'RATE_LIMIT', retryable: true }
    if (status === 408 || status === 504) return { code: 'TIMEOUT', retryable: true }
    if (status < 500) return { code: 'INVALID_REQUEST', retryable: false }
    return { code: 'SERVER', retryable: true }
  }
  if (RATE_LIMIT.some(x => reason.includes(x))) return { code: 'RATE_LIMIT', retryable: true }
  if (TIMED_OUT.some(x => reason.includes(x))) return { code: 'TIMEOUT', retryable: true }
  if (code === 3003 || OVERLOADED.some(x => reason.includes(x))) return { code: 'SERVER', retryable: true }
  if (code === 4023) return { code: 'MODEL_NOT_FOUND', retryable: false }
  if (code === 4001) return { code: 'INVALID_REQUEST', retryable: false }
  return { code: 'PROVIDER_ERROR', retryable: false }
}
