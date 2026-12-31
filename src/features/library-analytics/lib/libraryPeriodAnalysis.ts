import type { BibliotecaGenero, BibliotecaItem, BibliotecaItemMeta, BibliotecaUnidadeProgresso } from '../../../lib/databaseTypes';
import {
  CAMPOS_AUTORIA,
  contarAutoria,
  rotuloAutoria,
  temAutoria,
  type CampoAutoria,
  type ContagemAutoria,
} from '../../library/lib/autoria.ts';
import { faseDoStatus, isCompletedStatus, type StatusFase } from '../../library/lib/libraryStatus.ts';
import { periodKeyForDate, type LibraryPeriodGrouping } from './libraryPeriods.ts';

/**
 * Análise da Biblioteca por período e formato.
 * Separa explicitamente:
 * - "Consumo registrado": soma dos eventos de progresso (`progressoEventos`) no período.
 * - "Consumo estimado": inferido do progresso/total de obras sem histórico concluídas ou
 *   atualizadas no período.
 * Agrupa consumo por unidade (páginas, capítulos, episódios, minutos, percentual), sem
 * misturar unidades diferentes nem somar percentuais entre obras.
 */

export type LibraryFormatFilter = 'todos' | 'livro' | 'manga' | 'quadrinho' | 'filme' | 'série' | 'anime';
export type LibraryConsumptionUnit = BibliotecaUnidadeProgresso;

export interface LibraryAnalysisFilters {
  genero?: string | null;
  statusFase?: 'todos' | StatusFase;
  avaliacao?: 'todas' | 'avaliadas' | 'sem_avaliacao';
  /** Filtro progressivo para livros, mangás e quadrinhos. */
  generoAutor?: string | null;
  /** Filtro progressivo para filmes, séries e animes. */
  plataforma?: string | null;
}

export const LIBRARY_FORMATS: ReadonlyArray<{ id: Exclude<LibraryFormatFilter, 'todos'>; label: string; singular: string; unit: LibraryConsumptionUnit }> = [
  { id: 'livro', label: 'Livros', singular: 'Livro', unit: 'paginas' },
  { id: 'manga', label: 'Mangás', singular: 'Mangá', unit: 'capitulos' },
  { id: 'quadrinho', label: 'Quadrinhos', singular: 'Quadrinho', unit: 'paginas' },
  { id: 'filme', label: 'Filmes', singular: 'Filme', unit: 'minutos' },
  { id: 'série', label: 'Séries', singular: 'Série', unit: 'episodios' },
  { id: 'anime', label: 'Animes', singular: 'Anime', unit: 'episodios' },
];

const UNIT_ORDER: readonly LibraryConsumptionUnit[] = ['paginas', 'capitulos', 'episodios', 'minutos', 'segundos', 'percentual'];

const OUTRO_FORMAT = { id: 'outro' as const, label: 'Outros', singular: 'Outro', unit: 'percentual' as LibraryConsumptionUnit };

export function formatInfo(tipo: BibliotecaItem['tipo']) {
  return LIBRARY_FORMATS.find(format => format.id === tipo) ?? OUTRO_FORMAT;
}

/** Interpreta strings ISO `YYYY-MM-DD` em fuso local para evitar deslocamento de dia em UTC-3. */
export function parseLocalDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const parsed = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  }
  const parsed = new Date(trimmed);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

export interface LibraryPeriodRange {
  id: string;
  grouping: LibraryPeriodGrouping;
  label: string;
  start: Date;
  /** Fim exclusivo. */
  end: Date;
  current: boolean;
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function rangeFor(date: Date, grouping: LibraryPeriodGrouping, now: Date): LibraryPeriodRange {
  const year = date.getFullYear();
  const month = date.getMonth();
  const span = grouping === 'trimestre' ? 3 : grouping === 'semestre' ? 6 : 12;
  const startMonth = Math.floor(month / span) * span;
  const start = new Date(year, startMonth, 1);
  const end = new Date(year, startMonth + span, 1);
  const key = periodKeyForDate(date, grouping);
  const current = now >= start && now < end;
  return { id: `${grouping}:${key.id}`, grouping, label: key.label, start, end, current };
}

export function currentPeriodLabel(range: LibraryPeriodRange) {
  const prefix = range.grouping === 'trimestre' ? 'Este trimestre' : range.grouping === 'semestre' ? 'Este semestre' : 'Este ano';
  return range.current ? `${prefix} · ${range.label}` : range.label;
}

/** Opções do seletor: período atual e anteriores, por granularidade. Anos com dados entram na lista. */
export function libraryPeriodOptions(items: BibliotecaItem[], now = new Date()): LibraryPeriodRange[] {
  const options: LibraryPeriodRange[] = [];
  const year = now.getFullYear();
  options.push(rangeFor(now, 'ano', now));
  options.push(rangeFor(now, 'semestre', now));
  options.push(rangeFor(now, 'trimestre', now));
  for (let back = 1; back <= 3; back += 1) options.push(rangeFor(new Date(year, now.getMonth() - back * 3, 1), 'trimestre', now));
  for (let back = 1; back <= 2; back += 1) options.push(rangeFor(new Date(year, now.getMonth() - back * 6, 1), 'semestre', now));
  const years = new Set<number>([year - 1]);
  items.forEach(item => {
    if (item.deletedAt) return;
    [item.dataFim, item.createdAt].forEach(value => {
      const parsed = parseLocalDate(value);
      if (parsed && parsed.getFullYear() < year) years.add(parsed.getFullYear());
    });
  });
  [...years].sort((a, b) => b - a).forEach(y => options.push(rangeFor(new Date(y, 0, 1), 'ano', now)));
  return options;
}

export function findPeriod(options: LibraryPeriodRange[], id: string) {
  return options.find(option => option.id === id) ?? options[0];
}

/** "Entre janeiro e outubro" (período atual vai até o mês corrente). */
export function periodRangeText(range: LibraryPeriodRange, now = new Date()) {
  const startMonth = range.start.getMonth();
  const lastDay = range.current ? now : new Date(range.end.getTime() - 1);
  const endMonth = lastDay.getMonth();
  if (startMonth === endMonth) return `Em ${MONTHS[startMonth]}`;
  return `Entre ${MONTHS[startMonth]} e ${MONTHS[endMonth]}`;
}

function inRange(value: string | null | undefined, range: { start: Date; end: Date }) {
  const parsed = parseLocalDate(value);
  if (!parsed) return false;
  const time = parsed.getTime();
  return time >= range.start.getTime() && time < range.end.getTime();
}

function numberFrom(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (!value) return null;
  const match = value.replace(',', '.').match(/\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

export function minutesFrom(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (!value) return null;
  const normalized = value.toLowerCase().replace(',', '.');
  const hours = normalized.match(/(\d+(?:\.\d+)?)\s*h/);
  const minutes = normalized.match(/(\d+(?:\.\d+)?)\s*(?:min|m\b)/);
  if (hours) return Math.round(Number(hours[1]) * 60 + (minutes ? Number(minutes[1]) : 0));
  return numberFrom(normalized);
}

/** Progresso atual e total na unidade do formato (filme em minutos). */
export function itemProgress(item: BibliotecaItem, meta: BibliotecaItemMeta = item.ficha ?? {}) {
  const unit: LibraryConsumptionUnit = item.unidadeProgresso ?? formatInfo(item.tipo).unit;
  let total = item.totalPaginas || 0;
  if (!total && unit === 'minutos') total = minutesFrom(meta.duracao) || 0;
  if (!total && unit === 'episodios') total = numberFrom(meta.episodios) || 0;
  if (!total && unit === 'percentual') total = 100;
  const done = isCompletedStatus(item.status);
  const rawCurrent = unit === 'percentual'
    ? (item.percentualLido ?? item.paginasLidas ?? 0)
    : (item.paginasLidas || 0);
  const current = done && total > 0 ? total : rawCurrent;
  return { current, total, unit };
}

export interface LibraryUnitConsumption {
  unit: LibraryConsumptionUnit;
  /** Soma dos avanços registrados em `progressoEventos` no período (0 para percentual). */
  recorded: number;
  /** Soma estimada de obras sem histórico no período (0 para percentual). */
  estimated: number;
  /** Total combinado (recorded + estimated). */
  total: number;
  /** Minutos estimados para episódios vindos de histórico (quando há `duracaoPorEpisodio`). */
  minutesRecorded: number | null;
  /** Minutos estimados para episódios vindos de estimativa (quando há `duracaoPorEpisodio`). */
  minutesEstimated: number | null;
  /** Quantas obras contribuíram com avanço registrado nesta unidade. */
  recordedItems: number;
  /** Quantas obras contribuíram com estimativa nesta unidade. */
  estimatedItems: number;
}

export interface LibraryFormatRow {
  id: string;
  label: string;
  unit: LibraryConsumptionUnit;
  inCollection: number;
  completed: number;
  active: number;
  /** Consumo agrupado por unidade real das obras do formato. */
  consumptionByUnit: LibraryUnitConsumption[];
  /** Totais na unidade padrão do formato (compatibilidade e ordenação). */
  recordedAmount: number;
  estimatedAmount: number;
  amount: number;
  /** Minutos de séries/animes quando a ficha traz a duração por episódio; null se nenhum. */
  minutes: number | null;
}

export interface LibraryAuthorshipField {
  campo: CampoAutoria;
  rotulo: string;
  /** Quantas obras elegíveis têm este campo preenchido. */
  filled: number;
  /** Valores normalizados, do mais comum ao menos comum. */
  groups: ContagemAutoria[];
}

export interface LibraryAuthorshipSummary {
  /** Total de obras elegíveis (livro, mangá, quadrinho) no recorte. */
  total: number;
  /** Obras elegíveis com pelo menos um campo de autoria preenchido. */
  filledAny: number;
  fields: LibraryAuthorshipField[];
}

export interface LibraryActiveItemSummary {
  id: string;
  title: string;
  tipo: BibliotecaItem['tipo'];
  status: BibliotecaItem['status'];
  paused: boolean;
  current: number;
  total: number;
  unit: LibraryConsumptionUnit;
  percent: number | null;
  updatedAt: string;
}

export interface LibraryPeriodAnalysis {
  /** Obras no acervo no recorte atual (independe do período). */
  inCollection: number;
  /** Obras concluídas dentro do período selecionado. */
  completed: number;
  /** Total de obras concluídas no acervo (independente de período). */
  completedInCollection: number;
  /** Concluídas sem data de conclusão: não entram em nenhum período. */
  completedUndated: number;
  /** Obras em andamento / pausadas agora (situação atual). */
  active: number;
  /** Anotações criadas no período selecionado. */
  notes: number;
  /** Obras com pelo menos uma anotação criada no período. */
  itemsAnnotated: number;
  /** Consumo total do período agrupado por unidade, separando registrado e estimado. */
  consumptionByUnit: LibraryUnitConsumption[];
  formats: LibraryFormatRow[];
  activeItems: LibraryActiveItemSummary[];
  topAnnotated: Array<{ id: string; title: string; tipo: BibliotecaItem['tipo']; notes: number }>;
  /** Todos os gêneros do acervo no recorte, ordenados por frequência. */
  genres: Array<{ id: string; label: string; count: number }>;
  ratings: {
    /** Obras concluídas no período que possuem avaliação. */
    count: number;
    /** Total de obras concluídas no período (elegíveis para avaliação no período). */
    eligibleInPeriod: number;
    /** Concluídas no período ainda sem avaliação. */
    unratedInPeriod: number;
    /** Concluídas no acervo (qualquer período) ainda sem avaliação. */
    unratedInCollection: number;
    average: number | null;
    distribution: Array<{ stars: number; count: number }>;
  };
  authorship: {
    /** True quando o formato selecionado inclui tipos com autoria (todos, livro, manga, quadrinho). */
    applicable: boolean;
    /** Todas as obras elegíveis no acervo (respeitando o filtro de formato). */
    collection: LibraryAuthorshipSummary;
    /** Obras elegíveis concluídas no período selecionado (respeitando o filtro de formato). */
    completedInPeriod: LibraryAuthorshipSummary;
  };
}

function summarizeAuthorship(items: ReadonlyArray<BibliotecaItem>): LibraryAuthorshipSummary {
  const eligible = items.filter(item => temAutoria(item.tipo));
  const fichas = eligible.map(item => item.ficha);
  const filledAny = fichas.filter(ficha =>
    CAMPOS_AUTORIA.some(({ campo }) => rotuloAutoria(campo, ficha?.[campo]) !== null),
  ).length;
  const fields: LibraryAuthorshipField[] = CAMPOS_AUTORIA.map(({ campo, rotulo }) => {
    const groups = contarAutoria(fichas, campo);
    return {
      campo,
      rotulo,
      filled: groups.reduce((sum, entry) => sum + entry.count, 0),
      groups,
    };
  });
  return { total: eligible.length, filledAny, fields };
}

function addUnitConsumption(
  map: Map<LibraryConsumptionUnit, LibraryUnitConsumption>,
  unit: LibraryConsumptionUnit,
  kind: 'recorded' | 'estimated',
  amount: number,
  minutes: number | null,
) {
  if (amount <= 0) return;
  let bucket = map.get(unit);
  if (!bucket) {
    bucket = {
      unit,
      recorded: 0,
      estimated: 0,
      total: 0,
      minutesRecorded: null,
      minutesEstimated: null,
      recordedItems: 0,
      estimatedItems: 0,
    };
    map.set(unit, bucket);
  }
  if (kind === 'recorded') {
    bucket.recordedItems += 1;
    if (unit !== 'percentual') {
      bucket.recorded += amount;
      bucket.total += amount;
    }
    if (minutes && minutes > 0) bucket.minutesRecorded = (bucket.minutesRecorded ?? 0) + minutes;
  } else {
    bucket.estimatedItems += 1;
    if (unit !== 'percentual') {
      bucket.estimated += amount;
      bucket.total += amount;
    }
    if (minutes && minutes > 0) bucket.minutesEstimated = (bucket.minutesEstimated ?? 0) + minutes;
  }
}

function sortUnitBuckets(map: Map<LibraryConsumptionUnit, LibraryUnitConsumption>): LibraryUnitConsumption[] {
  return [...map.values()].sort((a, b) => UNIT_ORDER.indexOf(a.unit) - UNIT_ORDER.indexOf(b.unit));
}

function matchesFilters(
  item: BibliotecaItem,
  filters: LibraryAnalysisFilters | undefined,
  genreNames: Map<string, string>,
): boolean {
  if (!filters) return true;
  if (filters.statusFase && filters.statusFase !== 'todos') {
    if (faseDoStatus(item.status) !== filters.statusFase) return false;
  }
  if (filters.avaliacao === 'avaliadas') {
    if (!(typeof item.avaliacao === 'number' && item.avaliacao > 0)) return false;
  } else if (filters.avaliacao === 'sem_avaliacao') {
    if (typeof item.avaliacao === 'number' && item.avaliacao > 0) return false;
  }
  if (filters.genero) {
    const target = filters.genero.toLocaleLowerCase('pt-BR');
    const hasGenre = item.generoIds.some(id => {
      const label = (genreNames.get(id) ?? id).toLocaleLowerCase('pt-BR');
      return id.toLocaleLowerCase('pt-BR') === target || label === target;
    });
    if (!hasGenre) return false;
  }
  if (filters.generoAutor) {
    const label = rotuloAutoria('generoAutor', item.ficha?.generoAutor);
    if (label !== filters.generoAutor) return false;
  }
  if (filters.plataforma) {
    const plat = (item.ficha?.plataforma ?? '').trim();
    if (plat.toLocaleLowerCase('pt-BR') !== filters.plataforma.toLocaleLowerCase('pt-BR')) return false;
  }
  return true;
}

export interface AvailableFormatFilters {
  genres: Array<{ id: string; label: string }>;
  authorGenders: string[];
  platforms: string[];
  showAuthorGender: boolean;
  showPlatform: boolean;
}

/** Opções de filtros progressivos disponíveis para o formato selecionado. */
export function availableFormatFilters(
  allItems: BibliotecaItem[],
  format: LibraryFormatFilter,
  generos: BibliotecaGenero[] = [],
): AvailableFormatFilters {
  const activeItems = allItems.filter(item => !item.deletedAt && (format === 'todos' || item.tipo === format));
  const genreNames = new Map(generos.map(genero => [genero.id, genero.nome]));
  const seenGenres = new Map<string, string>();
  const authorGenders = new Set<string>();
  const platforms = new Map<string, string>();

  for (const item of activeItems) {
    for (const id of item.generoIds) {
      const label = genreNames.get(id) ?? id;
      if (label && !seenGenres.has(label.toLocaleLowerCase('pt-BR'))) {
        seenGenres.set(label.toLocaleLowerCase('pt-BR'), label);
      }
    }
    if (temAutoria(item.tipo)) {
      const gender = rotuloAutoria('generoAutor', item.ficha?.generoAutor);
      if (gender) authorGenders.add(gender);
    }
    if (item.tipo === 'filme' || item.tipo === 'série' || item.tipo === 'anime') {
      const plat = (item.ficha?.plataforma ?? '').replace(/\s+/g, ' ').trim();
      if (plat && !platforms.has(plat.toLocaleLowerCase('pt-BR'))) {
        platforms.set(plat.toLocaleLowerCase('pt-BR'), plat);
      }
    }
  }

  return {
    genres: [...seenGenres.values()]
      .sort((a, b) => a.localeCompare(b, 'pt-BR'))
      .map(label => ({ id: label, label })),
    authorGenders: [...authorGenders].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    platforms: [...platforms.values()].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    showAuthorGender: format === 'livro' || format === 'manga' || format === 'quadrinho',
    showPlatform: format === 'filme' || format === 'série' || format === 'anime',
  };
}

export function filterLibraryAnalysisItems(
  allItems: BibliotecaItem[],
  format: LibraryFormatFilter,
  generos: BibliotecaGenero[] = [],
  filters?: LibraryAnalysisFilters,
): BibliotecaItem[] {
  const genreNames = new Map(generos.map(genero => [genero.id, genero.nome]));
  return allItems.filter(item =>
    !item.deletedAt
    && (format === 'todos' || item.tipo === format)
    && matchesFilters(item, filters, genreNames),
  );
}

export function buildLibraryPeriodAnalysis(
  allItems: BibliotecaItem[],
  range: { start: Date; end: Date },
  format: LibraryFormatFilter,
  generos: BibliotecaGenero[] = [],
  filters?: LibraryAnalysisFilters,
): LibraryPeriodAnalysis {
  const genreNames = new Map(generos.map(genero => [genero.id, genero.nome]));
  const items = filterLibraryAnalysisItems(allItems, format, generos, filters);
  const rows = new Map<string, LibraryFormatRow>();
  const rowUnitMaps = new Map<string, Map<LibraryConsumptionUnit, LibraryUnitConsumption>>();
  const totalUnitMap = new Map<LibraryConsumptionUnit, LibraryUnitConsumption>();

  const visibleFormats = format === 'todos' ? LIBRARY_FORMATS : LIBRARY_FORMATS.filter(entry => entry.id === format);
  visibleFormats.forEach(entry => {
    rows.set(entry.id, {
      id: entry.id,
      label: entry.label,
      unit: entry.unit,
      inCollection: 0,
      completed: 0,
      active: 0,
      consumptionByUnit: [],
      recordedAmount: 0,
      estimatedAmount: 0,
      amount: 0,
      minutes: null,
    });
    rowUnitMaps.set(entry.id, new Map());
  });

  let completed = 0;
  let completedInCollection = 0;
  let completedUndated = 0;
  let unratedInCollection = 0;
  let active = 0;
  let notes = 0;
  const annotated: LibraryPeriodAnalysis['topAnnotated'] = [];
  const activeItems: LibraryActiveItemSummary[] = [];
  const completedItems: BibliotecaItem[] = [];
  const genreCounts = new Map<string, number>();
  const ratingValues: number[] = [];

  items.forEach(item => {
    const info = formatInfo(item.tipo);
    let row = rows.get(item.tipo);
    let rowUnits = rowUnitMaps.get(item.tipo);
    if (!row || !rowUnits) {
      row = {
        id: info.id,
        label: info.label,
        unit: info.unit,
        inCollection: 0,
        completed: 0,
        active: 0,
        consumptionByUnit: [],
        recordedAmount: 0,
        estimatedAmount: 0,
        amount: 0,
        minutes: null,
      };
      rowUnits = new Map();
      rows.set(item.tipo, row);
      rowUnitMaps.set(item.tipo, rowUnits);
    }
    row.inCollection += 1;
    const meta = item.ficha ?? {};
    const progress = itemProgress(item, meta);
    const doneOverall = isCompletedStatus(item.status);
    const isCompleted = doneOverall && inRange(item.dataFim, range);
    const isActive = faseDoStatus(item.status) === 'andamento';
    const hasRating = typeof item.avaliacao === 'number' && item.avaliacao > 0;

    if (doneOverall) {
      completedInCollection += 1;
      if (!item.dataFim) completedUndated += 1;
      if (!hasRating) unratedInCollection += 1;
    }

    const history = item.progressoEventos ?? [];
    if (isCompleted) {
      completed += 1;
      row.completed += 1;
      completedItems.push(item);
      if (hasRating) ratingValues.push(item.avaliacao as number);
    }
    if (isActive) {
      active += 1;
      row.active += 1;
      const percent = progress.unit === 'percentual'
        ? (progress.current > 0 ? Math.min(100, Math.round(progress.current)) : null)
        : (progress.total > 0 ? Math.min(100, Math.round((progress.current / progress.total) * 100)) : null);
      activeItems.push({
        id: item.id,
        title: item.titulo,
        tipo: item.tipo,
        status: item.status,
        paused: item.status === 'Pausado',
        current: progress.current,
        total: progress.total,
        unit: progress.unit,
        percent,
        updatedAt: item.updatedAt,
      });
    }

    const perEpisode = minutesFrom(meta.duracaoPorEpisodio);
    if (history.length > 0) {
      const byUnit = consumedByUnitFromHistory(history, range, progress.unit);
      byUnit.forEach((amount, unit) => {
        const mins = unit === 'episodios' && perEpisode ? amount * perEpisode : null;
        addUnitConsumption(rowUnits!, unit, 'recorded', amount, mins);
        addUnitConsumption(totalUnitMap, unit, 'recorded', amount, mins);
      });
    } else {
      const estimated = isCompleted
        ? progress.current
        : (isActive && inRange(item.updatedAt, range) ? progress.current : 0);
      if (estimated > 0) {
        const mins = progress.unit === 'episodios' && perEpisode ? estimated * perEpisode : null;
        addUnitConsumption(rowUnits, progress.unit, 'estimated', estimated, mins);
        addUnitConsumption(totalUnitMap, progress.unit, 'estimated', estimated, mins);
      }
    }

    const noteCount = item.anotacoes.filter(note => !note.deletedAt && inRange(note.createdAt, range)).length;
    if (noteCount > 0) {
      notes += noteCount;
      annotated.push({ id: item.id, title: item.titulo, tipo: item.tipo, notes: noteCount });
    }
    item.generoIds.forEach(id => genreCounts.set(id, (genreCounts.get(id) ?? 0) + 1));
  });

  rows.forEach((row, key) => {
    const unitMap = rowUnitMaps.get(key) ?? new Map();
    row.consumptionByUnit = sortUnitBuckets(unitMap);
    const primary = unitMap.get(row.unit);
    if (primary) {
      row.recordedAmount = primary.recorded;
      row.estimatedAmount = primary.estimated;
      row.amount = primary.total;
      const totalMins = (primary.minutesRecorded ?? 0) + (primary.minutesEstimated ?? 0);
      row.minutes = totalMins > 0 ? totalMins : null;
    }
  });

  const genres = [...genreCounts.entries()]
    .map(([id, count]) => ({ id, label: genreNames.get(id) ?? id, count }))
    .filter(entry => entry.label)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'));

  const distribution = [5, 4, 3, 2, 1].map(stars => ({
    stars,
    count: ratingValues.filter(value => Math.round(value) === stars).length,
  }));

  return {
    inCollection: items.length,
    completed,
    completedInCollection,
    completedUndated,
    active,
    notes,
    itemsAnnotated: annotated.length,
    consumptionByUnit: sortUnitBuckets(totalUnitMap),
    formats: [...rows.values()].filter(row => format !== 'todos' || row.id !== 'outro' || row.inCollection > 0),
    activeItems,
    topAnnotated: annotated.sort((a, b) => b.notes - a.notes).slice(0, 3),
    genres,
    ratings: {
      count: ratingValues.length,
      eligibleInPeriod: completed,
      unratedInPeriod: Math.max(0, completed - ratingValues.length),
      unratedInCollection,
      average: ratingValues.length ? ratingValues.reduce((sum, value) => sum + value, 0) / ratingValues.length : null,
      distribution,
    },
    authorship: {
      applicable: format === 'todos' || temAutoria(format),
      collection: summarizeAuthorship(items),
      completedInPeriod: summarizeAuthorship(completedItems),
    },
  };
}

/** Soma dos avanços registrados no período (retrocessos não descontam consumo). */
export function consumedFromHistory(events: NonNullable<BibliotecaItem['progressoEventos']>, range: { start: Date; end: Date }) {
  return events
    .filter(event => event.delta > 0 && inRange(event.occurredAt, range))
    .reduce((sum, event) => sum + event.delta, 0);
}

/** Soma dos avanços registrados no período agrupados pela unidade de cada evento. */
export function consumedByUnitFromHistory(
  events: NonNullable<BibliotecaItem['progressoEventos']>,
  range: { start: Date; end: Date },
  fallbackUnit: LibraryConsumptionUnit,
): Map<LibraryConsumptionUnit, number> {
  const totals = new Map<LibraryConsumptionUnit, number>();
  for (const event of events) {
    if (event.delta <= 0 || !inRange(event.occurredAt, range)) continue;
    const unit = event.unidade ?? fallbackUnit;
    totals.set(unit, (totals.get(unit) ?? 0) + event.delta);
  }
  return totals;
}

export function formatDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  if (hours === 0) return `${rest}min`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}min`;
}

export function formatUnitAmount(unit: LibraryConsumptionUnit, amount: number, minutes?: number | null) {
  if (amount <= 0) return '—';
  const formatted = amount.toLocaleString('pt-BR');
  if (unit === 'percentual') return `${formatted}%`;
  if (unit === 'paginas') return `${formatted} ${amount === 1 ? 'página' : 'páginas'}`;
  if (unit === 'capitulos') return `${formatted} ${amount === 1 ? 'capítulo' : 'capítulos'}`;
  if (unit === 'minutos') return formatDuration(amount);
  if (unit === 'segundos') return formatDuration(Math.max(1, Math.round(amount / 60)));
  const episodes = `${formatted} ${amount === 1 ? 'episódio' : 'episódios'}`;
  return minutes && minutes > 0 ? `${episodes} · ${formatDuration(minutes)}` : episodes;
}

/** Formata um bucket de unidade separando consumo registrado, estimado ou obras em %. */
export function formatUnitConsumption(bucket: LibraryUnitConsumption, kind: 'recorded' | 'estimated' | 'total' = 'total') {
  if (bucket.unit === 'percentual') {
    const count = kind === 'recorded'
      ? bucket.recordedItems
      : kind === 'estimated'
        ? bucket.estimatedItems
        : bucket.recordedItems + bucket.estimatedItems;
    if (count <= 0) return '—';
    return `${count.toLocaleString('pt-BR')} ${count === 1 ? 'obra em %' : 'obras em %'}`;
  }
  const value = kind === 'recorded' ? bucket.recorded : kind === 'estimated' ? bucket.estimated : bucket.total;
  const mins = kind === 'recorded'
    ? bucket.minutesRecorded
    : kind === 'estimated'
      ? bucket.minutesEstimated
      : ((bucket.minutesRecorded ?? 0) + (bucket.minutesEstimated ?? 0)) || null;
  return formatUnitAmount(bucket.unit, value, mins);
}

/** Texto da coluna "Consumo", na medida de cada formato. */
export function formatConsumption(row: Pick<LibraryFormatRow, 'unit' | 'amount' | 'minutes'>) {
  return formatUnitAmount(row.unit, row.amount, row.minutes);
}

export function formatProgress(current: number, total: number, unit: LibraryConsumptionUnit) {
  if (unit === 'percentual') return current > 0 ? `${current.toLocaleString('pt-BR')}%` : '—';
  if (unit === 'segundos') {
    const currentMin = Math.round(current / 60);
    const totalMin = Math.round(total / 60);
    if (total > 0) return `${formatDuration(currentMin)} / ${formatDuration(totalMin)}`;
    if (current > 0) return formatDuration(Math.max(1, currentMin));
    return '—';
  }
  const label = unit === 'paginas' ? 'páginas' : unit === 'capitulos' ? 'capítulos' : unit === 'minutos' ? 'min' : 'episódios';
  if (total > 0) return `${current.toLocaleString('pt-BR')} / ${total.toLocaleString('pt-BR')} ${label}`;
  if (current > 0) return `${current.toLocaleString('pt-BR')} ${label}`;
  return '—';
}
