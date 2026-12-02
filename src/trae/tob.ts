/**
 * Enterprise (ToB) quota, read from the Trae enterprise console.
 *
 * The IDE-facing `ide_user_ent_usage` API (see `quota.ts`) is the CN consumer
 * one: for an enterprise seat it answers nothing but a personal free
 * entitlement with every limit 0. The figures the console's 「个人用量」 page
 * shows come from two of its own endpoints instead (measured 2026-10-13 from
 * the console bundle and against a real tenant):
 *
 *   - `config/get_personal_quota` → `user_model_quota`:
 *     `seat_pool_currency_quota` (the seat's allowance) and
 *     `paygo_currency_quota` (the pay-as-you-go allowance on top of it);
 *   - `config/get_user_model_usage` → `user_usage_list[]`, each with
 *     `in_seat_detail.chat_usage_details[]` (per model `total_token_usage` and
 *     `total_cost_currency`) and `model_usage_detail_list[]` for the paygo
 *     side. The `seat_total_cost_currency` / `extra_total_cost_currency`
 *     aggregates come back null in practice, so they are summed here.
 *
 * Both are console endpoints and take the browser's own session cookie
 * (`X-Cloudide-Tob-Session`); a Cloud-IDE JWT is refused with `30011 请先登录`,
 * `account/check_token` does not mint one, and no exchange on the console host
 * sets the cookie. So the only way in is the console's own password login
 * (`account/login`, `{ Email, Password }`), which is what this module does —
 * with credentials the user puts in the plugin's credential store, never in
 * config. SSO-only tenants cannot use this path.
 */

import { completeSum, packAmounts, quotaTotals, type QuotaPack, type QuotaSnapshot, QuotaHttpError } from './quota.ts'

export const TOB_CONSOLE_HOST = 'https://console.enterprise.trae.cn'
export const TOB_LOGIN_PATH = '/trae/gtm/tob/api/v1/account/login'
export const TOB_QUOTA_PATH = '/trae/gtm/tob/api/v1/config/get_personal_quota'
export const TOB_USAGE_PATH = '/trae/gtm/tob/api/v1/config/get_user_model_usage'
/** The console's session cookie; its login sets it, every other call needs it. */
export const TOB_SESSION_COOKIE = 'X-Cloudide-Tob-Session'
/** The console's "you are not logged in" business code. */
const NOT_LOGGED_IN = 30011

type Json = Record<string, unknown>

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function num(value: unknown): number | undefined {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined
}

function amount(v: unknown): number | null {
  const n = num(v)
  return n !== undefined && n >= 0 ? n : null
}

/** Absence, an empty list, or one unpriced model cannot establish spend. */
function costOf(list: unknown): number | null {
  if (!Array.isArray(list) || list.length === 0) return null
  return completeSum(list.map(model => isObject(model) ? amount(model.total_cost_currency) : null))
}

export interface TobUsageModel {
  name: string
  tokens: number | null
  cost: number | null
}

export function parseTobQuota(quotaBody: unknown, usageBody: unknown, now = Date.now()): QuotaSnapshot {
  const quota = isObject(quotaBody) && isObject(quotaBody.user_model_quota) ? quotaBody.user_model_quota : undefined
  const list = isObject(usageBody) && Array.isArray(usageBody.user_usage_list) ? usageBody.user_usage_list : []
  const seatCosts: (number | null)[] = []
  const paygoCosts: (number | null)[] = []
  const models: TobUsageModel[] = []
  for (const entry of list) {
    const row = isObject(entry) ? entry : undefined
    const inSeat = isObject(row?.in_seat_detail) ? row.in_seat_detail : undefined
    seatCosts.push(amount(row?.seat_total_cost_currency) ?? costOf(inSeat?.chat_usage_details))
    paygoCosts.push(amount(row?.extra_total_cost_currency) ?? costOf(row?.model_usage_detail_list))
    for (const source of [inSeat?.chat_usage_details, row?.model_usage_detail_list]) {
      if (!Array.isArray(source)) continue
      for (const model of source) {
        if (!isObject(model)) continue
        const tokens = amount(model.total_token_usage)
        const cost = amount(model.total_cost_currency)
        if ((tokens ?? 0) === 0 && (cost ?? 0) === 0) continue
        const name = typeof model.display_name === 'string' && model.display_name.trim() ? model.display_name.trim()
          : typeof model.config_name === 'string' ? model.config_name : '—'
        models.push({ name, tokens, cost })
      }
    }
  }
  models.sort((a, b) => (b.cost ?? -1) - (a.cost ?? -1))

  const packs: QuotaPack[] = []
  const add = (name: string, limit: number | undefined, costs: (number | null)[]): void => {
    packs.push({ name, ...packAmounts(limit, costs.length ? completeSum(costs) : null) })
  }
  add('席位额度', num(quota?.seat_pool_currency_quota), seatCosts)
  add('超额（按量）', num(quota?.paygo_currency_quota), paygoCosts)
  return {
    ...quotaTotals(packs),
    // A zero-limit side is hidden unless it reports historical spend. It still
    // contributes to the aggregate, since the grant cannot establish usage.
    packs: packs.filter(p => (p.limit !== 0 && p.limitKnown) || p.used !== null && (p.limit !== 0 || p.used > 0)),
    quotaSource: 'enterprise-console',
    dollars: false,
    fetchedAt: now,
    seat: 'enterprise',
    ...typeof quota?.tenant_id === 'string' ? { tenant: quota.tenant_id } : {},
    ...models.length > 0 ? { models: models.slice(0, 12) } : {},
  }
}

export interface TobConsoleOptions {
  /** Console origin; the default is the public one. */
  host: string
  userAgent: string
  /** Console account, from config. */
  readEmail: () => Promise<string | undefined>
  /** Console password, from the credential store. */
  readPassword: () => Promise<string | undefined>
}

/** Reads the enterprise console's personal quota page, logging in as needed. */
export class TobConsole {
  private session: string | undefined

  constructor(private readonly opts: TobConsoleOptions) {}

  /** Forget the session (the account or password changed). */
  reset(): void { this.session = undefined }

  /**
   * The seat's quota, or `undefined` when no console account is configured.
   * @throws when the console refuses the login or the reads.
   */
  async read(now = Date.now()): Promise<QuotaSnapshot | undefined> {
    const email = (await this.opts.readEmail())?.trim()
    const password = (await this.opts.readPassword())?.trim()
    if (!email || !password) return undefined
    if (!this.session) await this.login(email, password)
    let quota: Json
    let usage: Json
    try {
      [quota, usage] = await this.pair()
    } catch (error) {
      // The session expires on its own; one re-login, then give up.
      if (!(error instanceof TobSessionError)) throw error
      this.session = undefined
      await this.login(email, password)
      ;[quota, usage] = await this.pair()
    }
    const snapshot = parseTobQuota(quota, usage, now)
    snapshot.source = `${this.host()}${TOB_QUOTA_PATH}`
    return snapshot
  }

  private async pair(): Promise<[Json, Json]> {
    const [quota, usage] = await Promise.allSettled([this.post(TOB_QUOTA_PATH, {}), this.post(TOB_USAGE_PATH, {})])
    // An expired session needs a new pair under the same refreshed identity.
    for (const result of [quota, usage]) {
      if (result.status === 'rejected' && result.reason instanceof TobSessionError) throw result.reason
    }
    if (quota.status === 'rejected' && usage.status === 'rejected') throw quota.reason
    return [quota.status === 'fulfilled' ? quota.value : {}, usage.status === 'fulfilled' ? usage.value : {}]
  }

  private host(): string {
    return this.opts.host.trim().replace(/\/+$/, '') || TOB_CONSOLE_HOST
  }

  private async login(email: string, password: string): Promise<void> {
    const host = this.host()
    let res: Response
    try {
      res = await fetch(`${host}${TOB_LOGIN_PATH}`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ Email: email, Password: password }),
        signal: AbortSignal.timeout(20_000),
      })
    } catch {
      throw new QuotaHttpError('Trae：无法连接企业控制台', 0)
    }
    const cookie = sessionFrom(res)
    const body = await res.json().catch(() => undefined) as unknown
    const code = isObject(body) ? num(body.code) : undefined
    if (!res.ok || !isObject(body) || (body.code !== undefined && code !== 0)) {
      throw new QuotaHttpError(`Trae：企业控制台登录失败（HTTP ${res.status}）。请检查邮箱与密码；SSO 登录的账号无法用这条路径。`, res.status)
    }
    if (!cookie) throw new QuotaHttpError('Trae：企业控制台登录成功但没有返回会话 cookie，接口可能已改。', res.status)
    this.session = cookie
  }

  private async post(path: string, body: Json): Promise<Json> {
    const host = this.host()
    let res: Response
    try {
      res = await fetch(`${host}${path}`, {
        method: 'POST',
        headers: { ...this.headers(), cookie: `${TOB_SESSION_COOKIE}=${this.session ?? ''}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      })
    } catch {
      throw new QuotaHttpError('Trae：无法连接企业控制台', 0)
    }
    const answer = await res.json().catch(() => undefined) as unknown
    if (!isObject(answer)) throw new QuotaHttpError(`Trae：企业控制台返回的不是 JSON（HTTP ${res.status}）`, res.status)
    const code = num(answer.code)
    if (code === NOT_LOGGED_IN) throw new TobSessionError(res.status)
    if (!res.ok || (answer.code !== undefined && code !== 0)) {
      throw new QuotaHttpError(`Trae：企业控制台拒绝了额度查询（HTTP ${res.status}）`, res.status)
    }
    return answer
  }

  private headers(): Record<string, string> {
    const host = this.host()
    return {
      'content-type': 'application/json',
      accept: 'application/json',
      'accept-language': 'zh',
      'user-agent': this.opts.userAgent,
      origin: host,
      referer: `${host}/personal/usage`,
    }
  }
}

class TobSessionError extends QuotaHttpError {
  constructor(status: number) { super('企业控制台会话已过期', status) }
}

/** The session cookie out of a login answer's `set-cookie` headers. */
function sessionFrom(res: Response): string | undefined {
  const headers = res.headers as Headers & { getSetCookie?: () => string[] }
  const all = headers.getSetCookie?.() ?? (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')!] : [])
  for (const line of all) {
    const match = new RegExp(`${TOB_SESSION_COOKIE}=([^;]+)`, 'i').exec(line)
    if (match) return match[1]
  }
  return undefined
}
