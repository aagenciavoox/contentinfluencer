import { addDays, differenceInCalendarDays, endOfMonth, format, parseISO, startOfMonth } from 'date-fns';
import type { Serie } from '../../../lib/databaseTypes.ts';
import { complementoDoPeriodo, type UnidadeDaMeta } from './metaDaOnda.ts';
import { blocoQueContem, blocosNoIntervalo, lerFrequencia, mesesDoBloco, type FrequenciaSerie } from './frequenciaSerie.ts';
import { semanaDe, semanasNoIntervalo } from './periodoEditorial.ts';
import { idsDaSubarvore } from './serieArvore.ts';
import { ehFamiliaNaArvore, ehQuadroNaArvore, LIMITE_REGRA_DE_OURO_PADRAO, quadrosDaSubarvore, unidadesDaRegraDeOuro, vezesNaRegraDeOuro } from './regraDeOuro.ts';

/**
 * Apuração de uma série (ou quadro) num período: a mesma conta para o Editorial,
 * o painel do Planejamento, os avisos e a Continuidade da Saúde.
 *
 * - Episódio é o conteúdo da série, contado uma vez. Quadro é sob demanda: fica fora da meta.
 * - Repost não é episódio novo: fica fora desta apuração.
 * - Post-it sem conteúdo é reserva provisória, nunca episódio.
 * - A frequência é conferida janela a janela (semana, ciclo de 14 dias, mês e blocos
 *   fechados de bimestre, trimestre e semestre), cada janela inteira.
 * - Os totais do período só contam as datas do período; episódio fora dele ajuda a janela e aparece à parte.
 */

const FORMATO = 'yyyy-MM-dd';

type Intervalo = { inicio: string; fim: string };

/** O mínimo de um item do período (GradeEntry serve). */
export type ItemDaApuracao = {
  id: string;
  contentId: string;
  data: string | null;
  serieId: string | null;
  tipo?: 'original' | 'repost';
  etapa?: string;
  realizada?: boolean;
  postItId?: string | null;
  /** Temporada do episódio. A wave isolada só conta os itens daquela temporada. */
  temporadaId?: string | null;
};

export type SerieDaApuracao = Pick<
  Serie,
  'id' | 'name' | 'parentId' | 'frequenciaRecomendada' | 'frequenciaVezes' | 'frequenciaUnidade' | 'frequenciaAPartirDe'
> & Partial<Pick<Serie, 'tipoAgrupamento' | 'ativa' | 'status' | 'acompanharContinuidade' | 'acompanhamentos' | 'frequenciaAncora'>>;

export type FrequenciaDefinida = FrequenciaSerie & { unidade: UnidadeDaMeta };

export type SituacaoFrequencia =
  | { tipo: 'definida'; freq: FrequenciaDefinida }
  | { tipo: 'sem-ancora'; freq: FrequenciaDefinida }
  | { tipo: 'sem-frequencia' }
  | { tipo: 'incompleta' }
  | { tipo: 'sob-demanda' };

function chave(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

const UNIDADES = new Set([
  'semana', 'semanal', 'quinzena', 'quinzenal', 'mes', 'mensal',
  'bimestre', 'bimestral', 'trimestre', 'trimestral', 'semestre', 'semestral', 'sob demanda',
]);

/**
 * Lê a frequência como lerFrequencia, mas separa o que falta configurar:
 * número sem unidade é "incompleta"; nada cadastrado é "sem frequência";
 * ciclo de 14 dias sem data de início é "sem âncora" (não dá para saber onde cada ciclo começa).
 */
export function situacaoDaFrequencia(
  serie: Pick<SerieDaApuracao, 'frequenciaRecomendada' | 'frequenciaVezes' | 'frequenciaUnidade' | 'frequenciaAPartirDe' | 'frequenciaAncora'>,
  /** Limite por série da Regra de Ouro (episódios por semana). Sem valor, o padrão (1). Null: sem teto. */
  unidadesDaRegra: number | null = LIMITE_REGRA_DE_OURO_PADRAO,
): SituacaoFrequencia {
  const unidade = chave(serie.frequenciaUnidade);
  const vezes = serie.frequenciaVezes;
  const temVezes = typeof vezes === 'number' && Number.isFinite(vezes) && vezes > 0;
  if (temVezes && !UNIDADES.has(unidade)) return { tipo: 'incompleta' };
  const legado = chave(serie.frequenciaRecomendada);
  if (unidade === 'sob demanda' || (!unidade && legado === 'sob demanda')) return { tipo: 'sob-demanda' };
  const freq = lerFrequencia({
    frequenciaRecomendada: serie.frequenciaRecomendada,
    vezes: serie.frequenciaVezes,
    unidade: serie.frequenciaUnidade,
    aPartirDe: serie.frequenciaAPartirDe,
    ancora: serie.frequenciaAncora,
  });
  if (freq.unidade === 'sob-demanda') return { tipo: 'sem-frequencia' };
  // Regra de Ouro: a quantidade gravada fica no banco; a conta usa no máximo o limite por série (por semana).
  const definida = (unidadesDaRegra == null
    ? freq
    : { ...freq, vezes: vezesNaRegraDeOuro(freq.vezes, freq.unidade, unidadesDaRegra) ?? freq.vezes }) as FrequenciaDefinida;
  // Sem início, a âncora da primeira ativação marca os ciclos de 14 dias.
  if (definida.unidade === 'quinzena' && !definida.aPartirDe && !definida.ancora) return { tipo: 'sem-ancora', freq: definida };
  return { tipo: 'definida', freq: definida };
}

/**
 * Situação da meta com a árvore: quadro é sob demanda (sem meta, mesmo com número antigo gravado);
 * série e wave valem até o limite por série (por semana); família é pasta visual (ignora ritmo gravado).
 */
export function situacaoNaArvore(
  serie: SerieDaApuracao,
  series: readonly SerieDaApuracao[],
  limitePorSemana: number = LIMITE_REGRA_DE_OURO_PADRAO,
): SituacaoFrequencia {
  const arvore = series.some(item => item.id === serie.id) ? series : [...series, serie];
  if (ehQuadroNaArvore(serie.id, arvore)) return { tipo: 'sob-demanda' };
  if (ehFamiliaNaArvore(serie.id, arvore)) return { tipo: 'sem-frequencia' };
  return situacaoDaFrequencia(serie, unidadesDaRegraDeOuro(serie.id, series, limitePorSemana));
}

export const TEXTO_SEM_ANCORA = 'Defina o início dos ciclos de 14 dias';

/** "2 por semana", "1 a cada 14 dias", "1 por trimestre". Mesmo formato do formulário e do chip. */
export function textoFrequencia(freq: FrequenciaSerie): string {
  const vezes = freq.vezes ?? 1;
  if (freq.unidade === 'sob-demanda') return 'Sob demanda';
  return `${vezes} ${complementoDoPeriodo(freq.unidade)}`;
}

/**
 * Janelas inteiras que tocam o período: semanas segunda–domingo, ciclos de 14 dias
 * a partir do início da meta, e blocos de calendário (mês, bimestre, trimestre, semestre).
 * Antes do início da meta, nada.
 */
export function intervalosDaFrequencia(freq: FrequenciaDefinida, periodo: Intervalo): Intervalo[] {
  const aPartirDe = freq.aPartirDe;
  const inicio = aPartirDe && aPartirDe > periodo.inicio ? aPartirDe : periodo.inicio;
  const fim = periodo.fim;
  if (inicio > fim) return [];
  let lista: Intervalo[] = [];
  const meses = mesesDoBloco(freq.unidade);
  if (freq.unidade === 'semana') {
    lista = semanasNoIntervalo(inicio, fim).map(semana => ({ inicio: semana.inicio, fim: semana.fim }));
  } else if (meses) {
    lista = blocosNoIntervalo(inicio, fim, meses);
  } else {
    // Sem âncora não há ciclo: quem chama trata como pendência antes de chegar aqui.
    // Sem início, vale a âncora da primeira ativação: ela marca os ciclos e não corta os anteriores.
    const referencia = aPartirDe ?? freq.ancora ?? null;
    if (!referencia) return [];
    const ancora = parseISO(referencia);
    const passos = Math.floor(differenceInCalendarDays(parseISO(inicio), ancora) / 14);
    let cursor = addDays(ancora, passos * 14);
    while (format(cursor, FORMATO) <= fim) {
      lista.push({ inicio: format(cursor, FORMATO), fim: format(addDays(cursor, 13), FORMATO) });
      cursor = addDays(cursor, 14);
    }
  }
  return aPartirDe ? lista.filter(intervalo => intervalo.inicio >= aPartirDe) : lista;
}

/** Janela de datas que os intervalos inteiros podem alcançar: buscar os itens nela. */
export function janelaDaContinuidade(periodo: Intervalo): Intervalo {
  const semestreIni = blocoQueContem(periodo.inicio, 6).inicio;
  const semestreFim = blocoQueContem(periodo.fim, 6).fim;
  const ini = [semanaDe(periodo.inicio).inicio, format(startOfMonth(parseISO(periodo.inicio)), FORMATO),
    format(addDays(parseISO(periodo.inicio), -13), FORMATO), semestreIni].sort()[0];
  const fim = [semanaDe(periodo.fim).fim, format(endOfMonth(parseISO(periodo.fim)), FORMATO),
    format(addDays(parseISO(periodo.fim), 13), FORMATO), semestreFim].sort().reverse()[0];
  return { inicio: ini, fim };
}

function curta(data: string): string {
  return format(parseISO(data), 'dd/MM');
}

const NOME_UNIDADE: Record<UnidadeDaMeta, string> = {
  semana: 'semana',
  quinzena: 'ciclo de 14 dias',
  mes: 'mês',
  bimestre: 'bimestre',
  trimestre: 'trimestre',
  semestre: 'semestre',
};

function notaDoIntervalo(unidade: UnidadeDaMeta, intervalo: Intervalo, periodo: Intervalo): string | null {
  const motivos: string[] = [];
  if (intervalo.inicio < periodo.inicio) motivos.push('começa antes do período');
  if (intervalo.fim > periodo.fim) motivos.push('termina depois do período');
  // Mês e blocos maiores atravessam meses por definição.
  if (!mesesDoBloco(unidade) && intervalo.inicio.slice(0, 7) !== intervalo.fim.slice(0, 7)) motivos.push('atravessa dois meses');
  if (motivos.length === 0) return null;
  const inteira = unidade === 'semana' ? 'avaliada inteira' : 'avaliado inteiro';
  return `${NOME_UNIDADE[unidade]} ${curta(intervalo.inicio)}–${curta(intervalo.fim)} ${inteira} (${motivos.join(', ')})`;
}

/**
 * Estado da janela pela contagem: atendida (episódios bastam), reservada (só com post-it chega à meta),
 * abaixo (falta mesmo contando reservas) ou vazia.
 * Abaixo e vazia ainda não dizem se a janela segue aberta. `situacaoDaJanela` separa "no prazo" de buraco.
 */
export type EstadoDaJanela = 'atendida' | 'reservada' | 'abaixo' | 'vazia';

export type JanelaApurada = {
  inicio: string;
  fim: string;
  meta: number;
  episodios: number;
  reservas: number;
  /** Episódios e reservas da janela com data fora do período analisado. */
  foraDoPeriodo: number;
  estado: EstadoDaJanela;
  /** "semana 28/09–04/10 avaliada inteira (começa antes do período)". */
  nota: string | null;
};

export type ContagemNoPeriodo = {
  /** Conteúdos da série com data no período (inclui publicados). */
  episodios: number;
  reservas: number;
  publicados: number;
};

export type ApuracaoDaSerie<T extends ItemDaApuracao = ItemDaApuracao> = {
  serieId: string;
  situacao: SituacaoFrequencia;
  /** Meta começa depois do fim do período: nada a conferir ainda. */
  inicioFuturo: string | null;
  /** Só com datas do período. */
  noPeriodo: ContagemNoPeriodo;
  janelas: JanelaApurada[];
  /** Soma das metas das janelas conferidas. */
  metaDasJanelas: number;
  /** Janelas sem episódio suficiente, mesmo contando reservas. */
  faltas: JanelaApurada[];
  /** Janelas que só chegam à meta por post-it. */
  reservadas: JanelaApurada[];
  /** Mais que a meta numa janela enquanto outra ficou vazia. */
  concentrada: boolean;
  /** Nenhum episódio nem reserva em nenhuma janela conferida. */
  semEpisodios: boolean;
  /** Episódios e reservas fora do período que contaram para alguma janela. */
  foraDoPeriodo: number;
  /** Itens das janelas (episódios e reservas), por data. */
  itens: T[];
};

/**
 * O que fica fora da conta da série: quadros (sob demanda, com os filhos)
 * e waves com ritmo próprio. Ver exclusaoDeMetaPropria (metaPropria.ts).
 */
export type ExclusaoDaApuracao = {
  serieIds?: ReadonlySet<string>;
  temporadaIds?: ReadonlySet<string>;
  /**
   * Temporada arquivada com data: a exclusão vale só antes do dia do arquivo.
   * Do dia em diante, os episódios dela voltam para a conta da série.
   */
  temporadaAte?: ReadonlyMap<string, string>;
};

/** Post-it sem conteúdo ligado (ou cujo conteúdo sumiu): reserva provisória. */
export function ehReserva(item: Pick<ItemDaApuracao, 'postItId' | 'etapa'>): boolean {
  return Boolean(item.postItId) && item.etapa === 'planejamento';
}

function dentro(data: string, intervalo: Intervalo): boolean {
  return data >= intervalo.inicio && data <= intervalo.fim;
}

/**
 * Apura uma série no período. `itens` deve cobrir `janelaDaContinuidade(periodo)` para
 * as janelas das pontas serem conferidas inteiras; os totais do período não passam das datas dele.
 */
export function apurarSerie<T extends ItemDaApuracao>(input: {
  serie: SerieDaApuracao;
  series: readonly SerieDaApuracao[];
  itens: readonly T[];
  periodo: Intervalo;
  /** Itens com meta própria em outra linha: não contam aqui. */
  excluir?: ExclusaoDaApuracao;
  /** Limite por série da Regra de Ouro (episódios por semana). */
  limitePorSemana?: number;
}): ApuracaoDaSerie<T> {
  const { serie, series, periodo } = input;
  const ids = idsDaSubarvore(serie.id, series);
  ids.add(serie.id);
  for (const id of input.excluir?.serieIds ?? []) {
    if (id === serie.id) continue;
    for (const filho of idsDaSubarvore(id, series)) ids.delete(filho);
    ids.delete(id);
  }
  // Quadro é sob demanda: os episódios dele não contam na meta da série nem da família.
  for (const quadro of quadrosDaSubarvore(serie.id, series)) {
    for (const filho of idsDaSubarvore(quadro, series)) ids.delete(filho);
    ids.delete(quadro);
  }
  // Rascunho abaixo da série (com os filhos) organiza sem cobrar: fica fora da conta.
  for (const outra of series) {
    if (outra.id === serie.id || outra.status !== 'rascunho' || !ids.has(outra.id)) continue;
    for (const filho of idsDaSubarvore(outra.id, series)) ids.delete(filho);
    ids.delete(outra.id);
  }
  const ondasFora = input.excluir?.temporadaIds;

  // Episódio uma vez: repost fica fora; o mesmo conteúdo não entra duas vezes.
  const vistos = new Set<string>();
  const daSerie: T[] = [];
  for (const item of input.itens) {
    if (!item.serieId || !ids.has(item.serieId) || !item.data) continue;
    if (item.tipo === 'repost') continue;
    if (item.temporadaId && ondasFora?.has(item.temporadaId)) {
      const ate = input.excluir?.temporadaAte?.get(item.temporadaId);
      if (!ate || item.data.slice(0, 10) < ate) continue;
    }
    const chaveItem = ehReserva(item) ? `reserva:${item.id}` : `conteudo:${item.contentId}`;
    if (vistos.has(chaveItem)) continue;
    vistos.add(chaveItem);
    daSerie.push(item);
  }

  const noPeriodo: ContagemNoPeriodo = { episodios: 0, reservas: 0, publicados: 0 };
  for (const item of daSerie) {
    if (!dentro(item.data!.slice(0, 10), periodo)) continue;
    if (ehReserva(item)) noPeriodo.reservas += 1;
    else {
      noPeriodo.episodios += 1;
      if (item.realizada) noPeriodo.publicados += 1;
    }
  }

  const situacao = situacaoNaArvore(serie, series, input.limitePorSemana);
  const base = {
    serieId: serie.id,
    situacao,
    noPeriodo,
    janelas: [] as JanelaApurada[],
    metaDasJanelas: 0,
    faltas: [] as JanelaApurada[],
    reservadas: [] as JanelaApurada[],
    concentrada: false,
    semEpisodios: false,
    foraDoPeriodo: 0,
  };
  const porData = (a: T, b: T) => (a.data ?? '').localeCompare(b.data ?? '');

  if (situacao.tipo !== 'definida') {
    return { ...base, inicioFuturo: null, itens: daSerie.filter(item => dentro(item.data!.slice(0, 10), periodo)).sort(porData) };
  }
  const aPartirDe = situacao.freq.aPartirDe;
  if (aPartirDe && aPartirDe > periodo.fim) {
    return { ...base, inicioFuturo: aPartirDe, itens: daSerie.filter(item => dentro(item.data!.slice(0, 10), periodo)).sort(porData) };
  }

  const meta = situacao.freq.vezes ?? 1;
  const janelas: JanelaApurada[] = intervalosDaFrequencia(situacao.freq, periodo).map(intervalo => {
    let episodios = 0;
    let reservas = 0;
    let foraDoPeriodo = 0;
    for (const item of daSerie) {
      const data = item.data!.slice(0, 10);
      if (!dentro(data, intervalo)) continue;
      if (ehReserva(item)) reservas += 1;
      else episodios += 1;
      if (!dentro(data, periodo)) foraDoPeriodo += 1;
    }
    const estado: EstadoDaJanela = episodios >= meta ? 'atendida'
      : episodios + reservas >= meta ? 'reservada'
        : episodios + reservas === 0 ? 'vazia' : 'abaixo';
    return {
      ...intervalo,
      meta,
      episodios,
      reservas,
      foraDoPeriodo,
      estado,
      nota: notaDoIntervalo(situacao.freq.unidade, intervalo, periodo),
    };
  });

  const faltas = janelas.filter(janela => janela.estado === 'abaixo' || janela.estado === 'vazia');
  const itensDasJanelas = daSerie.filter(item => janelas.some(janela => dentro(item.data!.slice(0, 10), janela)));
  return {
    ...base,
    inicioFuturo: null,
    janelas,
    metaDasJanelas: janelas.reduce((soma, janela) => soma + janela.meta, 0),
    faltas,
    reservadas: janelas.filter(janela => janela.estado === 'reservada'),
    concentrada: janelas.some(janela => janela.episodios + janela.reservas > meta) && janelas.some(janela => janela.estado === 'vazia'),
    semEpisodios: janelas.length > 0 && janelas.every(janela => janela.estado === 'vazia'),
    foraDoPeriodo: janelas.reduce((soma, janela) => soma + janela.foraDoPeriodo, 0),
    itens: itensDasJanelas.sort(porData),
  };
}

// ------------------------------------------------------------------ Textos

function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`;
}

const JANELA_PLURAL: Record<UnidadeDaMeta, readonly [string, string]> = {
  semana: ['semana', 'semanas'],
  quinzena: ['ciclo', 'ciclos'],
  mes: ['mês', 'meses'],
  bimestre: ['bimestre', 'bimestres'],
  trimestre: ['trimestre', 'trimestres'],
  semestre: ['semestre', 'semestres'],
};

/** "2 episódios + 1 post-it" com as datas do período. */
export function textoDoVolume(contagem: ContagemNoPeriodo): string {
  const partes = [plural(contagem.episodios, 'episódio', 'episódios')];
  if (contagem.reservas > 0) partes.push(plural(contagem.reservas, 'post-it', 'post-its'));
  return partes.join(' + ');
}

/**
 * Situação da frequência em uma linha:
 * "meta de 3 · 2 de 3 meses atendidos · 1 reservado, a desenvolver · 1 fora do período".
 */
export function textoDaFrequencia(apuracao: Pick<ApuracaoDaSerie, 'situacao' | 'inicioFuturo' | 'janelas' | 'metaDasJanelas' | 'reservadas' | 'foraDoPeriodo'>): string {
  const { situacao } = apuracao;
  if (situacao.tipo === 'sem-ancora') return TEXTO_SEM_ANCORA;
  if (situacao.tipo === 'incompleta') return 'Frequência incompleta';
  if (situacao.tipo === 'sob-demanda') return 'Sob demanda';
  if (situacao.tipo === 'sem-frequencia') return 'Sem meta definida';
  if (apuracao.inicioFuturo) return `Meta começa em ${format(parseISO(apuracao.inicioFuturo), 'dd/MM/yyyy')}`;
  if (apuracao.janelas.length === 0) return textoFrequencia(situacao.freq);
  const [um, varios] = JANELA_PLURAL[situacao.freq.unidade];
  const atendidas = apuracao.janelas.filter(janela => janela.estado === 'atendida').length;
  const total = apuracao.janelas.length;
  const nome = total === 1 ? um : varios;
  const masculino = situacao.freq.unidade !== 'semana';
  const partes = [
    `meta de ${apuracao.metaDasJanelas}`,
    `${atendidas} de ${total} ${nome} ${masculino ? (total === 1 ? 'atendido' : 'atendidos') : (total === 1 ? 'atendida' : 'atendidas')}`,
  ];
  if (apuracao.reservadas.length > 0) {
    const n = apuracao.reservadas.length;
    partes.push(`${n} ${masculino ? (n === 1 ? 'reservado' : 'reservados') : (n === 1 ? 'reservada' : 'reservadas')}, conteúdo a desenvolver`);
  }
  if (apuracao.foraDoPeriodo > 0) partes.push(`${apuracao.foraDoPeriodo} fora do período`);
  return partes.join(' · ');
}

const ROTULO_DO_ESTADO: Record<EstadoDaJanela, string> = {
  atendida: 'atendida',
  reservada: 'reservada, conteúdo a desenvolver',
  abaixo: 'abaixo',
  vazia: 'sem episódio',
};

/** "05/10–11/10: 1 episódio + 1 post-it de 2 · reservada, conteúdo a desenvolver". */
export function textoDaJanela(janela: JanelaApurada): string {
  const volume = textoDoVolume({ episodios: janela.episodios, reservas: janela.reservas, publicados: 0 });
  return `${curta(janela.inicio)}–${curta(janela.fim)}: ${volume} de ${janela.meta} · ${ROTULO_DO_ESTADO[janela.estado]}`;
}

/**
 * Situação da série no recorte que a pessoa abriu.
 * A janela é sempre inteira. "No prazo" é janela ainda aberta; "Abaixo" é buraco, com a janela já fechada.
 */
export type SituacaoNoRecorte = 'no-ritmo' | 'so-com-post-it' | 'no-prazo' | 'abaixo' | 'pausada';

export type JanelaNoRecorte = Pick<JanelaApurada, 'inicio' | 'fim' | 'meta' | 'estado'> & {
  pausada?: boolean;
  parcial?: boolean;
};

/** A janela ainda não fechou: o fim (yyyy-MM-dd) é hoje ou depois. */
export function janelaAindaAberta(janela: Pick<JanelaApurada, 'fim'>, hoje: string): boolean {
  return janela.fim >= hoje;
}

/** No ritmo, só com post-it, no prazo (janela aberta), abaixo (buraco) ou em pausa. */
export function situacaoDaJanela(janela: JanelaNoRecorte, hoje: string): SituacaoNoRecorte {
  if (janela.pausada) return 'pausada';
  if (janela.estado === 'atendida') return 'no-ritmo';
  if (janela.estado === 'reservada') return 'so-com-post-it';
  // Parcial (início, término ou pausa de parte dos dias) não vira buraco.
  if (janela.parcial) return janelaAindaAberta(janela, hoje) ? 'no-prazo' : 'no-ritmo';
  if (janela.estado === 'abaixo' || janela.estado === 'vazia') {
    return janelaAindaAberta(janela, hoje) ? 'no-prazo' : 'abaixo';
  }
  return 'no-ritmo';
}

/**
 * Situação da série no recorte: buraco fechado pesa mais que janela ainda aberta,
 * que pesa mais que reserva só em post-it. Pausa só manda quando todas as janelas estão pausadas.
 */
export function situacaoDoRecorte(janelas: readonly JanelaNoRecorte[], hoje: string): SituacaoNoRecorte {
  if (janelas.length === 0) return 'no-ritmo';
  const situacoes = janelas.map(janela => situacaoDaJanela(janela, hoje));
  if (situacoes.every(situacao => situacao === 'pausada')) return 'pausada';
  const ativas = situacoes.filter(situacao => situacao !== 'pausada');
  if (ativas.includes('abaixo')) return 'abaixo';
  if (ativas.includes('no-prazo')) return 'no-prazo';
  if (ativas.includes('so-com-post-it')) return 'so-com-post-it';
  return 'no-ritmo';
}

const ROTULO_SITUACAO_NO_RECORTE: Record<SituacaoNoRecorte, string> = {
  'no-ritmo': 'No ritmo',
  'so-com-post-it': 'Só com post-it',
  'no-prazo': 'No prazo',
  'abaixo': 'Abaixo',
  'pausada': 'Em pausa',
};

export function rotuloDaSituacaoNoRecorte(situacao: SituacaoNoRecorte): string {
  return ROTULO_SITUACAO_NO_RECORTE[situacao];
}

function diasDoTrecho(inicio: string, fim: string): number {
  return differenceInCalendarDays(parseISO(fim), parseISO(inicio)) + 1;
}

/**
 * Meta das janelas inteiras dentro do recorte.
 * Janela menor que o recorte: soma (2 por semana num mês de 4 semanas = 8).
 * Janela maior: a janela inteira que contém o recorte, com o prazo, sem fração.
 */
export function textoDaMetaNoRecorte(
  janelas: readonly Pick<JanelaApurada, 'inicio' | 'fim' | 'meta'>[],
  recorte: Intervalo,
): string {
  const diasRecorte = diasDoTrecho(recorte.inicio, recorte.fim);
  const meta = janelas.reduce((soma, janela) => soma + janela.meta, 0);
  const maiores = janelas.filter(janela => diasDoTrecho(janela.inicio, janela.fim) > diasRecorte);
  if (maiores.length === 0) return meta === 1 ? '1 no período' : `${meta} no período`;
  if (maiores.length === 1) return `${maiores[0].meta} até ${curta(maiores[0].fim)}`;
  const prazo = [...maiores].sort((a, b) => a.fim.localeCompare(b.fim)).at(-1)!;
  return `${meta} até ${curta(prazo.fim)}`;
}
