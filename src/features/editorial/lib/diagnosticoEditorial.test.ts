import assert from 'node:assert/strict';
import {
  diagnosticarAcervo,
  filtrarConteudosPorPendencia,
  type DiagnosticoContent,
  type DiagnosticoSerie,
} from './diagnosticoEditorial.ts';

function testIdeiaNuncaGeraPendenciaOuImpedimento() {
  const res = diagnosticarAcervo({
    hoje: '2026-06-01',
    settings: { redeReferenciaId: 'ig' },
    contents: [
      {
        id: 'ideia-solta',
        title: 'Ideia crua sem nada',
        status: 'Ideia',
        statusEnteredAt: '2026-01-01T00:00:00Z', // > 150 dias, mas Ideia não cobra
      },
    ],
  });

  assert.equal(res.porConteudo['ideia-solta'], undefined);
  assert.equal(res.contadoresPorSeveridade.pendencia, 0);
  assert.equal(res.contadoresPorSeveridade.impedimento, 0);
}

function testProgressivoPorEtapa() {
  const series: DiagnosticoSerie[] = [
    {
      id: 'ser-completa',
      name: 'Resenhas',
      pilarPrincipalId: 'pil-1',
      funcaoPadrao: 'aprofundar',
      frequenciaRecomendada: 'Semanal',
      formatoVisualPadrao: ['Reels'],
      energiaPadrao: 'média',
    },
  ];

  const contents: DiagnosticoContent[] = [
    // Roteiro sem nada -> 4 sugestões (pilar, função, formato, energia)
    { id: 'rot-cru', title: 'Roteiro sem meta', status: 'Roteiro' },
    // Roteiro herdando da série -> 0 alertas
    { id: 'rot-herdado', title: 'Roteiro herdado', status: 'Roteiro', seriesId: 'ser-completa' },
    // Produção sem formato, energia e info de gravação -> 3 pendências
    { id: 'prod-incompleto', title: 'Produção sem dados', status: 'Produção' },
    // Edição sem finalização e sem legenda -> 2 pendências
    {
      id: 'edit-incompleto',
      title: 'Edição pendente',
      status: 'Edição',
      recordedAt: '2026-05-20T10:00:00Z',
    },
    // Publicação vencida, sem plataforma e não pronta -> impedimentos
    {
      id: 'pub-vencida',
      title: 'Publicação atrasada',
      status: 'Roteiro',
      publishDate: '2026-05-25',
    },
  ];

  const res = diagnosticarAcervo({
    hoje: '2026-06-01',
    series,
    settings: { redeReferenciaId: 'ig' },
    contents,
  });

  const rotCru = res.porConteudo['rot-cru'] ?? [];
  assert.equal(rotCru.length, 4);
  assert.ok(rotCru.every(i => i.severidade === 'sugestao'));

  assert.equal(res.porConteudo['rot-herdado'], undefined);

  const prod = res.porConteudo['prod-incompleto'] ?? [];
  assert.equal(prod.filter(i => i.severidade === 'pendencia').length, 3);
  assert.ok(prod.some(i => i.codigo === 'sem-info-gravacao'));

  const edit = res.porConteudo['edit-incompleto'] ?? [];
  assert.equal(edit.filter(i => i.severidade === 'pendencia').length, 2);
  assert.ok(edit.some(i => i.codigo === 'edicao-nao-finalizada'));
  assert.ok(edit.some(i => i.codigo === 'sem-legenda'));

  const pub = res.porConteudo['pub-vencida'] ?? [];
  assert.ok(pub.some(i => i.codigo === 'data-prevista-vencida' && i.severidade === 'impedimento'));
  assert.ok(pub.some(i => i.codigo === 'sem-plataforma' && i.severidade === 'impedimento'));
  assert.ok(pub.some(i => i.codigo === 'publicacao-incompleta' && i.severidade === 'impedimento'));
}

function testParadosDuplicadosSeriesAlternadaEConfig() {
  const series: DiagnosticoSerie[] = [
    { id: 'ser-orfa', name: 'Série Só Alternada', estadoEditorial: 'alternada' },
  ];

  const res = diagnosticarAcervo({
    hoje: '2026-06-01',
    series,
    settings: {
      redeReferenciaId: null,
      proporcaoFuncoes: { atrair: 50, converter: 20 }, // soma 70 != 100
    },
    contents: [
      {
        id: 'parado-1',
        title: 'Como organizar leituras do mês',
        status: 'Roteiro',
        pilarId: 'p1',
        funcao: 'atrair',
        formatoVisual: 'Reels',
        energiaNecessaria: 'baixa',
        recordingDate: '2026-06-10',
        statusEnteredAt: '2026-04-01T10:00:00Z', // 61 dias parado com compromisso
      },
      {
        id: 'acervo-antigo',
        title: 'Roteiro antigo no acervo sem prazo',
        status: 'Roteiro',
        pilarId: 'p1',
        funcao: 'atrair',
        formatoVisual: 'Reels',
        energiaNecessaria: 'baixa',
        statusEnteredAt: '2026-01-01T10:00:00Z', // sem data/compromisso: acervo criativo
      },
      {
        id: 'dup-1',
        title: 'Como organizar leituras do mes!',
        status: 'Ideia',
      },
    ],
  });

  assert.ok(res.itens.some(i => i.codigo === 'conteudo-parado' && i.entidadeId === 'parado-1'));
  assert.ok(!res.itens.some(i => i.codigo === 'conteudo-parado' && i.entidadeId === 'acervo-antigo'));
  assert.ok(res.itens.some(i => i.codigo === 'titulo-duplicado'));
  assert.ok(res.itens.some(i => i.codigo === 'serie-incompleta' && i.entidadeId === 'ser-orfa'));
  assert.ok(res.itens.some(i => i.codigo === 'alternada-orfa' && i.entidadeId === 'ser-orfa'));
  assert.ok(res.itens.filter(i => i.codigo === 'config-editorial').length >= 2);
}

function testFiltrarConteudosPorPendencia() {
  const series: DiagnosticoSerie[] = [
    { id: 's1', name: 'S1', pilarPrincipalId: 'p1', funcaoPadrao: 'atrair', energiaPadrao: 'alta', formatoVisualPadrao: ['Reels'] },
  ];
  const contents: DiagnosticoContent[] = [
    { id: 'c-herda', status: 'Roteiro', seriesId: 's1', statusEnteredAt: '2026-04-01T00:00:00Z' },
    { id: 'c-sem-nada', status: 'Roteiro', publishDate: '2026-05-01' },
    { id: 'c-ideia-velha', status: 'Ideia', statusEnteredAt: '2026-01-01T00:00:00Z' },
    { id: 'c-pub', status: 'Publicado', postedAt: '2026-05-01T00:00:00Z', publishDate: '2026-05-01' },
  ];

  assert.deepEqual(filtrarConteudosPorPendencia(contents, series, 'sem-funcao').map(c => c.id), ['c-sem-nada', 'c-ideia-velha', 'c-pub']);
  assert.deepEqual(filtrarConteudosPorPendencia(contents, series, 'sem-pilar').map(c => c.id), ['c-sem-nada', 'c-ideia-velha', 'c-pub']);
  assert.deepEqual(filtrarConteudosPorPendencia(contents, series, 'sem-formato').map(c => c.id), ['c-sem-nada', 'c-ideia-velha', 'c-pub']);
  assert.deepEqual(filtrarConteudosPorPendencia(contents, series, 'sem-energia').map(c => c.id), ['c-sem-nada', 'c-ideia-velha', 'c-pub']);
  assert.deepEqual(filtrarConteudosPorPendencia(contents, series, 'sem-plataforma').map(c => c.id), ['c-herda', 'c-sem-nada', 'c-ideia-velha']);
  assert.deepEqual(filtrarConteudosPorPendencia(contents, series, 'parados', '2026-06-01').map(c => c.id), ['c-herda']);
  assert.deepEqual(filtrarConteudosPorPendencia(contents, series, 'data-vencida', '2026-06-01').map(c => c.id), ['c-sem-nada']);
}

testIdeiaNuncaGeraPendenciaOuImpedimento();
testProgressivoPorEtapa();
testParadosDuplicadosSeriesAlternadaEConfig();
testFiltrarConteudosPorPendencia();

console.log('diagnosticoEditorial tests passed');
