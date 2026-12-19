import assert from 'node:assert/strict';
import { pilarDeItemDaBiblioteca, pilarEscolhidoDaBiblioteca } from './pilarDeItemDaBiblioteca.ts';

const pilares = [
  { id: 'humor', nome: 'Humor', ativo: true },
  { id: 'off', nome: 'Indicação / Resenha', ativo: false },
  { id: 'ind', nome: 'Indicação/Resenha', ativo: true },
];

// Comportamento padrão existente: match exato com 'indicacao/resenha' (ativo primeiro)
assert.equal(pilarDeItemDaBiblioteca(pilares)?.id, 'ind');
assert.deepEqual(pilarEscolhidoDaBiblioteca(pilares), { pilarId: 'ind', pilarOrigem: 'escolhida' });
assert.equal(pilarDeItemDaBiblioteca([{ id: 'off', nome: 'indicacao/resenha', ativo: false }])?.id, 'off');
assert.equal(pilarDeItemDaBiblioteca([{ id: 'h', nome: 'Humor' }]), null);
assert.equal(pilarEscolhidoDaBiblioteca([]), null);

// Preferência explícita (pilarBibliotecaId) tem prioridade sobre qualquer nome
assert.equal(pilarDeItemDaBiblioteca(pilares, 'humor')?.id, 'humor');
assert.deepEqual(pilarEscolhidoDaBiblioteca(pilares, 'humor'), { pilarId: 'humor', pilarOrigem: 'escolhida' });
// ID explícito inexistente não cai no fallback semântico
assert.equal(pilarDeItemDaBiblioteca(pilares, 'pilar-deletado'), null);
// ID explícito vazio/nulo usa o fluxo padrão
assert.equal(pilarDeItemDaBiblioteca(pilares, null)?.id, 'ind');
assert.equal(pilarDeItemDaBiblioteca(pilares, '   ')?.id, 'ind');

// Fallback semântico quando o pilar foi renomeado e não há ID explícito
const renomeados = [
  { id: 'humor', nome: 'Humor', ativo: true },
  { id: 'leitura-off', nome: 'Clube de Leitura', ativo: false },
  { id: 'livros', nome: 'Livros & Opiniões', ativo: true },
];
assert.equal(pilarDeItemDaBiblioteca(renomeados)?.id, 'livros');
assert.equal(
  pilarDeItemDaBiblioteca([{ id: 'res', nome: 'Minhas Resenhas', ativo: true }])?.id,
  'res',
);
assert.equal(
  pilarDeItemDaBiblioteca([{ id: 'ind2', nome: 'Indicações do mês', ativo: true }])?.id,
  'ind2',
);
assert.equal(
  pilarDeItemDaBiblioteca([{ id: 'leit', nome: 'Diário de Leitura', ativo: false }])?.id,
  'leit',
);

console.log('pilarDeItemDaBiblioteca.test.ts passed');
