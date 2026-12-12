import type { Anotacao, Content, Pilar } from '../../../lib/databaseTypes';
import { createIdeaContent } from '../../contents/lib/creationContent.ts';
import { buildIdeaFields, parseLegacyIdeaText } from '../../ideas/lib/ideaText.ts';
import { pilarEscolhidoDaBiblioteca } from './pilarDeItemDaBiblioteca.ts';

export interface TransformAnnotationResult {
  idea: Content;
  distillPayload: { livroId: string; annotationId: string };
}

/**
 * Regra compartilhada para transformar uma anotação da Biblioteca em ideia de conteúdo.
 * - Preserva o vínculo com a obra (`bibliotecaItemId`).
 * - Marca a anotação como destilada (`destilada: true`), sem alterar `contentPotential`.
 * - Retorna `null` se a anotação já tiver sido transformada (impede duplicação).
 */
export function buildIdeaFromAnnotation(params: {
  itemId: string;
  anotacao: Pick<Anotacao, 'id' | 'texto' | 'destilada'>;
  pilares: ReadonlyArray<Pilar>;
}): TransformAnnotationResult | null {
  const { itemId, anotacao, pilares } = params;
  if (anotacao.destilada) return null;

  const parsed = parseLegacyIdeaText(anotacao.texto);
  const fields = buildIdeaFields({
    title: parsed.title || anotacao.texto.slice(0, 60),
    notes: parsed.notes,
  });

  const idea = createIdeaContent({
    title: fields.title || 'Ideia sem título',
    notes: fields.notes || null,
    ...(pilarEscolhidoDaBiblioteca(pilares) ?? { pilarId: null }),
    seriesId: null,
    bibliotecaItemId: itemId,
  });

  return {
    idea,
    distillPayload: { livroId: itemId, annotationId: anotacao.id },
  };
}
