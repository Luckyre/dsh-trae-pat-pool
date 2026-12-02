import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as internals from '../lib/testing.mjs'

const origin = 'https://console.enterprise.trae.cn'
const userInfo = '/cloudide/api/v3/trae/GetUserInfo'
const auth = '/openapi/v1/auth/token'
const quota = '/openapi/v1/quota/query_user_usage_quota'
const details = '/openapi/v1/statistics/session_usage_detail'
const testBearer = 'fixture-only'
const reply = data => Response.json({ code: 0, data })
const token = data => ['fixture', Buffer.from(JSON.stringify({ data })).toString('base64url'), 'fixture'].join('.')
const seat = { token: token({ tob_tenant_id: '101', email: 'pat@example.test' }), credentialVersion: 'version-A', consoleEmail: 'console@example.test' }
const row = { user_id: '501', email: 'pat@example.test', basic_quota: 0, total_excess_quota: 34 }
const response = (data = {}) => reply({ users: [row], pooling_enabled: true, trae_model_quota_type: 'price', quota_granularity: 'all', ...data })
const matched = { status: 'matched', poolingEnabled: true, quotaType: 'price', granularity: 'all', basicLimit: 0, excessLimit: 34 }
const unavailable = { status: 'unavailable' }, unmatched = { status: 'unmatched' }
function fixture(overrides = {}) {
  const settings = { quotaEnabled: true, billingEnabled: false, tenantId: '101', appId: 'fixture-app', secretRef: 'FIXTURE_REF' }
  const state = { secret: 'fixture secret', now: 1000, reads: 0, calls: [] }
  const responses = {
    [userInfo]: () => Response.json({ Data: { UserInfo: { UserID: '501' } } }),
    [auth]: () => reply({ token_type: 'Bearer', access_token: testBearer, expire: 3600 }),
    [quota]: () => response(), ...overrides,
  }
  const api = new internals.TraeEnterpriseQuota({
    settings: () => settings, readSecret: async ref => { assert.equal(ref, settings.secretRef); state.reads++; return state.secret }, now: () => state.now,
    fetch: async (url, init) => {
      assert.equal(new URL(url).origin, origin); assert.equal(init.redirect, 'error'); assert.equal(init.method, 'POST'); assert.ok(init.signal instanceof AbortSignal)
      const path = new URL(url).pathname, headers = new Headers(init.headers), body = JSON.parse(init.body)
      state.calls.push({ path, headers, body }); return responses[path](body)
    },
  })
  return { api, settings, state, responses, paths: () => state.calls.map(c => c.path) }
}

test('disabled and incomplete config perform no upstream reads', async () => {
  const { api, settings, state, paths } = fixture()
  settings.quotaEnabled = false
  assert.equal(await api.quota(seat), undefined)
  assert.deepEqual(await api.billing(seat, 'local-conversation'), unavailable)
  assert.equal(state.reads, 0)
  settings.quotaEnabled = true; settings.appId = ''
  assert.deepEqual(await api.quota(seat), unavailable)
  assert.deepEqual(paths(), [])
})

test('concrete configured tenant must match authenticated PAT, irrespective of console email', async () => {
  const { api, settings, state } = fixture()
  for (const [tenantId, claims] of [['101', { tob_tenant_id: '102' }], ['101', { tenant_id: 'tob_online' }], ['tob_online', { tob_tenant_id: 'tob_online' }], ['101', {}]]) {
    settings.tenantId = tenantId
    assert.notEqual((await api.quota({ ...seat, token: token(claims) })).status, 'matched')
  }
  assert.deepEqual(state.calls, []); assert.equal(state.reads, 0)
})

test('only vendor-verified PAT member ID is requested; wrong and missing users return no enterprise information', async () => {
  const { api, state, responses } = fixture()
  assert.deepEqual(await api.quota(seat), matched)
  const [verified, exchange, query] = state.calls
  assert.equal(verified.path, userInfo); assert.equal(verified.headers.get('x-cloudide-token'), seat.token); assert.equal(verified.headers.get('authorization'), null)
  assert.equal(exchange.path, auth); assert.deepEqual(exchange.body, { app_id: 'fixture-app', app_secret: state.secret }); assert.equal(exchange.headers.get('x-cloudide-token'), null)
  assert.equal(query.path, quota); assert.deepEqual(query.body, { user_ids: ['501'] }); assert.equal(query.headers.get('authorization'), `Bearer ${testBearer}`)
  for (const data of [{ users: [{ ...row, user_id: '502', email: seat.consoleEmail }] }, { users: [] }, { users: [row, row] }, { not_found_users: ['501'] }]) {
    responses[quota] = () => response(data)
    assert.deepEqual(await api.quota(seat, true), unmatched)
  }
  responses[quota] = () => response({ quota_granularity: 'per_model', users: [{ ...row, basic_quota: null }] })
  assert.deepEqual(await api.quota(seat, true), { status: 'matched', poolingEnabled: true, quotaType: 'price', granularity: 'per_model' })
})

test('verification, malformed response, API denial and redirects return only safe statuses', async () => {
  for (const [path, fail] of [[userInfo, () => new Response('fixture sensitive text', { status: 401 })], [userInfo, () => Response.json({ Code: 1, Message: 'fixture sensitive text' })], [auth, () => Response.redirect('https://outside.invalid', 307)], [quota, () => { throw new Error('fixture sensitive text') }], [quota, () => Response.json({ code: 1005, message: 'fixture sensitive text' })], [quota, () => response({ users: {} })]]) {
    const { api, paths } = fixture({ [path]: fail })
    assert.deepEqual(await api.quota(seat), unavailable)
    if (path === userInfo) assert.deepEqual(paths(), [userInfo])
    if (path === auth) assert.deepEqual(paths(), [userInfo, auth])
  }
})

test('TTL, refresh, coalescing and credential rotations isolate cached answers', async () => {
  const { api, state, paths } = fixture()
  const results = await Promise.all([api.quota(seat), api.quota(seat), api.quota(seat, true)])
  assert.deepEqual(results, [matched, matched, matched]); assert.deepEqual(paths(), [userInfo, auth, quota])
  await api.quota(seat); assert.equal(paths().length, 3)
  state.now += 61_000; await api.quota(seat); assert.equal(paths().filter(p => p === quota).length, 2)
  await api.quota(seat, true); assert.equal(paths().filter(p => p === quota).length, 3)
  state.secret = 'replacement secret'; await api.quota(seat); assert.equal(paths().filter(p => p === auth).length, 2)
  await api.quota({ ...seat, credentialVersion: 'version-B' }); assert.equal(paths().filter(p => p === quota).length, 5)
  state.secret = undefined; assert.deepEqual(await api.quota(seat), unavailable)
})

test('reset suppresses an old response still in flight', async () => {
  let entered, finish
  const started = new Promise(resolve => { entered = resolve })
  const { api } = fixture({ [quota]: () => { entered(); return new Promise(resolve => { finish = resolve }) } })
  const pending = api.quota(seat); await started; api.reset(); finish(response())
  assert.deepEqual(await pending, unavailable)
})

test('session statistics independently require a bound seat and reduce raw data before return', async () => {
  const { api, settings, paths, state } = fixture({ [details]: () => reply({ items: [{ session_id: 'conversation', user_id: '501', consumption_source: 'mixed', model_call_count: 2, departments: ['private'] }] }) })
  settings.quotaEnabled = false; settings.billingEnabled = true
  assert.deepEqual(await api.billing({ ...seat, credentialVersion: null }, 'conversation'), unavailable)
  assert.deepEqual(await api.billing(seat, ''), unavailable); assert.deepEqual(paths(), [])
  assert.deepEqual(await api.billing(seat, 'conversation'), { status: 'matched', sources: ['mixed'], modelCalls: 2 })
  assert.deepEqual(paths(), [userInfo, auth, details]); assert.deepEqual(state.calls[2].body, { session_ids: ['conversation'] })
})

test('normal host routes bind quota to PAT-only seat and billing to the locally completed request and current version', async t => {
  const routes = new Map(), handlers = new Map(), calls = []
  const makeJwt = tag => ['eyJmaXh0dXJlIjoxfQ', Buffer.from(JSON.stringify({ exp: 4102444800, data: { tob_tenant_id: '101', tag } })).toString('base64url'), 'fixture'].join('.')
  const secrets = { TRAE_PAT: makeJwt('before'), FIXTURE_REF: 'fixture-only' }
  const home = process.env.DSH_HOME, previous = globalThis.fetch
  process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'enterprise-route-'))
  t.after(() => { globalThis.fetch = previous; if (home === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = home })
  let adapter, conversation, waitForChat
  globalThis.fetch = async (url, init) => {
    const path = new URL(url).pathname
    calls.push(path)
    if (path.endsWith('/llm_raw_chat')) {
      if (waitForChat) await waitForChat()
      return new Response('event: output\ndata: {"response":"OK"}\n\nevent: done\ndata: {}\n\n')
    }
    if (path === userInfo) return Response.json({ Data: { UserInfo: { UserID: '501' } } })
    if (path === auth) return reply({ token_type: 'Bearer', access_token: testBearer, expire: 7200 })
    if (path === quota) return response()
    if (path === details) {
      assert.deepEqual(JSON.parse(init.body), { session_ids: [conversation] })
      return reply({ items: [{ session_id: conversation, user_id: '501', consumption_source: 'pay_go' }] })
    }
    return new Response('personal quota unavailable', { status: 403 })
  }
  const base = { catalogSource: 'builtin', reportCue: false, suggestions: false, enterpriseQuotaEnabled: true, enterpriseSessionBilling: true, enterpriseAppId: 'fixture-app', enterpriseTenantId: '101', enterpriseAppSecretEnv: 'FIXTURE_REF', seats: [{ pat: 'TRAE_PAT', name: 'synthetic' }] }
  internals.apply({
    logger: { info() {}, warn() {} }, effect() {}, on: (event, handler) => handlers.set(event, handler),
    get: service => service === 'credentials' ? { resolve: async key => ({ value: secrets[key] }) } : undefined,
    inject: (deps, callback) => { if (deps.includes('connection')) callback({ connection: { fetch: { register: route => routes.set(route.path, route.fetch) } } }) },
    fiber: { entry: { options: { id: 'trae-pat-pool' } } }, llm: { registerAdapter: (_routes, value) => { adapter = value }, registerConfigurableProviders() {} },
  }, internals.Config(base))
  const request = async (route, search) => (await routes.get(route)(new Request('http://local.test' + route + search))).json()
  const bill = session => request(internals.SESSION_ROUTE, `?session=${session}&view=billing&conversation=ignore-this-value`)
  assert.deepEqual(await bill('never-seen'), { ok: true, value: unavailable })
  const rowResult = await request(internals.QUOTA_ROUTE, '?seat=TRAE_PAT')
  assert.deepEqual(rowResult.value?.enterpriseQuota, matched)
  let enter, finish
  const started = new Promise(resolve => { enter = resolve })
  waitForChat = () => { enter(); return new Promise(resolve => { finish = resolve }) }
  const chat = async model => { for await (const _ of adapter.stream({ model, sessionId: 's', tools: [{ name: 'dummy', parameters: {} }], messages: [{ role: 'user', content: [{ type: 'text', text: 'Hello' }] }] })) {} }
  // The older request reaches its model selection after the newer one completed.
  const originalCatalog = adapter.catalog.bind(adapter)
  let signalCatalogEntry, resumeCatalog
  const catalogEntered = new Promise(resolve => { signalCatalogEntry = resolve })
  const releaseCatalog = new Promise(resolve => { resumeCatalog = resolve })
  adapter.catalog = async (...args) => { adapter.catalog = originalCatalog; signalCatalogEntry(); await releaseCatalog; return originalCatalog(...args) }
  const older = chat('Kimi-K3'); await catalogEntered
  const newer = chat('GLM-5.3')
  await started
  assert.deepEqual(await bill('s'), { ok: true, value: unavailable }); assert.ok(!calls.includes(details))
  finish(); await newer
  conversation = adapter.sessionInfo('s')?.conversation
  assert.ok(conversation)
  waitForChat = undefined; resumeCatalog(); await older
  assert.notEqual(adapter.sessionInfo('s')?.conversation, conversation)
  const usage = (await request(internals.SESSION_ROUTE, '?session=s&view=usage')).value.request
  const marked = (id, version) => request(internals.SESSION_ROUTE, `?session=s&view=billing&requestId=${id}&credentialVersion=${version}`)
  assert.deepEqual(await marked('stale', usage.credentialVersion), { ok: true, value: unavailable }); assert.ok(!calls.includes(details))
  assert.deepEqual(await marked(usage.requestId, 'stale'), { ok: true, value: unavailable }); assert.ok(!calls.includes(details))
  assert.deepEqual(await marked(usage.requestId, usage.credentialVersion), { ok: true, value: { status: 'matched', sources: ['pay_go'] } })
  const seen = calls.filter(path => path === details).length
  secrets.TRAE_PAT = makeJwt('rotated')
  assert.deepEqual(await bill('s'), { ok: true, value: unavailable }); assert.equal(calls.filter(path => path === details).length, seen)
})
