import {INICIO_DA_SEMANA} from '../../lib/semana.ts';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import {ptBR} from 'date-fns/locale';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import {Text} from '../ui/Text';
import {cn} from '../../lib/utils';

interface CalendarMiniMonthProps {
  monthDate: Date;
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  onMonthChange: (date: Date) => void;
  weekStartsOn?: 0 | 1;
  className?: string;
}

const WEEKDAY_LABELS_SUNDAY_FIRST = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

function weekdayLabels(weekStartsOn: 0 | 1): string[] {
  if (weekStartsOn === 0) return WEEKDAY_LABELS_SUNDAY_FIRST;
  return [
    ...WEEKDAY_LABELS_SUNDAY_FIRST.slice(weekStartsOn),
    ...WEEKDAY_LABELS_SUNDAY_FIRST.slice(0, weekStartsOn),
  ];
}

export function CalendarMiniMonth({
  monthDate,
  selectedDate,
  onSelectDate,
  onMonthChange,
  weekStartsOn = INICIO_DA_SEMANA,
  className,
}: CalendarMiniMonthProps) {
  const today = new Date();
  const monthStart = startOfMonth(monthDate);
  const monthEnd = endOfMonth(monthDate);
  const gridStart = startOfWeek(monthStart, {weekStartsOn});
  const gridEnd = endOfWeek(monthEnd, {weekStartsOn});
  const days = eachDayOfInterval({start: gridStart, end: gridEnd});
  const labels = weekdayLabels(weekStartsOn);

  const handleDayClick = (day: Date) => {
    onSelectDate(day);
    if (!isSameMonth(day, monthDate)) {
      onMonthChange(startOfMonth(day));
    }
  };

  return (
    <div className={cn('select-none', className)}>
      <div className="mb-2 flex items-center justify-between gap-1">
        <Text variant="label" className="capitalize text-[var(--text-primary)]">
          {format(monthDate, 'MMMM yyyy', {locale: ptBR})}
        </Text>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onMonthChange(subMonths(monthDate, 1))}
            className="flex h-7 w-7 pointer-coarse:h-11 pointer-coarse:w-11 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            aria-label="Mês anterior"
          >
            <ChevronLeft className="h-3.5 w-3.5 pointer-coarse:h-4 pointer-coarse:w-4" />
          </button>
          <button
            type="button"
            onClick={() => onMonthChange(addMonths(monthDate, 1))}
            className="flex h-7 w-7 pointer-coarse:h-11 pointer-coarse:w-11 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            aria-label="Próximo mês"
          >
            <ChevronRight className="h-3.5 w-3.5 pointer-coarse:h-4 pointer-coarse:w-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-0.5">
        {labels.map((label, index) => (
          <div
            key={`${label}-${index}`}
            className="py-1 text-center t-label text-[var(--text-tertiary)]"
          >
            {label}
          </div>
        ))}

        {days.map(day => {
          const inMonth = isSameMonth(day, monthDate);
          const isToday = isSameDay(day, today);
          const isSelected = isSameDay(day, selectedDate);

          return (
            <button
              key={day.toISOString()}
              type="button"
              onClick={() => handleDayClick(day)}
              className={cn(
                'flex h-7 pointer-coarse:h-11 w-full items-center justify-center rounded-full t-label transition-colors focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                !inMonth && 'text-[var(--text-tertiary)] opacity-45',
                inMonth && !isToday && !isSelected && 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]',
                isSelected && !isToday && 'bg-[var(--bg-hover)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--text-primary)]',
                isToday && 'bg-[var(--accent)] text-[var(--bg-primary)]',
              )}
            >
              {format(day, 'd')}
            </button>
          );
        })}
      </div>
    </div>
  );
}
