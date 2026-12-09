import { Mark, mergeAttributes, type Editor } from '@tiptap/react';
import type { Node as PMNode } from '@tiptap/pm/model';

/**
 * Âncora de referência dentro da narração: `<span data-ref-id="…">`.
 * Não se estende ao digitar na borda e permite âncoras sobrepostas.
 */
export const ReferenceAnchor = Mark.create({
  name: 'reference',
  inclusive: false,
  excludes: '',
  spanning: true,
  addAttributes() {
    return {
      refId: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-ref-id'),
        renderHTML: (attributes: { refId?: string | null }) =>
          attributes.refId ? { 'data-ref-id': attributes.refId } : {},
      },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-ref-id]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'ref-anchor' }), 0];
  },
});

export type ReferenceRange = { from: number; to: number };

/** Intervalo de cada referência no documento (do primeiro ao último pedaço marcado). */
export function collectReferenceRanges(doc: PMNode): Map<string, ReferenceRange> {
  const ranges = new Map<string, ReferenceRange>();
  doc.descendants((node, pos) => {
    if (!node.isText) return true;
    for (const mark of node.marks) {
      if (mark.type.name !== 'reference') continue;
      const id = mark.attrs.refId as string | null;
      if (!id) continue;
      const from = pos;
      const to = pos + node.nodeSize;
      const current = ranges.get(id);
      ranges.set(id, current ? { from: Math.min(current.from, from), to: Math.max(current.to, to) } : { from, to });
    }
    return false;
  });
  return ranges;
}

export function addReferenceAnchor(editor: Editor, id: string, from: number, to: number) {
  const type = editor.schema.marks.reference;
  if (!type || from >= to) return;
  const tr = editor.state.tr.addMark(from, to, type.create({ refId: id }));
  editor.view.dispatch(tr);
}

export function removeReferenceAnchor(editor: Editor, id: string) {
  const type = editor.schema.marks.reference;
  if (!type) return;
  const range = collectReferenceRanges(editor.state.doc).get(id);
  if (!range) return;
  editor.view.dispatch(editor.state.tr.removeMark(range.from, range.to, type.create({ refId: id })));
}
