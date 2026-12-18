import assert from 'node:assert/strict';
import test from 'node:test';
import type { BibliotecaProgressoEvento, Projeto } from '../../../lib/database.ts';
import {
  aplicarAtualizacaoProgresso,
  calcularLidoHoje,
  calcularMetaLeitura,
  dataFimParaDias,
  normalizarProgressoLivro,
  resolverMetaAtivaDoLivro,
  validarProgressoLeitura,
} from './readingGoal.ts';

test('normaliza progresso em páginas com clamp e conclusão automática para Lido', () => {
  const p1 = normalizarProgressoLivro({ status: 'Lendo', paginasLidas: 120, totalPaginas: 300 });
  assert.equal(p1.modo, 'paginas');
  assert.equal(p1.atual, 120);
  assert.equal(p1.total, 300);
  assert.equal(p1.percentual, 40);
  assert.equal(p1.concluido, false);

  const pOverflow = normalizarProgressoLivro({ status: 'Lendo', paginasLidas: 450, totalPaginas: 300 });
  assert.equal(pOverflow.atual, 300);
  assert.equal(pOverflow.percentual, 100);
  assert.equal(pOverflow.concluido, true);

  const pNegativo = normalizarProgressoLivro({ status: 'Lendo', paginasLidas: -10, totalPaginas: 300 });
  assert.equal(pNegativo.atual, 0);
  assert.equal(pNegativo.percentual, 0);

  const pLido = normalizarProgressoLivro({ status: 'Lido', paginasLidas: 0, totalPaginas: 300 });
  assert.equal(pLido.atual, 300);
  assert.equal(pLido.percentual, 100);
  assert.equal(pLido.concluido, true);
});

test('suporta acompanhamento em % mesmo sem totalPaginas', () => {
  const p = normalizarProgressoLivro({ status: 'Lendo', paginasLidas: null, totalPaginas: null, percentualLido: 35 });
  assert.equal(p.modo, 'percentual');
  assert.equal(p.atual, 35);
  assert.equal(p.total, 100);
  assert.equal(p.percentual, 35);
  assert.equal(p.unidadeMeta, 'percentual');

  assert.deepEqual(
    aplicarAtualizacaoProgresso({ modoEntrada: 'percentual', valor: 40, totalPaginas: 300 }),
    { paginasLidas: 120, percentualLido: 40 },
  );

  assert.deepEqual(
    aplicarAtualizacaoProgresso({ modoEntrada: 'percentual', valor: 42, totalPaginas: null }),
    { paginasLidas: null, percentualLido: 42 },
  );
});

test('recalcula nova meta diária quando precisa ajustar o ritmo e quando adiantado', () => {
  // 300 páginas em 10 dias (01/12 a 10/12) -> meta original 30 págs/dia
  const ajustado = calcularMetaLeitura({
    progresso: normalizarProgressoLivro({ status: 'Lendo', paginasLidas: 90, totalPaginas: 300 }),
    dataInicioMeta: '2026-12-01',
    dataFimMeta: '2026-12-10',
    progressoInicial: 0,
    lidoHoje: 0,
    hoje: '2026-12-05', // 6 dias restantes (05..10)
  });
  assert.ok(ajustado);
  assert.equal(ajustado.estado, 'ritmo_ajustado');
  assert.equal(ajustado.diasTotais, 10);
  assert.equal(ajustado.diasRestantes, 6);
  assert.equal(ajustado.faltam, 210);
  assert.equal(ajustado.metaOriginalPorDia, 30);
  assert.equal(ajustado.novaMetaPorDia, 35);
  assert.equal(ajustado.deltaMetaPorDia, 5);

  const adiantado = calcularMetaLeitura({
    progresso: normalizarProgressoLivro({ status: 'Lendo', paginasLidas: 180, totalPaginas: 300 }),
    dataInicioMeta: '2026-12-01',
    dataFimMeta: '2026-12-10',
    progressoInicial: 0,
    lidoHoje: 0,
    hoje: '2026-12-05',
  });
  assert.equal(adiantado?.estado, 'adiantado');
  assert.equal(adiantado?.novaMetaPorDia, 20);
  assert.equal(adiantado?.deltaMetaPorDia, -10);
});

test('mantém a meta do dia consistente conforme o leitor avança no próprio dia', () => {
  // Faltavam 210 no início do dia (6 dias -> 35/dia). Leu 15 hoje -> faltam 195 no total e 20 hoje.
  const meta = calcularMetaLeitura({
    progresso: normalizarProgressoLivro({ status: 'Lendo', paginasLidas: 105, totalPaginas: 300 }),
    dataInicioMeta: '2026-12-01',
    dataFimMeta: '2026-12-10',
    progressoInicial: 0,
    lidoHoje: 15,
    hoje: '2026-12-05',
  });
  assert.equal(meta?.novaMetaPorDia, 35);
  assert.equal(meta?.lidoHoje, 15);
  assert.equal(meta?.faltaHoje, 20);
});

test('trata prazo vencido sem divisão por zero', () => {
  const vencido = calcularMetaLeitura({
    progresso: normalizarProgressoLivro({ status: 'Lendo', paginasLidas: 200, totalPaginas: 300 }),
    dataInicioMeta: '2026-12-01',
    dataFimMeta: '2026-12-04',
    hoje: '2026-12-06',
  });
  assert.equal(vencido?.estado, 'vencido');
  assert.equal(vencido?.diasRestantes, 0);
  assert.equal(vencido?.diasAtraso, 2);
  assert.equal(vencido?.faltam, 100);
});

test('mantém meta planejada quando o período de leitura ainda vai começar (estado agendado)', () => {
  // Livro 2 de uma maratona: 300 págs de 11/12 a 20/12 (10 dias -> 30 págs/dia), hoje é 06/12
  const agendado = calcularMetaLeitura({
    progresso: normalizarProgressoLivro({ status: 'Quero ler', paginasLidas: 0, totalPaginas: 300 }),
    dataInicioMeta: '2026-12-11',
    dataFimMeta: '2026-12-20',
    progressoInicial: 0,
    hoje: '2026-12-06',
  });
  assert.equal(agendado?.estado, 'agendado');
  assert.equal(agendado?.diasParaIniciar, 5);
  assert.equal(agendado?.diasTotais, 10);
  assert.equal(agendado?.diasRestantes, 10);
  assert.equal(agendado?.novaMetaPorDia, 30);
  assert.equal(agendado?.faltaHoje, 0);
});

test('calcula data final para "ler em X dias" contando hoje como dia 1', () => {
  assert.equal(dataFimParaDias(1, '2026-12-06'), '2026-12-06');
  assert.equal(dataFimParaDias(10, '2026-12-06'), '2026-12-15');
});

test('soma eventos positivos de progresso de hoje', () => {
  const eventos: BibliotecaProgressoEvento[] = [
    { id: '1', itemId: 'b1', occurredAt: '2026-12-06T12:00:00.000Z', delta: 20, valorAtual: 120, unidade: 'paginas' },
    { id: '2', itemId: 'b1', occurredAt: '2026-12-06T15:00:00.000Z', delta: 10, valorAtual: 130, unidade: 'paginas' },
    { id: '3', itemId: 'b1', occurredAt: '2026-12-05T15:00:00.000Z', delta: 50, valorAtual: 100, unidade: 'paginas' },
  ];
  assert.equal(calcularLidoHoje(eventos, 'paginas', '2026-12-06'), 30);
});

test('prioriza meta de projeto ativo mais próxima sobre a meta pessoal do livro', () => {
  const projetos: Projeto[] = [
    {
      id: 'p1',
      userId: 'u1',
      nome: 'Publi Editora X',
      tipo: 'publi',
      status: 'Em andamento',
      dataInicio: '2026-12-01',
      dataFim: '2026-12-12',
      avisoDias: null,
      metaConteudos: 2,
      bibliotecaItemId: 'b1',
      brand: null,
      brandColor: null,
      color: null,
      value: null,
      currency: 'BRL',
      driveUrl: null,
      shareToken: null,
      notes: null,
      createdAt: '',
      updatedAt: '',
      deletedAt: null,
      etapas: [],
      contentIds: [],
      livros: [
        {
          id: 'pl1',
          projetoId: 'p1',
          userId: 'u1',
          nome: 'Livro Teste',
          bibliotecaItemId: 'b1',
          dataInicioMeta: '2026-12-01',
          dataFimMeta: '2026-12-10',
          progressoInicial: 0,
          createdAt: '',
        },
      ],
    },
  ];

  const ativa = resolverMetaAtivaDoLivro(
    { id: 'b1', metaDataInicio: '2026-12-01', metaDataFim: '2026-12-20', metaProgressoInicial: 0, dataInicio: null },
    projetos,
  );
  assert.equal(ativa?.origem, 'projeto');
  assert.equal(ativa?.projetoId, 'p1');
  assert.equal(ativa?.dataFim, '2026-12-10');
});

test('atualização pelo celular preserva páginas e percentuais com e sem total', () => {
  assert.deepEqual(validarProgressoLeitura('paginas', '70', '200').patch,
    { paginasLidas: 70, totalPaginas: 200, percentualLido: 35 });
  assert.deepEqual(validarProgressoLeitura('percentual', '35', '200').patch,
    { paginasLidas: 70, totalPaginas: 200, percentualLido: 35 });
  assert.equal(normalizarProgressoLivro(validarProgressoLeitura('percentual', '42', '').patch!).percentual, 42);
  assert.equal(normalizarProgressoLivro(validarProgressoLeitura('paginas', '17', '').patch!).atual, 17);
  assert.equal(validarProgressoLeitura('paginas', '0', '200').patch?.paginasLidas, 0);
});

test('atualização bloqueia entradas vazias e fora da faixa em vez de gravar outro valor', () => {
  for (const valor of ['', ' ', 'abc', '-1', '1.2', '201']) {
    assert.equal(validarProgressoLeitura('paginas', valor, '200').patch, null);
  }
  assert.equal(validarProgressoLeitura('paginas', '1', '0').patch, null);
  assert.equal(validarProgressoLeitura('percentual', '101', '').patch, null);
});
