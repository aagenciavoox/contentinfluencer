import assert from 'node:assert/strict';
import {
  aceitaNovasIdeias,
  chaveDoRodizio,
  comEstado,
  conflitosDePausa,
  entraNaCobranca,
  entraNasSugestoes,
  estadoDaSerie,
  geraPendencia,
  membrosDoRodizio,
  modoDaSerie,
  recortarPeloEstado,
  retomadaChegou,
  serieNaGrade,
  serieOperacional,
  situacaoDaSerie,
  situacaoEfetiva,
  textoDoEstado,
} from './estadoEditorial.ts';

// Banco sem a coluna: deduz pelo status antigo
{
  assert.equal(estadoDaSerie({ ativa: true }), 'fixa');
  assert.equal(estadoDaSerie({ status: 'rascunho', ativa: false }), 'experimental');
  assert.equal(estadoDaSerie({ status: 'arquivada', ativa: false }), 'encerrada');
  assert.equal(estadoDaSerie({ estadoEditorial: 'pausada', ativa: false }), 'pausada');
}

// Só fixa, alternada e em temporada geram pendência
{
  assert.equal(geraPendencia({ estadoEditorial: 'fixa' }), true);
  assert.equal(geraPendencia({ estadoEditorial: 'alternada' }), true);
  for (const estado of ['sob-demanda', 'experimental', 'pausada', 'encerrada'] as const) {
    assert.equal(geraPendencia({ estadoEditorial: estado }), false, estado);
  }
  assert.equal(serieNaGrade({ estadoEditorial: 'experimental' }), false);
  assert.equal(serieOperacional({ estadoEditorial: 'sob-demanda' }), true);
  assert.equal(serieOperacional({ estadoEditorial: 'pausada' }), false);
}

// Em temporada cobra só dentro do período
{
  const serie = { estadoEditorial: 'em-temporada' as const, estadoInicio: '2027-01-01', estadoFim: '2027-02-28' };
  assert.equal(geraPendencia(serie, { inicio: '2026-12-01', fim: '2026-12-31' }), false);
  assert.equal(geraPendencia(serie, { inicio: '2027-02-01', fim: '2027-02-28' }), true);
  assert.equal(geraPendencia(serie, { inicio: '2027-03-01', fim: '2027-03-31' }), false);
  assert.equal(geraPendencia(serie, undefined, '2027-01-15'), true);
  assert.deepEqual(
    recortarPeloEstado(serie, { inicio: '2026-12-15', termino: null }),
    { inicio: '2027-01-01', termino: '2027-02-28' },
  );
  assert.deepEqual(recortarPeloEstado(serie, null), { inicio: '2027-01-01', termino: '2027-02-28' });
  assert.equal(textoDoEstado(serie), 'Em temporada · 01/01–28/02');
}

// Pausada: retomar em só avisa
{
  const serie = { estadoEditorial: 'pausada' as const, retomarEm: '2027-02-10' };
  assert.equal(retomadaChegou(serie, '2027-02-09'), false);
  assert.equal(retomadaChegou(serie, '2027-02-10'), true);
  assert.equal(geraPendencia(serie), false);
  assert.equal(textoDoEstado(serie), 'Pausada · retomar em 10/02');
}

// Rodízio: alternadas do mesmo pai dividem a meta
{
  const series = [
    { id: 'b', name: 'B', parentId: 'f1', estadoEditorial: 'alternada' as const },
    { id: 'a', name: 'A', parentId: 'f1', estadoEditorial: 'alternada' as const },
    { id: 'c', name: 'C', parentId: 'f1', estadoEditorial: 'fixa' as const },
    { id: 'd', name: 'D', parentId: 'f2', estadoEditorial: 'alternada' as const },
  ];
  assert.deepEqual(membrosDoRodizio(series[0], series).map(item => item.id), ['a', 'b']);
  assert.deepEqual(membrosDoRodizio(series[2], series).map(item => item.id), ['c']);
}

// comEstado mantém status e ativa coerentes
{
  const base = { ativa: true, status: 'ativa' as const };
  assert.deepEqual(comEstado(base, 'pausada'), { ativa: false, status: 'arquivada', estadoEditorial: 'pausada' });
  assert.deepEqual(comEstado(base, 'experimental'), { ativa: true, status: 'ativa', estadoEditorial: 'experimental' });
}

// Modo de participação × Situação + compatibilidade com legado
{
  assert.equal(modoDaSerie({ estadoEditorial: 'fixa' }), 'recorrente');
  assert.equal(modoDaSerie({ estadoEditorial: 'experimental' }), 'sob-demanda');
  assert.equal(modoDaSerie({ estadoEditorial: 'em-temporada' }), 'recorrente');
  assert.equal(modoDaSerie({ estadoEditorial: 'alternada' }), 'alternada');
  assert.equal(modoDaSerie({ estadoEditorial: 'sob-demanda' }), 'sob-demanda');
  assert.equal(modoDaSerie({ modoParticipacao: 'alternada', situacao: 'pausada' }), 'alternada');

  assert.equal(situacaoDaSerie({ estadoEditorial: 'pausada' }), 'pausada');
  assert.equal(situacaoDaSerie({ estadoEditorial: 'encerrada' }), 'arquivada');
  assert.equal(situacaoDaSerie({ estadoEditorial: 'fixa' }), 'ativa');
  assert.equal(situacaoDaSerie({ situacao: 'pausada', modoParticipacao: 'recorrente' }), 'pausada');
}

// Auto-retomada na situação efetiva + ideias + cobrança + sugestões
{
  const pausadaComRetomada = { modoParticipacao: 'recorrente' as const, situacao: 'pausada' as const, retomarEm: '2027-02-10' };
  assert.equal(situacaoEfetiva(pausadaComRetomada, '2027-02-09'), 'pausada');
  assert.equal(situacaoEfetiva(pausadaComRetomada, '2027-02-10'), 'ativa');
  assert.equal(entraNasSugestoes(pausadaComRetomada, '2027-02-09'), false);
  assert.equal(entraNasSugestoes(pausadaComRetomada, '2027-02-10'), true);
  assert.equal(entraNaCobranca(pausadaComRetomada, undefined, '2027-02-09'), false);
  assert.equal(entraNaCobranca(pausadaComRetomada, undefined, '2027-02-10'), true);

  // Pausada ainda aceita novas ideias; arquivada não
  assert.equal(aceitaNovasIdeias(pausadaComRetomada), true);
  assert.equal(aceitaNovasIdeias({ situacao: 'ativa' }), true);
  assert.equal(aceitaNovasIdeias({ situacao: 'arquivada' }), false);
  assert.equal(aceitaNovasIdeias({ estadoEditorial: 'encerrada' }), false);

  // Sob demanda ativa entra nas sugestões mas não entra na cobrança
  const sobDemanda = { modoParticipacao: 'sob-demanda' as const, situacao: 'ativa' as const };
  assert.equal(entraNasSugestoes(sobDemanda, '2027-02-10'), true);
  assert.equal(entraNaCobranca(sobDemanda, undefined, '2027-02-10'), false);
}

// Eliminação do rodizio:raiz: alternada sem família retorna null e []
{
  assert.equal(chaveDoRodizio({ parentId: null }), null);
  assert.equal(chaveDoRodizio({ parentId: '' }), null);
  assert.equal(chaveDoRodizio({ parentId: 'fam-1' }), 'rodizio:fam-1');

  const soltas = [
    { id: 's1', name: 'Solta 1', parentId: null, modoParticipacao: 'alternada' as const },
    { id: 's2', name: 'Solta 2', parentId: null, modoParticipacao: 'alternada' as const },
  ];
  assert.deepEqual(membrosDoRodizio(soltas[0], soltas), []);
}

// Conflitos de pausa: avisa sem cancelar
{
  const contents = [
    { id: 'c1', title: 'Ep 1', serieId: 's1', scheduledDate: '2027-03-05', status: 'agendado' },
    { id: 'c2', title: 'Ep fora', serieId: 's1', scheduledDate: '2027-03-20', status: 'agendado' },
    { id: 'c3', title: 'Outra série', serieId: 's2', scheduledDate: '2027-03-06', status: 'agendado' },
    { id: 'c4', title: 'Cancelado', serieId: 's1', scheduledDate: '2027-03-07', status: 'cancelado' },
    {
      id: 'c5',
      title: 'Pub na pausa',
      serieId: 's1',
      publications: [{ platformId: 'ig', scheduledDate: '2027-03-08', status: 'agendado' }],
    },
  ];
  const agenda = [
    { id: 'a1', title: 'Gravação Ep 1', serieId: 's1', date: '2027-03-04', status: 'pendente' },
    { id: 'a2', title: 'Fora da pausa', serieId: 's1', date: '2027-03-25', status: 'pendente' },
  ];
  const conflitos = conflitosDePausa('s1', '2027-03-01', '2027-03-10', contents, agenda);
  assert.deepEqual(conflitos.map(c => `${c.tipo}:${c.id}:${c.data}`), [
    'compromisso:a1:2027-03-04',
    'conteudo:c1:2027-03-05',
    'conteudo:c5:2027-03-08',
  ]);
  // Não muta nem cancela os itens originais
  assert.equal(contents[0].status, 'agendado');
  assert.equal(agenda[0].status, 'pendente');
}
