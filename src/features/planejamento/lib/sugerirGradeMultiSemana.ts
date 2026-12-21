import { addDays, format, parseISO } from 'date-fns';
import {
  projetarVagasCompromissos,
  type CompromissoEditorial,
  type ItemNaGradeParaCompromisso,
  type RegrasDiasSemana,
  type VagaVirtualCompromisso,
} from '../../editorial/lib/compromissosFixos.ts';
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
  const semanasSimuladas: SemanaSimulada[] = [];

  for (let i = 0; i < totalSemanas; i += 1) {
    const inicio = addDaysIso(input.semanaInicio, i * 7);
    const fim = addDaysIso(inicio, 6);
    const semana = { inicio, fim };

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
      capacidadeSemanal: input.settings?.limiteSemanal ?? null,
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
      regrasDiasSemana: input.regrasDiasSemana,
      temasGrafo: input.temasGrafo,
      relacoesTemas: input.relacoesTemas,
      obrasBiblioteca: input.obrasBiblioteca,
      excecoesConcentracao: input.excecoesConcentracao,
      regrasContinuidadeTematica: input.regrasContinuidadeTematica,
      ultimaAparicaoPorAlvo: input.ultimaAparicaoPorAlvo,
      settings: input.settings,
      pausas: input.pausas,
      disponibilidade: input.disponibilidade,
      hoje: input.hoje ?? inicio,
    });

    for (const item of resultado.itensSugeridos) {
      if (item.contentId) conteudosJaAlocados.add(item.contentId);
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
    }

    const itensParaCompromisso: ItemNaGradeParaCompromisso[] = [
      ...resultado.itensPreservados.map(p => ({
        id: p.id,
        contentId: p.contentId,
        data: p.data,
        serieId: p.serieId,
        pilarId: p.pilarId,
        formatos: p.formatoVisual ? [p.formatoVisual] : [],
      })),
      ...resultado.itensSugeridos.map(s => ({
        id: s.contentId ?? `${s.data}:${s.titulo}`,
        contentId: s.contentId,
        data: s.data,
        serieId: s.serieId,
        pilarId: s.pilarId,
        formatos: s.formatoVisual ? [s.formatoVisual] : [],
      })),
    ];

    const vagasCompromissos = projetarVagasCompromissos({
      compromissos: compromissosFixos,
      itensNaGrade: itensParaCompromisso,
      inicio,
      fim,
    });

    semanasSimuladas.push({
      indice: i + 1,
      semana,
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
  focos?: readonly FocoEditorial[];
}

export interface ComparacaoCenario {
  id: string;
  nome: string;
  tipo: TipoCenarioSimulacao;
  resultado: ResultadoMultiSemana;
}

/**
 * Simula e compara múltiplos cenários sem alterar nenhuma configuração permanente ou dado do banco.
 */
export function simularCenarios(input: {
  base: MultiSemanaInput;
  cenarios: readonly CenarioDefinicao[];
  metas?: { minima?: number | null; desejada?: number | null; ampliada?: number | null };
}): ComparacaoCenario[] {
  return input.cenarios.map(cenario => {
    let limiteSemanal = cenario.limiteSemanal ?? input.base.settings?.limiteSemanal ?? null;
    let disponibilidade = cenario.disponibilidade ?? input.base.disponibilidade ?? 'normal';
    const focos = cenario.focos ?? input.base.focos ?? [];

    if (cenario.tipo === 'minima' && input.metas?.minima != null) {
      limiteSemanal = input.metas.minima;
    } else if (cenario.tipo === 'desejada' && input.metas?.desejada != null) {
      limiteSemanal = input.metas.desejada;
    } else if (cenario.tipo === 'ampliada' && input.metas?.ampliada != null) {
      limiteSemanal = input.metas.ampliada;
      disponibilidade = cenario.disponibilidade ?? 'ampliada';
    } else if (cenario.tipo === 'disponibilidade-reduzida') {
      disponibilidade = 'reduzida';
    }

    const resultado = sugerirGradeMultiSemana({
      ...input.base,
      disponibilidade,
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
      resultado,
    };
  });
}
