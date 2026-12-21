import assert from 'node:assert/strict';
import {
  sugerirGradeSemana,
  type PlanejamentoContent,
  type PlanejamentoSerie,
} from './sugerirGradeSemana.ts';

const SEMANA = { inicio: '2026-06-01', fim: '2026-06-07' };

function testRegrasDurasPreservadasENaoDuplica() {
  const contents: PlanejamentoContent[] = [
    // Publicação confirmada na terça
    {
      id: 'confirmado-1',
      title: 'Confirmado Terça',
      status: 'Edição',
      recordedAt: '2026-05-20T10:00:00Z',
      edicaoConcluidaEm: '2026-05-21T10:00:00Z',
      publishDate: '2026-06-02',
    },
    // Pronto livre
    {
      id: 'pronto-1',
      title: 'Pronto Livre',
      status: 'Edição',
      recordedAt: '2026-05-22T10:00:00Z',
      edicaoConcluidaEm: '2026-05-23T10:00:00Z',
      pilarId: 'p1',
      funcao: 'atrair',
    },
    // Vídeo em Edição sem recordedAt -> NÃO pode ser tratado como pronto!
    {
      id: 'incompleto-1',
      title: 'Vídeo sem gravação',
      status: 'Edição',
      recordedAt: null,
      edicaoConcluidaEm: '2026-05-23T10:00:00Z',
      formatoVisual: 'Reels',
    },
  ];

  const res = sugerirGradeSemana({
    modo: 'organizar-estoque',
    semana: SEMANA,
    hoje: '2026-06-01',
    contents,
    settings: { limiteSemanal: 5 },
    compromissosComerciais: [{ id: 'com-1', date: '2026-06-03', titulo: 'Publi Marca X' }],
    postIts: [{ id: 'pi-fix', date: '2026-06-04', texto: 'Lançamento', fixado: true }],
    pausas: [
      { id: 'pausa-seg', inicio: '2026-06-01', fim: '2026-06-01', escopo: 'publicacao', platformId: null, serieId: null, nota: 'Feriado' },
    ],
  });

  // 3 itens preservados: confirmado, comercial, post-it fixado
  assert.equal(res.itensPreservados.length, 3);
  assert.ok(res.itensPreservados.some(i => i.tipo === 'publicacao-confirmada' && i.data === '2026-06-02'));
  assert.ok(res.itensPreservados.some(i => i.tipo === 'compromisso-comercial' && i.data === '2026-06-03'));
  assert.ok(res.itensPreservados.some(i => i.tipo === 'post-it-fixado' && i.data === '2026-06-04'));

  // Apenas pronto-1 é sugerido (em 2026-06-05, pois 01 é pausa e 02/03/04 estão ocupados).
  // incompleto-1 NÃO entra como pronto no modo organizar-estoque!
  assert.equal(res.itensSugeridos.length, 1);
  assert.equal(res.itensSugeridos[0].contentId, 'pronto-1');
  assert.equal(res.itensSugeridos[0].origem, 'pronto');
  assert.equal(res.itensSugeridos[0].data, '2026-06-05');
  assert.ok(res.itensSugeridos[0].motivos.length > 0);
}

function testDependenciaOrigemSoQuandoTrue() {
  const contents: PlanejamentoContent[] = [
    // Origem sem data -> derivada dependente fica bloqueada
    { id: 'orig-1', title: 'Vídeo Longo Origem', status: 'Ideia' },
    {
      id: 'dep-true',
      title: 'Corte dependente',
      status: 'Edição',
      recordedAt: '2026-05-20T10:00:00Z',
      edicaoConcluidaEm: '2026-05-21T10:00:00Z',
      origemConteudoId: 'orig-1',
      dependeDaOrigem: true,
    },
    {
      id: 'dep-false',
      title: 'Corte independente',
      status: 'Edição',
      recordedAt: '2026-05-20T10:00:00Z',
      edicaoConcluidaEm: '2026-05-21T10:00:00Z',
      origemConteudoId: 'orig-1',
      dependeDaOrigem: false,
    },
  ];

  const res = sugerirGradeSemana({
    modo: 'organizar-estoque',
    semana: SEMANA,
    hoje: '2026-06-01',
    contents,
    settings: { limiteSemanal: 3 },
  });

  // dep-false entra normalmente; dep-true é bloqueado e gera conflito
  assert.deepEqual(res.itensSugeridos.map(i => i.contentId), ['dep-false']);
  assert.ok(res.conflitos.some(c => c.codigo === 'dependencia-origem' && c.contentId === 'dep-true'));
}

function testAlternanciaInteligenteERecomendacao() {
  const series: PlanejamentoSerie[] = [
    { id: 'fam-1', name: 'Literatura', parentId: null, tipoAgrupamento: 'familia' },
    {
      id: 'ser-x',
      name: 'Resenhas Rápidas',
      parentId: 'fam-1',
      tipoAgrupamento: 'serie',
      estadoEditorial: 'alternada',
      frequenciaRecomendada: 'Semanal',
      pilarPrincipalId: 'p1',
      funcaoPadrao: 'atrair',
    },
    {
      id: 'ser-y',
      name: 'Clube de Leitura',
      parentId: 'fam-1',
      tipoAgrupamento: 'serie',
      estadoEditorial: 'alternada',
      frequenciaRecomendada: 'Semanal',
      pilarPrincipalId: 'p1',
      funcaoPadrao: 'comunidade',
    },
  ];

  const contents: PlanejamentoContent[] = [
    // X publicada há 2 dias
    { id: 'pub-x', status: 'Publicado', postedAt: '2026-05-30T10:00:00Z', seriesId: 'ser-x' },
    // Y publicada há 28 dias
    { id: 'pub-y', status: 'Publicado', postedAt: '2026-05-04T10:00:00Z', seriesId: 'ser-y' },
    // 3 roteiros disponíveis para Y
    { id: 'rot-y1', title: 'Clube Ep 1', status: 'Roteiro', seriesId: 'ser-y', energiaNecessaria: 'baixa' },
    { id: 'rot-y2', title: 'Clube Ep 2', status: 'Roteiro', seriesId: 'ser-y', energiaNecessaria: 'baixa' },
    { id: 'rot-y3', title: 'Clube Ep 3', status: 'Roteiro', seriesId: 'ser-y', energiaNecessaria: 'baixa' },
    // 1 roteiro disponível para X
    { id: 'rot-x1', title: 'Resenha Ep 1', status: 'Roteiro', seriesId: 'ser-x', energiaNecessaria: 'baixa' },
  ];

  const res = sugerirGradeSemana({
    modo: 'planejar-semana',
    semana: SEMANA,
    hoje: '2026-06-01',
    series,
    contents,
    settings: { limiteSemanal: 2 },
  });

  // Emite alerta de alternância como recomendação (nunca como atraso!)
  assert.equal(res.alertasAlternancia.length, 1);
  assert.equal(res.alertasAlternancia[0].tipo, 'recomendacao');
  assert.equal(res.alertasAlternancia[0].serieDestaqueId, 'ser-y');
  assert.equal(res.alertasAlternancia[0].diasSemPublicar, 28);
  assert.equal(res.alertasAlternancia[0].roteirosDisponiveis, 3);
  assert.match(res.alertasAlternancia[0].mensagem, /28 dias/);
  assert.match(res.alertasAlternancia[0].mensagem, /3 roteiros disponíveis/);

  // Primeiro item sugerido prioriza ser-y pelo bônus de alternância inteligente
  assert.equal(res.itensSugeridos[0]?.serieId, 'ser-y');
}

function testLacunasENaoPreencheArtificialmenteEDeterminismo() {
  const series: PlanejamentoSerie[] = [
    {
      id: 'ser-fixa',
      name: 'Newsletter Vídeo',
      tipoAgrupamento: 'serie',
      estadoEditorial: 'fixa',
      frequenciaVezes: 1,
      frequenciaUnidade: 'semana',
      pilarPrincipalId: 'p1',
      funcaoPadrao: 'aprofundar',
      energiaPadrao: 'média',
    },
  ];

  // Nenhum conteúdo disponível -> cria apenas 1 lacuna para a série fixa, NÃO enche os 7 dias!
  const input = {
    modo: 'planejar-semana' as const,
    semana: SEMANA,
    hoje: '2026-06-01',
    series,
    contents: [] as PlanejamentoContent[],
    settings: { limiteSemanal: 5 },
  };

  const r1 = sugerirGradeSemana(input);
  const r2 = sugerirGradeSemana(input);

  assert.equal(r1.lacunas.length, 1);
  assert.equal(r1.lacunas[0].origem, 'lacuna');
  assert.equal(r1.lacunas[0].serieId, 'ser-fixa');
  assert.equal(r1.lacunas[0].funcao, 'aprofundar');
  assert.ok(r1.lacunas[0].motivos.length > 0);
  // Lacuna não é duplicada em itensSugeridos, e não preencheu os outros 4 espaços!
  assert.equal(r1.itensSugeridos.length, 0);
  // 100% determinístico
  assert.deepEqual(r1, r2);
}

function testPausaGravacaoSoAlocaEstoquePronto() {
  const contents: PlanejamentoContent[] = [
    {
      id: 'pronto-1',
      title: 'Pronto',
      status: 'Edição',
      recordedAt: '2026-05-20T10:00:00Z',
      edicaoConcluidaEm: '2026-05-21T10:00:00Z',
    },
    {
      id: 'roteiro-1',
      title: 'Precisa gravar',
      status: 'Roteiro',
      energiaNecessaria: 'alta',
    },
  ];

  const res = sugerirGradeSemana({
    modo: 'reorganizar',
    semana: SEMANA,
    hoje: '2026-06-01',
    contents,
    disponibilidade: 'pausa-gravacao',
    settings: { limiteSemanal: 3 },
  });

  assert.deepEqual(res.itensSugeridos.map(i => i.contentId), ['pronto-1']);
  assert.equal(res.resumoCapacidade.permitePublicarEstoquePronto, true);
  assert.equal(res.resumoCapacidade.sobrecarga, false);
}

testRegrasDurasPreservadasENaoDuplica();
testDependenciaOrigemSoQuandoTrue();
testAlternanciaInteligenteERecomendacao();
testLacunasENaoPreencheArtificialmenteEDeterminismo();
testPausaGravacaoSoAlocaEstoquePronto();

console.log('sugerirGradeSemana tests passed');
