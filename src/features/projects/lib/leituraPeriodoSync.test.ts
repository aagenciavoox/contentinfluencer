import assert from 'node:assert/strict';
import type { AgendaItem, BibliotecaItem, Projeto, ProjetoLivro } from '../../../lib/database.ts';
import {
  aplicarPeriodoNoLivroBiblioteca,
  aplicarPeriodoNoProjetoLivro,
  encontrarEventoPeriodoLeitura,
  montarEventoPeriodoLeitura,
  normalizarPeriodoDatas,
  projetosLivrosVinculados,
} from './leituraPeriodoSync.ts';

// normalizarPeriodoDatas mantém YYYY-MM-DD e evita fim anterior ao início.
assert.deepEqual(normalizarPeriodoDatas('2026-12-05T10:00:00Z', '2026-12-08'), {
  inicio: '2026-12-05',
  fim: '2026-12-08',
});
assert.deepEqual(normalizarPeriodoDatas('2026-12-10', '2026-12-08'), {
  inicio: '2026-12-10',
  fim: '2026-12-10',
});
assert.deepEqual(normalizarPeriodoDatas(null, null), { inicio: null, fim: null });

// aplicarPeriodoNoProjetoLivro mantém dataInicio/dataFim e dataInicioMeta/dataFimMeta idênticos.
const plBase: ProjetoLivro = {
  id: 'pl-1',
  projetoId: 'proj-1',
  userId: 'u-1',
  nome: 'Fúria Vermelha',
  bibliotecaItemId: 'bib-1',
  dataInicio: '2026-12-05',
  dataFim: '2026-12-07',
  dataInicioMeta: null,
  dataFimMeta: null,
  createdAt: '2026-12-05T00:00:00Z',
};
const plSync = aplicarPeriodoNoProjetoLivro(plBase, { inicio: '2026-12-05', fim: '2026-12-08' });
assert.equal(plSync.dataInicio, '2026-12-05');
assert.equal(plSync.dataFim, '2026-12-08');
assert.equal(plSync.dataInicioMeta, '2026-12-05');
assert.equal(plSync.dataFimMeta, '2026-12-08');

const plLimpo = aplicarPeriodoNoProjetoLivro(plSync, { inicio: null, fim: null, progressoInicial: null });
assert.equal(plLimpo.dataInicio, null);
assert.equal(plLimpo.dataFim, null);
assert.equal(plLimpo.dataInicioMeta, null);
assert.equal(plLimpo.dataFimMeta, null);
assert.equal(plLimpo.progressoInicial, null);

// aplicarPeriodoNoLivroBiblioteca mantém metaDataInicio e metaDataFim alinhados.
const bibBase = {
  id: 'bib-1',
  titulo: 'Fúria Vermelha',
  metaDataInicio: '2026-12-06',
  metaDataFim: '2026-12-08',
  metaProgressoInicial: 99,
  updatedAt: '2026-12-05T00:00:00Z',
} as BibliotecaItem;
const bibSync = aplicarPeriodoNoLivroBiblioteca(
  bibBase,
  { inicio: '2026-12-05', fim: '2026-12-08' },
  '2026-12-07T03:00:00Z',
);
assert.equal(bibSync.metaDataInicio, '2026-12-05');
assert.equal(bibSync.metaDataFim, '2026-12-08');
assert.equal(bibSync.metaProgressoInicial, 99);
assert.equal(bibSync.updatedAt, '2026-12-07T03:00:00Z');

// projetosLivrosVinculados considera apenas projetos ativos.
const projetos = [
  { id: 'p1', status: 'pendente', livros: [plBase] },
  { id: 'p2', status: 'arquivado', livros: [{ ...plBase, id: 'pl-2', projetoId: 'p2' }] },
] as Projeto[];
assert.deepEqual(
  projetosLivrosVinculados(projetos, 'bib-1').map(item => item.id),
  ['pl-1'],
);

// encontrarEventoPeriodoLeitura encontra pelo projetoLivroId ou pelo bibliotecaItemId.
const eventoExistente: AgendaItem = {
  id: 'ev-1',
  userId: 'u-1',
  title: 'Leitura de Fúria Vermelha',
  date: '2026-12-05',
  dateEnd: '2026-12-07',
  time: null,
  tipo: 'Período de leitura',
  projetoId: 'proj-1',
  projetoLivroId: 'pl-1',
  bibliotecaItemId: 'bib-1',
  notes: 'Meta diária',
  createdAt: '2026-12-05T00:00:00Z',
};
assert.equal(encontrarEventoPeriodoLeitura([eventoExistente], { projetoLivroId: 'pl-1' })?.id, 'ev-1');
assert.equal(encontrarEventoPeriodoLeitura([eventoExistente], { bibliotecaItemId: 'bib-1' })?.id, 'ev-1');

// montarEventoPeriodoLeitura preserva metadados e atualiza as datas.
const eventoAtualizado = montarEventoPeriodoLeitura({
  existente: eventoExistente,
  novoId: 'ev-novo',
  userId: 'u-1',
  nomeLivro: 'Fúria Vermelha',
  inicio: '2026-12-05',
  fim: '2026-12-08',
  nowIso: '2026-12-07T03:00:00Z',
});
assert.equal(eventoAtualizado.id, 'ev-1');
assert.equal(eventoAtualizado.date, '2026-12-05');
assert.equal(eventoAtualizado.dateEnd, '2026-12-08');
assert.equal(eventoAtualizado.notes, 'Meta diária');

console.log('leituraPeriodoSync tests passed');
