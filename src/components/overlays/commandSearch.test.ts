import assert from 'node:assert/strict';
import { findCommands, seriesCommands } from './commandSearch.ts';

const results = seriesCommands([
  { id: 'f', name: 'Descomplicando', tipoAgrupamento: 'familia' },
  { id: 's', name: 'Descomplicando Branbran', parentId: 'f', tipoAgrupamento: 'serie' },
  { id: 'q', name: 'O que é?', parentId: 's', tipoAgrupamento: 'quadro' },
], [
  { id: 't', serieId: 's', nome: 'Portas de entrada' },
  { id: 'orfa', serieId: 'x', nome: 'Sem série' },
]);
assert.deepEqual(results.map(r => r.category), ['Família', 'Série', 'Quadro', 'Temporada · Descomplicando Branbran']);
assert.equal(findCommands(results, 'o QUE e?', 1)[0].path, '/series/q');
assert.equal(findCommands(results, 'portas', 1)[0].path, '/series/s/temporadas/t');
assert.equal(findCommands(results, 'familia', 1)[0].path, '/series/f/editar');
assert.deepEqual(findCommands(results, 'inexistente', 10), []);
const many = Array.from({ length: 12 }, (_, i) => ({ title: 'Descomplicando Branbran ' + i, category: 'Roteiro', path: '/r' }));
assert.equal(findCommands([...many, ...results], '  DESCOMPLICANDO  branbran ', 10)[0].path, '/series/s');
const ties = ['Biblioteca', 'Roteiro'].map(category => ({ title: 'Filho Dourado', category }));
assert.deepEqual(findCommands(ties, 'filho dourado', 10), ties);
assert.deepEqual(findCommands(ties, '  ', 1), ties.slice(0, 1));
