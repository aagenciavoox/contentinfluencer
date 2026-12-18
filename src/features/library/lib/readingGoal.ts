import type { BookProgress, BibliotecaItem, BibliotecaProgressoEvento, Projeto } from '../../../lib/databaseTypes';

export type ModoProgressoLeitura = 'paginas' | 'percentual';

export interface ProgressoLivroResolvido {
  /** 'paginas' quando há totalPaginas > 0; 'percentual' quando só há percentual; 'indefinido' quando só há paginasLidas ou nada. */
  modo: ModoProgressoLeitura | 'indefinido';
  atual: number;
  total: number | null;
  percentual: number | null;
  concluido: boolean;
  /** Unidade efetiva para cálculo de meta diária. */
  unidadeMeta: ModoProgressoLeitura;
}

export type EstadoMetaLeitura =
  | 'sem_meta'
  | 'agendado'
  | 'concluido'
  | 'no_prazo'
  | 'adiantado'
  | 'ritmo_ajustado'
  | 'vencido';

export interface MetaLeituraCalculada {
  estado: EstadoMetaLeitura;
  unidade: ModoProgressoLeitura;
  dataInicio: string;
  dataFim: string;
  diasTotais: number;
  diasParaIniciar: number;
  diasRestantes: number;
  diasAtraso: number;
  faltam: number;
  metaOriginalPorDia: number;
  novaMetaPorDia: number;
  deltaMetaPorDia: number;
  lidoHoje: number;
  faltaHoje: number;
  mediaRealPorDia: number | null;
  previsaoTermino: string | null;
  /** Negativo = termina antes do prazo; positivo = termina depois; 0 = no dia do prazo. */
  diasDiferencaPrevisao: number | null;
}

export interface MetaAtivaLivro {
  origem: 'projeto' | 'livro';
  projetoId?: string;
  projetoNome?: string;
  projetoLivroId?: string;
  dataInicio: string | null;
  dataFim: string;
  progressoInicial: number | null;
}

const MS_PER_DAY = 86_400_000;

function parseIsoDayUtc(iso: string): number {
  const clean = iso.slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

/** Data local de hoje em YYYY-MM-DD (sem deslocamento de fuso). */
export function hojeIso(ref: Date = new Date()): string {
  const y = ref.getFullYear();
  const m = String(ref.getMonth() + 1).padStart(2, '0');
  const d = String(ref.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Diferença em dias inteiros de calendário: `fim - inicio`. */
export function diferencaDiasIso(inicioIso: string, fimIso: string): number {
  return Math.round((parseIsoDayUtc(fimIso) - parseIsoDayUtc(inicioIso)) / MS_PER_DAY);
}

/** Soma `dias` a uma data YYYY-MM-DD em calendário puro. */
export function somarDiasIso(iso: string, dias: number): string {
  const utc = new Date(parseIsoDayUtc(iso) + Math.round(dias) * MS_PER_DAY);
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Calcula a data final para uma meta de "ler em X dias" contando hoje como dia 1.
 * Ex.: 1 dia = termina hoje; 10 dias = hoje + 9 dias.
 */
export function dataFimParaDias(dias: number, inicioIso: string = hojeIso()): string {
  const diasValidos = Math.max(1, Math.round(dias));
  return somarDiasIso(inicioIso, diasValidos - 1);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Normaliza o progresso de um livro tratando:
 * - status 'Lido' como 100% (e paginasLidas = totalPaginas quando houver total)
 * - valores fora dos limites (negativos ou acima do total)
 * - acompanhamento em '%' quando não há totalPaginas
 */
export function normalizarProgressoLivro(input: {
  status?: string | null;
  paginasLidas?: number | null;
  totalPaginas?: number | null;
  percentualLido?: number | null;
}): ProgressoLivroResolvido {
  const concluido = input.status === 'Lido';
  const totalPaginas =
    typeof input.totalPaginas === 'number' && Number.isFinite(input.totalPaginas) && input.totalPaginas > 0
      ? Math.round(input.totalPaginas)
      : null;

  const rawPaginas =
    typeof input.paginasLidas === 'number' && Number.isFinite(input.paginasLidas)
      ? Math.max(0, Math.round(input.paginasLidas))
      : null;

  const rawPercentual =
    typeof input.percentualLido === 'number' && Number.isFinite(input.percentualLido)
      ? clamp(Math.round(input.percentualLido), 0, 100)
      : null;

  if (totalPaginas !== null) {
    const atual = concluido
      ? totalPaginas
      : rawPaginas !== null
        ? clamp(rawPaginas, 0, totalPaginas)
        : rawPercentual !== null
          ? clamp(Math.round((rawPercentual / 100) * totalPaginas), 0, totalPaginas)
          : 0;
    const percentual = concluido
      ? 100
      : clamp(Math.round((atual / totalPaginas) * 100), 0, 100);
    return {
      modo: 'paginas',
      atual,
      total: totalPaginas,
      percentual,
      concluido: concluido || atual >= totalPaginas,
      unidadeMeta: 'paginas',
    };
  }

  if (concluido || rawPercentual !== null) {
    const pct = concluido ? 100 : (rawPercentual ?? 0);
    return {
      modo: 'percentual',
      atual: pct,
      total: 100,
      percentual: pct,
      concluido: concluido || pct >= 100,
      unidadeMeta: 'percentual',
    };
  }

  return {
    modo: 'indefinido',
    atual: rawPaginas ?? 0,
    total: null,
    percentual: null,
    concluido: false,
    unidadeMeta: 'percentual',
  };
}

/**
 * Converte uma entrada do usuário (em páginas ou %) para os campos persistidos no livro.
 */
export function aplicarAtualizacaoProgresso(input: {
  modoEntrada: ModoProgressoLeitura;
  valor: number;
  totalPaginas: number | null;
}): { paginasLidas: number | null; percentualLido: number | null } {
  const total =
    typeof input.totalPaginas === 'number' && Number.isFinite(input.totalPaginas) && input.totalPaginas > 0
      ? Math.round(input.totalPaginas)
      : null;

  if (input.modoEntrada === 'percentual') {
    const pct = clamp(Math.round(Number.isFinite(input.valor) ? input.valor : 0), 0, 100);
    if (total !== null) {
      return {
        paginasLidas: clamp(Math.round((pct / 100) * total), 0, total),
        percentualLido: pct,
      };
    }
    return { paginasLidas: null, percentualLido: pct };
  }

  const paginas = Math.max(0, Math.round(Number.isFinite(input.valor) ? input.valor : 0));
  if (total !== null) {
    const clamped = clamp(paginas, 0, total);
    return {
      paginasLidas: clamped,
      percentualLido: clamp(Math.round((clamped / total) * 100), 0, 100),
    };
  }
  return { paginasLidas: paginas, percentualLido: null };
}

/** Entrada manual no celular. Um campo vazio nunca deve zerar a leitura. */
export function validarProgressoLeitura(
  modoEntrada: ModoProgressoLeitura,
  valorInput: string,
  totalInput: string,
): { patch: BookProgress; erro: null } | { patch: null; erro: string } {
  const totalPaginas = totalInput.trim() ? Number(totalInput) : null;
  if (totalPaginas !== null && (!Number.isSafeInteger(totalPaginas) || totalPaginas < 1)) {
    return { patch: null, erro: 'Informe um total de páginas maior que zero.' };
  }
  const valor = Number(valorInput);
  if (!valorInput.trim() || !Number.isSafeInteger(valor) || valor < 0) {
    return { patch: null, erro: 'Informe um número inteiro a partir de zero.' };
  }
  if (modoEntrada === 'percentual' && valor > 100) {
    return { patch: null, erro: 'Informe uma porcentagem de 0 a 100.' };
  }
  if (modoEntrada === 'paginas' && totalPaginas !== null && valor > totalPaginas) {
    return { patch: null, erro: 'A página atual ultrapassa o total do livro.' };
  }
  return {
    patch: { totalPaginas, ...aplicarAtualizacaoProgresso({ modoEntrada, valor, totalPaginas }) },
    erro: null,
  };
}

/** Soma o avanço positivo registrado hoje para o livro na unidade ativa. */
export function calcularLidoHoje(
  eventos: BibliotecaProgressoEvento[] | undefined,
  unidade: ModoProgressoLeitura,
  hoje: string = hojeIso(),
): number {
  if (!eventos || eventos.length === 0) return 0;
  let total = 0;
  for (const ev of eventos) {
    if (!ev.occurredAt || ev.delta <= 0) continue;
    const evDate = hojeIso(new Date(ev.occurredAt));
    if (evDate !== hoje) continue;
    if (unidade === 'percentual' && ev.unidade === 'percentual') {
      total += ev.delta;
    } else if (unidade === 'paginas' && ev.unidade !== 'percentual') {
      total += ev.delta;
    }
  }
  return Math.max(0, Math.round(total));
}

export interface CalcularMetaLeituraInput {
  progresso: ProgressoLivroResolvido;
  dataInicioMeta?: string | null;
  dataFimMeta?: string | null;
  progressoInicial?: number | null;
  lidoHoje?: number;
  hoje?: string;
}

/**
 * Calcula a meta diária dinâmica: quanto falta, dias restantes, nova meta recalculada,
 * comparação com a meta original, progresso de hoje e previsão de término.
 */
export function calcularMetaLeitura(input: CalcularMetaLeituraInput): MetaLeituraCalculada | null {
  const { progresso, dataFimMeta } = input;
  if (!dataFimMeta) return null;

  const hoje = (input.hoje ?? hojeIso()).slice(0, 10);
  const dataFim = dataFimMeta.slice(0, 10);
  const dataInicioRaw = input.dataInicioMeta ? input.dataInicioMeta.slice(0, 10) : hoje;
  const dataInicio = dataInicioRaw > dataFim ? dataFim : dataInicioRaw;

  const unidade = progresso.unidadeMeta;
  const totalAlvo = progresso.total ?? 100;
  const atual = progresso.modo === 'indefinido' ? 0 : progresso.atual;
  const inicial = clamp(
    typeof input.progressoInicial === 'number' && Number.isFinite(input.progressoInicial)
      ? Math.round(input.progressoInicial)
      : 0,
    0,
    totalAlvo,
  );
  const lidoHoje = Math.max(0, Math.round(input.lidoHoje ?? 0));

  const diasTotais = Math.max(1, diferencaDiasIso(dataInicio, dataFim) + 1);
  const diffAteInicio = diferencaDiasIso(hoje, dataInicio);
  const diasParaIniciar = diffAteInicio > 0 ? diffAteInicio : 0;
  const diffAteFim = diferencaDiasIso(hoje, dataFim);
  const diasRestantes =
    diasParaIniciar > 0
      ? diasTotais
      : diffAteFim >= 0
        ? diffAteFim + 1
        : 0;
  const diasAtraso = diffAteFim < 0 ? Math.abs(diffAteFim) : 0;

  const faltam = Math.max(0, totalAlvo - atual);
  const volumeMeta = Math.max(0, totalAlvo - inicial);
  const metaOriginalPorDia = volumeMeta > 0 ? Math.ceil(volumeMeta / diasTotais) : 0;

  // Para a meta de hoje não "diminuir" artificialmente no meio do dia, calculamos
  // o restante de antes de ler hoje quando ainda estamos dentro do prazo.
  const faltamInicioDoDia = faltam + lidoHoje;
  const novaMetaPorDia =
    faltam === 0
      ? 0
      : diasParaIniciar > 0
        ? Math.max(1, Math.ceil(faltam / diasTotais))
        : diasRestantes > 0
          ? Math.max(1, Math.ceil(faltamInicioDoDia / diasRestantes))
          : faltam;

  const deltaMetaPorDia = novaMetaPorDia - metaOriginalPorDia;
  const faltaHoje = faltam === 0 || diasParaIniciar > 0 ? 0 : Math.max(0, novaMetaPorDia - lidoHoje);

  // Ritmo médio real desde o início da meta
  const diasDecorridos = diasParaIniciar > 0 ? 0 : Math.max(1, diferencaDiasIso(dataInicio, hoje) + 1);
  const lidoDesdeInicio = Math.max(0, atual - inicial);
  const mediaRealPorDia =
    diasDecorridos > 0 && lidoDesdeInicio > 0
      ? Math.round((lidoDesdeInicio / diasDecorridos) * 10) / 10
      : null;

  let previsaoTermino: string | null = null;
  let diasDiferencaPrevisao: number | null = null;
  if (faltam === 0) {
    previsaoTermino = hoje;
    diasDiferencaPrevisao = diferencaDiasIso(dataFim, hoje);
  } else if (mediaRealPorDia && mediaRealPorDia > 0) {
    const diasParaTerminar = Math.ceil(faltam / mediaRealPorDia);
    previsaoTermino = somarDiasIso(hoje, Math.max(0, diasParaTerminar - (lidoHoje > 0 ? 0 : 1)));
    diasDiferencaPrevisao = diferencaDiasIso(dataFim, previsaoTermino);
  }

  let estado: EstadoMetaLeitura;
  if (progresso.concluido || faltam === 0) {
    estado = 'concluido';
  } else if (diasAtraso > 0) {
    estado = 'vencido';
  } else if (diasParaIniciar > 0) {
    estado = 'agendado';
  } else if (deltaMetaPorDia < 0) {
    estado = 'adiantado';
  } else if (deltaMetaPorDia > 0) {
    estado = 'ritmo_ajustado';
  } else {
    estado = 'no_prazo';
  }

  return {
    estado,
    unidade,
    dataInicio,
    dataFim,
    diasTotais,
    diasParaIniciar,
    diasRestantes,
    diasAtraso,
    faltam,
    metaOriginalPorDia,
    novaMetaPorDia,
    deltaMetaPorDia,
    lidoHoje,
    faltaHoje,
    mediaRealPorDia,
    previsaoTermino,
    diasDiferencaPrevisao,
  };
}

function projetoAtivo(projeto: Projeto): boolean {
  if (projeto.deletedAt) return false;
  const status = (projeto.status || '').toLowerCase();
  return !status.includes('conclu') && !status.includes('arquiv') && !status.includes('cancel');
}

/**
 * Resolve qual meta deve aparecer em destaque na página do livro:
 * prioriza um projeto ativo com prazo definido para este livro (o prazo mais próximo),
 * com fallback para a meta pessoal do próprio livro.
 */
export function resolverMetaAtivaDoLivro(
  livro: Pick<BibliotecaItem, 'id' | 'metaDataInicio' | 'metaDataFim' | 'metaProgressoInicial' | 'dataInicio'>,
  projetos: Projeto[],
): MetaAtivaLivro | null {
  const metasDeProjetos: MetaAtivaLivro[] = [];

  for (const projeto of projetos) {
    if (!projetoAtivo(projeto)) continue;
    for (const pl of projeto.livros ?? []) {
      const dataFim = pl.dataFimMeta ?? pl.dataFim ?? null;
      if (pl.bibliotecaItemId !== livro.id || !dataFim) continue;
      metasDeProjetos.push({
        origem: 'projeto',
        projetoId: projeto.id,
        projetoNome: projeto.nome,
        projetoLivroId: pl.id,
        dataInicio: pl.dataInicioMeta ?? pl.dataInicio ?? projeto.dataInicio ?? livro.dataInicio ?? null,
        dataFim,
        progressoInicial: pl.progressoInicial ?? null,
      });
    }
  }

  if (metasDeProjetos.length > 0) {
    metasDeProjetos.sort((a, b) => a.dataFim.localeCompare(b.dataFim));
    return metasDeProjetos[0];
  }

  if (livro.metaDataFim) {
    return {
      origem: 'livro',
      dataInicio: livro.metaDataInicio ?? livro.dataInicio ?? null,
      dataFim: livro.metaDataFim,
      progressoInicial: livro.metaProgressoInicial ?? null,
    };
  }

  return null;
}

export function formatarUnidadeMeta(
  valor: number,
  unidade: ModoProgressoLeitura,
  compacto = true,
): string {
  const n = Math.round(valor);
  if (unidade === 'percentual') return `${n}%`;
  if (compacto) return n === 1 ? '1 pág' : `${n} págs`;
  return n === 1 ? '1 página' : `${n} páginas`;
}
