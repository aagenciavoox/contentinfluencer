import {INICIO_DA_SEMANA} from '../../../lib/semana.ts';
import type {DragEvent} from 'react';
import {addMonths, format} from 'date-fns';
import {AgendaItem, type BibliotecaItem, Content, Platform, Projeto} from '../../../lib/databaseTypes';
import {
  calendarEntryPillStyle,
  CalendarEventPill,
  CalendarMonthGrid,
} from '../../../components/calendar';
import {cn} from '../../../lib/utils';
import {getDisplayStatus} from '../../contents/lib/contentPipeline';
import {normalizarProgressoLivro} from '../../library/lib/readingGoal';
import {
  ALL_PLATFORMS,
  ALL_STATUSES,
  matchesContentFilters,
} from '../lib/calendarContentFilters';
import {buildPublishCalendarItems, isScheduledItem, publishItemStatus, todayKey, type PublishCalendarConta} from '../lib/publishCalendarItems';
import {PublishCalendarCard, estadoDoCard} from './PublishCalendarCard';
import type {GradeSerie} from '../../editorial/lib/gradeEntries';
import {diaChave, diasCobertos, isPeriodoLeitura, papelNoIntervalo} from '../../projects/lib/agendaEventos';
import {calendarEntryIcon} from './CalendarNetworkIcons';
import {rotuloDaRef} from '../../contas/lib/contas';
import {estaEditado, pendenciasDoRoteiro, rotuloDaEtapaNaTela, rotuloDasPendencias} from '../../contents/lib/esteiraDisplay';
import {
  buildSpanSegments,
  type MultiDaySpanItem,
} from '../lib/calendarMultiDay';
import {
  CALENDAR_DRAG_EVENT_MIME,
  CalendarSpanningBar,
  encodeCalendarDragPayload,
} from './CalendarSpanningBar';

const WEEK_STARTS_ON = INICIO_DA_SEMANA;

type MonthlyCalendarViewProps = {
  contents: Content[];
  platforms: Platform[];
  agendaItems: AgendaItem[];
  projetos: Projeto[];
  bibliotecaItems?: BibliotecaItem[];
  activeLayers: string[];
  searchTerm: string;
  sortValue: string;
  monthsToShow: number;
  onSelectEntry?: (entry: CalendarEntry) => void;
  monthDate?: Date;
  selectedDate?: Date;
  onSelectDate?: (date: Date) => void;
  onEmptyDayClick?: (date: Date) => void;
  onShowMore?: (date: Date) => void;
  dragOverDateKey?: string | null;
  onDayDragOver?: (dateKey: string, event: DragEvent) => void;
  onDayDragLeave?: () => void;
  onDayDrop?: (dateKey: string, event: DragEvent) => void;
  platformFilter?: string;
  statusFilter?: string;
  series?: GradeSerie[];
  redeReferenciaId?: string | null;
};

export type CalendarEntry = {
  id: string;
  type: 'recording' | 'publish' | 'agenda' | 'project';
  label: string;
  date: string;
  time?: string | null;
  secondary?: string;
  color?: string | null;
  contentId?: string;
  plataformaId?: string;
  platformNames?: string[];
  /** Contas deste card, com horário, legenda e status de cada publicação. */
  contas?: PublishCalendarConta[];
  /** Publicação que já foi ao ar. */
  posted?: boolean;
  /** Publicação que ainda vai ao ar, hoje ou depois. */
  scheduled?: boolean;
  /** Roteiro com a edição (ou o design) pronta, ainda sem programar nem postar. */
  editado?: boolean;
  agendaId?: string;
  projetoId?: string;
  agendaTipo?: string;
  bibliotecaItemId?: string | null;
  dateStart?: string;
  dateEnd?: string;
  completed?: boolean;
  progressPercent?: number | null;
  span?: 'single' | 'start' | 'middle' | 'end';
};

export function extractMultiDaySpans(entriesByDate: Map<string, CalendarEntry[]>): MultiDaySpanItem[] {
  const seen = new Map<string, MultiDaySpanItem>();
  entriesByDate.forEach(entries => {
    entries.forEach(entry => {
      if (!entry.agendaId || !entry.dateStart || !entry.dateEnd || entry.dateEnd <= entry.dateStart) return;
      if (seen.has(entry.agendaId)) return;
      seen.set(entry.agendaId, {
        id: entry.agendaId,
        agendaId: entry.agendaId,
        label: entry.label,
        dateStart: entry.dateStart,
        dateEnd: entry.dateEnd,
        agendaTipo: entry.agendaTipo,
        secondary: entry.secondary,
        color: entry.color,
        projetoId: entry.projetoId,
        bibliotecaItemId: entry.bibliotecaItemId,
        completed: entry.completed,
        progressPercent: entry.progressPercent,
      });
    });
  });
  return Array.from(seen.values());
}

export function buildCalendarEntries(
  contents: Content[],
  platforms: Platform[],
  agendaItems: AgendaItem[],
  projetos: Projeto[],
  activeLayers: string[],
  searchTerm: string,
  sortValue: string,
  filters?: {
    platformFilter?: string;
    statusFilter?: string;
    series?: GradeSerie[];
    redeReferenciaId?: string | null;
    bibliotecaItems?: BibliotecaItem[];
  },
) {
  const map = new Map<string, CalendarEntry[]>();
  const normalizedSearch = searchTerm.trim().toLowerCase();

  const push = (date: string | null | undefined, entry: CalendarEntry) => {
    if (!date) return;

    if (normalizedSearch) {
      const haystack = [entry.label, entry.secondary || ''].join(' ').toLowerCase();
      if (!haystack.includes(normalizedSearch)) return;
    }

    const key = date.slice(0, 10);
    const current = map.get(key) || [];
    current.push({...entry, date: key});
    map.set(key, current);
  };

  const platformFilter = filters?.platformFilter || ALL_PLATFORMS;
  const statusFilter = filters?.statusFilter || ALL_STATUSES;
  const contentFilterActive = platformFilter !== ALL_PLATFORMS || statusFilter !== ALL_STATUSES;

  if (activeLayers.includes('recordings')) {
    contents.forEach(content => {
      const status = getDisplayStatus(content);
      const editado = estaEditado(content, platforms);
      const platformNames = content.plataformas.map(
        plataforma => rotuloDaRef(plataforma.platformId, platforms),
      );
      if (!matchesContentFilters({platformNames, status, platformFilter, statusFilter, editado})) return;
      push(content.recordingDate, {
        id: `${content.id}-rec`,
        type: 'recording',
        label: content.title || '(sem título)',
        date: '',
        contentId: content.id,
        secondary: (editado ? rotuloDaEtapaNaTela(content, platforms) : status) || 'Gravação',
      });
    });
  }

  if (activeLayers.includes('posts')) {
    const publishItems = buildPublishCalendarItems({
      contents,
      platforms,
      series: filters?.series ?? [],
      redeReferenciaId: filters?.redeReferenciaId ?? null,
      platformFilter,
    });
    const hoje = todayKey();
    publishItems.forEach(item => {
      const content = contents.find(candidate => candidate.id === item.contentId);
      if (!content) return;
      const status = publishItemStatus(content, item, hoje);
      // Conta já programada ou postada mantém a própria cor; o resto do roteiro editado fica com a de Editado.
      const editado = !item.posted && !isScheduledItem(item, content) && estaEditado(content, platforms);
      if (!matchesContentFilters({
        platformNames: item.platformNames,
        status,
        platformFilter,
        statusFilter,
        editado,
      })) return;
      const etapaNaTela = rotuloDaEtapaNaTela(content, platforms);
      const pendencias = rotuloDasPendencias(pendenciasDoRoteiro(content, platforms));
      const networkLabel = platformFilter === ALL_PLATFORMS
        ? [etapaNaTela, pendencias].filter(Boolean).join(' · ') || 'Publicação'
        : [item.platformNames[0] || platformFilter, etapaNaTela, pendencias].filter(Boolean).join(' · ');
      push(item.date, {
        id: item.id,
        type: 'publish',
        label: content.title || '(sem título)',
        date: '',
        time: item.time,
        contentId: content.id,
        plataformaId: item.plataformaId,
        platformNames: item.platformNames,
        contas: item.contas,
        posted: item.posted,
        scheduled: isScheduledItem(item, content),
        editado,
        secondary: networkLabel,
      });
    });
  }

  const showAgenda = activeLayers.includes('agenda');
  const showReadings = activeLayers.includes('readings');
  const bibliotecaById = new Map(
    (filters?.bibliotecaItems ?? [])
      .filter(b => !b.deletedAt)
      .map(b => [b.id, b]),
  );

  if ((showAgenda || showReadings) && !contentFilterActive) {
    agendaItems.forEach(item => {
      const periodo = isPeriodoLeitura(item.tipo);
      if (periodo && !showReadings) return;
      if (!periodo && !showAgenda) return;

      const linkedProjeto = item.projetoId ? projetos.find(p => p.id === item.projetoId) : null;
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

      const dias = diasCobertos(item);
      const inicio = diaChave(item.date);
      const fim = diaChave(item.dateEnd) || inicio;
      dias.forEach(dia => {
        const papel = papelNoIntervalo(dia, inicio, fim);
        push(dia, {
          id: dias.length > 1 ? `${item.id}:${dia}` : item.id,
          type: 'agenda',
          label: linkedProjeto ? `${item.title} · ${linkedProjeto.nome}` : item.title,
          date: '',
          dateStart: inicio,
          dateEnd: fim,
          time: papel === 'start' || papel === 'single' ? item.time : null,
          agendaId: item.id,
          projetoId: item.projetoId ?? undefined,
          agendaTipo: item.tipo,
          bibliotecaItemId: bibId,
          completed: Boolean(item.completedAt),
          progressPercent,
          span: papel,
          secondary: linkedProjeto?.nome || item.tipo,
          color: linkedProjeto?.color,
        });
      });
    });
  }

  if (activeLayers.includes('projects') && !contentFilterActive) {
    projetos
      .filter(projeto => !projeto.deletedAt)
      .forEach(projeto => {
        push(projeto.dataInicio, {
          id: `${projeto.id}-start`,
          type: 'project',
          label: projeto.nome,
          date: '',
          projetoId: projeto.id,
          secondary: 'Início do projeto',
          color: projeto.color,
        });

        push(projeto.dataFim, {
          id: `${projeto.id}-deadline`,
          type: 'project',
          label: projeto.nome,
          date: '',
          projetoId: projeto.id,
          secondary: 'Data final',
          color: projeto.color,
        });

        projeto.etapas.forEach(etapa => {
          push(etapa.dataPrazo, {
            id: etapa.id,
            type: 'project',
            label: projeto.nome,
            date: '',
            projetoId: projeto.id,
            secondary: `Etapa: ${etapa.nome}`,
            color: projeto.color,
          });
        });
      });
  }

  const typeOrder: Record<CalendarEntry['type'], number> = {
    recording: 0,
    publish: 1,
    project: 2,
    agenda: 3,
  };

  map.forEach((entries, key) => {
    const sortedEntries = [...entries].sort((left, right) => {
      if (sortValue === 'titulo:asc') {
        return left.label.localeCompare(right.label, 'pt-BR');
      }

      if (sortValue === 'tipo:asc') {
        return typeOrder[left.type] - typeOrder[right.type] || left.label.localeCompare(right.label, 'pt-BR');
      }

      return typeOrder[left.type] - typeOrder[right.type] || left.label.localeCompare(right.label, 'pt-BR');
    });

    map.set(key, sortedEntries);
  });

  return map;
}

const MAX_VISIBLE = 4;

export function MonthlyCalendarView({
  contents,
  platforms,
  agendaItems,
  projetos,
  bibliotecaItems,
  activeLayers,
  searchTerm,
  sortValue,
  monthsToShow,
  onSelectEntry,
  monthDate,
  selectedDate,
  onSelectDate,
  onEmptyDayClick,
  onShowMore,
  dragOverDateKey,
  onDayDragOver,
  onDayDragLeave,
  onDayDrop,
  platformFilter,
  statusFilter,
  series,
  redeReferenciaId,
}: MonthlyCalendarViewProps) {
  const today = new Date();
  const months = monthDate ? [monthDate] : Array.from({length: monthsToShow}, (_, index) => addMonths(today, index));
  const entriesByDate = buildCalendarEntries(
    contents,
    platforms,
    agendaItems,
    projetos,
    activeLayers,
    searchTerm,
    sortValue,
    {platformFilter, statusFilter, series, redeReferenciaId, bibliotecaItems},
  );
  const multiDaySpans = extractMultiDaySpans(entriesByDate);

  const isMultiDay = (entry: CalendarEntry) =>
    Boolean(entry.agendaId && entry.dateStart && entry.dateEnd && entry.dateEnd > entry.dateStart);

  const startDrag = (entry: CalendarEntry, dateKey: string, event: DragEvent) => {
    if (entry.type === 'project') return;
    const payload = entry.agendaId
      ? {kind: 'agenda' as const, id: entry.agendaId, sourceDate: dateKey}
      : entry.type === 'recording' && entry.contentId
        ? {kind: 'recording' as const, id: entry.contentId, sourceDate: dateKey}
        : entry.type === 'publish' && entry.contentId
          ? {kind: 'publish' as const, id: entry.contentId, sourceDate: dateKey, plataformaId: entry.plataformaId}
          : null;
    if (!payload) return;
    event.dataTransfer.setData(CALENDAR_DRAG_EVENT_MIME, encodeCalendarDragPayload(payload));
    event.dataTransfer.effectAllowed = 'move';
  };

  return (
    <div className="stack-lg">
      {months.map(currentMonth => (
        <CalendarMonthGrid
          key={currentMonth.toISOString()}
          anchorDate={currentMonth}
          selectedDate={selectedDate}
          onSelectDate={onSelectDate}
          weekStartsOn={WEEK_STARTS_ON}
          headerFormat="short"
          dayNumberAlign="start"
          minCellHeight={120}
          getDayClassName={dayProps => cn(
            dragOverDateKey === dayProps.dateKey && 'bg-[color-mix(in_srgb,var(--accent)_10%,transparent)]',
          )}
          onDayDragOver={(dayProps, event) => onDayDragOver?.(dayProps.dateKey, event)}
          onDayDragLeave={() => onDayDragLeave?.()}
          onDayDrop={(dayProps, event) => onDayDrop?.(dayProps.dateKey, event)}
          onDayClick={(dayProps, event) => {
            const entries = entriesByDate.get(dayProps.dateKey) || [];
            if (entries.length === 0 && onEmptyDayClick) {
              event.stopPropagation();
              onEmptyDayClick(dayProps.day);
            }
          }}
          renderWeekSpans={weekDays => {
            const layout = buildSpanSegments(weekDays, multiDaySpans);
            if (layout.maxLanes === 0) return null;
            return (
              <div className="stack-xs">
                {layout.lanes.map((laneSegments, laneIndex) => (
                  <div key={`lane-${laneIndex}`} className="grid grid-cols-7">
                    {laneSegments.map(segment => (
                      <CalendarSpanningBar
                        key={`${segment.item.id}-${laneIndex}`}
                        segment={segment}
                        draggable
                        onDragStart={event => {
                          const startDayKey = format(weekDays[segment.startCol], 'yyyy-MM-dd');
                          event.dataTransfer.setData(
                            CALENDAR_DRAG_EVENT_MIME,
                            encodeCalendarDragPayload({
                              kind: 'agenda',
                              id: segment.item.agendaId,
                              sourceDate: startDayKey,
                            }),
                          );
                          event.dataTransfer.effectAllowed = 'move';
                        }}
                        onSelect={seg => {
                          const anchorDay = weekDays[seg.startCol];
                          const dateKey = format(anchorDay, 'yyyy-MM-dd');
                          const match = (entriesByDate.get(dateKey) || []).find(e => e.agendaId === seg.item.agendaId);
                          onSelectDate?.(anchorDay);
                          if (match) {
                            onSelectEntry?.(match);
                          } else {
                            onSelectEntry?.({
                              id: seg.item.id,
                              type: 'agenda',
                              label: seg.item.label,
                              date: dateKey,
                              dateStart: seg.item.dateStart,
                              dateEnd: seg.item.dateEnd,
                              agendaId: seg.item.agendaId,
                              agendaTipo: seg.item.agendaTipo,
                              projetoId: seg.item.projetoId ?? undefined,
                              completed: seg.item.completed,
                              secondary: seg.item.secondary,
                              color: seg.item.color,
                            });
                          }
                        }}
                      />
                    ))}
                  </div>
                ))}
              </div>
            );
          }}
          renderDayContent={dayProps => {
            // Eventos multi-dia já ficam na faixa contínua da semana; aqui só entram os pontuais.
            const entries = (entriesByDate.get(dayProps.dateKey) || []).filter(entry => !isMultiDay(entry));
            const visible = entries.slice(0, MAX_VISIBLE);
            const overflow = entries.length - MAX_VISIBLE;

            return (
              <>
                {visible.map(entry => {
                  const aberto = () => {
                    onSelectEntry?.(entry);
                    onSelectDate?.(dayProps.day);
                  };
                  if (entry.type === 'publish') {
                    return (
                      <div
                        key={entry.id}
                        draggable
                        onDragStart={event => startDrag(entry, dayProps.dateKey, event)}
                      >
                        <PublishCalendarCard
                          label={entry.label}
                          time={entry.time}
                          secondary={entry.secondary}
                          contas={entry.contas}
                          variant="compact"
                          estado={estadoDoCard(entry)}
                          onOpen={aberto}
                        />
                      </div>
                    );
                  }
                  const canDrag = entry.type === 'recording' || Boolean(entry.agendaId);
                  return (
                    <CalendarEventPill
                      key={entry.id}
                      label={entry.label}
                      time={entry.time}
                      secondary={entry.secondary}
                      variant="compact"
                      completed={entry.completed}
                      icon={calendarEntryIcon(entry)}
                      style={calendarEntryPillStyle(entry)}
                      draggable={canDrag}
                      onDragStart={canDrag ? event => startDrag(entry, dayProps.dateKey, event) : undefined}
                      onClick={event => {
                        event.stopPropagation();
                        aberto();
                      }}
                    />
                  );
                })}
                {overflow > 0 ? (
                  <button
                    type="button"
                    onClick={event => {
                      event.stopPropagation();
                      onSelectDate?.(dayProps.day);
                      onShowMore?.(dayProps.day);
                    }}
                    className="w-full px-1 py-0.5 text-left t-label text-[var(--text-secondary)] hover:underline focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                  >
                    +{overflow} mais
                  </button>
                ) : null}
              </>
            );
          }}
        />
      ))}
    </div>
  );
}
