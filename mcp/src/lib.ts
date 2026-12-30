import {randomUUID} from 'node:crypto';
import type {CallToolResult} from '@modelcontextprotocol/sdk/types.js';
import {horaCurta, janelaDaHora, type TemaCatalogo} from './campos.ts';
import {livrosDoConteudo} from './editorial.ts';
import {avisarGravacoes} from './avisoSync.ts';
import {getSession, type Session} from './supabase.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export const CONTENT_STATUSES = ['Ideia', 'Roteiro', 'Revisado', 'Produção', 'Edição', 'Publicado'] as const;
export type ContentStatus = typeof CONTENT_STATUSES[number];

const LEGACY_STATUS: Record<string, ContentStatus> = {
  'Pronto para Gravar': 'Produção',
  Gravado: 'Edição',
  'A Editar': 'Edição',
  Editado: 'Edição',
  Programado: 'Edição',
  Postado: 'Publicado',
};

export function normalizeStatus(status: string | null | undefined): string {
  if (!status) return 'Roteiro';
  return LEGACY_STATUS[status] ?? status;
}

/** Posição no fluxo. Desconhecido fica antes de todas (-1). */
export function statusRank(status: string | null | undefined): number {
  return (CONTENT_STATUSES as readonly string[]).indexOf(normalizeStatus(status));
}

export function newId(): string {
  return randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function json(data: unknown): CallToolResult {
  return {content: [{type: 'text', text: JSON.stringify(data, null, 2)}]};
}

export function fail(message: string): CallToolResult {
  return {content: [{type: 'text', text: message}], isError: true};
}

/**
 * Envolve a ferramenta com login e transforma exceções em erro legível para o modelo.
 * No fim, avisa o app aberto do que foi gravado, para as telas recarregarem sozinhas.
 */
export function tool<A>(handler: (args: A, session: Session) => Promise<CallToolResult>) {
  return async (args: A): Promise<CallToolResult> => {
    try {
      const session = await getSession();
      try {
        return await handler(args, session);
      } finally {
        // Sem await: o aviso leva cerca de 0,7 s e não precisa segurar a resposta da ferramenta.
        // Em Supabase Edge Functions, EdgeRuntime.waitUntil garante que o envio termine após a resposta.
        const aviso = avisarGravacoes(session.client, session.userId);
        const edgeRuntime = (globalThis as {EdgeRuntime?: {waitUntil?: (p: Promise<unknown>) => void}}).EdgeRuntime;
        if (edgeRuntime?.waitUntil) edgeRuntime.waitUntil(aviso);
        else void aviso;
      }
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  };
}

export function check<T>(label: string, result: {data: T; error: {message?: string} | null}): T {
  if (result.error) throw new Error(`${label}: ${result.error.message ?? 'erro desconhecido no banco'}`);
  return result.data;
}

/** Coluna que o PostgREST ou o Postgres ainda não conhece. */
export function columnAbsence(error: {message?: string} | null): {column: string; table: string | null} | null {
  const message = error?.message ?? '';
  const schema = message.match(/'([a-z_]+)' column of '([a-z_]+)'/);
  if (schema) return {column: schema[1], table: schema[2]};
  const qualified = message.match(/column "?([a-z_]+)\.([a-z_]+)"? does not exist/i);
  if (qualified) return {column: qualified[2], table: qualified[1]};
  const quoted = message.match(/'([a-z_]+)' column/);
  if (quoted) return {column: quoted[1], table: null};
  const bare = message.match(/column "?([a-z_]+)"? does not exist/i);
  if (bare) return {column: bare[1], table: null};
  return null;
}

function stripListToken(list: string, column: string): string {
  return list
    .split(',')
    .map(part => part.trim())
    .filter(part => part && part !== column)
    .join(', ');
}

/** Tira uma coluna do select. Se a tabela for um embed, só mexe dentro dos parênteses dela. */
export function stripSelectColumn(select: string, column: string, table: string | null): string {
  if (table) {
    const match = select.match(new RegExp(`\\b${table}(?:![a-z]+)?\\(([^()]*)\\)`));
    if (match && match.index !== undefined) {
      const inner = stripListToken(match[1], column);
      const full = match[0];
      const replaced = full.replace(match[1], inner);
      return select.slice(0, match.index) + replaced + select.slice(match.index + full.length);
    }
  }
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  for (const char of select) {
    if (char === '(') depth += 1;
    if (char === ')') depth = Math.max(0, depth - 1);
    if (char === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts
    .map(part => part.trim())
    .filter(part => part && part !== column)
    .join(', ');
}

/**
 * O banco em produção pode estar atrás das migrations do repositório.
 * Remove do payload as colunas que o PostgREST ainda não conhece e tenta de novo.
 * Devolve os nomes que ficaram de fora.
 */
export async function writeCompat(
  label: string,
  payload: Row,
  run: (row: Row) => PromiseLike<{data?: unknown; error: {message?: string} | null}>,
): Promise<string[]> {
  let row = {...payload};
  const dropped: string[] = [];
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const {error} = await run(row);
    if (!error) return dropped;
    const missing = columnAbsence(error);
    if (missing && missing.column in row && !dropped.includes(missing.column)) {
      const {[missing.column]: _dropped, ...rest} = row;
      row = rest;
      dropped.push(missing.column);
      continue;
    }
    throw new Error(`${label}: ${error.message}`);
  }
  throw new Error(`${label}: muitas colunas ausentes no banco`);
}

type QueryResult<T> = {data: T; error: {message?: string} | null; count?: number | null};

/**
 * Select com as colunas da fase 1. Se o banco não tiver uma delas, repete sem ela
 * para a lista e o detalhe continuarem abrindo.
 */
export async function readCompat<T>(
  label: string,
  columns: string,
  run: (columns: string) => PromiseLike<QueryResult<T>>,
): Promise<{data: T; count: number | null; omitidas: string[]}> {
  let current = columns;
  const omitidas: string[] = [];
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const result = await run(current);
    if (!result.error) return {data: result.data, count: result.count ?? null, omitidas};
    const missing = columnAbsence(result.error);
    if (!missing || omitidas.includes(`${missing.table ?? ''}.${missing.column}`)) {
      throw new Error(`${label}: ${result.error.message ?? 'erro desconhecido no banco'}`);
    }
    const next = stripSelectColumn(current, missing.column, missing.table);
    if (next === current) throw new Error(`${label}: ${result.error.message ?? 'erro desconhecido no banco'}`);
    omitidas.push(`${missing.table ?? ''}.${missing.column}`);
    current = next;
  }
  throw new Error(`${label}: muitas colunas ausentes no banco`);
}

// ---------------------------------------------------------------------------
// Texto do roteiro: o editor do app grava HTML (TipTap).
// ---------------------------------------------------------------------------

const ENTITIES: Record<string, string> = {'&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#039;': "'", '&#39;': "'", '&nbsp;': ' '};

export function htmlToText(html: string | null | undefined): string {
  const value = html?.trim();
  if (!value) return '';
  return value
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<\/li>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h[1-6]|blockquote)>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|nbsp|#0?39);/g, entity => ENTITIES[entity] ?? entity)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/** Texto simples vira parágrafos; HTML recebido é mantido como está. */
export function textToHtml(value: string): string {
  const normalized = value.trim();
  if (!normalized) return '';
  if (/<([a-z][\w-]*)(?:\s[^>]*)?>/i.test(normalized)) return normalized;
  return normalized
    .split(/\n{2,}/)
    .map(paragraph => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

// ---------------------------------------------------------------------------
// Nomes de pilares, séries e plataformas para respostas legíveis.
// ---------------------------------------------------------------------------

export interface Lookups {
  platforms: Row[];
  pilares: Row[];
  series: Row[];
  platformName: (id: string) => string;
  pilarName: (id: string | null) => string | null;
  serieName: (id: string | null) => string | null;
}

let lookupsCache: {at: number; value: Lookups} | null = null;
const LOOKUPS_TTL_MS = 60_000;

export function invalidateLookups() {
  lookupsCache = null;
}

export async function loadLookups(session: Session): Promise<Lookups> {
  if (lookupsCache && Date.now() - lookupsCache.at < LOOKUPS_TTL_MS) return lookupsCache.value;
  const {client, userId} = session;
  const [platforms, pilares, series] = await Promise.all([
    client.from('platforms').select('*').or(`user_id.is.null,user_id.eq.${userId}`).order('nome'),
    client.from('pilares').select('*, pilar_plataformas(*)').eq('user_id', userId).is('deleted_at', null).order('nome'),
    client.from('series').select('*, serie_pilares(pilar_id), serie_plataformas(*)').eq('user_id', userId).is('deleted_at', null).order('name'),
  ]);
  const value: Lookups = {
    platforms: check('plataformas', platforms) ?? [],
    pilares: check('pilares', pilares) ?? [],
    series: check('séries', series) ?? [],
    platformName: id => value.platforms.find(p => p.id === id)?.nome ?? id,
    pilarName: id => (id ? value.pilares.find(p => p.id === id)?.nome ?? id : null),
    serieName: id => (id ? value.series.find(s => s.id === id)?.name ?? id : null),
  };
  lookupsCache = {at: Date.now(), value};
  return value;
}

function fold(value: string): string {
  return value.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

function resolveRef(rows: Row[], ref: string, nameKey: string, label: string): string {
  const byId = rows.find(row => row.id === ref);
  if (byId) return byId.id;
  const byName = rows.filter(row => fold(String(row[nameKey] ?? '')) === fold(ref));
  if (byName.length === 1) return byName[0].id;
  const options = rows.map(row => row[nameKey]).join(', ') || 'nenhum cadastrado';
  throw new Error(`${label} "${ref}" não encontrado. Opções: ${options}`);
}

/** Espelha src/features/library/lib/pilarDeItemDaBiblioteca.ts. */
const PILAR_DE_ITEM_DA_BIBLIOTECA = 'indicacao/resenha';

export function pilarIdDeItemDaBiblioteca(pilares: readonly Row[]): string | null {
  const bate = (row: Row) => fold(String(row.nome ?? '')).replace(/\s+/g, '') === PILAR_DE_ITEM_DA_BIBLIOTECA;
  const escolhido = pilares.find(row => row.ativo !== false && bate(row)) ?? pilares.find(bate);
  const id = escolhido?.id;
  return typeof id === 'string' && id ? id : null;
}

/** Aceita id ou nome (sem diferenciar acentos e maiúsculas). */
export function resolvePilar(lookups: Lookups, ref: string | null | undefined): string | null | undefined {
  if (ref === undefined || ref === null) return ref;
  return ref === '' ? null : resolveRef(lookups.pilares, ref, 'nome', 'Pilar');
}

export function resolveSerie(lookups: Lookups, ref: string | null | undefined): string | null | undefined {
  if (ref === undefined || ref === null) return ref;
  return ref === '' ? null : resolveRef(lookups.series, ref, 'name', 'Série');
}

export function resolvePlatform(lookups: Lookups, ref: string): string {
  return resolveRef(lookups.platforms.filter(p => p.ativo !== false), ref, 'nome', 'Plataforma');
}

// ---------------------------------------------------------------------------
// Função editorial (substituiu o funil topo/meio/fundo).
// Espelha src/features/editorial/lib/funcoes.ts do app.
// ---------------------------------------------------------------------------

import {
  FUNCOES,
  FUNCOES_DA_GRADE,
  FUNCAO_LABELS,
  FUNIL_DA_FUNCAO,
  contaNaGradePadrao,
  isFuncaoEditorial,
} from '../../src/features/editorial/lib/funcoes.ts';
import {estaProntoParaPublicar} from '../../src/features/editorial/lib/estoque.ts';

export {FUNCOES, FUNCOES_DA_GRADE, FUNCAO_LABELS, FUNIL_DA_FUNCAO, contaNaGradePadrao};
export type Funcao = (typeof FUNCOES)[number];

export function isFuncao(value: unknown): value is Funcao {
  return isFuncaoEditorial(value);
}

/** Data local de hoje no fuso editorial (America/Sao_Paulo), formato AAAA-MM-DD. */
export function todaySaoPaulo(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo'}).format(now);
}

/** Só uma função concreta é herdável; `varia` e vazio não passam valor ao roteiro. */
export function funcaoHerdavel(serie: Row | null | undefined): Funcao | null {
  const padrao = serie?.funcao_padrao;
  return isFuncao(padrao) ? padrao : null;
}

/** Sobe parent_id até achar função herdável (pula famílias; `varia` para a subida). */
export function funcaoHerdavelNaCadeia(
  serieId: string | null | undefined,
  series: readonly Row[],
): Funcao | null {
  if (!serieId) return null;
  const porId = new Map(series.map(item => [String(item.id), item]));
  let cursor: string | null = serieId;
  const vistos = new Set<string>();
  while (cursor && !vistos.has(cursor)) {
    vistos.add(cursor);
    const serie = porId.get(cursor);
    if (!serie) return null;
    if (serie.tipo_agrupamento !== 'familia') {
      if (serie.funcao_padrao === 'varia') return null;
      const herdavel = funcaoHerdavel(serie);
      if (herdavel) return herdavel;
    }
    cursor = typeof serie.parent_id === 'string' && serie.parent_id ? serie.parent_id : null;
  }
  return null;
}

/** Pilar direto de uma série: `pilar_principal_id` tem prioridade sobre `serie_pilares[0]`. */
function pilarDiretoDaSerie(serie: Row | null | undefined): string | null {
  if (!serie) return null;
  if (typeof serie.pilar_principal_id === 'string' && serie.pilar_principal_id) {
    return serie.pilar_principal_id;
  }
  const primeiro = Array.isArray(serie.serie_pilares) ? serie.serie_pilares[0]?.pilar_id : null;
  return typeof primeiro === 'string' && primeiro ? primeiro : null;
}

/** Sobe parent_id até achar pilar herdável (pula famílias; `sem_pilar = true` para a subida). */
export function pilarHerdadoNaCadeia(
  serieId: string | null | undefined,
  series: readonly Row[],
): string | null {
  if (!serieId) return null;
  const porId = new Map(series.map(item => [String(item.id), item]));
  let cursor: string | null = serieId;
  const vistos = new Set<string>();
  while (cursor && !vistos.has(cursor)) {
    vistos.add(cursor);
    const serie = porId.get(cursor);
    if (!serie) return null;
    if (serie.tipo_agrupamento !== 'familia') {
      if (serie.sem_pilar === true) return null;
      const pilar = pilarDiretoDaSerie(serie);
      if (pilar) return pilar;
    }
    cursor = typeof serie.parent_id === 'string' && serie.parent_id ? serie.parent_id : null;
  }
  return null;
}

/** Pilar efetivo do conteúdo: respeita escolha manual, `nenhuma`, congelamento e herança em cadeia. */
export function pilarEfetivo(row: Row, lookups: Lookups): {
  pilar_id: string | null;
  pilar: string | null;
  pilar_origem: string;
} {
  const congelada = Boolean(row.classificacao_congelada_em);
  const stored = typeof row.pilar_id === 'string' && row.pilar_id ? row.pilar_id : null;
  const origem: string = typeof row.pilar_origem === 'string' && row.pilar_origem
    ? row.pilar_origem
    : (stored ? 'escolhida' : 'herdada');
  if (origem === 'nenhuma') return {pilar_id: null, pilar: null, pilar_origem: 'nenhuma'};
  if (origem === 'escolhida') return {pilar_id: stored, pilar: lookups.pilarName(stored), pilar_origem: 'escolhida'};
  if (congelada) {
    return {pilar_id: stored, pilar: lookups.pilarName(stored), pilar_origem: origem};
  }
  const herdado = pilarHerdadoNaCadeia(
    typeof row.series_id === 'string' ? row.series_id : null,
    lookups.series,
  );
  const resolvido = herdado ?? stored;
  return {pilar_id: resolvido, pilar: lookups.pilarName(resolvido), pilar_origem: resolvido ? origem : 'indefinida'};
}

/**
 * Função efetiva. Enquanto não congela (ao postar), origem `herdada` lê a série;
 * congelada, vale o valor copiado no conteúdo.
 */
export function funcaoEfetiva(row: Row, lookups: Lookups) {
  const congelada = Boolean(row.classificacao_congelada_em);
  const stored = isFuncao(row.funcao) ? row.funcao : null;
  const origem: string = row.funcao_origem ?? (stored ? 'escolhida' : 'indefinida');
  let funcao: Funcao | null = stored;
  if (!congelada && origem === 'herdada') {
    funcao = funcaoHerdavelNaCadeia(
      typeof row.series_id === 'string' ? row.series_id : null,
      lookups.series,
    );
  } else if (origem === 'nenhuma' || origem === 'indefinida') {
    funcao = null;
  }
  return {
    funcao,
    funcao_rotulo: funcao ? FUNCAO_LABELS[funcao] : null,
    etapa_funil: funcao ? FUNIL_DA_FUNCAO[funcao] ?? 'fora' : null,
    funcao_origem: origem,
    classificacao_congelada: congelada,
  };
}

// ---------------------------------------------------------------------------
// Formato de saída dos conteúdos
// ---------------------------------------------------------------------------

export const CONTENT_LIST_COLUMNS = [
  'id', 'title', 'status', 'series_id', 'pilar_id', 'pilar_origem', 'formato_visual', 'energia_necessaria',
  'funcao', 'funcao_origem', 'classificacao_congelada_em', 'conta_na_grade', 'conta_na_grade_origem',
  'legenda_base', 'link',
  'publish_date', 'publish_time', 'recording_date', 'recording_time', 'recorded_at', 'posted_at', 'tags',
  'edicao_concluida_em', 'edicao_dispensada',
  'origem_conteudo_id', 'tipo_derivacao', 'depende_da_origem', 'versao_vigente',
  'status_entered_at',
  'biblioteca_item_id', 'livro_ids', 'archived_at', 'deleted_at', 'created_at', 'updated_at',
  'content_plataformas(id, platform_id, publish_date, publish_time, publication_kind, formato_publicacao, status, post_url, post_codigo, legenda_propria, conta_na_grade)',
].join(', ');

export function displayStatus(row: Row, hoje: string = todaySaoPaulo()): string {
  const status = normalizeStatus(row.status);
  if (status === 'Publicado' || row.posted_at) return 'Publicado';
  if (row.publish_date && row.publish_date > hoje) return 'Programado';
  return status;
}

export function contentSummary(row: Row, lookups: Lookups) {
  const pilarRes = pilarEfetivo(row, lookups);
  const pronto = estaProntoParaPublicar({
    status: normalizeStatus(row.status),
    formatoVisual: row.formato_visual ?? null,
    writingMode: row.writing_mode ?? null,
    recordedAt: row.recorded_at ?? null,
    postedAt: row.posted_at ?? null,
    edicaoConcluidaEm: row.edicao_concluida_em ?? null,
    edicaoDispensada: row.edicao_dispensada === true,
  });
  return {
    id: row.id,
    titulo: row.title,
    status: normalizeStatus(row.status),
    status_exibido: displayStatus(row),
    pilar: pilarRes.pilar,
    pilar_origem: pilarRes.pilar_origem,
    serie: lookups.serieName(row.series_id),
    formato: row.formato_visual ?? null,
    energia: row.energia_necessaria ?? null,
    ...funcaoEfetiva(row, lookups),
    conta_na_grade: row.conta_na_grade !== false,
    conta_na_grade_origem: row.conta_na_grade_origem ?? 'regra',
    legenda_base: row.legenda_base ?? null,
    data_publicacao: row.publish_date ?? null,
    hora_publicacao: horaCurta(row.publish_time),
    janela: janelaDaHora(row.publish_time),
    data_gravacao: row.recording_date ?? null,
    hora_gravacao: horaCurta(row.recording_time),
    gravado_em: row.recorded_at ?? null,
    edicao_concluida_em: row.edicao_concluida_em ?? null,
    pronto_para_publicar: pronto,
    postado_em: row.posted_at ?? null,
    origem_conteudo_id: row.origem_conteudo_id ?? null,
    tipo_derivacao: row.tipo_derivacao ?? null,
    depende_da_origem: row.depende_da_origem === true,
    versao_vigente: row.versao_vigente !== false,
    tags: row.tags ?? [],
    biblioteca_item_id: row.biblioteca_item_id ?? null,
    livro_ids: livrosDoConteudo(row),
    ...(Array.isArray(row.temas)
      ? {
        temas: (row.temas as TemaCatalogo[]).map(tema => tema.nome),
        tema_ids: (row.temas as TemaCatalogo[]).map(tema => tema.id),
      }
      : {}),
    arquivado: Boolean(row.archived_at),
    na_lixeira: Boolean(row.deleted_at),
    plataformas: (row.content_plataformas ?? []).map((p: Row) => ({
      plataforma: lookups.platformName(p.platform_id),
      data: p.publish_date ?? null,
      hora: p.publish_time ?? null,
      tipo: p.publication_kind ?? 'post',
      status: p.status ?? null,
      conta_na_grade: p.conta_na_grade === false ? false : true,
      link_do_post: p.post_url ?? null,
    })),
    atualizado_em: row.updated_at,
  };
}
