import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarOff, Star } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { cn } from '../../../lib/utils';
import { CoverFallback } from '../../library/components/CoverFallback';
import { formatInfo, parseLocalDate, type LibraryFormatFilter } from '../lib/libraryPeriodAnalysis';
import {
  formatTimelineDate,
  type LibraryTimelineAnalysis,
  type LibraryTimelineItem,
} from '../lib/libraryWorldAndTimeline';
import {
  CARD_CLASS,
  FormatIcon,
  buildLibraryFilterLink,
  formatColorToken,
} from './LibraryAnalysisSections';

function plural(count: number, one: string, many: string) {
  return `${count.toLocaleString('pt-BR')} ${count === 1 ? one : many}`;
}

function TimelineCoverTile({ item }: { item: LibraryTimelineItem }) {
  const dateLabel = formatTimelineDate(item.dataFim);
  const shortDay = dateLabel ? dateLabel.split(' ').slice(0, 2).join(' ') : null;

  return (
    <Link
      to={`/biblioteca/${item.id}`}
      className="group flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[var(--surface-subtle)]">
        {item.capaUrl ? (
          <img
            src={item.capaUrl}
            alt=""
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
            loading="lazy"
          />
        ) : (
          <CoverFallback title={item.title} compact />
        )}
        {typeof item.avaliacao === 'number' && item.avaliacao > 0 ? (
          <span className="absolute right-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full bg-[var(--overlay-scrim)] px-2 py-0.5 t-label tabular-nums text-[var(--brand-on-accent)]">
            <Star className="h-3 w-3 fill-current" aria-hidden />
            {item.avaliacao.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col justify-between gap-1 p-2.5">
        <Text variant="bodyStrong" as="p" className="line-clamp-2 leading-snug text-[var(--text-primary)]">
          {item.title}
        </Text>
        <div className="flex items-center justify-between gap-1.5 t-meta text-[var(--text-secondary)]">
          <span className="inline-flex min-w-0 items-center gap-1 truncate">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: formatColorToken(item.tipo) }}
              aria-hidden
            />
            <span className="truncate">{formatInfo(item.tipo).singular}</span>
          </span>
          {shortDay ? <span className="shrink-0 tabular-nums">{shortDay}</span> : null}
        </div>
      </div>
    </Link>
  );
}

interface MonthGroup {
  key: string;
  label: string;
  items: LibraryTimelineItem[];
}

export function LibraryTimelineCard({
  timeline,
  format,
  periodLabel,
  loading,
}: {
  timeline: LibraryTimelineAnalysis;
  format: LibraryFormatFilter;
  periodLabel: string;
  loading: boolean;
}) {
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [showAllUndated, setShowAllUndated] = useState(false);

  const selectedMonth = useMemo(
    () => (selectedMonthKey ? timeline.months.find(point => point.key === selectedMonthKey) ?? null : null),
    [selectedMonthKey, timeline.months],
  );

  // Agrupa obras concluídas por mês (mais recente primeiro), para visão por mês em colunas.
  const monthGroups = useMemo<MonthGroup[]>(() => {
    const byMonth = new Map<string, LibraryTimelineItem[]>();
    for (const item of timeline.completedItems) {
      const parsed = parseLocalDate(item.dataFim);
      if (!parsed) continue;
      const key = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
      const list = byMonth.get(key) ?? [];
      list.push(item);
      byMonth.set(key, list);
    }

    const monthsToShow = selectedMonth
      ? [selectedMonth]
      : [...timeline.months].reverse().filter(point => (byMonth.get(point.key)?.length ?? 0) > 0);

    return monthsToShow.map(point => ({
      key: point.key,
      label: point.fullLabel.charAt(0).toLocaleUpperCase('pt-BR') + point.fullLabel.slice(1),
      items: byMonth.get(point.key) ?? [],
    }));
  }, [selectedMonth, timeline.completedItems, timeline.months]);

  const maxBar = Math.max(1, timeline.maxMonthTotal);
  const hasFutureMonths = timeline.months.some(point => point.state === 'future');
  const visibleUndated = showAllUndated ? timeline.undatedCompletedItems : timeline.undatedCompletedItems.slice(0, 5);

  return (
    <div className="stack-lg">
      {/* Gráfico mensal empilhado por formato */}
      <Surface variant="outlined" padding="lg" className={CARD_CLASS}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Text variant="sectionTitle">Evolução mensal</Text>
            <Text variant="meta" className="mt-0.5 block">{periodLabel}</Text>
          </div>
          {selectedMonth ? (
            <button
              type="button"
              onClick={() => setSelectedMonthKey(null)}
              className="t-label text-[var(--brand-accent-text)] hover:underline focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              Ver todos os meses
            </button>
          ) : null}
        </div>

        {loading ? (
          <Skeleton className="mt-4 h-36 w-full" />
        ) : (
          <div className="mt-4">
            <div className="mobile-h-scroll scrollbar-none -mx-1 px-1">
              <div
                className="grid min-w-[460px] gap-1.5 sm:min-w-0 sm:gap-2"
                style={{ gridTemplateColumns: `repeat(${timeline.months.length}, minmax(0, 1fr))` }}
                role="list"
                aria-label="Conclusões por mês"
              >
                {timeline.months.map(point => {
                  const isFuture = point.state === 'future';
                  const isSelected = selectedMonthKey === point.key;
                  const heightPct = point.total > 0 ? Math.max(10, Math.round((point.total / maxBar) * 100)) : 0;
                  const barLabel = isFuture
                    ? `${point.fullLabel}: mês futuro`
                    : `${point.fullLabel}: ${plural(point.total, 'obra concluída', 'obras concluídas')}`;

                  return (
                    <div key={point.key} role="listitem" className="flex flex-col items-center gap-1.5">
                      <span
                        className={cn(
                          't-meta tabular-nums leading-none',
                          isFuture
                            ? 'text-[var(--text-tertiary)]'
                            : point.total > 0
                              ? 't-label text-[var(--text-primary)]'
                              : 'text-[var(--text-tertiary)]',
                        )}
                      >
                        {isFuture ? '·' : point.total}
                      </span>

                      <button
                        type="button"
                        disabled={isFuture}
                        onClick={() => setSelectedMonthKey(current => (current === point.key ? null : point.key))}
                        aria-label={barLabel}
                        aria-pressed={isSelected}
                        title={barLabel}
                        className={cn(
                          'flex h-28 w-full flex-col justify-end rounded-[var(--radius-sm)] p-1 transition-colors focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                          isFuture
                            ? 'cursor-default border border-dashed border-[var(--border-color)] bg-transparent opacity-55'
                            : isSelected
                              ? 'bg-[var(--bg-hover)] ring-1 ring-[var(--text-primary)]'
                              : 'bg-[var(--surface-subtle)] hover:bg-[var(--bg-hover)]',
                        )}
                      >
                        {!isFuture && point.total > 0 ? (
                          <span
                            className="flex w-full flex-col-reverse overflow-hidden rounded-[var(--radius-sm)]"
                            style={{ height: `${heightPct}%` }}
                            aria-hidden
                          >
                            {point.byFormat.map(seg => (
                              <span
                                key={seg.tipo}
                                style={{
                                  height: `${(seg.count / point.total) * 100}%`,
                                  backgroundColor: formatColorToken(seg.tipo),
                                }}
                              />
                            ))}
                          </span>
                        ) : !isFuture ? (
                          <span className="h-1 w-full rounded-full bg-[var(--border-color)]" aria-hidden />
                        ) : null}
                      </button>

                      <span
                        className={cn(
                          't-meta leading-none',
                          point.state === 'current'
                            ? 't-label text-[var(--text-primary)]'
                            : isFuture
                              ? 'text-[var(--text-tertiary)]'
                              : 'text-[var(--text-secondary)]',
                        )}
                      >
                        {point.shortLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                {timeline.activeFormats.map(tipo => (
                  <span key={tipo} className="inline-flex items-center gap-1.5 t-meta text-[var(--text-secondary)]">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: formatColorToken(tipo) }}
                      aria-hidden
                    />
                    <FormatIcon tipo={tipo} className="h-3.5 w-3.5" />
                    {formatInfo(tipo).label}
                  </span>
                ))}
              </div>
              {hasFutureMonths ? (
                <span className="inline-flex items-center gap-1.5 t-meta text-[var(--text-tertiary)]">
                  <span className="h-2.5 w-4 rounded-[var(--radius-sm)] border border-dashed border-[var(--border-color)]" aria-hidden />
                  Meses futuros
                </span>
              ) : null}
            </div>
          </div>
        )}
      </Surface>

      {/* Visão por mês em colunas (grade de capas) */}
      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-busy="true">
          {['a', 'b', 'c', 'd', 'e'].map(key => <Skeleton key={key} className="aspect-[2/3] w-full" />)}
        </div>
      ) : monthGroups.length === 0 || (selectedMonth && monthGroups[0].items.length === 0) ? (
        <Surface variant="outlined" padding="lg" className={CARD_CLASS}>
          <Text variant="meta">
            {selectedMonth
              ? `Nenhuma obra concluída em ${selectedMonth.fullLabel}.`
              : 'Nenhuma obra concluída com data neste período.'}
          </Text>
        </Surface>
      ) : (
        <div className="stack-lg">
          {monthGroups.map(group => (
            <section key={group.key} className="stack-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Text variant="sectionTitle" as="h3">{group.label}</Text>
                  <Badge variant="neutral">{group.items.length.toLocaleString('pt-BR')}</Badge>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {group.items.map(item => <TimelineCoverTile key={item.id} item={item} />)}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Concluídas sem data em grupo próprio com o mesmo visual em colunas */}
      {!loading && timeline.undatedCompletedItems.length > 0 ? (
        <Surface variant="outlined" padding="lg" className={CARD_CLASS}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CalendarOff className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden />
              <Text variant="sectionTitle" as="h3">Sem data</Text>
              <Badge variant="neutral">{timeline.undatedCompletedItems.length.toLocaleString('pt-BR')}</Badge>
            </span>
            <Link
              to={buildLibraryFilterLink({ tipo: format, status: 'concluidos', semData: true })}
              className="inline-flex items-center gap-1.5 t-body-strong text-[var(--brand-accent-text)] hover:opacity-80 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              Revisar datas
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {visibleUndated.map(item => <TimelineCoverTile key={item.id} item={item} />)}
          </div>

          {timeline.undatedCompletedItems.length > 5 ? (
            <button
              type="button"
              onClick={() => setShowAllUndated(value => !value)}
              aria-expanded={showAllUndated}
              className="mt-3 inline-flex items-center pointer-coarse:min-h-11 t-body-strong text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              {showAllUndated ? 'Mostrar menos' : `Ver todas (${timeline.undatedCompletedItems.length})`}
            </button>
          ) : null}
        </Surface>
      ) : null}
    </div>
  );
}
