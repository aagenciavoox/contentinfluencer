import assert from 'node:assert/strict';
import {
  distribuicaoPorOtica,
  oticasDoConteudo,
  resolverOticas,
  type OticaEditorial,
  type SerieComOticas,
} from './oticas.ts';

const oticas: OticaEditorial[] = [
  { id: 'ot-cientifica', nome: 'Científica', cor: '#3b82f6', ativo: true },
  { id: 'ot-narrativa', nome: 'Narrativa', cor: '#a855f7', ativo: true },
  { id: 'ot-pessoal', nome: 'Pessoal', cor: '#10b981', ativo: true },
];

const series: SerieComOticas[] = [
  { id: 'fam', parentId: null, oticaIds: ['ot-narrativa'] },
  { id: 'ser', parentId: 'fam', oticaIds: ['ot-cientifica', 'ot-narrativa'], oticasHeranca: 'personalizada' },
  { id: 'ser-herda', parentId: 'fam', oticaIds: [], oticasHeranca: 'herdar' },
  { id: 'quadro-herda', parentId: 'ser', oticaIds: [], oticasHeranca: 'herdar' },
  { id: 'quadro-sub', parentId: 'ser', oticaIds: ['ot-pessoal'], oticasHeranca: 'personalizada' },
  { id: 'quadro-nenhuma', parentId: 'ser', oticaIds: [], oticasHeranca: 'nenhuma' },
];

// 1. Herança quadro -> série
assert.deepEqual(
  resolverOticas({ seriesId: 'quadro-herda', oticasOrigem: 'herdada' }, series),
  { oticaIds: ['ot-cientifica', 'ot-narrativa'], origemSerieId: 'ser', estado: 'herdada' },
);

// 2. Herança série -> família (4º nível de prioridade)
assert.deepEqual(
  resolverOticas({ seriesId: 'ser-herda', oticasOrigem: 'herdada' }, series),
  { oticaIds: ['ot-narrativa'], origemSerieId: 'fam', estado: 'herdada' },
);

// 3. Quadro personalizado substitui óticas da série pai
assert.deepEqual(
  resolverOticas({ seriesId: 'quadro-sub', oticasOrigem: 'herdada' }, series),
  { oticaIds: ['ot-pessoal'], origemSerieId: 'quadro-sub', estado: 'herdada' },
);

// 4. Quadro com 'nenhuma' para a subida
assert.deepEqual(
  resolverOticas({ seriesId: 'quadro-nenhuma', oticasOrigem: 'herdada' }, series),
  { oticaIds: [], origemSerieId: 'quadro-nenhuma', estado: 'nenhuma' },
);

// 5. Conteúdo com override 'escolhida' ou 'nenhuma'
assert.deepEqual(
  oticasDoConteudo({ seriesId: 'ser', oticaIds: ['ot-pessoal'], oticasOrigem: 'escolhida' }, series),
  ['ot-pessoal'],
);
assert.deepEqual(
  oticasDoConteudo({ seriesId: 'ser', oticaIds: ['ot-pessoal'], oticasOrigem: 'nenhuma' }, series),
  [],
);

// 6. Congelamento na primeira publicação preserva histórico
assert.deepEqual(
  resolverOticas(
    { seriesId: 'ser', oticaIds: ['ot-pessoal'], oticasOrigem: 'escolhida', classificacaoCongeladaEm: '2026-12-01T10:00:00Z' },
    series,
  ),
  { oticaIds: ['ot-pessoal'], origemSerieId: null, estado: 'congelada' },
);

// 7. Distribuição
const dist = distribuicaoPorOtica({
  contents: [
    { id: 'c1', seriesId: 'quadro-herda', oticasOrigem: 'herdada' }, // cientifica + narrativa
    { id: 'c2', seriesId: 'quadro-sub', oticasOrigem: 'herdada' },   // pessoal
    { id: 'c3', seriesId: null },                                    // sem ótica
  ],
  series,
  oticas,
});
assert.equal(dist.totalConteudos, 3);
assert.equal(dist.comOtica, 2);
assert.equal(dist.semOtica, 1);
assert.equal(dist.itens.length, 3);

console.log('oticas tests passed');
