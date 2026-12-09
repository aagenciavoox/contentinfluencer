import type { Anotacao } from '../lib/database.ts';

/** A anotação chega solta ou embrulhada com o livro (`livroId`/`itemId`). */
export type PayloadDeAnotacao =
  | Anotacao
  | { anotacao: Anotacao; livroId?: string; itemId?: string };

/** Anotação e id do item (livro) a que ela pertence, qualquer que seja a forma do payload. */
export function lerAnotacaoDaAcao(payload: PayloadDeAnotacao): { anotacao: Anotacao; itemId: string } {
  if ('anotacao' in payload) {
    return { anotacao: payload.anotacao, itemId: payload.livroId || payload.itemId || payload.anotacao.itemId };
  }
  return { anotacao: payload, itemId: payload.itemId };
}
