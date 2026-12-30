import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import type {
  ContentPlataforma,
  EnergiaNivel,
  EstadoEditorial,
  FuncaoEditorial,
  FuncaoPadraoSerie,
  SerieTipoAgrupamento,
  StatusSerie,
} from '../../../lib/databaseTypes.ts';
import { CONTENT_STATUS, normalizeContentStatus } from '../../contents/lib/contentPipeline.ts';
import {
  chaveDoRodizio,
  estadoDaSerie,
  geraPendencia,
  membrosDoRodizio,
  serieOperacional,
} from '../../editorial/lib/estadoEditorial.ts';
import { estaProntoParaPublicar, formatoDispensaGravacao } from '../../editorial/lib/estoque.ts';
import { lerFrequencia } from '../../editorial/lib/frequenciaSerie.ts';
import { FUNCAO_LABELS, normalizarFormato } from '../../editorial/lib/funcoes.ts';
import { distribuicaoJanelaMovel } from '../../editorial/lib/gradeCounts.ts';
import { objetivoDoConteudo, pilarDoConteudo, fluxoProducaoDoConteudo } from '../../editorial/lib/herancaSerie.ts';
import { oticasDoConteudo } from '../../editorial/lib/oticas.ts';
import {
  bonusPrioridadeDoFoco,
  detectarConflitosFocos,
  focosVigentesNaJanela,
  frequenciaSemanalDoFoco,
  type FocoEditorial,
} from '../../editorial/lib/focosEditoriais.ts';
import {
  compromissoAtivoNaJanela,
  itemSatisfazCompromisso,
  montarItemParaCompromisso,
  projetarVagasCompromissos,
  type CompromissoEditorial,
  type ItemNaGradeParaCompromisso,
  type RegrasDiasSemana,
  type VagaVirtualCompromisso,
} from '../../editorial/lib/compromissosFixos.ts';
import {
  avaliarDistribuicaoCiclo,
  itemAtendeRegraCiclo,
  type ItemParaCiclo,
  type RegraDistribuicaoCiclo,
  type ResumoDistribuicaoCiclo,
} from '../../editorial/lib/distribuicaoCiclo.ts';
import {
  POLITICA_RECUPERACAO_PADRAO,
  type PoliticaRecuperacao,
} from '../../editorial/lib/cenariosCapacidade.ts';
import {
  analisarConcentracaoTematica,
  avaliarContinuidadeTematica,
  resolverAssuntosDoConteudo,
  type AlertaConcentracaoTematica,
  type ExcecaoConcentracaoTematica,
  type ObraBibliotecaRef,
  type RegraContinuidadeTematica,
  type RelacaoTema,
  type StatusContinuidadeTematica,
  type TemaNoGrafo,
  type VinculoObraConteudo,
  type VinculoTemaConteudo,
} from '../../editorial/lib/diversidadeTematica.ts';
import { familiaTemFrequenciaColetiva } from '../../editorial/lib/regraDeOuro.ts';
import { diasDePausa, type PausaEditorial } from '../../editorial/lib/pausas.ts';
import type { ProporcaoFuncoes } from '../../editorial/lib/proporcaoObjetivos.ts';
import { normalizePublicacaoStatus, publicacaoAtiva } from '../../editorial/lib/publicacaoSituacao.ts';
import { referenciaPublicacao } from '../../editorial/lib/referenciaPublicacao.ts';
import { tipoNaArvore } from '../../editorial/lib/regraDeOuro.ts';
import { caminhoDaSerie } from '../../editorial/lib/serieArvore.ts';
import {
  calcularCapacidadeProducao,
  estimarEsforcoProducao,
  type CapacidadeSettings,
  type CompromissoAgendaCapacidade,
  type ModoDisponibilidadeSemana,
  type ResultadoCapacidadeProducao,
} from './capacidadeProducao.ts';

export type ModoPlanejamento =
  | 'organizar-estoque'
  | 'planejar-semana'
  | 'reorganizar'
  | 'reorganizar-sugestoes'
  | 'reorganizar-tudo';

export type OrigemSugestao = 'pronto' | 'roteiro' | 'lacuna';

export type PlanejamentoContent = {
  id: string;
  title?: string | null;
  status: string;
  deletedAt?: string | null;
  archivedAt?: string | null;
  versaoVigente?: boolean | null;
  contaNaGrade?: boolean | null;
  seriesId?: string | null;
  pilarId?: string | null;
  pilarOrigem?: string | null;
  funcao?: FuncaoEditorial | null;
  funcaoOrigem?: string | null;
  classificacaoCongeladaEm?: string | null;
  formatoVisual?: string | null;
  writingMode?: string | null;
  energiaNecessaria?: EnergiaNivel | null;
  recordedAt?: string | null;
  postedAt?: string | null;
  edicaoConcluidaEm?: string | null;
  edicaoDispensada?: boolean | null;
  publishDate?: string | null;
  dataGravacaoPrevista?: string | null;
  redeReferenciaCongeladaId?: string | null;
  origemConteudoId?: string | null;
  /** Regra dura APENAS quando `true`: o derivado só pode sair após a origem. */
  dependeDaOrigem?: boolean | null;
  plataformas?: readonly ContentPlataforma[] | null;
  fluxoProducao?: 'completo' | 'simplificado' | null;
  oticaIds?: readonly string[] | null;
  oticasOrigem?: 'herdada' | 'escolhida' | 'nenhuma' | null;
  temaIds?: readonly string[] | null;
  temas?: readonly VinculoTemaConteudo[] | null;
  obras?: readonly VinculoObraConteudo[] | null;
  livroIds?: readonly string[] | null;
  bibliotecaItemId?: string | null;
};

export type PlanejamentoSerie = {
  id: string;
  name: string;
  parentId?: string | null;
  ativa?: boolean | null;
  status?: StatusSerie | null;
  estadoEditorial?: EstadoEditorial | null;
  estadoInicio?: string | null;
  estadoFim?: string | null;
  tipoAgrupamento?: SerieTipoAgrupamento | null;
  usaTemporadas?: boolean | null;
  semPilar?: boolean;
  pilarPrincipalId?: string | null;
  pilarIds?: string[];
  funcaoPadrao?: FuncaoPadraoSerie | null;
  energiaPadrao?: EnergiaNivel | null;
  formatoVisualPadrao?: readonly string[] | null;
  frequenciaRecomendada?: string | null;
  frequenciaVezes?: number | null;
  frequenciaUnidade?: string | null;
  frequenciaAPartirDe?: string | null;
  fluxoProducaoPadrao?: 'completo' | 'simplificado' | null;
  oticaIds?: readonly string[] | null;
  oticasHeranca?: 'herdar' | 'personalizada' | 'nenhuma' | null;
};

export type PlanejamentoPostIt = {
  id: string;
  date: string | null;
  texto?: string | null;
  contentId?: string | null;
  serieId?: string | null;
  pilarId?: string | null;
  objetivo?: FuncaoEditorial | null;
  /** Post-it fixado é regra dura: nunca é movido ou removido. */
  fixado?: boolean | null;
  /** Origem da decisão na grade: manual (protegida por padrão), sugestao ou compromisso. */
  origem?: 'manual' | 'sugestao' | 'compromisso' | null;
};

export type CompromissoComercial = {
  id: string;
  date: string;
  titulo: string;
  contentId?: string | null;
  serieId?: string | null;
  pilarId?: string | null;
  funcao?: FuncaoEditorial | null;
};

export type PlanejamentoSettings = CapacidadeSettings & {
  redeReferenciaId?: string | null;
  limiteSemanal?: number | null;
  reservaForaSeriesSemanal?: number | null;
  reservaOportunidadesSemanal?: number | null;
  proporcaoFuncoes?: ProporcaoFuncoes | null;
  preferencias?: (CapacidadeSettings['preferencias'] & {
    redeReferenciaId?: string | null;
    limiteSemanal?: number | null;
    reservaForaSeriesSemanal?: number | null;
    reservaOportunidadesSemanal?: number | null;
  }) | null;
};

export type ItemPreservado = {
  tipo: 'publicacao-confirmada' | 'compromisso-comercial' | 'post-it-fixado' | 'post-it-manual';
  data: string;
  id: string;
  contentId: string | null;
  serieId: string | null;
  pilarId: string | null;
  funcao: FuncaoEditorial | null;
  formatoVisual: string | null;
  titulo: string;
};

export type ItemSugeridoSemana = {
  data: string;
  origem: OrigemSugestao;
  contentId: string | null;
  titulo: string;
  serieId: string | null;
  serieNome: string | null;
  pilarId: string | null;
  funcao: FuncaoEditorial | null;
  formatoVisual: string | null;
  energia: EnergiaNivel | null;
  oticaIds?: string[];
  pontuacao: number;
  motivos: string[];
};

export type LacunaSemana = {
  data: string;
  origem: 'lacuna';
  serieId: string | null;
  serieNome: string | null;
  pilarId: string | null;
  funcao: FuncaoEditorial | null;
  energiaSugerida: EnergiaNivel | null;
  motivos: string[];
};

export type AlertaAlternancia = {
  tipo: 'recomendacao';
  familiaId: string;
  familiaNome: string;
  serieDestaqueId: string;
  serieDestaqueNome: string;
  serieRecenteId: string | null;
  serieRecenteNome: string | null;
  diasSemPublicar: number | null;
  prontosDisponiveis: number;
  roteirosDisponiveis: number;
  mensagem: string;
};

export type ConflitoPlanejamento = {
  codigo:
    | 'dependencia-origem'
    | 'pausa-editorial'
    | 'capacidade-esgotada'
    | 'sem-dias-disponiveis'
    | 'foco-editorial'
    | 'concentracao-tematica';
  contentId?: string | null;
  serieId?: string | null;
  mensagem: string;
};

export type ResultadoSugestaoSemana = {
  modo: ModoPlanejamento;
  semana: { inicio: string; fim: string };
  itensPreservados: ItemPreservado[];
  itensSugeridos: ItemSugeridoSemana[];
  lacunas: LacunaSemana[];
  vagasCompromissos?: VagaVirtualCompromisso[];
  alertasAlternancia: AlertaAlternancia[];
  alertasConcentracao?: AlertaConcentracaoTematica[];
  oportunidadesContinuidade?: StatusContinuidadeTematica[];
  conflitos: ConflitoPlanejamento[];
  resumoCapacidade: ResultadoCapacidadeProducao;
  avaliacaoCiclo?: ResumoDistribuicaoCiclo;
  vagasResumo?: {
    regularesPlanejadas: number;
    adicionaisPlanejadas: number;
    livresRestantes: number;
  };
  gargaloPrincipal?: 'estoque' | 'capacidade' | 'nenhum';
  parametrosEfetivos?: {
    limiteSemanalEfetivo: number | null;
    disponibilidade: ModoDisponibilidadeSemana;
    politicaRecuperacao: PoliticaRecuperacao | null;
    capacidadeAjustadaItens: number | null;
    capacidadePontosEnergia: number | null;
    vagasMaximas: number;
    justificativaLimite: string | null;
  };
};

const DIAS_ALERTA_ALTERNANCIA = 21;

function diaIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match?.[1] ?? null;
}

function diasDoIntervalo(inicio: string, fim: string): string[] {
  const dias: string[] = [];
  let cursor = parseISO(inicio);
  const termo = parseISO(fim);
  while (cursor <= termo && dias.length < 14) {
    dias.push(format(cursor, 'yyyy-MM-dd'));
    cursor = addDays(cursor, 1);
  }
  return dias;
}

function resolverEnergia(
  content: PlanejamentoContent,
  series: readonly PlanejamentoSerie[],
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

function resolverFormato(
  content: PlanejamentoContent,
  series: readonly PlanejamentoSerie[],
): string | null {
  if (content.formatoVisual?.trim()) return content.formatoVisual.trim();
  if (content.writingMode === 'carrossel') return 'Carrossel';
  if (!content.seriesId) return null;
  const porId = new Map(series.map(s => [s.id, s]));
  for (const no of caminhoDaSerie(content.seriesId, series).reverse()) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === 'familia') continue;
    const primeiro = (s.formatoVisualPadrao ?? []).map(v => v.trim()).find(Boolean);
    if (primeiro) return primeiro;
  }
  return null;
}

function dataConfirmadaDoConteudo(
  content: PlanejamentoContent,
  redeReferenciaId: string | null,
): string | null {
  const ref = referenciaPublicacao(content, { redeReferenciaId });
  if (ref.data) return ref.data;
  if (content.publishDate) return diaIso(content.publishDate);
  const platConfirmada = (content.plataformas ?? [])
    .filter(p => publicacaoAtiva(p) && (Boolean(p.publishDate) || normalizePublicacaoStatus(p.status) === 'programada'))
    .map(p => diaIso(p.publishDate))
    .filter((d): d is string => Boolean(d))
    .sort()[0];
  return platConfirmada ?? null;
}

function dataPublicacaoRealizada(
  content: PlanejamentoContent,
  redeReferenciaId: string | null,
): string | null {
  const status = normalizeContentStatus(content.status);
  const publicado = status === CONTENT_STATUS.POSTADO || Boolean(content.postedAt);
  if (!publicado) return null;
  const ref = referenciaPublicacao(content, { redeReferenciaId });
  return (
    diaIso(ref.publicacao?.realizadaManualEm)
    ?? diaIso(ref.publicacao?.realizadaApiEm)
    ?? diaIso(content.postedAt)
    ?? ref.data
    ?? diaIso(content.publishDate)
  );
}

function metaSemanalDaSerie(serie: PlanejamentoSerie): number {
  const freq = lerFrequencia({
    frequenciaRecomendada: serie.frequenciaRecomendada,
    vezes: serie.frequenciaVezes,
    unidade: serie.frequenciaUnidade,
    aPartirDe: serie.frequenciaAPartirDe,
  });
  if (freq.unidade === 'sob-demanda') return 0;
  const vezes = freq.vezes ?? 1;
  if (vezes <= 0) return 0;
  if (freq.unidade === 'semana') return vezes;
  // Quinzenal ou maior pede ao menos 1 episódio quando está na vez
  return 1;
}

function seriePrincipalDoConteudo(
  seriesId: string | null | undefined,
  series: readonly PlanejamentoSerie[],
): PlanejamentoSerie | null {
  if (!seriesId) return null;
  const porId = new Map(series.map(s => [s.id, s]));
  const caminho = caminhoDaSerie(seriesId, series).reverse();
  for (const no of caminho) {
    const s = porId.get(no.id);
    if (!s) continue;
    if (tipoNaArvore(s.id, series) === 'serie') return s;
  }
  return porId.get(seriesId) ?? null;
}

function detectarAlertasAlternancia(input: {
  series: readonly PlanejamentoSerie[];
  ativos: readonly PlanejamentoContent[];
  redeReferenciaId: string | null;
  hoje: string;
}): { alertas: AlertaAlternancia[]; bonusSerieId: Map<string, { pontos: number; motivo: string }> } {
  const { series, ativos, redeReferenciaId, hoje } = input;
  const seriePorId = new Map(series.map(s => [s.id, s]));
  const alertas: AlertaAlternancia[] = [];
  const bonusSerieId = new Map<string, { pontos: number; motivo: string }>();

  // Última data publicada e estoque por série
  const ultimaPubPorSerie = new Map<string, string>();
  const prontosPorSerie = new Map<string, number>();
  const roteirosPorSerie = new Map<string, number>();

  for (const content of ativos) {
    const serie = seriePrincipalDoConteudo(content.seriesId, series);
    if (!serie) continue;
    const dataPub = dataPublicacaoRealizada(content, redeReferenciaId);
    if (dataPub) {
      const atual = ultimaPubPorSerie.get(serie.id);
      if (!atual || dataPub > atual) ultimaPubPorSerie.set(serie.id, dataPub);
      continue;
    }
    const status = normalizeContentStatus(content.status);
    const confirmada = dataConfirmadaDoConteudo(content, redeReferenciaId);
    if (estaProntoParaPublicar(content) && !confirmada) {
      prontosPorSerie.set(serie.id, (prontosPorSerie.get(serie.id) ?? 0) + 1);
    } else if (status === CONTENT_STATUS.ROTEIRO || status === CONTENT_STATUS.REVISADO) {
      roteirosPorSerie.set(serie.id, (roteirosPorSerie.get(serie.id) ?? 0) + 1);
    }
  }

  // Agrupa séries alternadas por grupo de rodízio
  const gruposProcessados = new Set<string>();
  for (const serie of series) {
    if (estadoDaSerie(serie) !== 'alternada') continue;
    const chave = chaveDoRodizio(serie);
    if (!chave || gruposProcessados.has(chave)) continue;
    gruposProcessados.add(chave);

    const membros = membrosDoRodizio(serie, series).filter(serieOperacional);
    if (membros.length < 2) continue;

    const pai = serie.parentId ? seriePorId.get(serie.parentId) ?? null : null;
    const familiaId = pai?.id ?? chave;
    const familiaNome = pai?.name ?? 'séries alternadas';

    // Identifica membro mais recentemente publicado
    const comDias = membros.map(m => {
      const ultima = ultimaPubPorSerie.get(m.id) ?? null;
      const dias = ultima ? Math.max(0, differenceInCalendarDays(parseISO(hoje), parseISO(ultima))) : null;
      return { serie: m, ultima, dias };
    });

    const maisRecente = [...comDias]
      .filter(item => item.dias != null)
      .sort((a, b) => (a.dias ?? 9999) - (b.dias ?? 9999) || a.serie.id.localeCompare(b.serie.id))[0] ?? null;

    for (const item of comDias) {
      if (maisRecente && item.serie.id === maisRecente.serie.id) continue;
      const muitoTempo = item.dias == null || item.dias >= DIAS_ALERTA_ALTERNANCIA;
      if (!muitoTempo) continue;

      const prontos = prontosPorSerie.get(item.serie.id) ?? 0;
      const roteiros = roteirosPorSerie.get(item.serie.id) ?? 0;
      const disponiveisTexto =
        prontos > 0 && roteiros > 0
          ? `existem ${prontos} ${prontos === 1 ? 'pronto' : 'prontos'} e ${roteiros} ${roteiros === 1 ? 'roteiro' : 'roteiros'} disponíveis`
          : prontos > 0
            ? `existem ${prontos} ${prontos === 1 ? 'conteúdo pronto disponível' : 'conteúdos prontos disponíveis'}`
            : roteiros > 0
              ? `existem ${roteiros} ${roteiros === 1 ? 'roteiro disponível' : 'roteiros disponíveis'}`
              : 'vale considerar novos roteiros para variar';

      const inicioMsg = maisRecente
        ? `Você atingiu a meta de ${maisRecente.serie.name}`
        : `No grupo ${familiaNome}`;
      const tempoMsg = item.dias != null
        ? `faz ${item.dias} dias que não publica ${item.serie.name}`
        : `${item.serie.name} ainda não foi publicada recentemente`;

      const mensagem = `${inicioMsg}, mas ${tempoMsg}; ${disponiveisTexto}.`;

      alertas.push({
        tipo: 'recomendacao',
        familiaId,
        familiaNome,
        serieDestaqueId: item.serie.id,
        serieDestaqueNome: item.serie.name,
        serieRecenteId: maisRecente?.serie.id ?? null,
        serieRecenteNome: maisRecente?.serie.name ?? null,
        diasSemPublicar: item.dias,
        prontosDisponiveis: prontos,
        roteirosDisponiveis: roteiros,
        mensagem,
      });

      bonusSerieId.set(item.serie.id, {
        pontos: 35,
        motivo: `Alternância inteligente: ${tempoMsg}.`,
      });
    }
  }

  return { alertas, bonusSerieId };
}

/**
 * Planejador semanal inteligente e determinístico (Seção 19):
 * - Suporta 3 modos: `'organizar-estoque' | 'planejar-semana' | 'reorganizar'`.
 * - Regras duras (nunca violadas): publicações confirmadas, compromissos comerciais,
 *   post-its fixados (`fixado: true`), pausas editoriais, dependência explícita
 *   (`dependeDaOrigem === true`), sem duplicar conteúdo original e sem tratar incompleto como pronto.
 * - Preferências suaves pontuadas e explicadas via `motivos[]`: continuidade, alternância inteligente,
 *   equilíbrio 28d por função, variedade de pilar/formato, prioridade ao estoque pronto e capacidade de energia.
 * - Nunca preenche a semana artificialmente; lacunas são sugestões sem criar Content.
 */
export function sugerirGradeSemana(input: {
  modo: ModoPlanejamento;
  semana: { inicio: string; fim: string };
  contents: readonly PlanejamentoContent[];
  series?: readonly PlanejamentoSerie[];
  postIts?: readonly PlanejamentoPostIt[];
  compromissosComerciais?: readonly CompromissoComercial[];
  compromissosAgenda?: readonly CompromissoAgendaCapacidade[];
  compromissosFixos?: readonly CompromissoEditorial[];
  focos?: readonly FocoEditorial[];
  regrasCiclo?: readonly RegraDistribuicaoCiclo[];
  itensCicloAcumulados?: readonly ItemParaCiclo[];
  itensExtrasFuncao?: ReadonlyArray<{ data: string; funcao: FuncaoEditorial | null; publicado?: boolean }>;
  fatorDisponibilidadeCiclo?: number;
  politicaRecuperacao?: PoliticaRecuperacao | null;
  regrasDiasSemana?: RegrasDiasSemana;
  temasGrafo?: readonly TemaNoGrafo[];
  relacoesTemas?: readonly RelacaoTema[];
  obrasBiblioteca?: readonly ObraBibliotecaRef[];
  excecoesConcentracao?: readonly ExcecaoConcentracaoTematica[];
  regrasContinuidadeTematica?: readonly RegraContinuidadeTematica[];
  ultimaAparicaoPorAlvo?: ReadonlyMap<string, string>;
  settings?: PlanejamentoSettings | null;
  pausas?: readonly PausaEditorial[];
  disponibilidade?: ModoDisponibilidadeSemana;
  hoje?: string;
}): ResultadoSugestaoSemana {
  const { modo, semana } = input;
  const series = input.series ?? [];
  const postIts = input.postIts ?? [];
  const compromissosComerciais = input.compromissosComerciais ?? [];
  const disponibilidade: ModoDisponibilidadeSemana = input.disponibilidade ?? 'normal';
  const compromissosFixosTodos = input.compromissosFixos ?? [];
  const politicaRec: PoliticaRecuperacao | null =
    disponibilidade === 'recuperacao'
      ? (input.politicaRecuperacao ?? POLITICA_RECUPERACAO_PADRAO)
      : (input.politicaRecuperacao ?? null);
  const compromissosFixos = disponibilidade === 'recuperacao' && politicaRec?.preservarObrigatorios !== false
    ? compromissosFixosTodos.filter(c => (c.obrigatoriedade ?? 'obrigatorio') === 'obrigatorio')
    : compromissosFixosTodos;
  const focosVigentes = focosVigentesNaJanela(input.focos ?? [], semana);
  const regrasCiclo = input.regrasCiclo ?? [];
  const regrasDiasSemana = input.regrasDiasSemana ?? {};
  const temasGrafo = input.temasGrafo ?? [];
  const relacoesTemas = input.relacoesTemas ?? [];
  const obrasBiblioteca = input.obrasBiblioteca ?? [];
  const excecoesConcentracao = input.excecoesConcentracao ?? [];
  const settings = input.settings ?? {};
  const pausas = input.pausas ?? settings.pausas ?? [];
  const hoje = diaIso(input.hoje) ?? semana.inicio;

  const redeReferenciaId =
    settings.preferencias?.redeReferenciaId ?? settings.redeReferenciaId ?? null;
  const limiteSemanalConfig =
    settings.preferencias?.limiteSemanal ?? settings.limiteSemanal ?? null;

  const seriePorId = new Map(series.map(s => [s.id, s]));
  const ativos = input.contents.filter(
    c => !c.deletedAt && !c.archivedAt && c.versaoVigente !== false,
  );
  const ativoPorId = new Map(ativos.map(c => [c.id, c]));

  // 1. Dias da semana, pausas de publicação e dias indisponíveis nas regras diárias
  const diasSemana = diasDoIntervalo(semana.inicio, semana.fim);
  const diasPausadosPub = new Set(diasDePausa(pausas, { tipo: 'publicacao' }, semana));
  const diasDisponiveisPub = diasSemana.filter(d => {
    if (diasPausadosPub.has(d)) return false;
    const dow = parseISO(d).getDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6;
    if (regrasDiasSemana[dow]?.tipo === 'indisponivel') return false;
    return true;
  });

  const conflitos: ConflitoPlanejamento[] = [];
  if (diasDisponiveisPub.length === 0) {
    conflitos.push({
      codigo: 'pausa-editorial',
      mensagem: 'Todos os dias da semana estão em pausa de publicação ou indisponíveis.',
    });
  }

  for (const cf of detectarConflitosFocos({
    focos: focosVigentes,
    janela: semana,
    series: series.map(s => ({
      id: s.id,
      name: s.name,
      parentId: s.parentId ?? null,
      tipoAgrupamento: s.tipoAgrupamento ?? null,
      frequenciaVezes: s.frequenciaVezes ?? null,
      frequenciaUnidade: s.frequenciaUnidade ?? null,
    })),
    capacidadeSemanal: limiteSemanalConfig,
    pausas,
  })) {
    conflitos.push({ codigo: 'foco-editorial', mensagem: cf.mensagem });
  }

  // 2. Regras duras: itens preservados (confirmados, comerciais, post-its fixados)
  const itensPreservados: ItemPreservado[] = [];
  const usadosContentIds = new Set<string>();
  const dataPorContentId = new Map<string, string>();
  const ocupacaoPorDia = new Map<string, ItemPreservado[]>();

  const registrarPreservado = (item: ItemPreservado) => {
    itensPreservados.push(item);
    if (item.contentId) {
      usadosContentIds.add(item.contentId);
      dataPorContentId.set(item.contentId, item.data);
    }
    const lista = ocupacaoPorDia.get(item.data) ?? [];
    lista.push(item);
    ocupacaoPorDia.set(item.data, lista);
  };

  // Mapeia datas de conteúdos já publicados ou confirmados (mesmo fora da semana) para checar `dependeDaOrigem`
  for (const content of ativos) {
    const dataPub = dataPublicacaoRealizada(content, redeReferenciaId);
    if (dataPub) {
      dataPorContentId.set(content.id, dataPub);
      continue;
    }
    const dataConf = dataConfirmadaDoConteudo(content, redeReferenciaId);
    if (dataConf) {
      dataPorContentId.set(content.id, dataConf);
    }
  }

  // 2a. Publicações confirmadas na semana
  for (const content of ativos) {
    const dataPub = dataPublicacaoRealizada(content, redeReferenciaId);
    const dataConf = dataPub ?? dataConfirmadaDoConteudo(content, redeReferenciaId);
    if (!dataConf || dataConf < semana.inicio || dataConf > semana.fim) continue;
    registrarPreservado({
      tipo: 'publicacao-confirmada',
      data: dataConf,
      id: `pub:${content.id}`,
      contentId: content.id,
      serieId: content.seriesId ?? null,
      pilarId: pilarDoConteudo(content, series),
      funcao: objetivoDoConteudo(content, series),
      formatoVisual: resolverFormato(content, series),
      titulo: content.title?.trim() || content.id,
    });
  }

  // 2b. Compromissos comerciais / projetos na semana
  for (const comp of compromissosComerciais) {
    const d = diaIso(comp.date);
    if (!d || d < semana.inicio || d > semana.fim) continue;
    if (comp.contentId && usadosContentIds.has(comp.contentId)) continue;
    registrarPreservado({
      tipo: 'compromisso-comercial',
      data: d,
      id: `comercial:${comp.id}`,
      contentId: comp.contentId ?? null,
      serieId: comp.serieId ?? null,
      pilarId: comp.pilarId ?? null,
      funcao: comp.funcao ?? null,
      formatoVisual: null,
      titulo: comp.titulo,
    });
  }

  // 2c. Post-its preservados na semana:
  // - Fixados (fixado: true) são sempre preservados (regra dura).
  // - Decisões manuais (origem !== 'sugestao') são preservadas por padrão em todos os modos,
  //   exceto quando o usuário escolhe explicitamente 'reorganizar-tudo'.
  const preservarManuais = modo !== 'reorganizar-tudo';
  for (const postIt of postIts) {
    const ehFixado = postIt.fixado === true;
    const ehManual = postIt.origem !== 'sugestao';
    if (!ehFixado && !(preservarManuais && ehManual)) continue;
    const d = diaIso(postIt.date);
    if (!d || d < semana.inicio || d > semana.fim) continue;
    if (postIt.contentId && usadosContentIds.has(postIt.contentId)) continue;
    const contentLigado = postIt.contentId ? ativoPorId.get(postIt.contentId) ?? null : null;
    registrarPreservado({
      tipo: ehFixado ? 'post-it-fixado' : 'post-it-manual',
      data: d,
      id: `post-it:${postIt.id}`,
      contentId: postIt.contentId ?? null,
      serieId: contentLigado?.seriesId ?? postIt.serieId ?? null,
      pilarId: contentLigado ? pilarDoConteudo(contentLigado, series) : (postIt.pilarId ?? null),
      funcao: contentLigado ? objetivoDoConteudo(contentLigado, series) : (postIt.objetivo ?? null),
      formatoVisual: contentLigado ? resolverFormato(contentLigado, series) : null,
      titulo: contentLigado?.title?.trim() || postIt.texto?.trim() || (ehFixado ? 'Post-it fixado' : 'Post-it manual'),
    });
  }

  // 3. Janela móvel de 28 dias + Alternância inteligente
  const itensPreservadosParaFuncao = itensPreservados
    .filter(p => !p.contentId)
    .map(p => ({ data: p.data, funcao: p.funcao, publicado: false }));
  const janela28d = distribuicaoJanelaMovel({
    contents: ativos,
    series,
    settings: {
      proporcaoFuncoes: settings.proporcaoFuncoes ?? null,
      redeReferenciaId,
    },
    hoje,
    dias: 28,
    itensExtras: [...(input.itensExtrasFuncao ?? []), ...itensPreservadosParaFuncao],
  });

  const deficitPorFuncao = new Map<FuncaoEditorial, number>();
  for (const t of janela28d.tendencia28d) {
    if (t.desvioPercentual != null && t.desvioPercentual < 0) {
      deficitPorFuncao.set(t.funcao, Math.abs(t.desvioPercentual));
    }
  }

  const { alertas: alertasAlternancia, bonusSerieId } = detectarAlertasAlternancia({
    series,
    ativos,
    redeReferenciaId,
    hoje,
  });

  // 4. Capacidade de produção (baseada nos já preservados + disponibilidade da semana)
  const conteudosNaSemanaParaCapacidade = ativos.filter(c => {
    const data = dataPorContentId.get(c.id);
    return Boolean(data && data >= semana.inicio && data <= semana.fim);
  });

  const capacidadeBase = calcularCapacidadeProducao({
    semana,
    contents: conteudosNaSemanaParaCapacidade,
    series,
    settings,
    disponibilidade,
    compromissosAgenda: input.compromissosAgenda,
    pausas,
  });

  let producaoItensRestantes =
    disponibilidade === 'pausa-gravacao'
      ? 0
      : capacidadeBase.capacidadeAjustadaItens != null
        ? Math.max(0, capacidadeBase.capacidadeAjustadaItens - capacidadeBase.totalItensProducao)
        : Number.POSITIVE_INFINITY;

  let producaoPontosRestantes =
    disponibilidade === 'pausa-gravacao'
      ? 0
      : capacidadeBase.capacidadePontosEnergia != null
        ? Math.max(0, capacidadeBase.capacidadePontosEnergia - capacidadeBase.esforcoProducaoPontos)
        : Number.POSITIVE_INFINITY;

  // 5. Séries com demanda de continuidade na semana (excluindo pausadas)
  const seriesPausadas = new Set<string>();
  for (const serie of series) {
    const diasPausaSerie = diasDePausa(pausas, { tipo: 'serie', serieIds: new Set([serie.id]) }, semana);
    if (diasPausaSerie.length >= diasSemana.length) {
      seriesPausadas.add(serie.id);
    }
  }

  const episodiosJaNaSemanaPorSerie = new Map<string, number>();
  for (const pres of itensPreservados) {
    const s = seriePrincipalDoConteudo(pres.serieId, series);
    if (s) {
      episodiosJaNaSemanaPorSerie.set(s.id, (episodiosJaNaSemanaPorSerie.get(s.id) ?? 0) + 1);
    }
  }

  const demandaSeries = new Map<string, number>();
  for (const serie of series) {
    if (tipoNaArvore(serie.id, series) !== 'serie') continue;
    if (seriesPausadas.has(serie.id)) continue;
    if (!geraPendencia(serie, semana, hoje)) continue;
    const meta = metaSemanalDaSerie(serie);
    if (meta <= 0) continue;
    const jaTem = episodiosJaNaSemanaPorSerie.get(serie.id) ?? 0;
    const falta = Math.max(0, meta - jaTem);
    if (falta > 0) demandaSeries.set(serie.id, falta);
  }

  // 5b. Séries que NÃO ocupam vaga da família pai (ex.: Descomplicando Branbran IG adicional)
  const seriesNaoOcupamFamilia = new Set<string>();
  for (const comp of compromissosFixosTodos) {
    if (comp.ativo !== false && comp.ocupaVagaFamilia === false && comp.serieId) {
      seriesNaoOcupamFamilia.add(comp.serieId);
    }
  }
  for (const foco of focosVigentes) {
    if (foco.ocupaVagaSeriePai === false && foco.alvoId) {
      seriesNaoOcupamFamilia.add(foco.alvoId);
    }
  }

  // Demanda coletiva de famílias, distribuição permanente de ciclo, focos temporários e continuidade temática
  const demandaFamilias = new Map<string, number>();
  for (const fam of series) {
    if (tipoNaArvore(fam.id, series) !== 'familia') continue;
    if (!familiaTemFrequenciaColetiva(fam)) continue;
    const metaFam = metaSemanalDaSerie(fam);
    if (metaFam <= 0) continue;
    let jaNaFamilia = 0;
    for (const pres of itensPreservados) {
      if (!pres.serieId) continue;
      if (seriesNaoOcupamFamilia.has(pres.serieId)) continue;
      if (caminhoDaSerie(pres.serieId, series).some(no => no.id === fam.id)) jaNaFamilia += 1;
    }
    const faltaFam = Math.max(0, metaFam - jaNaFamilia);
    if (faltaFam > 0) demandaFamilias.set(fam.id, faltaFam);
  }

  // Avaliação inicial da distribuição permanente por ciclo (28 dias encadeados ou móvel)
  const itensBaseCiclo: ItemParaCiclo[] = [
    ...(input.itensCicloAcumulados ?? []),
    ...itensPreservados.map(p => {
      const c = p.contentId ? ativoPorId.get(p.contentId) : null;
      return {
        id: p.id,
        contentId: p.contentId,
        data: p.data,
        serieId: p.serieId,
        pilarId: p.pilarId,
        formatoVisual: p.formatoVisual,
        oticaIds: c ? oticasDoConteudo(c, series) : [],
        temaIds: c?.temaIds ?? [],
        platformIds: (c?.plataformas ?? []).map(pl => pl.platformId),
        destinos: (c?.plataformas ?? []).map(pl => ({
          platformId: pl.platformId,
          formato: pl.formatoPublicacao ?? p.formatoVisual ?? null,
          publicationKind: pl.publicationKind ?? null,
          origem: pl.origemPublicacao ?? null,
        })),
        estado: (p.tipo === 'publicacao-confirmada' ? 'confirmado' : 'planejado') as ItemParaCiclo['estado'],
      };
    }),
  ];
  const avaliacaoCicloInicial = regrasCiclo.length > 0
    ? avaliarDistribuicaoCiclo({
      regras: regrasCiclo,
      itens: itensBaseCiclo,
      dataReferencia: semana.inicio,
      series,
      temas: temasGrafo,
      relacoesTemas,
      fatorDisponibilidadeCiclo: input.fatorDisponibilidadeCiclo,
    })
    : null;
  const saldoSemanalCiclo = new Map<string, number>();
  const cumpridoCicloAtual = new Map<string, number>();
  const cumpridoSemanaCiclo = new Map<string, number>();
  for (const av of avaliacaoCicloInicial?.regras ?? []) {
    saldoSemanalCiclo.set(av.regraId, av.alvoSemanaAtual);
    cumpridoCicloAtual.set(av.regraId, av.cumprido);
    cumpridoSemanaCiclo.set(av.regraId, av.cumpridoNaSemana);
  }
  const temRegraIndependentesNoCiclo = (avaliacaoCicloInicial?.regras ?? []).some(
    r => r.alvoTipo === 'independentes',
  );

  // Vagas abertas de compromissos fixos antes de sugerir (evita dar bônus para compromisso já cumprido)
  const itensPreservadosComp = itensPreservados.map(p => {
    const c = p.contentId ? ativoPorId.get(p.contentId) : null;
    return montarItemParaCompromisso({
      id: p.id,
      contentId: p.contentId,
      data: p.data,
      serieId: p.serieId,
      pilarId: p.pilarId,
      formatoVisual: p.formatoVisual,
      series,
      plataformas: c?.plataformas ?? [],
    });
  });
  const vagasCompAbertasInicial = compromissosFixos.length > 0
    ? projetarVagasCompromissos({
      compromissos: compromissosFixos,
      itensNaGrade: itensPreservadosComp,
      inicio: semana.inicio,
      fim: semana.fim,
    })
    : [];
  const vagasAbertasPorCompId = new Map<string, number>();
  for (const v of vagasCompAbertasInicial) {
    vagasAbertasPorCompId.set(v.compromissoId, (vagasAbertasPorCompId.get(v.compromissoId) ?? 0) + 1);
  }
  const seriesComCompromissoAtivo = new Set(
    compromissosFixos
      .filter(c => c.ativo !== false && c.serieId && compromissoAtivoNaJanela(c, semana.inicio, semana.fim))
      .map(c => c.serieId!),
  );

  const demandaQuadrosFoco = new Map<string, number>();
  for (const foco of focosVigentes) {
    const freqFoco = Math.ceil(frequenciaSemanalDoFoco(foco));
    if (foco.alvoTipo === 'quadro' && foco.alvoId && freqFoco > 0) {
      demandaQuadrosFoco.set(foco.alvoId, (demandaQuadrosFoco.get(foco.alvoId) ?? 0) + freqFoco);
      const quadro = seriePorId.get(foco.alvoId);
      if (quadro?.parentId && foco.acaoExcedente === 'expandir_serie_temporariamente') {
        const atualPai = demandaSeries.get(quadro.parentId) ?? 0;
        if (freqFoco > atualPai) demandaSeries.set(quadro.parentId, freqFoco);
      }
    }
  }

  const statusContinuidadeTematica = (input.regrasContinuidadeTematica?.length ?? 0) > 0
    ? avaliarContinuidadeTematica({
      regras: input.regrasContinuidadeTematica!,
      ultimaAparicaoPorAlvo: input.ultimaAparicaoPorAlvo ?? new Map(),
      hoje,
    })
    : [];
  const bonusContinuidadePorAlvo = new Map(
    statusContinuidadeTematica.map(s => [`${s.escopoTipo}:${s.alvoId}`, s]),
  );

  // 6. Candidatos elegíveis (prontos livres, roteiros e ideias de fluxo simplificado)
  type Candidato = {
    content: PlanejamentoContent;
    origem: 'pronto' | 'roteiro';
    serie: PlanejamentoSerie | null;
    pilarId: string | null;
    funcao: FuncaoEditorial | null;
    formatoVisual: string | null;
    oticaIds: string[];
    energia: EnergiaNivel | null;
    pontosEnergia: number;
    precisaProduzir: boolean;
  };

  const candidatos: Candidato[] = [];
  for (const content of ativos) {
    if (usadosContentIds.has(content.id)) continue;
    const status = normalizeContentStatus(content.status);
    if (status === CONTENT_STATUS.POSTADO || content.postedAt) continue;
    if (content.contaNaGrade === false) continue;

    // Se já tem data confirmada fora da semana, não rouba no modo planejar/organizar
    const dataConf = dataConfirmadaDoConteudo(content, redeReferenciaId);
    if (dataConf && (dataConf < semana.inicio || dataConf > semana.fim)) continue;

    const serie = seriePrincipalDoConteudo(content.seriesId, series);
    if (serie && (!serieOperacional(serie) || seriesPausadas.has(serie.id))) continue;

    const oticaIds = oticasDoConteudo(content, series);
    const fluxo = fluxoProducaoDoConteudo(content, series);
    const pronto = estaProntoParaPublicar(content);
    if (pronto) {
      candidatos.push({
        content,
        origem: 'pronto',
        serie,
        pilarId: pilarDoConteudo(content, series),
        funcao: objetivoDoConteudo(content, series),
        formatoVisual: resolverFormato(content, series),
        oticaIds,
        energia: resolverEnergia(content, series),
        pontosEnergia: 0,
        precisaProduzir: false,
      });
      continue;
    }

    // No modo organizar-estoque (ou recuperação com apenasEstoquePronto), só aloca estoque pronto!
    if (modo === 'organizar-estoque' || (disponibilidade === 'recuperacao' && politicaRec?.apenasEstoquePronto)) continue;

    // Roteiro / Revisado / Produção / Edição — ou Ideia em fluxo simplificado com título
    if (
      status === CONTENT_STATUS.ROTEIRO
      || status === CONTENT_STATUS.REVISADO
      || status === CONTENT_STATUS.PRODUCAO
      || status === CONTENT_STATUS.EDICAO
      || (fluxo === 'simplificado' && status === CONTENT_STATUS.IDEIA && Boolean(content.title?.trim()))
    ) {
      const est = estimarEsforcoProducao(content, series);
      const precisaProduzir = !(!formatoDispensaGravacao(content) && content.recordedAt);
      candidatos.push({
        content,
        origem: 'roteiro',
        serie,
        pilarId: pilarDoConteudo(content, series),
        funcao: objetivoDoConteudo(content, series),
        formatoVisual: resolverFormato(content, series),
        oticaIds,
        energia: est.energia,
        pontosEnergia: precisaProduzir ? est.pontos : 0,
        precisaProduzir,
      });
    }
  }

  // 7. Determinar slots abertos (suporta >1/dia quando limiteSemanal > dias disponíveis ou regras diárias permitem)
  const slotsDisponiveis: string[] = [];
  const ordemTipoDia = (d: string) => {
    const dow = parseISO(d).getDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6;
    const t = regrasDiasSemana[dow]?.tipo ?? 'opcional';
    if (t === 'obrigatorio') return 0;
    if (t === 'preferencial') return 1;
    return 2;
  };
  const diasOrdenados = [...diasDisponiveisPub].sort((a, b) => ordemTipoDia(a) - ordemTipoDia(b) || a.localeCompare(b));
  const maxPorDiaDefault = limiteSemanalConfig != null && limiteSemanalConfig > diasDisponiveisPub.length
    ? Math.ceil(limiteSemanalConfig / Math.max(1, diasDisponiveisPub.length))
    : 1;
  const maxRodadas = Math.max(
    maxPorDiaDefault,
    ...diasOrdenados.map(d => {
      const dow = parseISO(d).getDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6;
      return regrasDiasSemana[dow]?.maximo ?? maxPorDiaDefault;
    }),
  );
  for (let rodada = 1; rodada <= Math.min(4, maxRodadas); rodada += 1) {
    for (const d of diasOrdenados) {
      const dow = parseISO(d).getDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6;
      const capDia = regrasDiasSemana[dow]?.maximo ?? maxPorDiaDefault;
      const jaNoDia = ocupacaoPorDia.get(d)?.length ?? 0;
      if (jaNoDia < rodada && rodada <= capDia) {
        slotsDisponiveis.push(d);
      }
    }
  }

  const totalDemandaContinuidade = [...demandaSeries.values()].reduce((acc, v) => acc + v, 0);
  const reservaForaSeries = Math.max(
    0,
    settings.reservaForaSeriesSemanal ?? settings.preferencias?.reservaForaSeriesSemanal ?? 0,
  );
  const reservaOportunidades = Math.max(
    0,
    settings.reservaOportunidadesSemanal ?? settings.preferencias?.reservaOportunidadesSemanal ?? 0,
  );

  // Vagas adicionais (ex.: Branbran IG adicional) somam ACIMA do teto regular, sem roubar vagas regulares
  // e deduplicadas por alvo (compromisso + regra de ciclo sobre a mesma série contam 1 única vaga adicional).
  const vagasAdicionaisPorAlvo = new Map<string, number>();
  for (const v of vagasCompAbertasInicial) {
    if (v.tipoVaga !== 'adicional') continue;
    const chave = v.serieId ? `serie:${v.serieId}` : `comp:${v.compromissoId}`;
    vagasAdicionaisPorAlvo.set(chave, (vagasAdicionaisPorAlvo.get(chave) ?? 0) + 1);
  }
  for (const r of avaliacaoCicloInicial?.regras ?? []) {
    if (r.tipoVaga !== 'adicional' || r.alvoSemanaAtual <= 0) continue;
    const chave = r.alvoId ? `serie:${r.alvoId}` : `ciclo:${r.regraId}`;
    const ja = vagasAdicionaisPorAlvo.get(chave) ?? 0;
    vagasAdicionaisPorAlvo.set(chave, Math.max(ja, r.alvoSemanaAtual));
  }
  const vagasAdicionaisSemana = disponibilidade === 'recuperacao'
    ? 0
    : [...vagasAdicionaisPorAlvo.values()].reduce((acc, n) => acc + n, 0);

  const reservaForaEfetiva = temRegraIndependentesNoCiclo ? 0 : reservaForaSeries;
  const preservadosAdicionais = itensPreservados.filter(p => Boolean(p.serieId && seriesNaoOcupamFamilia.has(p.serieId))).length;
  const preservadosRegulares = Math.max(0, itensPreservados.length - preservadosAdicionais);

  let vagasMaximas: number;
  if (disponibilidade === 'recuperacao' && politicaRec?.preservarSomenteConfirmados) {
    vagasMaximas = 0;
  } else if (limiteSemanalConfig != null) {
    const proporcaoDias = diasDisponiveisPub.length / Math.max(1, diasSemana.length);
    const metaAjustadaPausa = Math.round(limiteSemanalConfig * proporcaoDias);
    // Reserva de oportunidades permanece intencionalmente livre (não vira lacuna automática).
    const metaComOportunidades = Math.max(0, metaAjustadaPausa - reservaOportunidades);
    const vagasRegulares = Math.max(0, metaComOportunidades - preservadosRegulares);
    vagasMaximas = vagasRegulares + vagasAdicionaisSemana;
  } else {
    // Sem limite semanal configurado: não inventa semana cheia! Usa apenas demanda real.
    vagasMaximas = modo === 'organizar-estoque'
      ? Math.min(slotsDisponiveis.length, candidatos.length)
      : Math.min(slotsDisponiveis.length, totalDemandaContinuidade + reservaForaEfetiva + vagasAdicionaisSemana);
  }
  vagasMaximas = Math.min(vagasMaximas, Math.max(0, slotsDisponiveis.length - reservaOportunidades));

  const diasLivres = slotsDisponiveis;
  let avulsosAlocados = itensPreservados.filter(p => !p.serieId).length;
  const ultimoDiaOtica = new Map<string, string>();
  const assuntosUsadosSemana = new Map<string, number>();
  const flexibilizaAssuntoPorFoco = focosVigentes.some(f => f.flexibilizarConcentracao?.ignorarAssunto || f.flexibilizarConcentracao?.ignorarObra);

  // Registra assuntos dos itens preservados para evitar concentração temática nas sugestões
  if (temasGrafo.length > 0 || obrasBiblioteca.length > 0) {
    for (const pres of itensPreservados) {
      const c = pres.contentId ? ativoPorId.get(pres.contentId) : null;
      if (!c) continue;
      for (const ass of resolverAssuntosDoConteudo({
        conteudo: { id: c.id, titulo: c.title, data: pres.data, seriesId: c.seriesId, temas: c.temas ?? undefined, temaIds: c.temaIds ?? undefined, obras: c.obras ?? undefined, livroIds: c.livroIds ?? undefined, bibliotecaItemId: c.bibliotecaItemId },
        temas: temasGrafo,
        relacoes: relacoesTemas,
        obras: obrasBiblioteca,
      })) {
        if (ass.peso > 0) assuntosUsadosSemana.set(ass.chave, (assuntosUsadosSemana.get(ass.chave) ?? 0) + ass.peso);
      }
    }
  }

  // Verifica dependência explícita APENAS quando dependeDaOrigem === true
  const dependenciaPermiteNoDia = (content: PlanejamentoContent, dataSlot: string): { ok: boolean; motivoBloqueio?: string } => {
    if (content.dependeDaOrigem !== true || !content.origemConteudoId) {
      return { ok: true };
    }
    const dataOrigem = dataPorContentId.get(content.origemConteudoId);
    if (!dataOrigem) {
      return {
        ok: false,
        motivoBloqueio: `Conteúdo "${content.title?.trim() || content.id}" depende da origem (${content.origemConteudoId}), que ainda não tem data publicada ou agendada.`,
      };
    }
    if (dataSlot < dataOrigem) {
      return {
        ok: false,
        motivoBloqueio: `Conteúdo "${content.title?.trim() || content.id}" depende da origem (${dataOrigem}) e não pode sair antes dela.`,
      };
    }
    return { ok: true };
  };

  // 8. Seleção determinística dia a dia
  const itensSugeridos: ItemSugeridoSemana[] = [];
  const lacunas: LacunaSemana[] = [];
  const conflitosDependenciaRegistrados = new Set<string>();

  const ultimoDiaPilar = new Map<string, string>();
  const ultimoDiaFormato = new Map<string, string>();
  for (const pres of itensPreservados) {
    if (pres.pilarId) ultimoDiaPilar.set(pres.pilarId, pres.data);
    if (pres.formatoVisual) ultimoDiaFormato.set(normalizarFormato(pres.formatoVisual), pres.data);
  }

  for (let idx = 0; idx < vagasMaximas; idx += 1) {
    const dataSlot = diasLivres[idx];
    if (!dataSlot) break;
    const diaAnterior = format(addDays(parseISO(dataSlot), -1), 'yyyy-MM-dd');

    // Pontua candidatos disponíveis
    let melhor: { candidato: Candidato; pontuacao: number; motivos: string[] } | null = null;

    for (const cand of candidatos) {
      if (usadosContentIds.has(cand.content.id)) continue;

      // Regra dura: dependência explícita
      const dep = dependenciaPermiteNoDia(cand.content, dataSlot);
      if (!dep.ok) continue;

      // Capacidade de produção: não força roteiro novo quando capacidade esgotada / pausa de gravação
      if (cand.origem === 'roteiro' && cand.precisaProduzir) {
        if (producaoItensRestantes <= 0 || producaoPontosRestantes < cand.pontosEnergia) {
          continue;
        }
      }

      let pontuacao = 0;
      const motivos: string[] = [];

      // 1. Preferência por estoque pronto
      if (cand.origem === 'pronto') {
        pontuacao += 50;
        motivos.push('Material já pronto no estoque livre.');
      } else {
        pontuacao += 20;
        motivos.push('Roteiro disponível para produção na semana.');
      }

      // 2. Continuidade de série
      if (cand.serie && (demandaSeries.get(cand.serie.id) ?? 0) > 0) {
        pontuacao += 40;
        motivos.push(`Atende à continuidade da série ${cand.serie.name}.`);
      }

      // 3. Alternância inteligente
      if (cand.serie) {
        const bonusAlt = bonusSerieId.get(cand.serie.id);
        if (bonusAlt) {
          pontuacao += bonusAlt.pontos;
          motivos.push(bonusAlt.motivo);
        }
      }

      // 4. Equilíbrio da janela móvel de 28 dias
      if (cand.funcao) {
        const deficit = deficitPorFuncao.get(cand.funcao);
        if (deficit && deficit > 0) {
          pontuacao += Math.min(30, Math.round(deficit));
          motivos.push(`Ajuda a equilibrar "${FUNCAO_LABELS[cand.funcao]}" na janela de 28 dias.`);
        }
      }

      // 5. Variedade de pilar e formato visual em dias consecutivos
      if (cand.pilarId && ultimoDiaPilar.get(cand.pilarId) === diaAnterior) {
        pontuacao -= 12;
      } else if (cand.pilarId) {
        pontuacao += 5;
        motivos.push('Mantém variedade de pilar na semana.');
      }

      const fmtKey = cand.formatoVisual ? normalizarFormato(cand.formatoVisual) : '';
      if (fmtKey && ultimoDiaFormato.get(fmtKey) === diaAnterior) {
        pontuacao -= 8;
      }

      // 6. Variedade de óticas editoriais (preferência não bloqueante)
      if (cand.oticaIds.length > 0) {
        const repeteOtica = cand.oticaIds.some(oid => ultimoDiaOtica.get(oid) === diaAnterior);
        if (repeteOtica) {
          pontuacao -= 8;
        } else {
          pontuacao += 6;
          motivos.push('Mantém diversidade de ótica editorial na semana.');
        }
      }

      // 7. Compromissos fixos no dia (apenas se ativo na janela e ainda com vaga aberta)
      const dowSlot = parseISO(dataSlot).getDay();
      let atendeuCompromissoNesteSlot = false;
      const itemCandComp = montarItemParaCompromisso({
        id: cand.content.id,
        contentId: cand.content.id,
        data: dataSlot,
        serieId: cand.content.seriesId ?? null,
        pilarId: cand.pilarId,
        formatoVisual: cand.formatoVisual,
        series,
        plataformas: cand.content.plataformas ?? [],
      });
      for (const comp of compromissosFixos) {
        if (comp.ativo === false) continue;
        if (!compromissoAtivoNaJanela(comp, semana.inicio, semana.fim)) continue;
        if ((vagasAbertasPorCompId.get(comp.id) ?? 0) <= 0) continue;
        if (comp.diasSemana?.length && !comp.diasSemana.includes(dowSlot)) continue;
        if (itemSatisfazCompromisso(itemCandComp, comp)) {
          pontuacao += comp.obrigatoriedade === 'obrigatorio' ? 65 : 48;
          atendeuCompromissoNesteSlot = true;
          motivos.push(`Atende ao compromisso "${comp.nome}".`);
        }
      }

      // 8. Distribuição editorial permanente por ciclo (regular, adicional e presenças transversais)
      if (regrasCiclo.length > 0 && avaliacaoCicloInicial) {
        const itemCicloCand: ItemParaCiclo = {
          id: cand.content.id,
          contentId: cand.content.id,
          data: dataSlot,
          serieId: cand.content.seriesId ?? null,
          pilarId: cand.pilarId,
          formatoVisual: cand.formatoVisual,
          oticaIds: cand.oticaIds,
          temaIds: cand.content.temaIds ?? [],
          platformIds: (cand.content.plataformas ?? []).map(pl => pl.platformId),
          destinos: (cand.content.plataformas ?? []).map(pl => ({
            platformId: pl.platformId,
            formato: pl.formatoPublicacao ?? cand.formatoVisual ?? null,
            publicationKind: pl.publicationKind ?? null,
            origem: pl.origemPublicacao ?? null,
          })),
          estado: 'sugerido',
        };
        for (const av of avaliacaoCicloInicial.regras) {
          const regraObj = regrasCiclo.find(r => r.id === av.regraId);
          if (!regraObj) continue;
          if (!itemAtendeRegraCiclo(itemCicloCand, regraObj, { series, temas: temasGrafo, relacoesTemas })) continue;
          const cumpridoAgora = cumpridoCicloAtual.get(av.regraId) ?? av.cumprido;
          const saldoSem = saldoSemanalCiclo.get(av.regraId) ?? 0;
          const maxCiclo = av.maximo;

          if (av.transversal) {
            const naSem = cumpridoSemanaCiclo.get(av.regraId) ?? av.cumpridoNaSemana;
            const atingiuSem = av.limiteSemanal != null && naSem >= av.limiteSemanal;
            if (saldoSem > 0 && !atingiuSem) {
              pontuacao += 20;
              motivos.push(`Atende presença transversal "${av.nome}" (sem vaga adicional).`);
            }
          } else if (maxCiclo != null && cumpridoAgora >= maxCiclo) {
            pontuacao -= 40;
          } else if (saldoSem > 0) {
            pontuacao += av.tipoVaga === 'adicional' ? 42 : 36;
            motivos.push(`Contribui para a meta do ciclo "${av.nome}" (${cumpridoAgora + 1}/${av.desejadoAjustado ?? av.minimo ?? '?'}).`);
          }
        }
      }

      // 8b. Focos editoriais temporários vigentes (sem duplicar bônus se já coberto por compromisso no mesmo alvo)
      const cadeiaSerie = cand.content.seriesId ? caminhoDaSerie(cand.content.seriesId, series) : [];
      for (const foco of focosVigentes) {
        if (atendeuCompromissoNesteSlot && foco.alvoId && seriesComCompromissoAtivo.has(foco.alvoId)) continue;
        const bateFoco = (foco.alvoTipo === 'pilar' && foco.alvoId === cand.pilarId)
          || (foco.alvoTipo === 'quadro' && foco.alvoId === cand.content.seriesId)
          || (foco.alvoTipo === 'serie' && (foco.alvoId === cand.serie?.id || foco.alvoId === cand.content.seriesId))
          || (foco.alvoTipo === 'familia' && cadeiaSerie.some(no => no.id === foco.alvoId))
          || (foco.alvoTipo === 'tema' && Boolean(foco.alvoId) && (cand.content.temaIds ?? []).includes(foco.alvoId!))
          || (foco.alvoTipo === 'livro' && Boolean(foco.alvoId) && (cand.content.bibliotecaItemId === foco.alvoId || (cand.content.livroIds ?? []).includes(foco.alvoId!)));
        if (bateFoco) {
          pontuacao += bonusPrioridadeDoFoco(foco.prioridade);
          motivos.push(`Priorizado pelo foco temporário "${foco.nome}".`);
        }
      }

      // 9. Frequência coletiva de família (ignora séries que não ocupam vaga da família pai)
      const ocupaFamilia = !cand.content.seriesId || !seriesNaoOcupamFamilia.has(cand.content.seriesId);
      if (ocupaFamilia) {
        for (const no of cadeiaSerie) {
          if ((demandaFamilias.get(no.id) ?? 0) > 0) {
            pontuacao += 25;
            motivos.push(`Contribui para a frequência coletiva da família ${no.name ?? no.id}.`);
            break;
          }
        }
      }

      // 10. Reserva para conteúdos avulsos (evita duplicar bônus se já há regra de independentes no ciclo)
      if (!temRegraIndependentesNoCiclo && !cand.content.seriesId && avulsosAlocados < reservaForaSeries) {
        pontuacao += 18;
        motivos.push('Preenche espaço reservado para conteúdo avulso.');
      }

      // 11. Concentração temática (autores/universos/sagas/obras/temas com relevância) + continuidade temática
      if (temasGrafo.length > 0 || obrasBiblioteca.length > 0 || bonusContinuidadePorAlvo.size > 0) {
        const assuntosCand = resolverAssuntosDoConteudo({
          conteudo: {
            id: cand.content.id,
            titulo: cand.content.title,
            data: dataSlot,
            seriesId: cand.content.seriesId,
            temas: cand.content.temas ?? undefined,
            temaIds: cand.content.temaIds ?? undefined,
            obras: cand.content.obras ?? undefined,
            livroIds: cand.content.livroIds ?? undefined,
            bibliotecaItemId: cand.content.bibliotecaItemId,
          },
          temas: temasGrafo,
          relacoes: relacoesTemas,
          obras: obrasBiblioteca,
        });
        if (!flexibilizaAssuntoPorFoco) {
          const repetido = assuntosCand.find(a => a.peso > 0 && ((assuntosUsadosSemana.get(a.chave) ?? 0) + a.peso) >= 2);
          if (repetido) {
            pontuacao -= 28;
            motivos.push(`Evita concentração de "${repetido.nome}" na semana.`);
          }
        }
        for (const a of assuntosCand) {
          if (a.chave.startsWith('tema:')) {
            const st = bonusContinuidadePorAlvo.get(a.chave);
            if (st && st.bonusPrioridade !== 0) {
              pontuacao += st.bonusPrioridade;
              if (st.bonusPrioridade > 0) motivos.push(st.mensagem);
            }
          }
        }
      }

      // Desempate 100% determinístico por pontuação desc, depois content.id asc
      if (
        !melhor
        || pontuacao > melhor.pontuacao
        || (pontuacao === melhor.pontuacao && cand.content.id < melhor.candidato.content.id)
      ) {
        melhor = { candidato: cand, pontuacao, motivos };
      }
    }

    if (melhor) {
      const { candidato, pontuacao, motivos } = melhor;
      usadosContentIds.add(candidato.content.id);
      dataPorContentId.set(candidato.content.id, dataSlot);
      if (candidato.pilarId) ultimoDiaPilar.set(candidato.pilarId, dataSlot);
      if (candidato.formatoVisual) {
        ultimoDiaFormato.set(normalizarFormato(candidato.formatoVisual), dataSlot);
      }
      for (const oid of candidato.oticaIds) ultimoDiaOtica.set(oid, dataSlot);
      if (!candidato.content.seriesId) avulsosAlocados += 1;
      if (candidato.serie) {
        const restante = demandaSeries.get(candidato.serie.id) ?? 0;
        if (restante > 0) demandaSeries.set(candidato.serie.id, restante - 1);
      }
      if (candidato.content.seriesId && !seriesNaoOcupamFamilia.has(candidato.content.seriesId)) {
        for (const no of caminhoDaSerie(candidato.content.seriesId, series)) {
          const restFam = demandaFamilias.get(no.id) ?? 0;
          if (restFam > 0) demandaFamilias.set(no.id, restFam - 1);
        }
      }
      // Atualiza vagas abertas de compromissos e saldos de distribuição do ciclo (contagem compartilhada)
      const itemEscolhidoComp = montarItemParaCompromisso({
        id: candidato.content.id,
        contentId: candidato.content.id,
        data: dataSlot,
        serieId: candidato.content.seriesId ?? null,
        pilarId: candidato.pilarId,
        formatoVisual: candidato.formatoVisual,
        series,
        plataformas: candidato.content.plataformas ?? [],
      });
      for (const comp of compromissosFixos) {
        if ((vagasAbertasPorCompId.get(comp.id) ?? 0) > 0 && itemSatisfazCompromisso(itemEscolhidoComp, comp)) {
          vagasAbertasPorCompId.set(comp.id, Math.max(0, (vagasAbertasPorCompId.get(comp.id) ?? 1) - 1));
        }
      }
      if (regrasCiclo.length > 0 && avaliacaoCicloInicial) {
        const itemEscolhidoCiclo: ItemParaCiclo = {
          id: candidato.content.id,
          contentId: candidato.content.id,
          data: dataSlot,
          serieId: candidato.content.seriesId ?? null,
          pilarId: candidato.pilarId,
          formatoVisual: candidato.formatoVisual,
          oticaIds: candidato.oticaIds,
          temaIds: candidato.content.temaIds ?? [],
          platformIds: (candidato.content.plataformas ?? []).map(pl => pl.platformId),
          destinos: (candidato.content.plataformas ?? []).map(pl => ({
            platformId: pl.platformId,
            formato: pl.formatoPublicacao ?? candidato.formatoVisual ?? null,
            publicationKind: pl.publicationKind ?? null,
            origem: pl.origemPublicacao ?? null,
          })),
          estado: 'sugerido',
        };
        for (const av of avaliacaoCicloInicial.regras) {
          const regraObj = regrasCiclo.find(r => r.id === av.regraId);
          if (!regraObj) continue;
          if (itemAtendeRegraCiclo(itemEscolhidoCiclo, regraObj, { series, temas: temasGrafo, relacoesTemas })) {
            cumpridoCicloAtual.set(av.regraId, (cumpridoCicloAtual.get(av.regraId) ?? av.cumprido) + 1);
            cumpridoSemanaCiclo.set(av.regraId, (cumpridoSemanaCiclo.get(av.regraId) ?? av.cumpridoNaSemana) + 1);
            const restSem = saldoSemanalCiclo.get(av.regraId) ?? 0;
            if (restSem > 0) saldoSemanalCiclo.set(av.regraId, restSem - 1);
          }
        }
      }
      if (temasGrafo.length > 0 || obrasBiblioteca.length > 0) {
        for (const ass of resolverAssuntosDoConteudo({
          conteudo: {
            id: candidato.content.id,
            titulo: candidato.content.title,
            data: dataSlot,
            seriesId: candidato.content.seriesId,
            temas: candidato.content.temas ?? undefined,
            temaIds: candidato.content.temaIds ?? undefined,
            obras: candidato.content.obras ?? undefined,
            livroIds: candidato.content.livroIds ?? undefined,
            bibliotecaItemId: candidato.content.bibliotecaItemId,
          },
          temas: temasGrafo,
          relacoes: relacoesTemas,
          obras: obrasBiblioteca,
        })) {
          if (ass.peso > 0) assuntosUsadosSemana.set(ass.chave, (assuntosUsadosSemana.get(ass.chave) ?? 0) + ass.peso);
        }
      }
      if (candidato.origem === 'roteiro' && candidato.precisaProduzir) {
        producaoItensRestantes -= 1;
        producaoPontosRestantes -= candidato.pontosEnergia;
      }
      if (candidato.funcao && deficitPorFuncao.has(candidato.funcao)) {
        const novoDeficit = Math.max(0, (deficitPorFuncao.get(candidato.funcao) ?? 0) - 10);
        if (novoDeficit === 0) deficitPorFuncao.delete(candidato.funcao);
        else deficitPorFuncao.set(candidato.funcao, novoDeficit);
      }

      itensSugeridos.push({
        data: dataSlot,
        origem: candidato.origem,
        contentId: candidato.content.id,
        titulo: candidato.content.title?.trim() || candidato.content.id,
        serieId: candidato.serie?.id ?? candidato.content.seriesId ?? null,
        serieNome: candidato.serie?.name ?? null,
        pilarId: candidato.pilarId,
        funcao: candidato.funcao,
        formatoVisual: candidato.formatoVisual,
        energia: candidato.energia,
        oticaIds: candidato.oticaIds,
        pontuacao,
        motivos,
      });
      continue;
    }

    // Sem candidato elegível: no modo organizar-estoque ou recuperação com cobranças suspensas, não cria lacunas de cobrança
    if (modo === 'organizar-estoque') break;
    if (disponibilidade === 'recuperacao' && politicaRec?.suspenderCobrancas) break;

    // Gap planning: cria lacuna APENAS quando há demanda real (série em aberto ou déficit 28d)
    const serieEmFaltaId = [...demandaSeries.entries()]
      .filter(([, qtd]) => qtd > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;

    const funcaoEmDeficit = [...deficitPorFuncao.entries()]
      .filter(([, def]) => def > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;

    if (!serieEmFaltaId && !funcaoEmDeficit) {
      // Nunca preenche a semana artificialmente sem necessidade real!
      break;
    }

    const serieGap = serieEmFaltaId ? seriePorId.get(serieEmFaltaId) ?? null : null;
    const pilarGap = serieGap?.pilarPrincipalId ?? null;
    const funcaoGap = (serieGap?.funcaoPadrao && serieGap.funcaoPadrao !== 'varia'
      ? serieGap.funcaoPadrao
      : funcaoEmDeficit) ?? null;
    const energiaGap = serieGap?.energiaPadrao ?? 'média';
    const motivosGap: string[] = [];
    if (serieGap) {
      motivosGap.push(`Lacuna para manter a continuidade da série ${serieGap.name}.`);
      demandaSeries.set(serieGap.id, Math.max(0, (demandaSeries.get(serieGap.id) ?? 1) - 1));
    }
    if (funcaoGap && deficitPorFuncao.has(funcaoGap)) {
      motivosGap.push(`Sugerido para equilibrar "${FUNCAO_LABELS[funcaoGap]}" na janela de 28 dias.`);
      const novoDef = Math.max(0, (deficitPorFuncao.get(funcaoGap) ?? 0) - 10);
      if (novoDef === 0) deficitPorFuncao.delete(funcaoGap);
      else deficitPorFuncao.set(funcaoGap, novoDef);
    }
    if (motivosGap.length === 0) {
      motivosGap.push('Espaço sugerido para fechar a meta semanal sem estoque disponível.');
    }

    const lacuna: LacunaSemana = {
      data: dataSlot,
      origem: 'lacuna',
      serieId: serieGap?.id ?? null,
      serieNome: serieGap?.name ?? null,
      pilarId: pilarGap,
      funcao: funcaoGap,
      energiaSugerida: energiaGap,
      motivos: motivosGap,
    };
    lacunas.push(lacuna);
  }

  // 9. Registra conflitos de dependência para itens que ficaram bloqueados pela origem
  for (const cand of candidatos) {
    if (usadosContentIds.has(cand.content.id)) continue;
    if (cand.content.dependeDaOrigem !== true || !cand.content.origemConteudoId) continue;
    const check = dependenciaPermiteNoDia(cand.content, semana.fim);
    if (!check.ok && check.motivoBloqueio && !conflitosDependenciaRegistrados.has(cand.content.id)) {
      conflitosDependenciaRegistrados.add(cand.content.id);
      conflitos.push({
        codigo: 'dependencia-origem',
        contentId: cand.content.id,
        serieId: cand.serie?.id ?? null,
        mensagem: check.motivoBloqueio,
      });
    }
  }

  // 10. Recalcula resumo de capacidade incluindo os itens efetivamente sugeridos na semana
  const conteudosFinaisSemana: PlanejamentoContent[] = [
    ...conteudosNaSemanaParaCapacidade,
    ...itensSugeridos
      .filter(i => i.contentId != null)
      .map(i => {
        const orig = ativoPorId.get(i.contentId!)!;
        return { ...orig, publishDate: i.data };
      }),
  ];

  const resumoCapacidade = calcularCapacidadeProducao({
    semana,
    contents: conteudosFinaisSemana,
    series,
    settings,
    disponibilidade,
    compromissosAgenda: input.compromissosAgenda,
    pausas,
  });

  // 10b. Vagas virtuais de compromissos fixos ainda em aberto + avaliação final do ciclo + concentração
  const itensParaCompromisso: ItemNaGradeParaCompromisso[] = [
    ...itensPreservados.map(p => montarItemParaCompromisso({
      id: p.id,
      contentId: p.contentId,
      data: p.data,
      serieId: p.serieId,
      pilarId: p.pilarId,
      formatoVisual: p.formatoVisual,
      series,
      plataformas: p.contentId ? ativoPorId.get(p.contentId)?.plataformas ?? [] : [],
    })),
    ...itensSugeridos.map(s => montarItemParaCompromisso({
      id: s.contentId ?? `${s.data}:${s.titulo}`,
      contentId: s.contentId,
      data: s.data,
      serieId: s.serieId,
      pilarId: s.pilarId,
      formatoVisual: s.formatoVisual,
      series,
      plataformas: s.contentId ? ativoPorId.get(s.contentId)?.plataformas ?? [] : [],
    })),
  ];

  const avaliacaoCicloFinal = regrasCiclo.length > 0
    ? avaliarDistribuicaoCiclo({
      regras: regrasCiclo,
      itens: [
        ...itensBaseCiclo,
        ...itensSugeridos.map(s => {
          const c = s.contentId ? ativoPorId.get(s.contentId) : null;
          return {
            id: s.contentId ?? `${s.data}:${s.titulo}`,
            contentId: s.contentId,
            data: s.data,
            serieId: s.serieId,
            pilarId: s.pilarId,
            formatoVisual: s.formatoVisual,
            oticaIds: s.oticaIds ?? [],
            temaIds: c?.temaIds ?? [],
            platformIds: (c?.plataformas ?? []).map(pl => pl.platformId),
            destinos: (c?.plataformas ?? []).map(pl => ({
              platformId: pl.platformId,
              formato: pl.formatoPublicacao ?? s.formatoVisual ?? null,
              publicationKind: pl.publicationKind ?? null,
              origem: pl.origemPublicacao ?? null,
            })),
            estado: 'sugerido' as const,
          };
        }),
      ],
      dataReferencia: semana.inicio,
      series,
      temas: temasGrafo,
      relacoesTemas,
      fatorDisponibilidadeCiclo: input.fatorDisponibilidadeCiclo,
    })
    : undefined;

  const gargaloPrincipal: 'estoque' | 'capacidade' | 'nenhum' =
    itensSugeridos.length < vagasMaximas
      ? (producaoItensRestantes <= 0 || producaoPontosRestantes <= 0 ? 'capacidade' : 'estoque')
      : 'nenhum';

  const justificativaLimite =
    disponibilidade === 'recuperacao' && politicaRec?.preservarSomenteConfirmados
      ? 'Recuperação com preservação apenas de conteúdos confirmados.'
      : disponibilidade === 'recuperacao' && politicaRec?.apenasEstoquePronto && itensSugeridos.length === 0
        ? 'Recuperação usando apenas estoque pronto; nenhum conteúdo pronto livre disponível nesta semana.'
        : gargaloPrincipal === 'capacidade' && capacidadeBase.capacidadeAjustadaItens != null
          ? `Limitado pela capacidade de produção da semana (${capacidadeBase.capacidadeAjustadaItens} itens / ${capacidadeBase.capacidadePontosEnergia ?? '—'} pts), abaixo da meta semanal (${limiteSemanalConfig ?? '—'}).`
          : gargaloPrincipal === 'estoque'
            ? `Limitado pela disponibilidade de candidatos elegíveis no acervo (${candidatos.length} disponíveis).`
            : null;

  const parametrosEfetivos = {
    limiteSemanalEfetivo: limiteSemanalConfig,
    disponibilidade,
    politicaRecuperacao: politicaRec,
    capacidadeAjustadaItens: capacidadeBase.capacidadeAjustadaItens,
    capacidadePontosEnergia: capacidadeBase.capacidadePontosEnergia,
    vagasMaximas,
    justificativaLimite,
  };

  const sugeridosAdicionais = itensSugeridos.filter(s => Boolean(s.serieId && seriesNaoOcupamFamilia.has(s.serieId))).length;
  const vagasResumo = {
    regularesPlanejadas: preservadosRegulares + (itensSugeridos.length - sugeridosAdicionais),
    adicionaisPlanejadas: preservadosAdicionais + sugeridosAdicionais,
    livresRestantes: Math.max(0, vagasMaximas - itensSugeridos.length),
  };

  const vagasCompromissos = compromissosFixos.length > 0
    ? projetarVagasCompromissos({
      compromissos: compromissosFixos,
      itensNaGrade: itensParaCompromisso,
      inicio: semana.inicio,
      fim: semana.fim,
    })
    : [];

  const alertasConcentracao = (temasGrafo.length > 0 || obrasBiblioteca.length > 0) && !flexibilizaAssuntoPorFoco
    ? analisarConcentracaoTematica({
      conteudos: [
        ...itensPreservados
          .filter(p => p.contentId && ativoPorId.has(p.contentId))
          .map(p => {
            const c = ativoPorId.get(p.contentId!)!;
            return {
              id: c.id,
              titulo: c.title,
              data: p.data,
              seriesId: c.seriesId,
              temas: c.temas ?? undefined,
              temaIds: c.temaIds ?? undefined,
              obras: c.obras ?? undefined,
              livroIds: c.livroIds ?? undefined,
              bibliotecaItemId: c.bibliotecaItemId,
            };
          }),
        ...itensSugeridos
          .filter(s => s.contentId && ativoPorId.has(s.contentId))
          .map(s => {
            const c = ativoPorId.get(s.contentId!)!;
            return {
              id: c.id,
              titulo: c.title,
              data: s.data,
              seriesId: c.seriesId,
              temas: c.temas ?? undefined,
              temaIds: c.temaIds ?? undefined,
              obras: c.obras ?? undefined,
              livroIds: c.livroIds ?? undefined,
              bibliotecaItemId: c.bibliotecaItemId,
            };
          }),
      ],
      temas: temasGrafo,
      relacoes: relacoesTemas,
      obras: obrasBiblioteca,
      excecoes: excecoesConcentracao,
    })
    : [];

  return {
    modo,
    semana,
    itensPreservados,
    itensSugeridos,
    lacunas,
    vagasCompromissos,
    alertasAlternancia,
    alertasConcentracao,
    oportunidadesContinuidade: statusContinuidadeTematica.filter(
      s => s.situacao === 'priorizar' || s.situacao === 'oportunidade-retomada',
    ),
    conflitos,
    resumoCapacidade,
    ...(avaliacaoCicloFinal ? { avaliacaoCiclo: avaliacaoCicloFinal } : {}),
    vagasResumo,
    gargaloPrincipal,
    parametrosEfetivos,
  };
}
