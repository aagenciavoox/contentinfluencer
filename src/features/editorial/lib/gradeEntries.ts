import type { Content, ContentPlataforma, FuncaoEditorial, Serie } from '../../../lib/databaseTypes.ts';
import { CONTENT_STATUS, normalizeContentStatus } from '../../contents/lib/contentPipeline.ts';
import { cicloDaPublicacao } from './cicloPublicacao.ts';
import { type ContaNaGradeOrigem } from './contaNaGradeOrigem.ts';
import { roteiroContaNaPostagem } from './publicacoes.ts';
import { type DestinoPlataforma, mesmoDestino, resolverRedeReferencia } from './destinations.ts';
import { etapaDoStatus, type Etapa } from './etapas.ts';
import { objetivoDoConteudo, pilarDoConteudo } from './herancaSerie.ts';
import { dataRealizada } from './markPublished.ts';
import { roteiroTemPauta } from './pautaConteudo.ts';
import { referenciaPublicacao } from './referenciaPublicacao.ts';

export type GradeEntry = {
  id: string;
  contentId: string;
  tipo: 'original' | 'repost';
  data: string | null;
  hora: string | null;
  contaNaGrade: boolean;
  pilarId: string | null;
  serieId: string | null;
  funcao: FuncaoEditorial | null;
  realizada: boolean;
  realizadaEm: string | null;
  /** Pauta do roteiro. O post-it ligado entra na contagem, não aqui. */
  temPauta?: boolean;
  /** Etapa do conteúdo. Postado na referência vira `postado`, qualquer que seja o status. */
  etapa?: Etapa;
  /** Só no item que nasce de um post-it na contagem do período. */
  postItId?: string | null;
  /** Temporada do episódio, quando o conteúdo está numa wave. */
  temporadaId?: string | null;
  /**
   * Publicações deste ciclo, uma por conta, com a data de cada uma. Só a contagem "Por publicação"
   * lê isto; vazio ou ausente, o ciclo vale 1.
   */
  publicacoes?: PublicacaoDaEntrada[];
};

/** Uma publicação do ciclo numa conta. Não publicada e removida ficam fora. */
export type PublicacaoDaEntrada = {
  platformId: string;
  /** yyyy-MM-dd: o dia em que saiu, quando publicada; senão, o dia previsto. */
  data: string | null;
  realizada: boolean;
  /** Desligada à mão na publicação: fica fora da meta. */
  contaNaGrade: boolean;
  etapa: Etapa;
};

/** A rede de referência vem das preferências. O espelho do topo continua valendo. */
export type GradeEntrySettings = {
  redeReferenciaId: string | null;
};

export type GradeContent = Pick<
  Content,
  | 'id'
  | 'status'
  | 'seriesId'
  | 'pilarId'
  | 'funcao'
  | 'funcaoOrigem'
  | 'classificacaoCongeladaEm'
  | 'contaNaGrade'
  | 'publishDate'
  | 'plataformas'
  | 'deletedAt'
> & Partial<Pick<Content, 'publishTime' | 'postedAt' | 'archivedAt' | 'formatoVisual' | 'script' | 'title' | 'pautaDefinida' | 'temporadaId' | 'writingMode'>> & {
  redeReferenciaCongeladaId?: string | null;
  scriptOrigem?: 'autor' | 'modelo' | string | null;
  contaNaGradeOrigem?: ContaNaGradeOrigem | null;
  pilarOrigem?: string | null;
};

export type GradeSerie = Pick<Serie, 'id' | 'funcaoPadrao'>
  & Partial<Pick<Serie, 'pilarPrincipalId' | 'pilarIds' | 'parentId' | 'semPilar' | 'tipoAgrupamento' | 'name'>>;

function dia(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match?.[1] ?? null;
}

function horaDe(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /(\d{2}):(\d{2})/.exec(value.trim());
  return match ? `${match[1]}:${match[2]}` : null;
}

export type Quando = { date: string | null; time: string | null };

/** Uma linha de content_plataformas vira publicação da entrada, com a data no fuso local. */
function publicacaoDaEntrada(publicacao: ContentPlataforma, etapaDoConteudo: Etapa): PublicacaoDaEntrada {
  const realizada = publicacao.status === 'publicada';
  const real = realizada ? quandoLocal(dataRealizada(publicacao)) : null;
  return {
    platformId: publicacao.platformId,
    data: real?.date ?? dia(publicacao.publishDate),
    realizada,
    contaNaGrade: publicacao.contaNaGrade !== false,
    etapa: realizada ? 'postado' : etapaDoConteudo,
  };
}

function publicacaoValida(publicacao: ContentPlataforma): boolean {
  return publicacao.status !== 'nao_publicada' && publicacao.status !== 'removida';
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** O instante salvo em UTC (API, postedAt) vira dia e hora locais. */
function quandoLocal(instante: string | null | undefined): Quando | null {
  if (!instante) return null;
  const date = new Date(instante);
  if (Number.isNaN(date.getTime())) return null;
  return {
    date: `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`,
    time: `${pad2(date.getHours())}:${pad2(date.getMinutes())}`,
  };
}

/**
 * Postado fica no dia em que foi ao ar, quando essa data foi informada.
 * Sem ela, fica na data planejada e, por último, no dia em que virou Postado.
 * Ainda não postado: a data planejada, sem mudança.
 */
export function quandoDoItem(
  content: Pick<GradeContent, 'postedAt'>,
  plano: Quando,
  postado: boolean,
  realizadaEm: string | null,
): Quando {
  if (!postado) return plano;
  return quandoLocal(realizadaEm)
    ?? (plano.date ? plano : null)
    ?? quandoLocal(content.postedAt)
    ?? plano;
}

function naRede(platformId: string, redeId: string | null, platforms: readonly DestinoPlataforma[]): boolean {
  if (!redeId) return false;
  const rede = resolverRedeReferencia(redeId, platforms);
  return rede != null && mesmoDestino(platformId, rede);
}

/**
 * Entradas da grade, calculadas. Não há tabela de entradas.
 * Cada roteiro conta uma vez no ciclo 1, na data da publicação de referência —
 * mesmo quando essa publicação está fora da rede de base.
 * Ciclos 2+ (repost) saem com tipo próprio: um item por ciclo, várias redes contam uma vez.
 * Sem publicação, a data do roteiro.
 */
export function buildGradeEntries({
  contents,
  series,
  settings,
  platforms = [],
}: {
  contents: readonly GradeContent[];
  series: readonly GradeSerie[];
  settings: GradeEntrySettings;
  /** Resolve a rede de referência por id ou nome. Sem ela, só casa publicações já gravadas com o mesmo id. */
  platforms?: readonly DestinoPlataforma[];
}): GradeEntry[] {
  const entradas: GradeEntry[] = [];

  for (const content of contents) {
    if (content.deletedAt || content.archivedAt) continue;

    // Mesma resolução da ficha e da Saúde: gravado vale, campo vazio sobe quadro → série.
    const funcao = objetivoDoConteudo(content, series);
    const redeDe = (platformId: string) =>
      platforms.find(plataforma => mesmoDestino(platformId, plataforma))?.rede ?? null;
    const pubsOriginais = (content.plataformas ?? [])
      .filter(publicacao => cicloDaPublicacao(publicacao) < 2 && publicacaoValida(publicacao));
    // Meta geral: 1 por roteiro, se houver peça que não é Stories. Só Stories fica fora.
    const contaNaGrade = roteiroContaNaPostagem({
      contaNaGrade: content.contaNaGrade !== false,
      contaNaGradeOrigem: content.contaNaGradeOrigem,
      formato: content.formatoVisual,
      funcao,
      writingMode: content.writingMode,
      publicacoes: pubsOriginais,
      redeDe,
    });
    const classificacao = {
      pilarId: pilarDoConteudo(content, series),
      serieId: content.seriesId ?? null,
      funcao,
      contaNaGrade,
      temPauta: roteiroTemPauta(content.scriptOrigem, content.script, content.pautaDefinida),
    };

    const ref = referenciaPublicacao(content, settings, platforms);
    // Só em outras redes: não preenche a grade (nem ciclo 1 nem reaproveitamento).
    if (ref.soEmOutrasRedes) continue;

    const realizada = ref.publicada
      || normalizeContentStatus(content.status) === CONTENT_STATUS.POSTADO;
    const etapa: Etapa = realizada ? 'postado' : etapaDoStatus(content.status);
    const realizadaEmOriginal = realizada
      ? (ref.publicacao ? dataRealizada(ref.publicacao) : content.postedAt ?? null)
      : null;
    const planoOriginal: Quando = { date: ref.data, time: ref.hora };
    const quandoOriginal = quandoDoItem(
      content,
      planoOriginal,
      realizada,
      ref.publicacao ? dataRealizada(ref.publicacao) : null,
    );

    entradas.push({
      id: `${content.id}:original`,
      contentId: content.id,
      tipo: 'original',
      data: quandoOriginal.date,
      hora: quandoOriginal.time,
      ...classificacao,
      realizada,
      realizadaEm: realizadaEmOriginal,
      etapa,
      ...(content.temporadaId ? { temporadaId: content.temporadaId } : {}),
      publicacoes: pubsOriginais.map(publicacao => publicacaoDaEntrada(publicacao, etapaDoStatus(content.status))),
    });

    const publicacoes = content.plataformas ?? [];
    const porCiclo = new Map<number, ContentPlataforma[]>();
    for (const publicacao of publicacoes) {
      const ciclo = cicloDaPublicacao(publicacao);
      if (ciclo < 2) continue;
      if (publicacao.status === 'nao_publicada' || publicacao.status === 'removida') continue;
      const lista = porCiclo.get(ciclo) ?? [];
      lista.push(publicacao);
      porCiclo.set(ciclo, lista);
    }

    for (const [ciclo, lista] of [...porCiclo.entries()].sort((a, b) => a[0] - b[0])) {
      const naRef = lista.find(item => naRede(item.platformId, ref.redeBaseId, platforms));
      // Com rede de base, o ciclo só entra se tiver publicação nela (como o repost antigo).
      if (ref.redeBaseId && !naRef) continue;
      const representante = naRef
        ?? [...lista].sort((a, b) => (a.publishDate ?? '').localeCompare(b.publishDate ?? ''))[0]
        ?? lista[0];
      if (!representante) continue;
      const publicada = lista.some(item => item.status === 'publicada');
      const realizadaEmRepost = publicada
        ? (naRef && naRef.status === 'publicada' ? dataRealizada(naRef) : dataRealizada(representante))
        : null;
      const planoRepost: Quando = {
        date: dia(representante.publishDate),
        time: horaDe(representante.publishTime),
      };
      const quandoRepost = quandoDoItem(content, planoRepost, publicada, realizadaEmRepost);
      const contaCiclo = lista.every(item => item.contaNaGrade !== false);
      entradas.push({
        id: `${content.id}:ciclo:${ciclo}`,
        contentId: content.id,
        tipo: 'repost',
        data: quandoRepost.date,
        hora: quandoRepost.time,
        ...classificacao,
        contaNaGrade: contaCiclo && roteiroContaNaPostagem({
          contaNaGrade: content.contaNaGrade !== false,
          contaNaGradeOrigem: content.contaNaGradeOrigem,
          formato: content.formatoVisual,
          funcao,
          writingMode: content.writingMode,
          publicacoes: lista,
          redeDe,
        }),
        realizada: publicada,
        realizadaEm: realizadaEmRepost,
        etapa: publicada ? 'postado' : etapa,
        publicacoes: lista.map(publicacao => publicacaoDaEntrada(publicacao, etapaDoStatus(content.status))),
      });
    }
  }

  return entradas;
}
