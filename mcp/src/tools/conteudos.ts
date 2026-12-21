import type {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {z} from 'zod';
import {FORMATO_DESCRICAO, JANELAS, horaEscolhida, primeiroFormato} from '../campos.ts';
import {modoEscrita, rascunhoDasNotas, roteiroDoConteudo, scriptEditado, temRoteiroEscrito} from '../carrossel.ts';
import {htmlDosBlocos, lerBlocosYoutube} from '../youtubeBlocos.ts';
import {notasAoVoltarParaIdeia} from '../ideia.ts';
import {descreverColunasOmitidas, livrosDoConteudo, unirLivros} from '../editorial.ts';
import {anexarTemas, gravarTemasDoConteudo, idsComTema, temasDosConteudos} from '../temas.ts';
import {juntarTemas, separarTags} from '../tagsTemas.ts';
import {
  CONTENT_LIST_COLUMNS,
  CONTENT_STATUSES,
  FUNCOES,
  contaNaGradePadrao,
  contentSummary,
  funcaoEfetiva,
  funcaoHerdavelNaCadeia,
  htmlToText,
  json,
  loadLookups,
  newId,
  normalizeStatus,
  nowIso,
  readCompat,
  statusRank,
  pilarHerdadoNaCadeia,
  pilarIdDeItemDaBiblioteca,
  resolvePilar,
  resolveSerie,
  textToHtml,
  tool,
  writeCompat,
  type Lookups,
  type Row,
} from '../lib.ts';
import type {Session} from '../supabase.ts';
import {erroDaTemporadaDoConteudo, escopoDe, resolverTemporada, temporadaNoEscopo, type Temporada} from '../serieEstrutura.ts';
import {carregarTemporadas, seriesNo} from './temporadas.ts';
import {
  arvoreDeRelacionados,
  type ConteudoRelacionavel,
  type TipoDerivacao,
} from '../../../src/features/contents/lib/relacionados.ts';
import type {PublicacaoStatus} from '../../../src/lib/databaseTypes.ts';
import {
  filtrarConteudosPorPendencia,
  type DiagnosticoContent,
  type DiagnosticoSerie,
  type FiltroPendencia,
} from '../../../src/features/editorial/lib/diagnosticoEditorial.ts';
import {estaProntoParaPublicar} from '../../../src/features/editorial/lib/estoque.ts';
import {todaySaoPaulo} from '../lib.ts';

async function ensureReviewStageEnabled(session: Session, status: string) {
  if (status !== 'Revisado') return;
  const {data, error} = await session.client
    .from('user_preferences')
    .select('value')
    .eq('user_id', session.userId)
    .eq('key', 'script_review_stage')
    .maybeSingle();
  if (error) throw error;
  if (data?.value !== 'true') throw new Error('Ative a etapa Revisados nas Configurações do Content OS.');
}

const statusSchema = z.enum(CONTENT_STATUSES);
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD');
const timeSchema = z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM');
const janelaSchema = z.enum(JANELAS);
const energiaSchema = z.enum(['baixa', 'média', 'alta']);
const idsSchema = z.array(z.string().min(1)).min(1).max(50);
const livrosSchema = z.array(z.string().min(1)).max(20);
const funcaoSchema = z.enum([...FUNCOES, 'da_serie', 'nenhuma']).describe(
  'Função editorial (antigo funil): atrair e converter = topo; aprofundar e comunidade = meio; acao = fundo; reter fica fora do funil. ' +
  '"da_serie" herda a função padrão da série; "nenhuma" marca sem função.',
);

// writing_mode mostra quais roteiros são carrossel. Sem a coluna no banco, readCompat tira e segue.
const LIST_COLUMNS = `writing_mode, temporada_id, ordem_episodio, ${CONTENT_LIST_COLUMNS}`;
const temporadaSchema = z.string().nullable().optional().describe(
  'Id ou nome da temporada da série do conteúdo (num quadro, as da série dele). null ou vazio tira da temporada',
);
const ordemEpisodioSchema = z.number().int().min(1).nullable().optional().describe(
  'Posição do episódio na ordem manual da série (1, 2, 3...). Para reordenar vários de uma vez, prefira mover_episodios',
);

/** Temporada e posição do episódio, para listas e detalhe. */
function episodioView(row: Row, temporadas: readonly Temporada[]) {
  const temporadaId = typeof row.temporada_id === 'string' && row.temporada_id ? row.temporada_id : null;
  return {
    temporada_id: temporadaId,
    temporada: temporadaId ? temporadas.find(item => item.id === temporadaId)?.nome ?? null : null,
    ordem_episodio: typeof row.ordem_episodio === 'number' ? row.ordem_episodio : null,
  };
}

/**
 * Temporada pedida para um conteúdo: id ou nome no escopo da série (regra temporadaNoEscopo do app).
 * undefined = não mexe; null = sem temporada.
 */
async function temporadaPedida(
  session: Session,
  lookups: Lookups,
  ref: string | null | undefined,
  serieId: string | null,
): Promise<string | null | undefined> {
  if (ref === undefined) return undefined;
  if (ref === null || ref === '') return null;
  const temporadas = await carregarTemporadas(session);
  if (temporadas.ausente) throw new Error('O banco ainda não tem a tabela de temporadas (migration pendente).');
  const series = seriesNo(lookups);
  const escopo = serieId ? escopoDe(serieId, series) : null;
  const achada = resolverTemporada(ref, escopo?.id ?? null, temporadas.itens);
  if (!achada) {
    throw new Error(serieId ? `Temporada não encontrada nesta série: ${ref}` : 'Temporada só existe dentro de uma série: informe a série do conteúdo.');
  }
  const erro = erroDaTemporadaDoConteudo(achada.id, serieId, series, temporadas.itens);
  if (erro) throw new Error(erro);
  return achada.id;
}

const TIPOS_DERIVACAO_VALORES = ['derivado', 'recorte', 'adaptacao', 'continuacao', 'nova-versao'] as const;
const tipoDerivacaoSchema = z.enum(TIPOS_DERIVACAO_VALORES);
const pilarOrigemSchema = z.enum(['herdada', 'escolhida', 'nenhuma']);
const pendenciaSchema = z.enum(['sem-funcao', 'sem-pilar', 'sem-formato', 'sem-energia', 'sem-plataforma', 'parados', 'data-vencida']);

function mapSerieParaDiagnostico(row: Row): DiagnosticoSerie {
  return {
    id: String(row.id),
    name: typeof row.name === 'string' ? row.name : '',
    parentId: typeof row.parent_id === 'string' ? row.parent_id : null,
    ativa: row.ativa !== false,
    status: typeof row.status === 'string' ? row.status as DiagnosticoSerie['status'] : null,
    estadoEditorial: typeof row.estado_editorial === 'string' ? row.estado_editorial as DiagnosticoSerie['estadoEditorial'] : null,
    tipoAgrupamento: typeof row.tipo_agrupamento === 'string' ? row.tipo_agrupamento as DiagnosticoSerie['tipoAgrupamento'] : null,
    usaTemporadas: row.usa_temporadas === true,
    semPilar: row.sem_pilar === true,
    pilarPrincipalId: typeof row.pilar_principal_id === 'string' ? row.pilar_principal_id : null,
    pilarIds: Array.isArray(row.serie_pilares) ? (row.serie_pilares as Row[]).map(sp => String(sp.pilar_id)) : [],
    funcaoPadrao: typeof row.funcao_padrao === 'string' ? row.funcao_padrao as DiagnosticoSerie['funcaoPadrao'] : null,
    frequenciaRecomendada: typeof row.frequencia_recomendada === 'string' ? row.frequencia_recomendada : null,
    formatoVisualPadrao: Array.isArray(row.formato_visual_padrao) ? row.formato_visual_padrao : [],
    energiaPadrao: typeof row.energia_padrao === 'string' ? row.energia_padrao as DiagnosticoSerie['energiaPadrao'] : null,
    legendaBase: typeof row.legenda_base === 'string' ? row.legenda_base : null,
  };
}

function mapContentParaDiagnostico(row: Row): DiagnosticoContent & {_row: Row} {
  return {
    _row: row,
    id: String(row.id),
    title: typeof row.title === 'string' ? row.title : null,
    status: normalizeStatus(row.status),
    deletedAt: typeof row.deleted_at === 'string' ? row.deleted_at : null,
    archivedAt: typeof row.archived_at === 'string' ? row.archived_at : null,
    versaoVigente: row.versao_vigente !== false,
    pilarId: typeof row.pilar_id === 'string' ? row.pilar_id : null,
    pilarOrigem: typeof row.pilar_origem === 'string' ? row.pilar_origem : null,
    seriesId: typeof row.series_id === 'string' ? row.series_id : null,
    funcao: typeof row.funcao === 'string' ? row.funcao as DiagnosticoContent['funcao'] : null,
    funcaoOrigem: typeof row.funcao_origem === 'string' ? row.funcao_origem : null,
    classificacaoCongeladaEm: typeof row.classificacao_congelada_em === 'string' ? row.classificacao_congelada_em : null,
    formatoVisual: typeof row.formato_visual === 'string' ? row.formato_visual : null,
    writingMode: typeof row.writing_mode === 'string' ? row.writing_mode : null,
    energiaNecessaria: typeof row.energia_necessaria === 'string' ? row.energia_necessaria as DiagnosticoContent['energiaNecessaria'] : null,
    recordedAt: typeof row.recorded_at === 'string' ? row.recorded_at : null,
    postedAt: typeof row.posted_at === 'string' ? row.posted_at : null,
    edicaoConcluidaEm: typeof row.edicao_concluida_em === 'string' ? row.edicao_concluida_em : null,
    edicaoDispensada: row.edicao_dispensada === true,
    legendaBase: typeof row.legenda_base === 'string' ? row.legenda_base : null,
    publishDate: typeof row.publish_date === 'string' ? row.publish_date : null,
    statusEnteredAt: typeof row.status_entered_at === 'string' ? row.status_entered_at : null,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
    plataformas: Array.isArray(row.content_plataformas)
      ? (row.content_plataformas as Row[]).map(p => ({
        id: String(p.id ?? ''),
        contentId: String(row.id),
        platformId: String(p.platform_id ?? ''),
        publishDate: typeof p.publish_date === 'string' ? p.publish_date : null,
        publishTime: typeof p.publish_time === 'string' ? p.publish_time : null,
        status: typeof p.status === 'string' ? (p.status as PublicacaoStatus) : undefined,
        legenda: typeof p.legenda === 'string' ? p.legenda : '',
        hashtags: typeof p.hashtags === 'string' ? p.hashtags : '',
        contaNaGrade: p.conta_na_grade !== false,
      }))
      : [],
  };
}

async function carregarRelacionados(session: Session, contentId: string) {
  const res = await readCompat(
    'relacionados',
    'id, title, status, origem_conteudo_id, tipo_derivacao, depende_da_origem, posted_at, created_at, updated_at, deleted_at',
    columns => session.client
      .from('contents')
      .select(columns)
      .eq('user_id', session.userId)
      .is('deleted_at', null)
      .limit(2000),
  );
  const items: ConteudoRelacionavel[] = ((res.data ?? []) as Row[]).map(r => ({
    id: String(r.id),
    title: typeof r.title === 'string' ? r.title : '',
    status: typeof r.status === 'string' ? normalizeStatus(r.status) : null,
    origemConteudoId: typeof r.origem_conteudo_id === 'string' ? r.origem_conteudo_id : null,
    tipoDerivacao: typeof r.tipo_derivacao === 'string' ? r.tipo_derivacao as TipoDerivacao : null,
    dependeDaOrigem: r.depende_da_origem === true,
    postedAt: typeof r.posted_at === 'string' ? r.posted_at : null,
    createdAt: typeof r.created_at === 'string' ? r.created_at : null,
    updatedAt: typeof r.updated_at === 'string' ? r.updated_at : null,
    deletedAt: typeof r.deleted_at === 'string' ? r.deleted_at : null,
  }));
  const arvore = arvoreDeRelacionados(contentId, items);
  const resumo = (item: ConteudoRelacionavel | null) => item
    ? {
      id: item.id,
      titulo: item.title,
      status: item.status ?? null,
      tipo_derivacao: item.tipoDerivacao ?? null,
      depende_da_origem: Boolean(item.dependeDaOrigem),
    }
    : null;
  return {
    origem: resumo(arvore.origem),
    derivados: arvore.derivados.map(resumo),
    versoes: arvore.versoes.map(resumo),
    versao_vigente: resumo(arvore.versaoVigente),
    eh_versao_vigente: arvore.ehVersaoVigente,
  };
}

function sanitizeSearch(value: string): string {
  return value.replace(/[,()*%\\]/g, ' ').trim();
}

function funcaoColumns(choice: z.infer<typeof funcaoSchema> | null): {funcao: string | null; funcao_origem: string | null} {
  if (choice === null) return {funcao: null, funcao_origem: null};
  if (choice === 'da_serie') return {funcao: null, funcao_origem: 'herdada'};
  if (choice === 'nenhuma') return {funcao: null, funcao_origem: 'nenhuma'};
  return {funcao: choice, funcao_origem: 'escolhida'};
}

function textoDaColuna(row: Row | undefined, coluna: string): string | null {
  const valor = row?.[coluna];
  return typeof valor === 'string' && valor.trim() ? valor.trim() : null;
}

/** Título e descrição do YouTube longo sobem na série, cada um por si. Shorts ficam na legenda. */
function modeloYoutubeDaSerie(serieId: string | null, series: readonly Row[]): {titulo: string | null; descricao: string | null} {
  let titulo: string | null = null;
  let descricao: string | null = null;
  const vistos = new Set<string>();
  let atual = serieId;
  while (atual && !vistos.has(atual) && (!titulo || !descricao)) {
    vistos.add(atual);
    const serie = series.find(item => item.id === atual);
    if (!titulo) titulo = textoDaColuna(serie, 'youtube_titulo_base');
    if (!descricao) descricao = textoDaColuna(serie, 'youtube_descricao_base');
    atual = typeof serie?.parent_id === 'string' ? serie.parent_id : null;
  }
  return {titulo, descricao};
}

function comGravadoSem<T extends Row>(payload: T, omitidas: string[]): T {
  if (omitidas.length === 0) return payload;
  return {...payload, gravado_sem: descreverColunasOmitidas(omitidas, 'contents')};
}

async function fetchContents(session: Session, ids: string[]): Promise<Row[]> {
  const {data} = await readCompat(
    'conteúdos',
    '*, content_plataformas(*)',
    columns => session.client.from('contents').select(columns).eq('user_id', session.userId).in('id', ids),
  );
  const rows = (data ?? []) as Row[];
  const missing = ids.filter(id => !rows.some(row => row.id === id));
  if (missing.length > 0) throw new Error(`Conteúdo não encontrado: ${missing.join(', ')}`);
  return rows;
}

function contentDetail(row: Row, lookups: Lookups, roteiroFormato: 'texto' | 'html', temporadas: readonly Temporada[] = []) {
  return {
    ...contentSummary(row, lookups),
    ...episodioView(row, temporadas),
    ...roteiroDoConteudo(row, roteiroFormato),
    notas: htmlToText(row.notes),
    notas_de_escrita: htmlToText(row.writing_notes),
    referencias: row.referencias ?? null,
    link: row.link ?? null,
    energia: row.energia_necessaria ?? null,
    legenda_base: row.legenda_base ?? null,
    youtube_titulo: typeof row.youtube_titulo === 'string' && row.youtube_titulo.trim() ? row.youtube_titulo : null,
    youtube_descricao: typeof row.youtube_descricao === 'string' && row.youtube_descricao.trim() ? row.youtube_descricao : null,
    ...('youtube_blocos' in row ? {blocos_youtube: lerBlocosYoutube(row.youtube_blocos)} : {}),
    plataformas: (row.content_plataformas ?? []).map((p: Row) => ({
      id: p.id,
      plataforma: lookups.platformName(p.platform_id),
      data: p.publish_date ?? null,
      hora: p.publish_time ?? null,
      tipo: p.publication_kind ?? 'post',
      status: p.status ?? null,
      conta_na_grade: p.conta_na_grade === false ? false : true,
      legenda: p.legenda ?? '',
      hashtags: p.hashtags ?? '',
      legenda_propria: Boolean(p.legenda_propria),
      link_do_post: p.post_url ?? null,
      post_codigo: p.post_codigo ?? null,
      realizada_em: p.realizada_api_em ?? p.realizada_manual_em ?? null,
    })),
    criado_em: row.created_at,
  };
}

async function updateContent(session: Session, id: string, patch: Row): Promise<string[]> {
  return writeCompat('atualizar conteúdo', {...patch, updated_at: nowIso()}, row =>
    session.client.from('contents').update(row).eq('id', id).eq('user_id', session.userId),
  );
}

export function registerConteudos(server: McpServer) {
  server.registerTool(
    'listar_conteudos',
    {
      title: 'Listar conteúdos',
      description:
        'Lista ideias, roteiros, revisados, conteúdos em produção e publicados do Content OS. ' +
        'Cada item traz função, origem, se conta na grade, a legenda compartilhada, os livro_ids, os temas, a janela e o horário de gravação. ' +
        'Ideias são conteúdos com status "Ideia". Retorna resumo sem o texto do roteiro; use ver_conteudo para o texto completo.',
      inputSchema: {
        status: z.array(statusSchema).optional().describe('Filtra por status. Vazio = todos.'),
        onde: z.enum(['ativos', 'arquivados', 'lixeira']).default('ativos'),
        pilar: z.string().optional().describe('Nome ou id do pilar'),
        serie: z.string().optional().describe('Nome ou id da série'),
        tema: z.string().optional().describe('Nome ou id do tema, ex.: Halloween'),
        otica: z.string().optional().describe('Nome ou id da ótica editorial'),
        fluxo_producao: z.enum(['completo', 'simplificado']).optional().describe('Filtra por fluxo de produção'),
        temporada: z.string().optional().describe('Id ou nome da temporada (pelo nome, informe também a série)'),
        energia: energiaSchema.optional().describe('Filtra por energia necessária (baixa, média, alta)'),
        formato: z.string().optional().describe('Filtra por formato visual (ex.: Reels, Carrossel)'),
        pendencia: pendenciaSchema.optional().describe('Filtra por pendência editorial (sem-funcao, sem-pilar, sem-formato, sem-energia, sem-plataforma, parados, data-vencida)'),
        somente_prontos_livres: z.boolean().optional().describe('true = apenas conteúdos prontos para publicar, livres de data confirmada e de post-it'),
        busca: z.string().optional().describe('Procura no título e nas notas'),
        publicacao_de: dateSchema.optional().describe('Data de publicação a partir de'),
        publicacao_ate: dateSchema.optional().describe('Data de publicação até'),
        ordem: z.enum(['recentes', 'antigos', 'titulo', 'publicacao', 'episodio']).default('recentes').describe(
          'episodio = ordem manual da série (ordem_episodio; sem posição vai para o fim)',
        ),
        limite: z.number().int().min(1).max(100).default(30),
        pagina: z.number().int().min(1).default(1),
      },
      annotations: {readOnlyHint: true},
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      let somenteIds: string[] | null = null;
      if (args.tema) {
        const doTema = await idsComTema(session, args.tema);
        if (doTema.ausente) throw new Error('O banco ainda não tem a tabela de temas. Rode supabase/migrations/20261004233000_temas_roteiro.sql.');
        if (doTema.ids.length === 0) {
          return json({total: 0, pagina: args.pagina, itens: []});
        }
        somenteIds = doTema.ids;
      }
      if (args.otica) {
        const otRes = await session.client.from('oticas').select('id, nome').eq('user_id', session.userId);
        const alvoOt = ((otRes.data ?? []) as Row[]).find(
          o => o.id === args.otica || String(o.nome ?? '').toLowerCase() === args.otica!.trim().toLowerCase(),
        );
        if (!alvoOt) return json({total: 0, pagina: args.pagina, itens: []});
        const linksOt = await session.client.from('content_oticas').select('content_id').eq('otica_id', String(alvoOt.id));
        const idsOt = ((linksOt.data ?? []) as Row[]).map(r => String(r.content_id));
        somenteIds = somenteIds ? somenteIds.filter(id => idsOt.includes(id)) : idsOt;
        if (somenteIds.length === 0) return json({total: 0, pagina: args.pagina, itens: []});
      }
      const order = {
        recentes: ['updated_at', false],
        antigos: ['updated_at', true],
        titulo: ['title', true],
        publicacao: ['publish_date', true],
        episodio: ['ordem_episodio', true],
      } as const;
      const temporadas = await carregarTemporadas(session);
      let temporadaId: string | null = null;
      if (args.temporada) {
        if (temporadas.ausente) throw new Error('O banco ainda não tem a tabela de temporadas (migration pendente).');
        const serieRef = resolveSerie(lookups, args.serie);
        const escopo = serieRef ? escopoDe(serieRef, seriesNo(lookups)) : null;
        const achada = resolverTemporada(args.temporada, escopo?.id ?? null, temporadas.itens);
        if (!achada) throw new Error(`Temporada não encontrada: ${args.temporada}${serieRef ? '' : ' (pelo nome, informe a série)'}`);
        temporadaId = achada.id;
      }
      const [column, ascending] = order[args.ordem];
      const from = (args.pagina - 1) * args.limite;
      const precisaFiltroEmMemoria = Boolean(args.pendencia || args.somente_prontos_livres);
      const result = await readCompat('listar conteúdos', LIST_COLUMNS, columns => {
        let query = session.client
          .from('contents')
          .select(columns, {count: 'exact'})
          .eq('user_id', session.userId);

        if (args.onde === 'lixeira') {
          query = query.not('deleted_at', 'is', null);
        } else {
          query = query.is('deleted_at', null);
          query = args.onde === 'arquivados' ? query.not('archived_at', 'is', null) : query.is('archived_at', null);
        }
        if (args.status?.length) query = query.in('status', args.status);
        if (somenteIds) query = query.in('id', somenteIds);
        if (temporadaId) query = query.eq('temporada_id', temporadaId);
        const pilarId = resolvePilar(lookups, args.pilar);
        if (pilarId) query = query.eq('pilar_id', pilarId);
        const serieId = resolveSerie(lookups, args.serie);
        if (serieId) query = query.eq('series_id', serieId);
        if (args.energia) query = query.eq('energia_necessaria', args.energia);
        if (args.formato) query = query.ilike('formato_visual', args.formato.trim());
        const busca = args.busca ? sanitizeSearch(args.busca) : '';
        if (busca) query = query.or(`title.ilike.%${busca}%,notes.ilike.%${busca}%`);
        if (args.publicacao_de) query = query.gte('publish_date', args.publicacao_de);
        if (args.publicacao_ate) query = query.lte('publish_date', args.publicacao_ate);
        query = query.order(column, {ascending, nullsFirst: false});
        return precisaFiltroEmMemoria ? query.limit(2000) : query.range(from, from + args.limite - 1);
      });
      let loaded = (result.data ?? []) as Row[];
      let total = result.count ?? loaded.length;
      if (args.pendencia) {
        const seriesDiag = lookups.series.map(mapSerieParaDiagnostico);
        const filtrados = filtrarConteudosPorPendencia(
          loaded.map(mapContentParaDiagnostico),
          seriesDiag,
          args.pendencia as FiltroPendencia,
          todaySaoPaulo(),
        );
        loaded = filtrados.map(item => item._row);
      }
      if (args.somente_prontos_livres) {
        const postitsRes = await session.client
          .from('planejamento_postits')
          .select('content_id')
          .eq('user_id', session.userId)
          .not('content_id', 'is', null);
        const reservados = new Set(
          (postitsRes.error ? [] : (postitsRes.data ?? []) as Row[])
            .map(r => (typeof r.content_id === 'string' ? r.content_id : null))
            .filter((id): id is string => Boolean(id)),
        );
        loaded = loaded.filter(row => {
          if (row.versao_vigente === false) return false;
          if (reservados.has(String(row.id))) return false;
          if (row.publish_date) return false;
          const plats = Array.isArray(row.content_plataformas) ? row.content_plataformas as Row[] : [];
          if (plats.some(p => p.publish_date && p.status !== 'removida' && p.status !== 'nao_publicada')) return false;
          return estaProntoParaPublicar({
            status: normalizeStatus(row.status),
            formatoVisual: row.formato_visual ?? null,
            writingMode: row.writing_mode ?? null,
            recordedAt: row.recorded_at ?? null,
            postedAt: row.posted_at ?? null,
            edicaoConcluidaEm: row.edicao_concluida_em ?? null,
            edicaoDispensada: row.edicao_dispensada === true,
          });
        });
      }
      if (precisaFiltroEmMemoria) {
        total = loaded.length;
        loaded = loaded.slice(from, from + args.limite);
      }
      const comTema = await anexarTemas(session, loaded);
      return json({
        total,
        pagina: args.pagina,
        ...(result.omitidas.length || comTema.ausente
          ? {colunas_ausentes_no_banco: [...result.omitidas, ...(comTema.ausente ? ['temas'] : [])]}
          : {}),
        itens: comTema.rows.map(row => ({...contentSummary(row, lookups), ...episodioView(row, temporadas.itens), modo_escrita: modoEscrita(row)})),
      });
    }),
  );

  server.registerTool(
    'ver_conteudo',
    {
      title: 'Ver conteúdo',
      description:
        'Abre um conteúdo completo: roteiro, notas, referências, temas, temporada, posição do episódio, janela, horário de gravação e publicações por plataforma. ' +
        'modo_escrita diz se o roteiro é texto corrido ou carrossel. No carrossel, telas traz cada tela na ordem (Tela 1, Tela 2…) ' +
        'com o texto (ou html, se roteiro_formato for html) e as imagens; roteiro junta o texto das telas.',
      inputSchema: {
        id: z.string().min(1),
        roteiro_formato: z.enum(['texto', 'html']).default('texto'),
      },
      annotations: {readOnlyHint: true},
    },
    tool(async (args, session) => {
      const [loaded] = await fetchContents(session, [args.id]);
      const [comTema, lookups, temporadas, relacionados, oticasLinkRes, obrasRelRes, anotLinksRes] = await Promise.all([
        anexarTemas(session, [loaded]),
        loadLookups(session),
        carregarTemporadas(session),
        carregarRelacionados(session, args.id),
        session.client.from('content_oticas').select('otica_id').eq('content_id', args.id),
        session.client.from('content_obras').select('biblioteca_item_id, relevancia').eq('content_id', args.id),
        session.client.from('anotacao_conteudos').select('anotacao_id').eq('content_id', args.id),
      ]);
      const detail = {
        ...contentDetail(comTema.rows[0], lookups, args.roteiro_formato, temporadas.itens),
        fluxo_producao: loaded.fluxo_producao ?? null,
        oticas_origem: loaded.oticas_origem ?? 'herdada',
        otica_ids: ((oticasLinkRes.data ?? []) as Row[]).map(r => String(r.otica_id)),
        obras_relevancia: ((obrasRelRes.data ?? []) as Row[]).map(r => ({
          biblioteca_item_id: String(r.biblioteca_item_id),
          relevancia: String(r.relevancia ?? 'principal'),
        })),
        anotacoes_vinculadas: ((anotLinksRes.data ?? []) as Row[]).map(r => String(r.anotacao_id)),
        relacionados,
      };
      return json(comTema.ausente ? {...detail, colunas_ausentes_no_banco: ['temas']} : detail);
    }),
  );

  const createShape = {
    titulo: z.string().min(1),
    notas: z.string().optional().describe('Observações livres. Numa ideia, é o corpo da ideia.'),
    pilar: z.string().optional().describe('Nome ou id do pilar'),
    serie: z.string().optional().describe('Nome ou id da série'),
    biblioteca_item_id: z.string().optional().describe('Livro de origem. Também entra em livro_ids.'),
    livro_ids: livrosSchema.optional().describe('Vários livros ou itens da biblioteca neste roteiro'),
    tags: z.array(z.string()).optional().describe('Compatibilidade: gravar e editar ficam como marca de produção; o resto vira tema. Prefira temas.'),
    temas: z.array(z.string().min(1)).max(20).optional().describe(
      'Nomes ou ids. Nome novo cria o tema. Tema é o jeito de agrupar roteiros (ex.: Halloween), com ou sem série; não é série, pilar nem função.',
    ),
    funcao: funcaoSchema.optional().describe('Se não vier: herda da série quando ela tem função padrão'),
    conta_na_grade: z.boolean().optional().describe('false tira o roteiro da grade. Padrão: só Stories fica fora (Live e Reter contam)'),
    legenda_base: z.string().nullable().optional().describe('Legenda compartilhada, até cada rede adaptar a própria'),
    link: z.string().nullable().optional(),
    notas_de_escrita: z.string().optional(),
    data_publicacao: dateSchema.nullable().optional(),
    hora_publicacao: timeSchema.nullable().optional().describe('Hora exata. Ganha da janela se as duas vierem'),
    janela: janelaSchema.nullable().optional().describe('manha = 09:00, tarde = 14:00, noite = 20:00'),
    data_gravacao: dateSchema.nullable().optional(),
    hora_gravacao: timeSchema.nullable().optional(),
    temporada: temporadaSchema,
    ordem_episodio: ordemEpisodioSchema,
    pilar_origem: pilarOrigemSchema.optional().describe('Origem do pilar: herdada | escolhida | nenhuma'),
    origem_conteudo_id: z.string().nullable().optional().describe('Id do conteúdo original quando este item é derivado ou nova versão'),
    tipo_derivacao: tipoDerivacaoSchema.nullable().optional().describe('Tipo de relação com origem_conteudo_id: derivado | recorte | adaptacao | continuacao | nova-versao'),
    depende_da_origem: z.boolean().optional().describe('true = só pode ser publicado após a publicação do conteúdo de origem'),
    versao_vigente: z.boolean().optional().describe('false marca como versão anterior substituída (sai do estoque livre)'),
    edicao_concluida_em: z.string().nullable().optional().describe('Data/ISO em que a edição foi finalizada (null limpa)'),
    pronto_para_publicar: z.boolean().optional().describe('Atalho: true marca edicao_concluida_em agora; false limpa'),
    fluxo_producao: z.enum(['completo', 'simplificado']).nullable().optional().describe('Override do fluxo de produção (null herda da série)'),
    oticas: z.array(z.string().min(1)).optional().describe('Ids ou nomes das óticas editoriais'),
    oticas_origem: z.enum(['herdada', 'escolhida', 'nenhuma']).optional().describe('Origem das óticas no conteúdo'),
    temas_relevancia: z.array(z.object({
      tema: z.string().min(1),
      relevancia: z.enum(['principal', 'secundario', 'mencao']).default('principal'),
    })).optional().describe('Define relevância de cada tema no conteúdo'),
    obras_relevancia: z.array(z.object({
      biblioteca_item_id: z.string().min(1),
      relevancia: z.enum(['principal', 'secundario', 'mencao']).default('principal'),
    })).optional().describe('Define relevância de cada obra da biblioteca no conteúdo'),
    anotacao_id: z.string().min(1).optional().describe('Id da anotação da biblioteca de origem (grava em anotacao_conteudos)'),
  };

  async function createContent(
    session: Session,
    input: {
      titulo: string;
      status: string;
      notas?: string;
      roteiro?: string;
      pilar?: string;
      serie?: string;
      formato?: string;
      energia?: string;
      tags?: string[];
      referencias?: string;
      biblioteca_item_id?: string;
      livro_ids?: string[];
      funcao?: z.infer<typeof funcaoSchema>;
      conta_na_grade?: boolean;
      legenda_base?: string | null;
      temas?: string[];
      link?: string | null;
      notas_de_escrita?: string;
      data_publicacao?: string | null;
      hora_publicacao?: string | null;
      janela?: z.infer<typeof janelaSchema> | null;
      data_gravacao?: string | null;
      hora_gravacao?: string | null;
      temporada?: string | null;
      ordem_episodio?: number | null;
      pilar_origem?: 'herdada' | 'escolhida' | 'nenhuma';
      origem_conteudo_id?: string | null;
      tipo_derivacao?: TipoDerivacao | null;
      depende_da_origem?: boolean;
      versao_vigente?: boolean;
      edicao_concluida_em?: string | null;
      pronto_para_publicar?: boolean;
      fluxo_producao?: 'completo' | 'simplificado' | null;
      oticas?: string[];
      oticas_origem?: 'herdada' | 'escolhida' | 'nenhuma';
      temas_relevancia?: Array<{tema: string; relevancia: 'principal' | 'secundario' | 'mencao'}>;
      obras_relevancia?: Array<{biblioteca_item_id: string; relevancia: 'principal' | 'secundario' | 'mencao'}>;
      anotacao_id?: string;
    },
  ) {
    await ensureReviewStageEnabled(session, input.status);
    const lookups = await loadLookups(session);
    const serieId = resolveSerie(lookups, input.serie) ?? null;
    const serie = serieId ? lookups.series.find(s => s.id === serieId) : null;
    const livros = unirLivros(input.livro_ids, input.biblioteca_item_id);
    let pilarOrigem: 'escolhida' | 'herdada' | null = null;
    let pilarId = resolvePilar(lookups, input.pilar) ?? null;
    if (input.pilar) {
      pilarOrigem = pilarId ? 'escolhida' : null;
    } else if (livros.length > 0) {
      const daObra = pilarIdDeItemDaBiblioteca(lookups.pilares);
      if (daObra) {
        pilarId = daObra;
        pilarOrigem = 'escolhida';
      }
    }
    if (!pilarId && serieId) {
      const pilarHerdado = pilarHerdadoNaCadeia(serieId, lookups.series);
      if (pilarHerdado) {
        pilarId = pilarHerdado;
        pilarOrigem = 'herdada';
      }
    }
    if (input.pilar_origem !== undefined) {
      pilarOrigem = input.pilar_origem === 'nenhuma' ? null : input.pilar_origem;
      if (input.pilar_origem === 'nenhuma') pilarId = null;
    }
    const formato = input.formato?.trim() || primeiroFormato(serie?.formato_visual_padrao);
    const herdada = funcaoHerdavelNaCadeia(serieId, lookups.series);
    const escolha = input.funcao ?? (herdada ? 'da_serie' : null);
    const funcao = funcaoColumns(escolha);
    const funcaoInicial = escolha === 'da_serie' ? herdada : escolha === 'nenhuma' ? null : escolha;
    const horaPublicacao = horaEscolhida(input.hora_publicacao, input.janela);
    const modeloYoutube = modeloYoutubeDaSerie(serieId, lookups.series);
    const temporadaId = await temporadaPedida(session, lookups, input.temporada, serieId);
    const now = nowIso();
    const id = newId();
    const tagsSeparadas = separarTags(input.tags);
    const temasPedidos = input.temas !== undefined || tagsSeparadas.temas.length > 0
      ? juntarTemas(input.temas, tagsSeparadas.temas)
      : undefined;

    const omitidas = await writeCompat('criar conteúdo', {
      id,
      user_id: session.userId,
      title: input.titulo.trim(),
      ...(input.fluxo_producao !== undefined ? {fluxo_producao: input.fluxo_producao} : {}),
      ...(input.oticas_origem !== undefined ? {oticas_origem: input.oticas_origem} : {}),
      status: input.status,
      series_id: serieId,
      slot_type: serie?.slot_padrao ?? null,
      pilar_id: pilarId,
      ...(pilarOrigem || input.pilar_origem === 'nenhuma' ? {pilar_origem: input.pilar_origem ?? pilarOrigem} : {}),
      biblioteca_item_id: livros[0] ?? null,
      livro_ids: livros,
      formato_visual: formato,
      energia_necessaria: input.energia ?? serie?.energia_padrao ?? null,
      script: input.roteiro ? textToHtml(input.roteiro) : null,
      script_notes: [],
      notes: input.notas?.trim() || null,
      writing_notes: input.notas_de_escrita?.trim() || null,
      referencias: input.referencias ?? null,
      link: input.link || null,
      tags: tagsSeparadas.producao,
      recording_date: input.data_gravacao ?? null,
      recording_time: input.hora_gravacao ?? null,
      recording_date_enabled: Boolean(input.data_gravacao),
      publish_date: input.data_publicacao ?? null,
      publish_time: horaPublicacao ?? null,
      publish_date_enabled: Boolean(input.data_publicacao),
      ...funcao,
      conta_na_grade: input.conta_na_grade ?? contaNaGradePadrao(formato, funcaoInicial),
      conta_na_grade_origem: input.conta_na_grade !== undefined ? 'manual' : 'regra',
      legenda_base: input.legenda_base ?? null,
      ...(modeloYoutube.titulo ? {youtube_titulo: modeloYoutube.titulo} : {}),
      ...(modeloYoutube.descricao ? {youtube_descricao: modeloYoutube.descricao} : {}),
      ...(temporadaId ? {temporada_id: temporadaId} : {}),
      ...(input.ordem_episodio != null ? {ordem_episodio: input.ordem_episodio} : {}),
      ...(input.origem_conteudo_id !== undefined ? {origem_conteudo_id: input.origem_conteudo_id || null} : {}),
      ...(input.tipo_derivacao !== undefined ? {tipo_derivacao: input.tipo_derivacao || null} : {}),
      ...(input.depende_da_origem !== undefined ? {depende_da_origem: input.depende_da_origem} : {}),
      ...(input.versao_vigente !== undefined ? {versao_vigente: input.versao_vigente} : {}),
      ...(input.edicao_concluida_em !== undefined
        ? {edicao_concluida_em: input.edicao_concluida_em || null}
        : input.pronto_para_publicar !== undefined
          ? {edicao_concluida_em: input.pronto_para_publicar ? now : null}
          : {}),
      created_at: now,
      status_entered_at: now,
      updated_at: now,
    }, row => session.client.from('contents').insert(row));

    if (temasPedidos) {
      const gravados = await gravarTemasDoConteudo(session, id, temasPedidos);
      if (gravados.ausente) omitidas.push('temas');
    }

    const [row] = await fetchContents(session, [id]);
    if (input.oticas?.length) {
      const otRes = await session.client.from('oticas').select('id, nome').eq('user_id', session.userId);
      const listaOt = (otRes.data ?? []) as Row[];
      const otIds = input.oticas
        .map(v => listaOt.find(o => o.id === v || String(o.nome ?? '').toLowerCase() === v.trim().toLowerCase())?.id)
        .filter((x): x is string => Boolean(x));
      if (otIds.length > 0) {
        await session.client.from('content_oticas').upsert(otIds.map(otica_id => ({content_id: id, otica_id})), {onConflict: 'content_id,otica_id'});
      }
    }
    if (input.obras_relevancia?.length) {
      await session.client.from('content_obras').upsert(
        input.obras_relevancia.map(o => ({content_id: id, biblioteca_item_id: o.biblioteca_item_id, relevancia: o.relevancia})),
        {onConflict: 'content_id,biblioteca_item_id'},
      );
    }
    if (input.anotacao_id) {
      await session.client.from('anotacao_conteudos').upsert(
        {anotacao_id: input.anotacao_id, content_id: id, user_id: session.userId},
        {onConflict: 'anotacao_id,content_id'},
      );
    }
    const comTema = await anexarTemas(session, [row]);
    const temporadasCriadas = temporadaId ? (await carregarTemporadas(session)).itens : [];
    return comGravadoSem({...contentSummary(comTema.rows[0], lookups), ...episodioView(comTema.rows[0], temporadasCriadas)}, omitidas);
  }

  server.registerTool(
    'criar_ideia',
    {
      title: 'Criar ideia',
      description: 'Guarda uma ideia nova na aba Ideias do Content OS. Ligada a um item da biblioteca, sem pilar informado, entra em Indicação/Resenha.',
      inputSchema: createShape,
    },
    tool(async (args, session) => json(await createContent(session, {...args, status: 'Ideia'}))),
  );

  server.registerTool(
    'criar_conteudo',
    {
      title: 'Criar roteiro',
      description:
        'Cria um conteúdo já como roteiro (ou outro status). Se a série tiver formato ou energia padrão, eles são aplicados. ' +
        'O roteiro pode ser texto simples: parágrafos separados por linha em branco. ' +
        'livro_ids aceita vários itens da biblioteca; o primeiro também fica como origem antiga. ' +
        'Sem pilar informado, um roteiro ligado a um item da biblioteca entra em Indicação/Resenha. ' +
        'Num episódio de série com temporadas, envie temporada (id ou nome) e, se quiser, ordem_episodio.',
      inputSchema: {
        ...createShape,
        status: statusSchema.default('Roteiro'),
        roteiro: z.string().optional(),
        formato: z.string().optional().describe(FORMATO_DESCRICAO),
        energia: energiaSchema.optional(),
        referencias: z.string().optional(),
      },
    },
    tool(async (args, session) => json(await createContent(session, args))),
  );

  server.registerTool(
    'atualizar_conteudo',
    {
      title: 'Atualizar conteúdo',
      description:
        'Altera campos de um conteúdo existente. Só os campos enviados mudam. ' +
        'Para limpar pilar, série, data, hora, janela ou livros, envie string vazia, lista vazia ou null. Para mudar status use mudar_status. ' +
        'temas (o agrupamento do roteiro) substitui a lista; nome novo cria o tema. tags é só compatibilidade: o que não for gravar/editar vira tema. janela define manha (09:00), tarde (14:00) ou noite (20:00), a menos que hora_publicacao venha junto. ' +
        'funcao é o antigo funil; null volta para "sem definição". Mudar formato ou função recalcula conta_na_grade, a menos que ele venha junto. ' +
        'temporada (id ou nome) tem de ser da série do conteúdo (num quadro, da série dele); ordem_episodio é a posição na ordem manual. Para mover vários episódios entre quadros ou reordenar, use mover_episodios.',
      inputSchema: {
        id: z.string().min(1),
        titulo: z.string().min(1).optional(),
        roteiro: z.string().optional().describe('Texto do roteiro. Roteiro em modo Carrossel não aceita: as telas são editadas no app. YouTube longo em blocos usa blocos_youtube.'),
        blocos_youtube: z.array(z.object({
          id: z.string().optional(),
          nome: z.string(),
          roteiro: z.string(),
          referencias: z.string(),
        })).optional().describe('Blocos do YouTube longo: nome, roteiro em HTML e referências de imagem, som e vídeo. Substitui os blocos e reescreve o texto corrido.'),
        modo_roteiro: z.enum(['substituir', 'acrescentar']).default('substituir'),
        notas: z.string().optional(),
        notas_de_escrita: z.string().optional(),
        referencias: z.string().optional(),
        pilar: z.string().nullable().optional(),
        serie: z.string().nullable().optional(),
        formato: z.string().nullable().optional().describe(FORMATO_DESCRICAO),
        energia: energiaSchema.nullable().optional(),
        funcao: funcaoSchema.nullable().optional(),
        conta_na_grade: z.boolean().optional().describe('Se a peça conta na grade de frequência'),
        tags: z.array(z.string()).optional().describe('Compatibilidade: gravar e editar ficam como marca de produção; o resto vira tema. Os temas vindos daqui somam aos atuais. Prefira temas.'),
        temas: z.array(z.string().min(1)).max(20).optional().describe('Substitui os temas. Lista vazia tira todos. Nome novo cria o tema'),
        link: z.string().nullable().optional(),
        data_publicacao: dateSchema.nullable().optional(),
        hora_publicacao: timeSchema.nullable().optional(),
        janela: janelaSchema.nullable().optional().describe('manha, tarde ou noite. null limpa a hora se hora_publicacao não vier'),
        data_gravacao: dateSchema.nullable().optional(),
        hora_gravacao: timeSchema.nullable().optional(),
        gravado: z.boolean().optional().describe('true marca como gravado agora; false desfaz'),
        biblioteca_item_id: z.string().nullable().optional(),
        livro_ids: livrosSchema.optional().describe('Substitui a lista de livros. O primeiro vira a origem antiga, se ela não for enviada junto'),
        legenda_base: z.string().nullable().optional(),
        temporada: temporadaSchema,
        ordem_episodio: ordemEpisodioSchema,
        pilar_origem: pilarOrigemSchema.optional().describe('Origem do pilar: herdada | escolhida | nenhuma'),
        origem_conteudo_id: z.string().nullable().optional().describe('Id do conteúdo original (null limpa)'),
        tipo_derivacao: tipoDerivacaoSchema.nullable().optional().describe('derivado | recorte | adaptacao | continuacao | nova-versao (null limpa)'),
        depende_da_origem: z.boolean().optional().describe('true = depende da publicação do conteúdo de origem'),
        versao_vigente: z.boolean().optional().describe('false marca versão substituída'),
        edicao_concluida_em: z.string().nullable().optional().describe('Data/ISO em que a edição foi concluída (null limpa)'),
        pronto_para_publicar: z.boolean().optional().describe('true marca edicao_concluida_em agora (se vazio); false limpa'),
        restaurar_padrao_serie: z.union([z.boolean(), z.array(z.enum(['pilar', 'funcao', 'oticas']))]).optional().describe(
          'true (ou ["pilar","funcao","oticas"]) volta pilar/função/óticas para herança da série ("herdada"), se não congelada.',
        ),
        fluxo_producao: z.enum(['completo', 'simplificado']).nullable().optional().describe('Override do fluxo de produção (null herda da série)'),
        oticas: z.array(z.string().min(1)).optional().describe('Substitui as óticas do conteúdo. Lista vazia limpa.'),
        oticas_origem: z.enum(['herdada', 'escolhida', 'nenhuma']).optional(),
        obras_relevancia: z.array(z.object({
          biblioteca_item_id: z.string().min(1),
          relevancia: z.enum(['principal', 'secundario', 'mencao']).default('principal'),
        })).optional(),
        anotacao_id: z.string().min(1).optional().describe('Vincula anotação da biblioteca em anotacao_conteudos'),
      },
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const [current] = await fetchContents(session, [args.id]);
      const avisosEpisodio: string[] = [];
      const patch: Row = {};

      // Antes de qualquer gravação (temas inclusive): no carrossel a chamada inteira é recusada.
      if (args.blocos_youtube !== undefined) {
        const blocos = lerBlocosYoutube(args.blocos_youtube) ?? [];
        patch.youtube_blocos = blocos;
        patch.script = htmlDosBlocos(blocos);
      } else if (args.roteiro !== undefined) {
        if (Array.isArray(current.youtube_blocos)) {
          throw new Error('Este YouTube longo está em blocos. Envie blocos_youtube com nome, roteiro e referências. Nada foi alterado.');
        }
        patch.script = scriptEditado(current, args.roteiro, args.modo_roteiro);
      }
      if (args.titulo !== undefined) patch.title = args.titulo.trim();
      if (args.notas !== undefined) patch.notes = args.notas.trim() || null;
      if (args.notas_de_escrita !== undefined) patch.writing_notes = args.notas_de_escrita.trim() || null;
      if (args.referencias !== undefined) patch.referencias = args.referencias || null;
      if (args.pilar !== undefined) {
        patch.pilar_id = resolvePilar(lookups, args.pilar ?? '');
        patch.pilar_origem = args.pilar_origem ?? (patch.pilar_id ? 'escolhida' : 'nenhuma');
      } else if (args.pilar_origem !== undefined) {
        patch.pilar_origem = args.pilar_origem;
        if (args.pilar_origem === 'nenhuma') patch.pilar_id = null;
        else if (args.pilar_origem === 'herdada') {
          const serieAlvo = args.serie !== undefined ? resolveSerie(lookups, args.serie ?? '') ?? null : (typeof current.series_id === 'string' ? current.series_id : null);
          patch.pilar_id = pilarHerdadoNaCadeia(serieAlvo, lookups.series);
        }
      }
      if (args.serie !== undefined) patch.series_id = resolveSerie(lookups, args.serie ?? '');
      if (args.restaurar_padrao_serie) {
        if (current.classificacao_congelada_em) {
          avisosEpisodio.push('Classificação já está congelada após publicação; restaurar_padrao_serie foi ignorado.');
        } else {
          const campos = args.restaurar_padrao_serie === true ? ['pilar', 'funcao'] : args.restaurar_padrao_serie;
          const serieAlvo = (patch.series_id !== undefined ? patch.series_id : current.series_id) ?? null;
          if (campos.includes('pilar')) {
            patch.pilar_origem = 'herdada';
            patch.pilar_id = pilarHerdadoNaCadeia(serieAlvo, lookups.series);
          }
          if (campos.includes('funcao')) {
            patch.funcao_origem = 'herdada';
            patch.funcao = null;
          }
        }
      }
      if (args.origem_conteudo_id !== undefined) patch.origem_conteudo_id = args.origem_conteudo_id || null;
      if (args.tipo_derivacao !== undefined) patch.tipo_derivacao = args.tipo_derivacao || null;
      if (args.depende_da_origem !== undefined) patch.depende_da_origem = args.depende_da_origem;
      if (args.versao_vigente !== undefined) patch.versao_vigente = args.versao_vigente;
      if (args.edicao_concluida_em !== undefined) {
        patch.edicao_concluida_em = args.edicao_concluida_em || null;
      } else if (args.pronto_para_publicar !== undefined) {
        patch.edicao_concluida_em = args.pronto_para_publicar ? (current.edicao_concluida_em ?? nowIso()) : null;
      }
      if (args.formato !== undefined) patch.formato_visual = args.formato || null;
      if (args.funcao !== undefined) Object.assign(patch, funcaoColumns(args.funcao));
      if (args.conta_na_grade !== undefined) {
        patch.conta_na_grade = args.conta_na_grade;
        patch.conta_na_grade_origem = 'manual';
      } else if ((args.formato !== undefined || args.funcao !== undefined) && current.conta_na_grade_origem !== 'manual') {
        const next = {...current, ...patch};
        patch.conta_na_grade = contaNaGradePadrao(next.formato_visual, funcaoEfetiva(next, lookups).funcao);
        patch.conta_na_grade_origem = 'regra';
      }
      if (args.energia !== undefined) patch.energia_necessaria = args.energia;
      const tagsSeparadas = args.tags !== undefined ? separarTags(args.tags) : null;
      if (tagsSeparadas) patch.tags = tagsSeparadas.producao;
      if (args.link !== undefined) patch.link = args.link || null;
      if (args.data_gravacao !== undefined) {
        patch.recording_date = args.data_gravacao;
        patch.recording_date_enabled = Boolean(args.data_gravacao);
        if (!args.data_gravacao && args.hora_gravacao === undefined) patch.recording_time = null;
      }
      if (args.hora_gravacao !== undefined) patch.recording_time = args.hora_gravacao;
      const horaPublicacao = horaEscolhida(args.hora_publicacao, args.janela);
      if (args.data_publicacao !== undefined) {
        patch.publish_date = args.data_publicacao;
        patch.publish_date_enabled = Boolean(args.data_publicacao);
        if (!args.data_publicacao && horaPublicacao === undefined) patch.publish_time = null;
      }
      if (horaPublicacao !== undefined) patch.publish_time = horaPublicacao;
      if (args.gravado !== undefined) patch.recorded_at = args.gravado ? current.recorded_at ?? nowIso() : null;
      // Gravado leva o vídeo para Edição, como no app. Quem já passou da gravação não volta.
      if (args.gravado && statusRank(current.status) < statusRank('Edição')) {
        patch.status = 'Edição';
        patch.status_entered_at = nowIso();
      }
      if (args.legenda_base !== undefined) patch.legenda_base = args.legenda_base || null;
      // Temporada: precisa valer no escopo da série final (temporadaNoEscopo). Trocar de série sem
      // enviar a temporada mantém a atual só se ela continuar valendo, como o "Mover para..." do app.
      const serieFinal = (patch.series_id !== undefined ? patch.series_id : current.series_id) ?? null;
      if (args.temporada !== undefined) {
        patch.temporada_id = await temporadaPedida(session, lookups, args.temporada, serieFinal);
      } else if (patch.series_id !== undefined && current.temporada_id) {
        const temporadas = await carregarTemporadas(session);
        if (!temporadaNoEscopo(current.temporada_id, serieFinal, seriesNo(lookups), temporadas.itens) || !serieFinal) {
          patch.temporada_id = null;
          avisosEpisodio.push('O conteúdo saiu da temporada, porque ela não vale na série nova.');
        }
      }
      if (args.ordem_episodio !== undefined) patch.ordem_episodio = args.ordem_episodio;
      if (args.livro_ids !== undefined || args.biblioteca_item_id !== undefined) {
        const livros = unirLivros(
          args.livro_ids ?? (Array.isArray(current.livro_ids) ? current.livro_ids : livrosDoConteudo(current)),
          args.biblioteca_item_id,
        );
        patch.livro_ids = livros;
        patch.biblioteca_item_id = args.biblioteca_item_id === undefined ? livros[0] ?? null : args.biblioteca_item_id || null;
      }

      let temasAusente = false;
      let temasPedidos = args.temas;
      if (tagsSeparadas?.temas.length) {
        // Tags antigas somam aos temas: aos enviados, ou aos que o roteiro já tem.
        let base = args.temas;
        if (base === undefined) {
          const atuais = await temasDosConteudos(session, [args.id]);
          base = (atuais.porConteudo.get(args.id) ?? []).map(tema => tema.id);
        }
        temasPedidos = juntarTemas(base, tagsSeparadas.temas);
      }
      if (temasPedidos !== undefined) {
        const gravados = await gravarTemasDoConteudo(session, args.id, temasPedidos);
        temasAusente = gravados.ausente;
      }

      if (args.fluxo_producao !== undefined) patch.fluxo_producao = args.fluxo_producao;
      if (args.oticas_origem !== undefined) patch.oticas_origem = args.oticas_origem;
      if (args.oticas !== undefined) {
        const otRes = await session.client.from('oticas').select('id, nome').eq('user_id', session.userId);
        const listaOt = (otRes.data ?? []) as Row[];
        const otIds = args.oticas
          .map(v => listaOt.find(o => o.id === v || String(o.nome ?? '').toLowerCase() === v.trim().toLowerCase())?.id)
          .filter((x): x is string => Boolean(x));
        await session.client.from('content_oticas').delete().eq('content_id', args.id);
        if (otIds.length > 0) {
          await session.client.from('content_oticas').upsert(otIds.map(otica_id => ({content_id: args.id, otica_id})), {onConflict: 'content_id,otica_id'});
        }
        if (args.oticas_origem === undefined) patch.oticas_origem = otIds.length > 0 ? 'escolhida' : 'nenhuma';
      }
      if (args.obras_relevancia !== undefined) {
        await session.client.from('content_obras').delete().eq('content_id', args.id);
        if (args.obras_relevancia.length > 0) {
          await session.client.from('content_obras').upsert(
            args.obras_relevancia.map(o => ({content_id: args.id, biblioteca_item_id: o.biblioteca_item_id, relevancia: o.relevancia})),
            {onConflict: 'content_id,biblioteca_item_id'},
          );
        }
      }
      if (args.anotacao_id) {
        await session.client.from('anotacao_conteudos').upsert(
          {anotacao_id: args.anotacao_id, content_id: args.id, user_id: session.userId},
          {onConflict: 'anotacao_id,content_id'},
        );
      }

      if (Object.keys(patch).length === 0 && temasPedidos === undefined && args.oticas === undefined && args.obras_relevancia === undefined && !args.anotacao_id) {
        throw new Error('Nenhum campo para atualizar.');
      }
      const omitidas = Object.keys(patch).length > 0 ? await updateContent(session, args.id, patch) : [];
      if (temasAusente) omitidas.push('temas');
      const [row] = await fetchContents(session, [args.id]);
      const comTema = await anexarTemas(session, [row]);
      const detalhe = comGravadoSem(contentDetail(comTema.rows[0], lookups, 'texto', (await carregarTemporadas(session)).itens), omitidas);
      return json(avisosEpisodio.length ? {...detalhe, avisos: avisosEpisodio} : detalhe);
    }),
  );

  server.registerTool(
    'mudar_status',
    {
      title: 'Mudar status',
      description:
        'Move conteúdos no fluxo Ideia → Roteiro → Revisado (quando ativado) → Produção → Edição → Publicado. Dá para pular ou voltar etapas. ' +
        'Ao sair de Ideia, as notas da ideia viram rascunho do roteiro. ' +
        'Ao voltar para Ideia, o roteiro e o rascunho entram no texto da ideia (o roteiro fica guardado). ' +
        'Produção e Edição exigem título e roteiro escritos (no carrossel, alguma tela com texto ou imagem). Publicado registra a data de publicação e fixa a função editorial da peça.',
      inputSchema: {
        ids: idsSchema,
        status: statusSchema,
      },
    },
    tool(async (args, session) => {
      await ensureReviewStageEnabled(session, args.status);
      const rows = await fetchContents(session, args.ids);
      const lookups = await loadLookups(session);
      const now = nowIso();
      const exigeRoteiro = args.status === 'Produção' || args.status === 'Edição';
      const blocked = rows.filter(
        row => exigeRoteiro && (!row.title?.trim() || !temRoteiroEscrito(row)),
      );
      if (blocked.length > 0) {
        throw new Error(
          `Sem título ou roteiro escrito (no carrossel, alguma tela com texto ou imagem), não dá para ir para ${args.status}: ` +
          blocked.map(row => `${row.title || '(sem título)'} [${row.id}]`).join('; '),
        );
      }

      const changed = [];
      for (const row of rows) {
        const from = normalizeStatus(row.status);
        const patch: Row = {status: args.status, archived_at: null};
        if (from !== args.status) patch.status_entered_at = now;
        const rascunho = from === 'Ideia' && args.status !== 'Ideia' ? rascunhoDasNotas(row) : null;
        if (rascunho) patch.script = rascunho;
        // Ao voltar para Ideia, o roteiro e o rascunho entram no texto da ideia, como no app. O roteiro fica.
        if (args.status === 'Ideia' && from !== 'Ideia') {
          const notas = notasAoVoltarParaIdeia(row);
          if (notas !== undefined) patch.notes = notas;
        }
        // Vídeo que chega a Produção vindo da escrita fica marcado para gravar, como no app.
        if (
          args.status === 'Produção'
          && statusRank(from) < statusRank('Produção')
          && modoEscrita(row) !== 'carrossel'
        ) {
          const tags: string[] = Array.isArray(row.tags) ? row.tags : [];
          if (!tags.some(tag => tag.toLowerCase() === 'gravar')) patch.tags = [...tags, 'gravar'];
        }
        if (args.status === 'Publicado' && !row.posted_at) patch.posted_at = now;
        // Ao publicar, função e pilar ficam fixos: mudar a série depois não reclassifica o que já saiu.
        if (args.status === 'Publicado' && !row.classificacao_congelada_em) {
          const serieId = typeof row.series_id === 'string' ? row.series_id : null;
          if (row.funcao_origem === 'herdada') {
            patch.funcao = funcaoHerdavelNaCadeia(serieId, lookups.series);
          }
          const pilarHerdado = row.pilar_origem === 'herdada' || (!row.pilar_id && row.pilar_origem !== 'nenhuma');
          if (pilarHerdado) {
            const resolvido = pilarHerdadoNaCadeia(serieId, lookups.series);
            if (resolvido) {
              patch.pilar_id = resolvido;
              if (!row.pilar_origem) patch.pilar_origem = 'herdada';
            }
          }
          patch.classificacao_congelada_em = now;
        }
        if (args.status !== 'Publicado' && row.posted_at) patch.posted_at = null;
        // Voltar para Produção, Roteiro ou Ideia desfaz a gravação, como no app.
        if (statusRank(args.status) < statusRank('Edição') && row.recorded_at) patch.recorded_at = null;
        await updateContent(session, row.id, patch);
        if (statusRank(args.status) < statusRank('Edição')) {
          const desmarcado = await session.client
            .from('recording_block_contents')
            .update({gravado: false})
            .eq('content_id', row.id);
          const message = desmarcado.error?.message ?? '';
          if (desmarcado.error && !/recording_block_contents|schema cache|does not exist/i.test(message)) {
            throw new Error(`desmarcar gravação: ${message}`);
          }
        }
        changed.push({id: row.id, titulo: row.title, de: from, para: args.status});
      }
      return json({alterados: changed});
    }),
  );

  server.registerTool(
    'arquivar_conteudos',
    {
      title: 'Arquivar conteúdos',
      description: 'Arquiva conteúdos (somem das listas, mas podem voltar). Use desfazer=true para tirar do arquivo.',
      inputSchema: {ids: idsSchema, desfazer: z.boolean().default(false)},
    },
    tool(async (args, session) => {
      const rows = await fetchContents(session, args.ids);
      const now = nowIso();
      for (const row of rows) {
        await updateContent(session, row.id, {archived_at: args.desfazer ? null : row.archived_at ?? now});
      }
      return json({arquivados: !args.desfazer, ids: args.ids});
    }),
  );

  server.registerTool(
    'enviar_para_lixeira',
    {
      title: 'Enviar para a lixeira',
      description: 'Move conteúdos para a lixeira do app. Nada é apagado de vez; restaurar=true traz de volta.',
      inputSchema: {ids: idsSchema, restaurar: z.boolean().default(false)},
      annotations: {destructiveHint: true},
    },
    tool(async (args, session) => {
      await fetchContents(session, args.ids);
      for (const id of args.ids) {
        await updateContent(session, id, {deleted_at: args.restaurar ? null : nowIso()});
      }
      return json({na_lixeira: !args.restaurar, ids: args.ids});
    }),
  );
}
