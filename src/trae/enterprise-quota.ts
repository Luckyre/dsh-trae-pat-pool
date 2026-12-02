import { createHash } from 'node:crypto'
import { decodeJwt } from './auth.ts'
import { parseSessionBilling, type SessionBilling } from './session-billing.ts'
import { USER_INFO_PATH } from './user.ts'

// The app secret, PAT JWT and OpenAPI bearer have separate recipients and headers.
// Keep all credential-bearing URLs fixed, including the PAT identity verifier.
const ORIGIN = 'https://console.enterprise.trae.cn'
const AUTH = '/openapi/v1/auth/token'
const QUOTA = '/openapi/v1/quota/query_user_usage_quota'
const BILLING = '/openapi/v1/statistics/session_usage_detail'
const TTL = 60_000
const unavailable = { status: 'unavailable' } as const
const unmatched = { status: 'unmatched' } as const
export type EnterpriseQuota = typeof unavailable | typeof unmatched | {
  status: 'matched'
  poolingEnabled?: boolean
  quotaType?: 'price' | 'token'
  granularity?: 'all' | 'per_model'
  basicLimit?: number
  excessLimit?: number
}
interface Settings { quotaEnabled: boolean; billingEnabled: boolean; appId: string; secretRef: string; tenantId: string }
interface Options {
  settings(): Settings
  readSecret(ref: string): Promise<string | undefined>
  fetch?: typeof fetch
  now?: () => number
}
interface Seat { token: string; credentialVersion?: string | null }
type Json = Record<string, unknown>
const object = (v: unknown): Json | undefined => v && typeof v === 'object' && !Array.isArray(v) ? v as Json : undefined
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const digest = (...parts: string[]): string => createHash('sha256').update(JSON.stringify(parts)).digest('hex')

// Only a concrete ToB claim identifies a tenant. The common `tob_online`
// marker also appears on unrelated seats. Preserve int64 IDs as strings.
function concreteTenant(token: string): string | undefined {
  const jwt = decodeJwt(token)
  const data = object(jwt?.data) ?? jwt
  const id = data?.tob_tenant_id ?? data?.tobTenantId ?? data?.tobTenantID
  if (integer(id) && id > 0) return String(id)
  return typeof id === 'string' && /^[1-9]\d*$/.test(id) ? id : undefined
}

function memberQuota(body: Json, memberId: string): EnterpriseQuota {
  const data = object(body.data)
  if (!Array.isArray(data?.users)) return unavailable
  const matches = data.users.map(object).filter(row => row?.user_id === memberId)
  if (matches.length !== 1 || (Array.isArray(data.not_found_users) && data.not_found_users.includes(memberId))) return unmatched
  const row = matches[0]!
  const type = data.trae_model_quota_type, granularity = data.quota_granularity
  return {
    status: 'matched',
    ...(typeof data.pooling_enabled === 'boolean' ? { poolingEnabled: data.pooling_enabled } : {}),
    ...(type === 'price' || type === 'token' ? { quotaType: type } : {}),
    ...(granularity === 'all' || granularity === 'per_model' ? { granularity } : {}),
    ...(integer(row.basic_quota) ? { basicLimit: row.basic_quota } : {}),
    ...(granularity === 'all' && integer(row.total_excess_quota) ? { excessLimit: row.total_excess_quota } : {}),
  }
}

type Cache<T> = Map<string, { expires: number; promise: Promise<T> }>
// Pending requests coalesce even on manual refresh. Eviction and reset never
// allow a late result to overwrite the replacement entry.
function cached<T>(map: Cache<T>, key: string, force: boolean, now: () => number, load: () => Promise<T>, ttl: (v: T) => number): Promise<T> {
  const prev = map.get(key)
  if (prev && (prev.expires === Infinity || (!force && now() < prev.expires))) return prev.promise
  const entry = { expires: Infinity, promise: load() }
  map.set(key, entry)
  if (map.size > 128) map.delete(map.keys().next().value!)
  entry.promise.then(v => { entry.expires = now() + ttl(v) }, () => { if (map.get(key) === entry) map.delete(key) })
  return entry.promise
}

type Exchange = { bearer: string; ttl: number }
export class TraeEnterpriseQuota {
  private readonly options: Options
  private readonly now: () => number
  private tokens: Cache<Exchange> = new Map()
  private quotas: Cache<EnterpriseQuota> = new Map()
  private bills: Cache<SessionBilling> = new Map()
  private generation = 0
  get revision(): number { return this.generation }
  constructor(options: Options) { this.options = options; this.now = options.now ?? Date.now }
  reset(): void {
    this.generation++
    this.tokens.clear(); this.quotas.clear(); this.bills.clear()
  }

  private async post(path: typeof AUTH | typeof QUOTA | typeof BILLING | typeof USER_INFO_PATH, body: Json, headers: Record<string, string> = {}): Promise<Json> {
    const res = await (this.options.fetch ?? fetch)(ORIGIN + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8_000),
      headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
    })
    if (res.status === 401 && (path === QUOTA || path === BILLING)) return { code: 1002 }
    if (!res.ok) throw new Error('enterprise-unavailable')
    return object(await res.json()) ?? {}
  }

  private async verifiedMember(token: string): Promise<string> {
    const answer = await this.post(USER_INFO_PATH, {}, { 'x-cloudide-token': token })
    // Do not use the locally decoded username or email as the member join key.
    if ((answer.code ?? answer.Code ?? 0) !== 0) throw new Error('enterprise-unavailable')
    const data = object(answer.Data ?? answer.data ?? answer.Result)
    const info = object(data?.UserInfo ?? data?.userInfo ?? data?.user_info)
    const id = info?.UserID ?? info?.UserId ?? info?.userId ?? info?.user_id
    if (integer(id) && id > 0) return String(id)
    if (typeof id !== 'string' || !id.trim()) throw new Error('enterprise-unavailable')
    return id.trim()
  }

  private exchange(key: string, cfg: Settings, secret: string): Promise<Exchange> {
    return cached(this.tokens, key, false, this.now, async () => {
      const answer = await this.post(AUTH, { app_id: cfg.appId, app_secret: secret })
      const data = object(answer.data)
      if (answer.code !== 0 || data?.token_type !== 'Bearer' || typeof data.access_token !== 'string' || !data.access_token || !integer(data.expire) || !data.expire) throw new Error('enterprise-unavailable')
      return { bearer: data.access_token, ttl: Math.max(0, Math.min(7200, data.expire) * 1000 - 30_000) }
    }, token => token.ttl)
  }

  private async read<T extends EnterpriseQuota | SessionBilling>(cfg: Settings, seat: Seat, path: typeof QUOTA | typeof BILLING, conversation: string, force: boolean, map: Cache<T>, parse: (body: Json, id: string) => T): Promise<T | typeof unavailable | typeof unmatched> {
    if (!cfg.tenantId || !cfg.appId || !cfg.secretRef || !seat.credentialVersion) return unavailable
    if (concreteTenant(seat.token) !== cfg.tenantId) return unmatched
    const generation = this.generation
    const current = () => { if (this.generation !== generation) throw new Error('enterprise-unavailable') }
    try {
      const secret = await this.options.readSecret(cfg.secretRef)
      if (!secret) return unavailable
      current()
      const app = digest(cfg.appId, cfg.tenantId, cfg.secretRef, secret)
      const key = digest(app, seat.token, seat.credentialVersion, conversation)
      const result = await cached(map, key, force, this.now, async () => {
        const id = await this.verifiedMember(seat.token)
        const query = path === QUOTA ? { user_ids: [id] } : { session_ids: [conversation] }
        for (let attempt = 0; attempt < 2; attempt++) {
          current()
          const token = this.exchange(app, cfg, secret)
          const { bearer } = await token
          current()
          const answer = await this.post(path, query, { authorization: `Bearer ${bearer}` })
          if (answer.code === 0) return parse(answer, id)
          if (answer.code !== 1002) break
          if (this.tokens.get(app)?.promise === token) this.tokens.delete(app)
        }
        throw new Error('enterprise-unavailable')
      }, () => TTL)
      current()
      return result
    } catch { return unavailable }
  }

  quota(seat: Seat, force = false): Promise<EnterpriseQuota | undefined> {
    const cfg = this.options.settings()
    if (!cfg.quotaEnabled) return Promise.resolve(undefined)
    return this.read(cfg, seat, QUOTA, '', force, this.quotas, memberQuota)
  }

  billing(seat: Seat, conversation: string, force = false): Promise<SessionBilling> {
    const cfg = this.options.settings()
    if (!cfg.billingEnabled || !conversation) return Promise.resolve(unavailable)
    return this.read(cfg, seat, BILLING, conversation, force, this.bills, (body, id) => parseSessionBilling(body, conversation, id))
  }
}
