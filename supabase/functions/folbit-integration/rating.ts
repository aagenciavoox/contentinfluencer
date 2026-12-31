import type { LiteraryRatingV1, RatingCriteriaV1 } from './types.ts';

export const RATING_CRITERIA_KEYS = [
  'personagens',
  'escrita',
  'cenario',
  'divertimento',
  'envolvimento',
  'plot',
] as const;

export type RatingCriterionKey = (typeof RATING_CRITERIA_KEYS)[number];

export interface LiteraryRatingInput {
  criteria?: Partial<Record<RatingCriterionKey, number | null | undefined>> | null;
  legacyRating?: number | null;
  updatedAt?: string | null;
}

/**
 * Normaliza e constrói o bloco canônico de avaliação literária v1:
 * - Preserva os 6 critérios (0..5 em passos de 0,5) distinguindo 0 (nota válida) de null (não avaliado).
 * - Calcula `rating_mean` exata (até 4 casas) somente sobre critérios preenchidos, sem arredondar para inteiro.
 * - Preserva compatibilidade estrita de `rating_legacy` com a escala existente 1..5 de `biblioteca_items.avaliacao`:
 *   quando `rating_mean < 0.5` (ex.: critérios avaliados em 0), `rating_mean` é 0, `rating_method` é `'criteria'`
 *   e `rating_legacy` permanece `null` (nunca 0, nunca falsificado para 1).
 * - Em avaliação direta (`rating_method: 'direct'`), todos os 6 critérios permanecem `null`.
 */
export function buildLiteraryRatingV1(input: LiteraryRatingInput): LiteraryRatingV1 {
  const normalized: RatingCriteriaV1 = {
    personagens: null,
    escrita: null,
    cenario: null,
    divertimento: null,
    envolvimento: null,
    plot: null,
  };

  const filled: number[] = [];

  for (const key of RATING_CRITERIA_KEYS) {
    const raw = input.criteria?.[key];
    if (raw === undefined || raw === null) {
      normalized[key] = null;
      continue;
    }
    if (
      typeof raw !== 'number' ||
      !Number.isFinite(raw) ||
      raw < 0 ||
      raw > 5 ||
      Math.abs(raw * 2 - Math.round(raw * 2)) > 1e-9
    ) {
      throw new Error(`Critério "${key}" inválido: ${String(raw)}. Use valores de 0 a 5 em passos de 0,5.`);
    }
    normalized[key] = raw;
    filled.push(raw);
  }

  const validateLegacy = (val: number | null | undefined): number | null => {
    if (val === undefined || val === null) return null;
    if (!Number.isInteger(val) || val < 1 || val > 5) {
      throw new Error(`rating_legacy inválido: ${String(val)}. A escala legada aceita inteiros de 1 a 5 ou null.`);
    }
    return val;
  };

  const explicitLegacy = validateLegacy(input.legacyRating);

  if (filled.length > 0) {
    const mean = Number((filled.reduce((sum, v) => sum + v, 0) / filled.length).toFixed(4));
    const derivedLegacy = explicitLegacy !== null
      ? explicitLegacy
      : mean >= 0.5
        ? Math.min(5, Math.max(1, Math.round(mean)))
        : null;

    return {
      rating_schema_version: '1.0',
      rating_scale_max: 5,
      rating_method: 'criteria',
      rating_criteria: normalized,
      rating_mean: mean,
      rating_legacy: derivedLegacy,
      rating_updated_at: input.updatedAt ?? null,
    };
  }

  if (explicitLegacy !== null) {
    return {
      rating_schema_version: '1.0',
      rating_scale_max: 5,
      rating_method: 'direct',
      rating_criteria: normalized,
      rating_mean: null,
      rating_legacy: explicitLegacy,
      rating_updated_at: input.updatedAt ?? null,
    };
  }

  return {
    rating_schema_version: '1.0',
    rating_scale_max: 5,
    rating_method: 'none',
    rating_criteria: normalized,
    rating_mean: null,
    rating_legacy: null,
    rating_updated_at: null,
  };
}
