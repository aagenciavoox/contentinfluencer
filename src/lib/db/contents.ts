import { supabase } from '../supabase.ts';
import { generateUUID } from '../../utils/uuid.ts';
import { aplicarLivros, livroIdsEfetivos } from '../livroIds.ts';
import { normalizeWritingMode, slidesHaveContent } from '../../features/contents/lib/carouselSlides.ts';
import { CONTENT_STATUS, normalizeContentStatus } from '../../features/contents/lib/contentPipeline.ts';
import { blocosTemConteudo, type YoutubeBloco } from '../../features/contents/lib/youtubeBlocos.ts';
import { getIdeaNotes } from '../../features/ideas/lib/ideaText.ts';
import {
  MIGRACAO_FORMATO_PUBLICACAO,
  type CarouselSlide,
  type Content,
  type ContentPlataforma,
  type Idea,
} from '../databaseTypes.ts';
import {
  currentUserId,
  isMissingLivroIdsColumn,
  isMissingNamedColumn,
  resolvePlatformIds,
  tabelaAusente,
  upsertEDepoisApagar,
  type Row,
} from './helpers.ts';
import {
  CarrosselMigracaoPendenteError,
  CONTENT_AGRUPAMENTO_COLUMNS,
  CONTENT_CLUBE_COLUMN,
  CONTENT_CONTAGEM_ORIGEM_COLUMNS,
  CONTENT_DERIVACAO_COLUMNS,
  CONTENT_ORDEM_EPISODIO_COLUMN,
  isMissingCarouselColumns,
  isMissingCreationColumn,
  isMissingCicloColumn,
  isMissingEdicaoColumns,
  isMissingFuncaoColumns,
  isMissingLegendaBaseColumn,
  isMissingMilestoneColumn,
  isMissingPropostaColumn,
  isMissingPublicacaoColumns,
  isMissingPublicationKindColumn,
  isMissingPublishTimeColumn,
  isMissingRecordingTimeColumn,
  isMissingWritingNotesColumn,
  isYoutubeModeRejected,
  MIGRACAO_EDITORIAL_RESTANTE,
  MIGRACAO_YOUTUBE_BLOCOS,
  MIGRACAO_YOUTUBE_LONGO,
  schemaFlags,
  YoutubeMigracaoPendenteError,
} from './schemaGuards.ts';

// ============================================================================
// CONTEÚDOS
// ============================================================================

export async function saveContent(
  content: Omit<Content, 'plataformas' | 'updatedAt' | 'deletedAt'>
): Promise<void> {
  if (!supabase) return;
  const livros = aplicarLivros(content);
  const bodyLoaded =
    content.script !== undefined || content.notes !== undefined || content.referencias !== undefined;
  let row: Record<string, unknown> = {
    id: content.id, user_id: content.userId, title: content.title,
    status: content.status, classificacao: content.classificacao,
    slot_type: content.slotType, series_id: content.seriesId,
    pilar_id: content.pilarId, look_id: content.lookId, cenario_id: content.cenarioId,
    biblioteca_item_id: livros.bibliotecaItemId,
    livro_ids: livros.livroIds,
    formato_visual: content.formatoVisual,
    energia_necessaria: content.energiaNecessaria, publish_date: content.publishDate,
    publish_time: content.publishTime,
    publish_date_enabled: content.publishDateEnabled ?? (content.publishDate != null),
    recording_date: content.recordingDate,
    ...(content.recordingTime !== undefined ? {recording_time: content.recordingTime} : {}),
    recorded_at: content.recordedAt,
    // Só grava o que veio carregado: sem o valor, o do servidor fica.
    ...(content.edicaoConcluidaEm !== undefined ? {edicao_concluida_em: content.edicaoConcluidaEm} : {}),
    ...(content.edicaoDispensada !== undefined ? {edicao_dispensada: content.edicaoDispensada} : {}),
    posted_at: content.postedAt,
    ...(content.statusEnteredAt !== undefined ? {status_entered_at: content.statusEnteredAt} : {}),
    recording_date_enabled: content.recordingDateEnabled ?? (content.recordingDate != null),
    link: content.link, script: content.script,
    // Listas leves não trazem os comentários: gravar `[]` apagaria os do servidor.
    ...(bodyLoaded ? {script_notes: content.scriptNotes} : {}),
    tags: content.tags,
    notes: content.notes, referencias: content.referencias,
    ...('origemConteudoId' in content ? {origem_conteudo_id: content.origemConteudoId ?? null} : {}),
    ...(content.tipoDerivacao !== undefined ? {tipo_derivacao: content.tipoDerivacao ?? null} : {}),
    ...(content.dependeDaOrigem !== undefined ? {depende_da_origem: content.dependeDaOrigem === true} : {}),
    ...(content.versaoVigente !== undefined ? {versao_vigente: content.versaoVigente !== false} : {}),
    ...(content.fluxoProducao !== undefined ? {fluxo_producao: content.fluxoProducao ?? null} : {}),
    ...('temporadaId' in content ? {temporada_id: content.temporadaId ?? null} : {}),
    ...('clubeId' in content ? {clube_id: content.seriesId ? null : (content.clubeId ?? null)} : {}),
    ...(content.ordemEpisodio !== undefined ? {ordem_episodio: content.ordemEpisodio} : {}),
    funcao: content.funcao ?? null,
    funcao_origem: content.funcaoOrigem ?? null,
    classificacao_congelada_em: content.classificacaoCongeladaEm ?? null,
    conta_na_grade: content.contaNaGrade ?? true,
    legenda_base: content.legendaBase ?? null,
    ...('contaNaGradeOrigem' in content ? {conta_na_grade_origem: content.contaNaGradeOrigem ?? null} : {}),
    ...('pilarOrigem' in content ? {pilar_origem: content.pilarOrigem ?? null} : {}),
    ...('scriptOrigem' in content ? {script_origem: content.scriptOrigem ?? null} : {}),
    ...('redeReferenciaCongeladaId' in content
      ? {rede_referencia_congelada_id: content.redeReferenciaCongeladaId ?? null}
      : {}),
    ...(content.writingNotes !== undefined ? {writing_notes: content.writingNotes} : {}),
    // Só grava o que veio carregado: lista leve não traz as telas e não pode apagá-las.
    ...(content.writingMode !== undefined ? {writing_mode: content.writingMode} : {}),
    ...(content.carouselSlides !== undefined ? {carousel_slides: content.carouselSlides} : {}),
    ...(content.proposta !== undefined ? {proposta: content.proposta} : {}),
    ...(content.youtubeTitulo !== undefined ? {youtube_titulo: content.youtubeTitulo} : {}),
    ...(content.youtubeDescricao !== undefined ? {youtube_descricao: content.youtubeDescricao} : {}),
    ...(content.youtubeBlocos !== undefined ? {youtube_blocos: content.youtubeBlocos} : {}),
    archived_at: content.archivedAt ?? null,
    legacy_idea_id: content.legacyIdeaId ?? null,
    updated_at: new Date().toISOString(),
  };

  // Sem a migração do carrossel, o resto do roteiro é salvo e o carrossel avisa que não foi.
  let carouselDropped = false;
  // Sem a migração do YouTube, o roteiro fica salvo como Texto (o texto é o mesmo) e avisa.
  let youtubeDropped = false;
  let youtubeLongoDropped = false;
  let youtubeBlocosDropped = false;

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const {error} = await supabase.from('contents').upsert(row);
    if (!error) {
      if (carouselDropped) throw new CarrosselMigracaoPendenteError();
      if (youtubeDropped) throw new YoutubeMigracaoPendenteError();
      if (youtubeBlocosDropped) {
        throw new Error(`Para guardar os blocos do YouTube longo, aplique a migração ${MIGRACAO_YOUTUBE_BLOCOS}. O resto do roteiro foi salvo.`);
      }
      if (youtubeLongoDropped) {
        throw new Error(`Para guardar título e descrição do YouTube longo, aplique a migração ${MIGRACAO_YOUTUBE_LONGO}. O resto do roteiro foi salvo.`);
      }
      return;
    }

    if (isYoutubeModeRejected(error) && row.writing_mode === 'youtube') {
      schemaFlags.contentYoutubeColumnsAvailable = false;
      youtubeDropped = true;
      row = {...row, writing_mode: 'texto'};
      continue;
    }

    if (isMissingPropostaColumn(error) && 'proposta' in row) {
      schemaFlags.contentYoutubeColumnsAvailable = false;
      youtubeDropped = youtubeDropped || (typeof row.proposta === 'string' && row.proposta.trim().length > 0);
      const {proposta: _proposta, ...rowWithoutProposta} = row;
      row = rowWithoutProposta;
      continue;
    }

    if (isMissingNamedColumn(error.message ?? '', 'youtube_blocos') && 'youtube_blocos' in row) {
      youtubeBlocosDropped = youtubeBlocosDropped || blocosTemConteudo(row.youtube_blocos as YoutubeBloco[] | null);
      const {youtube_blocos: _blocos, ...rowWithoutBlocos} = row;
      row = rowWithoutBlocos;
      continue;
    }

    if (isMissingNamedColumn(error.message ?? '', 'youtube_titulo') && 'youtube_titulo' in row) {
      youtubeLongoDropped = youtubeLongoDropped
        || (typeof row.youtube_titulo === 'string' && row.youtube_titulo.trim().length > 0);
      const {youtube_titulo: _titulo, ...rowWithoutTitulo} = row;
      row = rowWithoutTitulo;
      continue;
    }

    if (isMissingNamedColumn(error.message ?? '', 'youtube_descricao') && 'youtube_descricao' in row) {
      youtubeLongoDropped = youtubeLongoDropped
        || (typeof row.youtube_descricao === 'string' && row.youtube_descricao.trim().length > 0);
      const {youtube_descricao: _descricao, ...rowWithoutDescricao} = row;
      row = rowWithoutDescricao;
      continue;
    }

    if (isMissingCarouselColumns(error) && ('writing_mode' in row || 'carousel_slides' in row)) {
      schemaFlags.contentCarouselColumnsAvailable = false;
      const slides = row.carousel_slides;
      carouselDropped = row.writing_mode === 'carrossel'
        || (Array.isArray(slides) && slidesHaveContent(slides as CarouselSlide[]));
      const {writing_mode: _writingMode, carousel_slides: _carouselSlides, ...rowWithoutCarousel} = row;
      row = rowWithoutCarousel;
      continue;
    }

    if (isMissingLivroIdsColumn(error) && 'livro_ids' in row) {
      const {livro_ids: _livroIds, ...rowWithoutLivroIds} = row;
      row = rowWithoutLivroIds;
      continue;
    }

    if (isMissingNamedColumn(error.message ?? '', 'status_entered_at') && 'status_entered_at' in row) {
      const {status_entered_at: _statusEnteredAt, ...rowWithoutStatusEntered} = row;
      row = rowWithoutStatusEntered;
      continue;
    }

    if (isMissingEdicaoColumns(error) && ('edicao_concluida_em' in row || 'edicao_dispensada' in row)) {
      const {edicao_concluida_em: _edicaoConcluidaEm, edicao_dispensada: _edicaoDispensada, ...rowWithoutEdicao} = row;
      row = rowWithoutEdicao;
      continue;
    }

    if (isMissingLegendaBaseColumn(error) && 'legenda_base' in row) {
      const {legenda_base: _legendaBase, ...rowWithoutLegendaBase} = row;
      row = rowWithoutLegendaBase;
      continue;
    }

    const missingContagem = CONTENT_CONTAGEM_ORIGEM_COLUMNS.find(column =>
      column in row && !!error.message && isMissingNamedColumn(error.message, column),
    );
    if (missingContagem) {
      const {[missingContagem]: _removed, ...rowWithoutContagem} = row;
      row = rowWithoutContagem;
      continue;
    }

    const missingAgrupamento = CONTENT_AGRUPAMENTO_COLUMNS.find(column =>
      column in row && !!error.message && isMissingNamedColumn(error.message, column),
    );
    if (missingAgrupamento) {
      const {[missingAgrupamento]: _removed, ...rowWithoutAgrupamento} = row;
      row = rowWithoutAgrupamento;
      continue;
    }

    const missingDerivacao = CONTENT_DERIVACAO_COLUMNS.find(column =>
      column in row && !!error.message && isMissingNamedColumn(error.message, column),
    );
    if (missingDerivacao) {
      const {[missingDerivacao]: _removed, ...rowWithoutDerivacao} = row;
      row = rowWithoutDerivacao;
      continue;
    }

    if (CONTENT_ORDEM_EPISODIO_COLUMN in row && !!error.message && isMissingNamedColumn(error.message, CONTENT_ORDEM_EPISODIO_COLUMN)) {
      const {[CONTENT_ORDEM_EPISODIO_COLUMN]: _ordem, ...rowWithoutOrdem} = row;
      row = rowWithoutOrdem;
      continue;
    }

    if (CONTENT_CLUBE_COLUMN in row && !!error.message && isMissingNamedColumn(error.message, CONTENT_CLUBE_COLUMN)) {
      const {[CONTENT_CLUBE_COLUMN]: _clube, ...rowWithoutClube} = row;
      row = rowWithoutClube;
      continue;
    }

    if (isMissingFuncaoColumns(error) && (
      'funcao' in row || 'funcao_origem' in row || 'classificacao_congelada_em' in row || 'conta_na_grade' in row
    )) {
      const {
        funcao: _funcao,
        funcao_origem: _funcaoOrigem,
        classificacao_congelada_em: _classificacaoCongeladaEm,
        conta_na_grade: _contaNaGrade,
        ...rowWithoutFuncao
      } = row;
      row = rowWithoutFuncao;
      continue;
    }

    if (isMissingWritingNotesColumn(error)) {
      const {writing_notes: _writingNotes, ...rowWithoutWritingNotes} = row;
      row = rowWithoutWritingNotes;
      continue;
    }

    if (isMissingCreationColumn(error)) {
      const {
        archived_at: _archivedAt,
        legacy_idea_id: _legacyIdeaId,
        ...rowWithoutCreationColumns
      } = row;
      row = rowWithoutCreationColumns;
      continue;
    }

    if (isMissingMilestoneColumn(error)) {
      const {
        recorded_at: _recordedAt,
        posted_at: _postedAt,
        ...rowWithoutMilestones
      } = row;
      row = rowWithoutMilestones;
      continue;
    }

    if (isMissingPublishTimeColumn(error)) {
      const {publish_time: _publishTime, ...rowWithoutPublishTime} = row;
      row = rowWithoutPublishTime;
      continue;
    }

    if (isMissingRecordingTimeColumn(error) && 'recording_time' in row) {
      const {recording_time: _recordingTime, ...rowWithoutRecordingTime} = row;
      row = rowWithoutRecordingTime;
      continue;
    }

    throw new Error(`contents: ${error.message}`);
  }

  throw new Error('contents: schema compatibility retries exhausted');
}

export async function saveContentPlataformas(
  contentId: string,
  plataformas: ContentPlataforma[]
): Promise<void> {
  if (!supabase) return;
  const client = supabase;

  const {data: existing, error: existingError} = await supabase
    .from('content_plataformas')
    .select('id')
    .eq('content_id', contentId);
  if (existingError) throw new Error(`content_plataformas list: ${existingError.message}`);

  const existingIds = new Set((existing || []).map((row: Row) => String(row.id)));
  const withIds = plataformas.map(plataforma => ({
    ...plataforma,
    id: plataforma.id?.trim() ? plataforma.id : generateUUID(),
  }));

  if (withIds.length > 0) {
    const platformIds = await resolvePlatformIds(withIds.map(plataforma => plataforma.platformId));
    const rows = withIds.map(plataforma => ({
      id: plataforma.id,
      content_id: contentId,
      platform_id: platformIds.get(plataforma.platformId),
      legenda: plataforma.legenda,
      hashtags: plataforma.hashtags,
      publish_date: plataforma.publishDate,
      publish_time: plataforma.publishTime,
      publish_date_enabled: plataforma.publishDateEnabled ?? (plataforma.publishDate != null),
      publication_kind: plataforma.publicationKind ?? 'post',
      ciclo: plataforma.ciclo ?? (plataforma.publicationKind === 'repost' ? 2 : 1),
      status: plataforma.status === 'agendada' ? 'prevista' : (plataforma.status ?? 'prevista'),
      realizada_manual_em: plataforma.realizadaManualEm ?? null,
      realizada_api_em: plataforma.realizadaApiEm ?? null,
      post_codigo: plataforma.postCodigo ?? null,
      post_url: plataforma.postUrl ?? null,
      legenda_propria: plataforma.legendaPropria ?? false,
      conta_na_grade: plataforma.contaNaGrade ?? true,
      formato_publicacao: plataforma.formatoPublicacao ?? null,
      updated_at: new Date().toISOString(),
    })).filter(
      (row): row is typeof row & {platform_id: string} => typeof row.platform_id === 'string',
    );

    let includePublicacao = true;
    let includeKind = true;
    let includeCiclo = true;
    let includeTime = true;
    let includeFormato = true;
    let saved = rows.length === 0;

    const upsertRows = async (payload: Array<Record<string, unknown>>) => {
      const {error} = await client.from('content_plataformas').upsert(payload);
      return error;
    };

    for (let attempt = 0; attempt < 8 && !saved; attempt += 1) {
      const payload = rows.map(row => {
        const next: Record<string, unknown> = {...row};
        if (!includePublicacao) {
          delete next.status;
          delete next.realizada_manual_em;
          delete next.realizada_api_em;
          delete next.post_codigo;
          delete next.post_url;
          delete next.legenda_propria;
          delete next.conta_na_grade;
          delete next.updated_at;
        }
        if (!includeKind) delete next.publication_kind;
        if (!includeCiclo) delete next.ciclo;
        if (!includeTime) delete next.publish_time;
        if (!includeFormato) delete next.formato_publicacao;
        return next;
      });
      const error = await upsertRows(payload);
      if (!error) {
        saved = true;
        break;
      }
      if (includePublicacao && isMissingPublicacaoColumns(error)) {
        includePublicacao = false;
        continue;
      }
      if (includeKind && isMissingPublicationKindColumn(error)) {
        includeKind = false;
        continue;
      }
      if (includeCiclo && isMissingCicloColumn(error)) {
        includeCiclo = false;
        continue;
      }
      if (includeTime && isMissingPublishTimeColumn(error)) {
        includeTime = false;
        continue;
      }
      if (includeFormato && isMissingNamedColumn(error.message ?? '', 'formato_publicacao')) {
        // Shorts ou vídeo longo escolhido sem a coluna não pode parecer salvo.
        if (rows.some(row => row.formato_publicacao != null)) {
          includeFormato = false;
          const semFormato = rows.map(({formato_publicacao: _formato, ...row}) => row);
          await upsertRows(semFormato);
          throw new Error(`Para guardar Shorts ou vídeo longo, aplique a migração ${MIGRACAO_FORMATO_PUBLICACAO}.`);
        }
        includeFormato = false;
        continue;
      }
      // Stories escolhido antes da regra nova do banco: não pode parecer salvo.
      if (includeFormato && /formato_publicacao_check/i.test(error.message ?? '') && rows.some(row => row.formato_publicacao === 'stories')) {
        throw new Error(`Para publicar como Stories, aplique a migração ${MIGRACAO_EDITORIAL_RESTANTE}.`);
      }
      throw new Error(`content_plataformas: ${error.message}`);
    }

    if (!saved) throw new Error('content_plataformas: schema compatibility retries exhausted');
  }

  const incomingIds = new Set(withIds.map(plataforma => plataforma.id));
  const removedIds = [...existingIds].filter(id => !incomingIds.has(id));
  if (removedIds.length > 0) {
    const {error: deleteError} = await supabase
      .from('content_plataformas')
      .delete()
      .in('id', removedIds);
    if (deleteError) throw new Error(`content_plataformas delete: ${deleteError.message}`);
  }
}

export async function deleteContent(id: string): Promise<void> {
  if (!supabase) return;
  const deletedAt = new Date().toISOString();
  const { error } = await supabase.from('contents')
    .update({deleted_at: deletedAt, updated_at: deletedAt})
    .eq('id', id)
    .is('deleted_at', null);
  if (error) throw new Error(`delete content: ${error.message}`);
}

/**
 * Move e reordena episódios numa operação só do banco (função mover_episodios, migration
 * 20261102230000). Tudo ou nada: se algo falhar, nenhuma linha muda.
 * - conteudos: só série, temporada e pilar/objetivo (com a origem) de cada um; textos, datas,
 *   publicações e etapa não vão.
 * - ordem: ids na nova ordem; grava só ordem_episodio (sem updated_at).
 */
export async function moverEpisodios(conteudos: readonly Content[], ordem: readonly string[] | null): Promise<void> {
  if (!supabase) return;
  const p_itens = conteudos.map(content => ({
    id: content.id,
    series_id: content.seriesId ?? null,
    temporada_id: content.temporadaId ?? null,
    pilar_id: content.pilarId ?? null,
    pilar_origem: content.pilarOrigem ?? null,
    funcao: content.funcao ?? null,
    funcao_origem: content.funcaoOrigem ?? null,
  }));
  const {error} = await supabase.rpc('mover_episodios', {p_itens, p_ordem: ordem ? [...ordem] : null});
  if (error) throw new Error(`mover episodios: ${error.message}`);
}

let moverEpisodiosDisponivel: Promise<boolean> | null = null;

/**
 * Confere uma vez se o banco já tem mover_episodios. Chamar sem itens não grava nada.
 * Função inexistente (PGRST202/42883) ou falha de rede = indisponível: setas e ações em massa ficam desligadas.
 * Outro erro (ex.: sessão ainda não pronta) prova que a função existe.
 */
export function verificarMoverEpisodios(): Promise<boolean> {
  if (!supabase) return Promise.resolve(false);
  const client = supabase;
  moverEpisodiosDisponivel ??= Promise.resolve(client.rpc('mover_episodios', {p_itens: [], p_ordem: null}))
    .then(({error}) => !error || !['PGRST202', '42883'].includes(error.code ?? ''))
    .catch(() => false);
  return moverEpisodiosDisponivel;
}

export async function restoreContent(id: string, userId: string): Promise<void> {
  if (!supabase) return;
  const {error} = await supabase
    .from('contents')
    .update({deleted_at: null, updated_at: new Date().toISOString()})
    .eq('id', id)
    .eq('user_id', userId)
    .not('deleted_at', 'is', null);
  if (error) throw new Error(`restore content: ${error.message}`);
}

export async function permanentlyDeleteContent(id: string, userId: string): Promise<void> {
  if (!supabase) return;
  const {error} = await supabase
    .from('contents')
    .delete()
    .eq('id', id)
    .eq('user_id', userId)
    .not('deleted_at', 'is', null);
  if (error) throw new Error(`permanently delete content: ${error.message}`);
}

export async function emptyContentTrash(userId: string): Promise<number> {
  if (!supabase) return 0;
  const {data, error} = await supabase
    .from('contents')
    .delete()
    .eq('user_id', userId)
    .not('deleted_at', 'is', null)
    .select('id');
  if (error) throw new Error(`empty content trash: ${error.message}`);
  return data?.length ?? 0;
}

// ============================================================================
// IDEIAS
// ============================================================================

export async function saveIdea(idea: Omit<Idea, 'createdAt'>): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('ideas').upsert({
    id: idea.id,
    user_id: idea.userId,
    title: idea.title,
    notes: idea.notes,
    text: idea.text,
    pilar_id: idea.pilarId,
    series_id: idea.seriesId, origem_id: idea.origemId,
    promoted_to_content_id: idea.promotedToContentId,
    demoted_from_content_id: idea.demotedFromContentId,
    archived: idea.archived,
  });
  if (error) throw new Error(`ideas: ${error.message}`);
}

export async function deleteIdea(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('ideas').delete().eq('id', id);
  if (error) throw new Error(`delete idea: ${error.message}`);
}
