import assert from 'node:assert/strict';
import type { BibliotecaItem } from '../../../lib/databaseTypes';
import { extrairPaises, normalizarPais } from '../../library/lib/paises.ts';
import { buildLibraryPeriodAnalysis, findPeriod, libraryPeriodOptions } from './libraryPeriodAnalysis.ts';
import { buildLibraryTimelineAnalysis, buildLibraryWorldAnalysis } from './libraryWorldAndTimeline.ts';

function makeItem(
  id: string,
  tipo: BibliotecaItem['tipo'],
  status: BibliotecaItem['status'],
  extra: Partial<BibliotecaItem> = {},
): BibliotecaItem {
  return {
    id,
    userId: 'u',
    tipo,
    titulo: id,
    autorDiretor: '',
    capaUrl: null,
    status,
    dataInicio: null,
    dataFim: null,
    avaliacao: null,
    notasGerais: null,
    potencialConteudo: null,
    totalPaginas: null,
    paginasLidas: null,
    generoIds: [],
    anotacoes: [],
    createdAt: '2026-01-01T12:00:00.000Z',
    updatedAt: '2026-01-01T12:00:00.000Z',
    deletedAt: null,
    ...extra,
  } as BibliotecaItem;
}

// Normalização geográfica: Inglaterra, Escócia e UK agrupam em Reino Unido (GB).
assert.deepEqual(normalizarPais('Inglaterra'), { code: 'GB', label: 'Reino Unido' });
assert.deepEqual(normalizarPais('scotland'), { code: 'GB', label: 'Reino Unido' });
assert.deepEqual(normalizarPais('EUA'), { code: 'US', label: 'Estados Unidos' });
assert.deepEqual(extrairPaises('Inglaterra / Escócia'), [{ code: 'GB', label: 'Reino Unido' }]);
assert.deepEqual(extrairPaises('Brasil, França'), [
  { code: 'BR', label: 'Brasil' },
  { code: 'FR', label: 'França' },
]);

const now = new Date(2026, 5, 15, 12); // 15 de junho de 2026
const items: BibliotecaItem[] = [
  makeItem('l-uk', 'livro', 'Lido', { dataFim: '2026-01-05', avaliacao: 5, ficha: { paisAutor: 'Inglaterra' } }),
  makeItem('m-jp', 'manga', 'Lido', { dataFim: '2026-01-20', avaliacao: 4, ficha: { paisAutor: 'Japão' } }),
  makeItem('f-uk', 'filme', 'Assistido', { dataFim: '2026-04-10', avaliacao: 4.5, ficha: { paisOrigem: 'UK', paisAutor: 'Brasil' } }),
  makeItem('s-coprod', 'série', 'Assistindo', { ficha: { paisOrigem: 'Brasil / França' } }),
  makeItem('a-sem-pais', 'anime', 'Assistido', { dataFim: null, ficha: {} }),
  makeItem('l-desconhecido', 'livro', 'Lendo', { ficha: { paisAutor: 'Atlântida' } }),
  makeItem('l-apagado', 'livro', 'Lido', { dataFim: '2026-02-01', deletedAt: '2026-02-02', ficha: { paisAutor: 'Brasil' } }),
];

const options = libraryPeriodOptions(items, now);
const year = findPeriod(options, 'ano:2026');

const periodAnalysis = buildLibraryPeriodAnalysis(items, year, 'todos');
const world = buildLibraryWorldAnalysis(items, year, 'todos');
const timeline = buildLibraryTimelineAnalysis(items, year, 'todos', [], undefined, now);

// Mapa: livro/mangá usa paisAutor, filme/série usa paisOrigem, apagado excluído.
assert.equal(world.collection.totalItems, 6);
assert.equal(world.collection.withCountry, 5);
assert.equal(world.collection.withoutCountry, 1);
assert.equal(world.collection.usesAuthorship, true);
assert.equal(world.collection.usesOrigin, true);

const uk = world.collection.countries.find(entry => entry.code === 'GB')!;
assert.equal(uk.label, 'Reino Unido');
assert.equal(uk.count, 2, 'livro da Inglaterra + filme do UK (paisOrigem)');
assert.deepEqual(uk.byFormat, [{ tipo: 'livro', count: 1 }, { tipo: 'filme', count: 1 }]);

assert.equal(world.collection.unmappedCountries.length, 1);
assert.equal(world.collection.unmappedCountries[0].label, 'Atlântida');

// Consistência entre mapa (período), gráfico mensal, linha do tempo e KPIs.
assert.equal(world.completedInPeriod.totalItems, periodAnalysis.completed);
assert.equal(timeline.completedItems.length, periodAnalysis.completed);
assert.equal(timeline.undatedCompletedItems.length, periodAnalysis.completedUndated);
assert.equal(
  timeline.months.reduce((sum, month) => sum + month.total, 0),
  periodAnalysis.completed,
  'soma mensal bate com concluídas no período',
);

// Meses passados, atual e futuros.
assert.equal(timeline.months.length, 12);
assert.equal(timeline.months[0].state, 'past'); // Jan 2026
assert.equal(timeline.months[0].total, 2);
assert.equal(timeline.months[5].state, 'current'); // Jun 2026
assert.equal(timeline.months[6].state, 'future'); // Jul 2026
assert.equal(timeline.months[11].state, 'future'); // Dez 2026

console.log('libraryWorldAndTimeline tests passed');
