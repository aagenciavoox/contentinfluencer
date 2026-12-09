import type { Content, Pilar, Serie } from '../../../lib/databaseTypes';
import { relativo } from '../../../lib/dates';
import { pilarDoConteudo } from '../../editorial/lib/herancaSerie';
import { getDisplayStatusLabel } from './contentPipeline';
import { htmlToReadableText } from '../../../lib/utils';
import { contentReadableBody } from './carouselSlides.ts';

export function resolveContentEntities(
  content: Pick<Content, 'pilarId' | 'seriesId' | 'pilarOrigem' | 'classificacaoCongeladaEm'>,
  pilares: Pilar[],
  series: Serie[]
) {
  const pilarId = pilarDoConteudo(content, series);
  const pillar = pilarId ? pilares.find(item => item.id === pilarId) ?? null : null;
  const seriesEntity = content.seriesId ? series.find(item => item.id === content.seriesId) ?? null : null;

  return {
    pillar,
    series: seriesEntity,
    hasRefs: Boolean(pilarId || content.seriesId),
    isResolved: Boolean(pillar || seriesEntity),
  };
}


const DRAFT_TITLES = new Set(['novo roteiro', 'novo conteudo', 'novo conteúdo', '(sem titulo)', '(sem título)']);
const MIN_EXCERPT_LENGTH = 40;

export function formatLastEdit(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return relativo(date);
}

export function getScriptWordCount(content: Content) {
  const text = contentReadableBody(content) || htmlToReadableText(content.notes || '');
  if (!text.trim()) return 0;
  return text.trim().split(/\s+/).length;
}

export function getUsefulExcerpt(content: Content) {
  const excerpt = htmlToReadableText(content.notes || content.script || '').trim();
  if (excerpt.length < MIN_EXCERPT_LENGTH) return null;
  return excerpt;
}

export function isDraftTitle(title: string | null | undefined) {
  const normalized = (title || '').trim().toLowerCase();
  return !normalized || DRAFT_TITLES.has(normalized);
}

export function isRecentlyCreated(content: Content) {
  const created = new Date(content.createdAt);
  if (Number.isNaN(created.getTime())) return false;
  return Date.now() - created.getTime() < 86_400_000;
}

export function buildContentMetaLine(
  content: Content,
  options?: { pillarName?: string | null; seriesName?: string | null }
) {
  const parts = [getDisplayStatusLabel(content), formatLastEdit(content.updatedAt)];

  if (options?.pillarName) parts.push(options.pillarName);
  if (options?.seriesName) parts.push(options.seriesName);

  const wordCount = getScriptWordCount(content);
  if (wordCount > 0) parts.push(`${wordCount} palavras`);

  return parts.join(' · ');
}

export function getDisplayTitle(title: string | null | undefined) {
  if (isDraftTitle(title)) return '(sem título)';
  return title || '(sem título)';
}

export { getStatusChipClass } from '../../../lib/statusClasses';
