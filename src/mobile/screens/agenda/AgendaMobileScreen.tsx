import {useCallback, useMemo, useState} from 'react';
import { CountBadge } from '../../../components/ui/CountBadge';
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfDay,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isWithinInterval,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import {ptBR} from 'date-fns/locale';
import {INICIO_DA_SEMANA, SEMANA} from '../../../lib/semana';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Radio,
  SearchCheck,
} from 'lucide-react';
import type {AgendaItem, BibliotecaItem, Content, Platform, Projeto, Serie} from '../../../lib/database';
import type {CalendarEntry} from '../../../features/editorial-calendar/components/MonthlyCalendarView';
import {
  describeSpanProgress,
  formatShortDateRange,
} from '../../../features/editorial-calendar/lib/calendarMultiDay';
import {normalizarProgressoLivro} from '../../../features/library/lib/readingGoal';
import {readStoredJson, writeStoredJson} from '../../../lib/browserStorage';
import {cn} from '../../../lib/utils';
import {AppButton} from '../../../components/ui/AppButton';
import {Text} from '../../../components/ui/Text';
import {FilterBar} from '../../../components/ui/FilterBar';
import {MultiFilterChips} from '../../../components/ui/MultiFilterChips';
import {EmptyState} from '../../../components/ui/EmptyState';
import {MobileSearchBar} from '../../components/MobileSearchBar';
import {MobileSegmentTabs} from '../../components/MobileSegmentTabs';
import {getDisplayStatus} from '../../../features/contents/lib/contentPipeline';
import {
  ALL_PLATFORMS,
  ALL_STATUSES,
  CONTENT_STATUS_FILTER_OPTIONS,
  collectPlatformNames,
  matchesContentFilters,
  platformFilterOptions,
} from '../../../features/editorial-calendar/lib/calendarContentFilters';
import {buildPublishCalendarItems, isScheduledItem, publishItemStatus, todayKey, type PublishCalendarConta} from '../../../features/editorial-calendar/lib/publishCalendarItems';
import {UNDATED_PILE_STORAGE_KEY} from '../../../features/editorial-calendar/components/UndatedRoteiroPile';
import {diaChave, diasCobertos, isPeriodoLeitura, papelNoIntervalo} from '../../../features/projects/lib/agendaEventos';
import {rotuloDaRef} from '../../../features/contas/lib/contas';
import {estaEditado, rotuloDaEtapaNaTela} from '../../../features/contents/lib/esteiraDisplay';
import {AgendaMobileCard} from './AgendaMobileCard';

type AgendaTimelineKind = 'agenda' | 'reading' | 'recording' | 'publish' | 'project';

interface AgendaMobileScreenProps {
  contents: Content[];
  platforms: Platform[];
  series: Serie[];
  redeReferenciaId: string | null;
  platformFilter?: string;
  agendaItems: AgendaItem[];
  projetos: Projeto[];
  bibliotecaItems?: BibliotecaItem[];
  listMode?: 'agenda' | 'timeline';
  onListModeChange?: (mode: 'agenda' | 'timeline') => void;
  periodStart?: Date;
  periodEnd?: Date;
  onAddAgenda: () => void;
  onAddPostedVideo: () => void;
  onSelectEntry?: (entry: CalendarEntry) => void;
  onToggleAgendaComplete?: (item: AgendaItem, completed: boolean) => void;
  undatedRoteiros?: Content[];
  onPlaceUndatedRoteiro?: (contentId: string, dateKey: string) => void;
}

interface AgendaTimelineEntry {
  id: string;
  kind: AgendaTimelineKind;
  title: string;
  date: string;
  dateStart?: string;
  dateEnd?: string;
  span?: 'single' | 'start' | 'middle' | 'end';
  time?: string | null;
  secondary?: string | null;
  color?: string | null;
  contentId?: string;
  plataformaId?: string;
  agendaId?: string;
  agendaTipo?: string;
  projetoId?: string;
  platformNames?: string[];
  contas?: PublishCalendarConta[];
  contentStatus?: string;
  posted?: boolean;
  scheduled?: boolean;
  /** Roteiro com a edição (ou o design) pronta, ainda sem programar nem postar. */
  editado?: boolean;
  completed?: boolean;
  progressPercent?: number | null;
}

const DIAS_SEMANA_BASE = [
  {curto: 'Dom', completo: 'Domingo'},
  {curto: 'Seg', completo: 'Segunda-feira'},
  {curto: 'Ter', completo: 'Terça-feira'},
  {curto: 'Qua', completo: 'Quarta-feira'},
  {curto: 'Qui', completo: 'Quinta-feira'},
  {curto: 'Sex', completo: 'Sexta-feira'},
  {curto: 'Sáb', completo: 'Sábado'},
] as const;

const DIAS_SEMANA = [
  ...DIAS_SEMANA_BASE.slice(INICIO_DA_SEMANA),
  ...DIAS_SEMANA_BASE.slice(0, INICIO_DA_SEMANA),
];

const KIND_LABELS: Record<AgendaTimelineKind, string> = {
  agenda: 'Agenda',
  reading: 'Leituras',
  recording: 'Gravação',
  publish: 'Publicação',
  project: 'Projeto',
};

const KIND_ACCENTS: Record<AgendaTimelineKind, string> = {
  agenda: 'var(--accent-green)',
  reading: 'var(--accent-blue)',
  recording: 'var(--accent-orange)',
  publish: 'var(--accent-purple)',
  project: 'var(--accent-blue)',
};

const MOBILE_STORAGE_KEY = 'content-os:calendar-mobile-kinds';
const MOBILE_KINDS_MIGRATED_KEY = 'content-os:calendar-mobile-kinds-reading-v1';
const ALL_KINDS: AgendaTimelineKind[] = ['agenda', 'reading', 'recording', 'publish', 'project'];

function loadMobileKinds(): AgendaTimelineKind[] {
  const stored = readStoredJson<AgendaTimelineKind[]>(MOBILE_STORAGE_KEY, ALL_KINDS);
  const migrated = readStoredJson<boolean>(MOBILE_KINDS_MIGRATED_KEY, false);
  if (!migrated) {
    writeStoredJson(MOBILE_KINDS_MIGRATED_KEY, true);
    if (stored.includes('agenda') && !stored.includes('reading')) {
      const next: AgendaTimelineKind[] = [...stored, 'reading'];
      writeStoredJson(MOBILE_STORAGE_KEY, next);
      return next;
    }
  }
  return stored;
}

function toggleKind(current: AgendaTimelineKind[], kind: AgendaTimelineKind): AgendaTimelineKind[] {
  if (!current.includes(kind)) return [...current, kind];
  if (current.length === 1) return current;
  return current.filter(item => item !== kind);
}

function MobileLayerChips({
  activeKinds,
  onToggle,
  className,
}: {
  activeKinds: AgendaTimelineKind[];
  onToggle: (kind: AgendaTimelineKind) => void;
  className?: string;
}) {
  const ativos = new Set(activeKinds);
  return (
    // Quebra linha em vez de rolar de lado: a última camada não fica cortada sem aviso.
    <MultiFilterChips
      ariaLabel="Camadas da agenda"
      className={className}
      value={activeKinds}
      onChange={next => {
        const proximos = new Set(next);
        const mudou = next.length > activeKinds.length
          ? next.find(kind => !ativos.has(kind))
          : activeKinds.find(kind => !proximos.has(kind));
        if (mudou) onToggle(mudou);
      }}
      options={ALL_KINDS.map(kind => ({
        id: kind,
        label: KIND_LABELS[kind],
        icon: (
          <span
            aria-hidden
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{backgroundColor: KIND_ACCENTS[kind]}}
          />
        ),
      }))}
    />
  );
}

function buildTimelineEntries(
  contents: Content[],
  platforms: Platform[],
  agendaItems: AgendaItem[],
  projetos: Projeto[],
  bibliotecaItems: BibliotecaItem[],
  series: Serie[],
  redeReferenciaId: string | null,
  platformFilter: string,
) {
  const projectById = new Map(projetos.map(p => [p.id, p]));
  const bibliotecaById = new Map(bibliotecaItems.filter(b => !b.deletedAt).map(b => [b.id, b]));
  const entries: AgendaTimelineEntry[] = [];
  const hoje = todayKey();

  agendaItems.forEach(item => {
    const linkedProjeto = item.projetoId ? projectById.get(item.projetoId) : null;
    const periodo = isPeriodoLeitura(item.tipo);
    const projetoLivro = linkedProjeto && item.projetoLivroId
      ? linkedProjeto.livros.find(l => l.id === item.projetoLivroId) ?? null
      : null;
    const bibId = item.bibliotecaItemId || projetoLivro?.bibliotecaItemId || null;
    const livro = bibId ? bibliotecaById.get(bibId) ?? null : null;
    const progressPercent = livro
      ? normalizarProgressoLivro({
          status: livro.status,
          paginasLidas: livro.paginasLidas,
          totalPaginas: livro.totalPaginas ?? item.planoLeitura?.totalPaginas ?? null,
          percentualLido: livro.percentualLido,
        }).percentual
      : null;

    const inicio = diaChave(item.date);
    const fim = diaChave(item.dateEnd) || inicio;
    diasCobertos(item).forEach(dia => {
      entries.push({
        id: dia === inicio ? item.id : `${item.id}:${dia}`,
        kind: periodo ? 'reading' : 'agenda',
        title: item.title,
        date: dia,
        dateStart: inicio,
        dateEnd: fim,
        span: papelNoIntervalo(dia, inicio, fim),
        time: dia === inicio ? item.time : null,
        agendaId: item.id,
        agendaTipo: item.tipo,
        projetoId: item.projetoId ?? undefined,
        secondary: linkedProjeto ? linkedProjeto.nome : item.tipo,
        color: linkedProjeto?.color,
        completed: Boolean(item.completedAt),
        progressPercent,
      });
    });
  });

  contents.forEach(content => {
    const displayStatus = getDisplayStatus(content);
    const editado = estaEditado(content, platforms);
    const platformNames = content.plataformas.map(
      plataforma => rotuloDaRef(plataforma.platformId, platforms),
    );
    if (content.recordingDate) {
      entries.push({
        id: `${content.id}:recording`,
        kind: 'recording',
        title: content.title || 'Roteiro sem título',
        date: content.recordingDate,
        contentId: content.id,
        secondary: (editado ? rotuloDaEtapaNaTela(content, platforms) : displayStatus) || 'Para gravar',
        platformNames,
        contentStatus: displayStatus,
        editado,
      });
    }
    const publishItems = buildPublishCalendarItems({
      contents: [content],
      platforms,
      series,
      redeReferenciaId,
      platformFilter,
    });
    publishItems.forEach(item => {
      if (!item.date) return;
      const publishStatus = publishItemStatus(content, item, hoje);
      entries.push({
        id: item.id,
        kind: 'publish',
        title: content.title || 'Roteiro sem título',
        date: item.date,
        time: item.time,
        contentId: content.id,
        plataformaId: item.plataformaId,
        secondary: item.platformNames.length > 0
          ? item.platformNames.join(' · ')
          : (publishStatus || 'Publicação'),
        platformNames: item.platformNames,
        contas: item.contas,
        contentStatus: publishStatus,
        posted: item.posted,
        scheduled: isScheduledItem(item, content),
        editado: editado && !item.posted && !isScheduledItem(item, content),
      });
    });
  });

  projetos
    .filter(p => !p.deletedAt)
    .forEach(projeto => {
      if (projeto.dataInicio) {
        entries.push({
          id: `${projeto.id}:start`,
          kind: 'project',
          title: projeto.nome,
          date: projeto.dataInicio,
          projetoId: projeto.id,
          secondary: 'Início do projeto',
          color: projeto.color,
        });
      }
      if (projeto.dataFim) {
        entries.push({
          id: `${projeto.id}:deadline`,
          kind: 'project',
          title: projeto.nome,
          date: projeto.dataFim,
          projetoId: projeto.id,
          secondary: 'Data final',
          color: projeto.color,
        });
      }
      projeto.etapas.forEach(etapa => {
        if (!etapa.dataPrazo) return;
        entries.push({
          id: etapa.id,
          kind: 'project',
          title: projeto.nome,
          date: etapa.dataPrazo,
          projetoId: projeto.id,
          secondary: `Etapa: ${etapa.nome}`,
          color: projeto.color,
        });
      });
    });

  return entries.sort((a, b) => {
    const diff = new Date(a.date).getTime() - new Date(b.date).getTime();
    if (diff !== 0) return diff;
    return (a.time || '').localeCompare(b.time || '');
  });
}

export function AgendaMobileScreen({
  contents,
  platforms,
  series,
  redeReferenciaId,
  platformFilter: platformFilterProp = ALL_PLATFORMS,
  agendaItems,
  projetos,
  bibliotecaItems = [],
  listMode = 'agenda',
  onListModeChange,
  periodStart,
  periodEnd,
  onAddAgenda,
  onAddPostedVideo,
  onSelectEntry,
  undatedRoteiros = [],
  onPlaceUndatedRoteiro,
}: AgendaMobileScreenProps) {
  const [search, setSearch] = useState('');
  const [undatedOpen, setUndatedOpenRaw] = useState(() => readStoredJson(UNDATED_PILE_STORAGE_KEY, false));
  const setUndatedOpen = (value: boolean) => {
    setUndatedOpenRaw(value);
    writeStoredJson(UNDATED_PILE_STORAGE_KEY, value);
  };
  const [platformFilter, setPlatformFilter] = useState(platformFilterProp);
  const [statusFilter, setStatusFilter] = useState(ALL_STATUSES);
  const [activeKinds, setActiveKindsRaw] = useState<AgendaTimelineKind[]>(loadMobileKinds);
  const [calendarMonth, setCalendarMonth] = useState(() => startOfMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

  const setActiveKinds = useCallback(
    (updater: AgendaTimelineKind[] | ((prev: AgendaTimelineKind[]) => AgendaTimelineKind[])) => {
      setActiveKindsRaw(prev => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        writeStoredJson(MOBILE_STORAGE_KEY, next);
        return next;
      });
    },
    []
  );

  const handleSelectDate = useCallback((day: Date) => {
    setSelectedDate(prev => (prev && isSameDay(prev, day) ? null : day));
  }, []);

  const today = startOfDay(new Date());
  const upcomingEnd = endOfDay(addDays(today, 60));
  const rangeStart = periodStart ? startOfDay(periodStart) : today;
  const rangeEnd = periodEnd ? endOfDay(periodEnd) : upcomingEnd;
  const isTimeline = listMode === 'timeline';

  const timeline = useMemo(
    () => buildTimelineEntries(contents, platforms, agendaItems, projetos, bibliotecaItems, series, redeReferenciaId, platformFilter),
    [agendaItems, bibliotecaItems, contents, platformFilter, platforms, projetos, redeReferenciaId, series]
  );

  const platformNames = useMemo(
    () => collectPlatformNames(
      platforms,
      timeline.flatMap(entry => entry.platformNames ?? []),
    ),
    [platforms, timeline],
  );

  const passesContentFilter = useCallback((entry: AgendaTimelineEntry) => {
    if (entry.kind === 'agenda' || entry.kind === 'reading' || entry.kind === 'project') {
      return platformFilter === ALL_PLATFORMS && statusFilter === ALL_STATUSES;
    }
    return matchesContentFilters({
      platformNames: entry.platformNames ?? [],
      status: entry.contentStatus ?? '',
      platformFilter,
      statusFilter,
      editado: entry.editado,
    });
  }, [platformFilter, statusFilter]);

  const isMultiDayEntry = (entry: AgendaTimelineEntry) =>
    Boolean(entry.agendaId && entry.dateStart && entry.dateEnd && entry.dateEnd > entry.dateStart);

  // dots per date for calendar grid + span bar indicator for multi-day items
  const {kindsByDate, spanByDate} = useMemo(() => {
    const kindsMap = new Map<string, Set<AgendaTimelineKind>>();
    const spanMap = new Map<string, {role: 'start' | 'middle' | 'end'; color: string}>();
    timeline.forEach(entry => {
      if (!activeKinds.includes(entry.kind) || !passesContentFilter(entry)) return;
      const key = entry.date.slice(0, 10);
      if (isMultiDayEntry(entry) && entry.span && entry.span !== 'single') {
        if (!spanMap.has(key)) {
          spanMap.set(key, {
            role: entry.span,
            color: entry.completed ? 'var(--status-posted)' : (entry.color || KIND_ACCENTS[entry.kind]),
          });
        }
        return;
      }
      if (!kindsMap.has(key)) kindsMap.set(key, new Set());
      kindsMap.get(key)!.add(entry.kind);
    });
    return {kindsByDate: kindsMap, spanByDate: spanMap};
  }, [activeKinds, passesContentFilter, timeline]);

  const {multiDaySummary, filteredEntries} = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = timeline
      .filter(passesContentFilter)
      .filter(entry => {
        const d = parseISO(entry.date);
        if (selectedDate) return isSameDay(d, selectedDate);
        if (isTimeline) return isWithinInterval(d, {start: rangeStart, end: rangeEnd});
        return isWithinInterval(d, {start: today, end: upcomingEnd});
      })
      .filter(entry => activeKinds.includes(entry.kind))
      .filter(entry => {
        if (!q) return true;
        return [entry.title, entry.secondary || '', KIND_LABELS[entry.kind]]
          .join(' ').toLowerCase().includes(q);
      });

    // Quando um dia específico está selecionado, mostra todos os itens daquele dia (incluindo leituras com "Dia X de Y").
    if (selectedDate) {
      return {multiDaySummary: [] as AgendaTimelineEntry[], filteredEntries: matched};
    }

    // Sem dia selecionado: deduplica eventos multi-dia numa seção "Em andamento no período" no topo.
    const seenMulti = new Map<string, AgendaTimelineEntry>();
    const dailyOnly: AgendaTimelineEntry[] = [];
    matched.forEach(entry => {
      if (isMultiDayEntry(entry) && entry.agendaId) {
        if (!seenMulti.has(entry.agendaId)) seenMulti.set(entry.agendaId, entry);
      } else {
        dailyOnly.push(entry);
      }
    });
    return {
      multiDaySummary: Array.from(seenMulti.values()),
      filteredEntries: dailyOnly,
    };
  }, [activeKinds, isTimeline, passesContentFilter, rangeEnd, rangeStart, search, selectedDate, timeline, today, upcomingEnd]);

  const totalVisibleCount = multiDaySummary.length + filteredEntries.length;

  const groupedEntries = useMemo(() => {
    return filteredEntries.reduce<Array<{label: string; items: AgendaTimelineEntry[]}>>((acc, entry) => {
      const label = format(parseISO(entry.date), "EEEE, dd 'de' MMMM", {locale: ptBR});
      const existing = acc.find(g => g.label === label);
      if (existing) {
        existing.items.push(entry);
        return acc;
      }
      acc.push({label, items: [entry]});
      return acc;
    }, []);
  }, [filteredEntries]);

  // Calendar grid data
  const monthStart = startOfMonth(calendarMonth);
  const monthEnd = endOfMonth(calendarMonth);
  const gridStart = startOfWeek(monthStart, SEMANA);
  const gridEnd = endOfWeek(monthEnd, SEMANA);
  const days = eachDayOfInterval({start: gridStart, end: gridEnd});

  return (
    <div className="stack-lg">
      {/* O <main> do shell já tem px-4; o px-4 daqui dobrava a margem lateral. */}
      <div className="stack-md">
        {onListModeChange ? (
          <MobileSegmentTabs
            tabs={[
              {value: 'agenda', label: 'Agenda'},
              {value: 'timeline', label: 'Linha do tempo'},
            ]}
            value={listMode}
            onChange={value => onListModeChange(value as 'agenda' | 'timeline')}
          />
        ) : null}
      </div>
      {/* Calendar card — operational Agenda keeps month picker; Timeline is temporal list */}
      {!isTimeline ? (
      <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-color)] bg-[var(--bg-secondary)]">

        {/* Header: month nav + actions on second row */}
        <div className="stack-md px-4 pt-4 pb-3">
          <div className="flex items-center justify-center gap-1">
            <button
              type="button"
              onClick={() => setCalendarMonth(m => subMonths(m, 1))}
              aria-label="Mês anterior"
              className="flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-input)] transition-all active:scale-90 hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              <ChevronLeft className="h-4 w-4 text-[var(--text-tertiary)]" />
            </button>
            <Text variant="itemTitle" as="span" className="min-w-[120px] text-center first-letter:uppercase text-[var(--text-primary)]">
              {format(calendarMonth, "MMMM 'de' yyyy", {locale: ptBR})}
            </Text>
            <button
              type="button"
              onClick={() => setCalendarMonth(m => addMonths(m, 1))}
              aria-label="Próximo mês"
              className="flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-input)] transition-all active:scale-90 hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
            >
              <ChevronRight className="h-4 w-4 text-[var(--text-tertiary)]" />
            </button>
            {!isSameMonth(calendarMonth, today) ? (
              <AppButton
                variant="ghost"
                size="sm"
                onClick={() => {
                  setCalendarMonth(startOfMonth(today));
                  setSelectedDate(null);
                }}
              >
                Hoje
              </AppButton>
            ) : null}
          </div>
        </div>

        <MobileLayerChips
          activeKinds={activeKinds}
          onToggle={kind => setActiveKinds(current => toggleKind(current, kind))}
          className="px-4 pb-3"
        />

        {/* Day-of-week labels */}
        <div className="grid grid-cols-7 border-t border-[var(--border-color)] bg-[var(--bg-hover)]/30">
          {DIAS_SEMANA.map(dia => (
            <div key={dia.curto} aria-label={dia.completo} className="py-1.5 text-center t-label text-[var(--text-tertiary)]">
              {dia.curto}
            </div>
          ))}
        </div>

        {/* Day grid */}
        <div className="grid grid-cols-7 border-t border-[var(--border-color)]">
          {days.map((day, index) => {
            const dateKey = format(day, 'yyyy-MM-dd');
            const kinds = kindsByDate.get(dateKey);
            const kindsArray = kinds ? [...kinds] : [];
            const daySpan = spanByDate.get(dateKey);
            const isCurrentMonth = isSameMonth(day, calendarMonth);
            const isToday = isSameDay(day, today);
            const isSelected = selectedDate ? isSameDay(day, selectedDate) : false;
            const isLastCol = (index + 1) % 7 === 0;

            return (
              <button
                key={dateKey}
                type="button"
                onClick={() => handleSelectDate(day)}
                aria-label={`${format(day, "d 'de' MMMM", {locale: ptBR})}${isToday ? ', hoje' : ''}${daySpan ? ', período em andamento' : ''}${kindsArray.length > 0 ? `, ${kindsArray.map(kind => KIND_LABELS[kind]).join(', ')}` : ''}`}
                aria-pressed={isSelected}
                className={cn(
                  'relative flex flex-col items-center gap-1 border-b border-r border-[var(--border-color)] py-2 transition-all',
                  'cursor-pointer active:scale-95 select-none focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
                  isLastCol && 'border-r-0',
                  isSelected && 'bg-[var(--bg-hover)]'
                )}
              >
                <div
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-full t-label',
                    isSelected && 'bg-[var(--brand-accent-strong)] text-[var(--brand-on-accent)]',
                    isToday && !isSelected && 'bg-[var(--brand-accent-soft)] text-[var(--brand-accent-text)]',
                    // Dia de outro mês: texto terciário em vez de opacidade 20% (que derrubava o contraste).
                    !isToday && !isSelected && (isCurrentMonth ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]')
                  )}
                >
                  {format(day, 'd')}
                </div>

                {daySpan ? (
                  <span
                    aria-hidden
                    className={cn(
                      'block h-[3px] w-full',
                      daySpan.role === 'start' && 'ml-2 w-[calc(100%-0.5rem)] rounded-l-full',
                      daySpan.role === 'end' && 'mr-2 w-[calc(100%-0.5rem)] rounded-r-full',
                      !isCurrentMonth && 'opacity-50',
                    )}
                    style={{backgroundColor: daySpan.color}}
                  />
                ) : null}

                <div className={cn('flex gap-0.5 min-h-[5px]', !isCurrentMonth && 'opacity-50')} aria-hidden>
                  {kindsArray.slice(0, 3).map(kind => (
                    <span
                      key={kind}
                      className="h-[5px] w-[5px] rounded-full shrink-0"
                      style={{backgroundColor: KIND_ACCENTS[kind]}}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </section>
      ) : null}

      <section className="stack-md">
        <MobileSearchBar
          value={search}
          onChange={setSearch}
          placeholder="Buscar evento, gravação, projeto…"
        />
        <FilterBar
          size="compact"
          showSearch={false}
          searchValue=""
          onSearchChange={() => undefined}
          filters={[
            {
              id: 'platform',
              label: 'Plataforma',
              value: platformFilter,
              onChange: setPlatformFilter,
              options: platformFilterOptions(platformNames),
            },
            {
              id: 'status',
              label: 'Status',
              value: statusFilter,
              onChange: setStatusFilter,
              options: CONTENT_STATUS_FILTER_OPTIONS,
            },
          ]}
        />

        {isTimeline ? (
          <MobileLayerChips
            activeKinds={activeKinds}
            onToggle={kind => setActiveKinds(current => toggleKind(current, kind))}
            className="pb-1"
          />
        ) : null}

        <div className="flex items-center justify-between px-1">
          {selectedDate ? (
            <>
              <Text variant="label" as="p" className="text-[var(--text-primary)]">
                {format(selectedDate, "EEEE, dd 'de' MMMM", {locale: ptBR})}
                <Text variant="bodyStrong" as="span" className="ml-2 text-[var(--text-tertiary)]">
                  · {totalVisibleCount}
                </Text>
              </Text>
              <AppButton variant="secondary" size="xs" onClick={() => setSelectedDate(null)}>
                Ver todos
              </AppButton>
            </>
          ) : (
            <Text variant="label" as="p" className="text-[var(--text-tertiary)]">
              {isTimeline
                ? `${format(rangeStart, 'd MMM', {locale: ptBR})} – ${format(rangeEnd, 'd MMM', {locale: ptBR})}`
                : 'Próximos 60 dias'}
              <span className="ml-2 text-[var(--text-primary)]">· {totalVisibleCount}</span>
            </Text>
          )}
        </div>

        {totalVisibleCount === 0 ? (
          <EmptyState compact
            title="Nada por aqui"
            description={
              search.trim()
                ? 'Nada com essa busca.'
                : selectedDate
                  ? 'Nenhum evento nesse dia. Toque em Novo evento para adicionar.'
                  : isTimeline
                    ? 'Nenhum evento neste período com as camadas ativas.'
                    : 'Nenhum evento nos próximos 60 dias com as camadas ativas.'
            }
            action={
              search.trim() ? (
                <AppButton variant="secondary" fullWidth onClick={() => setSearch('')}>
                  Limpar busca
                </AppButton>
              ) : (
                <AppButton variant="secondary" fullWidth onClick={onAddAgenda} leftIcon={<Plus className="h-4 w-4" />}>
                  Novo evento
                </AppButton>
              )
            }
            icon={<SearchCheck className="h-8 w-8" />}
          />
        ) : (
          <div className="stack-lg">
            {multiDaySummary.length > 0 ? (
              <div className="stack-sm">
                <Text variant="label" as="p" className="px-1 text-[var(--text-tertiary)]">
                  Em andamento no período
                </Text>
                <div className="stack-sm">
                  {multiDaySummary.map(entry => {
                    const rangeLabel = entry.dateStart && entry.dateEnd
                      ? formatShortDateRange(entry.dateStart, entry.dateEnd)
                      : null;
                    return (
                      <AgendaMobileCard
                        key={`multi-${entry.agendaId || entry.id}`}
                        kind={entry.kind}
                        title={entry.title}
                        date={entry.dateStart || entry.date}
                        dateRangeLabel={rangeLabel}
                        progressPercent={entry.progressPercent}
                        secondary={entry.secondary}
                        color={entry.color}
                        agendaTipo={entry.agendaTipo}
                        completed={entry.completed}
                        onClick={() =>
                          onSelectEntry?.({
                            id: entry.id,
                            type: 'agenda',
                            label: entry.title,
                            date: entry.dateStart || entry.date,
                            dateStart: entry.dateStart,
                            dateEnd: entry.dateEnd,
                            time: entry.time,
                            secondary: entry.secondary || undefined,
                            color: entry.color,
                            agendaId: entry.agendaId,
                            agendaTipo: entry.agendaTipo,
                            projetoId: entry.projetoId,
                            completed: entry.completed,
                            progressPercent: entry.progressPercent,
                          })
                        }
                      />
                    );
                  })}
                </div>
              </div>
            ) : null}

            {groupedEntries.map(group => (
              <div key={group.label} className="stack-sm">
                <Text variant="label" as="p" className="px-1 text-[var(--text-tertiary)]">{group.label}</Text>

                <div className="stack-sm">
                  {group.items.map(entry => {
                    const calendarType =
                      entry.kind === 'recording'
                        ? 'recording'
                        : entry.kind === 'publish'
                          ? 'publish'
                          : entry.kind === 'agenda' || entry.kind === 'reading'
                            ? 'agenda'
                            : 'project';
                    const spanInfo = isMultiDayEntry(entry) && entry.dateStart && entry.dateEnd
                      ? describeSpanProgress(entry.date, entry.dateStart, entry.dateEnd)
                      : null;
                    return (
                      <AgendaMobileCard
                        key={entry.id}
                        kind={entry.kind}
                        title={entry.title}
                        date={entry.date}
                        dateRangeLabel={spanInfo?.rangeLabel}
                        spanProgressLabel={spanInfo?.label}
                        progressPercent={entry.progressPercent}
                        time={entry.time}
                        secondary={entry.secondary}
                        color={entry.color}
                        agendaTipo={entry.agendaTipo}
                        platformNames={entry.platformNames}
                        contas={entry.contas}
                        contentStatus={entry.contentStatus}
                        posted={entry.posted}
                        scheduled={entry.scheduled}
                        editado={entry.editado}
                        completed={entry.completed}
                        onClick={() =>
                          onSelectEntry?.({
                            id: entry.id,
                            type: calendarType,
                            label: entry.title,
                            date: entry.date,
                            dateStart: entry.dateStart,
                            dateEnd: entry.dateEnd,
                            time: entry.time,
                            secondary: entry.secondary || undefined,
                            color: entry.color,
                            contentId: entry.contentId,
                            plataformaId: entry.plataformaId,
                            platformNames: entry.platformNames,
                            contas: entry.contas,
                            posted: entry.posted,
                            scheduled: entry.scheduled,
                            agendaId: entry.agendaId,
                            agendaTipo: entry.agendaTipo,
                            projetoId: entry.projetoId,
                            completed: entry.completed,
                            progressPercent: entry.progressPercent,
                          })
                        }
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {undatedRoteiros.length > 0 ? (
        <section className="stack-sm">
          <button
            type="button"
            aria-expanded={undatedOpen}
            onClick={() => setUndatedOpen(!undatedOpen)}
            className="flex min-h-11 w-full items-center justify-between gap-3 text-left focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
          >
            <Text variant="sectionTitle"><span className="inline-flex items-center gap-1.5">Roteiros sem data <CountBadge count={undatedRoteiros.length} /></span></Text>
            <ChevronDown
              className={cn('h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform', undatedOpen && 'rotate-180')}
              aria-hidden
            />
          </button>
          {undatedOpen ? (
            <Text variant="meta" className="text-[var(--text-secondary)]">
              Escolha o dia da publicação.
            </Text>
          ) : null}
          {undatedOpen ? undatedRoteiros.map(content => (
            <div key={content.id} className="flex items-center justify-between gap-3 rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2">
              <Text variant="itemTitle" as="p" className="min-w-0 truncate text-[var(--text-primary)]">
                {content.title || 'Roteiro sem título'}
              </Text>
              <AppButton
                variant="secondary"
                size="xs"
                onClick={() => onPlaceUndatedRoteiro?.(
                  content.id,
                  format(selectedDate ?? new Date(), 'yyyy-MM-dd'),
                )}
              >
                {selectedDate ? `Colocar em ${format(selectedDate, 'd MMM', {locale: ptBR})}` : 'Colocar hoje'}
              </AppButton>
            </div>
          )) : null}
        </section>
      ) : null}
      {/* Espaço para a barra fixa inferior e ações fixas da Agenda (substitui bottom nav nesta tela). */}
      <div aria-hidden className="h-20" />
      <div className="fixed inset-x-0 bottom-0 z-[90] border-t border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))]">
        <div className="mx-auto grid max-w-md grid-cols-2 gap-2">
          <AppButton variant="secondary" fullWidth onClick={onAddPostedVideo} aria-label="Registrar vídeo publicado" leftIcon={<Radio className="h-4 w-4" aria-hidden />}>
            Já publiquei
          </AppButton>
          <AppButton variant="primary" fullWidth onClick={onAddAgenda} leftIcon={<Plus className="h-4 w-4" aria-hidden />}>
            Novo evento
          </AppButton>
        </div>
      </div>
    </div>
  );
}
