/** Conteúdo que nasce de um item da biblioteca entra neste pilar, se ele existir. */
const NOME_ALVO = 'indicacao/resenha';

/** Palavras-chave semânticas usadas como fallback suave quando não há ID explícito configurado. */
export const PALAVRAS_CHAVE_PILAR_BIBLIOTECA = ['resenha', 'indicac', 'leitura', 'livro'] as const;

function nomeComparavel(nome: string): string {
  return nome.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, '');
}

function batePalavraChaveSemantica(nome: string): boolean {
  const normalizado = nomeComparavel(nome);
  return PALAVRAS_CHAVE_PILAR_BIBLIOTECA.some(chave => normalizado.includes(chave));
}

export function pilarDeItemDaBiblioteca<T extends { id: string; nome: string; ativo?: boolean }>(
  pilares: readonly T[],
  pilarBibliotecaId?: string | null,
): T | null {
  const idExplicito = typeof pilarBibliotecaId === 'string' ? pilarBibliotecaId.trim() : '';
  if (idExplicito) {
    return pilares.find(item => item.id === idExplicito) ?? null;
  }

  const bateExato = (item: T) => nomeComparavel(item.nome) === NOME_ALVO;
  const exato = pilares.find(item => item.ativo !== false && bateExato(item))
    ?? pilares.find(bateExato);
  if (exato) return exato;

  const bateSemantico = (item: T) => batePalavraChaveSemantica(item.nome);
  return pilares.find(item => item.ativo !== false && bateSemantico(item))
    ?? pilares.find(bateSemantico)
    ?? null;
}

/** Pilar explícito, para a série não substituir depois. */
export function pilarEscolhidoDaBiblioteca(
  pilares: readonly { id: string; nome: string; ativo?: boolean }[],
  pilarBibliotecaId?: string | null,
): { pilarId: string; pilarOrigem: 'escolhida' } | null {
  const pilar = pilarDeItemDaBiblioteca(pilares, pilarBibliotecaId);
  return pilar ? { pilarId: pilar.id, pilarOrigem: 'escolhida' } : null;
}
