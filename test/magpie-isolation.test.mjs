/** Cross-account, cross-host and dependency isolation for the Magpie entry. */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, copyFile, writeFile, readFile, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import * as magpie from '../lib/magpie.mjs'
import {
  EXCHANGE_PATH, CATALOG_PATH, CHAT_PATH, fakeJwt, exchangeAnswer, jsonAnswer,
  recordingFetch, streamResponse, catalogPayload,
} from './_magpie-helpers.mjs'

const { _internal: I } = magpie
const LIVE_MODEL = { id: 'Synthetic Live', max: true }
const LIVE_KEY = 'synthetic-live__max'
const CREDENTIAL = syntheticCredential => ({ type: 'api', key: syntheticCredential })
const getAuth = syntheticCredential => async () => CREDENTIAL(syntheticCredential)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const ROOT = fileURLToPath(new URL('../', import.meta.url))

function chatRequest(overrides = {}) {
  return { model: 'Synthetic Live', stream: true, messages: [{ role: 'user', content: 'Hello' }], ...overrides }
}

async function ask(account, syntheticCredential, raw, extraHeaders = {}) {
  return await account.fetch('https://ignored.invalid/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + syntheticCredential, 'content-type': 'application/json', ...extraHeaders },
    body: JSON.stringify(raw),
  })
}

test('a rejected account credential never poisons another account JWT, catalog, chat or error state', async () => {
  const patA = 'synthetic-pat-isolated-rejected-account'
  const patB = 'synthetic-pat-isolated-healthy-account'
  const jwtB = fakeJwt('isolated-healthy-jwt')
  let catalogsB = 0
  let chatsB = 0
  const mock = recordingFetch(async call => {
    if (call.path === EXCHANGE_PATH) {
      if (call.body.RefreshToken === patA) return jsonAnswer({ error: 'credential rejected' }, 401)
      if (call.body.RefreshToken === patB) return exchangeAnswer(jwtB)
      throw new Error('unexpected credential')
    }
    if (call.path === CATALOG_PATH) {
      assert.equal(call.headers.authorization, 'Cloud-IDE-JWT ' + jwtB)
      catalogsB += 1
      return jsonAnswer(catalogPayload([LIVE_MODEL]))
    }
    if (call.path === CHAT_PATH) {
      assert.equal(call.headers.authorization, 'Cloud-IDE-JWT ' + jwtB)
      chatsB += 1
      return streamResponse([['output', { response: 'healthy-' + chatsB }], ['done', { finish_reason: 'stop' }]])
    }
    throw new Error('unexpected path ' + call.path)
  })
  const alpha = I.createMagpieAccount({ getAuth: getAuth(patA), fetchImpl: mock.fn })
  const beta = I.createMagpieAccount({ getAuth: getAuth(patB), fetchImpl: mock.fn })
  const rejected = await ask(alpha, patA, chatRequest())
  assert.equal(rejected.status, 401)
  const rejectedText = await rejected.text()
  assert.equal(JSON.parse(rejectedText).error.code, 'AUTH')
  assert.ok(!rejectedText.includes(patA))
  assert.equal(chatsB, 0)
  for (const expected of ['healthy-1', 'healthy-2']) {
    const healthy = await ask(beta, patB, chatRequest(), { [I.internalSessionHeader]: 'shared-session' })
    assert.equal(healthy.status, 200)
    assert.ok((await healthy.text()).includes(expected))
  }
  assert.deepEqual(mock.calls.filter(call => call.path === EXCHANGE_PATH).map(call => call.body.RefreshToken), [patA, patB])
  assert.equal(catalogsB, 1)
  assert.equal(chatsB, 2)
})

test('a failed catalog stays inside that account while another account and that account builtin fallback remain usable', async () => {
  const patA = 'synthetic-pat-isolated-catalog-failure'
  const patB = 'synthetic-pat-isolated-catalog-success'
  const jwtA = fakeJwt('isolated-catalog-a-jwt')
  const jwtB = fakeJwt('isolated-catalog-b-jwt')
  let catalogsA = 0
  let chatsA = 0
  let chatsB = 0
  const mock = recordingFetch(async call => {
    if (call.path === EXCHANGE_PATH) return exchangeAnswer(call.body.RefreshToken === patA ? jwtA : jwtB)
    if (call.path === CATALOG_PATH) {
      if (call.headers.authorization === 'Cloud-IDE-JWT ' + jwtA) {
        catalogsA += 1
        return new Response('private catalog outage detail', { status: 503 })
      }
      assert.equal(call.headers.authorization, 'Cloud-IDE-JWT ' + jwtB)
      return jsonAnswer(catalogPayload([LIVE_MODEL]))
    }
    if (call.path === CHAT_PATH) {
      if (call.headers.authorization === 'Cloud-IDE-JWT ' + jwtA) {
        chatsA += 1
        return streamResponse([['output', { response: 'builtin-route-ok' }], ['done', { finish_reason: 'stop' }]])
      }
      assert.equal(call.headers.authorization, 'Cloud-IDE-JWT ' + jwtB)
      chatsB += 1
      return streamResponse([['output', { response: 'live-route-ok' }], ['done', { finish_reason: 'stop' }]])
    }
    throw new Error('unexpected path ' + call.path)
  })
  const alpha = I.createMagpieAccount({ getAuth: getAuth(patA), fetchImpl: mock.fn })
  const beta = I.createMagpieAccount({ getAuth: getAuth(patB), fetchImpl: mock.fn })
  const unseen = await ask(alpha, patA, chatRequest())
  assert.equal(unseen.status, 404)
  assert.equal(JSON.parse(await unseen.text()).error.code, 'MODEL_NOT_FOUND')
  assert.ok(catalogsA >= 1)
  const live = await ask(beta, patB, chatRequest(), { [I.internalSessionHeader]: 'shared-session' })
  assert.equal(live.status, 200)
  assert.ok((await live.text()).includes('live-route-ok'))
  // A's own catalog is down, but its builtin fallback is still scoped to A and works.
  const builtin = I.TRAE_ROUTES[0]
  const fallback = await ask(alpha, patA, chatRequest({ model: builtin.id }))
  assert.equal(fallback.status, 200)
  assert.ok((await fallback.text()).includes('builtin-route-ok'))
  assert.equal(chatsA, 1)
  assert.equal(chatsB, 1)
  for (const call of mock.calls.filter(call => call.path !== EXCHANGE_PATH)) {
    assert.equal(call.headers[I.internalSessionHeader], undefined)
    for (const value of Object.values(call.headers)) assert.ok(!value.includes(patA) && !value.includes(patB))
  }
})

test('the same PAT derives different stable Magpie and DSH sessions; the internal header is stripped and secrets are not logged', async () => {
  const syntheticCredential = 'synthetic-pat-cross-host-fingerprint-never-log'
  const jwt = fakeJwt('cross-host-jwt-never-log')
  const mock = recordingFetch(async call => {
    if (call.path === EXCHANGE_PATH) return exchangeAnswer(jwt)
    if (call.path === CATALOG_PATH) return jsonAnswer(catalogPayload([LIVE_MODEL]))
    if (call.path === CHAT_PATH) return streamResponse([['output', { response: 'cross-host-ok' }], ['done', { finish_reason: 'stop' }]])
    throw new Error('unexpected path ' + call.path)
  })
  const account = I.createMagpieAccount({ getAuth: getAuth(syntheticCredential), fetchImpl: mock.fn })
  const seen = []
  const originals = {}
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    originals[level] = console[level]
    console[level] = (...args) => {
      seen.push(args.map(value => value instanceof Error ? value.message : typeof value === 'string' ? value : JSON.stringify(value)).join(' '))
    }
  }
  const responses = []
  try {
    for (let turn = 0; turn < 2; turn++) {
      const res = await ask(account, syntheticCredential, chatRequest({ reasoning_effort: 'high' }), {
        [I.internalSessionHeader]: 'shared-host-session', cookie: 'private-cookie', 'x-private-host-header': 'private-value',
      })
      assert.equal(res.status, 200)
      responses.push(await res.text())
    }
  } finally {
    for (const level of Object.keys(originals)) console[level] = originals[level]
  }
  assert.deepEqual(seen, [])
  for (const text of responses) {
    assert.ok(text.includes('cross-host-ok'))
    assert.ok(!text.includes(syntheticCredential) && !text.includes(jwt))
  }
  const chats = mock.calls.filter(call => call.path === CHAT_PATH)
  assert.equal(chats.length, 2)
  const bodies = chats.map(call => call.body)
  assert.equal(bodies[0].session_id, bodies[1].session_id)
  assert.equal(bodies[0].conversation_id, bodies[0].session_id)
  assert.match(bodies[0].session_id, UUID)
  const fingerprint = createHash('sha256').update(syntheticCredential).digest('hex')
  const expectedMagpie = I.magpieConversationUuid({ accountFingerprint: fingerprint, sessionId: 'shared-host-session', routeKey: LIVE_KEY, effort: 'high' })
  assert.equal(bodies[0].session_id, expectedMagpie)
  const dshSession = I.conversationUuid('shared-host-session', LIVE_KEY, 'high')
  assert.match(dshSession, UUID)
  assert.notEqual(bodies[0].session_id, dshSession)
  // DSH also uses this helper for its own session, so the Magpie domain separation is testable without loading DSH.
  assert.equal(I.conversationUuid('shared-host-session', LIVE_KEY, 'high'), dshSession)
  for (const call of mock.calls) {
    assert.equal(call.headers[I.internalSessionHeader], undefined)
    assert.equal(call.headers.cookie, undefined)
    assert.equal(call.headers['x-private-host-header'], undefined)
    for (const value of Object.values(call.headers)) {
      assert.ok(!value.includes('private-cookie') && !value.includes('private-value'))
    }
  }
  for (const call of mock.calls.filter(call => call.path !== EXCHANGE_PATH)) {
    assert.equal(call.headers.authorization, 'Cloud-IDE-JWT ' + jwt)
    for (const value of Object.values(call.headers)) assert.ok(!value.includes(syntheticCredential))
  }
})

test('missing, empty and whitespace host session ids yield a fresh temporary session every turn', async () => {
  const syntheticCredential = 'synthetic-pat-temporary-session'
  const jwt = fakeJwt('temporary-session-jwt')
  const mock = recordingFetch(async call => {
    if (call.path === EXCHANGE_PATH) return exchangeAnswer(jwt)
    if (call.path === CATALOG_PATH) return jsonAnswer(catalogPayload([LIVE_MODEL]))
    if (call.path === CHAT_PATH) return streamResponse([['output', { response: 'temporary-ok' }], ['done', { finish_reason: 'stop' }]])
    throw new Error('unexpected path ' + call.path)
  })
  const account = I.createMagpieAccount({ getAuth: getAuth(syntheticCredential), fetchImpl: mock.fn })
  const variants = [{}, { [I.internalSessionHeader]: '' }, { [I.internalSessionHeader]: ' \t  ' }]
  for (const headers of variants) {
    const res = await ask(account, syntheticCredential, chatRequest(), headers)
    assert.equal(res.status, 200)
    await res.text()
  }
  const chats = mock.calls.filter(call => call.path === CHAT_PATH)
  assert.equal(chats.length, 3)
  const sessions = chats.map(call => call.body.session_id)
  for (const session of sessions) assert.match(session, UUID_V4)
  assert.equal(new Set(sessions).size, 3)
  for (const call of chats) {
    assert.equal(call.body.conversation_id, call.body.session_id)
    assert.equal(call.headers[I.internalSessionHeader], undefined)
  }
  assert.equal(mock.calls.filter(call => call.path === CATALOG_PATH).length, 1)
})

test('the built Magpie server entry imports and returns hooks from a dependency-free isolated package copy', async () => {
  const temp = await mkdtemp(path.join(tmpdir(), 'dsh-trae-magpie-isolated-'))
  try {
    await mkdir(path.join(temp, 'lib'))
    await copyFile(path.join(ROOT, 'package.json'), path.join(temp, 'package.json'))
    await copyFile(path.join(ROOT, 'lib', 'magpie.mjs'), path.join(temp, 'lib', 'magpie.mjs'))
    const check = [
      "import assert from 'node:assert/strict'",
      "import { readFileSync } from 'node:fs'",
      "const namespace = await import('dsh-trae-pat-pool/server')",
      "assert.deepEqual(Object.entries(namespace).filter(([, value]) => typeof value === 'function').map(([name]) => name), ['plugin'])",
      "assert.equal(typeof namespace._internal.traeEvents, 'function')",
      "assert.ok(!readFileSync('lib/magpie.mjs', 'utf8').includes('@deepseek-ai/'))",
      "const hooks = await namespace.plugin()",
      "assert.deepEqual(Object.keys(hooks).sort(), ['auth', 'chat.headers', 'config', 'provider'])",
      "const cfg = hooks.config({})",
      "assert.equal(cfg.provider[namespace._internal.providerID].name, 'Trae Enterprise (PAT)')",
      "const loaded = hooks.auth.loader(async () => ({ type: 'api', key: 'synthetic-only-in-memory' }))",
      "assert.equal(typeof loaded.fetch, 'function')",
      "assert.equal(loaded.baseURL, namespace._internal.TRAE_HOST)",
      "process.stdout.write('MAGPIE_ISOLATED_IMPORT_OK')",
      '',
    ].join('\n')
    await writeFile(path.join(temp, 'check.mjs'), check, 'utf8')
    assert.equal(existsSync(path.join(temp, 'node_modules')), false)
    assert.ok(!(await readFile(path.join(temp, 'lib', 'magpie.mjs'), 'utf8')).includes('@deepseek-ai/'))
    const result = spawnSync(process.execPath, ['check.mjs'], {
      cwd: temp, encoding: 'utf8', timeout: 30_000,
      env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' },
      windowsHide: true,
    })
    assert.equal(result.error, undefined)
    assert.equal(result.status, 0, 'isolated import failed:\n' + result.stdout + '\n' + result.stderr)
    assert.equal(result.stdout.trim().split(/\r?\n/).at(-1), 'MAGPIE_ISOLATED_IMPORT_OK')
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})
