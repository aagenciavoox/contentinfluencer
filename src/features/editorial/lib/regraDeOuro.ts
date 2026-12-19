import { raizSemTipoEhFamilia, type SerieNo } from './serieArvore.ts';
import type { UnidadeDaMeta } from './metaDaOnda.ts';
import { lerFrequencia, type FaixaFrequencia } from './frequenciaSerie.ts';
import {
  modoDaSerie,
  situacaoDaSerie,
  situacaoEfetiva,
  type EstadoEditorial,
  type ModoParticipacao,
  type SituacaoSerie,
} from './estadoEditorial.ts';
import { intervaloTodoPausado, type PausaEditorial } from './pausas.ts';

/**
 * Regra de Ouro do plano: cada série consome no máximo N episódios por semana.
 * N é escolhido pela pessoa em Editorial › Geral ("Limite por série"); sem nada gravado, 1.
 * Quadro é sob demanda: não tem meta, não entra na conta da série nem da família
 * e não soma no teto da semana. Os números gravados no banco ficam como estão; só a conta muda.
 *
 * - Série, wave da série e meta da série numa conta ou formato: até N por semana.
 * - Janela maior que a semana: até N por semana inteira da janela
 *   (com N = 1: 14 dias = 2, mês = 4, bimestre = 8, trimestre = 13, semestre = 26).
 * - Família é só pasta visual: não tem meta, não entra no teto e não ocupa vaga.
 */

/** Limite por série sem nada gravado: 1 episódio por semana. */
export const LIMITE_REGRA_DE_OURO_PADRAO = 1;
/** Maior limite por série que a pessoa pode escolher (um por dia da semana). */
export const LIMITE_REGRA_DE_OURO_MAXIMO = 7;

/** Inteiro entre 1 e o máximo; qualquer outra coisa é null. */
export function normalizarLimiteDaRegraDeOuro(valor: unknown): number | null {
  if (typeof valor !== 'number' || !Number.isInteger(valor)) return null;
  return valor >= 1 && valor <= LIMITE_REGRA_DE_OURO_MAXIMO ? valor : null;
}

/**
 * Chave do limite por série no jsonb `editorial_conta.avisos` (mesmo lugar do limite do mesmo quadro,
 * sem coluna nova). Sem valor gravado, vale o padrão.
 */
export const CHAVE_LIMITE_REGRA_DE_OURO = 'regra-de-ouro-limite';

/** Limite por série lido do jsonb dos avisos como veio do banco. Ausente ou inválido: padrão. */
export function limiteDaRegraNosAvisos(avisos: unknown): number {
  if (!avisos || typeof avisos !== 'object' || Array.isArray(avisos)) return LIMITE_REGRA_DE_OURO_PADRAO;
  return normalizarLimiteDaRegraDeOuro((avisos as Record<string, unknown>)[CHAVE_LIMITE_REGRA_DE_OURO]) ?? LIMITE_REGRA_DE_OURO_PADRAO;
}

/** Quantas semanas inteiras cada janela da meta tem. Com limite N, o teto da janela é N × este número. */
export const MAXIMO_DA_REGRA_DE_OURO: Record<UnidadeDaMeta, number> = {
  semana: 1,
  quinzena: 2,
  mes: 4,
  bimestre: 8,
  trimestre: 13,
  semestre: 26,
};

function ehUnidadeDaMeta(valor: unknown): valor is UnidadeDaMeta {
  return typeof valor === 'string' && Object.prototype.hasOwnProperty.call(MAXIMO_DA_REGRA_DE_OURO, valor);
}

type TipoNaArvore = 'familia' | 'serie' | 'quadro';

export type NoDaRegra = SerieNo & {
  tipoAgrupamento?: TipoNaArvore | null;
  usaTemporadas?: boolean | null;
  ativa?: boolean | null;
  status?: 'rascunho' | 'ativa' | 'pausada' | 'arquivada' | null;
};

/**
 * Tipo escolhido; sem escolha, deduzido pela árvore. Mesma regra de `tipoDaSerie`
 * (settings/lib/serieAgrupamento.ts), repetida aqui para a apuração não depender do módulo de telas.
 */
export function tipoNaArvore(serieId: string, series: readonly NoDaRegra[]): TipoNaArvore {
  const porId = new Map(series.map(serie => [serie.id, serie]));
  const vistos = new Set<string>();
  const resolver = (id: string): TipoNaArvore => {
    const serie = porId.get(id);
    if (!serie) return 'serie';
    if (serie.tipoAgrupamento) return serie.tipoAgrupamento;
    if (vistos.has(id)) return 'serie';
    vistos.add(id);
    const paiId = serie.parentId?.trim();
    if (!paiId || !porId.has(paiId)) return raizSemTipoEhFamilia(id, series) ? 'familia' : 'serie';
    return resolver(paiId) === 'familia' ? 'serie' : 'quadro';
  };
  return resolver(serieId);
}

/** Quadro: sob demanda, sem meta própria e fora da meta da série. */
export function ehQuadroNaArvore(serieId: string, series: readonly NoDaRegra[]): boolean {
  return tipoNaArvore(serieId, series) === 'quadro';
}

/** Ids dos quadros abaixo de `raizId` (a própria raiz não entra). */
export function quadrosDaSubarvore(raizId: string, series: readonly NoDaRegra[]): Set<string> {
  const ids = new Set<string>();
  for (const serie of series) {
    if (serie.id === raizId) continue;
    if (tipoNaArvore(serie.id, series) !== 'quadro') continue;
    // Sobe até a raiz: só entra quem está abaixo dela.
    let cursor = serie.parentId?.trim() || null;
    const vistos = new Set<string>();
    while (cursor && !vistos.has(cursor)) {
      if (cursor === raizId) {
        ids.add(serie.id);
        break;
      }
      vistos.add(cursor);
      cursor = series.find(item => item.id === cursor)?.parentId?.trim() || null;
    }
  }
  return ids;
}

/** Família é só pasta visual: não tem meta própria. */
export function ehFamiliaNaArvore(serieId: string, series: readonly NoDaRegra[]): boolean {
  return tipoNaArvore(serieId, series) === 'familia';
}

/**
 * Episódios por semana que a meta de uma série (ou wave) pode pedir: o limite por série escolhido.
 * Família não tem cota — o número gravado no banco é ignorado nas contas.
 */
export function unidadesDaRegraDeOuro(_serieId: string, _series: readonly NoDaRegra[], limitePorSemana: number = LIMITE_REGRA_DE_OURO_PADRAO): number {
  return normalizarLimiteDaRegraDeOuro(Math.trunc(limitePorSemana)) ?? LIMITE_REGRA_DE_OURO_PADRAO;
}

/** Teto da quantidade numa janela da unidade (limite por semana × semanas da janela). Unidade desconhecida: sem teto. */
export function tetoDaRegraDeOuro(unidade: string | null | undefined, limitePorSemana: number = LIMITE_REGRA_DE_OURO_PADRAO): number | null {
  if (!ehUnidadeDaMeta(unidade)) return null;
  return MAXIMO_DA_REGRA_DE_OURO[unidade] * Math.max(1, Math.trunc(limitePorSemana) || 1);
}

/** A quantidade que conta no plano: a gravada, até o teto da Regra de Ouro. */
export function vezesNaRegraDeOuro(vezes: number | null | undefined, unidade: string | null | undefined, limitePorSemana: number = LIMITE_REGRA_DE_OURO_PADRAO): number | null | undefined {
  if (typeof vezes !== 'number' || !Number.isFinite(vezes)) return vezes;
  const teto = tetoDaRegraDeOuro(unidade, limitePorSemana);
  return teto != null && vezes > teto ? teto : vezes;
}

const NOME_DA_JANELA: Record<UnidadeDaMeta, string> = {
  semana: 'por semana',
  quinzena: 'a cada 14 dias',
  mes: 'por mês',
  bimestre: 'por bimestre',
  trimestre: 'por trimestre',
  semestre: 'por semestre',
};

/** Início comum das mensagens de erro da Regra de Ouro (ver erroDaRegraDeOuro). */
const INICIO_DO_ERRO = 'Regra de Ouro: no máximo';

/** A mensagem (de qualquer formulário de meta) é o erro da Regra de Ouro? Serve para mostrar o “?” ao lado. */
export function ehErroDaRegraDeOuro(mensagem: string | null | undefined): boolean {
  return typeof mensagem === 'string' && mensagem.includes(INICIO_DO_ERRO);
}

/** Texto do “?” ao lado do erro: de onde vem o limite, o valor atual e as janelas maiores. */
export function explicacaoDoLimiteDaRegraDeOuro(limitePorSemana: number = LIMITE_REGRA_DE_OURO_PADRAO): string {
  const porSemana = Math.max(1, Math.trunc(limitePorSemana) || 1);
  const janela = (unidade: UnidadeDaMeta) => tetoDaRegraDeOuro(unidade, porSemana);
  return `Esse limite vem de “Limite por série”, em Editorial › Geral › Regra de Ouro. `
    + `Hoje: ${porSemana} ${porSemana === 1 ? 'episódio' : 'episódios'} por semana da mesma série. `
    + `Janelas maiores seguem a mesma proporção: até ${janela('quinzena')} a cada 14 dias, ${janela('mes')} por mês, `
    + `${janela('bimestre')} por bimestre, ${janela('trimestre')} por trimestre e ${janela('semestre')} por semestre.`;
}

/** Mensagem do formulário quando a quantidade passa da Regra de Ouro. Null quando cabe. */
export function erroDaRegraDeOuro(vezes: number | null | undefined, unidade: string | null | undefined, limitePorSemana: number = LIMITE_REGRA_DE_OURO_PADRAO): string | null {
  if (typeof vezes !== 'number' || !Number.isFinite(vezes) || !ehUnidadeDaMeta(unidade)) return null;
  const teto = tetoDaRegraDeOuro(unidade, limitePorSemana);
  if (teto == null || vezes <= teto) return null;
  const porSemana = Math.max(1, Math.trunc(limitePorSemana) || 1);
  const limite = `${INICIO_DO_ERRO} ${porSemana} ${porSemana === 1 ? 'episódio' : 'episódios'} por semana da mesma série`;
  if (unidade === 'semana') return `${limite}.`;
  return `${limite} (até ${teto} ${NOME_DA_JANELA[unidade]}).`;
}

// ------------------------------------------------------------------ Frequência coletiva em Família, Capacidade e Conflitos

export type SerieComFaixaFrequencia = NoDaRegra & {
  name?: string | null;
  frequenciaMinimo?: number | null;
  frequenciaVezes?: number | null;
  frequenciaMaximo?: number | null;
  frequenciaUnidade?: string | null;
  frequenciaRecomendada?: string | null;
  frequenciaAPartirDe?: string | null;
  frequenciaAncora?: string | null;
  modoParticipacao?: ModoParticipacao | null;
  situacao?: SituacaoSerie | null;
  estadoEditorial?: EstadoEditorial | null;
  estadoInicio?: string | null;
  estadoFim?: string | null;
  retomarEm?: string | null;
};

export type TemporadaParaCapacidade = {
  id: string;
  serieId: string;
  status?: string | null;
  ritmoProprio?: boolean | null;
  frequenciaMinimo?: number | null;
  frequenciaVezes?: number | null;
  frequenciaMaximo?: number | null;
  frequenciaUnidade?: string | null;
  metaVezes?: number | null;
  metaUnidade?: string | null;
};

export type FaixaColetivaFamilia = FaixaFrequencia & {
  unidade: UnidadeDaMeta;
  aPartirDe: string | null;
  ancora?: string | null;
};

function numeroPositivoOuZero(valor: number | null | undefined): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= 0 ? valor : null;
}

/**
 * Uma Família pode opcionalmente carregar frequência coletiva (`frequenciaMinimo`, `frequenciaVezes` ou `frequenciaMaximo` + `frequenciaUnidade`).
 * Fica DESLIGADA por padrão quando nenhum desses números está preenchido ou a unidade é ausente / sob demanda.
 */
export function familiaTemFrequenciaColetiva(
  familia: Pick<SerieComFaixaFrequencia, 'frequenciaMinimo' | 'frequenciaVezes' | 'frequenciaMaximo' | 'frequenciaUnidade'> | null | undefined,
): boolean {
  return faixaColetivaDaFamilia(familia) !== null;
}

/** Retorna a faixa coletiva normalizada da Família, ou `null` quando desligada. */
export function faixaColetivaDaFamilia(
  familia: Pick<SerieComFaixaFrequencia, 'frequenciaMinimo' | 'frequenciaVezes' | 'frequenciaMaximo' | 'frequenciaUnidade' | 'frequenciaAPartirDe' | 'frequenciaAncora'> | null | undefined,
): FaixaColetivaFamilia | null {
  if (!familia) return null;
  const minimo = numeroPositivoOuZero(familia.frequenciaMinimo);
  const vezes = numeroPositivoOuZero(familia.frequenciaVezes);
  const maximo = numeroPositivoOuZero(familia.frequenciaMaximo);
  if (minimo == null && vezes == null && maximo == null) return null;

  const freq = lerFrequencia({
    minimo,
    vezes,
    maximo,
    unidade: familia.frequenciaUnidade,
    aPartirDe: familia.frequenciaAPartirDe,
    ancora: familia.frequenciaAncora,
  });
  if (freq.unidade === 'sob-demanda') return null;

  return {
    minimo: freq.minimo ?? null,
    meta: freq.vezes ?? null,
    vezes: freq.vezes ?? null,
    maximo: freq.maximo ?? null,
    unidade: freq.unidade,
    aPartirDe: freq.aPartirDe,
    ...(freq.ancora ? { ancora: freq.ancora } : {}),
  };
}

/** Converte uma quantidade na unidade da meta para o equivalente semanal. */
export function paraEquivalenteSemanal(valor: number, unidade: UnidadeDaMeta): number {
  const semanas = MAXIMO_DA_REGRA_DE_OURO[unidade];
  return semanas > 0 ? valor / semanas : valor;
}

function faixaIndividualEfetiva(
  serie: SerieComFaixaFrequencia,
  temporadas: readonly TemporadaParaCapacidade[],
): {
  minimo: number | null;
  meta: number | null;
  maximo: number | null;
  unidade: UnidadeDaMeta | null;
  origem: 'serie' | 'temporada';
} {
  // Temporada ativa com ritmo próprio substitui o ritmo da série (nunca soma temporada + série).
  const tempAtiva = temporadas.find(t => (
    t.serieId === serie.id
    && t.status !== 'arquivada'
    && t.status !== 'encerrada'
    && t.ritmoProprio !== false
    && Boolean(t.frequenciaUnidade ?? t.metaUnidade)
    && (
      numeroPositivoOuZero(t.frequenciaMinimo) != null
      || numeroPositivoOuZero(t.frequenciaVezes ?? t.metaVezes) != null
      || numeroPositivoOuZero(t.frequenciaMaximo) != null
    )
  ));

  if (tempAtiva) {
    const freq = lerFrequencia({
      minimo: tempAtiva.frequenciaMinimo,
      vezes: tempAtiva.frequenciaVezes ?? tempAtiva.metaVezes,
      maximo: tempAtiva.frequenciaMaximo,
      unidade: tempAtiva.frequenciaUnidade ?? tempAtiva.metaUnidade,
    });
    if (freq.unidade !== 'sob-demanda') {
      return {
        minimo: freq.minimo ?? null,
        meta: freq.vezes ?? null,
        maximo: freq.maximo ?? null,
        unidade: freq.unidade,
        origem: 'temporada',
      };
    }
  }

  const freq = lerFrequencia({
    frequenciaRecomendada: serie.frequenciaRecomendada,
    minimo: serie.frequenciaMinimo,
    vezes: serie.frequenciaVezes,
    maximo: serie.frequenciaMaximo,
    unidade: serie.frequenciaUnidade,
    aPartirDe: serie.frequenciaAPartirDe,
    ancora: serie.frequenciaAncora,
  });
  if (freq.unidade === 'sob-demanda') {
    return { minimo: null, meta: null, maximo: null, unidade: null, origem: 'serie' };
  }
  return {
    minimo: freq.minimo ?? null,
    meta: freq.vezes ?? null,
    maximo: freq.maximo ?? null,
    unidade: freq.unidade,
    origem: 'serie',
  };
}

function ancestralFamiliaId(serie: SerieComFaixaFrequencia, series: readonly SerieComFaixaFrequencia[]): string | null {
  let cursor = serie.parentId?.trim() || null;
  const vistos = new Set<string>();
  while (cursor && !vistos.has(cursor)) {
    vistos.add(cursor);
    if (ehFamiliaNaArvore(cursor, series)) return cursor;
    cursor = series.find(item => item.id === cursor)?.parentId?.trim() || null;
  }
  return null;
}

export type ResultadoCapacidadeFamilia = {
  familiaId: string;
  nome: string;
  minimoFamiliaSemanal: number;
  somaMinimosFilhosSemanal: number;
  minimoComprometidoSemanal: number;
};

export type ResultadoCapacidadeSerieAvulsa = {
  serieId: string;
  nome: string;
  minimoSemanal: number;
  origem: 'serie' | 'temporada';
};

export type ResultadoCapacidadeComprometida = {
  totalMinimoSemanal: number;
  familias: ResultadoCapacidadeFamilia[];
  seriesAvulsas: ResultadoCapacidadeSerieAvulsa[];
};

/**
 * Calcula a capacidade mínima semanal comprometida com regra anti-dupla-contagem:
 * - Para cada família com frequência coletiva: `Math.max(minimoFamilia, somaMinimosIndividuaisCompativeis)`.
 * - Temporada ativa com ritmo próprio substitui o ritmo da série (nunca soma temporada + série + família).
 * - Séries pausadas, arquivadas, sob-demanda ou quadros não entram no mínimo obrigatório.
 */
export function capacidadeMinimaComprometida(
  series: readonly SerieComFaixaFrequencia[],
  familias?: readonly SerieComFaixaFrequencia[],
  temporadas: readonly TemporadaParaCapacidade[] = [],
  hoje?: string,
): ResultadoCapacidadeComprometida {
  // Consolida árvore caso `familias` tenha sido passada à parte.
  const mapaTodas = new Map<string, SerieComFaixaFrequencia>();
  for (const s of series) mapaTodas.set(s.id, s);
  for (const f of familias ?? []) mapaTodas.set(f.id, f);
  const todas = [...mapaTodas.values()];

  const familiasComColetiva = new Map<string, { familia: SerieComFaixaFrequencia; faixa: FaixaColetivaFamilia }>();
  const listaFamilias = familias
    ? familias
    : todas.filter(s => ehFamiliaNaArvore(s.id, todas));

  for (const fam of listaFamilias) {
    const faixa = faixaColetivaDaFamilia(fam);
    if (faixa) familiasComColetiva.set(fam.id, { familia: fam, faixa });
  }

  const somaFilhosPorFamilia = new Map<string, number>();
  const seriesAvulsas: ResultadoCapacidadeSerieAvulsa[] = [];

  for (const serie of todas) {
    if (ehFamiliaNaArvore(serie.id, todas) || ehQuadroNaArvore(serie.id, todas)) continue;
    if (situacaoEfetiva(serie, hoje) !== 'ativa') continue;
    if (modoDaSerie(serie) === 'sob-demanda') continue;

    const faixa = faixaIndividualEfetiva(serie, temporadas);
    const minimoSemanal = faixa.unidade && faixa.minimo != null && faixa.minimo > 0
      ? paraEquivalenteSemanal(faixa.minimo, faixa.unidade)
      : 0;

    const famId = ancestralFamiliaId(serie, todas);
    if (famId && familiasComColetiva.has(famId)) {
      somaFilhosPorFamilia.set(famId, (somaFilhosPorFamilia.get(famId) ?? 0) + minimoSemanal);
    } else if (minimoSemanal > 0) {
      seriesAvulsas.push({
        serieId: serie.id,
        nome: serie.name?.trim() || 'Série',
        minimoSemanal,
        origem: faixa.origem,
      });
    }
  }

  const resultadoFamilias: ResultadoCapacidadeFamilia[] = [];
  for (const [famId, { familia, faixa }] of familiasComColetiva.entries()) {
    const minimoFamiliaSemanal = faixa.minimo != null && faixa.minimo > 0
      ? paraEquivalenteSemanal(faixa.minimo, faixa.unidade)
      : 0;
    const somaMinimosFilhosSemanal = somaFilhosPorFamilia.get(famId) ?? 0;
    const minimoComprometidoSemanal = Math.max(minimoFamiliaSemanal, somaMinimosFilhosSemanal);
    resultadoFamilias.push({
      familiaId: famId,
      nome: familia.name?.trim() || 'Família',
      minimoFamiliaSemanal,
      somaMinimosFilhosSemanal,
      minimoComprometidoSemanal,
    });
  }

  const totalFamilias = resultadoFamilias.reduce((acc, f) => acc + f.minimoComprometidoSemanal, 0);
  const totalAvulsas = seriesAvulsas.reduce((acc, s) => acc + s.minimoSemanal, 0);

  return {
    totalMinimoSemanal: totalFamilias + totalAvulsas,
    familias: resultadoFamilias,
    seriesAvulsas,
  };
}

export type TipoConflitoFrequencia =
  | 'soma-minimos-maior-que-maximo-familia'
  | 'minimo-coletivo-maior-que-capacidade'
  | 'total-minimos-maior-que-capacidade'
  | 'familia-sem-series-disponiveis'
  | 'alternada-sem-familia'
  | 'alternada-em-familia-sem-frequencia-coletiva'
  | 'periodos-incompativeis'
  | 'pausa-inviabiliza-meta-familia';

export type ConflitoFrequencia = {
  tipo: TipoConflitoFrequencia;
  severidade: 'aviso' | 'erro';
  serieId?: string | null;
  familiaId?: string | null;
  mensagem: string;
};

/** Verifica se o período da série filha é incompatível com o período coletivo da família. */
function periodosSaoIncompativeis(unidadeFilho: UnidadeDaMeta, unidadeFamilia: UnidadeDaMeta): boolean {
  if (unidadeFilho === unidadeFamilia) return false;
  // Quinzena (14 dias) não alinha com semana (7 dias) nem com blocos de calendário (mês/bimestre/etc.).
  if (unidadeFilho === 'quinzena' || unidadeFamilia === 'quinzena') return true;
  // Período da filha maior que o período da família (ex.: mensal dentro de família semanal).
  return MAXIMO_DA_REGRA_DE_OURO[unidadeFilho] > MAXIMO_DA_REGRA_DE_OURO[unidadeFamilia];
}

/**
 * Diagnostica os 8 tipos de conflito de frequência (Seção 7.6):
 * 1. Soma dos mínimos individuais > máximo da família
 * 2. Mínimo coletivo da família > capacidade semanal
 * 3. Total de mínimos comprometidos (anti-dupla-contagem) > capacidade semanal
 * 4. Família com frequência coletiva mas 0 séries disponíveis
 * 5. Série alternada sem família
 * 6. Série alternada em família sem frequência coletiva
 * 7. Períodos incompatíveis (ex.: quinzenal em semanal)
 * 8. Pausas inviabilizando a meta/mínimo da família
 */
export function diagnosticarConflitosFrequencia(
  series: readonly SerieComFaixaFrequencia[],
  capacidadeSemanal: number,
  temporadas: readonly TemporadaParaCapacidade[] = [],
  pausas: readonly PausaEditorial[] = [],
  intervalo?: { inicio: string; fim: string },
  hoje?: string,
): ConflitoFrequencia[] {
  const conflitos: ConflitoFrequencia[] = [];
  const porId = new Map(series.map(s => [s.id, s]));
  const familias = series.filter(s => ehFamiliaNaArvore(s.id, series));

  // Mapeia séries filhas (não-quadro) por família ancestral
  const filhasPorFamilia = new Map<string, SerieComFaixaFrequencia[]>();
  for (const fam of familias) filhasPorFamilia.set(fam.id, []);

  for (const serie of series) {
    if (ehFamiliaNaArvore(serie.id, series) || ehQuadroNaArvore(serie.id, series)) continue;
    const famId = ancestralFamiliaId(serie, series);
    if (famId && filhasPorFamilia.has(famId)) {
      filhasPorFamilia.get(famId)!.push(serie);
    }
  }

  // Regras 5 e 6: séries alternadas ativas
  for (const serie of series) {
    if (ehFamiliaNaArvore(serie.id, series) || ehQuadroNaArvore(serie.id, series)) continue;
    if (situacaoEfetiva(serie, hoje) !== 'ativa') continue;
    if (modoDaSerie(serie) !== 'alternada') continue;

    const famId = ancestralFamiliaId(serie, series);
    const nomeSerie = serie.name?.trim() || 'Série';
    if (!famId || !porId.has(famId)) {
      conflitos.push({
        tipo: 'alternada-sem-familia',
        severidade: 'erro',
        serieId: serie.id,
        mensagem: `A série alternada "${nomeSerie}" precisa pertencer a uma família.`,
      });
      continue;
    }

    const familia = porId.get(famId)!;
    if (!familiaTemFrequenciaColetiva(familia)) {
      conflitos.push({
        tipo: 'alternada-em-familia-sem-frequencia-coletiva',
        severidade: 'aviso',
        serieId: serie.id,
        familiaId: familia.id,
        mensagem: `A série alternada "${nomeSerie}" está na família "${familia.name?.trim() || 'Família'}", que não tem frequência coletiva configurada.`,
      });
    }
  }

  // Regras 1, 2, 4, 7 e 8: por família com frequência coletiva
  for (const familia of familias) {
    const faixaFam = faixaColetivaDaFamilia(familia);
    if (!faixaFam) continue;

    const nomeFam = familia.name?.trim() || 'Família';
    const filhas = filhasPorFamilia.get(familia.id) ?? [];
    const disponiveis = filhas.filter(f => situacaoEfetiva(f, hoje) === 'ativa');
    const pausadasPorSituacao = filhas.filter(f => situacaoDaSerie(f) === 'pausada' && situacaoEfetiva(f, hoje) === 'pausada');

    // 4. Família com frequência coletiva mas 0 séries disponíveis
    if (disponiveis.length === 0) {
      conflitos.push({
        tipo: 'familia-sem-series-disponiveis',
        severidade: 'erro',
        familiaId: familia.id,
        mensagem: `A família "${nomeFam}" tem frequência coletiva, mas nenhuma série disponível.`,
      });
    }

    // 2. Mínimo coletivo > capacidade semanal
    const minFamSemanal = faixaFam.minimo != null && faixaFam.minimo > 0
      ? paraEquivalenteSemanal(faixaFam.minimo, faixaFam.unidade)
      : 0;
    if (capacidadeSemanal > 0 && minFamSemanal > capacidadeSemanal) {
      conflitos.push({
        tipo: 'minimo-coletivo-maior-que-capacidade',
        severidade: 'erro',
        familiaId: familia.id,
        mensagem: `O mínimo coletivo da família "${nomeFam}" (${minFamSemanal.toFixed(1).replace(/\.0$/, '')}/sem) ultrapassa a capacidade semanal (${capacidadeSemanal}/sem).`,
      });
    }

    // 1 e 7: soma mínimos individuais > máximo da família + períodos incompatíveis
    let somaMinimosSemanal = 0;
    for (const filha of disponiveis) {
      const faixaFilha = faixaIndividualEfetiva(filha, temporadas);
      if (faixaFilha.unidade) {
        if (periodosSaoIncompativeis(faixaFilha.unidade, faixaFam.unidade)) {
          conflitos.push({
            tipo: 'periodos-incompativeis',
            severidade: 'aviso',
            serieId: filha.id,
            familiaId: familia.id,
            mensagem: `A série "${filha.name?.trim() || 'Série'}" (${faixaFilha.unidade}) tem período incompatível com a família "${nomeFam}" (${faixaFam.unidade}).`,
          });
        }
        if (modoDaSerie(filha) !== 'sob-demanda' && faixaFilha.minimo != null && faixaFilha.minimo > 0) {
          somaMinimosSemanal += paraEquivalenteSemanal(faixaFilha.minimo, faixaFilha.unidade);
        }
      }
    }

    if (faixaFam.maximo != null) {
      const maxFamSemanal = paraEquivalenteSemanal(faixaFam.maximo, faixaFam.unidade);
      if (somaMinimosSemanal > maxFamSemanal + 1e-9) {
        conflitos.push({
          tipo: 'soma-minimos-maior-que-maximo-familia',
          severidade: 'erro',
          familiaId: familia.id,
          mensagem: `A soma dos mínimos individuais na família "${nomeFam}" ultrapassa o máximo coletivo configurado.`,
        });
      }
    }

    // 8. Pausas inviabilizam a meta/mínimo da família
    const alvoMinOuMeta = faixaFam.minimo ?? faixaFam.meta;
    if (alvoMinOuMeta != null && alvoMinOuMeta > 0) {
      const alvoSemanal = paraEquivalenteSemanal(alvoMinOuMeta, faixaFam.unidade);
      let inviavelPorPausa = false;

      // 8a. Pausas de calendário (editorial_pausa) no intervalo cobrem todas as séries disponíveis
      if (intervalo && pausas.length > 0 && disponiveis.length > 0) {
        const naoPausadas = disponiveis.filter(f => !intervaloTodoPausado(pausas, { tipo: 'serie', serieIds: new Set([f.id]) }, intervalo));
        if (naoPausadas.length === 0) {
          inviavelPorPausa = true;
        } else if (naoPausadas.length < disponiveis.length) {
          const todasTemMax = naoPausadas.every(f => {
            const ff = faixaIndividualEfetiva(f, temporadas);
            return ff.unidade != null && ff.maximo != null;
          });
          if (todasTemMax) {
            const somaMaxRestante = naoPausadas.reduce((acc, f) => {
              const ff = faixaIndividualEfetiva(f, temporadas);
              return acc + paraEquivalenteSemanal(ff.maximo!, ff.unidade!);
            }, 0);
            if (somaMaxRestante + 1e-9 < alvoSemanal) inviavelPorPausa = true;
          }
        }
      }

      // 8b. Séries pausadas por situação deixam a família sem cobertura suficiente
      if (!inviavelPorPausa && pausadasPorSituacao.length > 0) {
        if (disponiveis.length === 0) {
          inviavelPorPausa = true;
        } else {
          const todasTemMax = disponiveis.every(f => {
            const ff = faixaIndividualEfetiva(f, temporadas);
            return ff.unidade != null && ff.maximo != null;
          });
          if (todasTemMax) {
            const somaMaxRestante = disponiveis.reduce((acc, f) => {
              const ff = faixaIndividualEfetiva(f, temporadas);
              return acc + paraEquivalenteSemanal(ff.maximo!, ff.unidade!);
            }, 0);
            if (somaMaxRestante + 1e-9 < alvoSemanal) inviavelPorPausa = true;
          }
        }
      }

      if (inviavelPorPausa) {
        conflitos.push({
          tipo: 'pausa-inviabiliza-meta-familia',
          severidade: 'aviso',
          familiaId: familia.id,
          mensagem: `As pausas atuais inviabilizam atingir a frequência coletiva da família "${nomeFam}".`,
        });
      }
    }
  }

  // 3. Total de mínimos comprometidos > capacidade semanal (anti-dupla-contagem)
  if (capacidadeSemanal > 0) {
    const capacidade = capacidadeMinimaComprometida(series, familias, temporadas, hoje);
    if (capacidade.totalMinimoSemanal > capacidadeSemanal + 1e-9) {
      conflitos.push({
        tipo: 'total-minimos-maior-que-capacidade',
        severidade: 'erro',
        mensagem: `O total de mínimos comprometidos (${capacidade.totalMinimoSemanal.toFixed(1).replace(/\.0$/, '')}/sem) ultrapassa a capacidade semanal (${capacidadeSemanal}/sem).`,
      });
    }
  }

  return conflitos;
}
