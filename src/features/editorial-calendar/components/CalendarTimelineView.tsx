import {INICIO_DA_SEMANA} from '../../../lib/semana.ts';
import {useMemo} from 'react';
import {
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import {ptBR} from 'date-fns/locale';
import {calendarEntryPillStyle, CalendarEventPill} from '../../../components/calendar';
import {calendarEntryIcon} from './CalendarNetworkIcons';
import {PublishCalendarCard, estadoDoCard} from './PublishCalendarCard';
import {Text} from '../../../components/ui/Text';
import {keyboardActivation} from '../../../lib/a11y/keyboardActivation';
import {cn} from '../../../lib/utils';
import {extractMultiDaySpans, type CalendarEntry} from './MonthlyCalendarView';
import {buildSpanSegments} from '../lib/calendarMultiDay';
import {CalendarSpanningBar} from './CalendarSpanningBar';

export type TimelineLaneId = 'recording' | 'publish' | 'project' | 'agenda';

const TIMELINE_LANES: Array<{id: TimelineLaneId; label: string}> = [
  {id: 'recording', label: 'Gravação'},
  {id: 'publish', label: 'Publicação'},
  {id: 'project', label: 'Projetos'},
  {id: 'agenda', label: 'Eventos'},
];

const DAY_COLUMN_MIN_PX = 128;

export type TimelinePeriod = 'week' | 'month';

interface CalendarTimelineViewProps {
  anchorDate: Date;
  period: TimelinePeriod;
  weekStartsOn?: 0 | 1;
  entriesByDate: Map<string, CalendarEntry[]>;
  selectedDate?: Date;
  onSelectDate?: (date: Date) => void;
  onSelectEntry?: (entry: CalendarEntry) => void;
}

export function CalendarTimelineView({
  anchorDate,
  period,
  weekStartsOn = INICIO_DA_SEMANA,
  entriesByDate,
  selectedDate,
  onSelectDate,
  onSelectEntry,
}: CalendarTimelineViewProps) {
  const today = new Date();

  const days = useMemo(() => {
    if (period === 'week') {
      return eachDayOfInterval({
        start: startOfWeek(anchorDate, {weekStartsOn}),
        end: endOfWeek(anchorDate, {weekStartsOn}),
      });
    }
    return eachDayOfInterval({
      start: startOfMonth(anchorDate),
      end: endOfMonth(anchorDate),
    });
  }, [anchorDate, period, weekStartsOn]);

  const spanLayout = useMemo(
    () => buildSpanSegments(days, extractMultiDaySpans(entriesByDate)),
    [days, entriesByDate],
  );

  const isMultiDay = (entry: CalendarEntry) =>
    Boolean(entry.agendaId && entry.dateStart && entry.dateEnd && entry.dateEnd > entry.dateStart);

  return (
    <section className="overflow-hidden rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] shadow-[var(--shadow-soft)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] px-3 py-2.5">
        <div>
          <Text variant="sectionTitle">Linha do tempo</Text>
          <Text variant="meta" className="text-[var(--text-secondary)]">
            Gravações, publicações e eventos lado a lado, dia a dia.
          </Text>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div
          className="min-w-full"
          style={{
            width: `max(100%, ${days.length * DAY_COLUMN_MIN_PX + 112}px)`,
          }}
        >
          <div
            className="grid border-b border-[var(--border-color)] bg-[color-mix(in_srgb,var(--surface-subtle),transparent_10%)]"
            style={{gridTemplateColumns: `7rem repeat(${days.length}, minmax(${DAY_COLUMN_MIN_PX}px, 1fr))`}}
          >
            <div className="sticky left-0 z-[1] border-r border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-3" />
            {days.map(day => {
              const isToday = isSameDay(day, today);
              const isSelected = selectedDate ? isSameDay(day, selectedDate) : false;
              return (
                <button
                  key={`head-${day.toISOString()}`}
                  type="button"
                  onClick={() => onSelectDate?.(day)}
                  className={cn(
                    'flex flex-col items-center gap-1 border-r border-[var(--border-color)] px-2 py-3 text-center last:border-r-0 transition-colors',
                    isToday && 'bg-[color-mix(in_srgb,var(--accent-blue),transparent_92%)]',
                    isSelected && !isToday && 'bg-[color-mix(in_srgb,var(--accent-blue),transparent_96%)]',
                  )}
                >
                  <Text variant="label" as="span" className="uppercase tracking-wide text-[var(--text-tertiary)]">
                    {format(day, 'EEE', {locale: ptBR})}
                  </Text>
                  <Text variant="bodyStrong" as="span"
                    className={cn(
                      'flex h-8 w-8 items-center justify-center rounded-full ',
                      isToday
                        ? 'bg-[var(--accent)] text-[var(--bg-primary)]'
                        : isSelected
                          ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--text-primary)]'
                          : 'text-[var(--text-primary)]',
                    )}
                  >
                    {format(day, 'd')}
                  </Text>
                </button>
              );
            })}
          </div>

          {spanLayout.maxLanes > 0 ? (
            <div
              className="grid border-b border-[var(--border-color)] bg-[color-mix(in_srgb,var(--surface-subtle),transparent_35%)]"
              style={{gridTemplateColumns: `7rem repeat(${days.length}, minmax(${DAY_COLUMN_MIN_PX}px, 1fr))`}}
            >
              <div className="sticky left-0 z-[1] flex items-start border-r border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2.5">
                <Text variant="label" className="text-[var(--text-secondary)]">
                  Períodos
                </Text>
              </div>
              <div
                className="stack-xs py-2"
                style={{gridColumn: `2 / span ${days.length}`}}
              >
                {spanLayout.lanes.map((laneSegments, laneIndex) => (
                  <div
                    key={`tl-span-${laneIndex}`}
                    className="grid"
                    style={{gridTemplateColumns: `repeat(${days.length}, minmax(${DAY_COLUMN_MIN_PX}px, 1fr))`}}
                  >
                    {laneSegments.map(segment => (
                      <CalendarSpanningBar
                        key={`${segment.item.id}-${laneIndex}`}
                        segment={segment}
                        onSelect={seg => {
                          const anchorDay = days[seg.startCol];
                          const dateKey = format(anchorDay, 'yyyy-MM-dd');
                          const match = (entriesByDate.get(dateKey) || []).find(e => e.agendaId === seg.item.agendaId);
                          onSelectDate?.(anchorDay);
                          if (match) onSelectEntry?.(match);
                        }}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {TIMELINE_LANES.map(lane => (
            <div
              key={lane.id}
              className="grid border-b border-[var(--border-color)] last:border-b-0"
              style={{gridTemplateColumns: `7rem repeat(${days.length}, minmax(${DAY_COLUMN_MIN_PX}px, 1fr))`}}
            >
              <div className="sticky left-0 z-[1] flex items-start border-r border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-3">
                <Text variant="label" className="text-[var(--text-secondary)]">
                  {lane.label}
                </Text>
              </div>
              {days.map(day => {
                const dateKey = format(day, 'yyyy-MM-dd');
                const entries = (entriesByDate.get(dateKey) || []).filter(
                  entry => entry.type === lane.id && !(lane.id === 'agenda' && isMultiDay(entry)),
                );
                const isToday = isSameDay(day, today);
                return (
                  <div
                    key={`${lane.id}-${dateKey}`}
                    onClick={() => onSelectDate?.(day)}
                    {...(onSelectDate ? keyboardActivation(() => onSelectDate(day), format(day, "EEEE, d 'de' MMMM", {locale: ptBR})) : {})}
                    className={cn(
                      'min-h-[4.5rem] border-r border-[var(--border-color)] p-1.5 last:border-r-0',
                      onSelectDate && 'cursor-pointer hover:bg-[var(--surface-subtle)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent-blue)]',
                      isToday && 'bg-[color-mix(in_srgb,var(--accent-blue),transparent_97%)]',
                    )}
                  >
                    <div className="stack-sm">
                      {entries.map(entry => (
                        entry.type === 'publish' ? (
                          <PublishCalendarCard
                            key={entry.id}
                            label={entry.label}
                            time={entry.time}
                            secondary={entry.secondary}
                            contas={entry.contas}
                            variant="compact"
                            estado={estadoDoCard(entry)}
                            onOpen={() => {
                              onSelectDate?.(day);
                              onSelectEntry?.(entry);
                            }}
                          />
                        ) : (
                            <CalendarEventPill
                              key={entry.id}
                              label={entry.label}
                              time={entry.time}
                              completed={entry.completed}
                              icon={calendarEntryIcon(entry)}
                              secondary={entry.secondary}
                              variant="compact"
                              style={calendarEntryPillStyle(entry)}
                            onClick={event => {
                              event.stopPropagation();
                              onSelectDate?.(day);
                              onSelectEntry?.(entry);
                            }}
                          />
                        )
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
