import assert from 'node:assert/strict';
import test from 'node:test';
import type { Serie } from '../../../lib/databaseTypes.ts';
import { TEXTO_SEM_ANCORA } from './apuracaoSerie.ts';
import { filtrarSeriesVinculadas, grupoDaFrequencia, seriesVinculadas } from './seriesDaContaResumo.ts';

function serie(id: string, name: string, extra: Partial<Serie> = {}): Serie {
  return { id, name, ativa: true, plataformas: [{ platformId: 'ig' }], frequenciaRecomendada: null, ...extra } as Serie;
}

test('a lista mantém apenas os vínculos da conta e distingue quadros, metas e inativas', () => {
  const itens = seriesVinculadas([
    serie('q', 'Quadro', { tipoAgrupamento: 'quadro', frequenciaVezes: 1, frequenciaUnidade: 'semana' }),
    serie('m', 'Série com meta', { frequenciaVezes: 1, frequenciaUnidade: 'semana' }),
    serie('s', 'Série sem meta'),
    serie('i', 'Arquivada', { ativa: false, frequenciaVezes: 1, frequenciaUnidade: 'semana' }),
    serie('f', 'Outra conta', { plataformas: [] }),
  ], 'ig', 2);
  assert.deepEqual(itens.map(item => item.serie.id), ['q', 'm', 's', 'i']);
  assert.deepEqual(filtrarSeriesVinculadas(itens, '', 'com-meta').map(item => item.serie.id), ['m', 'i']);
  assert.deepEqual(filtrarSeriesVinculadas(itens, '', 'sob-demanda').map(item => item.serie.id), ['q']);
  assert.deepEqual(filtrarSeriesVinculadas(itens, '', 'sem-meta').map(item => item.serie.id), ['s']);
  assert.deepEqual(filtrarSeriesVinculadas(itens, 'serie', 'todos').map(item => item.serie.id), ['m', 's']);
  assert.equal(itens.find(item => item.serie.id === 'i')?.serie.ativa, false);
});

test('frequência pendente, não definida e sob demanda não viram meta ativa', () => {
  assert.equal(grupoDaFrequencia('Frequência incompleta'), 'sem-meta');
  assert.equal(grupoDaFrequencia(TEXTO_SEM_ANCORA), 'sem-meta');
  assert.equal(grupoDaFrequencia('Sob demanda'), 'sob-demanda');
  assert.equal(grupoDaFrequencia('1 por semana'), 'com-meta');
});
