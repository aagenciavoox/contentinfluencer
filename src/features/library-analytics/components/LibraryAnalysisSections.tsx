import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  BookOpenText,
  Check,
  Clapperboard,
  Clock3,
  LayoutGrid,
  Library,
  NotebookPen,
  Sparkles,
  Star,
  Tv,
  type LucideIcon,
} from 'lucide-react';
import { AppButton } from '../../../components/ui/AppButton';
import { Badge } from '../../../components/ui/Badge';
import { FilterChips } from '../../../components/ui/FilterChips';
import { SegmentTabs } from '../../../components/ui/SegmentTabs';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { ValorVazio } from '../../../components/ui/ValorVazio';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { cn } from '../../../lib/utils';
import { LibraryGenreIcon } from '../../library/components/LibraryGenreIcon';
import type { BibliotecaItem } from '../../../lib/databaseTypes';
import {
  LIBRARY_FORMATS,
  formatInfo,
  formatProgress,
  formatUnitAmount,
  formatUnitConsumption,
  type LibraryAuthorshipField,
  type LibraryConsumptionUnit,
  type LibraryFormatFilter,
  type LibraryPeriodAnalysis,
  type LibraryUnitConsumption,
} from '../lib/libraryPeriodAnalysis';

/** Card plano: a borda vem do Surface outlined, sem sombra. */
export const CARD_CLASS = '';

const FORMAT_ICONS: Record<string, LucideIcon> = {
  todos: LayoutGrid,
  livro: BookOpen,
  manga: BookOpenText,
  quadrinho: Library,
  filme: Clapperboard,
  'série': Tv,
  anime: Star,
  outro: Sparkles,
};

const FORMAT_COLOR_TOKENS: Record<string, string> = {
  livro: 'var(--format-livro)',
  manga: 'var(--format-manga)',
  quadrinho: 'var(--format-quadrinho)',
  filme: 'var(--format-filme)',
  'série': 'var(--format-serie)',
  anime: 'var(--format-anime)',
  outro: 'var(--format-outro)',
};

export function formatColorToken(tipo: string) {
  return FORMAT_COLOR_TOKENS[tipo] ?? 'var(--brand-accent)';
}

function formatTintedStyle(tipo: string) {
  const token = formatColorToken(tipo);
  return {
    backgroundColor: `color-mix(in srgb, ${token} 14%, transparent)`,
    color: `color-mix(in srgb, ${token} var(--tint-text-share), var(--text-primary))`,
  };
}

/** Constrói links para o Acervo preservando o formato e filtros pertinentes. */
export function buildLibraryFilterLink(params: {
  tipo?: LibraryFormatFilter;
  status?: 'andamento' | 'concluidos' | 'todos';
  genero?: string;
  semData?: boolean;
  semAvaliacao?: boolean;
}) {
  const search = new URLSearchParams();
  if (params.tipo && params.tipo !== 'todos') search.set('tipo', params.tipo);
  if (params.status) search.set('status', params.status);
  if (params.genero) search.set('genero', params.genero);
  if (params.semData) search.set('semData', '1');
  if (params.semAvaliacao) search.set('semAvaliacao', '1');
  const qs = search.toString();
  return qs ? `/biblioteca?${qs}` : '/biblioteca';
}

export function FormatIcon({ tipo, className }: { tipo: string; className?: string }) {
  const Icon = FORMAT_ICONS[tipo] ?? Sparkles;
  return <Icon className={cn('h-4 w-4', className)} aria-hidden />;
}

export function IconTile({ tipo, children }: { tipo?: string; children: ReactNode }) {
  return (
    <span
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-input)] bg-[var(--surface-subtle)] text-[var(--text-primary)]"
      style={tipo && tipo !== 'todos' ? formatTintedStyle(tipo) : undefined}
    >
      {children}
    </span>
  );
}

export function FormatTag({ tipo }: { tipo: BibliotecaItem['tipo'] }) {
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 t-meta"
      style={formatTintedStyle(tipo)}
    >
      <FormatIcon tipo={tipo} className="h-3 w-3" />
      {formatInfo(tipo).singular}
    </span>
  );
}

function CardHeader({ title, subtitle, aside }: { title: string; subtitle?: string; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <Text variant="sectionTitle">{title}</Text>
        {subtitle ? <Text variant="meta" className="mt-1 block">{subtitle}</Text> : null}
      </div>
      {aside}
    </div>
  );
}

function AccentLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-1.5 t-body-strong text-[var(--brand-accent-text)] hover:opacity-80 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
    >
      {children}
      <ArrowRight className="h-4 w-4" aria-hidden />
    </Link>
  );
}

const FORMAT_OPTIONS: Array<{ id: LibraryFormatFilter; label: string }> = [
  { id: 'todos', label: 'Todos' },
  ...LIBRARY_FORMATS.map(format => ({ id: format.id, label: format.label })),
];

export function LibraryFormatChips({
  value,
  onChange,
  layout = 'wrap',
}: {
  value: LibraryFormatFilter;
  onChange: (value: LibraryFormatFilter) => void;
  layout?: 'wrap' | 'scroll';
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Text variant="bodyStrong" as="span" className="hidden shrink-0 md:inline">Formato</Text>
      <FilterChips<LibraryFormatFilter>
        ariaLabel="Formato"
        value={value}
        onChange={onChange}
        layout={layout}
        className={layout === 'scroll' ? 'min-w-0 flex-1' : undefined}
        options={FORMAT_OPTIONS.map(option => ({
          id: option.id,
          label: option.label,
          icon: (
            <span className="inline-flex items-center gap-1.5">
              {option.id !== 'todos' ? (
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: formatColorToken(option.id) }}
                  aria-hidden
                />
              ) : null}
              <FormatIcon tipo={option.id} />
            </span>
          ),
        }))}
      />
    </div>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  caption,
  action,
  loading,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
  caption?: string;
  action?: ReactNode;
  loading: boolean;
}) {
  const isMobile = useIsMobile();
  return (
    <Surface variant="outlined" padding={isMobile ? 'sm' : 'md'} className={cn(CARD_CLASS, 'flex items-start gap-3')}>
      <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-input)] bg-[var(--brand-accent-soft)] text-[var(--brand-accent-text)] sm:inline-flex">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <Text variant="meta" className="block">{label}</Text>
        {loading
          ? <Skeleton className="mt-1.5 h-8 w-14" />
          : <Text variant="display" as="p" className="mt-1 leading-none tabular-nums">{value.toLocaleString('pt-BR')}</Text>}
        {caption ? <Text variant="meta" className="mt-1.5 block text-[var(--text-tertiary)]">{caption}</Text> : null}
        {action ? <div className="mt-1.5">{action}</div> : null}
      </div>
    </Surface>
  );
}

export function LibraryKpis({
  analysis,
  format,
  formatLabel,
  rangeText,
  loading,
}: {
  analysis: LibraryPeriodAnalysis;
  format: LibraryFormatFilter;
  formatLabel: string;
  rangeText: string;
  loading: boolean;
}) {
  const reviewDatesLink = buildLibraryFilterLink({
    tipo: format,
    status: 'concluidos',
    semData: true,
  });

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <KpiCard
        icon={Library}
        label="Acervo"
        value={analysis.inCollection}
        caption={formatLabel || 'Atual'}
        loading={loading}
      />
      <KpiCard
        icon={Check}
        label="Concluídas"
        value={analysis.completed}
        caption={rangeText}
        action={!loading && analysis.completedUndated > 0 ? (
          <Link
            to={reviewDatesLink}
            className="inline-flex items-center gap-1 t-label text-[var(--brand-accent-text)] hover:underline focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
          >
            {analysis.completedUndated.toLocaleString('pt-BR')} sem data
            <ArrowRight className="h-3 w-3" aria-hidden />
          </Link>
        ) : undefined}
        loading={loading}
      />
      <KpiCard
        icon={Clock3}
        label="Para retomar"
        value={analysis.active}
        caption="Atual"
        loading={loading}
      />
      <KpiCard
        icon={NotebookPen}
        label="Anotações"
        value={analysis.notes}
        caption={rangeText}
        loading={loading}
      />
    </div>
  );
}

const UNIT_LABELS: Record<LibraryConsumptionUnit, string> = {
  paginas: 'Páginas',
  capitulos: 'Capítulos',
  episodios: 'Episódios',
  minutos: 'Minutos',
  segundos: 'Áudio',
  percentual: 'Progresso em %',
};

function UnitSummaryStrip({ buckets }: { buckets: LibraryUnitConsumption[] }) {
  if (buckets.length === 0) return null;
  return (
    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {buckets.map(bucket => {
        const hasRecorded = bucket.unit === 'percentual' ? bucket.recordedItems > 0 : bucket.recorded > 0;
        const hasEstimated = bucket.unit === 'percentual' ? bucket.estimatedItems > 0 : bucket.estimated > 0;
        return (
          <div
            key={bucket.unit}
            className="rounded-[var(--radius-input)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3.5 py-3"
          >
            <Text variant="label" as="p" className="text-[var(--text-secondary)]">
              {UNIT_LABELS[bucket.unit]}
            </Text>
            <div className="mt-2 stack-xs">
              <div className="flex items-baseline justify-between gap-2">
                <Text variant="meta">Registrado</Text>
                <span className="t-body-strong tabular-nums text-[var(--text-primary)]">
                  {hasRecorded ? formatUnitConsumption(bucket, 'recorded') : <ValorVazio />}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <Text variant="meta">Estimado</Text>
                <span className="t-meta tabular-nums text-[var(--text-secondary)]">
                  {hasEstimated ? formatUnitConsumption(bucket, 'estimated') : <ValorVazio />}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function formatRowConsumptionList(buckets: LibraryUnitConsumption[], kind: 'recorded' | 'estimated'): string | null {
  const parts = buckets
    .map(bucket => {
      const hasValue = bucket.unit === 'percentual'
        ? (kind === 'recorded' ? bucket.recordedItems > 0 : bucket.estimatedItems > 0)
        : (kind === 'recorded' ? bucket.recorded > 0 : bucket.estimated > 0);
      if (!hasValue) return null;
      return formatUnitConsumption(bucket, kind);
    })
    .filter((entry): entry is string => Boolean(entry));
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function LibraryConsumptionTable({
  analysis,
  loading,
  showAllFormats,
}: {
  analysis: LibraryPeriodAnalysis;
  loading: boolean;
  showAllFormats: boolean;
}) {
  const isMobile = useIsMobile();
  const [showEmpty, setShowEmpty] = useState(false);

  // Quando um único formato está selecionado, exibe um resumo compacto sem tabela redundante.
  if (!showAllFormats) {
    const singleRow = analysis.formats[0];
    return (
      <Surface variant="outlined" padding="lg" className={CARD_CLASS}>
        <CardHeader
          title={singleRow ? `Consumo · ${singleRow.label}` : 'Consumo'}
        />
        {loading ? (
          <div className="mt-4 stack-md" aria-busy="true">
            <Skeleton className="h-16 w-full" />
          </div>
        ) : analysis.consumptionByUnit.length === 0 ? (
          <Text variant="meta" className="mt-4 block">
            Sem consumo neste período.
          </Text>
        ) : (
          <UnitSummaryStrip buckets={analysis.consumptionByUnit} />
        )}
      </Surface>
    );
  }

  const emptyRows = analysis.formats.filter(row => row.inCollection === 0);
  const collapsible = emptyRows.length > 0 && emptyRows.length < analysis.formats.length;
  const rows = collapsible && !showEmpty ? analysis.formats.filter(row => row.inCollection > 0) : analysis.formats;
  const numCell = 'px-4 py-3 text-right tabular-nums';

  return (
    <Surface variant="outlined" padding="lg" className={CARD_CLASS}>
      <CardHeader
        title="Consumo por formato"
      />
      {loading ? (
        <div className="mt-4 stack-md" aria-busy="true">
          {['a', 'b', 'c'].map(key => <Skeleton key={key} className="h-9 w-full" />)}
        </div>
      ) : (
        <>
          <UnitSummaryStrip buckets={analysis.consumptionByUnit} />
          {isMobile ? (
            <ul className="mt-4 divide-y divide-[var(--border-subtle)]">
              {rows.map(row => {
                const empty = row.inCollection === 0;
                const recordedText = formatRowConsumptionList(row.consumptionByUnit, 'recorded');
                const estimatedText = formatRowConsumptionList(row.consumptionByUnit, 'estimated');
                const metaParts = [
                  `Concluídas: ${row.completed}`,
                  `Para retomar: ${row.active}`,
                  ...(recordedText ? [`Registrado: ${recordedText}`] : []),
                  ...(estimatedText ? [`Estimado: ${estimatedText}`] : []),
                ];
                return (
                  <li
                    key={row.id}
                    className={cn(
                      'py-3 first:pt-0 last:pb-0',
                      empty ? 'text-[var(--text-tertiary)]' : 'text-[var(--text-primary)]',
                    )}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-3">
                        <span className={cn('shrink-0', empty && 'opacity-60')}>
                          <IconTile tipo={row.id}><FormatIcon tipo={row.id} /></IconTile>
                        </span>
                        <span className={cn('truncate', !empty && 't-body-strong')}>{row.label}</span>
                      </span>
                      <span className={cn('shrink-0 tabular-nums', empty ? 't-meta' : 't-body-strong')}>
                        {row.inCollection} <span className="t-meta font-normal text-[var(--text-secondary)]">no acervo</span>
                      </span>
                    </div>
                    <Text variant="meta" as="p" className="mt-1.5 pl-12 tabular-nums text-[var(--text-secondary)]">
                      {metaParts.join(' · ')}
                    </Text>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[680px] t-body">
                <thead>
                  <tr className="bg-[var(--surface-subtle)] t-meta">
                    <th className="rounded-l-[var(--radius-input)] px-4 py-2.5 text-left t-label">Formato</th>
                    <th className="px-4 py-2.5 text-right t-label">Acervo</th>
                    <th className="px-4 py-2.5 text-right t-label">Concluídas</th>
                    <th className="px-4 py-2.5 text-right t-label">Retomar</th>
                    <th className="px-4 py-2.5 text-right t-label">Registrado</th>
                    <th className="rounded-r-[var(--radius-input)] px-4 py-2.5 text-right t-label">Estimado</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(row => {
                    const empty = row.inCollection === 0;
                    const recordedText = formatRowConsumptionList(row.consumptionByUnit, 'recorded');
                    const estimatedText = formatRowConsumptionList(row.consumptionByUnit, 'estimated');
                    return (
                      <tr
                        key={row.id}
                        className={cn(
                          'border-b border-[var(--border-subtle)] last:border-b-0',
                          empty ? 'text-[var(--text-tertiary)]' : 'text-[var(--text-primary)]',
                        )}
                      >
                        <td className="px-4 py-3">
                          <span className="flex items-center gap-3">
                            <span className={cn(empty && 'opacity-60')}>
                              <IconTile tipo={row.id}><FormatIcon tipo={row.id} /></IconTile>
                            </span>
                            <span className={cn(!empty && 't-body-strong')}>{row.label}</span>
                          </span>
                        </td>
                        <td className={cn(numCell, !empty && 't-body-strong')}>{row.inCollection}</td>
                        <td className={numCell}>{row.completed}</td>
                        <td className={numCell}>{row.active}</td>
                        <td className={numCell}>{recordedText ?? <ValorVazio />}</td>
                        <td className={cn(numCell, 'text-[var(--text-secondary)]')}>{estimatedText ?? <ValorVazio />}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {!loading && collapsible ? (
        <button
          type="button"
          onClick={() => setShowEmpty(value => !value)}
          aria-expanded={showEmpty}
          className="mt-3 inline-flex items-center pointer-coarse:min-h-11 t-body-strong text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
        >
          {showEmpty ? 'Ocultar formatos sem obras' : `Mostrar formatos sem obras (${emptyRows.length})`}
        </button>
      ) : null}
    </Surface>
  );
}

const ACTIVE_LIMIT = 5;

export function LibraryActiveCard({
  analysis,
  format,
  loading,
}: {
  analysis: LibraryPeriodAnalysis;
  format: LibraryFormatFilter;
  loading: boolean;
}) {
  const [sortBy, setSortBy] = useState<'recentes' | 'progresso'>('recentes');

  const ordered = useMemo(() => {
    const list = [...analysis.activeItems];
    if (sortBy === 'progresso') {
      return list.sort((a, b) => {
        const scoreA = a.percent ?? (a.current > 0 ? 1 : -1);
        const scoreB = b.percent ?? (b.current > 0 ? 1 : -1);
        return scoreB - scoreA || b.updatedAt.localeCompare(a.updatedAt);
      });
    }
    return list.sort((a, b) => Number(a.paused) - Number(b.paused) || b.updatedAt.localeCompare(a.updatedAt));
  }, [analysis.activeItems, sortBy]);

  const visible = ordered.slice(0, ACTIVE_LIMIT);
  const viewAllLink = buildLibraryFilterLink({ tipo: format, status: 'andamento' });

  return (
    <Surface variant="outlined" padding="lg" className={cn(CARD_CLASS, 'flex flex-col')}>
      <CardHeader
        title="Para retomar"
        aside={analysis.activeItems.length > 0 ? (
          <div className="flex flex-wrap items-center gap-3">
            {analysis.activeItems.length > 1 ? (
              <SegmentTabs<'recentes' | 'progresso'>
                ariaLabel="Ordenar obras para retomar"
                value={sortBy}
                onChange={setSortBy}
                options={[
                  { id: 'recentes', label: 'Recentes' },
                  { id: 'progresso', label: 'Progresso' },
                ]}
              />
            ) : null}
            <AccentLink to={viewAllLink}>Ver todos</AccentLink>
          </div>
        ) : undefined}
      />
      <div className="mt-4 flex-1">
        {loading ? (
          <div className="stack-md" aria-busy="true">
            {['a', 'b', 'c'].map(key => <Skeleton key={key} className="h-9 w-full" />)}
          </div>
        ) : visible.length === 0 ? (
          <Text variant="meta">Nada em andamento.</Text>
        ) : (
          <ul>
            {visible.map(entry => {
              const hasProgress = entry.total > 0 || entry.current > 0;
              return (
                <li key={entry.id} className="border-b border-[var(--border-subtle)] py-2 first:pt-0 last:border-b-0 last:pb-0">
                  <Link
                    to={`/biblioteca/${entry.id}`}
                    className="-mx-2 flex items-center gap-3 rounded-[var(--radius-input)] px-2 py-1.5 transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                  >
                    <IconTile tipo={entry.tipo}><FormatIcon tipo={entry.tipo} /></IconTile>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 flex-1 truncate t-body-strong text-[var(--text-primary)]">{entry.title}</span>
                        <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
                          {entry.paused ? <Badge variant="neutral">Pausada</Badge> : null}
                          <FormatTag tipo={entry.tipo} />
                        </div>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 sm:hidden">
                        <FormatTag tipo={entry.tipo} />
                        {entry.paused ? <Badge variant="neutral">Pausada</Badge> : null}
                      </div>
                      <div className="mt-1.5">
                        {hasProgress ? (
                          <div className="flex items-center gap-3">
                            {entry.percent !== null ? (
                              <span
                                className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-hover)]"
                                role="progressbar"
                                aria-valuenow={entry.percent}
                                aria-valuemin={0}
                                aria-valuemax={100}
                              >
                                <span
                                  className="block h-full rounded-full"
                                  style={{ width: `${entry.percent}%`, backgroundColor: formatColorToken(entry.tipo) }}
                                />
                              </span>
                            ) : null}
                            <span className="shrink-0 t-meta tabular-nums text-[var(--text-secondary)]">
                              {formatProgress(entry.current, entry.total, entry.unit)}
                              {entry.percent !== null && entry.unit !== 'percentual' ? ` · ${entry.percent}%` : ''}
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2 t-meta">
                            <span className="text-[var(--text-tertiary)]">Sem progresso informado</span>
                            <span className="t-body-strong text-[var(--brand-accent-text)]">Atualizar</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Surface>
  );
}

function plural(count: number, one: string, many: string) {
  return `${count.toLocaleString('pt-BR')} ${count === 1 ? one : many}`;
}

export function LibraryNotesCard({ analysis, loading }: { analysis: LibraryPeriodAnalysis; loading: boolean }) {
  return (
    <Surface variant="outlined" padding="lg" className={cn(CARD_CLASS, 'flex flex-col')}>
      <CardHeader
        title="Anotações no período"
        subtitle="Acesso rápido às obras com notas recentes"
        aside={<AccentLink to="/biblioteca/anotacoes">Buscar anotações</AccentLink>}
      />
      <div className="mt-4 flex-1">
        {loading ? (
          <Skeleton className="h-12 w-full" />
        ) : analysis.topAnnotated.length === 0 ? (
          <Text variant="meta">Nenhuma anotação criada neste período.</Text>
        ) : (
          <ul>
            {analysis.topAnnotated.map(entry => (
              <li key={entry.id} className="border-b border-[var(--border-subtle)] py-1.5 first:pt-0 last:border-b-0 last:pb-0">
                <Link
                  to={`/biblioteca/${entry.id}`}
                  className="-mx-2 flex items-center gap-3 rounded-[var(--radius-input)] px-2 py-1.5 transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                >
                  <IconTile tipo={entry.tipo}><FormatIcon tipo={entry.tipo} /></IconTile>
                  <span className="min-w-0 flex-1 truncate t-body-strong text-[var(--text-primary)]">{entry.title}</span>
                  <span className="hidden sm:inline-flex"><FormatTag tipo={entry.tipo} /></span>
                  <span className="shrink-0 t-meta tabular-nums text-[var(--text-secondary)]">
                    {plural(entry.notes, 'anotação', 'anotações')}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Surface>
  );
}

const GENRE_LIMIT = 6;

export function LibraryGenresCard({
  analysis,
  format,
  loading,
}: {
  analysis: LibraryPeriodAnalysis;
  format: LibraryFormatFilter;
  loading: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const maxCount = Math.max(1, ...analysis.genres.map(genre => genre.count));
  const visible = expanded ? analysis.genres : analysis.genres.slice(0, GENRE_LIMIT);

  return (
    <Surface variant="outlined" padding="lg" className={CARD_CLASS}>
      <CardHeader
        title="Gêneros"
      />
      <div className="mt-4">
        {loading ? (
          <div className="stack-md" aria-busy="true">
            {['a', 'b', 'c', 'd'].map(key => <Skeleton key={key} className="h-8 w-full" />)}
          </div>
        ) : analysis.genres.length === 0 ? (
          <div className="flex flex-col items-start gap-2">
            <Text variant="meta">Nenhum gênero marcado nas obras deste recorte ainda.</Text>
            <AccentLink to={buildLibraryFilterLink({ tipo: format, status: 'todos' })}>
              Abrir obras
            </AccentLink>
          </div>
        ) : (
          <>
            <ul className="flex flex-col gap-2">
              {visible.map(genre => (
                <li key={genre.id}>
                  <Link
                    to={buildLibraryFilterLink({ tipo: format, status: 'todos', genero: genre.label })}
                    className="-mx-2 block rounded-[var(--radius-input)] px-2 py-1.5 transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <LibraryGenreIcon name={genre.label} className="shrink-0 text-[var(--text-secondary)]" />
                        <span className="min-w-0 truncate t-body text-[var(--text-primary)]">{genre.label}</span>
                      </span>
                      <span className="shrink-0 t-meta tabular-nums text-[var(--text-secondary)]">
                        {plural(genre.count, 'obra', 'obras')}
                      </span>
                    </div>
                    <span className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-hover)]" aria-hidden>
                      <span
                        className="block h-full rounded-full"
                        style={{
                          width: `${Math.round((genre.count / maxCount) * 100)}%`,
                          backgroundColor: format !== 'todos' ? formatColorToken(format) : 'var(--brand-accent)',
                        }}
                      />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {analysis.genres.length > GENRE_LIMIT ? (
              <button
                type="button"
                onClick={() => setExpanded(value => !value)}
                aria-expanded={expanded}
                className="mt-3 inline-flex items-center pointer-coarse:min-h-11 t-body-strong text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
              >
                {expanded ? 'Mostrar menos' : `Ver todos (${analysis.genres.length})`}
              </button>
            ) : null}
          </>
        )}
      </div>
    </Surface>
  );
}

export function LibraryRatingsCard({
  analysis,
  format,
  loading,
  onRate,
}: {
  analysis: LibraryPeriodAnalysis;
  format: LibraryFormatFilter;
  loading: boolean;
  onRate: (targetUrl: string) => void;
}) {
  const { ratings } = analysis;
  const max = Math.max(1, ...ratings.distribution.map(entry => entry.count));
  const rateUrl = buildLibraryFilterLink({ tipo: format, status: 'concluidos', semAvaliacao: true });
  const hasEligibleUnrated = ratings.unratedInPeriod > 0 || ratings.unratedInCollection > 0;
  const subtitle = ratings.eligibleInPeriod > 0
    ? `${ratings.count.toLocaleString('pt-BR')} de ${ratings.eligibleInPeriod.toLocaleString('pt-BR')} avaliadas`
    : undefined;

  return (
    <Surface variant="outlined" padding="lg" className={cn(CARD_CLASS, 'flex flex-col')}>
      <CardHeader
        title="Avaliações"
        subtitle={loading ? undefined : subtitle}
        aside={!loading && ratings.count > 0 && hasEligibleUnrated ? (
          <AppButton variant="ghost" size="sm" onClick={() => onRate(rateUrl)}>
            Avaliar pendentes
          </AppButton>
        ) : undefined}
      />
      {loading ? (
        <Skeleton className="mt-4 h-24 w-full" />
      ) : ratings.count === 0 || ratings.average === null ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-1 py-4 text-center">
          <Star className="h-6 w-6 text-[var(--text-secondary)]" aria-hidden />
          <Text variant="bodyStrong" className="mt-2">
            {ratings.eligibleInPeriod > 0
              ? 'Nenhuma das obras concluídas neste período foi avaliada.'
              : 'Nenhuma obra avaliada neste período.'}
          </Text>
          {hasEligibleUnrated ? (
            <AppButton
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => onRate(rateUrl)}
            >
              Avaliar obras concluídas ({(ratings.unratedInPeriod || ratings.unratedInCollection).toLocaleString('pt-BR')})
            </AppButton>
          ) : (
            <Text variant="meta" className="mt-1">
              Conclua uma obra para registrar sua avaliação.
            </Text>
          )}
        </div>
      ) : (
        <div className="mt-4 flex flex-1 flex-col justify-center gap-6 sm:flex-row sm:items-center">
          <div className="flex shrink-0 flex-col items-center justify-center rounded-[var(--radius-input)] bg-[var(--surface-subtle)] p-4 text-center sm:w-44">
            <Text variant="display" as="p" className="leading-none tabular-nums">
              {ratings.average.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
            </Text>
            <div className="mt-2 flex items-center gap-0.5" aria-hidden>
              {[1, 2, 3, 4, 5].map(n => (
                <Star
                  key={n}
                  className={cn(
                    'h-3.5 w-3.5',
                    n <= Math.round(ratings.average ?? 0) ? 'fill-current text-[var(--brand-accent)]' : 'text-[var(--border-color)]',
                  )}
                />
              ))}
            </div>
            <Text variant="meta" className="mt-1.5 block">
              base: {plural(ratings.count, 'obra', 'obras')}
            </Text>
          </div>
          <ul className="flex flex-1 flex-col gap-2.5">
            {ratings.distribution.map(entry => (
              <li key={entry.stars} className="flex items-center gap-3 t-meta">
                <span className="flex w-9 shrink-0 items-center justify-end gap-1 tabular-nums text-[var(--text-secondary)]">
                  {entry.stars}<Star className="h-3 w-3" aria-hidden />
                </span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--bg-hover)]">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${(entry.count / max) * 100}%`,
                      backgroundColor: format !== 'todos' ? formatColorToken(format) : 'var(--brand-accent)',
                    }}
                  />
                </span>
                <span className={cn('w-8 shrink-0 text-right tabular-nums', entry.count > 0 ? 't-label text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]')}>
                  {entry.count}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Surface>
  );
}

const AUTHORSHIP_LIMIT = 6;

export function LibraryAuthorshipCard({
  analysis,
  format,
  loading,
  showFormatScope = false,
}: {
  analysis: LibraryPeriodAnalysis;
  format: LibraryFormatFilter;
  loading: boolean;
  showFormatScope?: boolean;
}) {
  const [scope, setScope] = useState<'acervo' | 'periodo'>('acervo');
  const [expandedFields, setExpandedFields] = useState<Partial<Record<LibraryAuthorshipField['campo'], boolean>>>({});
  const summary = scope === 'acervo' ? analysis.authorship.collection : analysis.authorship.completedInPeriod;
  const scopeHint = showFormatScope ? ' (livros, mangás e quadrinhos)' : '';
  const subtitle = loading || summary.total === 0
    ? undefined
    : `${summary.filledAny.toLocaleString('pt-BR')} de ${plural(summary.total, 'obra', 'obras')}${scopeHint}`;

  return (
    <Surface variant="outlined" padding="lg" className={CARD_CLASS}>
      <CardHeader
        title="Autoria"
        subtitle={subtitle}
        aside={(
          <SegmentTabs<'acervo' | 'periodo'>
            ariaLabel="Recorte da autoria"
            value={scope}
            onChange={setScope}
            options={[
              { id: 'acervo', label: 'No acervo' },
              { id: 'periodo', label: 'No período' },
            ]}
          />
        )}
      />
      {loading ? (
        <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-3" aria-busy="true">
          {['a', 'b', 'c'].map(key => <Skeleton key={key} className="h-24 w-full" />)}
        </div>
      ) : summary.total === 0 ? (
        <Text variant="meta" className="mt-4 block">
          {scope === 'periodo'
            ? 'Nenhuma obra de leitura concluída neste período.'
            : 'Nenhuma obra com campos de autoria neste recorte.'}
        </Text>
      ) : summary.filledAny === 0 ? (
        scope === 'periodo' && analysis.authorship.collection.filledAny > 0 ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <Text variant="meta">Nenhuma obra concluída neste período tem gênero, país ou raça da autoria preenchidos.</Text>
            <AppButton variant="secondary" size="sm" onClick={() => setScope('acervo')}>
              Ver autoria no acervo
            </AppButton>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <Text variant="meta">Preencha gênero, país ou raça da autoria na ficha das obras para acompanhar aqui.</Text>
            <AccentLink to={buildLibraryFilterLink({ tipo: format, status: 'todos' })}>Abrir obras</AccentLink>
          </div>
        )
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-3">
          {summary.fields.map(field => {
            const expanded = Boolean(expandedFields[field.campo]);
            const visibleGroups = expanded ? field.groups : field.groups.slice(0, AUTHORSHIP_LIMIT);
            const coveragePct = summary.total > 0 ? Math.round((field.filled / summary.total) * 100) : 0;
            return (
              <section
                key={field.campo}
                className="min-w-0 border-t border-[var(--border-subtle)] pt-4 first:border-t-0 first:pt-0 md:border-t-0 md:pt-0"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <Text variant="bodyStrong">{field.rotulo}</Text>
                  <Text variant="meta" className="tabular-nums">
                    {field.filled.toLocaleString('pt-BR')} de {summary.total.toLocaleString('pt-BR')} ({coveragePct}%)
                  </Text>
                </div>
                {field.groups.length === 0 ? (
                  <Text variant="meta" className="mt-2 block text-[var(--text-tertiary)]">Sem dados preenchidos.</Text>
                ) : (
                  <>
                    <ul className="mt-3 flex flex-col gap-3">
                      {visibleGroups.map(group => {
                        const percent = field.filled > 0 ? Math.round((group.count / field.filled) * 100) : 0;
                        return (
                          <li key={group.label}>
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="min-w-0 truncate t-body text-[var(--text-primary)]">{group.label}</span>
                              <span className="shrink-0 t-meta tabular-nums text-[var(--text-secondary)]">
                                {group.count.toLocaleString('pt-BR')} · {percent}%
                              </span>
                            </div>
                            <span className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-hover)]" aria-hidden>
                              <span className="block h-full rounded-full bg-[var(--brand-accent)]" style={{ width: `${percent}%` }} />
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                    {field.groups.length > AUTHORSHIP_LIMIT ? (
                      <button
                        type="button"
                        onClick={() => setExpandedFields(prev => ({ ...prev, [field.campo]: !expanded }))}
                        aria-expanded={expanded}
                        className="mt-3 inline-flex items-center pointer-coarse:min-h-11 t-body-strong text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                      >
                        {expanded ? 'Mostrar menos' : `Mostrar todos (${field.groups.length})`}
                      </button>
                    ) : null}
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}
    </Surface>
  );
}

export { formatUnitAmount };
