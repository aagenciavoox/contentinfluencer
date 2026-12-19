import type { FuncaoEditorial, FuncaoPadraoSerie } from '../../../lib/databaseTypes.ts';
import { FUNCOES } from './funcaoEditorial.ts';

export type ConfigNota = {
  chave: string;
  mensagem: string;
};

export type SerieConfig = {
  id: string;
  name: string;
  ativa?: boolean;
  funcaoPadrao?: FuncaoPadraoSerie | null;
  frequenciaRecomendada?: string | null;
  /** Quando existir, a série ocupa espaço neste pilar. */
  pilarPrincipalId?: string | null;
  pilarIds?: string[];
};

export type PilarConfig = {
  id: string;
  nome: string;
  ativo?: boolean;
};

export type EditorialConfigInput = {
  pilares: readonly PilarConfig[];
  series: readonly SerieConfig[];
  settings: {
    redeReferenciaId: string | null;
    proporcaoFuncoes?: Partial<Record<FuncaoEditorial, number>> | null;
    /** @deprecated Legado: usado só como fallback quando `proporcaoFuncoes` não é enviado. */
    distribuicaoFuncoes?: Partial<Record<FuncaoEditorial, number>> | null;
  };
  plataformas?: ReadonlyArray<{ id: string; ativo?: boolean }>;
};

function somaDasFuncoes(mapa: Partial<Record<FuncaoEditorial, number>>): number {
  return FUNCOES.reduce((total, funcao) => total + (Number(mapa[funcao]) || 0), 0);
}

/**
 * Incompatibilidades da configuração, sem olhar a semana.
 * Valida `proporcaoFuncoes` (todas as 6 funções, incluindo Reter) e rede de referência.
 */
export function checkEditorialConfig(input: EditorialConfigInput): ConfigNota[] {
  const notas: ConfigNota[] = [];
  const proporcao = input.settings.proporcaoFuncoes ?? input.settings.distribuicaoFuncoes ?? null;
  if (proporcao) {
    const soma = somaDasFuncoes(proporcao);
    if (soma !== 100) {
      notas.push({
        chave: 'distribuicao',
        mensagem: `A distribuição por função soma ${soma}%. Ela fecha em 100%.`,
      });
    }
  }

  const redeId = input.settings.redeReferenciaId?.trim() || null;
  if (!redeId) {
    notas.push({
      chave: 'rede-referencia',
      mensagem: 'A rede de referência ainda não está escolhida.',
    });
  } else if (input.plataformas) {
    const rede = input.plataformas.find(plataforma => plataforma.id === redeId);
    if (!rede || rede.ativo === false) {
      notas.push({
        chave: 'rede-referencia',
        mensagem: 'A rede de referência não está entre as redes ativas.',
      });
    }
  }

  return notas;
}
