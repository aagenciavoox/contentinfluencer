import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import type { AgendaItem, BibliotecaItem } from '../../../lib/databaseTypes.ts';

type LivroComProgresso = Pick<BibliotecaItem,
  'id' | 'titulo' | 'tipo' | 'deletedAt' | 'totalPaginas' | 'paginasLidas' | 'unidadeProgresso' | 'progressoEventos'
>;

export interface MetaDeLeitura {
  eventoId: string;
  livroId: string;
  titulo: string;
  fim: string;
  encerrada: boolean;
  faltamNoPeriodo: number;
  metaHoje: number;
  faltamHoje: number;
}

function historicoDePaginas(livro: LivroComProgresso) {
  return (livro.progressoEventos ?? [])
    .filter(registro => registro.unidade === 'paginas')
    .map(registro => ({ ...registro, instante: parseISO(registro.occurredAt) }))
    .filter(registro => Number.isFinite(registro.instante.getTime()))
    .sort((a, b) => a.instante.getTime() - b.instante.getTime())
    .map(registro => ({ ...registro, dia: format(registro.instante, 'yyyy-MM-dd') }));
}

export function paginaAoIniciarPeriodo(livro: LivroComProgresso, inicio: string): number {
  const primeiroDurante = historicoDePaginas(livro).find(registro => registro.dia >= inicio);
  return Math.max(0, primeiroDurante
    ? primeiroDurante.valorAtual - primeiroDurante.delta
    : livro.paginasLidas ?? 0);
}

export function calcularMetaDeLeitura(evento: AgendaItem, livro: LivroComProgresso, hoje: string): MetaDeLeitura | null {
  const plano = evento.planoLeitura;
  if (evento.tipo !== 'Período de leitura' || !plano || evento.bibliotecaItemId !== livro.id
    || livro.tipo !== 'livro' || livro.deletedAt || (livro.unidadeProgresso && livro.unidadeProgresso !== 'paginas')
    || hoje < evento.date) return null;

  const fim = evento.dateEnd ?? evento.date;
  const historico = historicoDePaginas(livro);
  const atual = Math.max(0, livro.paginasLidas ?? 0);
  const antesDoPeriodo = historico.filter(registro => registro.dia < evento.date).at(-1)?.valorAtual;
  const inicioPlanejado = plano.paginaInicial ?? paginaAoIniciarPeriodo(livro, evento.date);
  const paginaInicial = Math.max(inicioPlanejado, antesDoPeriodo ?? 0);
  const totalDoLivro = livro.totalPaginas && livro.totalPaginas > 0 ? livro.totalPaginas : Infinity;
  const paginaAlvo = Math.min(paginaInicial + plano.totalPaginas, totalDoLivro);
  const encerrada = hoje > fim;
  const ultimoNoPrazo = encerrada ? historico.filter(registro => registro.dia <= fim).at(-1) : undefined;
  const primeiroAposPrazo = encerrada ? historico.find(registro => registro.dia > fim) : undefined;
  const paginaNoPrazo = ultimoNoPrazo?.valorAtual
    ?? (primeiroAposPrazo ? primeiroAposPrazo.valorAtual - primeiroAposPrazo.delta : atual);
  const faltamNoPeriodo = Math.max(0, paginaAlvo - Math.max(paginaInicial, paginaNoPrazo));

  let metaHoje = 0;
  let faltamHoje = 0;
  if (!encerrada) {
    // A meta do dia usa a posição anterior à primeira atualização de hoje.
    // O progresso salvo altera o saldo, sem diminuir a própria meta a cada leitura.
    const primeiroHoje = historico.find(registro => registro.dia === hoje);
    const paginaAntesDeHoje = primeiroHoje
      ? primeiroHoje.valorAtual - primeiroHoje.delta
      : hoje === evento.date ? paginaInicial : atual;
    const paginaAoComecarDia = Math.max(paginaInicial, Math.min(paginaAntesDeHoje, atual));
    const faltavam = Math.max(0, paginaAlvo - paginaAoComecarDia);
    const dias = differenceInCalendarDays(parseISO(fim), parseISO(hoje)) + 1;
    const metaNecessaria = Math.ceil(faltavam / dias);
    const metaInicial = hoje === evento.date ? plano.metaPaginasDia ?? 0 : 0;
    metaHoje = Math.min(faltavam, Math.max(metaNecessaria, metaInicial));
    faltamHoje = Math.max(0, paginaAoComecarDia + metaHoje - Math.max(atual, paginaAoComecarDia));
  }

  return { eventoId: evento.id, livroId: livro.id, titulo: livro.titulo, fim, encerrada, faltamNoPeriodo, metaHoje, faltamHoje };
}

export function metasAtivasDeLeitura(eventos: readonly AgendaItem[], livros: readonly LivroComProgresso[], hoje: string) {
  const porId = new Map(livros.map(livro => [livro.id, livro]));
  const metas = new Map<string, MetaDeLeitura>();
  for (const evento of eventos) {
    if (hoje < evento.date || hoje > (evento.dateEnd ?? evento.date) || !evento.bibliotecaItemId) continue;
    const livro = porId.get(evento.bibliotecaItemId);
    const meta = livro && calcularMetaDeLeitura(evento, livro, hoje);
    if (!meta) continue;
    const anterior = metas.get(meta.livroId);
    if (!anterior || (anterior.faltamNoPeriodo === 0 && meta.faltamNoPeriodo > 0)
      || (Boolean(anterior.faltamNoPeriodo) === Boolean(meta.faltamNoPeriodo) && meta.fim < anterior.fim)) {
      metas.set(meta.livroId, meta);
    }
  }
  return [...metas.values()].sort((a, b) => a.fim.localeCompare(b.fim));
}

export function metaNoDetalheDoLivro(eventos: readonly AgendaItem[], livro: LivroComProgresso, hoje: string) {
  const doLivro = eventos.filter(evento => evento.bibliotecaItemId === livro.id);
  const [ativa] = metasAtivasDeLeitura(doLivro, [livro], hoje);
  if (ativa) return ativa;
  const ultimoPeriodo = doLivro.filter(evento => evento.planoLeitura && (evento.dateEnd ?? evento.date) < hoje)
    .sort((a, b) => (b.dateEnd ?? b.date).localeCompare(a.dateEnd ?? a.date))[0];
  const encerrada = ultimoPeriodo && calcularMetaDeLeitura(ultimoPeriodo, livro, hoje);
  return encerrada?.faltamNoPeriodo ? encerrada : null;
}
