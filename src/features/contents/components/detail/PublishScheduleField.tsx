import { PropertyDatePicker } from '../../../../components/ui/PropertyDatePicker';
import { Text } from '../../../../components/ui/Text';
import { TimeField } from '../../../../components/ui/TimeField';
import type { Pilar, Platform, PostingTimeEntry } from '../../../../lib/databaseTypes';
import { cn } from '../../../../lib/utils';
import { PostingTimeSuggestions } from '../../../settings/components/PostingTimeSuggestions';

export interface PublishScheduleFieldProps {
  idPrefix: string;
  dateLabel?: string;
  timeLabel?: string;
  date: string | null;
  time: string | null | undefined;
  disabled?: boolean;
  onDateChange: (dateOnly: string | null) => void;
  onTimeChange: (time: string | null) => void;
  postingTimeEntries?: PostingTimeEntry[];
  platforms?: Platform[];
  platformId?: string | null;
  pilar?: Pick<Pilar, 'plataformas'> | null;
  compact?: boolean;
}

function normalizeDateOnly(value: string | null): string | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match ? match[1] : null;
}

function normalizeTimeValue(value: string | null | undefined): string {
  if (!value) return '';
  const match = /^(\d{2}:\d{2})/.exec(value.trim());
  return match ? match[1] : '';
}

export function PublishScheduleField({
  idPrefix,
  dateLabel = 'Data prevista',
  timeLabel = 'Horário',
  date,
  time,
  disabled = false,
  onDateChange,
  onTimeChange,
  postingTimeEntries,
  platforms = [],
  platformId = null,
  pilar = null,
  compact = false,
}: PublishScheduleFieldProps) {
  const dateOnly = normalizeDateOnly(date);
  const timeValue = normalizeTimeValue(time);
  const timeId = `${idPrefix}-time`;

  return (
    <div className={compact ? 'stack-xs' : 'stack-sm'}>
      <div className={cn('grid gap-2', compact ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2')}>
        <div className="min-w-0">
          <Text
            variant="secondary"
            as="span"
            className={cn('block text-[var(--text-secondary)]', compact ? 'mb-1' : 'mb-2')}
          >
            {dateLabel}
          </Text>
          <PropertyDatePicker
            variant="field"
            ariaLabel={dateLabel}
            value={dateOnly}
            disabled={disabled}
            onChange={value => onDateChange(normalizeDateOnly(value))}
          />
        </div>
        <div className="min-w-0">
          <label
            htmlFor={timeId}
            className={cn('block', compact ? 'mb-1' : 'mb-2')}
          >
            <Text variant="secondary" as="span" className="text-[var(--text-secondary)]">
              {timeLabel}
            </Text>
          </label>
          <TimeField
            id={timeId}
            ariaLabel={timeLabel}
            value={timeValue}
            disabled={disabled}
            onChange={next => onTimeChange(next ? next : null)}
          />
        </div>
      </div>

      {!disabled && dateOnly && postingTimeEntries && (
        <PostingTimeSuggestions
          date={dateOnly}
          selectedTime={timeValue}
          onSelect={selected => onTimeChange(selected)}
          postingTimeEntries={postingTimeEntries}
          platforms={platforms}
          platformId={platformId}
          pilar={pilar}
        />
      )}
    </div>
  );
}
