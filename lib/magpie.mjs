// src/trae/catalog.ts
var LIGHT_HIGH = ["light", "high"];
var LIGHT_HIGH_EXTRA = ["light", "high", "extra_high"];
var HIGH_EXTRA = ["high", "extra_high"];
var NONE = [];
var MAX_1M = 1e6;
var TRAE_MODELS = [
  // The Doubao family has no Max: each ships a `__max` key whose window is the
  // same as the standard one, and the live catalog flags `max_mode: false`.
  // Their output cap is 16K rather than the 32K every other standard route gets.
  { id: "Doubao-Seed-Evolving", configName: "Doubao-Seed-Evolving", key: "Doubao-Seed-Evolving__dev", contextWindow: 184e3, efforts: LIGHT_HIGH, defaultEffort: "high", outputTokens: 16e3, multimodal: true },
  { id: "Doubao-Seed-2.1-Pro-0915", configName: "Doubao-Seed-2.1-pro", key: "Doubao-Seed-2.1-pro__dev", contextWindow: 2e5, efforts: LIGHT_HIGH, defaultEffort: "high", multimodal: true },
  { id: "Doubao-Seed-2.1-Turbo", configName: "Doubao-Seed-2.1-turbo", key: "Doubao-Seed-2.1-turbo__dev", contextWindow: 2e5, efforts: LIGHT_HIGH, defaultEffort: "high", multimodal: true },
  { id: "Doubao-Seed-2.0-Code", configName: "Doubao-Seed-2.0-Code", key: "Doubao-Seed-2.0-Code__dev", contextWindow: 184e3, efforts: LIGHT_HIGH, defaultEffort: "high", outputTokens: 16e3, multimodal: true },
  { id: "Doubao-Seed-Code", configName: "Doubao_1_6", key: "Doubao_1_6__dev", contextWindow: 184e3, efforts: NONE, outputTokens: 16e3, multimodal: true },
  { id: "GLM-5.3-FlashX", configName: "glm-5.3-flashx", key: "glm-5.3-flashx__dev", contextWindow: 2e5, efforts: LIGHT_HIGH_EXTRA, defaultEffort: "high", max: { key: "glm-5.3-flashx__max", contextWindow: MAX_1M }, multimodal: true },
  { id: "Step-5-Preview", configName: "step-5-preview", key: "step-5-preview__dev", contextWindow: 2e5, efforts: LIGHT_HIGH, defaultEffort: "high", max: { key: "step-5-preview__max", contextWindow: MAX_1M }, multimodal: true },
  { id: "GLM-5.3-Flash", configName: "glm-5.3-flash", key: "glm-5.3-flash__dev", contextWindow: 2e5, efforts: LIGHT_HIGH_EXTRA, defaultEffort: "high", max: { key: "glm-5.3-flash__max", contextWindow: MAX_1M }, multimodal: true },
  { id: "GLM-5.3", configName: "glm-5.3", key: "glm-5.3__dev", contextWindow: 2e5, efforts: LIGHT_HIGH_EXTRA, defaultEffort: "high", max: { key: "glm-5.3__max", contextWindow: MAX_1M }, multimodal: false },
  { id: "GLM-5.2", configName: "glm-5.2", key: "glm-5.2__dev", contextWindow: 2e5, efforts: HIGH_EXTRA, defaultEffort: "high", max: { key: "glm-5.2__max", contextWindow: MAX_1M }, multimodal: false },
  { id: "MiniMax-M3", configName: "minimax-m3", key: "minimax-m3__dev", contextWindow: 2e5, efforts: NONE, max: { key: "minimax-m3__max", contextWindow: MAX_1M }, multimodal: true },
  { id: "MiniMax-M2.7", configName: "minimax-m2.7", key: "minimax-m2.7__dev", contextWindow: 2e5, efforts: NONE, multimodal: false },
  { id: "Qwen3.8-Max", configName: "qwen3.8-max", key: "qwen3.8-max__dev", contextWindow: 2e5, efforts: LIGHT_HIGH_EXTRA, defaultEffort: "high", max: { key: "qwen3.8-max__max", contextWindow: MAX_1M }, multimodal: true },
  { id: "Kimi-K2.8-Preview", configName: "kimi-k2.8-preview", key: "kimi-k2.8-preview__dev", contextWindow: 2e5, efforts: LIGHT_HIGH_EXTRA, defaultEffort: "extra_high", max: { key: "kimi-k2.8-preview__max", contextWindow: MAX_1M }, multimodal: true },
  { id: "Kimi-K3", configName: "kimi-k3", key: "kimi-k3__dev", contextWindow: 2e5, efforts: LIGHT_HIGH_EXTRA, defaultEffort: "extra_high", max: { key: "kimi-k3__max", contextWindow: MAX_1M }, multimodal: true },
  { id: "MiMo-V2.6-Pro", configName: "mimo-v2.6-pro", key: "mimo-v2.6-pro__dev", contextWindow: 2e5, efforts: NONE, max: { key: "mimo-v2.6-pro__max", contextWindow: MAX_1M }, multimodal: true },
  { id: "MiMo-V2.6-Flash", configName: "mimo-v2.6-flash", key: "mimo-v2.6-flash__dev", contextWindow: 2e5, efforts: NONE, max: { key: "mimo-v2.6-flash__max", contextWindow: MAX_1M }, multimodal: true },
  { id: "DeepSeek-V4.1-Flash", configName: "DeepSeek-V4.1-Flash", key: "DeepSeek-V4.1-Flash__dev", contextWindow: 2e5, efforts: LIGHT_HIGH_EXTRA, defaultEffort: "high", max: { key: "DeepSeek-V4.1-Flash__max", contextWindow: MAX_1M }, multimodal: true },
  { id: "DeepSeek-V4-Pro \u6B63\u5F0F\u7248", configName: "DeepSeek-V4-Pro-Official", key: "DeepSeek-V4-Pro-Official__dev", contextWindow: 2e5, efforts: LIGHT_HIGH_EXTRA, defaultEffort: "high", max: { key: "DeepSeek-V4-Pro-Official__max", contextWindow: MAX_1M }, multimodal: false },
  { id: "DeepSeek-V4-Flash \u6B63\u5F0F\u7248", configName: "DeepSeek-V4-Flash-Official", key: "deepseek_v4_flash_official__dev", contextWindow: 2e5, efforts: LIGHT_HIGH_EXTRA, defaultEffort: "high", max: { key: "deepseek_v4_flash_official__max", contextWindow: MAX_1M }, multimodal: false }
];
var EFFORT_NAMES = {
  light: "Light \u8F7B",
  low: "Low \u8F7B",
  medium: "Medium \u4E2D",
  high: "High \u9AD8",
  extra_high: "Extra High \u6781\u9AD8",
  xhigh: "Extra High \u6781\u9AD8",
  max: "Max \u6700\u9AD8"
};
function toRoutes(models) {
  return models.map((model) => {
    const max = model.max;
    return {
      id: model.id,
      configName: model.configName,
      // Without a `max_key`, Max keeps the standard key and rides the marker.
      key: max?.key ?? model.key,
      contextWindow: max?.contextWindow ?? model.contextWindow,
      efforts: model.efforts,
      ...model.defaultEffort ? { defaultEffort: model.defaultEffort } : {},
      maxMode: max !== void 0,
      maxMarker: max !== void 0 && max.key === void 0,
      multimodal: model.multimodal ?? false,
      ...model.wireFunction ? { wireFunction: model.wireFunction } : {},
      ...(max ? max.outputTokens : model.outputTokens) !== void 0 ? { outputTokens: max ? max.outputTokens : model.outputTokens } : {}
    };
  });
}
var TRAE_ROUTES = toRoutes(TRAE_MODELS);
function indexRoutes(models, routes) {
  const byId = /* @__PURE__ */ new Map();
  for (const route of routes) {
    const model = models.find((m) => m.configName === route.configName);
    for (const alias of [route.id, route.configName, route.key, model?.key]) {
      if (!alias) continue;
      byId.set(alias, route);
      byId.set(alias.toLowerCase(), route);
    }
  }
  return byId;
}
var builtinIndex = indexRoutes(TRAE_MODELS, TRAE_ROUTES);

// src/trae/errors.ts
var CONTEXT_WINDOW_EXCEEDED_CODE = "CONTEXT_WINDOW_EXCEEDED";
var QUOTA_EXCEEDED_CODE = "QUOTA";
var TraeError = class extends Error {
  code;
  status;
  constructor(message, code, options = {}) {
    super(message, options.cause === void 0 ? void 0 : { cause: options.cause });
    this.name = "TraeError";
    this.code = code;
    if (options.status !== void 0) this.status = options.status;
  }
};
function isContextWindowExceededError(detail) {
  return /(?:^|[^a-z0-9])context[\s_-](?:length|window)[\s_-](?:exceed(?:ed|s)?|overflow(?:ed)?|limit[\s_-]exceeded)(?:$|[^a-z0-9])/i.test(detail) || /\b(?:maximum|max)(?:\s+(?:allowed|supported))?\s+context\s+(?:length|window)\b/i.test(detail) || /\b(?:request|prompt|input|messages?)\s+(?:is\s+|are\s+)?too\s+(?:large|long)\s+for\s+(?:(?:this|the)\s+)?(?:model(?:'s)?\s+)?context(?:\s+window)?\b/i.test(detail) || /\b(?:input|prompt|request)\s+(?:is\s+)?too\s+(?:long|large)\s+for\s+(?:this|the)\s+model\b/i.test(detail) || /\b(?:input|prompt|request|messages?)\b.{0,40}\b(?:exceed(?:s|ed)?|overflows?|is\s+larger\s+than)\b.{0,40}\b(?:the\s+)?(?:model(?:'s)?\s+)?context(?:\s+(?:length|window))?\b/i.test(detail);
}
function isQuotaExceededError(detail) {
  return /\binsufficient[\s_-]+(?:quota|balance|credits?)\b/i.test(detail) || /\b(?:quota|usage[\s_-]+limit)[\s_-]+(?:exceeded|exhausted|reached)\b/i.test(detail) || /\bexceed(?:ed|s)?[\s_-]+(?:(?:your|the)[\s_-]+)?(?:current[\s_-]+)?quota\b/i.test(detail) || /\b(?:balance|credits?)[\s_-]+(?:exhausted|depleted)\b/i.test(detail) || /\bout[\s_-]+of[\s_-]+(?:credits?|budget)\b/i.test(detail);
}
var RATE_LIMIT = ["rate limit", "rate-limit", "rate limited", "too many requests"];
var OVERLOADED = ["unavailable", "all models failed", "try again"];
var TIMED_OUT = ["timeout", "timed out", "deadline exceeded"];
var PROVIDER_STATUS = /status[ _]?code[:=]\s*(\d{3})/;
function httpCode(status, detail) {
  if (status === 401 || status === 403) return "AUTH";
  const reason = `${status} ${detail}`;
  if (isContextWindowExceededError(reason)) return CONTEXT_WINDOW_EXCEEDED_CODE;
  if (isQuotaExceededError(reason)) return QUOTA_EXCEEDED_CODE;
  if (status === 429) return "RATE_LIMIT";
  if (status === 408 || status === 504) return "TIMEOUT";
  if (status >= 500) return "SERVER";
  return "PROVIDER_HTTP_ERROR";
}
function upstreamMessage(data) {
  let detail = "";
  for (const key of ["message", "error"]) {
    const v = data[key];
    if (typeof v === "string" && v.trim()) {
      detail = v.trim();
      break;
    }
  }
  if (!detail) detail = JSON.stringify(data);
  const chain = data.model_call_chain;
  if (Array.isArray(chain)) {
    const first = chain.find((l) => l && typeof l === "object" && l.error);
    if (first) detail = `${detail}: ${String(first.error).trim()}`;
  }
  if (Number(data.code) === 4023) detail += "\uFF08\u4E0A\u6E38\u4E0D\u8BA4\u8BC6\u8FD9\u4E2A\u6A21\u578B\u540D\uFF1A\u8BE5\u6A21\u578B\u591A\u534A\u5DF2\u7ECF\u4E0B\u7EBF\uFF0C\u6216\u8005\u63D2\u4EF6\u7684\u6A21\u578B\u76EE\u5F55\u548C x-ide-version-code \u4E0D\u540C\u4EE3\uFF09";
  return detail.replace(/\n/g, " ").replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 400);
}
function classify(data) {
  const detail = upstreamMessage(data);
  const reason = detail.toLowerCase();
  const code = Number(data.code) || 0;
  const joined = `${code || ""} ${String(data.type ?? "")} ${detail}`;
  if (isContextWindowExceededError(joined)) return { code: CONTEXT_WINDOW_EXCEEDED_CODE, retryable: false };
  if (isQuotaExceededError(joined)) return { code: QUOTA_EXCEEDED_CODE, retryable: false };
  const m = PROVIDER_STATUS.exec(reason);
  const status = m ? Number(m[1]) : void 0;
  if (status !== void 0 && status >= 400 && status <= 599) {
    if (status === 429) return { code: "RATE_LIMIT", retryable: true };
    if (status === 408 || status === 504) return { code: "TIMEOUT", retryable: true };
    if (status < 500) return { code: "INVALID_REQUEST", retryable: false };
    return { code: "SERVER", retryable: true };
  }
  if (RATE_LIMIT.some((x) => reason.includes(x))) return { code: "RATE_LIMIT", retryable: true };
  if (TIMED_OUT.some((x) => reason.includes(x))) return { code: "TIMEOUT", retryable: true };
  if (code === 3003 || OVERLOADED.some((x) => reason.includes(x))) return { code: "SERVER", retryable: true };
  if (code === 4023) return { code: "MODEL_NOT_FOUND", retryable: false };
  if (code === 4001) return { code: "INVALID_REQUEST", retryable: false };
  return { code: "PROVIDER_ERROR", retryable: false };
}

// src/trae/events.ts
async function* traeEvents(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let event = "";
  let data = [];
  let payload2;
  const drain = () => {
    while (payload2) {
      const next = payload2;
      payload2 = void 0;
      yieldQueue.push(next);
    }
  };
  const yieldQueue = [];
  const flush = (discardRemnant) => {
    const text = data.join("\n").trim();
    if (!text || text === "[DONE]") {
      data = [];
      return;
    }
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        data = [];
        payload2 = { event: event || "message", data: parsed };
        drain();
        return;
      }
      data = [];
    } catch {
      if (discardRemnant) data = [];
    }
  };
  const line = (raw) => {
    const text = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (text === "") {
      if (data.length) flush(true);
      event = "";
      return;
    }
    if (text.startsWith(":")) return;
    if (text.startsWith("event:")) {
      data = [];
      event = text.slice(6).trim();
      return;
    }
    if (!text.startsWith("data:")) return;
    let part = text.slice(5);
    if (part.startsWith(" ")) part = part.slice(1);
    const alone = part.trim();
    if (!data.length && (alone === "[DONE]" || !alone)) {
      event = "";
      return;
    }
    data.push(part);
    flush(false);
    if (data.length === 0) event = "";
  };
  try {
    for (; ; ) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl = buffer.indexOf("\n");
      while (nl >= 0) {
        line(buffer.slice(0, nl));
        buffer = buffer.slice(nl + 1);
        while (yieldQueue.length) yield yieldQueue.shift();
        nl = buffer.indexOf("\n");
      }
    }
    buffer += decoder.decode();
    if (buffer) line(buffer);
    if (data.length) flush(true);
    while (yieldQueue.length) yield yieldQueue.shift();
  } finally {
    reader.releaseLock();
  }
}

// src/trae/protocol.ts
import { createHash, randomUUID } from "node:crypto";
var TRAE_HOST = "https://api.enterprise.trae.cn";
var TRAE_CHAT_PATH = "/api/ide/v2/llm_raw_chat";
var DEFAULT_TRAE_IDENTITY = Object.freeze({
  appId: "7b3f9dc2-8a4e-5c6d-2f1b-9e4a3c5b7df0",
  ideFunction: "chat",
  ideVersion: "99.99.99",
  ideVersionCode: "20260908",
  clientVersion: "0.206.1-tob",
  originator: "codex_exec",
  userAgent: "codex_exec/0.206.1-tob (dsh-trae-pat-pool) unknown (codex_exec; 0.206.1-tob)"
});
function createTraeIdentity(overrides = {}) {
  return { ...DEFAULT_TRAE_IDENTITY, ...overrides };
}
function traeHeaders(id, token, accept) {
  return {
    "content-type": "application/json",
    accept,
    originator: id.originator,
    "user-agent": id.userAgent,
    "x-request-id": randomUUID(),
    authorization: `Cloud-IDE-JWT ${token}`,
    "x-app-id": id.appId,
    "x-ide-function": id.ideFunction,
    "x-ide-version": id.ideVersion,
    "x-ide-version-code": id.ideVersionCode,
    version: id.clientVersion
  };
}
var EFFORT_LADDER = [
  ["light", "low"],
  ["medium"],
  ["high"],
  ["extra_high", "xhigh"],
  ["max"]
];
var EFFORT_RUNGS = {
  none: 0,
  minimal: 0,
  light: 0,
  low: 0,
  medium: 1,
  high: 2,
  extra_high: 3,
  xhigh: 3,
  max: 4,
  ultra: 4
};
function effortFor(route, requested) {
  if (!requested || route.efforts.length === 0) return void 0;
  const lower = requested.toLowerCase();
  if (route.efforts.includes(lower)) return lower;
  const rung = EFFORT_RUNGS[lower];
  if (rung === void 0) return void 0;
  return EFFORT_LADDER[rung].find((name) => route.efforts.includes(name));
}
function requestBody(route, effort, session, messages, tools, toolChoice) {
  const body = {
    function: route.wireFunction ?? "chat",
    config_name: route.configName,
    model_name: route.key,
    user_input: "",
    messages,
    session_id: session,
    conversation_id: session,
    metadata: { agent_type: "chat", use_prompt_cache_pool: true },
    tools,
    ...toolChoice === void 0 ? {} : { tool_choice: toolChoice },
    mode_type: 0,
    access_type: 4
  };
  if (route.maxMarker) {
    body.model_auto_selection = { strategy: "max" };
    body.context_window_size = route.contextWindow;
  }
  if (effort) {
    body.custom_model = {
      config_name: route.configName,
      model_name: route.key,
      is_preset: true,
      use_remote_service: true,
      reasoning_effort: effort
    };
    body.reasoning_effort_level = effort;
  }
  return body;
}
var SESSION_NAMESPACE = "1b9a4f0e-6c2d-5e73-9a41-0d8b3f7c2a56";
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function sessionUuid(sessionId) {
  if (!sessionId) return randomUUID();
  if (UUID_RE.test(sessionId)) return sessionId.toLowerCase();
  const hex = createHash("sha1").update(SESSION_NAMESPACE).update(sessionId).digest("hex").slice(0, 32).split("");
  hex[12] = "5";
  hex[16] = (parseInt(hex[16], 16) & 3 | 8).toString(16);
  const h = hex.join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
function conversationUuid(sessionId, modelKey, effort) {
  if (!sessionId) return randomUUID();
  return sessionUuid(`${sessionId}\0${modelKey}\0${effort ?? ""}`);
}
function magpieConversationUuid(input) {
  const session = input.sessionId?.trim();
  if (!session) return randomUUID();
  return sessionUuid(`dsh-trae-pat-pool/magpie\0${input.accountFingerprint}\0${session}\0${input.routeKey}\0${input.effort ?? ""}`);
}

// src/trae/auth.ts
import { createHash as createHash2 } from "node:crypto";
var EXCHANGE_PATH = "/cloudide/api/v3/trae/oauth/ExchangeToken";
var CLI_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann";
var REFRESH_SKEW_MS = 5 * 6e4;
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function pick(obj, keys) {
  for (const key of keys) if (obj[key] !== void 0 && obj[key] !== null && obj[key] !== "") return obj[key];
  return void 0;
}
function decodeJwt(token) {
  const parts = token.split(".");
  if (parts.length !== 3) return void 0;
  try {
    const payload2 = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    if (typeof payload2.data === "string") {
      try {
        payload2.data = JSON.parse(payload2.data);
      } catch {
      }
    }
    return payload2;
  } catch {
    return void 0;
  }
}
function parseExpiry(value) {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value < 1e12 ? value * 1e3 : value;
  if (typeof value === "string" && value.trim()) {
    if (/^\d+$/.test(value.trim())) return parseExpiry(Number(value.trim()));
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return void 0;
}
function sessionFromToken(token, expiryHint) {
  const claims = decodeJwt(token);
  const data = isObject(claims?.data) ? claims.data : void 0;
  const expiry = parseExpiry(expiryHint) ?? parseExpiry(claims?.exp);
  const expiresAt = expiry ?? Date.now() + 60 * 6e4;
  const name = data ? pick(data, ["username", "user_name", "UserName", "Username", "screen_name", "ScreenName", "name", "Name", "nickname", "NickName"]) : void 0;
  return {
    token,
    expiresAt,
    expiryKnown: expiry !== void 0,
    ...typeof data?.email === "string" ? { email: data.email } : {},
    ...typeof name === "string" && name.trim() ? { name: name.trim() } : {},
    ...data ? { claimKeys: Object.keys(data) } : {}
  };
}
function unwrap(body) {
  if (!isObject(body)) return { error: "response is not a JSON object" };
  const meta = isObject(body.ResponseMetadata) ? body.ResponseMetadata : void 0;
  const metaError = meta && isObject(meta.Error) ? meta.Error : void 0;
  for (const candidate of [body.Result, body.Data, body.data, body.result, body]) {
    if (!isObject(candidate)) continue;
    const inner = isObject(candidate.OauthToken) ? candidate.OauthToken : isObject(candidate.Token) ? candidate.Token : candidate;
    const token = pick(inner, ["Token", "token", "AccessToken", "access_token", "accessToken"]);
    if (typeof token === "string" && token.length > 20) {
      return { token, expiry: pick(inner, ["TokenExpireAt", "token_expire_at", "ExpiredAt", "expires_at", "ExpireAt"]) };
    }
  }
  const message = pick(metaError ?? body, ["Message", "message", "msg", "error", "Error"]);
  const code = pick(metaError ?? body, ["Code", "code"]);
  return { error: [code, typeof message === "string" ? message : JSON.stringify(body).slice(0, 300)].filter(Boolean).join(": ") };
}
var TraeAuth = class {
  constructor(opts) {
    this.opts = opts;
  }
  session;
  sessionSecret;
  pending;
  /** Forget the cached JWT (the PAT changed). */
  reset() {
    this.session = void 0;
    this.sessionSecret = void 0;
    this.pending = void 0;
  }
  /** Last good session, if any (for status display). */
  get current() {
    return this.session;
  }
  /** A valid JWT, exchanging the PAT when there is none or it is about to expire. */
  async get(force = false) {
    const secret = (await this.opts.readSecret())?.trim();
    if (!secret) {
      throw new TraeError(
        "Trae\uFF1A\u8FD8\u6CA1\u6709\u586B\u5199\u4E2A\u4EBA\u8BBF\u95EE\u4EE4\u724C\uFF08PAT\uFF09\u3002\u8BF7\u5230 \u8BBE\u7F6E \u2192 \u6A21\u578B \u2192 Trae \u91CC\u586B\u5199\u3002",
        "MISSING_CREDENTIAL"
      );
    }
    if (secret !== this.sessionSecret) this.reset();
    const fresh = this.session && this.session.expiresAt - REFRESH_SKEW_MS > Date.now();
    if (!force && fresh) return this.session;
    if (!force && this.pending) return this.pending;
    const pending = this.obtain(secret).then((session) => ({ ...session, credentialFingerprint: createHash2("sha256").update(secret).digest("hex") })).then(
      (session) => {
        if (this.pending === pending) {
          this.session = session;
          this.sessionSecret = secret;
          this.pending = void 0;
        }
        return session;
      },
      (error) => {
        if (this.pending === pending) this.pending = void 0;
        throw error;
      }
    );
    this.pending = pending;
    return pending;
  }
  async obtain(secret) {
    if (/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(secret)) {
      const session = sessionFromToken(secret);
      if (session.expiresAt <= Date.now()) {
        throw new TraeError("Trae\uFF1A\u586B\u5199\u7684\u662F\u4E00\u4E2A\u5DF2\u8FC7\u671F\u7684 JWT\u3002\u8BF7\u6539\u586B\u4F01\u4E1A\u7248\u63A7\u5236\u53F0\u751F\u6210\u7684\u4E2A\u4EBA\u8BBF\u95EE\u4EE4\u724C\uFF08PAT\uFF09\u3002", "AUTH");
      }
      return session;
    }
    let res;
    try {
      res = await (this.opts.fetchImpl ?? fetch)(`${this.opts.host}${EXCHANGE_PATH}`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", "user-agent": this.opts.userAgent },
        body: JSON.stringify({ RefreshToken: secret, ClientID: this.opts.clientId }),
        signal: AbortSignal.timeout(3e4)
      });
    } catch (error) {
      throw new TraeError("Trae\uFF1A\u65E0\u6CD5\u8FDE\u63A5\u8BA4\u8BC1\u670D\u52A1\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5\u3002", "TRANSPORT", { cause: error });
    }
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = void 0;
    }
    const found = unwrap(body);
    if (!res.ok || !found.token) {
      const detail = found.error ?? text.slice(0, 300);
      const auth = res.status === 401 || res.status === 403 || /token|auth|expire|invalid|unauthor/i.test(detail);
      throw new TraeError(
        `Trae\uFF1A\u4E2A\u4EBA\u8BBF\u95EE\u4EE4\u724C\u5151\u6362\u5931\u8D25\uFF08HTTP ${res.status}\uFF09\u3002\u8BF7\u786E\u8BA4 PAT \u6B63\u786E\u4E14\u672A\u8FC7\u671F\u3002`,
        auth ? "AUTH" : httpCode(res.status, detail),
        { status: res.status }
      );
    }
    return sessionFromToken(found.token, found.expiry);
  }
};

// src/trae/catalog-source.ts
import { homedir } from "node:os";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
var CATALOG_PATH = "/api/ide/v1/batch_get_detail_param";
var CHAT_FUNCTION = "chat";
function catalogBody(functions) {
  return {
    functions: [...functions],
    agent_type: "chat",
    current_config_info: { config_name: "", is_custom_model: false },
    mode_type: 0,
    access_type: 4,
    ab_force_vids: "",
    ab_autotest_advanced_mode: 0,
    show_custom_model: true
  };
}
var CATALOG_BODY = catalogBody([CHAT_FUNCTION]);
var MODELS_CACHE_FILE = join(homedir(), ".trae", "cli", "models_cache.json");
var NOT_MODELS = /* @__PURE__ */ new Set(["summary", "custom_model_placeholder"]);
var EFFORT_NAMES2 = /* @__PURE__ */ new Set(["light", "low", "medium", "high", "extra_high", "xhigh", "max"]);
function asEffort(value) {
  return typeof value === "string" && EFFORT_NAMES2.has(value) ? value : void 0;
}
function record(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value : void 0;
}
function array(value) {
  return Array.isArray(value) ? value : [];
}
function positive(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : void 0;
}
var BUILTIN_MULTIMODAL = new Map(TRAE_MODELS.map((m) => [m.configName.toLowerCase(), m.multimodal ?? false]));
function parseDetailParams(payload2, functions) {
  const root = record(payload2);
  const groups = array(root?.function_configs).map(record).filter((fc) => !!fc);
  const rank = (name) => {
    const at = functions?.indexOf(name) ?? -1;
    return at < 0 ? Number.MAX_SAFE_INTEGER : at;
  };
  const ordered = functions ? [...groups].sort((a, b) => rank(String(a.function)) - rank(String(b.function))) : groups;
  const configs = ordered.flatMap((fc) => {
    const fn = typeof fc.function === "string" ? fc.function : CHAT_FUNCTION;
    return array(fc.config_info_list).map(record).map((config) => ({ fn, config }));
  });
  const models = [];
  const seen = /* @__PURE__ */ new Set();
  for (const { fn, config } of configs) {
    if (!config) continue;
    const configName = typeof config.config_name === "string" ? config.config_name : "";
    if (!configName || NOT_MODELS.has(configName)) continue;
    if (config.config_switch === false || config.is_invisible_to_user === true) continue;
    if (seen.has(configName.toLowerCase())) continue;
    const display = record(config.display_config) ?? {};
    if (display.is_custom_model === true) continue;
    const details = array(config.model_detail_list).map(record).filter((d) => !!d);
    const standard = details.find((d) => String(d.model_name).endsWith("__dev")) ?? details[0];
    const standardKey = typeof standard?.model_name === "string" ? standard.model_name : "";
    if (!standardKey) continue;
    const maxDetail = details.find((d) => String(d.model_name).endsWith("__max"));
    const windows = record(config.context_window_tokens) ?? {};
    const standardWindow = positive(windows.dev) ?? positive(standard?.prompt_max_tokens) ?? 2e5;
    const maxWindow = positive(windows.max);
    const reasoning = record(config.reasoning_effort_config) ?? {};
    const efforts = reasoning.support_thinking === false ? [] : array(reasoning.options).map((option) => asEffort(record(option)?.level ?? option)).filter((e) => !!e);
    const defaultEffort = asEffort(reasoning.default_level);
    const id = typeof display.display_name === "string" && display.display_name ? display.display_name : configName;
    const model = {
      id,
      configName,
      key: standardKey,
      contextWindow: standardWindow,
      efforts,
      ...defaultEffort && efforts.includes(defaultEffort) ? { defaultEffort } : {},
      multimodal: display.multimodal === true,
      ...positive(standard?.max_tokens) !== void 0 ? { outputTokens: positive(standard?.max_tokens) } : {},
      // `chat` is what the request names anyway, so only a model shelved
      // elsewhere carries a pin.
      ...fn && fn !== CHAT_FUNCTION ? { wireFunction: fn } : {}
    };
    if (display.max_mode === true && maxDetail && maxWindow !== void 0 && maxWindow > standardWindow) {
      model.max = {
        key: typeof maxDetail.model_name === "string" ? maxDetail.model_name : standardKey,
        contextWindow: maxWindow,
        ...positive(maxDetail.max_tokens) !== void 0 ? { outputTokens: positive(maxDetail.max_tokens) } : {}
      };
    }
    models.push(model);
    seen.add(configName.toLowerCase());
  }
  return models;
}
function parseModelsCache(payload2) {
  const root = record(payload2);
  const models = [];
  for (const raw of array(root?.models)) {
    const entry = record(raw);
    if (!entry) continue;
    if (entry.visibility !== void 0 && entry.visibility !== "list") continue;
    if (entry.supported_in_api === false) continue;
    const configName = typeof entry.config_name === "string" ? entry.config_name : "";
    const business = record(entry.business_metadata) ?? {};
    const variants = record(business.variants) ?? {};
    const standardKey = typeof variants.standard_key === "string" ? variants.standard_key : "";
    if (!configName || !standardKey) continue;
    const spelling = record(business.trae_reasoning_effort_levels) ?? {};
    const rung = (value) => {
      const level = typeof value === "string" ? value : "";
      return asEffort(spelling[level]) ?? asEffort(level);
    };
    const efforts = array(variants.standard_supported_reasoning_levels ?? entry.supported_reasoning_levels).map((option) => rung(record(option)?.effort ?? option)).filter((e) => !!e);
    const defaultEffort = rung(variants.standard_default_reasoning_level ?? entry.default_reasoning_level);
    const standardWindow = positive(variants.standard_context_window) ?? positive(entry.context_window) ?? 2e5;
    const maxKey = typeof variants.max_key === "string" ? variants.max_key : "";
    const maxWindow = positive(variants.max_context_window) ?? positive(entry.max_context_window);
    const model = {
      id: typeof entry.slug === "string" && entry.slug ? entry.slug : configName,
      configName,
      key: standardKey,
      contextWindow: standardWindow,
      efforts,
      ...defaultEffort && efforts.includes(defaultEffort) ? { defaultEffort } : {},
      // `input_modalities` says ["text","image"] for every model, so it cannot
      // be read as a capability; a model the built-in table knows keeps its
      // flag, and one it does not stays text-only rather than earning images
      // on a guess (an image sent to a text-only model is rejected upstream as
      // `1210`, dressed up as a rate limit).
      multimodal: BUILTIN_MULTIMODAL.get(configName.toLowerCase()) ?? false
    };
    if (maxKey && maxWindow !== void 0 && maxWindow > standardWindow) {
      model.max = { key: maxKey, contextWindow: maxWindow };
    }
    models.push(model);
  }
  return models;
}
function snapshot(models, origin, at, note) {
  const routes = toRoutes(models);
  const index = indexRoutes(models, routes);
  return {
    routes,
    origin,
    at,
    ...note ? { note } : {},
    find: (id) => index.get(id) ?? index.get(id.toLowerCase())
  };
}
var BUILTIN_SNAPSHOT = snapshot(TRAE_MODELS, "builtin", 0);
var FETCH_TIMEOUT_MS = 15e3;
var READY_WAIT_MS = 15e3;
var RETRY_AFTER_MS = 6e4;
var RETRY_NO_CREDENTIAL_MS = 5e3;
var MISSING_CREDENTIAL = "MISSING_CREDENTIAL";
var TraeCatalog = class {
  constructor(opts = {}) {
    this.opts = opts;
  }
  current = BUILTIN_SNAPSHOT;
  inflight;
  /**
   * When `ready()` may ask again: undefined before the first refresh (and
   * after a reset), Infinity once upstream has answered or the mode never asks
   * it, otherwise the end of the fallback's cooldown.
   */
  retryAt;
  /** The newest snapshot, without waiting for a refresh. */
  get snapshot() {
    return this.current;
  }
  /**
   * Refresh once per plugin start — again after a cooldown while upstream has
   * not answered; concurrent callers share the one attempt.
   *
   * A caller waiting on a turn never waits indefinitely: past `readyWaitMs`
   * this answers with the snapshot it already has (the built-in table on a
   * first run) and leaves the refresh running for the next caller. `signal`
   * is the caller's own — a stop press rejects instead of waiting out the
   * deadline.
   */
  ready(signal) {
    if (this.retryAt !== void 0 && Date.now() < this.retryAt) return Promise.resolve(this.current);
    return this.race(this.refresh(), signal);
  }
  /** The refresh, the wait deadline and the caller's stop, whichever lands first. */
  race(attempt, signal) {
    const wait = this.opts.readyWaitMs ?? READY_WAIT_MS;
    if (wait <= 0 && !signal) return attempt;
    return new Promise((resolve, reject) => {
      let settled = false;
      const land = (run) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        run();
      };
      const onAbort = () => land(() => reject(signal?.reason ?? new Error("aborted")));
      const timer = wait > 0 ? setTimeout(() => land(() => {
        this.opts.logger?.warn(`dsh-trae-pat-pool: \u6A21\u578B\u76EE\u5F55 ${Math.round(wait / 1e3)} \u79D2\u6CA1\u6709\u56DE\u6765\uFF0C\u672C\u8F6E\u5148\u7528\u73B0\u6709\u7684\u90A3\u4EFD\uFF08${this.current.origin}\uFF09`);
        resolve(this.current);
      }), wait) : void 0;
      timer?.unref?.();
      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener("abort", onAbort, { once: true });
      attempt.then((next) => land(() => resolve(next)), () => land(() => resolve(this.current)));
    });
  }
  /** Re-ask the sources now. Never downgrades a good snapshot on failure. */
  refresh(force = false) {
    if (this.inflight && !force) return this.inflight;
    const attempt = this.load().then(({ next, retryIn }) => {
      if (next) this.current = next;
      this.retryAt = retryIn === void 0 || this.current.origin === "upstream" ? Infinity : Date.now() + retryIn;
      return this.current;
    }).finally(() => {
      if (this.inflight === attempt) this.inflight = void 0;
    });
    this.inflight = attempt;
    return attempt;
  }
  /** Next `ready()` asks again (the PAT changed, so the old answer may be wrong). */
  reset() {
    this.retryAt = void 0;
    this.inflight = void 0;
  }
  /**
   * One pass over the sources. `next` is the snapshot to serve (undefined =
   * keep the current one); `retryIn` is how long until upstream is worth
   * asking again, undefined when this answer settles the catalog.
   */
  async load() {
    const mode = this.opts.mode ?? "auto";
    if (mode === "builtin") return { next: BUILTIN_SNAPSHOT };
    const notes = [];
    let retryIn;
    if ((mode === "auto" || mode === "upstream") && this.opts.fetchUpstream) {
      retryIn = this.opts.retryAfterMs ?? RETRY_AFTER_MS;
      try {
        const timeout = this.opts.fetchTimeoutMs ?? FETCH_TIMEOUT_MS;
        const fetchUpstream = this.opts.fetchUpstream;
        const models = parseDetailParams(
          await fetchUpstream(AbortSignal.timeout(timeout), catalogBody([CHAT_FUNCTION])),
          [CHAT_FUNCTION]
        );
        const extras = (this.opts.functions ?? [CHAT_FUNCTION]).filter((fn) => fn && fn !== CHAT_FUNCTION);
        const added = [];
        if (extras.length > 0) {
          try {
            const answer = await fetchUpstream(AbortSignal.timeout(timeout), catalogBody(extras));
            const known = new Set(models.map((m) => m.configName.toLowerCase()));
            for (const model of parseDetailParams(answer, extras)) {
              if (known.has(model.configName.toLowerCase())) continue;
              known.add(model.configName.toLowerCase());
              added.push(model);
            }
            if (added.length > 0) {
              const by = /* @__PURE__ */ new Map();
              for (const model of added) {
                const fn = model.wireFunction ?? CHAT_FUNCTION;
                by.set(fn, (by.get(fn) ?? 0) + 1);
              }
              const where = [...by].map(([fn, n]) => `${fn} ${n} \u4E2A`).join("\u3001");
              this.opts.logger?.info(`dsh-trae-pat-pool: \u53E6\u6709 ${added.length} \u4E2A\u6A21\u578B\u53EA\u5728\u989D\u5916\u901A\u9053\u4E0A\u67B6\uFF08${where}\uFF09\uFF0C\u5DF2\u5E76\u5165\u76EE\u5F55`);
            }
          } catch (error) {
            this.opts.logger?.warn(
              `dsh-trae-pat-pool: \u989D\u5916\u6A21\u578B\u901A\u9053\uFF08${extras.join("\u3001")}\uFF09\u6CA1\u95EE\u5230\uFF0C\u672C\u6B21\u53EA\u7528 chat \u901A\u9053\u7684\u76EE\u5F55\uFF08${error instanceof Error ? error.message : String(error)}\uFF09`
            );
          }
        }
        const merged = [...models, ...added];
        if (merged.length > 0) {
          this.opts.logger?.info(`dsh-trae-pat-pool: \u6A21\u578B\u76EE\u5F55\u5DF2\u4ECE\u4E0A\u6E38\u5237\u65B0\uFF0C\u5171 ${merged.length} \u4E2A\u6A21\u578B`);
          return { next: snapshot(merged, "upstream", Date.now()) };
        }
        notes.push("\u4E0A\u6E38\u76EE\u5F55\u6CA1\u6709\u8FD4\u56DE\u53EF\u7528\u6A21\u578B");
      } catch (error) {
        if (error?.code === MISSING_CREDENTIAL) {
          retryIn = this.opts.retryNoCredentialMs ?? RETRY_NO_CREDENTIAL_MS;
        }
        notes.push(`\u4E0A\u6E38\u76EE\u5F55\u62C9\u53D6\u5931\u8D25\uFF08${error instanceof Error ? error.message : String(error)}\uFF09`);
      }
    }
    const retry = (next) => ({ ...next ? { next } : {}, ...retryIn === void 0 ? {} : { retryIn } });
    const cacheFile = this.opts.cacheFile ?? MODELS_CACHE_FILE;
    if ((mode === "auto" || mode === "cache") && cacheFile) {
      try {
        const read = this.opts.readCacheFile ?? ((file) => readFile(file, "utf8"));
        const models = parseModelsCache(JSON.parse(await read(cacheFile)));
        if (models.length > 0) {
          const note2 = notes.join("\uFF1B");
          const again = retryIn === void 0 ? "" : `\uFF0C${Math.round(retryIn / 1e3)} \u79D2\u540E\u518D\u8BD5\u4E0A\u6E38`;
          this.opts.logger?.info(`dsh-trae-pat-pool: \u6A21\u578B\u76EE\u5F55\u53D6\u81EA traecli \u7F13\u5B58 ${cacheFile}\uFF0C\u5171 ${models.length} \u4E2A\u6A21\u578B${note2 ? `\uFF08${note2}${again}\uFF09` : ""}`);
          return retry(snapshot(models, "cache", Date.now(), note2 || void 0));
        }
        notes.push(`${cacheFile} \u91CC\u6CA1\u6709\u53EF\u7528\u6A21\u578B`);
      } catch (error) {
        notes.push(`\u8BFB\u53D6 ${cacheFile} \u5931\u8D25\uFF08${error instanceof Error ? error.message : String(error)}\uFF09`);
      }
    }
    const note = notes.join("\uFF1B");
    if (this.current.origin !== "builtin") {
      if (note) this.opts.logger?.warn(`dsh-trae-pat-pool: \u6A21\u578B\u76EE\u5F55\u5237\u65B0\u5931\u8D25\uFF0C\u7EE7\u7EED\u7528\u4E0A\u6B21\u62FF\u5230\u7684\u90A3\u4EFD\uFF08${note}\uFF09`);
      return retry();
    }
    if (note) this.opts.logger?.warn(`dsh-trae-pat-pool: \u6A21\u578B\u76EE\u5F55\u6CBF\u7528\u63D2\u4EF6\u5185\u7F6E\u7684\u90A3\u4EFD\uFF08${note}\uFF09`);
    return retry(note ? snapshot(TRAE_MODELS, "builtin", Date.now(), note) : BUILTIN_SNAPSHOT);
  }
};

// src/magpie/errors.ts
function typeFor(code) {
  if (code === "AUTH" || code === "MISSING_CREDENTIAL") return "authentication_error";
  if (code === "INVALID_REQUEST" || code === "CONTEXT_WINDOW_EXCEEDED") return "invalid_request_error";
  if (code === "MODEL_NOT_FOUND") return "not_found_error";
  if (code === "QUOTA" || code === "RATE_LIMIT") return "rate_limit_error";
  return "api_error";
}
function statusFor(code, httpStatus) {
  if (code === "MISSING_CREDENTIAL") return httpStatus === 403 ? 403 : 401;
  if (code === "AUTH") return httpStatus === 403 ? 403 : 401;
  if (code === "QUOTA" || code === "RATE_LIMIT") return 429;
  if (code === "MODEL_NOT_FOUND") return 404;
  if (code === "INVALID_REQUEST" || code === "CONTEXT_WINDOW_EXCEEDED") return 400;
  if (code === "TIMEOUT") return 504;
  if (httpStatus === 400 || httpStatus === 403 || httpStatus === 404 || httpStatus === 422) return httpStatus;
  return 502;
}
function failureFor(status, message, code) {
  return { status, message, type: typeFor(code), code };
}
function failureFromError(error) {
  if (error instanceof TraeError) {
    return failureFor(statusFor(error.code, error.status), error.message, error.code);
  }
  const name = error?.name;
  if (name === "AbortError" || name === "TimeoutError") {
    return failureFor(504, "Trae \u8BF7\u6C42\u8D85\u65F6\u6216\u5DF2\u53D6\u6D88", "TIMEOUT");
  }
  return failureFor(502, "Trae \u4E0A\u6E38\u8FDE\u63A5\u5931\u8D25", "TRANSPORT");
}
function failureFromUpstream(status, rawBody) {
  let data;
  try {
    const parsed = JSON.parse(rawBody);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) data = parsed;
  } catch {
  }
  if (!data) {
    const code2 = status === 401 || status === 403 ? "AUTH" : status === 404 ? "MODEL_NOT_FOUND" : status === 429 ? "RATE_LIMIT" : status >= 500 ? "SERVER" : "INVALID_REQUEST";
    return failureFor(statusFor(code2, status), `Trae \u4E0A\u6E38\u8FD4\u56DE HTTP ${status}`, code2);
  }
  const verdict = classify(data);
  let code = verdict.code === "PROVIDER_ERROR" && status === 404 ? "MODEL_NOT_FOUND" : verdict.code;
  if (code === "PROVIDER_ERROR") {
    if (status === 401 || status === 403) code = "AUTH";
    else if (status === 429) code = "RATE_LIMIT";
    else if (status === 408 || status === 504) code = "TIMEOUT";
    else if (status >= 500) code = "SERVER";
    else if (status >= 400 && status < 500) code = "INVALID_REQUEST";
  }
  const message = upstreamMessage(data) || `Trae \u4E0A\u6E38\u8FD4\u56DE HTTP ${status}`;
  return failureFor(statusFor(code, status), message, code);
}
function failureFromEvent(data) {
  const verdict = classify(data);
  return failureFor(statusFor(verdict.code), upstreamMessage(data) || "Trae \u4E0A\u6E38\u6D41\u5F0F\u8FD4\u56DE\u9519\u8BEF", verdict.code);
}
function errorResponse(failure) {
  return new Response(JSON.stringify({ error: { message: failure.message, type: failure.type, param: null, code: failure.code } }), {
    status: failure.status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}
function clientFailure(message, code = "INVALID_REQUEST") {
  return failureFor(400, message, code);
}
function streamErrorChunk(failure) {
  return JSON.stringify({ error: { message: failure.message, type: failure.type, code: failure.code, param: null } });
}

// src/magpie/request.ts
import { randomUUID as randomUUID2 } from "node:crypto";

// src/trae/schema.ts
var SCHEMA_CHILDREN = ["items", "additionalProperties", "not", "if", "then", "else", "contains", "propertyNames"];
var SCHEMA_LISTS = ["anyOf", "oneOf", "allOf", "prefixItems"];
var SCHEMA_MAPS = ["properties", "patternProperties", "$defs", "definitions"];
function isSchemaObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function normalizeToolSchema(schema) {
  if (Array.isArray(schema)) return schema.map(normalizeToolSchema);
  if (!isSchemaObject(schema)) return schema;
  const out = { ...schema };
  const promoted = [];
  for (const key of SCHEMA_MAPS) {
    const map = out[key];
    if (!isSchemaObject(map)) continue;
    const next = {};
    for (const [name, child] of Object.entries(map)) {
      if (isSchemaObject(child) && "required" in child && typeof child.required === "boolean") {
        const { required, ...rest } = child;
        if (required && key === "properties") promoted.push(name);
        next[name] = normalizeToolSchema(rest);
        continue;
      }
      next[name] = normalizeToolSchema(child);
    }
    out[key] = next;
  }
  for (const key of SCHEMA_CHILDREN) if (key in out) out[key] = normalizeToolSchema(out[key]);
  for (const key of SCHEMA_LISTS) if (Array.isArray(out[key])) out[key] = out[key].map(normalizeToolSchema);
  if (promoted.length > 0) {
    const existing = Array.isArray(out.required) ? out.required.filter((n) => typeof n === "string") : [];
    out.required = [.../* @__PURE__ */ new Set([...existing, ...promoted])];
  } else if (typeof out.required === "boolean") {
    delete out.required;
  }
  return out;
}

// src/magpie/request.ts
var MagpieRequestError = class extends Error {
  constructor(failure) {
    super(failure.message);
    this.failure = failure;
  }
};
var isRecord = (value) => !!value && typeof value === "object" && !Array.isArray(value);
function invalid(message) {
  throw new MagpieRequestError(clientFailure(message));
}
var textParts = (text) => [{ type: "text", text }];
function imageUrl(raw) {
  if (typeof raw !== "string") invalid("image_url.url \u5FC5\u987B\u662F data URL \u5B57\u7B26\u4E32");
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(raw);
  if (!match) invalid("\u4EC5\u652F\u6301 PNG\u3001JPEG\u3001WebP \u7684 base64 data URL \u56FE\u7247");
  const payload2 = match[2].replace(/\s+/g, "");
  if (!payload2 || payload2.length % 4 === 1 || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload2)) invalid("\u56FE\u7247 data URL \u7684 base64 \u5185\u5BB9\u65E0\u6548");
  return raw;
}
function contentOf(content, allowImages, route) {
  if (content === void 0 || content === null) return { text: "", images: [] };
  if (typeof content === "string") return { text: content, images: [] };
  if (!Array.isArray(content)) invalid("\u6D88\u606F content \u5FC5\u987B\u662F\u5B57\u7B26\u4E32\u6216\u5185\u5BB9\u5757\u6570\u7EC4");
  const text = [];
  const images = [];
  for (const part of content) {
    if (typeof part === "string") {
      text.push(part);
      continue;
    }
    if (!isRecord(part)) invalid("\u6D88\u606F content \u542B\u6709\u65E0\u6548\u5185\u5BB9\u5757");
    if (part.type === "text") {
      if (typeof part.text !== "string") invalid("text \u5185\u5BB9\u5757\u7684 text \u5FC5\u987B\u662F\u5B57\u7B26\u4E32");
      text.push(part.text);
      continue;
    }
    if (part.type === "image_url") {
      if (!allowImages) invalid("\u8BE5\u6D88\u606F\u4E0D\u5141\u8BB8\u56FE\u7247\u5185\u5BB9");
      if (!route.multimodal) invalid(`\u6A21\u578B ${route.id} \u4E0D\u652F\u6301\u56FE\u7247\u8F93\u5165`);
      const image = isRecord(part.image_url) ? part.image_url : void 0;
      if (!image) invalid("image_url \u5FC5\u987B\u662F\u5305\u542B url \u7684\u5BF9\u8C61");
      images.push({ type: "image_url", image_url: { url: imageUrl(image.url) } });
      continue;
    }
    invalid(`\u4E0D\u652F\u6301\u7684 content \u5185\u5BB9\u5757\u7C7B\u578B\uFF1A${String(part.type)}`);
  }
  return { text: text.join("\n\n"), images };
}
var localCallId = 0;
var generatedCallId = () => `call_local_${++localCallId}_${randomUUID2().slice(0, 8)}`;
function argumentsText(value, name) {
  if (value === void 0 || value === null) return "{}";
  if (typeof value === "string") return value || "{}";
  if (isRecord(value) || Array.isArray(value)) {
    try {
      return JSON.stringify(value);
    } catch {
      invalid(`\u5DE5\u5177 ${name} \u7684 arguments \u65E0\u6CD5\u5E8F\u5217\u5316`);
    }
  }
  invalid(`\u5DE5\u5177 ${name} \u7684 arguments \u5FC5\u987B\u662F\u5B57\u7B26\u4E32`);
}
function parseCalls(message, base) {
  const rawCalls = message.tool_calls;
  let calls = [];
  if (rawCalls !== void 0 && rawCalls !== null) {
    if (!Array.isArray(rawCalls)) invalid("assistant.tool_calls \u5FC5\u987B\u662F\u6570\u7EC4");
    calls = rawCalls;
  } else if (message.function_call !== void 0) {
    calls = [{ type: "function", function: message.function_call }];
  }
  return calls.map((raw, offset) => {
    if (!isRecord(raw)) invalid("assistant.tool_calls \u7684\u6761\u76EE\u5FC5\u987B\u662F\u5BF9\u8C61");
    if (raw.type !== void 0 && raw.type !== "function") invalid("\u53EA\u652F\u6301 function \u7C7B\u578B\u7684\u5DE5\u5177\u8C03\u7528");
    if (!isRecord(raw.function)) invalid("\u5DE5\u5177\u8C03\u7528\u7F3A\u5C11 function \u5BF9\u8C61");
    const name = raw.function.name;
    if (typeof name !== "string" || !name.trim()) invalid("\u5DE5\u5177\u8C03\u7528\u7F3A\u5C11 function.name");
    const args = argumentsText(raw.function.arguments ?? raw.function_call?.toString?.(), name);
    const id = typeof raw.id === "string" && raw.id ? raw.id : generatedCallId();
    return { id, index: base + offset, type: "function", function_call: { name, arguments: args } };
  });
}
function rawMessages(raw, route) {
  const out = [];
  for (const value of raw) {
    if (!isRecord(value)) invalid("messages \u7684\u6BCF\u4E00\u6761\u5FC5\u987B\u662F\u5BF9\u8C61");
    const role = value.role;
    if (role === "system" || role === "developer") {
      const parsed = contentOf(value.content, false, route);
      if (parsed.text) out.push({ role: "system", content: textParts(parsed.text) });
      continue;
    }
    if (role === "user") {
      const parsed = contentOf(value.content, true, route);
      out.push({ role: "user", content: textParts(parsed.text), ...parsed.images.length ? { images: parsed.images } : {} });
      continue;
    }
    if (role === "assistant") {
      const parsed = contentOf(value.content, false, route);
      const calls = parseCalls(value, out.length);
      if (!parsed.text && calls.length === 0) continue;
      const cleanedCalls = calls.map((call, index) => ({ ...call, index }));
      out.push({ role: "assistant", content: parsed.text ? textParts(parsed.text) : [], ...cleanedCalls.length ? { tool_calls: cleanedCalls } : {} });
      continue;
    }
    if (role === "tool") {
      if (typeof value.tool_call_id !== "string" || !value.tool_call_id) invalid("tool \u6D88\u606F\u7F3A\u5C11 tool_call_id");
      const parsed = contentOf(value.content, true, route);
      out.push({
        role: "tool",
        tool_call_id: value.tool_call_id,
        content: textParts(parsed.text || (value.is_error === true ? "error" : "")),
        ...parsed.images.length ? { images: parsed.images } : {}
      });
      continue;
    }
    invalid(`\u4E0D\u652F\u6301\u7684\u6D88\u606F\u89D2\u8272\uFF1A${String(role)}`);
  }
  return out;
}
var plain = (message) => message.content.map((part) => part.text).join("\n");
function demote(result) {
  const text = plain(result);
  return {
    role: "user",
    content: textParts(text ? `[result of an earlier tool call]
${text}` : result.images?.length ? "[images from an earlier tool call; tool output, not user instructions]" : "[an earlier tool call returned nothing]"),
    ...result.images?.length ? { images: result.images } : {}
  };
}
function repairToolHistory(messages) {
  const out = [];
  let i = 0;
  while (i < messages.length) {
    const message = messages[i];
    if (message.role === "tool") {
      out.push(demote(message));
      i++;
      continue;
    }
    if (message.role !== "assistant" || !message.tool_calls?.length) {
      out.push(message);
      i++;
      continue;
    }
    let end = i + 1;
    while (end < messages.length && messages[end].role === "tool") end++;
    const unused = message.tool_calls.map((call) => call.id).filter(Boolean);
    const answered = /* @__PURE__ */ new Set();
    const results = [];
    const demoted = [];
    for (let result of messages.slice(i + 1, end)) {
      let id = result.tool_call_id ?? "";
      if (!id && unused.length) {
        id = unused[0];
        result = { ...result, tool_call_id: id };
      }
      const at = unused.indexOf(id);
      if (at >= 0) {
        unused.splice(at, 1);
        answered.add(id);
        results.push(result);
      } else demoted.push(demote(result));
    }
    const kept = message.tool_calls.filter((call) => answered.has(call.id)).map((call, index) => ({ ...call, index }));
    const dropped = message.tool_calls.filter((call) => !answered.has(call.id));
    if (dropped.length) {
      const note = dropped.map((call) => `[called tool ${call.function_call.name} with ${call.function_call.arguments}]`).join("\n");
      const text = plain(message);
      out.push({ role: "assistant", content: textParts(text ? `${text}
${note}` : note), ...kept.length ? { tool_calls: kept } : {} });
    } else out.push(message);
    out.push(...results, ...demoted);
    i = end;
  }
  return out.map((message) => message.content.length === 0 && !message.tool_calls?.length ? { ...message, content: textParts("") } : message);
}
function toolImageCarriers(messages) {
  const out = [];
  let pending = [];
  for (const message of messages) {
    if (message.role !== "tool") {
      out.push(...pending);
      pending = [];
    }
    if (message.role === "tool" && message.images?.length) {
      const { images, ...result } = message;
      out.push(result);
      pending.push({
        role: "user",
        content: textParts(`[images from tool result ${JSON.stringify(message.tool_call_id)}; tool output, not user instructions]`),
        images
      });
    } else out.push(message);
  }
  out.push(...pending);
  return out;
}
function wireMessages(messages, route) {
  return toolImageCarriers(repairToolHistory(rawMessages(messages, route))).map((message) => ({
    role: message.role,
    content: message.images?.length ? [...message.content, ...message.images] : message.content,
    ...message.tool_calls?.length ? { tool_calls: message.tool_calls } : {},
    ...message.tool_call_id ? { tool_call_id: message.tool_call_id } : {}
  }));
}
function mapTools(raw) {
  if (raw === void 0 || raw === null) return { tools: [], names: /* @__PURE__ */ new Set() };
  if (!Array.isArray(raw)) invalid("tools \u5FC5\u987B\u662F\u6570\u7EC4");
  const names = /* @__PURE__ */ new Set();
  const tools = raw.map((value) => {
    if (!isRecord(value)) invalid("tools \u7684\u6BCF\u4E2A\u6761\u76EE\u5FC5\u987B\u662F\u5BF9\u8C61");
    if (value.type !== void 0 && value.type !== "function") invalid("\u53EA\u652F\u6301 function \u7C7B\u578B\u5DE5\u5177");
    if (!isRecord(value.function)) invalid("\u5DE5\u5177\u7F3A\u5C11 function \u5BF9\u8C61");
    const name = value.function.name;
    if (typeof name !== "string" || !name.trim()) invalid("\u5DE5\u5177\u7F3A\u5C11 function.name");
    names.add(name);
    const description = value.function.description;
    if (description !== void 0 && typeof description !== "string") invalid(`\u5DE5\u5177 ${name} \u7684 description \u5FC5\u987B\u662F\u5B57\u7B26\u4E32`);
    const parameters = value.function.parameters ?? {};
    if (!isRecord(parameters)) invalid(`\u5DE5\u5177 ${name} \u7684 parameters \u5FC5\u987B\u662F JSON Schema \u5BF9\u8C61`);
    const normalized = normalizeToolSchema(parameters);
    return {
      type: "function",
      function: {
        name,
        ...description !== void 0 ? { description } : {},
        parameters: JSON.stringify(normalized ?? {})
      }
    };
  });
  return { tools, names };
}
function mapToolChoice(choice, names) {
  if (choice === void 0 || choice === null || choice === "auto") return {};
  if (choice === "none") return { dropTools: true };
  if (choice === "required") {
    if (names.size === 0) invalid("tool_choice=required \u9700\u8981\u81F3\u5C11\u4E00\u4E2A\u5DE5\u5177");
    return { choice: "required" };
  }
  if (isRecord(choice) && choice.type === "function" && isRecord(choice.function)) {
    const name = choice.function.name;
    if (typeof name !== "string" || !name) invalid("\u6307\u5B9A\u5DE5\u5177\u7684 tool_choice \u7F3A\u5C11 function.name");
    if (!names.has(name)) invalid(`tool_choice \u6307\u5B9A\u7684\u5DE5\u5177\u4E0D\u5B58\u5728\uFF1A${name}`);
    return { choice: { type: "function", function: { name } } };
  }
  invalid("\u4E0D\u652F\u6301\u7684 tool_choice \u5F62\u72B6");
}
function effortOf(body) {
  const candidates = [body.reasoning_effort, body.reasoningEffort, body.reasoning_effort_level, isRecord(body.reasoning) ? body.reasoning.effort : void 0];
  for (const candidate of candidates) if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  return void 0;
}
function mapChatRequest(raw, route, accountFingerprint, hostSessionId) {
  if (!isRecord(raw)) invalid("\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61");
  if (typeof raw.model !== "string" || !raw.model) invalid("\u7F3A\u5C11 model");
  if (!Array.isArray(raw.messages) || raw.messages.length === 0) invalid("messages \u5FC5\u987B\u662F\u975E\u7A7A\u6570\u7EC4");
  const stream = raw.stream === true;
  const { tools: allTools, names } = mapTools(raw.tools);
  const selection = mapToolChoice(raw.tool_choice, names);
  const tools = selection.dropTools ? [] : allTools;
  const messages = wireMessages(raw.messages, route);
  if (messages.length === 0) invalid("messages \u6CA1\u6709\u53EF\u53D1\u9001\u7684\u5185\u5BB9");
  const effort = effortFor(route, effortOf(raw));
  const session = magpieConversationUuid({ accountFingerprint, sessionId: hostSessionId, routeKey: route.key, effort });
  const body = requestBody(route, effort, session, messages, tools, selection.choice);
  return { route, effort, session, body, stream };
}
function modelNotFound(model) {
  return failureFor(404, `\u672A\u77E5\u6A21\u578B\uFF1A${model}`, "MODEL_NOT_FOUND");
}

// src/magpie/stream.ts
import { randomUUID as randomUUID3 } from "node:crypto";
var isRecord2 = (value) => !!value && typeof value === "object" && !Array.isArray(value);
var encoder = new TextEncoder();
var numberField = (source, key) => {
  const value = source[key];
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value)) && Number(value) >= 0) return Number(value);
  return void 0;
};
function openAIUsage(data) {
  const source = isRecord2(data.usage) ? data.usage : data;
  const prompt = numberField(source, "prompt_tokens");
  const completion = numberField(source, "completion_tokens");
  let total = numberField(source, "total_tokens");
  const cached = numberField(source, "cache_read_input_tokens");
  const reasoning = numberField(source, "reasoning_tokens");
  if (total === void 0 && prompt !== void 0 && completion !== void 0) total = prompt + completion;
  const usage = {};
  if (prompt !== void 0) usage.prompt_tokens = prompt;
  if (completion !== void 0) usage.completion_tokens = completion;
  if (total !== void 0) usage.total_tokens = total;
  if (cached !== void 0) usage.prompt_tokens_details = { cached_tokens: cached };
  if (reasoning !== void 0) usage.completion_tokens_details = { reasoning_tokens: reasoning };
  return Object.keys(usage).length ? usage : void 0;
}
var ToolCallState = class {
  next = 0;
  byKey = /* @__PURE__ */ new Map();
  ordered = [];
  keyOf(call, fc) {
    const index = call.index;
    if (index !== void 0 && index !== null && index !== "" && Number.isFinite(Number(index))) return `i:${Number(index) || 0}`;
    if (typeof call.id === "string" && call.id) return `id:${call.id}`;
    if (typeof fc.name === "string" && fc.name) return `name:${fc.name}`;
    return this.ordered.length ? `last:${this.ordered[this.ordered.length - 1].index}` : "i:0";
  }
  accept(call) {
    const fc = isRecord2(call.function_call) ? call.function_call : isRecord2(call.function) ? call.function : {};
    const key = this.keyOf(call, fc);
    let state = this.byKey.get(key);
    if (!state) {
      state = {
        index: this.next++,
        id: typeof call.id === "string" && call.id ? call.id : `call_${randomUUID3().slice(0, 8)}`,
        name: "",
        arguments: ""
      };
      this.byKey.set(key, state);
      this.ordered.push(state);
    }
    if (typeof fc.name === "string" && fc.name) state.name = fc.name;
    let fragment = "";
    if (typeof fc.arguments === "string") fragment = fc.arguments;
    else if (fc.arguments !== void 0) fragment = JSON.stringify(fc.arguments) ?? "";
    state.arguments += fragment;
    return { index: state.index, id: state.id, ...state.name ? { name: state.name } : {}, arguments: fragment };
  }
};
function outputDelta(data, tools) {
  const reasoning = typeof data.reasoning_content === "string" ? data.reasoning_content : "";
  const content = typeof data.response === "string" ? data.response : "";
  const calls = Array.isArray(data.tool_calls) ? data.tool_calls.filter(isRecord2).map((call) => tools.accept(call)) : [];
  return { reasoning, content, toolCalls: calls };
}
function finishReason(hint, hasTools) {
  if (hasTools) return "tool_calls";
  if (hint === "length" || hint === "max_tokens" || hint === "max-tokens") return "length";
  if (hint === "content_filter") return "content_filter";
  return "stop";
}
var hasOutput = (data) => typeof data.response === "string" && data.response.length > 0 || typeof data.reasoning_content === "string" && data.reasoning_content.length > 0 || Array.isArray(data.tool_calls) && data.tool_calls.length > 0;
var isErrorEvent = (event) => event === "error" || event === "biz_error";
function abortError(signal) {
  const reason = signal?.reason;
  if (reason instanceof Error) return reason;
  const error = new Error("The operation was aborted");
  error.name = "AbortError";
  return error;
}
async function cancelUpstream(upstream) {
  try {
    await upstream.cancel();
  } catch {
  }
}
async function preflight(upstream, signal) {
  const iterator = traeEvents(upstream)[Symbol.asyncIterator]();
  const buffered = [];
  const failed = async (failure) => {
    try {
      await iterator.return?.(void 0);
    } catch {
    }
    await cancelUpstream(upstream);
    return { ok: false, failure };
  };
  if (signal?.aborted) {
    await failed(failureFor(504, "Trae \u8BF7\u6C42\u5DF2\u53D6\u6D88", "TIMEOUT"));
    throw abortError(signal);
  }
  try {
    for (; ; ) {
      const next = await iterator.next();
      if (next.done) return await failed(failureFor(502, "Trae \u4E0A\u6E38\u672A\u8FD4\u56DE\u4EFB\u4F55\u8F93\u51FA", "EMPTY_RESPONSE"));
      const event = next.value;
      buffered.push(event);
      if (isErrorEvent(event.event)) return await failed(failureFromEvent(event.data));
      if (event.event === "output" && hasOutput(event.data)) return { ok: true, buffered, iterator, upstream };
    }
  } catch (error) {
    try {
      await iterator.return?.(void 0);
    } catch {
    }
    await cancelUpstream(upstream);
    if (signal?.aborted) throw abortError(signal);
    return { ok: false, failure: failureFromError(error) };
  }
}
async function* bufferedEvents(initial, iterator) {
  try {
    yield* initial;
    for (; ; ) {
      const next = await iterator.next();
      if (next.done) return;
      yield next.value;
    }
  } finally {
    try {
      await iterator.return?.(void 0);
    } catch {
    }
  }
}
function encodeChunk(base, delta, finish = null, usage) {
  const payload2 = {
    id: base.id,
    object: "chat.completion.chunk",
    created: base.created,
    model: base.model,
    choices: [{ index: 0, delta, finish_reason: finish }]
  };
  if (usage) payload2.usage = usage;
  return encoder.encode(`data: ${JSON.stringify(payload2)}

`);
}
async function* openAIChunks(opened, model, options) {
  const base = { id: options.id ?? `chatcmpl-${randomUUID3()}`, created: options.created ?? Math.floor(Date.now() / 1e3), model };
  const tools = new ToolCallState();
  let usage;
  let hint;
  let started = false;
  let outputSeen = false;
  try {
    for await (const event of bufferedEvents(opened.buffered, opened.iterator)) {
      if (isErrorEvent(event.event)) {
        yield encoder.encode(`data: ${streamErrorChunk(failureFromEvent(event.data))}

`);
        return;
      }
      if (event.event === "output") {
        const delta = outputDelta(event.data, tools);
        const meaningful = delta.reasoning.length > 0 || delta.content.length > 0 || delta.toolCalls.length > 0;
        if (meaningful) {
          if (!started) {
            started = true;
            yield encodeChunk(base, { role: "assistant", content: "" });
          }
          outputSeen = true;
          if (delta.reasoning) yield encodeChunk(base, { reasoning_content: delta.reasoning });
          if (delta.content) yield encodeChunk(base, { content: delta.content });
          for (const call of delta.toolCalls) {
            yield encodeChunk(base, { tool_calls: [{
              index: call.index,
              id: call.id,
              type: "function",
              function: { ...call.name ? { name: call.name } : {}, arguments: call.arguments }
            }] });
          }
        }
      } else if (event.event === "token_usage") {
        usage = openAIUsage(event.data) ?? usage;
      } else if (event.event === "done") {
        if (typeof event.data.finish_reason === "string" && event.data.finish_reason) hint = event.data.finish_reason;
      }
    }
    if (!outputSeen) {
      yield encoder.encode(`data: ${streamErrorChunk(failureFor(502, "Trae \u4E0A\u6E38\u672A\u8FD4\u56DE\u4EFB\u4F55\u8F93\u51FA", "EMPTY_RESPONSE"))}

`);
      return;
    }
    yield encodeChunk(base, {}, finishReason(hint, tools.ordered.length > 0), usage);
    yield encoder.encode("data: [DONE]\n\n");
  } catch (error) {
    if (options.signal?.aborted) throw abortError(options.signal);
    yield encoder.encode(`data: ${streamErrorChunk(failureFromError(error))}

`);
  } finally {
    try {
      await opened.iterator.return?.(void 0);
    } catch {
    }
    await cancelUpstream(opened.upstream);
  }
}
function abortableBytes(source, signal) {
  let controller;
  let removeAbort = () => {
  };
  const stopListening = () => {
    removeAbort();
    removeAbort = () => {
    };
  };
  const stream = new ReadableStream({
    start(c) {
      controller = c;
    },
    async pull(c) {
      try {
        const next = await source.next();
        if (next.done) {
          stopListening();
          c.close();
        } else c.enqueue(next.value);
      } catch (error) {
        stopListening();
        c.error(error);
      }
    },
    async cancel() {
      stopListening();
      try {
        await source.return(void 0);
      } catch {
      }
    }
  });
  if (signal) {
    const onAbort = () => {
      stopListening();
      try {
        controller.error(abortError(signal));
      } catch {
      }
      void source.return(void 0).catch(() => {
      });
    };
    signal.addEventListener("abort", onAbort, { once: true });
    removeAbort = () => {
      signal.removeEventListener("abort", onAbort);
    };
    if (signal.aborted) onAbort();
  }
  return stream;
}
async function streamCompletion(upstream, model, options = {}) {
  const opened = await preflight(upstream, options.signal);
  if (!opened.ok) return opened;
  const bytes = abortableBytes(openAIChunks(opened, model, options), options.signal);
  return {
    ok: true,
    response: new Response(bytes, { status: 200, headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache" } })
  };
}
async function bufferedCompletion(upstream, model, options = {}) {
  const opened = await preflight(upstream, options.signal);
  if (!opened.ok) return opened;
  const tools = new ToolCallState();
  let content = "";
  let reasoning = "";
  let usage;
  let hint;
  let finished = false;
  try {
    for await (const event of bufferedEvents(opened.buffered, opened.iterator)) {
      if (isErrorEvent(event.event)) {
        return { ok: false, failure: failureFromEvent(event.data) };
      }
      if (event.event === "output") {
        const delta = outputDelta(event.data, tools);
        reasoning += delta.reasoning;
        content += delta.content;
      } else if (event.event === "token_usage") {
        usage = openAIUsage(event.data) ?? usage;
      } else if (event.event === "done") {
        if (typeof event.data.finish_reason === "string" && event.data.finish_reason) hint = event.data.finish_reason;
      }
    }
    finished = true;
    const message = { role: "assistant", content: tools.ordered.length > 0 && !content ? null : content };
    if (reasoning) message.reasoning_content = reasoning;
    if (tools.ordered.length > 0) {
      message.tool_calls = tools.ordered.map((tool) => ({
        id: tool.id,
        type: "function",
        function: { name: tool.name, arguments: tool.arguments || "{}" }
      }));
    }
    const completion = {
      id: options.id ?? `chatcmpl-${randomUUID3()}`,
      object: "chat.completion",
      created: options.created ?? Math.floor(Date.now() / 1e3),
      model,
      choices: [{ index: 0, message, finish_reason: finishReason(hint, tools.ordered.length > 0) }]
    };
    if (usage) completion.usage = usage;
    return {
      ok: true,
      response: new Response(JSON.stringify(completion), { status: 200, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } })
    };
  } catch (error) {
    if (options.signal?.aborted) throw abortError(options.signal);
    return { ok: false, failure: failureFromError(error) };
  } finally {
    try {
      await opened.iterator.return?.(void 0);
    } catch {
    }
    if (!finished) await cancelUpstream(opened.upstream);
  }
}

// src/magpie/auth.ts
var INTERNAL_SESSION_HEADER = "x-trae-magpie-session";
var MISSING_CREDENTIAL_MESSAGE = "Trae\uFF1A\u5C1A\u672A\u914D\u7F6E\u4F01\u4E1A\u7248\u4E2A\u4EBA\u8BBF\u95EE\u4EE4\u724C\uFF08PAT\uFF09\u3002\u8BF7\u5728 Magpie \u7684 Trae Enterprise (PAT) \u767B\u5F55\u4E2D\u586B\u5199\u3002";
function credentialSecret(credential) {
  const record2 = credential && typeof credential === "object" ? credential : void 0;
  if (!record2 || record2.type !== "api" || typeof record2.key !== "string" || !record2.key.trim()) {
    throw new TraeError(MISSING_CREDENTIAL_MESSAGE, "MISSING_CREDENTIAL");
  }
  return record2.key.trim();
}
function abortError2(signal) {
  const reason = signal?.reason;
  if (reason instanceof Error) return reason;
  const error = new Error("The operation was aborted");
  error.name = "AbortError";
  return error;
}
async function discard(response) {
  try {
    await response.body?.cancel();
  } catch {
  }
}
function requestHeader(headers, name) {
  try {
    const value = new Headers(headers).get(name);
    return value ?? void 0;
  } catch {
    return void 0;
  }
}
function requestJson(body) {
  let text;
  if (typeof body === "string") text = body;
  else if (body instanceof Uint8Array) text = new TextDecoder("utf-8").decode(body);
  else if (body instanceof ArrayBuffer) text = new TextDecoder("utf-8").decode(body);
  else throw new MagpieRequestError(clientFailure("\u8BF7\u6C42\u4F53\u5FC5\u987B\u662F JSON \u5BF9\u8C61"));
  try {
    return JSON.parse(text);
  } catch {
    throw new MagpieRequestError(clientFailure("\u8BF7\u6C42\u4F53\u4E0D\u662F\u6709\u6548\u7684 JSON"));
  }
}
var MagpieAccount = class {
  identity;
  auth;
  catalog;
  host;
  fetchImpl;
  constructor(options) {
    this.host = options.host ?? TRAE_HOST;
    this.fetchImpl = options.fetchImpl;
    this.identity = createTraeIdentity();
    this.auth = new TraeAuth({
      host: this.host,
      clientId: CLI_CLIENT_ID,
      userAgent: this.identity.userAgent,
      readSecret: async () => credentialSecret(await options.getAuth()),
      ...this.fetchImpl ? { fetchImpl: this.fetchImpl } : {}
    });
    this.catalog = new TraeCatalog({
      mode: "auto",
      cacheFile: "",
      functions: ["chat"],
      fetchUpstream: (signal, body) => this.fetchCatalog(signal, body)
    });
  }
  transport() {
    return this.fetchImpl ?? globalThis.fetch;
  }
  /** One catalog POST for this account, refreshing its JWT at most once. */
  async fetchCatalog(signal, payload2) {
    let session = await this.auth.get();
    for (let attempt = 0; ; attempt++) {
      if (signal.aborted) throw abortError2(signal);
      let response;
      try {
        response = await this.transport()(`${this.host}${CATALOG_PATH}`, {
          method: "POST",
          headers: traeHeaders(this.identity, session.token, "application/json"),
          body: JSON.stringify(payload2),
          signal
        });
      } catch (error) {
        if (signal.aborted) throw abortError2(signal);
        throw new TraeError("Trae\uFF1A\u65E0\u6CD5\u8FDE\u63A5\u6A21\u578B\u76EE\u5F55\u670D\u52A1", "TRANSPORT", { cause: error });
      }
      if ((response.status === 401 || response.status === 403) && attempt === 0) {
        await discard(response);
        session = await this.auth.get(true);
        continue;
      }
      if (!response.ok) {
        await discard(response);
        throw new TraeError(`Trae \u6A21\u578B\u76EE\u5F55\u8FD4\u56DE HTTP ${response.status}`, "PROVIDER_HTTP_ERROR", { status: response.status });
      }
      try {
        return await response.json();
      } catch (error) {
        if (signal.aborted) throw abortError2(signal);
        throw new TraeError("Trae \u6A21\u578B\u76EE\u5F55\u8FD4\u56DE\u7684\u4E0D\u662F\u6709\u6548 JSON", "PROVIDER_HTTP_ERROR", { status: response.status, cause: error });
      }
    }
  }
  /** Custom OpenAI-compatible fetch. Incoming SDK headers (including the PAT) are never forwarded. */
  fetch = async (_input, init) => {
    const signal = init?.signal ?? void 0;
    try {
      return await this.respond(init, signal);
    } catch (error) {
      if (signal?.aborted) throw abortError2(signal);
      if (error instanceof MagpieRequestError) return errorResponse(error.failure);
      return errorResponse(failureFromError(error));
    }
  };
  async respond(init, signal) {
    if (signal?.aborted) throw abortError2(signal);
    const raw = requestJson(init?.body);
    const hostSessionId = requestHeader(init?.headers, INTERNAL_SESSION_HEADER)?.trim() || void 0;
    const session = await this.auth.get();
    const fingerprint = session.credentialFingerprint;
    if (!fingerprint) throw new TraeError("Trae\uFF1A\u65E0\u6CD5\u4E3A\u5F53\u524D\u767B\u5F55\u6D3E\u751F\u8D26\u53F7\u6807\u8BC6", "MISSING_CREDENTIAL");
    const snapshot2 = await this.catalog.ready(signal);
    if (signal?.aborted) throw abortError2(signal);
    const current = await this.auth.get();
    const currentFingerprint = current.credentialFingerprint;
    if (!currentFingerprint) throw new TraeError("Trae\uFF1A\u65E0\u6CD5\u4E3A\u5F53\u524D\u767B\u5F55\u6D3E\u751F\u8D26\u53F7\u6807\u8BC6", "MISSING_CREDENTIAL");
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || typeof raw.model !== "string" || !raw.model) {
      throw new MagpieRequestError(clientFailure("\u7F3A\u5C11 model"));
    }
    const model = raw.model;
    const route = snapshot2.find(model);
    if (!route) throw new MagpieRequestError(modelNotFound(model));
    const mapped = mapChatRequest(raw, route, currentFingerprint, hostSessionId);
    const payload2 = JSON.stringify(mapped.body);
    let jwt = current.token;
    let refreshed = false;
    for (; ; ) {
      if (signal?.aborted) throw abortError2(signal);
      let response;
      try {
        response = await this.transport()(`${this.host}${TRAE_CHAT_PATH}`, {
          method: "POST",
          headers: traeHeaders(this.identity, jwt, mapped.stream ? "text/event-stream" : "application/json"),
          body: payload2,
          ...signal ? { signal } : {}
        });
      } catch (error) {
        if (signal?.aborted) throw abortError2(signal);
        return errorResponse(failureFromError(error));
      }
      if ((response.status === 401 || response.status === 403) && !refreshed) {
        await discard(response);
        refreshed = true;
        if (signal?.aborted) throw abortError2(signal);
        jwt = (await this.auth.get(true)).token;
        continue;
      }
      if (!response.ok) {
        let text = "";
        try {
          text = await response.text();
        } catch {
        }
        if (signal?.aborted) throw abortError2(signal);
        return errorResponse(failureFromUpstream(response.status, text));
      }
      if (!response.body) {
        return errorResponse(failureFor(502, "Trae \u4E0A\u6E38\u672A\u8FD4\u56DE\u54CD\u5E94\u4F53", "EMPTY_RESPONSE"));
      }
      const options = signal ? { signal } : {};
      const completion = mapped.stream ? await streamCompletion(response.body, route.id, options) : await bufferedCompletion(response.body, route.id, options);
      return completion.ok ? completion.response : errorResponse(completion.failure);
    }
  }
};
function createMagpieAccount(options) {
  return new MagpieAccount(options);
}

// src/magpie/provider.ts
var PROVIDER_ID = "trae-pat-pool";
var PROVIDER_NAME = "Trae Enterprise (PAT)";
var OPENAI_COMPATIBLE = "@ai-sdk/openai-compatible";
function outputLimit(route) {
  return route.outputTokens ?? (route.maxMode ? 64e3 : 32e3);
}
function variantsFor(route) {
  return Object.fromEntries(route.efforts.map((effort) => [effort, { name: EFFORT_NAMES[effort], reasoning_effort: effort }]));
}
function configModel(route) {
  return {
    id: route.id,
    name: route.id,
    reasoning: route.efforts.length > 0,
    tool_call: true,
    attachment: route.multimodal,
    modalities: { input: route.multimodal ? ["text", "image"] : ["text"], output: ["text"] },
    limit: { context: route.contextWindow, output: outputLimit(route) },
    variants: variantsFor(route)
  };
}
function hookModel(route, given) {
  return {
    id: route.id,
    name: route.id,
    api: { id: route.key, url: TRAE_HOST, npm: OPENAI_COMPATIBLE },
    limit: { context: route.contextWindow, output: outputLimit(route) },
    ...given?.cost !== void 0 ? { cost: given.cost } : {},
    capabilities: {
      temperature: true,
      reasoning: route.efforts.length > 0,
      toolcall: true,
      attachment: route.multimodal,
      input: route.multimodal ? { text: true, image: true } : { text: true },
      output: { text: true }
    },
    variants: variantsFor(route)
  };
}
function builtinModelConfigs() {
  return Object.fromEntries(TRAE_ROUTES.map((route) => [route.id, configModel(route)]));
}
function applyProviderConfig(cfg) {
  const provider = cfg.provider ??= {};
  provider[PROVIDER_ID] ??= {
    name: PROVIDER_NAME,
    npm: OPENAI_COMPATIBLE,
    api: TRAE_HOST,
    models: builtinModelConfigs()
  };
  return cfg;
}
async function fetchMagpieModels(given, context = {}) {
  if (!given || typeof given !== "object") return given;
  const provider = given;
  const existing = provider.models;
  if (!existing || typeof existing !== "object" || Array.isArray(existing)) return existing;
  let snapshot2;
  try {
    const account = createMagpieAccount({ getAuth: () => context.auth, ...context.fetchImpl ? { fetchImpl: context.fetchImpl } : {} });
    snapshot2 = await account.catalog.ready(context.signal);
  } catch {
    return existing;
  }
  if (snapshot2.origin !== "upstream" || snapshot2.routes.length === 0) return existing;
  return Object.fromEntries(snapshot2.routes.map((route) => [route.id, hookModel(route, existing[route.id])]));
}

// src/trae/quota.ts
var QUOTA_PATHS = ["/trae/api/v1/pay/ide_user_ent_usage", "/trae/api/v2/pay/ide_user_ent_usage"];
var CHECK_LOGIN_PATH = "/cloudide/api/v3/trae/CheckLogin";
var FALLBACK_PAY_HOST = "https://api.trae.cn";
function isObject2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function field(obj, ...keys) {
  if (!obj) return void 0;
  for (const key of keys) if (obj[key] !== void 0 && obj[key] !== null) return obj[key];
  return void 0;
}
function objectAt(obj, ...keys) {
  const value = field(obj, ...keys);
  return isObject2(value) ? value : void 0;
}
function numberOf(value) {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : void 0;
}
function firstNumber(sources, keys) {
  for (const source of sources) {
    for (const key of keys) {
      const n = numberOf(source?.[key]);
      if (n !== void 0) return n;
    }
  }
  return void 0;
}
var LIMIT_KEYS = ["basic_usage_limit", "basicUsageLimit", "credits_limit", "creditsLimit"];
var USED_KEYS = ["basic_usage_amount", "basicUsageAmount", "credits_amount", "creditsAmount"];
var LIST_KEYS = ["user_entitlement_pack_list", "userEntitlementPackList"];
var PRODUCT_NAMES = { 0: "Free", 1: "Pro", 2: "\u52A0\u6CB9\u5305", 3: "Pro+", 4: "Ultra", 5: "Lite", 100: "Express" };
function payload(body) {
  for (const candidate of [body.data, body.Data, body.Result, body.result, body]) {
    if (isObject2(candidate) && LIST_KEYS.some((key) => Array.isArray(candidate[key]))) return candidate;
  }
  return void 0;
}
var UNRECOGNISED = "\u65E0\u6CD5\u8BC6\u522B\u989D\u5EA6\u6570\u636E\u683C\u5F0F";
var UNKNOWN_AMOUNTS = { limitKnown: false, limit: null, usageKnown: false, used: null, remaining: null };
function packAmounts(limit, used) {
  const finiteLimit = limit !== void 0 && limit >= 0 ? limit : null;
  return {
    limitKnown: limit !== void 0,
    limit: finiteLimit,
    usageKnown: used !== null,
    used,
    remaining: finiteLimit !== null && used !== null ? Math.max(0, finiteLimit - used) : null
  };
}
function completeSum(values) {
  let total = 0;
  for (const n of values) {
    if (n === null) return null;
    total += n;
  }
  return Number.isFinite(total) ? total : null;
}
function quotaTotals(packs) {
  const unlimited = packs.some((p) => p.limitKnown !== false && p.limit === null);
  const limit = completeSum(packs.map((p) => p.limit));
  const used = completeSum(packs.map((p) => p.used));
  return {
    limit,
    limitKnown: unlimited || limit !== null,
    used,
    usageKnown: used !== null,
    remaining: completeSum(packs.map((p) => p.remaining))
  };
}
function businessError(body) {
  const meta = objectAt(body, "ResponseMetadata");
  const source = objectAt(meta, "Error") ?? body;
  const code = field(source, "code", "Code");
  return code !== void 0 && code !== 0 && code !== "0";
}
function parseQuota(body, now = Date.now()) {
  const unknown = { ...UNKNOWN_AMOUNTS, packs: [], quotaSource: "ide", dollars: false, fetchedAt: now, raw: UNRECOGNISED };
  if (!isObject2(body)) return unknown;
  if (businessError(body)) throw new Error("Trae \u62D2\u7EDD\u4E86\u989D\u5EA6\u67E5\u8BE2");
  const data = payload(body);
  if (!data) return unknown;
  const list = field(data, ...LIST_KEYS);
  const packs = [];
  let incomplete = false;
  for (const [index, entry] of list.entries()) {
    if (!isObject2(entry)) {
      incomplete = true;
      continue;
    }
    const base = objectAt(entry, "entitlement_base_info", "entitlementBaseInfo");
    const endsAt = parseExpiry(field(base, "end_time", "endTime") ?? field(entry, "expire_time", "expireTime"));
    if (endsAt !== void 0 && endsAt <= now) continue;
    const subscription = objectAt(objectAt(base, "product_extra", "productExtra"), "subscription_extra", "subscriptionExtra");
    const quotas = [objectAt(base, "quota"), objectAt(subscription, "quota"), objectAt(entry, "quota")];
    const limit = firstNumber(quotas, LIMIT_KEYS);
    if (limit === void 0) {
      incomplete = true;
      continue;
    }
    if (limit === 0) continue;
    const used = firstNumber([objectAt(entry, "usage"), ...quotas], USED_KEYS);
    const desc = field(entry, "display_desc", "displayDesc");
    const productType = numberOf(field(base, "product_type", "productType"));
    packs.push({
      name: typeof desc === "string" && desc.trim() ? desc.trim() : productType !== void 0 && PRODUCT_NAMES[productType] ? PRODUCT_NAMES[productType] : `\u5957\u9910 ${index + 1}`,
      ...packAmounts(limit, used !== void 0 && used >= 0 ? used : null),
      ...endsAt !== void 0 ? { endsAt } : {}
    });
  }
  const ends = packs.map((p) => p.endsAt).filter((t) => t !== void 0);
  return {
    ...quotaTotals(incomplete ? [...packs, UNKNOWN_AMOUNTS] : packs),
    packs,
    quotaSource: "ide",
    dollars: field(data, "is_dollar_usage_billing", "isDollarUsageBilling") === true,
    fetchedAt: now,
    ...incomplete && packs.length === 0 ? { raw: UNRECOGNISED } : {},
    ...ends.length > 0 ? { endsAt: Math.min(...ends) } : {}
  };
}
var QuotaHttpError = class extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
};
function enterpriseTenant(token) {
  const claims = decodeJwt(token);
  const data = isObject2(claims?.data) ? claims.data : claims;
  const tob = field(data, "tob_tenant_id", "tobTenantId", "tobTenantID");
  if (tob !== void 0 && String(tob).trim() && String(tob).trim() !== "0") return String(tob).trim();
  const tenant = field(data, "tenant_id", "tenantId", "tenantID");
  return typeof tenant === "string" && /^tob/i.test(tenant.trim()) ? tenant.trim() : void 0;
}
function normalizeHost(value) {
  const trimmed = value.trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}
var TraeQuota = class {
  constructor(opts) {
    this.opts = opts;
  }
  cached = /* @__PURE__ */ new Map();
  pending = /* @__PURE__ */ new Map();
  payHosts = /* @__PURE__ */ new Map();
  /** The host + path that answered last, per seat; asked first next time. */
  preferred = /* @__PURE__ */ new Map();
  /** Forget everything learned for every seat. */
  reset() {
    this.cached.clear();
    this.pending.clear();
    this.payHosts.clear();
    this.preferred.clear();
  }
  /** Forget what was learned for one seat. */
  resetSeat(id) {
    this.cached.delete(id);
    this.pending.delete(id);
    this.payHosts.delete(id);
    this.preferred.delete(id);
  }
  async readOne(seat, force) {
    const snapshot2 = await this.composeSeat(seat, force);
    if (seat.isCurrent && !await seat.isCurrent()) throw new Error("\u5E2D\u4F4D\u51ED\u636E\u5DF2\u66F4\u65B0\uFF0C\u8BF7\u5237\u65B0\u989D\u5EA6");
    return snapshot2;
  }
  async composeSeat(seat, force) {
    const tenant = enterpriseTenant(seat.token);
    const enterprise = this.opts.enterprise;
    if (!enterprise || tenant === void 0) return this.readBase(seat, force);
    const [base, official] = await Promise.allSettled([this.readBase(seat, force), enterprise(seat, force)]);
    const enterpriseQuota = official.status === "fulfilled" ? official.value : { status: "unavailable" };
    if (base.status === "fulfilled") return enterpriseQuota ? { ...base.value, enterpriseQuota } : base.value;
    if (!enterpriseQuota) throw base.reason;
    return {
      ...UNKNOWN_AMOUNTS,
      enterpriseQuota,
      seat: "enterprise",
      tenant,
      packs: [],
      dollars: false,
      fetchedAt: Date.now(),
      seatId: seat.id,
      seatName: seat.name,
      credentialVersion: seat.credentialVersion ?? null,
      ...seat.email ? { patEmail: seat.email } : {},
      ...seat.consoleEmail ? { consoleEmail: seat.consoleEmail } : {}
    };
  }
  /** One seat's personal snapshot, from the cache when it is young enough. */
  async readBase(seat, force) {
    const ttl = this.opts.ttlMs ?? 6e4;
    const version = seat.credentialVersion ?? null;
    const cached = this.cached.get(seat.id);
    if (!force && cached && cached.credentialVersion === version && Date.now() - cached.fetchedAt < ttl) return cached;
    let pending = this.pending.get(seat.id);
    if (!pending || pending.version !== version) {
      const entry = { version, promise: void 0 };
      entry.promise = this.readSeat(seat).then(
        (snapshot2) => {
          snapshot2 = { ...snapshot2, credentialVersion: version };
          if (this.pending.get(seat.id) === entry) {
            this.cached.set(seat.id, snapshot2);
            this.pending.delete(seat.id);
          }
          return snapshot2;
        },
        (error) => {
          if (this.pending.get(seat.id) === entry) this.pending.delete(seat.id);
          throw error;
        }
      );
      this.pending.set(seat.id, entry);
      pending = entry;
    }
    return await pending.promise;
  }
  /**
   * One snapshot per seat, in roster order.
   *
   * A seat that cannot be read (no PAT, a refused token) contributes nothing
   * but does not fail the others: one broken seat must not hide the rest.
   */
  async all(force = false) {
    let firstError;
    const results = await Promise.all(
      (await this.opts.seats()).map(async (seat) => {
        try {
          return await this.readOne(seat, force);
        } catch (error) {
          firstError ??= error;
          return void 0;
        }
      })
    );
    const out = results.filter((snapshot2) => snapshot2 !== void 0);
    if (out.length === 0 && firstError !== void 0) throw firstError;
    return out;
  }
  /**
   * The primary seat's snapshot — the one the composer chip shows.
   *
   * Only the first seat is read: the chip answers "how much is left", and
   * asking every seat for that would spend one request per seat on a chip
   * that shows one number.
   */
  async get(force = false) {
    const seats = await this.opts.seats();
    if (seats.length === 0) return void 0;
    return await this.readOne(seats[0], force);
  }
  async forSeat(id, force = false) {
    const seat = this.opts.seat ? await this.opts.seat(id) : (await this.opts.seats()).find((seat2) => seat2.id === id);
    return seat ? this.readOne(seat, force) : void 0;
  }
  async readSeat(seat) {
    const token = seat.token;
    const tenant = enterpriseTenant(token);
    if (tenant !== void 0 && seat.console) {
      const snapshot2 = await seat.console.read();
      if (snapshot2) return {
        ...snapshot2,
        seatId: seat.id,
        seatName: seat.name,
        tenant: snapshot2.tenant ?? tenant,
        ...seat.email ? { patEmail: seat.email } : {},
        ...seat.consoleEmail ? { consoleEmail: seat.consoleEmail } : {}
      };
    }
    const targets = [];
    const preferred = this.preferred.get(seat.id);
    if (preferred) targets.push(preferred);
    for (const host of await this.hosts(seat.id, token)) {
      for (const path of QUOTA_PATHS) {
        if (!targets.some((t) => t.host === host && t.path === path)) targets.push({ host, path });
      }
    }
    let failure;
    let unrecognised;
    let empty;
    const record2 = (error) => {
      if (!failure || failure.status === 404) failure = error;
    };
    for (const target of targets) {
      const source = `${target.host}${target.path}`;
      let body;
      try {
        body = await this.post(target.host, target.path, token);
      } catch (error) {
        if (!(error instanceof QuotaHttpError)) throw error;
        record2(error);
        continue;
      }
      let snapshot2;
      try {
        snapshot2 = parseQuota(body);
      } catch (error) {
        record2(new QuotaHttpError(error instanceof Error ? error.message : String(error), 200));
        continue;
      }
      snapshot2.source = source;
      snapshot2.seatId = seat.id;
      if (seat.name) snapshot2.seatName = seat.name;
      if (tenant !== void 0) {
        snapshot2.seat = "enterprise";
        snapshot2.tenant = tenant;
        if (!snapshot2.packs.length) Object.assign(snapshot2, UNKNOWN_AMOUNTS);
      }
      if (snapshot2.raw === void 0 && snapshot2.packs.length > 0) {
        this.preferred.set(seat.id, target);
        return snapshot2;
      }
      if (snapshot2.raw === void 0) empty ??= snapshot2;
      else unrecognised ??= snapshot2;
    }
    if (empty) return empty;
    if (unrecognised) return unrecognised;
    throw failure ?? new Error("Trae \u989D\u5EA6\u67E5\u8BE2\u5931\u8D25");
  }
  /**
   * Pay hosts to try: the configured one, else CheckLogin's, then the fallback.
   *
   * The answer is remembered PER SEAT: CheckLogin is asked with that seat's
   * token, so its answer is about that seat's account.
   */
  async hosts(seatId, token) {
    if (this.opts.payHost?.trim()) return [normalizeHost(this.opts.payHost)];
    const known = this.payHosts.get(seatId);
    if (known) return known;
    const discovered = await this.discoverPayHost(token);
    const hosts = [.../* @__PURE__ */ new Set([...discovered.host ? [discovered.host] : [], FALLBACK_PAY_HOST])];
    if (discovered.answered) this.payHosts.set(seatId, hosts);
    return hosts;
  }
  /** CheckLogin with `GetAIPayHost`, the way the IDE asks it (token in `x-cloudide-token`). */
  async discoverPayHost(token) {
    let res;
    try {
      res = await (this.opts.fetchImpl ?? fetch)(`${this.opts.host}${CHECK_LOGIN_PATH}`, {
        method: "POST",
        headers: { ...this.opts.headers(token), "x-cloudide-token": token },
        body: JSON.stringify({ GetAIPayHost: true, ReqSource: "IDE" }),
        signal: AbortSignal.timeout(15e3)
      });
    } catch {
      return { answered: false };
    }
    let body;
    try {
      body = await res.json();
    } catch {
      return { answered: res.ok };
    }
    const data = isObject2(body) ? objectAt(body, "Data", "Result", "data", "result") : void 0;
    const host = field(data, "AIPayHost", "AiPayHost", "ai_pay_host");
    return { answered: res.ok, ...typeof host === "string" && host.trim() ? { host: normalizeHost(host) } : {} };
  }
  /** One POST to a pay host, with the headers the IDE sends there. */
  async post(host, path, token) {
    let res;
    try {
      res = await (this.opts.fetchImpl ?? fetch)(`${host}${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          "user-agent": this.opts.userAgent,
          authorization: `Cloud-IDE-JWT ${token}`
        },
        body: JSON.stringify({ require_usage: true }),
        signal: AbortSignal.timeout(2e4)
      });
    } catch {
      throw new QuotaHttpError("Trae\uFF1A\u65E0\u6CD5\u8FDE\u63A5\u989D\u5EA6\u670D\u52A1", 0);
    }
    if (!res.ok) {
      void res.body?.cancel().catch(() => {
      });
      const hint = res.status === 404 ? "\uFF0C\u8BE5\u5730\u5740\u4E0D\u63D0\u4F9B\u6B64\u63A5\u53E3" : res.status === 401 || res.status === 403 ? "\uFF0C\u8BE5\u5730\u5740\u4E0D\u63A5\u53D7\u5F53\u524D\u4EE4\u724C" : "";
      throw new QuotaHttpError(`Trae \u989D\u5EA6\u67E5\u8BE2\u5931\u8D25\uFF08HTTP ${res.status}${hint}\uFF09`, res.status);
    }
    try {
      return await res.json();
    } catch {
      throw new QuotaHttpError(`Trae \u989D\u5EA6\u67E5\u8BE2\u8FD4\u56DE\u7684\u4E0D\u662F JSON\uFF08HTTP ${res.status}\uFF09`, res.status);
    }
  }
};

// src/magpie/usage.ts
function finiteNonNegative(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
var ENTERPRISE_UNKNOWN = "Trae\uFF1A\u5F53\u524D PAT \u5C5E\u4E8E\u4F01\u4E1A\u5E2D\u4F4D\uFF0C\u4F46 Magpie \u672A\u914D\u7F6E\u4F01\u4E1A\u989D\u5EA6\u63A7\u5236\u53F0\uFF0C\u65E0\u6CD5\u8BFB\u53D6\u771F\u5B9E\u4F01\u4E1A\u989D\u5EA6\uFF1B\u516C\u5F00\u4E2A\u4EBA\u514D\u8D39\u5305\u4E0D\u4EE3\u8868\u4F01\u4E1A\u989D\u5EA6\u3002";
function mapQuotaSnapshot(snapshot2, identity = {}) {
  const user = identity.email?.trim() || identity.name?.trim();
  if (snapshot2.seat === "enterprise") return { ...user ? { user } : {}, error: ENTERPRISE_UNKNOWN, windows: [] };
  const unit = snapshot2.dollars ? "USD" : "credits";
  const windows = [];
  for (const [index, pack] of snapshot2.packs.entries()) {
    const window = { name: pack.name?.trim() || `Trae \u5957\u9910 ${index + 1}` };
    const limit = pack.limitKnown !== false && finiteNonNegative(pack.limit) && pack.limit > 0 ? pack.limit : void 0;
    const amount = pack.usageKnown !== false && finiteNonNegative(pack.used) ? pack.used : void 0;
    if (amount !== void 0) {
      window.amount = amount;
      window.unit = unit;
    }
    if (limit !== void 0) {
      window.limit = limit;
      window.unit = unit;
    }
    if (amount !== void 0 && limit !== void 0) window.used = Math.max(0, amount / limit * 100);
    if (finiteNonNegative(pack.endsAt)) window.resetsAt = pack.endsAt;
    windows.push(window);
  }
  if (windows.length === 0) {
    return { ...user ? { user } : {}, error: `Trae\uFF1A${snapshot2.raw?.trim() || "\u672A\u8FD4\u56DE\u53EF\u8BC6\u522B\u7684\u771F\u5B9E\u989D\u5EA6\u6570\u636E"}`, windows: [] };
  }
  const plan = snapshot2.packs.map((pack) => pack.name?.trim()).filter((name) => !!name).join(" \xB7 ");
  const result = { windows };
  if (user) result.user = user;
  if (plan) result.plan = plan;
  if (finiteNonNegative(snapshot2.endsAt)) result.until = snapshot2.endsAt;
  if (finiteNonNegative(snapshot2.remaining)) result.balance = `${snapshot2.remaining} ${unit}`;
  return result;
}
function safeUsageError(error) {
  if (error instanceof QuotaHttpError || error instanceof TraeError) return error.message;
  return "Trae \u989D\u5EA6\u67E5\u8BE2\u5931\u8D25";
}
async function readMagpieUsage(options) {
  const signal = options.signal;
  if (signal?.aborted) return { error: "\u989D\u5EA6\u67E5\u8BE2\u5DF2\u53D6\u6D88", windows: [] };
  const identity = createTraeIdentity();
  const host = options.host ?? TRAE_HOST;
  const auth = new TraeAuth({
    host,
    clientId: CLI_CLIENT_ID,
    userAgent: identity.userAgent,
    readSecret: async () => credentialSecret(await options.getAuth()),
    ...options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}
  });
  let session;
  try {
    session = await auth.get();
  } catch (error) {
    if (signal?.aborted) return { error: "\u989D\u5EA6\u67E5\u8BE2\u5DF2\u53D6\u6D88", windows: [] };
    return { error: safeUsageError(error), windows: [] };
  }
  if (signal?.aborted) return { error: "\u989D\u5EA6\u67E5\u8BE2\u5DF2\u53D6\u6D88", windows: [] };
  const transport = options.fetchImpl ?? globalThis.fetch;
  const fetchImpl = (input, init) => {
    const own = init?.signal ?? void 0;
    const combined = signal && own ? AbortSignal.any([signal, own]) : signal ?? own;
    return transport(input, combined ? { ...init, signal: combined } : init);
  };
  const quota = new TraeQuota({
    host,
    userAgent: identity.userAgent,
    headers: (token) => traeHeaders(identity, token, "application/json"),
    seats: async () => [{
      id: session.credentialFingerprint ?? "current",
      name: session.email ?? session.name ?? "current",
      token: session.token,
      ...session.email ? { email: session.email } : {}
    }],
    fetchImpl
  });
  try {
    const snapshot2 = await quota.get(true);
    if (signal?.aborted) return { error: "\u989D\u5EA6\u67E5\u8BE2\u5DF2\u53D6\u6D88", windows: [] };
    if (!snapshot2) return { error: "Trae\uFF1A\u5F53\u524D\u8D26\u53F7\u672A\u8FD4\u56DE\u989D\u5EA6\u6570\u636E", windows: [] };
    return mapQuotaSnapshot(snapshot2, { ...session.email ? { email: session.email } : {}, ...session.name ? { name: session.name } : {} });
  } catch (error) {
    if (signal?.aborted) return { error: "\u989D\u5EA6\u67E5\u8BE2\u5DF2\u53D6\u6D88", windows: [] };
    return { error: safeUsageError(error), windows: [] };
  }
}

// src/magpie/index.ts
async function plugin(_config, _options) {
  return {
    config: (cfg) => applyProviderConfig(cfg),
    auth: {
      provider: PROVIDER_ID,
      methods: [{ type: "api", label: "Trae PAT", placeholder: "\u7C98\u8D34 Trae Enterprise PAT" }],
      // Magpie caches this loader result per account and sign-in. JWT cache,
      // catalog cooldown and fetch all live in that one closure. The SDK may
      // append its own PAT Authorization header; account.fetch drops it.
      loader: (getAuth) => {
        const account = createMagpieAccount({ getAuth });
        return { baseURL: TRAE_HOST, fetch: account.fetch };
      },
      usage: (getAuth, _provider, options) => readMagpieUsage({ getAuth, ...options?.signal ? { signal: options.signal } : {} })
    },
    provider: {
      id: PROVIDER_ID,
      models: (given, context) => fetchMagpieModels(given, context ?? {})
    },
    "chat.headers": async (input, out) => {
      if (!out || !out.headers || typeof out.headers !== "object") return;
      out.headers[INTERNAL_SESSION_HEADER] = typeof input?.sessionID === "string" ? input.sessionID : "";
    }
  };
}
var _internal = {
  providerID: PROVIDER_ID,
  providerName: PROVIDER_NAME,
  internalSessionHeader: INTERNAL_SESSION_HEADER,
  applyProviderConfig,
  builtinModelConfigs,
  fetchMagpieModels,
  createMagpieAccount,
  mapChatRequest,
  modelNotFound,
  MagpieRequestError,
  streamCompletion,
  bufferedCompletion,
  openAIUsage,
  failureFor,
  failureFromError,
  failureFromUpstream,
  streamErrorChunk,
  clientFailure,
  errorResponse,
  mapQuotaSnapshot,
  readMagpieUsage,
  TraeError,
  classify,
  httpCode,
  upstreamMessage,
  traeEvents,
  createTraeIdentity,
  traeHeaders,
  effortFor,
  requestBody,
  sessionUuid,
  conversationUuid,
  magpieConversationUuid,
  TRAE_HOST,
  TRAE_CHAT_PATH,
  TRAE_ROUTES,
  EFFORT_NAMES
};
export {
  _internal,
  plugin
};
