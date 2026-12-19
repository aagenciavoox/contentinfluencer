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
import { objetivoDoConteudo, pilarDoConteudo } from '../../editorial/lib/herancaSerie.ts';
import { diasDePausa, type PausaEditorial } from '../../editorial/lib/pausas.ts';
import type { ProporcaoFuncoes } from '../../editorial/lib/proporcaoObjetivos.ts';
import { normalizePublicacaoStatus, publicacaoAtiva } from '../../editorial/lib/publicacaoSituacao.ts';
import { referenciaPublicacao } from '../../editorial/lib/referenciaPublicacao.ts';
import { tipoNaArvore } from '../../editorial/lib/regraDeOuro.ts';
import { caminhoDaSerie } from '../../editorial/lib/serieArvore.ts';
import {
  calcularCapacidadeProducao,
  pontosDeEnergia,
  type CapacidadeSettings,
  type CompromissoAgendaCapacidade,
  type ModoDisponibilidadeSemana,
  type ResultadoCapacidadeProducao,
} from './capacidadeProducao.ts';

export type ModoPlanejamento = 'organizar-estoque' | 'planejar-semana' | 'reorganizar';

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
  proporcaoFuncoes?: ProporcaoFuncoes | null;
  preferencias?: (CapacidadeSettings['preferencias'] & {
    redeReferenciaId?: string | null;
    limiteSemanal?: number | null;
    reservaForaSeriesSemanal?: number | null;
  }) | null;
};

export type ItemPreservado = {
  tipo: 'publicacao-confirmada' | 'compromisso-comercial' | 'post-it-fixado';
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
  codigo: 'dependencia-origem' | 'pausa-editorial' | 'capacidade-esgotada' | 'sem-dias-disponiveis';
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
  alertasAlternancia: AlertaAlternancia[];
  conflitos: ConflitoPlanejamento[];
  resumoCapacidade: ResultadoCapacidadeProducao;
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
  settings?: PlanejamentoSettings | null;
  pausas?: readonly PausaEditorial[];
  disponibilidade?: ModoDisponibilidadeSemana;
  hoje?: string;
}): ResultadoSugestaoSemana {
  const { modo, semana } = input;
  const series = input.series ?? [];
  const postIts = input.postIts ?? [];
  const compromissosComerciais = input.compromissosComerciais ?? [];
  const settings = input.settings ?? {};
  const pausas = input.pausas ?? settings.pausas ?? [];
  const disponibilidade: ModoDisponibilidadeSemana = input.disponibilidade ?? 'normal';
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

  // 1. Dias da semana e pausas de publicação
  const diasSemana = diasDoIntervalo(semana.inicio, semana.fim);
  const diasPausadosPub = new Set(diasDePausa(pausas, { tipo: 'publicacao' }, semana));
  const diasDisponiveisPub = diasSemana.filter(d => !diasPausadosPub.has(d));

  const conflitos: ConflitoPlanejamento[] = [];
  if (diasDisponiveisPub.length === 0) {
    conflitos.push({
      codigo: 'pausa-editorial',
      mensagem: 'Todos os dias da semana estão em pausa de publicação.',
    });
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

  // 2c. Post-its fixados na semana (fixado: true)
  for (const postIt of postIts) {
    if (!postIt.fixado) continue;
    const d = diaIso(postIt.date);
    if (!d || d < semana.inicio || d > semana.fim) continue;
    if (postIt.contentId && usadosContentIds.has(postIt.contentId)) continue;
    const contentLigado = postIt.contentId ? ativoPorId.get(postIt.contentId) ?? null : null;
    registrarPreservado({
      tipo: 'post-it-fixado',
      data: d,
      id: `post-it:${postIt.id}`,
      contentId: postIt.contentId ?? null,
      serieId: contentLigado?.seriesId ?? postIt.serieId ?? null,
      pilarId: contentLigado ? pilarDoConteudo(contentLigado, series) : (postIt.pilarId ?? null),
      funcao: contentLigado ? objetivoDoConteudo(contentLigado, series) : (postIt.objetivo ?? null),
      formatoVisual: contentLigado ? resolverFormato(contentLigado, series) : null,
      titulo: contentLigado?.title?.trim() || postIt.texto?.trim() || 'Post-it fixado',
    });
  }

  // 3. Janela móvel de 28 dias + Alternância inteligente
  const janela28d = distribuicaoJanelaMovel({
    contents: ativos,
    series,
    settings: {
      proporcaoFuncoes: settings.proporcaoFuncoes ?? null,
      redeReferenciaId,
    },
    hoje,
    dias: 28,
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

  // 6. Candidatos elegíveis (prontos livres e roteiros) — excluindo publicados, já usados e incompletos tratados como prontos
  type Candidato = {
    content: PlanejamentoContent;
    origem: 'pronto' | 'roteiro';
    serie: PlanejamentoSerie | null;
    pilarId: string | null;
    funcao: FuncaoEditorial | null;
    formatoVisual: string | null;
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

    const pronto = estaProntoParaPublicar(content);
    if (pronto) {
      candidatos.push({
        content,
        origem: 'pronto',
        serie,
        pilarId: pilarDoConteudo(content, series),
        funcao: objetivoDoConteudo(content, series),
        formatoVisual: resolverFormato(content, series),
        energia: resolverEnergia(content, series),
        pontosEnergia: 0,
        precisaProduzir: false,
      });
      continue;
    }

    // No modo organizar-estoque, só aloca estoque pronto!
    if (modo === 'organizar-estoque') continue;

    // Roteiro / Revisado / Produção (não pronto) -> entra como 'roteiro' (nunca como 'pronto'!)
    if (
      status === CONTENT_STATUS.ROTEIRO
      || status === CONTENT_STATUS.REVISADO
      || status === CONTENT_STATUS.PRODUCAO
      || status === CONTENT_STATUS.EDICAO
    ) {
      const energia = resolverEnergia(content, series);
      const precisaProduzir = !(!formatoDispensaGravacao(content) && content.recordedAt);
      candidatos.push({
        content,
        origem: 'roteiro',
        serie,
        pilarId: pilarDoConteudo(content, series),
        funcao: objetivoDoConteudo(content, series),
        formatoVisual: resolverFormato(content, series),
        energia,
        pontosEnergia: precisaProduzir ? (pontosDeEnergia(energia) ?? 2) : 0,
        precisaProduzir,
      });
    }
  }

  // 7. Determinar dias abertos e limite de vagas (nunca preenche artificialmente!)
  const diasLivres = diasDisponiveisPub.filter(d => (ocupacaoPorDia.get(d)?.length ?? 0) === 0);
  const totalDemandaContinuidade = [...demandaSeries.values()].reduce((acc, v) => acc + v, 0);

  let vagasMaximas: number;
  if (limiteSemanalConfig != null) {
    const proporcaoDias = diasDisponiveisPub.length / Math.max(1, diasSemana.length);
    const metaAjustadaPausa = Math.round(limiteSemanalConfig * proporcaoDias);
    vagasMaximas = Math.max(0, metaAjustadaPausa - itensPreservados.length);
  } else {
    // Sem limite semanal configurado: não inventa semana cheia! Usa apenas demanda real.
    vagasMaximas = modo === 'organizar-estoque'
      ? Math.min(diasLivres.length, candidatos.length)
      : Math.min(diasLivres.length, totalDemandaContinuidade);
  }
  vagasMaximas = Math.min(vagasMaximas, diasLivres.length);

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
      if (candidato.serie) {
        const restante = demandaSeries.get(candidato.serie.id) ?? 0;
        if (restante > 0) demandaSeries.set(candidato.serie.id, restante - 1);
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
        pontuacao,
        motivos,
      });
      continue;
    }

    // Sem candidato elegível: no modo organizar-estoque não inventa lacuna artificial
    if (modo === 'organizar-estoque') break;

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
    itensSugeridos.push({
      data: dataSlot,
      origem: 'lacuna',
      contentId: null,
      titulo: serieGap ? `Nova pauta de ${serieGap.name}` : 'Nova pauta sugerida',
      serieId: lacuna.serieId,
      serieNome: lacuna.serieNome,
      pilarId: lacuna.pilarId,
      funcao: lacuna.funcao,
      formatoVisual: serieGap?.formatoVisualPadrao?.[0] ?? null,
      energia: lacuna.energiaSugerida,
      pontuacao: 10,
      motivos: lacuna.motivos,
    });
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

  return {
    modo,
    semana,
    itensPreservados,
    itensSugeridos,
    lacunas,
    alertasAlternancia,
    conflitos,
    resumoCapacidade,
  };
}
