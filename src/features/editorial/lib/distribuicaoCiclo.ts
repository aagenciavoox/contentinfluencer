import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { caminhoDaSerie } from './serieArvore.ts';
import { resolverAssuntosDoConteudo, type RelacaoTema, type TemaNoGrafo } from './diversidadeTematica.ts';

/**
 * Motor puro de Distribuição Editorial Permanente por Ciclos (ex.: 28 dias encadeados)
 * e Presenças Editoriais Transversais (ex.: tema Biblioteca / Cantinho de leitura).
 * Compartilhado entre frontend e MCP.
 */

export type ModoCiclo = 'encadeado' | 'movel';
export type TipoVagaCiclo = 'regular' | 'adicional' | 'transversal';
export type AlvoTipoCiclo = 'familia' | 'serie' | 'quadro' | 'pilar' | 'independentes' | 'tema' | 'otica';

export interface RegraDistribuicaoCiclo {
  id: string;
  nome: string;
  ativo?: boolean;
  modoCiclo: ModoCiclo;
  periodoDias: number; // padrão 28
  dataAncora: string; // yyyy-MM-dd (ex.: '2026-12-28')
  vigenteDesde?: string | null;
  vigenteAte?: string | null;
  platformId?: string | null;
  formato?: string | null;
  origemPublicacao?: 'todos' | 'exclusivo' | 'republicacao';
  alvoTipo: AlvoTipoCiclo;
  alvoId?: string | null;
  excluirSeriesIds?: readonly string[];
  incluirSeriesIds?: readonly string[];
  minimo?: number | null;
  desejado?: number | null;
  maximo?: number | null;
  /** Limite/espaçamento semanal opcional (para transversais sem valor, calcula ceil(desejado / semanas) para evitar concentração). */
  maxPorSemana?: number | null;
  tipoVaga: TipoVagaCiclo;
  rotacaoFilhos?: boolean;
  observacoes?: string | null;
}

export interface JanelaCicloResolvida {
  inicio: string;
  fim: string;
  indiceCiclo: number;
  diaNoCiclo: number;
  semanaNoCiclo: number;
  totalSemanas: number;
  semanasRestantes: number;
}

export interface ItemParaCiclo {
  id: string;
  contentId?: string | null;
  data: string; // yyyy-MM-dd
  serieId?: string | null;
  pilarId?: string | null;
  formatoVisual?: string | null;
  oticaIds?: readonly string[];
  temaIds?: readonly string[];
  platformIds?: readonly string[];
  destinos?: ReadonlyArray<{
    platformId: string;
    formato?: string | null;
    origem?: 'exclusivo' | 'republicacao' | 'teste' | 'original-multidestino' | null;
    publicationKind?: string | null;
  }>;
  estado: 'publicado' | 'confirmado' | 'planejado' | 'sugerido';
}

export type StatusRegraCiclo =
  | 'abaixo-minimo'
  | 'em-andamento'
  | 'atingido'
  | 'acima-maximo';

export interface AvaliacaoRegraCiclo {
  regraId: string;
  nome: string;
  alvoTipo: AlvoTipoCiclo;
  alvoId: string | null;
  tipoVaga: TipoVagaCiclo;
  transversal: boolean;
  janela: JanelaCicloResolvida;
  minimo: number | null;
  desejado: number | null;
  desejadoAjustado: number | null;
  maximo: number | null;
  cumprido: number;
  cumpridoNaSemana: number;
  limiteSemanal: number | null;
  atingiuLimiteSemanal: boolean;
  realizado: number;
  confirmado: number;
  planejado: number;
  sugerido: number;
  faltamNoCiclo: number;
  alvoSemanaAtual: number;
  atingiuMinimo: boolean;
  atingiuDesejado: boolean;
  atingiuMaximo: boolean;
  status: StatusRegraCiclo;
}

export interface ResumoDistribuicaoCiclo {
  dataReferencia: string;
  janelaPrincipal: JanelaCicloResolvida | null;
  regras: AvaliacaoRegraCiclo[];
  totais: {
    regularesMeta: number;
    regularesCumprido: number;
    adicionaisMeta: number;
    adicionaisCumprido: number;
    transversaisTotal: number;
    transversaisAtendidas: number;
  };
}

function normFmt(v: string | null | undefined): string | null {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  if (s === 'reel' || s === 'reels') return 'reels';
  if (s === 'short' || s === 'shorts' || s === 'youtube shorts') return 'short';
  if (s === 'video longo' || s === 'vídeo longo' || s === 'video-longo' || s === 'youtube longo') return 'video-longo';
  if (s === 'carrossel') return 'carrossel';
  if (s === 'stories' || s === 'story') return 'stories';
  return s;
}

export function regraCicloVigenteNaData(regra: RegraDistribuicaoCiclo, dataIso: string): boolean {
  if (regra.ativo === false) return false;
  const d = dataIso.slice(0, 10);
  if (regra.vigenteDesde && d < regra.vigenteDesde.slice(0, 10)) return false;
  if (regra.vigenteAte && d > regra.vigenteAte.slice(0, 10)) return false;
  return true;
}

/**
 * Resolve a janela de ciclo (ex.: 28 dias encadeados a partir de `dataAncora`, ou janela móvel de N dias).
 * Renova automaticamente a cada `periodoDias` sem necessidade de recadastro manual.
 */
export function resolverJanelaDoCiclo(
  dataRef: string,
  regra: Pick<RegraDistribuicaoCiclo, 'modoCiclo' | 'periodoDias' | 'dataAncora'>,
): JanelaCicloResolvida {
  const ref = dataRef.slice(0, 10);
  const periodo = Math.max(7, Math.trunc(regra.periodoDias || 28));
  const totalSemanas = Math.max(1, Math.round(periodo / 7));

  if (regra.modoCiclo === 'movel') {
    const fimDate = parseISO(ref);
    const iniDate = addDays(fimDate, -(periodo - 1));
    return {
      inicio: format(iniDate, 'yyyy-MM-dd'),
      fim: ref,
      indiceCiclo: 0,
      diaNoCiclo: periodo,
      semanaNoCiclo: totalSemanas,
      totalSemanas,
      semanasRestantes: 1,
    };
  }

  const ancora = (regra.dataAncora || '2026-12-28').slice(0, 10);
  const diff = differenceInCalendarDays(parseISO(ref), parseISO(ancora));
  const indiceCiclo = Math.floor(diff / periodo);
  const inicioDate = addDays(parseISO(ancora), indiceCiclo * periodo);
  const fimDate = addDays(inicioDate, periodo - 1);
  const diaNoCiclo = Math.max(1, Math.min(periodo, differenceInCalendarDays(parseISO(ref), inicioDate) + 1));
  const semanaNoCiclo = Math.max(1, Math.min(totalSemanas, Math.ceil(diaNoCiclo / 7)));
  const semanasRestantes = Math.max(1, totalSemanas - semanaNoCiclo + 1);

  return {
    inicio: format(inicioDate, 'yyyy-MM-dd'),
    fim: format(fimDate, 'yyyy-MM-dd'),
    indiceCiclo,
    diaNoCiclo,
    semanaNoCiclo,
    totalSemanas,
    semanasRestantes,
  };
}

/**
 * Verifica se um item atende a uma regra de distribuição de ciclo ou presença transversal.
 * Respeita `excluirSeriesIds` (ex.: Descomplicando excluindo Branbran), `incluirSeriesIds`,
 * hierarquia família -> série -> quadro, plataforma, formato, origem e grafo de temas.
 */
export function itemAtendeRegraCiclo(
  item: ItemParaCiclo,
  regra: RegraDistribuicaoCiclo,
  ctx: {
    series?: ReadonlyArray<{ id: string; parentId?: string | null; name?: string }>;
    temas?: readonly TemaNoGrafo[];
    relacoesTemas?: readonly RelacaoTema[];
  } = {},
): boolean {
  const series = ctx.series ?? [];
  const caminhoIds = item.serieId
    ? caminhoDaSerie(item.serieId, series.map(s => ({ id: s.id, parentId: s.parentId ?? null }))).map(n => n.id)
    : [];

  // Exclusão explícita (ex.: "Descomplicando, exceto Branbran")
  const excluidas = new Set(regra.excluirSeriesIds ?? []);
  if (excluidas.size > 0 && caminhoIds.some(id => excluidas.has(id))) {
    return false;
  }

  // Filtro de plataforma, formato e origem
  const fmtAlvo = normFmt(regra.formato);
  const origemAlvo = regra.origemPublicacao ?? 'todos';
  const destinosAtivos = (item.destinos ?? []).filter(d => d.publicationKind !== 'teste');

  if (regra.platformId || fmtAlvo || origemAlvo !== 'todos') {
    if (destinosAtivos.length > 0) {
      const bateDestino = destinosAtivos.some(d => {
        if (regra.platformId && d.platformId !== regra.platformId) return false;
        if (fmtAlvo && normFmt(d.formato ?? item.formatoVisual) !== fmtAlvo) return false;
        if (origemAlvo === 'exclusivo' && d.origem !== 'exclusivo') return false;
        if (origemAlvo === 'republicacao' && d.origem !== 'republicacao') return false;
        return true;
      });
      if (!bateDestino) return false;
    } else {
      if (regra.platformId && !(item.platformIds ?? []).includes(regra.platformId)) return false;
      if (fmtAlvo && normFmt(item.formatoVisual) !== fmtAlvo) return false;
    }
  }

  // Inclusão explícita de séries
  const incluidas = regra.incluirSeriesIds ?? [];
  if (incluidas.length > 0 && caminhoIds.some(id => incluidas.includes(id))) {
    return true;
  }

  switch (regra.alvoTipo) {
    case 'independentes':
      return !item.serieId;
    case 'pilar':
      return Boolean(regra.alvoId) && item.pilarId === regra.alvoId;
    case 'familia':
    case 'serie':
    case 'quadro':
      return Boolean(regra.alvoId) && caminhoIds.includes(regra.alvoId!);
    case 'otica':
      return Boolean(regra.alvoId) && (item.oticaIds ?? []).includes(regra.alvoId!);
    case 'tema': {
      if (!regra.alvoId) return false;
      if ((item.temaIds ?? []).includes(regra.alvoId)) return true;
      if ((ctx.temas?.length ?? 0) > 0 && (ctx.relacoesTemas?.length ?? 0) > 0) {
        const assuntos = resolverAssuntosDoConteudo({
          conteudo: { id: item.id, data: item.data, temaIds: item.temaIds ?? [] },
          temas: ctx.temas ?? [],
          relacoes: ctx.relacoesTemas ?? [],
          obras: [],
        });
        return assuntos.some(a => a.chave === `tema:${regra.alvoId}`);
      }
      return false;
    }
    default:
      return false;
  }
}

/**
 * Avalia todas as regras vigentes no ciclo da data de referência, calculando compensação intra-ciclo
 * (ex.: meta 7 em 4 semanas -> 2, 2, 2, 1) e ajuste proporcional quando há semana de recuperação.
 */
export function avaliarDistribuicaoCiclo(input: {
  regras: readonly RegraDistribuicaoCiclo[];
  itens: readonly ItemParaCiclo[];
  dataReferencia: string;
  series?: ReadonlyArray<{ id: string; parentId?: string | null; name?: string }>;
  temas?: readonly TemaNoGrafo[];
  relacoesTemas?: readonly RelacaoTema[];
  /** Fator de disponibilidade do ciclo (1.0 normal; <1 quando há semana de recuperação sem gerar dívida). */
  fatorDisponibilidadeCiclo?: number;
}): ResumoDistribuicaoCiclo {
  const ref = input.dataReferencia.slice(0, 10);
  const fator = typeof input.fatorDisponibilidadeCiclo === 'number' && input.fatorDisponibilidadeCiclo > 0
    ? input.fatorDisponibilidadeCiclo
    : 1;

  const vigentes = input.regras.filter(r => regraCicloVigenteNaData(r, ref));
  const avaliacoes: AvaliacaoRegraCiclo[] = [];

  for (const regra of vigentes) {
    const janela = resolverJanelaDoCiclo(ref, regra);
    const semanaIni = format(addDays(parseISO(janela.inicio), (janela.semanaNoCiclo - 1) * 7), 'yyyy-MM-dd');
    const semanaFim = format(addDays(parseISO(semanaIni), 6), 'yyyy-MM-dd');
    const vistos = new Set<string>();
    const vistosSemana = new Set<string>();
    let realizado = 0;
    let confirmado = 0;
    let planejado = 0;
    let sugerido = 0;

    for (const item of input.itens) {
      const d = item.data.slice(0, 10);
      if (d < janela.inicio || d > janela.fim) continue;
      const chave = item.contentId ?? item.id;
      if (vistos.has(chave)) continue;
      if (!itemAtendeRegraCiclo(item, regra, {
        series: input.series,
        temas: input.temas,
        relacoesTemas: input.relacoesTemas,
      })) continue;

      vistos.add(chave);
      if (d >= semanaIni && d <= semanaFim) vistosSemana.add(chave);
      if (item.estado === 'publicado') realizado += 1;
      else if (item.estado === 'confirmado') confirmado += 1;
      else if (item.estado === 'planejado') planejado += 1;
      else sugerido += 1;
    }

    const cumprido = vistos.size;
    const cumpridoNaSemana = vistosSemana.size;
    const minimo = regra.minimo ?? null;
    const desejado = regra.desejado ?? null;
    const maximo = regra.maximo ?? null;
    const desejadoAjustado = desejado != null
      ? Math.max(minimo != null && fator >= 0.8 ? minimo : 0, Math.round(desejado * fator))
      : null;

    const alvoEfetivo = desejadoAjustado ?? minimo ?? 0;
    const faltamNoCiclo = Math.max(0, alvoEfetivo - cumprido);
    // Para presenças transversais sem maxPorSemana explícito, distribui uniformemente (ex.: 4 em 28d => 1/sem)
    const limiteSemanal = regra.maxPorSemana != null
      ? regra.maxPorSemana
      : (regra.tipoVaga === 'transversal' && alvoEfetivo > 0
        ? Math.max(1, Math.ceil(alvoEfetivo / Math.max(1, janela.totalSemanas)))
        : null);
    const atingiuLimiteSemanal = limiteSemanal != null && cumpridoNaSemana >= limiteSemanal;

    // Distribui o saldo restante pelas semanas restantes sem concentrar tudo na última semana
    const alvoSemanaBruto = faltamNoCiclo > 0
      ? Math.ceil(faltamNoCiclo / Math.max(1, janela.semanasRestantes))
      : 0;
    const alvoSemanaAtual = limiteSemanal != null
      ? Math.max(0, Math.min(alvoSemanaBruto, limiteSemanal - cumpridoNaSemana))
      : alvoSemanaBruto;

    const atingiuMinimo = minimo == null || cumprido >= Math.round(minimo * fator);
    const atingiuDesejado = desejadoAjustado == null || cumprido >= desejadoAjustado;
    const atingiuMaximo = maximo != null && cumprido >= maximo;

    let status: StatusRegraCiclo = 'em-andamento';
    if (maximo != null && cumprido > maximo) status = 'acima-maximo';
    else if (atingiuDesejado && alvoEfetivo > 0) status = 'atingido';
    else if (!atingiuMinimo && janela.semanasRestantes === 1) status = 'abaixo-minimo';

    avaliacoes.push({
      regraId: regra.id,
      nome: regra.nome,
      alvoTipo: regra.alvoTipo,
      alvoId: regra.alvoId ?? null,
      tipoVaga: regra.tipoVaga,
      transversal: regra.tipoVaga === 'transversal',
      janela,
      minimo,
      desejado,
      desejadoAjustado,
      maximo,
      cumprido,
      cumpridoNaSemana,
      limiteSemanal,
      atingiuLimiteSemanal,
      realizado,
      confirmado,
      planejado,
      sugerido,
      faltamNoCiclo,
      alvoSemanaAtual,
      atingiuMinimo,
      atingiuDesejado,
      atingiuMaximo,
      status,
    });
  }

  const regulares = avaliacoes.filter(a => a.tipoVaga === 'regular');
  const adicionais = avaliacoes.filter(a => a.tipoVaga === 'adicional');
  const transversais = avaliacoes.filter(a => a.tipoVaga === 'transversal');

  return {
    dataReferencia: ref,
    janelaPrincipal: avaliacoes[0]?.janela ?? null,
    regras: avaliacoes,
    totais: {
      regularesMeta: regulares.reduce((acc, r) => acc + (r.desejadoAjustado ?? r.minimo ?? 0), 0),
      regularesCumprido: regulares.reduce((acc, r) => acc + r.cumprido, 0),
      adicionaisMeta: adicionais.reduce((acc, r) => acc + (r.desejadoAjustado ?? r.minimo ?? 0), 0),
      adicionaisCumprido: adicionais.reduce((acc, r) => acc + r.cumprido, 0),
      transversaisTotal: transversais.length,
      transversaisAtendidas: transversais.filter(t => t.atingiuDesejado || t.cumprido > 0).length,
    },
  };
}
