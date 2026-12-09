import { ValorVazio } from '../../../components/ui/ValorVazio';
import { useState, type ReactNode } from 'react';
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
import { FilterChips } from '../../../components/ui/FilterChips';
import { SegmentTabs } from '../../../components/ui/SegmentTabs';
import { Skeleton } from '../../../components/ui/Skeleton';
import { Surface } from '../../../components/ui/Surface';
import { Text } from '../../../components/ui/Text';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { cn } from '../../../lib/utils';
import { LibraryGenreIcon } from '../../library/components/LibraryGenreIcon';
import type { BibliotecaItem } from '../../../lib/databaseTypes';
import {
  LIBRARY_FORMATS,
  formatConsumption,
  formatInfo,
  formatProgress,
  type LibraryAuthorshipField,
  type LibraryFormatFilter,
  type LibraryPeriodAnalysis,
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

export function FormatIcon({ tipo, className }: { tipo: string; className?: string }) {
  const Icon = FORMAT_ICONS[tipo] ?? Sparkles;
  return <Icon className={cn('h-4 w-4', className)} aria-hidden />;
}

export function IconTile({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-input)] bg-[var(--surface-subtle)] text-[var(--text-primary)]">
      {children}
    </span>
  );
}

export function FormatTag({ tipo }: { tipo: BibliotecaItem['tipo'] }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-[var(--bg-hover)] px-2 py-0.5 t-meta">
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
          icon: <FormatIcon tipo={option.id} />,
        }))}
      />
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, caption, loading }: { icon: LucideIcon; label: string; value: number; caption?: string; loading: boolean }) {
  return (
    <Surface variant="outlined" padding="md" className={cn(CARD_CLASS, 'flex items-start gap-3')}>
      <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-input)] bg-[var(--brand-accent-soft)] text-[var(--brand-accent-text)] sm:inline-flex">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <Text variant="meta" className="block">{label}</Text>
        {loading
          ? <Skeleton className="mt-1 h-8 w-14" />
          : <Text variant="display" as="p" className="mt-1 leading-none tabular-nums">{value.toLocaleString('pt-BR')}</Text>}
        {caption ? <Text variant="meta" className="mt-1.5 block text-[var(--text-tertiary)]">{caption}</Text> : null}
      </div>
    </Surface>
  );
}

export function LibraryKpis({ analysis, formatLabel, rangeText, loading }: { analysis: LibraryPeriodAnalysis; formatLabel: string; rangeText: string; loading: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <KpiCard icon={Library} label="Obras no acervo" value={analysis.inCollection} caption={formatLabel} loading={loading} />
      <KpiCard icon={Check} label="Concluídas no período" value={analysis.completed} caption={analysis.completedUndated > 0 ? `${rangeText} · ${analysis.completedUndated} sem data de conclusão` : rangeText} loading={loading} />
      <KpiCard icon={Clock3} label="Em andamento" value={analysis.active} loading={loading} />
      <KpiCard icon={NotebookPen} label="Anotações" value={analysis.notes} loading={loading} />
    </div>
  );
}

export function LibraryConsumptionTable({ analysis, loading, showAllFormats }: { analysis: LibraryPeriodAnalysis; loading: boolean; showAllFormats: boolean }) {
  const isMobile = useIsMobile();
  const [showEmpty, setShowEmpty] = useState(false);
  const emptyRows = analysis.formats.filter(row => row.inCollection === 0);
  // Em "Todos", formatos sem itens ficam recolhidos; com um formato escolhido, a linha sempre aparece.
  const collapsible = showAllFormats && emptyRows.length > 0 && emptyRows.length < analysis.formats.length;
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
      ) : isMobile ? (
        <ul className="mt-4 divide-y divide-[var(--border-subtle)]">
          {rows.map(row => {
            const empty = row.inCollection === 0;
            const metaParts = [
              `Concluídas: ${row.completed}`,
              `Em andamento: ${row.active}`,
              ...(row.amount > 0 ? [formatConsumption(row)] : []),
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
                    <span className={cn('shrink-0', empty && 'opacity-60')}><IconTile><FormatIcon tipo={row.id} /></IconTile></span>
                    <span className={cn('truncate', !empty && 't-body-strong')}>{row.label}</span>
                  </span>
                  <span className={cn('shrink-0 tabular-nums', empty ? 't-meta' : 't-body-strong')}>
                    {row.inCollection} <span className="t-meta font-normal text-[var(--text-secondary)]">no acervo</span>
                  </span>
                </div>
                <Text variant="meta" as="p" className="mt-1.5 pl-11 tabular-nums text-[var(--text-secondary)]">
                  {metaParts.join(' · ')}
                </Text>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[600px] t-body">
            <thead>
              <tr className="bg-[var(--surface-subtle)] t-meta">
                <th className="rounded-l-[var(--radius-input)] px-4 py-2.5 text-left t-label">Formato</th>
                <th className="px-4 py-2.5 text-right t-label">No acervo</th>
                <th className="px-4 py-2.5 text-right t-label">Concluídas</th>
                <th className="px-4 py-2.5 text-right t-label">Em andamento</th>
                <th className="rounded-r-[var(--radius-input)] px-4 py-2.5 text-right t-label">Consumo registrado</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => {
                const empty = row.inCollection === 0;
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
                        <span className={cn(empty && 'opacity-60')}><IconTile><FormatIcon tipo={row.id} /></IconTile></span>
                        <span className={cn(!empty && 't-body-strong')}>{row.label}</span>
                      </span>
                    </td>
                    <td className={cn(numCell, !empty && 't-body-strong')}>{row.inCollection}</td>
                    <td className={numCell}>{row.completed}</td>
                    <td className={numCell}>{row.active}</td>
                    <td className={numCell}>{row.amount > 0 ? formatConsumption(row) : <ValorVazio />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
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

const ACTIVE_LIMIT = 4;

export function LibraryActiveCard({ analysis, loading }: { analysis: LibraryPeriodAnalysis; loading: boolean }) {
  // Itens com progresso informado primeiro.
  const ordered = [...analysis.activeItems].sort((a, b) => Number(b.total > 0 || b.current > 0) - Number(a.total > 0 || a.current > 0));
  const visible = ordered.slice(0, ACTIVE_LIMIT);
  return (
    <Surface variant="outlined" padding="lg" className={cn(CARD_CLASS, 'flex flex-col')}>
      <CardHeader
        title="Em andamento"
        aside={analysis.activeItems.length > 0 ? <AccentLink to="/biblioteca?status=andamento">Ver todos</AccentLink> : undefined}
      />
      <div className="mt-4 flex-1">
        {loading ? (
          <div className="stack-md" aria-busy="true">
            {['a', 'b', 'c'].map(key => <Skeleton key={key} className="h-9 w-full" />)}
          </div>
        ) : visible.length === 0 ? (
          <Text variant="meta">Nada em andamento agora.</Text>
        ) : (
          <ul>
            {visible.map(entry => {
              const hasProgress = entry.total > 0 || entry.current > 0;
              const percent = entry.total > 0 ? Math.min(100, Math.round((entry.current / entry.total) * 100)) : null;
              return (
                <li key={entry.id} className="border-b border-[var(--border-subtle)] py-2 first:pt-0 last:border-b-0 last:pb-0">
                  <Link
                    to={`/biblioteca/${entry.id}`}
                    className="-mx-2 flex items-center gap-3 rounded-[var(--radius-input)] px-2 py-1.5 transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                  >
                    <IconTile><FormatIcon tipo={entry.tipo} /></IconTile>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 flex-1 truncate t-body-strong text-[var(--text-primary)]">{entry.title}</span>
                        <FormatTag tipo={entry.tipo} />
                      </div>
                      <div className="mt-1.5">
                        {hasProgress ? (
                          <div className="flex items-center gap-3">
                            {percent !== null ? (
                              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-hover)]" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                                <span className="block h-full rounded-full bg-[var(--brand-accent)]" style={{ width: `${percent}%` }} />
                              </span>
                            ) : null}
                            <span className="shrink-0 t-meta tabular-nums text-[var(--text-secondary)]">
                              {formatProgress(entry.current, entry.total, entry.unit)}{percent !== null && entry.unit !== 'percentual' ? ` · ${percent}%` : ''}
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2 t-meta">
                            <span className="text-[var(--text-tertiary)]">Sem progresso</span>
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
        title="Anotações"
        aside={<AccentLink to="/biblioteca/anotacoes">Ver todas</AccentLink>}
      />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-[var(--radius-input)] bg-[var(--surface-subtle)] px-3 py-2.5">
          {loading ? (
            <Skeleton className="h-6 w-12" />
          ) : (
            <Text variant="sectionTitle" as="p" className="leading-tight tabular-nums">
              {analysis.notes.toLocaleString('pt-BR')}
            </Text>
          )}
          <Text variant="meta" className="mt-0.5 block">
            {analysis.notes === 1 ? 'anotação' : 'anotações'}
          </Text>
        </div>
        <div className="rounded-[var(--radius-input)] bg-[var(--surface-subtle)] px-3 py-2.5">
          {loading ? (
            <Skeleton className="h-6 w-12" />
          ) : (
            <Text variant="sectionTitle" as="p" className="leading-tight tabular-nums">
              {analysis.itemsAnnotated.toLocaleString('pt-BR')}
            </Text>
          )}
          <Text variant="meta" className="mt-0.5 block">
            {analysis.itemsAnnotated === 1 ? 'obra anotada' : 'obras anotadas'}
          </Text>
        </div>
      </div>
      <div className="mt-4 flex-1 border-t border-[var(--border-subtle)] pt-4">
        <Text variant="bodyStrong">Obras com mais anotações</Text>
        {loading ? (
          <Skeleton className="mt-3 h-9 w-full" />
        ) : analysis.topAnnotated.length === 0 ? (
          <Text variant="meta" className="mt-2 block">Nenhuma anotação registrada neste período.</Text>
        ) : (
          <ul className="mt-2">
            {analysis.topAnnotated.map(entry => (
              <li key={entry.id} className="border-b border-[var(--border-subtle)] py-1.5 last:border-b-0">
                <Link
                  to={`/biblioteca/${entry.id}`}
                  className="-mx-2 flex items-center gap-3 rounded-[var(--radius-input)] px-2 py-1.5 transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                >
                  <IconTile><FormatIcon tipo={entry.tipo} /></IconTile>
                  <span className="min-w-0 flex-1 truncate t-body-strong text-[var(--text-primary)]">{entry.title}</span>
                  <span className="hidden sm:inline-flex"><FormatTag tipo={entry.tipo} /></span>
                  <span className="shrink-0 t-meta tabular-nums text-[var(--text-secondary)]">{plural(entry.notes, 'anotação', 'anotações')}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Surface>
  );
}

export function LibraryGenresCard({ analysis, loading }: { analysis: LibraryPeriodAnalysis; loading: boolean }) {
  const maxCount = Math.max(1, ...analysis.genres.map(genre => genre.count));
  return (
    <Surface variant="outlined" padding="lg" className={CARD_CLASS}>
      <CardHeader title="Gêneros no acervo" />
      <div className="mt-4">
        {loading ? (
          <div className="stack-md" aria-busy="true">
            {['a', 'b', 'c', 'd'].map(key => <Skeleton key={key} className="h-8 w-full" />)}
          </div>
        ) : analysis.genres.length === 0 ? (
          <Text variant="meta">Nenhum gênero marcado nas obras ainda.</Text>
        ) : (
          <ul className="flex flex-col gap-3">
            {analysis.genres.map(genre => (
              <li key={genre.id}>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <LibraryGenreIcon name={genre.label} className="shrink-0 text-[var(--text-secondary)]" />
                    <span className="min-w-0 truncate t-body text-[var(--text-primary)]">{genre.label}</span>
                  </span>
                  <span className="shrink-0 t-meta tabular-nums text-[var(--text-secondary)]">{plural(genre.count, 'obra', 'obras')}</span>
                </div>
                <span className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-hover)]" aria-hidden>
                  <span className="block h-full rounded-full bg-[var(--brand-accent)]" style={{ width: `${Math.round((genre.count / maxCount) * 100)}%` }} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Surface>
  );
}

export function LibraryRatingsCard({ analysis, loading, onRate }: { analysis: LibraryPeriodAnalysis; loading: boolean; onRate: () => void }) {
  const { ratings } = analysis;
  const max = Math.max(1, ...ratings.distribution.map(entry => entry.count));
  return (
    <Surface variant="outlined" padding="lg" className={cn(CARD_CLASS, 'flex flex-col')}>
      <CardHeader title="Avaliações" />
      {loading ? (
        <Skeleton className="mt-4 h-24 w-full" />
      ) : ratings.count === 0 || ratings.average === null ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-1 py-4 text-center">
          <Star className="h-6 w-6 text-[var(--text-secondary)]" aria-hidden />
          <Text variant="bodyStrong" className="mt-2">Nenhuma obra avaliada neste período.</Text>
          <AppButton variant="secondary" size="sm" className="mt-3 border-[var(--brand-accent-text)] text-[var(--brand-accent-text)]" onClick={onRate}>
            Avaliar obras concluídas
          </AppButton>
        </div>
      ) : (
        <div className="mt-4 flex flex-1 flex-col justify-center gap-6 sm:flex-row sm:items-center">
          <div className="flex shrink-0 flex-col items-center justify-center rounded-[var(--radius-input)] bg-[var(--surface-subtle)] p-4 text-center sm:w-40">
            <Text variant="display" as="p" className="leading-none tabular-nums">
              {ratings.average.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
            </Text>
            <div className="mt-2 flex items-center gap-0.5" aria-hidden>
              {[1, 2, 3, 4, 5].map(n => (
                <Star
                  key={n}
                  className={cn('h-3.5 w-3.5', n <= Math.round(ratings.average ?? 0) ? 'fill-current text-[var(--brand-accent)]' : 'text-[var(--border-color)]')}
                />
              ))}
            </div>
            <Text variant="meta" className="mt-1.5 block">média de {plural(ratings.count, 'obra', 'obras')}</Text>
          </div>
          <ul className="flex flex-1 flex-col gap-2.5">
            {ratings.distribution.map(entry => (
              <li key={entry.stars} className="flex items-center gap-3 t-meta">
                <span className="flex w-9 shrink-0 items-center justify-end gap-1 tabular-nums text-[var(--text-secondary)]">
                  {entry.stars}<Star className="h-3 w-3" aria-hidden />
                </span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--bg-hover)]">
                  <span className="block h-full rounded-full bg-[var(--brand-accent)]" style={{ width: `${(entry.count / max) * 100}%` }} />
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

export function LibraryAuthorshipCard({ analysis, loading, showFormatScope = false }: { analysis: LibraryPeriodAnalysis; loading: boolean; showFormatScope?: boolean }) {
  const [scope, setScope] = useState<'acervo' | 'periodo'>('acervo');
  const [expandedFields, setExpandedFields] = useState<Partial<Record<LibraryAuthorshipField['campo'], boolean>>>({});
  const summary = scope === 'acervo' ? analysis.authorship.collection : analysis.authorship.completedInPeriod;
  const scopeHint = showFormatScope ? ' (livros, mangás e quadrinhos)' : '';
  const subtitle = loading || summary.total === 0
    ? undefined
    : scope === 'acervo'
      ? `${summary.filledAny.toLocaleString('pt-BR')} de ${plural(summary.total, 'obra', 'obras')}${scopeHint} com autoria preenchida`
      : `${summary.filledAny.toLocaleString('pt-BR')} de ${plural(summary.total, 'obra concluída', 'obras concluídas')}${scopeHint} no período com autoria preenchida`;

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
      ) : summary.filledAny === 0 ? (
        scope === 'periodo' && analysis.authorship.collection.filledAny > 0 ? (
          <div className="mt-4 flex flex-col items-start gap-3">
            <Text variant="meta">Nenhuma obra concluída neste período tem gênero, país ou raça da autoria preenchidos.</Text>
            <AppButton variant="secondary" size="sm" onClick={() => setScope('acervo')}>
              Ver autoria no acervo
            </AppButton>
          </div>
        ) : (
          <div className="mt-4 flex flex-col items-start gap-3">
            <Text variant="meta">Preencha gênero, país ou raça da autoria na ficha de livros, mangás ou quadrinhos para acompanhar aqui.</Text>
            <AccentLink to="/biblioteca">Abrir acervo</AccentLink>
          </div>
        )
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-3">
          {summary.fields.map(field => {
            const expanded = Boolean(expandedFields[field.campo]);
            const visibleGroups = expanded ? field.groups : field.groups.slice(0, AUTHORSHIP_LIMIT);
            return (
              <section
                key={field.campo}
                className="min-w-0 border-t border-[var(--border-subtle)] pt-4 first:border-t-0 first:pt-0 md:border-t-0 md:pt-0"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <Text variant="bodyStrong">{field.rotulo}</Text>
                  <Text variant="meta" className="tabular-nums">
                    {field.filled > 0 ? plural(field.filled, 'obra', 'obras') : 'Sem registros'}
                  </Text>
                </div>
                {field.groups.length === 0 ? (
                  <Text variant="meta" className="mt-3 block">Nenhum valor preenchido.</Text>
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


