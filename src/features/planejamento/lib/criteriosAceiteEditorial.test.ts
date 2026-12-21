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
  type ObraBibliotecaRef,
  type RelacaoTema,
  type TemaNoGrafo,
} from '../../editorial/lib/diversidadeTematica.ts';
import {
  focosVigentesNaJanela,
  type FocoEditorial,
} from '../../editorial/lib/focosEditoriais.ts';
import { canAdvanceToRecording } from '../../contents/lib/contentPipeline.ts';
import { periodoQuatroSemanas } from './periodoPlanejamento.ts';
import { sugerirGradeSemana, type PlanejamentoContent, type PlanejamentoPostIt } from './sugerirGradeSemana.ts';
import { simularCenarios, sugerirGradeMultiSemana } from './sugerirGradeMultiSemana.ts';

// 1 & 2. Série com 6 quadros e meta de 2/sem cumpre meta com qualquer combinação de quadros;
// quadro ausente por meses nunca gera pendência.
{
  const seriePrincipal = {
    id: 'ser-fantasia',
    name: 'Fantasia',
    parentId: null,
    tipoAgrupamento: 'serie',
    ativa: true,
    acompanharContinuidade: true,
    frequenciaVezes: 2,
    frequenciaUnidade: 'semana',
  } as unknown as SerieDaApuracao;
  const quadros = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'].map(id => ({
    id,
    name: `Quadro ${id}`,
    parentId: 'ser-fantasia',
    tipoAgrupamento: 'quadro',
    ativa: true,
  })) as unknown as SerieDaApuracao[];
  const series = [seriePrincipal, ...quadros];
  const semana = { inicio: '2026-12-21', fim: '2026-12-27' };
  const itens: ItemDaApuracao[] = [
    { id: 'e1', contentId: 'e1', serieId: 'q2', data: '2026-12-22', tipo: 'post', realizada: true, postItId: null, etapa: 'publicado' } as unknown as ItemDaApuracao,
    { id: 'e2', contentId: 'e2', serieId: 'q5', data: '2026-12-25', tipo: 'post', realizada: true, postItId: null, etapa: 'publicado' } as unknown as ItemDaApuracao,
  ];
  const apuracaoSerie = apurarSerie({ serie: seriePrincipal, series, itens, periodo: semana, limitePorSemana: 2 });
  assert.equal(apuracaoSerie.noPeriodo.episodios, 2, '2 episódios em quadros distintos cumprem meta da série');
  const apuracaoQuadroAusente = apurarSerie({ serie: quadros[0], series, itens: [], periodo: { inicio: '2026-06-01', fim: '2026-12-27' } });
  assert.equal(apuracaoQuadroAusente.situacao.tipo, 'sob-demanda', 'quadro ausente por meses não gera pendência');
}

// 3. Quadro recebe foco temporário e retorna automaticamente ao habitual após término
{
  const foco: FocoEditorial = {
    id: 'foco-q1',
    nome: 'Especial de Dezembro',
    alvoTipo: 'quadro',
    alvoId: 'q1',
    inicio: '2026-12-01',
    fim: '2026-12-14',
    status: 'ativo',
    frequenciaDesejada: 1,
    frequenciaUnidade: 'semana',
    ocupaVagaSeriePai: true,
  };
  assert.equal(focosVigentesNaJanela([foco], { inicio: '2026-12-07', fim: '2026-12-13' }).length, 1);
  assert.equal(focosVigentesNaJanela([foco], { inicio: '2026-12-15', fim: '2026-12-21' }).length, 0);
}

// 4, 5, 6, 7, 9. Série fixa às terças, não-soma de obrigações, quinzenal na virada do mês,
// metas 5/9/12 com finais de semana opcionais, e YouTube longo != Shorts
{
  const compTerca: CompromissoEditorial = {
    id: 'c-terca',
    nome: 'Terça Fixa',
    serieId: 'ser-terca',
    diasSemana: [2],
    frequenciaVezes: 1,
    frequenciaUnidade: 'semana',
    obrigatoriedade: 'obrigatorio',
  };
  const compYtLongo: CompromissoEditorial = {
    id: 'c-yt-longo',
    nome: 'YouTube Longo Quinzenal',
    platformId: 'yt',
    formato: 'video-longo',
    frequenciaVezes: 1,
    frequenciaUnidade: 'quinzena',
    dataReferencia: '2026-12-21',
  };

  // Sem conteúdo: terça gera exatamente 1 vaga
  assert.equal(
    projetarVagasCompromissos({ compromissos: [compTerca], itensNaGrade: [], inicio: '2026-12-21', fim: '2026-12-27' }).length,
    1,
  );

  // Com 1 episódio na terça: atende série fixa + regra diária de terça simultaneamente
  const epTerca = {
    id: 'ep-t',
    contentId: 'ep-t',
    data: '2026-12-22',
    serieId: 'ser-terca',
    destinos: [
      { platformId: 'ig', formato: 'reels' },
      { platformId: 'tt', formato: 'short' },
      { platformId: 'yt', formato: 'short' },
    ],
  };
  assert.equal(
    projetarVagasCompromissos({ compromissos: [compTerca], itensNaGrade: [epTerca], inicio: '2026-12-21', fim: '2026-12-27' }).length,
    0,
  );
  // Short no YouTube não satisfaz YouTube longo!
  assert.equal(
    projetarVagasCompromissos({ compromissos: [compYtLongo], itensNaGrade: [epTerca], inicio: '2026-12-21', fim: '2026-12-27' }).length,
    1,
  );
  // Quinzenal mantém alternância na virada do mês
  assert.equal(diaNaSemanaAtivaQuinzena('2026-12-23', '2026-12-21'), true);
  assert.equal(diaNaSemanaAtivaQuinzena('2026-12-30', '2026-12-21'), false);
  assert.equal(diaNaSemanaAtivaQuinzena('2027-01-06', '2026-12-21'), true);

  // 8. Mesmo vídeo em 3 plataformas = 1 produção no dia (deduplicado por contentId)
  const regras: RegrasDiasSemana = {
    1: { tipo: 'obrigatorio', minimo: 1, desejado: 2, maximo: 2 },
    2: { tipo: 'obrigatorio', minimo: 1, desejado: 2, maximo: 2 },
    3: { tipo: 'obrigatorio', minimo: 1, desejado: 2, maximo: 2 },
    4: { tipo: 'obrigatorio', minimo: 1, desejado: 2, maximo: 2 },
    5: { tipo: 'obrigatorio', minimo: 1, desejado: 1, maximo: 2 },
    6: { tipo: 'opcional', minimo: 0, desejado: 0, maximo: 1 },
    0: { tipo: 'opcional', minimo: 0, desejado: 0, maximo: 1 },
  };
  const aval = avaliarRegrasDiarias({ inicio: '2026-12-21', fim: '2026-12-27', regras, itensNaGrade: [epTerca] });
  assert.equal(aval.find(d => d.data === '2026-12-22')?.totalNoDia, 1, '1 vídeo em 3 plataformas = 1 produção');
  assert.equal(aval.find(d => d.data === '2026-12-26')?.atendido, true, 'sábado opcional');
  assert.equal(aval.find(d => d.data === '2026-12-27')?.atendido, true, 'domingo opcional');
}

// 10 & 11. Séries diferentes sobre o mesmo autor detectadas; menção incidental tem peso 0
{
  const temas: TemaNoGrafo[] = [
    { id: 't-autor', nome: 'Brandon Sanderson', categoria: 'autor' },
    { id: 't-l1', nome: 'O Império Final', categoria: 'livro', bibliotecaItemId: 'l1' },
    { id: 't-l2', nome: 'O Caminho dos Reis', categoria: 'livro', bibliotecaItemId: 'l2' },
  ];
  const relacoes: RelacaoTema[] = [
    { temaOrigemId: 't-l1', temaDestinoId: 't-autor', tipoRelacao: 'criado_por' },
    { temaOrigemId: 't-l2', temaDestinoId: 't-autor', tipoRelacao: 'criado_por' },
  ];
  const obras: ObraBibliotecaRef[] = [
    { id: 'l1', titulo: 'O Império Final', autorDiretor: 'Brandon Sanderson' },
    { id: 'l2', titulo: 'O Caminho dos Reis', autorDiretor: 'Brandon Sanderson' },
  ];
  const concPrincipal = analisarConcentracaoTematica({
    conteudos: [
      { id: 'c1', titulo: 'Resenha', data: '2026-12-21', seriesId: 's1', obras: [{ bibliotecaItemId: 'l1', relevancia: 'principal' }] },
      { id: 'c2', titulo: 'Guia', data: '2026-12-24', seriesId: 's2', obras: [{ bibliotecaItemId: 'l2', relevancia: 'principal' }] },
    ],
    temas,
    relacoes,
    obras,
    config: { janelaDias: 7, limitePesoJanela: 2 },
  });
  assert.ok(concPrincipal.some(a => a.chaveAssunto === 'tema:t-autor' && a.seriesDistintas === 2));

  const concMencao = analisarConcentracaoTematica({
    conteudos: [
      { id: 'c1', titulo: 'Resenha', data: '2026-12-21', seriesId: 's1', obras: [{ bibliotecaItemId: 'l1', relevancia: 'principal' }] },
      { id: 'c2', titulo: 'Menção', data: '2026-12-24', seriesId: 's2', obras: [{ bibliotecaItemId: 'l2', relevancia: 'mencao' }] },
    ],
    temas,
    relacoes,
    obras,
    config: { janelaDias: 7, limitePesoJanela: 2 },
  });
  assert.equal(concMencao.find(a => a.chaveAssunto === 'tema:t-autor'), undefined);
}

// 12. Roteiro antigo sem prazo não gera alerta de produtividade + fluxo simplificado funciona só com título
{
  const diag = diagnosticarAcervo({
    hoje: '2026-12-21',
    contents: [
      { id: 'rot-velho', title: 'Roteiro no acervo', status: 'Roteiro', statusEnteredAt: '2026-01-10T00:00:00Z' },
      { id: 'grav-velho', title: 'Vídeo gravado esperando', status: 'Edição', recordedAt: '2026-02-10T00:00:00Z', statusEnteredAt: '2026-02-10T00:00:00Z' },
    ],
  });
  assert.equal(diag.itens.some(i => i.codigo === 'conteudo-parado'), false, 'acervo sem prazo não gera alerta de atraso');
  assert.equal(canAdvanceToRecording({ title: 'Só título', script: null, fluxoProducao: 'simplificado' }), true);
  assert.equal(canAdvanceToRecording({ title: 'Só título', script: null, fluxoProducao: 'completo' }), false);
}

// 13 & 14. Reorganização preserva decisões manuais; simulação de 4 semanas não altera dados nem repete conteúdos;
// e comparação de cenários (mínimo 5, desejado 9, ampliado 12) funciona sem mutar nada.
{
  const postItsIniciais: PlanejamentoPostIt[] = [
    { id: 'pm-1', date: '2026-12-22', texto: 'Decisão manual sem alfinete', origem: 'manual', fixado: false },
    { id: 'ps-1', date: '2026-12-23', texto: 'Sugestão anterior', origem: 'sugestao', fixado: false },
  ];
  const contents: PlanejamentoContent[] = Array.from({ length: 12 }, (_, idx) => ({
    id: `pronto-${idx + 1}`,
    title: `Vídeo Pronto ${idx + 1}`,
    status: 'Edição',
    recordedAt: '2026-12-01T10:00:00Z',
    edicaoConcluidaEm: '2026-12-02T10:00:00Z',
  }));

  const reorg = sugerirGradeSemana({
    modo: 'reorganizar',
    semana: { inicio: '2026-12-21', fim: '2026-12-27' },
    contents,
    postIts: postItsIniciais,
    settings: { limiteSemanal: 3 },
    hoje: '2026-12-21',
  });
  assert.ok(
    reorg.itensPreservados.some(p => p.id === 'post-it:pm-1' && p.tipo === 'post-it-manual'),
    'reorganização preserva decisão manual mesmo sem fixado=true',
  );
  assert.equal(
    reorg.itensPreservados.some(p => p.id === 'post-it:ps-1'),
    false,
    'sugestão automática não fixada pode ser reorganizada',
  );

  // Simulação de 4 semanas sem mutação e sem repetir conteúdos
  const snapshotAntes = JSON.stringify({ contents, postItsIniciais });
  const multi = sugerirGradeMultiSemana({
    semanaInicio: '2026-12-21',
    semanas: 4,
    modo: 'planejar-semana',
    contents,
    postIts: postItsIniciais,
    settings: { limiteSemanal: 3 },
    hoje: '2026-12-21',
  });
  assert.equal(multi.semanasSimuladas.length, 4);
  assert.equal(JSON.stringify({ contents, postItsIniciais }), snapshotAntes, 'simulação não altera dados originais');
  const todosIdsSugeridos = multi.semanasSimuladas.flatMap(s => s.resultado.itensSugeridos.map(i => i.contentId)).filter(Boolean);
  assert.equal(new Set(todosIdsSugeridos).size, todosIdsSugeridos.length, 'mesmo conteúdo não é sugerido repetidamente entre semanas');

  // Cenários 5 / 9 / 12
  const cenarios = simularCenarios({
    base: {
      semanaInicio: '2026-12-21',
      semanas: 1,
      modo: 'planejar-semana',
      contents,
      settings: { limiteSemanal: 9 },
      hoje: '2026-12-21',
    },
    metas: { minima: 5, desejada: 9, ampliada: 12 },
    cenarios: [
      { id: 'c-min', nome: 'Mínima', tipo: 'minima' },
      { id: 'c-des', nome: 'Desejada', tipo: 'desejada' },
      { id: 'c-amp', nome: 'Ampliada', tipo: 'ampliada' },
    ],
  });
  assert.equal(cenarios.length, 3);
  assert.equal(cenarios[0].resultado.resumo.totalSugeridos, 5);
  assert.equal(cenarios[1].resultado.resumo.totalSugeridos, 9);
  assert.equal(cenarios[2].resultado.resumo.totalSugeridos, 12);

  // Horizonte móvel de 4 semanas
  assert.deepEqual(periodoQuatroSemanas(new Date('2026-12-23T12:00:00')), {
    inicio: '2026-12-21',
    fim: '2027-01-17',
  });
}

console.log('criteriosAceiteEditorial tests passed');
