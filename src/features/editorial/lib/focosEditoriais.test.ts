import assert from 'node:assert/strict';
import {
  detectarConflitosFocos,
  focosVigentesNaJanela,
  type FocoEditorial,
} from './focosEditoriais.ts';

const series = [
  { id: 'ser-main', name: 'Fantasia', parentId: null, tipoAgrupamento: 'serie', frequenciaVezes: 1, frequenciaUnidade: 'semana' },
  { id: 'q-temp', name: 'Especial Cosmere', parentId: 'ser-main', tipoAgrupamento: 'quadro', frequenciaVezes: null, frequenciaUnidade: null },
];

const focoQuadro: FocoEditorial = {
  id: 'f1',
  nome: 'Maratona Cosmere',
  alvoTipo: 'quadro',
  alvoId: 'q-temp',
  inicio: '2026-12-01',
  fim: '2026-12-14',
  status: 'ativo',
  frequenciaDesejada: 2,
  frequenciaMinimo: 2,
  frequenciaUnidade: 'semana',
  ocupaVagaSeriePai: true,
  acaoExcedente: 'sinalizar',
  prioridade: 'alta',
};

// 1. Ativo durante vigência e retorna ao habitual automaticamente após o término
assert.equal(focosVigentesNaJanela([focoQuadro], { inicio: '2026-12-07', fim: '2026-12-13' }).length, 1);
assert.equal(focosVigentesNaJanela([focoQuadro], { inicio: '2026-12-15', fim: '2026-12-21' }).length, 0);

// 2. Quando foco do quadro (2/sem) excede a série pai (1/sem), sinaliza conflito com opções explícitas
const conflitos = detectarConflitosFocos({
  focos: [focoQuadro],
  janela: { inicio: '2026-12-07', fim: '2026-12-13' },
  series,
  capacidadeSemanal: 5,
});
const excedente = conflitos.find(c => c.codigo === 'foco-excede-serie-pai');
assert.ok(excedente, 'sinaliza conflito quando foco do quadro excede série pai');
assert.deepEqual(excedente.opcoesResolucao, [
  'usar_vagas_existentes',
  'expandir_serie_temporariamente',
  'ajustar_foco',
]);

// 3. Foco encerrado ou pausado não gera conflito nem influencia grade
const pausado: FocoEditorial = { ...focoQuadro, status: 'pausado' };
assert.equal(focosVigentesNaJanela([pausado], { inicio: '2026-12-07', fim: '2026-12-13' }).length, 0);
assert.equal(
  detectarConflitosFocos({ focos: [pausado], janela: { inicio: '2026-12-07', fim: '2026-12-13' }, series }).length,
  0,
);

console.log('focosEditoriais tests passed');
