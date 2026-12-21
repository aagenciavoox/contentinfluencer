import { supabase } from '../supabase.ts';
import { normalizarRedesPostIt } from '../../features/planejamento/lib/redesPostIt.ts';
import { readAvisoDias } from '../../features/projects/lib/evento.ts';
import {
  normalizeProjetoTipo,
  type AgendaItem,
  type PlanejamentoPostIt,
  type Projeto,
  type ProjetoEtapa,
  type ProjetoLivro,
} from '../databaseTypes.ts';
import {
  BlogMigracaoPendenteError,
  currentUserId,
  isMissingNamedColumn,
  POSTIT_OPTIONAL_COLUMNS,
  tabelaAusente,
  upsertEDepoisApagar,
  type Row,
} from './helpers.ts';


// ============================================================================
// PROJETOS
// ============================================================================

export async function saveProjeto(
  projeto: Omit<Projeto, 'etapas' | 'contentIds' | 'updatedAt' | 'deletedAt'>
): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) {
    throw new Error('projetos: authenticated session unavailable');
  }
  const tipo = normalizeProjetoTipo(projeto.tipo);
  let row: Record<string, unknown> = {
    id: projeto.id, user_id: uid, nome: projeto.nome, tipo,
    status: projeto.status, data_inicio: projeto.dataInicio, data_fim: projeto.dataFim,
    meta_conteudos: projeto.metaConteudos, biblioteca_item_id: projeto.bibliotecaItemId,
    brand: projeto.brand, brand_color: projeto.brandColor, color: projeto.color,
    drive_url: projeto.driveUrl, value: projeto.value, currency: projeto.currency, notes: projeto.notes,
    tipo_personalizado: tipo === 'outro' ? (projeto.tipoPersonalizado?.trim() || null) : null,
    aviso_dias: tipo === 'evento' ? readAvisoDias(projeto.avisoDias) : null,
  };
  const { error } = await supabase.from('projetos').upsert(row);
  if (!error) return;
  if (error.message && isMissingNamedColumn(error.message, 'aviso_dias') && 'aviso_dias' in row) {
    const { aviso_dias: _avisoDias, ...withoutAviso } = row;
    row = withoutAviso;
    const retry = await supabase.from('projetos').upsert(row);
    if (retry.error) throw new Error(`projetos: ${retry.error.message}`);
    return;
  }
  throw new Error(`projetos: ${error.message}`);
}

export async function saveProjetoEtapa(etapa: Omit<ProjetoEtapa, 'createdAt'>): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('projeto_etapas').upsert({
    id: etapa.id,
    projeto_id: etapa.projetoId,
    nome: etapa.nome,
    ordem: etapa.ordem,
    status: etapa.status,
    data_prazo: etapa.dataPrazo,
  });
  if (error) throw new Error(`projeto_etapas: ${error.message}`);
}

export async function saveProjetoEtapas(etapas: Omit<ProjetoEtapa, 'createdAt'>[]): Promise<void> {
  if (!supabase || etapas.length === 0) return;
  const rows = etapas.map(etapa => ({
    id: etapa.id,
    projeto_id: etapa.projetoId,
    nome: etapa.nome,
    ordem: etapa.ordem,
    status: etapa.status,
    data_prazo: etapa.dataPrazo,
  }));
  const { error } = await supabase.from('projeto_etapas').upsert(rows);
  if (error) throw new Error(`projeto_etapas bulk: ${error.message}`);
}

export async function deleteProjetoEtapa(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('projeto_etapas').delete().eq('id', id);
  if (error) throw new Error(`delete projeto_etapa: ${error.message}`);
}

export async function saveProjetoConteudos(projetoId: string, contentIds: string[]): Promise<void> {
  if (!supabase) return;
  const ids = [...new Set(contentIds.filter(Boolean))];
  const { error } = await upsertEDepoisApagar(
    'projeto_conteudos',
    'projeto_id',
    projetoId,
    ids.map(contentId => ({ projeto_id: projetoId, content_id: contentId })),
    'projeto_id,content_id',
    'content_id',
    ids,
  );
  if (error) throw new Error(`projeto_conteudos: ${error.message}`);
}

export async function deleteProjeto(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('projetos')
    .delete().eq('id', id);
  if (error) throw new Error(`delete projeto: ${error.message}`);
}


// ============================================================================
// AGENDA
// ============================================================================

export async function saveProjetoLivro(livro: ProjetoLivro, atualizarExistente = false): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) throw new Error('projeto_livros: authenticated session unavailable');
  const dataInicioUnificada = livro.dataInicioMeta !== undefined ? livro.dataInicioMeta : livro.dataInicio;
  const dataFimUnificada = livro.dataFimMeta !== undefined ? livro.dataFimMeta : livro.dataFim;
  const dadosLeitura = {
    ...(livro.totalPaginas !== undefined ? { total_paginas: livro.totalPaginas } : {}),
    ...(livro.metaPaginasDia !== undefined ? { meta_paginas_dia: livro.metaPaginasDia } : {}),
    ...(dataInicioUnificada !== undefined ? { data_inicio: dataInicioUnificada } : {}),
    ...(dataFimUnificada !== undefined ? { data_fim: dataFimUnificada } : {}),
  };
  const metaCols = {
    ...(dataInicioUnificada !== undefined ? { data_inicio_meta: dataInicioUnificada } : {}),
    ...(dataFimUnificada !== undefined ? { data_fim_meta: dataFimUnificada } : {}),
    ...(livro.progressoInicial !== undefined ? { progresso_inicial: livro.progressoInicial } : {}),
  };
  const tabela = supabase.from('projeto_livros');
  const baseRow = {
    ...dadosLeitura,
    id: livro.id,
    projeto_id: livro.projetoId,
    user_id: uid,
    nome: livro.nome.trim(),
    biblioteca_item_id: livro.bibliotecaItemId,
  };
  let { error } = atualizarExistente
    ? await tabela.update({ ...dadosLeitura, ...metaCols, biblioteca_item_id: livro.bibliotecaItemId })
      .eq('id', livro.id).eq('projeto_id', livro.projetoId).select('id').single()
    : await tabela.upsert({ ...baseRow, ...metaCols });
  if (
    error
    && (
      isMissingNamedColumn(error.message ?? '', 'data_fim_meta')
      || isMissingNamedColumn(error.message ?? '', 'data_inicio_meta')
      || isMissingNamedColumn(error.message ?? '', 'progresso_inicial')
    )
  ) {
    ({ error } = atualizarExistente
      ? await tabela.update({ ...dadosLeitura, biblioteca_item_id: livro.bibliotecaItemId })
        .eq('id', livro.id).eq('projeto_id', livro.projetoId).select('id').single()
      : await tabela.upsert(baseRow));
  }
  if (error) throw new Error(`projeto_livros: ${error.message}`);
}

export async function deleteProjetoLivro(projetoIdOrId: string, livroId?: string): Promise<void> {
  if (!supabase) return;
  const query = supabase.from('projeto_livros').delete();
  const { error } = livroId
    ? await query.eq('projeto_id', projetoIdOrId).eq('id', livroId)
    : await query.eq('id', projetoIdOrId);
  if (error) throw new Error(`projeto_livros: ${error.message}`);
}

export async function saveAgendaItem(item: Omit<AgendaItem, 'createdAt'>): Promise<void> {
  if (!supabase) return;
  const periodo = item.tipo === 'Período de leitura';
  const row = {
    id: item.id, user_id: item.userId, title: item.title, date: item.date,
    time: item.time || null, tipo: item.tipo, projeto_id: item.projetoId,
    notes: item.notes?.trim() || null,
    date_end: periodo ? (item.dateEnd || null) : null,
    projeto_livro_id: periodo ? (item.projetoLivroId || null) : null,
    ...(item.planoLeitura !== undefined ? {
      leitura_total_paginas: periodo ? item.planoLeitura?.totalPaginas ?? null : null,
      leitura_meta_paginas_dia: periodo ? item.planoLeitura?.metaPaginasDia ?? null : null,
      leitura_pagina_inicial: periodo ? item.planoLeitura?.paginaInicial ?? null : null,
    } : {}),
  };
  let payload: Record<string, unknown> = {
    ...row,
    biblioteca_item_id: periodo ? (item.bibliotecaItemId || null) : null,
    completed_at: item.completedAt ?? null,
  };
  let { error } = await supabase.from('agenda_items').upsert(payload);
  if (error && isMissingNamedColumn(error.message ?? '', 'completed_at')) {
    const { completed_at: _omit, ...withoutCompleted } = payload;
    payload = withoutCompleted;
    ({ error } = await supabase.from('agenda_items').upsert(payload));
  }
  if (error && isMissingNamedColumn(error.message ?? '', 'biblioteca_item_id')) {
    // Banco sem a migration 20261025160000: grava o evento sem o vínculo com a Biblioteca.
    const { biblioteca_item_id: _omit, ...withoutBib } = payload;
    ({ error } = await supabase.from('agenda_items').upsert(withoutBib));
  }
  if (error) throw new Error(`agenda_items: ${error.message}`);
}

export async function deleteAgendaItem(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('agenda_items').delete().eq('id', id);
  if (error) throw new Error(`delete agenda_item: ${error.message}`);
}

export async function savePlanejamentoPostIt(item: PlanejamentoPostIt): Promise<void> {
  if (!supabase) return;
  let row: Record<string, unknown> = {
    id: item.id,
    user_id: item.userId,
    texto: item.texto ?? '',
    date: item.date,
    content_id: item.contentId,
    serie_id: item.serieId ?? null,
    pilar_id: item.pilarId ?? null,
    objetivo: item.objetivo ?? null,
    redes: normalizarRedesPostIt(item.redes ?? []),
    pauta_definida: item.pautaDefinida ?? null,
    ...(item.ordem !== undefined ? {ordem: item.ordem} : {}),
    ...(item.fixado !== undefined ? {fixado: item.fixado === true} : {}),
    ...(item.origem !== undefined ? {origem: item.origem ?? 'manual'} : {}),
    updated_at: item.updatedAt || new Date().toISOString(),
  };

  for (let attempt = 0; attempt <= POSTIT_OPTIONAL_COLUMNS.length; attempt += 1) {
    const {error} = await supabase.from('planejamento_postits').upsert(row);
    if (!error) return;
    if (error.message?.includes('planejamento_postits_redes_check')) {
      if (Array.isArray(row.redes) && row.redes.includes('blog')) {
        throw new BlogMigracaoPendenteError();
      }
      if (Array.isArray(row.redes) && row.redes.includes('youtube-shorts')) {
        // Se a migração de youtube-shorts no check constraint ainda não foi aplicada, salva como 'youtube' para não falhar
        row.redes = (row.redes as string[]).map(r => r === 'youtube-shorts' ? 'youtube' : r);
        const retry = await supabase.from('planejamento_postits').upsert(row);
        if (!retry.error) return;
      }
    }
    const missing = POSTIT_OPTIONAL_COLUMNS.find(column =>
      column in row && !!error.message && isMissingNamedColumn(error.message, column),
    );
    if (!missing) throw new Error(`planejamento_postits: ${error.message}`);
    const {[missing]: _removed, ...rest} = row;
    row = rest;
  }

  throw new Error('planejamento_postits: schema compatibility retries exhausted');
}

export async function deletePlanejamentoPostIt(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('planejamento_postits').delete().eq('id', id);
  if (error) throw new Error(`delete planejamento_postit: ${error.message}`);
}


// ============================================================================
// CAMPANHA PÚBLICA (sem autenticação — via share_token)
// ============================================================================

export interface CampanhaPublicaEtapa {
  id: string;
  nome: string;
  ordem: number;
  status: 'pendente' | 'em_andamento' | 'concluída';
  data_prazo: string | null;
}

export interface CampanhaPublicaAgendaItem {
  id: string;
  title: string;
  date: string;
  time: string | null;
  tipo: string;
}

export interface CampanhaPublicaConteudo {
  id: string;
  title: string;
  status: string;
  publish_date: string | null;
  publish_time: string | null;
  posted_at: string | null;
  link: string | null;
}

export interface CampanhaPublicaMetric {
  id: string;
  content_id: string;
  platform_id: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  saves: number | null;
  shares: number | null;
  reposts: number | null;
  new_followers: number | null;
  accounts_reached: number | null;
  watch_time: number | null;
  retention_rate: number | null;
  completion_rate: number | null;
  registered_at: string;
}

export interface CampanhaPublicaPlatform {
  id: string;
  nome: string;
}

export interface CampanhaPublicaData {
  projeto: {
    id: string;
    nome: string;
    tipo: string;
    status: string;
    brand: string | null;
    brand_color: string | null;
    color: string | null;
    drive_url: string | null;
    data_inicio: string | null;
    data_fim: string | null;
    meta_conteudos: number | null;
    notes: string | null;
    created_at: string;
  };
  etapas: CampanhaPublicaEtapa[];
  agenda_items: CampanhaPublicaAgendaItem[];
  conteudos: CampanhaPublicaConteudo[];
  metrics: CampanhaPublicaMetric[];
  platforms: CampanhaPublicaPlatform[];
}

export async function fetchCampanhaPublica(token: string): Promise<CampanhaPublicaData | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_campanha_publica', { p_token: token });
  if (error || !data) return null;
  return data as CampanhaPublicaData;
}

export async function deleteContentMetric(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('content_metrics').delete().eq('id', id);
  if (error) throw new Error(`delete content_metric: ${error.message}`);
}
