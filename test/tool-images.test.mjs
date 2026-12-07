import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toTraeMessages, wireContent, TraeAdapter, TRAE_ROUTES } from '../lib/testing.mjs'

const image = id => ({ type: 'image', attachment: { attachmentId: id } })
const text = value => ({ type: 'text', text: value })
const call = id => ({ type: 'tool-call', id, name: 'read_image', arguments: '{}' })
const result = (id, content, extra = {}) => ({ role: 'tool', toolCallId: id, content, ...extra })
const bytes = new Map([['a', 'data:image/png;base64,QUJD'], ['b', 'data:image/png;base64,REVG']])
const convert = (messages, resolved = bytes) => toTraeMessages({ model: 'test', messages }, resolved)
const urls = message => wireContent(message).filter(p => p.type === 'image_url').map(p => p.image_url.url)
const prose = message => message.content.map(p => p.text).join('\n')

for (const order of [['x', 'y'], ['y', 'x']]) {
  test(`tool images: all parallel replies precede carriers (${order.join(',')})`, () => {
    const messages = [
      { role: 'assistant', content: [call('x'), call('y')] },
      ...order.map(id => result(id, [text(`body-${id}`), image(id === 'x' ? 'a' : 'b')])),
      { role: 'assistant', content: [text('continue')] },
    ]
    const before = structuredClone(messages)
    const out = convert(messages)
    assert.deepEqual(out.map(m => m.role), ['assistant', 'tool', 'tool', 'user', 'user', 'assistant'])
    assert.deepEqual(out[0].tool_calls.map(c => c.id), ['x', 'y'])
    for (let i = 0; i < order.length; i++) {
      assert.equal(out[1 + i].tool_call_id, order[i])
      assert.equal(prose(out[1 + i]), `body-${order[i]}`)
      assert.deepEqual(urls(out[1 + i]), [])
      assert.match(prose(out[3 + i]), new RegExp(`tool result.*${order[i]}`))
      assert.match(prose(out[3 + i]), /tool output/i)
      assert.ok(!prose(out[3 + i]).includes('body-'), 'do not elevate tool text to user instructions')
      assert.deepEqual(urls(out[3 + i]), [bytes.get(order[i] === 'x' ? 'a' : 'b')])
    }
    assert.deepEqual(messages, before)
    assert.deepEqual(convert(messages), out, 'repeat conversion does not accumulate carriers')
  })
}

test('tool images: image-only and error replies retain multiple pictures', () => {
  const out = convert([
    { role: 'assistant', content: [call('x')] },
    result('x', [image('a'), image('b')], { isError: true }),
  ])
  assert.deepEqual(out.map(m => m.role), ['assistant', 'tool', 'user'])
  assert.equal(prose(out[1]), 'error')
  assert.deepEqual(urls(out[2]), [...bytes.values()])
  assert.ok(!JSON.stringify(out).includes('[image omitted]'))
})

test('tool images: orphan, duplicate and unknown-id replies retain their own pictures', () => {
  const out = convert([
    result('orphan', [text('old'), image('a')]),
    { role: 'assistant', content: [call('x'), call('unanswered')] },
    result('x', [text('matched'), image('a')]),
    result('x', [text('duplicate'), image('b')]),
    result('unknown', [text('unknown'), image('a'), image('b')]),
  ])
  assert.deepEqual(out[1].tool_calls.map(c => c.id), ['x'])
  assert.match(prose(out[1]), /called tool read_image/)
  assert.deepEqual(urls(out[0]), [bytes.get('a')])
  assert.match(prose(out[0]), /earlier tool call/)
  assert.equal(out.filter(m => m.role === 'tool').length, 1)
  assert.deepEqual(urls(out.find(m => prose(m).includes('duplicate'))), [bytes.get('b')])
  assert.deepEqual(urls(out.find(m => prose(m).includes('unknown'))), [...bytes.values()])
  assert.equal(out.flatMap(urls).length, 5)
})

test('tool images: empty call id is repaired without losing pictures', () => {
  const out = convert([
    { role: 'assistant', content: [call('x')] },
    result('', [image('a')]),
  ])
  assert.equal(out[1].tool_call_id, 'x')
  assert.match(prose(out[2]), /tool result.*x/)
  assert.deepEqual(urls(out[2]), [bytes.get('a')])
})

test('tool images: undefined call id still preserves orphan pixels', () => {
  const out = convert([result(undefined, [image('a')])])
  assert.equal(out[0].role, 'user')
  assert.deepEqual(urls(out[0]), [bytes.get('a')])
})

test('tool images: each unresolved picture has a placeholder, resolved ones do not', () => {
  for (const role of ['user', 'tool']) {
    const message = { role, toolCallId: 'x', content: [text('body'), image('a'), image('missing'), image('b')] }
    const messages = role === 'tool' ? [{ role: 'assistant', content: [call('x')] }, message] : [message]
    const out = convert(messages)
    assert.equal((JSON.stringify(out).match(/\[image omitted\]/g) ?? []).length, 1)
    assert.deepEqual(out.flatMap(urls), [...bytes.values()])
    // Passing no map is the text-only/unreadable-attachment path.
    const textOnly = toTraeMessages({ model: 'test', messages })
    assert.equal((JSON.stringify(textOnly).match(/\[image omitted\]/g) ?? []).length, 3)
    assert.deepEqual(textOnly.flatMap(urls), [])
  }
})

test('tool images: repeated attachments stay associated with each reply, no carrier for text-only replies', () => {
  const out = convert([
    { role: 'assistant', content: [call('x'), call('y'), call('z')] },
    result('x', [image('a')]), result('y', [text('plain')]), result('z', [image('a')]),
  ])
  assert.deepEqual(out.map(m => m.role), ['assistant', 'tool', 'tool', 'tool', 'user', 'user'])
  assert.deepEqual(out.flatMap(urls), [bytes.get('a'), bytes.get('a')])
  assert.match(prose(out[4]), /tool result.*x/)
  assert.match(prose(out[5]), /tool result.*z/)
})

test('adapter: actual payload resolves tool pictures once and sends them only on user carriers', async () => {
  const oldFetch = globalThis.fetch
  const sent = []
  const reads = []
  const route = TRAE_ROUTES.find(r => r.id === 'DeepSeek-V4.1-Flash')
  const adapter = new TraeAdapter({
    displayName: 'Trae', host: 'https://example.invalid', identity: {},
    auth: { get: async () => ({ token: 'fixture', expiresAt: Date.now() + 3600_000 }) },
    catalog: { ready: async () => ({ find: () => route }) },
    resolveAttachments: () => ({ readImageRequest: async ref => {
      reads.push(ref.attachmentId)
      return { data: new Uint8Array([1, 2, 3]), mediaType: 'image/png', bytes: 3, width: 8, height: 8 }
    } }),
    readTimeoutMs: 1000, emptyRetries: 0, loopGuardChars: 600, logger: { info() {}, warn() {} },
  })
  globalThis.fetch = async (_url, init) => {
    sent.push(JSON.parse(init.body))
    return new Response('event: output\ndata: {"response":"seen"}\n\nevent: done\ndata: {"finish_reason":"stop"}\n\n', { headers: { 'content-type': 'text/event-stream' } })
  }
  try {
    for await (const _chunk of adapter.stream({ provider: 'trae', model: route.id, messages: [
      { role: 'assistant', content: [call('x'), call('y')] },
      result('x', [image('a')]), result('y', [image('a')]),
    ] })) { /* consume the complete stream */ }
  } finally { globalThis.fetch = oldFetch }
  assert.deepEqual(reads, ['a'])
  assert.equal(sent.length, 1)
  assert.deepEqual(sent[0].messages.map(m => m.role), ['assistant', 'tool', 'tool', 'user', 'user'])
  assert.equal(sent[0].messages.filter(m => m.role === 'tool').flatMap(m => m.content).filter(p => p.type === 'image_url').length, 0)
  assert.equal(sent[0].messages.filter(m => m.role === 'user').flatMap(m => m.content).filter(p => p.type === 'image_url').length, 2)
})
