import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ArrowLeft, FileText, Link2} from 'lucide-react';
import {getSaveFeedbackState, subscribeSaveFeedback, type SaveFeedbackState} from '../../../../lib/saveFeedback';
import {useLocation, useNavigate, useSearchParams} from 'react-router-dom';
import {useNavigationBlocker} from '../../../../lib/navigation/NavigationBlockerContext';
import {useUnsavedChangesRegistration} from '../../../../hooks/useUnsavedChangesRegistration';
import {resolveContentDetailBack} from '../../../../lib/navigation/detailBack';
import {returnTo} from '../../../../lib/navigation/goBack';
import {SendToRecordingSheet} from '../../../../mobile/components/SendToRecordingSheet';
import {ConfirmModal} from '../../../../components/feedback/modals/ConfirmModal';
import {AppButton} from '../../../../components/ui/AppButton';
import {Badge} from '../../../../components/ui/Badge';
import {Text} from '../../../../components/ui/Text';
import {useAppContext} from '../../../../context/AppContext';
import {useAuth} from '../../../../context/AuthContext';
import {isCarouselStorageAvailable, isYoutubeStorageAvailable, type Content, type WritingMode} from '../../../../lib/database';
import {cn} from '../../../../lib/utils';
import {PageLayout} from '../../../../layouts/page/PageLayout';
import {ContentDetailMobileScreen} from '../../../../mobile/screens/contents/ContentDetailMobileScreen';
import {
  CONTENT_STATUS,
  getContentBlockSummary,
  ContentStage,
  getContentStage,
  ehPecaDeTexto,
  getInitialTabForContext,
  getPostingAlerts,
  getPrimaryAction,
  getVisibleTabsForContent,
  edicaoPatch,
  getStatusDetail,
  isTabLocked,
  isWritingStatus,
  normalizeContentStatus,
  planStatusChange,
  recordedPatch,
  statusWithReviewStage,
  seloDoBloco,
  type ContentDetailTab,
  type ContentPrimaryActionId,
} from '../../lib/contentPipeline';
import {isReviewStageEnabled} from '../../../settings/lib/reviewStage';
import {designProntoPatch, statusNaTela} from '../../lib/esteiraDisplay';
import {getCurrentPostProductionStep, getDefaultPostProductionTab, isPostProductionMode} from '../../lib/postProductionFlow';
import {caminhoDaSerie} from '../../../editorial/lib/serieArvore';
import {ContentDetailHeader} from './ContentDetailHeader';
import {ContentPipelineStepper} from './ContentPipelineStepper';
import {DraftSplitDivider} from './DraftSplitDivider';
import {PostProductionProgressCard} from './PostProductionProgressCard';
import {PostProductionQueueBar} from './PostProductionQueueBar';
import {PostProductionScriptPane} from './PostProductionScriptPane';
import {PostProductionWorkspace} from './PostProductionWorkspace';
import {ScriptReferencesPanel} from './YoutubeReferenciasColumn';
import {
  isScriptReferenceNote,
  mergeScriptNotesWithReferences,
  splitScriptCommentsAndReferences,
  type YoutubeReferencia,
} from '../../lib/youtubeReferencias';
import {PublishingSection} from './sections/PublishingSection';
import {MarkPostedSheet} from '../MarkPostedSheet';
import {RecordingSection} from './sections/RecordingSection';
import {ContentOperationalPanel} from './ContentOperationalPanel';
import {DerivarConteudoDialog} from './DerivarConteudoDialog';
import {isContentBodyLoaded} from '../../lib/contentBody';
import {draftDiffers, draftFieldChanged, immediateSaveUpdates} from '../../lib/draftChanges';
import {RoteiroSection, WritingModeSelect, type ScriptDraft} from './sections/RoteiroSection';
import {WritingNotesPane} from './WritingNotesPane';
import {RoteiroTypographyControls} from './RoteiroTypographyControls';
import {useRoteiroTypography} from '../../lib/useRoteiroTypography';
import {useCopyScript} from '../../../captions/lib/useCopyScript';
import {isWritingWorkspaceEnabled} from '../../../settings/lib/writingWorkspace';
import {IdeaDetailSection, IdeaOrganizationPanel} from './sections/IdeaDetailSection';
import {applyStatusChange, promoteContentToScript} from '../../lib/creationContent';
import {derivarConteudo} from '../../lib/derivarConteudo';
import {origemDoRoteiro, resolveSeriesScriptTemplate} from '../../lib/seriesScriptTemplate';
import {livroIdsEfetivos} from '../../../../lib/livroIds';
import {rotuloDaRef} from '../../../contas/lib/contas';
import {pilarDoConteudo} from '../../../editorial/lib/herancaSerie';
import {buildContentDetailRoute} from '../../lib/contentDetailRoute';
import {
  isCarouselContent,
  normalizeWritingMode,
  podeTrocarModoDeEscrita,
  writingModeChange,
} from '../../lib/carouselSlides';

interface ContentDetailShellProps {
  content: Content;
  mode?: 'desktop' | 'mobile';
  bodyLoading?: boolean;
  bodyError?: string | null;
  onRetryBody?: () => void;
}

type ContentDraft = ScriptDraft & Pick<Content, 'energiaNecessaria'>;

function draftFromContent(content: Content): ContentDraft {
  return {
    title: content.title,
    seriesId: content.seriesId,
    pilarId: content.pilarId,
    bibliotecaItemId: content.bibliotecaItemId,
    livroIds: livroIdsEfetivos(content),
    slotType: content.slotType,
    formatoVisual: content.formatoVisual,
    funcao: content.funcao ?? null,
    funcaoOrigem: content.funcaoOrigem ?? null,
    classificacaoCongeladaEm: content.classificacaoCongeladaEm ?? null,
    contaNaGrade: content.contaNaGrade ?? true,
    contaNaGradeOrigem: content.contaNaGradeOrigem ?? null,
    pilarOrigem: content.pilarOrigem ?? null,
    scriptOrigem: content.scriptOrigem ?? null,
    redeReferenciaCongeladaId: content.redeReferenciaCongeladaId ?? null,
    energiaNecessaria: content.energiaNecessaria,
    script: content.script,
    scriptNotes: content.scriptNotes || [],
    referencias: content.referencias,
    notes: content.notes,
    writingNotes: content.writingNotes,
    // Ausente = banco sem a coluna ou lista leve; vale como texto e não é gravado.
    writingMode: content.writingMode,
    carouselSlides: content.carouselSlides,
    proposta: content.proposta,
    youtubeTitulo: content.youtubeTitulo,
    youtubeDescricao: content.youtubeDescricao,
    youtubeBlocos: content.youtubeBlocos,
    status: content.status,
    recordedAt: content.recordedAt ?? null,
    edicaoConcluidaEm: content.edicaoConcluidaEm ?? null,
    edicaoDispensada: content.edicaoDispensada ?? false,
    publishDate: content.publishDate,
    publishTime: content.publishTime,
    recordingDate: content.recordingDate,
    recordingTime: content.recordingTime ?? null,
    postedAt: content.postedAt,
    plataformas: content.plataformas || [],
    legendaBase: content.legendaBase ?? null,
    temaIds: content.temaIds ?? [],
    tags: content.tags ?? [],
    temporadaId: content.temporadaId ?? null,
    origemConteudoId: content.origemConteudoId ?? null,
    tipoDerivacao: content.tipoDerivacao ?? null,
    dependeDaOrigem: content.dependeDaOrigem ?? false,
    versaoVigente: content.versaoVigente,
  };
}

function mergeLoadedBody(draft: ContentDraft, live: Content): ContentDraft {
  let next = draft;
  const assignIfMissing = <K extends 'script' | 'notes' | 'referencias' | 'writingNotes' | 'writingMode' | 'carouselSlides' | 'proposta' | 'youtubeTitulo' | 'youtubeDescricao' | 'youtubeBlocos'>(key: K, value: ContentDraft[K]) => {
    if (draft[key] !== undefined || value === undefined) return;
    if (next === draft) next = {...draft};
    next[key] = value;
  };
  assignIfMissing('script', live.script);
  assignIfMissing('notes', live.notes);
  assignIfMissing('referencias', live.referencias);
  assignIfMissing('writingNotes', live.writingNotes);
  assignIfMissing('writingMode', live.writingMode);
  assignIfMissing('carouselSlides', live.carouselSlides);
  assignIfMissing('proposta', live.proposta);
  assignIfMissing('youtubeTitulo', live.youtubeTitulo);
  assignIfMissing('youtubeDescricao', live.youtubeDescricao);
  assignIfMissing('youtubeBlocos', live.youtubeBlocos);
  return next;
}

// Texto salva logo apos a pausa na digitacao; campos discretos (selects, chips,
// datas, plataformas) salvam quase na hora.
const AUTOSAVE_IDLE_MS = 900;
const AUTOSAVE_DISCRETE_MS = 150;

type PersistDraftOptions = {advanceToReady?: boolean; silent?: boolean};

export function ContentDetailShell({
  content,
  mode = 'desktop',
  bodyLoading = false,
  bodyError = null,
  onRetryBody,
}: ContentDetailShellProps) {
  const {state, dispatch, updateContent, ensureDataDomains} = useAppContext();
  const {user} = useAuth();
  const {typography, setTypography} = useRoteiroTypography(user?.id);
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [draft, setDraft] = useState<ContentDraft>(() => draftFromContent(content));
  const [isSaving, setIsSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<SaveFeedbackState>(() => getSaveFeedbackState());
  const [isRecordingSheetOpen, setIsRecordingSheetOpen] = useState(false);
  const [recordingBlocksLoading, setRecordingBlocksLoading] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [derivarOpen, setDerivarOpen] = useState(false);
  const [markPostedOpen, setMarkPostedOpen] = useState(false);
  const [mobileDraftOpen, setMobileDraftOpen] = useState(false);
  const [postProductionPane, setPostProductionPane] = useState<'none' | 'script' | 'references'>('none');
  const [postProductionFullEditor, setPostProductionFullEditor] = useState(false);
  const [skipEditConfirmOpen, setSkipEditConfirmOpen] = useState(false);
  const [scriptSplitPercent, setScriptSplitPercent] = useState(50);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const [unpublishConfirm, setUnpublishConfirm] = useState<{
    status: string;
    effects: string[];
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const draftDirtyRef = useRef(false);
  const appliedSeriesTemplateRef = useRef<string | null>(null);
  const pendingSeriesTemplateRef = useRef<string | null>(null);
  const templatesRef = useRef(state.templates);
  const templatesReadyRef = useRef(false);
  const [templatesReady, setTemplatesReady] = useState(false);
  templatesRef.current = state.templates;
  templatesReadyRef.current = templatesReady || state.templates.length > 0;
  const [draftDirty, setDraftDirty] = useState(false);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveGenRef = useRef(0);
  // Gravação que não chegou ao servidor deixa o estado local à frente do servidor: comparar com ele não basta.
  const saveFailedRef = useRef(false);
  const persistInFlightRef = useRef(false);
  const drainPersistQueueRef = useRef<() => Promise<void>>(async () => undefined);
  const persistQueueRef = useRef<Array<{
    updates?: Partial<Content>;
    options?: PersistDraftOptions;
    resolve: (ok: boolean) => void;
  }>>([]);
  const draftRef = useRef(draft);
  const liveContentRef = useRef(content);
  const persistRef = useRef<(
    updates?: Partial<Content>,
    options?: PersistDraftOptions
  ) => Promise<boolean>>(async () => false);
  const rawTabParam = searchParams.get('tab');
  const activeTab: ContentDetailTab = rawTabParam
    ? getInitialTabForContext(rawTabParam)
    : (!ehPecaDeTexto(content) && isPostProductionMode(content) && getDefaultPostProductionTab(content) === 'publicacao')
      ? 'publicacao'
      : 'roteiro';

  useEffect(() => {
    if (activeTab !== 'roteiro') setMobileDraftOpen(false);
  }, [activeTab]);

  // Read the ref so clearing dirty before navigate is honored immediately
  // (state updates would still look dirty for one render and cancel leave).
  const blocker = useNavigationBlocker(() => draftDirtyRef.current);

  // Nova versão do app espera este rascunho ser gravado (ver src/lib/appUpdate.ts).
  useUnsavedChangesRegistration(draftDirty, async () => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    for (let attempt = 0; attempt < 4 && draftDirtyRef.current; attempt += 1) {
      const ok = await persistRef.current(undefined, {silent: true});
      if (!ok) return;
    }
  });

  useEffect(() => subscribeSaveFeedback(() => setSaveFeedback(getSaveFeedbackState())), []);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve(ensureDataDomains(['templates']))
      .then(() => {
        if (!cancelled) setTemplatesReady(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [ensureDataDomains]);

  useEffect(() => {
    appliedSeriesTemplateRef.current = null;
    pendingSeriesTemplateRef.current = null;
    saveFailedRef.current = false;
    setPostProductionPane('none');
    setPostProductionFullEditor(false);
  }, [content.id]);

  useEffect(() => {
    if (!isRecordingSheetOpen) {
      setRecordingBlocksLoading(false);
      return;
    }

    let cancelled = false;
    setRecordingBlocksLoading(true);
    void ensureDataDomains(['recording']).catch(() => undefined).finally(() => {
      if (!cancelled) setRecordingBlocksLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [ensureDataDomains, isRecordingSheetOpen]);

  useEffect(() => {
    if (!draftDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [draftDirty]);

  useEffect(() => {
    if (mode !== 'mobile' || searchParams.get('focus') !== 'script') return;
    const timer = window.setTimeout(() => {
      setSearchParams(previous => {
        if (!previous.get('focus')) return previous;
        const next = new URLSearchParams(previous);
        next.delete('focus');
        return next;
      }, { replace: true });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [content.id, mode, searchParams, setSearchParams]);

  useEffect(() => {
    const navState = location.state as {openMarkPosted?: boolean} | null;
    if (!navState?.openMarkPosted) return;
    setMarkPostedOpen(true);
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: {...(navState ?? {}), openMarkPosted: undefined},
    });
  }, [content.id, location.pathname, location.search, location.state, navigate]);

  const liveContent = state.contents.find(item => item.id === content.id) || content;
  const blockSummary = getContentBlockSummary(content.id, state.recordingBlocks, state.contents);
  const mergedContent = {...liveContent, ...draft};
  const stage = getContentStage(mergedContent, {block: blockSummary?.block});
  const stageOptions = useMemo(
    () => ({block: blockSummary?.block ?? null}),
    [blockSummary?.block]
  );
  const visibleTabs = getVisibleTabsForContent(mergedContent, stageOptions);

  useEffect(() => {
    const tabAvailable = visibleTabs.includes(activeTab);
    const tabLocked = isTabLocked(activeTab, mergedContent, stageOptions);
    if (tabAvailable && !tabLocked) return;

    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.set('tab', visibleTabs[0] ?? 'roteiro');
      return next;
    }, {replace: true});
  }, [activeTab, mergedContent, setSearchParams, stageOptions, visibleTabs]);

  useEffect(() => {
    if (draftDirtyRef.current) {
      setDraft(previous => mergeLoadedBody(previous, liveContent));
      return;
    }

    setDraft(draftFromContent(liveContent));
  }, [
    liveContent.id,
    liveContent.updatedAt,
    liveContent.title,
    liveContent.script,
    liveContent.status,
    liveContent.recordedAt,
    liveContent.edicaoConcluidaEm,
    liveContent.edicaoDispensada,
    liveContent.seriesId,
    liveContent.temaIds?.join('\0'),
    liveContent.tags?.join('\0'),
    liveContent.pilarId,
    liveContent.bibliotecaItemId,
    liveContent.livroIds?.join('\0'),
    liveContent.slotType,
    liveContent.formatoVisual,
    liveContent.funcao,
    liveContent.funcaoOrigem,
    liveContent.classificacaoCongeladaEm,
    liveContent.contaNaGrade,
    liveContent.energiaNecessaria,
    liveContent.scriptNotes,
    liveContent.referencias,
    liveContent.notes,
    liveContent.writingNotes,
    liveContent.writingMode,
    liveContent.carouselSlides,
    liveContent.proposta,
    liveContent.publishDate,
    liveContent.publishTime,
    liveContent.recordingDate,
    liveContent.recordingTime,
    liveContent.postedAt,
    liveContent.plataformas,
    liveContent.legendaBase,
  ]);

  const handleDraftChange = useCallback((incoming: Partial<ContentDraft>) => {
    setDraft(previous => {
      let updates = incoming;
      if (updates.status && updates.status !== previous.status) {
        const plan = planStatusChange(previous, updates.status);
        if (plan.type === 'publish_form') {
          queueMicrotask(() => setMarkPostedOpen(true));
          const {status: _status, ...rest} = updates;
          updates = rest;
          if (Object.keys(updates).length === 0) return previous;
        } else if (plan.type === 'unpublish_confirm') {
          queueMicrotask(() => setUnpublishConfirm({status: plan.status, effects: plan.effects}));
          const {status: _status, ...rest} = updates;
          updates = rest;
          if (Object.keys(updates).length === 0) return previous;
        }
      }

      const nextUpdates = {...updates};
      if (
        'seriesId' in updates
        && (updates.seriesId ?? null) !== previous.seriesId
        && !('script' in updates)
        && normalizeContentStatus(previous.status) === CONTENT_STATUS.ROTEIRO
      ) {
        const resolution = resolveSeriesScriptTemplate({
          previousSeriesId: previous.seriesId,
          nextSeriesId: updates.seriesId ?? null,
          script: previous.script,
          templates: templatesRef.current,
          appliedTemplateHtml: appliedSeriesTemplateRef.current,
          templatesReady: templatesReadyRef.current,
        });
        appliedSeriesTemplateRef.current = resolution.appliedTemplateHtml;
        pendingSeriesTemplateRef.current = resolution.pendingSeriesId;
        if (resolution.script !== undefined) {
          nextUpdates.script = resolution.script;
        }
        if (resolution.scriptOrigem !== undefined) {
          nextUpdates.scriptOrigem = resolution.scriptOrigem;
        }
      }

      // A origem só é recalculada quando o texto mudou; o mesmo texto vindo do editor não é edição.
      if (
        'script' in updates
        && !('scriptOrigem' in updates)
        && !('scriptOrigem' in nextUpdates)
        && draftFieldChanged('script', previous.script, nextUpdates.script)
      ) {
        nextUpdates.scriptOrigem = origemDoRoteiro(
          nextUpdates.script ?? updates.script,
          appliedSeriesTemplateRef.current,
        );
      }

      const changed = (Object.keys(nextUpdates) as Array<keyof ContentDraft>).some(key =>
        draftFieldChanged(key, previous[key], nextUpdates[key]),
      );

      if (!changed) return previous;

      const next = {...previous, ...nextUpdates};
      // "Não salvo" é diferença do que está gravado: desfazer a alteração volta a "Salvo".
      const dirty = saveFailedRef.current || draftDiffers(next, draftFromContent(liveContentRef.current));
      draftDirtyRef.current = dirty;
      saveGenRef.current += 1;
      setDraftDirty(dirty);

      // Temas gravam na hora: o filtro da lista e a recarga já enxergam a mudança.
      const immediate = immediateSaveUpdates(previous, nextUpdates);
      if (immediate && !(updates.status && updates.status !== previous.status)) {
        queueMicrotask(() => {
          void persistRef.current(immediate, {silent: true});
        });
      }

      if (updates.status && updates.status !== previous.status) {
        queueMicrotask(() => {
          void persistRef.current({status: updates.status});
        });
      }

      return next;
    });
  }, []);

  useEffect(() => {
    const seriesId = pendingSeriesTemplateRef.current;
    if (!seriesId || draft.seriesId !== seriesId) return;
    if (normalizeContentStatus(draft.status) !== CONTENT_STATUS.ROTEIRO) return;
    if (!templatesReady && state.templates.length === 0) return;

    const resolution = resolveSeriesScriptTemplate({
      previousSeriesId: null,
      nextSeriesId: seriesId,
      script: draft.script,
      templates: state.templates,
      appliedTemplateHtml: appliedSeriesTemplateRef.current,
      templatesReady: true,
    });
    if (resolution.pendingSeriesId) return;

    pendingSeriesTemplateRef.current = null;
    appliedSeriesTemplateRef.current = resolution.appliedTemplateHtml;
    if (resolution.script !== undefined || resolution.scriptOrigem !== undefined) {
      handleDraftChange({
        ...(resolution.script !== undefined ? {script: resolution.script} : {}),
        ...(resolution.scriptOrigem !== undefined ? {scriptOrigem: resolution.scriptOrigem} : {}),
      });
    }
  }, [draft.script, draft.seriesId, draft.status, handleDraftChange, state.templates, templatesReady]);

  const pilarEfetivoId = pilarDoConteudo(draft, state.series);
  const pillar = pilarEfetivoId ? state.pilares.find(item => item.id === pilarEfetivoId) || null : null;
  const serie = state.series.find(item => item.id === draft.seriesId) || null;
  const reviewStageEnabled = isReviewStageEnabled(state.preferences);
  const primaryAction = getPrimaryAction(mergedContent, {
    block: blockSummary?.block,
    reviewStageEnabled,
  });
  const postingAlerts = useMemo(
    () =>
      getPostingAlerts({
        publishDate: draft.publishDate,
        status: draft.status,
      }),
    [draft.publishDate, draft.status]
  );

  const persist = useCallback(async (
    updates?: Partial<Content>,
    options?: PersistDraftOptions
  ): Promise<boolean> => {
    return new Promise(resolve => {
      persistQueueRef.current.push({updates, options, resolve});
      void drainPersistQueueRef.current();
    });
  }, []);

  const runPersist = useCallback(async (
    updates?: Partial<Content>,
    options?: PersistDraftOptions
  ): Promise<boolean> => {
    const draftNow = mergeLoadedBody(draftRef.current, liveContentRef.current);
    const liveNow = liveContentRef.current;

    if (!isContentBodyLoaded(liveNow) && !isContentBodyLoaded(draftNow)) {
      return false;
    }

    const sentGen = saveGenRef.current;

    // Sem alteração não há gravação: "Editado" só muda quando algo mudou.
    const nothingToSave = !saveFailedRef.current
      && !options?.advanceToReady
      && Object.keys(updates ?? {}).length === 0
      && !draftDiffers(draftNow, draftFromContent(liveNow));
    if (nothingToSave) {
      draftDirtyRef.current = false;
      setDraftDirty(false);
      return true;
    }

    const silent = Boolean(options?.silent);
    setIsSaving(true);

    try {
      const nextStatus =
        options?.advanceToReady && isWritingStatus(draftNow.status)
          ? CONTENT_STATUS.PRODUCAO
          : updates?.status ?? draftNow.status;

      // A troca parte da etapa gravada; o rascunho já mostra a nova.
      const base: Content = {
        ...liveNow,
        ...draftNow,
        energiaNecessaria: draftNow.energiaNecessaria,
        ...updates,
        tags: updates?.tags ?? draftNow.tags ?? liveNow.tags,
        status: liveNow.status,
      };
      const changed = applyStatusChange(base, nextStatus);

      // Só o que a regra de etapa mudou volta para o rascunho: o texto digitado durante o salvar fica.
      const ruleChanges: Partial<Content> = {status: nextStatus};
      if (changed.tags !== base.tags) ruleChanges.tags = changed.tags;
      if (changed.postedAt !== base.postedAt) ruleChanges.postedAt = changed.postedAt ?? null;
      if (changed.script !== base.script) ruleChanges.script = changed.script;
      if (changed.notes !== base.notes) ruleChanges.notes = changed.notes;

      const payload: Content = {
        ...changed,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      };

      await updateContent(payload, {silent, skipBroadcast: silent});
      saveFailedRef.current = false;

      if (saveGenRef.current === sentGen) {
        draftDirtyRef.current = false;
        setDraftDirty(false);
      }

      setDraft(previous => ({...previous, ...updates, ...ruleChanges}));

      return true;
    } catch {
      saveFailedRef.current = true;
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [updateContent]);

  const drainPersistQueue = useCallback(async () => {
    if (persistInFlightRef.current) return;
    persistInFlightRef.current = true;

    try {
      while (persistQueueRef.current.length > 0) {
        const batch = persistQueueRef.current.splice(0);
        const lastExplicit = [...batch].reverse().find(item => !item.options?.silent);
        const last = lastExplicit ?? batch[batch.length - 1];
        const ok = await runPersist(last.updates, last.options);
        batch.forEach(item => item.resolve(ok));
      }
    } finally {
      persistInFlightRef.current = false;
      if (persistQueueRef.current.length > 0) {
        void drainPersistQueue();
      }
    }
  }, [runPersist]);

  persistRef.current = persist;
  drainPersistQueueRef.current = drainPersistQueue;
  draftRef.current = draft;
  liveContentRef.current = liveContent;

  const textKey = JSON.stringify([draft.title, draft.script, draft.notes, draft.writingNotes, draft.referencias, draft.carouselSlides, draft.proposta, draft.youtubeTitulo, draft.youtubeDescricao, draft.youtubeBlocos]);
  const lastTextKeyRef = useRef(textKey);

  useEffect(() => {
    if (!draftDirtyRef.current) return;
    if (!isContentBodyLoaded(liveContent)) return;

    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
    }

    const textChanged = lastTextKeyRef.current !== textKey;
    lastTextKeyRef.current = textKey;
    autosaveTimerRef.current = setTimeout(() => {
      void persistRef.current(undefined, {silent: true});
    }, textChanged ? AUTOSAVE_IDLE_MS : AUTOSAVE_DISCRETE_MS);

    return () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  // Qualquer campo do rascunho (Escrita ou Gestão) agenda o autosave; listar campo a campo deixava Gestão de fora.
  }, [draft, liveContent, textKey]);

  useEffect(() => {
    const flush = () => {
      if (!draftDirtyRef.current) return;
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      void persistRef.current(undefined, {silent: true});
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      if (!draftDirtyRef.current) return;
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      void persistRef.current();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const saveHint = isSaving || saveFeedback.status === 'saving'
    ? 'Salvando…'
    : saveFeedback.status === 'error'
      ? saveFeedback.detail || saveFeedback.message
      : draftDirty
        ? 'Não salvo'
        : saveFeedback.status === 'success'
          ? 'Salvo agora'
          : 'Salvo';

  const editorSaveState: 'idle' | 'saving' | 'saved' | 'error' =
    isSaving || saveFeedback.status === 'saving'
      ? 'saving'
      : saveFeedback.status === 'error'
        ? 'error'
        : draftDirty
          ? 'idle'
          : 'saved';

  const handleSaveAndLeave = async () => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    setLeaving(true);
    try {
      for (let attempt = 0; attempt < 4 && draftDirtyRef.current; attempt += 1) {
        const ok = await persistRef.current(undefined, {silent: true});
        if (!ok) return;
      }

      if (draftDirtyRef.current) return;
      blocker.proceed?.();
    } finally {
      setLeaving(false);
    }
  };

  const handleDiscardAndLeave = () => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    draftDirtyRef.current = false;
    setDraftDirty(false);
    blocker.proceed?.();
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    try {
      if (draftDirtyRef.current) {
        await persistRef.current(undefined, {silent: true});
      }
      // Clear dirty before leave so the navigation blocker cannot cancel it
      // after DELETE_CONTENT unmounts this shell.
      draftDirtyRef.current = false;
      setDraftDirty(false);
      setDeleteConfirmOpen(false);
      const backTo = resolveContentDetailBack(location.state as {from?: string} | null);
      // A lista perde o episódio na hora. A gravação no banco segue e, se falhar, o aviso e a recarga tratam.
      void dispatch({type: 'DELETE_CONTENT', payload: content.id}).catch(() => undefined);
      navigate(backTo, {replace: true});
    } finally {
      setIsDeleting(false);
    }
  };

  const handleMobileBack = () => {
    returnTo(navigate, resolveContentDetailBack(location.state as {from?: string} | null));
  };

  const setTab = (tab: ContentDetailTab) => {
    if (isTabLocked(tab, mergedContent, stageOptions)) return;

    setSearchParams(previous => {
      const next = new URLSearchParams(previous);
      next.set('tab', tab);
      return next;
    }, {replace: true});
  };

  const handlePrimaryAction = (actionId: ContentPrimaryActionId = primaryAction.id) => runAction(actionId);

  const runAction = async (actionId: ContentPrimaryActionId) => {
    switch (actionId) {
      case 'send_to_edit':
        await persist(edicaoPatch('enviar'));
        return;
      case 'finish_edit':
        await persist(edicaoPatch('concluir'));
        setTab('publicacao');
        return;
      case 'finish_design':
        await persist(designProntoPatch());
        setTab('publicacao');
        return;
      case 'skip_edit':
        await persist(edicaoPatch('dispensar'));
        setTab('publicacao');
        return;
      case 'reopen_edit':
        await persist(edicaoPatch('reabrir'));
        setTab('roteiro');
        return;
      case 'promote_to_script': {
        const promoted = promoteContentToScript(mergedContent);
        await persist({status: promoted.status, script: promoted.script});
        return;
      }
      case 'mark_reviewed':
        await persist({status: CONTENT_STATUS.REVISADO});
        return;
      case 'advance_to_recording':
        await persist({}, {advanceToReady: true});
        return;
      case 'mark_recorded': {
        const patch = recordedPatch(mergedContent);
        await persist(patch);
        setTab(isCarouselContent(mergedContent) ? 'publicacao' : 'gravacao');
        return;
      }
      case 'add_to_block':
        setIsRecordingSheetOpen(true);
        return;
      case 'send_to_posting':
        setTab('publicacao');
        return;
      case 'go_to_execution':
        if (blockSummary?.block) {
          navigate(`/gravacao/${blockSummary.block.id}`);
          return;
        }
        navigate('/gravacao?tab=queue');
        return;
      case 'save_schedule':
        await persist();
        return;
      default:
        setTab(primaryAction.targetTab);
    }
  };

  const stageLabel: Record<string, string> = {
    IDEIA: 'Ideia',
    ROTEIRO: statusWithReviewStage(mergedContent.status, reviewStageEnabled) === CONTENT_STATUS.REVISADO
      ? CONTENT_STATUS.REVISADO
      : CONTENT_STATUS.ROTEIRO,
    PRODUCAO: 'Produção',
    EDICAO: 'Edição',
    POSTADO: 'Publicado',
  };
  const stageDetail = getStatusDetail(mergedContent);
  const currentStageLabel = stageDetail ? `${stageLabel[stage]} · ${stageDetail}` : stageLabel[stage];
  const blocoSelo = seloDoBloco(mergedContent.id, state.recordingBlocks);

  const isIdea = normalizeContentStatus(mergedContent.status) === CONTENT_STATUS.IDEIA;
  const pecaDeTexto = ehPecaDeTexto(mergedContent);
  const postProductionMode = !isIdea && !pecaDeTexto && isPostProductionMode(mergedContent);
  const postProductionDesktop = mode === 'desktop' && postProductionMode && !postProductionFullEditor;
  const currentPostStep = postProductionMode ? getCurrentPostProductionStep(mergedContent) : null;
  const copyScriptState = useCopyScript({
    content: mergedContent,
    hasHydrationError: Boolean(bodyError),
    onRetryHydration: onRetryBody,
  });
  const serieBreadcrumb = useMemo(() => {
    if (!draft.seriesId) return [];
    return caminhoDaSerie(draft.seriesId, state.series).map(node => node.name);
  }, [draft.seriesId, state.series]);
  const authorName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Usuario';
  const {references: postProductionReferences, legacyBlockNotes: postProductionLegacyNotes} = useMemo(
    () => splitScriptCommentsAndReferences(draft.scriptNotes, draft.youtubeBlocos),
    [draft.scriptNotes, draft.youtubeBlocos],
  );
  const postProductionNotasGerais = draft.referencias ?? (postProductionLegacyNotes || '');
  const handlePostProductionUpdateReference = (refId: string, patch: {links: string[]; nota?: string}) => {
    const nextRefs: YoutubeReferencia[] = postProductionReferences.map(item =>
      item.id === refId ? {...item, links: patch.links, nota: patch.nota} : item,
    );
    handleDraftChange({
      scriptNotes: mergeScriptNotesWithReferences(draft.scriptNotes, nextRefs, authorName),
      ...(!draft.referencias && postProductionLegacyNotes ? {referencias: postProductionLegacyNotes} : {}),
    });
  };
  const handlePostProductionRemoveReference = (refId: string) => {
    const nextRefs = postProductionReferences.filter(item => item.id !== refId);
    handleDraftChange({
      scriptNotes: mergeScriptNotesWithReferences(draft.scriptNotes, nextRefs, authorName),
      ...(!draft.referencias && postProductionLegacyNotes ? {referencias: postProductionLegacyNotes} : {}),
    });
  };
  const handlePostProductionNotasChange = (value: string) => {
    handleDraftChange({
      referencias: value,
      ...(postProductionReferences.length > 0 && !(draft.scriptNotes ?? []).some(isScriptReferenceNote)
        ? {scriptNotes: mergeScriptNotesWithReferences(draft.scriptNotes, postProductionReferences, authorName)}
        : {}),
    });
  };
  const writingWorkspace = mode === 'desktop' && isWritingWorkspaceEnabled(state.preferences);
  // Roteiro no computador com Escrita/Gestão (antes da pós-produção): título e ações descem para a área de escrita;
  // na pós-produção, usa o cabeçalho padrão DesktopPageHeader (como Biblioteca e Séries).
  const documentHeader = !postProductionDesktop && activeTab === 'roteiro' && !isIdea && writingWorkspace;
  const writingMode = normalizeWritingMode(draft.writingMode);
  const carouselAvailable = isCarouselStorageAvailable();
  const youtubeAvailable = isYoutubeStorageAvailable();
  const setWritingMode = (modeNext: WritingMode) => {
    if (modeNext === writingMode) return;
    handleDraftChange(writingModeChange(modeNext, draft));
  };
  const writingModesMenu = documentHeader && !pecaDeTexto && podeTrocarModoDeEscrita(writingMode) ? {
    value: writingMode,
    onChange: setWritingMode,
    unavailable: {
      ...(carouselAvailable ? {} : {carrossel: 'Precisa atualizar o banco'}),
      ...(youtubeAvailable ? {} : {youtube: 'Precisa atualizar o banco'}),
    },
  } : undefined;
  const trashConfirmMessage = isIdea
    ? `Mover esta ideia para a lixeira — ${draft.title || 'Ideia sem título'}? Você pode restaurá-la depois.`
    : pecaDeTexto
      ? `Mover este texto para a lixeira — ${draft.title || 'Texto sem título'}? Você pode restaurá-lo depois.`
      : `Mover este roteiro para a lixeira — ${draft.title || 'Roteiro sem título'}? Você pode restaurá-lo depois.`;

  const detailSection =
    activeTab === 'roteiro' ? (
      isIdea ? (
        <IdeaDetailSection
          contentId={mergedContent.id}
          draft={draft}
          series={state.series}
          pilares={state.pilares}
          bibliotecaItems={state.bibliotecaItems}
          onChange={handleDraftChange}
          bodyLoading={bodyLoading}
          bodyError={bodyError}
          onRetryBody={onRetryBody}
          mobile={mode === 'mobile'}
          onPromote={() => void handlePrimaryAction()}
          authorName={user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Usuario'}
          saveState={editorSaveState}
          onSave={() => void persist()}
          hasUnsavedChanges={draftDirty}
        />
      ) : (
        <RoteiroSection
          draft={draft}
          series={state.series}
          pilares={state.pilares}
          pilar={pillar}
          serie={serie}
          authorName={user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Usuario'}
          onChange={handleDraftChange}
          mobileComposer={mode === 'mobile'}
          autoFocusScript={mode === 'mobile' && searchParams.get('focus') === 'script'}
          layout={mode === 'desktop' ? 'workspace' : 'stack'}
          writingWorkspace={writingWorkspace}
          primaryAction={documentHeader ? primaryAction : undefined}
          onPrimaryAction={documentHeader ? actionId => void handlePrimaryAction(actionId) : undefined}
          primaryBusy={isDeleting}
          contentId={mergedContent.id}
          carouselAvailable={carouselAvailable}
          youtubeAvailable={youtubeAvailable}
          onOpenDraft={mode === 'mobile' ? () => setMobileDraftOpen(true) : undefined}
          onAddToBlock={() => setIsRecordingSheetOpen(true)}
          pecaDeTexto={pecaDeTexto}
          title={draft.title}
          onTitleChange={value => handleDraftChange({title: value})}
          saveState={editorSaveState}
          onSave={() => void persist()}
          hasUnsavedChanges={draftDirty}
          bodyLoading={bodyLoading}
          bodyError={bodyError}
          onRetryBody={onRetryBody}
        />
      )
    ) : activeTab === 'publicacao' ? (
      <PublishingSection
        contentId={mergedContent.id}
        draft={draft}
        pilar={pillar}
        serie={serie}
        alerts={postingAlerts}
        onChange={handleDraftChange}
        onMarkPosted={() => setMarkPostedOpen(true)}
      />
    ) : (
      <RecordingSection
        content={mergedContent}
        stage={stage}
        recordingBlocks={state.recordingBlocks}
        allContents={state.contents}
        onPersist={async (updates, options) => {
          await persist(updates, options);
        }}
        onDispatch={dispatch}
        onOpenBlockSheet={() => setIsRecordingSheetOpen(true)}
      />
    );

  const recordingSheet = (
    <SendToRecordingSheet
      // Carrossel não entra em bloco de gravação.
      open={isRecordingSheetOpen && !isCarouselContent(mergedContent)}
      onClose={() => setIsRecordingSheetOpen(false)}
      content={mergedContent}
      recordingBlocks={state.recordingBlocks}
      blocksLoading={recordingBlocksLoading}
      onPersist={async (updates, options) => {
        await persist(updates, options);
      }}
      onDispatch={dispatch}
    />
  );

  const leaveConfirmModal = (
    <ConfirmModal
      open={blocker.state === 'blocked'}
      message="Você tem alterações não salvas."
      confirmLabel={leaving ? 'Salvando…' : 'Salvar e sair'}
      cancelLabel="Continuar editando"
      altLabel="Sair sem salvar"
      confirmDisabled={leaving}
      onConfirm={() => void handleSaveAndLeave()}
      onCancel={() => blocker.reset?.()}
      onAlt={handleDiscardAndLeave}
    />
  );

  const markPostedSheet = (
    <MarkPostedSheet
      open={markPostedOpen}
      content={{
        ...mergedContent,
        ...draft,
        plataformas: draft.plataformas,
      }}
      serie={serie}
      pilar={pillar}
      platforms={state.platforms}
      postingTimeEntries={state.postingTimeEntries}
      redeReferenciaId={state.editorial.redeReferenciaId}
      platformName={platformId => (
        rotuloDaRef(platformId, state.platforms)
      )}
      onClose={() => setMarkPostedOpen(false)}
      onConfirm={marked => {
        setMarkPostedOpen(false);
        void persist({
          status: marked.content.status,
          postedAt: marked.content.postedAt,
          funcao: marked.content.funcao,
          funcaoOrigem: marked.content.funcaoOrigem,
          classificacaoCongeladaEm: marked.content.classificacaoCongeladaEm,
          redeReferenciaCongeladaId: marked.content.redeReferenciaCongeladaId,
          link: marked.content.link,
          plataformas: marked.publicacoes,
        });
      }}
    />
  );

  const derivarDialog = (
    <DerivarConteudoDialog
      open={derivarOpen}
      content={mergedContent}
      onCancel={() => setDerivarOpen(false)}
      onConfirm={(copiar, meta) => {
        setDerivarOpen(false);
        const novo = derivarConteudo(mergedContent, {
          copiar,
          tipoDerivacao: meta?.tipoDerivacao,
          dependeDaOrigem: meta?.dependeDaOrigem,
        });
        void dispatch({ type: 'ADD_CONTENT', payload: { ...novo, userId: user?.id || novo.userId } }).then(() => {
          navigate(buildContentDetailRoute(novo.id));
        });
      }}
    />
  );

  const mobileScriptMenu = !isIdea ? (
    <div className="stack-sm">
      {pecaDeTexto || !podeTrocarModoDeEscrita(writingMode) ? null : (
        <WritingModeSelect
          value={writingMode}
          disabled={bodyLoading || Boolean(bodyError)}
          carouselAvailable={carouselAvailable}
          youtubeAvailable={youtubeAvailable}
          onChange={setWritingMode}
        />
      )}
      <RoteiroTypographyControls
        layout="rows"
        typography={typography}
        onChange={setTypography}
      />
    </div>
  ) : undefined;

  const mobileDraftPane = !isIdea ? (
    <WritingNotesPane
      value={draft.writingNotes ?? ''}
      onChange={text => handleDraftChange({writingNotes: text})}
      onClose={() => setMobileDraftOpen(false)}
      onInsertIntoScript={text => {
        const current = draft.script?.trim() ? draft.script : '';
        const block = text
          .split(/\n{2,}/)
          .map(part => `<p>${part.replace(/\n/g, '<br>')}</p>`)
          .join('');
        handleDraftChange({script: current ? `${current}${block}` : block});
        setMobileDraftOpen(false);
      }}
      documentId={mergedContent.id}
      linkedObraIds={[
        ...(draft.bibliotecaItemId ? [draft.bibliotecaItemId] : []),
        ...(draft.livroIds ?? []),
      ]}
      className="h-[min(70dvh,32rem)] max-h-[70dvh] min-h-0"
    />
  ) : undefined;

  if (mode === 'mobile') {
    return (
      <>
        <ContentDetailMobileScreen
          content={mergedContent}
          activeTab={activeTab}
          visibleTabs={visibleTabs}
          onTabChange={setTab}
          primaryAction={primaryAction}
          onPrimaryAction={actionId => void handlePrimaryAction(actionId)}
          isSaving={isDeleting}
          postingAlerts={postingAlerts}
          stageLabel={currentStageLabel}
          editorialTabContent={
            isIdea
              ? undefined
              : (sheetTab, openDraft) => (
                  <ContentOperationalPanel
                    contentId={mergedContent.id}
                    draft={draft}
                    series={state.series}
                    pilares={state.pilares}
                    onChange={handleDraftChange}
                    density="compact"
                    showTitle={false}
                    hidePublishSchedule={activeTab === 'publicacao'}
                    mobileSummary
                    mobileTab={sheetTab}
                    mobileDraftRow={
                      mobileDraftPane ? (
                        <>
                          <span className="t-secondary text-[var(--text-primary)]">Rascunho</span>
                          <AppButton
                            variant="secondary"
                            size="xs"
                            onClick={openDraft}
                            className="min-h-11 px-3"
                          >
                            Abrir
                          </AppButton>
                        </>
                      ) : undefined
                    }
                    mobileTextFormatting={mobileScriptMenu}
                  />
                )
          }
          operationalPanel={
            isIdea ? (
              <IdeaOrganizationPanel
                draft={draft}
                series={state.series}
                pilares={state.pilares}
                bibliotecaItems={state.bibliotecaItems}
                contentId={mergedContent.id}
                onChange={handleDraftChange}
              />
            ) : (
              <ContentOperationalPanel
                contentId={mergedContent.id}
                draft={draft}
                series={state.series}
                pilares={state.pilares}
                onChange={handleDraftChange}
                density="compact"
                showTitle={false}
                hidePublishSchedule={activeTab === 'publicacao'}
                mobileSummary
              />
            )
          }
          blockName={blocoSelo}
          blockOrder={null}
          section={
            postProductionMode && activeTab === 'publicacao' ? (
              <div className="stack-md">
                <PostProductionQueueBar
                  content={mergedContent}
                  onFinishEdit={() => void runAction('finish_edit')}
                  onSkipEdit={() => setSkipEditConfirmOpen(true)}
                  onReopenEdit={() => void runAction('reopen_edit')}
                  onMarkPosted={() => setMarkPostedOpen(true)}
                  busy={isDeleting}
                />
                <PostProductionWorkspace
                  contentId={mergedContent.id}
                  draft={draft}
                  pilar={pillar}
                  serie={serie}
                  alerts={postingAlerts}
                  onChange={handleDraftChange}
                  onMarkPosted={() => setMarkPostedOpen(true)}
                />
              </div>
            ) : detailSection
          }
          onRetrySave={() => void persist()}
          // Enquanto o texto carrega não há o que dizer sobre salvar; antes aparecia "Salvo" sobre o esqueleto.
          saveHint={bodyLoading ? undefined : saveHint}
          saveState={editorSaveState}
          onBack={() => handleMobileBack()}
          onDelete={() => setDeleteConfirmOpen(true)}
          contentKind={isIdea ? 'idea' : 'script'}
          scriptMenu={mobileScriptMenu}
          draftPane={mobileDraftPane}
          draftOpen={mobileDraftOpen}
          onDraftOpenChange={setMobileDraftOpen}
        />
        {recordingSheet}
        {leaveConfirmModal}
        {markPostedSheet}
        <ConfirmModal
          open={Boolean(unpublishConfirm)}
          message={
            unpublishConfirm
              ? `Desfazer publicação?\n\n${unpublishConfirm.effects.join('\n')}`
              : ''
          }
          confirmLabel="Desfazer publicação"
          cancelLabel="Manter Publicado"
          onConfirm={() => {
            if (!unpublishConfirm) return;
            const next = unpublishConfirm.status;
            setUnpublishConfirm(null);
            void persist({status: next});
          }}
          onCancel={() => setUnpublishConfirm(null)}
        />
        <ConfirmModal
          open={deleteConfirmOpen}
          message={trashConfirmMessage}
          confirmLabel={isDeleting ? 'Movendo…' : 'Mover para a lixeira'}
          cancelLabel={isIdea ? 'Manter ideia' : 'Manter roteiro'}
          confirmDisabled={isDeleting}
          onConfirm={() => void handleDelete()}
          onCancel={() => setDeleteConfirmOpen(false)}
        />
        <ConfirmModal
          open={skipEditConfirmOpen}
          message="Dispensar edição? O conteúdo passará diretamente para a etapa Editado e exibirá as ações de publicação."
          confirmLabel="Dispensar edição"
          cancelLabel="Voltar"
          onConfirm={() => {
            setSkipEditConfirmOpen(false);
            void runAction('skip_edit');
          }}
          onCancel={() => setSkipEditConfirmOpen(false)}
        />
        {derivarDialog}
      </>
    );
  }

  const postProductionHeaderActions = postProductionDesktop ? (
    <>
      {!isCarouselContent(mergedContent) ? (
        <AppButton
          size="sm"
          variant="secondary"
          leftIcon={<Link2 className="h-4 w-4" />}
          aria-pressed={postProductionPane === 'references'}
          onClick={() =>
            setPostProductionPane(previous => (previous === 'references' ? 'none' : 'references'))
          }
          className={cn(
            'rounded-[var(--radius-pill)]',
            (postProductionPane === 'references' || currentPostStep === 'em_edicao')
              && 'border-[var(--brand-accent)]/35 bg-[var(--brand-accent-soft,var(--bg-hover))] text-[var(--brand-accent-strong)]',
          )}
        >
          {postProductionReferences.length > 0
            ? `Referências · ${postProductionReferences.length}`
            : 'Referências'}
        </AppButton>
      ) : null}
      <AppButton
        size="sm"
        variant="secondary"
        leftIcon={<FileText className="h-4 w-4" />}
        aria-pressed={postProductionPane === 'script'}
        onClick={() =>
          setPostProductionPane(previous => (previous === 'script' ? 'none' : 'script'))
        }
        className={cn(
          postProductionPane === 'script'
            && 'border-[var(--border-strong)] bg-[var(--bg-hover)] text-[var(--text-primary)]',
        )}
      >
        {postProductionPane === 'script' ? 'Fechar roteiro' : 'Abrir roteiro'}
      </AppButton>
    </>
  ) : undefined;

  const postProductionHeaderBadges = postProductionDesktop ? (() => {
    const selo = statusNaTela(mergedContent, state.platforms);
    return (
      <>
        <Badge variant="status" status={selo.status}>
          {selo.rotulo}
        </Badge>
        {pillar ? <Badge variant="neutral">{pillar.nome}</Badge> : null}
        {serieBreadcrumb.length > 0 ? (
          <Text variant="meta" as="span" className="text-[var(--text-tertiary)]">
            · {serieBreadcrumb.join(' / ')}
          </Text>
        ) : null}
      </>
    );
  })() : undefined;

  return (
    <>
      <PageLayout
        contentStack="none"
        header={(
          <ContentDetailHeader
            content={mergedContent}
            title={draft.title}
            onTitleChange={value => handleDraftChange({title: value})}
            primaryAction={primaryAction}
            onPrimaryAction={actionId => void handlePrimaryAction(actionId)}
            onRetrySave={() => void persist()}
            onDelete={() => setDeleteConfirmOpen(true)}
            onDerivar={() => setDerivarOpen(true)}
            isSaving={isDeleting}
            primaryBusy={isDeleting}
            blockName={blocoSelo}
            blockOrder={null}
            saveHint={saveHint}
            pilar={pillar}
            authorName={user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Usuario'}
            compact={postProductionDesktop || activeTab === 'roteiro'}
            breadcrumbMode={activeTab === 'roteiro' ? 'pipeline' : 'content'}
            saveState={editorSaveState}
            contentKind={isIdea ? 'idea' : 'script'}
            variant={documentHeader ? 'document' : 'default'}
            writingModes={writingModesMenu}
            customActions={postProductionHeaderActions}
            headerBadges={postProductionHeaderBadges}
          />
        )}
        navigation={
          !isIdea && !documentHeader && !postProductionDesktop ? (
            <ContentPipelineStepper
              content={mergedContent}
              activeTab={activeTab}
              visibleTabs={visibleTabs}
              stageOptions={stageOptions}
              onTabChange={setTab}
            />
          ) : undefined
        }
      >
        <div className={cn('flex flex-col', activeTab === 'roteiro' || postProductionDesktop ? 'gap-4' : 'gap-6')}>
          {postProductionDesktop ? (
            <div className="stack-md">
              <PostProductionQueueBar
                content={mergedContent}
                onFinishEdit={() => void runAction('finish_edit')}
                onSkipEdit={() => setSkipEditConfirmOpen(true)}
                onReopenEdit={() => void runAction('reopen_edit')}
                onMarkPosted={() => setMarkPostedOpen(true)}
                busy={isDeleting}
              />

              {postProductionPane === 'none' ? (
                <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_356px]">
                  <div className="min-w-0">
                    <PostProductionWorkspace
                      contentId={mergedContent.id}
                      draft={draft}
                      pilar={pillar}
                      serie={serie}
                      alerts={postingAlerts}
                      onChange={handleDraftChange}
                      onMarkPosted={() => setMarkPostedOpen(true)}
                    />
                  </div>
                  <div className="min-w-0 stack-md lg:sticky lg:top-4 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto custom-scrollbar">
                    <PostProductionProgressCard
                      content={mergedContent}
                      platforms={state.platforms}
                    />
                    <ContentOperationalPanel
                      contentId={mergedContent.id}
                      variant="inspector"
                      draft={draft}
                      series={state.series}
                      pilares={state.pilares}
                      authorName={authorName}
                      onChange={handleDraftChange}
                      density="compact"
                      showTitle={false}
                      hidePublishSchedule
                    />
                  </div>
                </div>
              ) : (
                <div ref={splitContainerRef} className="flex min-w-0 items-start gap-0">
                  <div className="min-w-0 flex-1 pr-2">
                    <PostProductionWorkspace
                      contentId={mergedContent.id}
                      draft={draft}
                      pilar={pillar}
                      serie={serie}
                      alerts={postingAlerts}
                      onChange={handleDraftChange}
                      onMarkPosted={() => setMarkPostedOpen(true)}
                    />
                  </div>
                  <DraftSplitDivider
                    className="self-stretch"
                    onDrag={clientX => {
                      const rect = splitContainerRef.current?.getBoundingClientRect();
                      if (!rect || rect.width <= 0) return;
                      const next = Math.round(((rect.right - clientX) / rect.width) * 100);
                      setScriptSplitPercent(Math.max(30, Math.min(70, next)));
                    }}
                  />
                  <div style={{width: `calc(${scriptSplitPercent}% - 0.75rem)`}} className="min-w-0 shrink-0 pl-2">
                    {postProductionPane === 'script' ? (
                      <PostProductionScriptPane
                        title={draft.title}
                        script={draft.script ?? ''}
                        writingMode={draft.writingMode}
                        carouselSlides={draft.carouselSlides}
                        onClose={() => setPostProductionPane('none')}
                        onCopyScript={() => void copyScriptState.copyScript()}
                        copied={copyScriptState.copied}
                        copyDisabled={copyScriptState.disabled}
                        copyLabel={copyScriptState.ariaLabel}
                        onOpenFullEditor={() => {
                          setPostProductionPane('none');
                          setPostProductionFullEditor(true);
                          setTab('roteiro');
                        }}
                        className="sticky top-4 max-h-[calc(100vh-3rem)] rounded-[var(--radius-card)] border border-[var(--border-color)] bg-[var(--bg-elevated)]"
                      />
                    ) : (
                      <ScriptReferencesPanel
                        referenciasItens={postProductionReferences}
                        roteiroHtml={draft.script ?? ''}
                        notasGerais={postProductionNotasGerais}
                        pendingSelection={null}
                        activeRefId={null}
                        onSaveNew={() => undefined}
                        onCancelNew={() => undefined}
                        onUpdateItem={handlePostProductionUpdateReference}
                        onRemoveItem={handlePostProductionRemoveReference}
                        onSelectItem={() => setPostProductionPane('script')}
                        onNotasChange={handlePostProductionNotasChange}
                        onClose={() => setPostProductionPane('none')}
                        className="sticky top-4 max-h-[calc(100vh-3rem)] rounded-[var(--radius-card)] border border-[var(--border-color)] bg-[var(--bg-elevated)]"
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              {postProductionMode && postProductionFullEditor ? (
                <div className="flex items-center justify-between gap-2">
                  <AppButton
                    variant="secondary"
                    size="sm"
                    leftIcon={<ArrowLeft className="h-4 w-4" />}
                    onClick={() => setPostProductionFullEditor(false)}
                  >
                    Voltar para pós-produção
                  </AppButton>
                </div>
              ) : null}
              {activeTab === 'roteiro' ? (
                detailSection
              ) : (
                <div className="grid-editor">
                  <div className="min-w-0">{detailSection}</div>
                  <ContentOperationalPanel
                    contentId={mergedContent.id}
                    variant="inspector"
                    draft={draft}
                    series={state.series}
                    pilares={state.pilares}
                    authorName={authorName}
                    onChange={handleDraftChange}
                    density="compact"
                    showTitle={false}
                    hidePublishSchedule={activeTab === 'publicacao'}
                    className="lg:sticky lg:top-4 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto custom-scrollbar"
                  />
                </div>
              )}
            </>
          )}
        </div>
      </PageLayout>
      {recordingSheet}
      {leaveConfirmModal}
      {markPostedSheet}
      <ConfirmModal
        open={Boolean(unpublishConfirm)}
        message={
          unpublishConfirm
            ? `Desfazer publicação?\n\n${unpublishConfirm.effects.join('\n')}`
            : ''
        }
        confirmLabel="Desfazer publicação"
        cancelLabel="Manter Publicado"
        onConfirm={() => {
          if (!unpublishConfirm) return;
          const next = unpublishConfirm.status;
          setUnpublishConfirm(null);
          void persist({status: next});
        }}
        onCancel={() => setUnpublishConfirm(null)}
      />
      <ConfirmModal
        open={deleteConfirmOpen}
        message={trashConfirmMessage}
        confirmLabel={isDeleting ? 'Movendo…' : 'Mover para a lixeira'}
        cancelLabel={isIdea ? 'Manter ideia' : 'Manter roteiro'}
        confirmDisabled={isDeleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
      <ConfirmModal
        open={skipEditConfirmOpen}
        message="Dispensar edição? O conteúdo passará diretamente para a etapa Editado e exibirá as ações de publicação."
        confirmLabel="Dispensar edição"
        cancelLabel="Voltar"
        onConfirm={() => {
          setSkipEditConfirmOpen(false);
          void runAction('skip_edit');
        }}
        onCancel={() => setSkipEditConfirmOpen(false)}
      />
      {derivarDialog}
    </>
  );
}
