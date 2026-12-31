import assert from 'node:assert/strict';
import { resolveLibrarySearchScope } from './librarySearchScope.ts';

type DesktopScope = 'Todos' | 'andamento' | 'quero' | 'concluido' | 'abandonado';
type MobileScope = 'all' | 'current' | 'wishlist' | 'done';

// 1. Ao começar a digitar na seleção padrão ("andamento"), amplia para "Todos" e memoriza a aba anterior.
const start = resolveLibrarySearchScope<DesktopScope>({
  previousQuery: '',
  nextQuery: 'F',
  currentScope: 'andamento',
  defaultScope: 'andamento',
  allScope: 'Todos',
  restoreScope: null,
});
assert.deepEqual(start, { nextScope: 'Todos', nextRestoreScope: 'andamento' });

// 2. Continuar digitando preserva o status escolhido manualmente durante a pesquisa.
const restricted = resolveLibrarySearchScope<DesktopScope>({
  previousQuery: 'Filho',
  nextQuery: 'Filho D',
  currentScope: 'andamento',
  defaultScope: 'andamento',
  allScope: 'Todos',
  restoreScope: 'andamento',
});
assert.deepEqual(restricted, { nextScope: 'andamento', nextRestoreScope: 'andamento' });

// 3. Ao apagar a pesquisa, restaura a aba anteriormente selecionada.
const cleared = resolveLibrarySearchScope<DesktopScope>({
  previousQuery: 'Filho D',
  nextQuery: '',
  currentScope: 'Todos',
  defaultScope: 'andamento',
  allScope: 'Todos',
  restoreScope: 'andamento',
});
assert.deepEqual(cleared, { nextScope: 'andamento', nextRestoreScope: null });

// 4. Quando o usuário já estava em outra aba (ex.: "concluido"), não altera automaticamente.
const manualStart = resolveLibrarySearchScope<DesktopScope>({
  previousQuery: '',
  nextQuery: 'Duna',
  currentScope: 'concluido',
  defaultScope: 'andamento',
  allScope: 'Todos',
  restoreScope: null,
});
assert.deepEqual(manualStart, { nextScope: 'concluido', nextRestoreScope: null });

// 5. No mobile, se já houver status específico no painel de filtros, não sobrescreve.
const blockedByExtraStatus = resolveLibrarySearchScope<MobileScope>({
  previousQuery: '',
  nextQuery: 'Duna',
  currentScope: 'current',
  defaultScope: 'current',
  allScope: 'all',
  restoreScope: null,
  canAutoExpand: false,
});
assert.deepEqual(blockedByExtraStatus, { nextScope: 'current', nextRestoreScope: null });

// 6. Espaços apenas não disparam ampliação; apagar para espaços restaura a aba anterior.
assert.deepEqual(
  resolveLibrarySearchScope<MobileScope>({
    previousQuery: '',
    nextQuery: '   ',
    currentScope: 'current',
    defaultScope: 'current',
    allScope: 'all',
    restoreScope: null,
  }),
  { nextScope: 'current', nextRestoreScope: null },
);
assert.deepEqual(
  resolveLibrarySearchScope<MobileScope>({
    previousQuery: 'Filho',
    nextQuery: '   ',
    currentScope: 'all',
    defaultScope: 'current',
    allScope: 'all',
    restoreScope: 'current',
  }),
  { nextScope: 'current', nextRestoreScope: null },
);

console.log('ok - librarySearchScope');
