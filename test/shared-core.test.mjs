import test from 'node:test'
import assert from 'node:assert/strict'
import { _internal as I } from '../lib/magpie.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function byteStream(parts) {
  return new ReadableStream({ start(controller) { for (const part of parts) controller.enqueue(part); controller.close() } })
}

async function collect(parts) {
  const encoder = new TextEncoder()
  const chunks = parts.map(part => typeof part === 'string' ? encoder.encode(part) : part)
  const events = []
  for await (const event of I.traeEvents(byteStream(chunks))) events.push(event)
  return events
}

test('TraeError retains code, status and cause for host boundaries', () => {
  const cause = new Error('socket reset')
  const error = new I.TraeError('Trae：认证失败', 'AUTH', { status: 401, cause })
  assert.ok(error instanceof Error)
  assert.equal(error.name, 'TraeError')
  assert.equal(error.message, 'Trae：认证失败')
  assert.equal(error.code, 'AUTH')
  assert.equal(error.status, 401)
  assert.equal(error.cause, cause)
 const plain = new I.TraeError('without options', 'SERVER')
  assert.equal(plain.status, undefined)
  assert.equal(plain.cause, undefined)
})

test('classifier and httpCode use stable, host-neutral error codes and retryability', () => {
  assert.deepEqual(I.classify({ message: 'context length exceeded' }), { code: 'CONTEXT_WINDOW_EXCEEDED', retryable: false })
  assert.deepEqual(I.classify({ message: 'Insufficient quota for this account' }), { code: 'QUOTA', retryable: false })
  assert.deepEqual(I.classify({ message: 'rate limit exceeded' }), { code: 'RATE_LIMIT', retryable: true })
  assert.deepEqual(I.classify({ message: 'request timed out' }), { code: 'TIMEOUT', retryable: true })
  assert.deepEqual(I.classify({ message: 'overloaded, try again', code: 3003 }), { code: 'SERVER', retryable: true })
  assert.deepEqual(I.classify({ message: 'unknown model', code: 4023 }), { code: 'MODEL_NOT_FOUND', retryable: false })
  assert.deepEqual(I.classify({ message: 'bad request', code: 4001 }), { code: 'INVALID_REQUEST', retryable: false })
  assert.deepEqual(I.classify({ message: 'HTTP status_code: 503' }), { code: 'SERVER', retryable: true })
  assert.deepEqual(I.classify({ message: 'HTTP status code: 429' }), { code: 'RATE_LIMIT', retryable: true })
  assert.deepEqual(I.classify({ message: 'HTTP status_code=400' }), { code: 'INVALID_REQUEST', retryable: false })
  assert.deepEqual(I.classify({ message: 'something unusual' }), { code: 'PROVIDER_ERROR', retryable: false })
  assert.equal(I.httpCode(401, 'anything'), 'AUTH')
  assert.equal(I.httpCode(403, 'anything'), 'AUTH')
  assert.equal(I.httpCode(400, 'context length exceeded'), 'CONTEXT_WINDOW_EXCEEDED')
  assert.equal(I.httpCode(400, 'insufficient credits'), 'QUOTA')
  assert.equal(I.httpCode(429, 'slow down'), 'RATE_LIMIT')
  assert.equal(I.httpCode(408, 'slow'), 'TIMEOUT')
  assert.equal(I.httpCode(504, 'gateway'), 'TIMEOUT')
  assert.equal(I.httpCode(503, 'down'), 'SERVER')
  assert.equal(I.httpCode(418, 'teapot'), 'PROVIDER_HTTP_ERROR')
})

test('upstreamMessage is sanitized and bounded', () => {
  const line = I.upstreamMessage({ message: 'first\nsecond\u0000third\u007f' })
  assert.equal(line, 'first second third ')
  const long = I.upstreamMessage({ message: 'x'.repeat(800) })
  assert.equal(long.length, 400)
  assert.equal(long, 'x'.repeat(400))
  const model = I.upstreamMessage({ code: 4023, error: 'unknown model' })
  assert.ok(model.startsWith('unknown model'))
  assert.match(model, /上游不认识这个模型名/)
  assert.ok(model.length <= 400)
  const chained = I.upstreamMessage({ message: 'outer', model_call_chain: [{ ok: true }, { error: 'inner detail' }] })
  assert.equal(chained, 'outer: inner detail')
})

test('traeEvents decodes CRLF, multi-byte chunk boundaries, multi-line data, comments and [DONE]', async () => {
  const encoder = new TextEncoder()
  const payload = encoder.encode('event: output\r\ndata: {"response":"中文",\r\ndata: "reasoning_content":"想"}\r\n\r\n')
  const marker = payload.indexOf(0xe4) + 1 // split inside the first three-byte UTF-8 character
  assert.ok(marker > 0)
  const events = await collect([
    ': keep-alive\r\n',
    payload.slice(0, 3), payload.slice(3, marker), payload.slice(marker, marker + 2), payload.slice(marker + 2),
    'event: done\ndata: [DONE]\n\n',
  ])
  assert.deepEqual(events, [{ event: 'output', data: { response: '中文', reasoning_content: '想' } }])
  assert.deepEqual(await collect(['data: {"response":"a"}\n\n']), [{ event: 'message', data: { response: 'a' } }])
})

test('traeEvents emits adjacent complete events and discards malformed or incomplete frames without ending the stream', async () => {
  assert.deepEqual(await collect([
    'event: output\ndata: {"response":"one"}\nevent: output\ndata: {"response":"two"}\n',
    'data: {"broken"\n\n',
    'event: output\ndata: {"response":"after-broken"}\n\n',
    'event: stale\ndata: {"response":\nevent: output\ndata: {"response":"fresh"}\n\n',
    'data: [1,2,3]\n\n',
    'data: null\n\n',
    'data: {"response":"at-eof"}',
  ]), [
    { event: 'output', data: { response: 'one' } },
    { event: 'output', data: { response: 'two' } },
    { event: 'output', data: { response: 'after-broken' } },
    { event: 'output', data: { response: 'fresh' } },
    { event: 'message', data: { response: 'at-eof' } },
  ])
  assert.deepEqual(await collect(['data: {"partial":\n\n', 'event: output\ndata: {"response":"ok"}\n\n']), [{ event: 'output', data: { response: 'ok' } }])
  assert.deepEqual(await collect(['data: {"response":"no-final-newline"}']), [{ event: 'message', data: { response: 'no-final-newline' } }])
})

test('effortFor follows the ladder without rounding to an unoffered level', () => {
  assert.equal(I.effortFor({ efforts: ['low', 'high'] }, 'medium'), undefined)
  assert.equal(I.effortFor({ efforts: ['low', 'high'] }, 'HIGH'), 'high')
  assert.equal(I.effortFor({ efforts: ['extra_high'] }, 'xhigh'), 'extra_high')
  assert.equal(I.effortFor({ efforts: ['max'] }, 'ultra'), 'max')
  assert.equal(I.effortFor({ efforts: ['light'] }, 'minimal'), 'light')
  assert.equal(I.effortFor({ efforts: ['high'] }, undefined), undefined)
  assert.equal(I.effortFor({ efforts: ['high'] }, 'none'), undefined)
  assert.equal(I.effortFor({ efforts: [] }, 'high'), undefined)
})

test('session derivation is deterministic for present ids and temporary for missing or blank ids', () => {
  const first = I.sessionUuid('opaque harness session')
  assert.match(first, UUID)
  assert.equal(first, I.sessionUuid('opaque harness session'))
  assert.equal(I.sessionUuid('ABCDEF00-0000-4000-8000-0000000000AA'), 'abcdef00-0000-4000-8000-0000000000aa')
  assert.match(I.sessionUuid(undefined), UUID_V4)
  assert.match(I.sessionUuid(''), UUID_V4)
  assert.equal(I.conversationUuid('s', 'model-key', 'high'), I.conversationUuid('s', 'model-key', 'high'))
  assert.notEqual(I.conversationUuid('s', 'model-key', 'high'), I.conversationUuid('s', 'other-key', 'high'))
  assert.notEqual(I.conversationUuid('s', 'model-key', 'high'), I.conversationUuid('s', 'model-key', 'low'))
  const bind = { accountFingerprint: 'acct-a', sessionId: 's', routeKey: 'model-key', effort: 'high' }
  const bound = I.magpieConversationUuid(bind)
  assert.match(bound, UUID)
  assert.equal(bound, I.magpieConversationUuid({ ...bind, sessionId: '  s  ' }))
  assert.notEqual(bound, I.magpieConversationUuid({ ...bind, accountFingerprint: 'acct-b' }))
  assert.notEqual(bound, I.magpieConversationUuid({ ...bind, sessionId: 'other' }))
  assert.notEqual(bound, I.magpieConversationUuid({ ...bind, routeKey: 'other-key' }))
  assert.notEqual(bound, I.magpieConversationUuid({ ...bind, effort: 'low' }))
  assert.notEqual(bound, I.conversationUuid('s', 'model-key', 'high'))
  const missing = I.magpieConversationUuid({ ...bind, sessionId: undefined })
  const blank = I.magpieConversationUuid({ ...bind, sessionId: ' \t ' })
  assert.match(missing, UUID_V4)
  assert.match(blank, UUID_V4)
  assert.notEqual(missing, blank)
})

test('shared requestBody carries route, effort, tools, optional tool_choice and both Max encodings', () => {
  const route = { id: 'Synthetic', configName: 'synthetic', key: 'synthetic__dev', contextWindow: 321000, efforts: ['low', 'high'], maxMode: true, maxMarker: true, multimodal: false }
  const messages = [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]
  const tools = [{ type: 'function', function: { name: 'lookup' } }]
  const plain = I.requestBody(route, undefined, 'session-1', messages, [], undefined)
  assert.deepEqual(plain, {
    function: 'chat', config_name: 'synthetic', model_name: 'synthetic__dev', user_input: '',
    messages, session_id: 'session-1', conversation_id: 'session-1',
    metadata: { agent_type: 'chat', use_prompt_cache_pool: true }, tools: [], mode_type: 0, access_type: 4,
    model_auto_selection: { strategy: 'max' }, context_window_size: 321000,
  })
  const explicit = I.requestBody({ ...route, key: 'synthetic__max', maxMarker: false, wireFunction: 'coding' }, 'high', 'session-2', messages, tools, { type: 'function', function: { name: 'lookup' } })
  assert.equal(explicit.function, 'coding')
  assert.equal(explicit.model_name, 'synthetic__max')
  assert.equal(explicit.session_id, 'session-2')
  assert.equal(explicit.conversation_id, 'session-2')
  assert.equal(explicit.model_auto_selection, undefined)
  assert.equal(explicit.context_window_size, undefined)
  assert.equal(explicit.reasoning_effort_level, 'high')
  assert.deepEqual(explicit.custom_model, { config_name: 'synthetic', model_name: 'synthetic__max', is_preset: true, use_remote_service: true, reasoning_effort: 'high' })
  assert.deepEqual(explicit.tools, tools)
  assert.deepEqual(explicit.tool_choice, { type: 'function', function: { name: 'lookup' } })
  assert.equal('tool_choice' in plain, false)
  assert.equal('custom_model' in plain, false)
  assert.equal('reasoning_effort_level' in plain, false)
})

test('shared identity headers are complete and request ids are unique without logging credentials', () => {
  const identity = I.createTraeIdentity({ ideVersion: '1.2.3', userAgent: 'synthetic-agent' })
  assert.equal(identity.ideVersion, '1.2.3')
  assert.equal(identity.userAgent, 'synthetic-agent')
  assert.equal(identity.appId, I.createTraeIdentity().appId)
  const headers = I.traeHeaders(identity, 'synthetic-jwt', 'text/event-stream')
  assert.equal(headers['content-type'], 'application/json')
  assert.equal(headers.accept, 'text/event-stream')
  assert.equal(headers.authorization, 'Cloud-IDE-JWT ' + 'synthetic-jwt')
  assert.equal(headers['x-ide-version'], '1.2.3')
  assert.equal(headers['user-agent'], 'synthetic-agent')
  assert.match(headers['x-request-id'], UUID_V4)
  assert.notEqual(headers['x-request-id'], I.traeHeaders(identity, 'synthetic-jwt', 'text/event-stream')['x-request-id'])
  assert.equal(I.TRAE_HOST, 'https://api.enterprise.trae.cn')
  assert.equal(I.TRAE_CHAT_PATH, '/api/ide/v2/llm_raw_chat')
})
