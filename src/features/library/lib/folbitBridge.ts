import { supabase } from '../../../lib/supabase';
import type { FolbitCatalogEdition, FolbitCatalogWorkDetail } from './folbitCatalogMap';
import { verifiedFolbitAuthorizeUrl } from './folbitConnectionMode';

export interface FolbitConnectionStatus {
  available: boolean;
  connected: boolean;
  connection_id: string | null;
  status: string;
  external_account_label: string | null;
  outgoing_scopes: string[];
  incoming_scopes: string[];
  share_unlinked_readings: boolean;
  last_catalog_sync_at: string | null;
  last_reading_pull_at: string | null;
}

export interface FolbitCatalogSearchResult {
  schema_version: '1.0';
  data: FolbitCatalogEdition[];
  page: {
    next_cursor: string | null;
    has_more: boolean;
  };
}

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '') ?? '';
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

function bridgeBaseUrl(): string | null {
  if (!SUPABASE_URL) return null;
  return `${SUPABASE_URL}/functions/v1/folbit-integration/v1/bridge`;
}

async function authHeaders(): Promise<Record<string, string> | null> {
  if (!supabase) return null;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return null;
  return {
    Authorization: `Bearer ${session.access_token}`,
    ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
    Accept: 'application/json',
  };
}

/**
 * Consulta o status da conexão com o Folbit exclusivamente via Edge Function BFF.
 * Nunca acessa segredos OAuth no frontend; degrada silenciosamente se a função ainda
 * não estiver habilitada no ambiente.
 */
export async function getFolbitConnectionStatus(): Promise<FolbitConnectionStatus> {
  const fallback: FolbitConnectionStatus = {
    available: false,
    connected: false,
    connection_id: null,
    status: 'disconnected',
    external_account_label: null,
    outgoing_scopes: [],
    incoming_scopes: [],
    share_unlinked_readings: false,
    last_catalog_sync_at: null,
    last_reading_pull_at: null,
  };

  const base = bridgeBaseUrl();
  const headers = await authHeaders();
  if (!base || !headers) return fallback;

  try {
    const res = await fetch(`${base}/connection`, { headers });
    if (!res.ok) return fallback;
    const data = (await res.json()) as Partial<FolbitConnectionStatus>;
    return { ...fallback, ...data };
  } catch {
    return fallback;
  }
}

/** Start only after the user explicitly chooses to authorize their catalog.
 * Preserve an existing reading-sharing preference; never opt a new user into it.
 */
export async function startFolbitCatalogConnection(shareUnlinkedReadings: boolean): Promise<string> {
  const base = bridgeBaseUrl();
  const headers = await authHeaders();
  if (!base || !headers) throw new Error('Entre na sua conta do Criaki para conectar o Folbit.');

  const res = await fetch(`${base}/connect/start`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ share_unlinked_readings: shareUnlinkedReadings === true }),
  });
  const data = await res.json().catch(() => null) as {
    authorize_url?: string;
    error?: { message?: string };
  } | null;
  if (!res.ok || !data?.authorize_url) {
    throw new Error(data?.error?.message || 'Não foi possível iniciar a conexão com o Folbit.');
  }
  return verifiedFolbitAuthorizeUrl(data.authorize_url, window.location.origin);
}

export async function searchFolbitCatalog(params: {
  q?: string;
  isbn?: string;
  title?: string;
  author?: string;
  limit?: number;
  cursor?: string;
}): Promise<FolbitCatalogSearchResult> {
  const base = bridgeBaseUrl();
  const headers = await authHeaders();
  if (!base || !headers) {
    throw new Error('Sessão indisponível para consultar o Folbit.');
  }

  const query = new URLSearchParams();
  if (params.q?.trim()) query.set('q', params.q.trim());
  if (params.isbn?.trim()) query.set('isbn', params.isbn.trim());
  if (params.title?.trim()) query.set('title', params.title.trim());
  if (params.author?.trim()) query.set('author', params.author.trim());
  if (params.limit) query.set('limit', String(params.limit));
  if (params.cursor) query.set('cursor', params.cursor);

  const res = await fetch(`${base}/catalog/search?${query.toString()}`, { headers });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(errBody?.error?.message || 'Não foi possível buscar no catálogo do Folbit.');
  }
  return (await res.json()) as FolbitCatalogSearchResult;
}

export async function getFolbitWorkDetail(workId: string): Promise<FolbitCatalogWorkDetail> {
  const base = bridgeBaseUrl();
  const headers = await authHeaders();
  if (!base || !headers) {
    throw new Error('Sessão indisponível para consultar o Folbit.');
  }

  const res = await fetch(`${base}/catalog/works/${encodeURIComponent(workId)}`, { headers });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(errBody?.error?.message || 'Não foi possível carregar as edições desta obra.');
  }
  return (await res.json()) as FolbitCatalogWorkDetail;
}
