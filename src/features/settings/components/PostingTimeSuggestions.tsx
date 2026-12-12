import {getDay, parseISO} from 'date-fns';
import {Clock} from 'lucide-react';
import {cn} from '../../../lib/utils';
import {
  getTimesForDay,
  getPostingTimesForPlatform,
  PostingTimesSettings,
  Weekday,
} from '../lib/postingTimes';
import type {Pilar, Platform, PostingTimeEntry} from '../../../lib/databaseTypes';
import {horariosDaProgramacao} from '../lib/pilarPostingSchedule';

interface PostingTimeSuggestionsProps {
  date: string;
  selectedTime: string;
  onSelect: (time: string) => void;
  className?: string;
  postingTimeEntries?: PostingTimeEntry[];
  platformId?: string | null;
  pilar?: Pick<Pilar, 'plataformas'> | null;
  platforms?: Platform[];
  /** @deprecated Use postingTimeEntries + platformId */
  postingTimes?: PostingTimesSettings;
}

export function PostingTimeSuggestions({
  date,
  selectedTime,
  onSelect,
  className,
  postingTimeEntries,
  platformId = null,
  pilar = null,
  platforms = [],
  postingTimes,
}: PostingTimeSuggestionsProps) {
  if (!date) return null;

  let weekday: Weekday;
  try {
    weekday = getDay(parseISO(date)) as Weekday;
  } catch {
    return null;
  }

  let times: string[];
  if (postingTimeEntries && pilar) {
    // Pilar naquela conta primeiro; sem horário do pilar ali, os horários gerais da conta.
    times = horariosDaProgramacao({ pilar, postingTimeEntries, platforms, platformId, weekday }).horarios;
  } else if (postingTimeEntries) {
    const settings = getPostingTimesForPlatform(postingTimeEntries, platformId ?? null);
    times = getTimesForDay(settings, weekday);
  } else if (postingTimes) {
    times = getTimesForDay(postingTimes, weekday);
  } else {
    return null;
  }

  if (times.length === 0) return null;

  return (
    <div className={cn('flex flex-wrap items-center gap-1.5', className)}>
      <span className="inline-flex items-center gap-1 t-meta text-[var(--text-tertiary)]">
        <Clock className="h-3 w-3 shrink-0" aria-hidden />
        <span>Sugeridos:</span>
      </span>
      {times.map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => onSelect(t)}
          className={cn(
            'rounded-[var(--radius-pill)] border px-2.5 py-1 t-label tracking-wide transition-colors focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
            selectedTime === t
              ? 'border-[var(--brand-accent-strong)] bg-[var(--brand-accent-strong)] text-[var(--brand-on-accent)]'
              : 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:border-[var(--brand-accent)] hover:text-[var(--brand-accent-strong)]',
          )}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
