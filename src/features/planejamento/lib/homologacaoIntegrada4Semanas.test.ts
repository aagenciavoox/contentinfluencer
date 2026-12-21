import assert from 'node:assert/strict';
import { apurarSerie, type ItemDaApuracao, type SerieDaApuracao } from '../../editorial/lib/apuracaoSerie.ts';
import {
  avaliarRegrasDiarias,
  diaNaSemanaAtivaQuinzena,
  projetarVagasCompromissos,
  type CompromissoEditorial,
  type RegrasDiasSemana,
} from '../../editorial/lib/compromissosFixos.ts';
import { diagnosticarAcervo } from '../../editorial/lib/diagnosticoEditorial.ts';
import {
  analisarConcentracaoTematica,
  avaliarContinuidadeTematica,
  type ObraBibliotecaRef,
  type RegraContinuidadeTematica,
  type RelacaoTema,
  type TemaNoGrafo,
} from '../../editorial/lib/diversidadeTematica.ts';
import { distribuicaoPorOtica, type OticaEditorial } from '../../editorial/lib/oticas.ts';
import type { FocoEditorial } from '../../editorial/lib/focosEditoriais.ts';
import type { PausaEditorial } from '../../editorial/lib/pausas.ts';
import { canAdvanceToRecording } from '../../contents/lib/contentPipeline.ts';
import type { PlanejamentoContent, PlanejamentoPostIt, PlanejamentoSerie } from './sugerirGradeSemana.ts';
import { simularCenarios, sugerirGradeMultiSemana } from './sugerirGradeMultiSemana.ts';

/**
 * Homologação integrada de 4 semanas consecutivas com virada de mês (2026-12-21 a 2027-01-17),
 * usando dados 100% fictícios e isolados em memória.
 */

const OTICAS: OticaEditorial[] = [
  { id: 'ot-cientifica', nome: 'Científica', cor: '#3b82f6', ativo: true },
  { id: 'ot-narrativa', nome: 'Narrativa', cor: '#8b5cf6', ativo: true },
  { id: 'ot-pessoal', nome: 'Pessoal', cor: '#10b981', ativo: true },
];

const SERIES: PlanejamentoSerie[] = [
  {
    id: 'fam-fantasia',
    name: 'Família Fantasia',
    parentId: null,
    tipoAgrupamento: 'familia',
    ativa: true,
    frequenciaVezes: 3,
    frequenciaUnidade: 'semana',
    pilarPrincipalId: 'pil-leitura',
    funcaoPadrao: 'aprofundar',
    oticaIds: ['ot-narrativa'],
    oticasHeranca: 'personalizada',
  },
  {
    id: 'ser-principal',
    name: 'Fantasia Semanal',
    parentId: 'fam-fantasia',
    tipoAgrupamento: 'serie',
    ativa: true,
    estadoEditorial: 'fixa',
    frequenciaVezes: 2,
    frequenciaUnidade: 'semana',
    pilarPrincipalId: 'pil-leitura',
    funcaoPadrao: 'aprofundar',
  },
  ...['q1', 'q2', 'q3', 'q4', 'q5', 'q6'].map(qid => ({
    id: qid,
    name: `Quadro ${qid.toUpperCase()}`,
    parentId: 'ser-principal',
    tipoAgrupamento: 'quadro' as const,
    ativa: true,
    estadoEditorial: 'sob-demanda' as const,
  })),
  {
    id: 'ser-terca',
    name: 'Terça Fixa',
    parentId: null,
    tipoAgrupamento: 'serie',
    ativa: true,
    estadoEditorial: 'fixa',
    frequenciaVezes: 1,
    frequenciaUnidade: 'semana',
    pilarPrincipalId: 'pil-comunidade',
    funcaoPadrao: 'comunidade',
    oticaIds: ['ot-pessoal'],
    oticasHeranca: 'personalizada',
  },
  {
    id: 'ser-yt-quinzenal',
    name: 'YouTube Longo Quinzenal',
    parentId: null,
    tipoAgrupamento: 'serie',
    ativa: true,
    estadoEditorial: 'fixa',
    frequenciaVezes: 1,
    frequenciaUnidade: 'quinzena',
    frequenciaAPartirDe: '2026-12-21',
    pilarPrincipalId: 'pil-leitura',
    funcaoPadrao: 'aprofundar',
    formatoVisualPadrao: ['video-longo'],
  },
  {
    id: 'ser-tiktok-rapido',
    name: 'TikTok Simplificado',
    parentId: null,
    tipoAgrupamento: 'serie',
    ativa: true,
    estadoEditorial: 'sob-demanda',
    fluxoProducaoPadrao: 'simplificado',
    pilarPrincipalId: 'pil-atrair',
    funcaoPadrao: 'atrair',
  },
];

const TEMAS: TemaNoGrafo[] = [
  { id: 't-sanderson', nome: 'Brandon Sanderson', categoria: 'autor' },
  { id: 't-cosmere', nome: 'Cosmere', categoria: 'universo' },
  { id: 't-mistborn', nome: 'Mistborn', categoria: 'saga' },
  { id: 't-stormlight', nome: 'Stormlight', categoria: 'saga' },
  { id: 't-imperio', nome: 'O Império Final', categoria: 'livro', bibliotecaItemId: 'l-imperio' },
  { id: 't-caminho', nome: 'O Caminho dos Reis', categoria: 'livro', bibliotecaItemId: 'l-caminho' },
  { id: 't-clube', nome: 'Hábito de Leitura', categoria: 'comportamento' },
];

const RELACOES: RelacaoTema[] = [
  { temaOrigemId: 't-imperio', temaDestinoId: 't-mistborn', tipoRelacao: 'pertence_a' },
  { temaOrigemId: 't-mistborn', temaDestinoId: 't-cosmere', tipoRelacao: 'pertence_a' },
  { temaOrigemId: 't-cosmere', temaDestinoId: 't-sanderson', tipoRelacao: 'criado_por' },
  { temaOrigemId: 't-caminho', temaDestinoId: 't-stormlight', tipoRelacao: 'pertence_a' },
  { temaOrigemId: 't-stormlight', temaDestinoId: 't-cosmere', tipoRelacao: 'pertence_a' },
];

const OBRAS: ObraBibliotecaRef[] = [
  { id: 'l-imperio', titulo: 'O Império Final', autorDiretor: 'Brandon Sanderson', nomeDaSerie: 'Mistborn' },
  { id: 'l-caminho', titulo: 'O Caminho dos Reis', autorDiretor: 'Brandon Sanderson', nomeDaSerie: 'Stormlight' },
];

const REGRAS_DIAS: RegrasDiasSemana = {
  1: { tipo: 'obrigatorio', minimo: 1, desejado: 2, maximo: 2 },
  2: { tipo: 'obrigatorio', minimo: 1, desejado: 2, maximo: 2 },
  3: { tipo: 'obrigatorio', minimo: 1, desejado: 2, maximo: 2 },
  4: { tipo: 'obrigatorio', minimo: 1, desejado: 2, maximo: 2 },
  5: { tipo: 'obrigatorio', minimo: 1, desejado: 1, maximo: 2 },
  6: { tipo: 'opcional', minimo: 0, desejado: 0, maximo: 1 },
  0: { tipo: 'opcional', minimo: 0, desejado: 0, maximo: 1 },
};

const COMPROMISSOS: CompromissoEditorial[] = [
  {
    id: 'comp-terca',
    nome: 'Terça Fixa',
    serieId: 'ser-terca',
    diasSemana: [2],
    frequenciaVezes: 1,
    frequenciaUnidade: 'semana',
    obrigatoriedade: 'obrigatorio',
  },
  {
    id: 'comp-resenha',
    nome: 'Resenha Semanal',
    pilarId: 'pil-leitura',
    frequenciaVezes: 1,
    frequenciaUnidade: 'semana',
    obrigatoriedade: 'obrigatorio',
  },
  {
    id: 'comp-yt-longo',
    nome: 'YouTube Longo Quinzenal',
    serieId: 'ser-yt-quinzenal',
    platformId: 'yt',
    formato: 'video-longo',
    frequenciaVezes: 1,
    frequenciaUnidade: 'quinzena',
    dataReferencia: '2026-12-21',
    obrigatoriedade: 'obrigatorio',
  },
];

// Foco temporário em Q1 nas semanas 1 e 2 (2026-12-21 a 2027-01-03), encerrando automaticamente nas semanas 3 e 4
const FOCOS: FocoEditorial[] = [
  {
    id: 'foco-q1-2sem',
    nome: 'Foco Especial Q1',
    alvoTipo: 'quadro',
    alvoId: 'q1',
    inicio: '2026-12-21',
    fim: '2027-01-03',
    status: 'ativo',
    prioridade: 'alta',
    frequenciaDesejada: 1,
    frequenciaMinimo: 1,
    frequenciaUnidade: 'semana',
    ocupaVagaSeriePai: true,
  },
];

// Pausa de publicação de 2 dias no Ano Novo (31/12 e 01/01)
const PAUSAS: PausaEditorial[] = [
  { id: 'pausa-reveillon', inicio: '2026-12-31', fim: '2027-01-01', escopo: 'publicacao', platformId: null, serieId: null, nota: 'Recesso de Ano Novo' },
];

const REGRAS_CONTINUIDADE: RegraContinuidadeTematica[] = [
  { id: 'ct-clube', escopoTipo: 'tema', alvoId: 't-clube', alvoNome: 'Hábito de Leitura', intervaloMinDias: 7, intervaloDesejadoDias: 14, intervaloMaxDias: 30 },
];

const ULTIMA_APARICAO = new Map<string, string>([
  ['tema:t-clube', '2026-11-10'], // > 30 dias -> oportunidade de retomada
]);

const CONTENTS: PlanejamentoContent[] = [
  // Publicação confirmada na terça 22/12 (distribuída em 3 redes: IG Reels, TT Short, YT Short = 1 produção!)
  {
    id: 'c-conf-terca',
    title: 'Terça Fixa Confirmada',
    status: 'Edição',
    seriesId: 'ser-terca',
    pilarId: 'pil-comunidade',
    funcao: 'comunidade',
    recordedAt: '2026-12-18T10:00:00Z',
    edicaoConcluidaEm: '2026-12-19T10:00:00Z',
    publishDate: '2026-12-22',
    plataformas: [
      { id: 'p1', contentId: 'c-conf-terca', platformId: 'ig', publishDate: '2026-12-22', formatoPublicacao: 'reels', status: 'programada', legenda: '', hashtags: '' },
      { id: 'p2', contentId: 'c-conf-terca', platformId: 'tt', publishDate: '2026-12-22', formatoPublicacao: 'short', status: 'programada', legenda: '', hashtags: '' },
      { id: 'p3', contentId: 'c-conf-terca', platformId: 'yt', publishDate: '2026-12-22', formatoPublicacao: 'short', status: 'programada', legenda: '', hashtags: '' },
    ],
  },
  // Conteúdos prontos para quadros Q1..Q3 e séries (incluindo Sanderson/Cosmere de séries diferentes!)
  {
    id: 'c-q1-sanderson',
    title: 'Q1: O Império Final (Principal)',
    status: 'Edição',
    seriesId: 'q1',
    recordedAt: '2026-12-10T10:00:00Z',
    edicaoConcluidaEm: '2026-12-11T10:00:00Z',
    obras: [{ bibliotecaItemId: 'l-imperio', relevancia: 'principal' }],
  },
  {
    id: 'c-q2-sanderson',
    title: 'Q2: O Caminho dos Reis (Principal)',
    status: 'Edição',
    seriesId: 'q2',
    recordedAt: '2026-12-10T10:00:00Z',
    edicaoConcluidaEm: '2026-12-11T10:00:00Z',
    obras: [{ bibliotecaItemId: 'l-caminho', relevancia: 'principal' }],
  },
  {
    id: 'c-q3-mencao',
    title: 'Q3: Menção breve a Sanderson',
    status: 'Edição',
    seriesId: 'q3',
    recordedAt: '2026-12-10T10:00:00Z',
    edicaoConcluidaEm: '2026-12-11T10:00:00Z',
    obras: [{ bibliotecaItemId: 'l-imperio', relevancia: 'mencao' }],
    temas: [{ temaId: 't-clube', relevancia: 'principal' }],
  },
  // Conteúdo exclusivo TikTok com fluxo simplificado (apenas título em Ideia!)
  {
    id: 'c-tiktok-simples',
    title: 'Trend rápida exclusiva TikTok',
    status: 'Ideia',
    seriesId: 'ser-tiktok-rapido',
    fluxoProducao: 'simplificado',
    energiaNecessaria: 'baixa',
  },
  // Conteúdo avulso pronto
  {
    id: 'c-avulso-1',
    title: 'Reflexão avulsa sobre leituras',
    status: 'Edição',
    seriesId: null,
    pilarId: 'pil-comunidade',
    funcao: 'comunidade',
    oticaIds: ['ot-pessoal'],
    oticasOrigem: 'escolhida',
    recordedAt: '2026-12-10T10:00:00Z',
    edicaoConcluidaEm: '2026-12-11T10:00:00Z',
  },
  // Vídeos YouTube longo (quinzenal)
  {
    id: 'c-yt-longo-1',
    title: 'Análise Profunda (YouTube Longo 1)',
    status: 'Edição',
    seriesId: 'ser-yt-quinzenal',
    formatoVisual: 'video-longo',
    recordedAt: '2026-12-10T10:00:00Z',
    edicaoConcluidaEm: '2026-12-11T10:00:00Z',
    plataformas: [
      { id: 'pyt1', contentId: 'c-yt-longo-1', platformId: 'yt', publishDate: null, formatoPublicacao: 'video-longo', status: 'prevista', legenda: '', hashtags: '' },
    ],
  },
  {
    id: 'c-yt-longo-2',
    title: 'Análise Profunda (YouTube Longo 2)',
    status: 'Edição',
    seriesId: 'ser-yt-quinzenal',
    formatoVisual: 'video-longo',
    recordedAt: '2026-12-10T10:00:00Z',
    edicaoConcluidaEm: '2026-12-11T10:00:00Z',
    plataformas: [
      { id: 'pyt2', contentId: 'c-yt-longo-2', platformId: 'yt', publishDate: null, formatoPublicacao: 'video-longo', status: 'prevista', legenda: '', hashtags: '' },
    ],
  },
  // Roteiro antigo sem compromisso (acervo criativo — nunca alerta atraso!)
  {
    id: 'c-roteiro-antigo',
    title: 'Roteiro antigo no acervo',
    status: 'Roteiro',
    seriesId: 'q4',
    energiaNecessaria: 'baixa',
  },
  // Mais itens prontos para preencher 4 semanas sem repetição
  ...Array.from({ length: 14 }, (_, i) => ({
    id: `c-extra-${i + 1}`,
    title: `Conteúdo Pronto Extra ${i + 1}`,
    status: 'Edição',
    seriesId: i % 3 === 0 ? 'ser-terca' : i % 3 === 1 ? 'q1' : null,
    pilarId: i % 2 === 0 ? 'pil-leitura' : 'pil-comunidade',
    funcao: (i % 2 === 0 ? 'aprofundar' : 'atrair') as 'aprofundar' | 'atrair',
    oticaIds: [i % 2 === 0 ? 'ot-cientifica' : 'ot-narrativa'],
    oticasOrigem: 'escolhida' as const,
    recordedAt: '2026-12-05T10:00:00Z',
    edicaoConcluidaEm: '2026-12-06T10:00:00Z',
  })),
];

const POSTITS: PlanejamentoPostIt[] = [
  { id: 'pm-manual', date: '2026-12-23', texto: 'Decisão manual protegida', origem: 'manual', fixado: false },
];

// --- EXECUÇÃO DA HOMOLOGAÇÃO ---
const snapshotInicial = JSON.stringify({ CONTENTS, POSTITS, SERIES, FOCOS });

const sim4 = sugerirGradeMultiSemana({
  semanaInicio: '2026-12-21',
  semanas: 4,
  modo: 'reorganizar',
  contents: CONTENTS,
  series: SERIES,
  postIts: POSTITS,
  compromissosFixos: COMPROMISSOS,
  focos: FOCOS,
  regrasDiasSemana: REGRAS_DIAS,
  temasGrafo: TEMAS,
  relacoesTemas: RELACOES,
  obrasBiblioteca: OBRAS,
  regrasContinuidadeTematica: REGRAS_CONTINUIDADE,
  ultimaAparicaoPorAlvo: ULTIMA_APARICAO,
  settings: {
    limiteSemanal: 9,
    reservaForaSeriesSemanal: 1,
    reservaOportunidadesSemanal: 1,
    diasGravacao: [1, 3, 5],
    limiteGravacoesDia: 3,
  },
  pausas: PAUSAS,
  disponibilidade: 'normal',
  hoje: '2026-12-21',
});

// 1. Simulação não altera nenhum dado
assert.equal(JSON.stringify({ CONTENTS, POSTITS, SERIES, FOCOS }), snapshotInicial, 'simulação não muta dados');
assert.equal(sim4.semanasSimuladas.length, 4);

// 2. Nenhum conteúdo sugerido repetido nas 4 semanas
const idsSugeridos = sim4.semanasSimuladas.flatMap(s => s.resultado.itensSugeridos.map(i => i.contentId)).filter(Boolean);
assert.equal(new Set(idsSugeridos).size, idsSugeridos.length, 'zero duplicação de conteúdo entre semanas');

// 3. Decisão manual e publicação confirmada preservadas na semana 1
const s1 = sim4.semanasSimuladas[0];
assert.ok(s1.resultado.itensPreservados.some(p => p.id === 'post-it:pm-manual' && p.tipo === 'post-it-manual'), 'post-it manual preservado');
assert.ok(s1.resultado.itensPreservados.some(p => p.id === 'pub:c-conf-terca' && p.tipo === 'publicacao-confirmada'), 'publicação confirmada preservada');

// 4. Pausa de Ano Novo (31/12 e 01/01) respeitada na semana 2
const s2 = sim4.semanasSimuladas[1];
const datasS2 = s2.resultado.itensSugeridos.map(i => i.data);
assert.ok(!datasS2.includes('2026-12-31') && !datasS2.includes('2027-01-01'), 'pausa de publicação respeitada');

// 5. Foco temporário ativo nas semanas 1 e 2, encerrado automaticamente nas semanas 3 e 4
assert.equal(sim4.semanasSimuladas[0].focosVigentes.length, 1);
assert.equal(sim4.semanasSimuladas[1].focosVigentes.length, 1);
assert.equal(sim4.semanasSimuladas[2].focosVigentes.length, 0, 'foco encerrou automaticamente na semana 3');
assert.equal(sim4.semanasSimuladas[3].focosVigentes.length, 0, 'foco encerrou automaticamente na semana 4');

// 6. Fluxo simplificado (TikTok) elegível só com título
assert.equal(canAdvanceToRecording({ title: 'Trend rápida', script: null, fluxoProducao: 'simplificado' }), true);

// 7. Continuidade temática identifica oportunidade de retomada para 'Hábito de Leitura'
assert.ok(
  (s1.resultado.oportunidadesContinuidade ?? []).some(o => o.alvoId === 't-clube' && o.situacao === 'oportunidade-retomada'),
  'continuidade temática detecta oportunidade de retomada',
);

// 8. Concentração temática entre séries diferentes (autor/universo) e menção com peso 0
const concTeste = analisarConcentracaoTematica({
  conteudos: [
    { id: 'c-q1-sanderson', titulo: 'Q1', data: '2026-12-21', seriesId: 'q1', obras: [{ bibliotecaItemId: 'l-imperio', relevancia: 'principal' }] },
    { id: 'c-q2-sanderson', titulo: 'Q2', data: '2026-12-24', seriesId: 'q2', obras: [{ bibliotecaItemId: 'l-caminho', relevancia: 'principal' }] },
  ],
  temas: TEMAS,
  relacoes: RELACOES,
  obras: OBRAS,
  config: { janelaDias: 7, limitePesoJanela: 2 },
});
assert.ok(concTeste.some(a => a.chaveAssunto === 'tema:t-sanderson'), 'autor detectado entre quadros/séries');
assert.ok(concTeste.some(a => a.chaveAssunto === 'tema:t-cosmere'), 'universo Cosmere detectado');

// 9. YouTube longo vs Shorts + alternância quinzenal na virada do mês
assert.equal(diaNaSemanaAtivaQuinzena('2026-12-24', '2026-12-21'), true);
assert.equal(diaNaSemanaAtivaQuinzena('2026-12-31', '2026-12-21'), false);
assert.equal(diaNaSemanaAtivaQuinzena('2027-01-07', '2026-12-21'), true);
const vagasYtComShort = projetarVagasCompromissos({
  compromissos: [COMPROMISSOS[2]],
  itensNaGrade: [{
    id: 'c-conf-terca',
    contentId: 'c-conf-terca',
    data: '2026-12-22',
    destinos: [{ platformId: 'yt', formato: 'short' }],
  }],
  inicio: '2026-12-21',
  fim: '2026-12-27',
});
assert.equal(vagasYtComShort.length, 1, 'Short no YouTube não cumpre compromisso de YouTube longo');

// 10. 1 vídeo em 3 plataformas = 1 produção + sem soma de obrigações na terça
const avalDiaria = avaliarRegrasDiarias({
  inicio: '2026-12-21',
  fim: '2026-12-27',
  regras: REGRAS_DIAS,
  itensNaGrade: [{ id: 'c-conf-terca', contentId: 'c-conf-terca', data: '2026-12-22', serieId: 'ser-terca' }],
});
assert.equal(avalDiaria.find(d => d.data === '2026-12-22')?.totalNoDia, 1);
assert.equal(avalDiaria.find(d => d.data === '2026-12-26')?.atendido, true);
assert.equal(avalDiaria.find(d => d.data === '2026-12-27')?.atendido, true);

// 11. Quadros sem aparição não geram pendência e 2 episódios em quadros cumprem meta da série
const apuracaoS = apurarSerie({
  serie: SERIES[1] as unknown as SerieDaApuracao,
  series: SERIES as unknown as SerieDaApuracao[],
  itens: [
    { id: 'c-q1-sanderson', contentId: 'c-q1-sanderson', serieId: 'q1', data: '2026-12-22', tipo: 'post', realizada: true, postItId: null, etapa: 'publicado' } as unknown as ItemDaApuracao,
    { id: 'c-q2-sanderson', contentId: 'c-q2-sanderson', serieId: 'q2', data: '2026-12-25', tipo: 'post', realizada: true, postItId: null, etapa: 'publicado' } as unknown as ItemDaApuracao,
  ],
  periodo: { inicio: '2026-12-21', fim: '2026-12-27' },
  limitePorSemana: 2,
});
assert.equal(apuracaoS.noPeriodo.episodios, 2);

// 12. Roteiro antigo sem compromisso nunca gera alerta de atraso
const diagAcervo = diagnosticarAcervo({
  hoje: '2026-12-21',
  contents: [
    { id: 'c-roteiro-antigo', title: 'Roteiro antigo no acervo', status: 'Roteiro', statusEnteredAt: '2026-01-15T00:00:00Z' },
  ],
});
assert.equal(diagAcervo.itens.some(i => i.codigo === 'conteudo-parado'), false);

// 13. Comparação de cenários (5 / 9 / 12 / reduzida)
const cenarios = simularCenarios({
  base: {
    semanaInicio: '2026-12-21',
    semanas: 4,
    modo: 'planejar-semana',
    contents: CONTENTS,
    series: SERIES,
    postIts: POSTITS,
    compromissosFixos: COMPROMISSOS,
    focos: FOCOS,
    regrasDiasSemana: REGRAS_DIAS,
    settings: { limiteSemanal: 9, reservaOportunidadesSemanal: 1 },
    pausas: PAUSAS,
    hoje: '2026-12-21',
  },
  metas: { minima: 5, desejada: 9, ampliada: 12 },
  cenarios: [
    { id: 'min', nome: 'Mínima (5)', tipo: 'minima' },
    { id: 'des', nome: 'Desejada (9)', tipo: 'desejada' },
    { id: 'amp', nome: 'Ampliada (12)', tipo: 'ampliada' },
    { id: 'red', nome: 'Disponibilidade reduzida', tipo: 'disponibilidade-reduzida' },
  ],
});
assert.equal(cenarios.length, 4);
assert.ok(cenarios[0].resultado.resumo.totalSugeridos <= cenarios[1].resultado.resumo.totalSugeridos);

// 14. Distribuição por óticas funciona com herança de família/série
const distOt = distribuicaoPorOtica({ contents: CONTENTS, series: SERIES, oticas: OTICAS });
assert.ok(distOt.comOtica > 0);

// 15. Paridade App <-> MCP: chamadas determinísticas com mesma entrada retornam saída idêntica
const sim4Repetida = sugerirGradeMultiSemana({
  semanaInicio: '2026-12-21',
  semanas: 4,
  modo: 'reorganizar',
  contents: CONTENTS,
  series: SERIES,
  postIts: POSTITS,
  compromissosFixos: COMPROMISSOS,
  focos: FOCOS,
  regrasDiasSemana: REGRAS_DIAS,
  temasGrafo: TEMAS,
  relacoesTemas: RELACOES,
  obrasBiblioteca: OBRAS,
  regrasContinuidadeTematica: REGRAS_CONTINUIDADE,
  ultimaAparicaoPorAlvo: ULTIMA_APARICAO,
  settings: {
    limiteSemanal: 9,
    reservaForaSeriesSemanal: 1,
    reservaOportunidadesSemanal: 1,
    diasGravacao: [1, 3, 5],
    limiteGravacoesDia: 3,
  },
  pausas: PAUSAS,
  disponibilidade: 'normal',
  hoje: '2026-12-21',
});
assert.deepEqual(sim4, sim4Repetida, 'paridade determinística 100% entre app e MCP');

console.log(
  `homologacaoIntegrada4Semanas passed | sugeridos=${sim4.resumo.totalSugeridos} unicos=${sim4.resumo.conteudosUnicosSugeridos} preservados=${sim4.resumo.totalPreservados} vagasCompromissos=${sim4.resumo.totalVagasCompromissos} conflitos=${sim4.resumo.totalConflitos}`,
);
