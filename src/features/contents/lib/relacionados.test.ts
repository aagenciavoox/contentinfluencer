import assert from 'node:assert/strict';
import {
  TIPOS_DERIVACAO,
  arvoreDeRelacionados,
  dependenciaDePublicacaoPendente,
  ehVersaoSubstituida,
} from './relacionados.ts';

function testTiposDerivacaoLabels() {
  assert.equal(TIPOS_DERIVACAO.derivado.label, 'Derivado');
  assert.equal(TIPOS_DERIVACAO.recorte.label, 'Recorte');
  assert.equal(TIPOS_DERIVACAO.adaptacao.label, 'Adaptação');
  assert.equal(TIPOS_DERIVACAO.continuacao.label, 'Continuação');
  assert.equal(TIPOS_DERIVACAO['nova-versao'].label, 'Nova versão');
  assert.equal(TIPOS_DERIVACAO['nova-versao'].eVersao, true);
  assert.equal(TIPOS_DERIVACAO.recorte.eVersao, false);
}

function testArvoreDistingueDerivadosEVersoes() {
  const contents = [
    { id: 'c1', title: 'Vídeo original', status: 'Roteiro', createdAt: '2026-05-01T10:00:00.000Z', deletedAt: null },
    { id: 'c2', title: 'Recorte do gancho', status: 'Ideia', origemConteudoId: 'c1', tipoDerivacao: 'recorte', createdAt: '2026-05-02T10:00:00.000Z', deletedAt: null },
    { id: 'c3', title: 'Adaptação carrossel', status: 'Roteiro', origemConteudoId: 'c1', tipoDerivacao: 'adaptacao', createdAt: '2026-05-03T10:00:00.000Z', deletedAt: null },
    { id: 'v2', title: 'Vídeo v2', status: 'Roteiro', origemConteudoId: 'c1', tipoDerivacao: 'nova-versao', createdAt: '2026-05-04T10:00:00.000Z', deletedAt: null },
    { id: 'v3', title: 'Vídeo v3', status: 'Edição', origemConteudoId: 'v2', tipoDerivacao: 'nova-versao', createdAt: '2026-05-05T10:00:00.000Z', deletedAt: null },
    { id: 'v4-del', title: 'Vídeo v4 excluído', status: 'Ideia', origemConteudoId: 'v3', tipoDerivacao: 'nova-versao', createdAt: '2026-05-06T10:00:00.000Z', deletedAt: '2026-05-06T11:00:00.000Z' },
  ];

  const arvoreOriginal = arvoreDeRelacionados('c1', contents);
  assert.equal(arvoreOriginal.origem, null);
  assert.deepEqual(arvoreOriginal.derivados.map(d => d.id), ['c2', 'c3']);
  assert.deepEqual(arvoreOriginal.versoes.map(v => v.id), ['v2', 'v3']);
  assert.equal(arvoreOriginal.versaoAtual?.id, 'v3');
  assert.equal(arvoreOriginal.versaoVigente?.id, 'v3');
  assert.equal(arvoreOriginal.ehVersaoVigente, false);

  // Versões antigas (c1 e v2) são substituídas; v3 e derivados independentes não são
  assert.equal(ehVersaoSubstituida('c1', contents), true);
  assert.equal(ehVersaoSubstituida('v2', contents), true);
  assert.equal(ehVersaoSubstituida('v3', contents), false);
  assert.equal(ehVersaoSubstituida('c2', contents), false);

  // Inspecionando a partir da versão vigente v3
  const arvoreV3 = arvoreDeRelacionados('v3', contents);
  assert.equal(arvoreV3.origem?.id, 'v2');
  assert.equal(arvoreV3.versaoAtual?.id, 'v3');
  assert.equal(arvoreV3.ehVersaoVigente, true);
}

function testDependenciaDePublicacaoPendente() {
  const contents = [
    { id: 'orig-rascunho', title: 'Episódio 1', status: 'Roteiro', postedAt: null, deletedAt: null },
    { id: 'orig-publicado', title: 'Episódio 0', status: 'Publicado', postedAt: '2026-05-01T10:00:00.000Z', deletedAt: null },
    { id: 'orig-excluido', title: 'Deletado', status: 'Roteiro', postedAt: null, deletedAt: '2026-05-02T10:00:00.000Z' },
  ];

  // Ter origemConteudoId SEM dependeDaOrigem === true NÃO bloqueia
  assert.deepEqual(
    dependenciaDePublicacaoPendente(
      { id: 'recorte', origemConteudoId: 'orig-rascunho', dependeDaOrigem: false },
      contents,
    ),
    { pendente: false },
  );
  assert.deepEqual(
    dependenciaDePublicacaoPendente(
      { id: 'recorte-sem-flag', origemConteudoId: 'orig-rascunho' },
      contents,
    ),
    { pendente: false },
  );

  // Com dependeDaOrigem === true e origem ainda não publicada -> pendente!
  assert.deepEqual(
    dependenciaDePublicacaoPendente(
      { id: 'cont-1', origemConteudoId: 'orig-rascunho', dependeDaOrigem: true },
      contents,
    ),
    { pendente: true, origemTitulo: 'Episódio 1' },
  );

  // Origem já publicada -> liberado!
  assert.deepEqual(
    dependenciaDePublicacaoPendente(
      { id: 'cont-2', origemConteudoId: 'orig-publicado', dependeDaOrigem: true },
      contents,
    ),
    { pendente: false },
  );

  // Origem excluída não trava eternamente
  assert.deepEqual(
    dependenciaDePublicacaoPendente(
      { id: 'cont-3', origemConteudoId: 'orig-excluido', dependeDaOrigem: true },
      contents,
    ),
    { pendente: false },
  );
}

const tests: Array<[string, () => void]> = [
  ['TIPOS_DERIVACAO expõe rótulos e marca nova-versao corretamente', testTiposDerivacaoLabels],
  ['arvoreDeRelacionados distingue derivados independentes de versões e identifica versão vigente', testArvoreDistingueDerivadosEVersoes],
  ['dependenciaDePublicacaoPendente só bloqueia quando dependeDaOrigem === true e origem não publicada', testDependenciaDePublicacaoPendente],
];

for (const [name, fn] of tests) {
  fn();
  console.log(`ok - ${name}`);
}
