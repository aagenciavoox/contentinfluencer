import { addDays, format, getISODay, parseISO } from 'date-fns';
import type { ContentPlataforma, EnergiaNivel, SerieTipoAgrupamento } from '../../../lib/databaseTypes.ts';
import { CONTENT_STATUS, normalizeContentStatus } from '../../contents/lib/contentPipeline.ts';
import { estaProntoParaPublicar, formatoDispensaGravacao } from '../../editorial/lib/estoque.ts';
import { diasDePausa, intervaloTodoPausado, type PausaEditorial } from '../../editorial/lib/pausas.ts';
import { publicacaoAtiva } from '../../editorial/lib/publicacaoSituacao.ts';
import { tipoNaArvore } from '../../editorial/lib/regraDeOuro.ts';
import { caminhoDaSerie } from '../../editorial/lib/serieArvore.ts';

export type ModoDisponibilidadeSemana =
  | 'recuperacao'
  | 'reduzida'
  | 'normal'
  | 'ampliada'
  | 'pausa-gravacao';

export const FATOR_DISPONIBILIDADE: Record<ModoDisponibilidadeSemana, number> = {
  recuperacao: 0.45,
  reduzida: 0.6,
  normal: 1.0,
  ampliada: 1.3,
  'pausa-gravacao': 0,
};

export const PONTOS_ENERGIA: Record<EnergiaNivel, number> = {
  baixa: 1,
  média: 2,
  alta: 3,
};

/** Converte nível de energia em pontos (baixa=1, média=2, alta=3). Ausente devolve null (nunca 0 silencioso). */
export function pontosDeEnergia(energia: EnergiaNivel | string | null | undefined): number | null {
  if (!energia) return null;
  const norm = energia
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
  if (norm === 'baixa') return 1;
  if (norm === 'media') return 2;
  if (norm === 'alta') return 3;
  return null;
}

export type CapacidadeContent = {
  id: string;
  title?: string | null;
  status: string;
  deletedAt?: string | null;
  archivedAt?: string | null;
  versaoVigente?: boolean | null;
  seriesId?: string | null;
  energiaNecessaria?: EnergiaNivel | null;
  formatoVisual?: string | null;
  writingMode?: string | null;
  recordedAt?: string | null;
  postedAt?: string | null;
  edicaoConcluidaEm?: string | null;
  edicaoDispensada?: boolean | null;
  publishDate?: string | null;
  dataGravacaoPrevista?: string | null;
  fluxoProducao?: 'completo' | 'simplificado' | null;
  plataformas?: readonly ContentPlataforma[] | null;
};

export type CapacidadeSerie = {
  id: string;
  parentId?: string | null;
  tipoAgrupamento?: SerieTipoAgrupamento | null;
  energiaPadrao?: EnergiaNivel | null;
  fluxoProducaoPadrao?: 'completo' | 'simplificado' | null;
};

export type CompromissoAgendaCapacidade = {
  id?: string;
  date: string;
  titulo?: string | null;
  diaInteiro?: boolean;
  /** Quando informado >= 6 horas no dia de gravação, bloqueia o dia de gravação. */
  horasOcupadas?: number | null;
};

export type CapacidadeSettings = {
  diasGravacao?: readonly number[] | null;
  limiteGravacoesDia?: number | null;
  gravacaoMetaSemanal?: number | null;
  gravacaoMaximoSemanal?: number | null;
  pausas?: readonly PausaEditorial[] | null;
  preferencias?: {
    diasGravacao?: readonly number[] | null;
    limiteGravacoesDia?: number | null;
    gravacaoMetaSemanal?: number | null;
    gravacaoMaximoSemanal?: number | null;
  } | null;
};

export type ItemCapacidadeProducao = {
  contentId: string;
  titulo: string;
  energia: EnergiaNivel | null;
  pontos: number | null;
  dataReferencia: string | null;
};

export type ItemCapacidadeDistribuicao = {
  contentId: string;
  titulo: string;
  plataformasAtivas: number;
  /** Publicação/distribuição de material já gravado/pronto custa 0 esforço extra de gravação. */
  esforcoGravacao: 0;
};

export type ResultadoCapacidadeProducao = {
  semana: { inicio: string; fim: string };
  disponibilidade: ModoDisponibilidadeSemana;
  fatorDisponibilidade: number;
  diasGravacaoConfigurados: number[];
  diasGravacaoDisponiveis: string[];
  diasBloqueadosPausa: string[];
  diasBloqueadosAgenda: string[];
  limiteGravacoesDia: number | null;
  gravacaoMetaSemanal: number | null;
  capacidadeBaseItens: number | null;
  capacidadeAjustadaItens: number | null;
  capacidadePontosEnergia: number | null;
  itensProducao: ItemCapacidadeProducao[];
  itensDistribuicao: ItemCapacidadeDistribuicao[];
  totalItensProducao: number;
  totalPublicacoesDistribuicao: number;
  esforcoProducaoPontos: number;
  esforcoDistribuicaoPontos: 0;
  semEstimativa: {
    quantidade: number;
    contentIds: string[];
  };
  permitePublicarEstoquePronto: boolean;
  sobrecarga: boolean;
  motivos: string[];
};

const PONTOS_MEDIOS_POR_ITEM = 2;

function diaIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match?.[1] ?? null;
}

function diasDoIntervalo(inicio: string, fim: string): string[] {
  const dias: string[] = [];
  let cursor = parseISO(inicio);
  const termo = parseISO(fim);
  while (cursor <= termo && dias.length < 31) {
    dias.push(format(cursor, 'yyyy-MM-dd'));
    cursor = addDays(cursor, 1);
  }
  return dias;
}

function resolverEnergia(
  content: CapacidadeContent,
  series: readonly CapacidadeSerie[],
): EnergiaNivel | null {
  if (content.energiaNecessaria) return content.energiaNecessaria;
  if (!content.seriesId) return null;
  const porId = new Map(series.map(s => [s.id, s]));
  for (const no of caminhoDaSerie(content.seriesId, series).reverse()) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === 'familia') continue;
    if (s.energiaPadrao) return s.energiaPadrao;
  }
  return null;
}

function resolverFluxo(
  content: CapacidadeContent,
  series: readonly CapacidadeSerie[],
): 'completo' | 'simplificado' {
  if (content.fluxoProducao === 'simplificado' || content.fluxoProducao === 'completo') {
    return content.fluxoProducao;
  }
  if (!content.seriesId) return 'completo';
  const porId = new Map(series.map(s => [s.id, s]));
  for (const no of caminhoDaSerie(content.seriesId, series).reverse()) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === 'familia') continue;
    if (s.fluxoProducaoPadrao === 'simplificado' || s.fluxoProducaoPadrao === 'completo') {
      return s.fluxoProducaoPadrao;
    }
  }
  return 'completo';
}

function ehVideoLongo(content: CapacidadeContent): boolean {
  const fmt = (content.formatoVisual ?? '').trim().toLowerCase();
  if (fmt === 'video longo' || fmt === 'vídeo longo' || fmt === 'video-longo' || fmt === 'youtube longo') {
    return true;
  }
  if (content.writingMode === 'youtube') return true;
  return (content.plataformas ?? []).some(
    p => publicacaoAtiva(p) && p.formatoPublicacao === 'video-longo',
  );
}

/**
 * Estimativa unificada de esforço de produção (usada em capacidadeProducao e sugerirGradeSemana).
 * - Nunca trata energia ausente como 0 silencioso: usa fallback conservador por fluxo/formato
 *   e sinaliza `estimativaConservadora = true` para transparência em `semEstimativa`.
 * - Fluxo simplificado reduz o esforço base (ex.: TikTok espontâneo = 1 pt).
 * - Vídeo longo adiciona complexidade (+1.5 pts; sem energia = 3.5 pts).
 */
export function estimarEsforcoProducao(
  content: CapacidadeContent,
  series: readonly CapacidadeSerie[] = [],
): {
  energia: EnergiaNivel | null;
  pontos: number;
  estimativaConservadora: boolean;
  fluxo: 'completo' | 'simplificado';
  videoLongo: boolean;
} {
  const energia = resolverEnergia(content, series);
  const fluxo = resolverFluxo(content, series);
  const videoLongo = ehVideoLongo(content);
  const baseExplicita = pontosDeEnergia(energia);

  if (baseExplicita != null) {
    let pontos = baseExplicita;
    if (fluxo === 'simplificado' && !videoLongo) {
      pontos = Math.max(1, Math.round(pontos * 0.5 * 10) / 10);
    }
    if (videoLongo) {
      pontos = Math.round((pontos + 1.5) * 10) / 10;
    }
    return { energia, pontos, estimativaConservadora: false, fluxo, videoLongo };
  }

  // Fallback conservador (nunca 0!)
  const fallback = videoLongo ? 3.5 : fluxo === 'simplificado' ? 1 : PONTOS_MEDIOS_POR_ITEM;
  return { energia: null, pontos: fallback, estimativaConservadora: true, fluxo, videoLongo };
}

function precisaDeProducao(content: CapacidadeContent): boolean {
  const status = normalizeContentStatus(content.status);
  if (status === CONTENT_STATUS.POSTADO || content.postedAt) return false;
  if (estaProntoParaPublicar(content)) return false;
  // Vídeo já gravado não exige esforço novo de gravação (já está em edição/distribuição).
  if (!formatoDispensaGravacao(content) && content.recordedAt) return false;
  return true;
}

function dataDoConteudoNaSemana(
  content: CapacidadeContent,
  semana: { inicio: string; fim: string },
): string | null {
  const candidatas = [
    diaIso(content.dataGravacaoPrevista),
    diaIso(content.publishDate),
    ...(content.plataformas ?? [])
      .filter(publicacaoAtiva)
      .map(p => diaIso(p.publishDate)),
  ].filter((d): d is string => Boolean(d));

  return candidatas.find(d => d >= semana.inicio && d <= semana.fim) ?? null;
}

/**
 * Calcula a capacidade semanal de produção baseada em energia (Seção 16):
 * - Pontos: baixa=1, média=2, alta=3; ausente é rastreado em `semEstimativa` (nunca 0 silencioso).
 * - Modificadores semanais (`reduzida`=0.6, `normal`=1.0, `ampliada`=1.3, `pausa-gravacao`=0)
 *   sem alterar configurações permanentes; `pausa-gravacao` continua permitindo publicar estoque pronto.
 * - Separa produção (itens originais ainda não gravados) de distribuição (múltiplas plataformas de
 *   conteúdo já gravado/pronto = 0 esforço extra de gravação).
 */
export function calcularCapacidadeProducao(input: {
  semana: { inicio: string; fim: string };
  contents: readonly CapacidadeContent[];
  series?: readonly CapacidadeSerie[];
  settings?: CapacidadeSettings | null;
  disponibilidade?: ModoDisponibilidadeSemana;
  compromissosAgenda?: readonly CompromissoAgendaCapacidade[];
  pausas?: readonly PausaEditorial[];
  /** Se true, considera todos os `contents` passados mesmo sem data dentro da semana. */
  considerarTodosConteudos?: boolean;
}): ResultadoCapacidadeProducao {
  const semana = input.semana;
  const series = input.series ?? [];
  const settings = input.settings ?? {};
  const disponibilidade: ModoDisponibilidadeSemana = input.disponibilidade ?? 'normal';
  const fatorDisponibilidade = FATOR_DISPONIBILIDADE[disponibilidade];
  const pausas = input.pausas ?? settings.pausas ?? [];
  const compromissosAgenda = input.compromissosAgenda ?? [];

  const diasGravacaoConfigurados = [
    ...(settings.preferencias?.diasGravacao ?? settings.diasGravacao ?? []),
  ];
  const limiteGravacoesDia =
    settings.preferencias?.limiteGravacoesDia ?? settings.limiteGravacoesDia ?? null;
  const gravacaoMetaSemanal =
    settings.preferencias?.gravacaoMetaSemanal ?? settings.gravacaoMetaSemanal ?? null;

  const pausasGravacaoSet = new Set(diasDePausa(pausas, { tipo: 'gravacao' }, semana));
  const semanaTodaPausadaPublicacao = intervaloTodoPausado(pausas, { tipo: 'publicacao' }, semana);
  const permitePublicarEstoquePronto = !semanaTodaPausadaPublicacao;

  const agendaBloqueioSet = new Set<string>();
  for (const comp of compromissosAgenda) {
    const d = diaIso(comp.date);
    if (!d || d < semana.inicio || d > semana.fim) continue;
    if (comp.diaInteiro || (typeof comp.horasOcupadas === 'number' && comp.horasOcupadas >= 6)) {
      agendaBloqueioSet.add(d);
    }
  }

  const todosDiasSemana = diasDoIntervalo(semana.inicio, semana.fim);
  const diasDeGravacaoDaSemana = diasGravacaoConfigurados.length > 0
    ? todosDiasSemana.filter(d => diasGravacaoConfigurados.includes(getISODay(parseISO(d))))
    : todosDiasSemana;

  const diasBloqueadosPausa: string[] = [];
  const diasBloqueadosAgenda: string[] = [];
  const diasGravacaoDisponiveis: string[] = [];

  for (const d of diasDeGravacaoDaSemana) {
    if (pausasGravacaoSet.has(d)) {
      diasBloqueadosPausa.push(d);
      continue;
    }
    if (agendaBloqueioSet.has(d)) {
      diasBloqueadosAgenda.push(d);
      continue;
    }
    diasGravacaoDisponiveis.push(d);
  }

  // Capacidade base de itens de produção
  let capacidadeBaseItens: number | null = null;
  if (diasGravacaoConfigurados.length > 0 && limiteGravacoesDia != null) {
    const tetoPorDias = diasGravacaoDisponiveis.length * limiteGravacoesDia;
    capacidadeBaseItens = gravacaoMetaSemanal != null
      ? Math.min(gravacaoMetaSemanal, tetoPorDias)
      : tetoPorDias;
  } else if (gravacaoMetaSemanal != null) {
    // Proporcional aos dias não bloqueados quando há pausas/agenda
    const totalDiasBase = Math.max(1, diasDeGravacaoDaSemana.length);
    const proporcaoDisponivel = diasGravacaoDisponiveis.length / totalDiasBase;
    capacidadeBaseItens = Math.floor(gravacaoMetaSemanal * proporcaoDisponivel);
  } else if (limiteGravacoesDia != null) {
    capacidadeBaseItens = diasGravacaoDisponiveis.length * limiteGravacoesDia;
  }

  const capacidadeAjustadaItens =
    disponibilidade === 'pausa-gravacao'
      ? 0
      : capacidadeBaseItens != null
        ? Math.max(0, Math.floor(capacidadeBaseItens * fatorDisponibilidade))
        : null;

  const capacidadePontosEnergia =
    capacidadeAjustadaItens != null
      ? capacidadeAjustadaItens * PONTOS_MEDIOS_POR_ITEM
      : null;

  const itensProducao: ItemCapacidadeProducao[] = [];
  const itensDistribuicao: ItemCapacidadeDistribuicao[] = [];
  const semEstimativaIds: string[] = [];
  let esforcoProducaoPontos = 0;
  let totalPublicacoesDistribuicao = 0;

  for (const content of input.contents) {
    if (content.deletedAt || content.archivedAt) continue;
    if (content.versaoVigente === false) continue;

    const dataNaSemana = dataDoConteudoNaSemana(content, semana);
    if (!input.considerarTodosConteudos && !dataNaSemana) continue;

    const titulo = content.title?.trim() || content.id;

    if (precisaDeProducao(content)) {
      const est = estimarEsforcoProducao(content, series);
      if (est.estimativaConservadora) {
        semEstimativaIds.push(content.id);
      }
      esforcoProducaoPontos = Math.round((esforcoProducaoPontos + est.pontos) * 10) / 10;
      itensProducao.push({
        contentId: content.id,
        titulo,
        energia: est.energia,
        pontos: est.estimativaConservadora ? null : est.pontos,
        dataReferencia: dataNaSemana,
      });
    } else {
      const plats = (content.plataformas ?? []).filter(publicacaoAtiva).length;
      const contagemPub = Math.max(1, plats);
      totalPublicacoesDistribuicao += contagemPub;
      itensDistribuicao.push({
        contentId: content.id,
        titulo,
        plataformasAtivas: contagemPub,
        esforcoGravacao: 0,
      });
    }
  }

  const motivos: string[] = [];
  let sobrecarga = false;

  if (disponibilidade === 'pausa-gravacao') {
    motivos.push(
      permitePublicarEstoquePronto
        ? 'Semana em pausa de gravação: capacidade de produção zerada, mas publicações do estoque pronto seguem liberadas.'
        : 'Semana em pausa de gravação e publicação.',
    );
    if (itensProducao.length > 0) {
      sobrecarga = true;
      motivos.push(
        `Há ${itensProducao.length} ${itensProducao.length === 1 ? 'item' : 'itens'} exigindo produção em uma semana de pausa de gravação.`,
      );
    }
  }

  if (diasBloqueadosPausa.length > 0) {
    motivos.push(
      `${diasBloqueadosPausa.length} ${diasBloqueadosPausa.length === 1 ? 'dia de gravação reduzido' : 'dias de gravação reduzidos'} por pausa editorial.`,
    );
  }

  if (diasBloqueadosAgenda.length > 0) {
    motivos.push(
      `${diasBloqueadosAgenda.length} ${diasBloqueadosAgenda.length === 1 ? 'dia de gravação bloqueado' : 'dias de gravação bloqueados'} por compromissos de agenda.`,
    );
  }

  if (capacidadeAjustadaItens != null && itensProducao.length > capacidadeAjustadaItens) {
    sobrecarga = true;
    motivos.push(
      `Demanda de produção (${itensProducao.length} ${itensProducao.length === 1 ? 'item' : 'itens'}) excede a capacidade da semana (${capacidadeAjustadaItens}).`,
    );
  }

  if (capacidadePontosEnergia != null && esforcoProducaoPontos > capacidadePontosEnergia) {
    sobrecarga = true;
    motivos.push(
      `Esforço de energia estimado (${esforcoProducaoPontos} pts) excede o limite sustentável da semana (${capacidadePontosEnergia} pts).`,
    );
  }

  if (semEstimativaIds.length > 0) {
    motivos.push(
      `${semEstimativaIds.length} ${semEstimativaIds.length === 1 ? 'item de produção está' : 'itens de produção estão'} sem estimativa de energia.`,
    );
  }

  return {
    semana,
    disponibilidade,
    fatorDisponibilidade,
    diasGravacaoConfigurados,
    diasGravacaoDisponiveis,
    diasBloqueadosPausa,
    diasBloqueadosAgenda,
    limiteGravacoesDia,
    gravacaoMetaSemanal,
    capacidadeBaseItens,
    capacidadeAjustadaItens,
    capacidadePontosEnergia,
    itensProducao,
    itensDistribuicao,
    totalItensProducao: itensProducao.length,
    totalPublicacoesDistribuicao,
    esforcoProducaoPontos,
    esforcoDistribuicaoPontos: 0,
    semEstimativa: {
      quantidade: semEstimativaIds.length,
      contentIds: semEstimativaIds,
    },
    permitePublicarEstoquePronto,
    sobrecarga,
    motivos,
  };
}
