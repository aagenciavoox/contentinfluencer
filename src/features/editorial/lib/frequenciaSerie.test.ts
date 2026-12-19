import assert from 'node:assert/strict';
import { avaliarFaixaFrequencia, expectativaNoIntervalo, lerFrequencia } from './frequenciaSerie.ts';

const SEMANA = { inicio: '2026-10-12', fim: '2026-10-18' };
const TRES_DIAS = { inicio: '2026-10-11', fim: '2026-10-13' };
const MES = { inicio: '2026-10-01', fim: '2026-10-31' };

function testSemanalNaSemanaCheia() {
  const freq = lerFrequencia({ frequenciaRecomendada: 'Semanal' });
  assert.deepEqual(freq, { vezes: 1, unidade: 'semana', aPartirDe: null });
  assert.equal(expectativaNoIntervalo(freq, SEMANA.inicio, SEMANA.fim), 1);
}

function testDuasPorSemanaNaSemanaCheia() {
  const freq = lerFrequencia({
    frequenciaRecomendada: 'Semanal',
    vezes: 2,
    unidade: 'semana',
  });
  assert.deepEqual(freq, { vezes: 2, unidade: 'semana', aPartirDe: null });
  assert.equal(expectativaNoIntervalo(freq, SEMANA.inicio, SEMANA.fim), 2);
}

function testMensalNumaSemanaDoMes() {
  const freq = lerFrequencia({ frequenciaRecomendada: 'Mensal' });
  assert.equal(expectativaNoIntervalo(freq, SEMANA.inicio, SEMANA.fim), 0);
}

function testMensalNoMesCheio() {
  const freq = lerFrequencia({ frequenciaRecomendada: 'Mensal' });
  assert.deepEqual(freq, { vezes: 1, unidade: 'mes', aPartirDe: null });
  assert.equal(expectativaNoIntervalo(freq, MES.inicio, MES.fim), 1);
}

function testSobDemandaNaoTemNumero() {
  const sobDemanda = lerFrequencia({ frequenciaRecomendada: 'Sob demanda' });
  const vazio = lerFrequencia({ frequenciaRecomendada: '  ' });
  assert.equal(sobDemanda.unidade, 'sob-demanda');
  assert.equal(vazio.unidade, 'sob-demanda');
  assert.equal(expectativaNoIntervalo(sobDemanda, MES.inicio, MES.fim), null);
  assert.equal(expectativaNoIntervalo(vazio, SEMANA.inicio, SEMANA.fim), null);
  assert.equal(expectativaNoIntervalo(lerFrequencia({}), SEMANA.inicio, SEMANA.fim), null);
}

function testAPartirDeDepoisDoPeriodo() {
  const freq = lerFrequencia({
    frequenciaRecomendada: 'Semanal',
    aPartirDe: '2026-10-18',
  });
  assert.equal(expectativaNoIntervalo(freq, SEMANA.inicio, SEMANA.fim), 0);
}

function testQuinzenalEm14Dias() {
  const freq = lerFrequencia({
    frequenciaRecomendada: 'Quinzenal',
    aPartirDe: '2026-10-11',
  });
  assert.deepEqual(freq, { vezes: 1, unidade: 'quinzena', aPartirDe: '2026-10-11' });
  assert.equal(expectativaNoIntervalo(freq, '2026-10-11', '2026-10-24'), 1);
  assert.equal(expectativaNoIntervalo(freq, '2026-10-11', '2026-10-23'), 0);
}

function testSemanaParcialArredondaPorSemana() {
  const uma = lerFrequencia({ frequenciaRecomendada: 'Semanal' });
  const duas = lerFrequencia({ vezes: 2, unidade: 'semana' });
  assert.equal(Math.round(1 * 3 / 7), 0);
  assert.equal(Math.round(2 * 3 / 7), 1);
  assert.equal(expectativaNoIntervalo(uma, TRES_DIAS.inicio, TRES_DIAS.fim), 0);
  assert.equal(expectativaNoIntervalo(duas, TRES_DIAS.inicio, TRES_DIAS.fim), 1);
}

function testAntesDaPartidaNaoConta() {
  const semanal = lerFrequencia({
    frequenciaRecomendada: 'Semanal',
    aPartirDe: '2026-10-11',
  });
  assert.equal(expectativaNoIntervalo(semanal, '2026-10-04', '2026-10-17'), 1);

  const mensal = lerFrequencia({
    frequenciaRecomendada: 'Mensal',
    aPartirDe: '2026-10-01',
  });
  assert.equal(expectativaNoIntervalo(mensal, '2026-09-01', '2026-10-31'), 1);
}

testSemanalNaSemanaCheia();
testDuasPorSemanaNaSemanaCheia();
testMensalNumaSemanaDoMes();
testMensalNoMesCheio();
testSobDemandaNaoTemNumero();
testAPartirDeDepoisDoPeriodo();
testQuinzenalEm14Dias();
testSemanaParcialArredondaPorSemana();
function testBlocosFechadosDoCalendario() {
  const trimestre = lerFrequencia({ vezes: 1, unidade: 'trimestre' });
  assert.deepEqual(trimestre, { vezes: 1, unidade: 'trimestre', aPartirDe: null });
  assert.equal(expectativaNoIntervalo(trimestre, '2026-01-01', '2026-03-31'), 1);
  assert.equal(expectativaNoIntervalo(trimestre, '2026-01-01', '2026-06-30'), 2);
  assert.equal(expectativaNoIntervalo(trimestre, '2026-10-03', '2026-12-30'), 0);
  assert.equal(expectativaNoIntervalo(trimestre, '2026-10-01', '2026-12-31'), 1);

  const bimestre = lerFrequencia({ vezes: 1, unidade: 'bimestral' });
  assert.equal(bimestre.unidade, 'bimestre');
  assert.equal(expectativaNoIntervalo(bimestre, '2026-01-01', '2026-12-31'), 6);

  const semestre = lerFrequencia({ frequenciaRecomendada: 'Semestral' });
  assert.equal(expectativaNoIntervalo(semestre, '2026-01-01', '2026-12-31'), 2);
  assert.equal(expectativaNoIntervalo(semestre, '2026-07-01', '2026-12-31'), 1);
}

testAntesDaPartidaNaoConta();
testBlocosFechadosDoCalendario();

function testFaixaFlexivel() {
  // Só máximo preenchido: nunca dispara abaixo-minimo
  assert.equal(avaliarFaixaFrequencia(0, { maximo: 2 }), 'permitido');
  assert.equal(avaliarFaixaFrequencia(2, { maximo: 2 }), 'permitido');
  assert.equal(avaliarFaixaFrequencia(3, { maximo: 2 }), 'excesso');

  // Só meta (vezes) preenchida: abaixo é aceitavel, na meta é atingido, acima é permitido
  assert.equal(avaliarFaixaFrequencia(0, { meta: 2 }), 'aceitavel');
  assert.equal(avaliarFaixaFrequencia(1, { vezes: 2 }), 'aceitavel');
  assert.equal(avaliarFaixaFrequencia(2, { meta: 2 }), 'atingido');
  assert.equal(avaliarFaixaFrequencia(4, { meta: 2 }), 'permitido');

  // Faixa completa: minimo=1, meta=2, maximo=4
  const faixa = { minimo: 1, meta: 2, maximo: 4 };
  assert.equal(avaliarFaixaFrequencia(0, faixa), 'abaixo-minimo');
  assert.equal(avaliarFaixaFrequencia(1, faixa), 'aceitavel');
  assert.equal(avaliarFaixaFrequencia(2, faixa), 'atingido');
  assert.equal(avaliarFaixaFrequencia(3, faixa), 'permitido');
  assert.equal(avaliarFaixaFrequencia(4, faixa), 'permitido');
  assert.equal(avaliarFaixaFrequencia(5, faixa), 'excesso');

  // Só mínimo
  assert.equal(avaliarFaixaFrequencia(0, { minimo: 1 }), 'abaixo-minimo');
  assert.equal(avaliarFaixaFrequencia(1, { minimo: 1 }), 'atingido');
  assert.equal(avaliarFaixaFrequencia(2, { minimo: 1 }), 'permitido');

  // Sem meta
  assert.equal(avaliarFaixaFrequencia(0, {}), 'sem-meta');
  assert.equal(avaliarFaixaFrequencia(2, null), 'sem-meta');

  // lerFrequencia com mínimo/máximo
  const soMaximo = lerFrequencia({ unidade: 'semana', maximo: 3 });
  assert.deepEqual(soMaximo, { vezes: null, maximo: 3, unidade: 'semana', aPartirDe: null });
  assert.equal(expectativaNoIntervalo(soMaximo, SEMANA.inicio, SEMANA.fim), 0);

  const completa = lerFrequencia({ unidade: 'semana', minimo: 1, meta: 2, maximo: 4 });
  assert.deepEqual(completa, { vezes: 2, minimo: 1, maximo: 4, unidade: 'semana', aPartirDe: null });
  assert.equal(expectativaNoIntervalo(completa, SEMANA.inicio, SEMANA.fim), 2);
}

testFaixaFlexivel();

console.log('frequenciaSerie tests passed');
