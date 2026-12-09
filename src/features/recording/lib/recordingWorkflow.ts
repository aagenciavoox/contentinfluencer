import type {CSSProperties} from 'react';
import type {Content, RecordingBlock, RecordingBlockContent} from '../../../lib/databaseTypes.ts';
import {tintedTextColor} from '../../../lib/utils.ts';
import {CONTENT_STATUS, contaComoGravado, recordedPatch, statusRank} from '../../contents/lib/contentPipeline.ts';

/** Marcador da fila (ex.: "gravar"). O laranja puro sobre o fundo de 10% ficava em 2,70:1. */
export const recordingTagChipStyle: CSSProperties = {
  backgroundColor: 'color-mix(in srgb, var(--accent-orange) 12%, var(--bg-elevated))',
  color: tintedTextColor('var(--accent-orange)'),
};

type MarkContentRecordedParams = {
  block: RecordingBlock;
  contentId: string;
  contents: Content[];
};

type RecordingBlockLabelsParams = {
  block?: RecordingBlock | null;
  content?: Content | null;
};

type RecordingTagMetadata = {
  recordingTags?: unknown;
};

export type RecordingBlockProgress = {
  totalCount: number;
  completedCount: number;
  readyCount: number;
  progressPercentage: number;
  isCompleted: boolean;
};

export function getContentIdsInBlocks(blocks: RecordingBlock[]) {
  const ids = new Set<string>();

  blocks.forEach(block => {
    block.contents.forEach(item => ids.add(item.contentId));
  });

  return ids;
}

export function isBlockContentComplete(
  blockContent: RecordingBlockContent,
  content: Content | null | undefined
) {
  return contaComoGravado(content, blockContent.gravado);
}

/**
 * Voltar para antes da Edição tira a marcação de gravado nas linhas do bloco.
 * Quem continua em Edição ou Publicado fica como está.
 */
export function blocosAoVoltarDaGravacao(
  blocks: RecordingBlock[],
  contents: readonly Pick<Content, 'id' | 'status'>[],
): {blocks: RecordingBlock[]; alterados: RecordingBlock[]} {
  const ids = new Set(
    contents
      .filter(content => statusRank(content.status) < statusRank(CONTENT_STATUS.EDICAO))
      .map(content => content.id),
  );
  if (ids.size === 0) return {blocks, alterados: []};

  const alterados: RecordingBlock[] = [];
  const next = blocks.map(block => {
    if (!block.contents.some(item => ids.has(item.contentId) && item.gravado)) return block;
    const atualizado: RecordingBlock = {
      ...block,
      contents: block.contents.map(item =>
        ids.has(item.contentId) && item.gravado ? {...item, gravado: false} : item,
      ),
    };
    alterados.push(atualizado);
    return atualizado;
  });

  return {blocks: alterados.length > 0 ? next : blocks, alterados};
}

export function getRecordingBlockProgress(
  block: RecordingBlock,
  contents: Content[]
): RecordingBlockProgress {
  const orderedContents = [...block.contents].sort((left, right) => left.ordem - right.ordem);
  const totalCount = orderedContents.length;
  const completedCount = orderedContents.filter(item => {
    const content = contents.find(candidate => candidate.id === item.contentId) ?? null;
    return isBlockContentComplete(item, content);
  }).length;
  const readyCount = totalCount - completedCount;
  const progressPercentage =
    totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);

  return {
    totalCount,
    completedCount,
    readyCount,
    progressPercentage,
    isCompleted: totalCount > 0 && readyCount === 0,
  };
}

export function getOrderedBlockContents(block: RecordingBlock) {
  return [...block.contents].sort((left, right) => left.ordem - right.ordem);
}

export function normalizeBlockContentsOrder(contents: RecordingBlockContent[]) {
  return contents.map((item, index) => ({...item, ordem: index}));
}

export function reorderBlockContents(
  contents: RecordingBlockContent[],
  fromIndex: number,
  toIndex: number
) {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= contents.length ||
    toIndex >= contents.length ||
    fromIndex === toIndex
  ) {
    return contents;
  }

  const next = [...contents];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return normalizeBlockContentsOrder(next);
}

export function removeBlockContent(contents: RecordingBlockContent[], contentId: string) {
  return normalizeBlockContentsOrder(contents.filter(item => item.contentId !== contentId));
}

export function addBlockContent(
  contents: RecordingBlockContent[],
  blockId: string,
  content: Content
) {
  if (contents.some(item => item.contentId === content.id)) return contents;

  return normalizeBlockContentsOrder([
    ...contents,
    {
      blockId,
      contentId: content.id,
      ordem: contents.length,
      gravado: Boolean(content.recordedAt),
    },
  ]);
}

export function getRecordingBlockTags(block?: RecordingBlock | null) {
  const metadata = (block?.metadata || {}) as RecordingTagMetadata;
  if (!Array.isArray(metadata.recordingTags)) return [];
  return normalizeRecordingTags(metadata.recordingTags.filter(tag => typeof tag === 'string') as string[]);
}

export function withRecordingBlockTags(block: RecordingBlock, tags: string[]) {
  return {
    ...block,
    metadata: {
      ...(block.metadata || {}),
      recordingTags: normalizeRecordingTags(tags),
    },
  };
}

export function buildMarkContentRecordedTransition({
  block,
  contentId,
  contents,
}: MarkContentRecordedParams) {
  const content = contents.find(item => item.id === contentId);
  if (!content) return null;

  const now = new Date().toISOString();

  return {
    updatedContent: {
      ...content,
      ...recordedPatch(content, now),
      updatedAt: now,
    },
    updatedBlockContents: block.contents.map(item =>
      item.contentId === contentId ? {...item, gravado: true} : item
    ),
  };
}

export function buildMarkStandaloneContentRecordedTransition(
  content: Content,
  recordedAt = new Date().toISOString()
) {
  return {
    ...content,
    ...recordedPatch(content, recordedAt),
    updatedAt: recordedAt,
  };
}

export function buildSaveRecordingSessionTransition(
  block: RecordingBlock,
  contents: Content[],
  completedIds: Set<string>
) {
  const now = new Date().toISOString();
  const updatedContents = contents
    .filter(content => completedIds.has(content.id))
    .map(content => ({
      ...content,
      ...recordedPatch(content, now),
      updatedAt: now,
    }));

  const updatedBlockContents: RecordingBlockContent[] = block.contents.map(item => ({
    ...item,
    gravado: completedIds.has(item.contentId) || item.gravado,
  }));

  return {updatedContents, updatedBlockContents};
}

export function normalizeRecordingTags(tags: Array<string | null | undefined> = []) {
  const seen = new Set<string>();

  return tags
    .map(tag => tag?.trim() || '')
    .filter(Boolean)
    .filter(tag => {
      const key = tag.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function resolveRecordingContextTags({block, content}: RecordingBlockLabelsParams) {
  const blockTags = getRecordingBlockTags(block);
  if (blockTags.length > 0) return blockTags;

  const contentTags = normalizeRecordingTags(content?.tags || []);
  if (contentTags.length > 0) return contentTags;

  return [];
}

export function resolveRecordingContextSummary(params: RecordingBlockLabelsParams) {
  const tags = resolveRecordingContextTags(params);
  return tags.length > 0 ? tags.join(' · ') : 'Sem marcadores';
}

export function isRecordingBlockTeleprompterEnabled(block?: RecordingBlock | null) {
  const metadata = block?.metadata;
  if (!metadata || typeof metadata !== 'object') return true;

  const value = metadata.teleprompterEnabled;
  return typeof value === 'boolean' ? value : true;
}
