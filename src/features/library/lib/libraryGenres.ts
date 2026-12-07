/** Canonical suggested genres for library create/edit UIs (PT labels). */
export const GENEROS_SUGERIDOS = [
  'Fantasia',
  'Romance',
  'Thriller',
  'Terror',
  'Drama',
  'Mistério',
  'Ficção científica',
  'Não ficção',
  'Comédia',
  'Ação',
  'Aventura',
  'Slice of life',
] as const;

/**
 * Gêneros sugeridos por tipo. Quadrinho usa a mesma lista dos livros (sem duplicar).
 * Hoje todos os tipos compartilham a lista canônica.
 */
export const GENEROS_POR_TIPO = {
  livro: GENEROS_SUGERIDOS,
  quadrinho: GENEROS_SUGERIDOS,
} as const;

export type GeneroSugerido = (typeof GENEROS_SUGERIDOS)[number];

export function normalizeLibraryLabel(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function collectNormalizedUnique(lists: ReadonlyArray<readonly string[] | undefined>): string[] {
  const byLower = new Map<string, string>();
  for (const list of lists) {
    if (!list) continue;
    for (const raw of list) {
      const normalized = normalizeLibraryLabel(raw);
      if (!normalized) continue;
      const key = normalized.toLocaleLowerCase('pt-BR');
      if (!byLower.has(key)) {
        byLower.set(key, normalized);
      }
    }
  }
  return Array.from(byLower.values()).sort((left, right) => left.localeCompare(right, 'pt-BR'));
}

export function mergeBibliotecaGeneros(
  bibliotecaGeneros: readonly { nome: string }[],
  items: readonly { generoIds?: readonly string[] }[],
  extras?: readonly string[],
): string[] {
  return collectNormalizedUnique([
    GENEROS_SUGERIDOS,
    bibliotecaGeneros.map(genero => genero.nome),
    items.flatMap(item => item.generoIds ?? []),
    extras,
  ]);
}

export function collectBibliotecaTags(
  items: readonly { ficha?: { tagsPersonalizadas?: readonly string[] } }[],
  extras?: readonly string[],
): string[] {
  return collectNormalizedUnique([
    items.flatMap(item => item.ficha?.tagsPersonalizadas ?? []),
    extras,
  ]);
}

export function mergeGenerosNoEstado<
  T extends { id: string; userId: string; nome: string; tipo: string | null },
>(
  existing: readonly T[],
  generoIds: readonly string[] | undefined,
  userId: string,
): T[] {
  if (!generoIds?.length) return existing as T[];
  const known = new Set(
    existing
      .map(genero => normalizeLibraryLabel(genero.nome).toLocaleLowerCase('pt-BR'))
      .filter(Boolean),
  );
  const appended: T[] = [];
  for (const raw of generoIds) {
    const nome = normalizeLibraryLabel(raw);
    if (!nome) continue;
    const key = nome.toLocaleLowerCase('pt-BR');
    if (known.has(key)) continue;
    known.add(key);
    appended.push({
      id: `local-genero-${key}`,
      userId,
      nome,
      tipo: null,
    } as T);
  }
  if (appended.length === 0) return existing as T[];
  return [...existing, ...appended];
}
