import { getCachedUserId, supabase } from '../supabase.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export async function currentUserId(): Promise<string | null> {
  if (!supabase) return null;
  const cached = getCachedUserId();
  if (cached) return cached;
  // Sem evento de auth ainda: getSession le o storage local, sem ida ao servidor.
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

export function isMissingNamedColumn(message: string, column: string) {
  const quoted = "'" + column + "'";
  return (
    message.includes(quoted + " column") ||
    (message.includes(quoted) && message.includes("schema cache")) ||
    (message.includes(column) && message.includes("does not exist"))
  );
}

export const POSTIT_OPTIONAL_COLUMNS = ['serie_id', 'pilar_id', 'objetivo', 'redes', 'pauta_definida', 'ordem', 'fixado', 'origem'] as const;

/** Migração que cria o modo de escrita Carrossel e a rede Blog/site. */
export const MIGRACAO_CARROSSEL_BLOG = '20261017120000_rede_blog_site_carrossel';

export class BlogMigracaoPendenteError extends Error {
  constructor() {
    super(`Para usar Blog/site como plataforma, aplique a migração ${MIGRACAO_CARROSSEL_BLOG}.`);
    this.name = 'BlogMigracaoPendenteError';
  }
}

export function isMissingLivroIdsColumn(error: { message?: string } | null | undefined) {
  return !!error?.message && isMissingNamedColumn(error.message, 'livro_ids');
}

/** Tabela (ou coluna) de uma migração ainda não aplicada. */
export function tabelaAusente(error: { code?: string; message?: string }): boolean {
  return error.code === '42P01' || error.code === 'PGRST205' || /does not exist|schema cache/i.test(error.message ?? '');
}

/**
 * Grava a lista nova antes de apagar o que saiu. Se a gravação falha, a lista anterior fica.
 */
export async function upsertEDepoisApagar(
  tabela: string,
  parentColumn: string,
  parentId: string,
  rows: Record<string, unknown>[],
  onConflict: string,
  keepColumn: string,
  keepValues: readonly string[],
): Promise<{ error: { message: string } | null }> {
  if (!supabase) return { error: null };
  if (rows.length > 0) {
    const gravou = await supabase.from(tabela).upsert(rows, { onConflict });
    if (gravou.error) return { error: gravou.error };
  }
  let apagar = supabase.from(tabela).delete().eq(parentColumn, parentId);
  if (keepValues.length > 0) apagar = apagar.not(keepColumn, 'in', `(${keepValues.join(',')})`);
  const saiu = await apagar;
  return { error: saiu.error };
}

/**
 * Mapeia ids ou nomes de contas para o uuid da conta.
 * Se houver duas contas com o mesmo nome, só um uuid resolve; nome ambíguo fica fora
 * em vez de escolher uma delas em silêncio.
 */
export async function resolvePlatformIds(platformRefs: string[]): Promise<Map<string, string>> {
  const resolved = new Map<string, string>();
  const refs = [...new Set(platformRefs.filter(Boolean))];
  if (!supabase || refs.length === 0) return resolved;

  // A tabela é pequena; ler tudo evita comparar texto com coluna uuid.
  const uid = await currentUserId();
  const query = supabase.from('platforms').select('id, nome');
  const scopedQuery = uid ? query.or(`user_id.is.null,user_id.eq.${uid}`) : query.is('user_id', null);
  const { data, error } = await scopedQuery;
  if (error) throw new Error(`platforms resolve: ${error.message}`);

  const contas = (data || []).map((row: Row) => ({ id: String(row.id), nome: String(row.nome ?? '') }));
  const ids = new Set(contas.map(conta => conta.id));
  for (const ref of refs) {
    if (ids.has(ref)) {
      resolved.set(ref, ref);
      continue;
    }
    const mesmoNome = contas.filter(conta => conta.nome === ref);
    if (mesmoNome.length === 1) resolved.set(ref, mesmoNome[0].id);
  }
  return resolved;
}
