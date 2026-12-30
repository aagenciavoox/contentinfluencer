import { addDays, format, parseISO } from 'date-fns';
import {
  montarItemParaCompromisso,
  projetarVagasCompromissos,
  type CompromissoEditorial,
  type RegrasDiasSemana,
  type VagaVirtualCompromisso,
} from '../../editorial/lib/compromissosFixos.ts';
import type { ItemParaCiclo, RegraDistribuicaoCiclo } from '../../editorial/lib/distribuicaoCiclo.ts';
import {
  CENARIOS_CAPACIDADE_PADRAO,
  POLITICA_RECUPERACAO_PADRAO,
  type CenarioCapacidadeConfig,
  type CenarioCapacidadeId,
  type PoliticaRecuperacao,
} from '../../editorial/lib/cenariosCapacidade.ts';
import { resolverVigenciaNaData } from '../../editorial/lib/vigencias.ts';
import type { VigenciaEditorial } from '../../editorial/lib/editorialSettings.ts';
import type { FuncaoEditorial } from '../../../lib/databaseTypes.ts';
import {
  detectarConflitosFocos,
  focosVigentesNaJanela,
  type ConflitoFocoEditorial,
  type FocoEditorial,
} from '../../editorial/lib/focosEditoriais.ts';
import type {
  ExcecaoConcentracaoTematica,
  ObraBibliotecaRef,
  RegraContinuidadeTematica,
  RelacaoTema,
  TemaNoGrafo,
} from '../../editorial/lib/diversidadeTematica.ts';
import type { PausaEditorial } from '../../editorial/lib/pausas.ts';
import type { CompromissoAgendaCapacidade, ModoDisponibilidadeSemana } from './capacidadeProducao.ts';
import {
  sugerirGradeSemana,
  type CompromissoComercial,
  type ModoPlanejamento,
  type PlanejamentoContent,
  type PlanejamentoPostIt,
  type PlanejamentoSerie,
  type PlanejamentoSettings,
  type ResultadoSugestaoSemana,
} from './sugerirGradeSemana.ts';

export interface MultiSemanaInput {
  semanaInicio: string; // yyyy-MM-dd (segunda-feira)
  semanas: number; // 1..8
  modo: ModoPlanejamento;
  contents: readonly PlanejamentoContent[];
  series?: readonly PlanejamentoSerie[];
  postIts?: readonly PlanejamentoPostIt[];
  compromissosComerciais?: readonly CompromissoComercial[];
  compromissosAgenda?: readonly CompromissoAgendaCapacidade[];
  compromissosFixos?: readonly CompromissoEditorial[];
  focos?: readonly FocoEditorial[];
  regrasCiclo?: readonly RegraDistribuicaoCiclo[];
  vigencias?: readonly VigenciaEditorial[];
  /** Quando informado (ex.: simulação de cenário), prevalece sobre `vigencias.limiteSemanal`. */
  limiteSemanalOverride?: number | null;
  politicaRecuperacao?: PoliticaRecuperacao | null;
  disponibilidadePorSemana?: ReadonlyArray<ModoDisponibilidadeSemana>;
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
}

export interface SemanaSimulada {
  indice: number; // 1..N
  semana: { inicio: string; fim: string };
  vigenciaAplicada?: string | null;
  disponibilidadeAplicada?: ModoDisponibilidadeSemana;
  resultado: ResultadoSugestaoSemana;
  vagasCompromissos: VagaVirtualCompromisso[];
  focosVigentes: FocoEditorial[];
  conflitosFocos: ConflitoFocoEditorial[];
}

export interface ResultadoMultiSemana {
  semanaInicio: string;
  semanas: number;
  horizonte: { inicio: string; fim: string };
  semanasSimuladas: SemanaSimulada[];
  resumo: {
    totalSugeridos: number;
    totalLacunas: number;
    totalPreservados: number;
    totalVagasCompromissos: number;
    totalConflitos: number;
    conteudosUnicosSugeridos: number;
  };
}

function addDaysIso(iso: string, days: number): string {
  return format(addDays(parseISO(iso), days), 'yyyy-MM-dd');
}

/**
 * Simula planejamento sequencial de 1 a 8 semanas sem alterar nenhum dado.
 * Propaga estado acumulado entre semanas (conteúdos já alocados não se repetem,
 * focos entram/saem conforme vigência, compromissos quinzenais alternam corretamente).
 */
export function sugerirGradeMultiSemana(input: MultiSemanaInput): ResultadoMultiSemana {
  const totalSemanas = Math.max(1, Math.min(8, Math.trunc(input.semanas || 1)));
  const series = input.series ?? [];
  const compromissosFixos = input.compromissosFixos ?? [];
  const focos = input.focos ?? [];

  // Cópias em memória para acumular estado entre semanas sem mutar os arrays originais
  const conteudosJaAlocados = new Set<string>();
  const postItsAcumulados: PlanejamentoPostIt[] = [...(input.postIts ?? [])];
  const itensCicloAcumulados: ItemParaCiclo[] = [];
  const itensExtrasFuncao: Array<{ data: string; funcao: FuncaoEditorial | null; publicado?: boolean }> = [];
  const contentPorId = new Map(input.contents.map(c => [c.id, c]));
  const semanasSimuladas: SemanaSimulada[] = [];
  const regrasCiclo = input.regrasCiclo ?? [];

  for (let i = 0; i < totalSemanas; i += 1) {
    const inicio = addDaysIso(input.semanaInicio, i * 7);
    const fim = addDaysIso(inicio, 6);
    const semana = { inicio, fim };

    // Resolve vigência específica desta semana (permite cruzar 25/01/2027 corretamente!)
    // Em simulação de cenário, `limiteSemanalOverride` prevalece sobre o limite da vigência.
    const vigenciaSemana = resolverVigenciaNaData(input.vigencias, inicio);
    const limiteEfetivoSemana = input.limiteSemanalOverride !== undefined
      ? input.limiteSemanalOverride
      : (vigenciaSemana?.limiteSemanal ?? input.settings?.limiteSemanal ?? null);
    const settingsSemana: PlanejamentoSettings = vigenciaSemana
      ? {
        ...(input.settings ?? {}),
        limiteSemanal: limiteEfetivoSemana,
        proporcaoFuncoes: vigenciaSemana.proporcaoFuncoes ?? input.settings?.proporcaoFuncoes ?? null,
        gravacaoMetaSemanal: vigenciaSemana.gravacaoMetaSemanal ?? input.settings?.gravacaoMetaSemanal ?? null,
        gravacaoMaximoSemanal: vigenciaSemana.gravacaoMaximoSemanal ?? input.settings?.gravacaoMaximoSemanal ?? null,
      }
      : {
        ...(input.settings ?? {}),
        ...(input.limiteSemanalOverride !== undefined ? { limiteSemanal: input.limiteSemanalOverride } : {}),
      };

    const dispSemana = input.disponibilidadePorSemana?.[i] ?? input.disponibilidade ?? 'normal';
    const fatorCiclo = dispSemana === 'recuperacao' ? 0.85 : 1;

    const focosVigentes = focosVigentesNaJanela(focos, semana);
    const conflitosFocos = detectarConflitosFocos({
      focos,
      janela: semana,
      series: series.map(s => ({
        id: s.id,
        name: s.name,
        parentId: s.parentId ?? null,
        tipoAgrupamento: s.tipoAgrupamento ?? null,
        frequenciaVezes: s.frequenciaVezes ?? null,
        frequenciaUnidade: s.frequenciaUnidade ?? null,
      })),
      capacidadeSemanal: settingsSemana.limiteSemanal ?? null,
      pausas: input.pausas,
    });

    // Filtra conteúdos já sugeridos em semanas anteriores para evitar repetição indevida
    const conteudosDisponiveis = input.contents.filter(c => !conteudosJaAlocados.has(c.id));

    const resultado = sugerirGradeSemana({
      modo: input.modo,
      semana,
      contents: conteudosDisponiveis,
      series,
      postIts: postItsAcumulados,
      compromissosComerciais: input.compromissosComerciais,
      compromissosAgenda: input.compromissosAgenda,
      compromissosFixos,
      focos: focosVigentes,
      regrasCiclo,
      itensCicloAcumulados,
      itensExtrasFuncao,
      fatorDisponibilidadeCiclo: fatorCiclo,
      politicaRecuperacao: input.politicaRecuperacao,
      regrasDiasSemana: input.regrasDiasSemana,
      temasGrafo: input.temasGrafo,
      relacoesTemas: input.relacoesTemas,
      obrasBiblioteca: input.obrasBiblioteca,
      excecoesConcentracao: input.excecoesConcentracao,
      regrasContinuidadeTematica: input.regrasContinuidadeTematica,
      ultimaAparicaoPorAlvo: input.ultimaAparicaoPorAlvo,
      settings: settingsSemana,
      pausas: input.pausas,
      disponibilidade: dispSemana,
      hoje: fim,
    });

    for (const item of resultado.itensSugeridos) {
      if (item.contentId) conteudosJaAlocados.add(item.contentId);
      const orig = item.contentId ? contentPorId.get(item.contentId) : null;
      postItsAcumulados.push({
        id: `sim:${i}:${item.data}:${item.contentId ?? item.titulo}`,
        date: item.data,
        texto: item.titulo,
        contentId: item.contentId,
        serieId: item.serieId,
        pilarId: item.pilarId,
        objetivo: item.funcao,
        origem: 'sugestao',
      });
      itensExtrasFuncao.push({
        data: item.data,
        funcao: item.funcao,
        publicado: false,
      });
      itensCicloAcumulados.push({
        id: item.contentId ?? `sim:${i}:${item.data}:${item.titulo}`,
        contentId: item.contentId,
        data: item.data,
        serieId: item.serieId,
        pilarId: item.pilarId,
        formatoVisual: item.formatoVisual,
        oticaIds: item.oticaIds ?? [],
        temaIds: orig?.temaIds ?? [],
        platformIds: (orig?.plataformas ?? []).map(pl => pl.platformId),
        destinos: (orig?.plataformas ?? []).map(pl => ({
          platformId: pl.platformId,
          formato: pl.formatoPublicacao ?? item.formatoVisual ?? null,
          publicationKind: pl.publicationKind ?? null,
          origem: pl.origemPublicacao ?? null,
        })),
        estado: 'sugerido',
      });
    }

    // Reutiliza diretamente as vagas projetadas por sugerirGradeSemana (já filtradas por politicaRecuperacao!)
    const vagasCompromissos = resultado.vagasCompromissos ?? projetarVagasCompromissos({
      compromissos: compromissosFixos,
      itensNaGrade: [
        ...resultado.itensPreservados.map(p => montarItemParaCompromisso({
          id: p.id,
          contentId: p.contentId,
          data: p.data,
          serieId: p.serieId,
          pilarId: p.pilarId,
          formatoVisual: p.formatoVisual,
          series,
          plataformas: p.contentId ? contentPorId.get(p.contentId)?.plataformas ?? [] : [],
        })),
        ...resultado.itensSugeridos.map(s => montarItemParaCompromisso({
          id: s.contentId ?? `${s.data}:${s.titulo}`,
          contentId: s.contentId,
          data: s.data,
          serieId: s.serieId,
          pilarId: s.pilarId,
          formatoVisual: s.formatoVisual,
          series,
          plataformas: s.contentId ? contentPorId.get(s.contentId)?.plataformas ?? [] : [],
        })),
      ],
      inicio,
      fim,
    });

    semanasSimuladas.push({
      indice: i + 1,
      semana,
      vigenciaAplicada: vigenciaSemana?.vigenteDesde ?? null,
      disponibilidadeAplicada: dispSemana,
      resultado,
      vagasCompromissos,
      focosVigentes,
      conflitosFocos,
    });
  }

  const horizonte = {
    inicio: input.semanaInicio,
    fim: addDaysIso(input.semanaInicio, totalSemanas * 7 - 1),
  };

  return {
    semanaInicio: input.semanaInicio,
    semanas: totalSemanas,
    horizonte,
    semanasSimuladas,
    resumo: {
      totalSugeridos: semanasSimuladas.reduce((acc, s) => acc + s.resultado.itensSugeridos.length, 0),
      totalLacunas: semanasSimuladas.reduce((acc, s) => acc + s.resultado.lacunas.length, 0),
      totalPreservados: semanasSimuladas.reduce((acc, s) => acc + s.resultado.itensPreservados.length, 0),
      totalVagasCompromissos: semanasSimuladas.reduce((acc, s) => acc + s.vagasCompromissos.length, 0),
      totalConflitos: semanasSimuladas.reduce(
        (acc, s) => acc + s.resultado.conflitos.length + s.conflitosFocos.length,
        0,
      ),
      conteudosUnicosSugeridos: conteudosJaAlocados.size,
    },
  };
}

export type TipoCenarioSimulacao =
  | 'recuperacao'
  | 'minima'
  | 'desejada'
  | 'ampliada'
  | 'disponibilidade-reduzida'
  | 'com-focos'
  | 'personalizado';

export interface CenarioDefinicao {
  id: string;
  nome: string;
  tipo: TipoCenarioSimulacao;
  limiteSemanal?: number | null;
  disponibilidade?: ModoDisponibilidadeSemana;
  politicaRecuperacao?: PoliticaRecuperacao | null;
  focos?: readonly FocoEditorial[];
}

export interface ComparacaoCenario {
  id: string;
  nome: string;
  tipo: TipoCenarioSimulacao;
  parametrosEfetivos: {
    /** Meta global de produções originais na semana (todas as plataformas). */
    limiteSemanal: number | null;
    /** Modificador de capacidade operacional de gravação/produção. */
    disponibilidade: ModoDisponibilidadeSemana;
    politicaRecuperacao: PoliticaRecuperacao | null;
    /** Metas específicas por plataforma do cenário (nunca misturadas ao limite global). */
    metasPlataformaCenario?: {
      reelsRegularesMin: number;
      reelsRegularesMeta: number;
      reelsRegularesMax: number;
      tiktokExclusivosMin: number;
      tiktokExclusivosMeta: number;
      tiktokExclusivosMax: number;
    };
  };
  resultado: ResultadoMultiSemana;
}

/**
 * Simula e compara múltiplos cenários sem alterar nenhuma configuração permanente ou dado do banco.
 * - `disponibilidade` ajusta capacidade operacional (esforço/gravações);
 * - `cenarios` ajusta metas editoriais (globais e por plataforma) + capacidade operacional.
 */
export function simularCenarios(input: {
  base: MultiSemanaInput;
  cenarios: readonly CenarioDefinicao[];
  metas?: { minima?: number | null; desejada?: number | null; ampliada?: number | null };
  cenariosConfig?: Record<CenarioCapacidadeId, CenarioCapacidadeConfig>;
}): ComparacaoCenario[] {
  const cfg = input.cenariosConfig ?? CENARIOS_CAPACIDADE_PADRAO;
  return input.cenarios.map(cenario => {
    const baseGlobal = input.metas?.desejada ?? input.base.settings?.limiteSemanal ?? null;
    let limiteSemanal = cenario.limiteSemanal ?? baseGlobal;
    let disponibilidade = cenario.disponibilidade ?? input.base.disponibilidade ?? 'normal';
    let politicaRecuperacao: PoliticaRecuperacao | null = cenario.politicaRecuperacao ?? input.base.politicaRecuperacao ?? null;
    let cenarioCfgRef: CenarioCapacidadeConfig = cfg.desejado;
    const focos = cenario.focos ?? input.base.focos ?? [];

    if (cenario.tipo === 'recuperacao') {
      cenarioCfgRef = cfg.recuperacao;
      disponibilidade = 'recuperacao';
      // Limite global de produções originais proporcional ao fator de recuperação (nunca mistura Reels IG = 4 com total global!)
      limiteSemanal = cenario.limiteSemanal
        ?? (baseGlobal != null ? Math.max(3, Math.round(baseGlobal * (cfg.recuperacao.fatorEnergia || 0.45))) : cfg.recuperacao.reelsRegularesMeta);
      politicaRecuperacao = cenario.politicaRecuperacao
        ?? input.base.politicaRecuperacao
        ?? cfg.recuperacao.politicaRecuperacao
        ?? POLITICA_RECUPERACAO_PADRAO;
    } else if (cenario.tipo === 'minima') {
      cenarioCfgRef = cfg.minimo;
      disponibilidade = cenario.disponibilidade ?? 'normal';
      limiteSemanal = cenario.limiteSemanal ?? input.metas?.minima ?? cfg.minimo.reelsRegularesMeta;
      politicaRecuperacao = null;
    } else if (cenario.tipo === 'desejada') {
      cenarioCfgRef = cfg.desejado;
      disponibilidade = cenario.disponibilidade ?? 'normal';
      limiteSemanal = cenario.limiteSemanal ?? input.metas?.desejada ?? cfg.desejado.reelsRegularesMeta;
      politicaRecuperacao = null;
    } else if (cenario.tipo === 'ampliada') {
      cenarioCfgRef = cfg.ampliado;
      disponibilidade = cenario.disponibilidade ?? 'ampliada';
      limiteSemanal = cenario.limiteSemanal ?? input.metas?.ampliada ?? cfg.ampliado.reelsRegularesMeta;
      politicaRecuperacao = null;
    } else if (cenario.tipo === 'disponibilidade-reduzida') {
      cenarioCfgRef = cfg.minimo;
      disponibilidade = 'reduzida';
      politicaRecuperacao = null;
    }

    const resultado = sugerirGradeMultiSemana({
      ...input.base,
      disponibilidade,
      politicaRecuperacao,
      limiteSemanalOverride: limiteSemanal,
      focos,
      settings: {
        ...(input.base.settings ?? {}),
        limiteSemanal,
      },
    });

    return {
      id: cenario.id,
      nome: cenario.nome,
      tipo: cenario.tipo,
      parametrosEfetivos: {
        limiteSemanal,
        disponibilidade,
        politicaRecuperacao,
        metasPlataformaCenario: {
          reelsRegularesMin: cenarioCfgRef.reelsRegularesMin,
          reelsRegularesMeta: cenarioCfgRef.reelsRegularesMeta,
          reelsRegularesMax: cenarioCfgRef.reelsRegularesMax,
          tiktokExclusivosMin: cenarioCfgRef.tiktokExclusivosMin,
          tiktokExclusivosMeta: cenarioCfgRef.tiktokExclusivosMeta,
          tiktokExclusivosMax: cenarioCfgRef.tiktokExclusivosMax,
        },
      },
      resultado,
    };
  });
}
