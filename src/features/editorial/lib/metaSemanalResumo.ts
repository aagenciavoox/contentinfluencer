import type { RedeSocial } from '../../../lib/databaseTypes.ts';
import { FUNCAO_CURTA, FUNCOES } from './funcoes.ts';
import {
  avisoDaSomaDeFormatos,
  limiteEfetivoDaConta,
  metaDaContaHoje,
  proximaMudancaDaConta,
  type MetaDaContaVigencia,
} from './metasPorConta.ts';
import { somaDaProporcao, type ProporcaoFuncoes } from './proporcaoObjetivos.ts';
import { FORMATOS_DA_REDE, rotuloDoFormato } from './publicacoes.ts';
import { domingosParaVigencia } from './vigencias.ts';

const DIA_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

/** "Seg., 09/11" a partir de yyyy-MM-dd, sem depender de toLocaleDateString. */
function dataCurtaIso(dia: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia.trim());
  if (!match) return dia;
  const [, ano, mes, diaMes] = match;
  const data = new Date(Number(ano), Number(mes) - 1, Number(diaMes));
  return `${DIA_CURTO[data.getDay()]}., ${diaMes}/${mes}`;
}

function proporcaoEmResumo(proporcao: ProporcaoFuncoes | null | undefined): string {
  if (!proporcao) return '';
  return FUNCOES
    .filter(funcao => (proporcao[funcao] ?? 0) > 0)
    .map(funcao => `${FUNCAO_CURTA[funcao]} ${proporcao[funcao]}%`)
    .join(' · ');
}

function nomeNoResumoInline(formato: string, rede: RedeSocial | null, quantidade: number): string {
  if (formato === 'reels' && rede === 'tiktok') return quantidade === 1 ? 'vídeo' : 'vídeos';
  if (formato === 'reels') return 'Reels';
  if (formato === 'short') return quantidade === 1 ? 'Short' : 'Shorts';
  if (formato === 'video-longo') return quantidade === 1 ? 'vídeo longo' : 'vídeos longos';
  if (formato === 'carrossel') return quantidade === 1 ? 'carrossel' : 'carrosséis';
  if (formato === 'post-estatico') return quantidade === 1 ? 'post estático' : 'posts estáticos';
  return rotuloDoFormato(formato, rede);
}

function nomeNaLinhaFormato(formato: string, rede: RedeSocial | null, quantidade: number): string {
  if (formato === 'reels' && rede === 'tiktok') return quantidade === 1 ? 'Vídeo' : 'Vídeos';
  if (formato === 'reels') return 'Reels';
  if (formato === 'short') return quantidade === 1 ? 'Short' : 'Shorts';
  if (formato === 'video-longo') return quantidade === 1 ? 'Vídeo longo' : 'Vídeos longos';
  if (formato === 'carrossel') return quantidade === 1 ? 'Carrossel' : 'Carrosséis';
  if (formato === 'post-estatico') return quantidade === 1 ? 'Post estático' : 'Posts estáticos';
  return rotuloDoFormato(formato, rede);
}

export type LinhaFormatoMeta = {
  /** Chave do formato (ex.: 'reels', 'carrossel', 'sem-formato', 'outro:...'). */
  chave: string;
  /** Rótulo em caixa de frase para linhas estruturadas (ex.: 'Reels', 'Carrossel', 'Sem formato'). */
  rotulo: string;
  /** Rótulo em frase corrida para `textoPorFormato` (ex.: 'Reels', 'carrossel', 'sem formato'). */
  rotuloInline: string;
  quantidade: number;
  semFormato: boolean;
};

/**
 * Linhas estruturadas de formatos da meta semanal na ordem oficial da rede.
 * Exclui Stories e acrescenta a parcela "Sem formato" quando há sobra no limite explícito.
 */
export function linhasDeFormatoDaMeta(
  linha: MetaDaContaVigencia | null,
  rede: RedeSocial | null,
): LinhaFormatoMeta[] {
  if (!linha) return [];
  const ordem = (rede ? FORMATOS_DA_REDE[rede] : undefined) ?? [];
  const indice = (formato: string) => {
    const posicao = ordem.findIndex(item => item === formato);
    return posicao < 0 ? ordem.length : posicao;
  };
  const parcelas = Object.entries(linha.parcelasFormato ?? {})
    .filter(([formato, valor]) => formato.trim() !== '' && formato !== 'stories' && typeof valor === 'number' && valor > 0)
    .sort(([esquerda], [direita]) => indice(esquerda) - indice(direita));

  const linhas: LinhaFormatoMeta[] = parcelas.map(([formato, quantidade]) => ({
    chave: formato,
    rotulo: nomeNaLinhaFormato(formato, rede, quantidade),
    rotuloInline: nomeNoResumoInline(formato, rede, quantidade),
    quantidade,
    semFormato: false,
  }));

  const soma = parcelas.reduce((total, [, valor]) => total + valor, 0);
  const sobra = linha.limiteSemanal != null && soma <= linha.limiteSemanal ? linha.limiteSemanal - soma : 0;
  if (sobra > 0) {
    linhas.push({
      chave: 'sem-formato',
      rotulo: 'Sem formato',
      rotuloInline: 'sem formato',
      quantidade: sobra,
      semFormato: true,
    });
  }
  return linhas;
}

/** "10 Reels · 1 carrossel · 3 sem formato". Sem total, mostra só os formatos. */
export function formatarTextoPorFormato(
  linha: MetaDaContaVigencia | null,
  rede: RedeSocial | null,
): string {
  const linhas = linhasDeFormatoDaMeta(linha, rede);
  if (linhas.length === 0 && linha?.limiteSemanal == null) return '';
  return linhas.map(item => `${item.quantidade} ${item.rotuloInline}`).join(' · ');
}

export type LimiteMetaSemanal = {
  rotulo: 'Mín.' | 'Máx.';
  valor: number;
};

export type AvisoMetaSemanal = {
  tipo: 'soma-formatos' | 'proporcao-invalida' | 'vigencia-futura';
  texto: string;
};

export type ProximaMudancaResumo = {
  vigenteDesde: string;
  dataCurta: string;
  resumo: string;
};

export type ResumoMetaSemanal = {
  atual: MetaDaContaVigencia | null;
  total: number | null;
  unidadeTotal: 'post' | 'posts' | null;
  totalCalculadoPelosFormatos: boolean;
  limites: LimiteMetaSemanal[];
  formatos: LinhaFormatoMeta[];
  vigenciaAtual: string | null;
  proximaMudanca: ProximaMudancaResumo | null;
  ajudaItens: string[];
  avisosVisiveis: AvisoMetaSemanal[];
};

function formatarTotalCurto(valor: number | null): string {
  if (valor == null) return 'Sem meta';
  return `${valor} ${valor === 1 ? 'post' : 'posts'}`;
}

/**
 * Monta o resumo da Meta semanal de uma conta preservando `metaDaContaHoje`,
 * `limiteEfetivoDaConta`, parcelas por formato, vigências futuras e avisos acionáveis.
 */
export function resumoMetaSemanal(input: {
  linhas: readonly MetaDaContaVigencia[];
  platformId: string;
  rede: RedeSocial | null;
  hoje: string;
}): ResumoMetaSemanal {
  const { estaSemana } = domingosParaVigencia(input.hoje);
  const atual = metaDaContaHoje(input.linhas, input.platformId, input.hoje);
  const proxima = proximaMudancaDaConta(input.linhas, input.platformId, input.hoje);

  const total = limiteEfetivoDaConta(atual);
  const unidadeTotal: 'post' | 'posts' | null = total == null ? null : total === 1 ? 'post' : 'posts';
  const totalCalculadoPelosFormatos = atual != null && atual.limiteSemanal == null && total != null;

  const limites: LimiteMetaSemanal[] = [];
  if (atual?.minimoSemanal != null) {
    limites.push({ rotulo: 'Mín.', valor: atual.minimoSemanal });
  }
  if (atual?.maximoSemanal != null) {
    limites.push({ rotulo: 'Máx.', valor: atual.maximoSemanal });
  }

  const formatos = linhasDeFormatoDaMeta(atual, input.rede);

  const vigenciaAtual = atual?.vigenteDesde
    ? (atual.vigenteDesde === estaSemana
      ? 'Vigente desde esta semana'
      : `Vigente desde ${dataCurtaIso(atual.vigenteDesde)}`)
    : null;

  const proximaMudanca: ProximaMudancaResumo | null = proxima
    ? {
      vigenteDesde: proxima.vigenteDesde,
      dataCurta: dataCurtaIso(proxima.vigenteDesde),
      resumo: formatarTotalCurto(limiteEfetivoDaConta(proxima)),
    }
    : null;

  const ajudaItens: string[] = [];
  if (input.rede === 'instagram') {
    ajudaItens.push('Stories ficam fora da meta semanal.');
  }
  if (totalCalculadoPelosFormatos) {
    ajudaItens.push('Sem limite explícito, o total semanal soma os formatos configurados.');
  }
  if (atual?.proporcaoFuncoes) {
    const resumoProporcao = proporcaoEmResumo(atual.proporcaoFuncoes);
    ajudaItens.push(
      resumoProporcao
        ? `Objetivos próprios desta conta: ${resumoProporcao}.`
        : 'Objetivos próprios configurados sem percentuais preenchidos.',
    );
  } else {
    ajudaItens.push('Os objetivos seguem os percentuais definidos em Geral.');
  }
  if (vigenciaAtual) {
    ajudaItens.push(`${vigenciaAtual}.`);
  } else {
    ajudaItens.push('Nenhuma meta vigente configurada para esta conta.');
  }
  if (proximaMudanca) {
    ajudaItens.push(`Próxima mudança em ${proximaMudanca.dataCurta}: ${proximaMudanca.resumo}.`);
  }

  const avisosVisiveis: AvisoMetaSemanal[] = [];
  if (atual) {
    const avisoSoma = avisoDaSomaDeFormatos(atual);
    if (avisoSoma) {
      avisosVisiveis.push({ tipo: 'soma-formatos', texto: avisoSoma });
    }
    if (atual.proporcaoFuncoes) {
      const somaProporcao = somaDaProporcao(atual.proporcaoFuncoes);
      if (somaProporcao !== 100) {
        avisosVisiveis.push({
          tipo: 'proporcao-invalida',
          texto: `A distribuição própria soma ${somaProporcao}% (esperado: 100%).`,
        });
      }
    }
  }
  if (proximaMudanca) {
    avisosVisiveis.push({
      tipo: 'vigencia-futura',
      texto: `Nova meta a partir de ${proximaMudanca.dataCurta}: ${proximaMudanca.resumo}.`,
    });
  }

  return {
    atual,
    total,
    unidadeTotal,
    totalCalculadoPelosFormatos,
    limites,
    formatos,
    vigenciaAtual,
    proximaMudanca,
    ajudaItens,
    avisosVisiveis,
  };
}
