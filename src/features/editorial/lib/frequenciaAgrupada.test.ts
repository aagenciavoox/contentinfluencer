import assert from 'node:assert/strict';
import {
  apurarFamiliaColetiva,
  capacidadeMinimaComprometida,
  contarSerieAgrupada,
  diagnosticarConflitosFrequencia,
  familiaTemFrequenciaColetiva,
  textoDaContagemSerie,
} from './frequenciaAgrupada.ts';

const series = [
  {
    id: 'familia',
    name: 'Descomplicando',
    parentId: null,
    frequenciaRecomendada: 'Semanal',
    frequenciaVezes: 3,
    frequenciaUnidade: 'semana',
    frequenciaAPartirDe: null,
  },
  {
    id: 'branbran',
    name: 'Branbran',
    parentId: 'familia',
    frequenciaRecomendada: 'Sob demanda',
    frequenciaVezes: null,
    frequenciaUnidade: null,
    frequenciaAPartirDe: null,
  },
  {
    id: 'comece',
    name: 'Por onde começo?',
    parentId: 'branbran',
    frequenciaRecomendada: 'Sob demanda',
    frequenciaVezes: null,
    frequenciaUnidade: null,
    frequenciaAPartirDe: null,
  },
  {
    id: 'tolkien',
    name: 'Tolkien',
    parentId: 'familia',
    frequenciaRecomendada: 'Semanal',
    frequenciaVezes: 1,
    frequenciaUnidade: 'semana',
    frequenciaAPartirDe: null,
  },
];

const semana = { inicio: '2026-10-26', fim: '2026-11-01' };

const itens = [
  { serieId: 'comece', espacoId: 'c1:original', contentId: 'c1' },
  { serieId: 'comece', espacoId: 'c2:original', contentId: 'c2' },
  { serieId: 'branbran', espacoId: 'c3:original', contentId: 'c3' },
  { serieId: 'tolkien', espacoId: 'c4:original', contentId: 'c4' },
  // Mesmo espaço visto no pai e no filho conta uma vez.
  { serieId: 'comece', espacoId: 'c1:original', contentId: 'c1' },
];

const familia = contarSerieAgrupada({
  serie: series[0],
  series,
  itens,
  ...semana,
});

assert.equal(familia.expectativa, null, 'família não tem meta própria');
assert.equal(familia.diretos, 0);
assert.equal(familia.filhos.length, 2);
const branbran = familia.filhos.find(f => f.serieId === 'branbran');
const tolkien = familia.filhos.find(f => f.serieId === 'tolkien');
// Episódios de quadros ("comece", filho da série Branbran) contribuem para a série principal e para a família, com deduplicação.
assert.equal(branbran?.quantidade, 3);
assert.equal(tolkien?.quantidade, 1);
assert.equal(familia.total, 4);
assert.equal(familia.somaRecortesFilhos, 1); // só Tolkien tem número
assert.equal(familia.recorteIncompativel, false);

const texto = textoDaContagemSerie(familia);
assert.equal(texto, '4 · quando houver pauta');

// Na série Branbran, o quadro aparece na lista de contribuições e soma no total da série (sem duplicar espaços).
const branbranConta = contarSerieAgrupada({
  serie: series[1],
  series,
  itens,
  ...semana,
});
assert.equal(branbranConta.expectativa, null);
assert.equal(branbranConta.diretos, 1);
assert.equal(branbranConta.filhos[0]?.quadro, true);
assert.equal(branbranConta.filhos[0]?.quantidade, 2);
assert.equal(branbranConta.total, 3);

// --- Frequência coletiva na Família (desligada por padrão quando sem faixa)
{
  assert.equal(familiaTemFrequenciaColetiva({ frequenciaVezes: null, frequenciaMinimo: null, frequenciaMaximo: null, frequenciaUnidade: null }), false);
  assert.equal(familiaTemFrequenciaColetiva({ frequenciaMinimo: 2, frequenciaVezes: 3, frequenciaMaximo: 4, frequenciaUnidade: 'semana' }), true);
  assert.equal(familiaTemFrequenciaColetiva({ frequenciaMaximo: 3, frequenciaUnidade: 'semana' }), true);
}

// --- apurarFamiliaColetiva: conta todas as séries filhas (recorrente, alternada, sob-demanda, quadros 1x, pausada confirmada, arquivada histórica)
{
  const famColetiva = {
    id: 'fam',
    name: 'Família Fantasia',
    parentId: null,
    tipoAgrupamento: 'familia' as const,
    frequenciaRecomendada: null,
    frequenciaMinimo: 2,
    frequenciaVezes: 3,
    frequenciaMaximo: 5,
    frequenciaUnidade: 'semana',
    frequenciaAPartirDe: null,
  };
  const arvoreColetiva = [
    famColetiva,
    {
      id: 's-rec', name: 'Recorrente', parentId: 'fam', tipoAgrupamento: 'serie' as const,
      modoParticipacao: 'recorrente' as const, situacao: 'ativa' as const,
      frequenciaRecomendada: null, frequenciaMinimo: 1, frequenciaVezes: 1, frequenciaUnidade: 'semana', frequenciaAPartirDe: null,
    },
    {
      id: 's-alt', name: 'Alternada', parentId: 'fam', tipoAgrupamento: 'serie' as const,
      modoParticipacao: 'alternada' as const, situacao: 'ativa' as const,
      frequenciaRecomendada: null, frequenciaVezes: null, frequenciaUnidade: null, frequenciaAPartirDe: null,
    },
    {
      id: 's-sob', name: 'Sob Demanda', parentId: 'fam', tipoAgrupamento: 'serie' as const,
      modoParticipacao: 'sob-demanda' as const, situacao: 'ativa' as const,
      frequenciaRecomendada: null, frequenciaVezes: null, frequenciaUnidade: null, frequenciaAPartirDe: null,
    },
    {
      id: 'q-alt', name: 'Quadro da Alternada', parentId: 's-alt', tipoAgrupamento: 'quadro' as const,
      frequenciaRecomendada: null, frequenciaVezes: null, frequenciaUnidade: null, frequenciaAPartirDe: null,
    },
    {
      id: 's-pausada', name: 'Pausada', parentId: 'fam', tipoAgrupamento: 'serie' as const,
      modoParticipacao: 'recorrente' as const, situacao: 'pausada' as const,
      frequenciaRecomendada: null, frequenciaVezes: 1, frequenciaUnidade: 'semana', frequenciaAPartirDe: null,
    },
    {
      id: 's-arq', name: 'Arquivada', parentId: 'fam', tipoAgrupamento: 'serie' as const,
      modoParticipacao: 'recorrente' as const, situacao: 'arquivada' as const,
      frequenciaRecomendada: null, frequenciaVezes: null, frequenciaUnidade: null, frequenciaAPartirDe: null,
    },
  ];

  const contents = [
    // Quadro da alternada publicado (contado 1x mesmo se duplicado)
    { id: 'c1', espacoId: 'c1:original', serieId: 'q-alt', data: '2026-10-27', realizada: true },
    { id: 'c1-dup', espacoId: 'c1:original', serieId: 's-alt', data: '2026-10-27', realizada: true },
    // Sob demanda confirmado
    { id: 'c2', serieId: 's-sob', data: '2026-10-28', status: 'agendado' },
    // Pausada com post já confirmado no período ainda conta na família
    { id: 'c3', serieId: 's-pausada', data: '2026-10-29', status: 'agendado' },
    // Arquivada com histórico publicado no período ainda conta
    { id: 'c4', serieId: 's-arq', data: '2026-10-30', realizada: true },
    // Repost ignorado
    { id: 'c5', serieId: 's-rec', data: '2026-10-31', tipo: 'repost' as const, realizada: true },
  ];
  const postIts = [
    { id: 'p1', serieId: 's-alt', data: '2026-10-31' },
  ];

  const apuracao = apurarFamiliaColetiva(famColetiva, arvoreColetiva, contents, postIts, semana);
  assert.equal(apuracao.coletivaAtiva, true);
  assert.equal(apuracao.publicados, 2); // c1 + c4
  assert.equal(apuracao.confirmados, 2); // c2 + c3
  assert.equal(apuracao.planejados, 1); // p1
  assert.equal(apuracao.totalConfirmadosEPublicados, 4);
  assert.equal(apuracao.totalComPlanejados, 5);
  assert.equal(apuracao.restantesParaMeta, 0);
  assert.equal(apuracao.statusFaixa, 'permitido'); // 4 > meta(3), <= max(5)
  // Pendência individual da série Recorrente (min=1, realizado=0) aparece MESMO com a meta coletiva atingida!
  assert.equal(apuracao.pendenciasIndividuais.length, 1);
  assert.equal(apuracao.pendenciasIndividuais[0].serieId, 's-rec');
  assert.equal(apuracao.pendenciasIndividuais[0].faltamParaMinimo, 1);
}

// --- capacidadeMinimaComprometida: anti-dupla-contagem (família + séries + temporada)
{
  const arvoreCap = [
    {
      id: 'fam1', name: 'Fam 1', parentId: null, tipoAgrupamento: 'familia' as const,
      frequenciaMinimo: 3, frequenciaUnidade: 'semana',
    },
    {
      id: 's1', name: 'S1', parentId: 'fam1', tipoAgrupamento: 'serie' as const,
      modoParticipacao: 'recorrente' as const, situacao: 'ativa' as const,
      frequenciaMinimo: 1, frequenciaUnidade: 'semana',
    },
    {
      id: 's2', name: 'S2', parentId: 'fam1', tipoAgrupamento: 'serie' as const,
      modoParticipacao: 'recorrente' as const, situacao: 'ativa' as const,
      frequenciaMinimo: 1, frequenciaUnidade: 'semana',
    },
    {
      id: 's-avulsa', name: 'Avulsa', parentId: null, tipoAgrupamento: 'serie' as const,
      modoParticipacao: 'recorrente' as const, situacao: 'ativa' as const,
      frequenciaMinimo: 1, frequenciaUnidade: 'semana',
    },
  ];
  // Sem temporada: fam1 = max(3, 1+1) = 3; avulsa = 1 => total = 4 (NÃO soma 3+1+1+1 = 6!)
  const cap1 = capacidadeMinimaComprometida(arvoreCap);
  assert.equal(cap1.totalMinimoSemanal, 4);
  assert.equal(cap1.familias[0].minimoComprometidoSemanal, 3);

  // Com temporada ativa de ritmo próprio (min=3) em s1: s1 passa a 3, soma filhos = 3+1 = 4, fam1 = max(3, 4) = 4, total = 5 (nunca soma temporada + série + família!)
  const cap2 = capacidadeMinimaComprometida(arvoreCap, undefined, [
    { id: 't1', serieId: 's1', status: 'ativa', ritmoProprio: true, frequenciaMinimo: 3, frequenciaUnidade: 'semana' },
  ]);
  assert.equal(cap2.familias[0].somaMinimosFilhosSemanal, 4);
  assert.equal(cap2.familias[0].minimoComprometidoSemanal, 4);
  assert.equal(cap2.totalMinimoSemanal, 5);
}

// --- diagnosticarConflitosFrequencia: todos os 8 tipos de conflito
{
  const cenario = [
    // Família 1: min=4, max=2 (proposital para testar soma mínimos > max e min > capacidade)
    { id: 'f1', name: 'F1', parentId: null, tipoAgrupamento: 'familia' as const, frequenciaMinimo: 4, frequenciaMaximo: 2, frequenciaUnidade: 'semana' },
    { id: 's1a', name: 'S1A', parentId: 'f1', tipoAgrupamento: 'serie' as const, modoParticipacao: 'recorrente' as const, situacao: 'ativa' as const, frequenciaMinimo: 2, frequenciaUnidade: 'semana' },
    { id: 's1b', name: 'S1B', parentId: 'f1', tipoAgrupamento: 'serie' as const, modoParticipacao: 'recorrente' as const, situacao: 'ativa' as const, frequenciaMinimo: 1, frequenciaUnidade: 'quinzena' },
    // Família 2: frequência coletiva mas todas as séries pausadas (0 disponíveis + pausa inviabiliza)
    { id: 'f2', name: 'F2', parentId: null, tipoAgrupamento: 'familia' as const, frequenciaMinimo: 1, frequenciaUnidade: 'semana' },
    { id: 's2p', name: 'S2P', parentId: 'f2', tipoAgrupamento: 'serie' as const, modoParticipacao: 'recorrente' as const, situacao: 'pausada' as const },
    // Família 3: sem frequência coletiva, mas tem série alternada
    { id: 'f3', name: 'F3', parentId: null, tipoAgrupamento: 'familia' as const },
    { id: 's3a', name: 'S3A', parentId: 'f3', tipoAgrupamento: 'serie' as const, modoParticipacao: 'alternada' as const, situacao: 'ativa' as const },
    // Série alternada sem família
    { id: 's-solta', name: 'Solta', parentId: null, tipoAgrupamento: 'serie' as const, modoParticipacao: 'alternada' as const, situacao: 'ativa' as const },
  ];

  const conflitos = diagnosticarConflitosFrequencia(cenario, 3);
  const tipos = new Set(conflitos.map(c => c.tipo));
  assert.ok(tipos.has('soma-minimos-maior-que-maximo-familia'), '1. soma mínimos > máximo família');
  assert.ok(tipos.has('minimo-coletivo-maior-que-capacidade'), '2. mínimo coletivo > capacidade');
  assert.ok(tipos.has('total-minimos-maior-que-capacidade'), '3. total mínimos > capacidade');
  assert.ok(tipos.has('familia-sem-series-disponiveis'), '4. família sem séries disponíveis');
  assert.ok(tipos.has('alternada-sem-familia'), '5. alternada sem família');
  assert.ok(tipos.has('alternada-em-familia-sem-frequencia-coletiva'), '6. alternada em família sem frequência coletiva');
  assert.ok(tipos.has('periodos-incompativeis'), '7. períodos incompatíveis (quinzena em semana)');
  assert.ok(tipos.has('pausa-inviabiliza-meta-familia'), '8. pausa inviabiliza meta da família');
}

console.log('ok - frequenciaAgrupada');
