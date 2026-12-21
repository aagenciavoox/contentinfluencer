import assert from 'node:assert/strict';
import {
  avaliarRegrasDiarias,
  diaNaSemanaAtivaQuinzena,
  projetarVagasCompromissos,
  type CompromissoEditorial,
  type ItemNaGradeParaCompromisso,
  type RegrasDiasSemana,
} from './compromissosFixos.ts';

// 1. Uma série fixa às terças gera 1 única vaga quando ainda não existe conteúdo
const serieTerca: CompromissoEditorial = {
  id: 'comp-terca',
  nome: 'Série de Terça',
  serieId: 'ser-terca',
  diasSemana: [2], // terça-feira
  frequenciaVezes: 1,
  frequenciaUnidade: 'semana',
  obrigatoriedade: 'obrigatorio',
};

const vagasSemConteudo = projetarVagasCompromissos({
  compromissos: [serieTerca],
  itensNaGrade: [],
  inicio: '2026-12-21', // segunda
  fim: '2026-12-27',    // domingo
});
assert.equal(vagasSemConteudo.length, 1);
assert.equal(vagasSemConteudo[0].data, '2026-12-22'); // terça
assert.equal(vagasSemConteudo[0].virtual, true);

// 2. Evita soma indevida: 1 episódio na terça satisfaz simultaneamente a série fixa das terças E a regra diária da terça!
const itemTerca: ItemNaGradeParaCompromisso = {
  id: 'ep-1',
  contentId: 'ep-1',
  data: '2026-12-22',
  serieId: 'ser-terca',
  destinos: [{ platformId: 'ig', formato: 'reels' }],
};
const vagasComConteudo = projetarVagasCompromissos({
  compromissos: [serieTerca],
  itensNaGrade: [itemTerca],
  inicio: '2026-12-21',
  fim: '2026-12-27',
});
assert.equal(vagasComConteudo.length, 0);

const regrasSemana: RegrasDiasSemana = {
  1: { tipo: 'obrigatorio', minimo: 1, desejado: 1, maximo: 2 },
  2: { tipo: 'obrigatorio', minimo: 1, desejado: 1, maximo: 2 },
  3: { tipo: 'obrigatorio', minimo: 1, desejado: 1, maximo: 2 },
  4: { tipo: 'obrigatorio', minimo: 1, desejado: 1, maximo: 2 },
  5: { tipo: 'obrigatorio', minimo: 1, desejado: 1, maximo: 2 },
  6: { tipo: 'opcional', minimo: 0, desejado: 1, maximo: 2 },
  0: { tipo: 'opcional', minimo: 0, desejado: 1, maximo: 2 },
};
const aval = avaliarRegrasDiarias({
  inicio: '2026-12-21',
  fim: '2026-12-27',
  regras: regrasSemana,
  itensNaGrade: [itemTerca],
});
const terca = aval.find(d => d.data === '2026-12-22')!;
const sabado = aval.find(d => d.data === '2026-12-26')!;
assert.equal(terca.atendido, true, '1 episódio satisfaz a terça obrigatória');
assert.equal(terca.totalNoDia, 1);
assert.equal(sabado.atendido, true, 'sábado opcional sem conteúdo não gera pendência');

// 3. Série quinzenal mantém alternância correta na virada do mês (dez -> jan)
assert.equal(diaNaSemanaAtivaQuinzena('2026-12-23', '2026-12-21'), true);  // semana 0 (dez)
assert.equal(diaNaSemanaAtivaQuinzena('2026-12-30', '2026-12-21'), false); // semana 1 (virada)
assert.equal(diaNaSemanaAtivaQuinzena('2027-01-06', '2026-12-21'), true);  // semana 2 (jan)

// 4. YouTube longo não é confundido com YouTube Shorts
const compYtLongo: CompromissoEditorial = {
  id: 'comp-yt-longo',
  nome: 'YouTube Longo Quinzenal',
  platformId: 'yt',
  formato: 'video-longo',
  frequenciaVezes: 1,
  frequenciaUnidade: 'quinzena',
  dataReferencia: '2026-12-21',
};
const shortItem: ItemNaGradeParaCompromisso = {
  id: 'ep-short',
  contentId: 'ep-short',
  data: '2026-12-23',
  destinos: [{ platformId: 'yt', formato: 'short' }],
};
const vagasComShort = projetarVagasCompromissos({
  compromissos: [compYtLongo],
  itensNaGrade: [shortItem],
  inicio: '2026-12-21',
  fim: '2026-12-27',
});
assert.equal(vagasComShort.length, 1, 'Short no YouTube não satisfaz meta de YouTube longo');

const longoItem: ItemNaGradeParaCompromisso = {
  id: 'ep-longo',
  contentId: 'ep-longo',
  data: '2026-12-24',
  destinos: [{ platformId: 'yt', formato: 'video-longo' }],
};
const vagasComLongo = projetarVagasCompromissos({
  compromissos: [compYtLongo],
  itensNaGrade: [longoItem],
  inicio: '2026-12-21',
  fim: '2026-12-27',
});
assert.equal(vagasComLongo.length, 0, 'Vídeo longo satisfaz meta de YouTube longo');

console.log('compromissosFixos tests passed');
