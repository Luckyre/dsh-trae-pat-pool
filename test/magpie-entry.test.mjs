import test from 'node:test'
import assert from 'node:assert/strict'
import * as magpie from '../lib/magpie.mjs'
import {
  EXCHANGE_PATH, CATALOG_PATH, CHAT_PATH, CHECK_LOGIN_PATH,
  fakeJwt, exchangeAnswer, jsonAnswer, recordingFetch, streamResponse,
  catalogPayload, parseSse,
} from './_magpie-helpers.mjs'

const { plugin, _internal: I } = magpie
const LIVE_MODEL = { id: 'Synthetic Live', max: true }
const LIVE_KEY = 'synthetic-live__max'
const CREDENTIAL = (syntheticCredential) => ({ type: 'api', key: syntheticCredential })
const getAuth = (syntheticCredential) => async () => CREDENTIAL(syntheticCredential)
const jsonHeaders = { 'content-type': 'application/json' }
const SESSION_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function chatRequest(overrides = {}) {
  return { model: 'Synthetic Live', stream: true, messages: [{ role: 'user', content: 'Hello' }], ...overrides }
}

function withGlobalFetch(fn, run) {
  const before = globalThis.fetch
  globalThis.fetch = fn
  return Promise.resolve().then(run).finally(() => { globalThis.fetch = before })
}

async function ask(account, syntheticCredential, raw, sessionId) {
  const headers = { authorization: 'Bearer ' + syntheticCredential, 'content-type': 'application/json' }
  if (sessionId !== undefined) headers[I.internalSessionHeader] = sessionId
  return await account.fetch('https://ignored.invalid/v1/chat/completions', { method: 'POST', headers, body: JSON.stringify(raw) })
}

test('module exports only plugin and hooks fill defaults without overriding user config', async () => {
  assert.deepEqual(Object.entries(magpie).filter(([, value]) => typeof value === 'function').map(([name]) => name), ['plugin'])
  const hooks = await plugin()
  assert.deepEqual(Object.keys(hooks).sort(), ['auth', 'chat.headers', 'config', 'provider'])
  const fresh = {}
  assert.strictEqual(hooks.config(fresh), fresh)
  const provider = fresh.provider[I.providerID]
  assert.equal(provider.name, 'Trae Enterprise (PAT)')
  assert.equal(provider.npm, '@ai-sdk/openai-compatible')
  assert.equal(provider.api, I.TRAE_HOST)
  assert.deepEqual(Object.keys(provider.models).sort(), I.TRAE_ROUTES.map(route => route.id).sort())
  for (const route of I.TRAE_ROUTES) {
    const model = provider.models[route.id]
    assert.equal(model.reasoning, route.efforts.length > 0)
    assert.equal(model.tool_call, true)
    assert.equal(model.attachment, route.multimodal)
    assert.deepEqual(Object.keys(model.variants), [...route.efforts])
    for (const effort of route.efforts) assert.equal(model.variants[effort].reasoning_effort, effort)
  }
  const existing = { name: 'My Trae', api: 'https://custom.invalid', models: { only: { id: 'only' } } }
  const user = { provider: { [I.providerID]: existing, other: { untouched: true } } }
  const returned = hooks.config(user)
  assert.strictEqual(returned, user)
  assert.strictEqual(returned.provider[I.providerID], existing)
  assert.strictEqual(returned.provider.other.untouched, true)
  assert.equal(hooks.auth.provider, I.providerID)
  assert.equal(typeof hooks.auth.loader, 'function')
  assert.equal(typeof hooks.auth.usage, 'function')
  assert.ok(hooks.auth.methods.some(method => method.type === 'api'))
  assert.equal(hooks.provider.id, I.providerID)
  const out = { headers: { keep: 'yes' } }
  await hooks['chat.headers']({ sessionID: '  host session 42  ' }, out)
  assert.deepEqual(out.headers, { keep: 'yes', [I.internalSessionHeader]: '  host session 42  ' })
  const blank = { headers: {} }
  await hooks['chat.headers']({}, blank)
  assert.equal(blank.headers[I.internalSessionHeader], '')
  await hooks['chat.headers'](undefined, { headers: {} })
})

test('loader streams OpenAI chunks through Trae without forwarding SDK credentials or host headers', async () => {
  const syntheticCredential = 'synthetic-pat-stream-never-forward'
  const jwt = fakeJwt('stream-jwt', { email: 'synthetic@example.invalid' })
  const mock = recordingFetch(async (call) => {
    if (call.path === EXCHANGE_PATH) return exchangeAnswer(jwt)
    if (call.path === CATALOG_PATH) return jsonAnswer(catalogPayload([LIVE_MODEL]))
    if (call.path === CHAT_PATH) return streamResponse([
      ['output', { response: 'Hello ' }],
      ['output', { reasoning_content: 'thinking' }],
      ['output', { response: 'Magpie' }],
      ['token_usage', { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 }],
      ['done', { finish_reason: 'stop' }],
    ], { 'content-length': '9876', 'content-encoding': 'identity' })
    throw new Error('unexpected path ' + call.path)
  })
  const hooks = await plugin()
  await withGlobalFetch(mock.fn, async () => {
    const loaded = hooks.auth.loader(getAuth(syntheticCredential))
    assert.equal(loaded.baseURL, I.TRAE_HOST)
    assert.equal(typeof loaded.fetch, 'function')
    assert.equal('apiKey' in loaded, false)
    assert.equal('headers' in loaded, false)
    const res = await loaded.fetch('https://ignored.invalid/v1/chat/completions', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + syntheticCredential, 'content-type': 'application/json', cookie: 'private-cookie', 'x-other-host-header': 'drop-me', [I.internalSessionHeader]: 'host-session-42' },
      body: JSON.stringify(chatRequest({ reasoning_effort: 'high' })),
    })
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type'), 'text/event-stream; charset=utf-8')
    assert.equal(res.headers.get('cache-control'), 'no-cache')
    assert.equal(res.headers.get('content-length'), null)
    assert.equal(res.headers.get('content-encoding'), null)
    const events = parseSse(await res.text())
    assert.equal(events.at(-1), '[DONE]')
    const chunks = events.slice(0, -1)
    assert.ok(chunks.every(chunk => chunk.object === 'chat.completion.chunk' && chunk.model === 'Synthetic Live'))
    assert.ok(chunks.every(chunk => chunk.id === chunks[0].id && chunk.created === chunks[0].created))
    assert.deepEqual(chunks[0].choices[0].delta, { role: 'assistant', content: '' })
    const deltas = chunks.map(chunk => chunk.choices[0].delta)
    assert.equal(deltas.map(delta => delta.content || '').join(''), 'Hello Magpie')
    assert.ok(deltas.some(delta => delta.reasoning_content === 'thinking'))
    const final = chunks.at(-1)
    assert.deepEqual(final.choices[0], { index: 0, delta: {}, finish_reason: 'stop' })
    assert.deepEqual(final.usage, { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 })
  })
  assert.deepEqual(mock.calls.map(call => call.path), [EXCHANGE_PATH, CATALOG_PATH, CHAT_PATH])
  const exchange = mock.calls[0]
  assert.equal(exchange.headers.authorization, undefined)
  assert.equal(exchange.body.RefreshToken, syntheticCredential)
  for (const call of mock.calls.slice(1)) {
    assert.equal(call.headers.authorization, 'Cloud-IDE-JWT ' + jwt)
    assert.ok(!Object.values(call.headers).some(value => value.includes(syntheticCredential)))
    for (const value of Object.values(call.headers)) {
      assert.ok(!value.includes('private-cookie') && !value.includes('drop-me'))
    }
  }
  const chat = mock.calls[2]
  assert.equal(chat.headers.accept, 'text/event-stream')
  assert.equal(chat.headers.cookie, undefined)
  assert.equal(chat.headers['x-other-host-header'], undefined)
  assert.equal(chat.headers[I.internalSessionHeader], undefined)
  assert.equal(chat.body.model_name, LIVE_KEY)
  assert.equal(chat.body.config_name, 'synthetic-live')
  // Upstream supplies an explicit __max key, so no Max strategy marker is sent.
  assert.equal(chat.body.model_auto_selection, undefined)
  assert.equal(chat.body.context_window_size, undefined)
  assert.equal(chat.body.custom_model.reasoning_effort, 'high')
  assert.equal(chat.body.reasoning_effort_level, 'high')
  assert.match(chat.body.session_id, SESSION_UUID)
  assert.equal(chat.body.conversation_id, chat.body.session_id)
  assert.notEqual(chat.body.session_id, 'host-session-42')
  assert.deepEqual(chat.body.messages, [{ role: 'user', content: [{ type: 'text', text: 'Hello' }] }])
  assert.ok(!JSON.stringify(chat.body).includes(syntheticCredential))
})

test('JWT and catalog caches are per account and session hashes bind host session, account, route and effort', async () => {
  const patA = 'synthetic-pat-account-alpha'
  const patB = 'synthetic-pat-account-beta'
  const jwtA = fakeJwt('account-alpha-jwt')
  const jwtB = fakeJwt('account-beta-jwt')
  const mock = recordingFetch(async (call) => {
    if (call.path === EXCHANGE_PATH) return exchangeAnswer(call.body.RefreshToken === patA ? jwtA : jwtB)
    if (call.path === CATALOG_PATH) return jsonAnswer(catalogPayload([LIVE_MODEL]))
    if (call.path === CHAT_PATH) return streamResponse([['output', { response: 'ok' }], ['done', { finish_reason: 'stop' }]])
    throw new Error('unexpected path ' + call.path)
  })
  const alpha = I.createMagpieAccount({ getAuth: getAuth(patA), fetchImpl: mock.fn })
  const beta = I.createMagpieAccount({ getAuth: getAuth(patB), fetchImpl: mock.fn })
  async function complete(account, syntheticCredential, effort, sessionId) {
    const raw = chatRequest(effort ? { reasoning_effort: effort } : {})
    const res = await ask(account, syntheticCredential, raw, sessionId)
    assert.equal(res.status, 200)
    await res.text()
  }
  await complete(alpha, patA, 'high', '  session-alpha  ')
  await complete(alpha, patA, 'high', 'session-alpha')
  await complete(alpha, patA, 'low', 'session-alpha')
  await complete(beta, patB, 'high', 'session-alpha')
  const exchanges = mock.calls.filter(call => call.path === EXCHANGE_PATH)
  const catalogs = mock.calls.filter(call => call.path === CATALOG_PATH)
  const chats = mock.calls.filter(call => call.path === CHAT_PATH)
  assert.equal(exchanges.length, 2)
  assert.deepEqual(exchanges.map(call => call.body.RefreshToken), [patA, patB])
  assert.equal(catalogs.length, 2)
  assert.deepEqual(catalogs.map(call => call.headers.authorization), ['Cloud-IDE-JWT ' + jwtA, 'Cloud-IDE-JWT ' + jwtB])
  assert.equal(chats.length, 4)
  assert.deepEqual(chats.map(call => call.headers.authorization), ['Cloud-IDE-JWT ' + jwtA, 'Cloud-IDE-JWT ' + jwtA, 'Cloud-IDE-JWT ' + jwtA, 'Cloud-IDE-JWT ' + jwtB])
  for (const call of mock.calls.slice(1)) {
    for (const value of Object.values(call.headers)) assert.ok(!value.includes(patA) && !value.includes(patB))
  }
  const bodies = chats.map(call => call.body)
  for (const body of bodies) {
    assert.match(body.session_id, SESSION_UUID)
    assert.equal(body.conversation_id, body.session_id)
    assert.equal(body.model_name, LIVE_KEY)
  }
  assert.equal(bodies[0].session_id, bodies[1].session_id)
  assert.notEqual(bodies[0].session_id, bodies[2].session_id)
  assert.notEqual(bodies[0].session_id, bodies[3].session_id)
  assert.equal(bodies[0].custom_model.reasoning_effort, 'high')
  assert.equal(bodies[2].custom_model.reasoning_effort, 'low')
  assert.equal(bodies[3].custom_model.reasoning_effort, 'high')
})

test('a catalog 401 refreshes this account once and chat uses the refreshed JWT', async () => {
  let exchanges = 0
  let catalogs = 0
  const jwt1 = fakeJwt('catalog-jwt-1')
  const jwt2 = fakeJwt('catalog-jwt-2')
  const mock = recordingFetch(async (call) => {
    if (call.path === EXCHANGE_PATH) {
      exchanges += 1
      return exchangeAnswer(exchanges === 1 ? jwt1 : jwt2)
    }
    if (call.path === CATALOG_PATH) {
      catalogs += 1
      return catalogs === 1 ? new Response('unauthorized', { status: 401 }) : jsonAnswer(catalogPayload([LIVE_MODEL]))
    }
    if (call.path === CHAT_PATH) return streamResponse([['output', { response: 'fresh-jwt-ok' }], ['done', { finish_reason: 'stop' }]])
    throw new Error('unexpected path ' + call.path)
  })
  const account = I.createMagpieAccount({ getAuth: getAuth('synthetic-pat-catalog-refresh'), fetchImpl: mock.fn })
  const res = await ask(account, 'synthetic-pat-catalog-refresh', chatRequest())
  assert.equal(res.status, 200)
  assert.ok((await res.text()).includes('fresh-jwt-ok'))
  assert.equal(exchanges, 2)
  assert.equal(catalogs, 2)
  const catalogCalls = mock.calls.filter(call => call.path === CATALOG_PATH)
  const chatCalls = mock.calls.filter(call => call.path === CHAT_PATH)
  assert.deepEqual(catalogCalls.map(call => call.headers.authorization), ['Cloud-IDE-JWT ' + jwt1, 'Cloud-IDE-JWT ' + jwt2])
  assert.equal(chatCalls.length, 1)
  assert.equal(chatCalls[0].headers.authorization, 'Cloud-IDE-JWT ' + jwt2)
})

test('a chat 401 refreshes the same account once and replays the identical payload', async () => {
  let exchanges = 0
  let chats = 0
  const jwt1 = fakeJwt('chat-jwt-1')
  const jwt2 = fakeJwt('chat-jwt-2')
  const mock = recordingFetch(async (call) => {
    if (call.path === EXCHANGE_PATH) {
      exchanges += 1
      return exchangeAnswer(exchanges === 1 ? jwt1 : jwt2)
    }
    if (call.path === CATALOG_PATH) return jsonAnswer(catalogPayload([LIVE_MODEL]))
    if (call.path === CHAT_PATH) {
      chats += 1
      if (chats === 1) return new Response(JSON.stringify({ message: 'token expired' }), { status: 401, headers: jsonHeaders })
      return streamResponse([['output', { response: 'after-refresh' }], ['done', { finish_reason: 'stop' }]])
    }
    throw new Error('unexpected path ' + call.path)
  })
  const account = I.createMagpieAccount({ getAuth: getAuth('synthetic-pat-chat-refresh'), fetchImpl: mock.fn })
  const res = await ask(account, 'synthetic-pat-chat-refresh', chatRequest({ reasoning_effort: 'high' }))
  assert.equal(res.status, 200)
  assert.ok((await res.text()).includes('after-refresh'))
  assert.equal(exchanges, 2)
  assert.equal(chats, 2)
  const chatCalls = mock.calls.filter(call => call.path === CHAT_PATH)
  assert.deepEqual(chatCalls.map(call => call.headers.authorization), ['Cloud-IDE-JWT ' + jwt1, 'Cloud-IDE-JWT ' + jwt2])
  assert.equal(chatCalls[0].bodyText, chatCalls[1].bodyText)
})

test('a persistent 403 refreshes at most once, then fails as authentication without another PAT', async () => {
  let exchanges = 0
  const jwt1 = fakeJwt('denied-jwt-1')
  const jwt2 = fakeJwt('denied-jwt-2')
  const mock = recordingFetch(async (call) => {
    if (call.path === EXCHANGE_PATH) {
      exchanges += 1
      return exchangeAnswer(exchanges === 1 ? jwt1 : jwt2)
    }
    if (call.path === CATALOG_PATH) return jsonAnswer(catalogPayload([LIVE_MODEL]))
    if (call.path === CHAT_PATH) return new Response(JSON.stringify({ message: 'forbidden by model' }), { status: 403, headers: jsonHeaders })
    throw new Error('unexpected path ' + call.path)
  })
  const syntheticCredential = 'synthetic-pat-denied'
  const account = I.createMagpieAccount({ getAuth: getAuth(syntheticCredential), fetchImpl: mock.fn })
  const res = await ask(account, syntheticCredential, chatRequest())
  assert.equal(res.status, 403)
  assert.match(res.headers.get('content-type'), /application\/json/)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  const body = await res.json()
  assert.deepEqual(body.error, { message: 'forbidden by model', type: 'authentication_error', param: null, code: 'AUTH' })
  assert.equal(exchanges, 2)
  const chats = mock.calls.filter(call => call.path === CHAT_PATH)
  assert.equal(chats.length, 2)
  assert.deepEqual(chats.map(call => call.headers.authorization), ['Cloud-IDE-JWT ' + jwt1, 'Cloud-IDE-JWT ' + jwt2])
  assert.equal(mock.calls.filter(call => call.path === EXCHANGE_PATH).every(call => call.body.RefreshToken === syntheticCredential), true)
})

test('early stream errors are non-2xx, late errors are SSE error chunks, and raw upstream text is not echoed', async () => {
  let chats = 0
  const mock = recordingFetch(async (call) => {
    if (call.path === EXCHANGE_PATH) return exchangeAnswer(fakeJwt('errors-jwt'))
    if (call.path === CATALOG_PATH) return jsonAnswer(catalogPayload([LIVE_MODEL]))
    if (call.path === CHAT_PATH) {
      chats += 1
      if (chats === 1) return streamResponse([['error', { message: 'rate limit exceeded' }]])
      if (chats === 2) return streamResponse([['output', { response: 'partial' }], ['error', { message: 'insufficient quota' }]])
      if (chats === 3) return new Response('<html>upstream-secret-abc</html>', { status: 502, headers: { 'content-type': 'text/html' } })
    }
    throw new Error('unexpected path ' + call.path)
  })
  const syntheticCredential = 'synthetic-pat-errors'
  const account = I.createMagpieAccount({ getAuth: getAuth(syntheticCredential), fetchImpl: mock.fn })
  const early = await ask(account, syntheticCredential, chatRequest())
  assert.equal(early.status, 429)
  assert.match(early.headers.get('content-type'), /application\/json/)
  assert.deepEqual((await early.json()).error, { message: 'rate limit exceeded', type: 'rate_limit_error', param: null, code: 'RATE_LIMIT' })
  const late = await ask(account, syntheticCredential, chatRequest())
  assert.equal(late.status, 200)
  assert.equal(late.headers.get('content-type'), 'text/event-stream; charset=utf-8')
  const events = parseSse(await late.text())
  assert.equal(events.includes('[DONE]'), false)
  assert.equal(events.at(-1).error.code, 'QUOTA')
  assert.equal(events.at(-1).error.type, 'rate_limit_error')
  assert.ok(events.slice(0, -1).some(event => event.choices && event.choices[0].delta.content === 'partial'))
  const opaque = await ask(account, syntheticCredential, chatRequest())
  assert.equal(opaque.status, 502)
  const opaqueText = await opaque.text()
  assert.deepEqual(JSON.parse(opaqueText).error, { message: 'Trae 上游返回 HTTP 502', type: 'api_error', param: null, code: 'SERVER' })
  assert.equal(opaqueText.includes('upstream-secret-abc'), false)
  const unknown = await ask(account, syntheticCredential, chatRequest({ model: 'No Such Model' }))
  assert.equal(unknown.status, 404)
  const unknownBody = await unknown.json()
  assert.equal(unknownBody.error.code, 'MODEL_NOT_FOUND')
  assert.ok(unknownBody.error.message.includes('No Such Model'))
  assert.equal(chats, 3)
})

test('buffered requests return one chat.completion and discard upstream transport headers', async () => {
  const jwt = fakeJwt('buffered-jwt')
  const mock = recordingFetch(async (call) => {
    if (call.path === EXCHANGE_PATH) return exchangeAnswer(jwt)
    if (call.path === CATALOG_PATH) return jsonAnswer(catalogPayload([LIVE_MODEL]))
    if (call.path === CHAT_PATH) return streamResponse([
      ['output', { reasoning_content: 'Think ', response: 'Hello ' }],
      ['output', { response: 'world' }],
      ['token_usage', { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 }],
      ['done', { finish_reason: 'max_tokens' }],
    ], { 'content-length': '7777', 'content-encoding': 'identity' })
    throw new Error('unexpected path ' + call.path)
  })
  const syntheticCredential = 'synthetic-pat-buffered'
  const account = I.createMagpieAccount({ getAuth: getAuth(syntheticCredential), fetchImpl: mock.fn })
  const res = await ask(account, syntheticCredential, chatRequest({ stream: false }))
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8')
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.equal(res.headers.get('content-length'), null)
  assert.equal(res.headers.get('content-encoding'), null)
  const completion = await res.json()
  assert.equal(completion.object, 'chat.completion')
  assert.equal(completion.model, 'Synthetic Live')
  assert.match(completion.id, /^chatcmpl-/)
  assert.deepEqual(completion.choices, [{
    index: 0,
    message: { role: 'assistant', content: 'Hello world', reasoning_content: 'Think ' },
    finish_reason: 'length',
  }])
  assert.deepEqual(completion.usage, { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 })
  const chat = mock.calls.find(call => call.path === CHAT_PATH)
  assert.equal(chat.headers.accept, 'application/json')
  assert.equal(chat.headers.authorization, 'Cloud-IDE-JWT ' + jwt)
  assert.equal(chat.body.model_name, LIVE_KEY)
})

test('provider.models replaces built-ins only from a live catalog, preserves costs, and returns the given reference on failure', async () => {
  const syntheticCredential = 'synthetic-pat-catalog-hook'
  const mock = recordingFetch(async (call) => {
    if (call.path === EXCHANGE_PATH) return exchangeAnswer(fakeJwt('models-jwt'))
    if (call.path === CATALOG_PATH) return jsonAnswer(catalogPayload([LIVE_MODEL]))
    throw new Error('unexpected path ' + call.path)
  })
  const cost = { input: 1.5, output: 2.5, cache: { read: 0.1, write: 0.2 } }
  const given = { models: { 'Synthetic Live': { id: 'Synthetic Live', name: 'User display', cost }, 'User Only': { id: 'User Only', name: 'Mine' } } }
  const hooks = await plugin()
  const live = await withGlobalFetch(mock.fn, () => hooks.provider.models(given, { auth: CREDENTIAL(syntheticCredential) }))
  assert.notStrictEqual(live, given.models)
  assert.deepEqual(Object.keys(live), ['Synthetic Live'])
  const model = live['Synthetic Live']
  assert.equal(model.id, 'Synthetic Live')
  assert.equal(model.name, 'Synthetic Live')
  assert.strictEqual(model.cost, cost)
  assert.deepEqual(model.api, { id: LIVE_KEY, url: I.TRAE_HOST, npm: '@ai-sdk/openai-compatible' })
  assert.deepEqual(model.limit, { context: 222000, output: 12346 })
  assert.deepEqual(model.capabilities, { temperature: true, reasoning: true, toolcall: true, attachment: true, input: { text: true, image: true }, output: { text: true } })
  assert.deepEqual(Object.keys(model.variants), ['low', 'high'])
  assert.equal(model.variants.high.reasoning_effort, 'high')
  assert.deepEqual(mock.calls.map(call => call.path), [EXCHANGE_PATH, CATALOG_PATH])
  const failed = recordingFetch(async (call) => {
    if (call.path === EXCHANGE_PATH) return exchangeAnswer(fakeJwt('models-failure-jwt'))
    if (call.path === CATALOG_PATH) return new Response('catalog unavailable', { status: 503 })
    throw new Error('unexpected path ' + call.path)
  })
  const fallback = await I.fetchMagpieModels(given, { auth: CREDENTIAL(syntheticCredential), fetchImpl: failed.fn })
  assert.strictEqual(fallback, given.models)
  assert.deepEqual(failed.calls.map(call => call.path), [EXCHANGE_PATH, CATALOG_PATH])
  const noCredential = recordingFetch(async () => { throw new Error('must not be called without a credential') })
  const missing = await I.fetchMagpieModels(given, { fetchImpl: noCredential.fn })
  assert.strictEqual(missing, given.models)
  assert.equal(noCredential.calls.length, 0)
})

test('auth.usage reads the current account real quota and omits unknown usage instead of writing zero', async () => {
  const syntheticCredential = 'synthetic-pat-usage'
  const jwt = fakeJwt('usage-jwt', { email: 'quota@example.invalid', username: 'Synthetic User' })
  const futureOne = Date.now() + 86_400_000
  const futureTwo = futureOne + 86_400_000
  const packs = [
    { display_desc: 'Synthetic Pro', entitlement_base_info: { end_time: futureOne, product_type: 1, quota: { basic_usage_limit: 100, basic_usage_amount: 25 } } },
    { display_desc: 'Unknown usage pack', entitlement_base_info: { end_time: futureTwo, product_type: 2, quota: { basic_usage_limit: 200 } } },
  ]
  const mock = recordingFetch(async (call) => {
    if (call.path === EXCHANGE_PATH) return exchangeAnswer(jwt)
    if (call.path === CHECK_LOGIN_PATH) return jsonAnswer({ Data: { AIPayHost: 'https://pay.synthetic.invalid' } })
    if (call.url === 'https://pay.synthetic.invalid/trae/api/v1/pay/ide_user_ent_usage') return jsonAnswer({ data: { is_dollar_usage_billing: false, user_entitlement_pack_list: packs } })
    throw new Error('unexpected path ' + call.url)
  })
  const hooks = await plugin()
  const usage = await withGlobalFetch(mock.fn, () => hooks.auth.usage(getAuth(syntheticCredential), {}, {}))
  assert.equal(usage.error, undefined)
  assert.equal(usage.plan, 'Synthetic Pro · Unknown usage pack')
  assert.equal(usage.user, 'quota@example.invalid')
  assert.equal(usage.until, futureOne)
  assert.equal('balance' in usage, false)
  assert.deepEqual(usage.windows, [
    { name: 'Synthetic Pro', amount: 25, unit: 'credits', limit: 100, used: 25, resetsAt: futureOne },
    { name: 'Unknown usage pack', limit: 200, unit: 'credits', resetsAt: futureTwo },
  ])
  assert.equal('used' in usage.windows[1], false)
  assert.equal('amount' in usage.windows[1], false)
  assert.deepEqual(mock.calls.map(call => call.path), [EXCHANGE_PATH, CHECK_LOGIN_PATH, '/trae/api/v1/pay/ide_user_ent_usage'])
  const quotaCall = mock.calls[2]
  assert.equal(quotaCall.method, 'POST')
  assert.equal(quotaCall.headers.authorization, 'Cloud-IDE-JWT ' + jwt)
  assert.deepEqual(quotaCall.body, { require_usage: true })
  for (const call of mock.calls.slice(1)) assert.equal(call.headers.authorization.includes(syntheticCredential), false)
  const unknown = I.mapQuotaSnapshot({
    limit: null, limitKnown: false, used: null, usageKnown: false, remaining: null, packs: [
      { name: 'Unlimited', limit: null, limitKnown: true, used: 0, usageKnown: false, remaining: null },
      { name: 'Partial', limit: 50, limitKnown: true, used: 10, usageKnown: true, remaining: 40 },
    ], dollars: false, fetchedAt: Date.now(),
  })
  assert.deepEqual(unknown.windows, [{ name: 'Unlimited' }, { name: 'Partial', amount: 10, unit: 'credits', limit: 50, used: 20 }])
})

test('an enterprise seat never presents personal free packs as enterprise quota', async () => {
  const jwt = fakeJwt('enterprise-usage-jwt', { tenant_id: 'tob_synthetic', email: 'enterprise@example.invalid' })
  const mock = recordingFetch(async (call) => {
    if (call.path === EXCHANGE_PATH) return exchangeAnswer(jwt)
    if (call.path === CHECK_LOGIN_PATH) return jsonAnswer({ Data: { AIPayHost: 'https://pay.synthetic.invalid' } })
    if (call.path === '/trae/api/v1/pay/ide_user_ent_usage') return jsonAnswer({ data: { user_entitlement_pack_list: [
      { display_desc: 'Free', entitlement_base_info: { product_type: 0, quota: { basic_usage_limit: 100, basic_usage_amount: 0 } } },
    ] } })
    throw new Error('unexpected path ' + call.url)
  })
  const usage = await I.readMagpieUsage({ getAuth: getAuth('synthetic-pat-enterprise'), fetchImpl: mock.fn })
  assert.equal(usage.user, 'enterprise@example.invalid')
  assert.deepEqual(usage.windows, [])
  assert.equal(usage.error, 'Trae：当前 PAT 属于企业席位，但 Magpie 未配置企业额度控制台，无法读取真实企业额度；公开个人免费包不代表企业额度。')
  for (const key of ['plan', 'until', 'balance']) assert.equal(key in usage, false)
  assert.equal(JSON.stringify(usage).includes('Free'), false)
  assert.equal('used' in usage, false)
})

test('usage failures return an explicit safe error with empty windows, and cancellation stops before fetch', async () => {
  const mock = recordingFetch(async (call) => {
    if (call.path === EXCHANGE_PATH) return exchangeAnswer(fakeJwt('usage-failure-jwt'))
    if (call.path === CHECK_LOGIN_PATH) return jsonAnswer({ Data: { AIPayHost: 'https://pay.synthetic.invalid' } })
    if (call.path.startsWith('/trae/api/')) return new Response('upstream-secret-quota-detail', { status: 503 })
    throw new Error('unexpected path ' + call.path)
  })
  const failed = await I.readMagpieUsage({ getAuth: getAuth('synthetic-pat-usage-failure'), fetchImpl: mock.fn })
  assert.deepEqual(failed, { error: 'Trae 额度查询失败（HTTP 503）', windows: [] })
  assert.equal(JSON.stringify(failed).includes('upstream-secret-quota-detail'), false)
  const quotaCalls = mock.calls.filter(call => call.path.startsWith('/trae/api/'))
  assert.equal(quotaCalls.length, 4)
  assert.deepEqual(quotaCalls.map(call => new URL(call.url).origin), [
    'https://pay.synthetic.invalid', 'https://pay.synthetic.invalid', 'https://api.trae.cn', 'https://api.trae.cn',
  ])
  const missing = await I.readMagpieUsage({ getAuth: async () => undefined, fetchImpl: mock.fn })
  assert.equal(missing.windows.length, 0)
  assert.match(missing.error, /个人访问令牌/)
  assert.ok(!missing.error.includes('synthetic-pat'))
  const controller = new AbortController()
  controller.abort(new Error('stop usage'))
  const untouched = recordingFetch(async () => { throw new Error('must not fetch') })
  const cancelled = await I.readMagpieUsage({ getAuth: getAuth('synthetic-pat-cancelled'), signal: controller.signal, fetchImpl: untouched.fn })
  assert.deepEqual(cancelled, { error: '额度查询已取消', windows: [] })
  assert.equal(untouched.calls.length, 0)
})
