import type {CalendarEntry} from '../../features/editorial-calendar/components/MonthlyCalendarView';
import {isPeriodoLeitura} from '../../features/projects/lib/agendaEventos';
import {tintedTextColor} from '../../lib/utils';

/** Editorial calendar entry type → CSS color token for pills. */
export const EDITORIAL_PILL_COLORS: Record<CalendarEntry['type'], string> = {
  recording: 'var(--accent-orange)',
  publish: 'var(--accent-purple)',
  project: 'var(--accent-blue)',
  agenda: 'var(--accent-green)',
};

export const READING_PILL_COLOR = 'var(--accent-blue)';

export function editorialPillStyle(color?: string | null, type?: CalendarEntry['type']) {
  const base = color || (type ? EDITORIAL_PILL_COLORS[type] : 'var(--accent-blue)');
  return {
    backgroundColor: `color-mix(in srgb, ${base} 22%, transparent)`,
    color: tintedTextColor(base),
  } as const;
}

/** Publicação que já foi ao ar usa a cor de Postado; roteiro editado, a cor de Editado. */
export function calendarEntryPillStyle(
  entry: Pick<CalendarEntry, 'type' | 'color' | 'posted' | 'editado' | 'agendaTipo' | 'completed'>,
) {
  if (entry.completed) {
    return editorialPillStyle('var(--status-posted)', entry.type);
  }
  if (entry.posted) return editorialPillStyle('var(--status-posted)', entry.type);
  if (entry.editado) return editorialPillStyle('var(--status-edited)', entry.type);
  const useCustomColor = entry.color && (entry.type === 'project' || entry.type === 'agenda');
  if (useCustomColor) return editorialPillStyle(entry.color, entry.type);
  if (entry.type === 'agenda' && isPeriodoLeitura(entry.agendaTipo)) {
    return editorialPillStyle(READING_PILL_COLOR, 'agenda');
  }
  return editorialPillStyle(null, entry.type);
}

/** Estilo mais suave para barras contínuas de vários dias (ex.: períodos de leitura). */
export function spanningBarStyle(options: {
  color?: string | null;
  agendaTipo?: string;
  completed?: boolean;
}) {
  if (options.completed) {
    return {
      backgroundColor: 'color-mix(in srgb, var(--status-posted) 18%, transparent)',
      color: tintedTextColor('var(--status-posted)'),
      borderLeftColor: 'var(--status-posted)',
    } as const;
  }
  const base = options.color
    || (isPeriodoLeitura(options.agendaTipo) ? READING_PILL_COLOR : EDITORIAL_PILL_COLORS.agenda);
  return {
    backgroundColor: `color-mix(in srgb, ${base} 16%, transparent)`,
    color: tintedTextColor(base),
    borderLeftColor: base,
  } as const;
}
