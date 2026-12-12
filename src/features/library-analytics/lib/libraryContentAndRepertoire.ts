import type { Anotacao, BibliotecaGenero, BibliotecaItem } from '../../../lib/databaseTypes';
import { temAutoria } from '../../library/lib/autoria.ts';
import { dobrarTextoGeo, extrairPaises } from '../../library/lib/paises.ts';
import {
  filterLibraryAnalysisItems,
  formatInfo,
  parseLocalDate,
  type LibraryAnalysisFilters,
  type LibraryFormatFilter,
} from './libraryPeriodAnalysis.ts';

export interface ContentMaterialCandidate {
  id: string;
  kind: 'annotation' | 'item';
  itemId: string;
  itemTitle: string;
  itemTipo: BibliotecaItem['tipo'];
  itemStatus: BibliotecaItem['status'];
  notesCountOnItem: number;
  reason: string;
  priority: number;
  inPeriod: boolean;
  createdAt: string;
  annotation?: Pick<Anotacao, 'id' | 'texto' | 'tipo' | 'capituloRef' | 'contentPotential' | 'destilada' | 'createdAt'>;
}

export interface LibraryContentMaterial {
  /** Total de anotações ativas no recorte. */
  totalNotes: number;
  /** Anotações marcadas como destaque (`contentPotential`) ou tipo `Ideia de conteúdo`. */
  materialNotes: number;
  /** Anotações com potencial ainda não transformadas em ideia (`!destilada`). */
  pendingIdeaNotes: number;
  /** Anotações já transformadas em ideia (`destilada === true`). */
  transformedIdeaNotes: number;
  /** Obras marcadas com `potencialConteudo` (1 a 3). */
  highPotentialItems: number;
  /** Candidatos priorizados para virar conteúdo ou ideia, com motivo explícito. */
  candidates: ContentMaterialCandidate[];
}

function inRange(value: string | null | undefined, range: { start: Date; end: Date }) {
  const parsed = parseLocalDate(value);
  if (!parsed) return false;
  const time = parsed.getTime();
  return time >= range.start.getTime() && time < range.end.getTime();
}

export function buildLibraryContentMaterial(
  allItems: BibliotecaItem[],
  range: { start: Date; end: Date },
  format: LibraryFormatFilter,
  generos: BibliotecaGenero[] = [],
  filters?: LibraryAnalysisFilters,
): LibraryContentMaterial {
  const items = filterLibraryAnalysisItems(allItems, format, generos, filters);

  let totalNotes = 0;
  let materialNotes = 0;
  let pendingIdeaNotes = 0;
  let transformedIdeaNotes = 0;
  let highPotentialItems = 0;

  const candidates: ContentMaterialCandidate[] = [];
  const itemsWithNoteCandidate = new Set<string>();

  for (const item of items) {
    const activeNotes = item.anotacoes.filter(note => !note.deletedAt);
    totalNotes += activeNotes.length;
    if (typeof item.potencialConteudo === 'number' && item.potencialConteudo > 0) {
      highPotentialItems += 1;
    }

    for (const note of activeNotes) {
      const isMaterial = Boolean(note.contentPotential) || note.tipo === 'Ideia de conteúdo';
      const isTransformed = Boolean(note.destilada);
      if (isMaterial) materialNotes += 1;
      if (isTransformed) transformedIdeaNotes += 1;
      if (isMaterial && !isTransformed) pendingIdeaNotes += 1;

      if (isTransformed) continue;

      let reason: string | null = null;
      let priority = 0;
      if (note.tipo === 'Ideia de conteúdo') {
        reason = 'Anotação do tipo Ideia de conteúdo';
        priority = 4;
      } else if (note.contentPotential) {
        reason = 'Destaque com potencial de conteúdo';
        priority = 3;
      } else if (note.tipo === 'Análise') {
        reason = 'Análise disponível para desenvolver';
        priority = 2;
      } else if (note.tipo === 'Trecho') {
        reason = 'Trecho salvo ainda não transformado';
        priority = 1;
      } else if (note.tipo === 'Pergunta') {
        reason = 'Pergunta anotada para pauta';
        priority = 1;
      }

      if (reason) {
        itemsWithNoteCandidate.add(item.id);
        candidates.push({
          id: `note:${note.id}`,
          kind: 'annotation',
          itemId: item.id,
          itemTitle: item.titulo,
          itemTipo: item.tipo,
          itemStatus: item.status,
          notesCountOnItem: activeNotes.length,
          reason,
          priority,
          inPeriod: inRange(note.createdAt, range),
          createdAt: note.createdAt,
          annotation: {
            id: note.id,
            texto: note.texto,
            tipo: note.tipo,
            capituloRef: note.capituloRef,
            contentPotential: note.contentPotential,
            destilada: note.destilada,
            createdAt: note.createdAt,
          },
        });
      }
    }

    if (
      typeof item.potencialConteudo === 'number'
      && item.potencialConteudo > 0
      && !itemsWithNoteCandidate.has(item.id)
    ) {
      candidates.push({
        id: `item:${item.id}`,
        kind: 'item',
        itemId: item.id,
        itemTitle: item.titulo,
        itemTipo: item.tipo,
        itemStatus: item.status,
        notesCountOnItem: activeNotes.length,
        reason: `Potencial ${item.potencialConteudo}/3 marcado na obra`,
        priority: item.potencialConteudo >= 3 ? 3 : 2,
        inPeriod: inRange(item.updatedAt, range) || inRange(item.dataFim, range),
        createdAt: item.updatedAt,
      });
    }
  }

  candidates.sort((a, b) =>
    b.priority - a.priority
    || Number(b.inPeriod) - Number(a.inPeriod)
    || b.createdAt.localeCompare(a.createdAt),
  );

  return {
    totalNotes,
    materialNotes,
    pendingIdeaNotes,
    transformedIdeaNotes,
    highPotentialItems,
    candidates,
  };
}

export type RepertoireDimension = 'genero' | 'formato' | 'criador' | 'pais';

export interface RepertoireItemRef {
  id: string;
  title: string;
  tipo: BibliotecaItem['tipo'];
  status: BibliotecaItem['status'];
  avaliacao: number | null;
}

export interface RepertoireObservation {
  id: string;
  dimension: RepertoireDimension;
  dimensionLabel: string;
  kind: 'frequency' | 'rating';
  /** Valor destacado (ex.: "Fantasia", "Reino Unido", "Livros"). */
  value: string;
  /** Métrica principal (ex.: "5 obras" ou "4,8 ★"). */
  metric: string;
  /** Base explícita de cálculo (ex.: "em 12 obras com gênero" ou "média em 3 obras avaliadas"). */
  basis: string;
  /** Obras exatas que sustentam esta observação. */
  items: RepertoireItemRef[];
}

export interface LibraryRepertoire {
  totalItems: number;
  ratedItems: number;
  frequencyObservations: RepertoireObservation[];
  ratingObservations: RepertoireObservation[];
}

interface GroupBucket {
  key: string;
  label: string;
  items: RepertoireItemRef[];
  ratedItems: RepertoireItemRef[];
  ratingSum: number;
}

const MIN_RATING_SAMPLE = 2;

function pushBucket(
  map: Map<string, GroupBucket>,
  key: string,
  label: string,
  ref: RepertoireItemRef,
) {
  let bucket = map.get(key);
  if (!bucket) {
    bucket = { key, label, items: [], ratedItems: [], ratingSum: 0 };
    map.set(key, bucket);
  }
  if (bucket.items.some(existing => existing.id === ref.id)) return;
  bucket.items.push(ref);
  if (typeof ref.avaliacao === 'number' && ref.avaliacao > 0) {
    bucket.ratedItems.push(ref);
    bucket.ratingSum += ref.avaliacao;
  }
}

function plural(count: number, one: string, many: string) {
  return `${count.toLocaleString('pt-BR')} ${count === 1 ? one : many}`;
}

function pickTopFrequency(
  map: Map<string, GroupBucket>,
  minCount: number,
): GroupBucket | null {
  const sorted = [...map.values()]
    .filter(bucket => bucket.items.length >= minCount)
    .sort((a, b) => b.items.length - a.items.length || a.label.localeCompare(b.label, 'pt-BR'));
  return sorted[0] ?? null;
}

function pickTopRating(map: Map<string, GroupBucket>): GroupBucket | null {
  const sorted = [...map.values()]
    .filter(bucket => bucket.ratedItems.length >= MIN_RATING_SAMPLE)
    .sort((a, b) => {
      const avgA = a.ratingSum / a.ratedItems.length;
      const avgB = b.ratingSum / b.ratedItems.length;
      return avgB - avgA || b.ratedItems.length - a.ratedItems.length || a.label.localeCompare(b.label, 'pt-BR');
    });
  return sorted[0] ?? null;
}

export function buildLibraryRepertoire(
  allItems: BibliotecaItem[],
  format: LibraryFormatFilter,
  generos: BibliotecaGenero[] = [],
  filters?: LibraryAnalysisFilters,
): LibraryRepertoire {
  const items = filterLibraryAnalysisItems(allItems, format, generos, filters);
  const genreNames = new Map(generos.map(genero => [genero.id, genero.nome]));

  const genreMap = new Map<string, GroupBucket>();
  const formatMap = new Map<string, GroupBucket>();
  const creatorMap = new Map<string, GroupBucket>();
  const countryMap = new Map<string, GroupBucket>();

  let itemsWithGenre = 0;
  let itemsWithCreator = 0;
  let itemsWithCountry = 0;
  let ratedItems = 0;

  for (const item of items) {
    const ref: RepertoireItemRef = {
      id: item.id,
      title: item.titulo,
      tipo: item.tipo,
      status: item.status,
      avaliacao: item.avaliacao,
    };
    if (typeof item.avaliacao === 'number' && item.avaliacao > 0) ratedItems += 1;

    // Formato
    const info = formatInfo(item.tipo);
    pushBucket(formatMap, info.id, info.label, ref);

    // Gêneros
    if (item.generoIds.length > 0) {
      itemsWithGenre += 1;
      for (const id of item.generoIds) {
        const label = genreNames.get(id) ?? id;
        if (!label) continue;
        pushBucket(genreMap, label.toLocaleLowerCase('pt-BR'), label, ref);
      }
    }

    // Autor / Diretor
    const creator = (item.autorDiretor ?? '').replace(/\s+/g, ' ').trim();
    if (creator) {
      itemsWithCreator += 1;
      pushBucket(creatorMap, dobrarTextoGeo(creator), creator, ref);
    }

    // País (autoria para leitura, origem para audiovisual)
    const rawCountry = temAutoria(item.tipo)
      ? item.ficha?.paisAutor
      : (item.ficha?.paisOrigem ?? item.ficha?.paisAutor);
    const paises = extrairPaises(rawCountry);
    if (paises.length > 0) {
      itemsWithCountry += 1;
      for (const pais of paises) {
        const key = pais.code ?? `raw:${dobrarTextoGeo(pais.label)}`;
        pushBucket(countryMap, key, pais.label, ref);
      }
    }
  }

  const frequencyObservations: RepertoireObservation[] = [];
  const ratingObservations: RepertoireObservation[] = [];

  // 1. Gêneros
  const topGenreFreq = pickTopFrequency(genreMap, 1);
  if (topGenreFreq) {
    frequencyObservations.push({
      id: 'freq:genero',
      dimension: 'genero',
      dimensionLabel: 'Gênero mais presente',
      kind: 'frequency',
      value: topGenreFreq.label,
      metric: plural(topGenreFreq.items.length, 'obra', 'obras'),
      basis: `base: ${plural(itemsWithGenre, 'obra com gênero', 'obras com gênero')}`,
      items: topGenreFreq.items,
    });
  }
  const topGenreRating = pickTopRating(genreMap);
  if (topGenreRating) {
    const avg = topGenreRating.ratingSum / topGenreRating.ratedItems.length;
    ratingObservations.push({
      id: 'rating:genero',
      dimension: 'genero',
      dimensionLabel: 'Gênero melhor avaliado',
      kind: 'rating',
      value: topGenreRating.label,
      metric: `média ${avg.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}`,
      basis: `base: ${plural(topGenreRating.ratedItems.length, 'obra avaliada', 'obras avaliadas')}`,
      items: topGenreRating.ratedItems,
    });
  }

  // 2. Formatos (apenas na visão conjunta quando há >1 formato)
  if (format === 'todos' && formatMap.size > 1) {
    const topFormatFreq = pickTopFrequency(formatMap, 1);
    if (topFormatFreq) {
      frequencyObservations.push({
        id: 'freq:formato',
        dimension: 'formato',
        dimensionLabel: 'Formato mais presente',
        kind: 'frequency',
        value: topFormatFreq.label,
        metric: plural(topFormatFreq.items.length, 'obra', 'obras'),
        basis: `base: ${plural(items.length, 'obra no acervo', 'obras no acervo')}`,
        items: topFormatFreq.items,
      });
    }
    const topFormatRating = pickTopRating(formatMap);
    if (topFormatRating) {
      const avg = topFormatRating.ratingSum / topFormatRating.ratedItems.length;
      ratingObservations.push({
        id: 'rating:formato',
        dimension: 'formato',
        dimensionLabel: 'Formato melhor avaliado',
        kind: 'rating',
        value: topFormatRating.label,
        metric: `média ${avg.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}`,
        basis: `base: ${plural(topFormatRating.ratedItems.length, 'obra avaliada', 'obras avaliadas')}`,
        items: topFormatRating.ratedItems,
      });
    }
  }

  // 3. Autoria / Direção (recorrência: >= 2 obras para frequência; >= 2 avaliadas para nota)
  const creatorLabelFreq = format === 'filme' || format === 'série' || format === 'anime'
    ? 'Direção mais recorrente'
    : format === 'livro' || format === 'manga' || format === 'quadrinho'
      ? 'Autoria mais recorrente'
      : 'Autoria ou direção mais recorrente';
  const topCreatorFreq = pickTopFrequency(creatorMap, 2);
  if (topCreatorFreq) {
    frequencyObservations.push({
      id: 'freq:criador',
      dimension: 'criador',
      dimensionLabel: creatorLabelFreq,
      kind: 'frequency',
      value: topCreatorFreq.label,
      metric: plural(topCreatorFreq.items.length, 'obra', 'obras'),
      basis: `base: ${plural(itemsWithCreator, 'obra com autoria/direção', 'obras com autoria/direção')}`,
      items: topCreatorFreq.items,
    });
  }
  const topCreatorRating = pickTopRating(creatorMap);
  if (topCreatorRating) {
    const avg = topCreatorRating.ratingSum / topCreatorRating.ratedItems.length;
    ratingObservations.push({
      id: 'rating:criador',
      dimension: 'criador',
      dimensionLabel: 'Autoria ou direção melhor avaliada',
      kind: 'rating',
      value: topCreatorRating.label,
      metric: `média ${avg.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}`,
      basis: `base: ${plural(topCreatorRating.ratedItems.length, 'obra avaliada', 'obras avaliadas')}`,
      items: topCreatorRating.ratedItems,
    });
  }

  // 4. Países
  const topCountryFreq = pickTopFrequency(countryMap, 1);
  if (topCountryFreq) {
    frequencyObservations.push({
      id: 'freq:pais',
      dimension: 'pais',
      dimensionLabel: 'País mais frequente',
      kind: 'frequency',
      value: topCountryFreq.label,
      metric: plural(topCountryFreq.items.length, 'obra', 'obras'),
      basis: `base: ${plural(itemsWithCountry, 'obra com país', 'obras com país')}`,
      items: topCountryFreq.items,
    });
  }
  const topCountryRating = pickTopRating(countryMap);
  if (topCountryRating) {
    const avg = topCountryRating.ratingSum / topCountryRating.ratedItems.length;
    ratingObservations.push({
      id: 'rating:pais',
      dimension: 'pais',
      dimensionLabel: 'País melhor avaliado',
      kind: 'rating',
      value: topCountryRating.label,
      metric: `média ${avg.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}`,
      basis: `base: ${plural(topCountryRating.ratedItems.length, 'obra avaliada', 'obras avaliadas')}`,
      items: topCountryRating.ratedItems,
    });
  }

  return {
    totalItems: items.length,
    ratedItems,
    frequencyObservations,
    ratingObservations,
  };
}
