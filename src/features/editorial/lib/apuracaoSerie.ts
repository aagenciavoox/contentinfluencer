import { addDays, differenceInCalendarDays, endOfMonth, format, parseISO, startOfMonth } from 'date-fns';
import type { Serie } from '../../../lib/databaseTypes.ts';
import { complementoDoPeriodo, type UnidadeDaMeta } from './metaDaOnda.ts';
import {
  avaliarFaixaFrequencia,
  blocoQueContem,
  blocosNoIntervalo,
  expectativaNoIntervalo,
  lerFrequencia,
  mesesDoBloco,
  type FaixaFrequencia,
  type FrequenciaSerie,
  type StatusFaixaFrequencia,
} from './frequenciaSerie.ts';
import { semanaDe, semanasNoIntervalo } from './periodoEditorial.ts';
import { filhosDaSerie, idsDaSubarvore } from './serieArvore.ts';
import {
  entraNaCobranca,
  estadoDaSerie,
  modoDaSerie,
  situacaoDaSerie,
  type ModoParticipacao,
  type SituacaoSerie,
} from './estadoEditorial.ts';
import {
  ehFamiliaNaArvore,
  ehQuadroNaArvore,
  faixaColetivaDaFamilia,
  LIMITE_REGRA_DE_OURO_PADRAO,
  quadrosDaSubarvore,
  unidadesDaRegraDeOuro,
  vezesNaRegraDeOuro,
} from './regraDeOuro.ts';
import { intervaloTodoPausado, type PausaEditorial } from './pausas.ts';

export { avaliarFaixaFrequencia, type FaixaFrequencia, type StatusFaixaFrequencia };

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
> & Partial<Pick<Serie, 'tipoAgrupamento' | 'ativa' | 'status' | 'acompanharContinuidade' | 'acompanhamentos' | 'frequenciaAncora'
  | 'estadoEditorial' | 'estadoInicio' | 'estadoFim' | 'retomarEm'>> & {
  frequenciaMinimo?: number | null;
  frequenciaMaximo?: number | null;
  modoParticipacao?: ModoParticipacao | null;
  situacao?: SituacaoSerie | null;
};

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
  serie: Pick<
    SerieDaApuracao,
    'frequenciaRecomendada' | 'frequenciaVezes' | 'frequenciaUnidade' | 'frequenciaAPartirDe' | 'frequenciaAncora'
  > & Pick<SerieDaApuracao, 'frequenciaMinimo' | 'frequenciaMaximo'>,
  /** Limite por série da Regra de Ouro (episódios por semana). Sem valor, o padrão (1). Null: sem teto. */
  unidadesDaRegra: number | null = LIMITE_REGRA_DE_OURO_PADRAO,
): SituacaoFrequencia {
  const unidade = chave(serie.frequenciaUnidade);
  const vezes = serie.frequenciaVezes;
  const temVezes = typeof vezes === 'number' && Number.isFinite(vezes) && vezes > 0;
  const temMinimo = typeof serie.frequenciaMinimo === 'number' && Number.isFinite(serie.frequenciaMinimo) && serie.frequenciaMinimo > 0;
  const temMaximo = typeof serie.frequenciaMaximo === 'number' && Number.isFinite(serie.frequenciaMaximo) && serie.frequenciaMaximo > 0;
  if ((temVezes || temMinimo || temMaximo) && !UNIDADES.has(unidade)) return { tipo: 'incompleta' };
  const legado = chave(serie.frequenciaRecomendada);
  if (unidade === 'sob demanda' || (!unidade && legado === 'sob demanda')) return { tipo: 'sob-demanda' };
  const freq = lerFrequencia({
    frequenciaRecomendada: serie.frequenciaRecomendada,
    minimo: serie.frequenciaMinimo,
    vezes: serie.frequenciaVezes,
    maximo: serie.frequenciaMaximo,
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
  // Experimental abaixo da série (com os filhos) está em teste: fica fora da conta.
  for (const outra of series) {
    if (outra.id === serie.id || estadoDaSerie(outra) !== 'experimental' || !ids.has(outra.id)) continue;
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

// ------------------------------------------------------------------ Apuração coletiva de Família

export type ConteudoColetivo = {
  id: string;
  contentId?: string | null;
  espacoId?: string | null;
  serieId?: string | null;
  seriesId?: string | null;
  data?: string | null;
  scheduledDate?: string | null;
  publishedAt?: string | null;
  status?: string | null;
  tipo?: 'original' | 'repost';
  realizada?: boolean;
  etapa?: string | null;
  postItId?: string | null;
  publications?: readonly {
    scheduledDate?: string | null;
    publishedAt?: string | null;
    status?: string | null;
  }[] | null;
};

export type PostItColetivo = {
  id: string;
  serieId?: string | null;
  seriesId?: string | null;
  data?: string | null;
  date?: string | null;
  scheduledDate?: string | null;
  contentId?: string | null;
  status?: string | null;
};

export type ContribuicaoSerieColetiva = {
  serieId: string;
  nome: string;
  modo: ModoParticipacao;
  situacao: SituacaoSerie;
  planejados: number;
  confirmados: number;
  publicados: number;
  /** confirmados + publicados (conta efetiva contra a faixa). */
  total: number;
};

export type PendenciaIndividualFamilia = {
  serieId: string;
  nome: string;
  realizado: number;
  minimo: number | null;
  meta: number | null;
  maximo: number | null;
  statusFaixa: StatusFaixaFrequencia;
  faltamParaMinimo: number;
  faltamParaMeta: number;
};

export type ApuracaoFamiliaColetiva = {
  familiaId: string;
  nome: string;
  /** True quando a família tem frequência coletiva configurada. */
  coletivaAtiva: boolean;
  /** Faixa escalada para o intervalo analisado (null quando coletiva desligada). */
  faixa: FaixaFrequencia | null;
  statusFaixa: StatusFaixaFrequencia;
  /** Post-its e reservas em planejamento sem conteúdo confirmado. */
  planejados: number;
  /** Conteúdos com data/programados no intervalo, ainda não publicados. */
  confirmados: number;
  /** Conteúdos publicados/realizados no intervalo. */
  publicados: number;
  /** confirmados + publicados. */
  totalConfirmadosEPublicados: number;
  /** planejados + confirmados + publicados. */
  totalComPlanejados: number;
  /** Quanto falta (em confirmados + publicados) para atingir a meta (ou mínimo, se só mínimo estiver definido). */
  restantesParaMeta: number;
  contribuicoesPorSerie: ContribuicaoSerieColetiva[];
  /** Pendências individuais das séries filhas, independentes de a meta coletiva ter sido batida. */
  pendenciasIndividuais: PendenciaIndividualFamilia[];
  pausadaNoIntervalo: boolean;
};

const STATUS_DESCONSIDERADO = new Set(['cancelado', 'descartado']);
const STATUS_PUBLICADO = new Set(['publicado', 'published', 'postado', 'realizado']);

function dataDoConteudoNoIntervalo(content: ConteudoColetivo, intervalo: Intervalo): {
  data: string | null;
  publicado: boolean;
} {
  let melhorData: string | null = null;
  let publicado = Boolean(content.realizada)
    || Boolean(content.status && STATUS_PUBLICADO.has(content.status.toLowerCase()));

  const testar = (raw: string | null | undefined, ehPub: boolean) => {
    if (!raw) return;
    const dia = raw.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return;
    if (!dentro(dia, intervalo)) return;
    if (!melhorData || dia < melhorData) melhorData = dia;
    if (ehPub) publicado = true;
  };

  if (Array.isArray(content.publications) && content.publications.length > 0) {
    for (const pub of content.publications) {
      if (pub.status && STATUS_DESCONSIDERADO.has(pub.status.toLowerCase())) continue;
      const pubRealizada = Boolean(pub.publishedAt)
        || Boolean(pub.status && STATUS_PUBLICADO.has(pub.status.toLowerCase()));
      testar(pub.publishedAt ?? pub.scheduledDate, pubRealizada);
    }
  }

  if (!melhorData) {
    testar(content.publishedAt ?? content.data ?? content.scheduledDate, publicado || Boolean(content.publishedAt));
  }

  return { data: melhorData, publicado };
}

function escalarNumeroNoIntervalo(
  valor: number | null | undefined,
  unidade: UnidadeDaMeta,
  aPartirDe: string | null,
  ancora: string | null | undefined,
  intervalo: Intervalo,
): number | null {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return null;
  return expectativaNoIntervalo(
    { vezes: valor, unidade, aPartirDe, ...(ancora ? { ancora } : {}) },
    intervalo.inicio,
    intervalo.fim,
  );
}

/**
 * Apura a frequência coletiva de uma Família num intervalo:
 * - Conta conteúdos elegíveis de TODAS as séries filhas (`recorrente`, `alternada`, `sob-demanda`),
 *   incluindo `quadros` filhos (cada conteúdo/espaço contado UMA única vez), e posts confirmados/realizados
 *   de séries `pausadas` ou `arquivadas` (histórico).
 * - Separa `planejados` (post-its/previstos), `confirmados` (agendados/com data) e `publicados` (realizados).
 * - Calcula `pendenciasIndividuais` das séries filhas de forma independente da meta coletiva.
 */
export function apurarFamiliaColetiva(
  familia: SerieDaApuracao,
  series: readonly SerieDaApuracao[],
  contents: readonly ConteudoColetivo[],
  postIts: readonly PostItColetivo[],
  intervalo: Intervalo,
  pausas: readonly PausaEditorial[] = [],
): ApuracaoFamiliaColetiva {
  const arvore = series.some(s => s.id === familia.id) ? series : [...series, familia];
  const idsSubarvore = idsDaSubarvore(familia.id, arvore);
  idsSubarvore.add(familia.id);

  // Mapeia cada série/quadro da subárvore para a série filha direta da família (ou para a própria família).
  const filhosDiretos = filhosDaSerie(familia.id, arvore)
    .map(no => arvore.find(s => s.id === no.id))
    .filter((s): s is SerieDaApuracao => Boolean(s));

  const donoDiretoPorId = new Map<string, string>();
  donoDiretoPorId.set(familia.id, familia.id);
  for (const filho of filhosDiretos) {
    donoDiretoPorId.set(filho.id, filho.id);
    for (const descId of idsDaSubarvore(filho.id, arvore)) {
      donoDiretoPorId.set(descId, filho.id);
    }
  }

  const contribMapa = new Map<string, ContribuicaoSerieColetiva>();
  for (const filho of filhosDiretos) {
    contribMapa.set(filho.id, {
      serieId: filho.id,
      nome: filho.name?.trim() || 'Série',
      modo: modoDaSerie(filho),
      situacao: situacaoDaSerie(filho),
      planejados: 0,
      confirmados: 0,
      publicados: 0,
      total: 0,
    });
  }

  const ensureContrib = (serieId: string): ContribuicaoSerieColetiva => {
    const existente = contribMapa.get(serieId);
    if (existente) return existente;
    const encontrada = arvore.find(s => s.id === serieId);
    const nova: ContribuicaoSerieColetiva = {
      serieId,
      nome: encontrada?.name?.trim() || 'Família',
      modo: modoDaSerie(encontrada),
      situacao: situacaoDaSerie(encontrada),
      planejados: 0,
      confirmados: 0,
      publicados: 0,
      total: 0,
    };
    contribMapa.set(serieId, nova);
    return nova;
  };

  let planejados = 0;
  let confirmados = 0;
  let publicados = 0;

  const conteudosVistos = new Set<string>();
  const contentIdsContados = new Set<string>();

  for (const content of contents) {
    if (content.tipo === 'repost') continue;
    if (content.status && STATUS_DESCONSIDERADO.has(content.status.toLowerCase())) continue;
    const serieId = content.serieId ?? content.seriesId ?? null;
    if (!serieId || !idsSubarvore.has(serieId)) continue;

    const { data, publicado } = dataDoConteudoNoIntervalo(content, intervalo);
    if (!data) continue;

    const ehReservaPostIt = Boolean(content.postItId) && content.etapa === 'planejamento';
    const chaveUnica = ehReservaPostIt
      ? `reserva:${content.postItId ?? content.id}`
      : `conteudo:${content.espacoId ?? content.contentId ?? content.id}`;
    if (conteudosVistos.has(chaveUnica)) continue;
    conteudosVistos.add(chaveUnica);
    if (!ehReservaPostIt) {
      contentIdsContados.add(content.contentId ?? content.id);
    }

    const donoId = donoDiretoPorId.get(serieId) ?? familia.id;
    const contrib = ensureContrib(donoId);

    if (ehReservaPostIt) {
      planejados += 1;
      contrib.planejados += 1;
    } else if (publicado) {
      publicados += 1;
      contrib.publicados += 1;
      contrib.total += 1;
    } else {
      confirmados += 1;
      contrib.confirmados += 1;
      contrib.total += 1;
    }
  }

  const postItsVistos = new Set<string>();
  for (const postIt of postIts) {
    if (postIt.status && STATUS_DESCONSIDERADO.has(postIt.status.toLowerCase())) continue;
    if (postIt.contentId && contentIdsContados.has(postIt.contentId)) continue;
    if (postItsVistos.has(postIt.id)) continue;

    const serieId = postIt.serieId ?? postIt.seriesId ?? null;
    if (!serieId || !idsSubarvore.has(serieId)) continue;

    const rawData = postIt.data ?? postIt.date ?? postIt.scheduledDate ?? null;
    if (!rawData) continue;
    const dia = rawData.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !dentro(dia, intervalo)) continue;

    postItsVistos.add(postIt.id);
    const donoId = donoDiretoPorId.get(serieId) ?? familia.id;
    const contrib = ensureContrib(donoId);
    planejados += 1;
    contrib.planejados += 1;
  }

  const faixaRaw = faixaColetivaDaFamilia(familia);
  const faixa: FaixaFrequencia | null = faixaRaw
    ? {
        minimo: escalarNumeroNoIntervalo(faixaRaw.minimo, faixaRaw.unidade, faixaRaw.aPartirDe, faixaRaw.ancora, intervalo),
        meta: escalarNumeroNoIntervalo(faixaRaw.meta, faixaRaw.unidade, faixaRaw.aPartirDe, faixaRaw.ancora, intervalo),
        maximo: escalarNumeroNoIntervalo(faixaRaw.maximo, faixaRaw.unidade, faixaRaw.aPartirDe, faixaRaw.ancora, intervalo),
      }
    : null;

  const totalConfirmadosEPublicados = confirmados + publicados;
  const statusFaixa = avaliarFaixaFrequencia(totalConfirmadosEPublicados, faixa);
  const referenciaMeta = faixa?.meta ?? faixa?.minimo ?? null;
  const restantesParaMeta = referenciaMeta != null ? Math.max(0, referenciaMeta - totalConfirmadosEPublicados) : 0;

  // Pendências individuais de cada série filha (independentes de a meta coletiva ter sido atingida).
  const pendenciasIndividuais: PendenciaIndividualFamilia[] = [];
  for (const filho of filhosDiretos) {
    if (ehQuadroNaArvore(filho.id, arvore)) continue;
    if (!entraNaCobranca(filho, intervalo, intervalo.fim)) continue;

    const freqFilho = lerFrequencia({
      frequenciaRecomendada: filho.frequenciaRecomendada,
      minimo: filho.frequenciaMinimo,
      vezes: filho.frequenciaVezes,
      maximo: filho.frequenciaMaximo,
      unidade: filho.frequenciaUnidade,
      aPartirDe: filho.frequenciaAPartirDe,
      ancora: filho.frequenciaAncora,
    });
    if (freqFilho.unidade === 'sob-demanda') continue;

    const minFilho = escalarNumeroNoIntervalo(freqFilho.minimo, freqFilho.unidade, freqFilho.aPartirDe, freqFilho.ancora, intervalo);
    const metaFilho = escalarNumeroNoIntervalo(freqFilho.vezes, freqFilho.unidade, freqFilho.aPartirDe, freqFilho.ancora, intervalo);
    const maxFilho = escalarNumeroNoIntervalo(freqFilho.maximo, freqFilho.unidade, freqFilho.aPartirDe, freqFilho.ancora, intervalo);
    if (minFilho == null && metaFilho == null && maxFilho == null) continue;

    const realizadoFilho = contribMapa.get(filho.id)?.total ?? 0;
    const statusFilho = avaliarFaixaFrequencia(realizadoFilho, { minimo: minFilho, meta: metaFilho, maximo: maxFilho });
    const faltamParaMinimo = minFilho != null ? Math.max(0, minFilho - realizadoFilho) : 0;
    const faltamParaMeta = metaFilho != null ? Math.max(0, metaFilho - realizadoFilho) : 0;

    if (statusFilho === 'abaixo-minimo' || (minFilho == null && metaFilho != null && realizadoFilho < metaFilho)) {
      pendenciasIndividuais.push({
        serieId: filho.id,
        nome: filho.name?.trim() || 'Série',
        realizado: realizadoFilho,
        minimo: minFilho,
        meta: metaFilho,
        maximo: maxFilho,
        statusFaixa: statusFilho,
        faltamParaMinimo,
        faltamParaMeta,
      });
    }
  }

  const pausadaNoIntervalo = pausas.length > 0 && (
    intervaloTodoPausado(pausas, { tipo: 'publicacao' }, intervalo)
    || (
      filhosDiretos.length > 0
      && filhosDiretos.every(f => intervaloTodoPausado(pausas, { tipo: 'serie', serieIds: new Set([f.id]) }, intervalo))
    )
  );

  return {
    familiaId: familia.id,
    nome: familia.name?.trim() || 'Família',
    coletivaAtiva: faixa !== null,
    faixa,
    statusFaixa,
    planejados,
    confirmados,
    publicados,
    totalConfirmadosEPublicados,
    totalComPlanejados: planejados + totalConfirmadosEPublicados,
    restantesParaMeta,
    contribuicoesPorSerie: [...contribMapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    pendenciasIndividuais: pendenciasIndividuais.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    pausadaNoIntervalo,
  };
}
