import { dataCache } from '../dataCache.ts';
import { livroIdsEfetivos } from '../livroIds.ts';
import { supabase } from '../supabase.ts';
import { generateUUID } from '../../utils/uuid.ts';
import { lerAvaliacaoCriterios } from '../../features/library/lib/avaliacaoCriterios.ts';
import {
  unidadeProgressoDoItem,
  type Anotacao,
  type BibliotecaItem,
  type BookProgress,
  type BibliotecaItemMeta,
  type BibliotecaProgressoEvento,
  type Cenario,
  type Look,
} from '../databaseTypes.ts';
import { currentUserId, isMissingLivroIdsColumn, isMissingNamedColumn, type Row } from './helpers.ts';

function mapProgressoEvento(r: Row): BibliotecaProgressoEvento {
  return {
    id: r.id,
    itemId: r.item_id,
    occurredAt: r.occurred_at,
    delta: Number(r.delta) || 0,
    valorAtual: Number(r.valor_atual) || 0,
    unidade: r.unidade,
  };
}

function colunaTextoFicha(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function fichaParaColunas(ficha: BibliotecaItemMeta) {
  return {
    editora: colunaTextoFicha(ficha.editora),
    ano_publicacao: colunaTextoFicha(ficha.anoPublicacao),
    isbn: colunaTextoFicha(ficha.isbn),
    idioma: colunaTextoFicha(ficha.idioma),
    traducao: colunaTextoFicha(ficha.traducao),
    serie_colecao: colunaTextoFicha(ficha.serieColecao),
    colecao_status: ficha.colecaoStatus === 'sim' || ficha.colecaoStatus === 'nao' ? ficha.colecaoStatus : null,
    colecao_nome: colunaTextoFicha(ficha.colecaoNome),
    genero_autor: colunaTextoFicha(ficha.generoAutor),
    pais_autor: colunaTextoFicha(ficha.paisAutor),
    raca_autor: colunaTextoFicha(ficha.racaAutor),
    duracao: colunaTextoFicha(ficha.duracao),
    episodios: colunaTextoFicha(ficha.episodios),
    duracao_por_episodio: colunaTextoFicha(ficha.duracaoPorEpisodio),
    roteirista: colunaTextoFicha(ficha.roteirista),
    distribuidora: colunaTextoFicha(ficha.distribuidora),
    plataforma: colunaTextoFicha(ficha.plataforma),
    data_lancamento: colunaTextoFicha(ficha.dataLancamento),
    pais_origem: colunaTextoFicha(ficha.paisOrigem),
    faz_parte_de_serie: ficha.fazParteDeSerie === 'sim' || ficha.fazParteDeSerie === 'nao' ? ficha.fazParteDeSerie : null,
    nome_da_serie: colunaTextoFicha(ficha.nomeDaSerie),
    tags_personalizadas: (ficha.tagsPersonalizadas ?? []).map(tag => tag.trim()).filter(Boolean),
    quem_indicou: colunaTextoFicha(ficha.quemIndicou),
    motivo_escolha: colunaTextoFicha(ficha.motivoEscolha),
    capitulos_cobertos: (ficha.capitulosCobertos ?? []).map(capitulo => capitulo.trim()).filter(Boolean),
    // Só vai quando o item tem avaliação por critério: os outros itens não tocam a coluna.
    ...(ficha.avaliacaoCriterios !== undefined
      ? { avaliacao_criterios: lerAvaliacaoCriterios(ficha.avaliacaoCriterios) ?? null }
      : {}),
  };
}


// ============================================================================
// CENÁRIOS
// ============================================================================

export async function saveCenario(cenario: Omit<Cenario, 'createdAt'>): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('cenarios').upsert({
    id: cenario.id, user_id: cenario.userId, nome: cenario.nome,
    descricao: cenario.descricao, tempo_setup_minutos: cenario.tempoSetupMinutos, ativo: cenario.ativo,
  });
  if (error) throw new Error(`cenarios: ${error.message}`);
}

export async function deleteCenario(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('cenarios').delete().eq('id', id);
  if (error) throw new Error(`delete cenario: ${error.message}`);
}

// ============================================================================
// LOOKS
// ============================================================================

export async function saveLook(look: Omit<Look, 'createdAt'>): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('looks').upsert({
    id: look.id, user_id: look.userId, numero: look.numero,
    descricao: look.descricao, cenario_id: look.cenarioId, ativo: look.ativo,
  });
  if (error) throw new Error(`looks: ${error.message}`);
}

export async function deleteLook(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('looks').delete().eq('id', id);
  if (error) throw new Error(`delete look: ${error.message}`);
}

// ============================================================================
// BIBLIOTECA
// ============================================================================

/**
 * Anexa o histórico de progresso aos itens. Se a tabela ainda não existir (migração
 * não aplicada) ou a leitura falhar, os itens seguem sem histórico.
 */
export async function anexarProgressoEventos(uid: string, items: BibliotecaItem[]): Promise<BibliotecaItem[]> {
  if (!supabase || items.length === 0) return items;
  try {
    const { data, error } = await supabase.from('biblioteca_progresso_eventos')
      .select('id, item_id, occurred_at, delta, valor_atual, unidade')
      .eq('user_id', uid)
      .order('occurred_at', { ascending: true });
    if (error || !data) return items;
    const porItem = new Map<string, BibliotecaProgressoEvento[]>();
    (data as Row[]).map(mapProgressoEvento).forEach(evento => {
      const lista = porItem.get(evento.itemId) ?? [];
      lista.push(evento);
      porItem.set(evento.itemId, lista);
    });
    return items.map(item => ({ ...item, progressoEventos: porItem.get(item.id) ?? [] }));
  } catch {
    return items;
  }
}

/**
 * Registra a mudança de progresso. Nunca derruba o salvamento do item:
 * sem a tabela (migração pendente) ou sem permissão, só não registra.
 */
async function registrarProgressoEvento(
  item: Pick<BibliotecaItem, 'id' | 'userId' | 'tipo' | 'unidadeProgresso' | 'paginasLidas' | 'totalPaginas' | 'percentualLido'>,
  anteriorPaginas: number | null,
  anteriorPercentual: number | null,
): Promise<void> {
  if (!supabase) return;
  const usarPercentual = !(item.totalPaginas && item.totalPaginas > 0) && item.percentualLido != null;
  const atual = usarPercentual ? (item.percentualLido ?? 0) : (item.paginasLidas ?? 0);
  const anterior = usarPercentual ? (anteriorPercentual ?? 0) : (anteriorPaginas ?? 0);
  const delta = atual - anterior;
  if (delta === 0) return;
  try {
    await supabase.from('biblioteca_progresso_eventos').insert({
      user_id: item.userId, item_id: item.id, delta, valor_atual: atual,
      unidade: usarPercentual ? 'percentual' : unidadeProgressoDoItem(item),
    });
  } catch {
    // Histórico é opcional.
  }
}

/** A atualização rápida nunca regrava a ficha, as metas ou os gêneros. */
export async function saveBookProgress(userId: string, item: BookProgress & { id: string }): Promise<void> {
  if (!supabase) throw new Error('Biblioteca indisponível.');
  const { data: before, error: readError } = await supabase.from('biblioteca_items')
    .select('paginas_lidas, percentual_lido, unidade_progresso')
    .eq('user_id', userId).eq('id', item.id).eq('tipo', 'livro').is('deleted_at', null).single();
  if (readError || !before) throw new Error(readError?.message ?? 'Livro indisponível.');

  const { data, error } = await supabase.from('biblioteca_items').update({
    paginas_lidas: item.paginasLidas,
    total_paginas: item.totalPaginas,
    percentual_lido: item.percentualLido,
  }).eq('user_id', userId).eq('id', item.id).eq('tipo', 'livro').is('deleted_at', null)
    .select('id').single();
  if (error || data?.id !== item.id) throw new Error(error?.message ?? 'Progresso não confirmado.');

  await registrarProgressoEvento(
    { ...item, userId, tipo: 'livro', unidadeProgresso: before.unidade_progresso },
    before.paginas_lidas, before.percentual_lido,
  );
}

export async function saveBibliotecaItem(
  item: Omit<BibliotecaItem, 'anotacoes' | 'generoIds' | 'createdAt' | 'updatedAt' | 'deletedAt'>
): Promise<void> {
  if (!supabase) return;
  let progressoAnterior: number | null | undefined;
  let percentualAnterior: number | null | undefined;
  try {
    const { data: atual } = await supabase.from('biblioteca_items')
      .select('paginas_lidas, percentual_lido').eq('id', item.id).maybeSingle();
    if (atual) {
      progressoAnterior = (atual as Row).paginas_lidas ?? null;
      percentualAnterior = (atual as Row).percentual_lido ?? null;
    } else {
      const { data: fallback } = await supabase.from('biblioteca_items')
        .select('paginas_lidas').eq('id', item.id).maybeSingle();
      progressoAnterior = fallback ? (fallback as Row).paginas_lidas ?? null : undefined;
    }
  } catch {
    progressoAnterior = undefined;
  }
  const baseRow = {
    id: item.id, user_id: item.userId, tipo: item.tipo, titulo: item.titulo,
    autor_diretor: item.autorDiretor, capa_url: item.capaUrl, status: item.status,
    data_inicio: item.dataInicio, data_fim: item.dataFim, avaliacao: item.avaliacao,
    notas_gerais: item.notasGerais, potencial_conteudo: item.potencialConteudo,
    total_paginas: item.totalPaginas, paginas_lidas: item.paginasLidas,
    ...(item.ficha ? fichaParaColunas(item.ficha) : {}),
  };
  const metaCols = {
    percentual_lido: item.percentualLido ?? null,
    meta_data_inicio: item.metaDataInicio ?? null,
    meta_data_fim: item.metaDataFim ?? null,
    meta_progresso_inicial: item.metaProgressoInicial ?? null,
  };
  const folbitCols = {
    ...(item.ficha?.volumeSerie !== undefined ? { volume_serie: colunaTextoFicha(item.ficha.volumeSerie) } : {}),
    ...(item.formatoLeitura !== undefined ? { formato_leitura_padrao: item.formatoLeitura } : {}),
    ...(item.capaCustomizadaUsuario !== undefined ? { capa_customizada_usuario: Boolean(item.capaCustomizadaUsuario) } : {}),
    ...(item.classificacoesBibliograficas !== undefined
      ? { classificacoes_bibliograficas: item.classificacoesBibliograficas }
      : {}),
  };
  let { error } = await supabase.from('biblioteca_items').upsert({ ...baseRow, ...metaCols, ...folbitCols });
  if (
    error
    && (
      isMissingNamedColumn(error.message ?? '', 'volume_serie')
      || isMissingNamedColumn(error.message ?? '', 'formato_leitura_padrao')
      || isMissingNamedColumn(error.message ?? '', 'capa_customizada_usuario')
      || isMissingNamedColumn(error.message ?? '', 'classificacoes_bibliograficas')
    )
  ) {
    ({ error } = await supabase.from('biblioteca_items').upsert({ ...baseRow, ...metaCols }));
  }
  if (
    error
    && (
      isMissingNamedColumn(error.message ?? '', 'percentual_lido')
      || isMissingNamedColumn(error.message ?? '', 'meta_data_fim')
      || isMissingNamedColumn(error.message ?? '', 'meta_data_inicio')
      || isMissingNamedColumn(error.message ?? '', 'meta_progresso_inicial')
    )
  ) {
    ({ error } = await supabase.from('biblioteca_items').upsert(baseRow));
  }
  if (error) throw new Error(`biblioteca_items: ${error.message}`);
  if (item.folbitVinculo) {
    try {
      await supabase.from('biblioteca_vinculos_externos').insert({
        user_id: item.userId,
        item_id: item.id,
        provider: 'folbit',
        external_work_id: item.folbitVinculo.externalWorkId,
        external_edition_id: item.folbitVinculo.externalEditionId,
        match_method: item.folbitVinculo.matchMethod,
        edition_format: item.folbitVinculo.editionFormat,
        authors_structured: item.folbitVinculo.authorsStructured,
        cover_asset: item.folbitVinculo.coverAsset,
        classifications: item.folbitVinculo.classifications,
        bibliographic_snapshot: item.folbitVinculo.bibliographicSnapshot ?? null,
        external_etag: item.folbitVinculo.externalEtag ?? null,
        external_updated_at: item.folbitVinculo.externalUpdatedAt ?? null,
        last_synced_at: new Date().toISOString(),
      });
    } catch {
      // Tabela opcional enquanto as migrations não foram aplicadas no banco.
    }
  }
  // Item novo (sem linha antes) com progresso também registra, a partir de zero.
  if (progressoAnterior !== undefined || (item.paginasLidas ?? 0) > 0 || (item.percentualLido ?? 0) > 0) {
    await registrarProgressoEvento(item, progressoAnterior ?? null, percentualAnterior ?? null);
  }
}

export async function saveItemGeneros(itemId: string, generoIds: string[]): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;

  await supabase.from('item_generos').delete().eq('item_id', itemId);
  const normalizeGenero = (nome: string) => nome.trim().replace(/\s+/g, ' ');
  const uniqueByLower = new Map<string, string>();
  for (const rawName of generoIds) {
    const normalized = normalizeGenero(rawName);
    if (!normalized) continue;
    const key = normalized.toLocaleLowerCase('pt-BR');
    if (!uniqueByLower.has(key)) {
      uniqueByLower.set(key, normalized);
    }
  }
  const uniqueNames = Array.from(uniqueByLower.values());
  if (uniqueNames.length === 0) return;

  const { data: existingGeneros, error: fetchError } = await supabase
    .from('biblioteca_generos')
    .select('id, nome')
    .eq('user_id', uid);
  if (fetchError) throw new Error(`biblioteca_generos fetch: ${fetchError.message}`);

  const existingByLower = new Map<string, string>();
  for (const genero of (existingGeneros || []) as Row[]) {
    const key = normalizeGenero(String(genero.nome ?? '')).toLocaleLowerCase('pt-BR');
    if (key && !existingByLower.has(key)) {
      existingByLower.set(key, String(genero.id));
    }
  }
  const missingNames = uniqueNames.filter(nome => !existingByLower.has(nome.toLocaleLowerCase('pt-BR')));

  if (missingNames.length > 0) {
    const { data: insertedGeneros, error: insertGeneroError } = await supabase
      .from('biblioteca_generos')
      .insert(
        missingNames.map(nome => ({
          id: generateUUID(),
          user_id: uid,
          nome,
          tipo: null,
        })),
      )
      .select('id, nome');
    if (insertGeneroError) throw new Error(`biblioteca_generos insert: ${insertGeneroError.message}`);
    (insertedGeneros || []).forEach((genero: Row) => {
      const key = normalizeGenero(String(genero.nome ?? '')).toLocaleLowerCase('pt-BR');
      if (key && !existingByLower.has(key)) {
        existingByLower.set(key, String(genero.id));
      }
    });
  }

  const generoIdSet = Array.from(
    new Set(
      uniqueNames
        .map(nome => existingByLower.get(nome.toLocaleLowerCase('pt-BR')))
        .filter((generoId): generoId is string => !!generoId),
    ),
  );
  if (generoIdSet.length === 0) return;

  const { error } = await supabase.from('item_generos').insert(
    generoIdSet.map(generoId => ({ item_id: itemId, genero_id: generoId }))
  );
  if (error) throw new Error(`item_generos: ${error.message}`);
}

async function detachLivroFromContents(livroId: string): Promise<void> {
  if (!supabase) return;

  const listed = await supabase
    .from('contents')
    .select('id, biblioteca_item_id, livro_ids')
    .contains('livro_ids', [livroId]);

  let includeLivroIds = true;
  let rows: Row[] = [];

  if (listed.error && isMissingLivroIdsColumn(listed.error)) {
    includeLivroIds = false;
    const primaryOnly = await supabase
      .from('contents')
      .select('id, biblioteca_item_id')
      .eq('biblioteca_item_id', livroId);
    if (primaryOnly.error) throw new Error(`detach livro: ${primaryOnly.error.message}`);
    rows = primaryOnly.data || [];
  } else if (listed.error) {
    throw new Error(`detach livro: ${listed.error.message}`);
  } else {
    const primary = await supabase
      .from('contents')
      .select('id, biblioteca_item_id, livro_ids')
      .eq('biblioteca_item_id', livroId);
    if (primary.error) throw new Error(`detach livro: ${primary.error.message}`);
    const byId = new Map<string, Row>();
    for (const row of [...(listed.data || []), ...(primary.data || [])]) {
      byId.set(String(row.id), row);
    }
    rows = [...byId.values()];
  }

  for (const row of rows) {
    const atuais = includeLivroIds
      ? livroIdsEfetivos({
        livroIds: Array.isArray(row.livro_ids)
          ? row.livro_ids.filter((item: unknown): item is string => typeof item === 'string')
          : undefined,
        bibliotecaItemId: typeof row.biblioteca_item_id === 'string' ? row.biblioteca_item_id : null,
      })
      : [];
    const livroIds = atuais.filter(item => item !== livroId);
    const bibliotecaItemId = livroIds[0] ?? null;
    const payload: Record<string, unknown> = includeLivroIds
      ? { livro_ids: livroIds, biblioteca_item_id: bibliotecaItemId }
      : { biblioteca_item_id: null };

    const { error } = await supabase.from('contents').update(payload).eq('id', row.id);
    if (!error) continue;
    if (includeLivroIds && isMissingLivroIdsColumn(error)) {
      const fallback = await supabase
        .from('contents')
        .update({ biblioteca_item_id: row.biblioteca_item_id === livroId ? null : row.biblioteca_item_id })
        .eq('id', row.id);
      if (fallback.error) throw new Error(`detach livro: ${fallback.error.message}`);
      continue;
    }
    throw new Error(`detach livro: ${error.message}`);
  }
}

export async function deleteBibliotecaItem(id: string): Promise<void> {
  if (!supabase) return;

  const { data: existing } = await supabase
    .from('biblioteca_items')
    .select('user_id, capa_url')
    .eq('id', id)
    .maybeSingle();

  await detachLivroFromContents(id);

  const { error } = await supabase.from('biblioteca_items')
    .delete().eq('id', id);
  if (error) throw new Error(`delete biblioteca_item: ${error.message}`);

  if (existing?.user_id) {
    dataCache.invalidateValue(`stats:biblioteca-content-counts:${existing.user_id}`);
  }

  if (existing?.user_id) {
    const { deleteLibraryItemCovers } = await import('../../features/library/lib/libraryCoverStorage.ts');
    void deleteLibraryItemCovers({
      userId: existing.user_id,
      itemId: id,
      capaUrl: existing.capa_url,
    });
  }
}

export async function saveAnotacao(anotacao: Omit<Anotacao, 'createdAt' | 'deletedAt'>): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('anotacoes').upsert({
    id: anotacao.id, user_id: anotacao.userId, item_id: anotacao.itemId,
    texto: anotacao.texto, tipo: anotacao.tipo, capitulo_ref: anotacao.capituloRef,
    content_potential: anotacao.contentPotential,
    destilada: anotacao.destilada ?? false,
  });
  if (error) throw new Error(`anotacoes: ${error.message}`);
}

export async function deleteAnotacao(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('anotacoes')
    .delete().eq('id', id);
  if (error) throw new Error(`delete anotacao: ${error.message}`);
}

export async function linkAnotacaoConteudo(anotacaoId: string, contentId: string): Promise<void> {
  if (!supabase || !anotacaoId || !contentId) return;
  const uid = await currentUserId();
  if (!uid) return;
  const { error } = await supabase
    .from('anotacao_conteudos')
    .upsert(
      { anotacao_id: anotacaoId, content_id: contentId, user_id: uid },
      { onConflict: 'anotacao_id,content_id', ignoreDuplicates: true },
    );
  if (error) {
    const msg = error.message?.toLowerCase() ?? '';
    if (msg.includes('anotacao_conteudos') && (msg.includes('does not exist') || msg.includes('schema cache'))) {
      return;
    }
    throw new Error(`anotacao_conteudos: ${error.message}`);
  }
}

export async function getAnotacoesDoConteudo(contentId: string): Promise<string[]> {
  if (!supabase || !contentId) return [];
  const { data, error } = await supabase
    .from('anotacao_conteudos')
    .select('anotacao_id')
    .eq('content_id', contentId);
  if (error) return [];
  return (data ?? [])
    .map((row: Row) => (typeof row.anotacao_id === 'string' ? row.anotacao_id : ''))
    .filter(Boolean);
}
