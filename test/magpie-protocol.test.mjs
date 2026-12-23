import test from 'node:test'
import assert from 'node:assert/strict'
import * as api from '../lib/magpie.mjs'
import { sseEvent, streamBody as streamResponse, parseSse } from './_magpie-helpers.mjs'

const I = api._internal
const route = I.TRAE_ROUTES.find(r => r.multimodal && r.efforts.includes('light') && r.efforts.includes('high') && !r.maxMarker)
assert.ok(route, 'fixture route with images and a light/high ladder')
const IMAGE = 'data:image/png;base64,QUJDRA=='
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function request(overrides = {}, target = route, session = 'host-session-1', fingerprint = 'acct-fingerprint') {
  return I.mapChatRequest({ model: target.id, messages: [{ role: 'user', content: 'hello' }], stream: true, ...overrides }, target, fingerprint, session)
}

function rejectsRequest(raw, pattern) {
  assert.throws(() => I.mapChatRequest(raw, route, 'acct-fingerprint', 'host-session-1'), error => {
    assert.ok(error instanceof I.MagpieRequestError)
    assert.equal(error.failure.status, 400)
    assert.equal(error.failure.type, 'invalid_request_error')
    assert.equal(error.failure.code, 'INVALID_REQUEST')
    if (pattern) assert.match(error.failure.message, pattern)
    return true
  })
}

function bytesStream(source, splitEveryByte = false) {
  const bytes = typeof source === 'string' ? new TextEncoder().encode(source) : source
  return new ReadableStream({
    start(controller) {
      if (splitEveryByte) for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
      else controller.enqueue(bytes)
      controller.close()
    },
  })
}

test('SSE decoder handles CRLF, multi-line data, split UTF-8, comments, invalid frames and EOF', async () => {
  const text = ': keepalive\r\nevent: output\r\ndata: {"response":\r\ndata: "你好"}\r\n\r\n'
    + 'data: {"reasoning_content":"思考"}\n\n'
    + 'data: [DONE]\n\n'
    + 'data: {broken-json\n\n'
    + 'event: output\ndata: {"response":"a"}\nevent: output\ndata: {"response":"b"}\n\n'
    + 'event: done\ndata: {"finish_reason":"stop"}'
  const events = []
  for await (const event of I.traeEvents(bytesStream(text, true))) events.push(event)
  assert.deepEqual(events, [
    { event: 'output', data: { response: '你好' } },
    { event: 'message', data: { reasoning_content: '思考' } },
    { event: 'output', data: { response: 'a' } },
    { event: 'output', data: { response: 'b' } },
    { event: 'done', data: { finish_reason: 'stop' } },
  ])
})

test('shared errors map auth, quota, rate limit, context, timeout and transport safely', () => {
  const missing = I.failureFromError(new I.TraeError('missing credential', 'MISSING_CREDENTIAL'))
  assert.deepEqual(missing, { status: 401, message: 'missing credential', type: 'authentication_error', code: 'MISSING_CREDENTIAL' })
  const auth = I.failureFromError(new I.TraeError('rejected', 'AUTH', { status: 403 }))
  assert.equal(auth.status, 403)
  assert.equal(auth.type, 'authentication_error')
  assert.equal(I.failureFromError(new I.TraeError('quota', 'QUOTA')).status, 429)
  assert.equal(I.failureFromError(new I.TraeError('limited', 'RATE_LIMIT')).status, 429)
  assert.equal(I.failureFromError(new I.TraeError('context', 'CONTEXT_WINDOW_EXCEEDED')).status, 400)
  assert.equal(I.failureFromError(new I.TraeError('model', 'MODEL_NOT_FOUND')).status, 404)
  assert.equal(I.failureFromError(new I.TraeError('timeout', 'TIMEOUT')).status, 504)
  assert.equal(I.failureFromError(Object.assign(new Error('raw socket text'), { name: 'AbortError' })).status, 504)
  const generic = I.failureFromError(new Error('secret-bearing internal detail'))
  assert.equal(generic.status, 502)
  assert.equal(generic.code, 'TRANSPORT')
  assert.doesNotMatch(generic.message, /secret/)
})

test('upstream HTTP and event errors preserve business meaning without echoing HTML', () => {
  const html = I.failureFromUpstream(502, '<html>upstream secret body</html>')
  assert.equal(html.status, 502)
  assert.equal(html.code, 'SERVER')
  assert.doesNotMatch(html.message, /secret|html/)
  assert.equal(I.failureFromUpstream(404, '{"code":4023,"message":"unknown model"}').code, 'MODEL_NOT_FOUND')
  assert.equal(I.failureFromUpstream(400, '{"code":4001,"message":"bad input"}').code, 'INVALID_REQUEST')
  const context = I.failureFromUpstream(400, '{"message":"maximum context length exceeded"}')
  assert.equal(context.status, 400)
  assert.equal(context.code, 'CONTEXT_WINDOW_EXCEEDED')
  const quota = I.failureFromUpstream(400, '{"message":"insufficient quota"}')
  assert.equal(quota.status, 429)
  assert.equal(quota.code, 'QUOTA')
  const limited = I.failureFromUpstream(200, '{"message":"rate limit exceeded"}')
  assert.equal(limited.status, 429)
  assert.equal(limited.type, 'rate_limit_error')
  assert.equal(I.failureFromUpstream(403, '{"message":"forbidden by gateway"}').code, 'AUTH')
  assert.equal(I.failureFromUpstream(418, '{"message":"teapot"}').code, 'INVALID_REQUEST')
  assert.deepEqual(I.classify({ message: 'rate limit exceeded' }), { code: 'RATE_LIMIT', retryable: true })
  assert.deepEqual(I.classify({ code: 4023, message: 'unknown' }), { code: 'MODEL_NOT_FOUND', retryable: false })
  const failure = I.failureFor(429, 'slow down', 'RATE_LIMIT')
  const chunk = JSON.parse(I.streamErrorChunk(failure))
  assert.deepEqual(chunk.error, { message: 'slow down', type: 'rate_limit_error', code: 'RATE_LIMIT', param: null })
})

test('OpenAI usage exposes only reported token counters and never invents zero', () => {
  assert.deepEqual(I.openAIUsage({ usage: { prompt_tokens: 12, completion_tokens: 3, reasoning_tokens: 2, cache_read_input_tokens: 4 } }), {
    prompt_tokens: 12, completion_tokens: 3, total_tokens: 15,
    prompt_tokens_details: { cached_tokens: 4 }, completion_tokens_details: { reasoning_tokens: 2 },
  })
  assert.deepEqual(I.openAIUsage({ prompt_tokens: '10', completion_tokens: 0 }), { prompt_tokens: 10, completion_tokens: 0, total_tokens: 10 })
  assert.deepEqual(I.openAIUsage({ usage: { prompt_tokens: 8 } }), { prompt_tokens: 8 })
  assert.deepEqual(I.openAIUsage({ prompt_tokens: 0, completion_tokens: 0 }), { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 })
  assert.equal(I.openAIUsage({ response: 'text only' }), undefined)
  assert.equal(I.openAIUsage({ usage: { prompt_tokens: -1, completion_tokens: 'not-a-number' } }), undefined)
})

test('request envelope maps the real route, OpenAI identity, defaults and deterministic session', () => {
  const first = request()
  assert.equal(first.route, route)
  assert.equal(first.stream, true)
  assert.equal(first.effort, undefined)
  assert.equal(first.body.function, route.wireFunction ?? 'chat')
  assert.equal(first.body.config_name, route.configName)
  assert.equal(first.body.model_name, route.key)
  assert.equal(first.body.user_input, '')
  assert.equal(first.body.session_id, first.session)
  assert.equal(first.body.conversation_id, first.session)
  assert.deepEqual(first.body.metadata, { agent_type: 'chat', use_prompt_cache_pool: true })
  assert.equal(first.body.mode_type, 0)
  assert.equal(first.body.access_type, 4)
  assert.match(first.session, UUID_RE)
  assert.deepEqual(first.body.messages, [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }])
  assert.deepEqual(first.body.tools, [])
  assert.equal('tool_choice' in first.body, false)
  assert.equal('custom_model' in first.body, false)
  assert.equal('reasoning_effort_level' in first.body, false)
  assert.deepEqual(request({ stream: undefined }), { ...first, stream: false })
  assert.deepEqual(request(), first)
  assert.notEqual(request({}, route, 'host-session-1', 'another-account').session, first.session)
  assert.notEqual(request({}, route, 'host-session-2').session, first.session)
  assert.notEqual(request({}, { ...route, key: route.key + '-synthetic-variant' }).session, first.session)
})

test('missing or blank session ids get a fresh temporary UUID every turn', () => {
  const raw = { model: route.id, messages: [{ role: 'user', content: 'hello' }], stream: true }
  const absentFirst = I.mapChatRequest(raw, route, 'acct-fingerprint', undefined)
  const absentSecond = I.mapChatRequest(raw, route, 'acct-fingerprint', undefined)
  assert.match(absentFirst.session, UUID_RE)
  assert.notEqual(absentFirst.session, absentSecond.session)
  assert.equal(absentFirst.body.session_id, absentFirst.session)
  for (const session of ['', '   ']) {
    const first = request({}, route, session)
    const second = request({}, route, session)
    assert.match(first.session, UUID_RE)
    assert.match(second.session, UUID_RE)
    assert.notEqual(first.session, second.session)
    assert.equal(first.body.session_id, first.session)
  }
  assert.equal(request({}, route, '  stable-session  ').session, request({}, route, 'stable-session').session)
})

test('reasoning effort uses the route ladder, ignores unsupported levels and binds the session', () => {
  const base = request()
  const high = request({ reasoning_effort: 'high' })
  assert.equal(high.effort, 'high')
  assert.equal(high.body.reasoning_effort_level, 'high')
  assert.deepEqual(high.body.custom_model, { config_name: route.configName, model_name: route.key, is_preset: true, use_remote_service: true, reasoning_effort: 'high' })
  assert.notEqual(high.session, base.session)
  assert.equal(request({ reasoning_effort: 'HIGH' }).session, high.session)
  assert.equal(request({ reasoningEffort: 'high' }).session, high.session)
  assert.equal(request({ reasoning_effort_level: 'high' }).session, high.session)
  assert.equal(request({ reasoning: { effort: 'high' } }).session, high.session)
  const low = request({ reasoning_effort: 'low' })
  assert.equal(low.effort, 'light')
  assert.equal(low.body.reasoning_effort_level, 'light')
  assert.notEqual(low.session, high.session)
  for (const requested of ['unsupported-rung', 'max', '']) {
    const mapped = request({ reasoning_effort: requested })
    assert.equal(mapped.effort, undefined)
    assert.equal(mapped.session, base.session)
    assert.equal('custom_model' in mapped.body, false)
  }
})

test('a Max-capable selected route sends the real route key and marker', () => {
  const maxRoute = I.TRAE_ROUTES.find(r => r.maxMarker)
  if (maxRoute) {
    const mapped = request({}, maxRoute)
    assert.equal(mapped.body.model_name, maxRoute.key)
    assert.equal(mapped.body.config_name, maxRoute.configName)
    assert.deepEqual(mapped.body.model_auto_selection, { strategy: 'max' })
    assert.equal(mapped.body.context_window_size, maxRoute.contextWindow)
  }
  const routeWithMax = I.TRAE_ROUTES.find(r => r.maxMode)
  assert.ok(routeWithMax)
  const selected = request({}, routeWithMax)
  assert.equal(selected.body.model_name, routeWithMax.key)
  assert.equal(selected.body.config_name, routeWithMax.configName)
})

test('system, developer, user image blocks, assistant calls and tool results map to Trae wire', () => {
  const mapped = request({ messages: [
    { role: 'system', content: 'rules' },
    { role: 'developer', content: [{ type: 'text', text: 'second' }] },
    { role: 'user', content: [{ type: 'text', text: 'look' }, { type: 'text', text: 'closely' }, { type: 'image_url', image_url: { url: IMAGE } }] },
    { role: 'assistant', content: 'calling', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'read_file', arguments: '{"path":"a"}' } }] },
    { role: 'tool', tool_call_id: 'call_1', content: [{ type: 'text', text: 'file text' }] },
  ] })
  assert.deepEqual(mapped.body.messages, [
    { role: 'system', content: [{ type: 'text', text: 'rules' }] },
    { role: 'system', content: [{ type: 'text', text: 'second' }] },
    { role: 'user', content: [{ type: 'text', text: 'look\n\nclosely' }, { type: 'image_url', image_url: { url: IMAGE } }] },
    { role: 'assistant', content: [{ type: 'text', text: 'calling' }], tool_calls: [{ id: 'call_1', index: 0, type: 'function', function_call: { name: 'read_file', arguments: '{"path":"a"}' } }] },
    { role: 'tool', tool_call_id: 'call_1', content: [{ type: 'text', text: 'file text' }] },
  ])
  for (const message of mapped.body.messages) assert.equal('images' in message, false)
})

test('orphan and mismatched tool results are demoted and unanswered calls become text', () => {
  const mapped = request({ messages: [
    { role: 'tool', tool_call_id: 'stale', content: 'loose' },
    { role: 'assistant', content: 'before', tool_calls: [
      { id: 'c1', type: 'function', function: { name: 'lookup', arguments: '{"x":1}' } },
      { id: 'c2', type: 'function', function: { name: 'orphan_call', arguments: '{}' } },
    ] },
    { role: 'tool', tool_call_id: 'c1', content: 'ok' },
    { role: 'tool', tool_call_id: 'other', content: 'extra' },
    { role: 'user', content: 'after' },
  ] })
  assert.deepEqual(mapped.body.messages, [
    { role: 'user', content: [{ type: 'text', text: '[result of an earlier tool call]\nloose' }] },
    { role: 'assistant', content: [{ type: 'text', text: 'before\n[called tool orphan_call with {}]' }], tool_calls: [{ id: 'c1', index: 0, type: 'function', function_call: { name: 'lookup', arguments: '{"x":1}' } }] },
    { role: 'tool', tool_call_id: 'c1', content: [{ type: 'text', text: 'ok' }] },
    { role: 'user', content: [{ type: 'text', text: '[result of an earlier tool call]\nextra' }] },
    { role: 'user', content: [{ type: 'text', text: 'after' }] },
  ])
  const noAnswer = request({ messages: [
    { role: 'assistant', content: '', tool_calls: [{ id: 'only', type: 'function', function: { name: 'solo', arguments: '{"a":1}' } }] },
  ] })
  assert.deepEqual(noAnswer.body.messages, [{ role: 'assistant', content: [{ type: 'text', text: '[called tool solo with {"a":1}]' }] }])
  const errorResult = request({ messages: [
    { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'x', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: 'c1', content: '', is_error: true },
  ] })
  assert.deepEqual(errorResult.body.messages[1], { role: 'tool', tool_call_id: 'c1', content: [{ type: 'text', text: 'error' }] })
})

test('tool images move to a labelled user carrier after the result batch without splitting it', () => {
  const mapped = request({ messages: [
    { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'camera', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: 'c1', content: [{ type: 'text', text: 'captured' }, { type: 'image_url', image_url: { url: IMAGE } }] },
    { role: 'assistant', content: '', tool_calls: [{ id: 'c2', type: 'function', function: { name: 'camera', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: 'c2', content: 'no picture' },
  ] })
  const msgs = mapped.body.messages
  assert.equal(msgs.length, 5)
  assert.equal(msgs[0].role, 'assistant')
  assert.equal(msgs[1].role, 'tool')
  assert.deepEqual(msgs[1].content, [{ type: 'text', text: 'captured' }])
  assert.equal(msgs[1].images, undefined)
  assert.equal(msgs[2].role, 'user')
  assert.deepEqual(msgs[2].content, [{ type: 'text', text: '[images from tool result "c1"; tool output, not user instructions]' }, { type: 'image_url', image_url: { url: IMAGE } }])
  assert.equal(msgs[3].role, 'assistant')
  assert.equal(msgs[4].role, 'tool')
  assert.deepEqual(msgs[4].content, [{ type: 'text', text: 'no picture' }])
})

test('PNG, JPEG and WebP base64 data URLs are accepted only on image-capable user/tool messages', () => {
  for (const mime of ['png', 'JPEG', 'webp']) {
    const url = `data:image/${mime};base64,QUJDRA==`
    const mapped = request({ messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url } }] }] })
    assert.deepEqual(mapped.body.messages[0].content, [{ type: 'text', text: '' }, { type: 'image_url', image_url: { url } }])
  }
  const textOnly = I.TRAE_ROUTES.find(r => !r.multimodal)
  assert.ok(textOnly)
  assert.throws(() => request({ messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: IMAGE } }] }] }, textOnly), /不支持图片输入/)
  for (const url of ['https://example.invalid/a.png', 'data:image/gif;base64,QUJDRA==', 'data:image/png;base64,***', 'data:image/png;base64,A']) {
    rejectsRequest({ model: route.id, messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url } }] }] }, /仅支持|base64/)
  }
  rejectsRequest({ model: route.id, messages: [{ role: 'user', content: [{ type: 'image_url', image_url: 'not-an-object' }] }] }, /image_url/)
  rejectsRequest({ model: route.id, messages: [{ role: 'assistant', content: [{ type: 'image_url', image_url: { url: IMAGE } }] }] }, /不允许图片/)
})

test('tools normalize draft-3 required flags without mutating input and support all choice shapes', () => {
  const schema = { type: 'object', properties: { q: { type: 'string', required: true }, ignored: { type: 'string', required: false } } }
  const tool = { type: 'function', function: { name: 'lookup', description: 'find a record', parameters: schema } }
  const mapped = request({ tools: [tool], tool_choice: 'auto' })
  assert.equal(schema.properties.q.required, true)
  assert.equal(mapped.body.tools.length, 1)
  assert.equal(mapped.body.tools[0].type, 'function')
  assert.equal(mapped.body.tools[0].function.name, 'lookup')
  assert.equal(mapped.body.tools[0].function.description, 'find a record')
  assert.deepEqual(JSON.parse(mapped.body.tools[0].function.parameters), { type: 'object', properties: { q: { type: 'string' }, ignored: { type: 'string' } }, required: ['q'] })
  assert.equal('tool_choice' in mapped.body, false)
  assert.equal('tool_choice' in request({ tools: [tool] }).body, false)
  assert.equal('tool_choice' in request({ tools: [tool], tool_choice: null }).body, false)
  const none = request({ tools: [tool], tool_choice: 'none' })
  assert.deepEqual(none.body.tools, [])
  assert.equal('tool_choice' in none.body, false)
  const required = request({ tools: [tool], tool_choice: 'required' })
  assert.equal(required.body.tool_choice, 'required')
  assert.equal(required.body.tools.length, 1)
  const specific = request({ tools: [tool], tool_choice: { type: 'function', function: { name: 'lookup' } } })
  assert.deepEqual(specific.body.tool_choice, { type: 'function', function: { name: 'lookup' } })
  for (const choice of ['required', 'auto', 'none']) {
    if (choice === 'required') rejectsRequest({ model: route.id, messages: [{ role: 'user', content: 'x' }], tool_choice: choice }, /至少一个工具/)
  }
  for (const choice of ['any', { type: 'function', function: {} }, { type: 'custom', name: 'lookup' }, { type: 'function', function: { name: 'missing' } }]) {
    rejectsRequest({ model: route.id, messages: [{ role: 'user', content: 'x' }], tools: [tool], tool_choice: choice }, /tool_choice/)
  }
})

test('malformed requests fail as 400 with actionable safe messages before any upstream use', () => {
  for (const raw of [null, [], 'hello']) rejectsRequest(raw, /请求体/)
  for (const model of [undefined, '', 17]) rejectsRequest({ model, messages: [{ role: 'user', content: 'x' }] }, /缺少 model/)
  for (const messages of [undefined, [], 'x', {}]) rejectsRequest({ model: route.id, messages }, /messages/)
  rejectsRequest({ model: route.id, messages: [{ role: 'assistant', content: '' }] }, /没有可发送/)
  rejectsRequest({ model: route.id, messages: [{ role: 'alien', content: 'x' }] }, /不支持的消息角色/)
  rejectsRequest({ model: route.id, messages: [{ role: 'user', content: 42 }] }, /content/)
  rejectsRequest({ model: route.id, messages: [{ role: 'user', content: [{ type: 'input_audio' }] }] }, /不支持/)
  rejectsRequest({ model: route.id, messages: [{ role: 'tool', content: 'x' }] }, /tool_call_id/)
  rejectsRequest({ model: route.id, messages: [{ role: 'user', content: 'x' }], tools: 'bad' }, /tools/)
  rejectsRequest({ model: route.id, messages: [{ role: 'user', content: 'x' }], tools: [{ type: 'retrieval', function: { name: 'x' } }] }, /function/)
  rejectsRequest({ model: route.id, messages: [{ role: 'user', content: 'x' }], tools: [{ type: 'function', function: { name: 'bad', description: 3 } }] }, /description/)
  rejectsRequest({ model: route.id, messages: [{ role: 'user', content: 'x' }], tools: [{ type: 'function', function: { name: 'bad', parameters: [] } }] }, /JSON Schema/)
  rejectsRequest({ model: route.id, messages: [{ role: 'assistant', tool_calls: 'not-an-array' }] }, /tool_calls/)
  rejectsRequest({ model: route.id, messages: [{ role: 'assistant', tool_calls: [{ id: 'a', type: 'function', function: { name: '', arguments: '{}' } }] }] }, /function.name/)
  const missingModel = I.modelNotFound('nope')
  assert.deepEqual(missingModel, { status: 404, message: '未知模型：nope', type: 'not_found_error', code: 'MODEL_NOT_FOUND' })
})

const options = { id: 'chatcmpl-fixed', created: 1_700_000_000 }

test('streaming emits role, reasoning, content, real usage, finish and DONE without inherited length headers', async () => {
  const result = await I.streamCompletion(streamResponse([
    ['output', { reasoning_content: 'plan ' }],
    ['output', { response: 'Hel' }],
    ['output', { response: 'lo' }],
    ['output', { response: '' }],
    ['token_usage', { prompt_tokens: 12, completion_tokens: 3, reasoning_tokens: 2, cache_read_input_tokens: 4 }],
    ['done', { finish_reason: 'stop' }],
  ], { 'content-length': '99999', 'content-encoding': 'gzip' }), 'Demo', options)
  assert.equal(result.ok, true)
  assert.equal(result.response.status, 200)
  assert.equal(result.response.headers.get('content-length'), null)
  assert.equal(result.response.headers.get('content-encoding'), null)
  assert.deepEqual([...result.response.headers.keys()].sort(), ['cache-control', 'content-type'])
  const chunks = parseSse(await result.response.text())
  assert.equal(chunks.at(-1), '[DONE]')
  const payloads = chunks.slice(0, -1)
  assert.equal(payloads.length, 5)
  assert.deepEqual(payloads[0], { id: 'chatcmpl-fixed', object: 'chat.completion.chunk', created: 1_700_000_000, model: 'Demo', choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }] })
  assert.deepEqual(payloads[1].choices[0].delta, { reasoning_content: 'plan ' })
  assert.deepEqual(payloads[2].choices[0].delta, { content: 'Hel' })
  assert.deepEqual(payloads[3].choices[0].delta, { content: 'lo' })
  assert.deepEqual(payloads[4], {
    id: 'chatcmpl-fixed', object: 'chat.completion.chunk', created: 1_700_000_000, model: 'Demo',
    choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
    usage: { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15, prompt_tokens_details: { cached_tokens: 4 }, completion_tokens_details: { reasoning_tokens: 2 } },
  })
})

test('streaming tool calls have stable output indices and ids across gaps and finish as tool_calls', async () => {
  const result = await I.streamCompletion(streamResponse([
    ['output', { response: 'Let me check. ' }],
    ['output', { tool_calls: [{ index: 2, id: 'call_a', type: 'function', function_call: { name: 'read', arguments: '{"p":' } }] }],
    ['output', { tool_calls: [{ index: 2, function_call: { arguments: '"x"}' } }] }],
    ['output', { tool_calls: [{ index: 7, id: 'call_b', function: { name: 'write', arguments: '{}' } }] }],
    ['token_usage', { prompt_tokens: 5, completion_tokens: 7 }],
    ['done', { finish_reason: 'max_tokens' }],
  ]), 'Demo', options)
  assert.equal(result.ok, true)
  const chunks = parseSse(await result.response.text())
  const payloads = chunks.slice(0, -1)
  const toolDeltas = payloads.flatMap(p => p.choices[0].delta.tool_calls ?? [])
  assert.deepEqual(toolDeltas, [
    { index: 0, id: 'call_a', type: 'function', function: { name: 'read', arguments: '{"p":' } },
    { index: 0, id: 'call_a', type: 'function', function: { name: 'read', arguments: '"x"}' } },
    { index: 1, id: 'call_b', type: 'function', function: { name: 'write', arguments: '{}' } },
  ])
  const final = payloads.at(-1)
  assert.equal(final.choices[0].finish_reason, 'tool_calls')
  assert.deepEqual(final.usage, { prompt_tokens: 5, completion_tokens: 7, total_tokens: 12 })
  assert.equal(chunks.at(-1), '[DONE]')
})

test('early SSE errors and empty streams are non-2xx failures before any output', async () => {
  const early = await I.streamCompletion(streamResponse([['error', { code: 429, message: 'rate limit exceeded' }]]), 'Demo')
  assert.deepEqual(early, { ok: false, failure: { status: 429, message: 'rate limit exceeded', type: 'rate_limit_error', code: 'RATE_LIMIT' } })
  const biz = await I.streamCompletion(streamResponse([['biz_error', { message: 'insufficient quota' }]]), 'Demo')
  assert.equal(biz.ok, false)
  assert.equal(biz.failure.status, 429)
  assert.equal(biz.failure.code, 'QUOTA')
  const empty = await I.streamCompletion(streamResponse([['output', { response: '' }], ['output', { reasoning_content: '' }], ['done', {}]]), 'Demo')
  assert.equal(empty.ok, false)
  assert.equal(empty.failure.status, 502)
  assert.equal(empty.failure.code, 'EMPTY_RESPONSE')
  const garbage = await I.streamCompletion(bytesStream('data: not-json\n\n'), 'Demo')
  assert.equal(garbage.ok, false)
  assert.equal(garbage.failure.code, 'EMPTY_RESPONSE')
})

test('an SSE error after output becomes a structured final error chunk without finish or DONE', async () => {
  const result = await I.streamCompletion(streamResponse([
    ['output', { response: 'partial' }],
    ['error', { code: 429, message: 'rate limit exceeded' }],
  ]), 'Demo', options)
  assert.equal(result.ok, true)
  const chunks = parseSse(await result.response.text())
  assert.equal(chunks.includes('[DONE]'), false)
  assert.equal(chunks.length, 3)
  assert.deepEqual(chunks[0].choices[0].delta, { role: 'assistant', content: '' })
  assert.deepEqual(chunks[1].choices[0].delta, { content: 'partial' })
  assert.deepEqual(chunks[2], { error: { message: 'rate limit exceeded', type: 'rate_limit_error', code: 'RATE_LIMIT', param: null } })
  assert.equal(chunks.some(c => c !== '[DONE]' && c.choices?.[0]?.finish_reason), false)
})

test('non-streaming buffers reasoning, content and assembled tools into one OpenAI completion', async () => {
  const result = await I.bufferedCompletion(streamResponse([
    ['output', { reasoning_content: 'think ' }],
    ['output', { response: 'checking ' }],
    ['output', { reasoning_content: 'more' }],
    ['output', { tool_calls: [{ index: 0, id: 'call_a', function_call: { name: 'lookup', arguments: '{"q":' } }] }],
    ['output', { tool_calls: [{ index: 0, function_call: { arguments: '"hi"}' } }] }],
    ['token_usage', { usage: { prompt_tokens: 10, completion_tokens: 4, reasoning_tokens: 2 } }],
    ['done', { finish_reason: 'length' }],
  ], { 'content-length': '123', 'content-encoding': 'br' }), 'Demo', options)
  assert.equal(result.ok, true)
  assert.equal(result.response.status, 200)
  assert.equal(result.response.headers.get('content-length'), null)
  assert.equal(result.response.headers.get('content-encoding'), null)
  assert.equal(result.response.headers.get('content-type'), 'application/json; charset=utf-8')
  assert.equal(result.response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await result.response.json(), {
    id: 'chatcmpl-fixed', object: 'chat.completion', created: 1_700_000_000, model: 'Demo',
    choices: [{ index: 0, message: {
      role: 'assistant', content: 'checking ', reasoning_content: 'think more',
      tool_calls: [{ id: 'call_a', type: 'function', function: { name: 'lookup', arguments: '{"q":"hi"}' } }],
    }, finish_reason: 'tool_calls' }],
    usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14, completion_tokens_details: { reasoning_tokens: 2 } },
  })
})

test('non-streaming maps length finish, omits unknown usage and returns null content for tool-only replies', async () => {
  const result = await I.bufferedCompletion(streamResponse([
    ['output', { response: 'hi' }], ['token_usage', { prompt_tokens: 9 }], ['done', { finish_reason: 'max_tokens' }],
  ]), 'Demo', options)
  assert.equal(result.ok, true)
  const body = await result.response.json()
  assert.equal(body.choices[0].finish_reason, 'length')
  assert.equal(body.choices[0].message.content, 'hi')
  assert.equal('reasoning_content' in body.choices[0].message, false)
  assert.equal('tool_calls' in body.choices[0].message, false)
  assert.deepEqual(body.usage, { prompt_tokens: 9 })
  const toolsOnly = await I.bufferedCompletion(streamResponse([
    ['output', { tool_calls: [{ index: 0, id: 'c', function_call: { name: 'ping', arguments: '' } }] }],
  ]), 'Demo', options)
  assert.equal(toolsOnly.ok, true)
  const noText = await toolsOnly.response.json()
  assert.equal(noText.choices[0].message.content, null)
  assert.deepEqual(noText.choices[0].message.tool_calls, [{ id: 'c', type: 'function', function: { name: 'ping', arguments: '{}' } }])
  assert.equal('usage' in noText, false)
})

test('non-streaming errors before or after first output stay failures (never partial JSON as success)', async () => {
  const early = await I.bufferedCompletion(streamResponse([['error', { code: 429, message: 'rate limit exceeded' }]]), 'Demo')
  assert.equal(early.ok, false)
  assert.equal(early.failure.status, 429)
  const middle = await I.bufferedCompletion(streamResponse([['output', { response: 'partial' }], ['error', { message: 'insufficient quota' }]]), 'Demo')
  assert.equal(middle.ok, false)
  assert.equal(middle.failure.status, 429)
  assert.equal(middle.failure.code, 'QUOTA')
})

test('streaming cancellation propagates AbortError and cancels the upstream reader', async () => {
  let cancelled = false
  const encoder = new TextEncoder()
  const slow = new ReadableStream({
    start(controller) { controller.enqueue(encoder.encode(sseEvent('output', { response: 'first' }))) },
    cancel() { cancelled = true },
  })
  const controller = new AbortController()
  const result = await I.streamCompletion(slow, 'Demo', { signal: controller.signal, ...options })
  assert.equal(result.ok, true)
  controller.abort()
  await assert.rejects(async () => {
    const reader = result.response.body.getReader()
    for (;;) { const next = await reader.read(); if (next.done) break }
  }, error => error.name === 'AbortError')
  for (let i = 0; i < 20 && !cancelled; i++) await new Promise(resolve => setTimeout(resolve, 5))
  assert.equal(cancelled, true)
  let preCancelled = false
  const unsent = new ReadableStream({ start() {}, cancel() { preCancelled = true } })
  const already = new AbortController()
  already.abort()
  await assert.rejects(() => I.streamCompletion(unsent, 'Demo', { signal: already.signal }), error => error.name === 'AbortError')
  for (let i = 0; i < 20 && !preCancelled; i++) await new Promise(resolve => setTimeout(resolve, 5))
  assert.equal(preCancelled, true)
})
