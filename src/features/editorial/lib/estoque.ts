import type { ContentPlataforma, EnergiaNivel, FuncaoEditorial, FuncaoPadraoSerie, SerieTipoAgrupamento } from '../../../lib/databaseTypes.ts';
import { CONTENT_STATUS, normalizeContentStatus } from '../../contents/lib/contentPipeline.ts';
import { isPostableStock, isPublishedContent } from '../../recommendations/contentStock.ts';
import { cicloDaPublicacao } from './cicloPublicacao.ts';
import { lerFrequencia } from './frequenciaSerie.ts';
import { FUNCAO_LABELS, normalizarFormato } from './funcoes.ts';
import { objetivoDoConteudo, pilarDoConteudo } from './herancaSerie.ts';
import { normalizePublicacaoStatus, publicacaoAtiva } from './publicacaoSituacao.ts';
import { referenciaPublicacao, type ReferenciaSettings } from './referenciaPublicacao.ts';
import { tipoNaArvore } from './regraDeOuro.ts';
import { caminhoDaSerie } from './serieArvore.ts';

type PostableContent = Parameters<typeof isPostableStock>[0];

export type EstoqueContent = PostableContent & {
  /** Ausente conta como verdadeiro. A reserva pronta não usa mais este corte. */
  contaNaGrade?: boolean;
  formatoVisual?: string | null;
  plataformas?: readonly ContentPlataforma[];
  redeReferenciaCongeladaId?: string | null;
};

export type ReservaPronta = {
  /** Edição · Pronto, sem publicação prevista e nunca publicados. */
  ineditos: number;
  /** Já publicados, sem ciclo novo pendente (prevista/programada em ciclo 2+). */
  reaproveitar: number;
  /** Soma das duas filas. */
  total: number;
};

/**
 * Uma publicação só compromete o estoque livre quando tem data marcada
 * ou status confirmado (`programada` / `publicada`).
 * Destinos apenas selecionados (`prevista` / legado `agendada`, sem data) são intenção de distribuição.
 */
function temPrevisaoAtiva(plataformas: readonly ContentPlataforma[] | undefined): boolean {
  return (plataformas ?? []).some(item => {
    if (!publicacaoAtiva(item)) return false;
    const status = normalizePublicacaoStatus(item.status);
    return Boolean(item.publishDate) || status === 'programada' || status === 'publicada';
  });
}

function temCicloPendente(plataformas: readonly ContentPlataforma[] | undefined): boolean {
  return (plataformas ?? []).some(item =>
    cicloDaPublicacao(item) >= 2 && publicacaoAtiva(item) && item.status !== 'publicada',
  );
}

/**
 * Gravado, em Produção, sem a etiqueta editar, e sem data de referência.
 * Agendado fica de fora. Não inventa status novo.
 * @deprecated Preferir `reservaPronta` (Inéditos / Para reaproveitar).
 */
export function entraNoEstoque(content: EstoqueContent, settings?: ReferenciaSettings): boolean {
  if (!isPostableStock(content)) return false;
  const ref = referenciaPublicacao(content, settings ?? { redeReferenciaId: null });
  return ref.data == null && !ref.soEmOutrasRedes;
}

/** Reserva pronta: inéditos sem destinação + publicados disponíveis para reaproveitar. */
export function reservaPronta(
  contents: readonly EstoqueContent[],
  settings?: ReferenciaSettings,
): ReservaPronta {
  const refSettings = settings ?? { redeReferenciaId: null };
  let ineditos = 0;
  let reaproveitar = 0;

  for (const content of contents) {
    if (content.deletedAt) continue;

    if (isPublishedContent(content) || normalizeContentStatus(content.status) === CONTENT_STATUS.POSTADO) {
      // Já ao ar: entra em reaproveitar se não há ciclo novo pendente.
      if (!temCicloPendente(content.plataformas)) reaproveitar += 1;
      continue;
    }

    if (!isPostableStock(content)) continue;
    const ref = referenciaPublicacao(content, refSettings);
    if (ref.soEmOutrasRedes) continue;
    if (ref.data != null) continue;
    if (temPrevisaoAtiva(content.plataformas)) continue;
    ineditos += 1;
  }

  return { ineditos, reaproveitar, total: ineditos + reaproveitar };
}

export function contarEstoque(
  contents: readonly EstoqueContent[],
  settings?: ReferenciaSettings,
): number {
  return reservaPronta(contents, settings).total;
}

/** Sem desejado, só a contagem. Um campo vazio não vira alvo. */
export function textoEstoque(contagem: number, desejado: number | null): string {
  if (desejado == null) return contagem === 1 ? '1 pronto' : `${contagem} prontos`;
  return `${contagem} de ${desejado}`;
}

/** Limite 8 e reserva 3 → “Séries 4 de 5 · Fora das séries 2 de 3”. */
export function rotuloCapacidadeSeries(input: {
  limite: number | null;
  reservaFora: number | null;
  comSerie: number;
  semSerie: number;
}): string | null {
  if (input.limite == null || input.reservaFora == null) return null;
  const metaFora = Math.min(Math.max(0, input.reservaFora), input.limite);
  const metaSeries = input.limite - metaFora;
  return `Séries ${input.comSerie} de ${metaSeries} · Fora das séries ${input.semSerie} de ${metaFora}`;
}

// ---------------------------------------------------------------------------
// Fase 2 (Seção 15): Análise completa de estoque, prontidão real e cobertura
// ---------------------------------------------------------------------------

export type ConteudoProntoCheck = {
  status: string;
  deletedAt?: string | null;
  archivedAt?: string | null;
  recordedAt?: string | null;
  postedAt?: string | null;
  edicaoConcluidaEm?: string | null;
  edicaoDispensada?: boolean | null;
  writingMode?: string | null;
  formatoVisual?: string | null;
  versaoVigente?: boolean | null;
};

const FORMATOS_SEM_GRAVACAO = new Set([
  'carrossel',
  'post estatico',
  'imagem',
  'texto',
  'newsletter',
  'artigo',
  'thread',
  'foto',
]);

/** Verifica se o formato dispensa gravação de vídeo (ex.: carrossel, imagem, texto). */
export function formatoDispensaGravacao(
  content: Pick<ConteudoProntoCheck, 'writingMode' | 'formatoVisual'>,
): boolean {
  if (content.writingMode === 'carrossel') return true;
  const norm = normalizarFormato(content.formatoVisual);
  if (!norm) return false;
  if (FORMATOS_SEM_GRAVACAO.has(norm)) return true;
  return norm.includes('carrossel') || norm.includes('post estatico') || norm.includes('imagem');
}

/**
 * Determina se um conteúdo está efetivamente pronto para publicar respeitando o formato:
 * - Carrossel / estático / texto: pronto com `edicaoConcluidaEm` ou `edicaoDispensada`, mesmo sem `recordedAt`.
 * - Vídeo (padrão): exige `recordedAt` E (`edicaoConcluidaEm` ou `edicaoDispensada`).
 * - Nunca assume que status `Produção` = gravado nem que `Edição` = pronto.
 * - Exclui deletados, arquivados, versões antigas (`versaoVigente === false`) e já publicados.
 */
export function estaProntoParaPublicar(content: ConteudoProntoCheck): boolean {
  if (content.deletedAt || content.archivedAt) return false;
  if (content.versaoVigente === false) return false;
  const status = normalizeContentStatus(content.status);
  if (status === CONTENT_STATUS.POSTADO || content.postedAt) return false;
  if (
    status === CONTENT_STATUS.IDEIA
    || status === CONTENT_STATUS.ROTEIRO
    || status === CONTENT_STATUS.REVISADO
  ) {
    return false;
  }

  const finalizado = Boolean(content.edicaoConcluidaEm) || content.edicaoDispensada === true;
  if (!finalizado) return false;

  if (formatoDispensaGravacao(content)) {
    return status === CONTENT_STATUS.PRODUCAO || status === CONTENT_STATUS.EDICAO;
  }

  // Vídeo exige gravação efetiva + edição concluída ou dispensada.
  return Boolean(content.recordedAt);
}

export type AnaliseEstoqueContent = ConteudoProntoCheck & {
  id: string;
  title?: string | null;
  pilarId?: string | null;
  pilarOrigem?: string | null;
  seriesId?: string | null;
  funcao?: FuncaoEditorial | null;
  funcaoOrigem?: string | null;
  classificacaoCongeladaEm?: string | null;
  energiaNecessaria?: EnergiaNivel | null;
  publishDate?: string | null;
  publishTime?: string | null;
  redeReferenciaCongeladaId?: string | null;
  plataformas?: readonly ContentPlataforma[] | null;
};

export type AnaliseEstoqueSerie = {
  id: string;
  name?: string | null;
  parentId?: string | null;
  tipoAgrupamento?: SerieTipoAgrupamento | null;
  usaTemporadas?: boolean | null;
  pilarPrincipalId?: string | null;
  pilarIds?: string[];
  semPilar?: boolean;
  funcaoPadrao?: FuncaoPadraoSerie | null;
  energiaPadrao?: EnergiaNivel | null;
  formatoVisualPadrao?: readonly string[] | null;
  frequenciaRecomendada?: string | null;
  frequenciaVezes?: number | null;
  frequenciaUnidade?: string | null;
  frequenciaAPartirDe?: string | null;
};

export type AnaliseEstoquePilar = {
  id: string;
  nome: string;
  ativo?: boolean;
};

export type AnaliseEstoquePostIt = {
  id: string;
  contentId?: string | null;
  date?: string | null;
};

export type AnaliseEstoqueSettings = {
  redeReferenciaId?: string | null;
  limiteSemanal?: number | null;
  preferencias?: {
    redeReferenciaId?: string | null;
    limiteSemanal?: number | null;
  } | null;
};

export type BucketsEstoque = {
  totalAtivos: number;
  ideias: number;
  roteiros: number;
  aguardandoProducao: number;
  gravados: number;
  emEdicao: number;
  finalizados: number;
  prontosLivres: number;
  comprometidos: number;
  reservadosPostIt: number;
  publicados: number;
  reaproveitaveis: number;
};

export type GrupoEstoque = {
  id: string;
  rotulo: string;
  buckets: BucketsEstoque;
  metaSemanal: number | null;
  coberturaRealSemanas: number | null;
  coberturaPotencialSemanas: number | null;
};

export type ResultadoAnaliseEstoque = {
  resumo: BucketsEstoque;
  metaSemanal: number | null;
  coberturaRealSemanas: number | null;
  coberturaPotencialSemanas: number | null;
  porPilar: Record<string, GrupoEstoque>;
  porFamilia: Record<string, GrupoEstoque>;
  porSerie: Record<string, GrupoEstoque>;
  porQuadro: Record<string, GrupoEstoque>;
  porFuncao: Record<string, GrupoEstoque>;
  porFormato: Record<string, GrupoEstoque>;
  porEnergia: Record<string, GrupoEstoque>;
  porPlataforma: Record<string, GrupoEstoque>;
  porEtapa: Record<string, GrupoEstoque>;
};

function bucketsVazios(): BucketsEstoque {
  return {
    totalAtivos: 0,
    ideias: 0,
    roteiros: 0,
    aguardandoProducao: 0,
    gravados: 0,
    emEdicao: 0,
    finalizados: 0,
    prontosLivres: 0,
    comprometidos: 0,
    reservadosPostIt: 0,
    publicados: 0,
    reaproveitaveis: 0,
  };
}

function arredondarCobertura(valor: number): number {
  return Math.round(valor * 100) / 100;
}

function calcularCobertura(numerador: number, metaSemanal: number | null): number | null {
  if (metaSemanal == null || !Number.isFinite(metaSemanal) || metaSemanal <= 0) return null;
  return arredondarCobertura(numerador / metaSemanal);
}

function metaSemanalDaSerie(serie: AnaliseEstoqueSerie): number | null {
  const freq = lerFrequencia({
    frequenciaRecomendada: serie.frequenciaRecomendada,
    vezes: serie.frequenciaVezes,
    unidade: serie.frequenciaUnidade,
    aPartirDe: serie.frequenciaAPartirDe,
  });
  if (freq.unidade === 'sob-demanda') return null;
  const vezes = freq.vezes ?? 1;
  if (vezes <= 0) return null;
  switch (freq.unidade) {
    case 'semana': return vezes;
    case 'quinzena': return vezes / 2;
    case 'mes': return vezes / 4;
    case 'bimestre': return vezes / 8;
    case 'trimestre': return vezes / 13;
    case 'semestre': return vezes / 26;
    default: return null;
  }
}

function temCompromissoConfirmado(
  content: AnaliseEstoqueContent,
  refSettings: ReferenciaSettings,
): boolean {
  const ref = referenciaPublicacao(content, refSettings);
  if (ref.data != null) return true;
  if (content.publishDate) return true;
  return temPrevisaoAtiva(content.plataformas ?? undefined);
}

function resolverEnergiaConteudo(
  content: AnaliseEstoqueContent,
  series: readonly AnaliseEstoqueSerie[],
): EnergiaNivel | null {
  if (content.energiaNecessaria) return content.energiaNecessaria;
  if (!content.seriesId) return null;
  const porId = new Map(series.map(s => [s.id, s]));
  const caminho = caminhoDaSerie(content.seriesId, series).reverse();
  for (const no of caminho) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === 'familia') continue;
    if (s.energiaPadrao) return s.energiaPadrao;
  }
  return null;
}

function resolverFormatoConteudo(
  content: AnaliseEstoqueContent,
  series: readonly AnaliseEstoqueSerie[],
): string | null {
  if (content.formatoVisual?.trim()) return content.formatoVisual.trim();
  if (content.writingMode === 'carrossel') return 'Carrossel';
  if (!content.seriesId) return null;
  const porId = new Map(series.map(s => [s.id, s]));
  const caminho = caminhoDaSerie(content.seriesId, series).reverse();
  for (const no of caminho) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === 'familia') continue;
    const primeiro = (s.formatoVisualPadrao ?? []).map(v => v.trim()).find(Boolean);
    if (primeiro) return primeiro;
  }
  return null;
}

type ClassificacaoItem = {
  ideia: boolean;
  roteiro: boolean;
  aguardandoProducao: boolean;
  gravado: boolean;
  emEdicao: boolean;
  finalizado: boolean;
  prontoLivre: boolean;
  comprometido: boolean;
  reservadoPostIt: boolean;
  publicado: boolean;
  reaproveitavel: boolean;
  etapa: string;
};

function classificarConteudo(
  content: AnaliseEstoqueContent,
  postItContentIds: ReadonlySet<string>,
  refSettings: ReferenciaSettings,
): ClassificacaoItem {
  const status = normalizeContentStatus(content.status);
  const publicado = status === CONTENT_STATUS.POSTADO || Boolean(content.postedAt);
  if (publicado) {
    return {
      ideia: false,
      roteiro: false,
      aguardandoProducao: false,
      gravado: false,
      emEdicao: false,
      finalizado: false,
      prontoLivre: false,
      comprometido: false,
      reservadoPostIt: false,
      publicado: true,
      reaproveitavel: !temCicloPendente(content.plataformas ?? undefined),
      etapa: CONTENT_STATUS.POSTADO,
    };
  }

  const comprometido = temCompromissoConfirmado(content, refSettings);
  const reservadoPostIt = !comprometido && postItContentIds.has(content.id);
  const finalizado = estaProntoParaPublicar(content);
  const prontoLivre = finalizado && !comprometido;

  const ideia = status === CONTENT_STATUS.IDEIA;
  const roteiro = status === CONTENT_STATUS.ROTEIRO || status === CONTENT_STATUS.REVISADO;
  const gravado = !finalizado && status === CONTENT_STATUS.PRODUCAO && Boolean(content.recordedAt);
  const aguardandoProducao = !finalizado && status === CONTENT_STATUS.PRODUCAO && !content.recordedAt;
  const emEdicao = !finalizado && status === CONTENT_STATUS.EDICAO;

  return {
    ideia,
    roteiro,
    aguardandoProducao,
    gravado,
    emEdicao,
    finalizado,
    prontoLivre,
    comprometido,
    reservadoPostIt,
    publicado: false,
    reaproveitavel: false,
    etapa: status,
  };
}

function somarClassificacao(buckets: BucketsEstoque, c: ClassificacaoItem): void {
  buckets.totalAtivos += 1;
  if (c.ideia) buckets.ideias += 1;
  if (c.roteiro) buckets.roteiros += 1;
  if (c.aguardandoProducao) buckets.aguardandoProducao += 1;
  if (c.gravado) buckets.gravados += 1;
  if (c.emEdicao) buckets.emEdicao += 1;
  if (c.finalizado) buckets.finalizados += 1;
  if (c.prontoLivre) buckets.prontosLivres += 1;
  if (c.comprometido) buckets.comprometidos += 1;
  if (c.reservadoPostIt) buckets.reservadosPostIt += 1;
  if (c.publicado) buckets.publicados += 1;
  if (c.reaproveitavel) buckets.reaproveitaveis += 1;
}

function acumularGrupo(
  mapa: Record<string, GrupoEstoque>,
  id: string,
  rotulo: string,
  classificacao: ClassificacaoItem,
  metaSemanal: number | null = null,
): void {
  let grupo = mapa[id];
  if (!grupo) {
    grupo = {
      id,
      rotulo,
      buckets: bucketsVazios(),
      metaSemanal,
      coberturaRealSemanas: null,
      coberturaPotencialSemanas: null,
    };
    mapa[id] = grupo;
  }
  somarClassificacao(grupo.buckets, classificacao);
}

function finalizarCoberturas(mapa: Record<string, GrupoEstoque>): void {
  for (const grupo of Object.values(mapa)) {
    grupo.coberturaRealSemanas = calcularCobertura(grupo.buckets.prontosLivres, grupo.metaSemanal);
    grupo.coberturaPotencialSemanas = calcularCobertura(
      grupo.buckets.prontosLivres + grupo.buckets.roteiros,
      grupo.metaSemanal,
    );
  }
}

/**
 * Análise completa de estoque editorial (Seção 15):
 * - Exclui deletados, arquivados e versões antigas (`versaoVigente === false`).
 * - Separa prontos livres, comprometidos (calendário confirmado) e reservados por post-it preliminar.
 * - Agrupa por pilar, família, série, quadro, função, formato, energia, plataforma e etapa sem
 *   duplicar contagem nos totais globais.
 * - Calcula cobertura real (`prontosLivres / metaSemanal`) e potencial (`(prontosLivres + roteiros) / metaSemanal`).
 */
export function analisarEstoque(input: {
  contents: readonly AnaliseEstoqueContent[];
  series?: readonly AnaliseEstoqueSerie[];
  pilares?: readonly AnaliseEstoquePilar[];
  postIts?: readonly AnaliseEstoquePostIt[];
  settings?: AnaliseEstoqueSettings | null;
}): ResultadoAnaliseEstoque {
  const series = input.series ?? [];
  const pilares = input.pilares ?? [];
  const postIts = input.postIts ?? [];
  const settings = input.settings ?? {};

  const redeReferenciaId =
    settings.preferencias?.redeReferenciaId ?? settings.redeReferenciaId ?? null;
  const metaSemanalGlobal =
    settings.preferencias?.limiteSemanal ?? settings.limiteSemanal ?? null;
  const refSettings: ReferenciaSettings = { redeReferenciaId };

  const pilarPorId = new Map(pilares.map(p => [p.id, p]));
  const seriePorId = new Map(series.map(s => [s.id, s]));
  const postItContentIds = new Set(
    postIts.map(p => p.contentId).filter((id): id is string => Boolean(id)),
  );

  const resumo = bucketsVazios();
  const porPilar: Record<string, GrupoEstoque> = {};
  const porFamilia: Record<string, GrupoEstoque> = {};
  const porSerie: Record<string, GrupoEstoque> = {};
  const porQuadro: Record<string, GrupoEstoque> = {};
  const porFuncao: Record<string, GrupoEstoque> = {};
  const porFormato: Record<string, GrupoEstoque> = {};
  const porEnergia: Record<string, GrupoEstoque> = {};
  const porPlataforma: Record<string, GrupoEstoque> = {};
  const porEtapa: Record<string, GrupoEstoque> = {};

  for (const content of input.contents) {
    if (content.deletedAt || content.archivedAt) continue;
    if (content.versaoVigente === false) continue;

    const c = classificarConteudo(content, postItContentIds, refSettings);
    // Cada conteúdo conta exatamente UMA vez no resumo global.
    somarClassificacao(resumo, c);

    // Pilar
    const pilarId = pilarDoConteudo(content, series);
    const pilarKey = pilarId ?? '__sem_pilar__';
    const pilarRotulo = pilarId ? (pilarPorId.get(pilarId)?.nome ?? pilarId) : 'Sem pilar';
    acumularGrupo(porPilar, pilarKey, pilarRotulo, c);

    // Hierarquia: Família / Série / Quadro (sem duplicar dentro do mesmo nível)
    if (content.seriesId && seriePorId.has(content.seriesId)) {
      const caminho = caminhoDaSerie(content.seriesId, series);
      let familiaNo: AnaliseEstoqueSerie | null = null;
      let serieNo: AnaliseEstoqueSerie | null = null;
      let quadroNo: AnaliseEstoqueSerie | null = null;

      for (const no of caminho) {
        const s = seriePorId.get(no.id);
        if (!s) continue;
        const tipo = tipoNaArvore(s.id, series);
        if (tipo === 'familia') familiaNo = s;
        else if (tipo === 'serie') serieNo = s;
        else if (tipo === 'quadro') quadroNo = s;
      }

      if (familiaNo) {
        acumularGrupo(porFamilia, familiaNo.id, familiaNo.name ?? familiaNo.id, c);
      }
      if (serieNo) {
        acumularGrupo(
          porSerie,
          serieNo.id,
          serieNo.name ?? serieNo.id,
          c,
          metaSemanalDaSerie(serieNo),
        );
      }
      if (quadroNo) {
        acumularGrupo(porQuadro, quadroNo.id, quadroNo.name ?? quadroNo.id, c);
      }
    } else {
      acumularGrupo(porSerie, '__sem_serie__', 'Fora das séries', c);
    }

    // Função editorial
    const funcao = objetivoDoConteudo(content, series);
    const funcaoKey = funcao ?? '__sem_funcao__';
    const funcaoRotulo = funcao ? FUNCAO_LABELS[funcao] : 'Sem função';
    acumularGrupo(porFuncao, funcaoKey, funcaoRotulo, c);

    // Formato visual
    const formato = resolverFormatoConteudo(content, series);
    const formatoKey = formato ? normalizarFormato(formato) : '__sem_formato__';
    const formatoRotulo = formato ?? 'Sem formato';
    acumularGrupo(porFormato, formatoKey, formatoRotulo, c);

    // Energia
    const energia = resolverEnergiaConteudo(content, series);
    const energiaKey = energia ?? '__sem_energia__';
    const energiaRotulo = energia ?? 'Sem estimativa';
    acumularGrupo(porEnergia, energiaKey, energiaRotulo, c);

    // Plataforma (cada plataforma ativa distinta do conteúdo)
    const platsAtivas = new Set(
      (content.plataformas ?? [])
        .filter(publicacaoAtiva)
        .map(p => p.platformId)
        .filter(Boolean),
    );
    if (platsAtivas.size === 0) {
      acumularGrupo(porPlataforma, '__sem_plataforma__', 'Sem plataforma', c);
    } else {
      for (const platId of platsAtivas) {
        acumularGrupo(porPlataforma, platId, platId, c);
      }
    }

    // Etapa
    acumularGrupo(porEtapa, c.etapa, c.etapa, c);
  }

  finalizarCoberturas(porPilar);
  finalizarCoberturas(porFamilia);
  finalizarCoberturas(porSerie);
  finalizarCoberturas(porQuadro);
  finalizarCoberturas(porFuncao);
  finalizarCoberturas(porFormato);
  finalizarCoberturas(porEnergia);
  finalizarCoberturas(porPlataforma);
  finalizarCoberturas(porEtapa);

  return {
    resumo,
    metaSemanal: metaSemanalGlobal,
    coberturaRealSemanas: calcularCobertura(resumo.prontosLivres, metaSemanalGlobal),
    coberturaPotencialSemanas: calcularCobertura(
      resumo.prontosLivres + resumo.roteiros,
      metaSemanalGlobal,
    ),
    porPilar,
    porFamilia,
    porSerie,
    porQuadro,
    porFuncao,
    porFormato,
    porEnergia,
    porPlataforma,
    porEtapa,
  };
}
