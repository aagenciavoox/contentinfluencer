import type {
  EnergiaNivel,
  FluxoProducao,
  FuncaoEditorial,
  FuncaoPadraoSerie,
  PilarOrigem,
  Serie,
  SeriePlataforma,
  SerieTipoAgrupamento,
} from '../../../lib/databaseTypes.ts';
import { isFuncaoEditorial } from './funcaoEditorial.ts';
import { pilarPrincipalDaSerie } from './pilarDaSerie.ts';
import { tipoNaArvore } from './regraDeOuro.ts';
import { ancestraisDaSerie, caminhoDaSerie, type SerieNo } from './serieArvore.ts';

export type SerieHeranca = Pick<
  Serie,
  | 'id'
  | 'parentId'
  | 'name'
  | 'template'
  | 'funcaoPadrao'
  | 'pilarPrincipalId'
  | 'pilarIds'
  | 'legendaBase'
  | 'youtubeTituloBase'
  | 'youtubeDescricaoBase'
  | 'plataformas'
  | 'formatoVisualPadrao'
  | 'energiaPadrao'
  | 'ativa'
  | 'semPilar'
> & {
  estruturaRoteiro?: string | null;
  tipoAgrupamento?: SerieTipoAgrupamento | null;
} & SerieNo;

export type ConteudoHeranca = {
  pilarId?: string | null;
  pilarOrigem?: PilarOrigem | null;
  funcao?: FuncaoEditorial | null;
  funcaoOrigem?: string | null;
  classificacaoCongeladaEm?: string | null;
  script?: string | null;
  scriptOrigem?: string | null;
  legendaBase?: string | null;
  youtubeTitulo?: string | null;
  youtubeDescricao?: string | null;
  formatoVisual?: string | null;
  energiaNecessaria?: EnergiaNivel | null;
  seriesId?: string | null;
};

function seriePorId<S extends SerieNo>(series: readonly S[]): Map<string, S> {
  return new Map(series.map(serie => [serie.id, serie]));
}

function cadeia(serieId: string, series: readonly SerieHeranca[]): SerieHeranca[] {
  const porId = seriePorId(series);
  return caminhoDaSerie(serieId, series)
    .map(no => porId.get(no.id))
    .filter((serie): serie is SerieHeranca => Boolean(serie));
}

/** Da própria série aos ancestrais (quadro → série → família, respeitando overrides). */
function propriaEAncestrais<S extends SerieNo & { tipoAgrupamento?: SerieTipoAgrupamento | null }>(
  serieId: string,
  series: readonly S[],
): S[] {
  const porId = seriePorId(series);
  const propria = porId.get(serieId);
  const acima = ancestraisDaSerie(serieId, series)
    .map(no => porId.get(no.id))
    .filter((serie): serie is S => Boolean(serie));
  return propria ? [propria, ...acima] : acima;
}

/** O mínimo da série para resolver pilar e objetivo de um conteúdo. */
export type SerieClassificacao = SerieNo & Partial<Pick<
  Serie,
  'funcaoPadrao' | 'pilarPrincipalId' | 'semPilar' | 'tipoAgrupamento'
>> & { pilarIds?: readonly string[] | null };

/** Pilar herdado pela subida quadro → série. "Sem pilar" de propósito para a subida. */
export function pilarHerdadoDaSerie(serieId: string | null | undefined, series: readonly SerieClassificacao[]): string | null {
  const id = serieId?.trim();
  if (!id) return null;
  for (const serie of propriaEAncestrais(id, series)) {
    const pilar = pilarPrincipalDaSerie(serie);
    if (pilar) return pilar;
    if (serie.semPilar) return null;
  }
  return null;
}

/** Objetivo herdado pela subida quadro → série. "Varia" para a subida sem objetivo. */
export function objetivoHerdadoDaSerie(serieId: string | null | undefined, series: readonly SerieClassificacao[]): FuncaoEditorial | null {
  const id = serieId?.trim();
  if (!id) return null;
  for (const serie of propriaEAncestrais(id, series)) {
    if (serie.funcaoPadrao === 'varia') return null;
    const herdavel = padraoHerdavel(serie.funcaoPadrao);
    if (herdavel) return herdavel;
  }
  return null;
}

/**
 * Pilar do conteúdo em todas as telas (ficha, Saúde, calendário, encaixe, puxar).
 * O gravado vale, inclusive no publicado. "Nenhum pilar" escolhido continua nenhum.
 * Sem pilar gravado, sobe quadro → série — também no publicado, para a série atual aparecer nas telas.
 */
export function pilarDoConteudo(
  content: Pick<ConteudoHeranca, 'pilarId' | 'classificacaoCongeladaEm' | 'seriesId'> & { pilarOrigem?: string | null },
  series: readonly SerieClassificacao[],
): string | null {
  const gravado = content.pilarId?.trim() || null;
  if (content.pilarOrigem === 'nenhuma') return null;
  if (gravado) return gravado;
  return pilarHerdadoDaSerie(content.seriesId, series);
}

/**
 * Objetivo do conteúdo, com a mesma regra do pilar.
 * Congelado mantém o gravado; "nenhum" continua nenhum; escolhido, aplicado ou migrado vale.
 * Origem herdada lê a cadeia agora; campo vazio sem escolha também sobe quadro → série.
 */
export function objetivoDoConteudo(
  content: Pick<ConteudoHeranca, 'funcao' | 'funcaoOrigem' | 'classificacaoCongeladaEm' | 'seriesId'>,
  series: readonly SerieClassificacao[],
): FuncaoEditorial | null {
  const gravado = isFuncaoEditorial(content.funcao) ? content.funcao : null;
  const origem = content.funcaoOrigem ?? null;
  if (content.classificacaoCongeladaEm) return origem === 'nenhuma' ? null : gravado;
  if (origem === 'nenhuma') return null;
  if (origem === 'herdada') return objetivoHerdadoDaSerie(content.seriesId, series);
  if (gravado) return gravado;
  return objetivoHerdadoDaSerie(content.seriesId, series);
}

/** Fluxo de produção efetivo: conteúdo → quadro → série → família → 'completo'. */
export function fluxoProducaoDoConteudo(
  content: { fluxoProducao?: FluxoProducao | null; seriesId?: string | null },
  series: readonly (SerieNo & { fluxoProducaoPadrao?: FluxoProducao | null; tipoAgrupamento?: SerieTipoAgrupamento | null })[],
): FluxoProducao {
  if (content.fluxoProducao === 'simplificado' || content.fluxoProducao === 'completo') {
    return content.fluxoProducao;
  }
  const serieId = content.seriesId?.trim();
  if (!serieId) return 'completo';
  for (const serie of propriaEAncestrais(serieId, series)) {
    if (serie.fluxoProducaoPadrao === 'simplificado') return 'simplificado';
    if (serie.fluxoProducaoPadrao === 'completo') return 'completo';
  }
  return 'completo';
}

export type PilarResolvido = {
  pilarId: string | null;
  /** Série de onde veio o pilar, ou null se veio do episódio. */
  origemSerieId: string | null;
  estado: 'escolhida' | 'nenhuma' | 'herdada' | 'congelada' | 'vazia';
};

/** Pilar: escolha no episódio para; senão primeiro ancestral com pilar. */
export function resolverPilar(
  content: ConteudoHeranca,
  series: readonly SerieHeranca[],
): PilarResolvido {
  if (content.classificacaoCongeladaEm) {
    return {
      pilarId: content.pilarId ?? null,
      origemSerieId: null,
      estado: 'congelada',
    };
  }
  if (content.pilarOrigem === 'escolhida') {
    return { pilarId: content.pilarId ?? null, origemSerieId: null, estado: 'escolhida' };
  }
  if (content.pilarOrigem === 'nenhuma') {
    return { pilarId: null, origemSerieId: null, estado: 'nenhuma' };
  }
  const serieId = content.seriesId?.trim();
  if (!serieId) {
    return { pilarId: content.pilarId ?? null, origemSerieId: null, estado: content.pilarId ? 'escolhida' : 'vazia' };
  }
  for (const serie of propriaEAncestrais(serieId, series)) {
    const pilar = pilarPrincipalDaSerie(serie);
    if (pilar) {
      return { pilarId: pilar, origemSerieId: serie.id, estado: 'herdada' };
    }
    // "Sem pilar" de propósito para a subida: não herda do agrupamento superior.
    if (serie.semPilar) break;
  }
  return { pilarId: null, origemSerieId: null, estado: 'vazia' };
}

export type FuncaoResolvidaHeranca = {
  funcao: FuncaoEditorial | null;
  origemSerieId: string | null;
  estado: 'escolhida' | 'nenhuma' | 'herdada' | 'congelada' | 'varia' | 'vazia' | 'aplicada' | 'migrada';
};

function padraoHerdavel(value: FuncaoPadraoSerie | null | undefined): FuncaoEditorial | null {
  return isFuncaoEditorial(value) ? value : null;
}

/** Função: escolha/nenhuma no episódio para; `varia` na série para e não sobe; senão ancestral. */
export function resolverFuncaoHerdada(
  content: ConteudoHeranca,
  series: readonly SerieHeranca[],
): FuncaoResolvidaHeranca {
  if (content.classificacaoCongeladaEm) {
    return {
      funcao: isFuncaoEditorial(content.funcao) ? content.funcao : null,
      origemSerieId: null,
      estado: 'congelada',
    };
  }
  const origem = content.funcaoOrigem;
  if (origem === 'escolhida') {
    return {
      funcao: isFuncaoEditorial(content.funcao) ? content.funcao : null,
      origemSerieId: null,
      estado: 'escolhida',
    };
  }
  if (origem === 'nenhuma') {
    return { funcao: null, origemSerieId: null, estado: 'nenhuma' };
  }
  if (origem === 'aplicada' || origem === 'migrada') {
    return {
      funcao: isFuncaoEditorial(content.funcao) ? content.funcao : null,
      origemSerieId: null,
      estado: origem,
    };
  }

  const serieId = content.seriesId?.trim();
  if (!serieId) {
    return {
      funcao: isFuncaoEditorial(content.funcao) ? content.funcao : null,
      origemSerieId: null,
      estado: content.funcao ? 'escolhida' : 'vazia',
    };
  }

  for (const serie of propriaEAncestrais(serieId, series)) {
    if (serie.funcaoPadrao === 'varia') {
      return { funcao: null, origemSerieId: serie.id, estado: 'varia' };
    }
    const herdavel = padraoHerdavel(serie.funcaoPadrao);
    if (herdavel) {
      return { funcao: herdavel, origemSerieId: serie.id, estado: 'herdada' };
    }
  }
  return { funcao: null, origemSerieId: null, estado: 'vazia' };
}

export type ModeloResolvido = {
  template: string | null;
  origemSerieId: string | null;
  /** True se o roteiro do episódio já é do autor e não deve ser sobrescrito. */
  preservarAutor: boolean;
};

/** Modelo: roteiro de autor permanece; vazio pode receber o primeiro template ativo da cadeia. */
export function resolverModelo(
  content: ConteudoHeranca,
  series: readonly SerieHeranca[],
): ModeloResolvido {
  const texto = content.script?.trim() ?? '';
  if (content.scriptOrigem === 'autor' || texto) {
    return { template: null, origemSerieId: null, preservarAutor: true };
  }
  const serieId = content.seriesId?.trim();
  if (!serieId) return { template: null, origemSerieId: null, preservarAutor: false };
  for (const serie of propriaEAncestrais(serieId, series)) {
    if (!serie.ativa) continue;
    const template = serie.estruturaRoteiro?.trim() || serie.template?.trim();
    if (template) {
      return { template, origemSerieId: serie.id, preservarAutor: false };
    }
  }
  return { template: null, origemSerieId: null, preservarAutor: false };
}

export type LegendaResolvida = {
  legendaBase: string | null;
  origemSerieId: string | null;
  preservarPropria: boolean;
};

/** Legenda-base: versão própria permanece; senão sobe na cadeia. */
export function resolverLegendaBase(
  content: ConteudoHeranca,
  series: readonly SerieHeranca[],
): LegendaResolvida {
  const propria = content.legendaBase?.trim();
  if (propria) {
    return { legendaBase: propria, origemSerieId: null, preservarPropria: true };
  }
  const serieId = content.seriesId?.trim();
  if (!serieId) return { legendaBase: null, origemSerieId: null, preservarPropria: false };
  for (const serie of propriaEAncestrais(serieId, series)) {
    const base = serie.legendaBase?.trim();
    if (base) {
      return { legendaBase: base, origemSerieId: serie.id, preservarPropria: false };
    }
  }
  return { legendaBase: null, origemSerieId: null, preservarPropria: false };
}

export type YoutubeModeloResolvido = {
  titulo: string | null;
  descricao: string | null;
  /** Série de onde veio o primeiro texto ainda vazio no episódio. */
  origemSerieId: string | null;
};

function textoHerdado(value: string | null | undefined): string | null {
  const texto = value?.trim() ?? '';
  return texto || null;
}

/**
 * YouTube longo: título e descrição sobem na cadeia, cada um por si.
 * Texto já gravado no episódio permanece. Shorts não usam este modelo.
 */
export function resolverYoutubeModelo(
  content: ConteudoHeranca,
  series: readonly SerieHeranca[],
): YoutubeModeloResolvido {
  let titulo = textoHerdado(content.youtubeTitulo);
  let descricao = textoHerdado(content.youtubeDescricao);
  let origemSerieId: string | null = null;
  const serieId = content.seriesId?.trim();
  if (serieId && (!titulo || !descricao)) {
    for (const serie of propriaEAncestrais(serieId, series)) {
      if (!titulo) {
        const base = textoHerdado(serie.youtubeTituloBase);
        if (base) {
          titulo = base;
          origemSerieId = origemSerieId ?? serie.id;
        }
      }
      if (!descricao) {
        const base = textoHerdado(serie.youtubeDescricaoBase);
        if (base) {
          descricao = base;
          origemSerieId = origemSerieId ?? serie.id;
        }
      }
      if (titulo && descricao) break;
    }
  }
  return { titulo, descricao, origemSerieId };
}

export type HashtagsResolvidas = {
  hashtags: string | null;
  origem: 'serie' | 'ancestral' | 'pilar' | 'ajustes' | null;
  origemId: string | null;
};

/**
 * Hashtags: série do episódio na conta; senão ancestral; senão o caller usa pilar/ajustes.
 * Não grava sozinha — só sugere.
 */
export function sugerirHashtags(
  content: ConteudoHeranca,
  series: readonly SerieHeranca[],
  platformId: string,
): HashtagsResolvidas {
  const serieId = content.seriesId?.trim();
  if (!serieId) {
    return { hashtags: null, origem: 'ajustes', origemId: null };
  }

  const tagsDe = (plataformas: readonly SeriePlataforma[] | undefined) =>
    plataformas?.find(item => item.platformId === platformId)?.hashtags?.trim() || null;

  const cadeiaSeries = propriaEAncestrais(serieId, series);
  if (cadeiaSeries.length > 0) {
    const propria = tagsDe(cadeiaSeries[0].plataformas);
    if (propria) {
      return { hashtags: propria, origem: 'serie', origemId: cadeiaSeries[0].id };
    }
    for (const ancestral of cadeiaSeries.slice(1)) {
      const tags = tagsDe(ancestral.plataformas);
      if (tags) {
        return { hashtags: tags, origem: 'ancestral', origemId: ancestral.id };
      }
    }
  }

  const pilar = resolverPilar(content, series);
  if (pilar.pilarId) {
    return { hashtags: null, origem: 'pilar', origemId: pilar.pilarId };
  }
  return { hashtags: null, origem: 'ajustes', origemId: null };
}

/** Formato e esforço: quadro sem definição própria herda da série. */
export function formatoDaSerie(
  content: ConteudoHeranca,
  series: readonly SerieHeranca[],
): string[] {
  if (content.formatoVisual?.trim()) return [content.formatoVisual.trim()];
  const serieId = content.seriesId?.trim();
  if (!serieId) return [];
  for (const serie of propriaEAncestrais(serieId, series)) {
    const formatos = (serie.formatoVisualPadrao ?? []).map(item => item.trim()).filter(Boolean);
    if (formatos.length > 0) return formatos;
  }
  return [];
}

export function energiaDaSerie(
  content: ConteudoHeranca,
  series: readonly SerieHeranca[],
): EnergiaNivel | null {
  if (content.energiaNecessaria) return content.energiaNecessaria;
  const serieId = content.seriesId?.trim();
  if (!serieId) return null;
  for (const serie of propriaEAncestrais(serieId, series)) {
    if (serie.energiaPadrao) return serie.energiaPadrao;
  }
  return null;
}

/** Resolvedor único usado pela ficha e pelo MCP. */
export function resolverHerancaSerie(
  content: ConteudoHeranca,
  series: readonly SerieHeranca[],
) {
  return {
    pilar: resolverPilar(content, series),
    funcao: resolverFuncaoHerdada(content, series),
    modelo: resolverModelo(content, series),
    legendaBase: resolverLegendaBase(content, series),
    youtube: resolverYoutubeModelo(content, series),
    formato: formatoDaSerie(content, series),
    energia: energiaDaSerie(content, series),
    caminho: content.seriesId
      ? cadeia(content.seriesId, series).map(serie => ({ id: serie.id, name: serie.name }))
      : [],
  };
}

/**
 * De qual série da subida (própria primeiro) vem cada valor herdado: pilar, objetivo e energia.
 * Mesmas paradas dos resolvedores: "sem pilar" e "varia" interrompem a subida.
 */
export function origemDaHeranca<S extends SerieClassificacao & { energiaPadrao?: EnergiaNivel | null }>(
  serieId: string | null | undefined,
  series: readonly S[],
): { pilar: S | null; objetivo: S | null; energia: S | null } {
  const id = serieId?.trim();
  const origem = { pilar: null as S | null, objetivo: null as S | null, energia: null as S | null };
  if (!id) return origem;
  const subida = propriaEAncestrais(id, series);
  for (const serie of subida) {
    if (pilarPrincipalDaSerie(serie)) { origem.pilar = serie; break; }
    if (serie.semPilar) break;
  }
  for (const serie of subida) {
    if (serie.funcaoPadrao === 'varia') break;
    if (padraoHerdavel(serie.funcaoPadrao)) { origem.objetivo = serie; break; }
  }
  origem.energia = subida.find(serie => Boolean(serie.energiaPadrao)) ?? null;
  return origem;
}
