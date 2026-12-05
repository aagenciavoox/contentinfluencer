import assert from 'node:assert/strict';
import type { AgendaItem, BibliotecaItem, BibliotecaProgressoEvento } from '../../../lib/database.ts';
import { calcularMetaDeLeitura, metaNoDetalheDoLivro, metasAtivasDeLeitura } from './metasLeitura.ts';

const livro = {
  id: 'livro', titulo: 'Fúria Vermelha', tipo: 'livro', status: 'Quero ler',
  deletedAt: null, totalPaginas: 472, paginasLidas: 24,
} satisfies Partial<BibliotecaItem>;
const evento: AgendaItem = {
  id: 'leitura', userId: 'u1', title: 'Leitura de Fúria Vermelha', tipo: 'Período de leitura',
  date: '2026-12-05', dateEnd: '2026-12-07', time: null, projetoId: 'alt',
  bibliotecaItemId: livro.id, createdAt: '2026-12-05T12:00:00Z',
  planoLeitura: { totalPaginas: 448, metaPaginasDia: 150, paginaInicial: 24 },
};

const leitura: BibliotecaProgressoEvento = {
  id: 'registro', itemId: livro.id, unidade: 'paginas', occurredAt: '2026-12-05T12:00:00',
  delta: 100, valorAtual: 124,
};
const livroEmLeitura = { ...livro, paginasLidas: 124, progressoEventos: [leitura] };

assert.equal(calcularMetaDeLeitura(evento, livro, '2026-12-04'), null);
assert.equal(metasAtivasDeLeitura([evento], [livro], '2026-12-05')[0]?.faltamHoje, 150);

const primeiroDia = calcularMetaDeLeitura(evento, livroEmLeitura, '2026-12-05');
assert.equal(primeiroDia?.metaHoje, 150);
assert.equal(primeiroDia?.faltamHoje, 50);
assert.equal(primeiroDia?.faltamNoPeriodo, 348);

const segundoDia = calcularMetaDeLeitura(evento, livroEmLeitura, '2026-12-06');
assert.equal(segundoDia?.metaHoje, 174);
assert.equal(segundoDia?.faltamHoje, 174);
assert.equal(calcularMetaDeLeitura(evento, livroEmLeitura, '2026-12-07')?.metaHoje, 348);

const depoisDoPrazo = { ...livroEmLeitura, paginasLidas: 224, progressoEventos: [
  leitura, { ...leitura, id: 'depois', occurredAt: '2026-12-08T12:00:00', valorAtual: 224 },
] };
assert.equal(metasAtivasDeLeitura([evento], [depoisDoPrazo], '2026-12-08').length, 0);
const encerrada = metaNoDetalheDoLivro([evento], depoisDoPrazo, '2026-12-08');
assert.equal(encerrada?.encerrada, true);
assert.equal(encerrada?.faltamNoPeriodo, 348);

const comLeituraAntes = { ...livro, paginasLidas: 40, progressoEventos: [
  { ...leitura, occurredAt: '2026-12-04T12:00:00', valorAtual: 40, delta: 16 },
] };
assert.equal(calcularMetaDeLeitura(evento, comLeituraAntes, '2026-12-05')?.faltamNoPeriodo, 432);
assert.equal(metasAtivasDeLeitura([evento, { ...evento, id: 'mais-tarde', dateEnd: '2026-12-10' }], [livro], '2026-12-05')[0]?.eventoId, evento.id);
assert.equal(calcularMetaDeLeitura({ ...evento, planoLeitura: null }, livro, '2026-12-05'), null);
console.log('metasLeitura.test.ts: ok');
