import assert from 'node:assert/strict';
import type { Anotacao, BibliotecaItem } from '../../../lib/databaseTypes';
import { buildIdeaFromAnnotation } from '../../library/lib/transformAnnotationToIdea.ts';
import { findPeriod, libraryPeriodOptions } from './libraryPeriodAnalysis.ts';
import { buildLibraryContentMaterial, buildLibraryRepertoire } from './libraryContentAndRepertoire.ts';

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

function makeNote(id: string, extra: Partial<Anotacao> = {}): Anotacao {
  return {
    id,
    userId: 'u',
    itemId: 'i1',
    texto: `Texto da nota ${id}`,
    tipo: 'Anotação',
    capituloRef: null,
    contentPotential: false,
    destilada: false,
    createdAt: '2026-03-10T12:00:00.000Z',
    deletedAt: null,
    ...extra,
  };
}

// 1. Regra compartilhada de transformação em ideia: vincula obra, marca destilada e bloqueia duplicata.
const freshNote = makeNote('n1', { texto: 'Gancho para vídeo sobre narrativa', contentPotential: true });
const transformed = buildIdeaFromAnnotation({ itemId: 'livro-1', anotacao: freshNote, pilares: [] });
assert.ok(transformed);
assert.equal(transformed.idea.bibliotecaItemId, 'livro-1');
assert.deepEqual(transformed.distillPayload, { livroId: 'livro-1', annotationId: 'n1' });

const alreadyDistilled = buildIdeaFromAnnotation({
  itemId: 'livro-1',
  anotacao: { ...freshNote, destilada: true },
  pilares: [],
});
assert.equal(alreadyDistilled, null, 'anotação já destilada não gera ideia duplicada');

// 2. Da biblioteca para o conteúdo.
const now = new Date(2026, 5, 15, 12);
const items: BibliotecaItem[] = [
  makeItem('l1', 'livro', 'Lido', {
    autorDiretor: 'Clarice Lispector',
    avaliacao: 5,
    generoIds: ['g-fic'],
    ficha: { paisAutor: 'Brasil' },
    anotacoes: [
      makeNote('a1', { tipo: 'Ideia de conteúdo', destilada: false }),
      makeNote('a2', { contentPotential: true, destilada: true }),
    ],
  }),
  makeItem('l2', 'livro', 'Lido', {
    autorDiretor: 'Clarice Lispector',
    avaliacao: 4.5,
    generoIds: ['g-fic'],
    ficha: { paisAutor: 'Brasil' },
    anotacoes: [makeNote('a3', { contentPotential: true, destilada: false })],
  }),
  makeItem('f1', 'filme', 'Assistido', {
    autorDiretor: 'Celine Song',
    avaliacao: 5,
    generoIds: ['g-drama'],
    potencialConteudo: 3,
    ficha: { paisOrigem: 'Estados Unidos' },
  }),
  makeItem('f2', 'filme', 'Assistido', {
    autorDiretor: 'Greta Gerwig',
    avaliacao: 4,
    generoIds: ['g-drama'],
    ficha: { paisOrigem: 'Estados Unidos' },
  }),
];
const generos = [
  { id: 'g-fic', userId: 'u', nome: 'Ficção', tipo: null, createdAt: '' },
  { id: 'g-drama', userId: 'u', nome: 'Drama', tipo: null, createdAt: '' },
];

const year = findPeriod(libraryPeriodOptions(items, now), 'ano:2026');
const material = buildLibraryContentMaterial(items, year, 'todos', generos);

assert.equal(material.totalNotes, 3);
assert.equal(material.materialNotes, 3);
assert.equal(material.pendingIdeaNotes, 2);
assert.equal(material.transformedIdeaNotes, 1);
assert.equal(material.highPotentialItems, 1);
assert.equal(material.candidates.length, 3, '2 notas pendentes + 1 obra com potencial 3/3');
assert.equal(material.candidates[0].annotation?.id, 'a1', 'Ideia de conteúdo tem maior prioridade');
assert.ok(material.candidates.every(entry => entry.reason.length > 0));

// 3. Seu repertório: frequência e avaliação separadas, base visível e obras verificáveis.
const repertoire = buildLibraryRepertoire(items, 'todos', generos);
assert.equal(repertoire.totalItems, 4);
assert.equal(repertoire.ratedItems, 4);

const freqCreator = repertoire.frequencyObservations.find(obs => obs.dimension === 'criador')!;
assert.equal(freqCreator.value, 'Clarice Lispector');
assert.equal(freqCreator.items.length, 2);

const ratingGenre = repertoire.ratingObservations.find(obs => obs.dimension === 'genero')!;
assert.equal(ratingGenre.value, 'Ficção', 'Ficção tem média 4,75 > Drama 4,5');
assert.equal(ratingGenre.items.length, 2);

// Com apenas 1 obra avaliada, não gera observação de avaliação (limiar mínimo = 2).
const singleRated = buildLibraryRepertoire([items[0]], 'livro', generos);
assert.equal(singleRated.ratingObservations.length, 0);

console.log('libraryContentAndRepertoire tests passed');
