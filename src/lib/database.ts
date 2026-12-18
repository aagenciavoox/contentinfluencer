import { supabase } from './supabase.ts';
import { getIdeaNotes } from '../features/ideas/lib/ideaText.ts';
import { hydrateIdeasFromDemotedContents } from '../features/ideas/lib/hydrateIdeasFromDemotedContents.ts';
import { DEFAULT_EDITORIAL_SETTINGS } from '../features/editorial/lib/editorialSettings.ts';
import { comCoresDaSerie } from '../features/settings/lib/serieColors.ts';
import type { AppData, AppDataDomain, Content, Idea, RecordingBlock } from './databaseTypes.ts';
export {
  MIGRACAO_FORMATO_PUBLICACAO,
  normalizeFormatoList,
  normalizeProjetoTipo,
  readFormatoList,
  unidadeProgressoDoItem,
} from './databaseTypes.ts';
export type {
  RedeSocial,
  ConexaoStatus,
  ContaConexao,
  Platform,
  DnaVoz,
  PilarPlataforma,
  Pilar,
  SeriePlataforma,
  FuncaoEditorial,
  FuncaoPadraoSerie,
  SerieTipoAgrupamento,
  ModoSequenciaSerie,
  FuncaoOrigem,
  PilarOrigem,
  ScriptOrigem,
  ContaNaGradeOrigem,
  EnergiaNivel,
  Serie,
  StatusSerie,
  ClubeOrigem,
  Clube,
  ClubePasta,
  ClubeSerie,
  ClubeConteudo,
  Temporada,
  Tema,
  Cenario,
  Look,
  BibliotecaGenero,
  Anotacao,
  BibliotecaItem,
  BookProgress,
  BibliotecaUnidadeProgresso,
  BibliotecaProgressoEvento,
  BibliotecaItemMeta,
  ScriptNoteReply,
  ScriptNote,
  WritingMode,
  CarouselImageRef,
  CarouselSlide,
  PublicationKind,
  PublicacaoStatus,
  ContentPlataforma,
  FormatoEscolhidoNaPublicacao,
  Content,
  Idea,
  ProjetoEtapa,
  ProjetoLivro,
  Projeto,
  RecordingBlockContent,
  RecordingBlock,
  TemplateBloco,
  Template,
  PlanoLeituraEvento,
  AgendaItem,
  PlanejamentoPostIt,
  GoldenRule,
  MetricaOrigem,
  ContentMetric,
  ContaMetrica,
  PeriodoAnalise,
  PostingTimeEntry,
  AppData,
  AppDataDomain,
} from './databaseTypes.ts';
export { BlogMigracaoPendenteError, MIGRACAO_CARROSSEL_BLOG } from './db/helpers.ts';
export {
  CarrosselMigracaoPendenteError,
  isCarouselStorageAvailable,
  isYoutubeStorageAvailable,
  MIGRACAO_CONTAS,
  MIGRACAO_YOUTUBE_BLOCOS,
  YoutubeMigracaoPendenteError,
} from './db/schemaGuards.ts';
export * from './db/library.ts';
export * from './db/projects.ts';
export * from './db/production.ts';
export * from './db/editorial.ts';
export * from './db/contents.ts';
export * from './db/queries.ts';
export * from './db/settings.ts';

import { currentUserId, isMissingNamedColumn, tabelaAusente, type Row } from './db/helpers.ts';
import { isMissingCreationColumn, isMissingTemasTable } from './db/schemaGuards.ts';
import { anexarProgressoEventos } from './db/library.ts';
import { lerTemporadas } from './db/editorial.ts';
import { fetchContentsByIds } from './db/queries.ts';
import {
  assertQuerySuccess,
  CONTENT_SUMMARY_LIMIT,
  fetchPreferences,
  mapContentWithPlatforms,
  mp,
  runContentScheduleSelect,
  withTemaIds,
} from './db/mappers.ts';
import {
  cienteDaLinha,
  COLUNAS_FAIXA_GERAL,
  editorialDasLinhas,
  lembrarGravadoPorConta,
  lerEditorialComColunasOpcionais,
  lerSeriesComAcompanhamento,
  linhasDeTabelaNova,
  visaoDaLinha,
} from './db/settings.ts';

/** Carregado logo após login — cobre dashboard e navegação inicial sem segunda rodada. */
export const CRITICAL_BOOTSTRAP_DOMAINS: AppDataDomain[] = [
  'bootstrap',
  'production',
  // Lista leve completa (~200 itens): evita segundo fetch em Criação/Calendário/Gravação.
  'content',
];

/** Domínios úteis, mas que não bloqueiam a primeira pintura do shell. */
export const DEFERRED_BOOTSTRAP_DOMAINS: AppDataDomain[] = [
  'ideas',
  'projects',
  'agenda',
  'rules',
];

export const BOOTSTRAP_DATA_DOMAINS: AppDataDomain[] = [
  ...CRITICAL_BOOTSTRAP_DOMAINS,
  ...DEFERRED_BOOTSTRAP_DOMAINS,
];


// ============================================================================
// HELPERS
// ============================================================================

function empty(): AppData {
  return {
    platforms: [], preferences: {}, dnaVoz: null, pilares: [], series: [], temas: [],
    temporadas: [],
    clubes: [],
    clubeConteudos: [],
    clubePastas: [],
    clubeSeries: [],
    cenarios: [], looks: [], bibliotecaGeneros: [], bibliotecaItems: [],
    contents: [], ideas: [], projetos: [], recordingBlocks: [], templates: [],
    agendaItems: [], postIts: [], goldenRules: [], contentMetrics: [],
    contasMetricas: [], periodosAnalise: [], postingTimeEntries: [],
    editorial: DEFAULT_EDITORIAL_SETTINGS,
    editorialVisao: null,
  };
}


// ============================================================================
// FETCH
// ============================================================================

export async function fetchAllData(): Promise<AppData> {
  return {
    ...empty(),
    ...(await fetchDataDomains([
      'bootstrap',
      'content',
      'ideas',
      'library',
      'projects',
      'recording',
      'templates',
      'agenda',
      'planejamento',
      'analytics',
      'rules',
      'voice',
      'production',
    ])),
  };
}

export async function fetchDataDomains(
  domains: readonly AppDataDomain[],
  userId?: string | null,
): Promise<Partial<AppData>> {
  if (!supabase) return empty();
  const client = supabase;
  const uid = userId ?? (await currentUserId());
  if (!uid) return empty();
  const requested = new Set(domains);
  const payload: Partial<AppData> = {};

  // As contas vêm no bootstrap. Os vínculos usam o id, então os outros domínios não precisam delas.
  const platformsPromise = requested.has('bootstrap')
    ? supabase.from('platforms').select('*').or(`user_id.is.null,user_id.eq.${uid}`)
    : null;

  const tasks: Promise<void>[] = [];

  if (requested.has('bootstrap')) {
    tasks.push((async () => {
      const [platformsResult, preferences, contaResult, visaoResult, destinosResult, limitesResult, decisoesResult, ajustesResult, vigenciasResult, metasContaResult, pausasResult, excecoesResult, cientesResult] = await Promise.all([
        platformsPromise!,
        fetchPreferences(uid),
        supabase.from('editorial_conta').select('*').eq('user_id', uid).maybeSingle(),
        supabase.from('editorial_visao').select('*').eq('user_id', uid).maybeSingle(),
        supabase.from('editorial_destino_padrao').select('platform_id').eq('user_id', uid),
        supabase.from('editorial_limite_hashtag').select('platform_id, limite').eq('user_id', uid),
        supabase.from('decisao_periodo').select('*').eq('user_id', uid),
        supabase.from('ajuste_semana').select('decisao_id, inicio, fim, limite').eq('user_id', uid),
        lerEditorialComColunasOpcionais('editorial_vigencia', 'vigente_desde, limite_semanal, proporcao_funcoes', COLUNAS_FAIXA_GERAL, uid),
        lerEditorialComColunasOpcionais('editorial_conta_meta', 'platform_id, vigente_desde, limite_semanal, proporcao_funcoes, parcelas_formato', ['minimo_semanal', 'maximo_semanal', 'faixas_formato'], uid),
        supabase.from('editorial_pausa').select('id, inicio, fim, escopo, platform_id, serie_id, nota').eq('user_id', uid),
        supabase.from('concentracao_excecao').select('id, tipo, alvo_id, platform_id, inicio, fim, nota').eq('user_id', uid),
        supabase.from('editorial_aviso_ciente').select('semana_inicio, tipo, platform_id, formato, nota').eq('user_id', uid),
      ]);
      const platforms = assertQuerySuccess('platforms fetch', platformsResult) || [];
      payload.platforms = platforms.map(mp.platform);
      payload.preferences = preferences;
      payload.editorial = editorialDasLinhas(
        assertQuerySuccess('editorial_conta fetch', contaResult),
        assertQuerySuccess('editorial_destino_padrao fetch', destinosResult) || [],
        assertQuerySuccess('editorial_limite_hashtag fetch', limitesResult) || [],
        assertQuerySuccess('decisao_periodo fetch', decisoesResult) || [],
        assertQuerySuccess('ajuste_semana fetch', ajustesResult) || [],
        // Sem a migração 20261030130000 a tabela não existe: conta com os valores de hoje.
        vigenciasResult.error ? [] : (vigenciasResult.data || []),
        // Sem a migração 20261103120000 as tabelas não existem: nada por conta, sem pausas nem exceções.
        // Outro erro para o carregamento: lida vazia, a próxima gravação apagaria o que está no banco.
        {
          metasContas: linhasDeTabelaNova('editorial_conta_meta fetch', metasContaResult),
          pausas: linhasDeTabelaNova('editorial_pausa fetch', pausasResult),
          excecoes: linhasDeTabelaNova('concentracao_excecao fetch', excecoesResult),
        },
      );
      payload.editorial = {
        ...payload.editorial,
        avisosCientes: linhasDeTabelaNova('editorial_aviso_ciente fetch', cientesResult).flatMap(cienteDaLinha),
      };
      lembrarGravadoPorConta(uid, payload.editorial);
      payload.editorialVisao = visaoDaLinha(assertQuerySuccess('editorial_visao fetch', visaoResult));
    })());
  }

  if (requested.has('voice')) {
    tasks.push((async () => {
      const dnaVozRow = assertQuerySuccess(
        'dna_voz fetch',
        await supabase.from('dna_voz').select('*').eq('user_id', uid).maybeSingle(),
      );
      payload.dnaVoz = dnaVozRow ? mp.dnaVoz(dnaVozRow) : null;
    })());
  }

  if (requested.has('production')) {
    tasks.push((async () => {
      const [
        pilaresResult,
        seriesResult,
        cenariosResult,
        looksResult,
        temasResult,
        temporadasResult,
        clubesResult,
        vinculosResult,
        pastasResult,
        seriesDoClubeResult,
      ] = await Promise.all([
        supabase.from('pilares').select('*, pilar_plataformas(*)').eq('user_id', uid).is('deleted_at', null),
        lerSeriesComAcompanhamento(client, uid),
        supabase.from('cenarios').select('*').eq('user_id', uid).is('deleted_at', null),
        supabase.from('looks').select('*').eq('user_id', uid).is('deleted_at', null).order('numero'),
        supabase.from('temas').select('id, user_id, nome, created_at').eq('user_id', uid).order('nome'),
        lerTemporadas(uid),
        supabase.from('clubes').select('*').eq('user_id', uid).order('nome'),
        supabase.from('clube_conteudos').select('*').eq('user_id', uid).order('ordem'),
        supabase.from('clube_pastas').select('*').eq('user_id', uid).order('ordem'),
        supabase.from('clube_series').select('*').eq('user_id', uid).order('ordem'),
      ]);
      const pilaresRows = assertQuerySuccess('pilares fetch', pilaresResult) || [];
      const seriesRows = assertQuerySuccess('series fetch', seriesResult) || [];
      payload.pilares = pilaresRows.map((row: Row) => ({
        ...mp.pilar(row),
        plataformas: (row.pilar_plataformas || []).map((p: Row) => ({
          pilarId: p.pilar_id,
          platformId: String(p.platform_id),
          hashtags: p.hashtags || '',
          melhoresDias: Array.isArray(p.melhores_dias)
            ? p.melhores_dias.filter((day: number) => day >= 0 && day <= 6)
            : [],
          janelaHorarioInicio: p.janela_inicio ?? null,
          janelaHorarioFim: p.janela_fim ?? null,
        })),
      }));
      // Quadro com "Usar da série" mostra a cor atual da série.
      payload.series = comCoresDaSerie(seriesRows.map((row: Row) => mp.serie(row)));
      payload.cenarios = (assertQuerySuccess('cenarios fetch', cenariosResult) || []).map(mp.cenario);
      payload.looks = (assertQuerySuccess('looks fetch', looksResult) || []).map(mp.look);

      if (temasResult.error && isMissingTemasTable(temasResult.error)) {
        payload.temas = [];
      } else {
        payload.temas = (assertQuerySuccess('temas fetch', temasResult) || []).map(mp.tema);
      }

      const temporadasErro = temporadasResult.error?.message ?? '';
      if (temporadasErro && /temporadas/i.test(temporadasErro) && /does not exist|Could not find the table/i.test(temporadasErro)) {
        payload.temporadas = [];
      } else {
        payload.temporadas = (assertQuerySuccess('temporadas fetch', temporadasResult) || []).map(mp.temporada);
      }

      payload.clubes = linhasDeTabelaNova('clubes fetch', clubesResult).map(mp.clube);
      payload.clubeConteudos = linhasDeTabelaNova('clube_conteudos fetch', vinculosResult).map(mp.clubeConteudo);
      payload.clubePastas = linhasDeTabelaNova('clube_pastas fetch', pastasResult).map(mp.clubePasta);
      payload.clubeSeries = linhasDeTabelaNova('clube_series fetch', seriesDoClubeResult).map(mp.clubeSerie);
    })());
  }

  if (requested.has('library') || requested.has('library-generos')) {
    tasks.push((async () => {
      const generosPromise = supabase.from('biblioteca_generos').select('*').eq('user_id', uid).order('nome');
      if (!requested.has('library')) {
        const generosResult = await generosPromise;
        payload.bibliotecaGeneros = (assertQuerySuccess('biblioteca_generos fetch', generosResult) || []).map(mp.genero);
        return;
      }

      const [generosResult, bibliotecaResult] = await Promise.all([
        generosPromise,
        supabase.from('biblioteca_items')
          .select('*, item_generos(genero_id, biblioteca_generos(nome)), anotacoes(*)')
          .eq('user_id', uid).is('deleted_at', null)
          .order('created_at', { ascending: false }),
      ]);
      payload.bibliotecaGeneros = (assertQuerySuccess('biblioteca_generos fetch', generosResult) || []).map(mp.genero);
      const items = (assertQuerySuccess('biblioteca_items fetch', bibliotecaResult) || []).map(mp.bibliotecaItem);
      payload.bibliotecaItems = await anexarProgressoEventos(uid, items);
    })());
  }

  if (requested.has('content') || requested.has('content-summary') || requested.has('content-schedule')) {
    tasks.push((async () => {
      const buildDomainContentsRequest = (
        select: string,
        includeArchiveFilter = true,
      ) => {
        let domainQuery = client.from('contents')
          .select(select)
          .eq('user_id', uid)
          .is('deleted_at', null)
          .order('created_at', { ascending: false });

        if (includeArchiveFilter) {
          domainQuery = domainQuery.is('archived_at', null);
        }

        if (
          requested.has('content-summary')
          && !requested.has('content')
          && !requested.has('content-schedule')
        ) {
          domainQuery = domainQuery.limit(CONTENT_SUMMARY_LIMIT);
        }

        return domainQuery;
      };

      let contentsResult = await runContentScheduleSelect<Row[]>(
        'contents fetch',
        buildDomainContentsRequest,
      );
      if (contentsResult.error && isMissingCreationColumn(contentsResult.error)) {
        contentsResult = await runContentScheduleSelect<Row[]>(
          'contents fetch',
          select => buildDomainContentsRequest(select, false),
        );
      }
      const contentsRows = assertQuerySuccess('contents fetch', contentsResult) || [];
      payload.contents = await withTemaIds(
        contentsRows.map((row: Row) => mapContentWithPlatforms(row)),
      );
    })());
  }

  if (requested.has('ideas')) {
    tasks.push((async () => {
      const ideas = (assertQuerySuccess(
        'ideas fetch',
        await supabase.from('ideas').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
      ) || []).map(mp.idea);

      const demotedContentIds = ideas
        .filter(idea => idea.demotedFromContentId && !getIdeaNotes(idea).trim())
        .map(idea => idea.demotedFromContentId as string);

      if (demotedContentIds.length === 0) {
        payload.ideas = ideas;
        return;
      }

      const demotedContents = await fetchContentsByIds(uid, demotedContentIds, {includeDeleted: true});
      payload.ideas = hydrateIdeasFromDemotedContents(ideas, demotedContents);
    })());
  }

  if (requested.has('projects')) {
    tasks.push((async () => {
      payload.projetos = (assertQuerySuccess(
        'projetos fetch',
        await supabase.from('projetos')
          .select('*, projeto_etapas(*), projeto_conteudos(content_id), projeto_livros(*)')
          .eq('user_id', uid).is('deleted_at', null)
          .order('created_at', { ascending: false }),
      ) || []).map(mp.projeto);
    })());
  }

  if (requested.has('recording')) {
    tasks.push((async () => {
      payload.recordingBlocks = (assertQuerySuccess(
        'recording_blocks fetch',
        await supabase.from('recording_blocks')
          .select('*, recording_block_contents(*)')
          .eq('user_id', uid)
          .order('created_at', { ascending: false }),
      ) || []).map(mp.recordingBlock);
    })());
  }

  if (requested.has('templates')) {
    tasks.push((async () => {
      payload.templates = (assertQuerySuccess(
        'templates fetch',
        await supabase.from('templates').select('*').eq('user_id', uid),
      ) || []).map(mp.template);
    })());
  }

  if (requested.has('agenda')) {
    tasks.push((async () => {
      payload.agendaItems = (assertQuerySuccess(
        'agenda_items fetch',
        await supabase.from('agenda_items').select('*').eq('user_id', uid).order('date'),
      ) || []).map(mp.agendaItem);
    })());
  }

  if (requested.has('planejamento')) {
    tasks.push((async () => {
      payload.postIts = (assertQuerySuccess(
        'planejamento_postits fetch',
        await supabase.from('planejamento_postits').select('*').eq('user_id', uid).order('created_at'),
      ) || []).map(mp.postIt);
    })());
  }

  if (requested.has('rules')) {
    tasks.push((async () => {
      payload.goldenRules = (assertQuerySuccess(
        'golden_rules fetch',
        await supabase.from('golden_rules').select('*').eq('user_id', uid),
      ) || []).map(mp.goldenRule);
    })());
  }

  if (requested.has('analytics')) {
    tasks.push((async () => {
      const [metricsResult, contasResult, periodosResult, vinculosResult] = await Promise.all([
        supabase.from('content_metrics').select('*').eq('user_id', uid),
        supabase.from('conta_metrica').select('*').eq('user_id', uid).order('registrado_em'),
        supabase.from('periodo_analise').select('*').eq('user_id', uid).order('inicio', { ascending: false }),
        supabase.from('periodo_analise_conta').select('periodo_id, platform_id').eq('user_id', uid),
      ]);
      payload.contentMetrics = (assertQuerySuccess(
        'content_metrics fetch',
        metricsResult,
      ) || []).map(mp.contentMetric);
      // Sem a migração 20261122184032 as tabelas não existem: lista vazia, o bootstrap segue.
      // Estes números não alimentam a Saúde.
      payload.contasMetricas = linhasDeTabelaNova('conta_metrica fetch', contasResult).map(mp.contaMetrica);
      const contasPorPeriodo = new Map<string, string[]>();
      for (const row of linhasDeTabelaNova('periodo_analise_conta fetch', vinculosResult)) {
        const periodoId = String(row.periodo_id ?? '');
        const platformId = typeof row.platform_id === 'string' ? row.platform_id : '';
        if (!periodoId || !platformId) continue;
        const lista = contasPorPeriodo.get(periodoId) ?? [];
        lista.push(platformId);
        contasPorPeriodo.set(periodoId, lista);
      }
      payload.periodosAnalise = linhasDeTabelaNova('periodo_analise fetch', periodosResult).map(row => ({
        ...mp.periodoAnalise(row),
        contaIds: contasPorPeriodo.get(String(row.id)) ?? [],
      }));
    })());
  }

  if (requested.has('schedule')) {
    tasks.push((async () => {
      payload.postingTimeEntries = (assertQuerySuccess(
        'posting_times fetch',
        await supabase
          .from('posting_times')
          .select('*')
          .eq('user_id', uid)
          .order('weekday')
          .order('time'),
      ) || []).map(mp.postingTimeEntry);
    })());
  }

  await Promise.all(tasks);
  return payload;
}
