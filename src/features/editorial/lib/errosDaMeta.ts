import { inteiroNaoNegativo } from '../../../lib/inteiro.ts';
import { chaveDoEscopo } from './acompanhamento.ts';
import { frequenciaParaGravar, MAX_VEZES_DA_META } from './metaDaOnda.ts';
import { erroDaRegraDeOuro } from './regraDeOuro.ts';

/** Um campo que impede salvar a meta da série ou da wave. `id` é o controle que recebe o foco. */
export type ErroDaMeta = { id: string; mensagem: string };

export const ID_META = {
  minimo: 'meta-geral-minimo',
  quantidade: 'meta-geral-quantidade',
  maximo: 'meta-geral-maximo',
  periodo: 'meta-geral-periodo',
  inicio: 'meta-geral-inicio',
} as const;

export function idDoEscopo(linhaId: string, campo: 'conta' | 'formato' | 'inicio' | 'termino' | 'meta-inicio' | 'meta-vezes'): string {
  return `escopo-${linhaId}-${campo}`;
}

export function idDaJanela(prefixo: string, campo: 'inicio' | 'termino'): string {
  return `${prefixo}-${campo}`;
}

type Janela = { inicio: string | null; termino: string | null };

type LinhaValidada = Janela & {
  id: string;
  escopo: 'conta' | 'formato';
  platformId: string | null;
  formato: string | null;
  metaVezes: string;
  metaUnidade: string;
  metaAPartirDe: string;
  rotulo: string;
};

function terminoAntes(janela: Janela): boolean {
  return Boolean(janela.inicio && janela.termino && janela.inicio > janela.termino);
}

/**
 * Valida a faixa flexível `{ minimo?, meta?, maximo? }`:
 * - Confere `minimo <= meta <= maximo` apenas entre os campos preenchidos.
 * - Quando `exigirAoMenosUm` é true, exige ao menos um dos 3 campos preenchido.
 */
export function errosDaFaixaFrequencia(input: {
  minimo?: string;
  meta?: string;
  maximo?: string;
  exigirAoMenosUm?: boolean;
}): ErroDaMeta[] {
  const erros: ErroDaMeta[] = [];
  const rawMin = input.minimo?.trim() ?? '';
  const rawMeta = input.meta?.trim() ?? '';
  const rawMax = input.maximo?.trim() ?? '';

  if (rawMin && inteiroNaoNegativo(rawMin) == null) {
    erros.push({ id: ID_META.minimo, mensagem: 'Use um número inteiro, sem ponto nem sinal.' });
  }
  if (rawMeta && inteiroNaoNegativo(rawMeta) == null) {
    erros.push({ id: ID_META.quantidade, mensagem: 'Use um número inteiro, sem ponto nem sinal.' });
  }
  if (rawMax && inteiroNaoNegativo(rawMax) == null) {
    erros.push({ id: ID_META.maximo, mensagem: 'Use um número inteiro, sem ponto nem sinal.' });
  }

  const min = rawMin ? inteiroNaoNegativo(rawMin) : null;
  const meta = rawMeta ? inteiroNaoNegativo(rawMeta) : null;
  const max = rawMax ? inteiroNaoNegativo(rawMax) : null;

  if (input.exigirAoMenosUm && !rawMin && !rawMeta && !rawMax) {
    erros.push({ id: ID_META.quantidade, mensagem: 'Defina ao menos um valor: mínimo, meta ou máximo.' });
    return erros;
  }

  if (min != null && min > MAX_VEZES_DA_META) {
    erros.push({ id: ID_META.minimo, mensagem: `O mínimo máximo permitido é ${MAX_VEZES_DA_META}.` });
  }
  if (meta != null && meta > MAX_VEZES_DA_META) {
    erros.push({ id: ID_META.quantidade, mensagem: `A quantidade máxima da meta é ${MAX_VEZES_DA_META}.` });
  }
  if (max != null && max > MAX_VEZES_DA_META) {
    erros.push({ id: ID_META.maximo, mensagem: `O teto máximo permitido é ${MAX_VEZES_DA_META}.` });
  }

  if (min != null && meta != null && min > meta) {
    erros.push({ id: ID_META.minimo, mensagem: 'O mínimo não pode ser maior que a meta.' });
  }
  if (meta != null && max != null && meta > max) {
    erros.push({ id: ID_META.maximo, mensagem: 'O máximo não pode ser menor que a meta.' });
  }
  if (min != null && max != null && min > max) {
    erros.push({ id: ID_META.maximo, mensagem: 'O máximo não pode ser menor que o mínimo.' });
  }

  return erros;
}

/**
 * Tudo o que falta para gravar a meta, de uma vez. A quantidade vazia não é erro:
 * ela tira a meta (exceto quando `exigirAoMenosUm` é true). A data de início é opcional:
 * sem ela, o ciclo de 14 dias começa na segunda da semana em que a meta foi ativada.
 */
export function errosDaMeta(input: {
  minimo?: string;
  vezes: string;
  maximo?: string;
  unidade: string;
  inicio: string;
  tipo: 'serie' | 'quadro' | 'temporada' | 'familia';
  /** Quando true, exige ao menos um de mínimo, meta (vezes) ou máximo preenchido. */
  exigirAoMenosUm?: boolean;
  /** Regra de Ouro: limite por série (episódios por semana) na série e na wave. Sem valor, o limite configurado. */
  unidadesDaRegra?: number;
  janelaOnda?: Janela | null;
  janelaGeral?: Janela | null;
  linhas?: readonly LinhaValidada[];
  comEscopos: boolean;
}): ErroDaMeta[] {
  const erros: ErroDaMeta[] = [];
  const usaFaixa = input.minimo !== undefined || input.maximo !== undefined || Boolean(input.exigirAoMenosUm) || input.tipo === 'familia';

  if (usaFaixa) {
    erros.push(...errosDaFaixaFrequencia({
      minimo: input.minimo,
      meta: input.vezes,
      maximo: input.maximo,
      exigirAoMenosUm: input.exigirAoMenosUm,
    }));
    const rawMin = input.minimo?.trim() ?? '';
    const rawMeta = input.vezes.trim();
    const rawMax = input.maximo?.trim() ?? '';
    const temAlgum = Boolean(rawMin || rawMeta || rawMax);
    if (temAlgum && input.tipo === 'quadro') {
      erros.push({ id: ID_META.quantidade, mensagem: 'Quadro é sob demanda e não tem meta. Deixe os campos vazios.' });
    } else if (temAlgum && !input.unidade.trim()) {
      erros.push({ id: ID_META.periodo, mensagem: 'Escolha o período da frequência.' });
    } else if (temAlgum && input.tipo !== 'familia') {
      const refRegra = inteiroNaoNegativo(rawMeta) ?? inteiroNaoNegativo(rawMin);
      if (refRegra != null && refRegra > 0) {
        const erroRegra = erroDaRegraDeOuro(refRegra, input.unidade, input.unidadesDaRegra);
        if (erroRegra) erros.push({ id: rawMeta ? ID_META.quantidade : ID_META.minimo, mensagem: erroRegra });
      }
    }
  } else {
    if (input.vezes.trim() && inteiroNaoNegativo(input.vezes) == null) {
      erros.push({ id: ID_META.quantidade, mensagem: 'Use um número inteiro, sem ponto nem sinal.' });
    }
    const vezesNumero = inteiroNaoNegativo(input.vezes);
    const frequencia = frequenciaParaGravar({
      vezes: vezesNumero,
      unidade: input.unidade,
      aPartirDe: input.inicio,
      tipo: input.tipo === 'familia' ? 'serie' : input.tipo,
      unidadesDaRegra: input.unidadesDaRegra,
    });
    if ('erro' in frequencia) {
      erros.push({
        id: frequencia.campo === 'quantidade'
          ? ID_META.quantidade
          : frequencia.campo === 'inicio'
            ? ID_META.inicio
            : ID_META.periodo,
        mensagem: frequencia.erro,
      });
    }
  }

  if (input.janelaOnda && terminoAntes(input.janelaOnda)) {
    erros.push({ id: idDaJanela('onda', 'termino'), mensagem: 'O término da wave vem antes do início.' });
  }

  if (!input.comEscopos) return erros;

  if (input.janelaGeral && terminoAntes(input.janelaGeral)) {
    erros.push({ id: idDaJanela('geral', 'termino'), mensagem: 'O término do acompanhamento geral vem antes do início.' });
  }

  const vistos = new Set<string>();
  for (const linha of input.linhas ?? []) {
    const chave = chaveDoEscopo(linha);
    if (vistos.has(chave)) {
      erros.push({
        id: idDoEscopo(linha.id, linha.escopo === 'formato' ? 'formato' : 'conta'),
        mensagem: `Há dois acompanhamentos em ${linha.rotulo}. Deixe só um.`,
      });
    } else {
      vistos.add(chave);
    }
    if (linha.escopo === 'conta' && !linha.platformId) {
      erros.push({ id: idDoEscopo(linha.id, 'conta'), mensagem: `Escolha a conta de ${linha.rotulo}.` });
    }
    if (terminoAntes(linha)) {
      erros.push({ id: idDoEscopo(linha.id, 'termino'), mensagem: `Em ${linha.rotulo}, o término vem antes do início.` });
    }
    const quantidade = inteiroNaoNegativo(linha.metaVezes);
    if (linha.metaVezes.trim() && quantidade == null) {
      erros.push({
        id: idDoEscopo(linha.id, 'meta-vezes'),
        mensagem: `Em ${linha.rotulo}, use um número inteiro, sem ponto nem sinal.`,
      });
    }
    if (linha.metaVezes.trim() === '0' || quantidade === 0) {
      erros.push({
        id: idDoEscopo(linha.id, 'meta-vezes'),
        mensagem: `Em ${linha.rotulo}, quantidade zero não apaga a meta. Deixe o campo vazio para usar a meta geral.`,
      });
    } else if (Number.isFinite(quantidade) && quantidade > MAX_VEZES_DA_META) {
      erros.push({
        id: idDoEscopo(linha.id, 'meta-vezes'),
        mensagem: `Em ${linha.rotulo}, a quantidade máxima da meta é ${MAX_VEZES_DA_META}.`,
      });
    } else {
      // Regra de Ouro também na meta da série numa conta ou num formato.
      const regraDeOuro = Number.isFinite(quantidade) ? erroDaRegraDeOuro(quantidade, linha.metaUnidade, input.unidadesDaRegra) : null;
      if (regraDeOuro) erros.push({ id: idDoEscopo(linha.id, 'meta-vezes'), mensagem: `Em ${linha.rotulo}: ${regraDeOuro}` });
    }
  }
  return erros;
}
