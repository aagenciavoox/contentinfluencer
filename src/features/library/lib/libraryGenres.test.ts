import assert from 'node:assert/strict';
import {
  collectBibliotecaTags,
  mergeBibliotecaGeneros,
  mergeGenerosNoEstado,
  normalizeLibraryLabel,
} from './libraryGenres.ts';

assert.equal(normalizeLibraryLabel('  Ficção   científica  '), 'Ficção científica');
assert.equal(normalizeLibraryLabel('   '), '');

const generos = mergeBibliotecaGeneros(
  [{ nome: 'Cyberpunk' }, { nome: 'fantasia' }],
  [{ generoIds: ['Distopia', '  cyberpunk  ', ''] }],
  ['Novo   Gênero', 'ROMANCE'],
);
assert.ok(generos.includes('Fantasia'));
assert.ok(!generos.includes('fantasia'));
assert.ok(generos.includes('Romance'));
assert.ok(!generos.includes('ROMANCE'));
assert.ok(generos.includes('Cyberpunk'));
assert.ok(generos.includes('Distopia'));
assert.ok(generos.includes('Novo Gênero'));
assert.equal(
  generos.filter(item => item.toLocaleLowerCase('pt-BR') === 'cyberpunk').length,
  1,
);
const sortedGeneros = [...generos].sort((a, b) => a.localeCompare(b, 'pt-BR'));
assert.deepEqual(generos, sortedGeneros);

const tags = collectBibliotecaTags(
  [
    { ficha: { tagsPersonalizadas: ['  comfort   read ', '', 'Clássico'] } },
    { ficha: { tagsPersonalizadas: ['COMFORT READ', 'Favorito'] } },
  ],
  ['  favorito ', 'Releitura'],
);
assert.deepEqual(tags, ['Clássico', 'comfort read', 'Favorito', 'Releitura']);

const existingStateGeneros = [
  { id: 'g-1', userId: 'u-1', nome: 'Fantasia', tipo: null },
];
const unchanged = mergeGenerosNoEstado(existingStateGeneros, ['fantasia', '  '], 'u-1');
assert.equal(unchanged, existingStateGeneros);

const mergedState = mergeGenerosNoEstado(
  existingStateGeneros,
  ['Fantasia', '  Cyberpunk  ', 'cyberpunk', 'Drama   Histórico'],
  'u-1',
);
assert.equal(mergedState.length, 3);
assert.deepEqual(mergedState[1], {
  id: 'local-genero-cyberpunk',
  userId: 'u-1',
  nome: 'Cyberpunk',
  tipo: null,
});
assert.deepEqual(mergedState[2], {
  id: 'local-genero-drama histórico',
  userId: 'u-1',
  nome: 'Drama Histórico',
  tipo: null,
});

console.log('libraryGenres tests passed');
