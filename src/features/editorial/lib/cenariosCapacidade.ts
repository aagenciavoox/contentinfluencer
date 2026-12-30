import type { ModoDisponibilidadeSemana } from '../../planejamento/lib/capacidadeProducao.ts';

/**
 * Cenários reutilizáveis de capacidade editorial:
 * Recuperação (3–5), Mínimo (6), Desejado (9) e Ampliado (12).
 *
 * - Ativáveis temporariamente por semana ou período sem alterar a configuração permanente.
 * - Retornam automaticamente ao cenário habitual fora do período.
 * - Uma semana de recuperação nunca gera dívida automática para as semanas seguintes.
 */

export type CenarioCapacidadeId = 'recuperacao' | 'minimo' | 'desejado' | 'ampliado';

export interface PoliticaRecuperacao {
  /** Mantém apenas compromissos marcados como obrigatórios (ex.: Terça de Três). */
  preservarObrigatorios: boolean;
  /** Mantém somente conteúdos já confirmados, sem sugerir novas pautas. */
  preservarSomenteConfirmados: boolean;
  /** Sugere apenas conteúdos já prontos no estoque livre (sem exigir gravação). */
  apenasEstoquePronto: boolean;
  /** Suspende alertas/cobranças editoriais de meta abaixo durante o período. */
  suspenderCobrancas: boolean;
}

export interface CenarioCapacidadeConfig {
  id: CenarioCapacidadeId;
  nome: string;
  descricao: string;
  disponibilidade: ModoDisponibilidadeSemana;
  reelsRegularesMin: number;
  reelsRegularesMeta: number;
  reelsRegularesMax: number;
  adicionaisAtivos: 'suspenso' | 'opcional' | 'ativo';
  tiktokExclusivosMin: number;
  tiktokExclusivosMeta: number;
  tiktokExclusivosMax: number;
  fatorEnergia: number;
  politicaRecuperacao?: PoliticaRecuperacao;
}

export const POLITICA_RECUPERACAO_PADRAO: PoliticaRecuperacao = {
  preservarObrigatorios: true,
  preservarSomenteConfirmados: false,
  apenasEstoquePronto: true,
  suspenderCobrancas: true,
};

export const CENARIOS_CAPACIDADE_PADRAO: Record<CenarioCapacidadeId, CenarioCapacidadeConfig> = {
  recuperacao: {
    id: 'recuperacao',
    nome: 'Recuperação',
    descricao: 'Para doença, viagem, imprevistos ou indisponibilidade temporária. Não gera dívida nas semanas seguintes.',
    disponibilidade: 'recuperacao',
    reelsRegularesMin: 3,
    reelsRegularesMeta: 4,
    reelsRegularesMax: 5,
    adicionaisAtivos: 'suspenso',
    tiktokExclusivosMin: 0,
    tiktokExclusivosMeta: 2,
    tiktokExclusivosMax: 3,
    fatorEnergia: 0.45,
    politicaRecuperacao: POLITICA_RECUPERACAO_PADRAO,
  },
  minimo: {
    id: 'minimo',
    nome: 'Mínimo',
    descricao: 'Mantém constância essencial com carga reduzida.',
    disponibilidade: 'reduzida',
    reelsRegularesMin: 6,
    reelsRegularesMeta: 6,
    reelsRegularesMax: 7,
    adicionaisAtivos: 'opcional',
    tiktokExclusivosMin: 6,
    tiktokExclusivosMeta: 6,
    tiktokExclusivosMax: 7,
    fatorEnergia: 0.7,
  },
  desejado: {
    id: 'desejado',
    nome: 'Desejado',
    descricao: 'Operação habitual do ciclo editorial.',
    disponibilidade: 'normal',
    reelsRegularesMin: 8,
    reelsRegularesMeta: 9,
    reelsRegularesMax: 10,
    adicionaisAtivos: 'ativo',
    tiktokExclusivosMin: 6,
    tiktokExclusivosMeta: 7,
    tiktokExclusivosMax: 14,
    fatorEnergia: 1.0,
  },
  ampliado: {
    id: 'ampliado',
    nome: 'Ampliado',
    descricao: 'Para campanhas, lançamentos ou semanas de maior disponibilidade.',
    disponibilidade: 'ampliada',
    reelsRegularesMin: 10,
    reelsRegularesMeta: 12,
    reelsRegularesMax: 14,
    adicionaisAtivos: 'ativo',
    tiktokExclusivosMin: 7,
    tiktokExclusivosMeta: 10,
    tiktokExclusivosMax: 14,
    fatorEnergia: 1.3,
  },
};

export function lerCenariosCapacidade(
  raw: unknown,
): Record<CenarioCapacidadeId, CenarioCapacidadeConfig> {
  const base: Record<CenarioCapacidadeId, CenarioCapacidadeConfig> = {
    recuperacao: { ...CENARIOS_CAPACIDADE_PADRAO.recuperacao },
    minimo: { ...CENARIOS_CAPACIDADE_PADRAO.minimo },
    desejado: { ...CENARIOS_CAPACIDADE_PADRAO.desejado },
    ampliado: { ...CENARIOS_CAPACIDADE_PADRAO.ampliado },
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const obj = raw as Record<string, unknown>;
  for (const id of ['recuperacao', 'minimo', 'desejado', 'ampliado'] as const) {
    const item = obj[id];
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      base[id] = {
        ...base[id],
        ...(item as Partial<CenarioCapacidadeConfig>),
        id,
      };
    }
  }
  return base;
}

export function resolverCenarioPorDisponibilidade(
  disponibilidade: ModoDisponibilidadeSemana,
  cenariosRaw?: unknown,
): CenarioCapacidadeConfig {
  const cenarios = lerCenariosCapacidade(cenariosRaw);
  if (disponibilidade === 'recuperacao') return cenarios.recuperacao;
  if (disponibilidade === 'reduzida') return cenarios.minimo;
  if (disponibilidade === 'ampliada') return cenarios.ampliado;
  return cenarios.desejado;
}
