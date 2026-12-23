/** Magpie server entry. Host calls every exported function as a plugin, so only plugin is exported. */
import { TRAE_ROUTES, EFFORT_NAMES } from '../trae/catalog.ts'
import { classify, httpCode, TraeError, upstreamMessage } from '../trae/errors.ts'
import { traeEvents } from '../trae/events.ts'
import { conversationUuid, createTraeIdentity, effortFor, magpieConversationUuid, requestBody, sessionUuid, traeHeaders, TRAE_CHAT_PATH, TRAE_HOST } from '../trae/protocol.ts'
import { createMagpieAccount, INTERNAL_SESSION_HEADER, type GetAuth } from './auth.ts'
import { clientFailure, errorResponse, failureFor, failureFromError, failureFromUpstream, streamErrorChunk } from './errors.ts'
import { applyProviderConfig, builtinModelConfigs, fetchMagpieModels, PROVIDER_ID, PROVIDER_NAME } from './provider.ts'
import { MagpieRequestError, mapChatRequest, modelNotFound } from './request.ts'
import { bufferedCompletion, openAIUsage, streamCompletion } from './stream.ts'
import { mapQuotaSnapshot, readMagpieUsage } from './usage.ts'

type Json = Record<string, unknown>

export async function plugin(_config?: unknown, _options?: unknown): Promise<Json> {
  return {
    config: (cfg: Json): Json => applyProviderConfig(cfg),
    auth: {
      provider: PROVIDER_ID,
      methods: [{ type: 'api', label: 'Trae PAT', placeholder: '粘贴 Trae Enterprise PAT' }],
      // Magpie caches this loader result per account and sign-in. JWT cache,
      // catalog cooldown and fetch all live in that one closure. The SDK may
      // append its own PAT Authorization header; account.fetch drops it.
      loader: (getAuth: GetAuth) => {
        const account = createMagpieAccount({ getAuth })
        return { baseURL: TRAE_HOST, fetch: account.fetch }
      },
      usage: (getAuth: GetAuth, _provider?: unknown, options?: { signal?: AbortSignal }): Promise<Json> =>
        readMagpieUsage({ getAuth, ...(options?.signal ? { signal: options.signal } : {}) }) as unknown as Promise<Json>,
    },
    provider: {
      id: PROVIDER_ID,
      models: (given: unknown, context?: { auth?: unknown; signal?: AbortSignal }) =>
        fetchMagpieModels(given, context ?? {}),
    },
    'chat.headers': async (input: { sessionID?: unknown } | undefined, out: { headers?: Record<string, string> }): Promise<void> => {
      if (!out || !out.headers || typeof out.headers !== 'object') return
      out.headers[INTERNAL_SESSION_HEADER] = typeof input?.sessionID === 'string' ? input.sessionID : ''
    },
  }
}

/** Non-function export for tests and diagnostics; Magpie ignores non-functions here. */
export const _internal = {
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
  EFFORT_NAMES,
}
