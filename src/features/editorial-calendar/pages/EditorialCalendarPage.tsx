import {INICIO_DA_SEMANA, SEMANA} from '../../../lib/semana.ts';
import { ValorVazio } from '../../../components/ui/ValorVazio';
import {useCallback, useEffect, useMemo, useState, type DragEvent, type ReactNode} from 'react';
import {Link, useLocation, useNavigate, useSearchParams} from 'react-router-dom';
import {
  addDays,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isWithinInterval,
  parseISO,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import {ptBR} from 'date-fns/locale';
import {BookOpen, CalendarDays, CheckCircle2, ChevronDown, Clock, FileText, FolderKanban, Mic2, PanelLeft, PanelRight, Plus, Radio, Send, Target, X} from 'lucide-react';
import {
  calendarEntryPillStyle,
  CalendarDesktopShell,
  CalendarEventPill,
  CalendarLayerChecklist,
  CalendarMiniMonth,
  CalendarPeriodNav,
  CalendarQuickCreatePopover,
} from '../../../components/calendar';
import type {QuickCreateEventPayload} from '../../../components/calendar/CalendarQuickCreatePopover';
import {AppButton} from '../../../components/ui/AppButton';
import {Badge} from '../../../components/ui/Badge';
import {EmptyState} from '../../../components/ui/EmptyState';
import {FilterBar} from '../../../components/ui/FilterBar';
import {MultiFilterChips} from '../../../components/ui/MultiFilterChips';
import {PageToolbar} from '../../../components/ui/PageToolbar';
import {Surface} from '../../../components/ui/Surface';
import {Text} from '../../../components/ui/Text';
import {SelectField} from '../../../components/ui/SelectField';
import {TagSelect} from '../../../components/ui/TagSelect';
import {ToolbarSearchInput} from '../../../components/ui/ToolbarSearchInput';
import {PageLayout} from '../../../layouts/page/PageLayout';
import {DesktopPageHeader} from '../../../layouts/page/DesktopPageHeader';
import {PAGE_SECTION} from '../../../layouts/navigation/navConfig';
import {Dialog} from '../../../components/overlays/Dialog';
import {OverlayBody} from '../../../components/overlays/OverlayBody';
import {OverlayFooter} from '../../../components/overlays/OverlayFooter';
import {OverlayHeader} from '../../../components/overlays/OverlayHeader';
import {Drawer} from '../../../components/overlays/Drawer';
import {useAppContext} from '../../../context/AppContext';
import {resolveDomainStatus} from '../../../context/domainLoading';
import {useDomainsReady} from '../../../hooks/useDomainsReady';
import {AgendaItem, Content, Platform, Projeto, type BibliotecaItem, type ProjetoLivro} from '../../../lib/database';
import {AgendaEventoDialog} from '../../projects/components/AgendaEventoDialog';
import {isPeriodoLeitura} from '../../projects/lib/agendaEventos';
import {
  aplicarPeriodoNoLivroBiblioteca,
  aplicarPeriodoNoProjetoLivro,
  normalizarPeriodoDatas,
} from '../../projects/lib/leituraPeriodoSync';
import {useIsMobile} from '../../../hooks/useIsMobile';
import {readStoredJson, writeStoredJson} from '../../../lib/browserStorage';
import {DisclosureButton} from '../../../components/ui/DisclosureButton';
import {keyboardActivation} from '../../../lib/a11y/keyboardActivation';
import {cn} from '../../../lib/utils';
import {AgendaMobileScreen} from '../../../mobile/screens/agenda/AgendaMobileScreen';
import {CONTENT_STATUS, ContentStage, DISPLAY_STATUS, getContentStage} from '../../contents/lib/contentPipeline';
import {buildContentDetailRoute} from '../../contents/lib/contentDetailRoute';
import {buildDetailBackState} from '../../../lib/navigation/detailBack';
import {PostedVideoComposerSheet} from '../../contents/components/PostedVideoComposerSheet';
import {buildCalendarEntries, CalendarEntry, extractMultiDaySpans, MonthlyCalendarView} from '../components/MonthlyCalendarView';
import {CalendarTimelineView} from '../components/CalendarTimelineView';
import {AgendaEventViewDrawer} from '../components/AgendaEventViewDrawer';
import {
  CALENDAR_DRAG_EVENT_MIME,
  CalendarSpanningBar,
  decodeCalendarDragPayload,
  encodeCalendarDragPayload,
} from '../components/CalendarSpanningBar';
import {
  buildSpanSegments,
  describeSpanProgress,
  formatShortDateRange,
} from '../lib/calendarMultiDay';
import {
  CALENDAR_VIEW_QUERY,
  parseCalendarViewMode,
  type CalendarViewMode,
} from '../lib/calendarMode';
import {listUndatedRoteiros, placeContentOnDay} from '../lib/scheduleContent';
import {UNDATED_PILE_STORAGE_KEY, UNDATED_ROTEIRO_MIME, UndatedRoteiroPile} from '../components/UndatedRoteiroPile';
import {PostingTimeSuggestions} from '../../settings/components/PostingTimeSuggestions';
import {getPostingTimesForPlatform} from '../../settings/lib/postingTimes';
import {getGentleExperienceSettings} from '../../settings/lib/gentleExperience';
import {itensPendenciaDoDia, type ItemPendenciaDoDia} from '../../planejamento/lib/avisosPendencia';
import {generateUUID} from '../../../utils/uuid';
import {calendarEntryIcon, CalendarLegend} from '../components/CalendarNetworkIcons';
import {PublishCalendarCard, estadoDoCard} from '../components/PublishCalendarCard';
import {contasAtivas, rotuloConta, rotuloDaRef} from '../../contas/lib/contas';
import {editarVersaoPropria, ESTADO_LEGENDA_ROTULO, estadoLegenda, legendaEfetiva} from '../../editorial/lib/captions';
import {
  ALL_PLATFORMS,
  ALL_STATUSES,
  CONTENT_STATUS_FILTER_OPTIONS,
  collectPlatformNames,
  platformFilterOptions,
} from '../lib/calendarContentFilters';

const STORAGE_KEY = 'content-os:calendar-layers';
const LAYERS_MIGRATED_KEY = 'content-os:calendar-layers-readings-v1';
const PANEL_STORAGE_KEY = 'content-os:calendar-day-panel';
const DEFAULT_LAYERS = ['recordings', 'posts', 'projects', 'readings', 'agenda'];

function loadLayers(): string[] {
  const stored = readStoredJson<string[]>(STORAGE_KEY, DEFAULT_LAYERS);
  const migrated = readStoredJson<boolean>(LAYERS_MIGRATED_KEY, false);
  if (!migrated) {
    writeStoredJson(LAYERS_MIGRATED_KEY, true);
    if (stored.includes('agenda') && !stored.includes('readings')) {
      const next = [...stored, 'readings'];
      writeStoredJson(STORAGE_KEY, next);
      return next;
    }
  }
  return stored;
}

function loadDayPanelOpen(): boolean {
  // Fechado de início: o mês ocupa a largura toda e "Dia (N)" abre o painel.
  return readStoredJson(PANEL_STORAGE_KEY, false);
}

function loadUndatedPileOpen(): boolean {
  return readStoredJson(UNDATED_PILE_STORAGE_KEY, false);
}

export function getStatusIcon() {
  return null;
}

export function EditorialCalendarPage() {
  const {state, dispatch, domainStatus, ensureDataDomains} = useAppContext();
  const calendarDomains = useMemo(() => ['agenda', 'projects'] as const, []);
  const calendarDataReady = useDomainsReady(calendarDomains);
  const calendarDataError = !calendarDataReady && calendarDomains.some(
    domain => resolveDomainStatus(domainStatus, domain) === 'error',
  );
  const editorialSettings = state.editorial;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isMobile = useIsMobile();
  const [isAddPostedVideoOpen, setIsAddPostedVideoOpen] = useState(false);
  const [selectedCalendarEntry, setSelectedCalendarEntry] = useState<CalendarEntry | null>(null);
  const [viewingAgendaId, setViewingAgendaId] = useState<string | null>(null);
  const [activeLayers, setActiveLayersRaw] = useState<string[]>(loadLayers);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortValue, setSortValue] = useState('proximos');
  const [platformFilter, setPlatformFilter] = useState(ALL_PLATFORMS);
  const [statusFilter, setStatusFilter] = useState(ALL_STATUSES);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const viewMode = parseCalendarViewMode(searchParams.get(CALENDAR_VIEW_QUERY));
  const [dayPanelOpen, setDayPanelOpenRaw] = useState(loadDayPanelOpen);
  const [undatedPileOpen, setUndatedPileOpenRaw] = useState(loadUndatedPileOpen);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [headerCreateMenuOpen, setHeaderCreateMenuOpen] = useState(false);
  const [quickCreateDate, setQuickCreateDate] = useState<Date | null>(null);
  const [agendaDialog, setAgendaDialog] = useState<null | {
    item: AgendaItem | null;
    date?: string;
    time?: string | null;
    title?: string;
  }>(null);
  const [roteiroDragOver, setRoteiroDragOver] = useState<string | null>(null);

  const viewingAgendaItem = useMemo(
    () => (viewingAgendaId ? state.agendaItems.find(item => item.id === viewingAgendaId) ?? null : null),
    [state.agendaItems, viewingAgendaId],
  );

  useEffect(() => {
    if (searchParams.get('modo') !== 'agendar') return;
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.delete('modo');
      return next;
    }, {replace: true});
  }, [searchParams, setSearchParams]);

  const undatedRoteiros = useMemo(
    () => listUndatedRoteiros(state.contents),
    [state.contents],
  );

  const placeUndatedRoteiro = useCallback((contentId: string, dateKey: string) => {
    const content = state.contents.find(item => item.id === contentId);
    if (!content) return;
    dispatch({type: 'UPDATE_CONTENT', payload: placeContentOnDay(content, dateKey)});
  }, [dispatch, state.contents]);

  const readRoteiroId = (event: DragEvent) =>
    event.dataTransfer.getData(UNDATED_ROTEIRO_MIME) || event.dataTransfer.getData('text/plain');

  const handleRoteiroDragOver = (dateKey: string, event: DragEvent) => {
    const types = event.dataTransfer.types;
    if (
      !types.includes(UNDATED_ROTEIRO_MIME) &&
      !types.includes(CALENDAR_DRAG_EVENT_MIME) &&
      !types.includes('text/plain')
    ) {
      return;
    }
    event.preventDefault();
    setRoteiroDragOver(dateKey);
  };

  const rescheduleCalendarEvent = useCallback((
    payload: {kind: 'agenda' | 'recording' | 'publish'; id: string; sourceDate: string; plataformaId?: string},
    targetDateKey: string,
  ) => {
    if (!targetDateKey || payload.sourceDate === targetDateKey) return;
    if (payload.kind === 'agenda') {
      const item = state.agendaItems.find(atual => atual.id === payload.id);
      if (!item) return;
      const deltaDays = differenceInCalendarDays(parseISO(targetDateKey), parseISO(payload.sourceDate));
      if (deltaDays === 0) return;
      const nextDate = format(addDays(parseISO(item.date.slice(0, 10)), deltaDays), 'yyyy-MM-dd');
      const nextDateEnd = item.dateEnd
        ? format(addDays(parseISO(item.dateEnd.slice(0, 10)), deltaDays), 'yyyy-MM-dd')
        : null;
      const updatedItem: AgendaItem = {
        ...item,
        date: nextDate,
        dateEnd: nextDateEnd,
      };
      const periodo = isPeriodoLeitura(item.tipo);
      const datas = periodo ? normalizarPeriodoDatas(nextDate, nextDateEnd || nextDate) : null;
      const projetoDoEvento = item.projetoId
        ? state.projetos.find(p => p.id === item.projetoId)
        : null;
      const pl = item.projetoLivroId && projetoDoEvento
        ? (projetoDoEvento.livros ?? []).find(l => l.id === item.projetoLivroId)
        : null;
      const livroAtualizado = pl && datas ? aplicarPeriodoNoProjetoLivro(pl, datas) : undefined;
      dispatch({type: 'UPDATE_AGENDA_ITEM', payload: updatedItem, livroNovo: livroAtualizado});
      if (periodo && datas) {
        const bibId = item.bibliotecaItemId ?? pl?.bibliotecaItemId;
        if (bibId) {
          const book = state.bibliotecaItems.find(b => b.id === bibId && !b.deletedAt);
          if (book) {
            dispatch({
              type: 'UPDATE_BOOK',
              payload: aplicarPeriodoNoLivroBiblioteca(book, datas, new Date().toISOString()),
            });
          }
        }
      }
      return;
    }

    const content = state.contents.find(c => c.id === payload.id);
    if (!content) return;
    if (payload.kind === 'recording') {
      dispatch({
        type: 'UPDATE_CONTENT',
        payload: {
          ...content,
          recordingDate: targetDateKey,
          recordingDateEnabled: true,
          updatedAt: new Date().toISOString(),
        },
      });
      return;
    }

    if (payload.kind === 'publish') {
      const nextPlataformas = payload.plataformaId
        ? content.plataformas.map(p => (
            p.id === payload.plataformaId
              ? {...p, publishDate: targetDateKey, publishDateEnabled: true}
              : p
          ))
        : content.plataformas;
      dispatch({
        type: 'UPDATE_CONTENT',
        payload: {
          ...content,
          publishDate: targetDateKey,
          publishDateEnabled: true,
          plataformas: nextPlataformas,
          updatedAt: new Date().toISOString(),
        },
      });
    }
  }, [dispatch, state.agendaItems, state.bibliotecaItems, state.contents, state.projetos]);

  const handleRoteiroDrop = (dateKey: string, event: DragEvent) => {
    event.preventDefault();
    setRoteiroDragOver(null);
    const draggedEvent = decodeCalendarDragPayload(event);
    if (draggedEvent) {
      rescheduleCalendarEvent(draggedEvent, dateKey);
      return;
    }
    const contentId = readRoteiroId(event);
    if (!undatedRoteiros.some(item => item.id === contentId)) return;
    placeUndatedRoteiro(contentId, dateKey);
  };

  const setDayPanelOpen = useCallback((value: boolean) => {
    setDayPanelOpenRaw(value);
    writeStoredJson(PANEL_STORAGE_KEY, value);
  }, []);

  const setUndatedPileOpen = useCallback((value: boolean) => {
    setUndatedPileOpenRaw(value);
    writeStoredJson(UNDATED_PILE_STORAGE_KEY, value);
  }, []);

  const setActiveLayers = useCallback((updater: string[] | ((prev: string[]) => string[])) => {
    setActiveLayersRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      writeStoredJson(STORAGE_KEY, next);
      return next;
    });
  }, []);

  const platformNames = useMemo(() => {
    const used = state.contents.flatMap(content =>
      content.plataformas.map(item => rotuloDaRef(item.platformId, state.platforms)),
    );
    return collectPlatformNames(state.platforms, used);
  }, [state.contents, state.platforms]);

  const entriesByDate = useMemo(
    () => buildCalendarEntries(
      state.contents,
      state.platforms,
      state.agendaItems,
      state.projetos,
      activeLayers,
      searchTerm,
      sortValue,
      {
        platformFilter,
        statusFilter,
        series: state.series,
        redeReferenciaId: editorialSettings.redeReferenciaId,
        bibliotecaItems: state.bibliotecaItems,
      },
    ),
    [activeLayers, editorialSettings.redeReferenciaId, platformFilter, searchTerm, sortValue, statusFilter, state.agendaItems, state.bibliotecaItems, state.contents, state.platforms, state.projetos, state.series]
  );
  const selectedDateKey = format(selectedDate, 'yyyy-MM-dd');
  const selectedEntries = entriesByDate.get(selectedDateKey) || [];

  const agendaPeriod = useMemo(() => {
    const weekStartsOn = INICIO_DA_SEMANA;
    if (viewMode === 'week' || viewMode === 'timeline') {
      return {
        start: startOfWeek(currentMonth, {weekStartsOn}),
        end: endOfWeek(currentMonth, {weekStartsOn}),
        label: 'semana',
      };
    }
    return {
      start: startOfMonth(currentMonth),
      end: endOfMonth(currentMonth),
      label: 'mês',
    };
  }, [currentMonth, viewMode]);

  // Spec: projeto -> pagina dedicada; evento -> drawer de visualização (com botão Editar); conteudo -> drawer.
  const handleSelectEntry = useCallback(
    (entry: CalendarEntry) => {
      if (entry.type === 'project' && entry.projetoId && !entry.agendaId) {
        navigate(`/projetos/${entry.projetoId}`);
        return;
      }
      if (entry.agendaId) {
        const item = state.agendaItems.find(atual => atual.id === entry.agendaId);
        if (item) {
          setViewingAgendaId(item.id);
          return;
        }
      }
      setSelectedCalendarEntry(entry);
    },
    [navigate, state.agendaItems]
  );

  const gentleExperience = getGentleExperienceSettings(state.preferences);
  const pendenciasDoDia = useMemo(() => {
    if (!gentleExperience.calmSuggestions || gentleExperience.pauseMode) return [];
    return itensPendenciaDoDia({
      contents: state.contents,
      platforms: state.platforms,
      series: state.series,
      redeReferenciaId: state.editorial.preferencias.redeReferenciaId,
      diasGravacao: state.editorial.preferencias.diasGravacao,
      antecedenciaPostagemDias: state.editorial.preferencias.antecedenciaPostagemDias,
      pausas: state.editorial.pausas ?? [],
    });
  }, [
    gentleExperience.calmSuggestions,
    gentleExperience.pauseMode,
    state.contents,
    state.platforms,
    state.series,
    state.editorial.preferencias.redeReferenciaId,
    state.editorial.preferencias.diasGravacao,
    state.editorial.preferencias.antecedenciaPostagemDias,
    state.editorial.pausas,
  ]);

  const allCalendarEntries = Array.from(entriesByDate.values()).flat();
  const weeklyRecordings = allCalendarEntries.filter(entry => entry.type === 'recording').length;
  const weeklyPosts = allCalendarEntries.filter(entry => entry.type === 'publish').length;

  useEffect(() => {
    if (viewMode === 'agenda' || viewMode === 'timeline') {
      setDayPanelOpen(false);
    }
  }, [viewMode, setDayPanelOpen]);

  const handleViewChange = useCallback(
    (next: CalendarViewMode) => {
      setSearchParams(
        prev => {
          const nextParams = new URLSearchParams(prev);
          if (next === 'month') {
            nextParams.delete(CALENDAR_VIEW_QUERY);
          } else {
            nextParams.set(CALENDAR_VIEW_QUERY, next);
          }
          return nextParams;
        },
        {replace: true},
      );
      if (next === 'agenda' || next === 'timeline') {
        setDayPanelOpen(false);
      }
    },
    [setDayPanelOpen, setSearchParams],
  );

  const handleMainNarrowChange = useCallback(
    (isNarrow: boolean) => {
      if (isNarrow) setDayPanelOpen(false);
    },
    [setDayPanelOpen],
  );

  const sincronizarLivroBibliotecaDaAgenda = (
    bibliotecaItemId: string | null | undefined,
    datas: {inicio: string | null; fim: string | null; progressoInicial?: number | null},
  ) => {
    if (!bibliotecaItemId) return;
    const book = state.bibliotecaItems.find(item => item.id === bibliotecaItemId && !item.deletedAt);
    if (!book) return;
    dispatch({
      type: 'UPDATE_BOOK',
      payload: aplicarPeriodoNoLivroBiblioteca(book, datas, new Date().toISOString()),
    });
  };

  const salvarAgenda = (item: AgendaItem, livroNovo?: ProjetoLivro, livroBibliotecaNovo?: BibliotecaItem) => {
    const existe = state.agendaItems.some(atual => atual.id === item.id);
    const periodo = isPeriodoLeitura(item.tipo);
    const datas = periodo ? normalizarPeriodoDatas(item.date, item.dateEnd || item.date) : null;
    const livroNormalizado = livroNovo && datas
      ? aplicarPeriodoNoProjetoLivro(livroNovo, datas)
      : livroNovo;
    const bibliotecaNovaNormalizada = livroBibliotecaNovo && datas
      ? aplicarPeriodoNoLivroBiblioteca(livroBibliotecaNovo, datas, new Date().toISOString())
      : livroBibliotecaNovo;
    dispatch({
      type: existe ? 'UPDATE_AGENDA_ITEM' : 'ADD_AGENDA_ITEM',
      payload: item,
      livroNovo: livroNormalizado,
      livroBibliotecaNovo: bibliotecaNovaNormalizada,
    });
    if (periodo && datas && !bibliotecaNovaNormalizada) {
      sincronizarLivroBibliotecaDaAgenda(item.bibliotecaItemId ?? livroNormalizado?.bibliotecaItemId, datas);
    }
    setAgendaDialog(null);
  };

  const excluirAgenda = (evento: AgendaItem) => {
    dispatch({type: 'DELETE_AGENDA_ITEM', payload: evento.id});
    if (isPeriodoLeitura(evento.tipo)) {
      const projetoDoEvento = evento.projetoId
        ? state.projetos.find(p => p.id === evento.projetoId)
        : null;
      const pl = evento.projetoLivroId && projetoDoEvento
        ? (projetoDoEvento.livros ?? []).find(l => l.id === evento.projetoLivroId)
        : null;
      if (pl && (pl.dataInicioMeta || pl.dataFimMeta || pl.dataInicio || pl.dataFim)) {
        dispatch({
          type: 'SAVE_PROJECT_BOOK',
          payload: aplicarPeriodoNoProjetoLivro(pl, {inicio: null, fim: null, progressoInicial: null}),
        });
      }
      sincronizarLivroBibliotecaDaAgenda(evento.bibliotecaItemId ?? pl?.bibliotecaItemId, {
        inicio: null,
        fim: null,
        progressoInicial: null,
      });
    }
    setAgendaDialog(null);
    setViewingAgendaId(null);
  };

  const toggleAgendaCompleted = useCallback((item: AgendaItem, completed: boolean) => {
    dispatch({
      type: 'UPDATE_AGENDA_ITEM',
      payload: {
        ...item,
        completedAt: completed ? new Date().toISOString() : null,
      },
    });
  }, [dispatch]);

  const marcarLivroComoLido = useCallback((book: BibliotecaItem) => {
    const now = new Date().toISOString();
    dispatch({
      type: 'UPDATE_BOOK',
      payload: {
        ...book,
        status: 'Lido',
        paginasLidas: book.totalPaginas ?? book.paginasLidas,
        percentualLido: 100,
        dataFim: book.dataFim || now.slice(0, 10),
        updatedAt: now,
      },
    });
  }, [dispatch]);

  const agendaViewDrawer = (
    <Dialog
      open={Boolean(viewingAgendaItem)}
      onClose={() => setViewingAgendaId(null)}
      desktopMaxW="max-w-lg"
      ariaLabel={viewingAgendaItem?.title || 'Detalhes do evento'}
    >
      {viewingAgendaItem ? (
        <AgendaEventViewDrawer
          key={viewingAgendaItem.id}
          item={viewingAgendaItem}
          selectedDateKey={selectedDateKey}
          projetos={state.projetos}
          bibliotecaItems={state.bibliotecaItems}
          onClose={() => setViewingAgendaId(null)}
          onEdit={item => {
            setViewingAgendaId(null);
            setAgendaDialog({item});
          }}
          onToggleComplete={toggleAgendaCompleted}
          onMarkBookAsRead={marcarLivroComoLido}
          onDelete={excluirAgenda}
          onOpenProjeto={projetoId => {
            setViewingAgendaId(null);
            navigate(`/projetos/${projetoId}`);
          }}
          onOpenBook={bookId => {
            setViewingAgendaId(null);
            navigate(`/biblioteca/${bookId}`);
          }}
        />
      ) : null}
    </Dialog>
  );

  const agendaEditor = (
    <Dialog
      open={agendaDialog != null}
      onClose={() => setAgendaDialog(null)}
      desktopMaxW="max-w-xl"
      ariaLabel="Evento"
    >
      {agendaDialog ? (
        <AgendaEventoDialog
          key={agendaDialog.item?.id || `novo-${agendaDialog.date || 'hoje'}`}
          item={agendaDialog.item}
          projetos={state.projetos}
          bibliotecaItems={state.bibliotecaItems}
          dataInicial={agendaDialog.date}
          horaInicial={agendaDialog.time}
          tituloInicial={agendaDialog.title}
          onClose={() => setAgendaDialog(null)}
          onSave={salvarAgenda}
          onDelete={excluirAgenda}
          onOpenProjeto={projetoId => {
            setAgendaDialog(null);
            navigate(`/projetos/${projetoId}`);
          }}
        />
      ) : null}
    </Dialog>
  );

  if (isMobile) {
    return (
      <>
        <div className="min-h-full bg-[var(--bg-primary)]">
          <AgendaMobileScreen
            contents={state.contents}
            platforms={state.platforms}
            series={state.series}
            redeReferenciaId={editorialSettings.redeReferenciaId}
            platformFilter={platformFilter}
            agendaItems={state.agendaItems}
            projetos={state.projetos}
            bibliotecaItems={state.bibliotecaItems}
            listMode={viewMode === 'timeline' ? 'timeline' : 'agenda'}
            onListModeChange={mode => handleViewChange(mode === 'timeline' ? 'timeline' : 'agenda')}
            periodStart={agendaPeriod.start}
            periodEnd={agendaPeriod.end}
            onAddAgenda={() => setAgendaDialog({item: null})}
            onAddPostedVideo={() => setIsAddPostedVideoOpen(true)}
            onSelectEntry={handleSelectEntry}
            onToggleAgendaComplete={toggleAgendaCompleted}
            undatedRoteiros={undatedRoteiros}
            onPlaceUndatedRoteiro={placeUndatedRoteiro}
          />
        </div>

        {agendaViewDrawer}
        {agendaEditor}

        <Dialog
          open={isAddPostedVideoOpen}
          onClose={() => setIsAddPostedVideoOpen(false)}
          desktopMaxW="max-w-lg"
        >
          <PostedVideoComposerSheet
            platforms={state.platforms}
            series={state.series}
            postingTimes={getPostingTimesForPlatform(state.postingTimeEntries, null)}
            onClose={() => setIsAddPostedVideoOpen(false)}
            onSave={content => {
              dispatch({type: 'ADD_CONTENT', payload: content});
              setIsAddPostedVideoOpen(false);
            }}
          />
        </Dialog>

        <Drawer
          open={Boolean(selectedCalendarEntry)}
          onClose={() => setSelectedCalendarEntry(null)}
          widthClassName="max-w-xl"
        >
          {selectedCalendarEntry ? (
            <CalendarEntryDetailModal
              key={selectedCalendarEntry.id}
              entry={selectedCalendarEntry}
              contents={state.contents}
              platforms={state.platforms}
              agendaItems={state.agendaItems}
              projetos={state.projetos}
              onClose={() => setSelectedCalendarEntry(null)}
              onSaveContent={content => {
                dispatch({type: 'UPDATE_CONTENT', payload: content});
                setSelectedCalendarEntry(null);
              }}
              onSaveAgenda={item => {
                dispatch({type: 'UPDATE_AGENDA_ITEM', payload: item});
                setSelectedCalendarEntry(null);
              }}
            />
          ) : null}
        </Drawer>
      </>
    );
  }

  const isMonthView = viewMode === 'month';
  const showUndatedPile = undatedPileOpen && undatedRoteiros.length > 0;
  const hiddenLayerCount = EDITORIAL_LAYER_ITEMS.filter(item => !activeLayers.includes(item.id)).length;
  const dayPanelCrowdsEmptyDay = !isMonthView && showUndatedPile && selectedEntries.length === 0;
  const showDayPanel =
    dayPanelOpen &&
    viewMode !== 'agenda' &&
    viewMode !== 'timeline' &&
    !dayPanelCrowdsEmptyDay;

  const handleLayerToggle = (layerId: string) => {
    setActiveLayers(current =>
      current.includes(layerId)
        ? current.filter(layer => layer !== layerId)
        : [...current, layerId],
    );
  };

  const handleQuickCreateSave = (payload: QuickCreateEventPayload) => {
    if (!payload.title.trim() || !payload.date) return;
    const isReading = payload.isReadingPeriod;
    const rawTitle = payload.title.trim();
    const title = isReading && !rawTitle.toLowerCase().startsWith('leitura ')
      ? `Leitura de ${rawTitle}`
      : rawTitle;
    dispatch({
      type: 'ADD_AGENDA_ITEM',
      payload: {
        id: generateUUID(),
        userId: '',
        title,
        date: payload.date,
        dateEnd: isReading ? (payload.dateEnd || payload.date) : null,
        time: isReading ? null : payload.time,
        tipo: isReading ? 'Período de leitura' : 'Outro',
        projetoId: null,
        createdAt: new Date().toISOString(),
      },
    });
    setQuickCreateDate(null);
  };

  const calendarSidebar = (
    <div className="stack-xl">
      <div className="relative">
        <AppButton
          variant="secondary"
          size="sm"
          className="w-full justify-between"
          onClick={() => setCreateMenuOpen(open => !open)}
          rightIcon={<ChevronDown className="h-4 w-4" />}
        >
          Criar
        </AppButton>
        {createMenuOpen ? (
          <div className="absolute left-0 right-0 top-full z-10 mt-1 overflow-hidden rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] shadow-[var(--shadow-dropdown)]">
            <button
              type="button"
              className="flex w-full items-center gap-2 px-3 py-2.5 text-left t-body-strong text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              onClick={() => {
                setCreateMenuOpen(false);
                setQuickCreateDate(selectedDate);
              }}
            >
              <Plus className="h-4 w-4" />
              Evento
            </button>
            <button
              type="button"
              className="flex w-full items-center gap-2 px-3 py-2.5 text-left t-body-strong text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              onClick={() => {
                setCreateMenuOpen(false);
                setIsAddPostedVideoOpen(true);
              }}
            >
              <Radio className="h-4 w-4" />
              Vídeo publicado
            </button>
          </div>
        ) : null}
      </div>

      <CalendarMiniMonth
        monthDate={currentMonth}
        selectedDate={selectedDate}
        onSelectDate={date => {
          setSelectedDate(date);
          setCurrentMonth(date);
        }}
        onMonthChange={setCurrentMonth}
      />

      <CalendarLayerChecklist
        title="Minhas camadas"
        items={EDITORIAL_LAYER_ITEMS}
        activeIds={activeLayers}
        onToggle={handleLayerToggle}
      />
    </div>
  );

  const undatedPile = (
    <UndatedRoteiroPile
      contents={undatedRoteiros}
      placeLabel={`Colocar em ${format(selectedDate, 'd MMM', {locale: ptBR})}`}
      onPlace={content => placeUndatedRoteiro(content.id, format(selectedDate, 'yyyy-MM-dd'))}
      onClose={() => setUndatedPileOpen(false)}
    />
  );

  return (
    <PageLayout
      contentWidth="wide"
      header={
        <DesktopPageHeader
          section={PAGE_SECTION.agenda}
          title="Calendário"
          rowAlign="center"
          actions={(
            <AppButton
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setQuickCreateDate(selectedDate)}
            >
              Novo evento
            </AppButton>
          )}
        />
      }
      navigation={(
        <div className="flex min-w-0 items-center justify-between gap-3">
          <CalendarPeriodNav
            anchorDate={currentMonth}
            onAnchorDateChange={date => {
              setCurrentMonth(date);
              if (viewMode === 'week' || viewMode === 'timeline') {
                setSelectedDate(date);
              }
            }}
            viewMode={viewMode}
            onViewModeChange={handleViewChange}
            weekViewId={viewMode === 'week' || viewMode === 'timeline' ? viewMode : undefined}
            views={[
              {id: 'month', label: 'Mês'},
              {id: 'week', label: 'Semana'},
              {id: 'agenda', label: 'Agenda'},
              {id: 'timeline', label: 'Linha do tempo'},
            ]}
          />
        </div>
      )}
      toolbar={
        <PageToolbar
          leading={
            isMonthView ? null : (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="flex min-h-9 min-w-9 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)] xl:hidden"
                aria-label="Abrir painel lateral"
              >
                <PanelLeft className="h-4 w-4" />
              </button>
            )
          }
          filters={
            <FilterBar
              size="default"
              searchValue={searchTerm}
              onSearchChange={setSearchTerm}
              searchPlaceholder="Buscar no calendário"
              sortValue={sortValue}
              onSortChange={setSortValue}
              sortOptions={[
                {label: 'Próximos', value: 'proximos'},
                {label: 'Título A–Z', value: 'titulo:asc'},
                {label: 'Tipo', value: 'tipo:asc'},
              ]}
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
              panelExtra={
                isMonthView ? (
                  <div className="col-span-full stack-sm">
                    <Text variant="label" as="span" className="px-1">
                      Camadas
                    </Text>
                    <LayerFilterChips activeLayers={activeLayers} onToggle={handleLayerToggle} />
                  </div>
                ) : undefined
              }
              extraActiveCount={isMonthView ? hiddenLayerCount : 0}
              onClearExtra={isMonthView ? () => setActiveLayers(DEFAULT_LAYERS) : undefined}
            />
          }
          view={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <AppButton
                variant="ghost"
                size="sm"
                leftIcon={<Clock className="h-3.5 w-3.5" />}
                onClick={() => navigate('/editorial?aba=contas')}
              >
                Horários
              </AppButton>
              {undatedRoteiros.length > 0 ? (
                <AppButton
                  variant="ghost"
                  size="sm"
                  aria-pressed={undatedPileOpen}
                  onClick={() => setUndatedPileOpen(!undatedPileOpen)}
                  count={undatedRoteiros.length}
                  leftIcon={<FileText className="h-3.5 w-3.5" />}
                >
                  Sem data
                </AppButton>
              ) : null}
              {!showDayPanel && !dayPanelCrowdsEmptyDay ? (
                <AppButton
                  variant="ghost"
                  size="sm"
                  onClick={() => setDayPanelOpen(true)}
                  count={selectedEntries.length}
                  leftIcon={<PanelRight className="h-3.5 w-3.5" />}
                  className="hidden xl:inline-flex"
                >
                  Dia
                </AppButton>
              ) : null}
            </div>
          }
        />
      }
    >
      <CalendarDesktopShell
        sidebar={isMonthView ? undefined : calendarSidebar}
        sidebarOpen={sidebarOpen}
        onSidebarOpenChange={setSidebarOpen}
        onMainNarrowChange={handleMainNarrowChange}
        rightPanel={
          showDayPanel ? (
            <CalendarDayPanel
              selectedDate={selectedDate}
              entries={selectedEntries}
              agendaItems={state.agendaItems}
              onClose={() => setDayPanelOpen(false)}
              onSelectEntry={handleSelectEntry}
              onToggleAgendaComplete={toggleAgendaCompleted}
              onAddAgenda={() => setQuickCreateDate(selectedDate)}
              pendencias={pendenciasDoDia}
            />
          ) : undefined
        }
      >
        <div className="stack-md p-3 md:p-4">
          {!calendarDataReady ? (
            <Surface variant="info" padding="sm" className="flex flex-wrap items-center justify-between gap-2">
              <Text variant="meta" role="status" aria-live="polite">
                {calendarDataError
                  ? 'Não foi possível carregar compromissos e projetos.'
                  : 'Carregando compromissos e projetos…'}
              </Text>
              {calendarDataError ? (
                <AppButton
                  variant="secondary"
                  size="sm"
                  onClick={() => { void ensureDataDomains(calendarDomains, {force: true}).catch(() => undefined); }}
                >
                  Tentar novamente
                </AppButton>
              ) : null}
            </Surface>
          ) : null}
          {viewMode === 'agenda' ? (
            <CalendarMainWithPile showPile={showUndatedPile} pile={undatedPile}>
              <CalendarAgendaListView
                entriesByDate={entriesByDate}
                selectedDate={selectedDate}
                periodStart={agendaPeriod.start}
                periodEnd={agendaPeriod.end}
                periodLabel={agendaPeriod.label}
                headerPeriodLabel={format(currentMonth, "MMMM 'de' yyyy", {locale: ptBR})}
                onSelectDate={setSelectedDate}
                onSelectEntry={handleSelectEntry}
              />
            </CalendarMainWithPile>
          ) : viewMode === 'week' ? (
            <CalendarMainWithPile showPile={showUndatedPile} pile={undatedPile}>
              <CalendarWeekView
                weekDate={currentMonth}
                selectedDate={selectedDate}
                entriesByDate={entriesByDate}
                onSelectDate={setSelectedDate}
                onSelectEntry={handleSelectEntry}
                dragOverDateKey={roteiroDragOver}
                onDayDragOver={handleRoteiroDragOver}
                onDayDragLeave={() => setRoteiroDragOver(null)}
                onDayDrop={handleRoteiroDrop}
              />
            </CalendarMainWithPile>
          ) : viewMode === 'timeline' ? (
            <CalendarMainWithPile showPile={showUndatedPile} pile={undatedPile}>
              <CalendarTimelineView
                anchorDate={currentMonth}
                period="week"
                entriesByDate={entriesByDate}
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
                onSelectEntry={handleSelectEntry}
              />
            </CalendarMainWithPile>
          ) : (
            <CalendarMainWithPile showPile={showUndatedPile} pile={undatedPile}>
              <div className="stack-md min-w-0">
              <MonthlyCalendarView
                contents={state.contents}
                platforms={state.platforms}
                series={state.series}
                redeReferenciaId={editorialSettings.redeReferenciaId}
                agendaItems={state.agendaItems}
                projetos={state.projetos}
                bibliotecaItems={state.bibliotecaItems}
                activeLayers={activeLayers}
                searchTerm={searchTerm}
                sortValue={sortValue}
                platformFilter={platformFilter}
                statusFilter={statusFilter}
                monthsToShow={1}
                monthDate={currentMonth}
                selectedDate={selectedDate}
                onSelectDate={setSelectedDate}
                onSelectEntry={handleSelectEntry}
                onEmptyDayClick={date => setQuickCreateDate(date)}
                onShowMore={() => setDayPanelOpen(true)}
                dragOverDateKey={roteiroDragOver}
                onDayDragOver={handleRoteiroDragOver}
                onDayDragLeave={() => setRoteiroDragOver(null)}
                onDayDrop={handleRoteiroDrop}
              />
              <CalendarLegend />
              </div>
            </CalendarMainWithPile>
          )}

          {isMonthView ? null : (
            <CalendarInsightCards
              recordings={weeklyRecordings}
              posts={weeklyPosts}
              projects={state.projetos.filter(project => !project.deletedAt).length}
            />
          )}
        </div>
      </CalendarDesktopShell>

      {!showDayPanel && !dayPanelCrowdsEmptyDay ? (
        <button
          type="button"
          onClick={() => setDayPanelOpen(true)}
          className="fixed bottom-6 right-6 z-30 flex items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-2.5 t-body-strong text-[var(--text-primary)] shadow-[var(--shadow-soft)] hover:bg-[var(--bg-hover)] xl:hidden"
          aria-label="Abrir painel do dia"
        >
          <PanelRight className="h-4 w-4" />
          {format(selectedDate, 'd MMM', {locale: ptBR})} · {selectedEntries.length}
        </button>
      ) : null}

      <CalendarQuickCreatePopover
        open={Boolean(quickCreateDate)}
        anchorDate={quickCreateDate ?? selectedDate}
        onClose={() => setQuickCreateDate(null)}
        onSave={handleQuickCreateSave}
        onMoreOptions={payload => {
          setQuickCreateDate(null);
          setAgendaDialog({item: null, title: payload.title, date: payload.date, time: payload.time});
        }}
      />

      {agendaViewDrawer}
      {agendaEditor}

      <Dialog
        open={isAddPostedVideoOpen}
        onClose={() => setIsAddPostedVideoOpen(false)}
        desktopMaxW="max-w-lg"
      >
        <PostedVideoComposerSheet
          platforms={state.platforms}
          series={state.series}
          postingTimes={getPostingTimesForPlatform(state.postingTimeEntries, null)}
          onClose={() => setIsAddPostedVideoOpen(false)}
          onSave={content => {
            dispatch({type: 'ADD_CONTENT', payload: content});
            setIsAddPostedVideoOpen(false);
          }}
        />
      </Dialog>

      <Drawer
        open={Boolean(selectedCalendarEntry)}
        onClose={() => setSelectedCalendarEntry(null)}
        widthClassName="max-w-xl"
      >
        {selectedCalendarEntry ? (
          <CalendarEntryDetailModal
            key={selectedCalendarEntry.id}
            entry={selectedCalendarEntry}
            contents={state.contents}
            platforms={state.platforms}
            agendaItems={state.agendaItems}
            projetos={state.projetos}
            onClose={() => setSelectedCalendarEntry(null)}
            onSaveContent={content => {
              dispatch({type: 'UPDATE_CONTENT', payload: content});
              setSelectedCalendarEntry(null);
            }}
            onSaveAgenda={item => {
              dispatch({type: 'UPDATE_AGENDA_ITEM', payload: item});
              setSelectedCalendarEntry(null);
            }}
          />
        ) : null}
      </Drawer>
    </PageLayout>
  );
}

const EDITORIAL_LAYER_ITEMS = [
  {id: 'recordings', label: 'Gravações', color: 'var(--accent-orange)', icon: Mic2},
  {id: 'posts', label: 'Postagens', color: 'var(--accent-purple)', icon: Send},
  {id: 'projects', label: 'Projetos', color: 'var(--accent-blue)', icon: FolderKanban},
  {id: 'readings', label: 'Leituras', color: 'var(--accent-blue)', icon: BookOpen},
  {id: 'agenda', label: 'Eventos', color: 'var(--accent-green)', icon: CalendarDays},
];

function LayerFilterChips({
  activeLayers,
  onToggle,
}: {
  activeLayers: string[];
  onToggle: (layerId: string) => void;
}) {
  const ativos = new Set(activeLayers);
  return (
    <MultiFilterChips
      ariaLabel="Camadas do calendário"
      value={activeLayers}
      onChange={next => {
        const proximos = new Set(next);
        const mudou = next.length > activeLayers.length
          ? next.find(id => !ativos.has(id))
          : activeLayers.find(id => !proximos.has(id));
        if (mudou) onToggle(mudou);
      }}
      options={EDITORIAL_LAYER_ITEMS.map(item => {
        const Icon = item.icon;
        return {
          id: item.id,
          label: item.label,
          icon: <Icon className="h-3.5 w-3.5 shrink-0" style={{color: item.color}} aria-hidden />,
        };
      })}
    />
  );
}

function CalendarMainWithPile({
  showPile,
  pile,
  children,
}: {
  showPile: boolean;
  pile: ReactNode;
  children: ReactNode;
}) {
  if (!showPile) return children;
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_17rem]">
      {children}
      {pile}
    </div>
  );
}

function getEntryLabel(entry: CalendarEntry) {
  return entry.type === 'project'
    ? 'Projeto'
    : entry.type === 'recording'
      ? 'Gravação'
      : entry.type === 'publish'
        ? (entry.posted ? CONTENT_STATUS.POSTADO : entry.scheduled ? DISPLAY_STATUS.PROGRAMADO : 'Postagem')
        : 'Evento';
}

const WEEKDAYS_SHORT_PT = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'] as const;

function CalendarWeekView({
  weekDate,
  selectedDate,
  entriesByDate,
  onSelectDate,
  onSelectEntry,
  dragOverDateKey,
  onDayDragOver,
  onDayDragLeave,
  onDayDrop,
}: {
  weekDate: Date;
  selectedDate: Date;
  entriesByDate: Map<string, CalendarEntry[]>;
  onSelectDate: (date: Date) => void;
  onSelectEntry: (entry: CalendarEntry) => void;
  dragOverDateKey?: string | null;
  onDayDragOver?: (dateKey: string, event: DragEvent) => void;
  onDayDragLeave?: () => void;
  onDayDrop?: (dateKey: string, event: DragEvent) => void;
}) {
  const today = new Date();
  const days = eachDayOfInterval({
    start: startOfWeek(weekDate, SEMANA),
    end: endOfWeek(weekDate, SEMANA),
  });
  const multiDaySpans = extractMultiDaySpans(entriesByDate);
  const weekSpanLayout = buildSpanSegments(days, multiDaySpans);
  const isMultiDay = (entry: CalendarEntry) =>
    Boolean(entry.agendaId && entry.dateStart && entry.dateEnd && entry.dateEnd > entry.dateStart);

  return (
    <section className="overflow-hidden rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] shadow-[var(--shadow-soft)]">
      <div className="grid grid-cols-7 border-b border-[var(--border-color)] bg-[color-mix(in_srgb,var(--surface-subtle),transparent_10%)]">
        {days.map(day => {
          const active = isSameDay(day, selectedDate);
          const isToday = isSameDay(day, today);
          return (
            <button
              key={day.toISOString()}
              type="button"
              onClick={() => onSelectDate(day)}
              className={cn(
                'flex flex-col items-center gap-1 border-r border-[var(--border-color)] py-3 text-center last:border-r-0 transition-colors',
                active && 'bg-[color-mix(in_srgb,var(--accent-blue),transparent_94%)]'
              )}
            >
              <Text variant="label" as="span" className="uppercase text-[var(--text-tertiary)]">
                {WEEKDAYS_SHORT_PT[day.getDay()]}
              </Text>
              <Text variant="bodyStrong" as="span" className={cn(
                'flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-primary)]',
                isToday
                  ? 'bg-[var(--text-primary)] text-[var(--bg-primary)]'
                  : active
                    ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--text-primary)]'
                    : ''
              )}>
                {format(day, 'd')}
              </Text>
            </button>
          );
        })}
      </div>

      {weekSpanLayout.maxLanes > 0 ? (
        <div className="stack-xs border-b border-[var(--border-color)] bg-[color-mix(in_srgb,var(--surface-subtle),transparent_40%)] py-2">
          {weekSpanLayout.lanes.map((laneSegments, laneIndex) => (
            <div key={`week-span-${laneIndex}`} className="grid grid-cols-7">
              {laneSegments.map(segment => (
                <CalendarSpanningBar
                  key={`${segment.item.id}-${laneIndex}`}
                  segment={segment}
                  draggable
                  onDragStart={event => {
                    const startDayKey = format(days[segment.startCol], 'yyyy-MM-dd');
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
                    const anchorDay = days[seg.startCol];
                    const dateKey = format(anchorDay, 'yyyy-MM-dd');
                    const match = (entriesByDate.get(dateKey) || []).find(e => e.agendaId === seg.item.agendaId);
                    onSelectDate(anchorDay);
                    if (match) onSelectEntry(match);
                  }}
                />
              ))}
            </div>
          ))}
        </div>
      ) : null}

      <div className="grid min-h-[620px] grid-cols-7">
        {days.map(day => {
          const dateKey = format(day, 'yyyy-MM-dd');
          const entries = (entriesByDate.get(dateKey) || []).filter(entry => !isMultiDay(entry));
          return (
            <div
              key={day.toISOString()}
              onClick={() => onSelectDate(day)}
              {...keyboardActivation(() => onSelectDate(day), format(day, "EEEE, d 'de' MMMM", {locale: ptBR}))}
              onDragOver={event => onDayDragOver?.(dateKey, event)}
              onDragLeave={() => onDayDragLeave?.()}
              onDrop={event => onDayDrop?.(dateKey, event)}
              className={cn(
                'cursor-pointer border-r border-[var(--border-color)] p-3 last:border-r-0 transition-colors hover:bg-[var(--surface-subtle)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent-blue)]',
                isSameDay(day, selectedDate) && 'bg-[color-mix(in_srgb,var(--accent-blue),transparent_96%)]',
                dragOverDateKey === dateKey && 'bg-[color-mix(in_srgb,var(--accent)_12%,transparent)]',
              )}
            >
              <div className="stack-sm">
                {entries.length === 0 ? (
                  <EmptyState compact title="Livre" description="" />
                ) : (
                  entries.map(entry => (
                    entry.type === 'publish' ? (
                      <div
                        key={entry.id}
                        draggable={Boolean(entry.contentId)}
                        onDragStart={event => {
                          if (!entry.contentId) return;
                          event.dataTransfer.setData(
                            CALENDAR_DRAG_EVENT_MIME,
                            encodeCalendarDragPayload({
                              kind: 'publish',
                              id: entry.contentId,
                              sourceDate: dateKey,
                              plataformaId: entry.plataformaId,
                            }),
                          );
                          event.dataTransfer.effectAllowed = 'move';
                        }}
                      >
                        <PublishCalendarCard
                          label={entry.label}
                          time={entry.time}
                          secondary={entry.secondary}
                          contas={entry.contas}
                          variant="expanded"
                          estado={estadoDoCard(entry)}
                          onOpen={() => {
                            onSelectDate(day);
                            onSelectEntry(entry);
                          }}
                        />
                      </div>
                    ) : (
                      <CalendarEventPill
                        key={entry.id}
                        label={entry.label}
                        icon={calendarEntryIcon(entry)}
                        time={entry.time}
                        completed={entry.completed}
                        secondary={getEntryLabel(entry)}
                        variant="expanded"
                        style={calendarEntryPillStyle(entry)}
                        draggable={entry.type === 'recording' || Boolean(entry.agendaId)}
                        onDragStart={event => {
                          const payload = entry.agendaId
                            ? {kind: 'agenda' as const, id: entry.agendaId, sourceDate: dateKey}
                            : entry.type === 'recording' && entry.contentId
                              ? {kind: 'recording' as const, id: entry.contentId, sourceDate: dateKey}
                              : null;
                          if (!payload) return;
                          event.dataTransfer.setData(CALENDAR_DRAG_EVENT_MIME, encodeCalendarDragPayload(payload));
                          event.dataTransfer.effectAllowed = 'move';
                        }}
                        onClick={event => {
                          event.stopPropagation();
                          onSelectDate(day);
                          onSelectEntry(entry);
                        }}
                      />
                    )
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function CalendarAgendaListView({
  entriesByDate,
  selectedDate,
  periodStart,
  periodEnd,
  periodLabel,
  headerPeriodLabel,
  onSelectDate,
  onSelectEntry,
}: {
  entriesByDate: Map<string, CalendarEntry[]>;
  selectedDate: Date;
  periodStart: Date;
  periodEnd: Date;
  periodLabel: string;
  headerPeriodLabel: string;
  onSelectDate: (date: Date) => void;
  onSelectEntry: (entry: CalendarEntry) => void;
}) {
  const listPeriodLabel = `${format(periodStart, "d MMM", {locale: ptBR})} – ${format(periodEnd, "d MMM yyyy", {locale: ptBR})}`;
  const headerMonthLabel = format(periodStart, "MMMM 'de' yyyy", {locale: ptBR});
  const showPeriodMeta =
    periodLabel === 'semana' ||
    headerPeriodLabel.trim().toLowerCase() !== headerMonthLabel.trim().toLowerCase();

  const periodStartKey = format(periodStart, 'yyyy-MM-dd');
  const periodEndKey = format(periodEnd, 'yyyy-MM-dd');
  const isMultiDay = (entry: CalendarEntry) =>
    Boolean(entry.agendaId && entry.dateStart && entry.dateEnd && entry.dateEnd > entry.dateStart);

  // Deduplica eventos multi-dia que cruzam o período para não repetir 10x na lista.
  const multiDayInPeriod = extractMultiDaySpans(entriesByDate)
    .filter(item => item.dateEnd >= periodStartKey && item.dateStart <= periodEndKey)
    .sort((a, b) => a.dateStart.localeCompare(b.dateStart) || a.label.localeCompare(b.label, 'pt-BR'));

  const groupedEntries = Array.from(entriesByDate.entries())
    .filter(([dateKey]) => {
      const date = new Date(`${dateKey}T12:00:00`);
      return isWithinInterval(date, {start: periodStart, end: periodEnd});
    })
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([dateKey, entries]) => [dateKey, entries.filter(entry => !isMultiDay(entry))] as const)
    .filter(([, entries]) => entries.length > 0);

  const totalRows = groupedEntries.reduce((total, [, rows]) => total + rows.length, 0) + multiDayInPeriod.length;

  return (
    <section className="rounded-[var(--radius-input)] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 shadow-[var(--shadow-soft)]">
      <div className="mb-3 flex items-center justify-between gap-3 px-1">
        <div>
          <Text variant="sectionTitle">Agenda editorial</Text>
          <Text variant="meta" as="p" className="text-[var(--text-secondary)]">Tudo o que está marcado, em ordem de data.</Text>
          {showPeriodMeta ? (
            <Text variant="meta" className="mt-1 block text-[var(--text-tertiary)]">
              Lista filtrada para {listPeriodLabel}
              {headerPeriodLabel ? ` (cabeçalho: ${headerPeriodLabel})` : ''}.
            </Text>
          ) : null}
        </div>
        <span className="status-pill">{totalRows} eventos</span>
      </div>

      {multiDayInPeriod.length > 0 ? (
        <Surface variant="info" padding="sm" className="mb-3 stack-sm">
          <div className="flex items-center justify-between gap-2 px-1">
            <Text variant="label" className="text-[var(--text-secondary)]">
              Em andamento no período
            </Text>
            <Badge variant="neutral">{multiDayInPeriod.length}</Badge>
          </div>
          <div className="stack-xs">
            {multiDayInPeriod.map(spanItem => {
              const range = formatShortDateRange(spanItem.dateStart, spanItem.dateEnd);
              const progressSuffix = typeof spanItem.progressPercent === 'number'
                ? ` · ${spanItem.progressPercent}%`
                : '';
              return (
                <CalendarEventPill
                  key={spanItem.id}
                  label={spanItem.label}
                  completed={spanItem.completed}
                  icon={calendarEntryIcon({agendaTipo: spanItem.agendaTipo})}
                  secondary={`${range}${progressSuffix}`}
                  variant="expanded"
                  style={calendarEntryPillStyle({
                    type: 'agenda',
                    color: spanItem.color,
                    agendaTipo: spanItem.agendaTipo,
                    completed: spanItem.completed,
                  })}
                  onClick={() => {
                    const anchorDate = parseISO(spanItem.dateStart);
                    onSelectDate(anchorDate);
                    onSelectEntry({
                      id: spanItem.id,
                      type: 'agenda',
                      label: spanItem.label,
                      date: spanItem.dateStart,
                      dateStart: spanItem.dateStart,
                      dateEnd: spanItem.dateEnd,
                      agendaId: spanItem.agendaId,
                      agendaTipo: spanItem.agendaTipo,
                      projetoId: spanItem.projetoId ?? undefined,
                      completed: spanItem.completed,
                      secondary: spanItem.secondary,
                      color: spanItem.color,
                    });
                  }}
                />
              );
            })}
          </div>
        </Surface>
      ) : null}

      <div className="stack-md">
        {groupedEntries.length === 0 && multiDayInPeriod.length === 0 ? (
          <div className="rounded-[var(--radius-input)] bg-[var(--surface-subtle)] px-4 py-10 text-center t-secondary text-[var(--text-secondary)]">
            Nenhum evento encontrado no período atual.
          </div>
        ) : (
          groupedEntries.map(([dateKey, rows]) => {
            const date = new Date(`${dateKey}T12:00:00`);
            const active = isSameDay(date, selectedDate);
            return (
              <div key={dateKey} className={cn('rounded-[var(--radius-input)] border p-3', active ? 'border-[color-mix(in_srgb,var(--accent-blue),transparent_62%)] bg-[color-mix(in_srgb,var(--accent-blue),transparent_96%)]' : 'border-[var(--border-color)]')}>
                <button type="button" onClick={() => onSelectDate(date)} className="mb-3 flex w-full items-center justify-between text-left">
                  <div>
                    <Text variant="itemTitle" as="p" className="capitalize text-[var(--text-primary)]">
                      {format(date, "d 'de' MMMM", {locale: ptBR})}
                    </Text>
                    <Text variant="meta" as="p" className="capitalize text-[var(--text-secondary)]">{format(date, 'EEEE', {locale: ptBR})}</Text>
                  </div>
                  <Text variant="label" as="span" className="rounded-full bg-[var(--surface-subtle)] px-2 py-1 text-[var(--text-secondary)]">
                    {rows.length}
                  </Text>
                </button>

                <div className="stack-sm">
                  {rows.map(entry => (
                    entry.type === 'publish' ? (
                      <PublishCalendarCard
                        key={entry.id}
                        label={entry.label}
                        time={entry.time}
                        secondary={entry.secondary}
                        contas={entry.contas}
                        variant="expanded"
                        estado={estadoDoCard(entry)}
                        onOpen={() => {
                          onSelectDate(date);
                          onSelectEntry(entry);
                        }}
                      />
                    ) : (
                      <CalendarEventPill
                        key={entry.id}
                        label={entry.label}
                        time={entry.time}
                        completed={entry.completed}
                        icon={calendarEntryIcon(entry)}
                        secondary={[...new Set([getEntryLabel(entry), entry.secondary].filter(Boolean))].join(' · ')}
                        variant="expanded"
                        style={calendarEntryPillStyle(entry)}
                        onClick={() => {
                          onSelectDate(date);
                          onSelectEntry(entry);
                        }}
                      />
                    )
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

function CalendarDayPanel({
  selectedDate,
  entries,
  agendaItems,
  onClose,
  onSelectEntry,
  onToggleAgendaComplete,
  onAddAgenda,
  pendencias,
}: {
  selectedDate: Date;
  entries: CalendarEntry[];
  agendaItems: AgendaItem[];
  onClose: () => void;
  onSelectEntry: (entry: CalendarEntry) => void;
  onToggleAgendaComplete: (item: AgendaItem, completed: boolean) => void;
  onAddAgenda: () => void;
  pendencias: ItemPendenciaDoDia[];
}) {
  const location = useLocation();
  const detailBackState = buildDetailBackState(`${location.pathname}${location.search}`).state;
  const primaryEntry = entries[0];
  const selectedKey = format(selectedDate, 'yyyy-MM-dd');
  const [eventsOpen, setEventsOpen] = useState(true);
  const [focusOpen, setFocusOpen] = useState(false);

  return (
    <aside className="sticky top-4 h-fit max-h-[calc(100vh-96px)] overflow-y-auto rounded-[var(--radius-card)] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 shadow-[var(--shadow-soft)]">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <Text variant="sectionTitle">
            {format(selectedDate, "d 'de' MMMM", {locale: ptBR})}
          </Text>
          <Text variant="meta" as="p" className="capitalize text-[var(--text-secondary)]">
            {format(selectedDate, 'EEEE', {locale: ptBR})}
          </Text>
        </div>
        <button type="button" onClick={onClose} className="rounded-full p-2 text-[var(--text-tertiary)] hover:bg-[var(--bg-hover)]">
          <X className="h-4 w-4" />
        </button>
      </div>

      {primaryEntry ? (
        <button
          type="button"
          onClick={() => onSelectEntry(primaryEntry)}
          className="mb-4 w-full rounded-[var(--radius-input)] border border-[color-mix(in_srgb,var(--accent-blue),transparent_62%)] bg-[color-mix(in_srgb,var(--accent-blue),transparent_94%)] p-4 text-left"
        >
          <span className="status-pill mb-3" style={calendarEntryPillStyle({type: primaryEntry.type, posted: primaryEntry.posted, editado: primaryEntry.editado})}>
            {getEntryLabel(primaryEntry)}
          </span>
          <Text variant="itemTitle">{primaryEntry.label}</Text>
          <Text variant="meta" as="p" className="mt-1 text-[var(--text-secondary)]">{primaryEntry.secondary || 'Detalhe editorial'}</Text>
        </button>
      ) : null}

      <div className="rounded-[var(--radius-input)] border border-[var(--border-color)]">
        <DisclosureButton
          open={eventsOpen}
          onToggle={() => setEventsOpen(prev => !prev)}
          className="rounded-[inherit] px-3"
          trailing={<Text variant="meta" as="span" className="tabular-nums text-[var(--text-tertiary)]">{entries.length}</Text>}
        >
          <span className="ds-meta">Eventos do dia</span>
        </DisclosureButton>
        {eventsOpen ? (
          <div className="stack-sm border-t border-[var(--border-color)] p-2">
            <AppButton variant="secondary" size="xs" className="self-start pointer-coarse:h-11" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={onAddAgenda}>
              Adicionar evento
            </AppButton>
            {entries.length === 0 ? (
              <Text variant="meta" as="p" className="rounded-[var(--radius-input)] bg-[var(--surface-subtle)] px-3 py-3 text-[var(--text-secondary)]">
                Nada marcado para este dia.
              </Text>
            ) : (
              entries.map(entry => (
                entry.type === 'publish' ? (
                  <PublishCalendarCard
                    key={entry.id}
                    label={entry.label}
                    time={entry.time}
                    secondary={entry.secondary}
                    contas={entry.contas}
                    variant="expanded"
                    estado={estadoDoCard(entry)}
                    onOpen={() => onSelectEntry(entry)}
                  />
                ) : (
                  (() => {
                    const spanInfo = entry.dateStart && entry.dateEnd && entry.dateEnd > entry.dateStart
                      ? describeSpanProgress(selectedKey, entry.dateStart, entry.dateEnd)
                      : null;
                    const agendaObj = entry.agendaId
                      ? agendaItems.find(a => a.id === entry.agendaId) ?? null
                      : null;
                    const metaText = [
                      spanInfo ? `${spanInfo.label} · ${spanInfo.rangeLabel}` : entry.time,
                      typeof entry.progressPercent === 'number' ? `${entry.progressPercent}%` : null,
                      entry.secondary,
                    ].filter(Boolean).join(' · ') || 'Sem horário';

                    return (
                      <div
                        key={entry.id}
                        className="flex items-start gap-2 rounded-[var(--radius-input)] border px-3 py-2 transition-all"
                        style={calendarEntryPillStyle(entry)}
                      >
                        {agendaObj ? (
                          <button
                            type="button"
                            aria-label={entry.completed ? `Reabrir ${entry.label}` : `Concluir ${entry.label}`}
                            onClick={event => {
                              event.stopPropagation();
                              onToggleAgendaComplete(agendaObj, !entry.completed);
                            }}
                            className="mt-0.5 shrink-0 rounded-full p-0.5 text-current opacity-80 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                          >
                            <CheckCircle2
                              className={cn(
                                'h-4 w-4',
                                entry.completed ? 'text-[var(--status-posted)]' : 'opacity-50',
                              )}
                            />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => onSelectEntry(entry)}
                          className="min-w-0 flex-1 text-left focus-visible:outline-none"
                        >
                          <Text
                            variant="label"
                            as="p"
                            className={cn(
                              'text-[var(--text-primary)]',
                              entry.completed && 'line-through text-[var(--text-secondary)]',
                            )}
                          >
                            {entry.label}
                          </Text>
                          <Text variant="meta" as="p" className="mt-0.5 text-[var(--text-secondary)]">
                            {metaText}
                          </Text>
                        </button>
                      </div>
                    );
                  })()
                )
              ))
            )}
          </div>
        ) : null}
      </div>

      {pendencias.length > 0 ? (
        <div className="mt-3">
          <div className="rounded-[var(--radius-input)] border border-[var(--border-color)]">
            <button
              type="button"
              onClick={() => setFocusOpen(prev => !prev)}
              aria-expanded={focusOpen}
              className="flex w-full items-center gap-2 px-3 py-2 text-left t-label text-[var(--accent-purple)]"
            >
              <Target className="h-3.5 w-3.5" />
              O que falta para postar
            </button>
            {focusOpen ? (
              <ul className="stack-sm border-t border-[var(--border-color)] p-3">
                {pendencias.map(item => (
                  <li key={item.contentId + ':' + item.date}>
                    <Link
                      to={buildContentDetailRoute(item.contentId)}
                      state={detailBackState}
                      className="block rounded-[var(--radius-input)] px-2 py-1.5 hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]"
                    >
                      <Text variant="label" as="p" className="text-[var(--text-primary)]">{item.titulo}</Text>
                      <Text variant="meta" as="p" className="mt-0.5 text-[var(--text-secondary)]">
                        {item.pendencias.join(' · ')}
                      </Text>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      ) : null}
    </aside>
  );
}

function CalendarInsightCards({
  recordings,
  posts,
  projects,
}: {
  recordings: number;
  posts: number;
  projects: number;
}) {
  const cards = [
    {label: 'Gravações', value: recordings, detail: 'agendadas', icon: Mic2, color: 'var(--accent-orange)'},
    {label: 'Postagens', value: posts, detail: 'programadas', icon: Send, color: 'var(--accent-purple)'},
    {label: 'Projetos', value: projects, detail: 'em movimento', icon: BookOpen, color: 'var(--accent-blue)'},
  ];

  return (
    <div className="grid gap-3 md:grid-cols-3">
      {cards.map(card => {
        const Icon = card.icon;
        return (
          <div key={card.label} className="surface-info p-4">
            <div
              className="mb-3 flex h-9 w-9 items-center justify-center rounded-[var(--radius-input)]"
              style={{
                backgroundColor: `color-mix(in srgb, ${card.color} 18%, transparent)`,
                color: card.color,
              }}
            >
              <Icon className="h-4 w-4" />
            </div>
            <Text variant="meta" as="p" className="text-[var(--text-secondary)]">{card.label}</Text>
            <div className="mt-2 flex items-end gap-2">
              <Text variant="pageTitle" as="span" className="text-[var(--text-primary)]">{card.value}</Text>
              <Text variant="meta" as="span" className="pb-1 text-[var(--text-secondary)]">{card.detail}</Text>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function FieldRow({label, value}: {label: string; value: string | null}) {
  return (
    <div className="rounded-[var(--radius-card-mobile)] md:rounded-[var(--radius-card)] border border-[var(--border-color)] bg-[var(--bg-hover)]/50 px-4 py-3">
      <Text variant="label" as="p" className="text-[var(--text-tertiary)]">
        {label}
      </Text>
      <Text variant="itemTitle" as="p" className="mt-1 whitespace-pre-wrap text-[var(--text-primary)]">
        {value || <ValorVazio />}
      </Text>
    </div>
  );
}

function CalendarEntryDetailModal({
  entry,
  contents,
  platforms,
  agendaItems,
  projetos,
  onClose,
  onSaveContent,
  onSaveAgenda,
}: {
  entry: CalendarEntry;
  contents: Content[];
  platforms: Platform[];
  agendaItems: AgendaItem[];
  projetos: Projeto[];
  onClose: () => void;
  onSaveContent: (content: Content) => void;
  onSaveAgenda: (item: AgendaItem) => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const detailBackState = buildDetailBackState(`${location.pathname}${location.search}`);
  const {state: calendarState} = useAppContext();
  const postingTimes = getPostingTimesForPlatform(calendarState.postingTimeEntries, null);
  const content = entry.contentId ? contents.find(item => item.id === entry.contentId) : null;
  const agendaItem = entry.agendaId ? agendaItems.find(item => item.id === entry.agendaId) : null;
  const projeto = entry.projetoId ? projetos.find(item => item.id === entry.projetoId) : null;
  const plataforma = content?.plataformas.find(item => item.id === entry.plataformaId);
  const activePlatforms = contasAtivas(platforms);
  const platformName = plataforma ? rotuloDaRef(plataforma.platformId, platforms) : '';
  // A legenda mostrada é a efetiva: a da base, enquanto a publicação a acompanha.
  const legendaAtual = plataforma ? legendaEfetiva(content?.legendaBase, plataforma) : '';
  const estadoDaLegenda = plataforma ? estadoLegenda(plataforma, content) : null;
  const canEdit = Boolean(content || agendaItem);
  const contentStage = content ? getContentStage(content) : null;
  const canSchedulePosting =
    Boolean(content) &&
    contentStage !== ContentStage.POSTADO &&
    contentStage !== ContentStage.IDEIA;

  const [isEditing, setIsEditing] = useState(false);
  const [title, setTitle] = useState(content?.title || agendaItem?.title || projeto?.nome || entry.label);
  const [date, setDate] = useState(
    entry.type === 'recording'
      ? content?.recordingDate || entry.date
      : plataforma?.publishDate || content?.publishDate || agendaItem?.date || entry.date
  );
  const [time, setTime] = useState(plataforma?.publishTime || content?.publishTime || agendaItem?.time || '');
  const [platformId, setPlatformId] = useState(plataforma?.platformId || activePlatforms[0]?.id || '');
  const [caption, setCaption] = useState(legendaAtual);
  const [agendaType, setAgendaType] = useState<AgendaItem['tipo']>(agendaItem?.tipo || 'Outro');
  const [projetoId, setProjetoId] = useState(agendaItem?.projetoId || '');

  const resetDraft = () => {
    setTitle(content?.title || agendaItem?.title || projeto?.nome || entry.label);
    setDate(
      entry.type === 'recording'
        ? content?.recordingDate || entry.date
        : plataforma?.publishDate || content?.publishDate || agendaItem?.date || entry.date
    );
    setTime(plataforma?.publishTime || content?.publishTime || agendaItem?.time || '');
    setPlatformId(plataforma?.platformId || activePlatforms[0]?.id || '');
    setCaption(legendaAtual);
    setAgendaType(agendaItem?.tipo || 'Outro');
    setProjetoId(agendaItem?.projetoId || '');
  };

  const handleCancelEdit = () => {
    resetDraft();
    setIsEditing(false);
  };

  const handleSave = () => {
    if (!title.trim() || !date) return;

    if (agendaItem) {
      onSaveAgenda({
        ...agendaItem,
        title: title.trim(),
        date,
        time: time || null,
        tipo: agendaType,
        projetoId: projetoId || null,
      });
      return;
    }

    if (!content) return;

    if (entry.type === 'recording') {
      onSaveContent({
        ...content,
        title: title.trim(),
        recordingDate: date,
        recordingDateEnabled: true,
        updatedAt: new Date().toISOString(),
      });
      return;
    }

    const platformRecordId = plataforma?.id || generateUUID();
    const nextPlatformId = platformId || plataforma?.platformId || activePlatforms[0]?.id || '';
    // Mudar o texto aqui cria a versão própria desta publicação; as outras contas não mudam.
    const comLegenda = plataforma && caption !== legendaAtual
      ? editarVersaoPropria(content.plataformas, plataforma.id, caption, content)
      : content.plataformas;
    const nextPlataformas = content.plataformas.some(item => item.id === platformRecordId)
      ? comLegenda.map(item =>
          item.id === platformRecordId
            ? {
                ...item,
                platformId: nextPlatformId,
                publishDate: date,
                publishTime: time || null,
                publishDateEnabled: true,
              }
            : item
        )
      : [
          ...content.plataformas,
          {
            id: platformRecordId,
            contentId: content.id,
            platformId: nextPlatformId,
            legenda: caption,
            hashtags: '',
            publishDate: date,
            publishTime: time || null,
            publishDateEnabled: true,
          },
        ];

    onSaveContent({
      ...content,
      title: title.trim(),
      publishDate: date,
      publishTime: time || null,
      publishDateEnabled: true,
      plataformas: nextPlataformas,
      updatedAt: new Date().toISOString(),
    });
  };

  const subtitle =
    entry.type === 'publish'
      ? 'Publicação'
      : entry.type === 'recording'
        ? 'Gravação'
        : entry.type === 'agenda'
          ? 'Agenda'
          : 'Projeto';

  return (
    <div className="flex max-h-[90vh] flex-col bg-[var(--bg-primary)]">
      <div className="flex items-start justify-between gap-4 border-b border-[var(--border-color)] px-6 py-6">
        <div className="min-w-0">
          <Text variant="eyebrow" as="p">
            {subtitle}
          </Text>
          <Text variant="sectionTitle" truncate className="mt-1">
            {isEditing ? 'Editar evento' : title}
          </Text>
        </div>
        <button onClick={onClose} className="rounded-full p-2 transition-all hover:bg-[var(--bg-hover)]">
          <Plus className="h-5 w-5 rotate-45 text-[var(--text-tertiary)]" />
        </button>
      </div>

      <div className="flex-1 stack-lg overflow-y-auto p-6">
        {isEditing ? (
          <>
            <label className="block stack-sm">
              <Text variant="label" as="span" className="text-[var(--text-tertiary)]">
                Título
              </Text>
              <input
                autoFocus
                type="text"
                value={title}
                onChange={event => setTitle(event.target.value)}
                className="input"
              />
            </label>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block stack-sm">
                <Text variant="label" as="span" className="text-[var(--text-tertiary)]">
                  Data
                </Text>
                <input
                  type="date"
                  value={date}
                  onChange={event => setDate(event.target.value)}
                  className="input"
                />
              </label>

              {entry.type !== 'recording' ? (
                <div className="block stack-sm">
                  <Text variant="label" as="span" className="text-[var(--text-tertiary)]">
                    Hora
                  </Text>
                  <input
                    type="time"
                    value={time}
                    onChange={event => setTime(event.target.value)}
                    className="input"
                  />
                  <PostingTimeSuggestions
                    date={date}
                    selectedTime={time}
                    postingTimes={postingTimes}
                    onSelect={setTime}
                    className="pt-1"
                  />
                </div>
              ) : null}
            </div>

            {agendaItem ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {(['Reunião', 'Entrega', 'Publicação', 'Outro'] as AgendaItem['tipo'][]).map(type => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setAgendaType(type)}
                      className={`rounded-[var(--radius-input)] border px-3 py-2.5 t-label transition-all ${
                        agendaType === type
                          ? 'border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-primary)]'
                          : 'border-[var(--border-color)] text-[var(--text-tertiary)]'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>

                {/* div, não label: dentro de um <label> o clique no TagSelect abriria e fecharia a lista. */}
                <div className="block stack-sm">
                  <Text variant="label" as="span" className="text-[var(--text-tertiary)]" aria-hidden>
                    Projeto vinculado
                  </Text>
                  <TagSelect
                    label="Projeto vinculado"
                    hideLabel
                    id="calendar-entry-projeto"
                    maxSelections={1}
                    placeholder="Sem projeto"
                    values={projetoId ? [projetoId] : []}
                    onChange={values => setProjetoId(values[0] ?? '')}
                    options={projetos
                      .filter(item => !item.deletedAt || item.id === projetoId)
                      .map(item => ({value: item.id, label: item.nome}))}
                  />
                </div>
              </>
            ) : null}

            {content && entry.type === 'publish' ? (
              <>
                <label className="block stack-sm">
                  <Text variant="label" as="span" className="text-[var(--text-tertiary)]">
                    Conta
                  </Text>
                  <SelectField
                    block
                    ariaLabel="Conta"
                    value={platformId}
                    onChange={setPlatformId}
                    options={activePlatforms.map(platform => ({value: platform.id, label: rotuloConta(platform)}))}
                  />
                </label>

                <label className="block stack-sm">
                  <Text variant="label" as="span" className="text-[var(--text-tertiary)]">
                    Legenda desta publicação
                    {estadoDaLegenda ? ` · ${ESTADO_LEGENDA_ROTULO[estadoDaLegenda]}` : ''}
                  </Text>
                  {estadoDaLegenda === 'base' ? (
                    <Text variant="meta" as="span" className="block text-[var(--text-secondary)]">
                      Editar aqui cria uma versão própria só desta publicação.
                    </Text>
                  ) : null}
                  <textarea
                    value={caption}
                    readOnly={estadoDaLegenda === 'publicada'}
                    onChange={event => setCaption(event.target.value)}
                    rows={7}
                    className="input resize-none leading-relaxed"
                  />
                </label>
              </>
            ) : null}
          </>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FieldRow label="Data" value={date} />
              <FieldRow label="Hora" value={time || null} />
              <FieldRow label="Tipo" value={subtitle} />
              <FieldRow label="Status" value={content?.status || agendaItem?.tipo || entry.secondary || null} />
            </div>

            {entry.type === 'publish' ? (
              <>
                <FieldRow label="Conta" value={platformName || entry.secondary || null} />
                <FieldRow
                  label={estadoDaLegenda ? `Legenda · ${ESTADO_LEGENDA_ROTULO[estadoDaLegenda]}` : 'Legenda'}
                  value={caption || 'Sem legenda registrada.'}
                />
              </>
            ) : null}

            {agendaItem ? (
              <FieldRow
                label="Projeto"
                value={agendaItem.projetoId ? projetos.find(item => item.id === agendaItem.projetoId)?.nome || null : 'Sem projeto'}
              />
            ) : null}

            {entry.type === 'project' ? (
              <FieldRow label="Detalhe" value={entry.secondary || 'Projeto'} />
            ) : null}
          </>
        )}
      </div>

      <div className="flex gap-3 border-t border-[var(--border-color)] px-6 py-4">
        {isEditing ? (
          <>
            <AppButton variant="secondary" className="flex-1" onClick={handleCancelEdit}>
              Cancelar
            </AppButton>
            <AppButton
              variant="primary"
              className="flex-1"
              onClick={handleSave}
              disabled={!title.trim() || !date}
            >
              Salvar
            </AppButton>
          </>
        ) : (
          <>
            <AppButton variant="secondary" className="flex-1" onClick={onClose}>
              Fechar
            </AppButton>
            {content ? (
              <AppButton
                variant="secondary"
                className="flex-1"
                onClick={() => {
                  onClose();
                  navigate(buildContentDetailRoute(content.id, 'roteiro'), detailBackState);
                }}
              >
                Abrir roteiro
              </AppButton>
            ) : null}
            {canEdit ? (
              <AppButton
                variant={canSchedulePosting && content ? 'secondary' : 'primary'}
                className="flex-1"
                onClick={() => setIsEditing(true)}
              >
                Editar
              </AppButton>
            ) : null}
            {canSchedulePosting && content ? (
              <AppButton
                variant="primary"
                className="flex-1"
                onClick={() => {
                  onClose();
                  navigate(buildContentDetailRoute(content.id, 'publicacao'), detailBackState);
                }}
              >
                Agendar publicação
              </AppButton>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
