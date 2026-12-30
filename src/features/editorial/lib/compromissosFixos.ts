/**
 * Motor puro de recorrências, regras diárias e compromissos fixos com projeção de vagas virtuais.
 * Compartilhado entre frontend e MCP.
 *
 * Regras:
 * - Suporta dias obrigatórios, preferenciais, opcionais e indisponíveis + min/desejado/max por dia.
 * - Suporta compromissos fixos em dias específicos ou qualquer dia disponível, semanal/quinzenal (com data de referência)/mensal.
 * - Projeta vagas virtuais reservadas sem criar Content fictício.
 * - Evita soma indevida de obrigações sobrepostas: 1 episódio numa terça-feira satisfaz simultaneamente
 *   a meta diária da terça, a série fixa das terças, a meta semanal, de formato e de plataforma.
 * - Metas específicas de formato (ex.: YouTube longo vs YouTube Shorts) não são satisfeitas por outro formato.
 */

export type TipoDiaSemana = 'obrigatorio' | 'preferencial' | 'opcional' | 'indisponivel';
export type ObrigatoriedadeCompromisso = 'obrigatorio' | 'preferencial' | 'opcional';
export type UnidadeCompromisso = 'semana' | 'quinzena' | 'mes' | 'bimestre' | 'trimestre' | 'semestre';
export type TipoVagaCompromisso = 'regular' | 'adicional';

export interface RegraDiaSemana {
  tipo: TipoDiaSemana;
  minimo?: number | null;
  desejado?: number | null;
  maximo?: number | null;
  /** Espaçamento mínimo opcional em horas entre publicações no mesmo dia. */
  espacamentoMinHoras?: number | null;
}

/** Mapa de dia da semana (0 = domingo .. 6 = sábado) para sua regra diária. */
export type RegrasDiasSemana = Partial<Record<0 | 1 | 2 | 3 | 4 | 5 | 6, RegraDiaSemana>>;

/** Regra diária segmentada por plataforma, formato e origem (exclusivo/republicação). */
export interface RegraDiariaEscopo {
  platformId?: string | null;
  formato?: string | null;
  origem?: 'todos' | 'exclusivo' | 'republicacao';
  dias: RegrasDiasSemana;
  espacamentoMinHoras?: number | null;
  preferirDiversidadeFuncao?: boolean;
  preferirDiversidadeTema?: boolean;
  preferirDiversidadeFormato?: boolean;
}

export interface CompromissoEditorial {
  id: string;
  nome: string;
  serieId?: string | null;
  pilarId?: string | null;
  platformId?: string | null;
  formato?: string | null;
  /** 0 = domingo .. 6 = sábado. Vazio/null = qualquer dia disponível. */
  diasSemana?: readonly number[] | null;
  frequenciaMinimo?: number | null;
  frequenciaVezes?: number | null;
  frequenciaMaximo?: number | null;
  frequenciaUnidade: UnidadeCompromisso;
  /** Data de referência (yyyy-MM-dd) para ciclos quinzenais (14 dias) — mantém alternância na virada do mês. */
  dataReferencia?: string | null;
  obrigatoriedade?: ObrigatoriedadeCompromisso;
  /** 'regular' ocupa vaga da grade regular; 'adicional' soma acima da grade regular (ex.: Branbran IG). */
  tipoVaga?: TipoVagaCompromisso;
  /** Se false, não consome a cota regular da família pai (ex.: Branbran IG não consome Descomplicando). */
  ocupaVagaFamilia?: boolean;
  ativo?: boolean;
}

export interface ItemNaGradeParaCompromisso {
  id: string;
  contentId?: string | null;
  data: string; // yyyy-MM-dd
  serieId?: string | null;
  /** Série pai caso seja episódio de um quadro (permite abater compromisso da série pai). */
  seriePaiId?: string | null;
  /** Caminho completo de IDs na árvore (família -> série -> quadro) para contagem compartilhada em 3 níveis. */
  caminhoSerieIds?: readonly string[];
  pilarId?: string | null;
  platformIds?: readonly string[];
  /** Formatos efetivos normalizados por publicação (ex.: 'video-longo', 'short', 'reels', 'carrossel'). */
  formatos?: readonly string[];
  /** Pares exatos plataforma+formato quando disponíveis. */
  destinos?: ReadonlyArray<{ platformId: string; formato?: string | null; publicationKind?: string | null }>;
}

export interface VagaVirtualCompromisso {
  id: string;
  compromissoId: string;
  nome: string;
  /** Data exata quando o compromisso tem dia fixo; null quando é "qualquer dia disponível" na janela. */
  data: string | null;
  janelaInicio: string;
  janelaFim: string;
  serieId: string | null;
  pilarId: string | null;
  platformId: string | null;
  formato: string | null;
  obrigatoriedade: ObrigatoriedadeCompromisso;
  tipoVaga: TipoVagaCompromisso;
  ocupaVagaFamilia: boolean;
  virtual: true;
}

export interface AvaliacaoDiaSemana {
  data: string;
  diaSemana: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  tipo: TipoDiaSemana;
  totalNoDia: number;
  minimo: number;
  desejado: number | null;
  maximo: number | null;
  atendido: boolean;
  faltamParaMinimo: number;
  excedeuMaximo: boolean;
}

function normFormato(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  if (v === 'youtube longo' || v === 'video longo' || v === 'vídeo longo' || v === 'video-longo') return 'video-longo';
  if (v === 'shorts' || v === 'youtube shorts' || v === 'short') return 'short';
  if (v === 'reels') return 'reels';
  if (v === 'carrossel') return 'carrossel';
  if (v === 'stories') return 'stories';
  return v;
}

function parseIsoUtc(iso: string): Date {
  return new Date(`${iso.slice(0, 10)}T12:00:00Z`);
}

function toIsoUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function diffDaysUtc(aIso: string, bIso: string): number {
  return Math.round((parseIsoUtc(bIso).getTime() - parseIsoUtc(aIso).getTime()) / 86_400_000);
}

export function listarDiasNoIntervalo(inicio: string, fim: string): string[] {
  const dias: string[] = [];
  const cur = parseIsoUtc(inicio);
  const end = parseIsoUtc(fim);
  while (cur.getTime() <= end.getTime()) {
    dias.push(toIsoUtc(cur));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dias;
}

/** Verifica se um dia pertence à semana ativa de um ciclo quinzenal ancorado em `dataReferencia` (cruza virada de mês). */
export function diaNaSemanaAtivaQuinzena(dataIso: string, dataReferencia: string): boolean {
  const diff = diffDaysUtc(dataReferencia, dataIso);
  // Agrupa em blocos de 7 dias a partir da semana da data de referência (semana 0 = ativa, 1 = folga, 2 = ativa...)
  const semanaIndex = Math.floor(diff / 7);
  return ((semanaIndex % 2) + 2) % 2 === 0;
}

/** Verifica se um compromisso está ativo na janela (respeitando alternância quinzenal). */
export function compromissoAtivoNaJanela(
  comp: CompromissoEditorial,
  inicio: string,
  fim: string,
): boolean {
  if (comp.ativo === false) return false;
  if (comp.frequenciaUnidade === 'quinzena' && comp.dataReferencia) {
    const dias = listarDiasNoIntervalo(inicio, fim);
    return dias.some(d => diaNaSemanaAtivaQuinzena(d, comp.dataReferencia!));
  }
  return true;
}

/** Monta o item normalizado da grade com árvore de séries + destinos/plataformas para checagem de compromissos. */
export function montarItemParaCompromisso(input: {
  id: string;
  contentId?: string | null;
  data: string;
  serieId?: string | null;
  pilarId?: string | null;
  formatoVisual?: string | null;
  series?: ReadonlyArray<{ id: string; parentId?: string | null }>;
  plataformas?: ReadonlyArray<{
    platformId: string;
    formatoPublicacao?: string | null;
    publicationKind?: string | null;
    status?: string | null;
    contaNaGrade?: boolean | null;
  }>;
}): ItemNaGradeParaCompromisso {
  const seriePorId = new Map((input.series ?? []).map(s => [s.id, s]));
  const caminhoSerieIds: string[] = [];
  let cursor = input.serieId ?? null;
  const visitados = new Set<string>();
  while (cursor && !visitados.has(cursor)) {
    visitados.add(cursor);
    caminhoSerieIds.push(cursor);
    cursor = seriePorId.get(cursor)?.parentId ?? null;
  }
  const seriePaiId = caminhoSerieIds.length > 1 ? caminhoSerieIds[1] : null;
  const ativas = (input.plataformas ?? []).filter(
    p => p.status !== 'nao_publicada' && p.status !== 'removida' && p.publicationKind !== 'teste',
  );
  const destinos = ativas.map(p => ({
    platformId: p.platformId,
    formato: p.formatoPublicacao ?? input.formatoVisual ?? null,
    publicationKind: p.publicationKind ?? null,
  }));
  return {
    id: input.id,
    contentId: input.contentId ?? null,
    data: input.data.slice(0, 10),
    serieId: input.serieId ?? null,
    seriePaiId,
    caminhoSerieIds,
    pilarId: input.pilarId ?? null,
    platformIds: [...new Set(ativas.map(p => p.platformId))],
    formatos: input.formatoVisual ? [input.formatoVisual] : [],
    destinos,
  };
}

/** Verifica se um item da grade satisfaz os critérios de série/pilar/plataforma/formato de um compromisso. */
export function itemSatisfazCompromisso(
  item: ItemNaGradeParaCompromisso,
  comp: CompromissoEditorial,
): boolean {
  if (comp.serieId) {
    const bateSerie = item.serieId === comp.serieId
      || item.seriePaiId === comp.serieId
      || (item.caminhoSerieIds ?? []).includes(comp.serieId);
    if (!bateSerie) return false;
  }
  if (comp.pilarId && item.pilarId !== comp.pilarId) {
    return false;
  }
  const formatoAlvo = normFormato(comp.formato);

  if (comp.platformId && formatoAlvo) {
    if (item.destinos && item.destinos.length > 0) {
      return item.destinos.some(d =>
        d.publicationKind !== 'teste'
        && d.platformId === comp.platformId
        && normFormato(d.formato) === formatoAlvo,
      );
    }
    const temPlat = (item.platformIds ?? []).includes(comp.platformId);
    const temFmt = (item.formatos ?? []).map(normFormato).includes(formatoAlvo);
    return temPlat && temFmt;
  }

  if (comp.platformId) {
    if (item.destinos && item.destinos.length > 0) {
      return item.destinos.some(d => d.publicationKind !== 'teste' && d.platformId === comp.platformId);
    }
    return (item.platformIds ?? []).includes(comp.platformId);
  }

  if (formatoAlvo) {
    const formatosItem = [
      ...(item.formatos ?? []),
      ...(item.destinos ?? []).filter(d => d.publicationKind !== 'teste').map(d => d.formato ?? ''),
    ].map(normFormato);
    return formatosItem.includes(formatoAlvo);
  }

  return true;
}

/**
 * Projeta vagas virtuais reservadas para compromissos fixos no intervalo sem criar conteúdos fictícios.
 * Um mesmo conteúdo pode satisfazer simultaneamente vários compromissos compatíveis (sem soma indevida).
 */
export function projetarVagasCompromissos(input: {
  compromissos: readonly CompromissoEditorial[];
  itensNaGrade: readonly ItemNaGradeParaCompromisso[];
  inicio: string;
  fim: string;
}): VagaVirtualCompromisso[] {
  const dias = listarDiasNoIntervalo(input.inicio, input.fim);
  const vagas: VagaVirtualCompromisso[] = [];

  for (const comp of input.compromissos) {
    if (comp.ativo === false) continue;
    const obrigatoriedade = comp.obrigatoriedade ?? 'obrigatorio';
    const tipoVaga: TipoVagaCompromisso = comp.tipoVaga ?? 'regular';
    const ocupaVagaFamilia = comp.ocupaVagaFamilia !== false;
    const diasFixos = (comp.diasSemana ?? []).filter(d => d >= 0 && d <= 6);

    if (diasFixos.length > 0) {
      for (const dia of dias) {
        const dow = parseIsoUtc(dia).getUTCDay();
        if (!diasFixos.includes(dow)) continue;
        if (comp.frequenciaUnidade === 'quinzena' && comp.dataReferencia) {
          if (!diaNaSemanaAtivaQuinzena(dia, comp.dataReferencia)) continue;
        }
        const jaAtendido = input.itensNaGrade.some(
          item => item.data.slice(0, 10) === dia && itemSatisfazCompromisso(item, comp),
        );
        if (!jaAtendido) {
          vagas.push({
            id: `vaga:${comp.id}:${dia}`,
            compromissoId: comp.id,
            nome: comp.nome,
            data: dia,
            janelaInicio: dia,
            janelaFim: dia,
            serieId: comp.serieId ?? null,
            pilarId: comp.pilarId ?? null,
            platformId: comp.platformId ?? null,
            formato: comp.formato ?? null,
            obrigatoriedade,
            tipoVaga,
            ocupaVagaFamilia,
            virtual: true,
          });
        }
      }
      continue;
    }

    // Compromisso sem dia específico ("qualquer dia disponível" na janela)
    const metaJanela = comp.frequenciaVezes ?? comp.frequenciaMinimo ?? 1;
    if (comp.frequenciaUnidade === 'quinzena' && comp.dataReferencia) {
      // Só projeta se houver pelo menos 1 dia da semana ativa dentro do intervalo
      const temDiaAtivo = dias.some(d => diaNaSemanaAtivaQuinzena(d, comp.dataReferencia!));
      if (!temDiaAtivo) continue;
    }

    const atendidos = new Set<string>();
    for (const item of input.itensNaGrade) {
      const d = item.data.slice(0, 10);
      if (d < input.inicio || d > input.fim) continue;
      if (itemSatisfazCompromisso(item, comp)) {
        atendidos.add(item.contentId ?? item.id);
      }
    }

    const faltam = Math.max(0, metaJanela - atendidos.size);
    for (let i = 0; i < faltam; i += 1) {
      vagas.push({
        id: `vaga:${comp.id}:${input.inicio}:${i + 1}`,
        compromissoId: comp.id,
        nome: comp.nome,
        data: null,
        janelaInicio: input.inicio,
        janelaFim: input.fim,
        serieId: comp.serieId ?? null,
        pilarId: comp.pilarId ?? null,
        platformId: comp.platformId ?? null,
        formato: comp.formato ?? null,
        obrigatoriedade,
        tipoVaga,
        ocupaVagaFamilia,
        virtual: true,
      });
    }
  }

  return vagas;
}

/**
 * Avalia regras diárias (obrigatório/preferencial/opcional/indisponível + min/desejado/max)
 * considerando itens reais + vagas virtuais sem somar obrigações sobrepostas.
 */
export function avaliarRegrasDiarias(input: {
  inicio: string;
  fim: string;
  regras: RegrasDiasSemana;
  itensNaGrade: readonly ItemNaGradeParaCompromisso[];
}): AvaliacaoDiaSemana[] {
  const dias = listarDiasNoIntervalo(input.inicio, input.fim);
  return dias.map(data => {
    const dow = parseIsoUtc(data).getUTCDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6;
    const regra = input.regras[dow];
    const tipo: TipoDiaSemana = regra?.tipo ?? 'opcional';
    const minimo = tipo === 'obrigatorio' ? Math.max(1, regra?.minimo ?? 1) : (regra?.minimo ?? 0);
    const desejado = regra?.desejado ?? null;
    const maximo = tipo === 'indisponivel' ? 0 : (regra?.maximo ?? null);

    // Deduplica por contentId/id no dia (1 conteúdo atende a meta do dia uma vez)
    const unicosNoDia = new Set(
      input.itensNaGrade
        .filter(item => item.data.slice(0, 10) === data)
        .map(item => item.contentId ?? item.id),
    );
    const totalNoDia = unicosNoDia.size;
    const faltamParaMinimo = Math.max(0, minimo - totalNoDia);
    const excedeuMaximo = maximo != null && totalNoDia > maximo;

    return {
      data,
      diaSemana: dow,
      tipo,
      totalNoDia,
      minimo,
      desejado,
      maximo,
      atendido: faltamParaMinimo === 0 && !excedeuMaximo,
      faltamParaMinimo,
      excedeuMaximo,
    };
  });
}
