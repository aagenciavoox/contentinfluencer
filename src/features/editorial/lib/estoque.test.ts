import assert from 'node:assert/strict';
import {
  analisarEstoque,
  contarEstoque,
  estaProntoParaPublicar,
  reservaPronta,
  rotuloCapacidadeSeries,
  textoEstoque,
  type EstoqueContent,
} from './estoque.ts';

function item(partial: Partial<EstoqueContent> & Pick<EstoqueContent, 'id'>): EstoqueContent {
  return {
    status: 'Edição',
    edicaoConcluidaEm: '2026-10-02T12:00:00.000Z',
    script: '',
    title: partial.id,
    recordedAt: '2026-10-01T12:00:00.000Z',
    postedAt: null,
    publishDate: null,
    tags: [],
    deletedAt: null,
    pilarId: null,
    seriesId: null,
    contaNaGrade: true,
    ...partial,
  };
}

function testContaProntoSemDataDeReferencia() {
  const total = contarEstoque([
    item({ id: 'pronto' }),
    item({ id: 'fora', contaNaGrade: false }),
    item({ id: 'em-edicao', edicaoConcluidaEm: null }),
    item({ id: 'roteiro', status: 'Roteiro' }),
    item({ id: 'postado', status: 'Postado', postedAt: '2026-10-01T12:00:00.000Z' }),
    item({ id: 'apagado', deletedAt: '2026-10-02T00:00:00.000Z' }),
    item({ id: 'em-producao', status: 'Produção' }),
    item({ id: 'sem-flag', contaNaGrade: undefined }),
    item({ id: 'agendado', publishDate: '2026-10-20' }),
    item({
      id: 'na-rede',
      plataformas: [{
        id: 'ig',
        contentId: 'na-rede',
        platformId: 'ig',
        legenda: '',
        hashtags: '',
        publishDate: '2026-10-21',
        publicationKind: 'post',
        status: 'prevista',
      }],
    }),
  ], { redeReferenciaId: 'ig' });
  // 3 inéditos prontos + 1 publicado para reaproveitar
  assert.equal(total, 4);
}

function testSeparaIneditosEReaproveitar() {
  const reserva = reservaPronta([
    item({ id: 'inedito' }),
    item({ id: 'publicado', status: 'Publicado', postedAt: '2026-09-01T12:00:00.000Z' }),
    item({
      id: 'ciclo-pendente',
      status: 'Publicado',
      postedAt: '2026-09-01T12:00:00.000Z',
      plataformas: [{
        id: 'r1',
        contentId: 'ciclo-pendente',
        platformId: 'ig',
        legenda: '',
        hashtags: '',
        publishDate: '2026-11-01',
        publicationKind: 'repost',
        ciclo: 2,
        status: 'prevista',
      }],
    }),
  ], { redeReferenciaId: 'ig' });
  assert.equal(reserva.ineditos, 1);
  assert.equal(reserva.reaproveitar, 1);
  assert.equal(reserva.total, 2);
}

function testTextoNaoInventaAlvo() {
  assert.equal(textoEstoque(3, null), '3 prontos');
  assert.equal(textoEstoque(1, null), '1 pronto');
  assert.equal(textoEstoque(3, 9), '3 de 9');
  assert.equal(textoEstoque(0, null).includes('de'), false);
}

function testRotuloCapacidade() {
  assert.equal(
    rotuloCapacidadeSeries({ limite: 8, reservaFora: 3, comSerie: 4, semSerie: 2 }),
    'Séries 4 de 5 · Fora das séries 2 de 3',
  );
  assert.equal(rotuloCapacidadeSeries({ limite: null, reservaFora: 3, comSerie: 1, semSerie: 0 }), null);
}

function testDestinosSemDataNaoRemovemDoEstoqueLivre() {
  const reserva = reservaPronta([
    item({
      id: 'com-destinos-sem-data',
      plataformas: [
        {
          id: 'p1',
          contentId: 'com-destinos-sem-data',
          platformId: 'ig',
          legenda: '',
          hashtags: '',
          publishDate: null,
          publicationKind: 'post',
          status: 'prevista',
        },
        {
          id: 'p2',
          contentId: 'com-destinos-sem-data',
          platformId: 'tt',
          legenda: '',
          hashtags: '',
          publishDate: null,
          publicationKind: 'post',
          status: 'agendada',
        },
      ],
    }),
    item({
      id: 'programado-sem-data',
      plataformas: [{
        id: 'p3',
        contentId: 'programado-sem-data',
        platformId: 'ig',
        legenda: '',
        hashtags: '',
        publishDate: null,
        publicationKind: 'post',
        status: 'programada',
      }],
    }),
  ], { redeReferenciaId: 'ig' });
  assert.equal(reserva.ineditos, 1);
  assert.equal(reserva.total, 1);
}

function testEstaProntoParaPublicarPorFormato() {
  // Carrossel pronto sem recordedAt
  assert.equal(
    estaProntoParaPublicar({
      status: 'Produção',
      writingMode: 'carrossel',
      recordedAt: null,
      edicaoConcluidaEm: '2026-10-02T12:00:00.000Z',
    }),
    true,
  );
  // Carrossel com edição dispensada
  assert.equal(
    estaProntoParaPublicar({
      status: 'Edição',
      formatoVisual: 'Carrossel',
      recordedAt: null,
      edicaoConcluidaEm: null,
      edicaoDispensada: true,
    }),
    true,
  );
  // Vídeo em Edição SEM recordedAt NÃO está pronto
  assert.equal(
    estaProntoParaPublicar({
      status: 'Edição',
      formatoVisual: 'Reels',
      recordedAt: null,
      edicaoConcluidaEm: '2026-10-02T12:00:00.000Z',
    }),
    false,
  );
  // Vídeo em Edição com recordedAt mas SEM finalização NÃO está pronto
  assert.equal(
    estaProntoParaPublicar({
      status: 'Edição',
      formatoVisual: 'Reels',
      recordedAt: '2026-10-01T12:00:00.000Z',
      edicaoConcluidaEm: null,
      edicaoDispensada: false,
    }),
    false,
  );
  // Vídeo gravado + edição concluída = pronto
  assert.equal(
    estaProntoParaPublicar({
      status: 'Edição',
      formatoVisual: 'Reels',
      recordedAt: '2026-10-01T12:00:00.000Z',
      edicaoConcluidaEm: '2026-10-02T12:00:00.000Z',
    }),
    true,
  );
  // Versão antiga nunca é pronta
  assert.equal(
    estaProntoParaPublicar({
      status: 'Edição',
      formatoVisual: 'Reels',
      recordedAt: '2026-10-01T12:00:00.000Z',
      edicaoConcluidaEm: '2026-10-02T12:00:00.000Z',
      versaoVigente: false,
    }),
    false,
  );
}

function testAnalisarEstoqueCompleto() {
  const series = [
    { id: 'fam-1', name: 'Família Livros', parentId: null, tipoAgrupamento: 'familia' as const },
    {
      id: 'ser-1',
      name: 'Resenhas',
      parentId: 'fam-1',
      tipoAgrupamento: 'serie' as const,
      pilarPrincipalId: 'pil-1',
      funcaoPadrao: 'aprofundar' as const,
      energiaPadrao: 'média' as const,
      frequenciaVezes: 2,
      frequenciaUnidade: 'semana',
    },
    {
      id: 'qua-1',
      name: 'Resenha Express',
      parentId: 'ser-1',
      tipoAgrupamento: 'quadro' as const,
    },
  ];
  const pilares = [{ id: 'pil-1', nome: 'Literatura', ativo: true }];

  const resultado = analisarEstoque({
    series,
    pilares,
    settings: { limiteSemanal: 4, redeReferenciaId: 'ig' },
    postIts: [{ id: 'pi-1', contentId: 'pronto-postit', date: '2026-10-25' }],
    contents: [
      { id: 'ideia-1', status: 'Ideia', seriesId: 'qua-1' },
      { id: 'rot-1', status: 'Roteiro', seriesId: 'ser-1' },
      { id: 'rot-2', status: 'Revisado', seriesId: 'ser-1' },
      { id: 'prod-1', status: 'Produção', recordedAt: null, seriesId: 'ser-1' },
      { id: 'grav-1', status: 'Produção', recordedAt: '2026-10-01T10:00:00Z', seriesId: 'ser-1' },
      { id: 'edit-1', status: 'Edição', recordedAt: '2026-10-01T10:00:00Z', edicaoConcluidaEm: null, seriesId: 'ser-1' },
      {
        id: 'pronto-livre',
        status: 'Edição',
        recordedAt: '2026-10-01T10:00:00Z',
        edicaoConcluidaEm: '2026-10-02T10:00:00Z',
        seriesId: 'qua-1',
        formatoVisual: 'Reels',
      },
      {
        id: 'pronto-postit',
        status: 'Edição',
        recordedAt: '2026-10-01T10:00:00Z',
        edicaoConcluidaEm: '2026-10-02T10:00:00Z',
        seriesId: 'ser-1',
        formatoVisual: 'Reels',
      },
      {
        id: 'comprometido',
        status: 'Edição',
        recordedAt: '2026-10-01T10:00:00Z',
        edicaoConcluidaEm: '2026-10-02T10:00:00Z',
        publishDate: '2026-10-20',
        seriesId: 'ser-1',
      },
      {
        id: 'pub-1',
        status: 'Publicado',
        postedAt: '2026-09-15T12:00:00Z',
        seriesId: 'ser-1',
      },
      // Versão antiga NÃO pode inflar estoque!
      {
        id: 'versao-antiga',
        status: 'Edição',
        recordedAt: '2026-10-01T10:00:00Z',
        edicaoConcluidaEm: '2026-10-02T10:00:00Z',
        versaoVigente: false,
        seriesId: 'ser-1',
      },
    ],
  });

  // 10 ativos (versao-antiga excluída), sem dupla contagem entre família/série/quadro!
  assert.equal(resultado.resumo.totalAtivos, 10);
  assert.equal(resultado.resumo.ideias, 1);
  assert.equal(resultado.resumo.roteiros, 2);
  assert.equal(resultado.resumo.aguardandoProducao, 1);
  assert.equal(resultado.resumo.gravados, 1);
  assert.equal(resultado.resumo.emEdicao, 1);
  assert.equal(resultado.resumo.finalizados, 3);
  // pronto-livre e pronto-postit não estão comprometidos no calendário!
  assert.equal(resultado.resumo.prontosLivres, 2);
  assert.equal(resultado.resumo.comprometidos, 1);
  assert.equal(resultado.resumo.reservadosPostIt, 1);
  assert.equal(resultado.resumo.publicados, 1);
  assert.equal(resultado.resumo.reaproveitaveis, 1);

  // Cobertura global: 2 prontosLivres / 4 metaSemanal = 0.5; potencial: (2 + 2) / 4 = 1
  assert.equal(resultado.coberturaRealSemanas, 0.5);
  assert.equal(resultado.coberturaPotencialSemanas, 1);

  // Agrupamentos hierárquicos
  assert.equal(resultado.porFamilia['fam-1']?.buckets.totalAtivos, 10);
  assert.equal(resultado.porSerie['ser-1']?.buckets.totalAtivos, 10);
  assert.equal(resultado.porQuadro['qua-1']?.buckets.totalAtivos, 2);
  // Cobertura da série ser-1 (meta 2/sem): 2 prontosLivres / 2 = 1; potencial: (2+2)/2 = 2
  assert.equal(resultado.porSerie['ser-1']?.coberturaRealSemanas, 1);
  assert.equal(resultado.porSerie['ser-1']?.coberturaPotencialSemanas, 2);
  assert.equal(resultado.porPilar['pil-1']?.buckets.totalAtivos, 10);
  assert.equal(resultado.porFuncao['aprofundar']?.buckets.totalAtivos, 10);
  assert.equal(resultado.porEnergia['média']?.buckets.totalAtivos, 10);
}

testContaProntoSemDataDeReferencia();
testSeparaIneditosEReaproveitar();
testTextoNaoInventaAlvo();
testRotuloCapacidade();
testDestinosSemDataNaoRemovemDoEstoqueLivre();
testEstaProntoParaPublicarPorFormato();
testAnalisarEstoqueCompleto();

console.log('estoque tests passed');
