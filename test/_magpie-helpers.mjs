/** Shared synthetic fixtures for Magpie protocol tests; no real credentials or network. */
export const EXCHANGE_PATH = '/cloudide/api/v3/trae/oauth/ExchangeToken'
export const CATALOG_PATH = '/api/ide/v1/batch_get_detail_param'
export const CHAT_PATH = '/api/ide/v2/llm_raw_chat'
export const CHECK_LOGIN_PATH = '/cloudide/api/v3/trae/CheckLogin'

export function fakeJwt(label, data = {}, lifetimeSeconds = 7200) {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + lifetimeSeconds, data: { label, ...data } })).toString('base64url')
  const signature = Buffer.from(`synthetic-signature-${label}`).toString('base64url')
  return `${header}.${payload}.${signature}`
}

export function jsonAnswer(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

export function exchangeAnswer(jwt) {
  return jsonAnswer({ Result: { OauthToken: { Token: jwt, TokenExpireAt: Date.now() + 7_200_000 } } })
}

function decodeBody(body) {
  if (typeof body === 'string') return body
  if (body instanceof Uint8Array) return new TextDecoder().decode(body)
  if (body instanceof ArrayBuffer) return new TextDecoder().decode(body)
  return undefined
}

export function recordingFetch(handler) {
  const calls = []
  const fn = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : String(input?.url ?? input)
    const headers = Object.fromEntries(new Headers(init.headers).entries())
    const bodyText = decodeBody(init.body)
    let body
    try { body = bodyText === undefined ? undefined : JSON.parse(bodyText) } catch { body = undefined }
    const call = { url, path: new URL(url).pathname, method: init.method ?? 'GET', headers, bodyText, body, signal: init.signal }
    calls.push(call)
    return await handler(call, calls)
  }
  return { fn, calls }
}

export function sseEvent(event, data) {
  return `event: ${event}\ndata: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`
}

export function sseBody(events) {
  return events.map(([event, data]) => sseEvent(event, data)).join('')
}

export function streamResponse(events, headers = {}) {
  return new Response(sseBody(events), { status: 200, headers: { 'content-type': 'text/event-stream', ...headers } })
}

export function streamBody(events, headers = {}) {
  return streamResponse(events, headers).body
}

export function catalogModel(config = {}) {
  const {
    id = 'Synthetic Live', configName = 'synthetic-live', wireKey = 'synthetic-live__dev',
    context = 111_000, output = 12_345, multimodal = true, efforts = ['low', 'high'], max = false,
  } = config
  const details = [{ model_name: wireKey, prompt_max_tokens: context, max_tokens: output }]
  if (max) details.push({ model_name: `${configName}__max`, prompt_max_tokens: context * 2, max_tokens: output + 1 })
  return {
    config_name: configName, config_switch: true, is_invisible_to_user: false,
    display_config: { display_name: id, multimodal, max_mode: max },
    model_detail_list: details,
    context_window_tokens: { dev: context, ...(max ? { max: context * 2 } : {}) },
    reasoning_effort_config: { support_thinking: efforts.length > 0, options: efforts.map(level => ({ level })), ...(efforts.length ? { default_level: efforts[0] } : {}) },
  }
}

export function catalogPayload(models = [{}]) {
  return { function_configs: [{ function: 'chat', config_info_list: models.map(model => catalogModel(model)) }] }
}

export function parseSse(text) {
  const out = []
  for (const block of text.replace(/\r\n/g, '\n').split('\n\n')) {
    const payload = block.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n')
    if (!payload) continue
    out.push(payload === '[DONE]' ? '[DONE]' : JSON.parse(payload))
  }
  return out
}
