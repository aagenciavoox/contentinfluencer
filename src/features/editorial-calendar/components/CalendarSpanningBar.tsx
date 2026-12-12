import type {DragEvent} from 'react';
import {CheckCircle2} from 'lucide-react';
import {spanningBarStyle} from '../../../components/calendar/calendarPillStyles';
import {cn} from '../../../lib/utils';
import {AgendaTipoIcon} from '../../projects/components/AgendaTipoIcon';
import {formatShortDateRange, type WeekSpanSegment} from '../lib/calendarMultiDay';

export const CALENDAR_DRAG_EVENT_MIME = 'application/x-content-os-calendar-event';

export interface CalendarDragPayload {
  kind: 'agenda' | 'recording' | 'publish';
  id: string;
  sourceDate: string;
  plataformaId?: string;
}

export function encodeCalendarDragPayload(payload: CalendarDragPayload): string {
  return JSON.stringify(payload);
}

export function decodeCalendarDragPayload(event: DragEvent): CalendarDragPayload | null {
  const raw = event.dataTransfer.getData(CALENDAR_DRAG_EVENT_MIME);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CalendarDragPayload;
    if (parsed && parsed.kind && parsed.id && parsed.sourceDate) return parsed;
    return null;
  } catch {
    return null;
  }
}

interface CalendarSpanningBarProps {
  segment: WeekSpanSegment;
  onSelect: (segment: WeekSpanSegment) => void;
  draggable?: boolean;
  onDragStart?: (event: DragEvent) => void;
  onDragEnd?: () => void;
}

export function CalendarSpanningBar({
  segment,
  onSelect,
  draggable,
  onDragStart,
  onDragEnd,
}: CalendarSpanningBarProps) {
  const {item, startCol, colSpan, continuesBefore, continuesAfter} = segment;
  const rangeLabel = formatShortDateRange(item.dateStart, item.dateEnd);
  const progressText = typeof item.progressPercent === 'number' ? `${item.progressPercent}%` : null;
  const tooltip = [
    item.label,
    rangeLabel,
    progressText ? `Progresso: ${progressText}` : null,
    item.completed ? 'Concluído' : null,
  ].filter(Boolean).join(' · ');

  return (
    <button
      type="button"
      title={tooltip}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={event => {
        event.stopPropagation();
        onSelect(segment);
      }}
      style={{
        gridColumn: `${startCol + 1} / span ${colSpan}`,
        ...spanningBarStyle({
          color: item.color,
          agendaTipo: item.agendaTipo,
          completed: item.completed,
        }),
      }}
      className={cn(
        'relative flex min-h-6 min-w-0 items-center gap-1.5 overflow-hidden px-2 py-0.5 text-left t-label leading-tight transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
        !continuesBefore && 'ml-1 rounded-l-[var(--radius-sm)] border-l-[3px]',
        continuesBefore && 'rounded-l-none pl-2.5',
        !continuesAfter && 'mr-1 rounded-r-[var(--radius-sm)]',
        continuesAfter && 'rounded-r-none',
      )}
    >
      {continuesBefore ? (
        <span className="shrink-0 opacity-65" aria-hidden>‹</span>
      ) : null}
      {item.completed ? (
        <CheckCircle2 className="h-3 w-3 shrink-0 text-[var(--status-posted)]" aria-hidden />
      ) : item.agendaTipo ? (
        <span className="inline-flex shrink-0 items-center" aria-hidden>
          <AgendaTipoIcon tipo={item.agendaTipo} className="h-3 w-3" />
        </span>
      ) : null}
      <span className={cn('min-w-0 flex-1 truncate', item.completed && 'line-through')}>
        {item.label}
      </span>
      {progressText && !item.completed && colSpan >= 2 ? (
        <span className="shrink-0 rounded-full bg-[color-mix(in_srgb,var(--bg-elevated)_70%,transparent)] px-1.5 py-0.5 t-meta tabular-nums">
          {progressText}
        </span>
      ) : null}
      {continuesAfter ? (
        <span className="shrink-0 opacity-65" aria-hidden>›</span>
      ) : null}
      {typeof item.progressPercent === 'number' && !item.completed ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[color-mix(in_srgb,currentColor_18%,transparent)]"
        >
          <span
            className="block h-full bg-current opacity-65 transition-all"
            style={{width: `${Math.min(100, Math.max(0, item.progressPercent))}%`}}
          />
        </span>
      ) : null}
    </button>
  );
}
