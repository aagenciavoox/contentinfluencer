import type {SupabaseClient} from '@supabase/supabase-js';

// Avisa o app aberto (abas e aparelhos) que o MCP gravou em tabelas, pelo mesmo canal de Broadcast
// que o app ouve (src/context/realtimeSync.ts: syncChannelName e SYNC_EVENT). O aviso não passa pelo banco.
export const SYNC_EVENT = 'tabelas-mudaram';

export function syncChannelName(userId: string): string {
  return `content-os-sync:${userId}`;
}

const REST_PATH = '/rest/v1/';
const WRITE_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

const RPC_TABLES: Record<string, readonly string[]> = {
  mover_episodios: ['contents', 'temporadas'],
  mesclar_series: ['series', 'contents', 'temporadas', 'planejamento_postits', 'editorial_operacoes_log'],
  mesclar_temas: ['temas', 'content_temas', 'editorial_operacoes_log'],
  converter_tipo_serie: ['series', 'contents', 'temporadas', 'editorial_operacoes_log'],
};

/** Tabelas afetadas por uma gravação REST ou RPC. Leituras ficam de fora. */
export function writtenTables(url: string, method: string): string[] {
  if (!WRITE_METHODS.has(method.toUpperCase())) return [];
  const start = url.indexOf(REST_PATH);
  if (start < 0) return [];
  const rest = url.slice(start + REST_PATH.length).split(/[?#]/)[0] ?? '';
  const parts = rest.split('/').filter(Boolean);
  const first = parts[0];
  if (!first) return [];
  if (first === 'rpc') {
    const rpcName = parts[1];
    return rpcName && RPC_TABLES[rpcName] ? [...RPC_TABLES[rpcName]] : [];
  }
  return [first];
}

/** Tabela de uma gravação REST (insert, upsert, update, delete). Leituras e RPC ficam de fora. */
export function writtenTable(url: string, method: string): string | null {
  const tables = writtenTables(url, method);
  if (tables.length !== 1) return null;
  const start = url.indexOf(REST_PATH);
  if (start >= 0 && url.slice(start + REST_PATH.length).startsWith('rpc/')) return null;
  return tables[0] ?? null;
}

const pendentes = new Set<string>();

/** Permite que tools marquem tabelas alteradas explicitamente (ex.: após RPCs). */
export function marcarTabelasAlteradas(tables: readonly string[]): void {
  for (const table of tables) {
    if (table) pendentes.add(table);
  }
}

/** fetch do cliente Supabase do MCP: anota as tabelas das gravações que deram certo. */
export const fetchQueAnotaGravacoes: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
  if (response.ok) {
    for (const table of writtenTables(url, method)) pendentes.add(table);
  }
  return response;
};

type ClienteDeAviso = Pick<SupabaseClient, 'channel' | 'removeChannel'>;

/** Manda um aviso com as tabelas gravadas desde o último. Falha no aviso não derruba a ferramenta. */
export async function avisarGravacoes(client: ClienteDeAviso, userId: string): Promise<void> {
  if (pendentes.size === 0) return;
  const tables = [...pendentes];
  pendentes.clear();
  const channel = client.channel(syncChannelName(userId));
  try {
    await channel.httpSend(SYNC_EVENT, {tables});
  } catch (error) {
    console.error(`Aviso ao app não saiu: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await client.removeChannel(channel).catch(() => undefined);
  }
}
