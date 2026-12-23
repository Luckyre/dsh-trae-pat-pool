/** OpenAI-shaped errors and status mapping for the Magpie entry. */
import { TraeError, classify, upstreamMessage } from '../trae/errors.ts'

export interface MagpieFailure { status: number; message: string; type: string; code: string }

function typeFor(code: string): string {
  if (code === 'AUTH' || code === 'MISSING_CREDENTIAL') return 'authentication_error'
  if (code === 'INVALID_REQUEST' || code === 'CONTEXT_WINDOW_EXCEEDED') return 'invalid_request_error'
  if (code === 'MODEL_NOT_FOUND') return 'not_found_error'
  if (code === 'QUOTA' || code === 'RATE_LIMIT') return 'rate_limit_error'
  return 'api_error'
}

export function statusFor(code: string, httpStatus?: number): number {
  if (code === 'MISSING_CREDENTIAL') return httpStatus === 403 ? 403 : 401
  if (code === 'AUTH') return httpStatus === 403 ? 403 : 401
  if (code === 'QUOTA' || code === 'RATE_LIMIT') return 429
  if (code === 'MODEL_NOT_FOUND') return 404
  if (code === 'INVALID_REQUEST' || code === 'CONTEXT_WINDOW_EXCEEDED') return 400
  if (code === 'TIMEOUT') return 504
  if (httpStatus === 400 || httpStatus === 403 || httpStatus === 404 || httpStatus === 422) return httpStatus
  return 502
}

export function failureFor(status: number, message: string, code: string): MagpieFailure {
  return { status, message, type: typeFor(code), code }
}

/** Map a thrown Trae/network error without copying arbitrary objects or credentials. */
export function failureFromError(error: unknown): MagpieFailure {
  if (error instanceof TraeError) {
    return failureFor(statusFor(error.code, error.status), error.message, error.code)
  }
  const name = (error as { name?: unknown } | null)?.name
  if (name === 'AbortError' || name === 'TimeoutError') {
    return failureFor(504, 'Trae 请求超时或已取消', 'TIMEOUT')
  }
  return failureFor(502, 'Trae 上游连接失败', 'TRANSPORT')
}

/** Classify a non-2xx Trae reply. Response bodies are used only for safe text. */
export function failureFromUpstream(status: number, rawBody: string): MagpieFailure {
  let data: Record<string, unknown> | undefined
  try {
    const parsed: unknown = JSON.parse(rawBody)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) data = parsed as Record<string, unknown>
  } catch { /* non-JSON upstream error pages are not echoed */ }
  if (!data) {
    const code = status === 401 || status === 403 ? 'AUTH' : status === 404 ? 'MODEL_NOT_FOUND' : status === 429 ? 'RATE_LIMIT' : status >= 500 ? 'SERVER' : 'INVALID_REQUEST'
    return failureFor(statusFor(code, status), `Trae 上游返回 HTTP ${status}`, code)
  }
  const verdict = classify(data)
  let code = verdict.code === 'PROVIDER_ERROR' && status === 404 ? 'MODEL_NOT_FOUND' : verdict.code
  // A gateway status is still authoritative when its JSON body uses none of
  // the upstream business codes known to classify().
  if (code === 'PROVIDER_ERROR') {
    if (status === 401 || status === 403) code = 'AUTH'
    else if (status === 429) code = 'RATE_LIMIT'
    else if (status === 408 || status === 504) code = 'TIMEOUT'
    else if (status >= 500) code = 'SERVER'
    else if (status >= 400 && status < 500) code = 'INVALID_REQUEST'
  }
  const message = upstreamMessage(data) || `Trae 上游返回 HTTP ${status}`
  return failureFor(statusFor(code, status), message, code)
}

/** A structured upstream event error (HTTP 200 body carrying an error event). */
export function failureFromEvent(data: Record<string, unknown>): MagpieFailure {
  const verdict = classify(data)
  return failureFor(statusFor(verdict.code), upstreamMessage(data) || 'Trae 上游流式返回错误', verdict.code)
}

export function errorResponse(failure: MagpieFailure): Response {
  return new Response(JSON.stringify({ error: { message: failure.message, type: failure.type, param: null, code: failure.code } }), {
    status: failure.status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

export function clientFailure(message: string, code = 'INVALID_REQUEST'): MagpieFailure {
  return failureFor(400, message, code)
}

export function streamErrorChunk(failure: MagpieFailure): string {
  return JSON.stringify({ error: { message: failure.message, type: failure.type, code: failure.code, param: null } })
}
