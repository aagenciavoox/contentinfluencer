import assert from 'node:assert/strict';
import {
  contaNaGradePadrao,
  gravarFuncao,
  livrosDoConteudo,
  parsePostCode,
  patchPrimeiraPublicacao,
  resolveFuncao,
  unirLivros,
} from './editorial.ts';
import {
  columnAbsence,
  displayStatus,
  funcaoHerdavelNaCadeia,
  pilarHerdadoNaCadeia,
  pilarIdDeItemDaBiblioteca,
  stripSelectColumn,
} from './lib.ts';
import {colunasDaFrequencia} from './serieEstrutura.ts';
import {conflitosDePausa} from '../../src/features/editorial/lib/estadoEditorial.ts';
import {arvoreDeRelacionados} from '../../src/features/contents/lib/relacionados.ts';
import {
  assinaturaRegistros,
  planejarReversaoSegura,
  simularAtualizacaoEmLote,
} from '../../src/features/editorial/lib/operacoesLote.ts';
import {temasSemelhantes} from '../../src/features/contents/lib/temas.ts';

function testGrade() {
  // Alinhado ao app: só Stories/Story fica fora; Live e Reter contam.
  assert.equal(contaNaGradePadrao('Reels', 'atrair'), true);
  assert.equal(contaNaGradePadrao('Stories', 'atrair'), false);
  assert.equal(contaNaGradePadrao('Story', 'atrair'), false);
  assert.equal(contaNaGradePadrao('Live', null), true);
  assert.equal(contaNaGradePadrao('Reels', 'reter'), true);
}

function testHerancaECadeiaEFuso() {
  const series = [
    {id: 'fam', tipo_agrupamento: 'familia', pilar_principal_id: 'p-fam', funcao_padrao: 'acao'},
    {id: 'ser', parent_id: 'fam', tipo_agrupamento: 'serie', pilar_principal_id: 'p-ser', funcao_padrao: 'converter'},
    {id: 'qua', parent_id: 'ser', tipo_agrupamento: 'quadro', pilar_principal_id: null, funcao_padrao: null},
    {id: 'qua-sem-pilar', parent_id: 'ser', tipo_agrupamento: 'quadro', sem_pilar: true, funcao_padrao: 'varia'},
  ];
  assert.equal(pilarHerdadoNaCadeia('qua', series), 'p-ser');
  assert.equal(funcaoHerdavelNaCadeia('qua', series), 'converter');
  assert.equal(pilarHerdadoNaCadeia('qua-sem-pilar', series), null);
  assert.equal(funcaoHerdavelNaCadeia('qua-sem-pilar', series), null);
  assert.equal(pilarHerdadoNaCadeia('fam', series), null);
  assert.equal(funcaoHerdavelNaCadeia('fam', series), null);

  // Fuso local: publish_date igual a "hoje" em São Paulo não vira Programado.
  assert.equal(displayStatus({status: 'Edição', publish_date: '2026-12-18'}, '2026-12-18'), 'Edição');
  assert.equal(displayStatus({status: 'Edição', publish_date: '2026-12-19'}, '2026-12-18'), 'Programado');
}

function testFuncao() {
  const serie = {funcao_padrao: 'converter'};
  assert.deepEqual(resolveFuncao({funcao: null, funcao_origem: 'herdada'}, serie), {
    funcao: 'converter',
    origem: 'herdada',
    congelada: false,
  });
  assert.equal(
    resolveFuncao({funcao: 'converter', funcao_origem: 'herdada', classificacao_congelada_em: '2026-10-01'}, {funcao_padrao: 'acao'}).funcao,
    'converter',
  );
  assert.deepEqual(gravarFuncao({serie}), {funcao: null, funcao_origem: 'herdada', efetiva: 'converter'});
  assert.equal(gravarFuncao({funcao: 'acao', serie}).funcao_origem, 'escolhida');
  assert.throws(() => gravarFuncao({funcao_origem: 'escolhida', funcao: null}));
}

function testLivros() {
  assert.deepEqual(livrosDoConteudo({livro_ids: ['a', 'b'], biblioteca_item_id: 'a'}), ['a', 'b']);
  assert.deepEqual(livrosDoConteudo({biblioteca_item_id: 'so-um'}), ['so-um']);
  assert.deepEqual(unirLivros(['b'], 'a'), ['a', 'b']);
  assert.deepEqual(unirLivros([], null), []);
}

function testPostECongelamento() {
  assert.equal(parsePostCode('https://www.instagram.com/reel/ABC123/'), 'ABC123');
  assert.equal(parsePostCode('https://vm.tiktok.com/ZMabc/'), null);
  const patch = patchPrimeiraPublicacao(
    {funcao: null, funcao_origem: 'herdada', pilar_id: null, pilar_origem: 'herdada', classificacao_congelada_em: null, posted_at: null, link: null},
    {funcao_padrao: 'converter'},
    '2026-10-04T18:00:00.000Z',
    ['2026-10-04T15:00:00.000Z'],
    'https://www.instagram.com/reel/ABC123/',
    {funcao: 'converter', pilarId: 'pilar-1'},
  );
  assert.equal(patch.funcao, 'converter');
  assert.equal(patch.pilar_id, 'pilar-1');
  assert.equal(patch.status, 'Publicado');
  assert.equal(patch.classificacao_congelada_em, '2026-10-04T18:00:00.000Z');
  assert.equal(patch.link, 'https://www.instagram.com/reel/ABC123/');

  const deNovo = patchPrimeiraPublicacao(
    {funcao: 'converter', funcao_origem: 'herdada', classificacao_congelada_em: '2026-10-04T18:00:00.000Z', posted_at: '2026-10-04T15:00:00.000Z', link: 'https://www.instagram.com/reel/ABC123/'},
    {funcao_padrao: 'acao'},
    '2026-10-05T18:00:00.000Z',
    ['2026-10-05T15:00:00.000Z'],
    null,
  );
  assert.equal(deNovo.funcao, undefined);
  assert.equal(deNovo.classificacao_congelada_em, undefined);
}

function testSelect() {
  const select = 'id, title, status, livro_ids, content_plataformas(id, status, post_url)';
  assert.equal(
    stripSelectColumn(select, 'status', 'content_plataformas'),
    'id, title, status, livro_ids, content_plataformas(id, post_url)',
  );
  assert.equal(stripSelectColumn(select, 'livro_ids', 'contents'), 'id, title, status, content_plataformas(id, status, post_url)');
  assert.deepEqual(columnAbsence({message: "Could not find the 'livro_ids' column of 'contents' in the schema cache"}), {
    column: 'livro_ids',
    table: 'contents',
  });
  assert.deepEqual(columnAbsence({message: 'column content_plataformas.status does not exist'}), {
    column: 'status',
    table: 'content_plataformas',
  });
}

function testPilarDaBiblioteca() {
  assert.equal(pilarIdDeItemDaBiblioteca([
    {id: 'humor', nome: 'Humor', ativo: true},
    {id: 'off', nome: 'Indicação / Resenha', ativo: false},
    {id: 'ind', nome: 'Indicação/Resenha', ativo: true},
  ]), 'ind');
  assert.equal(pilarIdDeItemDaBiblioteca([{id: 'off', nome: 'indicacao/resenha', ativo: false}]), 'off');
  assert.equal(pilarIdDeItemDaBiblioteca([{id: 'h', nome: 'Humor'}]), null);
}

function testFrequenciaFaixaEFamilia() {
  const vazia = {vezes: null, minimo: null, maximo: null, unidade: null, aPartirDe: null};
  // Família aceita frequência coletiva e permite limpar com remover_frequencia: true.
  const fam = colunasDaFrequencia({minimo: 1, vezes: 2, maximo: 3, unidade: 'semana'}, vazia, 'familia');
  assert.ok(fam && 'colunas' in fam);
  assert.equal(fam.colunas.frequencia_minimo, 1);
  assert.equal(fam.colunas.frequencia_vezes, 2);
  assert.equal(fam.colunas.frequencia_maximo, 3);
  assert.equal(fam.colunas.frequencia_unidade, 'semana');

  const limpa = colunasDaFrequencia({remover_frequencia: true}, {vezes: 2, minimo: 1, maximo: 3, unidade: 'semana', aPartirDe: null}, 'familia');
  assert.ok(limpa && 'colunas' in limpa);
  assert.equal(limpa.colunas.frequencia_vezes, null);
  assert.equal(limpa.colunas.frequencia_minimo, null);
  assert.equal(limpa.colunas.frequencia_maximo, null);
  assert.equal(limpa.colunas.frequencia_unidade, null);

  // Faixa sem vezes exata (vezes = null, minimo/maximo definidos).
  const soFaixa = colunasDaFrequencia({minimo: 1, vezes: null, maximo: 2, unidade: 'mes'}, vazia, 'serie');
  assert.ok(soFaixa && 'colunas' in soFaixa);
  assert.equal(soFaixa.colunas.frequencia_vezes, null);
  assert.equal(soFaixa.colunas.frequencia_minimo, 1);
  assert.equal(soFaixa.colunas.frequencia_maximo, 2);

  // Validações de faixa inconsistente.
  const invalida = colunasDaFrequencia({minimo: 3, maximo: 1, unidade: 'mes'}, vazia, 'serie');
  assert.ok(invalida && 'erro' in invalida);
}

function testContratosFases123() {
  // Conflitos de pausa não cancelam nada, apenas retornam avisos.
  const conflitos = conflitosDePausa(
    's1',
    '2026-12-20',
    '2026-12-31',
    [{id: 'c1', title: 'Ep 1', seriesId: 's1', scheduledDate: '2026-12-24', status: 'Edição'}],
    [],
  );
  assert.equal(conflitos.length, 1);
  assert.equal(conflitos[0].id, 'c1');

  // Árvore de relacionados e versão vigente.
  const arvore = arvoreDeRelacionados('c1', [
    {id: 'c1', title: 'Original', status: 'Publicado', createdAt: '2026-12-01T10:00:00Z'},
    {id: 'c2', title: 'Recorte', origemConteudoId: 'c1', tipoDerivacao: 'recorte', createdAt: '2026-12-02T10:00:00Z'},
    {id: 'c3', title: 'V2', origemConteudoId: 'c1', tipoDerivacao: 'nova-versao', createdAt: '2026-12-03T10:00:00Z'},
  ]);
  assert.equal(arvore.derivados.length, 1);
  assert.equal(arvore.versaoVigente?.id, 'c3');
  assert.equal(arvore.ehVersaoVigente, false);

  // Simulação em lote + assinatura + reversão segura.
  const base = [{id: 'c1', title: 'Roteiro A', energiaNecessaria: 'baixa', updatedAt: '2026-12-19T00:00:00Z'}];
  const sim = simularAtualizacaoEmLote({contents: base, ids: ['c1'], patch: {energiaNecessaria: 'alta'}});
  assert.equal(sim.afetadosCount, 1);
  assert.equal(sim.assinatura, assinaturaRegistros(base));

  const aposEdicaoManual = [{id: 'c1', title: 'Roteiro A', energiaNecessaria: 'média', updatedAt: '2026-12-19T01:00:00Z'}];
  const planoRev = planejarReversaoSegura({
    logEntry: {snapshotAntes: sim.alteracoes},
    registrosAtuais: aposEdicaoManual,
  });
  assert.equal(planoRev.revertidos.length, 0);
  assert.equal(planoRev.ignoradosPorEdicaoPosterior.length, 1);

  // Temas semelhantes.
  const semelhantes = temasSemelhantes('fantasias', [{id: 't1', nome: 'Fantasia'}]);
  assert.equal(semelhantes.length, 1);
  assert.equal(semelhantes[0].motivo, 'plural');
}

testGrade();
testHerancaECadeiaEFuso();
testFuncao();
testLivros();
testPostECongelamento();
testSelect();
testPilarDaBiblioteca();
testFrequenciaFaixaEFamilia();
testContratosFases123();
console.log('editorial mcp ok');
