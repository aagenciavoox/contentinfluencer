export interface LibrarySearchScopeTransition<TScope extends string> {
  nextScope: TScope;
  nextRestoreScope: TScope | null;
}

/**
 * Regras da busca na Biblioteca (desktop e mobile):
 * - Ao começar a digitar (saindo de busca vazia) na seleção padrão ("Em andamento"),
 *   amplia automaticamente para "Todos" e guarda a aba anterior para restaurar ao limpar.
 * - Enquanto já há busca ativa, continuar digitando respeita qualquer status escolhido manualmente.
 * - Ao apagar a pesquisa, restaura a aba anteriormente selecionada.
 */
export function resolveLibrarySearchScope<TScope extends string>({
  previousQuery,
  nextQuery,
  currentScope,
  defaultScope,
  allScope,
  restoreScope,
  canAutoExpand = true,
}: {
  previousQuery: string;
  nextQuery: string;
  currentScope: TScope;
  defaultScope: TScope;
  allScope: TScope;
  restoreScope: TScope | null;
  canAutoExpand?: boolean;
}): LibrarySearchScopeTransition<TScope> {
  const prevHasQuery = previousQuery.trim().length > 0;
  const nextHasQuery = nextQuery.trim().length > 0;

  if (!prevHasQuery && nextHasQuery) {
    if (canAutoExpand && currentScope === defaultScope) {
      return { nextScope: allScope, nextRestoreScope: currentScope };
    }
    return { nextScope: currentScope, nextRestoreScope: restoreScope };
  }

  if (prevHasQuery && !nextHasQuery) {
    if (restoreScope !== null) {
      return { nextScope: restoreScope, nextRestoreScope: null };
    }
    return { nextScope: currentScope, nextRestoreScope: null };
  }

  return { nextScope: currentScope, nextRestoreScope: restoreScope };
}
