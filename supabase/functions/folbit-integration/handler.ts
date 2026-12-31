import { randomUUID } from 'node:crypto';
import { Buffer } from 'node:buffer';
import {
  decodeScopedCursor,
  decryptSecret,
  deriveOpaqueSubject,
  encodeScopedCursor,
  encryptSecret,
  generatePkcePair,
  newOpaqueToken,
  newRequestId,
  pkceChallengeS256,
  safeEqual,
  sha256Hex,
  verifyWebhookSignature,
} from './crypto.ts';
import { buildLiteraryRatingV1 } from './rating.ts';
import type {
  BibliographicItemType,
  ConnectionRecord,
  ErrorCodeV1,
  ErrorEnvelopeV1,
  FolbitIntegrationStore,
  OAuthClientRecord,
  OAuthTokenRecord,
  ProgressEventV1,
  ProgressUnitV1,
  ReadingCycleV1,
  ReadingFormat,
  ReadingStatusV1,
  ReadingSyncChangesResponseV1,
  SyncChangeItemV1,
  UnlinkedBookRefV1,
} from './types.ts';

export type HandlerEnv = (name: string) => string | undefined;

export interface AuthenticatedSupabaseUser {
  id: string;
}

export type VerifySupabaseUserFn = (
  authorizationHeader: string | null,
  env: HandlerEnv,
  fetchImpl: typeof fetch,
) => Promise<AuthenticatedSupabaseUser | null>;

export interface FolbitHandlerDeps {
  store: FolbitIntegrationStore;
  env: HandlerEnv;
  fetchImpl?: typeof fetch;
  verifySupabaseUser?: VerifySupabaseUserFn;
  now?: () => Date;
}

const FUNCTION_NAME = 'folbit-integration';
const MIN_SECRET_LENGTH = 32;
const ACCESS_TOKEN_TTL_SECONDS = 1800; // 30 minutos (token curto)
const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 dias (rotativo)
const AUTH_CODE_TTL_SECONDS = 10 * 60; // 10 minutos (uso único)
const AUTH_TIMEOUT_MS = 10_000;
const FOLBIT_UPSTREAM_TIMEOUT_MS = 15_000;

const BIBLIOGRAPHIC_TYPES = new Set<string>(['livro', 'quadrinho', 'manga']);
const ALLOWED_STATUSES = new Set<string>(['not_started', 'in_progress', 'completed', 'abandoned']);
const ALLOWED_FORMATS = new Set<string>(['physical', 'ebook', 'audiobook']);
const ALLOWED_UNITS = new Set<string>(['pages', 'chapters', 'percent', 'seconds']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, if-none-match',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function resolveAllowedOrigin(req: Request, env: HandlerEnv): string {
  const list = (env('ALLOWED_ORIGINS') ?? '').split(',').map(item => item.trim()).filter(Boolean);
  if (list.length === 0 || list.includes('*')) return '*';
  const origin = req.headers.get('Origin') ?? '';
  return list.includes(origin) ? origin : list[0];
}

function jsonResponse(
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function errorResponse(
  status: number,
  code: ErrorCodeV1,
  message: string,
  options: { retryable?: boolean; details?: Record<string, unknown> | null; requestId?: string; headers?: Record<string, string> } = {},
): Response {
  const envelope: ErrorEnvelopeV1 = {
    error: {
      code,
      message,
      retryable: options.retryable ?? false,
      details: options.details ?? null,
      request_id: options.requestId ?? newRequestId(),
    },
  };
  return jsonResponse(status, envelope, options.headers);
}

/** Exige segredo de servidor configurado e com entropia mínima (>= 32 chars). Zero fallbacks. */
function requireSecret(env: HandlerEnv, name: string): string | null {
  const value = env(name)?.trim() ?? '';
  if (value.length < MIN_SECRET_LENGTH) return null;
  return value;
}

function extractSubpath(req: Request): string {
  const pathname = new URL(req.url).pathname;
  const markers = [`/functions/v1/${FUNCTION_NAME}`, `/${FUNCTION_NAME}`];
  for (const marker of markers) {
    if (pathname === marker || pathname === `${marker}/`) return '/';
    if (pathname.startsWith(`${marker}/`)) return pathname.slice(marker.length);
  }
  return pathname || '/';
}

async function readRequestBody(req: Request): Promise<Record<string, unknown>> {
  const contentType = req.headers.get('content-type') ?? '';
  const raw = await req.text();
  if (!raw.trim()) return {};
  if (contentType.includes('application/json')) {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

function extractClientCredentials(
  req: Request,
  body: Record<string, unknown>,
): { clientId: string; clientSecret: string } | null {
  const authHeader = req.headers.get('authorization');
  if (authHeader?.startsWith('Basic ')) {
    try {
      const decoded = Buffer.from(authHeader.slice(6).trim(), 'base64').toString('utf8');
      const idx = decoded.indexOf(':');
      if (idx > 0) {
        return {
          clientId: decodeURIComponent(decoded.slice(0, idx)),
          clientSecret: decodeURIComponent(decoded.slice(idx + 1)),
        };
      }
    } catch {
      return null;
    }
  }
  const clientId = typeof body.client_id === 'string' ? body.client_id.trim() : '';
  const clientSecret = typeof body.client_secret === 'string' ? body.client_secret.trim() : '';
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

async function authenticateOAuthClient(
  req: Request,
  body: Record<string, unknown>,
  store: FolbitIntegrationStore,
): Promise<OAuthClientRecord | null> {
  const creds = extractClientCredentials(req, body);
  if (!creds) return null;
  const client = await store.findOAuthClient(creds.clientId);
  if (!client || !client.active) return null;
  if (!safeEqual(sha256Hex(creds.clientSecret), client.clientSecretHash)) return null;
  return client;
}

export async function defaultVerifySupabaseUser(
  authorizationHeader: string | null,
  env: HandlerEnv,
  fetchImpl: typeof fetch,
): Promise<AuthenticatedSupabaseUser | null> {
  const supabaseUrl = env('SUPABASE_URL')?.trim().replace(/\/+$/, '');
  const anonKey = env('SUPABASE_ANON_KEY')?.trim();
  if (!authorizationHeader?.startsWith('Bearer ') || !supabaseUrl || !anonKey) return null;

  try {
    const response = await fetchImpl(`${supabaseUrl}/auth/v1/user`, {
      headers: { Authorization: authorizationHeader, apikey: anonKey },
      signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { id?: unknown };
    return typeof data?.id === 'string' && data.id ? { id: data.id } : null;
  } catch {
    return null;
  }
}

function parseBooleanParam(raw: string | null, defaultValue: boolean): boolean | null {
  if (raw === null || raw === '') return defaultValue;
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  return null;
}

function parseLimitParam(raw: string | null, defaultValue: number, max = 100): number | null {
  if (raw === null || raw === '') return defaultValue;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > max) return null;
  return n;
}

// ============================================================================
// Compatibilidade OIDC / Supabase Native OAuth do Folbit
// ============================================================================

interface FolbitOAuthConfig {
  authorizeUrl: string;
  tokenUrl: string;
  userinfoUrl: string | null;
  revokeUrl: string | null;
  logicalGrantUrl: string | null;
  clientId: string;
  clientSecret: string | null;
  tokenAuthMethod: 'client_secret_basic' | 'client_secret_post' | 'none';
  oauthScope: string;
  redirectUri: string;
}

function resolveFolbitOAuthConfig(env: HandlerEnv): FolbitOAuthConfig | null {
  const authBase = env('FOLBIT_AUTH_BASE_URL')?.trim().replace(/\/+$/, '') ?? '';
  const authorizeUrl = env('FOLBIT_OAUTH_AUTHORIZE_URL')?.trim() || (authBase ? `${authBase}/oauth/authorize` : '');
  const tokenUrl = env('FOLBIT_OAUTH_TOKEN_URL')?.trim() || (authBase ? `${authBase}/oauth/token` : '');
  const clientId = env('FOLBIT_OAUTH_CLIENT_ID')?.trim() ?? '';
  const clientSecret = env('FOLBIT_OAUTH_CLIENT_SECRET')?.trim() || null;
  const redirectUri = env('CRIAKI_FOLBIT_REDIRECT_URI')?.trim() ?? '';

  if (!authorizeUrl || !tokenUrl || !clientId || !redirectUri) return null;

  const rawAuthMethod = env('FOLBIT_OAUTH_TOKEN_AUTH_METHOD')?.trim() ?? 'client_secret_post';
  const tokenAuthMethod: FolbitOAuthConfig['tokenAuthMethod'] =
    rawAuthMethod === 'client_secret_basic' || rawAuthMethod === 'none'
      ? rawAuthMethod
      : 'client_secret_post';

  if (tokenAuthMethod !== 'none' && !clientSecret) return null;

  // Padrão OIDC (`openid`) para compatibilidade com OAuth nativo do Supabase no Folbit;
  // a autorização lógica de `folbit:catalog.read` é tratada separadamente.
  const oauthScope = env('FOLBIT_OAUTH_SCOPE')?.trim() || 'openid';

  return {
    authorizeUrl,
    tokenUrl,
    userinfoUrl: env('FOLBIT_OAUTH_USERINFO_URL')?.trim() || null,
    revokeUrl: env('FOLBIT_OAUTH_REVOKE_URL')?.trim() || (authBase ? `${authBase}/oauth/revoke` : null),
    logicalGrantUrl: env('FOLBIT_LOGICAL_GRANT_URL')?.trim() || null,
    clientId,
    clientSecret,
    tokenAuthMethod,
    oauthScope,
    redirectUri,
  };
}

function buildFolbitTokenRequest(
  config: FolbitOAuthConfig,
  params: Record<string, string>,
): { headers: Record<string, string>; body: URLSearchParams } {
  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  };
  const body = new URLSearchParams(params);
  if (config.tokenAuthMethod === 'client_secret_basic' && config.clientSecret) {
    const basic = Buffer.from(`${encodeURIComponent(config.clientId)}:${encodeURIComponent(config.clientSecret)}`, 'utf8').toString('base64');
    headers.Authorization = `Basic ${basic}`;
  } else {
    body.set('client_id', config.clientId);
    if (config.tokenAuthMethod === 'client_secret_post' && config.clientSecret) {
      body.set('client_secret', config.clientSecret);
    }
  }
  return { headers, body };
}

/** Decodifica o payload de um JWT OIDC apenas para extrair `sub` recebido diretamente do token endpoint TLS do Folbit. */
function extractJwtSub(jwt: string | undefined): string | null {
  if (!jwt) return null;
  const parts = jwt.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as { sub?: unknown };
    return typeof payload?.sub === 'string' && payload.sub.trim() && !payload.sub.includes('@')
      ? payload.sub.trim()
      : null;
  } catch {
    return null;
  }
}

/**
 * Resolve subject opaco do Folbit sem assumir que o Supabase OAuth nativo devolve `subject` no topo:
 * 1) `subject` explícito do grant lógico / resposta wrapper (se não for e-mail);
 * 2) `sub` do `id_token` OIDC (derivado em subject opaco HMAC);
 * 3) `sub` de `FOLBIT_OAUTH_USERINFO_URL` (derivado em subject opaco HMAC);
 * 4) `sub` do `access_token` JWT (derivado em subject opaco HMAC).
 */
async function resolveOpaqueFolbitSubject(
  tokenData: { subject?: string; id_token?: string; access_token: string },
  logicalGrantSubject: string | null,
  config: FolbitOAuthConfig,
  subjectSecret: string,
  fetchImpl: typeof fetch,
): Promise<string | null> {
  if (logicalGrantSubject && !logicalGrantSubject.includes('@')) {
    return logicalGrantSubject;
  }
  if (typeof tokenData.subject === 'string' && tokenData.subject.trim() && !tokenData.subject.includes('@')) {
    return tokenData.subject.trim();
  }

  let rawSub = extractJwtSub(tokenData.id_token);

  if (!rawSub && config.userinfoUrl) {
    try {
      const res = await fetchImpl(config.userinfoUrl, {
        headers: { Authorization: `Bearer ${tokenData.access_token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
      });
      if (res.ok) {
        const info = (await res.json()) as { sub?: unknown };
        if (typeof info?.sub === 'string' && info.sub.trim() && !info.sub.includes('@')) {
          rawSub = info.sub.trim();
        }
      }
    } catch {
      // fallback abaixo
    }
  }

  if (!rawSub) {
    rawSub = extractJwtSub(tokenData.access_token);
  }

  if (!rawSub) return null;
  const derived = deriveOpaqueSubject(`folbit:${rawSub}`, subjectSecret);
  return derived.replace(/^crk_sub_/, 'flb_sub_');
}

// ============================================================================
// Sanitização allowlist explícita (defesa em profundidade contra vazamento)
// ============================================================================

function sanitizeUnlinkedBookRef(raw: UnlinkedBookRefV1 | null | undefined): UnlinkedBookRefV1 | null {
  if (!raw || typeof raw !== 'object') return null;
  if (!BIBLIOGRAPHIC_TYPES.has(raw.item_type)) return null;
  return {
    item_type: raw.item_type as BibliographicItemType,
    title: String(raw.title ?? '').trim() || 'Sem título',
    authors: Array.isArray(raw.authors)
      ? raw.authors.filter((a): a is string => typeof a === 'string' && a.trim().length > 0).map(a => a.trim())
      : [],
    isbn: typeof raw.isbn === 'string' && raw.isbn.trim() ? raw.isbn.trim() : null,
    publisher: typeof raw.publisher === 'string' && raw.publisher.trim() ? raw.publisher.trim() : null,
    publication_year: typeof raw.publication_year === 'number' && Number.isInteger(raw.publication_year)
      ? raw.publication_year
      : null,
    language: typeof raw.language === 'string' && raw.language.trim() ? raw.language.trim() : null,
    pages: typeof raw.pages === 'number' && Number.isInteger(raw.pages) && raw.pages > 0 ? raw.pages : null,
    series_name: typeof raw.series_name === 'string' && raw.series_name.trim() ? raw.series_name.trim() : null,
    volume: typeof raw.volume === 'string' && raw.volume.trim() ? raw.volume.trim() : null,
  };
}

export function sanitizeReadingCycleV1(raw: ReadingCycleV1): ReadingCycleV1 | null {
  if (!raw || !BIBLIOGRAPHIC_TYPES.has(raw.item_type)) return null;
  const unit: ProgressUnitV1 = ALLOWED_UNITS.has(raw.progress?.unit) ? raw.progress.unit : 'pages';
  const format: ReadingFormat = raw.reading_format && ALLOWED_FORMATS.has(raw.reading_format)
    ? raw.reading_format
    : null;
  const status: ReadingStatusV1 = ALLOWED_STATUSES.has(raw.status) ? raw.status : 'not_started';

  const rating = buildLiteraryRatingV1({
    criteria: raw.rating?.rating_criteria ?? null,
    legacyRating: raw.rating?.rating_legacy ?? null,
    updatedAt: raw.rating?.rating_updated_at ?? null,
  });

  return {
    schema_version: '1.0',
    reading_id: String(raw.reading_id),
    criaki_item_id: String(raw.criaki_item_id),
    item_type: raw.item_type as BibliographicItemType,
    folbit_work_id: raw.folbit_work_id ?? null,
    folbit_edition_id: raw.folbit_edition_id ?? null,
    cycle_number: Number(raw.cycle_number) || 1,
    is_reread: Number(raw.cycle_number) > 1,
    status,
    substatus: raw.substatus === 'paused' ? 'paused' : null,
    reading_format: format,
    started_on: raw.started_on ?? null,
    finished_on: raw.finished_on ?? null,
    abandoned_on: raw.abandoned_on ?? null,
    timezone: raw.timezone || 'America/Sao_Paulo',
    progress: {
      unit,
      current: typeof raw.progress?.current === 'number' ? raw.progress.current : null,
      total: typeof raw.progress?.total === 'number' && raw.progress.total > 0 ? raw.progress.total : null,
      percent: typeof raw.progress?.percent === 'number' ? raw.progress.percent : null,
    },
    rating,
    unlinked_book_ref: raw.folbit_work_id ? null : sanitizeUnlinkedBookRef(raw.unlinked_book_ref),
    revision: Math.max(1, Number(raw.revision) || 1),
    updated_at: String(raw.updated_at),
    deleted_at: raw.deleted_at ?? null,
  };
}

export function sanitizeProgressEventV1(raw: ProgressEventV1): ProgressEventV1 | null {
  if (!raw || !BIBLIOGRAPHIC_TYPES.has(raw.item_type)) return null;
  const unit: ProgressUnitV1 = ALLOWED_UNITS.has(raw.unit) ? raw.unit : 'pages';
  return {
    schema_version: '1.0',
    event_id: String(raw.event_id),
    reading_id: String(raw.reading_id),
    criaki_item_id: String(raw.criaki_item_id),
    item_type: raw.item_type as BibliographicItemType,
    folbit_work_id: raw.folbit_work_id ?? null,
    folbit_edition_id: raw.folbit_edition_id ?? null,
    occurred_at: String(raw.occurred_at),
    local_date: String(raw.local_date),
    timezone: raw.timezone || 'America/Sao_Paulo',
    unit,
    position: Number(raw.position),
    previous_position: typeof raw.previous_position === 'number' ? raw.previous_position : null,
    delta: Number(raw.delta),
    total: typeof raw.total === 'number' && raw.total > 0 ? raw.total : null,
    duration_seconds:
      typeof raw.duration_seconds === 'number' && Number.isInteger(raw.duration_seconds) && raw.duration_seconds > 0
        ? raw.duration_seconds
        : null,
    revision: Math.max(1, Number(raw.revision) || 1),
    updated_at: String(raw.updated_at),
    deleted_at: raw.deleted_at ?? null,
  };
}

function sanitizeSafeConnectionStatus(connection: ConnectionRecord | null, available: boolean) {
  if (!available || !connection || connection.status !== 'active' || connection.revokedAt !== null) {
    return {
      available,
      connected: false,
      connection_id: null,
      status: available ? (connection?.status ?? 'disconnected') : 'disabled',
      external_account_label: null,
      outgoing_scopes: [] as string[],
      incoming_scopes: [] as string[],
      share_unlinked_readings: false,
      last_catalog_sync_at: null,
      last_reading_pull_at: null,
    };
  }
  return {
    available,
    connected: true,
    connection_id: connection.id,
    status: connection.status,
    external_account_label: connection.externalAccountLabel,
    outgoing_scopes: connection.outgoingScopes,
    incoming_scopes: connection.incomingScopes,
    share_unlinked_readings: connection.shareUnlinkedReadings,
    last_catalog_sync_at: connection.lastCatalogSyncAt,
    last_reading_pull_at: connection.lastReadingPullAt,
  };
}

function stripForbiddenCatalogFields(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  if (Array.isArray(raw)) return raw.map(stripForbiddenCatalogFields);
  const forbidden = new Set([
    'owned_copies',
    'copies',
    'exemplares',
    'physical_location',
    'shelf',
    'shelves',
    'estante',
    'estantes',
    'localizacao',
    'posse',
    'possession',
  ]);
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (forbidden.has(key)) continue;
    clean[key] = stripForbiddenCatalogFields(value);
  }
  return clean;
}

// ============================================================================
// Validação de Bearer OAuth (Folbit → Criaki, escopo criaki:reading.read)
// ============================================================================

async function authenticateReadingBearer(
  req: Request,
  store: FolbitIntegrationStore,
  now: Date,
): Promise<
  | { ok: true; token: OAuthTokenRecord; connection: ConnectionRecord }
  | { ok: false; response: Response }
> {
  const authHeader = req.headers.get('authorization');
  const bearer = authHeader?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!bearer) {
    return {
      ok: false,
      response: errorResponse(401, 'TOKEN_REVOKED', 'Token OAuth ausente.', {
        headers: { 'WWW-Authenticate': 'Bearer realm="criaki-reading-api", scope="criaki:reading.read"' },
      }),
    };
  }

  const token = await store.findTokenByHash(sha256Hex(bearer));
  if (!token || token.tokenKind !== 'access') {
    return {
      ok: false,
      response: errorResponse(401, 'TOKEN_REVOKED', 'Token de acesso inválido ou revogado.'),
    };
  }
  if (token.revokedAt !== null) {
    return {
      ok: false,
      response: errorResponse(401, 'TOKEN_REVOKED', 'Token de acesso foi revogado.'),
    };
  }
  if (Date.parse(token.expiresAt) <= now.getTime()) {
    return {
      ok: false,
      response: errorResponse(401, 'TOKEN_EXPIRED', 'Token de acesso expirado. Renove usando refresh_token.', {
        retryable: true,
      }),
    };
  }
  if (token.scope !== 'criaki:reading.read') {
    return {
      ok: false,
      response: errorResponse(403, 'INSUFFICIENT_SCOPE', 'Escopo insuficiente. Requer criaki:reading.read.'),
    };
  }

  const connection = await store.findConnectionById(token.connectionId);
  if (!connection || connection.status !== 'active' || connection.revokedAt !== null || connection.userId !== token.userId) {
    return {
      ok: false,
      response: errorResponse(401, 'TOKEN_REVOKED', 'A conexão vinculada foi revogada ou está inativa.'),
    };
  }

  return { ok: true, token, connection };
}

// ============================================================================
// Proxy autenticado Criaki Server → Folbit Catalog API (com auto-refresh OIDC)
// ============================================================================

async function callFolbitCatalogApi(
  connection: ConnectionRecord,
  pathWithQuery: string,
  init: { method?: 'GET' | 'POST'; body?: string; ifNoneMatch?: string | null },
  deps: { store: FolbitIntegrationStore; env: HandlerEnv; fetchImpl: typeof fetch; now: Date; masterSecret: string },
): Promise<Response> {
  const baseUrl = deps.env('FOLBIT_API_BASE_URL')?.trim().replace(/\/+$/, '');
  const oauthCfg = resolveFolbitOAuthConfig(deps.env);

  if (!baseUrl) {
    return errorResponse(503, 'UPSTREAM_UNAVAILABLE', 'FOLBIT_API_BASE_URL não configurado no servidor.');
  }
  if (!connection.outgoingAccessTokenEnc) {
    return errorResponse(401, 'TOKEN_REVOKED', 'Credencial do Folbit indisponível. Reconecte sua conta.');
  }

  const perform = async (accessToken: string) => {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    };
    if (init.body) headers['Content-Type'] = 'application/json';
    if (init.ifNoneMatch) headers['If-None-Match'] = init.ifNoneMatch;
    return deps.fetchImpl(`${baseUrl}${pathWithQuery}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body,
      signal: AbortSignal.timeout(FOLBIT_UPSTREAM_TIMEOUT_MS),
    });
  };

  let accessToken = decryptSecret(connection.outgoingAccessTokenEnc, deps.masterSecret);
  let upstream = await perform(accessToken);

  if (upstream.status === 401 && connection.outgoingRefreshTokenEnc && oauthCfg) {
    const refreshToken = decryptSecret(connection.outgoingRefreshTokenEnc, deps.masterSecret);
    const tokenReq = buildFolbitTokenRequest(oauthCfg, {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
    const refreshRes = await deps.fetchImpl(oauthCfg.tokenUrl, {
      method: 'POST',
      headers: tokenReq.headers,
      body: tokenReq.body,
      signal: AbortSignal.timeout(FOLBIT_UPSTREAM_TIMEOUT_MS),
    });

    if (refreshRes.ok) {
      const refreshed = (await refreshRes.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
      };
      if (refreshed.access_token) {
        accessToken = refreshed.access_token;
        const nextExpires = new Date(deps.now.getTime() + (refreshed.expires_in ?? 1800) * 1000).toISOString();
        await deps.store.upsertActiveConnection({
          ...connection,
          outgoingAccessTokenEnc: encryptSecret(refreshed.access_token, deps.masterSecret),
          outgoingRefreshTokenEnc: refreshed.refresh_token
            ? encryptSecret(refreshed.refresh_token, deps.masterSecret)
            : connection.outgoingRefreshTokenEnc,
          outgoingTokenExpiresAt: nextExpires,
          updatedAt: deps.now.toISOString(),
        });
        upstream = await perform(accessToken);
      }
    }
  }

  if (upstream.status === 304) {
    return new Response(null, { status: 304, headers: CORS_HEADERS });
  }
  if (!upstream.ok) {
    const code: ErrorCodeV1 =
      upstream.status === 401 ? 'TOKEN_EXPIRED'
      : upstream.status === 403 ? 'INSUFFICIENT_SCOPE'
      : upstream.status === 404 ? 'RESOURCE_NOT_FOUND'
      : upstream.status === 429 ? 'RATE_LIMITED'
      : 'UPSTREAM_UNAVAILABLE';
    return errorResponse(upstream.status >= 500 ? 502 : upstream.status, code, 'Não foi possível consultar o catálogo do Folbit.', {
      retryable: upstream.status >= 500 || upstream.status === 429,
    });
  }

  const payload = await upstream.json();
  const etag = upstream.headers.get('etag');
  return jsonResponse(200, stripForbiddenCatalogFields(payload), etag ? { ETag: etag } : {});
}

// ============================================================================
// Handler principal HTTP (OAuth 2.1 + Reading API v1 + Bridge BFF + Webhooks)
// ============================================================================

export async function handleFolbitIntegrationRequest(
  req: Request,
  deps: FolbitHandlerDeps,
): Promise<Response> {
  const response = await routeRequest(req, deps);
  const origin = resolveAllowedOrigin(req, deps.env);
  response.headers.set('Access-Control-Allow-Origin', origin);
  if (origin !== '*') response.headers.append('Vary', 'Origin');
  return response;
}

async function routeRequest(req: Request, deps: FolbitHandlerDeps): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const fetchImpl = deps.fetchImpl ?? fetch;
  const verifySupabaseUser = deps.verifySupabaseUser ?? defaultVerifySupabaseUser;
  const now = (deps.now ?? (() => new Date()))();
  const nowIso = now.toISOString();
  const nowSec = Math.floor(now.getTime() / 1000);
  const path = extractSubpath(req);
  const url = new URL(req.url);

  const integrationEnabled = deps.env('FOLBIT_INTEGRATION_ENABLED')?.trim() === 'true';

  // --------------------------------------------------------------------------
  // Gate global de ativação (bloqueia OAuth, Reading API, Bridge e Webhooks!)
  // Apenas GET /v1/bridge/connection (autenticado) retorna { available: false }
  // para degradação graciosa no modal de cadastro do Criaki.
  // --------------------------------------------------------------------------
  if (!integrationEnabled) {
    if (path === '/v1/bridge/connection' && req.method === 'GET') {
      const user = await verifySupabaseUser(req.headers.get('authorization'), deps.env, fetchImpl);
      if (!user) {
        return errorResponse(401, 'TOKEN_REVOKED', 'Entre na sua conta do Criaki para verificar o status.');
      }
      return jsonResponse(200, sanitizeSafeConnectionStatus(null, false));
    }
    return errorResponse(503, 'UPSTREAM_UNAVAILABLE', 'A integração com o Folbit está desativada neste ambiente.', {
      retryable: false,
    });
  }

  // Segredos obrigatórios sem nenhum fallback padrão (fail-closed)
  const cursorSecret = requireSecret(deps.env, 'INTEGRATION_CURSOR_SECRET');
  const masterSecret = requireSecret(deps.env, 'INTEGRATION_ENCRYPTION_KEY');
  const subjectSecret = requireSecret(deps.env, 'INTEGRATION_SUBJECT_SECRET');

  // --------------------------------------------------------------------------
  // A) OAuth 2.1 Authorization Server do Criaki (escopo criaki:reading.read)
  // --------------------------------------------------------------------------

  if (path === '/v1/oauth/authorize' && (req.method === 'GET' || req.method === 'POST')) {
    if (!subjectSecret) {
      return errorResponse(503, 'UPSTREAM_UNAVAILABLE', 'INTEGRATION_SUBJECT_SECRET ausente ou inseguro (< 32 chars).');
    }

    const params = req.method === 'GET'
      ? url.searchParams
      : new URLSearchParams(
          Object.entries(await readRequestBody(req)).map(([k, v]) => [k, String(v ?? '')]),
        );

    const responseType = params.get('response_type');
    const clientId = params.get('client_id')?.trim() ?? '';
    const redirectUri = params.get('redirect_uri')?.trim() ?? '';
    const scope = params.get('scope')?.trim() ?? '';
    const state = params.get('state')?.trim() ?? '';
    const codeChallenge = params.get('code_challenge')?.trim() ?? '';
    const codeChallengeMethod = params.get('code_challenge_method')?.trim() ?? '';

    if (responseType !== 'code') {
      return errorResponse(400, 'VALIDATION_ERROR', 'response_type deve ser "code".');
    }
    if (!codeChallenge || codeChallenge.length < 43 || codeChallenge.length > 128 || codeChallengeMethod !== 'S256') {
      return errorResponse(400, 'VALIDATION_ERROR', 'PKCE S256 (code_challenge 43..128 chars) é obrigatório.');
    }
    if (!state || state.length < 24) {
      return errorResponse(400, 'VALIDATION_ERROR', 'Parâmetro state (mínimo 24 caracteres) é obrigatório.');
    }
    if (scope !== 'criaki:reading.read') {
      return errorResponse(403, 'INSUFFICIENT_SCOPE', 'Apenas o escopo mínimo criaki:reading.read é suportado.');
    }

    const client = await deps.store.findOAuthClient(clientId);
    if (!client || !client.active || !client.redirectUris.includes(redirectUri)) {
      return errorResponse(400, 'VALIDATION_ERROR', 'client_id ou redirect_uri não autorizado.');
    }
    if (!client.allowedScopes.includes(scope)) {
      return errorResponse(403, 'INSUFFICIENT_SCOPE', 'Cliente não autorizado para este escopo.');
    }

    if (req.method === 'GET') {
      const accept = req.headers.get('accept') ?? '';
      const wantsHtml = accept.includes('text/html') && !accept.includes('application/json');
      const appUrl = deps.env('CRIAKI_APP_URL')?.trim().replace(/\/+$/, '');
      if (wantsHtml && appUrl) {
        return new Response(null, {
          status: 302,
          headers: {
            ...CORS_HEADERS,
            Location: `${appUrl}/oauth/folbit?${params.toString()}`,
            'Cache-Control': 'no-store',
          },
        });
      }

      return jsonResponse(200, {
        consent_required: true,
        client_id: client.clientId,
        client_name: client.name,
        scope,
        redirect_uri: redirectUri,
        state,
        shared_data: [
          'Ciclos de leitura e releitura (livros, quadrinhos e mangás)',
          'Status, datas civis, formato efetivamente lido e eventos de progresso',
          'Avaliação literária (6 critérios 0..5 em 0,5, média exata e nota legada 1..5)',
        ],
        excluded_data: [
          'Anotações, trechos e notas gerais',
          'Roteiros, conteúdos, ideias, planejamento, clubes e parcerias',
          'Filmes, séries e animes',
          'Dados pessoais sensíveis de autoria e e-mail da conta',
        ],
      });
    }

    // POST exige autenticação real do usuário do Criaki (Supabase JWT) + consentimento explícito
    const user = await verifySupabaseUser(req.headers.get('authorization'), deps.env, fetchImpl);
    if (!user) {
      return errorResponse(401, 'TOKEN_REVOKED', 'Autentique-se no Criaki para aprovar a conexão.');
    }
    const approved = params.get('approved') === 'true';
    if (!approved) {
      const target = new URL(redirectUri);
      target.searchParams.set('error', 'access_denied');
      target.searchParams.set('state', state);
      return jsonResponse(200, { approved: false, redirect_to: target.toString() });
    }

    const shareUnlinked = params.get('share_unlinked_readings') === 'true';
    const authCode = newOpaqueToken('ac');
    await deps.store.savePkceCode({
      id: randomUUID(),
      direction: 'folbit_to_criaki',
      userId: user.id,
      clientId: client.clientId,
      stateHash: sha256Hex(state),
      codeHash: sha256Hex(authCode),
      codeChallenge,
      codeChallengeMethod: 'S256',
      codeVerifierEnc: null,
      redirectUri,
      scope,
      shareUnlinkedReadings: shareUnlinked,
      expiresAt: new Date(now.getTime() + AUTH_CODE_TTL_SECONDS * 1000).toISOString(),
      consumedAt: null,
    });

    const target = new URL(redirectUri);
    target.searchParams.set('code', authCode);
    target.searchParams.set('state', state);
    return jsonResponse(200, {
      approved: true,
      redirect_to: target.toString(),
      scope,
      share_unlinked_readings: shareUnlinked,
    });
  }

  if (path === '/v1/oauth/token' && req.method === 'POST') {
    if (!subjectSecret) {
      return errorResponse(503, 'UPSTREAM_UNAVAILABLE', 'INTEGRATION_SUBJECT_SECRET ausente ou inseguro (< 32 chars).');
    }

    const body = await readRequestBody(req);
    const client = await authenticateOAuthClient(req, body, deps.store);
    if (!client) {
      return errorResponse(401, 'TOKEN_REVOKED', 'Autenticação do cliente OAuth falhou.');
    }

    const grantType = typeof body.grant_type === 'string' ? body.grant_type : '';

    if (grantType === 'authorization_code') {
      const code = typeof body.code === 'string' ? body.code.trim() : '';
      const redirectUri = typeof body.redirect_uri === 'string' ? body.redirect_uri.trim() : '';
      const codeVerifier = typeof body.code_verifier === 'string' ? body.code_verifier.trim() : '';
      if (!code || !redirectUri || codeVerifier.length < 43 || codeVerifier.length > 128) {
        return errorResponse(400, 'VALIDATION_ERROR', 'Parâmetros authorization_code / code_verifier inválidos.');
      }

      const familyId = randomUUID();
      const accessToken = newOpaqueToken('crk_at');
      const refreshToken = newOpaqueToken('crk_rt');
      const codeHash = sha256Hex(code);

      // Operação 100% atômica (FOR UPDATE): valida código + PKCE, marca consumido,
      // atualiza share_unlinked_readings sem || e grava o par de tokens na mesma transação.
      const consumed = await deps.store.consumeAuthorizationCodeAndIssueTokens({
        codeHash,
        clientId: client.clientId,
        redirectUri,
        expectedChallenge: pkceChallengeS256(codeVerifier),
        defaultExternalSubject: `pending_${randomUUID()}`,
        familyId,
        accessTokenId: randomUUID(),
        accessTokenHash: sha256Hex(accessToken),
        accessExpiresAt: new Date(now.getTime() + ACCESS_TOKEN_TTL_SECONDS * 1000).toISOString(),
        refreshTokenId: randomUUID(),
        refreshTokenHash: sha256Hex(refreshToken),
        refreshExpiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000).toISOString(),
        nowIso,
      });

      if (!consumed.ok) {
        const msg = consumed.reason === 'PKCE_MISMATCH'
          ? 'PKCE code_verifier não confere com o code_challenge.'
          : 'Código de autorização inválido, expirado ou já utilizado.';
        return errorResponse(400, 'VALIDATION_ERROR', msg);
      }

      const subject = deriveOpaqueSubject(consumed.userId, subjectSecret);
      return jsonResponse(200, {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: ACCESS_TOKEN_TTL_SECONDS,
        refresh_token: refreshToken,
        scope: 'criaki:reading.read',
        subject,
        connection_id: consumed.connectionId,
        account_label: null,
      });
    }

    if (grantType === 'refresh_token') {
      const refreshToken = typeof body.refresh_token === 'string' ? body.refresh_token.trim() : '';
      if (!refreshToken) {
        return errorResponse(400, 'VALIDATION_ERROR', 'refresh_token ausente.');
      }

      const nextAccess = newOpaqueToken('crk_at');
      const nextRefresh = newOpaqueToken('crk_rt');

      // Operação 100% atômica (FOR UPDATE): detecta reuso concorrente revogando a família inteira
      // ou rotaciona e emite o novo par na mesma transação.
      const rotated = await deps.store.rotateRefreshTokenAndIssueTokens({
        refreshTokenHash: sha256Hex(refreshToken),
        clientId: client.clientId,
        nextAccessId: randomUUID(),
        nextAccessHash: sha256Hex(nextAccess),
        nextAccessExpiresAt: new Date(now.getTime() + ACCESS_TOKEN_TTL_SECONDS * 1000).toISOString(),
        nextRefreshId: randomUUID(),
        nextRefreshHash: sha256Hex(nextRefresh),
        nextRefreshExpiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000).toISOString(),
        nowIso,
      });

      if (!rotated.ok) {
        if (rotated.reason === 'TOKEN_REUSE_DETECTED') {
          return errorResponse(401, 'TOKEN_REUSE_DETECTED', 'Reuso de refresh token detectado. Família de tokens revogada.');
        }
        return errorResponse(401, 'TOKEN_REVOKED', 'Refresh token inválido, revogado ou expirado.');
      }

      const subject = deriveOpaqueSubject(rotated.userId, subjectSecret);
      return jsonResponse(200, {
        access_token: nextAccess,
        token_type: 'Bearer',
        expires_in: ACCESS_TOKEN_TTL_SECONDS,
        refresh_token: nextRefresh,
        scope: 'criaki:reading.read',
        subject,
        connection_id: rotated.connectionId,
        account_label: null,
      });
    }

    return errorResponse(400, 'VALIDATION_ERROR', 'grant_type não suportado. Use authorization_code ou refresh_token.');
  }

  if (path === '/v1/oauth/revoke' && req.method === 'POST') {
    const body = await readRequestBody(req);
    const client = await authenticateOAuthClient(req, body, deps.store);
    if (!client) {
      return errorResponse(401, 'TOKEN_REVOKED', 'Autenticação do cliente OAuth falhou.');
    }
    const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
    const connectionIdParam = typeof body.connection_id === 'string' ? body.connection_id.trim() : '';

    if (connectionIdParam && !UUID_RE.test(connectionIdParam)) {
      return errorResponse(400, 'VALIDATION_ERROR', 'connection_id deve ser um UUID válido.');
    }

    const result = await deps.store.revokeForClient({
      clientId: client.clientId,
      tokenHash: rawToken ? sha256Hex(rawToken) : null,
      connectionId: connectionIdParam || null,
      revokedAt: nowIso,
    });

    if (!result.ok) {
      return errorResponse(403, 'INSUFFICIENT_SCOPE', 'A conexão ou token informado não pertence a este cliente OAuth.');
    }

    return jsonResponse(200, { revoked: true, revoked_at: nowIso });
  }

  // --------------------------------------------------------------------------
  // B) Criaki Reading API v1 (consumida pelo servidor do Folbit)
  // --------------------------------------------------------------------------

  if (path === '/v1/reading/sync/changes' && req.method === 'GET') {
    if (!cursorSecret) {
      return errorResponse(503, 'UPSTREAM_UNAVAILABLE', 'INTEGRATION_CURSOR_SECRET ausente ou inseguro (< 32 chars).');
    }
    const auth = await authenticateReadingBearer(req, deps.store, now);
    if (!auth.ok) return auth.response;

    const linkedOnly = parseBooleanParam(url.searchParams.get('linked_only'), true);
    const resync = parseBooleanParam(url.searchParams.get('resync'), false);
    const limit = parseLimitParam(url.searchParams.get('limit'), 100, 100);
    if (linkedOnly === null || resync === null || limit === null) {
      return errorResponse(400, 'VALIDATION_ERROR', 'Parâmetros de consulta inválidos (linked_only, resync ou limit).');
    }
    if (!linkedOnly && !auth.connection.shareUnlinkedReadings) {
      return errorResponse(
        403,
        'UNLINKED_CONSENT_REQUIRED',
        'O usuário não autorizou o compartilhamento de leituras ainda não vinculadas ao Folbit.',
      );
    }

    const cursorParam = url.searchParams.get('cursor');
    let afterTxid: number | null = null;
    let afterSeq: number | null = null;
    if (cursorParam && !resync) {
      const decoded = decodeScopedCursor(
        cursorSecret,
        cursorParam,
        { kind: 'sync', connectionId: auth.connection.id, userId: auth.connection.userId },
        nowSec,
      );
      if (!decoded.ok) {
        return errorResponse(decoded.status, decoded.code, decoded.message);
      }
      afterTxid = decoded.payload.txid;
      afterSeq = decoded.payload.seq;
    }

    const rows = await deps.store.pullReadingChanges({
      userId: auth.connection.userId,
      linkedOnly,
      afterTxid,
      afterSeq,
      limit: limit + 1,
    });

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;

    const changes: SyncChangeItemV1[] = [];
    const seenLogical = new Map<string, number>();

    for (const row of pageRows) {
      if (row.entity === 'reading_cycle') {
        const clean = sanitizeReadingCycleV1(row.payload as ReadingCycleV1);
        if (!clean) continue;
        const key = `reading_cycle:${clean.reading_id}`;
        const existingIdx = seenLogical.get(key);
        const item: SyncChangeItemV1 = {
          sync_seq: row.syncSeq,
          entity: 'reading_cycle',
          action: clean.deleted_at !== null || row.action === 'delete' ? 'delete' : 'upsert',
          payload: clean,
        };
        if (existingIdx !== undefined) {
          if (clean.revision >= changes[existingIdx].payload.revision) {
            changes[existingIdx] = item;
          }
        } else {
          seenLogical.set(key, changes.length);
          changes.push(item);
        }
      } else if (row.entity === 'progress_event') {
        const clean = sanitizeProgressEventV1(row.payload as ProgressEventV1);
        if (!clean) continue;
        const key = `progress_event:${clean.event_id}`;
        const existingIdx = seenLogical.get(key);
        const item: SyncChangeItemV1 = {
          sync_seq: row.syncSeq,
          entity: 'progress_event',
          action: clean.deleted_at !== null || row.action === 'delete' ? 'delete' : 'upsert',
          payload: clean,
        };
        if (existingIdx !== undefined) {
          if (clean.revision >= changes[existingIdx].payload.revision) {
            changes[existingIdx] = item;
          }
        } else {
          seenLogical.set(key, changes.length);
          changes.push(item);
        }
      }
    }

    const lastRow = pageRows.at(-1);
    const nextCursor = lastRow
      ? encodeScopedCursor(cursorSecret, {
          v: 1,
          kind: 'sync',
          connection_id: auth.connection.id,
          user_id: auth.connection.userId,
          txid: lastRow.commitTxid,
          seq: lastRow.syncSeq,
          issued_at: nowSec,
        })
      : (resync ? null : cursorParam);

    await deps.store.touchReadingPull(auth.connection.id, nowIso);

    const body: ReadingSyncChangesResponseV1 = {
      schema_version: '1.0',
      connection_id: auth.connection.id,
      linked_only: linkedOnly,
      resync_required: false,
      changes,
      page: { next_cursor: nextCursor, has_more: hasMore },
    };
    return jsonResponse(200, body);
  }

  if (path === '/v1/reading/cycles' && req.method === 'GET') {
    if (!cursorSecret) {
      return errorResponse(503, 'UPSTREAM_UNAVAILABLE', 'INTEGRATION_CURSOR_SECRET ausente ou inseguro (< 32 chars).');
    }
    const auth = await authenticateReadingBearer(req, deps.store, now);
    if (!auth.ok) return auth.response;

    const linkedOnly = parseBooleanParam(url.searchParams.get('linked_only'), true);
    const includeDeleted = parseBooleanParam(url.searchParams.get('include_deleted'), false);
    const limit = parseLimitParam(url.searchParams.get('limit'), 50, 100);
    const statusParam = url.searchParams.get('status');
    if (
      linkedOnly === null ||
      includeDeleted === null ||
      limit === null ||
      (statusParam !== null && statusParam !== '' && !ALLOWED_STATUSES.has(statusParam))
    ) {
      return errorResponse(400, 'VALIDATION_ERROR', 'Parâmetros inválidos em /v1/reading/cycles.');
    }
    if (!linkedOnly && !auth.connection.shareUnlinkedReadings) {
      return errorResponse(
        403,
        'UNLINKED_CONSENT_REQUIRED',
        'O usuário não autorizou o compartilhamento de leituras ainda não vinculadas ao Folbit.',
      );
    }

    const cursorParam = url.searchParams.get('cursor');
    let afterTxid: number | null = null;
    let afterSeq: number | null = null;
    if (cursorParam) {
      const decoded = decodeScopedCursor(
        cursorSecret,
        cursorParam,
        { kind: 'cycles', connectionId: auth.connection.id, userId: auth.connection.userId },
        nowSec,
      );
      if (!decoded.ok) return errorResponse(decoded.status, decoded.code, decoded.message);
      afterTxid = decoded.payload.txid;
      afterSeq = decoded.payload.seq;
    }

    const rows = await deps.store.listReadingCycles({
      userId: auth.connection.userId,
      folbitWorkId: url.searchParams.get('folbit_work_id') || null,
      folbitEditionId: url.searchParams.get('folbit_edition_id') || null,
      status: (statusParam || null) as ReadingStatusV1 | null,
      linkedOnly,
      includeDeleted,
      afterTxid,
      afterSeq,
      limit: limit + 1,
    });

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const data = pageRows
      .map(row => sanitizeReadingCycleV1(row.payload))
      .filter((item): item is ReadingCycleV1 => item !== null);
    const lastRow = pageRows.at(-1);

    return jsonResponse(200, {
      schema_version: '1.0',
      data,
      page: {
        next_cursor: lastRow
          ? encodeScopedCursor(cursorSecret, {
              v: 1,
              kind: 'cycles',
              connection_id: auth.connection.id,
              user_id: auth.connection.userId,
              txid: lastRow.commitTxid,
              seq: lastRow.syncSeq,
              issued_at: nowSec,
            })
          : cursorParam,
        has_more: hasMore,
      },
    });
  }

  if (path === '/v1/reading/events' && req.method === 'GET') {
    if (!cursorSecret) {
      return errorResponse(503, 'UPSTREAM_UNAVAILABLE', 'INTEGRATION_CURSOR_SECRET ausente ou inseguro (< 32 chars).');
    }
    const auth = await authenticateReadingBearer(req, deps.store, now);
    if (!auth.ok) return auth.response;

    const linkedOnly = parseBooleanParam(url.searchParams.get('linked_only'), true);
    const includeDeleted = parseBooleanParam(url.searchParams.get('include_deleted'), false);
    const limit = parseLimitParam(url.searchParams.get('limit'), 50, 100);
    const readingId = url.searchParams.get('reading_id') || null;
    const fromDate = url.searchParams.get('from_date') || null;
    const toDate = url.searchParams.get('to_date') || null;

    if (
      linkedOnly === null ||
      includeDeleted === null ||
      limit === null ||
      (readingId && !UUID_RE.test(readingId)) ||
      (fromDate && !DATE_RE.test(fromDate)) ||
      (toDate && !DATE_RE.test(toDate))
    ) {
      return errorResponse(400, 'VALIDATION_ERROR', 'Parâmetros inválidos em /v1/reading/events.');
    }
    if (!linkedOnly && !auth.connection.shareUnlinkedReadings) {
      return errorResponse(
        403,
        'UNLINKED_CONSENT_REQUIRED',
        'O usuário não autorizou o compartilhamento de leituras ainda não vinculadas ao Folbit.',
      );
    }

    const cursorParam = url.searchParams.get('cursor');
    let afterTxid: number | null = null;
    let afterSeq: number | null = null;
    if (cursorParam) {
      const decoded = decodeScopedCursor(
        cursorSecret,
        cursorParam,
        { kind: 'events', connectionId: auth.connection.id, userId: auth.connection.userId },
        nowSec,
      );
      if (!decoded.ok) return errorResponse(decoded.status, decoded.code, decoded.message);
      afterTxid = decoded.payload.txid;
      afterSeq = decoded.payload.seq;
    }

    const rows = await deps.store.listProgressEvents({
      userId: auth.connection.userId,
      readingId,
      fromDate,
      toDate,
      linkedOnly,
      includeDeleted,
      afterTxid,
      afterSeq,
      limit: limit + 1,
    });

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const data = pageRows
      .map(row => sanitizeProgressEventV1(row.payload))
      .filter((item): item is ProgressEventV1 => item !== null);
    const lastRow = pageRows.at(-1);

    return jsonResponse(200, {
      schema_version: '1.0',
      data,
      page: {
        next_cursor: lastRow
          ? encodeScopedCursor(cursorSecret, {
              v: 1,
              kind: 'events',
              connection_id: auth.connection.id,
              user_id: auth.connection.userId,
              txid: lastRow.commitTxid,
              seq: lastRow.syncSeq,
              issued_at: nowSec,
            })
          : cursorParam,
        has_more: hasMore,
      },
    });
  }

  // --------------------------------------------------------------------------
  // C) Bridge BFF (Frontend autenticado do Criaki → Servidor → Folbit OIDC/API)
  // --------------------------------------------------------------------------

  if (path.startsWith('/v1/bridge/')) {
    const user = await verifySupabaseUser(req.headers.get('authorization'), deps.env, fetchImpl);
    if (!user) {
      return errorResponse(401, 'TOKEN_REVOKED', 'Entre na sua conta do Criaki para acessar esta integração.');
    }

    if (path === '/v1/bridge/connection' && req.method === 'GET') {
      const connection = await deps.store.findActiveConnectionByUser(user.id, 'folbit');
      return jsonResponse(200, sanitizeSafeConnectionStatus(connection, true));
    }

    if (!masterSecret || !subjectSecret) {
      return errorResponse(
        503,
        'UPSTREAM_UNAVAILABLE',
        'INTEGRATION_ENCRYPTION_KEY ou INTEGRATION_SUBJECT_SECRET ausente ou inseguro (< 32 chars).',
      );
    }

    if (path === '/v1/bridge/connect/start' && req.method === 'POST') {
      const oauthCfg = resolveFolbitOAuthConfig(deps.env);
      if (!oauthCfg) {
        return errorResponse(503, 'UPSTREAM_UNAVAILABLE', 'Configuração OAuth/OIDC do Folbit incompleta no servidor.');
      }

      const body = await readRequestBody(req);
      const shareUnlinked = body.share_unlinked_readings === true;
      const state = newOpaqueToken('st');
      const { verifier, challenge } = generatePkcePair();

      await deps.store.savePkceCode({
        id: randomUUID(),
        direction: 'criaki_to_folbit',
        userId: user.id,
        clientId: oauthCfg.clientId,
        stateHash: sha256Hex(state),
        codeHash: null,
        codeChallenge: challenge,
        codeChallengeMethod: 'S256',
        codeVerifierEnc: encryptSecret(verifier, masterSecret),
        redirectUri: oauthCfg.redirectUri,
        scope: oauthCfg.oauthScope,
        shareUnlinkedReadings: shareUnlinked,
        expiresAt: new Date(now.getTime() + AUTH_CODE_TTL_SECONDS * 1000).toISOString(),
        consumedAt: null,
      });

      const authorizeUrl = new URL(oauthCfg.authorizeUrl);
      authorizeUrl.searchParams.set('response_type', 'code');
      authorizeUrl.searchParams.set('client_id', oauthCfg.clientId);
      authorizeUrl.searchParams.set('redirect_uri', oauthCfg.redirectUri);
      // Usa escopo OIDC configurado (ex.: `openid`), compatível com Supabase OAuth nativo no Folbit
      authorizeUrl.searchParams.set('scope', oauthCfg.oauthScope);
      authorizeUrl.searchParams.set('state', state);
      authorizeUrl.searchParams.set('code_challenge', challenge);
      authorizeUrl.searchParams.set('code_challenge_method', 'S256');

      return jsonResponse(200, { authorize_url: authorizeUrl.toString() });
    }

    if (path === '/v1/bridge/connect/callback' && req.method === 'POST') {
      const oauthCfg = resolveFolbitOAuthConfig(deps.env);
      if (!oauthCfg) {
        return errorResponse(503, 'UPSTREAM_UNAVAILABLE', 'Configuração OAuth/OIDC do Folbit incompleta no servidor.');
      }

      const body = await readRequestBody(req);
      const code = typeof body.code === 'string' ? body.code.trim() : '';
      const state = typeof body.state === 'string' ? body.state.trim() : '';
      if (!code || !state) {
        return errorResponse(400, 'VALIDATION_ERROR', 'Parâmetros code e state são obrigatórios.');
      }

      // Consumo atômico (FOR UPDATE) garantindo uso único e vinculação ao mesmo user_id
      const pkce = await deps.store.consumeBridgePkceState(sha256Hex(state), user.id, nowIso);
      if (!pkce || !pkce.codeVerifierEnc) {
        return errorResponse(400, 'VALIDATION_ERROR', 'Estado OAuth inválido, expirado, já usado ou de outro usuário.');
      }

      const codeVerifier = decryptSecret(pkce.codeVerifierEnc, masterSecret);
      const tokenReq = buildFolbitTokenRequest(oauthCfg, {
        grant_type: 'authorization_code',
        code,
        redirect_uri: pkce.redirectUri,
        code_verifier: codeVerifier,
      });

      const tokenRes = await fetchImpl(oauthCfg.tokenUrl, {
        method: 'POST',
        headers: tokenReq.headers,
        body: tokenReq.body,
        signal: AbortSignal.timeout(FOLBIT_UPSTREAM_TIMEOUT_MS),
      });

      if (!tokenRes.ok) {
        return errorResponse(502, 'UPSTREAM_UNAVAILABLE', 'Não foi possível concluir a troca de token com o Folbit.', {
          retryable: true,
        });
      }

      const tokenData = (await tokenRes.json()) as {
        access_token?: string;
        refresh_token?: string;
        id_token?: string;
        expires_in?: number;
        subject?: string;
        scope?: string;
        account_label?: string | null;
      };
      if (!tokenData.access_token) {
        return errorResponse(502, 'UPSTREAM_UNAVAILABLE', 'Resposta OAuth do Folbit sem access_token.');
      }

      // Autorização lógica separada para `folbit:catalog.read` quando Folbit usa Supabase OAuth + OIDC
      let logicalGrantSubject: string | null = null;
      let logicalAccountLabel: string | null = tokenData.account_label ?? null;
      let grantedCatalogScopes: string[] = [];

      if (oauthCfg.logicalGrantUrl) {
        const grantRes = await fetchImpl(oauthCfg.logicalGrantUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${tokenData.access_token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            requested_scope: 'folbit:catalog.read',
            criaki_subject: deriveOpaqueSubject(user.id, subjectSecret),
          }),
          signal: AbortSignal.timeout(FOLBIT_UPSTREAM_TIMEOUT_MS),
        });
        if (grantRes.status === 403) {
          return errorResponse(403, 'INSUFFICIENT_SCOPE', 'A autorização lógica folbit:catalog.read não foi concedida no Folbit.');
        }
        if (!grantRes.ok) {
          return errorResponse(502, 'UPSTREAM_UNAVAILABLE', 'Não foi possível confirmar a autorização lógica no Folbit.', {
            retryable: true,
          });
        }
        const grantData = (await grantRes.json()) as {
          granted?: boolean;
          scopes?: string[];
          subject?: string;
          account_label?: string | null;
        };
        if (grantData.granted === false) {
          return errorResponse(403, 'INSUFFICIENT_SCOPE', 'A autorização lógica folbit:catalog.read foi recusada no Folbit.');
        }
        if (typeof grantData.subject === 'string' && grantData.subject.trim()) {
          logicalGrantSubject = grantData.subject.trim();
        }
        if (typeof grantData.account_label === 'string') {
          logicalAccountLabel = grantData.account_label;
        }
        grantedCatalogScopes = Array.isArray(grantData.scopes) && grantData.scopes.length > 0
          ? grantData.scopes
          : ['folbit:catalog.read'];
      } else {
        const rawScopes = (tokenData.scope ?? '').split(/\s+/).filter(Boolean);
        // Se o Folbit retornou escopo customizado diretamente, usa; se retornou OIDC (`openid`),
        // registra `folbit:catalog.read` como escopo lógico da integração além dos escopos OIDC.
        grantedCatalogScopes = rawScopes.includes('folbit:catalog.read')
          ? rawScopes
          : [...new Set([...rawScopes, 'folbit:catalog.read'])];
      }

      const opaqueExternalSubject = await resolveOpaqueFolbitSubject(
        { access_token: tokenData.access_token, id_token: tokenData.id_token, subject: tokenData.subject },
        logicalGrantSubject,
        oauthCfg,
        subjectSecret,
        fetchImpl,
      );
      if (!opaqueExternalSubject) {
        return errorResponse(
          502,
          'UPSTREAM_UNAVAILABLE',
          'Não foi possível obter um subject opaco não-email válido a partir da resposta OAuth/OIDC do Folbit.',
        );
      }

      const existing = await deps.store.findActiveConnectionByUser(user.id, 'folbit');
      const saved = await deps.store.upsertActiveConnection({
        id: existing?.id ?? randomUUID(),
        userId: user.id,
        provider: 'folbit',
        status: 'active',
        incomingClientId: existing?.incomingClientId ?? null,
        externalSubject: opaqueExternalSubject,
        externalAccountLabel: logicalAccountLabel,
        outgoingScopes: grantedCatalogScopes,
        incomingScopes: existing?.incomingScopes ?? [],
        // Sobrescreve explicitamente conforme o novo consentimento (nunca preserva via ||)
        shareUnlinkedReadings: pkce.shareUnlinkedReadings,
        outgoingAccessTokenEnc: encryptSecret(tokenData.access_token, masterSecret),
        outgoingRefreshTokenEnc: tokenData.refresh_token
          ? encryptSecret(tokenData.refresh_token, masterSecret)
          : null,
        outgoingTokenExpiresAt: new Date(now.getTime() + (tokenData.expires_in ?? 1800) * 1000).toISOString(),
        lastCatalogSyncAt: existing?.lastCatalogSyncAt ?? null,
        lastReadingPullAt: existing?.lastReadingPullAt ?? null,
        updatedAt: nowIso,
        revokedAt: null,
      });

      return jsonResponse(200, sanitizeSafeConnectionStatus(saved, true));
    }

    if (path === '/v1/bridge/disconnect' && req.method === 'POST') {
      const connection = await deps.store.findActiveConnectionByUser(user.id, 'folbit');
      if (connection) {
        const oauthCfg = resolveFolbitOAuthConfig(deps.env);
        if (oauthCfg?.revokeUrl && connection.outgoingRefreshTokenEnc) {
          try {
            const rt = decryptSecret(connection.outgoingRefreshTokenEnc, masterSecret);
            const revokeReq = buildFolbitTokenRequest(oauthCfg, {
              token: rt,
              token_type_hint: 'refresh_token',
              connection_id: connection.id,
            });
            await fetchImpl(oauthCfg.revokeUrl, {
              method: 'POST',
              headers: revokeReq.headers,
              body: revokeReq.body,
              signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
            });
          } catch {
            // Revogação local prossegue mesmo se upstream estiver indisponível
          }
        }
        await deps.store.revokeAllTokensForConnection(connection.id, nowIso);
        await deps.store.revokeConnection(connection.id, nowIso);
      }
      return jsonResponse(200, {
        disconnected: true,
        revoked_at: nowIso,
        original_data_preserved: true,
      });
    }

    // Consultas ao catálogo do Folbit (exigem conexão ativa com folbit:catalog.read)
    const connection = await deps.store.findActiveConnectionByUser(user.id, 'folbit');
    if (!connection || connection.status !== 'active' || connection.revokedAt !== null) {
      return errorResponse(401, 'TOKEN_REVOKED', 'Conecte sua conta do Folbit para pesquisar no acervo.');
    }
    if (!connection.outgoingScopes.includes('folbit:catalog.read')) {
      return errorResponse(403, 'INSUFFICIENT_SCOPE', 'A conexão atual não possui o escopo folbit:catalog.read.');
    }

    if (path === '/v1/bridge/catalog/search' && req.method === 'GET') {
      const forward = new URLSearchParams();
      for (const key of ['q', 'title', 'author', 'isbn', 'format', 'limit', 'cursor']) {
        const val = url.searchParams.get(key);
        if (val) forward.set(key, val);
      }
      const qs = forward.toString();
      return callFolbitCatalogApi(
        connection,
        `/catalog/search${qs ? `?${qs}` : ''}`,
        { method: 'GET' },
        { store: deps.store, env: deps.env, fetchImpl, now, masterSecret },
      );
    }

    const workMatch = path.match(/^\/v1\/bridge\/catalog\/works\/([^/]+)$/);
    if (workMatch && req.method === 'GET') {
      return callFolbitCatalogApi(
        connection,
        `/catalog/works/${encodeURIComponent(decodeURIComponent(workMatch[1]))}`,
        { method: 'GET', ifNoneMatch: req.headers.get('if-none-match') },
        { store: deps.store, env: deps.env, fetchImpl, now, masterSecret },
      );
    }

    const editionMatch = path.match(/^\/v1\/bridge\/catalog\/editions\/([^/]+)$/);
    if (editionMatch && req.method === 'GET') {
      return callFolbitCatalogApi(
        connection,
        `/catalog/editions/${encodeURIComponent(decodeURIComponent(editionMatch[1]))}`,
        { method: 'GET', ifNoneMatch: req.headers.get('if-none-match') },
        { store: deps.store, env: deps.env, fetchImpl, now, masterSecret },
      );
    }

    if (path === '/v1/bridge/catalog/reconcile' && req.method === 'POST') {
      const body = await readRequestBody(req);
      const items = Array.isArray(body.items) ? body.items : null;
      if (!items || items.length === 0 || items.length > 50) {
        return errorResponse(400, 'VALIDATION_ERROR', 'Envie entre 1 e 50 itens em items[].');
      }
      return callFolbitCatalogApi(
        connection,
        '/catalog/reconcile',
        { method: 'POST', body: JSON.stringify({ items }) },
        { store: deps.store, env: deps.env, fetchImpl, now, masterSecret },
      );
    }
  }

  // --------------------------------------------------------------------------
  // D) Webhook leve assinado (Folbit → Criaki)
  // --------------------------------------------------------------------------

  if (path === '/v1/webhooks/folbit' && req.method === 'POST') {
    const webhookSecret = requireSecret(deps.env, 'FOLBIT_WEBHOOK_SECRET');
    if (!webhookSecret) {
      return errorResponse(503, 'UPSTREAM_UNAVAILABLE', 'FOLBIT_WEBHOOK_SECRET ausente ou inseguro (< 32 chars).');
    }
    const deliveryId = req.headers.get('x-integration-delivery-id');
    if (!deliveryId || !UUID_RE.test(deliveryId)) {
      return errorResponse(400, 'VALIDATION_ERROR', 'X-Integration-Delivery-Id deve ser um UUID válido.');
    }
    const rawBody = await req.text();
    const verified = verifyWebhookSignature(
      webhookSecret,
      req.headers.get('x-integration-timestamp'),
      req.headers.get('x-integration-signature'),
      rawBody,
      nowSec,
    );
    if (!verified.ok) {
      return errorResponse(401, 'INVALID_SIGNATURE', verified.message);
    }

    let notice: { schema_version?: string; event_type?: string; connection_id?: string };
    try {
      notice = JSON.parse(rawBody) as { schema_version?: string; event_type?: string; connection_id?: string };
    } catch {
      return errorResponse(400, 'VALIDATION_ERROR', 'JSON de webhook inválido.');
    }

    if (
      notice.schema_version !== '1.0' ||
      !notice.connection_id ||
      !UUID_RE.test(notice.connection_id) ||
      (notice.event_type !== 'catalog.changes_available' && notice.event_type !== 'connection.revoked')
    ) {
      return errorResponse(400, 'VALIDATION_ERROR', 'Payload de aviso webhook inválido.');
    }

    if (notice.event_type === 'connection.revoked') {
      await deps.store.revokeAllTokensForConnection(notice.connection_id, nowIso);
      await deps.store.revokeConnection(notice.connection_id, nowIso);
    }

    return jsonResponse(202, { accepted: true, delivery_id: deliveryId });
  }

  return errorResponse(404, 'RESOURCE_NOT_FOUND', 'Endpoint não encontrado.');
}
