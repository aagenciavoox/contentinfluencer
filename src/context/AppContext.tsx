import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { AppState } from '../app/providers/appState';
import { initialState } from '../app/providers/appState';
import { supabase } from '../lib/supabase';
import { onTableWrite } from '../lib/tableWrites';
import { readStoredTheme, resolveAppTheme, systemThemeQuery, writeStoredTheme } from '../lib/themeStorage';
import type * as db from '../lib/database';
import { appReducer, AppAction } from './reducer';
import { persistAction, persistContentRecord } from './persistAction';
import { blocosAoVoltarDaGravacao } from '../features/recording/lib/recordingWorkflow';
import {
  anotarConteudosRemovidos,
  changedTablesFromPayload,
  consumirConteudosRemovidos,
  createTableAnnouncer,
  realtimeHoldDelay,
  realtimeRefreshDelay,
  removedContentIdsFromPayload,
  SYNC_EVENT,
  syncChannelName,
} from './realtimeSync';
import {
  applyDomainStatus,
  clearDomainStatus,
  FULL_CONTENT_LIST_DOMAINS,
  isDomainAlreadyLoaded,
  markDomainsLoaded,
  resolveDomainStatus,
  subtractInFlightDomains,
  type DomainLoadStatus,
  type DomainStatusMap,
} from './domainLoading';
import {
  getDomainsForRealtimeTable,
  getListNamespacesForRealtimeTable,
} from './realtimeDomainMap';
import { useAuth } from './AuthContext';
import { broadcastDataSync, subscribeDataSync } from '../lib/syncBroadcast';
import { acaoDoTipo, getErrorDetail, mensagemDeErro, notifySaveFeedback } from '../lib/saveFeedback';
import { LOADING } from '../lib/uiCopy';
import { generateUUID, isUUID } from '../utils/uuid';
import { comAncoraNaSerie, comAncoraNaTemporada } from '../features/editorial/lib/ancoraQuinzena';
import { comDataDoArquivo } from '../features/editorial/lib/arquivoTemporada';
import { registrarVigencia } from '../features/editorial/lib/vigencias';
import { buildDomainCacheKey, dataCache } from '../lib/dataCache';
import {
  canDomainPayloadSatisfyRequest,
  clearPersistedDomainsForUser,
  clearPersistedPagesForUser,
  discardObsoleteDomainCache,
  hasNewerOverlappingDomainCache,
  isPersistedDomainFresh,
  listPersistedDomainStamps,
  readPersistedDomain,
  writePersistedDomain,
} from '../lib/persistentDataCache';
import { aplicarListaCompletaDeConteudos, mergeFetchedAppData } from '../lib/domainCacheMerge';
import { transcriptionQueue } from '../features/transcription/lib/appTranscriptionQueue';
import { patchBibliotecaItemsInDomainCaches, patchChangedSlicesInDomainCaches, patchContentsInDomainCaches, patchEditorialInDomainCaches, patchPlatformsInDomainCaches, patchPreferencesInDomainCaches, patchSeriesInDomainCaches, patchTemasInDomainCaches } from '../lib/domainCacheSync';
import {
  BOOTSTRAP_DATA_DOMAINS,
  CRITICAL_BOOTSTRAP_DOMAINS,
  DEFERRED_BOOTSTRAP_DOMAINS,
  fetchDataDomains,
} from '../lib/database';

const ACTION_SAVE_LABELS: Partial<Record<AppAction['type'], string>> = {
  UPDATE_BOOK_PROGRESS: 'Progresso salvo',
  UPDATE_CONTENT: 'Roteiro salvo',
  ADD_CONTENT: 'Roteiro criado',
  UPDATE_IDEA: 'Ideia salva',
  ADD_IDEA: 'Ideia criada',
  DEMOTE_CONTENTS_TO_IDEAS: 'Roteiros movidos para Ideias',
  SET_CONTENT_STATUS: 'Etapa atualizada',
  ARCHIVE_CONTENTS: 'Criação arquivada',
  RESTORE_CONTENTS: 'Criação restaurada',
  DELETE_CONTENT: 'Roteiro movido para a lixeira',
  DELETE_MULTIPLE_CONTENTS: 'Roteiros movidos para a lixeira',
  UPDATE_AGENDA_ITEM: 'Agenda salva',
  ADD_AGENDA_ITEM: 'Agenda salva',
  SAVE_PROJETO_LIVRO: 'Livro salvo no projeto',
  DELETE_PROJETO_LIVRO: 'Livro desvinculado do projeto',
  SAVE_PROJECT_BOOK: 'Leitura do projeto salva',
  DELETE_PROJECT_BOOK: 'Leitura removida do projeto',
  ADD_POST_IT: 'Post-it criado',
  UPDATE_POST_IT: 'Post-it salvo',
  UPDATE_POST_ITS: 'Post-its salvos',
  CONVERT_POST_IT: 'Pauta convertida',
  DELETE_POST_IT: 'Post-it apagado',
  DELETE_POST_ITS: 'Post-its apagados',
  UPDATE_RECORDING_BLOCK: 'Bloco salvo',
  UPDATE_BLOCK_CONTENTS: 'Roteiro adicionado ao bloco',
  ADD_RECORDING_BLOCK: 'Bloco criado',
  ADD_PLATFORM: 'Plataforma salva',
  UPDATE_PLATFORM: 'Plataforma salva',
  DELETE_PLATFORM: 'Plataforma removida',
};

export type PersistOptions = {
  silent?: boolean;
  skipBroadcast?: boolean;
  removedContentIds?: readonly string[];
};

function idsRemovidosDaAcao(ids: readonly string[] | undefined): string[] | undefined {
  const limpos = ids?.filter(id => id.length > 0);
  return limpos && limpos.length > 0 ? [...limpos] : undefined;
}

function idsDaAcaoDeApagar(action: AppAction): string[] | undefined {
  if (action.type === 'DELETE_CONTENT' || action.type === 'FORGET_CONTENT') return [action.payload];
  if (action.type === 'DELETE_MULTIPLE_CONTENTS') return idsRemovidosDaAcao(action.payload);
  return undefined;
}

export type RefreshFromServerOptions = {
  silent?: boolean;
  /** Não mostra o aviso de sincronização: quem chamou já avisou a falha da gravação. */
  quiet?: boolean;
  force?: boolean;
  domains?: db.AppDataDomain[];
  namespaces?: string[];
};

const MIN_SERVER_REFRESH_INTERVAL_MS = 30_000;

/** Domínios cujos dados são esvaziados quando o cache local de uma versão antiga é descartado. */
const DISCARDED_CACHE_DOMAINS: readonly db.AppDataDomain[] = [
  'content',
  'content-schedule',
  'content-summary',
  'ideas',
  'production',
];

type AppStore = {
  getState: () => AppState;
  subscribe: (listener: () => void) => () => void;
};

/** Store fino para seletores granulares (`useAppSelector`), sem re-renderizar quem lê outra fatia. */
const AppStoreContext = React.createContext<AppStore | null>(null);

export type AppActionsContextValue = {
  dispatch: (action: AppAction, options?: PersistOptions) => Promise<void>;
  createContent: (content: db.Content, options?: PersistOptions) => Promise<void>;
  updateContent: (content: db.Content, options?: PersistOptions) => Promise<void>;
  syncFromServer: (options?: RefreshFromServerOptions) => Promise<void>;
  ensureDataDomains: (domains: readonly db.AppDataDomain[], options?: { force?: boolean }) => Promise<void>;
  invalidateListCaches: (namespaces?: string[]) => void;
};

/** Contexto estável só de ações: quem só dispara mutações não re-renderiza quando `state` muda. */
export const AppActionsContext = React.createContext<AppActionsContextValue | null>(null);

export const AppContext = React.createContext<AppActionsContextValue & {
  state: AppState;
  /** Espelho do carregamento por domínio, para as telas não lerem lista vazia como dado real. */
  domainStatus: DomainStatusMap;
  /** Verdadeiro quando o domínio (ou um apelido que o cobre) já tem dados na tela. */
  isDomainReady: (domain: db.AppDataDomain) => boolean;
} | null>(null);

function normalizeContentId(content: db.Content): db.Content {
  if (isUUID(content.id)) return content;
  return { ...content, id: generateUUID() };
}

function hojeLocal(): string {
  const agora = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${pad(agora.getMonth() + 1)}-${pad(agora.getDate())}`;
}

function normalizeAction(action: AppAction, state?: AppState): AppAction {
  switch (action.type) {
    case 'ADD_BIBLIOTECA_ITEM':
    case 'ADD_BOOK':
    case 'UPDATE_BIBLIOTECA_ITEM':
    case 'UPDATE_BOOK': {
      const livro: db.BibliotecaItem = action.payload;
      if (livro.tipo !== 'livro' || (livro.unidadeProgresso && livro.unidadeProgresso !== 'paginas')
        || livro.paginasLidas === undefined) return action;
      const anterior = state?.bibliotecaItems.find(item => item.id === livro.id);
      const valorAtual = livro.paginasLidas ?? 0;
      const delta = valorAtual - (anterior?.paginasLidas ?? 0);
      const progressoEventos = anterior?.progressoEventos ?? livro.progressoEventos ?? [];
      return { ...action, payload: {
        ...livro,
        progressoEventos: delta !== 0 && Number.isInteger(valorAtual) && valorAtual >= 0 ? [
          ...progressoEventos,
          { id: generateUUID(), itemId: livro.id, occurredAt: new Date().toISOString(), delta, valorAtual, unidade: 'paginas' },
        ] : progressoEventos,
      } };
    }
    // Meta a cada 14 dias sem início: grava a segunda da semana da primeira ativação e mantém depois.
    case 'ADD_SERIE':
    case 'UPDATE_SERIE': {
      const anterior = state?.series.find(serie => serie.id === action.payload.id);
      return { ...action, payload: comAncoraNaSerie(action.payload, anterior, hojeLocal()) };
    }
    case 'ADD_TEMPORADA':
    case 'UPDATE_TEMPORADA': {
      const anterior = state?.temporadas.find(temporada => temporada.id === action.payload.id);
      // Arquivar guarda o dia: a partir dele os episódios voltam para a série.
      const comArquivo = comDataDoArquivo(action.payload, anterior, hojeLocal());
      return { ...action, payload: comAncoraNaTemporada(comArquivo, anterior, hojeLocal()) };
    }
    // Limite ou proporção mudou: guarda a partir desta semana, para não reescrever os períodos passados.
    case 'SET_EDITORIAL':
      return { ...action, payload: registrarVigencia(action.payload) };
    case 'ADD_CONTENT':
    case 'UPDATE_CONTENT':
      return {
        ...action,
        payload: normalizeContentId(action.payload),
      };
    case 'ADD_IDEA':
    case 'UPDATE_IDEA':
      return {
        ...action,
        payload: {
          ...action.payload,
          canonicalContentId:
            action.payload.canonicalContentId
            ?? (isUUID(action.payload.id) ? action.payload.id : generateUUID()),
        },
      };
    case 'CONVERT_POST_IT': {
      const content = normalizeContentId(action.payload.content);
      return {...action, payload: {content, postIt: {...action.payload.postIt, contentId: content.id}}};
    }
    case 'PROMOTE_IDEA': {
      const normalizedContent = normalizeContentId(action.payload.content);
      return {
        ...action,
        payload: {
          ...action.payload,
          contentId: normalizedContent.id,
          content: normalizedContent,
        },
      };
    }
    default:
      return action;
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(appReducer, initialState, initial => ({
    ...initial,
    theme: readStoredTheme() ?? initial.theme,
  }));
  const stateRef = useRef(state);
  const storeListeners = useRef(new Set<() => void>());
  const loadDone = useRef(false);
  const loadedDomains = useRef(new Set<db.AppDataDomain>());
  /** Uma promise por domínio em voo: pedidos que se sobrepõem aguardam a mesma busca. */
  const inFlightDomains = useRef(new Map<db.AppDataDomain, Promise<void>>());
  const [domainStatus, setDomainStatus] = useState<DomainStatusMap>({});
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id ?? null;
  const realtimeRefreshTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRealtimeDomains = useRef(new Set<db.AppDataDomain>());
  const pendingRealtimeNamespaces = useRef(new Set<string>());
  const lastServerRefreshAt = useRef(0);
  const lastLocalMutationAt = useRef<number | null>(null);
  const lastUserIdRef = useRef<string | null>(null);
  const pendingPersistCount = useRef(0);
  const persistTail = useRef(Promise.resolve());

  stateRef.current = state;

  useEffect(() => {
    storeListeners.current.forEach(listener => listener());
  }, [state]);

  const store = React.useMemo<AppStore>(() => ({
    getState: () => stateRef.current,
    subscribe: listener => {
      storeListeners.current.add(listener);
      return () => {
        storeListeners.current.delete(listener);
      };
    },
  }), []);

  useEffect(() => {
    if (userId) lastUserIdRef.current = userId;
  }, [userId]);

  const updateDomainStatus = useCallback((
    domains: readonly db.AppDataDomain[],
    status: DomainLoadStatus,
  ) => {
    if (domains.length === 0) return;
    setDomainStatus(previous => applyDomainStatus(previous, domains, status));
  }, []);

  const resetDomainStatus = useCallback(() => {
    setDomainStatus(previous => (Object.keys(previous).length === 0 ? previous : {}));
  }, []);

  const touchLocalMutation = useCallback(() => {
    lastLocalMutationAt.current = Date.now();
  }, []);

  const failedContentSaves = useRef(new Set<string>());
  const persistBeforeUnloadAttached = useRef(false);

  const handlePersistBeforeUnload = useCallback((event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = '';
  }, []);

  const syncPersistBeforeUnload = useCallback(() => {
    if (typeof window === 'undefined') return;
    const hasPending = pendingPersistCount.current > 0;
    if (hasPending === persistBeforeUnloadAttached.current) return;
    persistBeforeUnloadAttached.current = hasPending;
    if (hasPending) {
      window.addEventListener('beforeunload', handlePersistBeforeUnload);
    } else {
      window.removeEventListener('beforeunload', handlePersistBeforeUnload);
    }
  }, [handlePersistBeforeUnload]);

  useEffect(() => () => {
    if (persistBeforeUnloadAttached.current && typeof window !== 'undefined') {
      window.removeEventListener('beforeunload', handlePersistBeforeUnload);
      persistBeforeUnloadAttached.current = false;
    }
  }, [handlePersistBeforeUnload]);

  const runPersist = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    pendingPersistCount.current += 1;
    syncPersistBeforeUnload();
    touchLocalMutation();
    // Gravações seguem em fila para não se atropelarem, sem prender quem já seguiu na tela.
    const job = persistTail.current.then(fn, fn);
    persistTail.current = job.then(() => undefined, () => undefined);
    try {
      return await job;
    } finally {
      pendingPersistCount.current = Math.max(0, pendingPersistCount.current - 1);
      syncPersistBeforeUnload();
      touchLocalMutation();
    }
  }, [syncPersistBeforeUnload, touchLocalMutation]);

  const invalidateListCaches = useCallback((namespaces?: string[]) => {
    if (!namespaces) {
      dataCache.invalidatePages();
    } else {
      namespaces.forEach(namespace => dataCache.invalidatePages(namespace));
    }
    dataCache.invalidateValue('stats:');
  }, []);

  const finishPersist = useCallback((actionType: AppAction['type'], options?: PersistOptions) => {
    if (!options?.silent) {
      const label = ACTION_SAVE_LABELS[actionType] ?? 'Alterações salvas';
      notifySaveFeedback({ status: 'success', message: label });
    }
    if (!options?.skipBroadcast) {
      const removedContentIds = idsRemovidosDaAcao(options?.removedContentIds);
      if (removedContentIds) anotarConteudosRemovidos(removedContentIds);
      broadcastDataSync(removedContentIds);
    }

    if (
      actionType === 'CONVERT_POST_IT'
      || actionType.includes('CONTENT')
      || actionType.includes('BOOK')
      || actionType.includes('BIBLIOTECA')
      || actionType.includes('ANOTACAO')
      || actionType.includes('ANNOTATION')
      || actionType.includes('IDEA')
    ) {
      invalidateListCaches(['contents', 'library']);
    }

    // A primeira página guardada da Biblioteca ficou velha: a próxima abertura busca de novo.
    if (userId && (actionType.includes('BOOK') || actionType.includes('BIBLIOTECA'))) {
      clearPersistedPagesForUser(userId);
    }

    if (
      userId
      && (actionType === 'ADD_PLATFORM' || actionType === 'UPDATE_PLATFORM' || actionType === 'DELETE_PLATFORM')
    ) {
      patchPlatformsInDomainCaches(userId, stateRef.current.platforms);
    }

    if (userId && (actionType === 'SET_PREFERENCE' || actionType === 'UPDATE_PREFERENCE' || actionType === 'DELETE_PREFERENCE' || actionType === 'SET_THEME')) {
      patchPreferencesInDomainCaches(userId, stateRef.current.preferences);
    }

    if (userId && (actionType === 'SET_EDITORIAL' || actionType === 'SET_EDITORIAL_VISAO')) {
      patchEditorialInDomainCaches(
        userId,
        stateRef.current.editorial,
        stateRef.current.editorialVisao,
      );
    }

    if (userId && (actionType.includes('BOOK') || actionType.includes('BIBLIOTECA'))) {
      patchBibliotecaItemsInDomainCaches(userId, stateRef.current.bibliotecaItems);
    }

    if (
      userId
      && (
        actionType === 'CONVERT_POST_IT'
        || actionType === 'ADD_CONTENT'
        || actionType === 'UPDATE_CONTENT'
        || actionType === 'DELETE_CONTENT'
        || actionType === 'DELETE_MULTIPLE_CONTENTS'
        || actionType === 'ADD_IDEA'
        || actionType === 'UPDATE_IDEA'
        || actionType === 'DELETE_IDEA'
        || actionType === 'PROMOTE_IDEA'
        || actionType === 'DEMOTE_CONTENTS_TO_IDEAS'
        || actionType === 'SET_CONTENT_STATUS'
        || actionType === 'ARCHIVE_CONTENTS'
        || actionType === 'RESTORE_CONTENTS'
        || actionType === 'MOVER_EPISODIOS'
      )
    ) {
      patchContentsInDomainCaches(userId, stateRef.current.contents);
    }

    if (
      userId
      && (actionType === 'ADD_SERIE' || actionType === 'UPDATE_SERIE' || actionType === 'DELETE_SERIE')
    ) {
      patchSeriesInDomainCaches(userId, stateRef.current.series);
    }

    if (
      userId
      && (
        actionType === 'ADD_TEMA'
        || actionType === 'UPDATE_TEMA'
        || actionType === 'DELETE_TEMA'
        || actionType === 'MERGE_TEMA'
      )
    ) {
      patchTemasInDomainCaches(userId, stateRef.current.temas);
      if (actionType === 'DELETE_TEMA' || actionType === 'MERGE_TEMA') {
        patchContentsInDomainCaches(userId, stateRef.current.contents);
      }
    }
  }, [invalidateListCaches, userId]);

  const mergeSnapshot = useCallback(
    () => ({
      platforms: stateRef.current.platforms,
      contents: stateRef.current.contents,
    }),
    [],
  );

  const loadDomains = useCallback(async (
    domains: readonly db.AppDataDomain[],
    options?: { force?: boolean; markLoaded?: boolean }
  ) => {
    if (!supabase || !userId) return;
    const missingDomains = options?.force
      ? [...domains]
      : domains.filter(domain => !isDomainAlreadyLoaded(loadedDomains.current, domain));
    if (missingDomains.length === 0) return;

    // Domínios já em voo em outro pedido não vão ao servidor de novo: aguardamos a busca existente.
    const { toFetch, pending } = subtractInFlightDomains(missingDomains, inFlightDomains.current);
    if (toFetch.length === 0) {
      await Promise.all(pending);
      return;
    }

    const cacheKey = buildDomainCacheKey(toFetch);

    if (!options?.force) {
      const memoryCached = dataCache.getDomain<Partial<db.AppData>>(cacheKey);
      const memoryFetchedAt = dataCache.getDomainFetchedAt(cacheKey);
      const persisted = readPersistedDomain(userId, cacheKey);
      const cachedPayload = memoryCached ?? persisted?.payload ?? null;
      const candidateFetchedAt = memoryFetchedAt ?? persisted?.fetchedAt ?? 0;
      // Horários (e outros domínios) são gravados em chaves diferentes conforme a tela.
      // A combinação antiga não pode vencer a chave mais nova do mesmo domínio.
      const superseded = cachedPayload != null && hasNewerOverlappingDomainCache(
        cacheKey,
        candidateFetchedAt,
        [...dataCache.listDomainStamps(), ...listPersistedDomainStamps(userId)],
      );
      const isFresh =
        !superseded && (
          (memoryCached != null && dataCache.isDomainFresh(cacheKey)) ||
          (persisted != null && isPersistedDomainFresh(persisted))
        );
      const cacheSatisfiesRequest = cachedPayload
        ? canDomainPayloadSatisfyRequest(toFetch, cachedPayload)
        : false;

      if (cachedPayload && !superseded && pendingPersistCount.current === 0) {
        dispatch({
          type: 'SET_DATA',
          payload: mergeFetchedAppData(mergeSnapshot(), cachedPayload),
        });
        // Cache na tela conta como pronto, mesmo vencido: a revalidação segue por trás.
        if (cacheSatisfiesRequest) updateDomainStatus(toFetch, 'ready');
      }

      if (cachedPayload && isFresh && cacheSatisfiesRequest) {
        markDomainsLoaded(loadedDomains.current, toFetch);
        updateDomainStatus(toFetch, 'ready');
        await Promise.all(pending);
        return;
      }
    } else {
      dataCache.invalidateDomain(cacheKey);
    }

    updateDomainStatus(toFetch, 'loading');
    const fetchStartedAt = Date.now();
    const listaCompleta = toFetch.some(domain => FULL_CONTENT_LIST_DOMAINS.includes(domain));

    // Uma consulta que falha (ex.: lock de auth quebrado, rede oscilando) derrubava o Promise.all
    // inteiro e a tela (Gravação, Biblioteca) ficava sem dados. Tenta de novo uma vez antes de desistir.
    const loadPromise: Promise<void> = fetchDataDomains(toFetch, userId)
      .catch(async firstError => {
        console.warn('[AppContext] domain fetch failed, retrying once:', toFetch, firstError);
        // Espera 1,5–3 s com sorteio: as abas abertas não voltam todas juntas ao banco.
        await new Promise(resolve => setTimeout(resolve, 1500 + Math.random() * 1500));
        return fetchDataDomains(toFetch, userId);
      })
      .then(data => {
        const merged = mergeFetchedAppData(mergeSnapshot(), data);
        if (
          listaCompleta
          && pendingPersistCount.current === 0
          && Array.isArray(data.contents)
        ) {
          // Lista completa: o que o servidor não devolveu já foi apagado. O resumo limitado não entra aqui.
          merged.contents = aplicarListaCompletaDeConteudos(merged.contents ?? [], data.contents, {
            manterIds: failedContentSaves.current,
            alteradoDesdeMs: fetchStartedAt,
          });
        } else if (
          pendingPersistCount.current === 0
          && Array.isArray(data.contents)
          && data.contents.length === 0
        ) {
          merged.contents = [];
        }
        dataCache.setDomain(cacheKey, merged);
        writePersistedDomain(userId, cacheKey, merged);
        dispatch({ type: 'SET_DATA', payload: merged });
        updateDomainStatus(toFetch, 'ready');
        if (options?.markLoaded !== false) {
          markDomainsLoaded(loadedDomains.current, toFetch);
        }
      })
      .catch(err => {
        updateDomainStatus(toFetch, 'error');
        throw err;
      })
      .finally(() => {
        toFetch.forEach(domain => {
          if (inFlightDomains.current.get(domain) === loadPromise) {
            inFlightDomains.current.delete(domain);
          }
        });
      });

    toFetch.forEach(domain => inFlightDomains.current.set(domain, loadPromise));
    await Promise.all([loadPromise, ...pending]);
  }, [mergeSnapshot, updateDomainStatus, userId]);

  const refreshFromServer = useCallback(async (options?: RefreshFromServerOptions): Promise<void | 'wait'> => {
    if (!supabase || !userId) return;
    if (pendingPersistCount.current > 0) return 'wait';

    if (
      !options?.force
      && lastServerRefreshAt.current > 0
      && Date.now() - lastServerRefreshAt.current < MIN_SERVER_REFRESH_INTERVAL_MS
    ) {
      return 'wait';
    }

    try {
      let domains: db.AppDataDomain[];
      if (options?.domains?.length) {
        domains = options.force
          ? options.domains
          : options.domains.filter(domain => isDomainAlreadyLoaded(loadedDomains.current, domain));
        if (domains.length === 0) return;
      } else {
        domains = loadedDomains.current.size > 0
          ? [...loadedDomains.current]
          : BOOTSTRAP_DATA_DOMAINS;
      }

      if (options?.namespaces !== undefined) {
        invalidateListCaches(options.namespaces);
      } else {
        invalidateListCaches();
      }

      await loadDomains(domains, { force: true });
      dispatch({ type: 'SET_LOADED', payload: true });
      loadDone.current = true;
      lastServerRefreshAt.current = Date.now();
    } catch (err) {
      console.error('[Sync] Realtime refresh failed:', err);
      if (!options?.quiet) {
        notifySaveFeedback({
          status: 'error',
          message: mensagemDeErro('sincronizar', err),
          detail: getErrorDetail(err),
        });
      }
      throw err;
    }
  }, [invalidateListCaches, loadDomains, userId]);

  const reporSeARecargaNaoConfirmou = useCallback(async (snapshot: AppState | null) => {
    try {
      const resultado = await refreshFromServer({ silent: true, quiet: true, force: true });
      if (resultado !== 'wait') return;
      // Outra gravação mais nova segue na fila: não sobrescreve com o snapshot antigo;
      // aguarda a fila esvaziar para sincronizar com o servidor.
      if (pendingPersistCount.current > 0) {
        await persistTail.current;
        if (pendingPersistCount.current === 0) {
          await refreshFromServer({ silent: true, quiet: true, force: true });
        }
        return;
      }
      if (snapshot) dispatch({ type: 'SET_DATA', payload: snapshot });
    } catch (refreshErr) {
      console.error('[Sync] Server refresh also failed, restoring from snapshot:', refreshErr);
      if (pendingPersistCount.current === 0 && snapshot) {
        dispatch({ type: 'SET_DATA', payload: snapshot });
      }
    }
  }, [refreshFromServer]);

  useEffect(() => {
    if (!supabase) {
      dispatch({ type: 'SET_LOADED', payload: true });
      loadDone.current = true;
      return;
    }

    // Auth ainda resolvendo — não marcar como carregado com dados vazios.
    if (authLoading) return;

    if (!userId) {
      if (lastUserIdRef.current) {
        clearPersistedDomainsForUser(lastUserIdRef.current);
        lastUserIdRef.current = null;
      }
      transcriptionQueue.clear();
      dispatch({ type: 'RESET_SESSION' });
      loadedDomains.current.clear();
      inFlightDomains.current.clear();
      resetDomainStatus();
      dataCache.invalidateAll();
      dispatch({ type: 'SET_LOADED', payload: true });
      loadDone.current = true;
      return;
    }

    let cancelled = false;

    if (discardObsoleteDomainCache()) {
      dataCache.invalidateAll();
      loadedDomains.current.clear();
      dispatch({
        type: 'SET_DATA',
        payload: { contents: [], ideas: [], series: [], pilares: [] },
      });
      // Só os domínios esvaziados acima voltam a carregar; o bootstrap logo abaixo busca todos eles.
      setDomainStatus(previous => clearDomainStatus(previous, DISCARDED_CACHE_DOMAINS));
    }

    const criticalCacheKey = buildDomainCacheKey(CRITICAL_BOOTSTRAP_DOMAINS);
    const legacyBootstrapKey = buildDomainCacheKey(BOOTSTRAP_DATA_DOMAINS);
    const persisted =
      readPersistedDomain(userId, criticalCacheKey)
      ?? readPersistedDomain(userId, legacyBootstrapKey);

    if (persisted?.payload) {
      dispatch({
        type: 'SET_DATA',
        payload: mergeFetchedAppData(mergeSnapshot(), persisted.payload),
      });
      dispatch({ type: 'SET_LOADED', payload: true });
      loadDone.current = true;
      // Cache fresco já tem o essencial. Cache vencido pinta na hora, mas não marca
      // o domínio como carregado — senão a revalidação nunca busca a capa e o resto.
      // Nos dois casos a tela já mostra os dados, então o status fica pronto.
      if (canDomainPayloadSatisfyRequest(CRITICAL_BOOTSTRAP_DOMAINS, persisted.payload)) {
        updateDomainStatus(CRITICAL_BOOTSTRAP_DOMAINS, 'ready');
      }
      if (persisted.payload.contents && isPersistedDomainFresh(persisted)) {
        markDomainsLoaded(loadedDomains.current, CRITICAL_BOOTSTRAP_DOMAINS);
      }
    } else {
      loadDone.current = false;
      dispatch({ type: 'SET_LOADED', payload: false });
    }

    async function load() {
      try {
        // Primeira pintura: plataformas + pilares/séries + lista leve de conteúdos.
        await loadDomains(CRITICAL_BOOTSTRAP_DOMAINS);
        if (cancelled) return;
        dispatch({ type: 'SET_LOADED', payload: true });
        loadDone.current = true;

        // Resto do bootstrap não bloqueia o shell.
        void loadDomains(DEFERRED_BOOTSTRAP_DOMAINS).catch(err => {
          console.error('[DB] deferred bootstrap failed:', err);
        });
      } catch (err) {
        console.error('[DB] initial data fetch failed:', err);
        if (!cancelled) {
          dispatch({ type: 'SET_LOADED', payload: true });
          loadDone.current = true;
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [authLoading, loadDomains, mergeSnapshot, resetDomainStatus, updateDomainStatus, userId]);

  const refreshFromServerRef = useRef(refreshFromServer);
  refreshFromServerRef.current = refreshFromServer;
  const esquecerConteudosRef = useRef<(ids: readonly string[]) => void>(() => undefined);

  useEffect(() => {
    if (!supabase || !userId) return;

    const runPendingRefresh = () => {
      // A janela mínima e a gravação local só adiam o pedido. Ele fica na fila.
      const now = Date.now();
      const wait = Math.max(
        realtimeRefreshDelay(lastServerRefreshAt.current, now, MIN_SERVER_REFRESH_INTERVAL_MS, 0),
        realtimeHoldDelay(lastLocalMutationAt.current, now, pendingPersistCount.current),
      );
      if (wait > 0) {
        realtimeRefreshTimeout.current = setTimeout(runPendingRefresh, wait);
        return;
      }
      realtimeRefreshTimeout.current = null;

      const tableDomains = [...pendingRealtimeDomains.current];
      pendingRealtimeDomains.current.clear();
      const tableNamespaces = [...pendingRealtimeNamespaces.current];
      pendingRealtimeNamespaces.current.clear();

      const domains = tableDomains.filter(domain =>
        isDomainAlreadyLoaded(loadedDomains.current, domain)
      );
      if (domains.length === 0) return;

      void refreshFromServerRef.current({
        silent: true,
        domains,
        namespaces: tableNamespaces,
      }).then(outcome => {
        if (outcome !== 'wait') return;
        domains.forEach(domain => pendingRealtimeDomains.current.add(domain));
        tableNamespaces.forEach(namespace => pendingRealtimeNamespaces.current.add(namespace));
        realtimeRefreshTimeout.current = setTimeout(
          runPendingRefresh,
          Math.max(250, realtimeHoldDelay(lastLocalMutationAt.current, Date.now(), pendingPersistCount.current)),
        );
      }).catch(() => undefined);
    };

    const scheduleRefresh = (table: string) => {
      getDomainsForRealtimeTable(table).forEach(domain => {
        pendingRealtimeDomains.current.add(domain);
      });
      getListNamespacesForRealtimeTable(table).forEach(namespace => {
        pendingRealtimeNamespaces.current.add(namespace);
      });

      if (realtimeRefreshTimeout.current) {
        clearTimeout(realtimeRefreshTimeout.current);
      }

      realtimeRefreshTimeout.current = setTimeout(
        runPendingRefresh,
        realtimeRefreshDelay(lastServerRefreshAt.current, Date.now(), MIN_SERVER_REFRESH_INTERVAL_MS)
      );
    };

    const handleTableChange = (table: string) => {
      scheduleRefresh(table);
    };

    // Um canal só por usuário, por Broadcast: quem grava avisa quais tabelas mudaram e as outras
    // abas e aparelhos recarregam essas partes. O aviso não passa pelo banco. Antes eram 36
    // inscrições postgres_changes por aba, e o Realtime consultava o banco o tempo todo por elas.
    const client = supabase;
    const channel = client.channel(syncChannelName(userId));
    let joined = false;

    channel.on('broadcast', { event: SYNC_EVENT }, message => {
      esquecerConteudosRef.current(removedContentIdsFromPayload(message.payload));
      changedTablesFromPayload(message.payload).forEach(handleTableChange);
    });

    channel.subscribe(status => {
      joined = status === 'SUBSCRIBED';
      if (import.meta.env.DEV) {
        console.log('[Realtime] Channel status:', status);
      }
    });

    const announcer = createTableAnnouncer(tables => {
      const removedContentIds = consumirConteudosRemovidos();
      const payload = removedContentIds.length > 0 ? { tables, removedContentIds } : { tables };
      if (joined) {
        void channel.send({ type: 'broadcast', event: SYNC_EVENT, payload });
        return;
      }
      // Sem o canal conectado (abrindo ou fechando), o aviso vai pela API REST do Realtime.
      void channel.httpSend(SYNC_EVENT, payload).catch(error => {
        console.error('[Realtime] aviso de gravação não saiu:', error);
      });
    });
    const stopWatchingWrites = onTableWrite(table => announcer.add(table));

    return () => {
      if (realtimeRefreshTimeout.current) {
        clearTimeout(realtimeRefreshTimeout.current);
        realtimeRefreshTimeout.current = null;
      }

      stopWatchingWrites();
      // O canal vai fechar: o último aviso sai por REST para não se perder.
      joined = false;
      announcer.flush();
      void client.removeChannel(channel);
    };
  }, [userId]);

  useEffect(() => {
    return subscribeDataSync(message => {
      esquecerConteudosRef.current(message.removedContentIds ?? []);
      void refreshFromServer({ silent: true }).catch(() => undefined);
    });
  }, [refreshFromServer]);

  useEffect(() => {
    if (!userId) return;

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (pendingPersistCount.current > 0) {
        debounceTimer = setTimeout(handleVisibility, realtimeHoldDelay(lastLocalMutationAt.current, Date.now(), pendingPersistCount.current));
        return;
      }
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void refreshFromServer({ silent: true }).catch(() => undefined);
      }, 400);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (debounceTimer) clearTimeout(debounceTimer);
    };
  }, [refreshFromServer, userId]);

  const createContent = useCallback(async (content: db.Content, options?: PersistOptions) => {
    const normalizedContent = normalizeContentId(content);

    if (!userId || !supabase) {
      // Modo local: mantém o estado em memória mesmo sem backend disponível.
      dispatch({ type: 'ADD_CONTENT', payload: normalizedContent });
      finishPersist('ADD_CONTENT', options);
      return;
    }

    if (!options?.silent) {
      notifySaveFeedback({ status: 'saving', message: LOADING.criandoRoteiro });
    }

    const anterior = stateRef.current;
    try {
      dispatch({ type: 'ADD_CONTENT', payload: normalizedContent });
      await runPersist(() => persistContentRecord(normalizedContent, userId));
      finishPersist('ADD_CONTENT', options);
    } catch (err) {
      console.error('[AppContext] createContent failed:', err);
      notifySaveFeedback({
        status: 'error',
        message: mensagemDeErro('criar o roteiro', err),
        detail: getErrorDetail(err),
      });
      await reporSeARecargaNaoConfirmou(anterior);
      throw err;
    }
  }, [finishPersist, reporSeARecargaNaoConfirmou, runPersist, userId]);

  const updateContent = useCallback(async (content: db.Content, options?: PersistOptions) => {
    const normalizedContent = normalizeContentId(content);

    if (!userId || !supabase) {
      // Modo local: mantém o estado em memória mesmo sem backend disponível.
      dispatch({ type: 'UPDATE_CONTENT', payload: normalizedContent });
      finishPersist('UPDATE_CONTENT', options);
      return;
    }

    if (!options?.silent) {
      notifySaveFeedback({ status: 'saving', message: LOADING.salvandoRoteiro });
    }

    const anterior = stateRef.current;
    try {
      // Depois de uma falha nao ha base confiavel: regrava plataformas e temas por inteiro.
      const previousContent = failedContentSaves.current.has(normalizedContent.id)
        ? undefined
        : stateRef.current.contents.find(item => item.id === normalizedContent.id);
      dispatch({ type: 'UPDATE_CONTENT', payload: normalizedContent });
      failedContentSaves.current.add(normalizedContent.id);
      const blocosAlterados = blocosAoVoltarDaGravacao(anterior.recordingBlocks, [normalizedContent]).alterados;
      await runPersist(async () => {
        await persistContentRecord(normalizedContent, userId, undefined, previousContent);
        if (blocosAlterados.length === 0) return;
        const {saveRecordingBlockContents} = await import('../lib/database');
        await Promise.all(blocosAlterados.map(block => saveRecordingBlockContents(block.id, block.contents)));
      });
      failedContentSaves.current.delete(normalizedContent.id);
      finishPersist('UPDATE_CONTENT', options);
    } catch (err) {
      console.error('[AppContext] updateContent failed:', err);
      notifySaveFeedback({
        status: 'error',
        message: mensagemDeErro('salvar o roteiro', err),
        detail: getErrorDetail(err),
      });
      await reporSeARecargaNaoConfirmou(anterior);
      throw err;
    }
  }, [finishPersist, reporSeARecargaNaoConfirmou, runPersist, userId]);

  const enhancedDispatch = useCallback(async (action: AppAction, options?: PersistOptions) => {
    const normalizedAction = normalizeAction(action, stateRef.current);

    if (normalizedAction.type === 'ADD_CONTENT') {
      await createContent(normalizedAction.payload, options);
      return;
    }

    if (normalizedAction.type === 'UPDATE_CONTENT') {
      await updateContent(normalizedAction.payload, options);
      return;
    }

    const localOnly = normalizedAction.type === 'FORGET_CONTENT'
      || normalizedAction.type === 'APPLY_CONTENT_BODY';
    const shouldPersist = !localOnly && !['SET_DATA', 'SET_LOADED', 'LOG_ENERGY'].includes(
      normalizedAction.type
    );
    // Trocar o tema não mostra "salvando"; só um erro de gravação aparece.
    const persistOptions = normalizedAction.type === 'SET_THEME' ? { ...options, silent: true } : options;

    // Snapshot before optimistic dispatch so we can restore on double-failure.
    const snapshot = shouldPersist && userId ? stateRef.current : null;

    dispatch(normalizedAction);

    if (userId && normalizedAction.type === 'FORGET_CONTENT') {
      patchContentsInDomainCaches(
        userId,
        stateRef.current.contents.filter(content => content.id !== normalizedAction.payload),
      );
      if (!options?.skipBroadcast) {
        anotarConteudosRemovidos([normalizedAction.payload]);
        broadcastDataSync([normalizedAction.payload]);
      }
    }

    if (!userId || !shouldPersist) return;

    // O painel de leitura exibe a gravação e os erros junto ao campo, sem cobrir o formulário.
    const feedbackNoPainel = normalizedAction.type === 'UPDATE_BOOK_PROGRESS';
    if (!feedbackNoPainel && !persistOptions?.silent) {
      notifySaveFeedback({ status: 'saving', message: LOADING.salvandoAlteracoes });
    }

    try {
      await runPersist(() =>
        persistAction({ action: normalizedAction, userId, state: stateRef.current })
      );
      finishPersist(normalizedAction.type, {
        ...persistOptions,
        removedContentIds: idsDaAcaoDeApagar(normalizedAction),
      });
      // O que foi salvo entra no cache do navegador: recarregar não traz a versão de antes.
      if (snapshot) patchChangedSlicesInDomainCaches(userId, snapshot, stateRef.current);
    } catch (err) {
      console.error('[Sync] Error persisting action:', normalizedAction.type, err);
      if (!feedbackNoPainel) notifySaveFeedback({
        status: 'error',
        // Nomeia a ação (criar, excluir, mover…) e só culpa a conexão quando é rede.
        message: mensagemDeErro(acaoDoTipo(normalizedAction.type), err),
        detail: getErrorDetail(err),
      });
      await reporSeARecargaNaoConfirmou(snapshot);
      throw err;
    }
  }, [createContent, finishPersist, reporSeARecargaNaoConfirmou, runPersist, updateContent, userId]);

  esquecerConteudosRef.current = ids => {
    for (const id of ids) {
      void enhancedDispatch({ type: 'FORGET_CONTENT', payload: id }, { skipBroadcast: true });
    }
  };

  // "Sistema" acompanha o sistema operacional, inclusive quando ele troca com o app aberto.
  useEffect(() => {
    writeStoredTheme(state.theme);
    const apply = () => {
      document.documentElement.setAttribute('data-theme', resolveAppTheme(state.theme));
    };
    apply();
    if (state.theme !== 'system') return;
    const query = systemThemeQuery();
    query?.addEventListener('change', apply);
    return () => query?.removeEventListener('change', apply);
  }, [state.theme]);

  // Sem backend ou sem sessão não há nada para buscar: as telas não devem esperar.
  const hasRemoteData = Boolean(supabase) && (authLoading || Boolean(userId));
  const isDomainReady = useCallback(
    (domain: db.AppDataDomain) => !hasRemoteData || resolveDomainStatus(domainStatus, domain) === 'ready',
    [domainStatus, hasRemoteData],
  );

  const syncFromServer = useCallback(async (options?: RefreshFromServerOptions): Promise<void> => {
    await refreshFromServer(options);
  }, [refreshFromServer]);

  const actionsValue = React.useMemo<AppActionsContextValue>(() => ({
    dispatch: enhancedDispatch,
    createContent,
    updateContent,
    syncFromServer,
    ensureDataDomains: loadDomains,
    invalidateListCaches,
  }), [enhancedDispatch, createContent, updateContent, syncFromServer, loadDomains, invalidateListCaches]);

  const contextValue = React.useMemo(() => ({
    ...actionsValue,
    state,
    domainStatus,
    isDomainReady,
  }), [actionsValue, state, domainStatus, isDomainReady]);

  return (
    <AppStoreContext.Provider value={store}>
      <AppActionsContext.Provider value={actionsValue}>
        <AppContext.Provider value={contextValue}>
          {children}
        </AppContext.Provider>
      </AppActionsContext.Provider>
    </AppStoreContext.Provider>
  );
}

/** Assina apenas a fatia selecionada de `AppState` (compara com `Object.is`). */
export function useAppSelector<T>(selector: (state: AppState) => T): T {
  const store = React.useContext(AppStoreContext);
  if (!store) throw new Error('useAppSelector must be used within AppProvider');
  return React.useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(store.getState()),
  );
}

export function useAppActions(): AppActionsContextValue {
  const ctx = React.useContext(AppActionsContext);
  if (!ctx) throw new Error('useAppActions must be used within AppProvider');
  return ctx;
}

export function useAppContext() {
  const ctx = React.useContext(AppContext);
  if (!ctx) throw new Error('useAppContext must be used within AppProvider');
  return ctx;
}
