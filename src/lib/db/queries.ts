import { dataCache } from '../dataCache.ts';
import { livroIdsEfetivos } from '../livroIds.ts';
import { supabase } from '../supabase.ts';
import { CONTENT_STATUS } from '../../features/contents/lib/contentPipeline.ts';
import type { BibliotecaItem, Content } from '../databaseTypes.ts';
import { isMissingLivroIdsColumn, isMissingNamedColumn, type Row } from './helpers.ts';
import {
  assertQuerySuccess,
  mapContentWithPlatforms,
  mp,
  POSTED_CONTENT_STATUS_FILTER,
  runContentScheduleSelect,
  withTemaIds,
} from './mappers.ts';
import {
  isMissingCreationColumn,
  isMissingEdicaoColumns,
  isMissingFuncaoColumns,
  isMissingPostedAtColumn,
  isMissingPublicacaoColumns,
  isMissingPublicationKindColumn,
  isMissingPublishTimeColumn,
  isMissingRecordingTimeColumn,
  isMissingWritingNotesColumn,
} from './schemaGuards.ts';

const CONTENT_LIST_SORT_COLUMNS: Record<string, string> = {
  createdAt: 'created_at',
  title: 'title',
  status: 'status',
  updatedAt: 'updated_at',
};

export type PaginatedResult<T> = {
  items: T[];
  total: number;
};

export type ContentsListQuery = {
  page: number;
  pageSize: number;
  listMode: 'editorial' | 'published' | 'all';
  status?: string;
  seriesId?: string;
  pilarId?: string;
  search?: string;
  sortField?: string;
  sortDirection?: 'asc' | 'desc';
  archiveMode?: 'active' | 'archived' | 'all';
};

export type BibliotecaListQuery = {
  page: number;
  pageSize: number;
  tipo?: string;
  status?: string;
  /** Um dos status da lista (a fase da obra: "Lendo" também acha "Consumindo"). */
  statusIn?: readonly string[];
  genero?: string;
  /** Todos | sem | com */
  capa?: string;
  /** Quando true, traz apenas obras sem data de conclusão (`data_fim IS NULL`). */
  semData?: boolean;
  /** Quando true, traz apenas obras sem avaliação (`avaliacao IS NULL`). */
  semAvaliacao?: boolean;
  search?: string;
  sortValue?: string;
};

export async function fetchContentsPage(
  userId: string,
  query: ContentsListQuery,
): Promise<PaginatedResult<Content>> {
  const client = supabase;
  if (!client) return { items: [], total: 0 };

  const from = (query.page - 1) * query.pageSize;
  const to = from + query.pageSize - 1;
  const sortColumn = CONTENT_LIST_SORT_COLUMNS[query.sortField || 'createdAt'] || 'created_at';
  const ascending = query.sortDirection === 'asc';

  const buildPageRequest = (select: string, includeArchiveFilter = true) => {
    let pageRequest = client
      .from('contents')
      .select(select, { count: 'exact' })
      .eq('user_id', userId)
      .is('deleted_at', null);

    if (includeArchiveFilter && query.archiveMode !== 'all') {
      pageRequest = query.archiveMode === 'archived'
        ? pageRequest.not('archived_at', 'is', null)
        : pageRequest.is('archived_at', null);
    }

    if (query.listMode === 'published') {
      pageRequest = pageRequest.filter('status', 'in', POSTED_CONTENT_STATUS_FILTER);
    } else if (query.listMode === 'editorial') {
      pageRequest = pageRequest.not('status', 'in', POSTED_CONTENT_STATUS_FILTER);
    }

    if (query.status && query.status !== 'Todos') {
      pageRequest = pageRequest.eq('status', query.status);
    }

    if (query.seriesId && query.seriesId !== 'Todas') {
      pageRequest = pageRequest.eq('series_id', query.seriesId);
    }

    if (query.pilarId && query.pilarId !== 'Todos') {
      pageRequest = pageRequest.eq('pilar_id', query.pilarId);
    }

    const normalizedSearch = query.search?.trim();
    if (normalizedSearch) {
      pageRequest = pageRequest.or(`title.ilike.%${normalizedSearch}%,notes.ilike.%${normalizedSearch}%`);
    }

    return pageRequest.order(sortColumn, { ascending }).range(from, to);
  };

  let result = await runContentScheduleSelect<Row[]>(
    'contents page fetch',
    select => buildPageRequest(select),
  );
  if (result.error && isMissingCreationColumn(result.error)) {
    if (query.archiveMode === 'archived') {
      return {items: [], total: 0};
    }
    result = await runContentScheduleSelect<Row[]>(
      'contents page fetch',
      select => buildPageRequest(select, false),
    );
  }

  const rows = assertQuerySuccess('contents page fetch', result) || [];

  return {
    items: await withTemaIds(rows.map((row: Row) => mapContentWithPlatforms(row))),
    total: result.count ?? rows.length,
  };
}

export async function fetchArchivedContents(userId: string): Promise<Content[]> {
  const client = supabase;
  if (!client) return [];

  const contentsResult = await runContentScheduleSelect<Row[]>(
    'archived contents fetch',
    select => client
      .from('contents')
      .select(select)
      .eq('user_id', userId)
      .is('deleted_at', null)
      .not('archived_at', 'is', null)
      .order('updated_at', {ascending: false}),
  );

  if (contentsResult.error) {
    if (isMissingCreationColumn(contentsResult.error)) return [];
    throw new Error(`archived contents fetch: ${contentsResult.error.message}`);
  }

  return withTemaIds((contentsResult.data || []).map(
    (row: Row) => mapContentWithPlatforms(row),
  ));
}

export async function fetchDeletedContents(userId: string): Promise<Content[]> {
  const client = supabase;
  if (!client) return [];

  const contentsResult = await runContentScheduleSelect<Row[]>(
    'deleted contents fetch',
    select => client
      .from('contents')
      .select(select)
      .eq('user_id', userId)
      .not('deleted_at', 'is', null)
      .order('deleted_at', {ascending: false}),
  );

  if (contentsResult.error) {
    throw new Error(`deleted contents fetch: ${contentsResult.error.message}`);
  }

  return withTemaIds((contentsResult.data || []).map(
    (row: Row) => mapContentWithPlatforms(row),
  ));
}

export async function fetchContentsByIds(
  userId: string,
  ids: readonly string[],
  options?: {includeDeleted?: boolean},
): Promise<Content[]> {
  if (!supabase || ids.length === 0) return [];

  const uniqueIds = [...new Set(ids)];
  let contentsQuery = supabase
    .from('contents')
    .select('*, content_plataformas(*)')
    .eq('user_id', userId)
    .in('id', uniqueIds);

  if (!options?.includeDeleted) {
    contentsQuery = contentsQuery.is('deleted_at', null);
  }

  const contentsResult = await contentsQuery;
  const rows = assertQuerySuccess('contents by ids fetch', contentsResult) || [];

  return withTemaIds(rows.map((row: Row) => mapContentWithPlatforms(row)));
}

export async function fetchContentStatusCounts(
  userId: string,
  query: Pick<ContentsListQuery, 'listMode' | 'seriesId' | 'pilarId' | 'search'>,
): Promise<Record<string, number>> {
  if (!supabase) return { Todos: 0 };

  const cacheKey = `stats:content-status-counts:${userId}:${JSON.stringify(query)}`;
  if (dataCache.isValueFresh(cacheKey)) {
    const cached = dataCache.getValue<Record<string, number>>(cacheKey);
    if (cached) return cached;
  }

  const { data, error } = await supabase.rpc('get_content_status_counts', {
    p_list_mode: query.listMode,
    p_series_id: query.seriesId && query.seriesId !== 'Todas' ? query.seriesId : null,
    p_pilar_id: query.pilarId && query.pilarId !== 'Todos' ? query.pilarId : null,
    p_search: query.search?.trim() || null,
  });

  if (error || !data || typeof data !== 'object') return { Todos: 0 };

  const counts = data as Record<string, number>;
  dataCache.setValue(cacheKey, counts);
  return counts;
}

export async function fetchContentStats(userId: string): Promise<{ editorialCount: number; postedCount: number; libraryCount: number }> {
  if (!supabase) return { editorialCount: 0, postedCount: 0, libraryCount: 0 };
  const client = supabase;

  const runContentCount = (
    mode: 'editorial' | 'published',
    includeArchiveFilter: boolean,
    includePostedAt: boolean,
  ) => {
    let query = client
      .from('contents')
      // Contador do menu: 'estimated' é exato em tabela pequena e usa a estimativa do planner nas grandes.
      .select('id', {count: 'estimated', head: true})
      .eq('user_id', userId)
      .is('deleted_at', null);
    if (includeArchiveFilter) {
      query = query.is('archived_at', null);
    }
    if (mode === 'published') {
      return includePostedAt
        ? query.or(`status.in.${POSTED_CONTENT_STATUS_FILTER},posted_at.not.is.null`)
        : query.filter('status', 'in', POSTED_CONTENT_STATUS_FILTER);
    }
    return includePostedAt
      ? query.is('posted_at', null).not('status', 'in', POSTED_CONTENT_STATUS_FILTER)
      : query.not('status', 'in', POSTED_CONTENT_STATUS_FILTER);
  };

  const runContentCounts = async () => {
    let includeArchiveFilter = true;
    let includePostedAt = true;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const results = await Promise.all([
        runContentCount('editorial', includeArchiveFilter, includePostedAt),
        runContentCount('published', includeArchiveFilter, includePostedAt),
      ]);
      const error = results[0].error || results[1].error;
      if (!error) return results;
      if (includePostedAt && isMissingPostedAtColumn(error)) {
        includePostedAt = false;
        continue;
      }
      if (includeArchiveFilter && isMissingCreationColumn(error)) {
        includeArchiveFilter = false;
        continue;
      }
      return results;
    }

    return Promise.all([
      runContentCount('editorial', false, false),
      runContentCount('published', false, false),
    ]);
  };

  const [[editorialResult, postedResult], libraryResult] = await Promise.all([
    runContentCounts(),
    supabase
      .from('biblioteca_items')
      .select('id', { count: 'estimated', head: true })
      .eq('user_id', userId)
      .is('deleted_at', null),
  ]);

  if (editorialResult.error) throw new Error(`editorial count: ${editorialResult.error.message}`);
  if (postedResult.error) throw new Error(`posted count: ${postedResult.error.message}`);
  if (libraryResult.error) throw new Error(`library count: ${libraryResult.error.message}`);

  return {
    editorialCount: editorialResult.count ?? 0,
    postedCount: postedResult.count ?? 0,
    libraryCount: libraryResult.count ?? 0,
  };
}

export async function fetchBibliotecaPage(
  userId: string,
  query: BibliotecaListQuery,
): Promise<PaginatedResult<BibliotecaItem>> {
  if (!supabase) return { items: [], total: 0 };

  const from = (query.page - 1) * query.pageSize;
  const to = from + query.pageSize - 1;
  const generoFilter = Boolean(query.genero && query.genero !== 'Todos');

  let request = supabase
    .from('biblioteca_items')
    .select(
      generoFilter
        ? '*, item_generos!inner(genero_id, biblioteca_generos!inner(nome))'
        : '*, item_generos(genero_id, biblioteca_generos(nome))',
      { count: 'exact' },
    )
    .eq('user_id', userId)
    .is('deleted_at', null);

  if (query.tipo && query.tipo !== 'Todos') {
    request = request.eq('tipo', query.tipo);
  }

  if (query.status && query.status !== 'Todos') {
    request = request.eq('status', query.status);
  }

  if (query.statusIn?.length) {
    request = request.in('status', [...query.statusIn]);
  }

  if (generoFilter) {
    request = request.eq('item_generos.biblioteca_generos.nome', query.genero);
  }

  if (query.capa === 'sem') {
    request = request.is('capa_url', null);
  } else if (query.capa === 'com') {
    request = request.not('capa_url', 'is', null);
  }

  if (query.semData) {
    request = request.is('data_fim', null);
  }

  if (query.semAvaliacao) {
    request = request.is('avaliacao', null);
  }

  const normalizedSearch = query.search?.trim();
  if (normalizedSearch) {
    request = request.or(`titulo.ilike.%${normalizedSearch}%,autor_diretor.ilike.%${normalizedSearch}%`);
  }

  switch (query.sortValue) {
    case 'titulo:asc':
      request = request.order('titulo', { ascending: true });
      break;
    case 'autor:asc':
      request = request.order('autor_diretor', { ascending: true });
      break;
    case 'status:asc':
      request = request.order('status', { ascending: true });
      break;
    // Sem nota ou sem data de fim vão para o fim da lista.
    case 'nota:desc':
      request = request
        .order('avaliacao', { ascending: false, nullsFirst: false })
        .order('updated_at', { ascending: false });
      break;
    case 'fim:desc':
      request = request
        .order('data_fim', { ascending: false, nullsFirst: false })
        .order('updated_at', { ascending: false });
      break;
    case 'recentes':
    default:
      request = request.order('updated_at', { ascending: false });
      break;
  }

  const result = await request.range(from, to);
  const rows = assertQuerySuccess('biblioteca page fetch', result) || [];

  return {
    items: rows.map((row: Row) => mp.bibliotecaItem({ ...row, anotacoes: [] })),
    total: result.count ?? rows.length,
  };
}

export async function fetchBibliotecaContentCounts(userId: string): Promise<Map<string, number>> {
  if (!supabase) return new Map();

  const cacheKey = `stats:biblioteca-content-counts:${userId}`;
  if (dataCache.isValueFresh(cacheKey)) {
    const cached = dataCache.getValue<Map<string, number>>(cacheKey);
    if (cached) return cached;
  }

  const withList = await supabase
    .from('contents')
    .select('biblioteca_item_id, livro_ids')
    .eq('user_id', userId)
    .is('deleted_at', null);

  let rows: Row[] = [];
  if (!withList.error) {
    rows = withList.data || [];
  } else if (isMissingLivroIdsColumn(withList.error)) {
    rows = assertQuerySuccess(
      'biblioteca content counts fetch',
      await supabase
        .from('contents')
        .select('biblioteca_item_id')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .not('biblioteca_item_id', 'is', null),
    ) || [];
  } else {
    throw new Error(`biblioteca content counts fetch: ${withList.error.message}`);
  }

  const counts = new Map<string, number>();
  for (const row of rows) {
    for (const itemId of livroIdsEfetivos({
      livroIds: Array.isArray(row.livro_ids) ? row.livro_ids.filter((id: unknown): id is string => typeof id === 'string') : undefined,
      bibliotecaItemId: typeof row.biblioteca_item_id === 'string' ? row.biblioteca_item_id : null,
    })) {
      counts.set(itemId, (counts.get(itemId) || 0) + 1);
    }
  }

  dataCache.setValue(cacheKey, counts);
  return counts;
}

export async function fetchBibliotecaItemById(userId: string, itemId: string): Promise<BibliotecaItem | null> {
  if (!supabase) return null;

  const row = assertQuerySuccess(
    'biblioteca item fetch',
    await supabase
      .from('biblioteca_items')
      .select('*, item_generos(genero_id, biblioteca_generos(nome)), anotacoes(*)')
      .eq('user_id', userId)
      .eq('id', itemId)
      .is('deleted_at', null)
      .maybeSingle(),
  );

  return row ? mp.bibliotecaItem(row) : null;
}
