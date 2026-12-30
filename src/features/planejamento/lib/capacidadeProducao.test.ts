import assert from 'node:assert/strict';
import {
  calcularCapacidadeProducao,
  pontosDeEnergia,
  type CapacidadeContent,
  type CapacidadeSettings,
} from './capacidadeProducao.ts';

const SEMANA = { inicio: '2026-06-01', fim: '2026-06-07' }; // 2026-06-01 = segunda (ISO 1)

function testPontosDeEnergia() {
  assert.equal(pontosDeEnergia('baixa'), 1);
  assert.equal(pontosDeEnergia('média'), 2);
  assert.equal(pontosDeEnergia('media'), 2);
  assert.equal(pontosDeEnergia('alta'), 3);
  assert.equal(pontosDeEnergia(null), null);
  assert.equal(pontosDeEnergia(undefined), null);
}

function testSeparaProducaoEDistribuicaoESemEstimativa() {
  const settings: CapacidadeSettings = {
    diasGravacao: [2, 4], // terça (02/06) e quinta (04/06)
    limiteGravacoesDia: 2,
    gravacaoMetaSemanal: 4,
  };

  const contents: CapacidadeContent[] = [
    // 1 vídeo já gravado e pronto em 3 plataformas = 0 esforço extra de gravação!
    {
      id: 'dist-1',
      title: 'Vídeo pronto multi-rede',
      status: 'Edição',
      recordedAt: '2026-05-20T10:00:00Z',
      edicaoConcluidaEm: '2026-05-21T10:00:00Z',
      publishDate: '2026-06-02',
      plataformas: [
        { id: 'p1', contentId: 'dist-1', platformId: 'ig', legenda: '', hashtags: '', publishDate: '2026-06-02', publicationKind: 'post', status: 'programada' },
        { id: 'p2', contentId: 'dist-1', platformId: 'tt', legenda: '', hashtags: '', publishDate: '2026-06-03', publicationKind: 'post', status: 'programada' },
        { id: 'p3', contentId: 'dist-1', platformId: 'yt', legenda: '', hashtags: '', publishDate: '2026-06-04', publicationKind: 'post', status: 'programada' },
      ],
    },
    // 2 roteiros para gravar: 1 alta (3 pts) + 1 sem estimativa
    {
      id: 'prod-alta',
      title: 'Vídeo longo complexo',
      status: 'Roteiro',
      energiaNecessaria: 'alta',
      publishDate: '2026-06-04',
    },
    {
      id: 'prod-sem-est',
      title: 'Roteiro sem energia',
      status: 'Roteiro',
      energiaNecessaria: null,
      publishDate: '2026-06-05',
    },
  ];

  const res = calcularCapacidadeProducao({
    semana: SEMANA,
    contents,
    settings,
  });

  assert.equal(res.totalItensProducao, 2);
  // 3 pts (alta) + 2 pts (fallback conservador para item sem energia — nunca 0 silencioso)
  assert.equal(res.esforcoProducaoPontos, 5);
  assert.equal(res.esforcoDistribuicaoPontos, 0);
  assert.equal(res.totalPublicacoesDistribuicao, 3);
  assert.deepEqual(res.semEstimativa, { quantidade: 1, contentIds: ['prod-sem-est'] });
  assert.equal(res.sobrecarga, false);
  assert.ok(res.motivos.some(m => m.includes('sem estimativa de energia')));
}

function testModificadoresDisponibilidadeEPausaGravacao() {
  const settings: CapacidadeSettings = {
    diasGravacao: [2, 4],
    limiteGravacoesDia: 2,
    gravacaoMetaSemanal: 4,
  };
  const copiaSettings = JSON.stringify(settings);

  const pronta: CapacidadeContent = {
    id: 'pronta',
    status: 'Edição',
    recordedAt: '2026-05-25T10:00:00Z',
    edicaoConcluidaEm: '2026-05-26T10:00:00Z',
    publishDate: '2026-06-03',
  };

  // Pausa de gravação: capacidade 0, mas publicar estoque pronto continua permitido e sem sobrecarga!
  const pausa = calcularCapacidadeProducao({
    semana: SEMANA,
    contents: [pronta],
    settings,
    disponibilidade: 'pausa-gravacao',
  });
  assert.equal(pausa.capacidadeAjustadaItens, 0);
  assert.equal(pausa.permitePublicarEstoquePronto, true);
  assert.equal(pausa.sobrecarga, false);

  // Reduzida (0.6 * 4 = 2 itens, 4 pts) com 2 vídeos alta energia (6 pts) -> sobrecarga!
  const reduzida = calcularCapacidadeProducao({
    semana: SEMANA,
    settings,
    disponibilidade: 'reduzida',
    contents: [
      { id: 'v1', status: 'Roteiro', energiaNecessaria: 'alta', publishDate: '2026-06-02' },
      { id: 'v2', status: 'Roteiro', energiaNecessaria: 'alta', publishDate: '2026-06-04' },
    ],
  });
  assert.equal(reduzida.capacidadeAjustadaItens, 2);
  assert.equal(reduzida.capacidadePontosEnergia, 4);
  assert.equal(reduzida.sobrecarga, true);

  // Ampliada (1.3 * 4 = 5 itens)
  const ampliada = calcularCapacidadeProducao({
    semana: SEMANA,
    settings,
    disponibilidade: 'ampliada',
    contents: [],
  });
  assert.equal(ampliada.capacidadeAjustadaItens, 5);

  // Configurações permanentes preservadas
  assert.equal(JSON.stringify(settings), copiaSettings);
}

function testAgendaEPausaBloqueiamDiasGravacao() {
  const res = calcularCapacidadeProducao({
    semana: SEMANA,
    settings: {
      diasGravacao: [2, 4], // 2026-06-02 e 2026-06-04
      limiteGravacoesDia: 2,
    },
    compromissosAgenda: [{ date: '2026-06-02', diaInteiro: true, titulo: 'Viagem' }],
    pausas: [
      { id: 'p1', inicio: '2026-06-04', fim: '2026-06-04', escopo: 'gravacao', platformId: null, serieId: null, nota: 'Descanso' },
    ],
    contents: [
      { id: 'v1', status: 'Roteiro', energiaNecessaria: 'baixa', publishDate: '2026-06-05' },
    ],
  });

  assert.deepEqual(res.diasBloqueadosAgenda, ['2026-06-02']);
  assert.deepEqual(res.diasBloqueadosPausa, ['2026-06-04']);
  assert.deepEqual(res.diasGravacaoDisponiveis, []);
  assert.equal(res.capacidadeAjustadaItens, 0);
  assert.equal(res.sobrecarga, true);
}

testPontosDeEnergia();
testSeparaProducaoEDistribuicaoESemEstimativa();
testModificadoresDisponibilidadeEPausaGravacao();
testAgendaEPausaBloqueiamDiasGravacao();

console.log('capacidadeProducao tests passed');
