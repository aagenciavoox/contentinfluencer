import type {
  BibliotecaItem,
  FolbitAuthorCredit,
  FolbitClassification,
  FolbitCoverAsset,
  FolbitExternalLink,
  FormatoLeitura,
} from '../../../lib/databaseTypes.ts';
import type { AvaliacaoCriterios } from './avaliacaoCriterios.ts';

export interface FolbitSeriesRef {
  series_id?: string | null;
  name: string;
  volume?: string | null;
}

export interface FolbitCatalogEdition {
  schema_version?: '1.0';
  work_id: string;
  edition_id: string;
  item_type?: 'livro' | 'quadrinho' | 'manga';
  title: string;
  subtitle?: string | null;
  authors: FolbitAuthorCredit[];
  cover?: FolbitCoverAsset | null;
  isbn13?: string | null;
  isbn10?: string | null;
  publisher?: string | null;
  publication_year?: number | null;
  language?: string | null;
  format: FormatoLeitura | null;
  pages?: number | null;
  audio_duration_seconds?: number | null;
  series?: FolbitSeriesRef | null;
  classifications: FolbitClassification[];
  etag?: string | null;
  updated_at?: string;
}

export interface FolbitCatalogWorkDetail {
  schema_version?: '1.0';
  work_id: string;
  title: string;
  subtitle?: string | null;
  authors: FolbitAuthorCredit[];
  series?: FolbitSeriesRef | null;
  classifications: FolbitClassification[];
  editions: FolbitCatalogEdition[];
  etag?: string | null;
  updated_at?: string;
}

export interface FolbitCreateFormPatch {
  tipo?: 'livro' | 'quadrinho' | 'manga';
  titulo: string;
  autor: string;
  capaUrl: string;
  editora: string;
  anoPublicacao: string;
  isbn: string;
  idioma: string;
  traducao: string;
  serieColecao: string;
  volumeSerie: string;
  fazParteDeSerie: 'sim' | 'nao';
  nomeDaSerie: string;
  colecaoStatus: 'sim' | 'nao';
  colecaoNome: string;
  totalPaginas: number | null;
  duracao: string;
  formatoLeitura: FormatoLeitura | null;
  classificacoesBibliograficas: FolbitClassification[];
  folbitVinculo: FolbitExternalLink;
}

export function isBibliographicType(tipo: BibliotecaItem['tipo']): tipo is 'livro' | 'quadrinho' | 'manga' {
  return tipo === 'livro' || tipo === 'quadrinho' || tipo === 'manga';
}

export function formatFolbitAuthors(authors: readonly FolbitAuthorCredit[]): string {
  const primary = authors.filter(a => a.role === 'author' || a.role === 'coauthor');
  const list = primary.length > 0 ? primary : authors;
  return list.map(a => a.name.trim()).filter(Boolean).join(', ');
}

export function formatFolbitTranslators(authors: readonly FolbitAuthorCredit[]): string {
  return authors
    .filter(a => a.role === 'translator')
    .map(a => a.name.trim())
    .filter(Boolean)
    .join(', ');
}

export function formatAudioDurationLabel(seconds: number | null | undefined): string | null {
  if (!seconds || seconds <= 0) return null;
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}min`;
  if (hours > 0) return `${hours}h`;
  return `${minutes}min`;
}

export function formatoLeituraLabel(format: FormatoLeitura | null | undefined): string {
  if (format === 'physical') return 'Físico';
  if (format === 'ebook') return 'E-book';
  if (format === 'audiobook') return 'Audiobook';
  return 'Não informado';
}

/**
 * Converte uma edição autorizada do Folbit em campos pré-preenchidos para o cadastro do Criaki.
 * Preserva a proveniência das classificações (Thema + ARCO) sem convertê-las em tags livres.
 * Para audiobooks, preserva duração em segundos (nunca inventa número de páginas).
 */
export function mapFolbitEditionToCreateForm(edition: FolbitCatalogEdition): FolbitCreateFormPatch {
  const seriesName = edition.series?.name?.trim() ?? '';
  const volume = edition.series?.volume?.trim() ?? '';
  const titulo = edition.subtitle?.trim()
    ? `${edition.title.trim()}: ${edition.subtitle.trim()}`
    : edition.title.trim();

  // Nunca inventa páginas para audiobooks; usa duração em segundos quando audiobook
  const isAudiobook = edition.format === 'audiobook';
  const totalPaginas = !isAudiobook && edition.pages && edition.pages > 0 ? edition.pages : null;
  const duracao = isAudiobook && edition.audio_duration_seconds && edition.audio_duration_seconds > 0
    ? String(edition.audio_duration_seconds)
    : '';

  return {
    ...(edition.item_type && isBibliographicType(edition.item_type) ? { tipo: edition.item_type } : {}),
    titulo,
    autor: formatFolbitAuthors(edition.authors ?? []),
    capaUrl: edition.cover?.url ?? '',
    editora: edition.publisher?.trim() ?? '',
    anoPublicacao: edition.publication_year ? String(edition.publication_year) : '',
    isbn: edition.isbn13 ?? edition.isbn10 ?? '',
    idioma: edition.language?.trim() ?? '',
    traducao: formatFolbitTranslators(edition.authors ?? []),
    serieColecao: seriesName,
    volumeSerie: volume,
    fazParteDeSerie: seriesName ? 'sim' : 'nao',
    nomeDaSerie: seriesName,
    colecaoStatus: seriesName ? 'sim' : 'nao',
    colecaoNome: seriesName,
    totalPaginas,
    duracao,
    formatoLeitura: edition.format ?? null,
    classificacoesBibliograficas: Array.isArray(edition.classifications) ? edition.classifications : [],
    folbitVinculo: {
      provider: 'folbit',
      externalWorkId: edition.work_id,
      externalEditionId: edition.edition_id,
      matchMethod: 'selected_on_create',
      editionFormat: edition.format ?? null,
      authorsStructured: edition.authors ?? [],
      coverAsset: edition.cover ?? null,
      classifications: Array.isArray(edition.classifications) ? edition.classifications : [],
      bibliographicSnapshot: edition as unknown as Record<string, unknown>,
      externalEtag: edition.etag ?? null,
      externalUpdatedAt: edition.updated_at ?? null,
    },
  };
}

/**
 * Vincula apenas à obra (sem edição escolhida): `externalEditionId = null`,
 * sem atribuir exemplar ou formato automaticamente.
 */
export function mapFolbitWorkOnlyToCreateForm(work: FolbitCatalogWorkDetail): FolbitCreateFormPatch {
  const seriesName = work.series?.name?.trim() ?? '';
  const volume = work.series?.volume?.trim() ?? '';
  const titulo = work.subtitle?.trim()
    ? `${work.title.trim()}: ${work.subtitle.trim()}`
    : work.title.trim();

  return {
    titulo,
    autor: formatFolbitAuthors(work.authors ?? []),
    capaUrl: '',
    editora: '',
    anoPublicacao: '',
    isbn: '',
    idioma: '',
    traducao: formatFolbitTranslators(work.authors ?? []),
    serieColecao: seriesName,
    volumeSerie: volume,
    fazParteDeSerie: seriesName ? 'sim' : 'nao',
    nomeDaSerie: seriesName,
    colecaoStatus: seriesName ? 'sim' : 'nao',
    colecaoNome: seriesName,
    totalPaginas: null,
    duracao: '',
    formatoLeitura: null,
    classificacoesBibliograficas: Array.isArray(work.classifications) ? work.classifications : [],
    folbitVinculo: {
      provider: 'folbit',
      externalWorkId: work.work_id,
      externalEditionId: null,
      matchMethod: 'selected_on_create',
      editionFormat: null,
      authorsStructured: work.authors ?? [],
      coverAsset: null,
      classifications: Array.isArray(work.classifications) ? work.classifications : [],
      bibliographicSnapshot: {
        work_id: work.work_id,
        title: work.title,
        subtitle: work.subtitle ?? null,
        authors: work.authors,
        series: work.series ?? null,
        classifications: work.classifications,
      },
      externalEtag: work.etag ?? null,
      externalUpdatedAt: work.updated_at ?? null,
    },
  };
}

export interface FolbitRatingPayload {
  rating_schema_version: '1.0';
  rating_scale_max: 5;
  rating_method: 'criteria' | 'direct' | 'none';
  rating_criteria: {
    personagens: number | null;
    escrita: number | null;
    cenario: number | null;
    divertimento: number | null;
    envolvimento: number | null;
    plot: number | null;
  };
  rating_mean: number | null;
  rating_legacy: number | null;
  rating_updated_at: string | null;
}

const CRITERIA_KEYS = ['personagens', 'escrita', 'cenario', 'divertimento', 'envolvimento', 'plot'] as const;

/**
 * Monta o payload de avaliação literária v1 a partir dos dados do Criaki,
 * preservando 0 vs null, média exata não arredondada e compatibilidade 1..5 de rating_legacy.
 */
export function buildFolbitRatingFromCriaki(input: {
  avaliacaoCriterios?: AvaliacaoCriterios | null;
  avaliacao?: number | null;
  updatedAt?: string | null;
}): FolbitRatingPayload {
  const criteria: FolbitRatingPayload['rating_criteria'] = {
    personagens: null,
    escrita: null,
    cenario: null,
    divertimento: null,
    envolvimento: null,
    plot: null,
  };

  const filled: number[] = [];
  for (const key of CRITERIA_KEYS) {
    const val = input.avaliacaoCriterios?.[key];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= 5) {
      const snapped = Math.round(val * 2) / 2;
      criteria[key] = snapped;
      filled.push(snapped);
    }
  }

  const validLegacy =
    typeof input.avaliacao === 'number' && Number.isInteger(input.avaliacao) && input.avaliacao >= 1 && input.avaliacao <= 5
      ? input.avaliacao
      : null;

  if (filled.length > 0) {
    const exactMean = Number((filled.reduce((acc, v) => acc + v, 0) / filled.length).toFixed(4));
    const ratingLegacy = validLegacy !== null
      ? validLegacy
      : exactMean >= 0.5
        ? Math.min(5, Math.max(1, Math.round(exactMean)))
        : null;
    return {
      rating_schema_version: '1.0',
      rating_scale_max: 5,
      rating_method: 'criteria',
      rating_criteria: criteria,
      rating_mean: exactMean,
      rating_legacy: ratingLegacy,
      rating_updated_at: input.updatedAt ?? null,
    };
  }

  if (validLegacy !== null) {
    return {
      rating_schema_version: '1.0',
      rating_scale_max: 5,
      rating_method: 'direct',
      rating_criteria: criteria,
      rating_mean: null,
      rating_legacy: validLegacy,
      rating_updated_at: input.updatedAt ?? null,
    };
  }

  return {
    rating_schema_version: '1.0',
    rating_scale_max: 5,
    rating_method: 'none',
    rating_criteria: criteria,
    rating_mean: null,
    rating_legacy: null,
    rating_updated_at: null,
  };
}
