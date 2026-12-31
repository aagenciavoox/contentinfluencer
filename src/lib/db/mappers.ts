import { supabase } from '../supabase.ts';
import { readCarouselSlides } from '../../features/contents/lib/carouselSlides.ts';
import { CONTENT_STATUS, normalizeContentStatus } from '../../features/contents/lib/contentPipeline.ts';
import { readYoutubeBlocos } from '../../features/contents/lib/youtubeBlocos.ts';
import { hydrateIdeasFromDemotedContents } from '../../features/ideas/lib/hydrateIdeasFromDemotedContents.ts';
import { normalizeIdea } from '../../features/ideas/lib/ideaText.ts';
import { lerAvaliacaoCriterios } from '../../features/library/lib/avaliacaoCriterios.ts';
import { normalizarRedesPostIt } from '../../features/planejamento/lib/redesPostIt.ts';
import { readAvisoDias } from '../../features/projects/lib/evento.ts';
import { comCoresDaSerie } from '../../features/settings/lib/serieColors.ts';
import {
  normalizeProjetoTipo,
  readFormatoList,
  readModoSequencia,
  readStatusSerie,
  readEstadoEditorial,
  readTipoDerivacao,
  unidadeProgressoDoItem,
  type AgendaItem,
  type Anotacao,
  type AppData,
  type BibliotecaGenero,
  type BibliotecaItem,
  type BibliotecaItemMeta,
  type BibliotecaProgressoEvento,
  type Cenario,
  type Clube,
  type ClubeConteudo,
  type ClubePasta,
  type ClubeSerie,
  type ConexaoStatus,
  type ContaMetrica,
  type Content,
  type ContentMetric,
  type ContentPlataforma,
  type DnaVoz,
  type EnergiaNivel,
  type FormatoEscolhidoNaPublicacao,
  type FuncaoEditorial,
  type FuncaoOrigem,
  type FuncaoPadraoSerie,
  type GoldenRule,
  type Idea,
  type Look,
  type MetricaOrigem,
  type PeriodoAnalise,
  type Pilar,
  type PlanejamentoPostIt,
  type Platform,
  type PostingTimeEntry,
  type Projeto,
  type ProjetoEtapa,
  type ProjetoLivro,
  type PublicacaoStatus,
  type RecordingBlock,
  type RedeSocial,
  type Serie,
  type SerieTipoAgrupamento,
  type Tema,
  type Template,
  type Temporada,
} from '../databaseTypes.ts';
import { isMissingLivroIdsColumn, isMissingNamedColumn, type Row } from './helpers.ts';
import {
  CONTENT_AGRUPAMENTO_COLUMNS,
  CONTENT_CLUBE_COLUMN,
  CONTENT_CONTAGEM_ORIGEM_COLUMNS,
  CONTENT_EDICAO_COLUMNS,
  CONTENT_ORDEM_EPISODIO_COLUMN,
  isMissingCarouselColumns,
  isMissingCicloColumn,
  isMissingContagemOrigemColumns,
  isMissingCreationColumn,
  isMissingEdicaoColumns,
  isMissingFuncaoColumns,
  isMissingLegendaBaseColumn,
  isMissingMilestoneColumn,
  isMissingPropostaColumn,
  isMissingPublicacaoColumns,
  isMissingPublicationKindColumn,
  isMissingPublishTimeColumn,
  isMissingRecordingTimeColumn,
  isMissingTemasTable,
  isMissingWritingNotesColumn,
  readCarouselColumns,
  readContaNaGradeOrigem,
  readLivroIds,
  readPilarOrigem,
  readPropostaColumn,
  readScriptOrigem,
  readYoutubeBlocosColumn,
  readYoutubeLongoColumns,
  schemaFlags,
} from './schemaGuards.ts';
import { acompanhamentoDaLinha, diaDaLinha, metaDaSerieDaLinha } from './settings.ts';

// ============================================================================
// MAPPERS (DB row → app type)
// ============================================================================


function parsePreferenceValue(value: string) {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}


export async function fetchPreferences(userId: string): Promise<AppData['preferences']> {
  if (!supabase) return {};
  const preferences = new Map<string, unknown>();
  const pageSize = 500;
  let lastKey: string | undefined;

  for (;;) {
    let query = supabase.from('user_preferences').select('key, value').eq('user_id', userId);
    if (lastKey !== undefined) query = query.gt('key', lastKey);
    const page = assertQuerySuccess('preferences fetch', await query.order('key').limit(pageSize)) ?? [];
    for (const row of page) preferences.set(row.key, parsePreferenceValue(row.value));
    if (page.length < pageSize) return Object.fromEntries(preferences);
    lastKey = page[page.length - 1].key;
  }
}

export function assertQuerySuccess<T>(label: string, result: { data: T; error: { message?: string } | null }): T {
  if (result.error) {
    throw new Error(`${label}: ${result.error.message || 'unknown database error'}`);
  }
  return result.data;
}


function readPublicacaoStatus(value: unknown): PublicacaoStatus {
  if (value === 'publicada' || value === 'nao_publicada' || value === 'removida' || value === 'programada' || value === 'prevista') {
    return value;
  }
  // Legado: agendada e qualquer valor estranho entram como prevista.
  return 'prevista';
}

function readRede(value: unknown): RedeSocial | null {
  return value === 'instagram' || value === 'tiktok' || value === 'youtube' || value === 'blog' || value === 'outra'
    ? value
    : null;
}

function readFormatoPublicacao(value: unknown): FormatoEscolhidoNaPublicacao | null {
  return value === 'short' || value === 'video-longo' || value === 'reels' || value === 'carrossel' || value === 'stories' ? value : null;
}

function readConexaoStatus(value: unknown): ConexaoStatus {
  return value === 'conectada' || value === 'expirada' || value === 'erro' ? value : 'nao_conectada';
}

function readTextoOpcional(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function readMetricaOrigem(value: unknown): MetricaOrigem {
  return value === 'importacao' || value === 'api' ? value : 'manual';
}

function numeroNaoNegativo(value: unknown): number | null {
  const bruto = typeof value === 'string' && value.trim() ? Number(value) : value;
  if (typeof bruto !== 'number' || !Number.isFinite(bruto) || bruto < 0) return null;
  return bruto;
}

function extrasDaLinha(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function mapContentPlataforma(p: Row): ContentPlataforma {
  return {
    id: p.id,
    contentId: p.content_id,
    platformId: String(p.platform_id),
    legenda: p.legenda || '',
    hashtags: p.hashtags || '',
    publishDate: p.publish_date,
    publishTime: p.publish_time,
    publishDateEnabled: p.publish_date_enabled ?? (p.publish_date != null),
    publicationKind: p.publication_kind === 'repost' ? 'repost' : 'post',
    ciclo: typeof p.ciclo === 'number' && p.ciclo >= 1
      ? Math.floor(p.ciclo)
      : (p.publication_kind === 'repost' ? 2 : 1),
    status: readPublicacaoStatus(p.status),
    realizadaManualEm: p.realizada_manual_em ?? null,
    realizadaApiEm: p.realizada_api_em ?? null,
    postCodigo: p.post_codigo ?? null,
    postUrl: p.post_url ?? null,
    externoId: readTextoOpcional(p.externo_id),
    legendaPropria: p.legenda_propria === true,
    contaNaGrade: p.conta_na_grade === false ? false : true,
    formatoPublicacao: readFormatoPublicacao(p.formato_publicacao),
  };
}

function readEnergiaNivel(value: unknown): EnergiaNivel | null {
  return value === 'baixa' || value === 'média' || value === 'alta' ? value : null;
}

function readFuncaoEditorial(value: unknown): FuncaoEditorial | null {
  return value === 'atrair' || value === 'converter' || value === 'aprofundar'
    || value === 'comunidade' || value === 'acao' || value === 'reter'
    ? value
    : null;
}

function readFuncaoPadrao(value: unknown): FuncaoPadraoSerie | null {
  if (value === 'varia') return 'varia';
  return readFuncaoEditorial(value);
}

function readTipoAgrupamento(value: unknown): SerieTipoAgrupamento | null {
  return value === 'familia' || value === 'serie' || value === 'quadro' ? value : null;
}

function readFuncaoOrigem(value: unknown): FuncaoOrigem | null {
  return value === 'herdada' || value === 'escolhida' || value === 'nenhuma'
    || value === 'aplicada' || value === 'migrada'
    ? value
    : null;
}

function textoFicha(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

function simNaoFicha(value: unknown): 'sim' | 'nao' | undefined {
  return value === 'sim' || value === 'nao' ? value : undefined;
}

function listaFicha(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const itens = value.map(item => (typeof item === 'string' ? item.trim() : '')).filter(Boolean);
  return itens.length ? itens : undefined;
}

function fichaDaLinha(r: Row): BibliotecaItemMeta {
  const ficha: BibliotecaItemMeta = {};
  const texto = (coluna: string, campo: keyof BibliotecaItemMeta) => {
    const valor = textoFicha(r[coluna]);
    if (valor) (ficha as Record<string, unknown>)[campo] = valor;
  };
  texto('editora', 'editora');
  texto('ano_publicacao', 'anoPublicacao');
  texto('isbn', 'isbn');
  texto('idioma', 'idioma');
  texto('traducao', 'traducao');
  texto('serie_colecao', 'serieColecao');
  texto('volume_serie', 'volumeSerie');
  texto('colecao_nome', 'colecaoNome');
  texto('genero_autor', 'generoAutor');
  texto('pais_autor', 'paisAutor');
  texto('raca_autor', 'racaAutor');
  texto('duracao', 'duracao');
  texto('episodios', 'episodios');
  texto('duracao_por_episodio', 'duracaoPorEpisodio');
  texto('roteirista', 'roteirista');
  texto('distribuidora', 'distribuidora');
  texto('plataforma', 'plataforma');
  texto('data_lancamento', 'dataLancamento');
  texto('pais_origem', 'paisOrigem');
  texto('nome_da_serie', 'nomeDaSerie');
  texto('quem_indicou', 'quemIndicou');
  texto('motivo_escolha', 'motivoEscolha');
  const colecao = simNaoFicha(r.colecao_status);
  if (colecao) ficha.colecaoStatus = colecao;
  const serie = simNaoFicha(r.faz_parte_de_serie);
  if (serie) ficha.fazParteDeSerie = serie;
  const tags = listaFicha(r.tags_personalizadas);
  if (tags) ficha.tagsPersonalizadas = tags;
  const capitulos = listaFicha(r.capitulos_cobertos);
  if (capitulos) ficha.capitulosCobertos = capitulos;
  const criterios = lerAvaliacaoCriterios(r.avaliacao_criterios);
  if (criterios) ficha.avaliacaoCriterios = criterios;
  return ficha;
}


export const mp = {
  platform: (r: Row): Platform => ({
    id: String(r.id), userId: r.user_id, nome: r.nome, ativo: r.ativo, createdAt: r.created_at,
    rede: readRede(r.rede),
    handle: readTextoOpcional(r.handle),
    conexao: {
      status: readConexaoStatus(r.conexao_status),
      provedor: readTextoOpcional(r.conexao_provedor),
      contaExternaId: readTextoOpcional(r.conexao_conta_externa_id),
      atualizadaEm: readTextoOpcional(r.conexao_atualizada_em),
    },
    updatedAt: readTextoOpcional(r.updated_at),
  }),
  dnaVoz: (r: Row): DnaVoz => ({
    id: r.id, userId: r.user_id,
    promessaCentral: r.promessa_central || '', publico: r.publico || '', tom: r.tom || '',
    naoFaco: r.nao_faco || [], alertas: r.alertas || [], updatedAt: r.updated_at,
  }),
  pilar: (r: Row): Pilar => ({
    id: r.id, userId: r.user_id, nome: r.nome, descricao: r.descricao || '',
    cor: r.cor, ativo: r.ativo,
    frequenciaSemanal: r.frequencia_semanal ?? null,
    metaCiclo: r.meta_ciclo ?? null,
    legendaBase: typeof r.legenda_base === 'string' && r.legenda_base.trim() ? r.legenda_base : null,
    createdAt: r.created_at, updatedAt: r.updated_at,
    plataformas: (r.pilar_plataformas || []).map((p: Row) => ({
      pilarId: p.pilar_id, platformId: p.platform_id, hashtags: p.hashtags || '',
      melhoresDias: Array.isArray(p.melhores_dias)
        ? p.melhores_dias.filter((day: number) => day >= 0 && day <= 6)
        : [],
      janelaHorarioInicio: p.janela_inicio ?? null,
      janelaHorarioFim: p.janela_fim ?? null,
    })),
  }),
  serie: (r: Row): Serie => ({
    id: r.id, userId: r.user_id, name: r.name, template: r.template || '',
    notes: r.notes || '', slotPadrao: r.slot_padrao, formatoVisualPadrao: readFormatoList(r.formato_visual_padrao),
    estruturaRoteiro: r.estrutura_roteiro, cor: r.cor,
    capaUrl: r.capa_url || null,
    ativa: r.ativa ?? true, status: readStatusSerie(r.status), frequenciaRecomendada: r.frequencia_recomendada,
    ...('estado_editorial' in r
      ? {
        estadoEditorial: readEstadoEditorial(r.estado_editorial),
        estadoInicio: typeof r.estado_inicio === 'string' && r.estado_inicio ? String(r.estado_inicio).slice(0, 10) : null,
        estadoFim: typeof r.estado_fim === 'string' && r.estado_fim ? String(r.estado_fim).slice(0, 10) : null,
        retomarEm: typeof r.retomar_em === 'string' && r.retomar_em ? String(r.retomar_em).slice(0, 10) : null,
      }
      : {}),
    frequenciaVezes: typeof r.frequencia_vezes === 'number' ? r.frequencia_vezes : null,
    ...('frequencia_minimo' in r
      ? { frequenciaMinimo: typeof r.frequencia_minimo === 'number' ? r.frequencia_minimo : null }
      : {}),
    ...('frequencia_maximo' in r
      ? { frequenciaMaximo: typeof r.frequencia_maximo === 'number' ? r.frequencia_maximo : null }
      : {}),
    frequenciaUnidade: typeof r.frequencia_unidade === 'string' && r.frequencia_unidade
      ? r.frequencia_unidade
      : null,
    frequenciaAPartirDe: typeof r.frequencia_a_partir_de === 'string' && r.frequencia_a_partir_de
      ? String(r.frequencia_a_partir_de).slice(0, 10)
      : null,
    frequenciaAncora: typeof r.frequencia_ancora === 'string' && r.frequencia_ancora
      ? String(r.frequencia_ancora).slice(0, 10)
      : null,
    funcaoPadrao: readFuncaoPadrao(r.funcao_padrao),
    energiaPadrao: readEnergiaNivel(r.energia_padrao),
    pilarPrincipalId: typeof r.pilar_principal_id === 'string' && r.pilar_principal_id ? r.pilar_principal_id : null,
    motivoSalvar: typeof r.motivo_salvar === 'string' ? r.motivo_salvar : null,
    motivoEnviar: typeof r.motivo_enviar === 'string' ? r.motivo_enviar : null,
    legendaBase: typeof r.legenda_base === 'string' ? r.legenda_base : null,
    ...('youtube_titulo_base' in r
      ? {youtubeTituloBase: typeof r.youtube_titulo_base === 'string' ? r.youtube_titulo_base : null}
      : {}),
    ...('youtube_descricao_base' in r
      ? {youtubeDescricaoBase: typeof r.youtube_descricao_base === 'string' ? r.youtube_descricao_base : null}
      : {}),
    parentId: typeof r.parent_id === 'string' && r.parent_id ? r.parent_id : null,
    usaTemporadas: r.usa_temporadas === true,
    tipoAgrupamento: readTipoAgrupamento(r.tipo_agrupamento),
    semPilar: r.sem_pilar === true,
    acompanharContinuidade: r.acompanhar_continuidade === true,
    usaCorDaSerie: r.usa_cor_da_serie === true,
    focoRedes: normalizarRedesPostIt(r.foco_redes),
    modoSequencia: readModoSequencia(r.modo_sequencia),
    ...('fluxo_producao_padrao' in r
      ? {fluxoProducaoPadrao: r.fluxo_producao_padrao === 'simplificado' ? 'simplificado' : 'completo'}
      : {}),
    // Sem a tabela (migração 20261103120000) fica undefined: aí vale a coluna antiga.
    acompanhamentos: Array.isArray(r.serie_acompanhamento) ? r.serie_acompanhamento.flatMap(acompanhamentoDaLinha) : undefined,
    metasPorEscopo: Array.isArray(r.serie_meta) ? r.serie_meta.flatMap(metaDaSerieDaLinha) : undefined,
    createdAt: r.created_at, updatedAt: r.updated_at,
    pilarIds: (r.serie_pilares || []).map((sp: Row) => sp.pilar_id),
    plataformas: (r.serie_plataformas || []).map((sp: Row) => ({
      serieId: sp.serie_id,
      platformId: String(sp.platform_id),
      hashtags: sp.hashtags || '',
      legenda: typeof sp.legenda === 'string' ? sp.legenda : null,
      formato: readFormatoPublicacao(sp.formato),
    })),
  }),
  temporada: (r: Row): Temporada => ({
    id: String(r.id),
    userId: r.user_id,
    serieId: String(r.serie_id),
    nome: typeof r.nome === 'string' ? r.nome : '',
    descricao: typeof r.descricao === 'string' && r.descricao.trim() ? r.descricao : null,
    focoRedes: normalizarRedesPostIt(r.foco_redes),
    frequenciaVezes: typeof r.frequencia_vezes === 'number' ? r.frequencia_vezes : null,
    ...('frequencia_minimo' in r
      ? { frequenciaMinimo: typeof r.frequencia_minimo === 'number' ? r.frequencia_minimo : null }
      : {}),
    ...('frequencia_maximo' in r
      ? { frequenciaMaximo: typeof r.frequencia_maximo === 'number' ? r.frequencia_maximo : null }
      : {}),
    frequenciaUnidade: typeof r.frequencia_unidade === 'string' && r.frequencia_unidade ? r.frequencia_unidade : null,
    frequenciaAPartirDe: typeof r.frequencia_a_partir_de === 'string' && r.frequencia_a_partir_de
      ? String(r.frequencia_a_partir_de).slice(0, 10)
      : null,
    frequenciaAncora: typeof r.frequencia_ancora === 'string' && r.frequencia_ancora
      ? String(r.frequencia_ancora).slice(0, 10)
      : null,
    acompanhar: r.acompanhar === true,
    ritmoProprio: r.ritmo_proprio === true,
    acompanhamentoInicio: typeof r.acompanhamento_inicio === 'string' && r.acompanhamento_inicio ? r.acompanhamento_inicio.slice(0, 10) : null,
    acompanhamentoTermino: typeof r.acompanhamento_termino === 'string' && r.acompanhamento_termino ? r.acompanhamento_termino.slice(0, 10) : null,
    distanciaMaxDias: typeof r.distancia_max_dias === 'number' && r.distancia_max_dias > 0 ? r.distancia_max_dias : null,
    evitarDiasSeguidos: r.evitar_dias_seguidos === true,
    status: readStatusSerie(r.status),
    arquivadaEm: typeof r.arquivada_em === 'string' && r.arquivada_em ? r.arquivada_em.slice(0, 10) : null,
    createdAt: r.created_at,
  }),
  tema: (r: Row): Tema => ({
    id: r.id,
    userId: r.user_id,
    nome: typeof r.nome === 'string' ? r.nome : '',
    createdAt: r.created_at,
  }),
  clube: (r: Row): Clube => ({
    id: String(r.id),
    userId: r.user_id,
    nome: typeof r.nome === 'string' ? r.nome : '',
    descricao: typeof r.descricao === 'string' ? r.descricao : '',
    cor: typeof r.cor === 'string' && r.cor ? r.cor : null,
    capaUrl: typeof r.capa_url === 'string' && r.capa_url.trim() ? r.capa_url.trim() : null,
    origem: r.origem === 'catarse' || r.origem === 'apoiase' ? r.origem : 'outro',
    url: typeof r.url === 'string' && r.url.trim() ? r.url.trim() : null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }),
  clubeConteudo: (r: Row): ClubeConteudo => ({
    id: String(r.id),
    userId: r.user_id,
    clubeId: String(r.clube_id),
    contentId: String(r.content_id),
    pastaId: typeof r.pasta_id === 'string' && r.pasta_id ? r.pasta_id : null,
    ordem: typeof r.ordem === 'number' && r.ordem > 0 ? r.ordem : 1,
    createdAt: r.created_at,
  }),
  clubePasta: (r: Row): ClubePasta => ({
    id: String(r.id),
    userId: r.user_id,
    clubeId: String(r.clube_id),
    nome: typeof r.nome === 'string' ? r.nome : '',
    ordem: typeof r.ordem === 'number' && r.ordem > 0 ? r.ordem : 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }),
  clubeSerie: (r: Row): ClubeSerie => ({
    id: String(r.id),
    userId: r.user_id,
    clubeId: String(r.clube_id),
    serieId: String(r.serie_id),
    pastaId: typeof r.pasta_id === 'string' && r.pasta_id ? r.pasta_id : null,
    ordem: typeof r.ordem === 'number' && r.ordem > 0 ? r.ordem : 1,
    createdAt: r.created_at,
  }),
  cenario: (r: Row): Cenario => ({
    id: r.id, userId: r.user_id, nome: r.nome, descricao: r.descricao || '',
    tempoSetupMinutos: r.tempo_setup_minutos ?? 0, ativo: r.ativo, createdAt: r.created_at,
  }),
  look: (r: Row): Look => ({
    id: r.id, userId: r.user_id, numero: r.numero, descricao: r.descricao || '',
    cenarioId: r.cenario_id, ativo: r.ativo, createdAt: r.created_at,
  }),
  genero: (r: Row): BibliotecaGenero => ({
    id: r.id, userId: r.user_id, nome: r.nome, tipo: r.tipo, createdAt: r.created_at,
  }),
  anotacao: (r: Row): Anotacao => ({
    id: r.id, userId: r.user_id, itemId: r.item_id, texto: r.texto, tipo: r.tipo,
    capituloRef: r.capitulo_ref, contentPotential: r.content_potential ?? false,
    destilada: r.destilada ?? false,
    createdAt: r.created_at, deletedAt: r.deleted_at,
  }),
  bibliotecaItem: (r: Row): BibliotecaItem => ({
    id: r.id, userId: r.user_id, tipo: r.tipo, titulo: r.titulo,
    autorDiretor: r.autor_diretor || '', capaUrl: r.capa_url, status: r.status,
    dataInicio: r.data_inicio, dataFim: r.data_fim, avaliacao: r.avaliacao,
    notasGerais: r.notas_gerais, potencialConteudo: r.potencial_conteudo,
    totalPaginas: r.total_paginas, paginasLidas: r.paginas_lidas,
    percentualLido: r.percentual_lido ?? null,
    metaDataInicio: r.meta_data_inicio ?? null,
    metaDataFim: r.meta_data_fim ?? null,
    metaProgressoInicial: r.meta_progresso_inicial ?? null,
    formatoLeitura:
      r.formato_leitura_padrao === 'physical' ||
      r.formato_leitura_padrao === 'ebook' ||
      r.formato_leitura_padrao === 'audiobook'
        ? r.formato_leitura_padrao
        : null,
    capaCustomizadaUsuario: Boolean(r.capa_customizada_usuario),
    classificacoesBibliograficas: Array.isArray(r.classificacoes_bibliograficas)
      ? r.classificacoes_bibliograficas
      : [],
    createdAt: r.created_at, updatedAt: r.updated_at, deletedAt: r.deleted_at,
    generoIds: (r.item_generos || []).map((g: Row) => g.biblioteca_generos?.nome || g.genero_id),
    anotacoes: (r.anotacoes || []).filter((a: Row) => !a.deleted_at).map(mp.anotacao),
    ficha: fichaDaLinha(r),
    unidadeProgresso: r.unidade_progresso ?? null,
  }),
  progressoEvento: (r: Row): BibliotecaProgressoEvento => ({
    id: r.id, itemId: r.item_id, occurredAt: r.occurred_at,
    delta: Number(r.delta) || 0, valorAtual: Number(r.valor_atual) || 0, unidade: r.unidade,
  }),
  content: (r: Row): Content => ({
    id: r.id, userId: r.user_id, title: r.title, status: normalizeContentStatus(r.status),
    classificacao: r.classificacao,
    slotType: r.slot_type, seriesId: r.series_id, pilarId: r.pilar_id,
    lookId: r.look_id, cenarioId: r.cenario_id, bibliotecaItemId: r.biblioteca_item_id,
    livroIds: readLivroIds(r),
    formatoVisual: r.formato_visual, energiaNecessaria: r.energia_necessaria,
    funcao: readFuncaoEditorial(r.funcao),
    funcaoOrigem: readFuncaoOrigem(r.funcao_origem),
    classificacaoCongeladaEm: r.classificacao_congelada_em ?? null,
    contaNaGrade: r.conta_na_grade === false ? false : true,
    contaNaGradeOrigem: readContaNaGradeOrigem(r.conta_na_grade_origem),
    pilarOrigem: readPilarOrigem(r.pilar_origem),
    scriptOrigem: readScriptOrigem(r.script_origem),
    pautaDefinida: typeof r.pauta_definida === 'boolean' ? r.pauta_definida : null,
    redeReferenciaCongeladaId: typeof r.rede_referencia_congelada_id === 'string' && r.rede_referencia_congelada_id
      ? r.rede_referencia_congelada_id
      : null,
    legendaBase: typeof r.legenda_base === 'string' ? r.legenda_base : null,
    publishDate: r.publish_date, publishTime: r.publish_time, recordingDate: r.recording_date,
    recordingTime: typeof r.recording_time === 'string' ? r.recording_time : null,
    recordedAt: r.recorded_at ?? null, postedAt: r.posted_at ?? null,
    ...('status_entered_at' in r
      ? {statusEnteredAt: typeof r.status_entered_at === 'string' ? r.status_entered_at : null}
      : {}),
    // Sem a coluna na consulta fica ausente, para o salvar não apagar o valor do servidor.
    ...('edicao_concluida_em' in r ? {edicaoConcluidaEm: r.edicao_concluida_em ?? null} : {}),
    ...('edicao_dispensada' in r ? {edicaoDispensada: r.edicao_dispensada === true} : {}),
    link: r.link,
    publishDateEnabled: r.publish_date_enabled ?? (r.publish_date != null),
    recordingDateEnabled: r.recording_date_enabled ?? (r.recording_date != null),
    script: r.script,
    // Sem a coluna, fica undefined: lista vazia de verdade não pode ser lida como "não carregou".
    scriptNotes: 'script_notes' in r ? (Array.isArray(r.script_notes) ? r.script_notes : []) : undefined as unknown as Content['scriptNotes'],
    tags: r.tags || [],
    origemConteudoId: typeof r.origem_conteudo_id === 'string' && r.origem_conteudo_id
      ? r.origem_conteudo_id
      : null,
    ...('tipo_derivacao' in r
      ? { tipoDerivacao: readTipoDerivacao(r.tipo_derivacao) }
      : {}),
    ...('depende_da_origem' in r
      ? { dependeDaOrigem: r.depende_da_origem === true }
      : {}),
    ...('versao_vigente' in r
      ? { versaoVigente: r.versao_vigente !== false }
      : {}),
    ...('fluxo_producao' in r
      ? {
          fluxoProducao: r.fluxo_producao === 'simplificado' || r.fluxo_producao === 'completo'
            ? r.fluxo_producao
            : null,
        }
      : {}),
    temporadaId: typeof r.temporada_id === 'string' && r.temporada_id ? r.temporada_id : null,
    ...('clube_id' in r
      ? {clubeId: typeof r.clube_id === 'string' && r.clube_id ? r.clube_id : null}
      : {}),
    // Sem a coluna na leitura fica undefined: gravar não apaga a ordem do servidor.
    ordemEpisodio: typeof r.ordem_episodio === 'number' ? r.ordem_episodio : r.ordem_episodio === null ? null : undefined,
    notes: r.notes, referencias: r.referencias,
    writingNotes: r.writing_notes,
    ...readCarouselColumns(r),
    ...readPropostaColumn(r),
    ...readYoutubeLongoColumns(r),
    ...readYoutubeBlocosColumn(r),
    createdAt: r.created_at, updatedAt: r.updated_at, deletedAt: r.deleted_at,
    archivedAt: r.archived_at ?? null,
    legacyIdeaId: r.legacy_idea_id ?? null,
    plataformas: (r.content_plataformas || []).map((p: Row) => mapContentPlataforma(p)),
  }),
  idea: (r: Row): Idea => normalizeIdea({
    id: r.id,
    userId: r.user_id,
    title: r.title ?? null,
    notes: r.notes ?? null,
    text: r.text,
    pilarId: r.pilar_id,
    seriesId: r.series_id, origemId: r.origem_id,
    promotedToContentId: r.promoted_to_content_id,
    demotedFromContentId: r.demoted_from_content_id ?? null,
    archived: r.archived,
    createdAt: r.created_at,
  }),
  projeto: (r: Row): Projeto => ({
    id: r.id, userId: r.user_id, nome: r.nome, tipo: normalizeProjetoTipo(r.tipo), status: r.status,
    dataInicio: r.data_inicio, dataFim: r.data_fim, avisoDias: readAvisoDias(r.aviso_dias),
    metaConteudos: r.meta_conteudos,
    bibliotecaItemId: r.biblioteca_item_id, brand: r.brand, brandColor: r.brand_color,
    color: r.color || null, value: r.value, currency: r.currency || 'BRL',
    driveUrl: r.drive_url || null, shareToken: r.share_token || null, notes: r.notes,
    tipoPersonalizado: typeof r.tipo_personalizado === 'string' && r.tipo_personalizado.trim()
      ? r.tipo_personalizado.trim()
      : null,
    createdAt: r.created_at, updatedAt: r.updated_at, deletedAt: r.deleted_at,
    etapas: (r.projeto_etapas || []).map((e: Row) => ({
      id: e.id, projetoId: e.projeto_id, nome: e.nome, ordem: e.ordem,
      status: e.status, dataPrazo: e.data_prazo, createdAt: e.created_at,
    })),
    contentIds: (r.projeto_conteudos || []).map((pc: Row) => pc.content_id),
    livros: (r.projeto_livros || []).map((livro: Row) => ({
      id: livro.id,
      projetoId: livro.projeto_id,
      userId: livro.user_id,
      nome: livro.nome,
      bibliotecaItemId: livro.biblioteca_item_id ?? null,
      totalPaginas: livro.total_paginas ?? null,
      metaPaginasDia: livro.meta_paginas_dia ?? null,
      dataInicio: livro.data_inicio ?? null,
      dataFim: livro.data_fim ?? null,
      dataInicioMeta: livro.data_inicio_meta ?? null,
      dataFimMeta: livro.data_fim_meta ?? null,
      progressoInicial: livro.progresso_inicial ?? null,
      createdAt: livro.created_at,
    })),
  }),
  recordingBlock: (r: Row): RecordingBlock => ({
    id: r.id, userId: r.user_id, name: r.name,
    lookLabel: r.look_label, cenarioLabel: r.cenario_label,
    productionNotes: r.production_notes, metadata: r.metadata || {},
    createdAt: r.created_at,
    contents: (r.recording_block_contents || []).map((c: Row) => ({
      blockId: c.block_id, contentId: c.content_id, ordem: c.ordem, gravado: c.gravado,
    })),
  }),
  template: (r: Row): Template => ({
    id: r.id, userId: r.user_id, nome: r.nome, platformId: r.platform_id,
    type: r.type || 'roteiro', seriesId: r.series_id, estrutura: r.estrutura || [], ativo: r.ativo,
    createdAt: r.created_at, updatedAt: r.updated_at,
  }),
  agendaItem: (r: Row): AgendaItem => ({
    id: r.id, userId: r.user_id, title: r.title,
    date: r.date ? String(r.date).slice(0, 10) : r.date,
    time: r.time,
    tipo: r.tipo, projetoId: r.projeto_id, createdAt: r.created_at,
    notes: r.notes ?? null,
    dateEnd: r.date_end ? String(r.date_end).slice(0, 10) : null,
    projetoLivroId: r.projeto_livro_id ?? null,
    bibliotecaItemId: r.biblioteca_item_id ?? null,
    planoLeitura: r.tipo === 'Período de leitura' && r.leitura_total_paginas > 0 ? {
      totalPaginas: r.leitura_total_paginas,
      metaPaginasDia: r.leitura_meta_paginas_dia ?? null,
      paginaInicial: r.leitura_pagina_inicial ?? null,
    } : null,
    completedAt: r.completed_at ?? null,
  }),
  postIt: (r: Row): PlanejamentoPostIt => ({
    id: r.id,
    userId: r.user_id,
    texto: r.texto ?? '',
    date: r.date ? String(r.date).slice(0, 10) : null,
    contentId: r.content_id ?? null,
    serieId: typeof r.serie_id === 'string' && r.serie_id ? r.serie_id : null,
    pilarId: typeof r.pilar_id === 'string' && r.pilar_id ? r.pilar_id : null,
    objetivo: readFuncaoEditorial(r.objetivo),
    redes: normalizarRedesPostIt(r.redes),
    contaIds: Array.isArray(r.conta_ids) ? r.conta_ids.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0) : [],
    pautaDefinida: typeof r.pauta_definida === 'boolean' ? r.pauta_definida : null,
    ordem: typeof r.ordem === 'number' ? r.ordem : null,
    ...('fixado' in r ? { fixado: r.fixado === true } : {}),
    ...('origem' in r
      ? {
          origem: r.origem === 'sugestao' || r.origem === 'compromisso' ? r.origem : 'manual',
        }
      : {}),
    createdAt: r.created_at,
    updatedAt: r.updated_at ?? r.created_at,
  }),
  goldenRule: (r: Row): GoldenRule => ({
    id: r.id, userId: r.user_id, descricao: r.descricao, titulo: r.titulo, cor: r.cor,
    tipo: r.tipo, condicao: r.condicao, periodo: r.periodo, valor: r.valor,
    minimo: r.minimo, maximo: r.maximo, ativa: r.ativa,
    createdAt: r.created_at,
  }),
  contentMetric: (r: Row): ContentMetric => ({
    id: r.id, userId: r.user_id, contentId: r.content_id, platformId: String(r.platform_id),
    publicacaoId: r.publicacao_id == null ? null : String(r.publicacao_id),
    origem: readMetricaOrigem(r.origem),
    atualizadoEm: readTextoOpcional(r.atualizado_em) ?? readTextoOpcional(r.created_at),
    views: r.views, likes: r.likes, comments: r.comments, saves: r.saves,
    shares: r.shares, reposts: r.reposts, newFollowers: r.new_followers,
    accountsReached: r.accounts_reached, watchTime: r.watch_time,
    retentionRate: r.retention_rate, completionRate: r.completion_rate,
    qualitativeNotes: r.qualitative_notes, registeredAt: r.registered_at,
    createdAt: r.created_at,
  }),
  contaMetrica: (r: Row): ContaMetrica => ({
    id: String(r.id),
    userId: String(r.user_id),
    platformId: String(r.platform_id),
    registradoEm: diaDaLinha(r.registrado_em) ?? String(r.registrado_em ?? '').slice(0, 10),
    seguidores: numeroNaoNegativo(r.seguidores),
    alcance: numeroNaoNegativo(r.alcance),
    visualizacoes: numeroNaoNegativo(r.visualizacoes),
    interacoes: numeroNaoNegativo(r.interacoes),
    janelaDias: numeroNaoNegativo(r.janela_dias),
    extras: extrasDaLinha(r.extras),
    origem: readMetricaOrigem(r.origem),
    externoRef: readTextoOpcional(r.externo_ref),
    nota: typeof r.nota === 'string' ? r.nota : '',
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? r.created_at ?? ''),
  }),
  periodoAnalise: (r: Row): PeriodoAnalise => ({
    id: String(r.id),
    userId: String(r.user_id),
    nome: typeof r.nome === 'string' ? r.nome : '',
    inicio: diaDaLinha(r.inicio) ?? String(r.inicio ?? '').slice(0, 10),
    fim: diaDaLinha(r.fim) ?? String(r.fim ?? '').slice(0, 10),
    oQueMudei: typeof r.o_que_mudei === 'string' ? r.o_que_mudei : '',
    conclusao: typeof r.conclusao === 'string' ? r.conclusao : '',
    contaIds: [],
    createdAt: String(r.created_at ?? ''),
    updatedAt: String(r.updated_at ?? r.created_at ?? ''),
  }),
  postingTimeEntry: (r: Row): PostingTimeEntry => ({
    id: r.id, userId: r.user_id, platformId: r.platform_id ?? null,
    weekday: r.weekday as PostingTimeEntry['weekday'], time: r.time, createdAt: r.created_at,
  }),
};

/**
 * Publicações chegam com o id da conta. Antes o app trocava o id pelo nome da
 * plataforma, o que confundia duas contas da mesma rede.
 */
export function mapContentWithPlatforms(row: Row): Content {
  return mp.content(row);
}

async function fetchTemaIdsByContent(contentIds: readonly string[]): Promise<Map<string, string[]> | null> {
  if (!supabase || contentIds.length === 0) return new Map();
  const links = new Map<string, string[]>();
  const chunkSize = 100;

  for (let index = 0; index < contentIds.length; index += chunkSize) {
    const chunk = contentIds.slice(index, index + chunkSize);
    const {data, error} = await supabase
      .from('content_temas')
      .select('content_id, tema_id')
      .in('content_id', chunk);
    if (error) {
      if (isMissingTemasTable(error)) return null;
      throw new Error(`content_temas: ${error.message}`);
    }
    for (const row of data || []) {
      const contentId = String(row.content_id);
      const temaId = String(row.tema_id);
      const current = links.get(contentId) ?? [];
      current.push(temaId);
      links.set(contentId, current);
    }
  }

  return links;
}

/** Anexa os temas. Se a tabela ainda não existe, devolve o conteúdo como veio. */
export async function withTemaIds(contents: Content[]): Promise<Content[]> {
  if (contents.length === 0) return contents;
  const links = await fetchTemaIdsByContent(contents.map(content => content.id));
  if (!links) return contents;
  return contents.map(content => ({
    ...content,
    temaIds: links.get(content.id) ?? [],
  }));
}

const POSTED_CONTENT_STATUS = CONTENT_STATUS.POSTADO;
/** "Postado" é o valor antigo de Publicado, até a migração da etapa Edição mover os dados. */
export const POSTED_CONTENT_STATUS_FILTER = `(${POSTED_CONTENT_STATUS},Postado)`;
export const CONTENT_SUMMARY_LIMIT = 80;

/** Colunas leves para grade, calendário e filas — sem roteiro. */
const CONTENT_SCHEDULE_SELECT_COLUMNS = [
  'id',
  'user_id',
  'title',
  'status',
  'slot_type',
  'series_id',
  'pilar_id',
  'look_id',
  'cenario_id',
  'biblioteca_item_id',
  'formato_visual',
  'energia_necessaria',
  'publish_date',
  'publish_time',
  'publish_date_enabled',
  'recording_date',
  'link',
  'tags',
  'created_at',
  'updated_at',
  'deleted_at',
  'archived_at',
  'legacy_idea_id',
  'content_plataformas(id, content_id, platform_id, legenda, hashtags, publish_date, publish_time, publish_date_enabled, publication_kind)',
] as const;

const CONTENT_PLATAFORMAS_PUBLICACAO_COLUMNS = 'status, realizada_manual_em, realizada_api_em, post_codigo, post_url, legenda_propria, conta_na_grade';

function contentPlataformasSelect(includePublicacaoColumns: boolean, includeExternoId = false, includeFormatoPublicacao = false): string {
  const base = 'content_plataformas(id, content_id, platform_id, legenda, hashtags, publish_date, publish_time, publish_date_enabled, publication_kind';
  if (!includePublicacaoColumns) return base + ')';
  return base + ', ' + CONTENT_PLATAFORMAS_PUBLICACAO_COLUMNS
    + (includeExternoId ? ', externo_id' : '')
    + (includeFormatoPublicacao ? ', formato_publicacao' : '') + ')';
}

function isMissingExternoIdColumn(error: {message?: string} | null | undefined) {
  return !!error?.message && isMissingNamedColumn(error.message, 'externo_id');
}

const CONTENT_SCHEDULE_MILESTONE_COLUMNS = ['recorded_at', 'posted_at'] as const;

const CONTENT_SCHEDULE_FUNCAO_COLUMNS = [
  'funcao',
  'funcao_origem',
  'classificacao_congelada_em',
  'conta_na_grade',
] as const;

export function buildContentScheduleSelect(
  includeMilestones: boolean,
  includeCreationColumns = true,
  includeFuncaoColumns = true,
  includePublicacaoColumns = true,
  includeLegendaBase = true,
  includeLivroIds = true,
  includeRecordingTime = true,
  includeContagemOrigem = true,
  includeExternoId = true,
  includeWritingMode = true,
  includeEdicao = true,
  includeAgrupamento = true,
  includeOrdemEpisodio = true,
  includeFormatoPublicacao = true,
  includeClube = true,
  includeStatusEntered = true,
): string {
  let columns: readonly string[] = includeMilestones
    ? [
        ...CONTENT_SCHEDULE_SELECT_COLUMNS.slice(0, 15),
        ...CONTENT_SCHEDULE_MILESTONE_COLUMNS,
        ...CONTENT_SCHEDULE_SELECT_COLUMNS.slice(15),
      ]
    : [...CONTENT_SCHEDULE_SELECT_COLUMNS];
  if (!includeCreationColumns) {
    columns = columns.filter(
      column => column !== 'archived_at' && column !== 'legacy_idea_id',
    );
  }
  if (includeFuncaoColumns) {
    const relation = columns[columns.length - 1];
    columns = [...columns.slice(0, -1), ...CONTENT_SCHEDULE_FUNCAO_COLUMNS, relation];
  }
  if (includeLegendaBase) {
    const relation = columns[columns.length - 1];
    columns = [...columns.slice(0, -1), 'legenda_base', relation];
  }
  if (includeLivroIds) {
    const relation = columns[columns.length - 1];
    columns = [...columns.slice(0, -1), 'livro_ids', relation];
  }
  if (includeRecordingTime) {
    const relation = columns[columns.length - 1];
    columns = [...columns.slice(0, -1), 'recording_time', relation];
  }
  if (includeContagemOrigem) {
    const relation = columns[columns.length - 1];
    columns = [...columns.slice(0, -1), ...CONTENT_CONTAGEM_ORIGEM_COLUMNS, relation];
  }
  if (includeAgrupamento) {
    const relation = columns[columns.length - 1];
    columns = [...columns.slice(0, -1), ...CONTENT_AGRUPAMENTO_COLUMNS, relation];
  }
  if (includeOrdemEpisodio) {
    const relation = columns[columns.length - 1];
    columns = [...columns.slice(0, -1), CONTENT_ORDEM_EPISODIO_COLUMN, relation];
  }
  if (includeClube) {
    const relation = columns[columns.length - 1];
    columns = [...columns.slice(0, -1), CONTENT_CLUBE_COLUMN, relation];
  }
  if (includeStatusEntered) {
    const relation = columns[columns.length - 1];
    columns = [...columns.slice(0, -1), 'status_entered_at', relation];
  }
  if (includeWritingMode) {
    // Leve: só o modo. As telas vêm com o corpo, como o roteiro.
    const relation = columns[columns.length - 1];
    columns = [...columns.slice(0, -1), 'writing_mode', relation];
  }
  if (includeEdicao) {
    // A lista precisa saber o que está pronto para publicar.
    const relation = columns[columns.length - 1];
    columns = [...columns.slice(0, -1), ...CONTENT_EDICAO_COLUMNS, relation];
  }
  if (includePublicacaoColumns) {
    columns = columns.map(column => (
      column.startsWith('content_plataformas(') ? contentPlataformasSelect(true, includeExternoId, includeFormatoPublicacao) : column
    ));
  }
  return columns.join(', ');
}

type SupabaseListResult<T> = { data: T | null; error: { message?: string } | null; count?: number | null };

export async function runContentScheduleSelect<T>(
  label: string,
  run: (select: string) => PromiseLike<SupabaseListResult<T>>,
): Promise<SupabaseListResult<T>> {
  let includeMilestones = true;
  let includeCreationColumns = true;
  let includeFuncaoColumns = true;
  let includePublicacaoColumns = true;
  let includeLegendaBase = true;
  let includeLivroIds = true;
  let includeRecordingTime = true;
  let includeContagemOrigem = true;
  let includeExternoId = true;
  let includeWritingMode = true;
  let includeEdicao = true;
  let includeAgrupamento = true;
  let includeOrdemEpisodio = true;
  let includeFormatoPublicacao = true;
  let includeClube = true;
  let includeStatusEntered = true;

  for (let attempt = 0; attempt < 18; attempt += 1) {
    const result = await run(
      buildContentScheduleSelect(
        includeMilestones,
        includeCreationColumns,
        includeFuncaoColumns,
        includePublicacaoColumns,
        includeLegendaBase,
        includeLivroIds,
        includeRecordingTime,
        includeContagemOrigem,
        includeExternoId,
        includeWritingMode,
        includeEdicao,
        includeAgrupamento,
        includeOrdemEpisodio,
        includeFormatoPublicacao,
        includeClube,
        includeStatusEntered,
      ),
    );
    if (!result.error) return result;
    // Sem a migração 20261103200000: lê sem o formato escolhido (vale a dedução).
    if (includeFormatoPublicacao && isMissingNamedColumn(result.error?.message ?? '', 'formato_publicacao')) {
      includeFormatoPublicacao = false;
      continue;
    }
    if (includeOrdemEpisodio && isMissingNamedColumn(result.error?.message ?? '', CONTENT_ORDEM_EPISODIO_COLUMN)) {
      includeOrdemEpisodio = false;
      continue;
    }
    if (includeClube && isMissingNamedColumn(result.error?.message ?? '', CONTENT_CLUBE_COLUMN)) {
      includeClube = false;
      continue;
    }
    if (includeStatusEntered && isMissingNamedColumn(result.error?.message ?? '', 'status_entered_at')) {
      includeStatusEntered = false;
      continue;
    }
    if (includeEdicao && isMissingEdicaoColumns(result.error)) {
      includeEdicao = false;
      continue;
    }
    if (includeWritingMode && isMissingCarouselColumns(result.error)) {
      // Migração do carrossel ainda não rodou: a lista carrega sem o modo.
      schemaFlags.contentCarouselColumnsAvailable = false;
      includeWritingMode = false;
      continue;
    }
    if (includeExternoId && isMissingExternoIdColumn(result.error)) {
      includeExternoId = false;
      continue;
    }
    if (includeAgrupamento && CONTENT_AGRUPAMENTO_COLUMNS.some(column =>
      isMissingNamedColumn(result.error?.message ?? '', column),
    )) {
      includeAgrupamento = false;
      continue;
    }
    if (includeContagemOrigem && isMissingContagemOrigemColumns(result.error)) {
      includeContagemOrigem = false;
      continue;
    }
    if (includeRecordingTime && isMissingRecordingTimeColumn(result.error)) {
      includeRecordingTime = false;
      continue;
    }
    if (includeLivroIds && isMissingLivroIdsColumn(result.error)) {
      includeLivroIds = false;
      continue;
    }
    if (includeLegendaBase && isMissingLegendaBaseColumn(result.error)) {
      includeLegendaBase = false;
      continue;
    }
    if (includePublicacaoColumns && isMissingPublicacaoColumns(result.error)) {
      includePublicacaoColumns = false;
      continue;
    }
    if (includeFuncaoColumns && isMissingFuncaoColumns(result.error)) {
      includeFuncaoColumns = false;
      continue;
    }
    if (includeCreationColumns && isMissingCreationColumn(result.error)) {
      includeCreationColumns = false;
      continue;
    }
    if (includeMilestones && isMissingMilestoneColumn(result.error)) {
      includeMilestones = false;
      continue;
    }
    return result;
  }

  return run(buildContentScheduleSelect(false, false, false, false, false, false, false, false, false, false, false, true, true, true, true, false));
}
