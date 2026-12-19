import assert from 'node:assert/strict';
import { filterCreationContents } from './creationContent.ts';
import { createContentDraft } from './createContentDraft.ts';
import { estatisticasDeTemas, temaNaoESerie, temasSemelhantes, vincularTemasNoRoteiro } from './temas.ts';

const NOW = '2026-10-04T12:00:00.000Z';

function ids() {
  let n = 0;
  return () => `tema-${++n}`;
}

function roteiroBase() {
  return {
    id: 'roteiro-1',
    seriesId: 'serie-halloween' as string | null,
    pilarId: 'pilar-1',
    funcao: 'atrair' as const,
    temaIds: [] as string[],
  };
}

function testAnexarTemaNaoCriaSerie() {
  const series = [{
    id: 'serie-halloween',
    name: 'Halloween',
    template: 'abertura fixa',
    funcaoPadrao: 'atrair',
    pilarIds: ['pilar-1'],
    slotPadrao: 'ÚNICO',
  }];
  const seriesAntes = structuredClone(series);
  const roteiro = roteiroBase();

  const anexado = vincularTemasNoRoteiro(roteiro, [], ['Halloween'], {
    userId: 'user-1',
    now: NOW,
    novoId: ids(),
  });

  assert.equal(anexado.criados.length, 1);
  assert.equal(anexado.criados[0]?.nome, 'Halloween');
  assert.equal(temaNaoESerie(anexado.criados[0]!), true);
  assert.equal('template' in anexado.criados[0]!, false);
  assert.equal('name' in anexado.criados[0]!, false);
  assert.notEqual(anexado.criados[0]?.id, series[0]?.id);
  assert.deepEqual(anexado.roteiro.temaIds, ['tema-1']);
  assert.equal(anexado.roteiro.seriesId, 'serie-halloween');
  assert.equal(anexado.roteiro.pilarId, 'pilar-1');
  assert.equal(anexado.roteiro.funcao, 'atrair');
  assert.deepEqual(series, seriesAntes);

  const outro = vincularTemasNoRoteiro(
    { ...roteiro, id: 'roteiro-2' },
    anexado.catalogo,
    ['Halloween', 'Natal'],
    { userId: 'user-1', now: NOW, novoId: ids() },
  );
  assert.equal(outro.roteiro.temaIds[0], anexado.roteiro.temaIds[0]);
  assert.equal(outro.criados.length, 1);
  assert.equal(outro.criados[0]?.nome, 'Natal');
  assert.equal(outro.roteiro.seriesId, roteiro.seriesId);
}

function testDesanexarTemaMantemOCatalogo() {
  const criar = { userId: 'user-1', now: NOW, novoId: ids() };
  const anexado = vincularTemasNoRoteiro(roteiroBase(), [], ['Halloween', 'Natal'], criar);
  const semNatal = vincularTemasNoRoteiro(
    anexado.roteiro,
    anexado.catalogo,
    ['Halloween'],
    criar,
  );

  assert.deepEqual(semNatal.roteiro.temaIds, ['tema-1']);
  assert.equal(semNatal.criados.length, 0);
  assert.equal(semNatal.catalogo.length, 2);
  assert.equal(semNatal.catalogo.some(tema => tema.nome === 'Natal'), true);
  assert.equal(semNatal.roteiro.seriesId, 'serie-halloween');
  assert.equal(temaNaoESerie(semNatal.catalogo[0]!), true);
}

function testFiltroDeTemaNaoUsaASerie() {
  const soSerie = createContentDraft({
    id: 'so-serie',
    title: 'Outro',
    seriesId: 'serie-halloween',
    temaIds: [],
    tags: [],
  });
  const comTema = createContentDraft({
    id: 'com-tema',
    title: 'Outro',
    seriesId: null,
    temaIds: ['tema-1'],
    tags: [],
  });
  const temas = [{ id: 'tema-1', nome: 'Halloween' }];

  assert.deepEqual(
    filterCreationContents([soSerie, comTema], {
      tab: 'Roteiros',
      temaId: 'tema-1',
      temas,
    }).map(content => content.id),
    ['com-tema'],
  );

  assert.deepEqual(
    filterCreationContents([soSerie, comTema], {
      tab: 'Roteiros',
      search: 'halloween',
      temas,
    }).map(content => content.id),
    ['com-tema'],
  );

  assert.deepEqual(
    filterCreationContents([soSerie, comTema], {
      tab: 'Roteiros',
      seriesId: 'serie-halloween',
      temas,
    }).map(content => content.id),
    ['so-serie'],
  );
}

function testTemasSemelhantesDetectaExatoPluralELevenshtein() {
  const catalogo = [
    { id: 't1', nome: 'Ficção' },
    { id: 't2', nome: 'Livros' },
    { id: 't3', nome: 'Autores' },
    { id: 't4', nome: 'Halloween' },
    { id: 't5', nome: 'Sol' },
    { id: 't6', nome: 'Culinária' },
  ];

  // Exato (caixa e acento insensíveis)
  const exato = temasSemelhantes('ficcao', catalogo);
  assert.equal(exato.length, 1);
  assert.equal(exato[0]?.tema.id, 't1');
  assert.equal(exato[0]?.motivo, 'exato');

  // Plural / singular com 's' e 'es'
  const singularS = temasSemelhantes('Livro', catalogo);
  assert.equal(singularS[0]?.tema.id, 't2');
  assert.equal(singularS[0]?.motivo, 'plural');

  const singularEs = temasSemelhantes('Autor', catalogo);
  assert.equal(singularEs[0]?.tema.id, 't3');
  assert.equal(singularEs[0]?.motivo, 'plural');

  // Levenshtein <= 2 para palavras >= 5 caracteres
  const typo = temasSemelhantes('Hallowen', catalogo);
  assert.equal(typo[0]?.tema.id, 't4');
  assert.equal(typo[0]?.motivo, 'aproximado');
  assert.equal(typo[0]?.distancia, 1);

  // Palavras curtas (< 5 chars) não disparam falso positivo por Levenshtein
  const curta = temasSemelhantes('Som', catalogo);
  assert.equal(curta.length, 0);

  // Entrada vazia retorna vazio
  assert.deepEqual(temasSemelhantes('   ', catalogo), []);
}

function testEstatisticasDeTemas() {
  const temas = [
    { id: 't1', nome: 'Terror' },
    { id: 't2', nome: 'Clássicos' },
    { id: 't3', nome: 'Fantasia' },
  ];
  const contents = [
    { id: 'c1', temaIds: ['t1', 't3'], deletedAt: null },
    { id: 'c2', temaIds: ['t3', 't3'], deletedAt: null }, // duplicata no mesmo conteúdo conta 1 vez
    { id: 'c3', temaIds: ['t2'], deletedAt: '2026-05-01T00:00:00.000Z' }, // excluído não conta
  ];

  const porUso = estatisticasDeTemas(temas, contents, 'uso');
  assert.deepEqual(
    porUso.map(e => ({ id: e.temaId, contagem: e.contagem, semUso: e.semUso, conteudoIds: e.conteudoIds })),
    [
      { id: 't3', contagem: 2, semUso: false, conteudoIds: ['c1', 'c2'] },
      { id: 't1', contagem: 1, semUso: false, conteudoIds: ['c1'] },
      { id: 't2', contagem: 0, semUso: true, conteudoIds: [] },
    ],
  );

  const porNome = estatisticasDeTemas(temas, contents, 'nome');
  assert.deepEqual(porNome.map(e => e.nome), ['Clássicos', 'Fantasia', 'Terror']);
}

const tests: Array<[string, () => void]> = [
  ['anexar tema não cria série', testAnexarTemaNaoCriaSerie],
  ['desanexar tema tira do roteiro e mantém o catálogo', testDesanexarTemaMantemOCatalogo],
  ['filtro de tema não usa a série', testFiltroDeTemaNaoUsaASerie],
  ['temasSemelhantes detecta exato, plural/singular e Levenshtein', testTemasSemelhantesDetectaExatoPluralELevenshtein],
  ['estatisticasDeTemas conta usos ativos e identifica temas sem uso', testEstatisticasDeTemas],
];

for (const [name, fn] of tests) {
  fn();
  console.log(`ok - ${name}`);
}
