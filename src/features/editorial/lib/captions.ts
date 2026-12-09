import type { ContentPlataforma } from '../../../lib/databaseTypes.ts';
import { CONTENT_STATUS, normalizeContentStatus } from '../../contents/lib/contentPipeline.ts';
import { mesmoDestino, publicacaoOriginal, publicacaoPublicada, type DestinoPlataforma } from './destinations.ts';

/**
 * Regras da legenda. Valem para Roteiro, Legendas e Séries; nenhuma tela decide sozinha.
 *
 * - Legenda-base compartilhada: o texto de origem do conteúdo.
 * - Legenda desta publicação: o texto efetivo numa conta.
 * - Usando legenda-base: a publicação acompanha a base (`legendaPropria` falso).
 * - Versão própria: a publicação tem texto independente (`legendaPropria` verdadeiro).
 * - Publicação realizada: o texto usado fica preservado e nada o altera.
 */

type LegendaDaPublicacao = Pick<ContentPlataforma, 'legenda' | 'legendaPropria'>;
type PublicacaoComStatus = LegendaDaPublicacao & Pick<ContentPlataforma, 'status'>;

/** O mínimo do conteúdo para saber se ele foi postado antes do status por publicação. */
export type ConteudoDaLegenda = {
  status?: string | null;
  plataformas?: ReadonlyArray<Pick<ContentPlataforma, 'status'>> | null;
};

/**
 * Já foi ao ar. Status `publicada` vale sempre. Conteúdo Postado sem nenhuma
 * publicação marcada é do tempo em que o status era só do conteúdo: todas as
 * publicações dele contam como realizadas.
 */
export function publicacaoJaPostada(
  publicacao: Pick<ContentPlataforma, 'status'>,
  conteudo?: ConteudoDaLegenda | null,
): boolean {
  if (publicacao.status === 'publicada') return true;
  if (publicacao.status === 'nao_publicada' || publicacao.status === 'removida') return false;
  if (!conteudo || normalizeContentStatus(conteudo.status ?? '') !== CONTENT_STATUS.POSTADO) return false;
  return !(conteudo.plataformas ?? []).some(item => item.status === 'publicada');
}

/**
 * Texto efetivo da publicação. Versão própria usa o próprio texto. Sem base
 * gravada (conteúdo antigo), o texto que já estava na publicação continua valendo.
 */
export function legendaEfetiva(
  legendaBase: string | null | undefined,
  publicacao: LegendaDaPublicacao,
): string {
  if (publicacao.legendaPropria) return publicacao.legenda ?? '';
  if (legendaBase == null) return publicacao.legenda ?? '';
  return legendaBase;
}

/** A publicação tem legenda quando o texto efetivo tem conteúdo, venha da base ou não. */
export function temLegenda(legendaBase: string | null | undefined, publicacao: LegendaDaPublicacao): boolean {
  return legendaEfetiva(legendaBase, publicacao).trim().length > 0;
}

type HashtagsAParte = Partial<Pick<ContentPlataforma, 'hashtags'>>;

const HASHTAG = /#[\p{L}\p{N}_]+/gu;
const LINHA_SO_DE_HASHTAGS = /^\s*(#[\p{L}\p{N}_]+\s*)+$/u;

function comCerquilha(tag: string): string {
  return tag.startsWith('#') ? tag : `#${tag}`;
}

/** Hashtags escritas no texto da legenda, na ordem, sem repetir. */
export function hashtagsNaLegenda(texto: string): string[] {
  const tags: string[] = [];
  for (const tag of texto.match(HASHTAG) ?? []) {
    if (!tags.some(existente => existente.toLowerCase() === tag.toLowerCase())) tags.push(tag);
  }
  return tags;
}

/**
 * Hashtags novas vão para o fim da legenda: na última linha, quando ela já é só
 * de hashtags, ou num parágrafo novo. As que já estão no texto não se repetem.
 */
export function adicionarHashtagsAoFim(texto: string, tags: readonly string[]): string {
  const presentes = hashtagsNaLegenda(texto).map(tag => tag.toLowerCase());
  const novas: string[] = [];
  for (const tag of tags.map(item => comCerquilha(item.trim())).filter(item => item.length > 1)) {
    const chave = tag.toLowerCase();
    if (presentes.includes(chave) || novas.some(item => item.toLowerCase() === chave)) continue;
    novas.push(tag);
  }
  if (novas.length === 0) return texto;
  const corpo = texto.replace(/\s+$/, '');
  if (!corpo) return novas.join(' ');
  const ultimaLinha = corpo.slice(corpo.lastIndexOf('\n') + 1);
  return LINHA_SO_DE_HASHTAGS.test(ultimaLinha)
    ? `${corpo} ${novas.join(' ')}`
    : `${corpo}\n\n${novas.join(' ')}`;
}

/**
 * Remove uma hashtag do texto da legenda (sem diferenciar maiúsculas), limpando
 * espaços extras e linhas vazias que sobrarem no fim.
 */
export function removerHashtagDaLegenda(texto: string, tag: string): string {
  const alvo = comCerquilha(tag.trim());
  if (alvo.length <= 1) return texto;
  const escapada = alvo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const padrao = new RegExp(`(^|[^\\p{L}\\p{N}_])${escapada}(?![\\p{L}\\p{N}_])`, 'giu');
  const semTag = texto
    .split('\n')
    .map(linha => {
      if (!padrao.test(linha)) return linha;
      padrao.lastIndex = 0;
      return linha
        .replace(padrao, '$1')
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/^[ \t]+|[ \t]+$/g, '');
    })
    .join('\n');
  return semTag
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\s+$/g, '');
}

/**
 * Legenda de uma conta com as hashtags dentro do texto. Hashtags guardadas à
 * parte, de telas antigas, entram no fim sem repetir as que já estão escritas.
 */
export function legendaComHashtags(
  legendaBase: string | null | undefined,
  publicacao: LegendaDaPublicacao & HashtagsAParte,
): string {
  const texto = legendaEfetiva(legendaBase, publicacao);
  const aParte = (publicacao.hashtags ?? '').split(/\s+/).filter(Boolean);
  return aParte.length > 0 ? adicionarHashtagsAoFim(texto, aParte) : texto;
}

export type EstadoLegenda = 'base' | 'propria' | 'publicada';

export function estadoLegenda(
  publicacao: PublicacaoComStatus,
  conteudo?: ConteudoDaLegenda | null,
): EstadoLegenda {
  if (publicacaoJaPostada(publicacao, conteudo)) return 'publicada';
  return publicacao.legendaPropria ? 'propria' : 'base';
}

export const ESTADO_LEGENDA_ROTULO: Record<EstadoLegenda, string> = {
  base: 'Usando legenda-base',
  propria: 'Versão própria',
  publicada: 'Publicada · texto preservado',
};

/** Guarda o texto efetivo como texto da publicação. Usado quando ela vai ao ar. */
export function congelarLegenda<T extends LegendaDaPublicacao>(
  legendaBase: string | null | undefined,
  publicacao: T,
): T {
  return { ...publicacao, legendaPropria: true, legenda: legendaEfetiva(legendaBase, publicacao) };
}

/**
 * Altera a legenda-base. Só as publicações não realizadas que continuam usando a
 * base passam a mostrar o texto novo. Versões próprias ficam como estão. Uma
 * publicação realizada que ainda acompanhava a base é congelada com o texto
 * anterior, para nunca mudar depois de ir ao ar.
 */
export function atualizarLegendaBase<T extends PublicacaoComStatus>(input: {
  anterior: string | null | undefined;
  nova: string;
  publicacoes: readonly T[];
  conteudo?: ConteudoDaLegenda | null;
}): { legendaBase: string; publicacoes: T[] } {
  return {
    legendaBase: input.nova,
    publicacoes: input.publicacoes.map(item => {
      if (item.legendaPropria) return item;
      if (publicacaoJaPostada(item, input.conteudo)) return congelarLegenda(input.anterior, item);
      return { ...item, legenda: input.nova };
    }),
  };
}

/** Mantido para quem só tem o texto novo. Sem a base anterior, realizadas são congeladas com o próprio texto. */
export function editarLegendaBase<T extends PublicacaoComStatus>(
  legendaBase: string,
  publicacoes: readonly T[],
): { legendaBase: string; publicacoes: T[] } {
  return atualizarLegendaBase({ anterior: null, nova: legendaBase, publicacoes });
}

function naoRealizadaComId<T extends PublicacaoComStatus & Pick<ContentPlataforma, 'id'>>(
  item: T,
  publicacaoId: string,
  conteudo?: ConteudoDaLegenda | null,
): boolean {
  return item.id === publicacaoId && !publicacaoJaPostada(item, conteudo);
}

/** "Criar versão própria": a publicação parte do texto que mostra agora e passa a ser independente. */
export function criarVersaoPropria<T extends PublicacaoComStatus & Pick<ContentPlataforma, 'id'>>(
  legendaBase: string | null | undefined,
  publicacoes: readonly T[],
  publicacaoId: string,
  conteudo?: ConteudoDaLegenda | null,
): T[] {
  return publicacoes.map(item => {
    if (!naoRealizadaComId(item, publicacaoId, conteudo) || item.legendaPropria) return item;
    return { ...item, legendaPropria: true, legenda: legendaEfetiva(legendaBase, item) };
  });
}

/** Editar uma versão própria muda só aquela publicação. */
export function editarVersaoPropria<T extends PublicacaoComStatus & Pick<ContentPlataforma, 'id'>>(
  publicacoes: readonly T[],
  publicacaoId: string,
  texto: string,
  conteudo?: ConteudoDaLegenda | null,
): T[] {
  return publicacoes.map(item => (
    naoRealizadaComId(item, publicacaoId, conteudo)
      ? { ...item, legendaPropria: true, legenda: texto }
      : item
  ));
}

/**
 * Legenda da conta na Gestão: o texto leva as hashtags dentro. As que estavam
 * guardadas à parte já aparecem no texto, então o campo separado fica vazio.
 */
export function editarLegendaDaConta<T extends PublicacaoComStatus & Pick<ContentPlataforma, 'id'> & HashtagsAParte>(
  publicacoes: readonly T[],
  publicacaoId: string,
  texto: string,
  conteudo?: ConteudoDaLegenda | null,
): T[] {
  return publicacoes.map(item => (
    naoRealizadaComId(item, publicacaoId, conteudo)
      ? { ...item, legendaPropria: true, legenda: texto, hashtags: '' }
      : item
  ));
}

/**
 * "Voltar a usar a legenda-base": descarta o texto próprio e a publicação passa
 * a acompanhar a base atual. Publicação realizada não volta.
 */
export function voltarParaBase<T extends PublicacaoComStatus & Pick<ContentPlataforma, 'id'>>(
  legendaBase: string | null | undefined,
  publicacoes: readonly T[],
  publicacaoId: string,
  conteudo?: ConteudoDaLegenda | null,
): T[] {
  return publicacoes.map(item => (
    naoRealizadaComId(item, publicacaoId, conteudo)
      ? { ...item, legendaPropria: false, legenda: legendaBase ?? '' }
      : item
  ));
}

/**
 * Publicações que recebem "Usar esta legenda em todas": as outras contas marcadas,
 * ainda não realizadas. "Não foi ao ar" e "Removida" já não são destino.
 */
export function destinosDaCopia<T extends PublicacaoComStatus & Pick<ContentPlataforma, 'id'>>(
  publicacoes: readonly T[],
  origemId: string,
  conteudo?: ConteudoDaLegenda | null,
): T[] {
  return publicacoes.filter(item =>
    item.id !== origemId
    && item.status !== 'nao_publicada'
    && item.status !== 'removida'
    && !publicacaoJaPostada(item, conteudo),
  );
}

/**
 * Publicações que levariam uma legenda escrita junto ao desmarcar a conta (as originais ainda
 * não publicadas, como em `alternarDestino`). Pede confirmação antes. A legenda-base não é
 * apagada; só conta o texto guardado na própria publicação.
 */
export function legendasQueSeriamApagadas<T extends LegendaDaPublicacao & Pick<ContentPlataforma, 'platformId' | 'publicationKind' | 'status'>>(
  legendaBase: string | null | undefined,
  publicacoes: readonly T[],
  conta: DestinoPlataforma,
): T[] {
  return publicacoes.filter(item =>
    publicacaoOriginal(item)
    && mesmoDestino(item.platformId, conta)
    && !publicacaoPublicada(item)
    && (item.legendaPropria || legendaBase == null)
    && (item.legenda ?? '').trim().length > 0,
  );
}

/** Destinos que já têm texto e perderiam esse texto na cópia. Pede confirmação antes. */
export function legendasQueSeriamSubstituidas<T extends PublicacaoComStatus & Pick<ContentPlataforma, 'id'> & HashtagsAParte>(
  legendaBase: string | null | undefined,
  publicacoes: readonly T[],
  origemId: string,
  conteudo?: ConteudoDaLegenda | null,
): T[] {
  const origem = publicacoes.find(item => item.id === origemId);
  const texto = origem ? legendaComHashtags(legendaBase, origem) : '';
  return destinosDaCopia(publicacoes, origemId, conteudo).filter(item => {
    const atual = legendaComHashtags(legendaBase, item);
    return atual.trim().length > 0 && atual !== texto;
  });
}

/** Destinos que ainda estão sem legenda (recebem a cópia sem sobrescrever nada). */
export function destinosVaziosDaCopia<T extends PublicacaoComStatus & Pick<ContentPlataforma, 'id'> & HashtagsAParte>(
  legendaBase: string | null | undefined,
  publicacoes: readonly T[],
  origemId: string,
  conteudo?: ConteudoDaLegenda | null,
): T[] {
  return destinosDaCopia(publicacoes, origemId, conteudo).filter(
    item => legendaComHashtags(legendaBase, item).trim().length === 0,
  );
}

/**
 * Copia o texto da publicação aberta apenas para as outras contas ainda vazias
 * e não realizadas. Contas que já têm texto permanecem intactas.
 */
export function copiarLegendaParaVazias<T extends PublicacaoComStatus & Pick<ContentPlataforma, 'id'> & HashtagsAParte>(
  legendaBase: string | null | undefined,
  publicacoes: readonly T[],
  origemId: string,
  conteudo?: ConteudoDaLegenda | null,
): T[] {
  const origem = publicacoes.find(item => item.id === origemId);
  if (!origem) return [...publicacoes];
  const texto = legendaComHashtags(legendaBase, origem);
  const destinos = new Set(destinosVaziosDaCopia(legendaBase, publicacoes, origemId, conteudo).map(item => item.id));
  if (destinos.size === 0) return [...publicacoes];
  return publicacoes.map(item => (
    destinos.has(item.id) ? { ...item, legendaPropria: true, legenda: texto, hashtags: '' } : item
  ));
}

/**
 * "Usar esta legenda em todas": o texto da publicação aberta, com as hashtags,
 * vai para as outras não realizadas. Cada uma recebe uma cópia própria; editar
 * uma depois não muda as outras.
 */
export function copiarLegendaParaTodas<T extends PublicacaoComStatus & Pick<ContentPlataforma, 'id'> & HashtagsAParte>(
  legendaBase: string | null | undefined,
  publicacoes: readonly T[],
  origemId: string,
  conteudo?: ConteudoDaLegenda | null,
): T[] {
  const origem = publicacoes.find(item => item.id === origemId);
  if (!origem) return [...publicacoes];
  const texto = legendaComHashtags(legendaBase, origem);
  const destinos = new Set(destinosDaCopia(publicacoes, origemId, conteudo).map(item => item.id));
  return publicacoes.map(item => (
    destinos.has(item.id) ? { ...item, legendaPropria: true, legenda: texto, hashtags: '' } : item
  ));
}

/** Por rede, como antes. As telas novas usam `criarVersaoPropria` pelo id da publicação. */
export function adaptarLegenda<T extends ContentPlataforma>(
  legendaBase: string | null | undefined,
  publicacoes: readonly T[],
  plataforma: DestinoPlataforma,
): T[] {
  return publicacoes.map(item => {
    if (!publicacaoOriginal(item) || !mesmoDestino(item.platformId, plataforma)) return item;
    if (item.legendaPropria || publicacaoJaPostada(item)) return item;
    return {
      ...item,
      legendaPropria: true,
      legenda: legendaEfetiva(legendaBase, item),
    };
  });
}

/**
 * Edição da legenda-base. Na primeira vez (conteúdo antigo, sem base gravada),
 * publicações que já tinham um texto diferente ficam com versão própria, para
 * não perder o que estava escrito; a publicação em edição, quando houver,
 * passa a seguir a base. Realizadas nunca mudam.
 */
export function definirLegendaCompartilhada<T extends ContentPlataforma>(input: {
  legendaBaseAtual: string | null | undefined;
  novoTexto: string;
  publicacoes: readonly T[];
  plataformaEditada?: DestinoPlataforma | null;
  conteudo?: ConteudoDaLegenda | null;
}): { legendaBase: string; publicacoes: T[] } {
  if (input.legendaBaseAtual != null) {
    return atualizarLegendaBase({
      anterior: input.legendaBaseAtual,
      nova: input.novoTexto,
      publicacoes: input.publicacoes,
      conteudo: input.conteudo,
    });
  }

  const base = input.novoTexto;
  return {
    legendaBase: base,
    publicacoes: input.publicacoes.map(item => {
      if (item.legendaPropria) return item;
      if (publicacaoJaPostada(item, input.conteudo)) return congelarLegenda(null, item);
      const editando = input.plataformaEditada ? mesmoDestino(item.platformId, input.plataformaEditada) : false;
      const texto = (item.legenda ?? '').trim();
      if (!editando && texto && texto !== base.trim()) {
        return { ...item, legendaPropria: true };
      }
      if (!publicacaoOriginal(item) && texto && texto !== base.trim()) {
        return { ...item, legendaPropria: true };
      }
      return { ...item, legenda: base, legendaPropria: false };
    }),
  };
}

/**
 * Regra de migração das legendas já gravadas, descrita no E4.
 * Não roda sozinha e não é SQL. A base vem da rede de referência.
 * Rede com texto diferente fica com legenda própria.
 */
export function migrarLegendas<T extends ContentPlataforma>(input: {
  legendaBase: string | null | undefined;
  publicacoes: readonly T[];
  redeReferencia: DestinoPlataforma | null;
}): { legendaBase: string | null; publicacoes: T[] } {
  if (input.legendaBase != null) {
    return { legendaBase: input.legendaBase, publicacoes: [...input.publicacoes] };
  }

  const referencia = input.redeReferencia
    ? input.publicacoes.find(item =>
      publicacaoOriginal(item) && mesmoDestino(item.platformId, input.redeReferencia as DestinoPlataforma),
    )
    : undefined;
  const base = referencia?.legenda ?? '';

  return {
    legendaBase: base,
    publicacoes: input.publicacoes.map(item => {
      if (!publicacaoOriginal(item)) return item;
      const texto = (item.legenda ?? '').trim();
      if (texto && texto !== base.trim()) return { ...item, legendaPropria: true };
      return { ...item, legendaPropria: false };
    }),
  };
}

/**
 * Legenda de um conteúdo novo a partir da série: a base da série vira a base do
 * roteiro, e cada conta com versão própria na série começa com essa versão.
 * É uma cópia: mudar a série depois não reescreve o roteiro por conta própria.
 */
export function legendasDaSerie<T extends ContentPlataforma>(
  serie: { legendaBase?: string | null; plataformas?: ReadonlyArray<{ platformId: string; legenda?: string | null }> } | null | undefined,
  publicacoes: readonly T[],
  contas: readonly DestinoPlataforma[] = [],
): { legendaBase: string | null; publicacoes: T[] } {
  const base = serie?.legendaBase?.trim() ? serie.legendaBase : null;
  return {
    legendaBase: base,
    publicacoes: publicacoes.map(item => {
      if (item.legendaPropria) return item;
      const conta = contas.find(destino => mesmoDestino(item.platformId, destino));
      const versao = serie?.plataformas?.find(plataforma =>
        plataforma.platformId === item.platformId || (conta && mesmoDestino(plataforma.platformId, conta)),
      )?.legenda;
      if (versao?.trim()) return { ...item, legendaPropria: true, legenda: versao };
      return { ...item, legendaPropria: false, legenda: base ?? item.legenda ?? '' };
    }),
  };
}
