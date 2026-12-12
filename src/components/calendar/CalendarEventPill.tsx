import {CheckCircle2} from 'lucide-react';
import { Text } from '../ui/Text';
import type {ReactNode} from 'react';
import {cn} from '../../lib/utils';

export type CalendarEventPillVariant = 'compact' | 'expanded';

interface CalendarEventPillProps {
  label: string;
  time?: string | null;
  secondary?: string | null;
  variant?: CalendarEventPillVariant;
  completed?: boolean;
  className?: string;
  style?: React.CSSProperties;
  icon?: ReactNode;
  onClick?: (event: React.MouseEvent) => void;
  title?: string;
  draggable?: boolean;
  onDragStart?: (event: React.DragEvent) => void;
  onDragEnd?: () => void;
}

export function CalendarEventPill({
  label,
  time,
  secondary,
  variant = 'compact',
  completed = false,
  className,
  style,
  icon,
  onClick,
  title,
  draggable,
  onDragStart,
  onDragEnd,
}: CalendarEventPillProps) {
  const displayTitle = title ?? [label, time, secondary].filter(Boolean).join(' · ');

  if (variant === 'expanded') {
    return (
      <button
        type="button"
        onClick={onClick}
        title={displayTitle}
        draggable={draggable}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        className={cn(
          'w-full rounded-[var(--radius-sm)] px-2.5 py-2 text-left transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
          className,
        )}
        style={style}
      >
        {completed || icon ? (
          <span className="mb-1 flex items-center gap-1">
            {completed ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--status-posted)]" aria-hidden /> : null}
            {icon}
          </span>
        ) : null}
        {secondary ? (
          <Text variant="label" as="span" className="block uppercase tracking-wide opacity-80 text-inherit">{secondary}</Text>
        ) : null}
        <Text
          variant="itemTitle"
          as="span"
          className={cn(
            'mt-0.5 block leading-snug text-[var(--text-primary)]',
            completed && 'line-through text-[var(--text-secondary)]',
          )}
        >
          {label}
        </Text>
        {time ? <Text variant="meta" as="span" className="mt-1 block text-[var(--text-secondary)]">{time}</Text> : null}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={displayTitle}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className={cn(
        // Na grade do mês não cabe 44px por evento; no toque ele fica com 24px, o mínimo do WCAG.
        'flex w-full min-w-0 items-center gap-1.5 overflow-hidden rounded-[var(--radius-sm)] px-2 py-1 text-left t-label leading-tight transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] pointer-coarse:min-h-6',
        className,
      )}
      style={style}
    >
      {completed ? <CheckCircle2 className="h-3 w-3 shrink-0 text-[var(--status-posted)]" aria-hidden /> : null}
      {icon ? <span className="inline-flex shrink-0 items-center">{icon}</span> : null}
      {time ? <span className="shrink-0 tabular-nums opacity-90">{time}</span> : null}
      <span className={cn('truncate', completed && 'line-through')}>{label}</span>
    </button>
  );
}
