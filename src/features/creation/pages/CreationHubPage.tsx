import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Lightbulb,
  Trash2,
} from 'lucide-react';
import { ConfirmModal } from '../../../components/feedback/modals/ConfirmModal';
import { Dialog } from '../../../components/overlays/Dialog';
import { TagSelect } from '../../../components/ui/TagSelect';
import { LEGACY_TAGS_PARAM, TEMA_FILTER_PARAM, dedupeTemasPorNome, migrateLegacyTemaParams, parseTemaFilterParam, serializeTemaFilterParam } from '../../contents/lib/temaFilter';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AppButton } from '../../../components/ui/AppButton';
import { FilterBar } from '../../../components/ui/FilterBar';
import { FilterChips } from '../../../components/ui/FilterChips';
import { ExpandSearchAction } from '../../../components/ui/ExpandSearchAction';
import { PageToolbar } from '../../../components/ui/PageToolbar';
import { PaginationBar } from '../../../components/ui/PaginationBar';
import { SegmentTabs } from '../../../components/ui/SegmentTabs';
import { SelectField } from '../../../components/ui/SelectField';
import { Text } from '../../../components/ui/Text';
import { QueryViewState, resolveQueryViewStatus } from '../../../components/ui/QueryViewState';
import { useAppContext } from '../../../context/AppContext';
import { useAuth } from '../../../context/AuthContext';
import { isReviewStageEnabled } from '../../settings/lib/reviewStage';
import { useIsMobile } from '../../../hooks/useIsMobile';
import { cn } from '../../../lib/utils';
import { CreateMenuButton } from '../../../components/ui/CreateMenuButton';
import { DesktopPageHeader } from '../../../layouts/page/DesktopPageHeader';
import { PAGE_SECTION } from '../../../layouts/navigation/navConfig';
import { PageLayout } from '../../../layouts/page/PageLayout';
import { MobileFilterSelect, MobileFilterSheet } from '../../../mobile/components/MobileFilterSheet';
import { MobileSearchBar } from '../../../mobile/components/MobileSearchBar';
import { MobileSegmentTabs } from '../../../mobile/components/MobileSegmentTabs';
import { dataCache } from '../../../lib/dataCache';
import {
  emptyContentTrash,
  fetchArchivedContents,
  fetchContentsByIds,
  fetchDeletedContents,
  permanentlyDeleteContent,
  restoreContent,
  type Content,
  type ContentPlataforma,
  type RedeSocial,
} from '../../../lib/database';
import { buildDetailBackState } from '../../../lib/navigation/detailBack';
import { getErrorDetail, mensagemDeErro, notifySaveFeedback, UserFacingError } from '../../../lib/saveFeedback';
import { CONFIRM } from '../../../lib/uiCopy';
import { buildContentDetailRoute } from '../../contents/lib/contentDetailRoute';
import { CONTENT_STATUS, normalizeContentStatus } from '../../contents/lib/contentPipeline';
import { ROTULO_REDE_DO_FILTRO } from '../../contas/lib/contas';
import { aplicarEscolhasDaSerie, marcarEscolhaManual } from '../../editorial/lib/escolhasSerie';
import { datasNaGrade } from '../../editorial/lib/datasNaGrade';
import { FUNCAO_LABELS, FUNCOES } from '../../editorial/lib/funcoes';
import { seriesParaFiltro } from '../../settings/lib/serieAgrupamento';
import {
  aplicarFiltroData,
  lerFiltroData,
  opcoesDoFiltroData,
  valorDoFiltroData,
} from '../lib/creationDateFilter';
import {
  archiveCreation,
  CREATION_PAGE_SIZE,
  comModoDaEscolha,
  createIdeaContent,
  createScriptWithPublications,
  CREATION_TABS,
  filterCreationContents,
  getCreationTabCounts,
  paginateCreationContents,
  promoteContentToScript,
  removeDeletedCreations,
  restoreCreation,
  restoreDeletedCreation,
  sortCreationContents,
  transitionCreationStatus,
  type CreationSort,
  type CreationTab,
  type CreationViewMode,
} from '../../contents/lib/creationContent';
import { pilarEscolhidoDaBiblioteca } from '../../library/lib/pilarDeItemDaBiblioteca';
import { CreationComposer, type CreationIdeaInput } from '../components/CreationComposer';
import { CreationDisplayMenu } from '../components/CreationDisplayMenu';
import { CreationGridView } from '../components/CreationGridView';
import { CreationKanbanView } from '../components/CreationKanbanView';
import { CreationListView } from '../components/CreationListView';
import { CreationOverflowMenu } from '../components/CreationOverflowMenu';
import { CreationSelectionBar } from '../components/CreationSelectionBar';
import {
  CreationBatchDryRunDialog,
  type BatchDryRunKind,
} from '../components/CreationBatchDryRunDialog';
import {
  filtrarConteudosPorPendencia,
  type FiltroPendencia,
} from '../../editorial/lib/diagnosticoEditorial';
import { CreationStorageLinks, type CreationStorageTab } from '../components/CreationStorageLinks';
import { ScriptComposer } from '../components/ScriptComposer';
import {
  canExportCreation,
  downloadCreationsDocx,
  getCreationExportCopy,
} from '../lib/exportScriptsDocx';
import {
  CREATION_FILTER_QUERY_KEYS,
  CREATION_SORT_OPTIONS,
  CREATION_VIEW_MODE_LABELS,
  CREATION_VIEW_MODE_VALUES,
} from '../lib/creationFilterOptions';
import {
  CREATION_FORMAT_OPTIONS,
  CREATION_FORMAT_PARAM,
  CREATION_FORMAT_PLATFORM_PARAM,
  PLATAFORMAS_POR_FORMATO,
  filtrarConteudosPorFormato,
  lerFormatoDaCriacao,
  type CreationFormat,
} from '../lib/creationFormatFilter';
import { usePostItsNaData } from '../../planejamento/hooks/usePostItsNaData';
import type { CreationItemActionHandlers } from '../lib/creationItemActions';
import {
  REDE_FILTER_PARAM,
  mapaDeRedesDaCriacao,
  parseRedesFilter,
} from '../lib/creationRedeFilter';
import {
  etiquetasVisiveis,
  isCreationKanbanTab,
  isIdeaContent,
  moveCreationToKanbanTab,
  readStoredCreationViewMode,
  storeCreationViewMode,
  type CreationKanbanTab,
} from '../lib/creationItemPresentation';

const TAB_QUERY: Record<CreationTab, string> = {
  Todos: 'todos',
  Ideias: 'ideias',
  Roteiros: 'roteiros',
  Revisados: 'revisados',
  Produção: 'producao',
  Edição: 'edicao',
  Publicados: 'publicados',
  Arquivados: 'arquivados',
  Lixeira: 'lixeira',
};

// Arquivados e Lixeira não são etapas: saem das abas e abrem uma tela à parte.
const ETAPA_TABS = CREATION_TABS.filter(tab => tab !== 'Arquivados' && tab !== 'Lixeira');

// Etapas da troca em massa. Publicado não entra: só o formulário registra a publicação.
const BULK_STATUS_OPTIONS = [
  CONTENT_STATUS.IDEIA,
  CONTENT_STATUS.ROTEIRO,
  CONTENT_STATUS.REVISADO,
  CONTENT_STATUS.PRODUCAO,
  CONTENT_STATUS.EDICAO,
].map(status => ({value: status, label: status}));

function isCreationStorageTab(tab: CreationTab): tab is CreationStorageTab {
  return tab === 'Arquivados' || tab === 'Lixeira';
}

const QUERY_TAB = Object.fromEntries(
  Object.entries(TAB_QUERY).map(([label, query]) => [query, label]),
) as Record<string, CreationTab>;

function parseViewMode(value: string | null): CreationViewMode | null {
  if (value === 'list' || value === 'kanban' || value === 'grid') return value;
  return null;
}

export function CreationHubPage() {
  const { state, dispatch, updateContent, ensureDataDomains } = useAppContext();
  const postItsNaData = usePostItsNaData();
  const { user } = useAuth();
  const reviewStageEnabled = isReviewStageEnabled(state.preferences);
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [archivedContents, setArchivedContents] = useState<Content[]>([]);
  const [deletedContents, setDeletedContents] = useState<Content[]>([]);
  const [permanentDeleteTarget, setPermanentDeleteTarget] = useState<Content | null>(null);
  const [isPermanentDeleting, setIsPermanentDeleting] = useState(false);
  const [trashClearConfirmOpen, setTrashClearConfirmOpen] = useState(false);
  const [isClearingTrash, setIsClearingTrash] = useState(false);
  const [exportMode, setExportMode] = useState(false);
  const [selectedExportIds, setSelectedExportIds] = useState<Set<string>>(new Set());
  const [isExporting, setIsExporting] = useState(false);
  const [assignField, setAssignField] = useState<'seriesId' | 'pilarId' | null>(null);
  const [assignValue, setAssignValue] = useState('');
  const [statusDialogOpen, setStatusDialogOpen] = useState(false);
  const [statusValue, setStatusValue] = useState('');
  const [batchDryRunKind, setBatchDryRunKind] = useState<BatchDryRunKind | null>(null);
  const [pendenciaFilter, setPendenciaFilter] = useState<FiltroPendencia | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Content | null>(null);
  const [unpublishTarget, setUnpublishTarget] = useState<{content: Content; tab: CreationKanbanTab} | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [persistingIds, setPersistingIds] = useState<Set<string>>(new Set());
  const contentsRef = useRef(state.contents);
  contentsRef.current = state.contents;
  const filaDeMovimento = useRef(Promise.resolve());
  const epocaDoMovimento = useRef(new Map<string, number>());
  const [scriptComposerOpen, setScriptComposerOpen] = useState(false);
  const isMobile = useIsMobile();
  const resultsRef = useRef<HTMLDivElement>(null);

  const legacyType = searchParams.get('tipo');
  const requestedTab = searchParams.get('tab')
    ?? (legacyType === 'ideia' ? 'ideias' : legacyType === 'roteiro' ? 'roteiros' : '');
  const matchedTab = QUERY_TAB[requestedTab];
  const activeTab = matchedTab === 'Revisados' && !reviewStageEnabled ? 'Roteiros' : matchedTab ?? 'Roteiros';
  const search = searchParams.get('q') ?? '';
  const pilarId = searchParams.get('pilar') ?? '';
  const seriesId = searchParams.get('serie') ?? '';
  const temasParam = searchParams.get(TEMA_FILTER_PARAM);
  const legacyTemaParam = searchParams.get('tema');
  const temaFilter = useMemo(
    () => parseTemaFilterParam(temasParam, legacyTemaParam),
    [legacyTemaParam, temasParam],
  );
  const { formato, plataforma } = lerFormatoDaCriacao(searchParams);
  const temFiltroFormato = formato !== 'todos';
  const redeParam = temFiltroFormato ? null : searchParams.get(REDE_FILTER_PARAM);
  const redesFilter = useMemo(() => parseRedesFilter(redeParam), [redeParam]);
  const temFiltroRede = redesFilter.length > 0;
  const originId = searchParams.get('origem') ?? '';
  const funcaoId = searchParams.get('funcao') ?? '';
  const filtroData = useMemo(() => lerFiltroData(searchParams), [searchParams]);
  const valorFiltroData = valorDoFiltroData(filtroData);
  const sortParam = searchParams.get('sort');
  const sort: CreationSort =
    sortParam === 'oldest' || sortParam === 'title' ? sortParam : 'recent';
  const viewParam = searchParams.get('view');
  const requestedView: CreationViewMode =
    parseViewMode(viewParam) ?? readStoredCreationViewMode() ?? 'grid';
  const viewMode: CreationViewMode =
    isMobile && requestedView === 'kanban' ? 'grid' : requestedView;
  const requestedPage = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1);
  const composerOpen = searchParams.get('compose') === 'idea';

  // O setSearchParams não enfileira: "Limpar filtros" troca vários de uma vez no mesmo clique.
  const paramsRef = useRef(searchParams);
  paramsRef.current = searchParams;
  const mutateSearchParams = useCallback((updater: (previous: URLSearchParams) => URLSearchParams) => {
    const next = updater(paramsRef.current);
    paramsRef.current = next;
    setSearchParams(next, { replace: true });
  }, [setSearchParams]);

  const updateSearchParam = useCallback((
    key: string,
    value: string,
    defaultValue = '',
    resetPage = true,
  ) => {
    mutateSearchParams(previous => {
      const next = new URLSearchParams(previous);
      if (!value || value === defaultValue) next.delete(key);
      else next.set(key, value);
      if (key === 'tab') next.delete('tipo');
      if (resetPage && key !== 'page') next.delete('page');
      return next;
    });
  }, [mutateSearchParams]);

  const setFormatoFilter = useCallback((valor: CreationFormat) => {
    mutateSearchParams(previous => {
      const next = new URLSearchParams(previous);
      if (valor === 'todos') next.delete(CREATION_FORMAT_PARAM);
      else next.set(CREATION_FORMAT_PARAM, valor);
      next.delete(CREATION_FORMAT_PLATFORM_PARAM);
      next.delete(REDE_FILTER_PARAM);
      next.delete('page');
      return next;
    });
  }, [mutateSearchParams]);

  const setViewMode = useCallback((value: CreationViewMode) => {
    storeCreationViewMode(value);
    updateSearchParam('view', value, 'grid');
  }, [updateSearchParam]);

  useEffect(() => {
    storeCreationViewMode(requestedView);
  }, [requestedView]);

  const canonicalContents = useMemo(() => {
    const byId = new Map<string, Content>();
    [...deletedContents, ...archivedContents, ...state.contents]
      .forEach(content => byId.set(content.id, content));
    return [...byId.values()];
  }, [archivedContents, deletedContents, state.contents]);

  // A data de cada conteúdo na grade, pela mesma regra do Editorial (publicação de referência e post-its).
  const datas = useMemo(() => datasNaGrade({
    contents: state.contents,
    series: state.series,
    postIts: postItsNaData,
    redeReferenciaId: state.editorial.preferencias.redeReferenciaId,
    platforms: state.platforms,
  }), [state.contents, state.series, postItsNaData, state.preferences, state.platforms]);

  // As redes anotadas nos post-its complementam a ficha quando um recorte está ativo.
  useEffect(() => {
    if (temFiltroFormato || temFiltroRede) {
      void ensureDataDomains(['planejamento']).catch(() => undefined);
    }
  }, [ensureDataDomains, temFiltroFormato, temFiltroRede]);

  const conteudosDoFormato = useMemo(
    () => filtrarConteudosPorFormato(canonicalContents, { formato, plataforma }, state.platforms, postItsNaData),
    [canonicalContents, formato, plataforma, postItsNaData, state.platforms],
  );

  const tabCounts = useMemo(
    () => getCreationTabCounts(conteudosDoFormato, reviewStageEnabled),
    [conteudosDoFormato, reviewStageEnabled],
  );

  // Rede de cada item pelas contas das publicações; sem publicação, pelas redes do post-it ligado.
  const redesPorConteudo = useMemo(
    () => (temFiltroRede ? mapaDeRedesDaCriacao(canonicalContents, state.platforms, state.postIts ?? []) : undefined),
    [canonicalContents, temFiltroRede, state.platforms, state.postIts],
  );

  const filteredContentsBase = useMemo(
    () => sortCreationContents(
      filterCreationContents(conteudosDoFormato, {
        tab: activeTab,
        reviewStageEnabled,
        search,
        pilarId,
        seriesId,
        temaIds: temaFilter,
        originId,
        funcao: funcaoId,
        filtroData,
        datasNaGrade: datas,
        redes: redesFilter,
        redesPorConteudo,
        series: state.series,
        temas: state.temas,
      }),
      sort,
    ),
    [activeTab, conteudosDoFormato, datas, filtroData, funcaoId, originId, pilarId, redesFilter, redesPorConteudo, reviewStageEnabled, search, seriesId, sort, state.series, state.temas, temaFilter],
  );

  // Diagnóstico progressivo: Ideia nunca é sinalizada como erro/pendência.
  const pendenciaElegiveis = useMemo(
    () => filteredContentsBase.filter(c => normalizeContentStatus(c.status) !== CONTENT_STATUS.IDEIA),
    [filteredContentsBase],
  );

  const pendenciaCounts = useMemo(() => {
    const keys: FiltroPendencia[] = [
      'sem-funcao',
      'sem-pilar',
      'sem-formato',
      'sem-energia',
      'sem-plataforma',
      'parados',
      'data-vencida',
    ];
    const counts = {} as Record<FiltroPendencia, number>;
    for (const key of keys) {
      counts[key] = filtrarConteudosPorPendencia(pendenciaElegiveis, state.series, key).length;
    }
    return counts;
  }, [pendenciaElegiveis, state.series]);

  const filteredContents = useMemo(() => {
    if (!pendenciaFilter || activeTab === 'Ideias') return filteredContentsBase;
    return filtrarConteudosPorPendencia(pendenciaElegiveis, state.series, pendenciaFilter);
  }, [activeTab, filteredContentsBase, pendenciaElegiveis, pendenciaFilter, state.series]);

  // No kanban, as colunas são as etapas; a aba de etapa só destaca a coluna.
  const kanbanContents = useMemo(() => {
    if (viewMode !== 'kanban' || !isCreationKanbanTab(activeTab)) return filteredContents;
    const base = sortCreationContents(
      filterCreationContents(conteudosDoFormato, {
        tab: 'Todos',
        search,
        pilarId,
        seriesId,
        temaIds: temaFilter,
        originId,
        funcao: funcaoId,
        filtroData,
        datasNaGrade: datas,
        redes: redesFilter,
        redesPorConteudo,
        series: state.series,
        temas: state.temas,
      }),
      sort,
    );
    if (!pendenciaFilter) return base;
    return filtrarConteudosPorPendencia(
      base.filter(c => normalizeContentStatus(c.status) !== CONTENT_STATUS.IDEIA),
      state.series,
      pendenciaFilter,
    );
  }, [activeTab, conteudosDoFormato, datas, filteredContents, filtroData, funcaoId, originId, pendenciaFilter, pilarId, redesFilter, redesPorConteudo, search, seriesId, sort, state.series, state.temas, temaFilter, viewMode]);

  const pageData = useMemo(
    () => paginateCreationContents(filteredContents, requestedPage, CREATION_PAGE_SIZE),
    [filteredContents, requestedPage],
  );

  const visibleContents = viewMode === 'kanban' ? kanbanContents : pageData.items;
  const exportableContents = useMemo(
    () => filteredContents.filter(canExportCreation),
    [filteredContents],
  );
  const exportCopy = useMemo(
    () => getCreationExportCopy(exportableContents),
    [exportableContents],
  );
  const exportableIds = useMemo(
    () => new Set(exportableContents.map(content => content.id)),
    [exportableContents],
  );
  const allExportableSelected = exportableContents.length > 0
    && exportableContents.every(content => selectedExportIds.has(content.id));

  useEffect(() => {
    setSelectedExportIds(previous => {
      const next = new Set([...previous].filter(id => exportableIds.has(id)));
      if (
        next.size === previous.size
        && [...next].every(id => previous.has(id))
      ) {
        return previous;
      }
      return next;
    });
    if (exportableContents.length === 0) setExportMode(false);
  }, [exportableContents.length, exportableIds]);

  const openContent = useCallback((content: Content) => {
    navigate(
      buildContentDetailRoute(content.id),
      buildDetailBackState(`${location.pathname}${location.search}`),
    );
  }, [location.pathname, location.search, navigate]);

  const toggleExportMode = useCallback(() => {
    if (exportMode) {
      setSelectedExportIds(new Set());
      setAssignField(null);
      setAssignValue('');
      setStatusDialogOpen(false);
      setBulkDeleteOpen(false);
    }
    setExportMode(!exportMode);
  }, [exportMode]);

  const toggleExportSelection = useCallback((id: string) => {
    setExportMode(true);
    setSelectedExportIds(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectAllExportable = useCallback(() => {
    setExportMode(true);
    setSelectedExportIds(
      allExportableSelected
        ? new Set()
        : new Set(exportableContents.map(content => content.id)),
    );
  }, [allExportableSelected, exportableContents]);

  const handleExportCreations = useCallback(async () => {
    if (selectedExportIds.size === 0 || isExporting) return;

    const selectedSummaries = exportableContents.filter(content =>
      selectedExportIds.has(content.id)
    );
    setIsExporting(true);
    try {
      const fetched = user?.id
        ? await fetchContentsByIds(user.id, selectedSummaries.map(content => content.id))
        : [];
      const fetchedById = new Map(fetched.map(content => [content.id, content]));
      const selectedContents = selectedSummaries.map(
        content => fetchedById.get(content.id) ?? content,
      );

      await downloadCreationsDocx(selectedContents, state.platforms);
      const selectedCopy = getCreationExportCopy(selectedContents);
      notifySaveFeedback({
        status: 'success',
        message: `Exportação concluída: ${selectedContents.length} ${
          selectedContents.length === 1 ? selectedCopy.singular : selectedCopy.plural
        }`,
      });
      setSelectedExportIds(new Set());
      setExportMode(false);
    } catch (error) {
      notifySaveFeedback({
        status: 'error',
        message: 'Não foi possível exportar os itens selecionados. Tente novamente.',
        detail: getErrorDetail(error),
      });
    } finally {
      setIsExporting(false);
    }
  }, [
    exportableContents,
    isExporting,
    selectedExportIds,
    state.platforms,
    user?.id,
  ]);

  const selectedContents = useMemo(
    () => exportableContents.filter(content => selectedExportIds.has(content.id)),
    [exportableContents, selectedExportIds],
  );
  const selectedCopy = useMemo(
    () => getCreationExportCopy(selectedContents),
    [selectedContents],
  );
  // "Selecionar todos" pega o filtro inteiro, inclusive os itens de outras páginas.
  const hiddenSelectedCount = useMemo(() => {
    const visibleIds = new Set(visibleContents.map(content => content.id));
    return [...selectedExportIds].filter(id => !visibleIds.has(id)).length;
  }, [selectedExportIds, visibleContents]);

  const beginSelection = useCallback(() => {
    setExportMode(true);
  }, []);

  const openBulkAssign = useCallback((field: 'seriesId' | 'pilarId') => {
    if (selectedExportIds.size === 0) return;
    setAssignValue('');
    setAssignField(field);
  }, [selectedExportIds.size]);

  const applyBatchDryRun = useCallback(async (
    updates: Array<{ id: string; patch: Partial<Content> }>,
    summary: string,
  ) => {
    if (updates.length === 0) return;
    const ids = updates.map(u => u.id);
    const patchById = new Map(updates.map(u => [u.id, u.patch]));
    setSelectedExportIds(new Set());
    setExportMode(false);
    notifySaveFeedback({ status: 'saving', message: 'Salvando alterações…' });
    try {
      const fetched = user?.id
        ? await fetchContentsByIds(user.id, ids)
        : selectedContents.filter(c => patchById.has(c.id));
      const now = new Date().toISOString();
      for (const content of fetched) {
        const patch = patchById.get(content.id);
        if (!patch) continue;
        await updateContent({ ...content, ...patch, updatedAt: now }, { silent: true });
      }
      notifySaveFeedback({ status: 'success', message: summary });
    } catch (error) {
      notifySaveFeedback({
        status: 'error',
        message: mensagemDeErro('atualizar a seleção em lote', error),
        detail: getErrorDetail(error),
      });
    }
  }, [selectedContents, updateContent, user?.id]);

  const applyBulkAssign = useCallback(() => {
    if (!assignField || !assignValue || selectedContents.length === 0) return;

    const field = assignField;
    const nextValue = assignValue === '__none__' ? null : assignValue;
    const selected = selectedContents;
    const series = state.series;
    setAssignField(null);
    setAssignValue('');
    setSelectedExportIds(new Set());
    setExportMode(false);
    notifySaveFeedback({ status: 'saving', message: 'Salvando alterações…' });

    void (async () => {
      try {
        const ids = selected.map(content => content.id);
        const fetched = user?.id ? await fetchContentsByIds(user.id, ids) : selected;
        if (user?.id && fetched.length !== ids.length) {
          throw new UserFacingError('Nem todos os itens selecionados puderam ser carregados.');
        }

        const now = new Date().toISOString();
        for (const content of fetched) {
          const currentValue = field === 'seriesId' ? content.seriesId : content.pilarId;
          if (currentValue === nextValue) continue;
          const next = field === 'seriesId'
            ? aplicarEscolhasDaSerie(
              content,
              nextValue ? series.find(item => item.id === nextValue) ?? {id: nextValue} : null,
            )
            : marcarEscolhaManual(content, 'pilar', nextValue);
          await updateContent({
            ...next,
            updatedAt: now,
          }, { silent: true });
        }

        notifySaveFeedback({
          status: 'success',
          message: field === 'seriesId'
            ? 'Série atualizada na seleção'
            : 'Pilar atualizado na seleção',
        });
      } catch (error) {
        notifySaveFeedback({
          status: 'error',
          message: mensagemDeErro(field === 'seriesId' ? 'mudar a série da seleção' : 'mudar o pilar da seleção', error),
          detail: getErrorDetail(error),
        });
      }
    })();
  }, [assignField, assignValue, selectedContents, state.series, updateContent, user?.id]);

  const selectedPublishedCount = useMemo(
    () => selectedContents.filter(content =>
      Boolean(content.postedAt) || normalizeContentStatus(content.status) === CONTENT_STATUS.POSTADO
    ).length,
    [selectedContents],
  );

  const openBulkStatus = useCallback(() => {
    if (selectedExportIds.size === 0) return;
    setStatusValue('');
    setStatusDialogOpen(true);
  }, [selectedExportIds.size]);

  // Mesma regra da troca um por um. Publicado fica de fora: a publicação se registra em cada conteúdo.
  const applyBulkStatus = useCallback(() => {
    if (!statusValue || selectedContents.length === 0) return;
    if (statusValue === CONTENT_STATUS.REVISADO && !reviewStageEnabled) return;

    const status = statusValue;
    const selected = selectedContents;
    setStatusDialogOpen(false);
    setStatusValue('');
    setSelectedExportIds(new Set());
    setExportMode(false);
    notifySaveFeedback({ status: 'saving', message: 'Salvando alterações…' });

    void (async () => {
      try {
        // A lista é leve; entrar ou sair de Ideia mexe nos textos, então a troca parte do conteúdo completo.
        const ids = selected.map(content => content.id);
        const fetched = user?.id ? await fetchContentsByIds(user.id, ids) : selected;
        if (user?.id && fetched.length !== ids.length) {
          throw new UserFacingError('Nem todos os itens selecionados puderam ser carregados.');
        }

        const now = new Date().toISOString();
        const movedIds = new Set<string>();
        for (const content of fetched) {
          const next = transitionCreationStatus(content, status, now);
          if (
            next.status === content.status
            && (next.postedAt ?? null) === (content.postedAt ?? null)
            && !content.archivedAt
          ) continue;
          await updateContent(next, { silent: true });
          movedIds.add(content.id);
        }
        // Trocar de etapa tira do arquivo, como no "Mover para…".
        setArchivedContents(previous => previous.filter(item => !movedIds.has(item.id)));

        notifySaveFeedback({ status: 'success', message: 'Etapa atualizada na seleção' });
      } catch (error) {
        notifySaveFeedback({
          status: 'error',
          message: mensagemDeErro('mudar a etapa da seleção', error),
          detail: getErrorDetail(error),
        });
      }
    })();
  }, [reviewStageEnabled, selectedContents, statusValue, updateContent, user?.id]);

  const moveToTrash = useCallback((contents: Content[], exitSelection: boolean) => {
    if (contents.length === 0) return;
    const copy = getCreationExportCopy(contents);
    const ids = contents.map(content => content.id);
    const removedAt = new Date().toISOString();
    const removed = contents.map(content => ({
      ...content,
      deletedAt: removedAt,
      updatedAt: removedAt,
    }));
    const final = copy.feminine ? 'a' : 'o';
    const noun = ids.length === 1
      ? `${copy.singular[0].toUpperCase()}${copy.singular.slice(1)} movid${final} para a lixeira`
      : `${ids.length} ${copy.plural} movid${final}s para a lixeira`;
    // Arquivados vivem numa lista à parte; sem tirar de lá, a cópia arquivada encobriria a da lixeira.
    const archivedRemoved = archivedContents.filter(item => ids.includes(item.id));

    setDeletedContents(previous => [
      ...removed,
      ...previous.filter(item => !ids.includes(item.id)),
    ]);
    setArchivedContents(previous => previous.filter(item => !ids.includes(item.id)));
    setBulkDeleteOpen(false);
    setDeleteTarget(null);
    if (exitSelection) {
      setSelectedExportIds(new Set());
      setExportMode(false);
    }
    notifySaveFeedback({ status: 'saving', message: 'Salvando alterações…' });
    void dispatch({ type: 'DELETE_MULTIPLE_CONTENTS', payload: ids }, { silent: true })
      .then(() => notifySaveFeedback({ status: 'success', message: noun }))
      .catch(error => {
        setDeletedContents(previous => previous.filter(item => !ids.includes(item.id)));
        setArchivedContents(previous => [
          ...archivedRemoved,
          ...previous.filter(item => !ids.includes(item.id)),
        ]);
        notifySaveFeedback({
          status: 'error',
          message: mensagemDeErro(`mover ${ids.length === 1 ? `${final} ${copy.singular}` : `${final}s ${copy.plural}`} para a lixeira`, error),
          detail: getErrorDetail(error),
        });
      });
  }, [archivedContents, dispatch]);

  // Novo roteiro passa antes pela escolha das redes; cada rede marcada já leva a legenda para a Gestão.
  const createScript = useCallback((plataformas: ContentPlataforma[]) => {
    setScriptComposerOpen(false);
    const content = createScriptWithPublications(plataformas, { title: 'Novo roteiro' });
    void dispatch({ type: 'ADD_CONTENT', payload: content }).catch(() => undefined);
    navigate(
      `${buildContentDetailRoute(content.id)}&focus=script`,
      buildDetailBackState('/criacao?tab=roteiros'),
    );
  }, [dispatch, navigate]);

  // Link de outra tela (?compose=script) abre a escolha e sai da URL: voltar do roteiro não reabre o modal.
  useEffect(() => {
    if (searchParams.get('compose') !== 'script') return;
    setScriptComposerOpen(true);
    mutateSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.delete('compose');
      return next;
    });
  }, [mutateSearchParams, searchParams]);

  const openIdeaComposer = useCallback(() => {
    updateSearchParam('compose', 'idea', '', false);
  }, [updateSearchParam]);

  const closeIdeaComposer = useCallback(() => {
    mutateSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.delete('compose');
      next.delete('itemId');
      return next;
    });
  }, [mutateSearchParams]);

  const saveIdea = useCallback(async (input: CreationIdeaInput) => {
    const {abrirDetalhe, plataformas, ...campos} = input;
    const serie = campos.seriesId
      ? state.series.find(item => item.id === campos.seriesId) ?? {id: campos.seriesId}
      : null;
    const pilarDaObra = !campos.pilarId && campos.bibliotecaItemId
      ? pilarEscolhidoDaBiblioteca(state.pilares)
      : null;
    let content = createIdeaContent({
      ...campos,
      pilarId: pilarDaObra?.pilarId ?? campos.pilarId,
      pilarOrigem: pilarDaObra || campos.pilarId ? 'escolhida' : null,
      plataformas: [],
    });
    if (serie) content = aplicarEscolhasDaSerie(content, serie);
    content = comModoDaEscolha({
      ...content,
      plataformas: plataformas.map(plataforma => ({...plataforma, contentId: content.id})),
    });
    // Só as plataformas: abre a ideia para preencher título e texto lá.
    if (abrirDetalhe) {
      void dispatch({ type: 'ADD_CONTENT', payload: content }).catch(() => undefined);
      navigate(buildContentDetailRoute(content.id), buildDetailBackState('/criacao?tab=ideias'));
      return;
    }
    // Fecha o modal e vai para Ideias antes do await, como o roteiro faz: o
    // `previous` é a URL do render em que o modal abriu, então navegar depois
    // do await trazia o compose=idea de volta e reabria o modal.
    mutateSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.delete('compose');
      next.delete('itemId');
      next.delete('tipo');
      next.delete('page');
      next.set('tab', 'ideias');
      return next;
    });
    await dispatch({ type: 'ADD_CONTENT', payload: content });
  }, [dispatch, mutateSearchParams, navigate, state.pilares, state.series]);

  const isInactiveTab = activeTab === 'Arquivados' || activeTab === 'Lixeira';

  useEffect(() => {
    const userId = user?.id;
    if (!userId) {
      setArchivedContents([]);
      setDeletedContents([]);
      return undefined;
    }

    const cacheKey = `creation:inactive:${userId}`;
    const cached = dataCache.getValue<{ archived: Content[]; deleted: Content[] }>(cacheKey);
    if (cached) {
      setArchivedContents(cached.archived);
      setDeletedContents(cached.deleted);
      if (dataCache.isValueFresh(cacheKey)) return undefined;
    }

    let active = true;
    const loadInactive = () => {
      void Promise.all([
        fetchArchivedContents(userId),
        fetchDeletedContents(userId),
      ])
        .then(([archived, deleted]) => {
          dataCache.setValue(cacheKey, { archived, deleted });
          if (!active) return;
          setArchivedContents(archived);
          setDeletedContents(deleted);
        })
        .catch(error => {
          console.error('[CreationHubPage] inactive contents fetch failed:', error);
          if (!active || cached) return;
          setArchivedContents([]);
          setDeletedContents([]);
        });
    };

    if (isInactiveTab) {
      loadInactive();
      return () => {
        active = false;
      };
    }

    // Nas abas principais, aguarda o navegador ficar ocioso para não disputar o pool inicial.
    const idleId = window.requestIdleCallback?.(loadInactive);
    const timer = idleId === undefined ? window.setTimeout(loadInactive, 400) : undefined;

    return () => {
      active = false;
      if (idleId !== undefined) window.cancelIdleCallback?.(idleId);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [isInactiveTab, user?.id]);

  const handleArchive = useCallback(async (content: Content) => {
    const archived = archiveCreation(content);
    setArchivedContents(previous => [
      archived,
      ...previous.filter(item => item.id !== content.id),
    ]);
    try {
      await updateContent(archived);
      if (user?.id) dataCache.invalidateValue(`creation:inactive:${user.id}`);
    } catch {
      setArchivedContents(previous => previous.filter(item => item.id !== content.id));
    }
  }, [updateContent, user?.id]);

  const handleRestore = useCallback(async (content: Content) => {
    const restored = restoreCreation(content);
    setArchivedContents(previous => previous.filter(item => item.id !== content.id));
    try {
      if (state.contents.some(item => item.id === content.id)) {
        await updateContent(restored);
      } else {
        await dispatch({ type: 'ADD_CONTENT', payload: restored });
      }
      if (user?.id) dataCache.invalidateValue(`creation:inactive:${user.id}`);
    } catch {
      setArchivedContents(previous => [
        content,
        ...previous.filter(item => item.id !== content.id),
      ]);
    }
  }, [dispatch, state.contents, updateContent, user?.id]);

  const handleRestoreDeleted = useCallback(async (content: Content) => {
    if (!user?.id) return;
    const restored = restoreDeletedCreation(content);
    try {
      await restoreContent(content.id, user.id);
      setDeletedContents(previous => previous.filter(item => item.id !== content.id));
      dataCache.invalidateValue(`creation:inactive:${user.id}`);
      await updateContent(restored, { silent: true });
      notifySaveFeedback({ status: 'success', message: 'Roteiro restaurado' });
    } catch (error) {
      notifySaveFeedback({
        status: 'error',
        message: mensagemDeErro('restaurar o roteiro', error),
        detail: getErrorDetail(error),
      });
    }
  }, [updateContent, user?.id]);

  const handlePermanentDelete = useCallback(async () => {
    if (!permanentDeleteTarget || !user?.id) return;
    setIsPermanentDeleting(true);
    try {
      await permanentlyDeleteContent(permanentDeleteTarget.id, user.id);
      setDeletedContents(previous =>
        previous.filter(item => item.id !== permanentDeleteTarget.id)
      );
      dataCache.invalidateValue(`creation:inactive:${user.id}`);
      setPermanentDeleteTarget(null);
      notifySaveFeedback({ status: 'success', message: 'Roteiro excluído definitivamente' });
    } catch (error) {
      notifySaveFeedback({
        status: 'error',
        message: mensagemDeErro('excluir o roteiro', error),
        detail: getErrorDetail(error),
      });
    } finally {
      setIsPermanentDeleting(false);
    }
  }, [permanentDeleteTarget, user?.id]);

  const handleClearTrash = useCallback(async () => {
    if (!user?.id || deletedContents.length === 0) return;
    setIsClearingTrash(true);
    try {
      const deletedCount = await emptyContentTrash(user.id);
      setDeletedContents(removeDeletedCreations);
      dataCache.invalidateValue(`creation:inactive:${user.id}`);
      setTrashClearConfirmOpen(false);
      notifySaveFeedback({
        status: 'success',
        message: deletedCount === 1
          ? '1 roteiro excluído definitivamente'
          : `${deletedCount} roteiros excluídos definitivamente`,
      });
    } catch (error) {
      notifySaveFeedback({
        status: 'error',
        message: mensagemDeErro('limpar a lixeira', error),
        detail: getErrorDetail(error),
      });
    } finally {
      setIsClearingTrash(false);
    }
  }, [deletedContents.length, user?.id]);

  // A lista é leve (sem roteiro, rascunho nem texto da ideia). Entrar ou sair de Ideias mexe nesses
  // textos, então a troca parte do conteúdo completo; nas outras basta a etapa.
  const withBodyForIdeaMove = useCallback(async (
    content: Content,
    tab: CreationKanbanTab,
    next: Content,
  ): Promise<Content> => {
    const touchesIdea = tab === 'Ideias' || isIdeaContent(content);
    if (!touchesIdea || content.script !== undefined || !user?.id) return next;
    const [full] = await fetchContentsByIds(user.id, [content.id]);
    return full ? moveCreationToKanbanTab(full, tab) : next;
  }, [user?.id]);

  const gravarMovimento = useCallback(async (content: Content, tab: CreationKanbanTab) => {
    const atual = contentsRef.current.find(item => item.id === content.id) ?? content;
    const next = moveCreationToKanbanTab(atual, tab);
    if (atual.status === next.status && (atual.postedAt ?? null) === (next.postedAt ?? null)) return;
    const epoca = (epocaDoMovimento.current.get(atual.id) ?? 0) + 1;
    epocaDoMovimento.current.set(atual.id, epoca);
    setPersistingIds(current => new Set(current).add(atual.id));
    try {
      await updateContent(await withBodyForIdeaMove(atual, tab, next));
    } catch (error) {
      if (epocaDoMovimento.current.get(atual.id) === epoca) {
        try {
          await updateContent(atual, { silent: true });
        } catch {
          // O refresh do contexto restaura o que o banco confirmou.
        }
      }
      notifySaveFeedback({
        status: 'error',
        message: mensagemDeErro('mudar a etapa', error),
        detail: getErrorDetail(error),
      });
    } finally {
      setPersistingIds(current => {
        const nextSet = new Set(current);
        nextSet.delete(atual.id);
        return nextSet;
      });
    }
  }, [updateContent, withBodyForIdeaMove]);

  const enfileirarMovimento = useCallback((content: Content, tab: CreationKanbanTab) => {
    const pedido = filaDeMovimento.current.then(
      () => gravarMovimento(content, tab),
      () => gravarMovimento(content, tab),
    );
    filaDeMovimento.current = pedido.then(() => undefined, () => undefined);
  }, [gravarMovimento]);

  const handleMoveToTab = useCallback(async (content: Content, tab: CreationKanbanTab) => {
    if (tab === 'Revisados' && !reviewStageEnabled) return;
    // Publicado não grava no arraste: abre o detalhe no formulário de publicação.
    if (tab === 'Publicados') {
      navigate(buildContentDetailRoute(content.id, 'publicacao'), {
        state: {
          ...buildDetailBackState(`${location.pathname}${location.search}`).state,
          openMarkPosted: true,
        },
      });
      return;
    }

    const next = moveCreationToKanbanTab(content, tab);
    if (content.status === next.status && (content.postedAt ?? null) === (next.postedAt ?? null)) return;

    const saindoDePublicado = Boolean(content.postedAt)
      || content.status === 'Publicado'
      || content.status === 'Postado';
    if (saindoDePublicado) {
      setUnpublishTarget({content, tab});
      return;
    }

    enfileirarMovimento(content, tab);
  }, [enfileirarMovimento, location, navigate, reviewStageEnabled]);

  const confirmUnpublishMove = useCallback(async () => {
    const alvo = unpublishTarget;
    if (!alvo) return;
    setUnpublishTarget(null);
    enfileirarMovimento(alvo.content, alvo.tab);
  }, [enfileirarMovimento, unpublishTarget]);

  const itemActions: CreationItemActionHandlers = useMemo(() => ({
    reviewStageEnabled,
    onPromote: content => {
      void updateContent(promoteContentToScript(content));
    },
    onArchive: content => {
      void handleArchive(content);
    },
    onRestore: content => {
      void (content.deletedAt ? handleRestoreDeleted(content) : handleRestore(content));
    },
    onDelete: content => setDeleteTarget(content),
    onPermanentDelete: content => {
      setPermanentDeleteTarget(content);
    },
    onMoveToTab: (content, tab) => {
      void handleMoveToTab(content, tab);
    },
  }), [handleArchive, handleMoveToTab, handleRestore, handleRestoreDeleted, reviewStageEnabled, updateContent]);

  const resolveItem = useCallback((content: Content) => ({
    content,
    pillar: state.pilares.find(pilar => pilar.id === content.pilarId) ?? null,
    series: state.series.find(item => item.id === content.seriesId) ?? null,
    etiquetas: etiquetasVisiveis(content, state.temas),
    selectable: exportableIds.has(content.id),
    selected: selectedExportIds.has(content.id),
  }), [exportableIds, selectedExportIds, state.pilares, state.series, state.temas]);

  const listItems = useMemo(
    () => visibleContents.map(resolveItem),
    [resolveItem, visibleContents],
  );

  // No kanban, as colunas já são as etapas: as abas de etapa saem da fileira.
  const tabOptions = (viewMode === 'kanban'
    ? ETAPA_TABS.filter(tab => !isCreationKanbanTab(tab))
    : ETAPA_TABS
  ).filter(tab => tab !== 'Revisados' || reviewStageEnabled).map(tab => ({
    id: tab,
    label: tab,
    count: tabCounts[tab],
    muted: tabCounts[tab] === 0,
  }));
  // No kanban sobra só "Todos": sem escolha, a fileira de abas some.
  const showStageTabs = tabOptions.length > 1;
  const isStorageTab = isCreationStorageTab(activeTab);
  const openStorage = useCallback((tab: CreationStorageTab) => {
    updateSearchParam('tab', TAB_QUERY[tab], 'roteiros');
  }, [updateSearchParam]);
  const leaveStorage = useCallback(() => {
    updateSearchParam('tab', '', 'roteiros');
  }, [updateSearchParam]);
  const storageCounts = { Arquivados: tabCounts.Arquivados, Lixeira: tabCounts.Lixeira };
  const storageSubtitle = isStorageTab
    ? `${tabCounts[activeTab]} ${tabCounts[activeTab] === 1 ? 'item' : 'itens'}. Ficam fora das etapas, da grade e das metas. ${
      activeTab === 'Lixeira' ? 'Restaure ou exclua de vez.' : 'Restaure quando quiser trazer de volta.'
    }`
    : '';

  useEffect(() => {
    if (viewMode === 'kanban' && isCreationKanbanTab(activeTab)) {
      updateSearchParam('tab', TAB_QUERY.Todos, '');
    }
  }, [activeTab, updateSearchParam, viewMode]);

  const creationActions = (
    <>
      <AppButton
        variant="secondary"
        size="sm"
        leftIcon={<Lightbulb className="h-4 w-4" />}
        onClick={openIdeaComposer}
      >
        Nova ideia
      </AppButton>
      <AppButton
        variant="primary"
        size="sm"
        leftIcon={<FileText className="h-4 w-4" />}
        onClick={() => setScriptComposerOpen(true)}
      >
        Novo roteiro
      </AppButton>
    </>
  );

  const trashActions = (
    <AppButton
      variant="secondary"
      size="sm"
      fullWidth={isMobile}
      leftIcon={<Trash2 className="h-4 w-4" />}
      className="border-[color-mix(in_srgb,var(--danger),transparent_55%)] text-[var(--danger)] hover:border-[var(--danger)] hover:bg-[color-mix(in_srgb,var(--danger),transparent_90%)]"
      disabled={deletedContents.length === 0 || isClearingTrash}
      onClick={() => setTrashClearConfirmOpen(true)}
    >
      {isClearingTrash ? 'Limpando…' : 'Limpar toda a lixeira'}
    </AppButton>
  );

  const desktopTabs = isStorageTab || !showStageTabs ? null : (
    <SegmentTabs
      ariaLabel="Etapas de criação"
      className="creation-hub-tabs w-fit"
      options={tabOptions}
      value={activeTab}
      onChange={tab => updateSearchParam('tab', TAB_QUERY[tab], 'roteiros')}
    />
  );

  const mobileTabs = isStorageTab || !showStageTabs ? null : (
    <MobileSegmentTabs
      rounded="tight"
      tabs={tabOptions.map(tab => ({
        value: tab.id,
        label: tab.label,
        count: tab.count,
      }))}
      value={activeTab}
      onChange={tab => updateSearchParam('tab', TAB_QUERY[tab], 'roteiros')}
    />
  );

  // URL antiga: ?tema=id e ?tags=nome viram ?temas=. Tags só se resolvem com os temas carregados.
  useEffect(() => {
    if (searchParams.has(LEGACY_TAGS_PARAM) && state.temas.length === 0) return;
    const next = migrateLegacyTemaParams(searchParams, state.temas);
    if (next) {
      paramsRef.current = next;
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, state.temas]);

  const temaOptions = useMemo(
    () => dedupeTemasPorNome([...state.temas]
      .sort((left, right) => left.nome.localeCompare(right.nome, 'pt-BR')))
      .map(tema => ({ value: tema.id, label: tema.nome })),
    [state.temas],
  );
  const setTemaFilter = useCallback((ids: string[]) => {
    mutateSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.delete('tema');
      next.delete(LEGACY_TAGS_PARAM);
      const value = serializeTemaFilterParam(ids);
      if (value) next.set(TEMA_FILTER_PARAM, value);
      else next.delete(TEMA_FILTER_PARAM);
      next.delete('page');
      return next;
    });
  }, [mutateSearchParams]);
  const temaFilterField = (
    <TagSelect
      id="criacao-filtro-temas"
      label="Temas"
      values={temaFilter}
      options={temaOptions}
      searchable
      disabled={temaOptions.length === 0 && temaFilter.length === 0}
      placeholder={temaOptions.length === 0 ? 'Nenhum tema ainda' : 'Todos os temas'}
      onChange={setTemaFilter}
    />
  );

  const plataformasDoFormato = PLATAFORMAS_POR_FORMATO[formato];
  const plataformaSelecionada = plataformasDoFormato.find(option => option.value === plataforma);
  const formatoFilter = (
    <FilterChips
      ariaLabel="Filtrar por formato"
      options={isMobile && plataformaSelecionada
        ? CREATION_FORMAT_OPTIONS.map(option => option.id === formato
          ? { ...option, label: `${option.label} · ${plataformaSelecionada.label}` }
          : option)
        : CREATION_FORMAT_OPTIONS}
      value={formato}
      onChange={setFormatoFilter}
      layout={isMobile ? 'scroll' : 'wrap'}
      className={isMobile ? 'mobile-h-scroll scrollbar-none min-w-0 flex-1' : 'creation-hub-format-filter'}
    />
  );

  const filterDefinitions = useMemo(() => [
    ...(plataformasDoFormato.length ? [{
      id: CREATION_FORMAT_PLATFORM_PARAM,
      label: 'Plataforma',
      value: plataforma,
      onChange: (value: string) => updateSearchParam(CREATION_FORMAT_PLATFORM_PARAM, value),
      options: [{ label: 'Todas as plataformas', value: '' }, ...plataformasDoFormato],
    }] : []),
    {
      id: 'pilar',
      label: 'Pilar',
      value: pilarId,
      onChange: (value: string) => updateSearchParam('pilar', value),
      options: [
        { label: 'Todos os pilares', value: '' },
        ...state.pilares.map(pilar => ({ label: pilar.nome, value: pilar.id })),
      ],
    },
    {
      id: 'serie',
      label: 'Série',
      value: seriesId,
      onChange: (value: string) => updateSearchParam('serie', value),
      options: [
        { label: 'Todas as séries', value: '' },
        ...seriesParaFiltro(state.series, seriesId).map(series => ({ label: series.name, value: series.id })),
      ],
    },
    {
      id: 'origem',
      label: 'Origem',
      value: originId,
      onChange: (value: string) => updateSearchParam('origem', value),
      options: [
        { label: 'Todas as origens', value: '' },
        ...state.bibliotecaItems.map(item => ({
          label: item.titulo,
          value: item.id,
        })),
      ],
    },
    {
      id: 'funcao',
      label: 'Objetivo',
      value: funcaoId,
      onChange: (value: string) => updateSearchParam('funcao', value),
      options: [
        { label: 'Todos os objetivos', value: '' },
        ...FUNCOES.map(funcao => ({ label: FUNCAO_LABELS[funcao], value: funcao })),
      ],
    },
    {
      id: 'data',
      label: 'Data',
      value: valorFiltroData,
      onChange: (value: string) => mutateSearchParams(previous => aplicarFiltroData(previous, value)),
      options: opcoesDoFiltroData(new Date(), filtroData),
    },
  ], [
    filtroData,
    funcaoId,
    mutateSearchParams,
    valorFiltroData,
    originId,
    pilarId,
    plataforma,
    plataformasDoFormato,
    seriesId,
    state.bibliotecaItems,
    state.temas,
    state.pilares,
    state.series,
    updateSearchParam,
  ]);

  const clearMobileFilters = useCallback(() => {
    mutateSearchParams(previous => {
      const next = new URLSearchParams(previous);
      CREATION_FILTER_QUERY_KEYS.forEach(key => next.delete(key));
      return next;
    });
    setMobileFiltersOpen(false);
  }, [mutateSearchParams]);

  const selectionMenu = activeTab === 'Lixeira' ? null : (
    <CreationOverflowMenu
      exportLabel={`Baixar ${exportCopy.plural} em Word`}
      exportEnabled={exportableContents.length > 0}
      exportMode={exportMode}
      onToggleExport={toggleExportMode}
      cancelLabel="Cancelar seleção"
      navigationItems={!isMobile && !isStorageTab ? (['Arquivados', 'Lixeira'] as const).map(tab => ({
        id: TAB_QUERY[tab],
        label: `${tab} (${storageCounts[tab]})`,
        onClick: () => openStorage(tab),
      })) : undefined}
      extraItems={[
        { id: 'bulk-status', label: 'Mudar etapa em massa', onClick: beginSelection },
        { id: 'bulk-series', label: 'Mudar série em massa', onClick: beginSelection },
        { id: 'bulk-pillar', label: 'Mudar pilar em massa', onClick: beginSelection },
        { id: 'bulk-delete', label: 'Mover para a lixeira', tone: 'danger', onClick: beginSelection },
      ]}
    />
  );

  const activeTemaChips = useMemo(
    () => temaFilter.map(temaId => {
      const label = state.temas.find(tema => tema.id === temaId)?.nome ?? temaId;
      return {
        id: `tema-${temaId}`,
        label: `Tema: ${label}`,
        onRemove: () => setTemaFilter(temaFilter.filter(id => id !== temaId)),
      };
    }),
    [setTemaFilter, state.temas, temaFilter],
  );

  const filters = (
    <FilterBar
      className="min-w-0 flex-1"
      panelMode="dropdown"
      fluidSearch
      searchValue={search}
      onSearchChange={value => updateSearchParam('q', value)}
      searchPlaceholder="Buscar por título, nota ou tema…"
      leading={formatoFilter}
      filters={filterDefinitions}
      panelExtra={temaFilterField}
      extraActiveCount={Number(temaFilter.length > 0) + Number(temFiltroRede)}
      extraActiveChips={temFiltroRede ? [...activeTemaChips, {
        id: REDE_FILTER_PARAM,
        label: redesFilter.map(rede => ROTULO_REDE_DO_FILTRO[rede]).join(' · '),
        onRemove: () => setFormatoFilter('todos'),
      }] : activeTemaChips}
      onClearExtra={() => {
        if (temaFilter.length > 0) setTemaFilter([]);
        if (temFiltroFormato || temFiltroRede) setFormatoFilter('todos');
      }}
    />
  );

  const toolbarView = (
    <CreationDisplayMenu
      viewMode={viewMode}
      onViewModeChange={setViewMode}
      sort={sort}
      onSortChange={value => updateSearchParam('sort', value, 'recent')}
    />
  );

  const pendenciaChipsConfig: Array<{ key: FiltroPendencia; label: string }> = [
    { key: 'sem-funcao', label: 'Sem função' },
    { key: 'sem-pilar', label: 'Sem pilar' },
    { key: 'sem-formato', label: 'Sem formato' },
    { key: 'sem-energia', label: 'Sem energia' },
    { key: 'sem-plataforma', label: 'Sem plataforma' },
    { key: 'parados', label: 'Parados' },
    { key: 'data-vencida', label: 'Data vencida' },
  ];

  const hasDiagnostics = pendenciaChipsConfig.some(({ key }) => pendenciaCounts[key] > 0 || pendenciaFilter === key);
  const diagnosticChips = hasDiagnostics && !isStorageTab && activeTab !== 'Ideias' ? (
    <div
      role="group"
      aria-label="Filtros rápidos de diagnóstico"
      className={cn(
        'flex items-center gap-1.5',
        isMobile ? 'mobile-h-scroll scrollbar-none' : 'flex-wrap',
      )}
    >
      {pendenciaChipsConfig.map(({ key, label }) => {
        const count = pendenciaCounts[key];
        const active = pendenciaFilter === key;
        if (count === 0 && !active) return null;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={active}
            onClick={() => setPendenciaFilter(current => (current === key ? null : key))}
            className={cn(
              'inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-pill)] border px-2.5 py-1 t-meta transition-colors focus-visible:outline-none focus-visible:shadow-[var(--focus-ring)]',
              active
                ? 'border-[var(--brand-accent-strong)] bg-[var(--brand-accent-soft)] text-[var(--brand-accent-text)]'
                : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]',
            )}
          >
            <span>{label}</span>
            <span className="tabular-nums opacity-75">{count}</span>
          </button>
        );
      })}
    </div>
  ) : null;

  const mobileFilters = (
    <div className="stack-sm">
      <MobileSearchBar
        value={search}
        onChange={value => updateSearchParam('q', value)}
        placeholder="Buscar por título, nota ou tema"
        onFilterClick={() => setMobileFiltersOpen(true)}
        activeFilterCount={filterDefinitions.filter(filter => filter.value).length + Number(temaFilter.length > 0) + Number(temFiltroRede) + Number(pendenciaFilter !== null)}
        rounded="tight"
        trailing={selectionMenu ?? undefined}
      />
      <div className="flex items-center justify-between gap-2">
        {formatoFilter}
        {isStorageTab ? null : <CreationStorageLinks compact counts={storageCounts} onOpen={openStorage} />}
      </div>
      {diagnosticChips}
    </div>
  );

  const mobileFilterSheet = (
    <MobileFilterSheet
      open={mobileFiltersOpen}
      title="Filtrar criações"
      onClose={() => setMobileFiltersOpen(false)}
      onClear={clearMobileFilters}
      resultCount={pageData.totalItems}
    >
      {filterDefinitions.map(filter => (
        <MobileFilterSelect
          key={filter.id}
          label={filter.label}
          value={filter.value}
          onChange={filter.onChange}
          options={filter.options}
        />
      ))}

      <div className="block">{temaFilterField}</div>

      <label className="block stack-sm">
        <Text variant="label" as="span">Ordenar</Text>
        <SelectField
          ariaLabel="Ordenar"
          value={sort}
          onChange={value => updateSearchParam('sort', value, 'recent')}
          options={CREATION_SORT_OPTIONS.map(option => ({value: option.value, label: option.label}))}
          block
        />
      </label>

      <label className="block stack-sm">
        <Text variant="label" as="span">Visualização</Text>
        <SelectField
          ariaLabel="Visualização"
          value={viewMode}
          onChange={value => setViewMode(value as CreationViewMode)}
          options={CREATION_VIEW_MODE_VALUES
            .filter(value => value !== 'kanban')
            .map(value => ({value, label: CREATION_VIEW_MODE_LABELS[value]}))}
          block
        />
      </label>
    </MobileFilterSheet>
  );

  const exportSelectionToolbar = exportMode ? (
    <CreationSelectionBar
      selectedCount={selectedExportIds.size}
      availableCount={exportableContents.length}
      hiddenSelectedCount={hiddenSelectedCount}
      selectedNoun={selectedCopy}
      availableNoun={exportCopy}
      isExporting={isExporting}
      onToggleAll={toggleSelectAllExportable}
      onChangeStatus={openBulkStatus}
      onChangeSeries={() => openBulkAssign('seriesId')}
      onChangePillar={() => openBulkAssign('pilarId')}
      onChangeFuncao={() => setBatchDryRunKind('funcao')}
      onChangeTemas={() => setBatchDryRunKind('temas')}
      onChangeFormato={() => setBatchDryRunKind('formatoVisual')}
      onExport={() => void handleExportCreations()}
      onDelete={() => setBulkDeleteOpen(true)}
      onCancel={toggleExportMode}
    />
  ) : null;

  const canExpandSearch = !isStorageTab && activeTab !== 'Todos' && Boolean(search.trim() || temaFilter.length);
  const hasFilters = Boolean(search || pilarId || seriesId || temFiltroFormato || temFiltroRede || temaFilter.length > 0 || originId || funcaoId || filtroData || pendenciaFilter);

  return (
    <>
      <PageLayout
        contentWidth="wide"
        contentStack="dense"
        header={isStorageTab ? (
          <DesktopPageHeader
            section={PAGE_SECTION.producao}
            backLabel="Criação"
            onBack={leaveStorage}
            title={activeTab}
            subtitle={storageSubtitle}
            actions={activeTab === 'Lixeira' ? trashActions : selectionMenu}
          />
        ) : (
          <DesktopPageHeader
            section={PAGE_SECTION.producao}
            title="Criação"
            rowAlign="center"
            actions={(
              <>
                <CreateMenuButton
                  onCreateIdea={openIdeaComposer}
                  onCreateScript={() => setScriptComposerOpen(true)}
                />
                {selectionMenu}
              </>
            )}
          />
        )}
        navigation={desktopTabs}
        toolbar={(
          <div className="stack-sm">
            <PageToolbar className="creation-hub-toolbar" filters={filters} view={toolbarView} />
            {diagnosticChips}
          </div>
        )}
        mobileHeader={isStorageTab ? (
          <div className="stack-sm">
            <Text variant="sectionTitle" as="h2">{activeTab}</Text>
            <Text variant="secondary">{storageSubtitle}</Text>
            {activeTab === 'Lixeira' ? trashActions : null}
          </div>
        ) : mobileTabs}
        mobileToolbar={mobileFilters}
        footer={exportMode || viewMode !== 'kanban' ? (
          <div className="creation-hub-footer stack-sm">
            {exportSelectionToolbar}
            {viewMode !== 'kanban' ? (
              <PaginationBar
                currentPage={pageData.page}
                totalPages={pageData.totalPages}
                totalItems={pageData.totalItems}
                pageSize={pageData.pageSize}
                variant={isMobile ? 'simple' : 'full'}
                alwaysVisible
                className="rounded-none border-0 bg-transparent p-0"
                onPageChange={page => {
                  updateSearchParam('page', String(page), '1', false);
                  requestAnimationFrame(() => {
                    const results = resultsRef.current;
                    if (!results) return;
                    if (!isMobile) {
                      const controls = document.querySelector('.desktop-header-sticky');
                      results.style.scrollMarginTop = `calc(${controls?.getBoundingClientRect().height ?? 0}px + var(--space-lg))`;
                    }
                    results.scrollIntoView({ block: 'start' });
                  });
                }}
              />
            ) : null}
          </div>
        ) : undefined}
      >
        <QueryViewState
          status={resolveQueryViewStatus({
            loading: !state.isLoaded,
            enabled: true,
            fetchAttempted: state.isLoaded,
            itemCount: visibleContents.length,
          })}
          skeletonCount={8}
          skeletonVariant="content"
          emptyTitle={canExpandSearch ? `Nenhum resultado em ${activeTab}` : hasFilters ? 'Nenhum resultado' : `Nenhum item em ${activeTab}`}
          emptyDescription={
            canExpandSearch ? 'Procure nas outras etapas mantendo a busca e os filtros.' : hasFilters
              ? 'Ajuste a busca ou limpe os filtros para encontrar outros itens.'
              : activeTab === 'Lixeira'
                ? 'Roteiros movidos para a lixeira ficam aqui até você restaurar ou excluir.'
                : activeTab === 'Arquivados'
                  ? 'Itens arquivados ficam aqui até você restaurar.'
                  : isMobile
                  ? 'Use o botão + da barra inferior para criar uma ideia ou um roteiro.'
                  : 'Crie uma ideia ou um roteiro para começar a preencher esta etapa.'
          }
          emptyAction={
            canExpandSearch ? (
              <ExpandSearchAction
                label="Buscar em todas as etapas"
                onExpand={() => updateSearchParam('tab', TAB_QUERY.Todos, 'roteiros')}
              />
            ) : !isMobile && !hasFilters && !isStorageTab ? (
              <div className="flex flex-wrap justify-center gap-2">{creationActions}</div>
            ) : undefined
          }
        >
          <div ref={resultsRef} className={isMobile ? 'stack-md scroll-mt-24' : 'stack-lg scroll-mt-4'} aria-live="polite">
            {viewMode === 'grid' ? (
              <CreationGridView
                items={listItems}
                platforms={state.platforms}
                selectionMode={exportMode}
                compact={isMobile}
                onOpen={openContent}
                onToggleSelect={content => toggleExportSelection(content.id)}
                actions={itemActions}
              />
            ) : null}

            {viewMode === 'list' ? (
              <CreationListView
                items={listItems}
                selectionMode={exportMode}
                sort={sort}
                onSortChange={value => updateSearchParam('sort', value, 'recent')}
                onOpen={openContent}
                onToggleSelect={content => toggleExportSelection(content.id)}
                actions={itemActions}
              />
            ) : null}

            {viewMode === 'kanban' ? (
              <CreationKanbanView
                contents={kanbanContents}
                platforms={state.platforms}
                activeTab={activeTab}
                resolveItem={resolveItem}
                selectionMode={exportMode}
                onOpen={openContent}
                onToggleSelect={content => toggleExportSelection(content.id)}
                actions={itemActions}
                onMoveToTab={handleMoveToTab}
                persistingIds={persistingIds}
              />
            ) : null}


          </div>
        </QueryViewState>

      </PageLayout>

      {isMobile ? mobileFilterSheet : null}

      <CreationComposer
        open={composerOpen}
        state={state}
        initialOriginId={searchParams.get('itemId') ?? originId}
        onClose={closeIdeaComposer}
        onSave={saveIdea}
      />

      <ScriptComposer
        open={scriptComposerOpen}
        onClose={() => setScriptComposerOpen(false)}
        onCreate={createScript}
      />

      <Dialog
        open={assignField !== null}
        onClose={() => setAssignField(null)}
        desktopMaxW="max-w-md"
        ariaLabel={assignField === 'seriesId' ? 'Mudar série' : 'Mudar pilar'}
      >
        <div className="stack-md p-4">
          <Text variant="sectionTitle">
            {assignField === 'seriesId' ? 'Mudar série' : 'Mudar pilar'}
          </Text>
          <Text variant="secondary">
            A mudança vale para a seleção atual.
          </Text>
          <TagSelect
            label={assignField === 'seriesId' ? 'Série' : 'Pilar'}
            hideLabel
            maxSelections={1}
            placeholder="Escolha"
            values={assignValue ? [assignValue] : []}
            onChange={values => setAssignValue(values[0] ?? '')}
            options={[
              {value: '__none__', label: assignField === 'seriesId' ? 'Sem série' : 'Sem pilar'},
              ...(assignField === 'seriesId'
                ? seriesParaFiltro(state.series).map(series => ({value: series.id, label: series.name}))
                : [...state.pilares]
                  .sort((left, right) => left.nome.localeCompare(right.nome, 'pt-BR'))
                  .map(pilar => ({value: pilar.id, label: pilar.nome}))),
            ]}
          />
          <div className="flex justify-end gap-2">
            <AppButton
              variant="secondary"
              size="sm"
              onClick={() => setAssignField(null)}
            >
              Cancelar
            </AppButton>
            <AppButton
              variant="primary"
              size="sm"
              disabled={!assignValue}
              onClick={() => void applyBulkAssign()}
            >
              Aplicar
            </AppButton>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={statusDialogOpen}
        onClose={() => setStatusDialogOpen(false)}
        desktopMaxW="max-w-md"
        ariaLabel="Mudar etapa"
      >
        <div className="stack-md p-4">
          <Text variant="sectionTitle">Mudar etapa</Text>
          <Text variant="secondary">
            A mudança vale para a seleção atual. Publicado fica de fora: a publicação é registrada em cada conteúdo.
          </Text>
          <TagSelect
            label="Etapa"
            hideLabel
            maxSelections={1}
            placeholder="Escolha"
            values={statusValue ? [statusValue] : []}
            onChange={values => setStatusValue(values[0] ?? '')}
            options={BULK_STATUS_OPTIONS.filter(option => option.value !== CONTENT_STATUS.REVISADO || reviewStageEnabled)}
          />
          {statusValue === CONTENT_STATUS.IDEIA ? (
            <Text variant="secondary">
              O texto do roteiro e o rascunho entram no texto da ideia, cada um com seu marcador.
            </Text>
          ) : null}
          {selectedPublishedCount > 0 ? (
            <Text variant="secondary">
              {selectedPublishedCount === 1
                ? 'Um item já publicado sai de Publicados e perde a data de publicação.'
                : `${selectedPublishedCount} itens já publicados saem de Publicados e perdem a data de publicação.`}
            </Text>
          ) : null}
          <div className="flex justify-end gap-2">
            <AppButton
              variant="secondary"
              size="sm"
              onClick={() => setStatusDialogOpen(false)}
            >
              Cancelar
            </AppButton>
            <AppButton
              variant="primary"
              size="sm"
              disabled={!statusValue}
              onClick={() => void applyBulkStatus()}
            >
              Aplicar
            </AppButton>
          </div>
        </div>
      </Dialog>

      <CreationBatchDryRunDialog
        kind={batchDryRunKind}
        selectedContents={selectedContents}
        series={state.series}
        temas={state.temas}
        onClose={() => setBatchDryRunKind(null)}
        onApply={applyBatchDryRun}
      />

      <ConfirmModal
        open={unpublishTarget !== null}
        message="Desfazer publicação? A data de publicação registrada neste conteúdo será apagada."
        confirmLabel="Desfazer publicação"
        cancelLabel="Manter publicada"
        onConfirm={() => void confirmUnpublishMove()}
        onCancel={() => setUnpublishTarget(null)}
      />

      <ConfirmModal
        open={deleteTarget !== null}
        message={deleteTarget ? CONFIRM.excluirCriacoes(1, getCreationExportCopy([deleteTarget])).message : ''}
        confirmLabel="Mover para a lixeira"
        cancelLabel="Cancelar"
        onConfirm={() => { if (deleteTarget) moveToTrash([deleteTarget], false); }}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        open={bulkDeleteOpen}
        message={CONFIRM.excluirCriacoes(Math.max(selectedExportIds.size, 1), selectedCopy).message}
        confirmLabel={CONFIRM.excluirCriacoes(Math.max(selectedExportIds.size, 1), selectedCopy).confirmLabel}
        cancelLabel="Manter seleção"
        confirmDisabled={selectedExportIds.size === 0}
        onConfirm={() => moveToTrash(selectedContents, true)}
        onCancel={() => setBulkDeleteOpen(false)}
      />

      <ConfirmModal
        open={Boolean(permanentDeleteTarget)}
        message={`Excluir definitivamente este roteiro — ${permanentDeleteTarget?.title || 'Roteiro sem título'}? Esta ação não pode ser desfeita.`}
        confirmLabel={isPermanentDeleting ? 'Excluindo…' : 'Excluir definitivamente'}
        cancelLabel="Manter na lixeira"
        confirmDisabled={isPermanentDeleting}
        cancelDisabled={isPermanentDeleting}
        onConfirm={() => void handlePermanentDelete()}
        onCancel={() => {
          if (!isPermanentDeleting) setPermanentDeleteTarget(null);
        }}
      />

      <ConfirmModal
        open={trashClearConfirmOpen}
        message={deletedContents.length === 1
          ? 'Excluir definitivamente o roteiro da lixeira? Esta ação não pode ser desfeita.'
          : `Excluir definitivamente os ${deletedContents.length} roteiros da lixeira? Esta ação não pode ser desfeita.`}
        confirmLabel={isClearingTrash ? 'Limpando…' : 'Limpar toda a lixeira'}
        cancelLabel="Manter os roteiros"
        confirmDisabled={isClearingTrash}
        cancelDisabled={isClearingTrash}
        onConfirm={() => void handleClearTrash()}
        onCancel={() => {
          if (!isClearingTrash) setTrashClearConfirmOpen(false);
        }}
      />
    </>
  );
}
