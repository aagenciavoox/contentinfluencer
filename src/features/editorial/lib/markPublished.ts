import type { FuncaoEditorial, FuncaoOrigem, FuncaoPadraoSerie, PilarOrigem, PublicacaoStatus } from '../../../lib/databaseTypes.ts';
import { CONTENT_STATUS } from '../../contents/lib/contentPipeline.ts';
import { legendaEfetiva } from './captions.ts';
import { congelarRedeReferencia } from './escolhasSerie.ts';
import { funcaoHerdavelDaSerie } from './funcoes.ts';
import { resolverFuncaoHerdada, resolverPilar, type SerieHeranca } from './herancaSerie.ts';
import { parsePostCode } from './postCode.ts';
import { progressoPublicacao, type PublicacaoDoCiclo } from './publicacaoSituacao.ts';

export type { PublicacaoStatus };

export type EntradaPublicacao = {
  /** Vazio quando ainda não há publicação por rede. A data fica no roteiro. */
  id: string;
  realizadaEm: string;
  postUrl?: string | null;
};

type ConteudoPublicavel = {
  status: string;
  seriesId?: string | null;
  pilarId?: string | null;
  pilarOrigem?: PilarOrigem | null;
  funcao?: FuncaoEditorial | null;
  funcaoOrigem?: FuncaoOrigem | null;
  classificacaoCongeladaEm?: string | null;
  postedAt?: string | null;
  link?: string | null;
  redeReferenciaCongeladaId?: string | null;
  edicaoConcluidaEm?: string | null;
  edicaoDispensada?: boolean;
  /** Para guardar na publicação o texto que foi ao ar. */
  legendaBase?: string | null;
};

type PublicacaoPublicavel = PublicacaoDoCiclo & {
  id: string;
  realizadaManualEm?: string | null;
  realizadaApiEm?: string | null;
  postCodigo?: string | null;
  postUrl?: string | null;
  legenda?: string;
  legendaPropria?: boolean;
};

export type MarkPublishedOptions = {
  serie?: {
    id?: string;
    funcaoPadrao?: FuncaoPadraoSerie | null;
    pilarPrincipalId?: string | null;
    pilarIds?: string[];
    semPilar?: boolean;
  } | null;
  /** Catálogo para subir a cadeia ao congelar função e pilar herdados. */
  series?: readonly SerieHeranca[] | null;
  /** Rede de referência das preferências. Congela se o roteiro ainda não tiver uma. */
  redeReferenciaId?: string | null;
  now?: string | Date;
};

function blankToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** Data realizada efetiva: a da API, quando existir, senão a informada. */
export function dataRealizada(
  publicacao: Pick<PublicacaoPublicavel, 'realizadaApiEm' | 'realizadaManualEm'>,
): string | null {
  return publicacao.realizadaApiEm ?? publicacao.realizadaManualEm ?? null;
}

export function earliestRealizadaEm(values: Array<string | null | undefined>): string | null {
  let best: { time: number; value: string } | null = null;
  for (const value of values) {
    if (!value) continue;
    const time = Date.parse(value);
    if (Number.isNaN(time)) continue;
    if (!best || time < best.time) best = { time, value };
  }
  return best?.value ?? null;
}

function freezeInstant(options: MarkPublishedOptions | undefined): string {
  const now = options?.now;
  if (now instanceof Date) return now.toISOString();
  if (typeof now === 'string' && now.trim()) return now;
  return new Date().toISOString();
}

/**
 * Marca as entradas como publicadas, congela a classificação na primeira vez
 * e define postedAt como a menor data realizada.
 * Origem escolhida não é sobrescrita. Congelada não congela de novo.
 */
export function markPublished<C extends ConteudoPublicavel, P extends PublicacaoPublicavel>(
  content: C,
  publicacoes: P[],
  entradas: EntradaPublicacao[],
  options?: MarkPublishedOptions,
): { content: C; publicacoes: P[] } {
  const porId = new Map(
    entradas.filter(entrada => entrada.id).map(entrada => [entrada.id, entrada]),
  );

  const nextPublicacoes = publicacoes.map(publicacao => {
    const entrada = porId.get(publicacao.id);
    if (!entrada) return publicacao;
    const postUrl = blankToNull(entrada.postUrl);
    // O texto que foi ao ar fica na publicação: mudar a base depois não o altera.
    const legendaUsada = typeof publicacao.legenda === 'string'
      ? { legenda: legendaEfetiva(content.legendaBase, { legenda: publicacao.legenda, legendaPropria: publicacao.legendaPropria }), legendaPropria: true }
      : {};
    return {
      ...publicacao,
      ...legendaUsada,
      status: 'publicada' as const,
      realizadaManualEm: entrada.realizadaEm,
      postUrl,
      postCodigo: parsePostCode(postUrl),
    };
  });

  const entradaDoRoteiro = entradas.find(entrada => !entrada.id) ?? null;
  const realizadas = nextPublicacoes
    .filter(publicacao => publicacao.status === 'publicada')
    .map(publicacao => dataRealizada(publicacao));
  if (entradaDoRoteiro) realizadas.push(entradaDoRoteiro.realizadaEm);

  const postedAt = earliestRealizadaEm(realizadas) ?? content.postedAt ?? null;
  const jaCongelada = Boolean(content.classificacaoCongeladaEm);
  let funcao = content.funcao ?? null;
  const funcaoOrigem = content.funcaoOrigem ?? null;
  let pilarId = content.pilarId ?? null;
  let pilarOrigem = content.pilarOrigem ?? null;
  let classificacaoCongeladaEm = content.classificacaoCongeladaEm ?? null;

  if (!jaCongelada) {
    const serieAlvoId = content.seriesId ?? options?.serie?.id ?? null;
    if (funcaoOrigem === 'herdada') {
      if (options?.series && options.series.length > 0) {
        funcao = resolverFuncaoHerdada(
          {
            seriesId: serieAlvoId,
            funcao: content.funcao,
            funcaoOrigem: content.funcaoOrigem,
            classificacaoCongeladaEm: content.classificacaoCongeladaEm,
          },
          options.series,
        ).funcao;
      } else {
        funcao = funcaoHerdavelDaSerie(options?.serie ?? null);
      }
    }
    const pilarDeveHerdar = pilarOrigem === 'herdada' || (!pilarId && pilarOrigem !== 'nenhuma');
    if (pilarDeveHerdar) {
      let resolvido: string | null = null;
      if (options?.series && options.series.length > 0) {
        resolvido = resolverPilar(
          {
            seriesId: serieAlvoId,
            pilarId: content.pilarId,
            pilarOrigem: content.pilarOrigem,
            classificacaoCongeladaEm: null,
          },
          options.series,
        ).pilarId;
      } else if (options?.serie && !options.serie.semPilar) {
        resolvido = options.serie.pilarPrincipalId ?? options.serie.pilarIds?.[0] ?? null;
      }
      if (resolvido) {
        pilarId = resolvido;
        if (!pilarOrigem) pilarOrigem = 'herdada';
      }
    }
    classificacaoCongeladaEm = freezeInstant(options);
  }

  let link = content.link ?? null;
  if (!link) {
    const daPublicacao = nextPublicacoes.find(publicacao => publicacao.postUrl)?.postUrl ?? null;
    const daEntrada = entradaDoRoteiro ? blankToNull(entradaDoRoteiro.postUrl) : null;
    link = daPublicacao ?? daEntrada ?? null;
  }

  const progresso = progressoPublicacao(nextPublicacoes);
  // Já Publicado não reabre com ciclo novo incompleto. Parcial no ciclo 1 mantém Edição · Pronto.
  const jaPublicado = content.status === CONTENT_STATUS.POSTADO || Boolean(content.postedAt);
  const completo = jaPublicado || progresso.completo || Boolean(entradaDoRoteiro);
  const status = completo ? CONTENT_STATUS.POSTADO : CONTENT_STATUS.EDICAO;

  return {
    content: congelarRedeReferencia({
      ...content,
      status,
      postedAt: completo ? (postedAt ?? content.postedAt ?? null) : (content.postedAt ?? null),
      pilarId,
      pilarOrigem,
      funcao,
      funcaoOrigem,
      classificacaoCongeladaEm,
      link,
      ...(completo
        ? {}
        : {
            edicaoConcluidaEm: content.edicaoConcluidaEm ?? freezeInstant(options),
            edicaoDispensada: content.edicaoDispensada ?? false,
          }),
    }, options?.redeReferenciaId),
    publicacoes: nextPublicacoes,
  };
}

export function setPublicacaoStatus<P extends { id: string; status?: PublicacaoStatus | null }>(
  publicacoes: P[],
  id: string,
  status: 'nao_publicada' | 'removida',
): P[] {
  return publicacoes.map(publicacao => (
    publicacao.id === id ? { ...publicacao, status } : publicacao
  ));
}

export function rotuloStatusPublicacao(status: PublicacaoStatus | null | undefined): string {
  switch (status) {
    case 'publicada':
      return 'Publicada';
    case 'programada':
      return 'Programada';
    case 'nao_publicada':
      return 'Não publicada';
    case 'removida':
      return 'Removida';
    default:
      return 'Prevista';
  }
}
