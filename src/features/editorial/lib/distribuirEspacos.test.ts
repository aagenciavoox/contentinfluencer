import assert from 'node:assert/strict';
import {
  distribuirEspacos,
  distribuirEspacosPorFuncao,
  percentuaisFechamEm100,
  semanasDaContagem,
  totalDaContagem,
} from './distribuirEspacos.ts';

const EXEMPLO = [35, 30, 20, 15];

function testQuatorzeEspacos() {
  assert.deepEqual(distribuirEspacos(14, EXEMPLO), [5, 4, 3, 2]);
}

function testGradePequena() {
  assert.equal(semanasDaContagem(3), 4);
  assert.equal(totalDaContagem(3), 12);
  assert.deepEqual(distribuirEspacos(totalDaContagem(3), EXEMPLO), [4, 4, 2, 2]);
  assert.equal(semanasDaContagem(7), 4);
  assert.equal(totalDaContagem(7), 28);
  assert.equal(semanasDaContagem(8), 1);
  assert.equal(totalDaContagem(8), 8);
  assert.equal(totalDaContagem(0), 0);
}

function testSomaIgualAoTotal() {
  const amostras = [
    EXEMPLO,
    [20, 20, 20, 20, 10, 10],
    [100],
    [0, 0, 100],
    [1, 1, 1],
    [0, 0, 0],
  ];
  for (const total of [0, 1, 2, 3, 7, 8, 12, 14, 15, 37]) {
    for (const percentuais of amostras) {
      const resultado = distribuirEspacos(total, percentuais);
      assert.equal(resultado.length, percentuais.length);
      const soma = resultado.reduce((acc, valor) => acc + valor, 0);
      assert.equal(soma, total, `${total} :: ${percentuais.join('/')}`);
    }
  }
  assert.equal(distribuirEspacos(-4, [50, 50]).reduce((acc, valor) => acc + valor, 0), 0);
  assert.deepEqual(distribuirEspacos(5, []), []);
  assert.equal(percentuaisFechamEm100(EXEMPLO), true);
  assert.equal(percentuaisFechamEm100([20, 20, 20, 20, 10, 10]), true);
  assert.equal(percentuaisFechamEm100([30, 30, 30]), false);
  assert.equal(percentuaisFechamEm100([]), false);
}

function testDesempateHistoricoJusto() {
  // 4 funções com 25% cada, total 5 -> bases [1,1,1,1] e 1 resto empatado.
  // Sem histórico, cai no índice 0.
  assert.deepEqual(distribuirEspacos(5, [25, 25, 25, 25]), [2, 1, 1, 1]);
  // Com histórico onde o índice 2 foi menos publicado, o desempate favorece o índice 2.
  assert.deepEqual(distribuirEspacos(5, [25, 25, 25, 25], [10, 8, 2, 9]), [1, 1, 2, 1]);
  // Com déficit negativo (-3 é menor que -1), quem está mais em déficit ganha.
  assert.deepEqual(distribuirEspacos(5, [25, 25, 25, 25], [0, -1, 0, -3]), [1, 1, 1, 2]);

  // Versão tipada por FuncaoEditorial
  const porFuncao = distribuirEspacosPorFuncao(
    5,
    { atrair: 25, converter: 25, aprofundar: 25, comunidade: 25 },
    { atrair: 6, converter: 4, aprofundar: 1, comunidade: 5 },
  );
  assert.deepEqual(porFuncao, {
    atrair: 1,
    converter: 1,
    aprofundar: 2,
    comunidade: 1,
  });
}

testQuatorzeEspacos();
testGradePequena();
testSomaIgualAoTotal();
testDesempateHistoricoJusto();

console.log('distribuirEspacos tests passed');
