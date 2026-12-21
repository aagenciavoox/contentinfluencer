import { ancestraisDaSerie, type SerieNo } from './serieArvore.ts';

export type OticaHerancaSerie = 'herdar' | 'personalizada' | 'nenhuma';
export type OticaOrigemConteudo = 'herdada' | 'escolhida' | 'nenhuma';

export interface OticaEditorial {
  id: string;
  userId?: string;
  nome: string;
  descricao?: string | null;
  cor?: string | null;
  ativo: boolean;
  arquivadaEm?: string | null;
  ordem?: number;
  createdAt?: string;
  updatedAt?: string;
}

export type SerieComOticas = SerieNo & {
  oticaIds?: readonly string[] | null;
  oticasHeranca?: OticaHerancaSerie | null;
};

export type ConteudoComOticas = {
  id?: string;
  seriesId?: string | null;
  oticaIds?: readonly string[] | null;
  oticasOrigem?: OticaOrigemConteudo | null;
  classificacaoCongeladaEm?: string | null;
};

export interface OticasResolvidas {
  oticaIds: string[];
  origemSerieId: string | null;
  estado: 'escolhida' | 'nenhuma' | 'herdada' | 'congelada' | 'vazia';
}

function unicas(ids: readonly string[] | null | undefined): string[] {
  if (!ids || ids.length === 0) return [];
  return [...new Set(ids.map(id => id.trim()).filter(Boolean))];
}

/**
 * Resolve as óticas efetivas de um conteúdo seguindo a ordem de prioridade:
 * 1. Conteúdo (congelada na publicação, escolhida ou explicitamente nenhuma)
 * 2. Quadro → 3. Série → 4. Família (substituição quando personalizada, ou parada em 'nenhuma').
 */
export function resolverOticas(
  content: ConteudoComOticas,
  series: readonly SerieComOticas[],
): OticasResolvidas {
  const proprias = unicas(content.oticaIds);

  if (content.classificacaoCongeladaEm) {
    return {
      oticaIds: content.oticasOrigem === 'nenhuma' ? [] : proprias,
      origemSerieId: null,
      estado: 'congelada',
    };
  }
  if (content.oticasOrigem === 'nenhuma') {
    return { oticaIds: [], origemSerieId: null, estado: 'nenhuma' };
  }
  if (content.oticasOrigem === 'escolhida') {
    return { oticaIds: proprias, origemSerieId: null, estado: 'escolhida' };
  }
  if (proprias.length > 0 && !content.oticasOrigem) {
    return { oticaIds: proprias, origemSerieId: null, estado: 'escolhida' };
  }

  const serieId = content.seriesId?.trim();
  if (!serieId) {
    return {
      oticaIds: proprias,
      origemSerieId: null,
      estado: proprias.length > 0 ? 'escolhida' : 'vazia',
    };
  }

  const porId = new Map(series.map(s => [s.id, s]));
  const propria = porId.get(serieId);
  const cadeia = [
    ...(propria ? [propria] : []),
    ...ancestraisDaSerie(serieId, series)
      .map(no => porId.get(no.id))
      .filter((s): s is SerieComOticas => Boolean(s)),
  ];

  for (const no of cadeia) {
    if (no.oticasHeranca === 'nenhuma') {
      return { oticaIds: [], origemSerieId: no.id, estado: 'nenhuma' };
    }
    const idsNo = unicas(no.oticaIds);
    if (idsNo.length > 0 || no.oticasHeranca === 'personalizada') {
      return {
        oticaIds: idsNo,
        origemSerieId: no.id,
        estado: idsNo.length > 0 ? 'herdada' : 'vazia',
      };
    }
  }

  return { oticaIds: [], origemSerieId: null, estado: 'vazia' };
}

/** Atalho para obter apenas a lista de IDs de óticas efetivas de um conteúdo. */
export function oticasDoConteudo(
  content: ConteudoComOticas,
  series: readonly SerieComOticas[],
): string[] {
  return resolverOticas(content, series).oticaIds;
}

export interface DistribuicaoOticaItem {
  oticaId: string;
  nome: string;
  cor: string | null;
  quantidade: number;
  percentual: number;
}

export interface DistribuicaoOticasResultado {
  totalConteudos: number;
  comOtica: number;
  semOtica: number;
  itens: DistribuicaoOticaItem[];
}

/** Calcula distribuição de óticas em uma lista de conteúdos (cada conteúdo pode ter múltiplas óticas). */
export function distribuicaoPorOtica(input: {
  contents: readonly ConteudoComOticas[];
  series: readonly SerieComOticas[];
  oticas: readonly OticaEditorial[];
}): DistribuicaoOticasResultado {
  const oticaPorId = new Map(input.oticas.map(o => [o.id, o]));
  const contagem = new Map<string, number>();
  let comOtica = 0;
  let semOtica = 0;

  for (const content of input.contents) {
    const ids = oticasDoConteudo(content, input.series);
    if (ids.length === 0) {
      semOtica += 1;
      continue;
    }
    comOtica += 1;
    for (const id of ids) {
      contagem.set(id, (contagem.get(id) ?? 0) + 1);
    }
  }

  const total = input.contents.length;
  const itens: DistribuicaoOticaItem[] = [...contagem.entries()]
    .map(([oticaId, quantidade]) => {
      const otica = oticaPorId.get(oticaId);
      return {
        oticaId,
        nome: otica?.nome ?? oticaId,
        cor: otica?.cor ?? null,
        quantidade,
        percentual: total > 0 ? Math.round((quantidade / total) * 100) : 0,
      };
    })
    .sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, 'pt-BR'));

  return {
    totalConteudos: total,
    comOtica,
    semOtica,
    itens,
  };
}
