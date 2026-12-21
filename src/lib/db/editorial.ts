import { supabase } from '../supabase.ts';
import type { AcompanhamentoSerie, MetaDaSerieNoEscopo } from '../../features/editorial/lib/continuidadeEscopo.ts';
import { linhasDaOnda, ondaDasLinhas } from '../../features/editorial/lib/metaDaOnda.ts';
import { normalizarRedesPostIt } from '../../features/planejamento/lib/redesPostIt.ts';
import { comCoresDaSerie } from '../../features/settings/lib/serieColors.ts';
import {
  normalizeFormatoList,
  readModoSequencia,
  readStatusSerie,
  type Clube,
  type ClubeConteudo,
  type ClubePasta,
  type ClubeSerie,
  type DnaVoz,
  type Pilar,
  type PilarPlataforma,
  type Serie,
  type SerieMeta,
  type SeriePlataforma,
  type Tema,
  type Temporada,
} from '../databaseTypes.ts';
import {
  currentUserId,
  isMissingNamedColumn,
  resolvePlatformIds,
  tabelaAusente,
  upsertEDepoisApagar,
  type Row,
} from './helpers.ts';
import {
  isMissingTemasTable,
  MIGRACAO_CONTAS,
  MIGRACAO_EDITORIAL_BASES,
  MIGRACAO_EDITORIAL_POR_CONTA,
  MIGRACAO_EDITORIAL_RESTANTE,
  MIGRACAO_SERIE_CONTINUIDADE,
  MIGRACAO_SERIE_FOCO_REDES,
  MIGRACAO_SERIE_META_PERIODOS,
  MIGRACAO_SERIE_MODO_SEQUENCIA,
  MIGRACAO_SERIE_STATUS,
  MIGRACAO_SERIE_ESTADO_EDITORIAL,
  MIGRACAO_SERIE_TIPO,
  MIGRACAO_TEMPORADA_ACOMPANHAMENTO,
  MIGRACAO_YOUTUBE_LONGO,
  SERIE_OPTIONAL_COLUMNS,
} from './schemaGuards.ts';

// ============================================================================
// DNA DA VOZ
// ============================================================================

export async function saveDnaVoz(
  dna: Pick<DnaVoz, 'promessaCentral' | 'publico' | 'tom' | 'naoFaco' | 'alertas'>,
  userId?: string
): Promise<void> {
  if (!supabase) return;
  const uid = userId ?? await currentUserId();
  if (!uid) return;
  const { error } = await supabase.from('dna_voz').upsert({
    user_id: uid,
    promessa_central: dna.promessaCentral,
    publico: dna.publico,
    tom: dna.tom,
    nao_faco: dna.naoFaco,
    alertas: dna.alertas,
  }, { onConflict: 'user_id' });
  if (error) throw new Error(`dna_voz: ${error.message}`);
}

// ============================================================================
// PILARES
// ============================================================================

export async function savePilar(pilar: Omit<Pilar, 'plataformas' | 'createdAt' | 'updatedAt'>): Promise<void> {
  if (!supabase) return;
  const row: Record<string, unknown> = {
    id: pilar.id, user_id: pilar.userId, nome: pilar.nome,
    descricao: pilar.descricao, cor: pilar.cor, ativo: pilar.ativo,
  };
  if ('legendaBase' in pilar) row.legenda_base = pilar.legendaBase?.trim() ? pilar.legendaBase : null;
  let { error } = await supabase.from('pilares').upsert(row);
  if (error && 'legenda_base' in row && isMissingNamedColumn(error.message ?? '', 'legenda_base')) {
    const { legenda_base: legenda, ...semLegenda } = row;
    ({ error } = await supabase.from('pilares').upsert(semLegenda));
    // A legenda do pilar não pode sumir calada: o resto gravou, ela pede a migração.
    if (!error && legenda != null) {
      throw new Error(`Para guardar a legenda do pilar, aplique a migração ${MIGRACAO_EDITORIAL_RESTANTE}.`);
    }
  }
  if (error) throw new Error(`pilares: ${error.message}`);
}

export async function savePilarPlataformas(pilarId: string, plataformas: PilarPlataforma[]): Promise<void> {
  if (!supabase) return;
  const platformIds = await resolvePlatformIds(plataformas.map(p => p.platformId));
  const rows = plataformas
    .map(p => ({
      pilar_id: pilarId,
      platform_id: platformIds.get(p.platformId),
      hashtags: p.hashtags,
      melhores_dias: p.melhoresDias.length > 0 ? p.melhoresDias : null,
      janela_inicio: p.janelaHorarioInicio,
      janela_fim: p.janelaHorarioFim,
    }))
    .filter(
      (row): row is typeof row & {platform_id: string} =>
        typeof row.platform_id === 'string',
    );
  const { error } = await upsertEDepoisApagar(
    'pilar_plataformas',
    'pilar_id',
    pilarId,
    rows,
    'pilar_id,platform_id',
    'platform_id',
    rows.map(row => row.platform_id),
  );
  if (error) throw new Error(`pilar_plataformas: ${error.message}`);
}

export async function clearPilarReferences(pilarId: string): Promise<void> {
  if (!supabase) return;
  const { error: contentsError } = await supabase
    .from('contents')
    .update({ pilar_id: null })
    .eq('pilar_id', pilarId);
  if (contentsError) throw new Error(`clear pilar contents: ${contentsError.message}`);

  const { error: ideasError } = await supabase
    .from('ideas')
    .update({ pilar_id: null })
    .eq('pilar_id', pilarId);
  if (ideasError) throw new Error(`clear pilar ideas: ${ideasError.message}`);
}

export async function deletePilar(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('pilares').delete().eq('id', id);
  if (error) throw new Error(`delete pilar: ${error.message}`);
}

// ============================================================================
// SÉRIES
// ============================================================================

export async function saveSerie(serie: Omit<Serie, 'pilarIds' | 'plataformas' | 'createdAt' | 'updatedAt'>): Promise<void> {
  if (!supabase) return;
  let row: Record<string, unknown> = {
    id: serie.id, user_id: serie.userId, name: serie.name, template: serie.template,
    notes: serie.notes, slot_padrao: serie.slotPadrao, formato_visual_padrao: normalizeFormatoList(serie.formatoVisualPadrao),
    estrutura_roteiro: serie.estruturaRoteiro, cor: serie.cor,
    capa_url: serie.capaUrl?.trim() || null,
    ativa: serie.ativa, frequencia_recomendada: serie.frequenciaRecomendada,
    energia_padrao: serie.energiaPadrao ?? null,
    funcao_padrao: serie.funcaoPadrao ?? null,
    pilar_principal_id: serie.pilarPrincipalId ?? null,
    motivo_salvar: serie.motivoSalvar?.trim() || null,
    motivo_enviar: serie.motivoEnviar?.trim() || null,
  };
  if ('frequenciaVezes' in serie) row.frequencia_vezes = serie.frequenciaVezes ?? null;
  if ('frequenciaMinimo' in serie) row.frequencia_minimo = serie.frequenciaMinimo ?? null;
  if ('frequenciaMaximo' in serie) row.frequencia_maximo = serie.frequenciaMaximo ?? null;
  if ('frequenciaUnidade' in serie) row.frequencia_unidade = serie.frequenciaUnidade?.trim() || null;
  if ('frequenciaAPartirDe' in serie) row.frequencia_a_partir_de = serie.frequenciaAPartirDe || null;
  if (serie.frequenciaAncora) row.frequencia_ancora = serie.frequenciaAncora;
  if ('legendaBase' in serie) row.legenda_base = serie.legendaBase?.trim() ? serie.legendaBase : null;
  if ('youtubeTituloBase' in serie) row.youtube_titulo_base = serie.youtubeTituloBase?.trim() ? serie.youtubeTituloBase : null;
  if ('youtubeDescricaoBase' in serie) row.youtube_descricao_base = serie.youtubeDescricaoBase?.trim() ? serie.youtubeDescricaoBase : null;
  if ('parentId' in serie) row.parent_id = serie.parentId?.trim() || null;
  if ('usaTemporadas' in serie) row.usa_temporadas = serie.usaTemporadas === true;
  if ('tipoAgrupamento' in serie) row.tipo_agrupamento = serie.tipoAgrupamento ?? null;
  if ('semPilar' in serie) row.sem_pilar = serie.semPilar === true;
  if ('acompanharContinuidade' in serie) row.acompanhar_continuidade = serie.acompanharContinuidade === true;
  // A coluna antiga espelha o acompanhamento geral da tabela nova (a remoção dela está parada).
  if (serie.acompanhamentos) row.acompanhar_continuidade = serie.acompanhamentos.some(item => item.escopo === 'geral' && item.ativo);
  if ('usaCorDaSerie' in serie) row.usa_cor_da_serie = serie.usaCorDaSerie === true;
  if ('focoRedes' in serie) row.foco_redes = normalizarRedesPostIt(serie.focoRedes ?? []);
  if ('modoSequencia' in serie) row.modo_sequencia = readModoSequencia(serie.modoSequencia);
  if ('fluxoProducaoPadrao' in serie) {
    row.fluxo_producao_padrao = serie.fluxoProducaoPadrao === 'simplificado' ? 'simplificado' : 'completo';
  }
  if (serie.estadoEditorial) {
    // status (situação) e estado_editorial (modo de participação) podem evoluir separados.
    row.estado_editorial = serie.estadoEditorial;
    const resolvedStatus = serie.status
      ?? (serie.estadoEditorial === 'pausada'
        ? 'pausada'
        : serie.estadoEditorial === 'encerrada'
          ? 'arquivada'
          : 'ativa');
    row.status = resolvedStatus;
    row.ativa = resolvedStatus !== 'arquivada';
    row.estado_inicio = serie.estadoEditorial === 'em-temporada' ? serie.estadoInicio || null : null;
    row.estado_fim = serie.estadoEditorial === 'em-temporada' ? serie.estadoFim || null : null;
    row.retomar_em = (resolvedStatus === 'pausada' || serie.estadoEditorial === 'pausada') ? serie.retomarEm || null : null;
  } else if (serie.status) {
    row.status = serie.status;
    row.ativa = serie.status !== 'arquivada';
    if ('retomarEm' in serie) {
      row.retomar_em = serie.status === 'pausada' ? serie.retomarEm || null : null;
    }
  }

  for (let attempt = 0; attempt < 32; attempt += 1) {
    const { error } = await supabase.from('series').upsert(row);
    if (!error) return;

    const missing = SERIE_OPTIONAL_COLUMNS.find(column =>
      column in row && !!error.message && isMissingNamedColumn(error.message, column),
    );
    if (missing) {
      // A legenda da série não pode sumir calada quando a coluna ainda não existe.
      if (missing === 'legenda_base' && row.legenda_base != null) {
        throw new Error(`Para guardar a legenda da série, aplique a migração ${MIGRACAO_CONTAS}.`);
      }
      if ((missing === 'youtube_titulo_base' && row.youtube_titulo_base != null)
        || (missing === 'youtube_descricao_base' && row.youtube_descricao_base != null)) {
        throw new Error(`Para guardar o modelo do YouTube longo, aplique a migração ${MIGRACAO_YOUTUBE_LONGO}.`);
      }
      // Tipo escolhido e "sem pilar" também não somem calados.
      if ((missing === 'tipo_agrupamento' && row.tipo_agrupamento != null)
        || (missing === 'sem_pilar' && row.sem_pilar === true)) {
        throw new Error(`Para guardar o tipo e o pilar da série, aplique a migração ${MIGRACAO_SERIE_TIPO}.`);
      }
      // Marcar para acompanhar sem a coluna não pode parecer salvo.
      if (missing === 'acompanhar_continuidade' && row.acompanhar_continuidade === true) {
        throw new Error(`Para acompanhar a continuidade da série, aplique a migração ${MIGRACAO_SERIE_CONTINUIDADE}.`);
      }
      if (missing === 'usa_cor_da_serie' && row.usa_cor_da_serie === true) {
        throw new Error(`Para o quadro usar a cor da série, aplique a migração ${MIGRACAO_EDITORIAL_POR_CONTA}.`);
      }
      // A âncora da quinzena precisa ficar fixa: sem a coluna, recalcular depois mudaria os ciclos.
      if (missing === 'frequencia_ancora' && row.frequencia_ancora != null) {
        throw new Error(`Para guardar a meta a cada 14 dias sem data de início, aplique a migração ${MIGRACAO_EDITORIAL_BASES}.`);
      }
      if (missing === 'status' && row.status === 'rascunho') {
        throw new Error(`Para guardar a série como rascunho, aplique a migração ${MIGRACAO_SERIE_STATUS}.`);
      }
      // Sem a coluna, só fixa (ativa) e encerrada (arquivada) cabem no banco antigo.
      if (missing === 'estado_editorial' && row.estado_editorial !== 'fixa' && row.estado_editorial !== 'encerrada') {
        throw new Error(`Para guardar o estado editorial da série, aplique a migração ${MIGRACAO_SERIE_ESTADO_EDITORIAL}.`);
      }
      if (missing === 'foco_redes' && Array.isArray(row.foco_redes) && row.foco_redes.length > 0) {
        throw new Error(`Para guardar as redes do quadro, aplique a migração ${MIGRACAO_SERIE_FOCO_REDES}.`);
      }
      if (missing === 'modo_sequencia' && row.modo_sequencia != null) {
        throw new Error(`Para guardar o modo de sequência, aplique a migração ${MIGRACAO_SERIE_MODO_SEQUENCIA}.`);
      }
      const {[missing]: _removed, ...rest} = row;
      row = rest;
      continue;
    }

    throw new Error(`series: ${error.message}`);
  }

  throw new Error('series: schema compatibility retries exhausted');
}

export async function saveSeriePilares(serieId: string, pilarIds: string[]): Promise<void> {
  if (!supabase) return;
  const ids = [...new Set(pilarIds.filter(Boolean))];
  const { error } = await upsertEDepoisApagar(
    'serie_pilares',
    'serie_id',
    serieId,
    ids.map(pid => ({ serie_id: serieId, pilar_id: pid })),
    'serie_id,pilar_id',
    'pilar_id',
    ids,
  );
  if (error) throw new Error(`serie_pilares: ${error.message}`);
}

export async function saveSeriePlataformas(serieId: string, plataformas: SeriePlataforma[]): Promise<void> {
  if (!supabase) return;
  const platformIds = await resolvePlatformIds(plataformas.map(plataforma => plataforma.platformId));
  const comFormato = plataformas.map(plataforma => ({
    serie_id: serieId,
    platform_id: platformIds.get(plataforma.platformId),
    hashtags: plataforma.hashtags,
    legenda: plataforma.legenda?.trim() ? plataforma.legenda : null,
    formato: plataforma.formato ?? null,
  })).filter((row): row is typeof row & { platform_id: string } => !!row.platform_id);
  let rows: Array<Omit<(typeof comFormato)[number], 'formato'> & { formato?: string | null }> = comFormato;
  let formatoPerdido = false;

  if (rows.length > 0) {
    let { error } = await supabase.from('serie_plataformas').upsert(rows, { onConflict: 'serie_id,platform_id' });
    // Sem a coluna do formato do destino: grava o resto e avisa no fim, se algum formato foi escolhido.
    if (error && isMissingNamedColumn(error.message ?? '', 'formato')) {
      formatoPerdido = comFormato.some(row => row.formato != null);
      rows = comFormato.map(({ formato: _formato, ...rest }) => rest);
      ({ error } = await supabase.from('serie_plataformas').upsert(rows, { onConflict: 'serie_id,platform_id' }));
    }
    if (error && isMissingNamedColumn(error.message ?? '', 'legenda')) {
      if (rows.some(row => row.legenda != null)) {
        await supabase.from('serie_plataformas').upsert(
          rows.map(({ legenda: _legenda, ...rest }) => rest),
          { onConflict: 'serie_id,platform_id' },
        );
        throw new Error(`Para guardar as versões da legenda por conta, aplique a migração ${MIGRACAO_CONTAS}.`);
      }
      ({ error } = await supabase.from('serie_plataformas').upsert(
        rows.map(({ legenda: _legenda, ...rest }) => rest),
        { onConflict: 'serie_id,platform_id' },
      ));
    }
    if (error) throw new Error(`serie_plataformas: ${error.message}`);
  }
  let apagar = supabase.from('serie_plataformas').delete().eq('serie_id', serieId);
  if (rows.length > 0) apagar = apagar.not('platform_id', 'in', `(${rows.map(row => row.platform_id).join(',')})`);
  const { error: sobra } = await apagar;
  if (sobra) throw new Error(`serie_plataformas: ${sobra.message}`);
  if (formatoPerdido) {
    throw new Error(`Para guardar o formato de cada destino, aplique a migração ${MIGRACAO_EDITORIAL_RESTANTE}.`);
  }
}

/**
 * Acompanhamentos da série (serie_acompanhamento): remove os que saíram e grava os demais pelo id.
 * Sem a tabela, só reclama quando há algo por conta ou formato para guardar.
 */
export async function saveSerieAcompanhamentos(serieId: string, userId: string, lista: readonly AcompanhamentoSerie[]): Promise<void> {
  if (!supabase) return;
  // Os da temporada (escopo 'temporada') são gravados com ela.
  const atuais = await supabase.from('serie_acompanhamento').select('id').eq('serie_id', serieId).neq('escopo', 'temporada');
  if (atuais.error) {
    if (tabelaAusente(atuais.error)) {
      if (lista.some(item => item.escopo !== 'geral')) {
        throw new Error(`Para acompanhar por conta ou formato, aplique a migração ${MIGRACAO_EDITORIAL_POR_CONTA}.`);
      }
      return;
    }
    throw new Error(`serie_acompanhamento fetch: ${atuais.error.message}`);
  }
  const manter = new Set(lista.map(item => item.id));
  const remover = (atuais.data ?? []).map((row: Row) => String(row.id)).filter(id => !manter.has(id));
  // Grava o que fica antes de apagar o que saiu. Se a gravação falha, o acompanhamento anterior continua.
  if (lista.length > 0) {
    const { error } = await supabase.from('serie_acompanhamento').upsert(lista.map(item => ({
      id: item.id,
      user_id: userId,
      serie_id: serieId,
      escopo: item.escopo,
      platform_id: item.escopo === 'geral' ? null : item.platformId,
      formato: item.escopo === 'formato' ? item.formato : null,
      ativo: item.ativo,
      inicio: item.inicio || null,
      termino: item.termino || null,
      distancia_max_dias: item.distanciaMaxDias && item.distanciaMaxDias > 0 ? item.distanciaMaxDias : null,
      evitar_dias_seguidos: item.evitarDiasSeguidos === true,
      updated_at: new Date().toISOString(),
    })));
    if (error) throw new Error(`serie_acompanhamento: ${error.message}`);
  }
  if (remover.length === 0) return;
  const { error } = await supabase.from('serie_acompanhamento').delete().in('id', remover);
  if (error) throw new Error(`serie_acompanhamento delete: ${error.message}`);
}

function chaveDaMeta(platformId: unknown, formato: unknown): string {
  return `${platformId ?? ''}\0${formato ?? ''}`;
}

function erroDaMetaNoBanco(message: string, unidade: string | null | undefined): Error {
  if (isMissingNamedColumn(message, 'ancora')) {
    return new Error(`Para guardar a meta a cada 14 dias sem data de início, aplique a migração ${MIGRACAO_EDITORIAL_BASES}.`);
  }
  if (unidade && ['bimestre', 'trimestre', 'semestre'].includes(unidade) && /check constraint/i.test(message)) {
    return new Error(`Para usar ${unidade} na meta, aplique a migração ${MIGRACAO_SERIE_META_PERIODOS}.`);
  }
  return new Error(`serie_meta: ${message}`);
}

/** Meta da série por conta ou formato (serie_meta). A geral continua nas colunas da série. */
export async function saveSerieMetas(serieId: string, userId: string, metas: readonly (MetaDaSerieNoEscopo | SerieMeta)[]): Promise<void> {
  if (!supabase) return;
  const validas = metas.filter(meta => {
    const m = meta as SerieMeta;
    const temAlvo = (m.vezes != null && m.vezes > 0)
      || (m.minimo != null && m.minimo > 0)
      || (m.maximo != null && m.maximo > 0);
    return (m.platformId || m.formato) && temAlvo
      && (m.unidade !== 'quinzena' || m.aPartirDe || m.ancora);
  });

  // A meta da temporada fica de fora: só a da série por conta ou formato.
  let consulta = await supabase.from('serie_meta').select('id, platform_id, formato').eq('serie_id', serieId).is('temporada_id', null);
  if (consulta.error && isMissingNamedColumn(consulta.error.message ?? '', 'temporada_id')) {
    consulta = await supabase.from('serie_meta').select('id, platform_id, formato').eq('serie_id', serieId);
  }
  if (consulta.error) {
    if (tabelaAusente(consulta.error)) {
      if (validas.length > 0) throw new Error(`Para a meta por conta ou formato, aplique a migração ${MIGRACAO_EDITORIAL_POR_CONTA}.`);
      return;
    }
    throw new Error(`serie_meta fetch: ${consulta.error.message}`);
  }

  const atuais = (consulta.data ?? []) as Row[];
  const porChave = new Map(atuais.map(row => [chaveDaMeta(row.platform_id, row.formato), String(row.id)]));
  const manter = new Set<string>();
  const optionalCols = ['minimo', 'maximo'] as const;
  // Atualiza ou insere antes de apagar. Uma falha no meio não deixa a série sem as metas que já tinha.
  for (const rawMeta of validas) {
    const meta = rawMeta as SerieMeta;
    let row: Record<string, unknown> = {
      user_id: userId,
      serie_id: serieId,
      platform_id: meta.platformId || null,
      formato: meta.formato || null,
      vezes: meta.vezes ?? null,
      ...(meta.minimo !== undefined ? { minimo: meta.minimo ?? null } : {}),
      ...(meta.maximo !== undefined ? { maximo: meta.maximo ?? null } : {}),
      unidade: meta.unidade,
      a_partir_de: meta.aPartirDe || null,
      ...(meta.ancora ? { ancora: meta.ancora } : {}),
      updated_at: new Date().toISOString(),
    };
    const id = porChave.get(chaveDaMeta(meta.platformId || null, meta.formato || null));
    for (let attempt = 0; attempt <= optionalCols.length; attempt += 1) {
      if (id) {
        const { error } = await supabase.from('serie_meta').update(row).eq('id', id);
        if (!error) {
          manter.add(id);
          break;
        }
        const missing = optionalCols.find(col => col in row && isMissingNamedColumn(error.message ?? '', col));
        if (!missing) throw erroDaMetaNoBanco(error.message ?? '', meta.unidade);
        const { [missing]: _removed, ...rest } = row;
        row = rest;
      } else {
        const { data, error } = await supabase.from('serie_meta').insert(row).select('id').single();
        if (!error) {
          if (data && typeof data === 'object' && 'id' in data && data.id) manter.add(String(data.id));
          break;
        }
        const missing = optionalCols.find(col => col in row && isMissingNamedColumn(error.message ?? '', col));
        if (!missing) throw erroDaMetaNoBanco(error.message ?? '', meta.unidade);
        const { [missing]: _removed, ...rest } = row;
        row = rest;
      }
    }
  }

  const remover = atuais.map(row => String(row.id)).filter(id => !manter.has(id));
  if (remover.length === 0) return;
  const { error: deleteError } = await supabase.from('serie_meta').delete().in('id', remover);
  if (deleteError) throw new Error(`serie_meta delete: ${deleteError.message}`);
}

export async function deleteSerie(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('series').delete().eq('id', id);
  if (error) throw new Error(`delete serie: ${error.message}`);
}

/** Lê temporadas. Colunas novas somem do select se o banco ainda não as tem. */
export async function lerTemporadas(uid: string) {
  if (!supabase) return { data: [], error: null };
  let colunas = 'id, user_id, serie_id, nome, descricao, foco_redes, status, arquivada_em, created_at';
  const opcionais = ['arquivada_em', 'status', 'foco_redes', 'descricao'];
  for (let tentativa = 0; tentativa < opcionais.length + 1; tentativa += 1) {
    const result = await supabase.from('temporadas').select(colunas).eq('user_id', uid).order('nome');
    if (!result.error) return { ...result, data: await comOndas(uid, (result.data ?? []) as unknown as Row[]) };
    const message = result.error.message ?? '';
    const ausente = opcionais.find(coluna => isMissingNamedColumn(message, coluna) && colunas.includes(coluna));
    if (!ausente) return result;
    colunas = colunas.replace(`${ausente}, `, '');
  }
  return supabase.from('temporadas').select('id, user_id, serie_id, nome, created_at').eq('user_id', uid).order('nome');
}

/**
 * Junta a wave (meta e acompanhamento) às temporadas. Vem de serie_acompanhamento (escopo 'temporada')
 * e serie_meta (temporada_id); sem a migração ${MIGRACAO_TEMPORADA_ACOMPANHAMENTO}, fica sem wave.
 */
async function comOndas(uid: string, linhas: Row[]): Promise<Row[]> {
  if (!supabase || linhas.length === 0) return linhas;
  const lerMetas = (colunas: string) => supabase!.from('serie_meta').select(colunas).eq('user_id', uid).not('temporada_id', 'is', null);
  const [acompanhamentos, metasComAncora] = await Promise.all([
    supabase.from('serie_acompanhamento').select('temporada_id, escopo, ativo, ritmo_proprio, inicio, termino, distancia_max_dias, evitar_dias_seguidos').eq('user_id', uid).eq('escopo', 'temporada'),
    lerMetas('temporada_id, vezes, unidade, a_partir_de, ancora'),
  ]);
  // Sem a migração da âncora, lê as metas sem ela.
  const metas = metasComAncora.error && isMissingNamedColumn(metasComAncora.error.message ?? '', 'ancora')
    ? await lerMetas('temporada_id, vezes, unidade, a_partir_de')
    : metasComAncora;
  const acomp = acompanhamentos.error ? [] : (acompanhamentos.data ?? []) as Row[];
  const meta = metas.error ? [] : (metas.data ?? []) as Row[];
  return linhas.map(row => {
    const onda = ondaDasLinhas(String(row.id), acomp, meta);
    return {
      ...row,
      acompanhar: onda.acompanhar,
      ritmo_proprio: onda.ritmoProprio,
      frequencia_vezes: onda.frequenciaVezes,
      frequencia_unidade: onda.frequenciaUnidade,
      frequencia_a_partir_de: onda.frequenciaAPartirDe,
      frequencia_ancora: onda.frequenciaAncora,
      acompanhamento_inicio: onda.inicio,
      acompanhamento_termino: onda.termino,
      distancia_max_dias: onda.distanciaMaxDias,
      evitar_dias_seguidos: onda.evitarDiasSeguidos,
    };
  });
}

/** Grava a wave nas tabelas da série. O que muda é escrito antes de apagar o que saiu. */
async function gravarOnda(temporada: Omit<Temporada, 'createdAt'>, nome: string): Promise<void> {
  if (!supabase) return;
  const { acompanhamento, meta } = linhasDaOnda(temporada);
  const pediu = Boolean(acompanhamento || meta);
  const migracao = () => new Error(`Para acompanhar a temporada à parte, aplique a migração ${MIGRACAO_TEMPORADA_ACOMPANHAMENTO}.`);
  const semColuna = (message: string) => isMissingNamedColumn(message, 'temporada_id') || isMissingNamedColumn(message, 'ritmo_proprio');

  const atualA = await supabase.from('serie_acompanhamento').select('id').eq('temporada_id', temporada.id).eq('escopo', 'temporada');
  if (atualA.error) {
    if (semColuna(atualA.error.message ?? '') || tabelaAusente(atualA.error)) {
      if (pediu) throw migracao();
      return;
    }
    throw new Error(`serie_acompanhamento (${nome}): ${atualA.error.message}`);
  }
  const atualM = await supabase.from('serie_meta').select('id').eq('temporada_id', temporada.id);
  if (atualM.error) throw new Error(`serie_meta (${nome}): ${atualM.error.message}`);
  const idsA = (atualA.data ?? []).map(row => String((row as Row).id));
  const idsM = (atualM.data ?? []).map(row => String((row as Row).id));

  if (acompanhamento) {
    const gravado = idsA[0]
      ? await supabase.from('serie_acompanhamento').update(acompanhamento).eq('id', idsA[0])
      : await supabase.from('serie_acompanhamento').insert(acompanhamento);
    if (gravado.error) {
      throw semColuna(gravado.error.message ?? '') ? migracao() : new Error(`serie_acompanhamento (${nome}): ${gravado.error.message}`);
    }
  }
  if (meta) {
    const gravado = idsM[0]
      ? await supabase.from('serie_meta').update(meta).eq('id', idsM[0])
      : await supabase.from('serie_meta').insert(meta);
    if (gravado.error) {
      const message = gravado.error.message ?? '';
      throw semColuna(message) ? migracao() : erroDaMetaNoBanco(message, typeof meta.unidade === 'string' ? meta.unidade : null);
    }
  }
  const apagarA = acompanhamento ? idsA.slice(1) : idsA;
  const apagarM = meta ? idsM.slice(1) : idsM;
  if (apagarA.length > 0) {
    const { error } = await supabase.from('serie_acompanhamento').delete().in('id', apagarA);
    if (error) throw new Error(`serie_acompanhamento (${nome}): ${error.message}`);
  }
  if (apagarM.length > 0) {
    const { error } = await supabase.from('serie_meta').delete().in('id', apagarM);
    if (error) throw new Error(`serie_meta (${nome}): ${error.message}`);
  }
}

export async function saveTemporada(temporada: Omit<Temporada, 'createdAt'>): Promise<void> {
  if (!supabase) return;
  const nome = temporada.nome.trim();
  if (!nome) throw new Error('temporadas: nome vazio');
  let row: Record<string, unknown> = {
    id: temporada.id,
    user_id: temporada.userId,
    serie_id: temporada.serieId,
    nome,
    descricao: temporada.descricao?.trim() || null,
    foco_redes: normalizarRedesPostIt(temporada.focoRedes ?? []),
    ...(temporada.status ? { status: temporada.status } : {}),
    ...('arquivadaEm' in temporada ? { arquivada_em: temporada.arquivadaEm || null } : {}),
  };
  let arquivoPerdido = false;
  for (let tentativa = 0; tentativa < 6; tentativa += 1) {
    const { error } = await supabase.from('temporadas').upsert(row);
    if (!error) {
      // Meta e acompanhamento da wave ficam nas tabelas da série, não em colunas da temporada.
      await gravarOnda(temporada, nome);
      // Arquivou sem a coluna da data: o status gravou, mas a volta dos episódios para a série não tem data.
      if (arquivoPerdido) {
        throw new Error(`Para guardar a data do arquivo da temporada, aplique a migração ${MIGRACAO_EDITORIAL_RESTANTE}.`);
      }
      return;
    }
    const message = error.message ?? '';
    const ausente = ['arquivada_em', 'status', 'foco_redes', 'descricao'].find(coluna => isMissingNamedColumn(message, coluna) && coluna in row);
    if (!ausente) throw new Error(`temporadas: ${message}`);
    if (ausente === 'status' && row.status !== 'ativa') {
      throw new Error(`Para guardar o status da wave, aplique a migração ${MIGRACAO_SERIE_STATUS}.`);
    }
    if (ausente === 'arquivada_em' && row.arquivada_em != null) arquivoPerdido = true;
    const { [ausente]: _omitida, ...resto } = row;
    row = resto;
  }
  throw new Error('temporadas: não foi possível salvar');
}

export async function deleteTemporada(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('temporadas').delete().eq('id', id);
  if (error) throw new Error(`delete temporada: ${error.message}`);
}

const MIGRACAO_CLUBES = '20261112130000_clubes';

function erroDeClubeAusente(error: { code?: string; message?: string }): Error | null {
  if (!tabelaAusente(error)) return null;
  return new Error(`Para guardar o clube, aplique a migração ${MIGRACAO_CLUBES}.`);
}

export async function saveClube(clube: Clube): Promise<void> {
  if (!supabase) return;
  const nome = clube.nome.trim();
  if (!nome) throw new Error('clubes: nome vazio');
  const origem = clube.origem === 'catarse' || clube.origem === 'apoiase' ? clube.origem : 'outro';
  let row: Record<string, unknown> = {
    id: clube.id,
    user_id: clube.userId,
    nome,
    descricao: clube.descricao.trim() || null,
    cor: clube.cor,
    capa_url: clube.capaUrl?.trim() || null,
    origem,
    url: clube.url?.trim() || null,
    updated_at: new Date().toISOString(),
  };
  for (let tentativa = 0; tentativa < 4; tentativa += 1) {
    const { error } = await supabase.from('clubes').upsert(row);
    if (!error) return;
    const ausente = erroDeClubeAusente(error);
    if (ausente) throw ausente;
    const coluna = ['descricao', 'capa_url'].find(item => isMissingNamedColumn(error.message, item) && item in row);
    if (!coluna) throw new Error(`clubes: ${error.message}`);
    const { [coluna]: _omitida, ...resto } = row;
    row = resto;
  }
  throw new Error('clubes: não foi possível salvar');
}

export async function deleteClube(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('clubes').delete().eq('id', id);
  if (error) throw erroDeClubeAusente(error) ?? new Error(`delete clube: ${error.message}`);
}

export async function saveClubeConteudos(vinculos: readonly ClubeConteudo[]): Promise<void> {
  if (!supabase || vinculos.length === 0) return;
  let comPasta = true;
  for (let tentativa = 0; tentativa < 2; tentativa += 1) {
    const rows = vinculos.map(vinculo => ({
      id: vinculo.id,
      user_id: vinculo.userId,
      clube_id: vinculo.clubeId,
      content_id: vinculo.contentId,
      ordem: vinculo.ordem,
      ...(comPasta ? { pasta_id: vinculo.pastaId ?? null } : {}),
    }));
    const { error } = await supabase.from('clube_conteudos').upsert(rows);
    if (!error) return;
    if (comPasta && isMissingNamedColumn(error.message, 'pasta_id')) {
      comPasta = false;
      continue;
    }
    throw erroDeClubeAusente(error) ?? new Error(`clube_conteudos: ${error.message}`);
  }
}

export async function deleteClubeConteudo(clubeId: string, contentId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('clube_conteudos').delete().eq('clube_id', clubeId).eq('content_id', contentId);
  if (error && !tabelaAusente(error)) throw new Error(`clube_conteudos: ${error.message}`);
}

export async function deleteClubeConteudosDoConteudo(contentId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('clube_conteudos').delete().eq('content_id', contentId);
  if (error && !tabelaAusente(error)) throw new Error(`clube_conteudos: ${error.message}`);
}

export async function saveClubePasta(pasta: ClubePasta): Promise<void> {
  if (!supabase) return;
  const nome = pasta.nome.trim();
  if (!nome) throw new Error('clube_pastas: nome vazio');
  const { error } = await supabase.from('clube_pastas').upsert({
    id: pasta.id,
    user_id: pasta.userId,
    clube_id: pasta.clubeId,
    nome,
    ordem: pasta.ordem,
    updated_at: new Date().toISOString(),
  });
  if (error) throw erroDeClubeAusente(error) ?? new Error(`clube_pastas: ${error.message}`);
}

export async function deleteClubePasta(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('clube_pastas').delete().eq('id', id);
  if (error) throw erroDeClubeAusente(error) ?? new Error(`delete clube_pasta: ${error.message}`);
}

export async function saveClubeSeries(vinculos: readonly ClubeSerie[]): Promise<void> {
  if (!supabase || vinculos.length === 0) return;
  const rows = vinculos.map(vinculo => ({
    id: vinculo.id,
    user_id: vinculo.userId,
    clube_id: vinculo.clubeId,
    serie_id: vinculo.serieId,
    pasta_id: vinculo.pastaId,
    ordem: vinculo.ordem,
  }));
  const { error } = await supabase.from('clube_series').upsert(rows);
  if (error) throw erroDeClubeAusente(error) ?? new Error(`clube_series: ${error.message}`);
}

export async function deleteClubeSerie(clubeId: string, serieId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('clube_series').delete().eq('clube_id', clubeId).eq('serie_id', serieId);
  if (error && !tabelaAusente(error)) throw new Error(`clube_series: ${error.message}`);
}

export async function saveTema(tema: Omit<Tema, 'createdAt'>): Promise<void> {
  if (!supabase) return;
  const nome = tema.nome.trim().replace(/\s+/g, ' ');
  const { error } = await supabase.from('temas').upsert({
    id: tema.id,
    user_id: tema.userId,
    nome,
  });
  if (error) {
    if (isMissingTemasTable(error)) return;
    throw new Error(`temas: ${error.message}`);
  }
}

export async function updateTema(tema: Pick<Tema, 'id' | 'nome'> & { userId?: string }): Promise<void> {
  if (!supabase) return;
  const nome = tema.nome.trim().replace(/\s+/g, ' ');
  let query = supabase.from('temas').update({ nome, updated_at: new Date().toISOString() }).eq('id', tema.id);
  if (tema.userId) query = query.eq('user_id', tema.userId);
  const { error } = await query;
  if (error) {
    if (isMissingTemasTable(error)) return;
    throw new Error(`temas update: ${error.message}`);
  }
}

export async function deleteTema(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('temas').delete().eq('id', id);
  if (error) {
    if (isMissingTemasTable(error)) return;
    throw new Error(`temas delete: ${error.message}`);
  }
}

export async function mergeTemas(origemId: string, destinoId: string): Promise<number> {
  if (!supabase || !origemId || !destinoId || origemId === destinoId) return 0;
  const rpc = await supabase.rpc('mesclar_temas', {
    p_origem_id: origemId,
    p_destino_id: destinoId,
  });
  if (!rpc.error) {
    return typeof rpc.data === 'number' ? rpc.data : Number(rpc.data ?? 0);
  }
  const msg = rpc.error.message ?? '';
  const missingRpc = rpc.error.code === '42883' || rpc.error.code === 'PGRST202' || /could not find the function|does not exist/i.test(msg);
  if (!missingRpc) {
    if (isMissingTemasTable(rpc.error)) return 0;
    throw new Error(`mesclar_temas: ${msg}`);
  }
  // Fallback quando a migração da RPC ainda não foi aplicada.
  const { data: links, error: linksError } = await supabase
    .from('content_temas')
    .select('content_id')
    .eq('tema_id', origemId);
  if (linksError) {
    if (isMissingTemasTable(linksError)) return 0;
    throw new Error(`content_temas fetch: ${linksError.message}`);
  }
  const contentIds = [...new Set((links ?? []).map((r: Row) => String(r.content_id)).filter(Boolean))];
  if (contentIds.length > 0) {
    const { error: upsertError } = await supabase
      .from('content_temas')
      .upsert(
        contentIds.map(contentId => ({ content_id: contentId, tema_id: destinoId })),
        { onConflict: 'content_id,tema_id', ignoreDuplicates: true },
      );
    if (upsertError) throw new Error(`content_temas merge: ${upsertError.message}`);
  }
  await deleteTema(origemId);
  return contentIds.length;
}

export async function saveContentTemas(contentId: string, temaIds: readonly string[]): Promise<void> {
  if (!supabase) return;
  const unique = [...new Set(temaIds.filter(Boolean))];
  const { error } = await upsertEDepoisApagar(
    'content_temas',
    'content_id',
    contentId,
    unique.map(temaId => ({ content_id: contentId, tema_id: temaId })),
    'content_id,tema_id',
    'tema_id',
    unique,
  );
  if (error) {
    if (isMissingTemasTable(error)) return;
    throw new Error(`content_temas: ${error.message}`);
  }
}

export type DestinoFilhosConversao = 'bloquear' | 'mover_para_pai' | 'promover_series';

export interface ResultadoConversaoTipoSerie {
  serie_id: string;
  tipo_anterior: string | null;
  tipo_novo: string;
  parent_anterior: string | null;
  parent_novo: string | null;
  filhos_afetados: number;
  temporadas_preservadas: number;
  conteudos_preservados: number;
  log_id: string;
}

export async function converterTipoSerie(params: {
  serieId: string;
  novoTipo: 'familia' | 'serie' | 'quadro';
  novoParentId?: string | null;
  destinoFilhos?: DestinoFilhosConversao;
}): Promise<ResultadoConversaoTipoSerie | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('converter_tipo_serie', {
    p_serie_id: params.serieId,
    p_novo_tipo: params.novoTipo,
    p_novo_parent_id: params.novoParentId ?? null,
    p_destino_filhos: params.destinoFilhos ?? 'bloquear',
    p_origem: 'app',
  });
  if (error) throw new Error(`converter_tipo_serie: ${error.message}`);
  return data as ResultadoConversaoTipoSerie;
}
