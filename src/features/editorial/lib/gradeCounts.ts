import type { ContentPlataforma, FuncaoEditorial } from '../../../lib/databaseTypes.ts';
import { differenceInCalendarDays, format, parseISO, subDays } from 'date-fns';
import { CONTENT_STATUS, normalizeContentStatus } from '../../contents/lib/contentPipeline.ts';
import { lerMetodoCalculo, METODO_CALCULO_PADRAO, type AjusteSemana, type DecisaoPeriodo, type MetodoCalculo, type PreferenciasGerais, type VigenciaEditorial } from './editorialSettings.ts';
import type { GradeEntry } from './gradeEntries.ts';
import { percentuaisFechamEm100, percentuaisNaOrdem } from './distribuirEspacos.ts';
import { contagemPorEtapaVazia, type ContagemPorEtapa, type Etapa } from './etapas.ts';
import { contaNaGradePadrao, FUNCAO_LABELS, FUNCOES, isFuncaoEditorial } from './funcoes.ts';
import { objetivoDoConteudo, objetivoHerdadoDaSerie, pilarHerdadoDaSerie, type SerieClassificacao } from './herancaSerie.ts';
import { postItTemPauta } from './pautaConteudo.ts';
import { metaDoPeriodo, type MetaDoPeriodo } from './metaDoPeriodo.ts';
import { diasDePausa, type PausaEditorial } from './pausas.ts';
import { decisaoDoPeriodo } from './periodoEditorial.ts';
import { metasDoPeriodo, type ProporcaoFuncoes } from './proporcaoObjetivos.ts';
import { referenciaPublicacao } from './referenciaPublicacao.ts';
import { proporcaoDoPeriodo } from './vigencias.ts';
import { reservaPendente } from './reservaPendente.ts';

export type PeriodoGrade = {
  /** Inclusivo, `aaaa-mm-dd`. */
  inicio: string;
  /** Inclusivo, `aaaa-mm-dd`. */
  fim: string;
};

export type PilarContagem = {
  id: string;
  nome: string;
  ativo?: boolean;
};

export type PostItContagem = {
  id: string;
  date: string | null;
  texto: string;
  contentId: string | null;
  serieId?: string | null;
  pilarId?: string | null;
  objetivo?: FuncaoEditorial | string | null;
  pautaDefinida?: boolean | null;
};

/** O percentual antigo pode vir no objeto. A conta não lê esse campo. */
export type GradeCountSettings = {
  distribuicaoFuncoes?: Partial<Record<FuncaoEditorial, number>> | null;
  /** Proporção fixa por objetivo. A meta do período é ela × limite, salvo ajuste em `metas`. */
  proporcaoFuncoes?: ProporcaoFuncoes | null;
  preferencias?: Pick<
    PreferenciasGerais,
    'limiteSemanal' | 'reservaForaSeriesSemanal' | 'redeReferenciaId' | 'reservaProntos'
  > | null;
  periodos?: readonly DecisaoPeriodo[];
  /** Limite e proporção por semana. Sem linhas, valem os de hoje. */
  vigencias?: readonly VigenciaEditorial[] | null;
  limiteSemanal?: number | null;
  reservaForaSeriesSemanal?: number | null;
  ajustesSemana?: readonly AjusteSemana[];
  /** Pausas com data. Só as de publicação tiram dias da meta de conteúdos. */
  pausas?: readonly PausaEditorial[];
};

export type LinhaContagem = {
  id: string;
  rotulo: string;
  planejado: number;
  realizado: number;
  meta: number | null;
  previsto: number;
  comPauta: number;
  publicado: number;
};

export type ContagemObjetivo = {
  id: FuncaoEditorial;
  rotulo: string;
  meta: number | null;
  previsto: number;
  comPauta: number;
  publicado: number;
  /** Os previstos separados pela etapa de cada item. A soma é `previsto`. */
  porEtapa: ContagemPorEtapa;
};

/**
 * Lê o método gravado no período (a ficha ainda mostra essa escolha).
 * A meta geral e o teto não usam este valor: a conta é sempre por roteiro.
 */
export function metodoDoPeriodo(
  periodos: readonly DecisaoPeriodo[] | null | undefined,
  inicio: string,
  fim: string,
): MetodoCalculo {
  const lista = periodos ?? [];
  const exata = decisaoDoPeriodo(lista, inicio, fim);
  if (exata) return lerMetodoCalculo(exata.metodoCalculo);
  const contem = lista
    .filter(periodo => periodo.inicio <= inicio && periodo.fim >= fim)
    .sort((a, b) => diasInclusivos(a) - diasInclusivos(b))[0];
  return contem ? lerMetodoCalculo(contem.metodoCalculo) : METODO_CALCULO_PADRAO;
}

export type GradeCounts = {
  /** A meta geral é sempre por roteiro. O método gravado no período não entra nesta conta. */
  metodoCalculo: MetodoCalculo;
  /** Sempre `roteiro`: cada roteiro uma vez. O método gravado não troca isto para publicação. */
  unidade: 'roteiro' | 'publicacao';
  semanas: number;
  /** Limite semanal declarado. Não é a meta do período. */
  espacosPorSemana: number;
  /** Meta do período (absoluta, ajustes ou ritmo). Null quando não há — não vira 0. */
  totalMeta: number | null;
  limite: number | null;
  /** De onde veio o limite, a pausa descontada e o que ficou para revisar. */
  meta: MetaDoPeriodo;
  /** A janela de 4 semanas saiu da conta. Fica falso para quem ainda lê o campo. */
  gradePequena: boolean;
  periodo: PeriodoGrade;
  pilares: LinhaContagem[];
  funcoes: LinhaContagem[];
  objetivos: ContagemObjetivo[];
  somaPlanejado: number;
  previsto: number;
  comPauta: number;
  publicado: number;
  espacosLivres: number;
  /** Conteúdos (de Ideia em diante) sem objetivo. Post-it sem conteúdo não entra. */
  semObjetivo: number;
  /** Todos os previstos por etapa. */
  porEtapa: ContagemPorEtapa;
  /** Previstos sem objetivo, por etapa, incluindo post-it sem conteúdo. */
  semObjetivoPorEtapa: ContagemPorEtapa;
  /** Itens datados sem série. A reserva semanal não preenche vaga. */
  semSerie: number;
  reservaForaSeriesSemanal: number | null;
  /** Passou do limite. Os itens continuam na conta. Null se não há limite. */
  excesso: number | null;
  notaSoma: string | null;
  itens: GradeEntry[];
};

function diaValido(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parseISO(value).getTime());
}

function diasInclusivos(periodo: PeriodoGrade): number {
  if (!diaValido(periodo.inicio) || !diaValido(periodo.fim)) return 7;
  const dias = differenceInCalendarDays(parseISO(periodo.fim), parseISO(periodo.inicio)) + 1;
  return dias > 0 ? dias : 7;
}

export function distribuicaoFecha(
  distribuicao: Partial<Record<FuncaoEditorial, number>> | null | undefined,
): boolean {
  if (!distribuicao) return false;
  return percentuaisFechamEm100(percentuaisNaOrdem(distribuicao));
}

function dia(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match?.[1] ?? null;
}

function noPeriodo(data: string | null, periodo: PeriodoGrade): boolean {
  return Boolean(data && data >= periodo.inicio && data <= periodo.fim);
}

function numeroOuNull(valor: number | null | undefined): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : null;
}

function limiteSemanalDe(settings: GradeCountSettings): number | null {
  if (settings.preferencias && 'limiteSemanal' in settings.preferencias) {
    return numeroOuNull(settings.preferencias.limiteSemanal);
  }
  if ('limiteSemanal' in settings) return numeroOuNull(settings.limiteSemanal);
  return null;
}

function reservaForaDe(settings: GradeCountSettings): number | null {
  if (settings.preferencias && 'reservaForaSeriesSemanal' in settings.preferencias) {
    return numeroOuNull(settings.preferencias.reservaForaSeriesSemanal);
  }
  if ('reservaForaSeriesSemanal' in settings) return numeroOuNull(settings.reservaForaSeriesSemanal);
  return null;
}

function ajustesDe(settings: GradeCountSettings): AjusteSemana[] {
  const dosPeriodos = (settings.periodos ?? []).flatMap(periodo => periodo.ajustesSemana ?? []);
  return [...dosPeriodos, ...(settings.ajustesSemana ?? [])];
}

function objetivoDe(valor: FuncaoEditorial | string | null | undefined): FuncaoEditorial | null {
  return isFuncaoEditorial(valor) ? valor : null;
}

/** Post-it sem conteúdo: o pilar anotado vale; vazio sobe quadro → série, como no conteúdo. */
function pilarDoPostIt(postIt: PostItContagem, series: readonly SerieClassificacao[]): string | null {
  return postIt.pilarId?.trim() || pilarHerdadoDaSerie(postIt.serieId, series);
}

function objetivoDoPostIt(postIt: PostItContagem, series: readonly SerieClassificacao[]): FuncaoEditorial | null {
  return objetivoDe(postIt.objetivo) ?? objetivoHerdadoDaSerie(postIt.serieId, series);
}

type UnidadeContada = {
  publicado: boolean;
  etapa: Etapa;
};

type ItemContado = {
  entry: GradeEntry;
  temPauta: boolean;
  publicado: boolean;
  /**
   * O que este item soma na meta geral e no teto. Por roteiro, 1.
   * Repost do mesmo roteiro no período fica com a lista vazia.
   */
  unidades?: UnidadeContada[];
};

function itemDeEntrada(entry: GradeEntry, temPauta: boolean): ItemContado {
  return {
    entry: { ...entry, temPauta },
    temPauta,
    publicado: entry.realizada,
  };
}

/**
 * Ciclos datados no período: original (ciclo 1) e cada reaproveitamento.
 * Post-it ligado a um original não vira segundo item.
 * Post-it sem data não entra. Várias redes do mesmo ciclo já vêm agregadas na entrada.
 * Reserva pendente (post-it sem roteiro com o dia já passado) também não entra.
 */
function montarItens(
  entries: readonly GradeEntry[],
  postIts: readonly PostItContagem[],
  periodo: PeriodoGrade,
  series: readonly SerieClassificacao[],
  hoje: string,
): ItemContado[] {
  const originais = entries.filter(entry => entry.tipo === 'original');
  const reposts = entries.filter(entry => entry.tipo === 'repost');
  const porConteudo = new Map<string, GradeEntry>();
  for (const entry of originais) {
    if (!porConteudo.has(entry.contentId)) porConteudo.set(entry.contentId, entry);
  }

  const contados = new Set<string>();
  const itens: ItemContado[] = [];

  for (const entry of originais) {
    if (!entry.contaNaGrade || !noPeriodo(entry.data, periodo)) continue;
    if (contados.has(entry.contentId)) continue;
    contados.add(entry.contentId);
    itens.push(itemDeEntrada(entry, entry.temPauta === true));
  }

  for (const entry of reposts) {
    if (!entry.contaNaGrade || !noPeriodo(entry.data, periodo)) continue;
    itens.push(itemDeEntrada(entry, entry.temPauta === true));
  }

  for (const postIt of postIts) {
    if (!postIt.contentId || !contados.has(postIt.contentId)) continue;
    if (!postItTemPauta(postIt.texto, postIt.pautaDefinida)) continue;
    const item = itens.find(atual => atual.entry.contentId === postIt.contentId);
    if (!item) continue;
    item.temPauta = true;
    item.entry = { ...item.entry, temPauta: true };
  }

  const ligadosFora = new Map<string, PostItContagem[]>();
  const soltos: PostItContagem[] = [];
  for (const postIt of postIts) {
    const data = dia(postIt.date);
    if (!data || !noPeriodo(data, periodo)) continue;
    if (postIt.contentId && contados.has(postIt.contentId)) continue;
    if (reservaPendente({ contentId: postIt.contentId, date: data }, hoje)) continue;
    if (postIt.contentId) {
      const lista = ligadosFora.get(postIt.contentId) ?? [];
      lista.push({ ...postIt, date: data });
      ligadosFora.set(postIt.contentId, lista);
    } else {
      soltos.push({ ...postIt, date: data });
    }
  }

  for (const [contentId, lista] of ligadosFora) {
    const ordenados = [...lista].sort((esquerda, direita) => {
      const dataEsquerda = esquerda.date ?? '';
      const dataDireita = direita.date ?? '';
      if (dataEsquerda !== dataDireita) return dataEsquerda < dataDireita ? -1 : 1;
      return esquerda.id < direita.id ? -1 : esquerda.id > direita.id ? 1 : 0;
    });
    const escolhido = ordenados[0];
    const entry = porConteudo.get(contentId);
    if (entry && !entry.contaNaGrade) continue;
    const temPauta = ordenados.some(nota => postItTemPauta(nota.texto, nota.pautaDefinida)) || entry?.temPauta === true;
    const publicado = Boolean(entry?.realizada && noPeriodo(entry.data, periodo));
    // Conteúdo que sumiu da lista: o post-it volta a ser só planejamento.
    const etapa: Etapa = !entry ? 'planejamento' : publicado ? 'postado' : entry.etapa ?? 'roteiro';
    const sintetico: GradeEntry = {
      id: `post-it:${escolhido.id}`,
      contentId,
      tipo: 'original',
      data: escolhido.date,
      hora: null,
      contaNaGrade: true,
      // Com conteúdo ligado, vale a classificação do conteúdo, mesmo vazia.
      // A do post-it só vale enquanto ele é planejamento (conteúdo que sumiu da lista).
      pilarId: entry ? entry.pilarId : pilarDoPostIt(escolhido, series),
      serieId: entry ? entry.serieId : escolhido.serieId ?? null,
      funcao: entry ? entry.funcao : objetivoDoPostIt(escolhido, series),
      realizada: publicado,
      realizadaEm: publicado ? entry?.realizadaEm ?? null : null,
      temPauta,
      etapa,
      postItId: escolhido.id,
      ...(entry?.temporadaId ? { temporadaId: entry.temporadaId } : {}),
    };
    itens.push(itemDeEntrada(sintetico, temPauta));
  }

  for (const postIt of soltos) {
    const temPauta = postItTemPauta(postIt.texto, postIt.pautaDefinida);
    const sintetico: GradeEntry = {
      id: `post-it:${postIt.id}`,
      contentId: postIt.id,
      tipo: 'original',
      data: postIt.date,
      hora: null,
      contaNaGrade: true,
      pilarId: pilarDoPostIt(postIt, series),
      serieId: postIt.serieId ?? null,
      funcao: objetivoDoPostIt(postIt, series),
      realizada: false,
      realizadaEm: null,
      temPauta,
      etapa: 'planejamento',
      postItId: postIt.id,
    };
    itens.push(itemDeEntrada(sintetico, temPauta));
  }

  return itens;
}

/** As unidades do item: por roteiro, ele mesmo. */
function unidadesDe(item: ItemContado): UnidadeContada[] {
  return item.unidades ?? [{ publicado: item.publicado, etapa: etapaDoItem(item.entry) }];
}

function linhaDe(id: string, rotulo: string, grupo: readonly ItemContado[], meta: number | null): LinhaContagem {
  const contagem = contaGrupo(grupo);
  return {
    id,
    rotulo,
    planejado: contagem.previsto,
    realizado: contagem.publicado,
    meta,
    previsto: contagem.previsto,
    comPauta: contagem.comPauta,
    publicado: contagem.publicado,
  };
}

/** Publicado no período manda; sem etapa gravada, o item é um conteúdo em Roteiro. */
export function etapaDoItem(item: Pick<GradeEntry, 'etapa' | 'realizada'>): Etapa {
  if (item.realizada) return 'postado';
  return item.etapa ?? 'roteiro';
}

function contaGrupo(grupo: readonly ItemContado[]): {
  previsto: number;
  comPauta: number;
  publicado: number;
  porEtapa: ContagemPorEtapa;
} {
  let previsto = 0;
  let comPauta = 0;
  let publicado = 0;
  const porEtapa = contagemPorEtapaVazia();
  for (const item of grupo) {
    for (const unidade of unidadesDe(item)) {
      previsto += 1;
      if (item.temPauta || unidade.publicado) comPauta += 1;
      if (unidade.publicado) publicado += 1;
      porEtapa[unidade.etapa] += 1;
    }
  }
  return { previsto, comPauta, publicado, porEtapa };
}

/**
 * Por roteiro: cada roteiro conta uma vez no período. O repost do mesmo roteiro continua na lista,
 * mas não soma de novo; o repost de um roteiro que saiu em outro período conta uma vez aqui.
 */
function aplicarPorRoteiro(itens: readonly ItemContado[]): ItemContado[] {
  const ordenados = [...itens].sort((a, b) => {
    if (a.entry.tipo !== b.entry.tipo) return a.entry.tipo === 'original' ? -1 : 1;
    return (a.entry.data ?? '').localeCompare(b.entry.data ?? '');
  });
  const vistos = new Set<string>();
  const repetidos = new Set<ItemContado>();
  for (const item of ordenados) {
    if (vistos.has(item.entry.contentId)) repetidos.add(item);
    else vistos.add(item.entry.contentId);
  }
  return itens.map(item => (repetidos.has(item) ? { ...item, unidades: [] } : item));
}

/**
 * Conta o intervalo uma vez.
 * O limite é a meta do período (`metaDoPeriodo`): absoluta, ajustes das semanas, ritmo. Null continua null.
 * Excesso fica registrado e não apaga item.
 */
export function contarPeriodo({
  entries,
  pilares,
  settings,
  periodo,
  postIts = [],
  series = [],
  hoje,
}: {
  entries: readonly GradeEntry[];
  pilares: readonly PilarContagem[];
  settings: GradeCountSettings;
  periodo: PeriodoGrade;
  postIts?: readonly PostItContagem[];
  /** Para o post-it sem pilar ou objetivo herdar da série, como o conteúdo. */
  series?: readonly SerieClassificacao[];
  /** yyyy-MM-dd; padrão, hoje. */
  hoje?: string;
}): GradeCounts {
  const limiteSemanal = limiteSemanalDe(settings);
  const ajustesSemana = ajustesDe(settings);
  // Período vigente: ritmo de hoje (e a mudança agendada nas semanas futuras).
  // Período encerrado: cada semana com o limite que valia nela; mudar hoje não reescreve outubro.
  const decisao = decisaoDoPeriodo(settings.periodos ?? [], periodo.inicio, periodo.fim);
  const meta = metaDoPeriodo({
    periodo,
    limiteSemanal,
    vigencias: settings.vigencias,
    ajustesSemana,
    decisao,
    hoje,
    diasPausados: diasDePausa(settings.pausas ?? [], { tipo: 'publicacao' }, periodo),
  });
  const limite = meta.valor;
  const proporcao = proporcaoDoPeriodo({
    periodo,
    limiteSemanal,
    proporcaoAtual: settings.proporcaoFuncoes ?? null,
    vigencias: settings.vigencias,
    hoje,
  });
  const itens = montarItens(entries, postIts, periodo, series, hoje ?? format(new Date(), 'yyyy-MM-dd'));
  // Meta geral e teto são sempre por roteiro. O método gravado (publicacoes-v2) é ignorado.
  const contados = aplicarPorRoteiro(itens);

  let previsto = 0;
  let comPauta = 0;
  let publicado = 0;
  let espacosLivres = 0;
  let semObjetivo = 0;
  let semSerie = 0;
  const porEtapa = contagemPorEtapaVazia();
  const semObjetivoPorEtapa = contagemPorEtapaVazia();
  for (const item of contados) {
    for (const unidade of unidadesDe(item)) {
      previsto += 1;
      const etapa = unidade.etapa;
      if (item.temPauta || unidade.publicado) comPauta += 1;
      if (unidade.publicado) publicado += 1;
      if (!item.temPauta && !unidade.publicado) espacosLivres += 1;
      porEtapa[etapa] += 1;
      if (!item.entry.funcao) {
        semObjetivoPorEtapa[etapa] += 1;
        if (etapa !== 'planejamento') semObjetivo += 1;
      }
      if (!item.entry.serieId) semSerie += 1;
    }
  }

  const excesso = limite == null ? null : Math.max(0, previsto - limite);

  const metasDoIntervalo = metasDoPeriodo({
    limite,
    proporcao,
    ajustes: decisao?.metas,
  });
  const objetivos: ContagemObjetivo[] = FUNCOES.map(funcao => {
    const meta = metasDoIntervalo[funcao].meta;
    const grupo = contados.filter(item => item.entry.funcao === funcao);
    const contagem = contaGrupo(grupo);
    return {
      id: funcao,
      rotulo: FUNCAO_LABELS[funcao],
      meta,
      ...contagem,
    };
  });

  const porPilar = new Map<string, ItemContado[]>();
  for (const item of contados) {
    if (!item.entry.pilarId) continue;
    const lista = porPilar.get(item.entry.pilarId) ?? [];
    lista.push(item);
    porPilar.set(item.entry.pilarId, lista);
  }

  const pilaresContados = new Set<string>();
  const linhasPilar: LinhaContagem[] = pilares.map(pilar => {
    pilaresContados.add(pilar.id);
    return linhaDe(pilar.id, pilar.nome, porPilar.get(pilar.id) ?? [], null);
  });
  for (const [id, grupo] of porPilar) {
    if (pilaresContados.has(id)) continue;
    linhasPilar.push(linhaDe(id, id, grupo, null));
  }

  const dias = diasInclusivos(periodo);
  return {
    metodoCalculo: METODO_CALCULO_PADRAO,
    unidade: 'roteiro',
    semanas: Math.max(1, dias / 7),
    espacosPorSemana: limiteSemanal ?? 0,
    totalMeta: limite,
    limite,
    meta,
    gradePequena: false,
    periodo: { inicio: periodo.inicio, fim: periodo.fim },
    pilares: linhasPilar,
    funcoes: objetivos.map(objetivo => ({
      id: objetivo.id,
      rotulo: objetivo.rotulo,
      planejado: objetivo.previsto,
      realizado: objetivo.publicado,
      meta: objetivo.meta,
      previsto: objetivo.previsto,
      comPauta: objetivo.comPauta,
      publicado: objetivo.publicado,
    })),
    objetivos,
    somaPlanejado: previsto,
    previsto,
    comPauta,
    publicado,
    espacosLivres,
    semObjetivo,
    porEtapa,
    semObjetivoPorEtapa,
    semSerie,
    reservaForaSeriesSemanal: reservaForaDe(settings),
    excesso,
    notaSoma: excesso != null && excesso > 0
      ? `O período tem ${previsto} e o limite é ${limite}.`
      : null,
    itens: itens.map(item => item.entry),
  };
}

export const countGrade = contarPeriodo;

// ---------------------------------------------------------------------------
// Fase 2 (Seção 17): Janela móvel de 28 dias por função editorial
// ---------------------------------------------------------------------------

export type JanelaMovelContent = {
  id: string;
  status: string;
  deletedAt?: string | null;
  archivedAt?: string | null;
  versaoVigente?: boolean | null;
  contaNaGrade?: boolean | null;
  formatoVisual?: string | null;
  seriesId?: string | null;
  funcao?: FuncaoEditorial | null;
  funcaoOrigem?: string | null;
  classificacaoCongeladaEm?: string | null;
  publishDate?: string | null;
  postedAt?: string | null;
  redeReferenciaCongeladaId?: string | null;
  plataformas?: readonly ContentPlataforma[] | null;
};

export type JanelaMovelSettings = {
  proporcaoFuncoes?: ProporcaoFuncoes | null;
  redeReferenciaId?: string | null;
  preferencias?: {
    redeReferenciaId?: string | null;
  } | null;
};

export type DistribuicaoFuncaoValor = {
  quantidade: number;
  percentual: number;
};

export type DistribuicaoJanelaPorFuncao = {
  total: number;
  porFuncao: Record<FuncaoEditorial, DistribuicaoFuncaoValor>;
};

export type StatusTendencia28d = 'equilibrado' | 'abaixo' | 'acima' | 'sem-meta';

export type TendenciaFuncao28d = {
  funcao: FuncaoEditorial;
  rotulo: string;
  metaPercentual: number | null;
  realizadoQuantidade: number;
  realizadoPercentual: number;
  planejadoQuantidade: number;
  planejadoPercentual: number;
  /** Diferença em pontos percentuais: `realizadoPercentual - metaPercentual`. */
  desvioPercentual: number | null;
  status: StatusTendencia28d;
};

export type ResultadoJanelaMovel = {
  periodo: { inicio: string; fim: string; dias: number };
  planejado: DistribuicaoJanelaPorFuncao;
  realizado: DistribuicaoJanelaPorFuncao;
  tendencia28d: TendenciaFuncao28d[];
  semClassificacao: {
    planejado: number;
    realizado: number;
  };
};

const TOLERANCIA_TENDENCIA_PP = 5;

function montarMapaDistribuicao(
  contagens: Record<FuncaoEditorial, number>,
  totalClassificados: number,
): DistribuicaoJanelaPorFuncao {
  const porFuncao = {} as Record<FuncaoEditorial, DistribuicaoFuncaoValor>;
  for (const funcao of FUNCOES) {
    const quantidade = contagens[funcao];
    const percentual = totalClassificados > 0
      ? Math.round((quantidade / totalClassificados) * 1000) / 10
      : 0;
    porFuncao[funcao] = { quantidade, percentual };
  }
  return { total: totalClassificados, porFuncao };
}

function contagensVaziasPorFuncao(): Record<FuncaoEditorial, number> {
  return {
    atrair: 0,
    converter: 0,
    aprofundar: 0,
    comunidade: 0,
    acao: 0,
    reter: 0,
  };
}

/**
 * Calcula a distribuição por função editorial na janela móvel de `dias` (padrão: 28 dias)
 * encerrada em `hoje`, comparando com `settings.proporcaoFuncoes` sem alterar percentuais configurados.
 */
export function distribuicaoJanelaMovel(input: {
  contents: readonly JanelaMovelContent[];
  series?: readonly SerieClassificacao[];
  settings?: JanelaMovelSettings | null;
  hoje: string;
  dias?: number;
  /** Itens planejados/sugeridos extras (ex.: post-its ou sugestões de semanas anteriores na simulação). */
  itensExtras?: ReadonlyArray<{ data: string; funcao: FuncaoEditorial | null; publicado?: boolean }>;
}): ResultadoJanelaMovel {
  const dias = typeof input.dias === 'number' && Number.isFinite(input.dias) && input.dias >= 1
    ? Math.floor(input.dias)
    : 28;
  const fim = dia(input.hoje) ?? format(new Date(), 'yyyy-MM-dd');
  const inicio = format(subDays(parseISO(fim), dias - 1), 'yyyy-MM-dd');
  const periodo: PeriodoGrade = { inicio, fim };

  const series = input.series ?? [];
  const settings = input.settings ?? {};
  const redeReferenciaId =
    settings.preferencias?.redeReferenciaId ?? settings.redeReferenciaId ?? null;
  const proporcao = settings.proporcaoFuncoes ?? null;

  const contPlanejado = contagensVaziasPorFuncao();
  const contRealizado = contagensVaziasPorFuncao();
  let totalPlanejado = 0;
  let totalRealizado = 0;
  let semClassPlanejado = 0;
  let semClassRealizado = 0;

  for (const content of input.contents) {
    if (content.deletedAt || content.archivedAt) continue;
    if (content.versaoVigente === false) continue;
    if (content.contaNaGrade === false) continue;

    const funcao = objetivoDoConteudo(content, series);
    if (!contaNaGradePadrao(content.formatoVisual, funcao)) continue;

    const ref = referenciaPublicacao(content, { redeReferenciaId });
    if (ref.soEmOutrasRedes) continue;

    const publicado =
      ref.publicada
      || normalizeContentStatus(content.status) === CONTENT_STATUS.POSTADO
      || Boolean(content.postedAt);

    const dataItem = publicado
      ? (dia(ref.publicacao?.realizadaManualEm)
        ?? dia(ref.publicacao?.realizadaApiEm)
        ?? dia(content.postedAt)
        ?? ref.data
        ?? dia(content.publishDate))
      : (ref.data ?? dia(content.publishDate));

    if (!noPeriodo(dataItem, periodo)) continue;

    if (funcao) {
      contPlanejado[funcao] += 1;
      totalPlanejado += 1;
      if (publicado) {
        contRealizado[funcao] += 1;
        totalRealizado += 1;
      }
    } else {
      semClassPlanejado += 1;
      if (publicado) semClassRealizado += 1;
    }
  }

  for (const extra of input.itensExtras ?? []) {
    const dataItem = dia(extra.data);
    if (!noPeriodo(dataItem, periodo)) continue;
    if (extra.funcao) {
      contPlanejado[extra.funcao] += 1;
      totalPlanejado += 1;
      if (extra.publicado) {
        contRealizado[extra.funcao] += 1;
        totalRealizado += 1;
      }
    } else {
      semClassPlanejado += 1;
      if (extra.publicado) semClassRealizado += 1;
    }
  }

  const planejado = montarMapaDistribuicao(contPlanejado, totalPlanejado);
  const realizado = montarMapaDistribuicao(contRealizado, totalRealizado);
  // Em ciclos futuros ou quando ainda não há realizados na janela, orienta o desvio pelo planejado/sugerido acumulado.
  const usarPlanejadoNoDesvio = totalRealizado === 0 && totalPlanejado > 0;

  const tendencia28d: TendenciaFuncao28d[] = FUNCOES.map(funcao => {
    const metaRaw = proporcao?.[funcao];
    const metaPercentual = typeof metaRaw === 'number' && Number.isFinite(metaRaw) ? metaRaw : null;
    const real = realizado.porFuncao[funcao];
    const plan = planejado.porFuncao[funcao];
    const referenciaPct = usarPlanejadoNoDesvio ? plan.percentual : real.percentual;
    const desvioPercentual = metaPercentual != null
      ? Math.round((referenciaPct - metaPercentual) * 10) / 10
      : null;

    let status: StatusTendencia28d = 'sem-meta';
    if (desvioPercentual != null) {
      if (desvioPercentual < -TOLERANCIA_TENDENCIA_PP) status = 'abaixo';
      else if (desvioPercentual > TOLERANCIA_TENDENCIA_PP) status = 'acima';
      else status = 'equilibrado';
    }

    return {
      funcao,
      rotulo: FUNCAO_LABELS[funcao],
      metaPercentual,
      realizadoQuantidade: real.quantidade,
      realizadoPercentual: real.percentual,
      planejadoQuantidade: plan.quantidade,
      planejadoPercentual: plan.percentual,
      desvioPercentual,
      status,
    };
  });

  return {
    periodo: { inicio, fim, dias },
    planejado,
    realizado,
    tendencia28d,
    semClassificacao: {
      planejado: semClassPlanejado,
      realizado: semClassRealizado,
    },
  };
}
