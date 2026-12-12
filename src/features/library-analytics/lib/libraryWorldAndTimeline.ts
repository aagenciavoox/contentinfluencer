import type { BibliotecaGenero, BibliotecaItem } from '../../../lib/databaseTypes';
import { temAutoria } from '../../library/lib/autoria.ts';
import { isCompletedStatus } from '../../library/lib/libraryStatus.ts';
import { dobrarTextoGeo, extrairPaises } from '../../library/lib/paises.ts';
import {
  LIBRARY_FORMATS,
  filterLibraryAnalysisItems,
  parseLocalDate,
  type LibraryAnalysisFilters,
  type LibraryFormatFilter,
  type LibraryPeriodRange,
} from './libraryPeriodAnalysis.ts';

const SHORT_MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const FULL_MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];
const FORMAT_ORDER: readonly string[] = [...LIBRARY_FORMATS.map(entry => entry.id), 'outro'];

export type CountrySourceKind = 'autoria' | 'origem';

export interface LibraryCountryItemRef {
  id: string;
  title: string;
  tipo: BibliotecaItem['tipo'];
  status: BibliotecaItem['status'];
  capaUrl: string | null;
  avaliacao: number | null;
  dataFim: string | null;
  source: CountrySourceKind;
}

export interface LibraryCountryEntry {
  /** Código ISO-A2 (ex.: 'BR', 'GB') ou 'raw:<chave>' quando não mapeado no mapa. */
  key: string;
  code: string | null;
  label: string;
  count: number;
  byFormat: Array<{ tipo: BibliotecaItem['tipo']; count: number }>;
  items: LibraryCountryItemRef[];
}

export interface LibraryWorldSummary {
  totalItems: number;
  withCountry: number;
  withoutCountry: number;
  withoutCountryItems: Array<{
    id: string;
    title: string;
    tipo: BibliotecaItem['tipo'];
    status: BibliotecaItem['status'];
  }>;
  countries: LibraryCountryEntry[];
  unmappedCountries: LibraryCountryEntry[];
  usesAuthorship: boolean;
  usesOrigin: boolean;
}

export interface LibraryWorldAnalysis {
  collection: LibraryWorldSummary;
  completedInPeriod: LibraryWorldSummary;
}

function inRange(value: string | null | undefined, range: { start: Date; end: Date }) {
  const parsed = parseLocalDate(value);
  if (!parsed) return false;
  const time = parsed.getTime();
  return time >= range.start.getTime() && time < range.end.getTime();
}

function countrySourceForItem(item: BibliotecaItem): { raw: string | undefined; source: CountrySourceKind } {
  if (temAutoria(item.tipo)) {
    return { raw: item.ficha?.paisAutor, source: 'autoria' };
  }
  if (item.tipo === 'filme' || item.tipo === 'série' || item.tipo === 'anime') {
    return { raw: item.ficha?.paisOrigem, source: 'origem' };
  }
  if (item.ficha?.paisAutor) return { raw: item.ficha.paisAutor, source: 'autoria' };
  return { raw: item.ficha?.paisOrigem, source: 'origem' };
}

function sortByFormatOrder<T extends { tipo: BibliotecaItem['tipo'] }>(entries: T[]): T[] {
  return [...entries].sort((a, b) => FORMAT_ORDER.indexOf(a.tipo) - FORMAT_ORDER.indexOf(b.tipo));
}

function summarizeWorld(items: ReadonlyArray<BibliotecaItem>): LibraryWorldSummary {
  const map = new Map<string, LibraryCountryEntry>();
  const withoutCountryItems: LibraryWorldSummary['withoutCountryItems'] = [];
  let withCountry = 0;
  let usesAuthorship = false;
  let usesOrigin = false;

  for (const item of items) {
    const { raw, source } = countrySourceForItem(item);
    if (temAutoria(item.tipo)) usesAuthorship = true;
    else if (item.tipo === 'filme' || item.tipo === 'série' || item.tipo === 'anime') usesOrigin = true;

    const paises = extrairPaises(raw);
    if (paises.length === 0) {
      withoutCountryItems.push({
        id: item.id,
        title: item.titulo,
        tipo: item.tipo,
        status: item.status,
      });
      continue;
    }

    withCountry += 1;
    const itemRef: LibraryCountryItemRef = {
      id: item.id,
      title: item.titulo,
      tipo: item.tipo,
      status: item.status,
      capaUrl: item.capaUrl,
      avaliacao: item.avaliacao,
      dataFim: item.dataFim,
      source,
    };

    for (const pais of paises) {
      const key = pais.code ?? `raw:${dobrarTextoGeo(pais.label)}`;
      let entry = map.get(key);
      if (!entry) {
        entry = {
          key,
          code: pais.code,
          label: pais.label,
          count: 0,
          byFormat: [],
          items: [],
        };
        map.set(key, entry);
      }
      entry.count += 1;
      entry.items.push(itemRef);
      const formatRow = entry.byFormat.find(row => row.tipo === item.tipo);
      if (formatRow) formatRow.count += 1;
      else entry.byFormat.push({ tipo: item.tipo, count: 1 });
    }
  }

  const countries = [...map.values()]
    .map(entry => ({
      ...entry,
      byFormat: sortByFormatOrder(entry.byFormat),
      items: [...entry.items].sort((a, b) => a.title.localeCompare(b.title, 'pt-BR')),
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'));

  return {
    totalItems: items.length,
    withCountry,
    withoutCountry: withoutCountryItems.length,
    withoutCountryItems: withoutCountryItems.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR')),
    countries,
    unmappedCountries: countries.filter(entry => entry.code === null),
    usesAuthorship,
    usesOrigin,
  };
}

export function buildLibraryWorldAnalysis(
  allItems: BibliotecaItem[],
  range: { start: Date; end: Date },
  format: LibraryFormatFilter,
  generos: BibliotecaGenero[] = [],
  filters?: LibraryAnalysisFilters,
): LibraryWorldAnalysis {
  const items = filterLibraryAnalysisItems(allItems, format, generos, filters);
  const completedInPeriod = items.filter(item => isCompletedStatus(item.status) && inRange(item.dataFim, range));
  return {
    collection: summarizeWorld(items),
    completedInPeriod: summarizeWorld(completedInPeriod),
  };
}

export interface LibraryMonthlyPoint {
  key: string;
  year: number;
  month: number;
  shortLabel: string;
  fullLabel: string;
  total: number;
  byFormat: Array<{ tipo: BibliotecaItem['tipo']; count: number }>;
  /** Meses futuros ficam visualmente distintos de meses encerrados sem atividade. */
  state: 'past' | 'current' | 'future';
}

export interface LibraryTimelineItem {
  id: string;
  title: string;
  autorDiretor: string;
  tipo: BibliotecaItem['tipo'];
  capaUrl: string | null;
  dataFim: string | null;
  avaliacao: number | null;
}

export interface LibraryTimelineAnalysis {
  months: LibraryMonthlyPoint[];
  maxMonthTotal: number;
  /** Obras concluídas dentro do período, ordenadas da mais recente para a mais antiga. */
  completedItems: LibraryTimelineItem[];
  /** Obras concluídas sem data de conclusão, em grupo próprio. */
  undatedCompletedItems: LibraryTimelineItem[];
  /** Formatos que aparecem no gráfico mensal (para legenda). */
  activeFormats: BibliotecaItem['tipo'][];
}

export function formatTimelineDate(iso: string | null): string | null {
  const parsed = parseLocalDate(iso);
  if (!parsed) return null;
  const day = String(parsed.getDate()).padStart(2, '0');
  const month = SHORT_MONTHS[parsed.getMonth()].toLowerCase();
  return `${day} ${month} ${parsed.getFullYear()}`;
}

export function buildLibraryTimelineAnalysis(
  allItems: BibliotecaItem[],
  range: LibraryPeriodRange,
  format: LibraryFormatFilter,
  generos: BibliotecaGenero[] = [],
  filters?: LibraryAnalysisFilters,
  now = new Date(),
): LibraryTimelineAnalysis {
  const items = filterLibraryAnalysisItems(allItems, format, generos, filters);

  const nowYear = now.getFullYear();
  const nowMonth = now.getMonth();
  const months: LibraryMonthlyPoint[] = [];
  const monthMap = new Map<string, LibraryMonthlyPoint>();

  const cursor = new Date(range.start.getFullYear(), range.start.getMonth(), 1);
  while (cursor < range.end) {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const key = `${year}-${String(month + 1).padStart(2, '0')}`;
    const state: LibraryMonthlyPoint['state'] =
      year > nowYear || (year === nowYear && month > nowMonth)
        ? 'future'
        : (year === nowYear && month === nowMonth ? 'current' : 'past');
    const point: LibraryMonthlyPoint = {
      key,
      year,
      month,
      shortLabel: SHORT_MONTHS[month],
      fullLabel: `${FULL_MONTHS[month]} de ${year}`,
      total: 0,
      byFormat: [],
      state,
    };
    months.push(point);
    monthMap.set(key, point);
    cursor.setMonth(cursor.getMonth() + 1);
  }

  const completedItems: LibraryTimelineItem[] = [];
  const undatedCompletedItems: LibraryTimelineItem[] = [];
  const seenFormats = new Set<BibliotecaItem['tipo']>();

  for (const item of items) {
    if (!isCompletedStatus(item.status)) continue;

    if (!item.dataFim) {
      undatedCompletedItems.push({
        id: item.id,
        title: item.titulo,
        autorDiretor: item.autorDiretor,
        tipo: item.tipo,
        capaUrl: item.capaUrl,
        dataFim: null,
        avaliacao: item.avaliacao,
      });
      continue;
    }

    const parsed = parseLocalDate(item.dataFim);
    if (!parsed || parsed < range.start || parsed >= range.end) continue;

    const key = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
    const point = monthMap.get(key);
    if (point) {
      point.total += 1;
      const formatRow = point.byFormat.find(row => row.tipo === item.tipo);
      if (formatRow) formatRow.count += 1;
      else point.byFormat.push({ tipo: item.tipo, count: 1 });
      seenFormats.add(item.tipo);
    }

    completedItems.push({
      id: item.id,
      title: item.titulo,
      autorDiretor: item.autorDiretor,
      tipo: item.tipo,
      capaUrl: item.capaUrl,
      dataFim: item.dataFim,
      avaliacao: item.avaliacao,
    });
  }

  for (const point of months) {
    point.byFormat = sortByFormatOrder(point.byFormat);
  }

  completedItems.sort((a, b) => {
    const timeA = parseLocalDate(a.dataFim)?.getTime() ?? 0;
    const timeB = parseLocalDate(b.dataFim)?.getTime() ?? 0;
    return timeB - timeA || a.title.localeCompare(b.title, 'pt-BR');
  });

  undatedCompletedItems.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));

  const maxMonthTotal = Math.max(0, ...months.map(point => point.total));
  const activeFormats = [...seenFormats].sort((a, b) => FORMAT_ORDER.indexOf(a) - FORMAT_ORDER.indexOf(b));

  return {
    months,
    maxMonthTotal,
    completedItems,
    undatedCompletedItems,
    activeFormats,
  };
}
