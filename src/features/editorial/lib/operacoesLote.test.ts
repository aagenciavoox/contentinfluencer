import assert from 'node:assert/strict';
import {
  assinaturaRegistros,
  planejarReversaoSegura,
  simulacaoEstaDesatualizada,
  simularAtualizacaoEmLote,
} from './operacoesLote.ts';

function testAssinaturaRegistrosDeterministicaEDetectaStaleness() {
  const a = [
    { id: 'c2', updatedAt: '2026-05-01T10:00:00.000Z' },
    { id: 'c1', updatedAt: '2026-05-01T09:00:00.000Z' },
  ];
  const b = [
    { id: 'c1', updatedAt: '2026-05-01T09:00:00.000Z' },
    { id: 'c2', updatedAt: '2026-05-01T10:00:00.000Z' },
  ];

  // Ordem diferente gera a mesma assinatura
  assert.equal(assinaturaRegistros(a), assinaturaRegistros(b));

  // Qualquer mudança de updatedAt invalida a assinatura
  const alterado = [
    { id: 'c1', updatedAt: '2026-05-01T09:00:00.000Z' },
    { id: 'c2', updatedAt: '2026-05-01T10:05:00.000Z' },
  ];
  assert.notEqual(assinaturaRegistros(a), assinaturaRegistros(alterado));
  assert.equal(simulacaoEstaDesatualizada(assinaturaRegistros(a), b), false);
  assert.equal(simulacaoEstaDesatualizada(assinaturaRegistros(a), alterado), true);
}

function testSimularAtualizacaoEmLoteSemMutacaoENemHtmlDeRoteiro() {
  const contents = [
    {
      id: 'c1',
      title: 'Roteiro 1',
      status: 'Ideia',
      pilarId: 'p1',
      seriesId: null,
      script: '<p>Roteiro gigante que nunca deve entrar no snapshot</p>',
      updatedAt: '2026-05-01T10:00:00.000Z',
      deletedAt: null,
    },
    {
      id: 'c2',
      title: 'Roteiro 2 (congelado)',
      status: 'Publicado',
      pilarId: 'p1',
      seriesId: 's1',
      classificacaoCongeladaEm: '2026-04-01T10:00:00.000Z',
      updatedAt: '2026-05-01T10:00:00.000Z',
      deletedAt: null,
    },
    {
      id: 'c3',
      title: 'Excluído',
      status: 'Ideia',
      pilarId: 'p1',
      updatedAt: '2026-05-01T10:00:00.000Z',
      deletedAt: '2026-05-01T11:00:00.000Z',
    },
  ];
  const snapshotOriginal = structuredClone(contents);

  const preview = simularAtualizacaoEmLote({
    contents,
    ids: ['c1', 'c2', 'c3', 'c-inexistente'],
    patch: {
      pilarId: 'p2',
      status: 'Roteiro',
      script: '<p>Tentativa bloqueada</p>',
    },
    series: [{ id: 's1', name: 'Série 1', deletedAt: null }],
  });

  // Não mutou nada
  assert.deepEqual(contents, snapshotOriginal);

  // c1 mudou pilarId e status; c2 teve pilarId bloqueado por congelamento mas status mudou
  assert.equal(preview.afetadosCount, 2);
  const alt1 = preview.alteracoes.find(a => a.id === 'c1');
  assert.deepEqual(alt1?.antes, { pilarId: 'p1', status: 'Ideia' });
  assert.deepEqual(alt1?.depois, { pilarId: 'p2', status: 'Roteiro' });
  assert.equal('script' in (alt1?.antes ?? {}), false);
  assert.equal('script' in (alt1?.depois ?? {}), false);

  const alt2 = preview.alteracoes.find(a => a.id === 'c2');
  assert.deepEqual(alt2?.antes, { status: 'Publicado' });
  assert.deepEqual(alt2?.depois, { status: 'Roteiro' });

  // Conflitos esperados: campo_bloqueado (script), classificacao_congelada (c2.pilarId), excluido (c3), nao_encontrado
  const tipos = preview.conflitos.map(c => c.tipo).sort();
  assert.deepEqual(tipos, ['campo_bloqueado', 'classificacao_congelada', 'excluido', 'nao_encontrado']);

  // Assinatura reflete os registros ativos alvo (c1 e c2)
  assert.equal(preview.assinatura, assinaturaRegistros([contents[0]!, contents[1]!]));
}

function testPlanejarReversaoSeguraPreservaEdicoesPosteriores() {
  // Simula operação original que mudou pilarId ('p1' -> 'p2') e status ('Ideia' -> 'Roteiro') em c1 e c2
  const logEntry = {
    id: 'log-1',
    operacao: 'atualizacao_lote',
    executadoEm: '2026-05-01T12:00:00.000Z',
    snapshotAntes: [
      {
        id: 'c1',
        titulo: 'Roteiro 1',
        antes: { pilarId: 'p1', status: 'Ideia' },
        depois: { pilarId: 'p2', status: 'Roteiro' },
      },
      {
        id: 'c2',
        titulo: 'Roteiro 2',
        antes: { pilarId: 'p1', status: 'Ideia' },
        depois: { pilarId: 'p2', status: 'Roteiro' },
      },
      {
        id: 'c3',
        titulo: 'Removido depois',
        antes: { pilarId: 'p1' },
        depois: { pilarId: 'p2' },
      },
    ],
  };

  // Depois da operação:
  // - Em c1, a pessoa editou manualmente `status` para 'Edição', mas não mexeu em `pilarId`
  // - Em c2, ninguém mexeu (ambos os campos podem ser revertidos)
  // - c3 foi excluído
  const registrosAtuais = [
    { id: 'c1', title: 'Roteiro 1', pilarId: 'p2', status: 'Edição', updatedAt: '2026-05-02T10:00:00.000Z', deletedAt: null },
    { id: 'c2', title: 'Roteiro 2', pilarId: 'p2', status: 'Roteiro', updatedAt: '2026-05-01T12:00:00.000Z', deletedAt: null },
    { id: 'c3', title: 'Removido depois', pilarId: 'p2', updatedAt: '2026-05-02T11:00:00.000Z', deletedAt: '2026-05-02T11:00:00.000Z' },
  ];

  const plano = planejarReversaoSegura({ logEntry, registrosAtuais });

  // c1 reverte APENAS pilarId; c2 reverte pilarId e status
  assert.equal(plano.revertidos.length, 2);
  assert.deepEqual(plano.revertidos[0], {
    id: 'c1',
    titulo: 'Roteiro 1',
    patch: { pilarId: 'p1' },
    camposRevertidos: ['pilarId'],
  });
  assert.deepEqual(plano.revertidos[1], {
    id: 'c2',
    titulo: 'Roteiro 2',
    patch: { pilarId: 'p1', status: 'Ideia' },
    camposRevertidos: ['pilarId', 'status'],
  });

  // Edição posterior em c1.status foi preservada e reportada
  assert.equal(plano.ignoradosPorEdicaoPosterior.length, 1);
  assert.deepEqual(plano.ignoradosPorEdicaoPosterior[0], {
    id: 'c1',
    titulo: 'Roteiro 1',
    campo: 'status',
    valorAntes: 'Ideia',
    valorEsperadoAposOperacao: 'Roteiro',
    valorAtual: 'Edição',
  });

  // c3 excluído entra em conflitos
  assert.equal(plano.conflitos.length, 1);
  assert.equal(plano.conflitos[0]?.id, 'c3');
  assert.equal(plano.conflitos[0]?.tipo, 'excluido');
}

const tests: Array<[string, () => void]> = [
  ['assinaturaRegistros é determinística e detecta defasagem', testAssinaturaRegistrosDeterministicaEDetectaStaleness],
  ['simularAtualizacaoEmLote gera prévia sem mutação e bloqueia HTML do roteiro', testSimularAtualizacaoEmLoteSemMutacaoENemHtmlDeRoteiro],
  ['planejarReversaoSegura reverte apenas campos não editados posteriormente', testPlanejarReversaoSeguraPreservaEdicoesPosteriores],
];

for (const [name, fn] of tests) {
  fn();
  console.log(`ok - ${name}`);
}
