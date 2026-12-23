/** Magpie provider registration and dynamic model catalog hook. */
import { EFFORT_NAMES, TRAE_ROUTES, type TraeEffort, type TraeRoute } from '../trae/catalog.ts'
import { TRAE_HOST } from '../trae/protocol.ts'
import { createMagpieAccount } from './auth.ts'

export const PROVIDER_ID = 'trae-pat-pool'
export const PROVIDER_NAME = 'Trae Enterprise (PAT)'
const OPENAI_COMPATIBLE = '@ai-sdk/openai-compatible'

type Json = Record<string, unknown>

function outputLimit(route: TraeRoute): number {
  return route.outputTokens ?? (route.maxMode ? 64_000 : 32_000)
}

function variantsFor(route: TraeRoute): Json {
  return Object.fromEntries(route.efforts.map(effort => [effort, { name: EFFORT_NAMES[effort], reasoning_effort: effort }]))
}

/** Shape consumed by Magpie's config normalizer, before it builds a provider info. */
function configModel(route: TraeRoute): Json {
  return {
    id: route.id,
    name: route.id,
    reasoning: route.efforts.length > 0,
    tool_call: true,
    attachment: route.multimodal,
    modalities: { input: route.multimodal ? ['text', 'image'] : ['text'], output: ['text'] },
    limit: { context: route.contextWindow, output: outputLimit(route) },
    variants: variantsFor(route),
  }
}

/** Shape returned by the provider.models hook (already normalized). */
function hookModel(route: TraeRoute, given: Json | undefined): Json {
  return {
    id: route.id,
    name: route.id,
    api: { id: route.key, url: TRAE_HOST, npm: OPENAI_COMPATIBLE },
    limit: { context: route.contextWindow, output: outputLimit(route) },
    ...(given?.cost !== undefined ? { cost: given.cost } : {}),
    capabilities: {
      temperature: true,
      reasoning: route.efforts.length > 0,
      toolcall: true,
      attachment: route.multimodal,
      input: route.multimodal ? { text: true, image: true } : { text: true },
      output: { text: true },
    },
    variants: variantsFor(route),
  }
}

export function builtinModelConfigs(): Record<string, Json> {
  return Object.fromEntries(TRAE_ROUTES.map(route => [route.id, configModel(route)]))
}

/** config(cfg) hook: fill only absent values and never replace user configuration. */
export function applyProviderConfig(cfg: Json): Json {
  const provider = (cfg.provider ??= {}) as Json
  provider[PROVIDER_ID] ??= {
    name: PROVIDER_NAME,
    npm: OPENAI_COMPATIBLE,
    api: TRAE_HOST,
    models: builtinModelConfigs(),
  }
  return cfg
}

export interface ModelsHookContext {
  auth?: unknown
  signal?: AbortSignal
  refresh?: boolean
  local?: boolean
  /** Test-only transport override; the host never supplies this. */
  fetchImpl?: typeof fetch
}

/**
 * Read this account's live catalog. Any failure (including fallback to the
 * built-in seed directory) returns the exact given.models reference, so
 * Magpie keeps the list it already held instead of replacing it with a guess.
 */
export async function fetchMagpieModels(given: unknown, context: ModelsHookContext = {}): Promise<unknown> {
  if (!given || typeof given !== 'object') return given
  const provider = given as Json
  const existing = provider.models as Record<string, Json> | undefined
  if (!existing || typeof existing !== 'object' || Array.isArray(existing)) return existing
  let snapshot
  try {
    const account = createMagpieAccount({ getAuth: () => context.auth, ...(context.fetchImpl ? { fetchImpl: context.fetchImpl } : {}) })
    snapshot = await account.catalog.ready(context.signal)
  } catch {
    return existing
  }
  if (snapshot.origin !== 'upstream' || snapshot.routes.length === 0) return existing
  return Object.fromEntries(snapshot.routes.map(route => [route.id, hookModel(route, existing[route.id])]))
}

export const _providerInternals = { configModel, hookModel, outputLimit }
