import assert from 'node:assert/strict';
import { resolverVigenciaNaData } from '../../editorial/lib/vigencias.ts';
import {
  avaliarDistribuicaoCiclo,
  resolverJanelaDoCiclo,
  type ItemParaCiclo,
  type RegraDistribuicaoCiclo,
} from '../../editorial/lib/distribuicaoCiclo.ts';
import {
  classificarOrigemPublicacao,
  resumoProducaoEDistribuicao,
  type ConteudoParaProducaoDistribuicao,
} from '../../editorial/lib/exclusividadeProducao.ts';
import {
  CENARIOS_CAPACIDADE_PADRAO,
  POLITICA_RECUPERACAO_PADRAO,
} from '../../editorial/lib/cenariosCapacidade.ts';
import {
  montarItemParaCompromisso,
  projetarVagasCompromissos,
  type CompromissoEditorial,
} from '../../editorial/lib/compromissosFixos.ts';
import {
  calcularCapacidadeProducao,
  estimarEsforcoProducao,
} from './capacidadeProducao.ts';
import {
  sugerirGradeMultiSemana,
  simularCenarios,
} from './sugerirGradeMultiSemana.ts';
import type { PlanejamentoContent, PlanejamentoSerie } from './sugerirGradeSemana.ts';
import type { VigenciaEditorial } from '../../editorial/lib/editorialSettings.ts';
import type { MetaDaContaVigencia } from '../../editorial/lib/metasPorConta.ts';

// ============================================================================
// HOMOLOGAÇÃO INTEGRADA — FASES P0, P1 e P2 (6 semanas a partir de 28/12/2026)
// ============================================================================

const CONTAS = [
  { id: 'plat-ig', nome: 'Instagram', rede: 'instagram' as const, ativo: true },
  { id: 'plat-tt', nome: 'TikTok', rede: 'tiktok' as const, ativo: true },
  { id: 'plat-yt', nome: 'YouTube', rede: 'youtube' as const, ativo: true },
];

const VIGENCIAS: VigenciaEditorial[] = [
  {
    vigenteDesde: '2026-01-01',
    limiteSemanal: 7,
    minimoSemanal: 5,
    maximoSemanal: 9,
    proporcaoFuncoes: { atrair: 30, converter: 25, aprofundar: 15, reter: 15, comunidade: 10, acao: 5 },
  },
  {
    vigenteDesde: '2026-12-28',
    limiteSemanal: 9,
    minimoSemanal: 6,
    maximoSemanal: 12,
    proporcaoFuncoes: { atrair: 25, converter: 30, aprofundar: 15, reter: 15, comunidade: 10, acao: 5 },
  },
  {
    vigenteDesde: '2027-01-25',
    limiteSemanal: 7,
    minimoSemanal: 5,
    maximoSemanal: 9,
    proporcaoFuncoes: { atrair: 30, converter: 25, aprofundar: 15, reter: 15, comunidade: 10, acao: 5 },
  },
];

// 1. Vigências por data consultada (passado, ciclo experimental e retorno em 25/01/2027)
{
  const antes = resolverVigenciaNaData(VIGENCIAS, '2026-12-22');
  const durante = resolverVigenciaNaData(VIGENCIAS, '2027-01-05');
  const retorno = resolverVigenciaNaData(VIGENCIAS, '2027-01-25');

  assert.equal(antes?.limiteSemanal, 7);
  assert.equal(durante?.limiteSemanal, 9);
  assert.equal(durante?.proporcaoFuncoes?.converter, 30);
  assert.equal(retorno?.limiteSemanal, 7);
  assert.equal(retorno?.proporcaoFuncoes?.atrair, 30);
}

// 2. Produção (19 originais) vs Distribuição (39 publicações: 11 IG, 17 TT, 11 YT) + Reels de teste fora da meta
{
  const semana = { inicio: '2026-12-28', fim: '2027-01-03' };
  const conteudosSemana: ConteudoParaProducaoDistribuicao[] = [];

  // 9 Reels regulares + 1 Branbran adicional = 10 Reels no IG, republicados no TT e YT Shorts (30 publicações)
  for (let i = 1; i <= 10; i += 1) {
    const dia = `2026-12-${String(28 + ((i - 1) % 4)).padStart(2, '0')}`;
    conteudosSemana.push({
      id: `reel-${i}`,
      title: i === 10 ? 'Branbran Reel Adicional' : `Reel Regular ${i}`,
      status: 'Edição',
      formatoVisual: 'Reels',
      publishDate: dia,
      plataformas: [
        { id: `p-ig-${i}`, contentId: `reel-${i}`, platformId: 'plat-ig', legenda: '', hashtags: '', publishDate: dia, publicationKind: 'post', formatoPublicacao: 'reels' },
        { id: `p-tt-${i}`, contentId: `reel-${i}`, platformId: 'plat-tt', legenda: '', hashtags: '', publishDate: dia, publicationKind: 'post', formatoPublicacao: 'reels' },
        { id: `p-yt-${i}`, contentId: `reel-${i}`, platformId: 'plat-yt', legenda: '', hashtags: '', publishDate: dia, publicationKind: 'post', formatoPublicacao: 'short' },
      ],
    });
  }

  // 1 Carrossel exclusivo IG
  conteudosSemana.push({
    id: 'carrossel-1',
    title: 'Carrossel Semanal',
    status: 'Edição',
    formatoVisual: 'Carrossel',
    publishDate: '2026-12-31',
    plataformas: [
      { id: 'p-carr-1', contentId: 'carrossel-1', platformId: 'plat-ig', legenda: '', hashtags: '', publishDate: '2026-12-31', publicationKind: 'post', formatoPublicacao: 'carrossel' },
    ],
  });

  // 7 TikToks exclusivos (1 por dia, seg-dom)
  for (let i = 1; i <= 7; i += 1) {
    const dia = i <= 4 ? `2026-12-${27 + i}` : `2027-01-0${i - 4}`;
    conteudosSemana.push({
      id: `tt-excl-${i}`,
      title: `TikTok Exclusivo ${i}`,
      status: 'Ideia',
      formatoVisual: 'Reels',
      publishDate: dia,
      plataformas: [
        { id: `p-tt-excl-${i}`, contentId: `tt-excl-${i}`, platformId: 'plat-tt', legenda: '', hashtags: '', publishDate: dia, publicationKind: 'post', formatoPublicacao: 'reels' },
      ],
    });
  }

  // 1 YouTube longo
  conteudosSemana.push({
    id: 'yt-longo-1',
    title: 'Branbran YouTube Longo Ep 1',
    status: 'Roteiro',
    formatoVisual: 'Vídeo longo',
    writingMode: 'youtube',
    publishDate: '2027-01-02',
    plataformas: [
      { id: 'p-yt-longo-1', contentId: 'yt-longo-1', platformId: 'plat-yt', legenda: '', hashtags: '', publishDate: '2027-01-02', publicationKind: 'post', formatoPublicacao: 'video-longo' },
    ],
  });

  // 1 Reel de teste (NÃO entra nos 19 nem nos 39!)
  conteudosSemana.push({
    id: 'reel-teste-1',
    title: 'Gancho alternativo em teste',
    status: 'Edição',
    formatoVisual: 'Reels',
    publishDate: '2026-12-30',
    plataformas: [
      { id: 'p-teste-1', contentId: 'reel-teste-1', platformId: 'plat-ig', legenda: '', hashtags: '', publishDate: '2026-12-30', publicationKind: 'teste', formatoPublicacao: 'reels', contaNaGrade: false },
    ],
  });

  const metasConta: MetaDaContaVigencia[] = [
    { platformId: 'plat-ig', vigenteDesde: '2026-12-28', limiteSemanal: 11, proporcaoFuncoes: null, parcelasFormato: { reels: 10, carrossel: 1 } },
    {
      platformId: 'plat-tt',
      vigenteDesde: '2026-12-28',
      limiteSemanal: 17,
      proporcaoFuncoes: null,
      parcelasFormato: { reels: 17 },
      metasOrigem: { exclusivo: { minimo: 6, meta: 7, maximo: 14 }, republicacao: { meta: 10 } },
    },
    { platformId: 'plat-yt', vigenteDesde: '2026-12-28', limiteSemanal: 11, proporcaoFuncoes: null, parcelasFormato: { 'video-longo': 1, short: 10 } },
  ];

  const resumo = resumoProducaoEDistribuicao({
    contents: conteudosSemana,
    contas: CONTAS,
    periodo: semana,
    redeReferenciaId: 'plat-ig',
    metasConta,
  });

  assert.equal(resumo.producoesOriginais.total, 19, 'Deve contar exatamente 19 produções originais');
  assert.equal(resumo.producoesOriginais.testesIndependentes, 1, 'Reel de teste contado separadamente');
  assert.equal(resumo.distribuicao.totalPublicacoes, 39, 'Deve contar exatamente 39 publicações regulares');
  assert.equal(resumo.distribuicao.totalTestes, 1, '1 publicação de teste fora das 39');

  const ig = resumo.distribuicao.porPlataforma.find(p => p.platformId === 'plat-ig')!;
  const tt = resumo.distribuicao.porPlataforma.find(p => p.platformId === 'plat-tt')!;
  const yt = resumo.distribuicao.porPlataforma.find(p => p.platformId === 'plat-yt')!;

  assert.equal(ig.total, 11, 'Instagram = 11 publicações');
  assert.equal(ig.testes, 1, 'Instagram = 1 teste separado');
  assert.equal(tt.total, 17, 'TikTok = 17 publicações');
  assert.equal(tt.exclusivas, 7, 'TikTok = 7 exclusivos separados');
  assert.equal(tt.republicacoes, 10, 'TikTok = 10 republicações do IG');
  assert.equal(yt.total, 11, 'YouTube = 11 publicações');
  assert.equal(yt.exclusivas, 1, 'YouTube = 1 vídeo longo exclusivo');
  assert.equal(yt.republicacoes, 10, 'YouTube = 10 Shorts republicados');
}

// 3. Regra refinada de exclusividade: TikTok + YouTube Shorts (sem IG) NÃO é exclusivo de ambos
{
  const crossSemIg: ConteudoParaProducaoDistribuicao = {
    id: 'tt-yt-1',
    status: 'Roteiro',
    formatoVisual: 'Reels',
    plataformas: [
      { id: 'c1', contentId: 'tt-yt-1', platformId: 'plat-tt', legenda: '', hashtags: '', publishDate: '2026-12-29', publicationKind: 'post' },
      { id: 'c2', contentId: 'tt-yt-1', platformId: 'plat-yt', legenda: '', hashtags: '', publishDate: '2026-12-30', publicationKind: 'post', formatoPublicacao: 'short' },
    ],
  };
  const rTT = classificarOrigemPublicacao({ content: crossSemIg, publicacao: crossSemIg.plataformas![0], redeReferenciaId: 'plat-ig', contas: CONTAS });
  const rYT = classificarOrigemPublicacao({ content: crossSemIg, publicacao: crossSemIg.plataformas![1], redeReferenciaId: 'plat-ig', contas: CONTAS });
  assert.equal(rTT.classificacao, 'original-multidestino', 'Origem no TikTok não é exclusivo quando também sai no YT');
  assert.equal(rYT.classificacao, 'republicacao', 'Saída posterior no YT Shorts é republicação');
}

// 4. Distribuição de ciclo 28 dias (40 Reels: 36 regulares + 4 Branbran adicional) + Presença Transversal (Biblioteca)
{
  const series: PlanejamentoSerie[] = [
    { id: 'fam-desc', name: 'Descomplicando', tipoAgrupamento: 'familia' },
    { id: 'ser-desc-base', name: 'Descomplicando Livros', parentId: 'fam-desc', tipoAgrupamento: 'serie' },
    { id: 'ser-branbran', name: 'Descomplicando Branbran', parentId: 'fam-desc', tipoAgrupamento: 'serie' },
    { id: 'fam-comp', name: 'Comportamentos e manias', tipoAgrupamento: 'familia' },
    { id: 'ser-comp', name: 'Manias de leitor', parentId: 'fam-comp', tipoAgrupamento: 'serie' },
    { id: 'fam-bast', name: 'Bastidores da ficção', tipoAgrupamento: 'familia' },
    { id: 'fam-pontes', name: 'Pontes', tipoAgrupamento: 'familia' },
    { id: 'ser-terca', name: 'Terça de Três', parentId: 'fam-pontes', tipoAgrupamento: 'serie' },
    { id: 'fam-esc', name: 'Escolhas e descobertas', tipoAgrupamento: 'familia' },
    { id: 'ser-resenha', name: 'Resenhas', parentId: 'fam-esc', tipoAgrupamento: 'serie' },
  ];

  const regrasCiclo: RegraDistribuicaoCiclo[] = [
    { id: 'r-desc', nome: 'Descomplicando (exceto Branbran)', modoCiclo: 'encadeado', periodoDias: 28, dataAncora: '2026-12-28', alvoTipo: 'familia', alvoId: 'fam-desc', excluirSeriesIds: ['ser-branbran'], desejado: 7, maximo: 8, tipoVaga: 'regular' },
    { id: 'r-comp', nome: 'Comportamentos e manias', modoCiclo: 'encadeado', periodoDias: 28, dataAncora: '2026-12-28', alvoTipo: 'familia', alvoId: 'fam-comp', desejado: 8, tipoVaga: 'regular' },
    { id: 'r-bast', nome: 'Bastidores da ficção', modoCiclo: 'encadeado', periodoDias: 28, dataAncora: '2026-12-28', alvoTipo: 'familia', alvoId: 'fam-bast', desejado: 3, tipoVaga: 'regular' },
    { id: 'r-pontes', nome: 'Pontes', modoCiclo: 'encadeado', periodoDias: 28, dataAncora: '2026-12-28', alvoTipo: 'familia', alvoId: 'fam-pontes', desejado: 6, tipoVaga: 'regular' },
    { id: 'r-esc', nome: 'Escolhas e descobertas', modoCiclo: 'encadeado', periodoDias: 28, dataAncora: '2026-12-28', alvoTipo: 'familia', alvoId: 'fam-esc', desejado: 8, tipoVaga: 'regular' },
    { id: 'r-indep', nome: 'Experiências e independentes', modoCiclo: 'encadeado', periodoDias: 28, dataAncora: '2026-12-28', alvoTipo: 'independentes', desejado: 4, tipoVaga: 'regular' },
    { id: 'r-bran', nome: 'Branbran adicional', modoCiclo: 'encadeado', periodoDias: 28, dataAncora: '2026-12-28', alvoTipo: 'serie', alvoId: 'ser-branbran', desejado: 4, tipoVaga: 'adicional' },
    // Presença transversal: Biblioteca / Cantinho de leitura (sem gerar vaga adicional!)
    { id: 'r-bib', nome: 'Presença: Biblioteca', modoCiclo: 'encadeado', periodoDias: 28, dataAncora: '2026-12-28', alvoTipo: 'tema', alvoId: 'tema-biblioteca', desejado: 4, tipoVaga: 'transversal' },
  ];

  // Verifica renovação automática do ciclo em 25/01/2027
  const j1 = resolverJanelaDoCiclo('2027-01-10', regrasCiclo[0]);
  const j2 = resolverJanelaDoCiclo('2027-01-25', regrasCiclo[0]);
  assert.equal(j1.indiceCiclo, 0);
  assert.equal(j1.inicio, '2026-12-28');
  assert.equal(j1.fim, '2027-01-24');
  assert.equal(j2.indiceCiclo, 1);
  assert.equal(j2.inicio, '2027-01-25');
  assert.equal(j2.fim, '2027-02-21');

  // 1 vídeo de humor (Comportamentos) sobre Biblioteca cumpre simultaneamente Comportamentos E Presença Biblioteca
  const itensTeste: ItemParaCiclo[] = [
    { id: 'v1', contentId: 'v1', data: '2026-12-29', serieId: 'ser-comp', temaIds: ['tema-biblioteca'], estado: 'confirmado' },
    { id: 'v2', contentId: 'v2', data: '2026-12-30', serieId: 'ser-branbran', temaIds: [], estado: 'confirmado' },
  ];
  const av = avaliarDistribuicaoCiclo({ regras: regrasCiclo, itens: itensTeste, dataReferencia: '2026-12-28', series });
  const avDesc = av.regras.find(r => r.regraId === 'r-desc')!;
  const avBran = av.regras.find(r => r.regraId === 'r-bran')!;
  const avComp = av.regras.find(r => r.regraId === 'r-comp')!;
  const avBib = av.regras.find(r => r.regraId === 'r-bib')!;

  assert.equal(avDesc.cumprido, 0, 'Branbran NÃO consome cota regular de Descomplicando');
  assert.equal(avBran.cumprido, 1, 'Branbran conta na sua própria cota adicional');
  assert.equal(avComp.cumprido, 1, 'Vídeo de humor conta em Comportamentos');
  assert.equal(avBib.cumprido, 1, 'Mesmo vídeo conta na presença transversal Biblioteca');
  assert.equal(av.totais.regularesMeta, 36, '36 Reels regulares no ciclo');
  assert.equal(av.totais.adicionaisMeta, 4, '4 Reels adicionais no ciclo (total 40)');
}

// 5. Homologação de 6 semanas (28/12/2026 a 07/02/2027): vigências semana a semana, compromissos, recuperação sem dívida
{
  const series: PlanejamentoSerie[] = [
    { id: 'fam-desc', name: 'Descomplicando', tipoAgrupamento: 'familia' },
    { id: 'ser-branbran', name: 'Descomplicando Branbran', parentId: 'fam-desc', tipoAgrupamento: 'serie', energiaPadrao: 'alta' },
    { id: 'fam-pontes', name: 'Pontes', tipoAgrupamento: 'familia' },
    { id: 'ser-terca', name: 'Terça de Três', parentId: 'fam-pontes', tipoAgrupamento: 'serie', energiaPadrao: 'média' },
  ];

  const compromissos: CompromissoEditorial[] = [
    { id: 'c-terca', nome: 'Terça de Três', serieId: 'ser-terca', platformId: 'plat-ig', formato: 'reels', diasSemana: [2], frequenciaVezes: 1, frequenciaUnidade: 'semana', obrigatoriedade: 'obrigatorio', tipoVaga: 'regular', ocupaVagaFamilia: true },
    { id: 'c-bran-ig', nome: 'Branbran IG Adicional', serieId: 'ser-branbran', platformId: 'plat-ig', formato: 'reels', frequenciaVezes: 1, frequenciaUnidade: 'semana', obrigatoriedade: 'preferencial', tipoVaga: 'adicional', ocupaVagaFamilia: false },
  ];

  const contents: PlanejamentoContent[] = Array.from({ length: 30 }, (_, idx) => ({
    id: `c-${idx + 1}`,
    title: idx % 3 === 0 ? `Terça de Três #${idx + 1}` : idx % 3 === 1 ? `Branbran #${idx + 1}` : `Avulso #${idx + 1}`,
    status: 'Edição',
    edicaoConcluidaEm: '2026-12-20T10:00:00Z',
    seriesId: idx % 3 === 0 ? 'ser-terca' : idx % 3 === 1 ? 'ser-branbran' : null,
    formatoVisual: 'Reels',
    funcao: idx % 2 === 0 ? 'atrair' : 'converter',
    plataformas: [
      { id: `pl-${idx}`, contentId: `c-${idx + 1}`, platformId: 'plat-ig', legenda: '', hashtags: '', publishDate: null, formatoPublicacao: 'reels', publicationKind: 'post' },
    ],
  }));

  const multi6 = sugerirGradeMultiSemana({
    semanaInicio: '2026-12-28',
    semanas: 6,
    modo: 'planejar-semana',
    contents,
    series,
    compromissosFixos: compromissos,
    vigencias: VIGENCIAS,
    settings: { limiteSemanal: 9 },
  });

  assert.equal(multi6.semanasSimuladas.length, 6);
  assert.equal(multi6.semanasSimuladas[0].vigenciaAplicada, '2026-12-28');
  assert.equal(multi6.semanasSimuladas[3].vigenciaAplicada, '2026-12-28');
  assert.equal(multi6.semanasSimuladas[4].vigenciaAplicada, '2027-01-25', 'Semana 5 volta automaticamente para a vigência de 25/01/2027');
  assert.equal(multi6.semanasSimuladas[5].vigenciaAplicada, '2027-01-25', 'Semana 6 mantém a vigência de 25/01/2027');

  // Cenário de recuperação com preservarSomenteConfirmados não gera novas sugestões
  const rec = simularCenarios({
    base: {
      semanaInicio: '2026-12-28',
      semanas: 2,
      modo: 'planejar-semana',
      contents,
      series,
      compromissosFixos: compromissos,
      politicaRecuperacao: { ...POLITICA_RECUPERACAO_PADRAO, preservarSomenteConfirmados: true },
      settings: { limiteSemanal: 9 },
    },
    cenarios: [{ id: 'rec', nome: CENARIOS_CAPACIDADE_PADRAO.recuperacao.nome, tipo: 'recuperacao' }],
  });
  assert.equal(rec[0].resultado.resumo.totalSugeridos, 0, 'Recuperação somente confirmados não sugere novos itens');
}

// 6. Esforço unificado (energia ausente nunca vira 0; simplificado = 1 pt; YT longo = 3.5-4.5 pts)
{
  const semEnergia = estimarEsforcoProducao({ id: 'x1', status: 'Roteiro', formatoVisual: 'Reels' });
  const tiktokSimp = estimarEsforcoProducao({ id: 'x2', status: 'Ideia', formatoVisual: 'Reels', fluxoProducao: 'simplificado' });
  const ytLongoAlto = estimarEsforcoProducao({ id: 'x3', status: 'Roteiro', formatoVisual: 'Vídeo longo', energiaNecessaria: 'alta' });

  assert.equal(semEnergia.estimativaConservadora, true);
  assert.equal(semEnergia.pontos, 2, 'Sem energia usa fallback conservador de 2 pts (nunca 0)');
  assert.equal(tiktokSimp.pontos, 1, 'Fluxo simplificado sem energia = 1 pt');
  assert.equal(ytLongoAlto.pontos, 4.5, 'Vídeo longo de alta energia = 4.5 pts');

  const cap = calcularCapacidadeProducao({
    semana: { inicio: '2026-12-28', fim: '2027-01-03' },
    contents: [
      { id: 'x1', status: 'Roteiro', formatoVisual: 'Reels', publishDate: '2026-12-29' },
      { id: 'x2', status: 'Ideia', formatoVisual: 'Reels', fluxoProducao: 'simplificado', publishDate: '2026-12-30' },
      { id: 'x3', status: 'Roteiro', formatoVisual: 'Vídeo longo', energiaNecessaria: 'alta', publishDate: '2026-12-31' },
    ],
    settings: { gravacaoMetaSemanal: 2 },
  });
  assert.equal(cap.esforcoProducaoPontos, 7.5, 'Soma real inclui estimativa conservadora (2 + 1 + 4.5 = 7.5)');
  assert.equal(cap.sobrecarga, true, 'Evidencia sobrecarga sem inflar capacidade automaticamente');
}

// 7. Contagem compartilhada de compromissos com montarItemParaCompromisso
{
  const comp: CompromissoEditorial = {
    id: 'c-yt',
    nome: 'Branbran YT',
    serieId: 'ser-branbran',
    platformId: 'plat-yt',
    formato: 'video-longo',
    frequenciaVezes: 1,
    frequenciaUnidade: 'quinzena',
    dataReferencia: '2026-12-28',
  };
  const item = montarItemParaCompromisso({
    id: 'ep1',
    contentId: 'ep1',
    data: '2026-12-31',
    serieId: 'ser-branbran',
    formatoVisual: 'Vídeo longo',
    series: [{ id: 'fam-desc', parentId: null }, { id: 'ser-branbran', parentId: 'fam-desc' }],
    plataformas: [{ platformId: 'plat-yt', formatoPublicacao: 'video-longo', publicationKind: 'post' }],
  });
  const vagas = projetarVagasCompromissos({
    compromissos: [comp],
    itensNaGrade: [item],
    inicio: '2026-12-28',
    fim: '2027-01-03',
  });
  assert.equal(vagas.length, 0, 'Compromisso YT longo reconhecido como cumprido via montarItemParaCompromisso');
}

// 8. Coerência entre vigência de regra de ciclo (encerra em 24/01/2027) e espaçamento semanal transversal
{
  const regraTemp: RegraDistribuicaoCiclo = {
    id: 'r-exp',
    nome: 'Regra experimental 28d',
    modoCiclo: 'encadeado',
    periodoDias: 28,
    dataAncora: '2026-12-28',
    vigenteDesde: '2026-12-28',
    vigenteAte: '2027-01-24',
    alvoTipo: 'independentes',
    desejado: 4,
    tipoVaga: 'regular',
  };
  const avDurante = avaliarDistribuicaoCiclo({ regras: [regraTemp], itens: [], dataReferencia: '2027-01-10' });
  const avApos = avaliarDistribuicaoCiclo({ regras: [regraTemp], itens: [], dataReferencia: '2027-01-25' });
  assert.equal(avDurante.regras.length, 1, 'Regra experimental ativa dentro da vigência');
  assert.equal(avApos.regras.length, 0, 'Regra encerrada em 24/01/2027 NÃO interfere em 25/01/2027');

  const regraTransversal: RegraDistribuicaoCiclo = {
    id: 'r-bib-esp',
    nome: 'Presença Biblioteca',
    modoCiclo: 'encadeado',
    periodoDias: 28,
    dataAncora: '2026-12-28',
    alvoTipo: 'tema',
    alvoId: 'tema-biblioteca',
    desejado: 4,
    tipoVaga: 'transversal',
  };
  const avTransv = avaliarDistribuicaoCiclo({
    regras: [regraTransversal],
    itens: [{ id: 't1', contentId: 't1', data: '2026-12-29', temaIds: ['tema-biblioteca'], estado: 'confirmado' }],
    dataReferencia: '2026-12-28',
  });
  assert.equal(avTransv.regras[0].limiteSemanal, 1, 'Transversal 4/28d aplica espaçamento semanal automático de 1/sem');
  assert.equal(avTransv.regras[0].atingiuLimiteSemanal, true, 'Após 1 ocorrência na semana, não concentra mais na mesma semana');
  assert.equal(avTransv.regras[0].alvoSemanaAtual, 0, 'Alvo da semana atual zera após cumprir 1/sem');
}

// 9. Regressão: paridade 100% entre simulação individual e comparativa de cenários
//    + recuperação com apenasEstoquePronto=true e suspenderCobrancas=true -> 0 sugestões e 0 lacunas (sem roteiros)
//    + vigência NÃO sobrescreve o limite específico de 'minima' (13) vs 'desejada' (19)
{
  const roteirosSemProntos: PlanejamentoContent[] = Array.from({ length: 25 }, (_, i) => ({
    id: `rot-${i + 1}`,
    title: `Roteiro ${i + 1}`,
    status: 'Roteiro',
    formatoVisual: 'Reels',
    energiaNecessaria: 'baixa',
    funcao: i % 2 === 0 ? 'atrair' : 'converter',
  }));

  const vigenciasReal: VigenciaEditorial[] = [
    { vigenteDesde: '2026-12-28', minimoSemanal: 13, limiteSemanal: 19, maximoSemanal: 32, proporcaoFuncoes: { atrair: 25, converter: 30, aprofundar: 15, reter: 15, comunidade: 10, acao: 5 } },
  ];

  // Comparativo (4 cenários juntos)
  const comp = simularCenarios({
    base: {
      semanaInicio: '2026-12-28',
      semanas: 1,
      modo: 'planejar-semana',
      contents: roteirosSemProntos,
      vigencias: vigenciasReal,
      settings: { limiteSemanal: 19, diasGravacao: [1, 2, 3, 4, 5, 6], limiteGravacoesDia: 4 },
    },
    metas: { minima: 13, desejada: 19, ampliada: 25 },
    cenarios: [
      { id: 'recuperacao', nome: 'recuperacao', tipo: 'recuperacao' },
      { id: 'minima', nome: 'minima', tipo: 'minima' },
      { id: 'desejada', nome: 'desejada', tipo: 'desejada' },
      { id: 'ampliada', nome: 'ampliada', tipo: 'ampliada' },
    ],
  });

  const cRec = comp.find(c => c.id === 'recuperacao')!;
  const cMin = comp.find(c => c.id === 'minima')!;
  const cDes = comp.find(c => c.id === 'desejada')!;
  const cAmp = comp.find(c => c.id === 'ampliada')!;

  // Recuperação respeita política padrão (apenasEstoquePronto=true + suspenderCobrancas=true)
  assert.equal(cRec.resultado.resumo.totalSugeridos, 0, 'Recuperação sem estoque pronto não sugere roteiros');
  assert.equal(cRec.resultado.resumo.totalLacunas, 0, 'Recuperação com suspenderCobrancas=true não gera lacunas de cobrança');

  // Mínimo (13) < Desejado (19) < Ampliado (25) — vigência NÃO sobrescreve minima!
  assert.equal(cMin.parametrosEfetivos.limiteSemanal, 13);
  assert.equal(cDes.parametrosEfetivos.limiteSemanal, 19);
  assert.equal(cAmp.parametrosEfetivos.limiteSemanal, 25);
  assert.equal(cMin.resultado.resumo.totalSugeridos, 13, 'Mínimo sugere 13');
  assert.equal(cDes.resultado.resumo.totalSugeridos, 19, 'Desejado sugere 19');
  assert.ok(cAmp.resultado.resumo.totalSugeridos > cDes.resultado.resumo.totalSugeridos, 'Ampliado sugere mais que Desejado');

  // Individual (recuperacao sem passar politica explícita) == Comparativo!
  const indivRec = sugerirGradeMultiSemana({
    semanaInicio: '2026-12-28',
    semanas: 1,
    modo: 'planejar-semana',
    contents: roteirosSemProntos,
    vigencias: vigenciasReal,
    settings: { limiteSemanal: 19, diasGravacao: [1, 2, 3, 4, 5, 6], limiteGravacoesDia: 4 },
    disponibilidade: 'recuperacao',
  });
  assert.equal(indivRec.resumo.totalSugeridos, cRec.resultado.resumo.totalSugeridos, 'Individual e comparativo de recuperação idênticos em sugestões');
  assert.equal(indivRec.resumo.totalLacunas, cRec.resultado.resumo.totalLacunas, 'Individual e comparativo de recuperação idênticos em lacunas');

  // Limite global de recuperação é proporcional ao limite global (19 * 0.45 = 9), NÃO mistura Reels IG (4) com total global!
  assert.equal(cRec.parametrosEfetivos.limiteSemanal, 9, 'Limite global de recuperação proporcional a 19 produções (9)');
  assert.equal(cRec.parametrosEfetivos.metasPlataformaCenario?.reelsRegularesMeta, 4, 'Meta de Reels regulares de recuperação (4) separada do limite global');

  // Contagem de vagasCompromissos no resumo reflete política de recuperação (3 obrigatórios, excluindo 1 preferencial)
  const comp4: CompromissoEditorial[] = [
    { id: 'c1', nome: 'Terça de Três', diasSemana: [2], frequenciaVezes: 1, frequenciaUnidade: 'semana', obrigatoriedade: 'obrigatorio' },
    { id: 'c2', nome: 'Resenha', frequenciaVezes: 1, frequenciaUnidade: 'semana', obrigatoriedade: 'obrigatorio' },
    { id: 'c3', nome: 'Branbran YT', frequenciaVezes: 1, frequenciaUnidade: 'quinzena', dataReferencia: '2026-12-28', obrigatoriedade: 'obrigatorio' },
    { id: 'c4', nome: 'Branbran IG adicional', frequenciaVezes: 1, frequenciaUnidade: 'semana', obrigatoriedade: 'preferencial', tipoVaga: 'adicional', ocupaVagaFamilia: false },
  ];
  const compRec4 = simularCenarios({
    base: {
      semanaInicio: '2026-12-28',
      semanas: 1,
      modo: 'planejar-semana',
      contents: roteirosSemProntos,
      compromissosFixos: comp4,
      vigencias: vigenciasReal,
      settings: { limiteSemanal: 19 },
    },
    metas: { minima: 13, desejada: 19, ampliada: 32 },
    cenarios: [{ id: 'recuperacao', nome: 'recuperacao', tipo: 'recuperacao' }],
  });
  assert.equal(compRec4[0].resultado.resumo.totalVagasCompromissos, 3, 'Resumo conta apenas os 3 compromissos obrigatórios aplicáveis na recuperação');
  assert.equal(compRec4[0].resultado.semanasSimuladas[0].vagasCompromissos.length, 3, 'Detalhamento e resumo batem em 3');
}

console.log('homologacaoFase4_6Semanas.test.ts OK');
