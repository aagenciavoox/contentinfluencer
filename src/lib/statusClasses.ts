import { CONTENT_STATUS, DISPLAY_STATUS, PRODUCTION_TAGS } from '../features/contents/lib/contentPipeline';

/**
 * Maps content pipeline / display / legacy labels to CSS --status-* token names.
 * Keep in sync with --status-* in src/styles/index.css.
 */
export const STATUS_TOKEN: Record<string, string> = {
  [CONTENT_STATUS.IDEIA]: 'idea',
  [CONTENT_STATUS.ROTEIRO]: 'writing',
  [CONTENT_STATUS.REVISADO]: 'writing',
  [CONTENT_STATUS.PRODUCAO]: 'production',
  [CONTENT_STATUS.EDICAO]: 'editing',
  [DISPLAY_STATUS.PROGRAMADO]: 'scheduled',
  [CONTENT_STATUS.POSTADO]: 'posted',
  // Legacy display labels → distinct tokens (CSS already defines these)
  Postado: 'posted',
  'Pronto para Gravar': 'ready',
  Gravado: 'recorded',
  'A Editar': 'editing',
  Editado: 'edited',
  'Design pronto': 'edited',
  Arquivado: 'archived',
  // Production tags sometimes surface as status chips
  [PRODUCTION_TAGS.GRAVAR]: 'ready',
  [PRODUCTION_TAGS.EDITAR]: 'editing',
  // Semantic status chips (Programado, Produção, Edição e Roteiro já entram pelas constantes acima)
  Agendado: 'scheduled',
  Prevista: 'scheduled',
  'Em produção': 'production',
  'Material em produção': 'production',
  'Em edição': 'editing',
};

export function getStatusToken(status: string): string {
  return STATUS_TOKEN[status] ?? 'archived';
}

export function getStatusColorVar(status: string): string {
  return `var(--status-${getStatusToken(status)})`;
}

/** Colored status pill class (border + tinted background). */
export function getStatusClassName(status: string): string {
  return `status-pill status-pill-${getStatusToken(status)}`;
}

/** Tailwind-style chip classes for compact status badges. */
export function getStatusChipClass(status: string): string {
  const token = getStatusToken(status);
  if (token === 'archived') {
    return 'bg-[var(--bg-hover)] text-[var(--text-secondary)]';
  }
  return `bg-[var(--status-${token})]/10 text-[var(--status-${token})]`;
}

/** Calendar/list item tint classes when inline hex is unavailable. */
export function getStatusCalendarClass(status: string): string {
  return `status-calendar-${getStatusToken(status)}`;
}
