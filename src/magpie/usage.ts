/** Map one account's real Trae quota snapshot to Magpie's usage shape. */
import { TraeAuth, CLI_CLIENT_ID } from '../trae/auth.ts'
import { TraeError } from '../trae/errors.ts'
import { TRAE_HOST, createTraeIdentity, traeHeaders } from '../trae/protocol.ts'
import { QuotaHttpError, TraeQuota, type QuotaSnapshot } from '../trae/quota.ts'
import { credentialSecret, type GetAuth } from './auth.ts'

export interface MagpieUsageWindow {
  name: string
  /** Percentage used, 0–100. Omitted whenever the upstream usage is unknown. */
  used?: number
  resetsAt?: number
  display?: string
  /** Amount of limit already used, in unit. Omitted when unknown. */
  amount?: number
  limit?: number
  unit?: string
}

export interface MagpieUsage {
  plan?: string
  user?: string
  until?: number
  balance?: string
  error?: string
  windows: MagpieUsageWindow[]
}

export interface UsageReadOptions {
  getAuth: GetAuth
  signal?: AbortSignal
  /** Test-only transport override. */
  fetchImpl?: typeof fetch
  host?: string
}

function finiteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

const ENTERPRISE_UNKNOWN = 'Trae：当前 PAT 属于企业席位，但 Magpie 未配置企业额度控制台，无法读取真实企业额度；公开个人免费包不代表企业额度。'

/**
 * Pure, auditable field mapping. A pack's used share is only emitted when
 * both a finite positive limit and a reported, non-negative used amount are
 * known. Unlimited or unknown limits never turn into used: 0.
 */
export function mapQuotaSnapshot(snapshot: QuotaSnapshot, identity: { email?: string; name?: string } = {}): MagpieUsage {
  const user = identity.email?.trim() || identity.name?.trim()
  if (snapshot.seat === 'enterprise') return { ...(user ? { user } : {}), error: ENTERPRISE_UNKNOWN, windows: [] }
  const unit = snapshot.dollars ? 'USD' : 'credits'
  const windows: MagpieUsageWindow[] = []
  for (const [index, pack] of snapshot.packs.entries()) {
    const window: MagpieUsageWindow = { name: pack.name?.trim() || `Trae 套餐 ${index + 1}` }
    const limit = pack.limitKnown !== false && finiteNonNegative(pack.limit) && pack.limit > 0 ? pack.limit : undefined
    const amount = pack.usageKnown !== false && finiteNonNegative(pack.used) ? pack.used : undefined
    if (amount !== undefined) { window.amount = amount; window.unit = unit }
    if (limit !== undefined) { window.limit = limit; window.unit = unit }
    if (amount !== undefined && limit !== undefined) window.used = Math.max(0, (amount / limit) * 100)
    if (finiteNonNegative(pack.endsAt)) window.resetsAt = pack.endsAt
    windows.push(window)
  }
  if (windows.length === 0) {
    return { ...(user ? { user } : {}), error: `Trae：${snapshot.raw?.trim() || '未返回可识别的真实额度数据'}`, windows: [] }
  }
  const plan = snapshot.packs.map(pack => pack.name?.trim()).filter((name): name is string => !!name).join(' · ')
  const result: MagpieUsage = { windows }
  if (user) result.user = user
  if (plan) result.plan = plan
  if (finiteNonNegative(snapshot.endsAt)) result.until = snapshot.endsAt
  if (finiteNonNegative(snapshot.remaining)) result.balance = `${snapshot.remaining} ${unit}`
  return result
}

function safeUsageError(error: unknown): string {
  if (error instanceof QuotaHttpError || error instanceof TraeError) return error.message
  return 'Trae 额度查询失败'
}

/** Query only the current account's quota, with no shared cache or cross-account state. */
export async function readMagpieUsage(options: UsageReadOptions): Promise<MagpieUsage> {
  const signal = options.signal
  if (signal?.aborted) return { error: '额度查询已取消', windows: [] }
  const identity = createTraeIdentity()
  const host = options.host ?? TRAE_HOST
  const auth = new TraeAuth({
    host, clientId: CLI_CLIENT_ID, userAgent: identity.userAgent,
    readSecret: async () => credentialSecret(await options.getAuth()),
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  })
  let session
  try {
    session = await auth.get()
  } catch (error) {
    if (signal?.aborted) return { error: '额度查询已取消', windows: [] }
    return { error: safeUsageError(error), windows: [] }
  }
  if (signal?.aborted) return { error: '额度查询已取消', windows: [] }
  const transport = options.fetchImpl ?? globalThis.fetch
  const fetchImpl: typeof fetch = (input, init) => {
    const own = init?.signal ?? undefined
    const combined = signal && own ? AbortSignal.any([signal, own]) : signal ?? own
    return transport(input, combined ? { ...init, signal: combined } : init)
  }
  const quota = new TraeQuota({
    host,
    userAgent: identity.userAgent,
    headers: token => traeHeaders(identity, token, 'application/json'),
    seats: async () => [{
      id: session.credentialFingerprint ?? 'current',
      name: session.email ?? session.name ?? 'current',
      token: session.token,
      ...(session.email ? { email: session.email } : {}),
    }],
    fetchImpl,
  })
  try {
    const snapshot = await quota.get(true)
    if (signal?.aborted) return { error: '额度查询已取消', windows: [] }
    if (!snapshot) return { error: 'Trae：当前账号未返回额度数据', windows: [] }
    return mapQuotaSnapshot(snapshot, { ...(session.email ? { email: session.email } : {}), ...(session.name ? { name: session.name } : {}) })
  } catch (error) {
    if (signal?.aborted) return { error: '额度查询已取消', windows: [] }
    return { error: safeUsageError(error), windows: [] }
  }
}
