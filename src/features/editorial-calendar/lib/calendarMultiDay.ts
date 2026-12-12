import {differenceInCalendarDays, format, parseISO} from 'date-fns';
import {ptBR} from 'date-fns/locale';
import type {AgendaItem} from '../../../lib/databaseTypes.ts';
import {diaChave} from '../../projects/lib/agendaEventos.ts';

export interface MultiDaySpanItem {
  id: string;
  agendaId: string;
  label: string;
  dateStart: string;
  dateEnd: string;
  agendaTipo?: string;
  secondary?: string;
  color?: string | null;
  projetoId?: string | null;
  bibliotecaItemId?: string | null;
  completed?: boolean;
  progressPercent?: number | null;
}

export interface WeekSpanSegment {
  item: MultiDaySpanItem;
  lane: number;
  /** 0-indexed column within the period (0..6 for a week, or 0..days.length-1 for timeline). */
  startCol: number;
  /** Number of columns spanned within the period. */
  colSpan: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
}

export interface WeekSpanLayout {
  lanes: WeekSpanSegment[][];
  maxLanes: number;
}

export function isMultiDayAgendaItem(item: Pick<AgendaItem, 'date' | 'dateEnd'>): boolean {
  const start = diaChave(item.date);
  const end = diaChave(item.dateEnd);
  return Boolean(start && end && end > start);
}

export function formatShortDateRange(dateStart: string, dateEnd: string): string {
  const startKey = diaChave(dateStart);
  const endKey = diaChave(dateEnd) || startKey;
  if (!startKey) return '';
  const start = parseISO(startKey);
  const end = parseISO(endKey);
  if (startKey === endKey) {
    return format(start, "d 'de' MMM", {locale: ptBR});
  }
  const sameMonth = start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth();
  if (sameMonth) {
    return `${format(start, 'd')} – ${format(end, 'd MMM', {locale: ptBR})}`;
  }
  return `${format(start, 'd MMM', {locale: ptBR})} – ${format(end, 'd MMM', {locale: ptBR})}`;
}

export function describeSpanProgress(
  dateKey: string,
  dateStart: string,
  dateEnd: string,
): {dayIndex: number; totalDays: number; label: string; rangeLabel: string} {
  const startKey = diaChave(dateStart);
  const endKey = diaChave(dateEnd) || startKey;
  const currentKey = diaChave(dateKey) || startKey;
  const start = parseISO(startKey);
  const end = parseISO(endKey);
  const current = parseISO(currentKey);
  const totalDays = Math.max(1, differenceInCalendarDays(end, start) + 1);
  const rawIndex = differenceInCalendarDays(current, start) + 1;
  const dayIndex = Math.min(totalDays, Math.max(1, rawIndex));
  const rangeLabel = formatShortDateRange(startKey, endKey);
  return {
    dayIndex,
    totalDays,
    label: `Dia ${dayIndex} de ${totalDays}`,
    rangeLabel,
  };
}

/**
 * Computes non-overlapping horizontal lanes for multi-day items over a sequence of days
 * (e.g., 7 days of a calendar week, or any range in the timeline view).
 */
export function buildSpanSegments(days: readonly Date[], items: readonly MultiDaySpanItem[]): WeekSpanLayout {
  if (days.length === 0 || items.length === 0) {
    return {lanes: [], maxLanes: 0};
  }
  const periodStart = format(days[0], 'yyyy-MM-dd');
  const periodEnd = format(days[days.length - 1], 'yyyy-MM-dd');
  const indexByKey = new Map<string, number>();
  days.forEach((day, idx) => indexByKey.set(format(day, 'yyyy-MM-dd'), idx));

  const overlapping: Array<Omit<WeekSpanSegment, 'lane'>> = [];

  for (const item of items) {
    const start = diaChave(item.dateStart);
    const end = diaChave(item.dateEnd) || start;
    if (!start || end < periodStart || start > periodEnd) continue;

    const clippedStart = start < periodStart ? periodStart : start;
    const clippedEnd = end > periodEnd ? periodEnd : end;
    const startCol = indexByKey.get(clippedStart);
    const endCol = indexByKey.get(clippedEnd);
    if (startCol === undefined || endCol === undefined || endCol < startCol) continue;

    overlapping.push({
      item,
      startCol,
      colSpan: endCol - startCol + 1,
      continuesBefore: start < periodStart,
      continuesAfter: end > periodEnd,
    });
  }

  // Sort: earlier start first, then longer duration, then alphabetical label for stability.
  overlapping.sort((a, b) =>
    a.startCol - b.startCol ||
    b.colSpan - a.colSpan ||
    a.item.label.localeCompare(b.item.label, 'pt-BR'),
  );

  const lanes: WeekSpanSegment[][] = [];
  const laneEndCol: number[] = [];

  for (const seg of overlapping) {
    let placedLane = -1;
    for (let i = 0; i < laneEndCol.length; i++) {
      if (laneEndCol[i] < seg.startCol) {
        placedLane = i;
        break;
      }
    }
    if (placedLane === -1) {
      placedLane = lanes.length;
      lanes.push([]);
      laneEndCol.push(-1);
    }
    const endCol = seg.startCol + seg.colSpan - 1;
    laneEndCol[placedLane] = endCol;
    lanes[placedLane].push({...seg, lane: placedLane});
  }

  return {lanes, maxLanes: lanes.length};
}
