/**
 * Trae quota (额度) lookup.
 *
 * Read from the two first-party clients, which ask the same service in two
 * spellings:
 *   - traecli 0.206.1-tob (`codex-rs/models-manager/src/trae.rs`) asks
 *     `/trae/api/v1/pay/ide_user_ent_usage` and reads each entitlement pack's
 *     `basic_usage_limit` against its `basic_usage_amount`;
 *   - the TRAE SOLO CN IDE asks `/trae/api/v2/pay/ide_user_ent_usage` with
 *     `{ require_usage: true }` and reads `credits_limit` against
 *     `usage.credits_amount` (its `cnCreditsUsage` module).
 * Both answer `user_entitlement_pack_list[]`; a limit of -1 means unlimited and
 * a limit of 0 means the pack carries no quota of this kind. This module tries
 * both paths and accepts both spellings, snake or camel case.
 *
 * The service is not on the enterprise API host: there both paths are a bare
 * gateway 404, while `api.trae.cn` answers them (401 without a token, with the
 * `is_dollar_usage_billing` fields of this very response). Both clients learn
 * the host from `CheckLogin`'s `AIPayHost` (asked for with `GetAIPayHost`), so
 * this does too, and falls back to `api.trae.cn` when that yields nothing.
 *
 * Unrecognised responses carry a fixed diagnostic. Upstream error messages
 * and unknown payloads may contain credentials and are never display data.
 *
 * Measured with an enterprise (ToB) PAT on 2026-10-13: this API is the CN
 * consumer one and knows nothing about an enterprise seat's quota.
 * `CheckLogin` names no `AIPayHost` (`Host: ""`), both paths are an openresty
 * 404 on `api.enterprise.trae.cn`, and `api.trae.cn` answers 200 with the
 * seat's *personal* free entitlement only — `product_type: 0`,
 * `display_desc: "免费"`, `entitlement_id: "free_utc…"`, every numeric limit 0
 * (v2 does not even return numeric limits, just `enable_solo_*` booleans).
 * The seat's real quota lives on the enterprise tenant (the JWT's
 * `tob_tenant_id` / `tenant_id: "tob_online"`), which no known IDE-facing
 * endpoint exposes. So a ToB token that gets back nothing but a free personal
 * pack is reported as an enterprise seat (`seat: 'enterprise'`) rather than as
 * an account with no quota.
 */

import { decodeJwt, parseExpiry } from './auth.ts'
import type { EnterpriseQuota } from './enterprise-quota.ts'

/** Tried in order: the enterprise CLI's path first, then the IDE's. */
export const QUOTA_PATHS = ['/trae/api/v1/pay/ide_user_ent_usage', '/trae/api/v2/pay/ide_user_ent_usage'] as const
/** Asked on the API host for the account's pay host. */
export const CHECK_LOGIN_PATH = '/cloudide/api/v3/trae/CheckLogin'
/** The IDE's `ug` host for CN, used when CheckLogin names no pay host. */
export const FALLBACK_PAY_HOST = 'https://api.trae.cn'

interface QuotaAmounts {
  /** A null limit means unlimited only when limitKnown is not false. */
  limit: number | null
  limitKnown?: boolean
  /** Missing or incomplete spend cannot establish a remaining balance. */
  used: number | null
  usageKnown?: boolean
  remaining: number | null
}

export interface QuotaPack extends QuotaAmounts {
  name: string
  /** Epoch ms the pack ends, when upstream says. */
  endsAt?: number
}

export interface QuotaSnapshot extends QuotaAmounts {
  credentialVersion?: string | null
  packs: QuotaPack[]
  quotaSource?: 'enterprise-console' | 'ide'
  enterpriseQuota?: EnterpriseQuota
  /** Upstream bills this account in US dollars rather than credits. */
  dollars: boolean
  /** Earliest end among the packs. */
  endsAt?: number
  fetchedAt: number
  /** Fixed diagnostic for an unrecognised payload. Never contains upstream text. */
  raw?: string
  /** `host + path` that produced this snapshot, for the UI to name when it is empty. */
  source?: string
  /** `'enterprise'` when the token is a ToB seat, whose quota this API never carries. */
  seat?: 'enterprise'
  /** The enterprise tenant id from the JWT, when there is one. */
  tenant?: string
  /** Per-model usage, when it came from the enterprise console (see `tob.ts`). */
  models?: { name: string; tokens: number | null; cost: number | null }[]
  /** The seat this snapshot belongs to (its PAT reference). */
  seatId?: string
  /** The seat's label, as the user typed it. */
  seatName?: string
  /**
   * The e-mail the PAT belongs to (from the JWT), when it carries one.
   * The UI compares this with `consoleEmail` to warn about a mis-paired seat.
   */
  patEmail?: string
  /**
   * The console account used to read the enterprise figures, when configured.
   * The console API authenticates with THIS account — not with the PAT — so
   * two seats with the same console account read the same numbers.
   */
  consoleEmail?: string
}

type Json = Record<string, unknown>

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function field(obj: Json | undefined, ...keys: string[]): unknown {
  if (!obj) return undefined
  for (const key of keys) if (obj[key] !== undefined && obj[key] !== null) return obj[key]
  return undefined
}

function objectAt(obj: Json | undefined, ...keys: string[]): Json | undefined {
  const value = field(obj, ...keys)
  return isObject(value) ? value : undefined
}

function numberOf(value: unknown): number | undefined {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined
}

/** First numeric value under any of `keys`, searching the sources in order. */
function firstNumber(sources: readonly (Json | undefined)[], keys: readonly string[]): number | undefined {
  for (const source of sources) {
    for (const key of keys) {
      const n = numberOf(source?.[key])
      if (n !== undefined) return n
    }
  }
  return undefined
}

const LIMIT_KEYS = ['basic_usage_limit', 'basicUsageLimit', 'credits_limit', 'creditsLimit'] as const
const USED_KEYS = ['basic_usage_amount', 'basicUsageAmount', 'credits_amount', 'creditsAmount'] as const
const LIST_KEYS = ['user_entitlement_pack_list', 'userEntitlementPackList'] as const

/** `CommercialProductType` from the IDE's commercial SDK. */
const PRODUCT_NAMES: Record<number, string> = { 0: 'Free', 1: 'Pro', 2: '加油包', 3: 'Pro+', 4: 'Ultra', 5: 'Lite', 100: 'Express' }

/** The object holding the pack list, wherever the gateway put it. */
function payload(body: Json): Json | undefined {
  for (const candidate of [body.data, body.Data, body.Result, body.result, body]) {
    if (isObject(candidate) && LIST_KEYS.some(key => Array.isArray(candidate[key]))) return candidate
  }
  return undefined
}

const UNRECOGNISED = '无法识别额度数据格式'
const UNKNOWN_AMOUNTS: QuotaAmounts = { limitKnown: false, limit: null, usageKnown: false, used: null, remaining: null }

export function packAmounts(limit: number | undefined, used: number | null): QuotaAmounts {
  const finiteLimit = limit !== undefined && limit >= 0 ? limit : null
  return {
    limitKnown: limit !== undefined, limit: finiteLimit,
    usageKnown: used !== null, used,
    remaining: finiteLimit !== null && used !== null ? Math.max(0, finiteLimit - used) : null,
  }
}

/** A complete sum needs a reported value for every component. */
export function completeSum(values: readonly (number | null)[]): number | null {
  let total = 0
  for (const n of values) {
    if (n === null) return null
    total += n
  }
  return Number.isFinite(total) ? total : null
}

export function quotaTotals(packs: QuotaAmounts[]): QuotaAmounts {
  const unlimited = packs.some(p => p.limitKnown !== false && p.limit === null)
  const limit = completeSum(packs.map(p => p.limit))
  const used = completeSum(packs.map(p => p.used))
  return { limit, limitKnown: unlimited || limit !== null, used, usageKnown: used !== null,
    remaining: completeSum(packs.map(p => p.remaining)) }
}

function businessError(body: Json): boolean {
  const meta = objectAt(body, 'ResponseMetadata')
  const source = objectAt(meta, 'Error') ?? body
  const code = field(source, 'code', 'Code')
  return code !== undefined && code !== 0 && code !== '0'
}

/**
 * Turn an `ide_user_ent_usage` answer into totals, the way the IDE's
 * `cnCreditsUsage` does: unlimited wins, a zero limit is skipped, and
 * remaining never goes below zero. Packs already past their end are dropped.
 * @throws when upstream answered with a business error and no pack list.
 */
export function parseQuota(body: unknown, now = Date.now()): QuotaSnapshot {
  const unknown: QuotaSnapshot = { ...UNKNOWN_AMOUNTS, packs: [], quotaSource: 'ide', dollars: false, fetchedAt: now, raw: UNRECOGNISED }
  if (!isObject(body)) return unknown
  if (businessError(body)) throw new Error('Trae 拒绝了额度查询')
  const data = payload(body)
  if (!data) return unknown
  const list = field(data, ...LIST_KEYS) as unknown[]
  const packs: QuotaPack[] = []
  let incomplete = false
  for (const [index, entry] of list.entries()) {
    if (!isObject(entry)) { incomplete = true; continue }
    const base = objectAt(entry, 'entitlement_base_info', 'entitlementBaseInfo')
    const endsAt = parseExpiry(field(base, 'end_time', 'endTime') ?? field(entry, 'expire_time', 'expireTime'))
    if (endsAt !== undefined && endsAt <= now) continue
    const subscription = objectAt(objectAt(base, 'product_extra', 'productExtra'), 'subscription_extra', 'subscriptionExtra')
    const quotas = [objectAt(base, 'quota'), objectAt(subscription, 'quota'), objectAt(entry, 'quota')]
    const limit = firstNumber(quotas, LIMIT_KEYS)
    if (limit === undefined) { incomplete = true; continue }
    if (limit === 0) continue
    const used = firstNumber([objectAt(entry, 'usage'), ...quotas], USED_KEYS)
    const desc = field(entry, 'display_desc', 'displayDesc')
    const productType = numberOf(field(base, 'product_type', 'productType'))
    packs.push({
      name: typeof desc === 'string' && desc.trim() ? desc.trim()
        : productType !== undefined && PRODUCT_NAMES[productType] ? PRODUCT_NAMES[productType]!
          : `套餐 ${index + 1}`,
      ...packAmounts(limit, used !== undefined && used >= 0 ? used : null),
      ...endsAt !== undefined ? { endsAt } : {},
    })
  }
  const ends = packs.map(p => p.endsAt).filter((t): t is number => t !== undefined)
  return {
    ...quotaTotals(incomplete ? [...packs, UNKNOWN_AMOUNTS] : packs),
    packs,
    quotaSource: 'ide',
    dollars: field(data, 'is_dollar_usage_billing', 'isDollarUsageBilling') === true,
    fetchedAt: now,
    ...incomplete && packs.length === 0 ? { raw: UNRECOGNISED } : {},
    ...ends.length > 0 ? { endsAt: Math.min(...ends) } : {},
  }
}

export class QuotaHttpError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

/**
 * The enterprise tenant a JWT belongs to, if any: ToB tokens carry
 * `tob_tenant_id` (a numeric id) and `tenant_id: "tob_online"`; a consumer
 * token carries neither.
 */
export function enterpriseTenant(token: string): string | undefined {
  const claims = decodeJwt(token)
  const data = isObject(claims?.data) ? claims.data : claims
  const tob = field(data, 'tob_tenant_id', 'tobTenantId', 'tobTenantID')
  if (tob !== undefined && String(tob).trim() && String(tob).trim() !== '0') return String(tob).trim()
  const tenant = field(data, 'tenant_id', 'tenantId', 'tenantID')
  return typeof tenant === 'string' && /^tob/i.test(tenant.trim()) ? tenant.trim() : undefined
}

/** `api.trae.cn`, `https://api.trae.cn/` → `https://api.trae.cn`. */
export function normalizeHost(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '')
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
}

export interface QuotaOptions {
  /** The API host (where CheckLogin lives). */
  host: string
  /** A fixed pay host; empty = ask CheckLogin, then fall back to api.trae.cn. */
  payHost?: string
  userAgent: string
  /** Identity headers for a call on `host`, given a JWT. */
  headers: (token: string) => Record<string, string>
  /** Answers younger than this are served from memory. */
  ttlMs?: number
  /**
   * The seats to read, each with its own token and — for an enterprise seat —
   * its own console reader.
   */
  seats: () => Promise<QuotaSeat[]>
  seat?: (id: string) => Promise<QuotaSeat | undefined>
  /** Independent official member quota, keyed and cached by its own reader. */
  enterprise?: (seat: QuotaSeat, force: boolean) => Promise<EnterpriseQuota | undefined>
  /** Injected transport for tests and account-scoped hosts. */
  fetchImpl?: typeof fetch
}

/** One seat's material: the token the quota is asked with, and its console. */
export interface QuotaSeat {
  credentialVersion?: string | null
  /** Revalidate the ticket immediately before exposing the result. */
  isCurrent?: () => Promise<boolean>
  /** The seat's id — its PAT reference. */
  id: string
  /** The seat's label, as the user typed it. */
  name: string
  /** The seat's Cloud-IDE JWT. */
  token: string
  /** The e-mail the PAT belongs to, when the JWT carries one. */
  email?: string
  /**
   * The console account configured for this seat, when there is one.
   * The enterprise figures belong to THIS account, not to the PAT, so the
   * UI compares it with `email` and warns on a mismatch.
   */
  consoleEmail?: string
  /**
   * This seat's enterprise-console reader.
   *
   * It answers `undefined` when the seat has no console account, and its
   * figures belong to THAT console account: two seats sharing one console
   * login would report the same numbers twice.
   */
  console?: { read(now?: number): Promise<QuotaSnapshot | undefined>; reset(): void }
}

/**
 * Cached, de-duplicated quota reads for the settings page and the composer chip.
 *
 * One snapshot PER SEAT: a pool of PATs means several accounts, and each has
 * its own balance. The pay host and the preferred path are remembered per
 * seat too — they are answers to a question asked with THAT seat's token, so
 * reusing one seat's answer for another's would read the wrong account.
 */
export class TraeQuota {
  private cached = new Map<string, QuotaSnapshot>()
  private pending = new Map<string, { version: string | null; promise: Promise<QuotaSnapshot> }>()
  private payHosts = new Map<string, string[]>()
  /** The host + path that answered last, per seat; asked first next time. */
  private preferred = new Map<string, { host: string; path: string }>()

  constructor(private readonly opts: QuotaOptions) {}

  /** Forget everything learned for every seat. */
  reset(): void {
    this.cached.clear(); this.pending.clear(); this.payHosts.clear(); this.preferred.clear()
  }

  /** Forget what was learned for one seat. */
  resetSeat(id: string): void {
    this.cached.delete(id); this.pending.delete(id); this.payHosts.delete(id); this.preferred.delete(id)
  }

  private async readOne(seat: QuotaSeat, force: boolean): Promise<QuotaSnapshot> {
    const snapshot = await this.composeSeat(seat, force)
    if (seat.isCurrent && !await seat.isCurrent()) throw new Error('席位凭据已更新，请刷新额度')
    return snapshot
  }

  private async composeSeat(seat: QuotaSeat, force: boolean): Promise<QuotaSnapshot> {
    const tenant = enterpriseTenant(seat.token)
    const enterprise = this.opts.enterprise
    if (!enterprise || tenant === undefined) return this.readBase(seat, force)
    // Only the personal snapshot belongs in the personal cache. A changed app
    // secret or tenant must take effect even when that snapshot is still fresh.
    const [base, official] = await Promise.allSettled([this.readBase(seat, force), enterprise(seat, force)])
    const enterpriseQuota = official.status === 'fulfilled' ? official.value : { status: 'unavailable' } as const
    if (base.status === 'fulfilled') return enterpriseQuota ? { ...base.value, enterpriseQuota } : base.value
    if (!enterpriseQuota) throw base.reason
    return {
      ...UNKNOWN_AMOUNTS, enterpriseQuota, seat: 'enterprise', tenant,
      packs: [], dollars: false, fetchedAt: Date.now(), seatId: seat.id, seatName: seat.name,
      credentialVersion: seat.credentialVersion ?? null,
      ...seat.email ? { patEmail: seat.email } : {},
      ...seat.consoleEmail ? { consoleEmail: seat.consoleEmail } : {},
    }
  }

  /** One seat's personal snapshot, from the cache when it is young enough. */
  private async readBase(seat: QuotaSeat, force: boolean): Promise<QuotaSnapshot> {
    const ttl = this.opts.ttlMs ?? 60_000
    const version = seat.credentialVersion ?? null
    const cached = this.cached.get(seat.id)
    if (!force && cached && cached.credentialVersion === version && Date.now() - cached.fetchedAt < ttl) return cached
    let pending = this.pending.get(seat.id)
    if (!pending || pending.version !== version) {
      const entry = { version, promise: undefined as unknown as Promise<QuotaSnapshot> }
      entry.promise = this.readSeat(seat).then(
        (snapshot) => {
          snapshot = { ...snapshot, credentialVersion: version }
          if (this.pending.get(seat.id) === entry) { this.cached.set(seat.id, snapshot); this.pending.delete(seat.id) }
          return snapshot
        },
        (error: unknown) => { if (this.pending.get(seat.id) === entry) this.pending.delete(seat.id); throw error },
      )
      this.pending.set(seat.id, entry)
      pending = entry
    }
    return await pending.promise
  }

  /**
   * One snapshot per seat, in roster order.
   *
   * A seat that cannot be read (no PAT, a refused token) contributes nothing
   * but does not fail the others: one broken seat must not hide the rest.
   */
  async all(force = false): Promise<QuotaSnapshot[]> {
    // Read the seats at once: N seats must not cost N serial round trips.
    // `readOne` de-duplicates in-flight promises per seat, so concurrency is
    // safe and one broken seat still cannot hide the others.
    let firstError: unknown
    const results = await Promise.all(
      (await this.opts.seats()).map(async (seat) => {
        try { return await this.readOne(seat, force) } catch (error) { firstError ??= error; return undefined }
      }),
    )
    const out = results.filter((snapshot): snapshot is QuotaSnapshot => snapshot !== undefined)
    // Every seat failed: the reason is worth more than an empty list.
    if (out.length === 0 && firstError !== undefined) throw firstError
    return out
  }

  /**
   * The primary seat's snapshot — the one the composer chip shows.
   *
   * Only the first seat is read: the chip answers "how much is left", and
   * asking every seat for that would spend one request per seat on a chip
   * that shows one number.
   */
  async get(force = false): Promise<QuotaSnapshot | undefined> {
    const seats = await this.opts.seats()
    if (seats.length === 0) return undefined
    return await this.readOne(seats[0], force)
  }

  async forSeat(id: string, force = false): Promise<QuotaSnapshot | undefined> {
    const seat = this.opts.seat ? await this.opts.seat(id) : (await this.opts.seats()).find(seat => seat.id === id)
    return seat ? this.readOne(seat, force) : undefined
  }

  private async readSeat(seat: QuotaSeat): Promise<QuotaSnapshot> {
    const token = seat.token
    const tenant = enterpriseTenant(token)
    // An enterprise seat's figures only exist in the console; a consumer token
    // has no console account, so that path is skipped entirely for it.
    if (tenant !== undefined && seat.console) {
      const snapshot = await seat.console.read()
      if (snapshot) return {
        ...snapshot,
        seatId: seat.id,
        seatName: seat.name,
        tenant: snapshot.tenant ?? tenant,
        ...seat.email ? { patEmail: seat.email } : {},
        ...seat.consoleEmail ? { consoleEmail: seat.consoleEmail } : {},
      }
    }
    const targets: { host: string; path: string }[] = []
    const preferred = this.preferred.get(seat.id)
    if (preferred) targets.push(preferred)
    for (const host of await this.hosts(seat.id, token)) {
      for (const path of QUOTA_PATHS) {
        if (!targets.some(t => t.host === host && t.path === path)) targets.push({ host, path })
      }
    }
    let failure: QuotaHttpError | undefined
    let unrecognised: QuotaSnapshot | undefined
    let empty: QuotaSnapshot | undefined
    // A 404 only says this host/path does not serve it; any other failure is
    // the more useful one to report.
    const record = (error: QuotaHttpError): void => { if (!failure || failure.status === 404) failure = error }
    for (const target of targets) {
      const source = `${target.host}${target.path}`
      let body: unknown
      try {
        body = await this.post(target.host, target.path, token)
      } catch (error) {
        if (!(error instanceof QuotaHttpError)) throw error
        record(error)
        continue
      }
      let snapshot: QuotaSnapshot
      try {
        snapshot = parseQuota(body)
      } catch (error) {
        record(new QuotaHttpError(error instanceof Error ? error.message : String(error), 200))
        continue
      }
      snapshot.source = source
      snapshot.seatId = seat.id
      if (seat.name) snapshot.seatName = seat.name
      if (tenant !== undefined) {
        snapshot.seat = 'enterprise'
        snapshot.tenant = tenant
        // The IDE's empty personal entitlement carries no enterprise figures.
        if (!snapshot.packs.length) Object.assign(snapshot, UNKNOWN_AMOUNTS)
      }
      if (snapshot.raw === undefined && snapshot.packs.length > 0) {
        this.preferred.set(seat.id, target)
        return snapshot
      }
      // A pack list this host knows nothing about (an enterprise seat has no
      // personal entitlement packs, so one of these hosts answers an empty
      // list) is not an answer worth stopping on: keep asking the others, and
      // only fall back to it when nothing carries packs.
      if (snapshot.raw === undefined) empty ??= snapshot
      else unrecognised ??= snapshot
    }
    if (empty) return empty
    if (unrecognised) return unrecognised
    throw failure ?? new Error('Trae 额度查询失败')
  }

  /**
   * Pay hosts to try: the configured one, else CheckLogin's, then the fallback.
   *
   * The answer is remembered PER SEAT: CheckLogin is asked with that seat's
   * token, so its answer is about that seat's account.
   */
  private async hosts(seatId: string, token: string): Promise<string[]> {
    if (this.opts.payHost?.trim()) return [normalizeHost(this.opts.payHost)]
    const known = this.payHosts.get(seatId)
    if (known) return known
    const discovered = await this.discoverPayHost(token)
    const hosts = [...new Set([...discovered.host ? [discovered.host] : [], FALLBACK_PAY_HOST])]
    // A network failure is worth asking again about next time; an answer is not.
    if (discovered.answered) this.payHosts.set(seatId, hosts)
    return hosts
  }

  /** CheckLogin with `GetAIPayHost`, the way the IDE asks it (token in `x-cloudide-token`). */
  private async discoverPayHost(token: string): Promise<{ host?: string; answered: boolean }> {
    let res: Response
    try {
      res = await (this.opts.fetchImpl ?? fetch)(`${this.opts.host}${CHECK_LOGIN_PATH}`, {
        method: 'POST',
        headers: { ...this.opts.headers(token), 'x-cloudide-token': token },
        body: JSON.stringify({ GetAIPayHost: true, ReqSource: 'IDE' }),
        signal: AbortSignal.timeout(15_000),
      })
    } catch {
      return { answered: false }
    }
    let body: unknown
    try { body = await res.json() } catch { return { answered: res.ok } }
    const data = isObject(body) ? objectAt(body, 'Data', 'Result', 'data', 'result') : undefined
    const host = field(data, 'AIPayHost', 'AiPayHost', 'ai_pay_host')
    return { answered: res.ok, ...typeof host === 'string' && host.trim() ? { host: normalizeHost(host) } : {} }
  }

  /** One POST to a pay host, with the headers the IDE sends there. */
  private async post(host: string, path: string, token: string): Promise<unknown> {
    let res: Response
    try {
      res = await (this.opts.fetchImpl ?? fetch)(`${host}${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          'user-agent': this.opts.userAgent,
          authorization: `Cloud-IDE-JWT ${token}`,
        },
        body: JSON.stringify({ require_usage: true }),
        signal: AbortSignal.timeout(20_000),
      })
    } catch {
      throw new QuotaHttpError('Trae：无法连接额度服务', 0)
    }
    if (!res.ok) {
      void res.body?.cancel().catch(() => {})
      const hint = res.status === 404 ? '，该地址不提供此接口' : res.status === 401 || res.status === 403 ? '，该地址不接受当前令牌' : ''
      throw new QuotaHttpError(`Trae 额度查询失败（HTTP ${res.status}${hint}）`, res.status)
    }
    try {
      return await res.json() as unknown
    } catch {
      throw new QuotaHttpError(`Trae 额度查询返回的不是 JSON（HTTP ${res.status}）`, res.status)
    }
  }
}
