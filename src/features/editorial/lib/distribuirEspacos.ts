import type { FuncaoEditorial } from '../../../lib/databaseTypes.ts';
import { FUNCOES_DA_GRADE } from './funcoes.ts';

/**
 * Janela antiga da prévia. A contagem do período não usa este corte:
 * `countGrade` não alarga a semana quando os espaços ficam abaixo de 8.
 */
export const LIMITE_GRADE_PEQUENA = 8;
export const SEMANAS_GRADE_PEQUENA = 4;

export function rotuloEspacos(valor: number): string {
  const quantidade = Number.isFinite(valor) ? Math.max(0, Math.floor(valor)) : 0;
  return `${quantidade} ${quantidade === 1 ? 'espaço' : 'espaços'}`;
}

export function gradePequena(espacosPorSemana: number): boolean {
  return Number.isFinite(espacosPorSemana) && espacosPorSemana > 0 && espacosPorSemana < LIMITE_GRADE_PEQUENA;
}

/** 1 semana, ou 4 quando a grade tem menos de 8 espaços por semana. */
export function semanasDaContagem(espacosPorSemana: number): number {
  if (!Number.isFinite(espacosPorSemana) || espacosPorSemana <= 0) return 1;
  return gradePequena(espacosPorSemana) ? SEMANAS_GRADE_PEQUENA : 1;
}

/** Total da prévia e da contagem. Grade pequena multiplica por 4 semanas. */
export function totalDaContagem(espacosPorSemana: number): number {
  if (!Number.isFinite(espacosPorSemana) || espacosPorSemana <= 0) return 0;
  return Math.floor(espacosPorSemana) * semanasDaContagem(espacosPorSemana);
}

export function percentuaisFechamEm100(percentuais: readonly number[]): boolean {
  if (percentuais.length === 0) return false;
  let soma = 0;
  for (const valor of percentuais) {
    if (!Number.isInteger(valor) || valor < 0) return false;
    soma += valor;
  }
  return soma === 100;
}

/**
 * Reparte `total` inteiros pelos percentuais pelo método do maior resto.
 * A soma do resultado é o total (negativo vira 0). Lista vazia devolve [].
 *
 * Quando `desempateHistorico` é informado (um número por índice, ex.: total realizado
 * recentemente na janela de 28 dias), empates de resto favorecem quem tem MENOR valor
 * histórico — evitando beneficiar sistematicamente o primeiro item do array.
 */
export function distribuirEspacos(
  total: number,
  percentuais: readonly number[],
  desempateHistorico?: readonly number[],
): number[] {
  const quantidade = percentuais.length;
  if (quantidade === 0) return [];
  const seguro = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  if (seguro === 0) return Array.from({ length: quantidade }, () => 0);

  const pesos = percentuais.map(valor =>
    typeof valor === 'number' && Number.isFinite(valor) && valor > 0 ? Math.round(valor * 1000) : 0,
  );
  const somaPesos = pesos.reduce((soma, peso) => soma + peso, 0);
  if (somaPesos <= 0) {
    const resultado = Array.from({ length: quantidade }, () => 0);
    resultado[0] = seguro;
    return resultado;
  }

  const bases = pesos.map(peso => Math.floor((seguro * peso) / somaPesos));
  const restos = pesos.map(peso => (seguro * peso) % somaPesos);
  let faltam = seguro - bases.reduce((soma, valor) => soma + valor, 0);
  const historico = (index: number): number => {
    const valor = desempateHistorico?.[index];
    return typeof valor === 'number' && Number.isFinite(valor) ? valor : 0;
  };
  const ordem = restos
    .map((resto, index) => ({ index, resto, hist: historico(index) }))
    .sort((a, b) => b.resto - a.resto || a.hist - b.hist || a.index - b.index);

  const resultado = [...bases];
  let cursor = 0;
  while (faltam > 0) {
    resultado[ordem[cursor % ordem.length].index] += 1;
    faltam -= 1;
    cursor += 1;
  }
  return resultado;
}

/**
 * Reparte `total` espaços entre funções editoriais respeitando a proporção configurada,
 * usando `desempateHistorico` (ex.: realizados na janela móvel de 28 dias) para desempatar
 * restos iguais sem favorecer sistematicamente a primeira função na ordem do array.
 */
export function distribuirEspacosPorFuncao(
  total: number,
  proporcao: Partial<Record<FuncaoEditorial, number>> | null | undefined,
  desempateHistorico?: Partial<Record<FuncaoEditorial, number>>,
  funcoes: readonly FuncaoEditorial[] = FUNCOES_DA_GRADE,
): Partial<Record<FuncaoEditorial, number>> {
  if (!proporcao || funcoes.length === 0) return {};
  const percentuais = funcoes.map(funcao => {
    const valor = proporcao[funcao];
    return typeof valor === 'number' && Number.isFinite(valor) ? valor : 0;
  });
  const historicos = desempateHistorico
    ? funcoes.map(funcao => {
      const valor = desempateHistorico[funcao];
      return typeof valor === 'number' && Number.isFinite(valor) ? valor : 0;
    })
    : undefined;
  const partes = distribuirEspacos(total, percentuais, historicos);
  const resultado: Partial<Record<FuncaoEditorial, number>> = {};
  funcoes.forEach((funcao, index) => {
    if (proporcao[funcao] != null) resultado[funcao] = partes[index];
  });
  return resultado;
}

/** Ordem fixa das 5 funções da grade (sem Reter — Fase 4). */
export function percentuaisNaOrdem(
  distribuicao: Partial<Record<FuncaoEditorial, number>> | null | undefined,
): number[] {
  return FUNCOES_DA_GRADE.map(funcao => {
    const valor = distribuicao?.[funcao];
    return typeof valor === 'number' && Number.isFinite(valor) ? valor : 0;
  });
}
