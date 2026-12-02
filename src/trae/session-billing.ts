/** A vendor session row may aggregate several model calls. Only return the
 * documented consumption categories for the locally bound member and session. */
export type ConsumptionSource = 'basic' | 'pay_go' | 'mixed' | 'enterprise_builtin'
export type SessionBilling = { status: 'unmatched' | 'unavailable' } | {
  status: 'matched'
  sources: ConsumptionSource[]
  modelCalls?: number
}
const asObject = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined

export function parseSessionBilling(body: unknown, conversation: string, memberId: string): SessionBilling {
  const result = asObject(body)
  const items = asObject(result?.data)?.items
  if (!conversation || !memberId || result?.code !== 0 || !Array.isArray(items)) return { status: 'unavailable' }
  const sources = new Set<ConsumptionSource>()
  let modelCalls: number | undefined = 0
  for (const item of items) {
    const row = asObject(item)
    if (!row || row.session_id !== conversation || row.user_id !== memberId) continue
    const source = row.consumption_source
    if (source !== 'basic' && source !== 'pay_go' && source !== 'mixed' && source !== 'enterprise_builtin') return { status: 'unavailable' }
    sources.add(source)
    const n = row.model_call_count
    if (typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && modelCalls !== undefined && Number.isSafeInteger(modelCalls + n)) modelCalls += n
    else modelCalls = undefined
  }
  return sources.size ? { status: 'matched', sources: [...sources], ...(modelCalls !== undefined ? { modelCalls } : {}) } : { status: 'unmatched' }
}
