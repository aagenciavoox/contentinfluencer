import assert from 'node:assert/strict';
import {
  conteudosRelacionadosAObra,
  obrasPorPotencialEditorial,
  obrasSemConteudo,
  sugerirTemasDasObras,
  usosDaAnotacao,
} from './sugestoesObra.ts';

function testSugerirTemasDasObras() {
  const obras = [
    {
      id: 'obra-1',
      titulo: 'Duna',
      generos: ['Ficção Científica', { id: 'g2', nome: 'Clássicos' }],
      ficha: { tagsPersonalizadas: ['distopia', 'Épico'] },
    },
    {
      id: 'obra-2',
      titulo: '1984',
      generos: ['Ficcao Cientifica'], // duplicata sem acento
      tagsPersonalizadas: ['Política', 'Distopia'],
    },
  ];
  const temasExistentes = [
    { id: 't-fc', nome: 'Ficção Científica' },
    { id: 't-pol', nome: 'Política' },
    { id: 't-cla', nome: 'Clássicos' },
  ];

  // 't-cla' (por ID) e 'epico' (por nome sem acento) já estão no conteúdo
  const sugestoes = sugerirTemasDasObras(obras, temasExistentes, ['t-cla', 'epico']);

  assert.deepEqual(sugestoes, [
    { label: 'Ficção Científica', temaIdExistente: 't-fc', origemObraTitulo: 'Duna' },
    { label: 'distopia', origemObraTitulo: 'Duna' },
    { label: 'Política', temaIdExistente: 't-pol', origemObraTitulo: '1984' },
  ]);
}

function testConteudosRelacionadosAObraEAvisoRepeticao() {
  const ref = '2026-05-20T12:00:00.000Z';
  const contents = [
    { id: 'c1', title: 'Resenha de Duna', status: 'Publicado', bibliotecaItemId: 'obra-1', postedAt: '2026-05-15T10:00:00.000Z', deletedAt: null },
    { id: 'c2', title: 'Top 5 Sci-fi', status: 'Roteiro', bibliotecaItemId: null, livroIds: ['obra-1', 'obra-2'], updatedAt: '2026-05-18T10:00:00.000Z', deletedAt: null },
    { id: 'c3', title: 'Corte antigo', status: 'Gravado', bibliotecaItemId: 'obra-1', postedAt: '2026-01-01T10:00:00.000Z', deletedAt: null },
    { id: 'c4', title: 'Excluído', status: 'Ideia', bibliotecaItemId: 'obra-1', updatedAt: '2026-05-19T10:00:00.000Z', deletedAt: '2026-05-19T11:00:00.000Z' },
  ];

  const resultado = conteudosRelacionadosAObra('obra-1', contents, { referencia: ref, janelaDias: 30 });
  assert.equal(resultado.total, 3);
  assert.deepEqual(resultado.conteudos.map(c => c.id), ['c1', 'c2', 'c3']);
  assert.deepEqual(Object.keys(resultado.porEtapa).sort(), ['Edição', 'Publicado', 'Roteiro']);
  assert.equal(resultado.recentesCount, 2);
  assert.equal(resultado.avisoRepeticao.ativo, true);
  assert.ok(resultado.avisoRepeticao.mensagem?.includes('2 conteúdos recentes'));

  const obra2 = conteudosRelacionadosAObra('obra-2', contents, { referencia: ref, janelaDias: 30 });
  assert.equal(obra2.total, 1);
  assert.equal(obra2.avisoRepeticao.ativo, false);
  assert.equal(obra2.avisoRepeticao.mensagem, null);
}

function testObrasSemConteudoEPotencialEditorial() {
  const obras = [
    { id: 'o1', titulo: 'Duna', status: 'Lido', potencialConteudo: 5, generos: ['Ficção Científica'], ficha: { tagsPersonalizadas: ['favorito'] }, deletedAt: null },
    { id: 'o2', titulo: 'Fundação', status: 'Lido', potencialConteudo: 5, generos: ['Ficção Científica'], ficha: { tagsPersonalizadas: ['favorito'] }, deletedAt: null },
    { id: 'o3', titulo: 'Dom Casmurro', status: 'Lendo', potencialConteudo: 3, generos: ['Clássico'], ficha: { tagsPersonalizadas: ['nacional'] }, deletedAt: null },
    { id: 'o4', titulo: 'Deletado', status: 'Lido', potencialConteudo: 5, generos: ['Ficção Científica'], deletedAt: '2026-05-01T00:00:00.000Z' },
  ];
  const contents = [
    { id: 'c1', title: 'Resenha de Duna', status: 'Publicado', bibliotecaItemId: 'o1', deletedAt: null },
  ];

  const semConteudo = obrasSemConteudo(obras, contents);
  assert.deepEqual(semConteudo.map(o => o.id), ['o2', 'o3']);

  // Ordenação: mesmo potencial (5), quem não tem conteúdo ('o2') vem antes de quem já tem ('o1')
  const ordenadas = obrasPorPotencialEditorial(obras, contents);
  assert.deepEqual(ordenadas.map(item => item.obra.id), ['o2', 'o1', 'o3']);
  assert.equal(ordenadas[0]?.semConteudo, true);
  assert.equal(ordenadas[1]?.conteudosVinculadosCount, 1);

  // Filtros combinados (tag + gênero + status + potencial mínimo)
  const filtradas = obrasPorPotencialEditorial(obras, contents, {
    tag: 'FAVORITO',
    genero: 'ficcao cientifica',
    status: 'lido',
    potencialMinimo: 4,
    apenasSemConteudo: true,
  });
  assert.deepEqual(filtradas.map(item => item.obra.id), ['o2']);
}

function testUsosDaAnotacaoMN() {
  const contents = [
    { id: 'c1', title: 'Roteiro 1', status: 'Roteiro', deletedAt: null },
    { id: 'c2', title: 'Carrossel 2', status: 'Publicado', deletedAt: null },
    { id: 'c3', title: 'Apagado', status: 'Ideia', deletedAt: '2026-05-10T00:00:00.000Z' },
  ];
  const vinculos = [
    { anotacaoId: 'anot-1', conteudoId: 'c1', createdAt: '2026-05-01T00:00:00.000Z' },
    { anotacaoId: 'anot-1', conteudoId: 'c2', createdAt: '2026-05-05T00:00:00.000Z' },
    { anotacaoId: 'anot-1', conteudoId: 'c2', createdAt: '2026-05-05T00:00:00.000Z' }, // duplicado ignorado
    { anotacaoId: 'anot-1', conteudoId: 'c3', createdAt: '2026-05-06T00:00:00.000Z' }, // excluído ignorado
    { anotacaoId: 'anot-2', conteudoId: 'c1', createdAt: '2026-05-02T00:00:00.000Z' },
  ];

  const uso1 = usosDaAnotacao('anot-1', vinculos, contents);
  assert.equal(uso1.disponivelParaReuso, true);
  assert.equal(uso1.jaUsada, true);
  assert.equal(uso1.totalUsos, 2);
  assert.deepEqual(uso1.conteudos.map(u => u.conteudoId), ['c1', 'c2']);

  const usoLivre = usosDaAnotacao('anot-sem-uso', vinculos, contents);
  assert.equal(usoLivre.disponivelParaReuso, true);
  assert.equal(usoLivre.jaUsada, false);
  assert.equal(usoLivre.totalUsos, 0);
}

const tests: Array<[string, () => void]> = [
  ['sugerirTemasDasObras coleta gêneros/tags sem copiar automaticamente', testSugerirTemasDasObras],
  ['conteudosRelacionadosAObra agrupa por etapa e alerta repetição', testConteudosRelacionadosAObraEAvisoRepeticao],
  ['obrasSemConteudo e obrasPorPotencialEditorial filtram e ordenam corretamente', testObrasSemConteudoEPotencialEditorial],
  ['usosDaAnotacao suporta reuso M:N mantendo anotação sempre disponível', testUsosDaAnotacaoMN],
];

for (const [name, fn] of tests) {
  fn();
  console.log(`ok - ${name}`);
}
