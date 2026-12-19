import { supabase } from '../supabase.ts';
import { nomeIndicaBlog } from '../../features/contas/lib/contas.ts';
import { CHAVE_LIMITE_REGRA_DE_OURO, lerAvisosLigados } from '../../features/editorial/lib/avisosEditoriais.ts';
import { LIMITES_CONCENTRACAO_PADRAO, lerLimitesConcentracao, type ExcecaoConcentracao, type LimitesConcentracao } from '../../features/editorial/lib/concentracao.ts';
import type { AcompanhamentoSerie, MetaDaSerieNoEscopo } from '../../features/editorial/lib/continuidadeEscopo.ts';
import { DEFAULT_EDITORIAL_SETTINGS, lerMetodoCalculo, lerPerfilEditorial, METODO_CALCULO_PADRAO, type AvisoCiente, type EditorialSettings } from '../../features/editorial/lib/editorialSettings.ts';
import { indicadoresVazios, lerIndicadoresProducao } from '../../features/editorial/lib/indicadoresProducao.ts';
import type { MetaDaContaVigencia } from '../../features/editorial/lib/metasPorConta.ts';
import type { EscopoDaPausa, PausaEditorial } from '../../features/editorial/lib/pausas.ts';
import type { PeriodoSelecionado } from '../../features/editorial/lib/periodoEditorial.ts';
import { readProporcao } from '../../features/editorial/lib/proporcaoObjetivos.ts';
import { alinharComVigenciaAgendada, domingosParaVigencia } from '../../features/editorial/lib/vigencias.ts';
import {
  normalizeFormatoList,
  type Platform,
} from '../databaseTypes.ts';
import {
  BlogMigracaoPendenteError,
  currentUserId,
  isMissingNamedColumn,
  tabelaAusente,
  upsertEDepoisApagar,
  type Row,
} from './helpers.ts';
import {
  MIGRACAO_CONTAS,
  MIGRACAO_EDITORIAL_BASES,
  MIGRACAO_EDITORIAL_POR_CONTA,
  MIGRACAO_EDITORIAL_RESTANTE,
  MIGRACAO_SERIE_CONTINUIDADE,
  MIGRACAO_SERIE_META_PERIODOS,
} from './schemaGuards.ts';

function serializePreferenceValue(value: unknown) {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

// ============================================================================
// PREFERENCES
// ============================================================================

function inteiroOpcional(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;
}

/** Dias ISO 1–7. Coluna ausente ou valor inválido desliga o lote do dia de gravar. */
function diasGravacaoDaLinha(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const dias = value.filter((item): item is number => (
    typeof item === 'number' && Number.isInteger(item) && item >= 1 && item <= 7
  ));
  return [...new Set(dias)].sort((a, b) => a - b);
}

export function diaDaLinha(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const dia = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : null;
}

type MetasPorConta = NonNullable<EditorialSettings['periodos'][number]['metasPorConta']>;

/** `metas_por_conta` do banco: só entram números inteiros e o ritmo escrito. */
function metasPorContaDaLinha(value: unknown): MetasPorConta | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const metas: MetasPorConta = {};
  for (const [platformId, bruto] of Object.entries(value as Record<string, unknown>)) {
    if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) continue;
    const conta = bruto as Record<string, unknown>;
    const producao = inteiroOpcional(conta.producao);
    const publicacao = inteiroOpcional(conta.publicacao);
    const ritmoSemanal = typeof conta.ritmoSemanal === 'string' && conta.ritmoSemanal.trim() ? conta.ritmoSemanal.trim() : undefined;
    if (producao == null && publicacao == null && !ritmoSemanal) continue;
    metas[platformId] = {
      ...(producao != null ? { producao } : {}),
      ...(publicacao != null ? { publicacao } : {}),
      ...(ritmoSemanal ? { ritmoSemanal } : {}),
    };
  }
  return Object.keys(metas).length > 0 ? metas : undefined;
}

/** Colunas do plano do período (migração 20261102200000). */
function planoDaDecisao(periodo: EditorialSettings['periodos'][number]) {
  return {
    prioridade_nivel: periodo.prioridadeNivel?.trim() || null,
    pausa_editorial: periodo.pausaEditorial?.trim() || null,
    meta_producao: inteiroOpcional(periodo.metasProducao) ?? null,
    meta_publicacao: inteiroOpcional(periodo.metasPublicacao) ?? null,
    metas_por_conta: metasPorContaDaLinha(periodo.metasPorConta) ?? null,
  };
}

/** O banco ainda sem as colunas do plano recusa a linha inteira com PGRST204. */
function faltaColunaDoPlano(error: { code?: string; message: string }): boolean {
  return error.code === 'PGRST204'
    || /prioridade_nivel|pausa_editorial|meta_producao|meta_publicacao|metas_por_conta/.test(error.message);
}

export const COLUNAS_FAIXA_GERAL = ['minimo_semanal', 'maximo_semanal', 'gravacao_minimo_semanal', 'gravacao_meta_semanal', 'gravacao_maximo_semanal'] as const;

/**
 * Lê a tabela com as colunas novas. Se o banco ainda não tem uma delas, repete sem essa coluna
 * para o app abrir antes da migração. Tabela ausente continua sendo erro de quem chama.
 */
export async function lerEditorialComColunasOpcionais(tabela: string, fixas: string, opcionais: readonly string[], uid: string) {
  if (!supabase) return { data: [], error: null };
  let pedidas = [...opcionais];
  for (let tentativa = 0; tentativa <= opcionais.length; tentativa += 1) {
    const colunas = [fixas, ...pedidas].filter(Boolean).join(', ');
    const result = await supabase.from(tabela).select(colunas).eq('user_id', uid);
    if (!result.error) return result;
    const ausente = pedidas.find(coluna => isMissingNamedColumn(result.error?.message ?? '', coluna));
    if (!ausente) return result;
    pedidas = pedidas.filter(coluna => coluna !== ausente);
  }
  return supabase.from(tabela).select(fixas).eq('user_id', uid);
}

async function upsertSemColunaOpcional(
  tabela: string,
  rows: Record<string, unknown>[],
  onConflict: string,
  opcionais: readonly string[],
) {
  if (!supabase) return null;
  let atuais = rows.map(row => ({ ...row }));
  let restantes = [...opcionais];
  let error: { code?: string; message: string } | null = null;
  for (let tentativa = 0; tentativa <= opcionais.length; tentativa += 1) {
    const gravou = await supabase.from(tabela).upsert(atuais, { onConflict });
    if (!gravou.error) return null;
    error = gravou.error;
    const ausente = restantes.find(coluna => isMissingNamedColumn(error?.message ?? '', coluna));
    if (!ausente) return error;
    restantes = restantes.filter(coluna => coluna !== ausente);
    atuais = atuais.map(row => {
      const copia = { ...row };
      delete copia[ausente];
      return copia;
    });
  }
  return error;
}

function inteiroDeFaixa(value: unknown): number | null {
  return inteiroOpcional(value) ?? null;
}

function metaDeGravacao(value: unknown): number | null {
  const numero = inteiroDeFaixa(value);
  return numero != null && numero > 0 ? numero : null;
}

function faixasGeraisDaLinha(row: Row) {
  return {
    minimoSemanal: inteiroDeFaixa(row.minimo_semanal),
    maximoSemanal: inteiroDeFaixa(row.maximo_semanal),
    gravacaoMinimoSemanal: inteiroDeFaixa(row.gravacao_minimo_semanal),
    gravacaoMetaSemanal: metaDeGravacao(row.gravacao_meta_semanal),
    gravacaoMaximoSemanal: inteiroDeFaixa(row.gravacao_maximo_semanal),
  };
}

function faixasFormatoDaLinha(value: unknown): MetaDaContaVigencia['faixasFormato'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const saida: NonNullable<MetaDaContaVigencia['faixasFormato']> = {};
  for (const [formato, bruto] of Object.entries(value as Record<string, unknown>)) {
    if (!formato.trim() || formato === 'stories' || !bruto || typeof bruto !== 'object' || Array.isArray(bruto)) continue;
    const item = bruto as Record<string, unknown>;
    const minimo = inteiroDeFaixa(item.minimo);
    const maximo = inteiroDeFaixa(item.maximo);
    if (minimo == null && maximo == null) continue;
    saida[formato] = { minimo, maximo };
  }
  return Object.keys(saida).length > 0 ? saida : null;
}

const TIPOS_DE_CIENTE = new Set([
  'gravacao-acima', 'gravacao-abaixo', 'precisa-gravar',
  'postagem-acima', 'postagem-abaixo',
  'conta-acima', 'conta-abaixo',
  'formato-acima', 'formato-abaixo',
  'producao-acima', 'producao-abaixo',
]);

export function cienteDaLinha(row: Row): NonNullable<EditorialSettings['avisosCientes']> {
  const semanaInicio = diaDaLinha(row.semana_inicio);
  const tipo = typeof row.tipo === 'string' ? row.tipo : '';
  if (!semanaInicio || !TIPOS_DE_CIENTE.has(tipo)) return [];
  return [{
    semanaInicio,
    tipo: tipo as NonNullable<EditorialSettings['avisosCientes']>[number]['tipo'],
    platformId: textoOuNull(row.platform_id),
    formato: textoOuNull(row.formato),
    nota: typeof row.nota === 'string' ? row.nota : '',
  }];
}

export function editorialDasLinhas(
  conta: Row | null,
  destinos: Row[],
  limites: Row[],
  decisoes: Row[],
  ajustes: Row[],
  vigenciasRows: Row[] = [],
  porConta: { metasContas: Row[]; pausas: Row[]; excecoes: Row[] } = { metasContas: [], pausas: [], excecoes: [] },
): EditorialSettings {
  const daConta = {
    metasDasContas: porConta.metasContas.flatMap(metaDaContaDaLinha),
    pausas: porConta.pausas.flatMap(pausaDaLinha),
    excecoesConcentracao: porConta.excecoes.flatMap(excecaoDaLinha),
  };
  const limitesHashtags: Record<string, number> = {};
  for (const limite of limites) {
    const quantidade = inteiroOpcional(limite.limite);
    if (typeof limite.platform_id === 'string' && quantidade != null) {
      limitesHashtags[limite.platform_id] = quantidade;
    }
  }

  const ajustesPorDecisao = new Map<string, EditorialSettings['periodos'][number]['ajustesSemana']>();
  for (const ajuste of ajustes) {
    const inicio = diaDaLinha(ajuste.inicio);
    const fim = diaDaLinha(ajuste.fim);
    const limite = inteiroOpcional(ajuste.limite);
    if (!inicio || !fim || limite == null || typeof ajuste.decisao_id !== 'string') continue;
    const lista = ajustesPorDecisao.get(ajuste.decisao_id) ?? [];
    lista.push({ inicio, fim, limite });
    ajustesPorDecisao.set(ajuste.decisao_id, lista);
  }

  const periodos = decisoes.flatMap(decisao => {
    const inicio = diaDaLinha(decisao.inicio);
    const fim = diaDaLinha(decisao.fim);
    if (!inicio || !fim) return [];
    const metas: EditorialSettings['periodos'][number]['metas'] = {};
    const atrair = inteiroOpcional(decisao.meta_atrair);
    const converter = inteiroOpcional(decisao.meta_converter);
    const aprofundar = inteiroOpcional(decisao.meta_aprofundar);
    const comunidade = inteiroOpcional(decisao.meta_comunidade);
    const acao = inteiroOpcional(decisao.meta_acao);
    const reter = inteiroOpcional(decisao.meta_reter);
    if (atrair != null) metas.atrair = atrair;
    if (converter != null) metas.converter = converter;
    if (aprofundar != null) metas.aprofundar = aprofundar;
    if (comunidade != null) metas.comunidade = comunidade;
    if (acao != null) metas.acao = acao;
    if (reter != null) metas.reter = reter;
    const metasProducao = inteiroOpcional(decisao.meta_producao);
    const metasPublicacao = inteiroOpcional(decisao.meta_publicacao);
    const metasPorConta = metasPorContaDaLinha(decisao.metas_por_conta);
    // Sem a migração 20261103120000 a coluna não vem: tudo foi decidido contando conteúdos.
    const metodoCalculo = lerMetodoCalculo(decisao.metodo_calculo);
    return [{
      inicio,
      fim,
      prioridade: typeof decisao.prioridade === 'string' ? decisao.prioridade : '',
      metas,
      ajustesSemana: ajustesPorDecisao.get(String(decisao.id)) ?? [],
      ...(typeof decisao.prioridade_nivel === 'string' && decisao.prioridade_nivel ? { prioridadeNivel: decisao.prioridade_nivel } : {}),
      ...(typeof decisao.pausa_editorial === 'string' && decisao.pausa_editorial ? { pausaEditorial: decisao.pausa_editorial } : {}),
      ...(metasProducao != null ? { metasProducao } : {}),
      ...(metasPublicacao != null ? { metasPublicacao } : {}),
      ...(metasPorConta ? { metasPorConta } : {}),
      metodoCalculo,
    }];
  });

  const vigencias = vigenciasRows.flatMap(row => {
    const vigenteDesde = diaDaLinha(row.vigente_desde);
    if (!vigenteDesde) return [];
    return [{
      vigenteDesde,
      limiteSemanal: inteiroOpcional(row.limite_semanal) ?? null,
      proporcaoFuncoes: readProporcao(row.proporcao_funcoes),
      ...faixasGeraisDaLinha(row),
    }];
  }).sort((a, b) => a.vigenteDesde.localeCompare(b.vigenteDesde));

  if (!conta) {
    const semConta = {
      ...DEFAULT_EDITORIAL_SETTINGS,
      destinosPadrao: destinos.map(destino => String(destino.platform_id)),
      limitesHashtags,
      periodos,
      vigencias,
      ...daConta,
    };
    return semConta;
  }

  const rede = typeof conta.rede_referencia_id === 'string' ? conta.rede_referencia_id : null;
  const reservaProntos = inteiroOpcional(conta.reserva_prontos) ?? null;
  const montado: EditorialSettings = {
    versao: DEFAULT_EDITORIAL_SETTINGS.versao,
    quickSeriesCreate: conta.quick_series_create !== false,
    openInfoNotices: conta.open_info_notices !== false,
    redeReferenciaId: rede,
    destinosPadrao: destinos.map(destino => String(destino.platform_id)),
    distribuicaoFuncoes: null,
    proporcaoFuncoes: readProporcao(conta.proporcao_funcoes),
    estoqueDesejado: reservaProntos,
    limitesHashtags,
    preferencias: {
      limiteSemanal: inteiroOpcional(conta.limite_semanal) ?? null,
      ...faixasGeraisDaLinha(conta),
      reservaForaSeriesSemanal: inteiroOpcional(conta.reserva_fora_series_semanal) ?? null,
      redeReferenciaId: rede,
      reservaProntos,
      publicoLinguagem: typeof conta.publico_linguagem === 'string' ? conta.publico_linguagem : '',
      hashtagsForaSeries: typeof conta.hashtags_fora_series === 'string' ? conta.hashtags_fora_series : '',
      limiteGravacoesDia: inteiroOpcional(conta.limite_gravacoes_dia) || null,
      diasGravacao: diasGravacaoDaLinha(conta.dias_gravacao),
      antecedenciaPostagemDias: inteiroOpcional(conta.antecedencia_postagem_dias) ?? null,
    },
    periodos,
    vigencias,
    ...daConta,
    concentracao: lerLimitesConcentracao(conta.concentracao),
    // Sem perfil gravado (ou antes da migração), o texto antigo vira o público.
    perfil: lerPerfilEditorial(conta.perfil_editorial, typeof conta.publico_linguagem === 'string' ? conta.publico_linguagem : ''),
    avisos: lerAvisosLigados(conta.avisos),
    indicadoresProducao: lerIndicadoresProducao(conta.indicadores_producao),
  };
  // Mudança agendada que passou a valer depois da última gravação: o ritmo de hoje passa a ser o dela.
  return alinharComVigenciaAgendada(montado, typeof conta.updated_at === 'string' ? conta.updated_at : null);
}


export function linhasDeTabelaNova(label: string, result: { data: Row[] | null; error: { code?: string; message?: string } | null }): Row[] {
  if (!result.error) return result.data || [];
  if (tabelaAusente(result.error)) return [];
  throw new Error(`${label}: ${result.error.message || 'unknown database error'}`);
}

const ESCOPOS_DA_PAUSA = new Set<EscopoDaPausa>(['publicacao', 'producao', 'gravacao', 'conta', 'serie']);

function textoOuNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

/** editorial_conta_meta → ritmo da conta com vigência. */
function metaDaContaDaLinha(row: Row): MetaDaContaVigencia[] {
  const vigenteDesde = diaDaLinha(row.vigente_desde);
  const platformId = textoOuNull(row.platform_id);
  if (!vigenteDesde || !platformId) return [];
  const parcelas: Record<string, number> = {};
  if (row.parcelas_formato && typeof row.parcelas_formato === 'object' && !Array.isArray(row.parcelas_formato)) {
    for (const [formato, valor] of Object.entries(row.parcelas_formato as Record<string, unknown>)) {
      const quantidade = inteiroOpcional(valor);
      if (formato.trim() && quantidade != null && quantidade > 0) parcelas[formato] = quantidade;
    }
  }
  return [{
    platformId,
    vigenteDesde,
    limiteSemanal: inteiroOpcional(row.limite_semanal) ?? null,
    proporcaoFuncoes: readProporcao(row.proporcao_funcoes),
    parcelasFormato: Object.keys(parcelas).length > 0 ? parcelas : null,
    minimoSemanal: inteiroDeFaixa(row.minimo_semanal),
    maximoSemanal: inteiroDeFaixa(row.maximo_semanal),
    faixasFormato: faixasFormatoDaLinha(row.faixas_formato),
  }];
}

/** editorial_pausa → pausa com datas e escopo. */
function pausaDaLinha(row: Row): PausaEditorial[] {
  const inicio = diaDaLinha(row.inicio);
  const fim = diaDaLinha(row.fim);
  if (!inicio || !fim || inicio > fim || !ESCOPOS_DA_PAUSA.has(row.escopo)) return [];
  return [{
    id: String(row.id),
    inicio,
    fim,
    escopo: row.escopo as EscopoDaPausa,
    platformId: textoOuNull(row.platform_id),
    serieId: textoOuNull(row.serie_id),
    nota: typeof row.nota === 'string' ? row.nota : '',
  }];
}

/** concentracao_excecao → concentração intencional com validade. */
function excecaoDaLinha(row: Row): ExcecaoConcentracao[] {
  const inicio = diaDaLinha(row.inicio);
  const fim = diaDaLinha(row.fim);
  const alvoId = textoOuNull(row.alvo_id);
  if (!inicio || !fim || inicio > fim || !alvoId || (row.tipo !== 'obra' && row.tipo !== 'assunto')) return [];
  return [{
    id: String(row.id),
    tipo: row.tipo,
    alvoId,
    platformId: textoOuNull(row.platform_id),
    inicio,
    fim,
    nota: typeof row.nota === 'string' ? row.nota : '',
  }];
}

/** serie_acompanhamento → acompanhamento da série por escopo. */
export function acompanhamentoDaLinha(row: Row): AcompanhamentoSerie[] {
  const escopo = row.escopo === 'geral' || row.escopo === 'conta' || row.escopo === 'formato' ? row.escopo : null;
  if (!escopo || typeof row.serie_id !== 'string') return [];
  const distancia = inteiroOpcional(row.distancia_max_dias);
  return [{
    id: String(row.id),
    serieId: row.serie_id,
    escopo,
    platformId: textoOuNull(row.platform_id),
    formato: textoOuNull(row.formato),
    ativo: row.ativo !== false,
    inicio: diaDaLinha(row.inicio),
    termino: diaDaLinha(row.termino),
    distanciaMaxDias: distancia && distancia > 0 ? distancia : null,
    evitarDiasSeguidos: row.evitar_dias_seguidos === true,
  }];
}

/** serie_meta → frequência da série numa conta ou formato. */
export function metaDaSerieDaLinha(row: Row): (MetaDaSerieNoEscopo & { minimo?: number | null; maximo?: number | null })[] {
  const vezes = inteiroOpcional(row.vezes);
  const minimo = inteiroOpcional(row.minimo);
  const maximo = inteiroOpcional(row.maximo);
  const vezesEfetivo = vezes ?? minimo ?? maximo;
  const unidade = row.unidade === 'semana' || row.unidade === 'quinzena' || row.unidade === 'mes'
    || row.unidade === 'bimestre' || row.unidade === 'trimestre' || row.unidade === 'semestre'
    ? row.unidade : null;
  // A meta da wave (temporada_id) é lida com a temporada.
  if (typeof row.serie_id !== 'string' || !vezesEfetivo || !unidade || row.temporada_id != null) return [];
  return [{
    serieId: row.serie_id,
    platformId: textoOuNull(row.platform_id),
    formato: textoOuNull(row.formato),
    vezes: vezesEfetivo,
    ...('minimo' in row ? { minimo } : {}),
    ...('maximo' in row ? { maximo } : {}),
    unidade,
    aPartirDe: diaDaLinha(row.a_partir_de),
    ancora: diaDaLinha(row.ancora),
  }];
}

/** Séries com acompanhamentos e metas por escopo; sem a migração 20261103120000, sem eles. */
export async function lerSeriesComAcompanhamento(client: NonNullable<typeof supabase>, uid: string) {
  const completo = await client.from('series')
    .select('*, serie_pilares(pilar_id), serie_plataformas(*), serie_acompanhamento(*), serie_meta(*)')
    .eq('user_id', uid).is('deleted_at', null);
  if (!completo.error || !/serie_acompanhamento|serie_meta|relationship/i.test(completo.error.message)) return completo;
  return client.from('series').select('*, serie_pilares(pilar_id), serie_plataformas(*)').eq('user_id', uid).is('deleted_at', null);
}


export function visaoDaLinha(row: Row | null): PeriodoSelecionado | null {
  if (!row) return null;
  const inicio = diaDaLinha(row.inicio);
  const fim = diaDaLinha(row.fim);
  if (!inicio || !fim || inicio > fim) return null;
  if (row.modo !== 'semana' && row.modo !== 'mes' && row.modo !== 'intervalo') return null;
  return { modo: row.modo, inicio, fim };
}

export async function saveEditorial(settings: EditorialSettings): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;
  const preferencias = settings.preferencias;
  const contaRow: Record<string, unknown> = {
    user_id: uid,
    limite_semanal: preferencias.limiteSemanal,
    minimo_semanal: preferencias.minimoSemanal,
    maximo_semanal: preferencias.maximoSemanal,
    gravacao_minimo_semanal: preferencias.gravacaoMinimoSemanal,
    gravacao_meta_semanal: preferencias.gravacaoMetaSemanal,
    gravacao_maximo_semanal: preferencias.gravacaoMaximoSemanal,
    reserva_fora_series_semanal: preferencias.reservaForaSeriesSemanal,
    rede_referencia_id: preferencias.redeReferenciaId,
    reserva_prontos: preferencias.reservaProntos,
    publico_linguagem: preferencias.publicoLinguagem,
    hashtags_fora_series: preferencias.hashtagsForaSeries,
    quick_series_create: settings.quickSeriesCreate,
    open_info_notices: settings.openInfoNotices,
    proporcao_funcoes: settings.proporcaoFuncoes,
    limite_gravacoes_dia: preferencias.limiteGravacoesDia ?? null,
    dias_gravacao: preferencias.diasGravacao ?? [],
    antecedencia_postagem_dias: preferencias.antecedenciaPostagemDias ?? null,
    concentracao: concentracaoParaGravar(settings.concentracao),
    ...(settings.perfil ? { perfil_editorial: settings.perfil } : {}),
    ...(settings.avisos ? { avisos: settings.avisos } : {}),
    ...(settings.indicadoresProducao ? { indicadores_producao: settings.indicadoresProducao } : {}),
    updated_at: new Date().toISOString(),
  };
  // Sem a migração da coluna, o resto grava e o valor fica só nesta sessão.
  // O PostgREST avisa uma coluna ausente por vez, então cada falha tira a coluna citada e tenta de novo.
  // (proporção: 20261016220000; gravações por dia: 20261030130000; concentração: 20261103120000; avisos: 20261104160000).
  // (perfil editorial e avisos: 20261111120000).
  // (indicadores da rotina de criação: 20261111150000).
  const colunasOpcionais = ['proporcao_funcoes', 'limite_gravacoes_dia', 'concentracao', 'dias_gravacao', 'antecedencia_postagem_dias', 'perfil_editorial', 'avisos', 'indicadores_producao', ...COLUNAS_FAIXA_GERAL];
  const semMigracao: string[] = [];
  let linhaConta = contaRow;
  let { error: contaError } = await supabase.from('editorial_conta').upsert(linhaConta, { onConflict: 'user_id' });
  while (contaError) {
    const erro = contaError;
    const ausente = colunasOpcionais.find(coluna => coluna in linhaConta && erro.message.includes(coluna));
    if (!ausente) break;
    const { [ausente]: _removida, ...semColuna } = linhaConta;
    semMigracao.push(ausente);
    linhaConta = semColuna;
    ({ error: contaError } = await supabase.from('editorial_conta').upsert(linhaConta, { onConflict: 'user_id' }));
  }
  if (contaError) throw new Error(`editorial_conta: ${contaError.message}`);
  // Perfil além do público, ou aviso desligado, sem a coluna: o resto gravou, mas isso não pode parecer salvo.
  const perfilPerdido = semMigracao.includes('perfil_editorial') && Boolean(
    settings.perfil && (settings.perfil.motivacaoPublico || settings.perfil.linguagens || settings.perfil.assuntos),
  );
  const avisosPerdidos = semMigracao.includes('avisos') && (
    Object.values(settings.avisos ?? {}).some(valor => valor === false || valor === 1)
    || CHAVE_LIMITE_REGRA_DE_OURO in (settings.avisos ?? {})
  );
  // O aviso sai no fim, depois de gravar o resto (vigências, destinos, decisões).
  const faltaMigracaoDasBases = perfilPerdido || avisosPerdidos;
  const indicadoresPerdidos = semMigracao.includes('indicadores_producao') && !indicadoresVazios(settings.indicadoresProducao);

  // Vigência do limite e da proporção. Sem a tabela, a conta usa os valores de hoje.
  if (settings.vigencias && settings.vigencias.length > 0) {
    const vigenciaError = await upsertSemColunaOpcional(
      'editorial_vigencia',
      settings.vigencias.map(vigencia => ({
        user_id: uid,
        vigente_desde: vigencia.vigenteDesde,
        limite_semanal: vigencia.limiteSemanal,
        proporcao_funcoes: vigencia.proporcaoFuncoes,
        minimo_semanal: vigencia.minimoSemanal ?? null,
        maximo_semanal: vigencia.maximoSemanal ?? null,
        gravacao_minimo_semanal: vigencia.gravacaoMinimoSemanal ?? null,
        gravacao_meta_semanal: vigencia.gravacaoMetaSemanal ?? null,
        gravacao_maximo_semanal: vigencia.gravacaoMaximoSemanal ?? null,
      })),
      'user_id,vigente_desde',
      COLUNAS_FAIXA_GERAL,
    );
    if (vigenciaError && !vigenciaError.message.includes('editorial_vigencia')) {
      throw new Error(`editorial_vigencia: ${vigenciaError.message}`);
    }
    // Mudança agendada desfeita no Editorial sai do banco. Desta semana para trás é histórico e fica.
    if (!vigenciaError) {
      const { estaSemana } = domingosParaVigencia();
      const futuras = settings.vigencias.filter(vigencia => vigencia.vigenteDesde > estaSemana).map(vigencia => vigencia.vigenteDesde);
      let desfeitas = supabase.from('editorial_vigencia').delete().eq('user_id', uid).gt('vigente_desde', estaSemana);
      if (futuras.length > 0) desfeitas = desfeitas.not('vigente_desde', 'in', `(${futuras.join(',')})`);
      const { error } = await desfeitas;
      if (error) throw new Error(`editorial_vigencia: ${error.message}`);
    }
  }

  await gravarTabelasPorConta(uid, settings);

  const { error: destinosError } = await upsertEDepoisApagar(
    'editorial_destino_padrao',
    'user_id',
    uid,
    settings.destinosPadrao.map(platformId => ({ user_id: uid, platform_id: platformId })),
    'user_id,platform_id',
    'platform_id',
    settings.destinosPadrao,
  );
  if (destinosError) throw new Error(`editorial_destino_padrao: ${destinosError.message}`);

  const limites = Object.entries(settings.limitesHashtags).filter((entry): entry is [string, number] => (
    Number.isInteger(entry[1]) && entry[1] >= 0
  ));
  const { error: limitesError } = await upsertEDepoisApagar(
    'editorial_limite_hashtag',
    'user_id',
    uid,
    limites.map(([platformId, limite]) => ({ user_id: uid, platform_id: platformId, limite })),
    'user_id,platform_id',
    'platform_id',
    limites.map(([platformId]) => platformId),
  );
  if (limitesError) throw new Error(`editorial_limite_hashtag: ${limitesError.message}`);

  const linhas = settings.periodos.map(periodo => ({
    user_id: uid,
    inicio: periodo.inicio,
    fim: periodo.fim,
    prioridade: periodo.prioridade,
    meta_atrair: periodo.metas.atrair ?? null,
    meta_converter: periodo.metas.converter ?? null,
    meta_aprofundar: periodo.metas.aprofundar ?? null,
    meta_comunidade: periodo.metas.comunidade ?? null,
    meta_acao: periodo.metas.acao ?? null,
    meta_reter: periodo.metas.reter ?? null,
    plano: planoDaDecisao(periodo),
    ajustes: periodo.ajustesSemana,
  }));
  if (linhas.length > 0) {
    const comMetodo = linhas.map(({ ajustes: _ajustes, plano, ...linha }, index) => ({
      ...linha,
      ...plano,
      metodo_calculo: settings.periodos[index].metodoCalculo ?? METODO_CALCULO_PADRAO,
    }));
    let { error: decisoesError } = await supabase.from('decisao_periodo').upsert(comMetodo, {
      onConflict: 'user_id,inicio,fim',
    });
    if (decisoesError && decisoesError.message.includes('metodo_calculo')) {
      ({ error: decisoesError } = await supabase.from('decisao_periodo').upsert(
        comMetodo.map(({ metodo_calculo: _metodo, ...linha }) => linha),
        { onConflict: 'user_id,inicio,fim' },
      ));
    }
    if (decisoesError && faltaColunaDoPlano(decisoesError)) {
      ({ error: decisoesError } = await supabase.from('decisao_periodo').upsert(
        linhas.map(({ ajustes: _ajustes, plano: _plano, ...linha }) => linha),
        { onConflict: 'user_id,inicio,fim' },
      ));
    }
    if (decisoesError) throw new Error(`decisao_periodo: ${decisoesError.message}`);
  }

  const gravadas = await supabase.from('decisao_periodo').select('id, inicio, fim').eq('user_id', uid);
  if (gravadas.error) throw new Error(`decisao_periodo: ${gravadas.error.message}`);
  const porIntervalo = new Map((gravadas.data ?? []).map(linha => [`${linha.inicio}|${linha.fim}`, linha.id as string]));
  for (const linha of linhas) {
    const decisaoId = porIntervalo.get(`${linha.inicio}|${linha.fim}`);
    if (!decisaoId) continue;
    if (linha.ajustes.length > 0) {
      const { error } = await supabase.from('ajuste_semana').upsert(
        linha.ajustes.map(ajuste => ({
          decisao_id: decisaoId,
          user_id: uid,
          inicio: ajuste.inicio,
          fim: ajuste.fim,
          limite: ajuste.limite,
        })),
        { onConflict: 'decisao_id,inicio,fim' },
      );
      if (error) throw new Error(`ajuste_semana: ${error.message}`);
    }
    let apagarAjustes = supabase.from('ajuste_semana').delete().eq('decisao_id', decisaoId);
    if (linha.ajustes.length > 0) {
      apagarAjustes = apagarAjustes.not('inicio', 'in', `(${linha.ajustes.map(ajuste => ajuste.inicio).join(',')})`);
    }
    const { error: sobra } = await apagarAjustes;
    if (sobra) throw new Error(`ajuste_semana: ${sobra.message}`);
  }
  for (const linha of gravadas.data ?? []) {
    if (porIntervaloMantido(linhas, linha.inicio, linha.fim)) continue;
    const { error } = await supabase.from('decisao_periodo').delete().eq('id', linha.id);
    if (error) throw new Error(`decisao_periodo: ${error.message}`);
  }
  if (faltaMigracaoDasBases) {
    throw new Error(`Para guardar o perfil editorial e os avisos desligados, aplique a migração ${MIGRACAO_EDITORIAL_BASES}.`);
  }
  if (indicadoresPerdidos) {
    throw new Error(`Para guardar os indicadores da rotina de criação, aplique a migração ${MIGRACAO_EDITORIAL_RESTANTE}.`);
  }
}

function porIntervaloMantido(
  linhas: readonly { inicio: string; fim: string }[],
  inicio: string,
  fim: string,
): boolean {
  return linhas.some(linha => linha.inicio === inicio && linha.fim === fim);
}

/** Nulo quando são os limites padrão: se o padrão mudar, quem nunca mexeu acompanha. */
function concentracaoParaGravar(limites: LimitesConcentracao | undefined): LimitesConcentracao | null {
  if (!limites) return null;
  const padrao = LIMITES_CONCENTRACAO_PADRAO;
  const igual = limites.contarSequencia === padrao.contarSequencia
    && limites.assuntoRepeticoes === padrao.assuntoRepeticoes
    && limites.assuntoJanelaDias === padrao.assuntoJanelaDias
    && limites.obraRepeticoes === padrao.obraRepeticoes
    && limites.obraJanelaDias === padrao.obraJanelaDias
    && limites.assuntoFracaoMax === padrao.assuntoFracaoMax
    && limites.assuntoMinPautas === padrao.assuntoMinPautas;
  return igual ? null : limites;
}

type LinhasPorConta = { metas: Row[]; pausas: Row[]; excecoes: Row[] };

function linhasPorConta(uid: string, settings: EditorialSettings): Partial<LinhasPorConta> {
  return {
    metas: settings.metasDasContas?.map(meta => ({
      user_id: uid,
      platform_id: meta.platformId,
      vigente_desde: meta.vigenteDesde,
      limite_semanal: meta.limiteSemanal,
      proporcao_funcoes: meta.proporcaoFuncoes,
      parcelas_formato: meta.parcelasFormato,
      minimo_semanal: meta.minimoSemanal ?? null,
      maximo_semanal: meta.maximoSemanal ?? null,
      faixas_formato: meta.faixasFormato ?? null,
    })),
    pausas: settings.pausas?.map(pausa => ({
      id: pausa.id,
      user_id: uid,
      inicio: pausa.inicio,
      fim: pausa.fim,
      escopo: pausa.escopo,
      platform_id: pausa.platformId,
      serie_id: pausa.serieId,
      nota: pausa.nota,
    })),
    excecoes: settings.excecoesConcentracao?.map(excecao => ({
      id: excecao.id,
      user_id: uid,
      tipo: excecao.tipo,
      alvo_id: excecao.alvoId,
      platform_id: excecao.platformId,
      inicio: excecao.inicio,
      fim: excecao.fim,
      nota: excecao.nota,
    })),
  };
}

/** O que está no banco, por tabela, nesta sessão: sem mudança, a gravação do Editorial não reescreve. */
const gravadoPorConta = new Map<keyof LinhasPorConta, string>();

export function lembrarGravadoPorConta(uid: string, settings: EditorialSettings): void {
  const linhas = linhasPorConta(uid, settings);
  for (const chave of ['metas', 'pausas', 'excecoes'] as const) {
    if (linhas[chave]) gravadoPorConta.set(chave, JSON.stringify(linhas[chave]));
  }
}


/** Grava apagando as linhas que saíram; linhas com id são atualizadas no lugar. */
async function sincronizarPorId(tabela: string, uid: string, linhas: Row[]) {
  if (!supabase) return { error: null };
  if (linhas.length > 0) {
    const { error } = await supabase.from(tabela).upsert(linhas, { onConflict: 'id' });
    if (error) return { error };
  }
  let saiu = supabase.from(tabela).delete().eq('user_id', uid);
  if (linhas.length > 0) saiu = saiu.not('id', 'in', `(${linhas.map(linha => linha.id).join(',')})`);
  return saiu;
}

/**
 * Ritmo das contas, pausas e exceções de concentração. Sem a migração 20261103120000 as tabelas
 * não existem: o valor fica só nesta sessão, como nas colunas novas da conta.
 */
async function gravarTabelasPorConta(uid: string, settings: EditorialSettings): Promise<void> {
  if (!supabase) return;
  const linhas = linhasPorConta(uid, settings);
  const gravar: Record<keyof LinhasPorConta, (rows: Row[]) => PromiseLike<{ error: { code?: string; message: string } | null }>> = {
    metas: async rows => {
      if (!supabase) return { error: null };
      if (rows.length > 0) {
        const erro = await upsertSemColunaOpcional(
          'editorial_conta_meta',
          rows,
          'user_id,platform_id,vigente_desde',
          ['minimo_semanal', 'maximo_semanal', 'faixas_formato'],
        );
        if (erro) return { error: erro };
      }
      const atuais = await supabase.from('editorial_conta_meta').select('platform_id, vigente_desde').eq('user_id', uid);
      if (atuais.error) return atuais;
      const fica = new Set(rows.map(row => `${row.platform_id}|${row.vigente_desde}`));
      for (const linha of atuais.data ?? []) {
        if (fica.has(`${linha.platform_id}|${linha.vigente_desde}`)) continue;
        const saiu = await supabase.from('editorial_conta_meta').delete()
          .eq('user_id', uid)
          .eq('platform_id', linha.platform_id)
          .eq('vigente_desde', linha.vigente_desde);
        if (saiu.error) return saiu;
      }
      return { error: null };
    },
    pausas: rows => sincronizarPorId('editorial_pausa', uid, rows),
    excecoes: rows => sincronizarPorId('concentracao_excecao', uid, rows),
  };
  const tabelas: Record<keyof LinhasPorConta, string> = {
    metas: 'editorial_conta_meta',
    pausas: 'editorial_pausa',
    excecoes: 'concentracao_excecao',
  };
  for (const chave of ['metas', 'pausas', 'excecoes'] as const) {
    const rows = linhas[chave];
    if (!rows) continue;
    const json = JSON.stringify(rows);
    if (gravadoPorConta.get(chave) === json) continue;
    const { error } = await gravar[chave](rows);
    if (error && !tabelaAusente(error)) throw new Error(`${tabelas[chave]}: ${error.message}`);
    if (!error) gravadoPorConta.set(chave, json);
  }
}

/** Confirma "quero fazer a mais" na segunda daquela semana. Tabela ausente não derruba o app. */
export async function saveAvisoCiente(entrada: NonNullable<EditorialSettings['avisosCientes']>[number]): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;
  const { error } = await supabase.from('editorial_aviso_ciente').insert({
    user_id: uid,
    semana_inicio: entrada.semanaInicio,
    tipo: entrada.tipo,
    platform_id: entrada.platformId,
    formato: entrada.formato,
    nota: entrada.nota,
  });
  if (!error || error.code === '23505' || tabelaAusente(error)) return;
  throw new Error(`editorial_aviso_ciente: ${error.message}`);
}

export async function saveEditorialVisao(visao: PeriodoSelecionado): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;
  const { error } = await supabase.from('editorial_visao').upsert({
    user_id: uid,
    // A coluna só aceita semana, mês e intervalo; lerPeriodoSalvo reconhece trimestre e quinzena de volta.
    modo: visao.modo === 'trimestre' || visao.modo === 'quinzena' ? 'intervalo' : visao.modo,
    inicio: visao.inicio,
    fim: visao.fim,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  if (error) throw new Error(`editorial_visao: ${error.message}`);
}

export async function savePreference(key: string, value: unknown): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;
  const { error } = await supabase.from('user_preferences')
    .upsert({ user_id: uid, key, value: serializePreferenceValue(value) }, { onConflict: 'user_id,key' });
  if (error) throw new Error(`preferences: ${error.message}`);
}

export async function deletePreference(key: string): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;
  const { error } = await supabase.from('user_preferences').delete().eq('user_id', uid).eq('key', key);
  if (error) throw new Error(`preferences: ${error.message}`);
}

const PLATFORM_ACCOUNT_COLUMNS = ['rede', 'handle', 'updated_at'] as const;

export class ContaMigracaoPendenteError extends Error {
  constructor() {
    super('Para guardar a plataforma e o @ da conta, aplique a migração 20261015120000_contas_legendas_metricas.');
    this.name = 'ContaMigracaoPendenteError';
  }
}

/** Grava a conta. A conexão não é gravada aqui: só a integração muda esse estado. */
export async function savePlatform(platform: Omit<Platform, 'createdAt'>): Promise<void> {
  if (!supabase) throw new Error('Supabase não configurado');
  const uid = platform.userId ?? (await currentUserId());
  if (!uid) throw new Error('Usuário não autenticado');
  let row: Record<string, unknown> = {
    id: platform.id,
    user_id: uid,
    nome: platform.nome,
    ativo: platform.ativo,
    rede: platform.rede ?? null,
    handle: platform.handle?.trim() || null,
    updated_at: new Date().toISOString(),
  };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const error: { message: string } | null = (await supabase.from('platforms').upsert(row, { onConflict: 'id' })).error;
    if (!error) return;
    if (row.rede === 'blog' && error.message?.includes('platforms_rede_check')) {
      // Banco sem a migração do Blog/site. Uma conta chamada Blog/site volta a ser lida
      // como Blog/site pelo nome; outro nome perderia a escolha, então avisa.
      if (!nomeIndicaBlog(platform.nome)) throw new BlogMigracaoPendenteError();
      row = { ...row, rede: 'outra' };
      continue;
    }
    const missing = PLATFORM_ACCOUNT_COLUMNS.find((column): boolean =>
      column in row && !!error.message && isMissingNamedColumn(error.message, column),
    );
    if (!missing) throw new Error(`platforms: ${error.message}`);
    // Sem a migração, só dá para gravar nome e estado. Plataforma e @ não podem sumir calados.
    if ((missing === 'rede' || missing === 'handle') && row[missing] != null) {
      throw new ContaMigracaoPendenteError();
    }
    const { [missing]: _removed, ...rest } = row;
    row = rest;
  }
  throw new Error('platforms: schema compatibility retries exhausted');
}

export async function deletePlatform(id: string): Promise<void> {
  if (!supabase) throw new Error('Supabase não configurado');
  const { error } = await supabase.from('platforms').delete().eq('id', id);
  if (error) throw new Error(`delete platform: ${error.message}`);
}
