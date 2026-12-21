import { isMissingNamedColumn, MIGRACAO_CARROSSEL_BLOG, type Row } from './helpers.ts';
import { livroIdsEfetivos } from '../livroIds.ts';
import type { ContaNaGradeOrigem, Content, PilarOrigem, ScriptOrigem } from '../databaseTypes.ts';
import { normalizeWritingMode, readCarouselSlides } from '../../features/contents/lib/carouselSlides.ts';
import { readYoutubeBlocos } from '../../features/contents/lib/youtubeBlocos.ts';

export function isMissingPublishTimeColumn(error: {message?: string} | null | undefined) {
  return !!error?.message?.includes("'publish_time' column");
}

export function isMissingRecordingTimeColumn(error: {message?: string} | null | undefined) {
  return !!error?.message && isMissingNamedColumn(error.message, 'recording_time');
}

export const CONTENT_EDICAO_COLUMNS = ['edicao_concluida_em', 'edicao_dispensada'] as const;

/** Banco antes da migração da etapa Edição. */
export function isMissingEdicaoColumns(error: {message?: string} | null | undefined) {
  const message = error?.message;
  if (!message) return false;
  return CONTENT_EDICAO_COLUMNS.some(column => isMissingNamedColumn(message, column));
}

export function isMissingPublicationKindColumn(error: {message?: string} | null | undefined) {
  return !!error?.message?.includes('publication_kind');
}

export function isMissingCicloColumn(error: {message?: string} | null | undefined) {
  return !!error?.message?.includes('ciclo');
}

export function isMissingMilestoneColumn(error: {message?: string} | null | undefined) {
  return !!error?.message?.includes("'recorded_at'") || !!error?.message?.includes("'posted_at'");
}

/** Cobre o schema cache ("'posted_at' column") e o erro SQL cru de coluna inexistente. */
export function isMissingPostedAtColumn(error: {message?: string} | null | undefined) {
  return isMissingMilestoneColumn(error) || !!error?.message?.includes('posted_at');
}

export function isMissingWritingNotesColumn(error: {message?: string} | null | undefined) {
  return !!error?.message?.includes('writing_notes');
}

export function isMissingTemasTable(error: {message?: string} | null | undefined) {
  const message = error?.message?.toLowerCase() ?? '';
  if (!message) return false;
  const missing = message.includes('schema cache')
    || message.includes('does not exist')
    || message.includes('could not find');
  return missing && (message.includes('content_temas') || message.includes('temas'));
}

export function isMissingCreationColumn(error: {message?: string} | null | undefined) {
  return !!error?.message && (
    error.message.includes('archived_at') ||
    error.message.includes('legacy_idea_id')
  );
}


export const SERIE_OPTIONAL_COLUMNS = [
  'energia_padrao',
  'funcao_padrao',
  'pilar_principal_id',
  'motivo_salvar',
  'motivo_enviar',
  'frequencia_vezes',
  'frequencia_minimo',
  'frequencia_maximo',
  'frequencia_unidade',
  'frequencia_a_partir_de',
  'legenda_base',
  'parent_id',
  'usa_temporadas',
  'tipo_agrupamento',
  'sem_pilar',
  'acompanhar_continuidade',
  'usa_cor_da_serie',
  'foco_redes',
  'status',
  'modo_sequencia',
  'frequencia_ancora',
  'youtube_titulo_base',
  'youtube_descricao_base',
  'estado_editorial',
  'estado_inicio',
  'estado_fim',
  'retomar_em',
  'fluxo_producao_padrao',
] as const;

export const CONTENT_DERIVACAO_COLUMNS = [
  'tipo_derivacao',
  'depende_da_origem',
  'versao_vigente',
  'fluxo_producao',
] as const;

/** Título e descrição do YouTube longo na série, e a cópia puxada no episódio. */
export const MIGRACAO_YOUTUBE_LONGO = '20261123021731_youtube_longo_modelo';

/** Migração dos blocos (nome, roteiro, referências) do YouTube longo. */
export const MIGRACAO_YOUTUBE_BLOCOS = '20261123022235_youtube_blocos';

/** Migração das três bases do Editorial: âncora da quinzena, perfil editorial e avisos. */
export const MIGRACAO_EDITORIAL_BASES = '20261111120000_editorial_bases';

/** Destino conta + formato, arquivo da temporada, indicadores da rotina, legenda do pilar e Stories. */
export const MIGRACAO_EDITORIAL_RESTANTE = '20261111150000_editorial_restante';

/** Migração da escolha "Acompanhar continuidade na Saúde". */
export const MIGRACAO_SERIE_CONTINUIDADE = '20261102240000_serie_acompanhar_continuidade';

/** Migração do editorial por conta (acompanhamento e meta por escopo, cor do quadro). */
export const MIGRACAO_EDITORIAL_POR_CONTA = '20261103120000_editorial_por_conta_base';

/** Foco de redes do quadro. */
export const MIGRACAO_SERIE_FOCO_REDES = '20261104190000_serie_foco_redes';
/** Status rascunho / ativa / arquivada da série e da wave. */
export const MIGRACAO_SERIE_STATUS = '20261105150000_serie_status';
/** Estado editorial da série (fixa, alternada, em temporada, sob demanda, experimental, pausada, encerrada). */
export const MIGRACAO_SERIE_ESTADO_EDITORIAL = '20261218213000_serie_estado_editorial';
/** Modo de sequência da série (intercalar / seguir um / ordem da temporada). */
export const MIGRACAO_SERIE_MODO_SEQUENCIA = '20261105220000_serie_modo_sequencia';
/** Meta e acompanhamento isolados da temporada. */
export const MIGRACAO_TEMPORADA_ACOMPANHAMENTO = '20261104200000_temporada_acompanhamento';
/** Bimestre, trimestre e semestre em serie_meta. */
export const MIGRACAO_SERIE_META_PERIODOS = '20261106120000_serie_meta_periodos_calendario';

/** Migração do tipo de agrupamento e do "sem pilar" das séries. */
export const MIGRACAO_SERIE_TIPO = '20261030120000_serie_tipo_agrupamento';

export const CONTENT_AGRUPAMENTO_COLUMNS = ['origem_conteudo_id', 'temporada_id'] as const;

/** Migração 20261112130000_clubes. Sem ela, a peça exclusiva não tem casa gravada. */
export const CONTENT_CLUBE_COLUMN = 'clube_id';

/** Migração 20261102210000_ordem_episodio. Sem ela, a lista segue a ordem de criação. */
export const CONTENT_ORDEM_EPISODIO_COLUMN = 'ordem_episodio';

export const MIGRACAO_CONTAS = '20261015120000_contas_legendas_metricas';

export const CONTENT_CONTAGEM_ORIGEM_COLUMNS = [
  'rede_referencia_congelada_id',
  'script_origem',
  'conta_na_grade_origem',
  'pilar_origem',
] as const;


export function isMissingLegendaBaseColumn(error: {message?: string} | null | undefined) {
  return !!error?.message && isMissingNamedColumn(error.message, 'legenda_base');
}


export class CarrosselMigracaoPendenteError extends Error {
  constructor() {
    super(`Para guardar o carrossel, aplique a migração ${MIGRACAO_CARROSSEL_BLOG}. O resto do roteiro foi salvo.`);
    this.name = 'CarrosselMigracaoPendenteError';
  }
}

/** Migração que aceita o modo YouTube e cria a proposta do vídeo. */
export const MIGRACAO_MODO_YOUTUBE = '20261102120000_modo_youtube';

export class YoutubeMigracaoPendenteError extends Error {
  constructor() {
    super(`Para guardar o modo YouTube, aplique a migração ${MIGRACAO_MODO_YOUTUBE}. O texto do roteiro foi salvo.`);
    this.name = 'YoutubeMigracaoPendenteError';
  }
}

/** `null` = ainda não se sabe; `false` = o banco recusou o modo YouTube ou não tem a proposta. */
export const schemaFlags: { contentYoutubeColumnsAvailable: boolean | null; contentCarouselColumnsAvailable: boolean | null } = {
  contentYoutubeColumnsAvailable: null,
  contentCarouselColumnsAvailable: null,
};

/** O banco aceita o modo YouTube? Enquanto não se sabe, conta como sim. */
export function isYoutubeStorageAvailable(): boolean {
  return schemaFlags.contentYoutubeColumnsAvailable !== false;
}

export function isYoutubeModeRejected(error: {message?: string} | null | undefined) {
  return !!error?.message?.includes('contents_writing_mode_check');
}

export function isMissingPropostaColumn(error: {message?: string} | null | undefined) {
  return !!error?.message && isMissingNamedColumn(error.message, 'proposta');
}

export const CONTENT_CAROUSEL_COLUMNS = ['writing_mode', 'carousel_slides'] as const;

/** `null` = ainda não se sabe; `false` = o banco não tem as colunas do carrossel. */

/** O banco aceita o modo Carrossel? Enquanto não se sabe, conta como sim. */
export function isCarouselStorageAvailable(): boolean {
  return schemaFlags.contentCarouselColumnsAvailable !== false;
}

export function isMissingCarouselColumns(error: {message?: string} | null | undefined) {
  const message = error?.message;
  if (!message) return false;
  return CONTENT_CAROUSEL_COLUMNS.some(column => isMissingNamedColumn(message, column));
}

/** Colunas ausentes no select (banco antigo) ficam `undefined`, não "texto vazio". */
export function readCarouselColumns(row: Row): Pick<Content, 'writingMode' | 'carouselSlides'> {
  const out: Pick<Content, 'writingMode' | 'carouselSlides'> = {};
  if (row && 'writing_mode' in row) {
    schemaFlags.contentCarouselColumnsAvailable = true;
    out.writingMode = normalizeWritingMode(row.writing_mode);
  }
  if (row && 'carousel_slides' in row) {
    out.carouselSlides = readCarouselSlides(row.carousel_slides);
  }
  return out;
}

/** Só a consulta completa traz a proposta; sem ela fica ausente e o salvar não a apaga. */
export function readPropostaColumn(row: Row): Pick<Content, 'proposta'> {
  if (!row || !('proposta' in row)) return {};
  schemaFlags.contentYoutubeColumnsAvailable = true;
  return {proposta: typeof row.proposta === 'string' ? row.proposta : null};
}

/** Sem a coluna na consulta fica ausente, para o salvar não apagar o texto já gravado. */
export function readYoutubeLongoColumns(row: Row): Pick<Content, 'youtubeTitulo' | 'youtubeDescricao'> {
  if (!row) return {};
  const out: Pick<Content, 'youtubeTitulo' | 'youtubeDescricao'> = {};
  if ('youtube_titulo' in row) {
    out.youtubeTitulo = typeof row.youtube_titulo === 'string' ? row.youtube_titulo : null;
  }
  if ('youtube_descricao' in row) {
    out.youtubeDescricao = typeof row.youtube_descricao === 'string' ? row.youtube_descricao : null;
  }
  return out;
}

/** Sem a coluna na consulta fica ausente, para o salvar não apagar os blocos já gravados. */
export function readYoutubeBlocosColumn(row: Row): Pick<Content, 'youtubeBlocos'> {
  if (!row || !('youtube_blocos' in row)) return {};
  return { youtubeBlocos: readYoutubeBlocos(row.youtube_blocos) };
}

export function readLivroIds(row: Row): string[] {
  return livroIdsEfetivos({
    livroIds: Array.isArray(row.livro_ids) ? row.livro_ids.filter((id: unknown): id is string => typeof id === 'string') : undefined,
    bibliotecaItemId: typeof row.biblioteca_item_id === 'string' ? row.biblioteca_item_id : null,
  });
}

export function isMissingContagemOrigemColumns(error: {message?: string} | null | undefined) {
  const message = error?.message;
  if (!message) return false;
  return CONTENT_CONTAGEM_ORIGEM_COLUMNS.some(column => isMissingNamedColumn(message, column));
}

export function readScriptOrigem(value: unknown): ScriptOrigem | null {
  return value === 'modelo' || value === 'autor' ? value : null;
}

export function readContaNaGradeOrigem(value: unknown): ContaNaGradeOrigem | null {
  return value === 'regra' || value === 'manual' ? value : null;
}

export function readPilarOrigem(value: unknown): PilarOrigem | null {
  return value === 'herdada' || value === 'escolhida' || value === 'nenhuma' ? value : null;
}

export function isMissingFuncaoColumns(error: {message?: string} | null | undefined) {
  const message = error?.message;
  if (!message) return false;
  return (
    isMissingNamedColumn(message, 'funcao') ||
    isMissingNamedColumn(message, 'funcao_origem') ||
    isMissingNamedColumn(message, 'classificacao_congelada_em') ||
    isMissingNamedColumn(message, 'conta_na_grade')
  );
}

/** Colunas da M2 em content_plataformas ainda não aplicadas. */
export function isMissingPublicacaoColumns(error: {message?: string} | null | undefined) {
  const message = error?.message;
  if (!message) return false;
  const markers = [
    'realizada_manual_em',
    'realizada_api_em',
    'post_codigo',
    'post_url',
    'legenda_propria',
  ];
  if (markers.some(column => isMissingNamedColumn(message, column))) return true;
  if (!message.includes('content_plataformas')) return false;
  return (
    isMissingNamedColumn(message, 'status') ||
    isMissingNamedColumn(message, 'conta_na_grade') ||
    isMissingNamedColumn(message, 'updated_at')
  );
}
