import assert from 'node:assert/strict';
import {
  STATUS_BY_TYPE,
  STATUS_FASES,
  datasAoMudarStatus,
  faseDaUrl,
  faseDoStatus,
  faseParaUrl,
  formatarProgressoUnidade,
  rotuloContinuar,
  rotuloDaFase,
  rotuloTodasFases,
  statusesDaFase,
} from './libraryStatus.ts';

// Todo status que algum tipo aceita cai numa fase.
for (const statuses of Object.values(STATUS_BY_TYPE)) {
  for (const status of statuses) assert.notEqual(faseDoStatus(status), null, status);
}

// "Consumindo" gravado num livro entra em "Lendo" (em andamento).
assert.equal(faseDoStatus('Consumindo'), 'andamento');
assert.ok(statusesDaFase('andamento').includes('Lendo'));
assert.ok(statusesDaFase('andamento').includes('Consumindo'));
assert.ok(statusesDaFase('concluido').includes('Lido'));

// Os links da Análise (?status=andamento e ?status=concluidos) continuam valendo.
assert.equal(faseDaUrl('andamento'), 'andamento');
assert.equal(faseDaUrl('concluidos'), 'concluido');
assert.equal(faseDaUrl('Lendo'), null);
assert.equal(faseDaUrl(null), null);
for (const fase of STATUS_FASES) assert.equal(faseDaUrl(faseParaUrl(fase)), fase);

assert.equal(rotuloDaFase('andamento', 'Todos'), 'Em andamento');
assert.equal(rotuloDaFase('quero', 'Todos'), 'Próximas');
assert.equal(rotuloDaFase('concluido', 'Todos'), 'Concluídas');
assert.equal(rotuloDaFase('abandonado', 'Todos'), 'Abandonadas');
assert.equal(rotuloDaFase('concluido', 'livro'), 'Lidos');
assert.equal(rotuloDaFase('andamento', 'filme'), 'Assistindo');
assert.equal(rotuloDaFase('concluido', 'série'), 'Assistidas');
assert.equal(rotuloDaFase('abandonado', 'série'), 'Abandonadas');
assert.equal(rotuloDaFase('quero', 'outro'), 'Próximos');
assert.equal(rotuloDaFase('abandonado', 'anime'), 'Abandonados');

assert.equal(rotuloTodasFases('Todos'), 'Todas');
assert.equal(rotuloTodasFases('série'), 'Todas');
assert.equal(rotuloTodasFases('livro'), 'Todos');
assert.equal(rotuloTodasFases('filme'), 'Todos');

assert.equal(rotuloContinuar('livro'), 'Continue lendo');
assert.equal(rotuloContinuar('manga'), 'Continue lendo');
assert.equal(rotuloContinuar('quadrinho'), 'Continue lendo');
assert.equal(rotuloContinuar('filme'), 'Continue assistindo');
assert.equal(rotuloContinuar('série'), 'Continue assistindo');
assert.equal(rotuloContinuar('anime'), 'Continue assistindo');
assert.equal(rotuloContinuar('outro'), 'Em andamento');

assert.equal(formatarProgressoUnidade(45, 100, 'percentual'), '45%');
assert.equal(formatarProgressoUnidade(120, 300, 'paginas'), '120 / 300 págs.');
assert.equal(formatarProgressoUnidade(12, 50, 'capitulos'), '12 / 50 caps.');
assert.equal(formatarProgressoUnidade(6, 10, 'episodios'), '6 / 10 eps.');
assert.equal(formatarProgressoUnidade(45, 120, 'minutos'), '45 / 120 min');
assert.equal(formatarProgressoUnidade(80, null, 'paginas'), 'Pág. 80');
assert.equal(formatarProgressoUnidade(12, null, 'capitulos'), 'Cap. 12');
assert.equal(formatarProgressoUnidade(4, null, 'episodios'), 'Ep. 4');
assert.equal(formatarProgressoUnidade(30, null, 'minutos'), '30 min');

const hoje = new Date(2026, 10, 2, 15, 30);
// Começar preenche só o início; terminar preenche só o fim.
assert.deepEqual(datasAoMudarStatus('Lendo', { dataInicio: null, dataFim: null }, hoje), { dataInicio: '2026-11-02', dataFim: null });
assert.deepEqual(datasAoMudarStatus('Lido', { dataInicio: null, dataFim: null }, hoje), { dataInicio: null, dataFim: '2026-11-02' });
// Datas já escritas ficam.
assert.deepEqual(
  datasAoMudarStatus('Lido', { dataInicio: '2026-10-01', dataFim: '2026-10-20' }, hoje),
  { dataInicio: '2026-10-01', dataFim: '2026-10-20' },
);
assert.deepEqual(datasAoMudarStatus('Quero ler', { dataInicio: null, dataFim: null }, hoje), { dataInicio: null, dataFim: null });

console.log('libraryStatus.test.ts passed');
