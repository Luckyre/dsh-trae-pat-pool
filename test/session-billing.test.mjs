import test from 'node:test'
import assert from 'node:assert/strict'
import * as api from '../lib/testing.mjs'

const conversation = 'local-test-conversation'
const member = 'member-a'
const row = (more = {}) => ({ session_id: conversation, user_id: member, consumption_source: 'basic', model_call_count: 1, ...more })
const read = (...items) => api.parseSessionBilling({ code: 0, data: { items } }, conversation, member)

test('billing: the official session summary only includes this conversation and verified member', () => {
  assert.deepEqual(read(row({ user_id: 'member-b', consumption_source: 'pay_go' }), row({ session_id: 'another-session' }), row(), row({ consumption_source: 'mixed', model_call_count: 2, email: 'private@example.com' })), { status: 'matched', sources: ['basic', 'mixed'], modelCalls: 3 })
})
test('billing: no matched session or member yields no consumption evidence', () => {
  assert.deepEqual(read(row({ session_id: 'unknown' }), row({ user_id: 'other' })), { status: 'unmatched' })
  assert.deepEqual(read(), { status: 'unmatched' })
})
test('billing: an unknown source or malformed reply cannot masquerade as a known charge', () => {
  assert.deepEqual(read(row(), row({ consumption_source: 'future-source' })), { status: 'unavailable' })
  for (const body of [null, { code: 403, message: 'synthetic-marker' }, { code: 0, data: {} }]) {
    assert.deepEqual(api.parseSessionBilling(body, conversation, member), { status: 'unavailable' })
  }
})
test('billing: missing call counts stay unknown, repeated sources are de-duplicated', () => {
  assert.deepEqual(read(row({ consumption_source: 'pay_go' }), row({ consumption_source: 'pay_go', model_call_count: null })), { status: 'matched', sources: ['pay_go'] })
})
