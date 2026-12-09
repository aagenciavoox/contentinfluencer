import type {Content, Pilar, Serie, Tema} from '../../../lib/databaseTypes.ts';
import {etiquetasVisiveis} from '../../creation/lib/creationItemPresentation.ts';
import {passaNoFiltroRede} from '../../creation/lib/creationRedeFilter.ts';
import type {RedeDoFiltro} from '../../contas/lib/contas.ts';
import {CONTENT_STATUS, statusWithReviewStage} from '../../contents/lib/contentPipeline.ts';
import {pilarDoConteudo, type SerieClassificacao} from '../../editorial/lib/herancaSerie.ts';
import {caminhoDaSerie, conteudoNaSubarvore} from '../../editorial/lib/serieArvore.ts';
import {seriesParaFiltro} from '../../settings/lib/serieAgrupamento.ts';

type ConteudoFiltravel = Pick<Content, 'seriesId' | 'pilarId' | 'tags' | 'temaIds'>
  & Partial<Pick<Content, 'pilarOrigem' | 'classificacaoCongeladaEm' | 'status'>>;
type ConteudoOrdenavel = Pick<Content, 'status'> & Partial<Pick<Content, 'title'>>;
type SerieRef = Pick<Serie, 'id' | 'name'> & SerieClassificacao & Partial<Pick<Serie, 'parentId'>>;
type PilarRef = Pick<Pilar, 'id' | 'nome'>;
type TemaRef = Pick<Tema, 'id' | 'nome'>;

/**
 * Lista vazia = sem filtro. Dentro de cada filtro basta um dos escolhidos;
 * entre filtros, o conteúdo precisa passar em todos. A tag guarda a chave em minúsculas.
 */
export interface FiltroPuxar {
  serieIds: string[];
  pilarIds: string[];
  tags: string[];
  statusIds: string[];
  redes?: RedeDoFiltro[];
}

export interface OpcaoFiltro {
  value: string;
  label: string;
}

export const FILTRO_PUXAR_VAZIO: FiltroPuxar = {serieIds: [], pilarIds: [], tags: [], statusIds: [], redes: []};

/** Na fila do Puxar, o mais perto de publicar vem primeiro. Status desconhecido fica por último. */
export const PRIORIDADE_STATUS_PUXAR = [
  CONTENT_STATUS.EDICAO,
  CONTENT_STATUS.PRODUCAO,
  CONTENT_STATUS.REVISADO,
  CONTENT_STATUS.ROTEIRO,
  CONTENT_STATUS.IDEIA,
] as const;

export function chaveDaTag(tag: string): string {
  return tag.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
}

/** O mesmo pilar da ficha e da Saúde: o gravado ou, vazio sem escolha, o herdado quadro → série. */
export function pilarEfetivo(content: ConteudoFiltravel, series: readonly SerieRef[]): string | null {
  return pilarDoConteudo(content, series);
}

export function filtroPuxarAtivo(filtro: FiltroPuxar): boolean {
  return (
    filtro.serieIds.length > 0 ||
    filtro.pilarIds.length > 0 ||
    filtro.tags.length > 0 ||
    filtro.statusIds.length > 0 ||
    Boolean(filtro.redes && filtro.redes.length > 0)
  );
}

/** Quantos grupos de filtro (série, pilar, tags, status, redes) estão ativos. */
export function quantosFiltrosPuxar(filtro: FiltroPuxar): number {
  return [
    filtro.serieIds,
    filtro.pilarIds,
    filtro.tags,
    filtro.statusIds,
    filtro.redes ?? [],
  ].filter(lista => lista.length > 0).length;
}

export function passaNoFiltroPuxar(
  content: ConteudoFiltravel,
  filtro: FiltroPuxar,
  series: readonly SerieRef[],
  temas: readonly TemaRef[],
  redesDoConteudo?: readonly RedeDoFiltro[],
  reviewStageEnabled = false,
): boolean {
  // Escolher a série traz também o que está nos quadros dela.
  if (filtro.serieIds.length > 0 && !filtro.serieIds.some(id => conteudoNaSubarvore(content.seriesId, id, series))) return false;
  if (filtro.pilarIds.length > 0) {
    const pilarId = pilarEfetivo(content, series);
    if (!pilarId || !filtro.pilarIds.includes(pilarId)) return false;
  }
  if (filtro.tags.length > 0) {
    const chaves = etiquetasVisiveis(content, temas).map(chaveDaTag);
    if (!filtro.tags.some(tag => chaves.includes(tag))) return false;
  }
  if (filtro.statusIds.length > 0) {
    const status = statusWithReviewStage(content.status ?? '', reviewStageEnabled);
    if (!filtro.statusIds.includes(status)) return false;
  }
  if (filtro.redes && filtro.redes.length > 0) {
    if (!passaNoFiltroRede(redesDoConteudo, filtro.redes)) return false;
  }
  return true;
}

export function prioridadeStatusPuxar(status: string, reviewStageEnabled = false): number {
  const rank = (PRIORIDADE_STATUS_PUXAR as readonly string[]).indexOf(statusWithReviewStage(status, reviewStageEnabled));
  return rank === -1 ? PRIORIDADE_STATUS_PUXAR.length : rank;
}

/** Etapas mais perto da publicação primeiro, com desempate por título. */
export function ordenarPorPrioridadeDeStatus<T extends ConteudoOrdenavel>(
  contents: readonly T[],
  reviewStageEnabled = false,
): T[] {
  return [...contents].sort((left, right) => {
    const porStatus = prioridadeStatusPuxar(left.status, reviewStageEnabled)
      - prioridadeStatusPuxar(right.status, reviewStageEnabled);
    if (porStatus !== 0) return porStatus;
    return (left.title || '').localeCompare(right.title || '', 'pt-BR');
  });
}

/**
 * Só oferece o que existe entre os conteúdos que podem ser puxados,
 * para nenhuma escolha dar lista vazia logo de cara.
 */
export function opcoesDoFiltroPuxar(
  contents: readonly ConteudoFiltravel[],
  series: readonly SerieRef[],
  pilares: readonly PilarRef[],
  temas: readonly TemaRef[],
  reviewStageEnabled = false,
): {series: OpcaoFiltro[]; pilares: OpcaoFiltro[]; tags: OpcaoFiltro[]; status: OpcaoFiltro[]} {
  const serieIds = new Set<string>();
  const pilarIds = new Set<string>();
  const tags = new Map<string, string>();
  const statusPresentes = new Set<string>();
  for (const content of contents) {
    // A série de cima entra mesmo sem conteúdo direto: escolhê-la traz os quadros.
    if (content.seriesId) for (const no of caminhoDaSerie(content.seriesId, series)) serieIds.add(no.id);
    const pilarId = pilarEfetivo(content, series);
    if (pilarId) pilarIds.add(pilarId);
    for (const tag of etiquetasVisiveis(content, temas)) {
      const chave = chaveDaTag(tag);
      if (!tags.has(chave)) tags.set(chave, tag);
    }
    if (content.status) statusPresentes.add(statusWithReviewStage(content.status, reviewStageEnabled));
  }
  const conhecidos = (PRIORIDADE_STATUS_PUXAR as readonly string[]).filter(status => statusPresentes.has(status));
  const outros = [...statusPresentes]
    .filter(status => !conhecidos.includes(status))
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  return {
    // Quadros não entram na lista: escolher a série já traz o conteúdo deles.
    series: seriesParaFiltro(series)
      .filter(serie => serieIds.has(serie.id))
      .map(serie => ({value: serie.id, label: serie.name?.trim() || 'Sem nome'})),
    pilares: pilares
      .filter(pilar => pilarIds.has(pilar.id))
      .map(pilar => ({value: pilar.id, label: pilar.nome})),
    tags: [...tags]
      .map(([value, label]) => ({value, label}))
      .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')),
    status: [...conhecidos, ...outros].map(status => ({value: status, label: status})),
  };
}
