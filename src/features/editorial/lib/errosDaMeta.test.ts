import assert from 'node:assert/strict';
import { errosDaFaixaFrequencia, errosDaMeta, ID_META } from './errosDaMeta.ts';

const base = { vezes: '1', unidade: 'semana', inicio: '', tipo: 'serie' as const, comEscopos: false };

assert.deepEqual(errosDaMeta(base), []);
assert.deepEqual(errosDaMeta({ ...base, vezes: '', unidade: 'quinzena' }), []);

const muito = errosDaMeta({ ...base, vezes: '99' });
assert.equal(muito[0]?.id, ID_META.quantidade);
const zero = errosDaMeta({ ...base, vezes: '0' });
assert.equal(zero[0]?.id, ID_META.quantidade);

// Meta a cada 14 dias sem início grava: o ciclo usa a segunda da semana da ativação.
const quinzena = errosDaMeta({ ...base, unidade: 'quinzena' });
assert.deepEqual(quinzena, []);

const trimestre = errosDaMeta({ ...base, unidade: 'trimestre' });
assert.deepEqual(trimestre, []);

const juntos = errosDaMeta({
  vezes: '1',
  unidade: 'quinzena',
  inicio: '',
  tipo: 'serie',
  comEscopos: true,
  janelaGeral: { inicio: '2026-12-01', termino: '2026-11-01' },
  linhas: [{
    id: 'l1',
    escopo: 'conta',
    platformId: null,
    formato: null,
    inicio: '2026-12-01',
    termino: '2026-10-01',
    metaVezes: '1',
    metaUnidade: 'quinzena',
    metaAPartirDe: '',
    rotulo: 'Instagram',
  }],
});
assert.deepEqual(juntos.map(erro => erro.id), [
  'geral-termino',
  'escopo-l1-conta',
  'escopo-l1-termino',
]);

console.log('errosDaMeta: ok');

// --- Regra de Ouro: 2 por semana numa série barra no campo da quantidade; numa conta, no campo da linha.
{
  assert.equal(errosDaMeta({ ...base, vezes: '2' })[0]?.id, ID_META.quantidade);
  assert.match(errosDaMeta({ ...base, vezes: '2' })[0]?.mensagem ?? '', /Regra de Ouro/);
  assert.deepEqual(errosDaMeta({ ...base, vezes: '4', unidade: 'mes' }), []);
  const naConta = errosDaMeta({
    ...base,
    comEscopos: true,
    linhas: [{
      id: 'l2', escopo: 'conta', platformId: 'ig', formato: null, inicio: '', termino: '',
      metaVezes: '3', metaUnidade: 'semana', metaAPartirDe: '', rotulo: 'Instagram',
    }],
  });
  assert.deepEqual(naConta.map(erro => erro.id), ['escopo-l2-meta-vezes']);
  assert.match(naConta[0].mensagem, /^Em Instagram: Regra de Ouro/);
  console.log('errosDaMeta (regra de ouro): ok');
}

// --- Faixa flexível { minimo?, meta?, maximo? }
{
  // Só um dos campos preenchido é válido
  assert.deepEqual(errosDaFaixaFrequencia({ minimo: '1', exigirAoMenosUm: true }), []);
  assert.deepEqual(errosDaFaixaFrequencia({ meta: '2', exigirAoMenosUm: true }), []);
  assert.deepEqual(errosDaFaixaFrequencia({ maximo: '3', exigirAoMenosUm: true }), []);
  assert.deepEqual(errosDaFaixaFrequencia({ minimo: '1', meta: '2', maximo: '4', exigirAoMenosUm: true }), []);

  // Nenhum preenchido quando exigirAoMenosUm = true
  const vazio = errosDaFaixaFrequencia({ minimo: '', meta: '', maximo: '', exigirAoMenosUm: true });
  assert.equal(vazio.length, 1);
  assert.equal(vazio[0].id, ID_META.quantidade);

  // minimo > meta
  const minMaiorMeta = errosDaFaixaFrequencia({ minimo: '3', meta: '2' });
  assert.equal(minMaiorMeta[0]?.id, ID_META.minimo);

  // meta > maximo
  const metaMaiorMax = errosDaFaixaFrequencia({ meta: '4', maximo: '2' });
  assert.equal(metaMaiorMax[0]?.id, ID_META.maximo);

  // minimo > maximo (sem meta)
  const minMaiorMax = errosDaFaixaFrequencia({ minimo: '5', maximo: '3' });
  assert.equal(minMaiorMax[0]?.id, ID_META.maximo);

  // Família coletiva aceita soma maior que Regra de Ouro individual
  assert.deepEqual(errosDaMeta({
    minimo: '2',
    vezes: '3',
    maximo: '5',
    unidade: 'semana',
    inicio: '',
    tipo: 'familia',
    comEscopos: false,
  }), []);

  // Só máximo na série funciona sem erro
  assert.deepEqual(errosDaMeta({
    vezes: '',
    maximo: '2',
    unidade: 'semana',
    inicio: '',
    tipo: 'serie',
    comEscopos: false,
  }), []);
  console.log('errosDaMeta (faixa flexível): ok');
}
