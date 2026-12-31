import { format } from 'date-fns';
import type { BibliotecaItem, BibliotecaUnidadeProgresso } from '../../../lib/databaseTypes';

type BibliotecaTipo = BibliotecaItem['tipo'];
type StatusLeitura = BibliotecaItem['status'];

/** Status que cada tipo de obra aceita, na ordem do seletor. */
export const STATUS_BY_TYPE: Record<BibliotecaTipo, StatusLeitura[]> = {
  livro: ['Quero ler', 'Lendo', 'Lido', 'Abandonado'],
  manga: ['Quero ler', 'Lendo', 'Lido', 'Abandonado'],
  quadrinho: ['Quero ler', 'Lendo', 'Lido', 'Abandonado'],
  filme: ['Quero ver', 'Assistido', 'Abandonado'],
  'série': ['Quero ver', 'Assistindo', 'Assistido', 'Abandonado'],
  anime: ['Quero ver', 'Assistindo', 'Assistido', 'Abandonado'],
  outro: ['Quero consumir', 'Consumindo', 'Concluído', 'Abandonado'],
};

/**
 * Fase da obra, igual para todos os tipos: os botões da Biblioteca filtram por fase,
 * então "Lendo" também acha o que ficou gravado como "Consumindo" num livro.
 */
export type StatusFase = 'andamento' | 'quero' | 'concluido' | 'abandonado';

export const STATUS_FASES: readonly StatusFase[] = ['andamento', 'quero', 'concluido', 'abandonado'];

const STATUS_POR_FASE: Record<StatusFase, readonly StatusLeitura[]> = {
  andamento: ['Lendo', 'Assistindo', 'Consumindo', 'Pausado'],
  quero: ['Quero ler', 'Quero ver', 'Quero consumir'],
  concluido: ['Lido', 'Assistido', 'Concluído'],
  abandonado: ['Abandonado'],
};

export function statusesDaFase(fase: StatusFase): readonly StatusLeitura[] {
  return STATUS_POR_FASE[fase];
}

export function faseDoStatus(status: StatusLeitura): StatusFase | null {
  return STATUS_FASES.find(fase => STATUS_POR_FASE[fase].includes(status)) ?? null;
}

/** Rótulo da fase no tipo filtrado: visão mista usa termos neutros; livros leem, filmes e séries se assistem. */
export function rotuloDaFase(fase: StatusFase, tipo: BibliotecaTipo | 'Todos'): string {
  if (tipo === 'Todos') {
    return {
      andamento: 'Em andamento',
      quero: 'Próximas',
      concluido: 'Concluídas',
      abandonado: 'Abandonadas',
    }[fase];
  }
  if (tipo === 'série') {
    return {
      andamento: 'Assistindo',
      quero: 'Quero ver',
      concluido: 'Assistidas',
      abandonado: 'Abandonadas',
    }[fase];
  }
  if (tipo === 'filme' || tipo === 'anime') {
    return {
      andamento: 'Assistindo',
      quero: 'Quero ver',
      concluido: 'Assistidos',
      abandonado: 'Abandonados',
    }[fase];
  }
  if (tipo === 'outro') {
    return {
      andamento: 'Em andamento',
      quero: 'Próximos',
      concluido: 'Concluídos',
      abandonado: 'Abandonados',
    }[fase];
  }
  return {
    andamento: 'Lendo',
    quero: 'Quero ler',
    concluido: 'Lidos',
    abandonado: 'Abandonados',
  }[fase];
}

export function rotuloTodasFases(tipo: BibliotecaTipo | 'Todos'): string {
  return tipo === 'Todos' || tipo === 'série' ? 'Todas' : 'Todos';
}

export function rotuloContinuar(tipo: BibliotecaTipo): string {
  if (tipo === 'filme' || tipo === 'série' || tipo === 'anime') return 'Continue assistindo';
  if (tipo === 'outro') return 'Em andamento';
  return 'Continue lendo';
}

export function formatarProgressoUnidade(
  atual: number,
  total: number | null,
  unidade: BibliotecaUnidadeProgresso,
): string {
  if (unidade === 'percentual') return `${atual}%`;
  if (unidade === 'segundos') {
    const fmt = (sec: number) => {
      const mins = Math.round(sec / 60);
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      if (h > 0 && m > 0) return `${h}h ${m}min`;
      if (h > 0) return `${h}h`;
      return `${m}min`;
    };
    return total != null && total > 0 ? `${fmt(atual)} / ${fmt(total)}` : fmt(atual);
  }
  if (total != null && total > 0) {
    if (unidade === 'capitulos') return `${atual} / ${total} caps.`;
    if (unidade === 'episodios') return `${atual} / ${total} eps.`;
    if (unidade === 'minutos') return `${atual} / ${total} min`;
    return `${atual} / ${total} págs.`;
  }
  if (unidade === 'capitulos') return `Cap. ${atual}`;
  if (unidade === 'episodios') return `Ep. ${atual}`;
  if (unidade === 'minutos') return `${atual} min`;
  return `Pág. ${atual}`;
}

// Valor da fase no endereço da página. "andamento" e "concluidos" já vêm dos links da Análise.
const FASE_NA_URL: Record<StatusFase, string> = {
  andamento: 'andamento',
  quero: 'quero',
  concluido: 'concluidos',
  abandonado: 'abandonados',
};

export function faseParaUrl(fase: StatusFase): string {
  return FASE_NA_URL[fase];
}

export function faseDaUrl(value: string | null): StatusFase | null {
  if (!value) return null;
  return STATUS_FASES.find(fase => FASE_NA_URL[fase] === value) ?? null;
}

/**
 * Datas que mudam junto com o status: começar preenche o início, terminar preenche o fim.
 * Só completa o que está vazio; datas já escritas ficam.
 */
export function datasAoMudarStatus(
  status: StatusLeitura,
  atuais: { dataInicio: string | null; dataFim: string | null },
  hoje: Date = new Date(),
): { dataInicio: string | null; dataFim: string | null } {
  const dia = format(hoje, 'yyyy-MM-dd');
  const fase = faseDoStatus(status);
  return {
    dataInicio: atuais.dataInicio || (fase === 'andamento' ? dia : null),
    dataFim: atuais.dataFim || (fase === 'concluido' ? dia : null),
  };
}

export const COMPLETED_STATUS_BY_TYPE: Record<BibliotecaTipo, StatusLeitura> = {
  livro: 'Lido',
  manga: 'Lido',
  quadrinho: 'Lido',
  filme: 'Assistido',
  'série': 'Assistido',
  anime: 'Assistido',
  outro: 'Concluído',
};

export function isCompletedStatus(status: StatusLeitura) {
  return status === 'Lido' || status === 'Assistido' || status === 'Concluído';
}

// Ponto do selo de status, igual no card e no cabeçalho do item:
// rosa em andamento, verde concluído, cinza no resto (quero ler, pausado, abandonado).
const STATUS_DOT_COLOR: Partial<Record<StatusLeitura, string>> = {
  Lendo: 'var(--brand-accent)',
  Assistindo: 'var(--brand-accent)',
  Consumindo: 'var(--brand-accent)',
  Lido: 'var(--accent-green)',
  Assistido: 'var(--accent-green)',
  'Concluído': 'var(--accent-green)',
};

export function statusDotColor(status: string) {
  return STATUS_DOT_COLOR[status as StatusLeitura] ?? 'var(--text-tertiary)';
}
