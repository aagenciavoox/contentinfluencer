import { supabase } from '../supabase.ts';
import { currentUserId, type Row } from './helpers.ts';
import type { OticaEditorial, OticaHerancaSerie, OticaOrigemConteudo } from '../../features/editorial/lib/oticas.ts';
import type { FocoEditorial, StatusFoco } from '../../features/editorial/lib/focosEditoriais.ts';
import type { CompromissoEditorial, RegrasDiasSemana } from '../../features/editorial/lib/compromissosFixos.ts';
import type { RegraDistribuicaoCiclo } from '../../features/editorial/lib/distribuicaoCiclo.ts';
import type {
  CategoriaTema,
  RegraContinuidadeTematica,
  RelacaoTema,
  RelevanciaAssunto,
  TipoRelacaoTema,
} from '../../features/editorial/lib/diversidadeTematica.ts';

function isMissingTableOrColumn(error: { message?: string } | null | undefined): boolean {
  const msg = error?.message?.toLowerCase() ?? '';
  return msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('could not find');
}

// ============================================================================
// ÓTICAS EDITORIAIS
// ============================================================================

export async function listOticas(incluirArquivadas = true): Promise<OticaEditorial[]> {
  if (!supabase) return [];
  const uid = await currentUserId();
  if (!uid) return [];
  let q = supabase.from('oticas').select('*').eq('user_id', uid).order('ordem').order('nome');
  if (!incluirArquivadas) q = q.eq('ativo', true);
  const { data, error } = await q;
  if (error) {
    if (isMissingTableOrColumn(error)) return [];
    throw new Error(`oticas: ${error.message}`);
  }
  return ((data ?? []) as Row[]).map(r => ({
    id: String(r.id),
    userId: String(r.user_id),
    nome: String(r.nome ?? ''),
    descricao: typeof r.descricao === 'string' ? r.descricao : null,
    cor: typeof r.cor === 'string' ? r.cor : null,
    ativo: r.ativo !== false,
    arquivadaEm: typeof r.arquivada_em === 'string' ? r.arquivada_em : null,
    ordem: typeof r.ordem === 'number' ? r.ordem : 0,
    createdAt: typeof r.created_at === 'string' ? r.created_at : undefined,
    updatedAt: typeof r.updated_at === 'string' ? r.updated_at : undefined,
  }));
}

export async function saveOtica(otica: Omit<OticaEditorial, 'userId' | 'createdAt' | 'updatedAt'>): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;
  const { error } = await supabase.from('oticas').upsert({
    id: otica.id,
    user_id: uid,
    nome: otica.nome.trim(),
    descricao: otica.descricao?.trim() || null,
    cor: otica.cor?.trim() || null,
    ativo: otica.ativo,
    arquivada_em: otica.ativo ? null : (otica.arquivadaEm ?? new Date().toISOString()),
    ordem: otica.ordem ?? 0,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`oticas: ${error.message}`);
}

export async function listSerieOticas(serieId: string): Promise<string[]> {
  if (!supabase || !serieId) return [];
  const { data, error } = await supabase.from('serie_oticas').select('otica_id').eq('serie_id', serieId);
  if (error) return [];
  return ((data ?? []) as Row[]).map(r => String(r.otica_id)).filter(Boolean);
}

export async function saveSerieOticas(
  serieId: string,
  oticaIds: readonly string[],
  heranca?: OticaHerancaSerie,
): Promise<void> {
  if (!supabase || !serieId) return;
  await supabase.from('serie_oticas').delete().eq('serie_id', serieId);
  const unique = [...new Set(oticaIds.filter(Boolean))];
  if (unique.length > 0) {
    const { error } = await supabase
      .from('serie_oticas')
      .upsert(unique.map(otica_id => ({ serie_id: serieId, otica_id })), { onConflict: 'serie_id,otica_id' });
    if (error) throw new Error(`serie_oticas: ${error.message}`);
  }
  if (heranca) {
    await supabase.from('series').update({ oticas_heranca: heranca, updated_at: new Date().toISOString() }).eq('id', serieId);
  }
}

export async function listContentOticas(contentId: string): Promise<string[]> {
  if (!supabase || !contentId) return [];
  const { data, error } = await supabase.from('content_oticas').select('otica_id').eq('content_id', contentId);
  if (error) return [];
  return ((data ?? []) as Row[]).map(r => String(r.otica_id)).filter(Boolean);
}

export async function saveContentOticas(
  contentId: string,
  oticaIds: readonly string[],
  origem: OticaOrigemConteudo,
): Promise<void> {
  if (!supabase || !contentId) return;
  await supabase.from('content_oticas').delete().eq('content_id', contentId);
  const unique = [...new Set(oticaIds.filter(Boolean))];
  if (origem === 'escolhida' && unique.length > 0) {
    const { error } = await supabase
      .from('content_oticas')
      .upsert(unique.map(otica_id => ({ content_id: contentId, otica_id })), { onConflict: 'content_id,otica_id' });
    if (error) throw new Error(`content_oticas: ${error.message}`);
  }
  await supabase.from('contents').update({ oticas_origem: origem, updated_at: new Date().toISOString() }).eq('id', contentId);
}

// ============================================================================
// FOCOS EDITORIAIS TEMPORÁRIOS
// ============================================================================

export async function listFocosEditoriais(): Promise<FocoEditorial[]> {
  if (!supabase) return [];
  const uid = await currentUserId();
  if (!uid) return [];
  const { data, error } = await supabase
    .from('focos_editoriais')
    .select('*')
    .eq('user_id', uid)
    .order('inicio', { ascending: false });
  if (error) {
    if (isMissingTableOrColumn(error)) return [];
    throw new Error(`focos_editoriais: ${error.message}`);
  }
  return ((data ?? []) as Row[]).map(r => ({
    id: String(r.id),
    nome: String(r.nome ?? ''),
    alvoTipo: r.alvo_tipo as FocoEditorial['alvoTipo'],
    alvoId: typeof r.alvo_id === 'string' ? r.alvo_id : null,
    alvoNome: typeof r.alvo_nome === 'string' ? r.alvo_nome : null,
    inicio: String(r.inicio).slice(0, 10),
    fim: String(r.fim).slice(0, 10),
    status: (r.status ?? 'ativo') as StatusFoco,
    encerradoEm: typeof r.encerrado_em === 'string' ? r.encerrado_em : null,
    platformIds: Array.isArray(r.platform_ids) ? (r.platform_ids as string[]) : [],
    formatos: Array.isArray(r.formatos) ? (r.formatos as string[]) : [],
    frequenciaMinimo: typeof r.frequencia_minimo === 'number' ? r.frequencia_minimo : null,
    frequenciaDesejada: typeof r.frequencia_desejada === 'number' ? r.frequencia_desejada : null,
    frequenciaMaximo: typeof r.frequencia_maximo === 'number' ? r.frequencia_maximo : null,
    frequenciaUnidade: (typeof r.frequencia_unidade === 'string' ? r.frequencia_unidade : null) as FocoEditorial['frequenciaUnidade'],
    ocupaVagaSeriePai: r.ocupa_vaga_serie_pai !== false,
    acaoExcedente: (typeof r.acao_excedente === 'string' ? r.acao_excedente : 'sinalizar') as FocoEditorial['acaoExcedente'],
    prioridade: (typeof r.prioridade === 'string' ? r.prioridade : 'media') as FocoEditorial['prioridade'],
    flexibilizarConcentracao: (r.flexibilizar_concentracao && typeof r.flexibilizar_concentracao === 'object'
      ? r.flexibilizar_concentracao : null) as FocoEditorial['flexibilizarConcentracao'],
    observacoes: typeof r.observacoes === 'string' ? r.observacoes : null,
  }));
}

export async function saveFocoEditorial(foco: FocoEditorial): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;
  const { error } = await supabase.from('focos_editoriais').upsert({
    id: foco.id,
    user_id: uid,
    nome: foco.nome.trim(),
    alvo_tipo: foco.alvoTipo,
    alvo_id: foco.alvoId ?? null,
    alvo_nome: foco.alvoNome ?? null,
    inicio: foco.inicio,
    fim: foco.fim,
    status: foco.status,
    encerrado_em: foco.status === 'encerrado' ? (foco.encerradoEm ?? new Date().toISOString()) : null,
    platform_ids: foco.platformIds ?? [],
    formatos: foco.formatos ?? [],
    frequencia_minimo: foco.frequenciaMinimo ?? null,
    frequencia_desejada: foco.frequenciaDesejada ?? null,
    frequencia_maximo: foco.frequenciaMaximo ?? null,
    frequencia_unidade: foco.frequenciaUnidade ?? null,
    ocupa_vaga_serie_pai: foco.ocupaVagaSeriePai !== false,
    acao_excedente: foco.acaoExcedente ?? 'sinalizar',
    prioridade: foco.prioridade ?? 'media',
    flexibilizar_concentracao: foco.flexibilizarConcentracao ?? null,
    observacoes: foco.observacoes?.trim() || null,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`focos_editoriais: ${error.message}`);
}

// ============================================================================
// COMPROMISSOS FIXOS & REGRAS DIÁRIAS
// ============================================================================

export async function listCompromissosEditoriais(): Promise<CompromissoEditorial[]> {
  if (!supabase) return [];
  const uid = await currentUserId();
  if (!uid) return [];
  const { data, error } = await supabase
    .from('compromissos_editoriais')
    .select('*')
    .eq('user_id', uid)
    .order('nome');
  if (error) {
    if (isMissingTableOrColumn(error)) return [];
    throw new Error(`compromissos_editoriais: ${error.message}`);
  }
  return ((data ?? []) as Row[]).map(c => ({
    id: String(c.id),
    nome: String(c.nome ?? ''),
    serieId: typeof c.serie_id === 'string' ? c.serie_id : null,
    pilarId: typeof c.pilar_id === 'string' ? c.pilar_id : null,
    platformId: typeof c.platform_id === 'string' ? c.platform_id : null,
    formato: typeof c.formato === 'string' ? c.formato : null,
    diasSemana: Array.isArray(c.dias_semana) ? (c.dias_semana as number[]) : null,
    frequenciaMinimo: typeof c.frequencia_minimo === 'number' ? c.frequencia_minimo : null,
    frequenciaVezes: typeof c.frequencia_vezes === 'number' ? c.frequencia_vezes : null,
    frequenciaMaximo: typeof c.frequencia_maximo === 'number' ? c.frequencia_maximo : null,
    frequenciaUnidade: (c.frequencia_unidade ?? 'semana') as CompromissoEditorial['frequenciaUnidade'],
    dataReferencia: typeof c.data_referencia === 'string' ? c.data_referencia.slice(0, 10) : null,
    obrigatoriedade: (c.obrigatoriedade ?? 'obrigatorio') as CompromissoEditorial['obrigatoriedade'],
    tipoVaga: (c.tipo_vaga === 'adicional' ? 'adicional' : 'regular') as CompromissoEditorial['tipoVaga'],
    ocupaVagaFamilia: c.ocupa_vaga_familia !== false,
    ativo: c.ativo !== false,
  }));
}

export async function saveCompromissoEditorial(comp: CompromissoEditorial): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;
  const { error } = await supabase.from('compromissos_editoriais').upsert({
    id: comp.id,
    user_id: uid,
    nome: comp.nome.trim(),
    serie_id: comp.serieId ?? null,
    pilar_id: comp.pilarId ?? null,
    platform_id: comp.platformId ?? null,
    formato: comp.formato ?? null,
    dias_semana: comp.diasSemana && comp.diasSemana.length > 0 ? [...comp.diasSemana] : null,
    frequencia_minimo: comp.frequenciaMinimo ?? null,
    frequencia_vezes: comp.frequenciaVezes ?? 1,
    frequencia_maximo: comp.frequenciaMaximo ?? null,
    frequencia_unidade: comp.frequenciaUnidade,
    data_referencia: comp.dataReferencia ?? null,
    obrigatoriedade: comp.obrigatoriedade ?? 'obrigatorio',
    tipo_vaga: comp.tipoVaga ?? 'regular',
    ocupa_vaga_familia: comp.ocupaVagaFamilia !== false,
    ativo: comp.ativo !== false,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`compromissos_editoriais: ${error.message}`);
}

export async function listDistribuicaoCiclo(): Promise<RegraDistribuicaoCiclo[]> {
  if (!supabase) return [];
  const uid = await currentUserId();
  if (!uid) return [];
  const { data, error } = await supabase
    .from('editorial_distribuicao_ciclo')
    .select('*')
    .eq('user_id', uid)
    .order('nome');
  if (error) {
    if (isMissingTableOrColumn(error)) return [];
    throw new Error(`editorial_distribuicao_ciclo: ${error.message}`);
  }
  return ((data ?? []) as Row[]).map(r => ({
    id: String(r.id),
    nome: String(r.nome ?? ''),
    ativo: r.ativo !== false,
    modoCiclo: (r.modo_ciclo === 'movel' ? 'movel' : 'encadeado') as RegraDistribuicaoCiclo['modoCiclo'],
    periodoDias: typeof r.periodo_dias === 'number' ? r.periodo_dias : 28,
    dataAncora: typeof r.data_ancora === 'string' ? r.data_ancora.slice(0, 10) : '2026-12-28',
    vigenteDesde: typeof r.vigente_desde === 'string' ? r.vigente_desde.slice(0, 10) : null,
    vigenteAte: typeof r.vigente_ate === 'string' ? r.vigente_ate.slice(0, 10) : null,
    platformId: typeof r.platform_id === 'string' ? r.platform_id : null,
    formato: typeof r.formato === 'string' ? r.formato : null,
    origemPublicacao: (r.origem_publicacao === 'exclusivo' || r.origem_publicacao === 'republicacao' ? r.origem_publicacao : 'todos') as RegraDistribuicaoCiclo['origemPublicacao'],
    alvoTipo: r.alvo_tipo as RegraDistribuicaoCiclo['alvoTipo'],
    alvoId: typeof r.alvo_id === 'string' ? r.alvo_id : null,
    excluirSeriesIds: Array.isArray(r.excluir_series_ids) ? (r.excluir_series_ids as string[]) : [],
    incluirSeriesIds: Array.isArray(r.incluir_series_ids) ? (r.incluir_series_ids as string[]) : [],
    minimo: typeof r.minimo === 'number' ? r.minimo : null,
    desejado: typeof r.desejado === 'number' ? r.desejado : null,
    maximo: typeof r.maximo === 'number' ? r.maximo : null,
    tipoVaga: (r.tipo_vaga === 'adicional' || r.tipo_vaga === 'transversal' ? r.tipo_vaga : 'regular') as RegraDistribuicaoCiclo['tipoVaga'],
    rotacaoFilhos: r.rotacao_filhos !== false,
    observacoes: typeof r.observacoes === 'string' ? r.observacoes : null,
  }));
}

export async function saveDistribuicaoCiclo(regra: RegraDistribuicaoCiclo): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;
  const { error } = await supabase.from('editorial_distribuicao_ciclo').upsert({
    id: regra.id,
    user_id: uid,
    nome: regra.nome.trim(),
    ativo: regra.ativo !== false,
    modo_ciclo: regra.modoCiclo,
    periodo_dias: regra.periodoDias,
    data_ancora: regra.dataAncora,
    vigente_desde: regra.vigenteDesde ?? null,
    vigente_ate: regra.vigenteAte ?? null,
    platform_id: regra.platformId ?? null,
    formato: regra.formato ?? null,
    origem_publicacao: regra.origemPublicacao ?? 'todos',
    alvo_tipo: regra.alvoTipo,
    alvo_id: regra.alvoId ?? null,
    excluir_series_ids: [...(regra.excluirSeriesIds ?? [])],
    incluir_series_ids: [...(regra.incluirSeriesIds ?? [])],
    minimo: regra.minimo ?? null,
    desejado: regra.desejado ?? null,
    maximo: regra.maximo ?? null,
    tipo_vaga: regra.tipoVaga,
    rotacao_filhos: regra.rotacaoFilhos !== false,
    observacoes: regra.observacoes ?? null,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`editorial_distribuicao_ciclo: ${error.message}`);
}

export async function deleteDistribuicaoCiclo(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('editorial_distribuicao_ciclo').delete().eq('id', id);
  if (error) throw new Error(`editorial_distribuicao_ciclo: ${error.message}`);
}

export async function loadCenariosCapacidadeDb(): Promise<Record<string, unknown> | null> {
  if (!supabase) return null;
  const uid = await currentUserId();
  if (!uid) return null;
  const { data, error } = await supabase
    .from('editorial_conta')
    .select('cenarios_capacidade')
    .eq('user_id', uid)
    .maybeSingle();
  if (error || !data) return null;
  const raw = (data as Row).cenarios_capacidade;
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
}

export async function saveCenariosCapacidadeDb(cenarios: Record<string, unknown>): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;
  const { error } = await supabase
    .from('editorial_conta')
    .upsert({ user_id: uid, cenarios_capacidade: cenarios, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) throw new Error(`editorial_conta: ${error.message}`);
}

export async function loadMetaOrigemERegrasConta(platformId: string): Promise<{
  vigenteDesde: string | null;
  metasOrigem: {
    exclusivo?: { minimo?: number | null; meta?: number | null; maximo?: number | null } | null;
    republicacao?: { minimo?: number | null; meta?: number | null; maximo?: number | null } | null;
  } | null;
  regrasDiasSemana: RegrasDiasSemana;
}> {
  if (!supabase || !platformId) return { vigenteDesde: null, metasOrigem: null, regrasDiasSemana: {} };
  const uid = await currentUserId();
  if (!uid) return { vigenteDesde: null, metasOrigem: null, regrasDiasSemana: {} };
  const { data, error } = await supabase
    .from('editorial_conta_meta')
    .select('vigente_desde, metas_origem, regras_dias_semana')
    .eq('user_id', uid)
    .eq('platform_id', platformId)
    .order('vigente_desde', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return { vigenteDesde: null, metasOrigem: null, regrasDiasSemana: {} };
  const r = data as Row;
  return {
    vigenteDesde: typeof r.vigente_desde === 'string' ? r.vigente_desde.slice(0, 10) : null,
    metasOrigem: (r.metas_origem && typeof r.metas_origem === 'object' ? r.metas_origem : null) as never,
    regrasDiasSemana: (r.regras_dias_semana && typeof r.regras_dias_semana === 'object'
      ? r.regras_dias_semana : {}) as RegrasDiasSemana,
  };
}

export async function saveMetaOrigemERegrasConta(input: {
  platformId: string;
  vigenteDesde: string;
  metasOrigem: {
    exclusivo?: { minimo?: number | null; meta?: number | null; maximo?: number | null } | null;
    republicacao?: { minimo?: number | null; meta?: number | null; maximo?: number | null } | null;
  } | null;
  regrasDiasSemana: RegrasDiasSemana;
}): Promise<void> {
  if (!supabase || !input.platformId) return;
  const uid = await currentUserId();
  if (!uid) return;
  const { error } = await supabase
    .from('editorial_conta_meta')
    .upsert(
      {
        user_id: uid,
        platform_id: input.platformId,
        vigente_desde: input.vigenteDesde,
        metas_origem: input.metasOrigem,
        regras_dias_semana: input.regrasDiasSemana,
      },
      { onConflict: 'user_id,platform_id,vigente_desde' },
    );
  if (error) throw new Error(`editorial_conta_meta: ${error.message}`);
}

export async function deleteCompromissoEditorial(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('compromissos_editoriais').delete().eq('id', id);
  if (error) throw new Error(`compromissos_editoriais: ${error.message}`);
}

export async function loadRegrasDiasEReservas(): Promise<{
  regrasDiasSemana: RegrasDiasSemana;
  reservaForaSeriesSemanal: number;
  reservaOportunidadesSemanal: number;
}> {
  if (!supabase) return { regrasDiasSemana: {}, reservaForaSeriesSemanal: 0, reservaOportunidadesSemanal: 0 };
  const uid = await currentUserId();
  if (!uid) return { regrasDiasSemana: {}, reservaForaSeriesSemanal: 0, reservaOportunidadesSemanal: 0 };
  const { data, error } = await supabase
    .from('editorial_conta')
    .select('regras_dias_semana, reserva_fora_series_semanal, reserva_oportunidades_semanal')
    .eq('user_id', uid)
    .maybeSingle();
  if (error || !data) return { regrasDiasSemana: {}, reservaForaSeriesSemanal: 0, reservaOportunidadesSemanal: 0 };
  const r = data as Row;
  return {
    regrasDiasSemana: (r.regras_dias_semana && typeof r.regras_dias_semana === 'object'
      ? r.regras_dias_semana : {}) as RegrasDiasSemana,
    reservaForaSeriesSemanal: typeof r.reserva_fora_series_semanal === 'number' ? r.reserva_fora_series_semanal : 0,
    reservaOportunidadesSemanal: typeof r.reserva_oportunidades_semanal === 'number' ? r.reserva_oportunidades_semanal : 0,
  };
}

export async function saveRegrasDiasEReservas(patch: {
  regrasDiasSemana?: RegrasDiasSemana;
  reservaForaSeriesSemanal?: number;
  reservaOportunidadesSemanal?: number;
}): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;
  const row: Row = { user_id: uid, updated_at: new Date().toISOString() };
  if (patch.regrasDiasSemana !== undefined) row.regras_dias_semana = patch.regrasDiasSemana;
  if (patch.reservaForaSeriesSemanal !== undefined) row.reserva_fora_series_semanal = patch.reservaForaSeriesSemanal;
  if (patch.reservaOportunidadesSemanal !== undefined) row.reserva_oportunidades_semanal = patch.reservaOportunidadesSemanal;
  const { error } = await supabase.from('editorial_conta').upsert(row, { onConflict: 'user_id' });
  if (error) throw new Error(`editorial_conta: ${error.message}`);
}

// ============================================================================
// TEMAS: CATEGORIA, SINÔNIMOS, RELAÇÕES, RELEVÂNCIA E CONTINUIDADE TEMÁTICA
// ============================================================================

export async function updateTemaMeta(temaId: string, meta: {
  categoria?: CategoriaTema | null;
  sinonimos?: string[];
  bibliotecaItemId?: string | null;
}): Promise<void> {
  if (!supabase) return;
  const row: Row = { updated_at: new Date().toISOString() };
  if (meta.categoria !== undefined) row.categoria = meta.categoria;
  if (meta.sinonimos !== undefined) row.sinonimos = meta.sinonimos.map(s => s.trim()).filter(Boolean);
  if (meta.bibliotecaItemId !== undefined) row.biblioteca_item_id = meta.bibliotecaItemId;
  const { error } = await supabase.from('temas').update(row).eq('id', temaId);
  if (error) throw new Error(`temas: ${error.message}`);
}

export async function listTemaRelacoes(): Promise<RelacaoTema[]> {
  if (!supabase) return [];
  const uid = await currentUserId();
  if (!uid) return [];
  const { data, error } = await supabase.from('tema_relacoes').select('*').eq('user_id', uid);
  if (error) return [];
  return ((data ?? []) as Row[]).map(r => ({
    id: String(r.id),
    temaOrigemId: String(r.tema_origem_id),
    temaDestinoId: String(r.tema_destino_id),
    tipoRelacao: (r.tipo_relacao ?? 'pertence_a') as TipoRelacaoTema,
  }));
}

export async function saveTemaRelacao(rel: Omit<RelacaoTema, 'id'>): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;
  const { error } = await supabase.from('tema_relacoes').upsert({
    user_id: uid,
    tema_origem_id: rel.temaOrigemId,
    tema_destino_id: rel.temaDestinoId,
    tipo_relacao: rel.tipoRelacao,
  }, { onConflict: 'user_id,tema_origem_id,tema_destino_id,tipo_relacao' });
  if (error) throw new Error(`tema_relacoes: ${error.message}`);
}

export async function deleteTemaRelacao(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('tema_relacoes').delete().eq('id', id);
  if (error) throw new Error(`tema_relacoes: ${error.message}`);
}

export async function listContinuidadeTematica(): Promise<RegraContinuidadeTematica[]> {
  if (!supabase) return [];
  const uid = await currentUserId();
  if (!uid) return [];
  const { data, error } = await supabase.from('continuidade_tematica').select('*').eq('user_id', uid);
  if (error) return [];
  return ((data ?? []) as Row[]).map(r => ({
    id: String(r.id),
    escopoTipo: r.escopo_tipo as RegraContinuidadeTematica['escopoTipo'],
    alvoId: String(r.alvo_id),
    platformId: typeof r.platform_id === 'string' ? r.platform_id : null,
    formato: typeof r.formato === 'string' ? r.formato : null,
    intervaloMinDias: typeof r.intervalo_min_dias === 'number' ? r.intervalo_min_dias : null,
    intervaloDesejadoDias: typeof r.intervalo_desejado_dias === 'number' ? r.intervalo_desejado_dias : null,
    intervaloMaxDias: typeof r.intervalo_max_dias === 'number' ? r.intervalo_max_dias : null,
    ativo: r.ativo !== false,
  }));
}

export async function saveContinuidadeTematica(regra: Omit<RegraContinuidadeTematica, 'id'> & { id?: string }): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;
  const payload: Row = {
    ...(regra.id ? { id: regra.id } : {}),
    user_id: uid,
    escopo_tipo: regra.escopoTipo,
    alvo_id: regra.alvoId,
    platform_id: regra.platformId ?? null,
    formato: regra.formato ?? null,
    intervalo_min_dias: regra.intervaloMinDias ?? null,
    intervalo_desejado_dias: regra.intervaloDesejadoDias ?? null,
    intervalo_max_dias: regra.intervaloMaxDias ?? null,
    ativo: regra.ativo !== false,
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from('continuidade_tematica').upsert(payload);
  if (error) throw new Error(`continuidade_tematica: ${error.message}`);
}

export async function deleteContinuidadeTematica(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('continuidade_tematica').delete().eq('id', id);
  if (error) throw new Error(`continuidade_tematica: ${error.message}`);
}

export async function saveContentTemaRelevancia(
  contentId: string,
  temaId: string,
  relevancia: RelevanciaAssunto,
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('content_temas')
    .upsert({ content_id: contentId, tema_id: temaId, relevancia }, { onConflict: 'content_id,tema_id' });
  if (error) throw new Error(`content_temas: ${error.message}`);
}

export async function saveContentObraRelevancia(
  contentId: string,
  bibliotecaItemId: string,
  relevancia: RelevanciaAssunto,
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('content_obras')
    .upsert({ content_id: contentId, biblioteca_item_id: bibliotecaItemId, relevancia }, { onConflict: 'content_id,biblioteca_item_id' });
  if (error) throw new Error(`content_obras: ${error.message}`);
}
