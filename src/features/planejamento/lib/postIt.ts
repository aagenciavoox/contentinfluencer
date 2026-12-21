import type {Content, FuncaoEditorial, FuncaoPadraoSerie, PostItOrigem, RedeSocial} from '../../../lib/databaseTypes.ts';
import {mesmasRedes, normalizarRedesPostIt} from './redesPostIt.ts';
import {generateUUID} from '../../../utils/uuid.ts';
import {CONTENT_STATUS, isWritingStatus, normalizeContentStatus} from '../../contents/lib/contentPipeline.ts';
import {comModoDaEscolha} from '../../contents/lib/creationContent.ts';
import {createContentDraft} from '../../contents/lib/createContentDraft.ts';
import {type ContaRef, type RedeDoFiltro} from '../../contas/lib/contas.ts';
import {criarPublicacoesDasRedes} from '../../editorial/lib/focoTemporada.ts';
import {aplicarEscolhasHerdadas} from '../../editorial/lib/escolhasSerie.ts';
import {contaNaGradePadrao} from '../../editorial/lib/funcoes.ts';
import {objetivoHerdadoDaSerie, pilarHerdadoDaSerie, type SerieClassificacao} from '../../editorial/lib/herancaSerie.ts';

/** Nota de planejamento. Existe antes da ideia e não é um Content. */
export interface PlanejamentoPostIt {
  id: string;
  userId: string;
  texto: string;
  /** yyyy-MM-dd. Null fica na pilha ao lado do mês. */
  date: string | null;
  /** Ideia ou roteiro ligado. O dia do post-it é rascunho; o Calendário usa a data do roteiro. */
  contentId: string | null;
  /**
   * Série, pilar e objetivo do espaço, anotados antes de ter conteúdo.
   * Com conteúdo ligado, a contagem usa os do conteúdo.
   */
  serieId?: string | null;
  pilarId?: string | null;
  objetivo?: FuncaoEditorial | null;
  /** Redes onde vai sair. Só a plataforma, sem conta. */
  redes?: RedeDoFiltro[];
  /** Contas onde vai sair. Vazio = só a rede: a reserva não cobre meta de uma conta. */
  contaIds?: string[];
  /** true/false manda; null herda do texto. */
  pautaDefinida?: boolean | null;
  /** true fixa o espaço durante recálculos automáticos de sugestão de grade. */
  fixado?: boolean;
  /** Origem da decisão na grade: manual (protegida por padrão), sugestao ou compromisso. */
  origem?: PostItOrigem | null;
  /** Posição dentro do dia. Sem número, fica na ordem em que foi criado. */
  ordem?: number | null;
  createdAt: string;
  updatedAt: string;
}

export type PostItTarget = 'ideia' | 'roteiro';

export type PostItTransformResult =
  | {
      ok: true;
      mode: 'create' | 'update';
      content: Content;
      /** O mesmo post-it, agora ligado ao roteiro. Não se apaga na transformação. */
      postIt: PlanejamentoPostIt;
      openScript: boolean;
    }
  | {
      ok: false;
      reason: 'conteudo-ausente' | 'nao-vira-ideia';
    };

function nowIso(now?: string): string {
  return now ?? new Date().toISOString();
}

function dayKey(date: string | null | undefined): string | null {
  if (!date) return null;
  return date.slice(0, 10);
}

export function createEmptyPostIt(input: {
  id?: string;
  texto?: string;
  date?: string | null;
  serieId?: string | null;
  pilarId?: string | null;
  objetivo?: FuncaoEditorial | null;
  redes?: readonly RedeSocial[] | null;
  now?: string;
} = {}): PlanejamentoPostIt {
  const now = nowIso(input.now);
  return {
    id: input.id ?? generateUUID(),
    userId: '',
    texto: input.texto ?? '',
    date: dayKey(input.date),
    contentId: null,
    serieId: input.serieId ?? null,
    pilarId: input.pilarId ?? null,
    objetivo: input.objetivo ?? null,
    redes: normalizarRedesPostIt(input.redes ?? []),
    createdAt: now,
    updatedAt: now,
  };
}

/** Ideia, Roteiro, Produção ou Edição. Publicado já saiu e não ocupa espaço novo. */
export function canPullContent(content: Content): boolean {
  if (content.deletedAt || content.archivedAt || content.postedAt) return false;
  const status = normalizeContentStatus(content.status);
  return status === CONTENT_STATUS.IDEIA
    || isWritingStatus(status)
    || status === CONTENT_STATUS.PRODUCAO
    || status === CONTENT_STATUS.EDICAO;
}

/**
 * Liga um conteúdo que já existe a um post-it que já existe: o espaço planejado ganha conteúdo.
 * Não muda o status nem a data do Calendário.
 * Recusa conteúdo já ligado a outro post-it.
 */
export function encaixarConteudo(input: {
  postIts: readonly PlanejamentoPostIt[];
  postItId: string;
  content: Content;
  now?: string;
}): {ok: true; postIt: PlanejamentoPostIt} | {ok: false; reason: 'post-it-ausente' | 'nao-encaixa' | 'ja-ligado'} {
  const postIt = input.postIts.find(item => item.id === input.postItId);
  if (!postIt) return {ok: false, reason: 'post-it-ausente'};
  if (!canPullContent(input.content)) return {ok: false, reason: 'nao-encaixa'};
  const outro = input.postIts.find(item => item.id !== postIt.id && item.contentId === input.content.id);
  if (outro) return {ok: false, reason: 'ja-ligado'};
  return {ok: true, postIt: {...postIt, contentId: input.content.id, updatedAt: nowIso(input.now)}};
}

/**
 * Puxa uma ideia, um roteiro ou um conteúdo em Produção para o dia (ou para a pilha).
 * O Content devolvido é o mesmo objeto. A data do Calendário não muda.
 */
export function pullExistingContent(input: {
  postIts: readonly PlanejamentoPostIt[];
  content: Content;
  date?: string | null;
  id?: string;
  now?: string;
}): {postIts: PlanejamentoPostIt[]; content: Content; pulled: boolean} {
  if (!canPullContent(input.content)) {
    return {postIts: [...input.postIts], content: input.content, pulled: false};
  }

  const existing = input.postIts.find(postIt => postIt.contentId === input.content.id);
  if (existing) {
    return {postIts: [...input.postIts], content: input.content, pulled: false};
  }

  const now = nowIso(input.now);
  const date = dayKey(input.date);

  return {
    postIts: [
      ...input.postIts,
      {
        ...createEmptyPostIt({id: input.id, date, now}),
        contentId: input.content.id,
      },
    ],
    content: input.content,
    pulled: true,
  };
}

export function movePostIt(
  postIt: PlanejamentoPostIt,
  date: string | null,
  now?: string,
): PlanejamentoPostIt {
  const dia = dayKey(date);
  const mudouDia = dia !== (postIt.date ?? null);
  return {...postIt, date: dia, ...(mudouDia ? {ordem: null} : {}), updatedAt: nowIso(now)};
}

/** Sem ordem gravada, o dia segue a criação. */
export function compararOrdemNoDia(
  a: Pick<PlanejamentoPostIt, 'id' | 'createdAt' | 'ordem'>,
  b: Pick<PlanejamentoPostIt, 'id' | 'createdAt' | 'ordem'>,
): number {
  const ao = typeof a.ordem === 'number' ? a.ordem : Number.POSITIVE_INFINITY;
  const bo = typeof b.ordem === 'number' ? b.ordem : Number.POSITIVE_INFINITY;
  if (ao !== bo) return ao - bo;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Tira os post-its arrastados e encaixa antes ou depois do alvo.
 * A lista volta numerada; quem já estava naquela posição não é regravado.
 */
export function encaixarPostIts(
  dia: readonly PlanejamentoPostIt[],
  ids: readonly string[],
  alvoId: string,
  antes: boolean,
  now?: string,
): PlanejamentoPostIt[] {
  const ordemAtual = [...dia].sort(compararOrdemNoDia);
  const movendo = new Set(ids);
  if (movendo.size === 0 || (movendo.size === 1 && movendo.has(alvoId))) return ordemAtual;
  const bloco = ordemAtual.filter(item => movendo.has(item.id));
  if (bloco.length === 0) return ordemAtual;
  const resto = ordemAtual.filter(item => !movendo.has(item.id));
  let indice = resto.findIndex(item => item.id === alvoId);
  if (indice < 0) indice = resto.length;
  else if (!antes) indice += 1;
  const proxima = [...resto.slice(0, indice), ...bloco, ...resto.slice(indice)];
  if (proxima.every((item, i) => item.id === ordemAtual[i]?.id)) return ordemAtual;
  const gravadoEm = nowIso(now);
  return proxima.map((item, ordem) => item.ordem === ordem ? item : {...item, ordem, updatedAt: gravadoEm});
}

export function updatePostItText(
  postIt: PlanejamentoPostIt,
  texto: string,
  now?: string,
): PlanejamentoPostIt {
  return {...postIt, texto, updatedAt: nowIso(now)};
}

export interface PostItEdit {
  texto: string;
  date: string | null;
  /** Ausente não mexe no valor gravado. */
  serieId?: string | null;
  pilarId?: string | null;
  objetivo?: FuncaoEditorial | null;
  redes?: RedeDoFiltro[];
}

export function postItEditDraft(postIt: PlanejamentoPostIt): PostItEdit {
  return {
    texto: postIt.texto,
    date: postIt.date,
    serieId: postIt.serieId ?? null,
    pilarId: postIt.pilarId ?? null,
    objetivo: postIt.objetivo ?? null,
    redes: normalizarRedesPostIt(postIt.redes ?? []),
  };
}

/**
 * Escolher a série preenche pilar e objetivo que ainda estão vazios, como no roteiro:
 * com a lista de séries, quadro sem pilar ou objetivo próprio herda da série acima.
 * O que já foi escolhido não muda.
 */
export function escolherSerieNoPostIt(
  edit: PostItEdit,
  serie: {
    id: string;
    funcaoPadrao?: FuncaoPadraoSerie | null;
    pilarPrincipalId?: string | null;
    pilarIds?: readonly string[] | null;
  } | null,
  series: readonly SerieClassificacao[] = [],
): PostItEdit {
  if (!serie) return {...edit, serieId: null};
  const cadeia = series.some(item => item.id === serie.id) ? series : [serie, ...series];
  return {
    ...edit,
    serieId: serie.id,
    pilarId: edit.pilarId || pilarHerdadoDaSerie(serie.id, cadeia),
    objetivo: edit.objetivo ?? objetivoHerdadoDaSerie(serie.id, cadeia),
  };
}

/** Grava texto, dia e classificação do post-it. O conteúdo puxado não muda. */
export function savePostItEdit(
  postIt: PlanejamentoPostIt,
  edit: PostItEdit,
  now?: string,
): PlanejamentoPostIt {
  const comTexto = movePostIt(updatePostItText(postIt, edit.texto, now), edit.date, now);
  return {
    ...comTexto,
    ...('serieId' in edit ? {serieId: edit.serieId ?? null} : {}),
    ...('pilarId' in edit ? {pilarId: edit.pilarId ?? null} : {}),
    ...('objetivo' in edit ? {objetivo: edit.objetivo ?? null} : {}),
    ...('redes' in edit ? {redes: normalizarRedesPostIt(edit.redes ?? [])} : {}),
  };
}

/** Mudou algo que precisa ser gravado. */
export function postItMudou(antes: PlanejamentoPostIt, depois: PlanejamentoPostIt): boolean {
  return antes.texto !== depois.texto
    || antes.date !== depois.date
    || antes.contentId !== depois.contentId
    || (antes.serieId ?? null) !== (depois.serieId ?? null)
    || (antes.pilarId ?? null) !== (depois.pilarId ?? null)
    || (antes.objetivo ?? null) !== (depois.objetivo ?? null)
    || !mesmasRedes(antes.redes, depois.redes);
}

/** Descarta o rascunho. O post-it gravado continua o mesmo. */
export function cancelPostItEdit(postIt: PlanejamentoPostIt, _edit: PostItEdit): PlanejamentoPostIt {
  return postIt;
}

/**
 * Apaga só o post-it. Puxar é um vínculo, não posse: a ideia ou o roteiro fica.
 * Transformar também deixa o conteúdo: o post-it continua ligado por contentId.
 */
export function deletePostIt(input: {
  postIts: readonly PlanejamentoPostIt[];
  contents: readonly Content[];
  id: string;
}): {postIts: PlanejamentoPostIt[]; contents: readonly Content[]} {
  return {
    postIts: input.postIts.filter(postIt => postIt.id !== input.id),
    contents: input.contents,
  };
}

export function postItTransformOptions(
  postIt: PlanejamentoPostIt,
  content: Content | null,
): {ideia: boolean; roteiro: boolean} {
  if (postIt.contentId && !content) return {ideia: false, roteiro: false};
  if (!postIt.contentId || !content) return {ideia: true, roteiro: true};
  const status = normalizeContentStatus(content.status);
  if (status === CONTENT_STATUS.IDEIA) return {ideia: true, roteiro: true};
  if (isWritingStatus(status)) return {ideia: false, roteiro: true};
  return {ideia: false, roteiro: false};
}

/** Copia série, pilar e objetivo do post-it. A origem fica herdada quando o valor veio dele. */
function conteudoDoPostIt(draft: Content, postIt: PlanejamentoPostIt): Content {
  const comSerie = postIt.serieId ? {...draft, seriesId: postIt.serieId} : draft;
  const herdado = aplicarEscolhasHerdadas(comSerie, {
    pilarId: postIt.pilarId ?? null,
    funcao: postIt.objetivo ?? null,
  });
  if (herdado.contaNaGradeOrigem === 'manual') return herdado;
  return {
    ...herdado,
    contaNaGrade: contaNaGradePadrao(herdado.formatoVisual, herdado.funcao ?? null),
    contaNaGradeOrigem: 'regra',
  };
}

/** Cada rede marcada no post-it vira publicação prevista em todas as contas ativas dela. */
function publicacoesDasRedes(content: Content, postIt: PlanejamentoPostIt, contas: readonly ContaRef[]): Content {
  const redes = normalizarRedesPostIt(postIt.redes);
  if (redes.length === 0) return content;
  const plataformas = criarPublicacoesDasRedes(content.id, redes, contas);
  if (plataformas.length === 0) return content;
  return comModoDaEscolha({...content, plataformas: [...content.plataformas, ...plataformas]});
}

/** A primeira linha da nota vira o título; a nota inteira fica nas anotações. */
function tituloENotas(texto: string): {title: string; notes: string | null} {
  const nota = texto.trim();
  const primeiraLinha = nota.split('\n').map(linha => linha.trim()).find(Boolean);
  return {title: primeiraLinha || 'Sem título', notes: nota || null};
}

function ligarPostIt(postIt: PlanejamentoPostIt, contentId: string, now: string): PlanejamentoPostIt {
  return {...postIt, contentId, updatedAt: now};
}

/**
 * Só a transformação cria ou promove conteúdo.
 * O conteúdo novo leva nota, série, pilar, objetivo e as redes do post-it (como publicações nas contas).
 * Não grava o dia do post-it no Calendário: isso fica em "Salvar no calendário".
 * Publicações por conta já definidas são preservadas. Um post-it vazio que vira roteiro abre o editor.
 */
export function transformPostIt(input: {
  postIt: PlanejamentoPostIt;
  contents: readonly Content[];
  target: PostItTarget;
  /** Contas cadastradas, para as redes do post-it virarem publicações. */
  contas?: readonly ContaRef[];
  now?: string;
}): PostItTransformResult {
  const linked = input.postIt.contentId
    ? input.contents.find(content => content.id === input.postIt.contentId) ?? null
    : null;

  if (input.postIt.contentId && !linked) {
    return {ok: false, reason: 'conteudo-ausente'};
  }

  if (!linked) {
    const status = input.target === 'ideia' ? CONTENT_STATUS.IDEIA : CONTENT_STATUS.ROTEIRO;
    const now = nowIso(input.now);
    const draft = conteudoDoPostIt(createContentDraft({
      ...tituloENotas(input.postIt.texto),
      status,
    }), input.postIt);
    const content = publicacoesDasRedes(draft, input.postIt, input.contas ?? []);
    return {
      ok: true,
      mode: 'create',
      content,
      postIt: ligarPostIt(input.postIt, content.id, now),
      openScript: input.target === 'roteiro',
    };
  }

  const status = normalizeContentStatus(linked.status);
  if (input.target === 'ideia' && status !== CONTENT_STATUS.IDEIA) {
    return {ok: false, reason: 'nao-vira-ideia'};
  }

  const now = nowIso(input.now);
  let content = linked;
  if (input.target === 'roteiro' && status === CONTENT_STATUS.IDEIA) {
    content = {...content, status: CONTENT_STATUS.ROTEIRO, updatedAt: now};
  }

  return {
    ok: true,
    mode: 'update',
    content,
    postIt: ligarPostIt(input.postIt, content.id, now),
    openScript: false,
  };
}

export function postItTitle(postIt: PlanejamentoPostIt, content: Content | null): string {
  const fromNote = postIt.texto.trim();
  if (fromNote) return fromNote;
  const fromContent = content?.title?.trim();
  if (fromContent) return fromContent;
  return 'Post-it vazio';
}

export type PostItKind = 'vazio' | 'ideia' | 'roteiro' | 'producao' | 'edicao' | 'postado';

export function postItKind(
  postIt: PlanejamentoPostIt | null,
  content: Content | null,
): PostItKind {
  if (!content || (postIt && !postIt.contentId)) return 'vazio';
  const status = normalizeContentStatus(content.status);
  if (status === CONTENT_STATUS.POSTADO || content.postedAt) return 'postado';
  if (status === CONTENT_STATUS.EDICAO) return 'edicao';
  if (status === CONTENT_STATUS.PRODUCAO) return 'producao';
  if (isWritingStatus(status)) return 'roteiro';
  if (status === CONTENT_STATUS.IDEIA) return 'ideia';
  return 'vazio';
}
