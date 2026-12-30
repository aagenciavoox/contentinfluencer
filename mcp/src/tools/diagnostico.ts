import type {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {z} from 'zod';
import {
  CONTENT_LIST_COLUMNS,
  json,
  loadLookups,
  normalizeStatus,
  readCompat,
  todaySaoPaulo,
  tool,
  type Row,
} from '../lib.ts';
import type {Session} from '../supabase.ts';
import {carregarTemporadas} from './temporadas.ts';
import {
  diagnosticarAcervo,
  type DiagnosticoContent,
  type DiagnosticoSerie,
} from '../../../src/features/editorial/lib/diagnosticoEditorial.ts';
import {analisarEstoque} from '../../../src/features/editorial/lib/estoque.ts';
import {
  calcularCapacidadeProducao,
  type ModoDisponibilidadeSemana,
} from '../../../src/features/planejamento/lib/capacidadeProducao.ts';
import {distribuicaoJanelaMovel} from '../../../src/features/editorial/lib/gradeCounts.ts';
import {
  apurarFamiliaColetiva,
  type ConteudoColetivo,
  type PostItColetivo,
  type SerieDaApuracao,
} from '../../../src/features/editorial/lib/apuracaoSerie.ts';
import {
  capacidadeMinimaComprometida,
  diagnosticarConflitosFrequencia,
  ehFamiliaNaArvore,
  faixaColetivaDaFamilia,
  type NoDaRegra,
  type SerieComFaixaFrequencia,
  type TemporadaParaCapacidade,
} from '../../../src/features/editorial/lib/regraDeOuro.ts';
import type {PausaEditorial} from '../../../src/features/editorial/lib/pausas.ts';
import {distribuicaoPorOtica, type OticaEditorial} from '../../../src/features/editorial/lib/oticas.ts';
import {
  analisarConcentracaoTematica,
  avaliarContinuidadeTematica,
  type ObraBibliotecaRef,
  type RegraContinuidadeTematica,
  type RelacaoTema,
  type TemaNoGrafo,
} from '../../../src/features/editorial/lib/diversidadeTematica.ts';
import {
  detectarConflitosFocos,
  focosVigentesNaJanela,
  type FocoEditorial,
} from '../../../src/features/editorial/lib/focosEditoriais.ts';
import {
  montarItemParaCompromisso,
  projetarVagasCompromissos,
  type CompromissoEditorial,
  type RegrasDiasSemana,
} from '../../../src/features/editorial/lib/compromissosFixos.ts';
import {
  avaliarDistribuicaoCiclo,
  type ItemParaCiclo,
  type RegraDistribuicaoCiclo,
} from '../../../src/features/editorial/lib/distribuicaoCiclo.ts';
import {resumoProducaoEDistribuicao} from '../../../src/features/editorial/lib/exclusividadeProducao.ts';
import type {FormatoEscolhidoNaPublicacao, PublicacaoStatus} from '../../../src/lib/databaseTypes.ts';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD');

const BLOCOS = [
  'saude',
  'estoque',
  'pendencias',
  'duplicidades',
  'conflitos',
  'capacidade',
  'distribuicao',
  'frequencias_compartilhadas',
  'continuidade',
  'incompletas',
  'concentracao',
  'oticas',
  'focos',
  'compromissos',
  'continuidade_tematica',
  'producao_vs_distribuicao',
  'ciclo_28d',
] as const;

const DISPONIBILIDADES = ['recuperacao', 'normal', 'reduzida', 'ampliada', 'pausa-gravacao'] as const;

function addDaysIso(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function segundaDaSemana(date: string): string {
  const value = new Date(`${date}T12:00:00Z`);
  const day = value.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  value.setUTCDate(value.getUTCDate() + diff);
  return value.toISOString().slice(0, 10);
}

async function lerOpcional(
  label: string,
  columns: string,
  run: (cols: string) => PromiseLike<{data: Row[] | null; error: {message?: string} | null}>,
): Promise<Row[]> {
  try {
    const res = await readCompat(label, columns, run);
    return (res.data ?? []) as Row[];
  } catch {
    return [];
  }
}

export async function carregarContextoEditorial(session: Session, dataReferencia?: string) {
  const {client, userId} = session;
  const refData = dataReferencia ?? todaySaoPaulo();
  const [lookups, temporadasRes, contentsRes, contaRes, vigencias, pausas, postits, agenda, excecoes, oticasRows, serieOticasRows, contentOticasRows, focosRows, compRows, temasRows, relTemasRows, contentTemasRows, contentObrasRows, obrasBibRows, contTematicaRows] = await Promise.all([
    loadLookups(session),
    carregarTemporadas(session),
    readCompat(
      'conteúdos diagnóstico',
      `writing_mode, temporada_id, fluxo_producao, oticas_origem, ${CONTENT_LIST_COLUMNS}`,
      cols => client.from('contents').select(cols).eq('user_id', userId).is('deleted_at', null).is('archived_at', null).limit(3000),
    ),
    readCompat(
      'editorial_conta diagnóstico',
      'rede_referencia_id, limite_semanal, minimo_semanal, maximo_semanal, gravacao_minimo_semanal, gravacao_meta_semanal, gravacao_maximo_semanal, reserva_prontos, reserva_fora_series_semanal, reserva_oportunidades_semanal, regras_dias_semana, cenarios_capacidade, proporcao_funcoes, dias_gravacao, limite_gravacoes_dia, antecedencia_postagem_dias, concentracao',
      cols => client.from('editorial_conta').select(cols).eq('user_id', userId).maybeSingle(),
    ),
    lerOpcional(
      'vigencias',
      'vigente_desde, limite_semanal, minimo_semanal, maximo_semanal, gravacao_minimo_semanal, gravacao_meta_semanal, gravacao_maximo_semanal, proporcao_funcoes',
      cols => client.from('editorial_vigencia').select(cols).eq('user_id', userId).order('vigente_desde', {ascending: true}),
    ),
    lerOpcional(
      'pausas',
      'id, inicio, fim, escopo, platform_id, serie_id, nota',
      cols => client.from('editorial_pausa').select(cols).eq('user_id', userId),
    ),
    lerOpcional(
      'postits',
      'id, date, texto, content_id, serie_id, pilar_id, objetivo, fixado, origem',
      cols => client.from('planejamento_postits').select(cols).eq('user_id', userId),
    ),
    lerOpcional(
      'agenda',
      'id, date, title, tipo, completed_at',
      cols => client.from('agenda_items').select(cols).eq('user_id', userId).is('deleted_at', null),
    ),
    lerOpcional(
      'concentracao_excecao',
      'id, tipo, alvo_id, platform_id, inicio, fim, nota',
      cols => client.from('concentracao_excecao').select(cols).eq('user_id', userId),
    ),
    lerOpcional('oticas', 'id, nome, descricao, cor, ativo, ordem', cols => client.from('oticas').select(cols).eq('user_id', userId)),
    lerOpcional('serie_oticas', 'serie_id, otica_id', cols => client.from('serie_oticas').select(cols)),
    lerOpcional('content_oticas', 'content_id, otica_id', cols => client.from('content_oticas').select(cols)),
    lerOpcional('focos_editoriais', '*', cols => client.from('focos_editoriais').select(cols).eq('user_id', userId)),
    lerOpcional('compromissos_editoriais', '*', cols => client.from('compromissos_editoriais').select(cols).eq('user_id', userId)),
    lerOpcional('temas', 'id, nome, categoria, biblioteca_item_id, sinonimos', cols => client.from('temas').select(cols).eq('user_id', userId)),
    lerOpcional('tema_relacoes', 'id, tema_origem_id, tema_destino_id, tipo_relacao', cols => client.from('tema_relacoes').select(cols).eq('user_id', userId)),
    lerOpcional('content_temas', 'content_id, tema_id, relevancia', cols => client.from('content_temas').select(cols)),
    lerOpcional('content_obras', 'content_id, biblioteca_item_id, relevancia', cols => client.from('content_obras').select(cols)),
    lerOpcional('biblioteca_items', 'id, titulo, autor_diretor, nome_da_serie, serie_colecao', cols => client.from('biblioteca_items').select(cols).eq('user_id', userId).is('deleted_at', null).limit(3000)),
    lerOpcional('continuidade_tematica', '*', cols => client.from('continuidade_tematica').select(cols).eq('user_id', userId)),
  ]);

  const [metasContaRows, cicloRows] = await Promise.all([
    lerOpcional(
      'editorial_conta_meta',
      'platform_id, vigente_desde, limite_semanal, minimo_semanal, maximo_semanal, parcelas_formato, faixas_formato, metas_origem, regras_dias_semana',
      cols => client.from('editorial_conta_meta').select(cols).eq('user_id', userId).order('vigente_desde', {ascending: true}),
    ),
    lerOpcional(
      'editorial_distribuicao_ciclo',
      '*',
      cols => client.from('editorial_distribuicao_ciclo').select(cols).eq('user_id', userId),
    ),
  ]);

  const serieOticasMap = new Map<string, string[]>();
  for (const r of serieOticasRows) {
    const sid = String(r.serie_id ?? '');
    const oid = String(r.otica_id ?? '');
    if (!sid || !oid) continue;
    const arr = serieOticasMap.get(sid) ?? [];
    arr.push(oid);
    serieOticasMap.set(sid, arr);
  }
  const contentOticasMap = new Map<string, string[]>();
  for (const r of contentOticasRows) {
    const cid = String(r.content_id ?? '');
    const oid = String(r.otica_id ?? '');
    if (!cid || !oid) continue;
    const arr = contentOticasMap.get(cid) ?? [];
    arr.push(oid);
    contentOticasMap.set(cid, arr);
  }
  const contentTemasMap = new Map<string, Array<{temaId: string; relevancia: 'principal' | 'secundario' | 'mencao'}>>();
  for (const r of contentTemasRows) {
    const cid = String(r.content_id ?? '');
    const tid = String(r.tema_id ?? '');
    if (!cid || !tid) continue;
    const arr = contentTemasMap.get(cid) ?? [];
    const rel = r.relevancia === 'secundario' || r.relevancia === 'mencao' ? r.relevancia : 'principal';
    arr.push({temaId: tid, relevancia: rel});
    contentTemasMap.set(cid, arr);
  }
  const contentObrasMap = new Map<string, Array<{bibliotecaItemId: string; relevancia: 'principal' | 'secundario' | 'mencao'}>>();
  for (const r of contentObrasRows) {
    const cid = String(r.content_id ?? '');
    const bid = String(r.biblioteca_item_id ?? '');
    if (!cid || !bid) continue;
    const arr = contentObrasMap.get(cid) ?? [];
    const rel = r.relevancia === 'secundario' || r.relevancia === 'mencao' ? r.relevancia : 'principal';
    arr.push({bibliotecaItemId: bid, relevancia: rel});
    contentObrasMap.set(cid, arr);
  }

  const contentsRaw = (contentsRes.data ?? []) as Row[];
  const conta = (contaRes.data ?? null) as Row | null;
  const vigenciaAtiva = vigencias
    .filter(v => typeof v.vigente_desde === 'string' && v.vigente_desde.slice(0, 10) <= refData)
    .at(-1) ?? null;

  const pausasMapeadas: PausaEditorial[] = pausas.map(p => ({
    id: String(p.id),
    inicio: String(p.inicio).slice(0, 10),
    fim: String(p.fim).slice(0, 10),
    escopo: (p.escopo ?? 'publicacao') as PausaEditorial['escopo'],
    platformId: typeof p.platform_id === 'string' ? p.platform_id : null,
    serieId: typeof p.serie_id === 'string' ? p.serie_id : null,
    nota: typeof p.nota === 'string' ? p.nota : '',
  }));

  const seriesMapeadas = lookups.series.map(s => ({
    id: String(s.id),
    name: typeof s.name === 'string' ? s.name : '',
    parentId: typeof s.parent_id === 'string' ? s.parent_id : null,
    ativa: s.ativa !== false,
    status: (typeof s.status === 'string' ? s.status : null) as DiagnosticoSerie['status'],
    estadoEditorial: (typeof s.estado_editorial === 'string' ? s.estado_editorial : null) as DiagnosticoSerie['estadoEditorial'],
    retomarEm: typeof s.retomar_em === 'string' && s.retomar_em ? s.retomar_em.slice(0, 10) : null,
    tipoAgrupamento: (typeof s.tipo_agrupamento === 'string' ? s.tipo_agrupamento : null) as DiagnosticoSerie['tipoAgrupamento'],
    usaTemporadas: s.usa_temporadas === true,
    semPilar: s.sem_pilar === true,
    pilarPrincipalId: typeof s.pilar_principal_id === 'string' ? s.pilar_principal_id : null,
    pilarIds: Array.isArray(s.serie_pilares) ? (s.serie_pilares as Row[]).map(sp => String(sp.pilar_id)) : [],
    funcaoPadrao: (typeof s.funcao_padrao === 'string' ? s.funcao_padrao : null) as DiagnosticoSerie['funcaoPadrao'],
    frequenciaRecomendada: typeof s.frequencia_recomendada === 'string' ? s.frequencia_recomendada : null,
    frequenciaMinimo: typeof s.frequencia_minimo === 'number' ? s.frequencia_minimo : null,
    frequenciaVezes: typeof s.frequencia_vezes === 'number' ? s.frequencia_vezes : null,
    frequenciaMaximo: typeof s.frequencia_maximo === 'number' ? s.frequencia_maximo : null,
    frequenciaUnidade: typeof s.frequencia_unidade === 'string' ? s.frequencia_unidade : null,
    frequenciaAPartirDe: typeof s.frequencia_a_partir_de === 'string' ? s.frequencia_a_partir_de.slice(0, 10) : null,
    formatoVisualPadrao: Array.isArray(s.formato_visual_padrao) ? s.formato_visual_padrao : [],
    energiaPadrao: (typeof s.energia_padrao === 'string' ? s.energia_padrao : null) as DiagnosticoSerie['energiaPadrao'],
    legendaBase: typeof s.legenda_base === 'string' ? s.legenda_base : null,
    fluxoProducaoPadrao: (s.fluxo_producao_padrao === 'simplificado' ? 'simplificado' : 'completo') as 'completo' | 'simplificado',
    oticaIds: serieOticasMap.get(String(s.id)) ?? [],
    oticasHeranca: (s.oticas_heranca === 'personalizada' || s.oticas_heranca === 'nenhuma' ? s.oticas_heranca : 'herdar') as 'herdar' | 'personalizada' | 'nenhuma',
  }));

  const contentsMapeados = contentsRaw.map(row => ({
    id: String(row.id),
    title: typeof row.title === 'string' ? row.title : '',
    status: normalizeStatus(row.status),
    deletedAt: typeof row.deleted_at === 'string' ? row.deleted_at : null,
    archivedAt: typeof row.archived_at === 'string' ? row.archived_at : null,
    versaoVigente: row.versao_vigente !== false,
    contaNaGrade: row.conta_na_grade !== false,
    pilarId: typeof row.pilar_id === 'string' ? row.pilar_id : null,
    pilarOrigem: typeof row.pilar_origem === 'string' ? row.pilar_origem : null,
    seriesId: typeof row.series_id === 'string' ? row.series_id : null,
    funcao: (typeof row.funcao === 'string' ? row.funcao : null) as DiagnosticoContent['funcao'],
    funcaoOrigem: typeof row.funcao_origem === 'string' ? row.funcao_origem : null,
    classificacaoCongeladaEm: typeof row.classificacao_congelada_em === 'string' ? row.classificacao_congelada_em : null,
    formatoVisual: typeof row.formato_visual === 'string' ? row.formato_visual : null,
    writingMode: typeof row.writing_mode === 'string' ? row.writing_mode : null,
    energiaNecessaria: (typeof row.energia_necessaria === 'string' ? row.energia_necessaria : null) as DiagnosticoContent['energiaNecessaria'],
    recordedAt: typeof row.recorded_at === 'string' ? row.recorded_at : null,
    postedAt: typeof row.posted_at === 'string' ? row.posted_at : null,
    edicaoConcluidaEm: typeof row.edicao_concluida_em === 'string' ? row.edicao_concluida_em : null,
    edicaoDispensada: row.edicao_dispensada === true,
    legendaBase: typeof row.legenda_base === 'string' ? row.legenda_base : null,
    publishDate: typeof row.publish_date === 'string' ? row.publish_date : null,
    dataGravacaoPrevista: typeof row.recording_date === 'string' ? row.recording_date : null,
    origemConteudoId: typeof row.origem_conteudo_id === 'string' ? row.origem_conteudo_id : null,
    dependeDaOrigem: row.depende_da_origem === true,
    statusEnteredAt: typeof row.status_entered_at === 'string' ? row.status_entered_at : null,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
    fluxoProducao: (row.fluxo_producao === 'simplificado' || row.fluxo_producao === 'completo' ? row.fluxo_producao : null) as 'completo' | 'simplificado' | null,
    oticaIds: contentOticasMap.get(String(row.id)) ?? [],
    oticasOrigem: (row.oticas_origem === 'escolhida' || row.oticas_origem === 'nenhuma' ? row.oticas_origem : 'herdada') as 'herdada' | 'escolhida' | 'nenhuma',
    temas: contentTemasMap.get(String(row.id)) ?? [],
    temaIds: (contentTemasMap.get(String(row.id)) ?? []).map(t => t.temaId),
    obras: contentObrasMap.get(String(row.id)) ?? [],
    livroIds: Array.isArray(row.livro_ids) ? (row.livro_ids as string[]) : [],
    bibliotecaItemId: typeof row.biblioteca_item_id === 'string' ? row.biblioteca_item_id : null,
    plataformas: Array.isArray(row.content_plataformas)
      ? (row.content_plataformas as Row[]).map(p => ({
        id: String(p.id ?? ''),
        contentId: String(row.id),
        platformId: String(p.platform_id ?? ''),
        publishDate: typeof p.publish_date === 'string' ? p.publish_date : null,
        publishTime: typeof p.publish_time === 'string' ? p.publish_time : null,
        status: typeof p.status === 'string' ? (p.status as PublicacaoStatus) : undefined,
        publicationKind: typeof p.publication_kind === 'string' ? (p.publication_kind as 'post' | 'repost' | 'teste') : undefined,
        formatoPublicacao: typeof p.formato_publicacao === 'string' ? (p.formato_publicacao as FormatoEscolhidoNaPublicacao) : null,
        legenda: typeof p.legenda === 'string' ? p.legenda : '',
        hashtags: typeof p.hashtags === 'string' ? p.hashtags : '',
        contaNaGrade: p.conta_na_grade !== false,
      }))
      : [],
  }));

  const pilaresMapeados = lookups.pilares.map(p => ({
    id: String(p.id),
    nome: typeof p.nome === 'string' ? p.nome : '',
    ativo: p.ativo !== false,
  }));

  const postItsMapeados = postits.map(p => ({
    id: String(p.id),
    date: typeof p.date === 'string' ? p.date.slice(0, 10) : null,
    texto: typeof p.texto === 'string' ? p.texto : null,
    contentId: typeof p.content_id === 'string' ? p.content_id : null,
    serieId: typeof p.serie_id === 'string' ? p.serie_id : null,
    pilarId: typeof p.pilar_id === 'string' ? p.pilar_id : null,
    objetivo: (typeof p.objetivo === 'string' ? p.objetivo : null) as DiagnosticoContent['funcao'],
    fixado: p.fixado === true,
    origem: (p.origem === 'sugestao' || p.origem === 'compromisso' ? p.origem : 'manual') as 'manual' | 'sugestao' | 'compromisso',
  }));

  const numOr = (a: unknown, b: unknown): number | null =>
    typeof a === 'number' ? a : (typeof b === 'number' ? b : null);

  const settingsMapeadas = {
    redeReferenciaId: typeof conta?.rede_referencia_id === 'string' ? conta.rede_referencia_id : null,
    limiteSemanal: numOr(vigenciaAtiva?.limite_semanal, conta?.limite_semanal),
    minimoSemanal: numOr(vigenciaAtiva?.minimo_semanal, conta?.minimo_semanal),
    maximoSemanal: numOr(vigenciaAtiva?.maximo_semanal, conta?.maximo_semanal),
    reservaForaSeriesSemanal: typeof conta?.reserva_fora_series_semanal === 'number' ? conta.reserva_fora_series_semanal : null,
    reservaOportunidadesSemanal: typeof conta?.reserva_oportunidades_semanal === 'number' ? conta.reserva_oportunidades_semanal : null,
    regrasDiasSemana: (conta?.regras_dias_semana && typeof conta.regras_dias_semana === 'object' ? conta.regras_dias_semana : {}) as RegrasDiasSemana,
    cenariosCapacidade: (conta?.cenarios_capacidade && typeof conta.cenarios_capacidade === 'object' ? conta.cenarios_capacidade : null) as Record<string, unknown> | null,
    proporcaoFuncoes: (
      vigenciaAtiva?.proporcao_funcoes && typeof vigenciaAtiva.proporcao_funcoes === 'object'
        ? vigenciaAtiva.proporcao_funcoes
        : (conta?.proporcao_funcoes && typeof conta.proporcao_funcoes === 'object' ? conta.proporcao_funcoes : null)
    ) as Record<string, number> | null,
    diasGravacao: Array.isArray(conta?.dias_gravacao) ? conta.dias_gravacao as number[] : [],
    limiteGravacoesDia: typeof conta?.limite_gravacoes_dia === 'number' ? conta.limite_gravacoes_dia : null,
    gravacaoMinimoSemanal: numOr(vigenciaAtiva?.gravacao_minimo_semanal, conta?.gravacao_minimo_semanal),
    gravacaoMetaSemanal: numOr(vigenciaAtiva?.gravacao_meta_semanal, conta?.gravacao_meta_semanal),
    gravacaoMaximoSemanal: numOr(vigenciaAtiva?.gravacao_maximo_semanal, conta?.gravacao_maximo_semanal),
    concentracao: (conta?.concentracao && typeof conta.concentracao === 'object' ? conta.concentracao : null) as Row | null,
    pausas: pausasMapeadas,
  };

  const temporadasParaCapacidade: TemporadaParaCapacidade[] = temporadasRes.itens.map(t => ({
    id: t.id,
    serieId: t.serieId,
    ritmoProprio: t.ritmoProprio,
    frequenciaMinimo: t.frequenciaMinimo ?? null,
    frequenciaVezes: t.frequenciaVezes ?? null,
    frequenciaMaximo: t.frequenciaMaximo ?? null,
    frequenciaUnidade: t.frequenciaUnidade ?? null,
  }));

  const oticasMapeadas: OticaEditorial[] = oticasRows.map(o => ({
    id: String(o.id),
    nome: String(o.nome ?? ''),
    descricao: typeof o.descricao === 'string' ? o.descricao : null,
    cor: typeof o.cor === 'string' ? o.cor : null,
    ativo: o.ativo !== false,
    ordem: typeof o.ordem === 'number' ? o.ordem : 0,
  }));
  const focosMapeados: FocoEditorial[] = focosRows.map(r => ({
    id: String(r.id),
    nome: String(r.nome ?? ''),
    alvoTipo: r.alvo_tipo as FocoEditorial['alvoTipo'],
    alvoId: typeof r.alvo_id === 'string' ? r.alvo_id : null,
    alvoNome: typeof r.alvo_nome === 'string' ? r.alvo_nome : null,
    inicio: String(r.inicio).slice(0, 10),
    fim: String(r.fim).slice(0, 10),
    status: (r.status ?? 'ativo') as FocoEditorial['status'],
    platformIds: Array.isArray(r.platform_ids) ? r.platform_ids : [],
    formatos: Array.isArray(r.formatos) ? r.formatos : [],
    frequenciaMinimo: typeof r.frequencia_minimo === 'number' ? r.frequencia_minimo : null,
    frequenciaDesejada: typeof r.frequencia_desejada === 'number' ? r.frequencia_desejada : null,
    frequenciaMaximo: typeof r.frequencia_maximo === 'number' ? r.frequencia_maximo : null,
    frequenciaUnidade: (typeof r.frequencia_unidade === 'string' ? r.frequencia_unidade : null) as FocoEditorial['frequenciaUnidade'],
    ocupaVagaSeriePai: r.ocupa_vaga_serie_pai !== false,
    acaoExcedente: (typeof r.acao_excedente === 'string' ? r.acao_excedente : 'sinalizar') as FocoEditorial['acaoExcedente'],
    prioridade: (typeof r.prioridade === 'string' ? r.prioridade : 'media') as FocoEditorial['prioridade'],
    flexibilizarConcentracao: (r.flexibilizar_concentracao && typeof r.flexibilizar_concentracao === 'object' ? r.flexibilizar_concentracao : null) as FocoEditorial['flexibilizarConcentracao'],
  }));
  const compromissosMapeados: CompromissoEditorial[] = compRows.map(c => ({
    id: String(c.id),
    nome: String(c.nome ?? ''),
    serieId: typeof c.serie_id === 'string' ? c.serie_id : null,
    pilarId: typeof c.pilar_id === 'string' ? c.pilar_id : null,
    platformId: typeof c.platform_id === 'string' ? c.platform_id : null,
    formato: typeof c.formato === 'string' ? c.formato : null,
    diasSemana: Array.isArray(c.dias_semana) ? (c.dias_semana as number[]) : null,
    frequenciaMinimo: typeof c.frequencia_minimo === 'number' ? c.frequencia_minimo : null,
    frequenciaVezes: typeof c.frequencia_vezes === 'number' ? c.frequencia_vezes : null,
    frequenciaMaximo: typeof c.frequencia_maximo === 'number' ? c.frequencia_maximo : null,
    frequenciaUnidade: (c.frequencia_unidade ?? 'semana') as CompromissoEditorial['frequenciaUnidade'],
    dataReferencia: typeof c.data_referencia === 'string' ? c.data_referencia.slice(0, 10) : null,
    obrigatoriedade: (c.obrigatoriedade ?? 'obrigatorio') as CompromissoEditorial['obrigatoriedade'],
    tipoVaga: (c.tipo_vaga === 'adicional' ? 'adicional' : 'regular') as CompromissoEditorial['tipoVaga'],
    ocupaVagaFamilia: c.ocupa_vaga_familia !== false,
    ativo: c.ativo !== false,
  }));
  const temasGrafo: TemaNoGrafo[] = temasRows.map(t => ({
    id: String(t.id),
    nome: String(t.nome ?? ''),
    categoria: (typeof t.categoria === 'string' ? t.categoria : null) as TemaNoGrafo['categoria'],
    bibliotecaItemId: typeof t.biblioteca_item_id === 'string' ? t.biblioteca_item_id : null,
    sinonimos: Array.isArray(t.sinonimos) ? (t.sinonimos as string[]) : [],
  }));
  const relacoesTemas: RelacaoTema[] = relTemasRows.map(r => ({
    id: String(r.id),
    temaOrigemId: String(r.tema_origem_id),
    temaDestinoId: String(r.tema_destino_id),
    tipoRelacao: (r.tipo_relacao ?? 'pertence_a') as RelacaoTema['tipoRelacao'],
  }));
  const obrasBiblioteca: ObraBibliotecaRef[] = obrasBibRows.map(o => ({
    id: String(o.id),
    titulo: String(o.titulo ?? ''),
    autorDiretor: typeof o.autor_diretor === 'string' ? o.autor_diretor : null,
    nomeDaSerie: typeof o.nome_da_serie === 'string' ? o.nome_da_serie : null,
    serieColecao: typeof o.serie_colecao === 'string' ? o.serie_colecao : null,
  }));
  const regrasContinuidadeTematica: RegraContinuidadeTematica[] = contTematicaRows.map(r => ({
    id: String(r.id),
    escopoTipo: r.escopo_tipo as RegraContinuidadeTematica['escopoTipo'],
    alvoId: String(r.alvo_id),
    platformId: typeof r.platform_id === 'string' ? r.platform_id : null,
    formato: typeof r.formato === 'string' ? r.formato : null,
    intervaloMinDias: typeof r.intervalo_min_dias === 'number' ? r.intervalo_min_dias : null,
    intervaloDesejadoDias: typeof r.intervalo_desejado_dias === 'number' ? r.intervalo_desejado_dias : null,
    intervaloMaxDias: typeof r.intervalo_max_dias === 'number' ? r.intervalo_max_dias : null,
    ativo: r.ativo !== false,
  }));

  return {
    lookups,
    contents: contentsMapeados,
    series: seriesMapeadas,
    pilares: pilaresMapeados,
    oticas: oticasMapeadas,
    focos: focosMapeados,
    compromissosFixos: compromissosMapeados,
    temasGrafo,
    relacoesTemas,
    obrasBiblioteca,
    regrasContinuidadeTematica,
    temporadas: temporadasParaCapacidade,
    postIts: postItsMapeados,
    pausas: pausasMapeadas,
    excecoesConcentracao: excecoes,
    vigenciaAtiva,
    vigencias,
    metasConta: metasContaRows,
    distribuicaoCiclo: cicloRows,
    agenda,
    settings: settingsMapeadas,
  };
}

export function registerDiagnostico(server: McpServer) {
  server.registerTool(
    'diagnostico_editorial',
    {
      title: 'Diagnóstico editorial',
      description:
        'Executa o diagnóstico editorial completo (somente leitura) com os mesmos motores puros do app: ' +
        'saúde, estoque, pendências, duplicidades, conflitos de frequência, capacidade semanal de produção, ' +
        'distribuição na janela móvel de 28 dias, frequências compartilhadas (famílias), continuidade e séries incompletas.',
      inputSchema: {
        blocos: z.array(z.enum(BLOCOS)).optional().describe('Blocos desejados. Vazio = todos'),
        de: dateSchema.optional().describe('Início do intervalo (padrão: segunda-feira da semana atual)'),
        ate: dateSchema.optional().describe('Fim do intervalo (padrão: de + 6 dias)'),
        disponibilidade_semana: z.enum(DISPONIBILIDADES).default('normal').describe('Modificador de capacidade da semana'),
      },
      annotations: {readOnlyHint: true},
    },
    tool(async (args, session) => {
      const want = new Set(args.blocos?.length ? args.blocos : BLOCOS);
      const hoje = todaySaoPaulo();
      const inicio = args.de ?? segundaDaSemana(hoje);
      const fim = args.ate ?? addDaysIso(inicio, 6);
      const intervalo = {inicio, fim};

      const ctx = await carregarContextoEditorial(session, inicio);
      const result: Row = {hoje, intervalo, vigencia_aplicada: ctx.vigenciaAtiva?.vigente_desde ?? null};

      const precisaAcervo = want.has('saude') || want.has('pendencias') || want.has('duplicidades') || want.has('incompletas');
      const acervo = precisaAcervo
        ? diagnosticarAcervo({
          contents: ctx.contents,
          series: ctx.series,
          pilares: ctx.pilares,
          settings: ctx.settings,
          plataformas: ctx.lookups.platforms.map(p => ({id: String(p.id), ativo: p.ativo !== false})),
          hoje,
        })
        : null;

      if (want.has('saude') && acervo) {
        result.saude = {
          total_alertas: acervo.total,
          contadores_por_severidade: acervo.contadoresPorSeveridade,
          config: acervo.itens.filter(i => i.entidade === 'config'),
        };
      }
      if (want.has('pendencias') && acervo) {
        result.pendencias = acervo.itens.filter(i => i.entidade === 'conteudo' && i.codigo !== 'titulo-duplicado');
      }
      if (want.has('duplicidades') && acervo) {
        result.duplicidades = acervo.itens.filter(i => i.codigo === 'titulo-duplicado');
      }
      if (want.has('incompletas') && acervo) {
        result.incompletas = acervo.itens.filter(i => i.entidade === 'serie');
      }

      if (want.has('estoque')) {
        const estoqueBase = analisarEstoque({
          contents: ctx.contents,
          series: ctx.series,
          pilares: ctx.pilares,
          postIts: ctx.postIts,
          settings: ctx.settings,
        });
        const comprometidosIds = new Set(
          ctx.postIts.filter(p => p.date && p.contentId).map(p => p.contentId as string),
        );
        const naoPostados = ctx.contents.filter(c => c.status !== 'Postado' && !c.postedAt);
        const producaoComprometida = naoPostados.filter(c =>
          Boolean(c.publishDate || c.dataGravacaoPrevista || comprometidosIds.has(c.id)),
        ).length;
        const acervoCriativo = naoPostados.length - producaoComprometida;
        result.estoque = {
          ...estoqueBase,
          separacao_editorial: {
            acervo_criativo: acervoCriativo,
            producao_comprometida: producaoComprometida,
          },
        };
      }

      if (want.has('concentracao')) {
        const excecoesMapeadas = ctx.excecoesConcentracao
          .filter(e => typeof e.inicio === 'string' && typeof e.fim === 'string')
          .map(e => ({
            tipo: String(e.tipo ?? 'assunto'),
            alvoId: String(e.alvo_id ?? ''),
            platformId: typeof e.platform_id === 'string' ? e.platform_id : null,
            inicio: String(e.inicio).slice(0, 10),
            fim: String(e.fim).slice(0, 10),
          }));
        const conteudosJanela = ctx.contents
          .filter(c => c.publishDate && c.publishDate.slice(0, 10) >= inicio && c.publishDate.slice(0, 10) <= fim)
          .map(c => ({
            id: c.id,
            titulo: c.title,
            data: c.publishDate!.slice(0, 10),
            seriesId: c.seriesId,
            temas: c.temas,
            temaIds: c.temaIds,
            obras: c.obras,
            livroIds: c.livroIds,
            bibliotecaItemId: c.bibliotecaItemId,
          }));
        const alertasConc = analisarConcentracaoTematica({
          conteudos: conteudosJanela,
          temas: ctx.temasGrafo,
          relacoes: ctx.relacoesTemas,
          obras: ctx.obrasBiblioteca,
          excecoes: excecoesMapeadas,
        });
        result.concentracao = {
          limites: ctx.settings.concentracao ?? null,
          alertas: alertasConc,
          excecoes_ativas: excecoesMapeadas.filter(e => e.inicio <= fim && e.fim >= inicio),
        };
      }

      if (want.has('oticas')) {
        result.oticas = distribuicaoPorOtica({
          contents: ctx.contents,
          series: ctx.series,
          oticas: ctx.oticas,
        });
      }

      if (want.has('focos')) {
        result.focos = {
          vigentes: focosVigentesNaJanela(ctx.focos, intervalo),
          conflitos: detectarConflitosFocos({
            focos: ctx.focos,
            janela: intervalo,
            series: ctx.series,
            capacidadeSemanal: ctx.settings.limiteSemanal,
            pausas: ctx.pausas,
          }),
        };
      }

      if (want.has('compromissos')) {
        const itensNaGrade = ctx.contents
          .filter(c => {
            const d = c.publishDate?.slice(0, 10);
            if (d && d >= inicio && d <= fim) return true;
            return c.plataformas.some(p => p.publishDate && p.publishDate.slice(0, 10) >= inicio && p.publishDate.slice(0, 10) <= fim);
          })
          .map(c => {
            const dataRefItem = c.publishDate?.slice(0, 10)
              ?? c.plataformas.find(p => p.publishDate && p.publishDate.slice(0, 10) >= inicio && p.publishDate.slice(0, 10) <= fim)?.publishDate?.slice(0, 10)
              ?? inicio;
            return montarItemParaCompromisso({
              id: c.id,
              contentId: c.id,
              data: dataRefItem,
              serieId: c.seriesId,
              pilarId: c.pilarId,
              formatoVisual: c.formatoVisual,
              series: ctx.series,
              plataformas: c.plataformas,
            });
          });
        result.compromissos = {
          ativos: ctx.compromissosFixos.filter(c => c.ativo !== false),
          vagas_abertas: projetarVagasCompromissos({
            compromissos: ctx.compromissosFixos,
            itensNaGrade,
            inicio,
            fim,
          }),
        };
      }

      if (want.has('continuidade_tematica')) {
        const ultimaPorAlvo = new Map<string, string>();
        for (const c of ctx.contents) {
          const d = (c.postedAt ?? c.publishDate)?.slice(0, 10);
          if (!d) continue;
          if (c.seriesId) {
            const k = `serie:${c.seriesId}`;
            if (!ultimaPorAlvo.has(k) || d > ultimaPorAlvo.get(k)!) ultimaPorAlvo.set(k, d);
          }
          for (const tid of c.temaIds) {
            const k = `tema:${tid}`;
            if (!ultimaPorAlvo.has(k) || d > ultimaPorAlvo.get(k)!) ultimaPorAlvo.set(k, d);
          }
        }
        result.continuidade_tematica = avaliarContinuidadeTematica({
          regras: ctx.regrasContinuidadeTematica,
          ultimaAparicaoPorAlvo: ultimaPorAlvo,
          hoje: fim,
        });
      }

      if (want.has('capacidade')) {
        const capacidadeSemana = calcularCapacidadeProducao({
          semana: intervalo,
          contents: ctx.contents,
          series: ctx.series,
          settings: ctx.settings,
          disponibilidade: args.disponibilidade_semana as ModoDisponibilidadeSemana,
          compromissosAgenda: ctx.agenda.map(a => ({
            id: String(a.id),
            date: String(a.date).slice(0, 10),
            titulo: typeof a.title === 'string' ? a.title : null,
          })),
          pausas: ctx.pausas,
        });
        const minimaComprometida = capacidadeMinimaComprometida(
          ctx.series as SerieComFaixaFrequencia[],
          undefined,
          ctx.temporadas,
          inicio,
        );
        result.capacidade = {
          producao_semana: capacidadeSemana,
          minima_comprometida_semanal: minimaComprometida,
        };
      }

      if (want.has('distribuicao')) {
        result.distribuicao = distribuicaoJanelaMovel({
          contents: ctx.contents,
          series: ctx.series,
          settings: ctx.settings,
          hoje: fim,
        });
      }

      if (want.has('conflitos')) {
        const capacidadeBase = ctx.settings.limiteSemanal ?? 7;
        result.conflitos = diagnosticarConflitosFrequencia(
          ctx.series as SerieComFaixaFrequencia[],
          capacidadeBase,
          ctx.temporadas,
          ctx.pausas,
          intervalo,
          inicio,
        );
      }

      if (want.has('frequencias_compartilhadas') || want.has('continuidade')) {
        const seriesApuracao = ctx.series as SerieDaApuracao[];
        const arvoreRegra: NoDaRegra[] = ctx.series.map(s => ({
          id: s.id,
          parentId: s.parentId,
          tipoAgrupamento: s.tipoAgrupamento,
          usaTemporadas: s.usaTemporadas,
          ativa: s.ativa,
          status: s.status === 'pausada' ? null : s.status,
        }));
        const familiasColetivas = seriesApuracao.filter(
          s => ehFamiliaNaArvore(s.id, arvoreRegra) && Boolean(faixaColetivaDaFamilia(s)),
        );
        const conteudosColetivos: ConteudoColetivo[] = ctx.contents.map(c => ({
          id: c.id,
          serieId: c.seriesId,
          seriesId: c.seriesId,
          scheduledDate: c.publishDate,
          publishedAt: c.postedAt,
          status: c.status,
          publications: c.plataformas.map(p => ({
            scheduledDate: p.publishDate ?? null,
            status: p.status ?? null,
          })),
        }));
        const postItsColetivos: PostItColetivo[] = ctx.postIts.map(p => ({
          id: p.id,
          date: p.date,
          contentId: p.contentId,
          serieId: p.serieId,
        }));
        const apuracoesFamilias = familiasColetivas.map(fam =>
          apurarFamiliaColetiva(fam, seriesApuracao, conteudosColetivos, postItsColetivos, intervalo, ctx.pausas),
        );
        if (want.has('frequencias_compartilhadas')) {
          result.frequencias_compartilhadas = apuracoesFamilias;
        }
        if (want.has('continuidade')) {
          result.continuidade = {
            familias_coletivas: apuracoesFamilias.map(f => ({
              familia_id: f.familiaId,
              nome: f.nome,
              status: f.statusFaixa,
              planejados: f.planejados,
              confirmados: f.confirmados,
              publicados: f.publicados,
              pendencias_individuais: f.pendenciasIndividuais,
            })),
          };
        }
      }

      if (want.has('producao_vs_distribuicao')) {
        result.producao_vs_distribuicao = resumoProducaoEDistribuicao({
          contents: ctx.contents,
          contas: ctx.lookups.platforms.map(p => ({
            id: String(p.id),
            nome: String(p.nome ?? p.id),
            ativo: p.ativo !== false,
          })),
          periodo: intervalo,
          redeReferenciaId: ctx.settings.redeReferenciaId,
          metasConta: ctx.metasConta.map(m => ({
            platformId: String(m.platform_id),
            vigenteDesde: String(m.vigente_desde).slice(0, 10),
            limiteSemanal: typeof m.limite_semanal === 'number' ? m.limite_semanal : null,
            proporcaoFuncoes: null,
            parcelasFormato: (m.parcelas_formato && typeof m.parcelas_formato === 'object' ? m.parcelas_formato : null) as Record<string, number> | null,
            minimoSemanal: typeof m.minimo_semanal === 'number' ? m.minimo_semanal : null,
            maximoSemanal: typeof m.maximo_semanal === 'number' ? m.maximo_semanal : null,
            metasOrigem: (m.metas_origem && typeof m.metas_origem === 'object' ? m.metas_origem : null) as never,
            regrasDiasSemana: (m.regras_dias_semana && typeof m.regras_dias_semana === 'object' ? m.regras_dias_semana : null) as never,
          })),
        });
      }

      if (want.has('ciclo_28d')) {
        const regrasCiclo: RegraDistribuicaoCiclo[] = ctx.distribuicaoCiclo.map(r => ({
          id: String(r.id),
          nome: String(r.nome ?? ''),
          ativo: r.ativo !== false,
          modoCiclo: (r.modo_ciclo === 'movel' ? 'movel' : 'encadeado') as RegraDistribuicaoCiclo['modoCiclo'],
          periodoDias: typeof r.periodo_dias === 'number' ? r.periodo_dias : 28,
          dataAncora: typeof r.data_ancora === 'string' ? r.data_ancora.slice(0, 10) : '2026-12-28',
          vigenteDesde: typeof r.vigente_desde === 'string' ? r.vigente_desde.slice(0, 10) : null,
          vigenteAte: typeof r.vigente_ate === 'string' ? r.vigente_ate.slice(0, 10) : null,
          platformId: typeof r.platform_id === 'string' ? r.platform_id : null,
          formato: typeof r.formato === 'string' ? r.formato : null,
          origemPublicacao: (r.origem_publicacao === 'exclusivo' || r.origem_publicacao === 'republicacao' ? r.origem_publicacao : 'todos') as RegraDistribuicaoCiclo['origemPublicacao'],
          alvoTipo: r.alvo_tipo as RegraDistribuicaoCiclo['alvoTipo'],
          alvoId: typeof r.alvo_id === 'string' ? r.alvo_id : null,
          excluirSeriesIds: Array.isArray(r.excluir_series_ids) ? (r.excluir_series_ids as string[]) : [],
          incluirSeriesIds: Array.isArray(r.incluir_series_ids) ? (r.incluir_series_ids as string[]) : [],
          minimo: typeof r.minimo === 'number' ? r.minimo : null,
          desejado: typeof r.desejado === 'number' ? r.desejado : null,
          maximo: typeof r.maximo === 'number' ? r.maximo : null,
          tipoVaga: (r.tipo_vaga === 'adicional' || r.tipo_vaga === 'transversal' ? r.tipo_vaga : 'regular') as RegraDistribuicaoCiclo['tipoVaga'],
          rotacaoFilhos: r.rotacao_filhos !== false,
        }));
        const itensCiclo: ItemParaCiclo[] = ctx.contents
          .filter(c => c.publishDate || c.postedAt)
          .map(c => ({
            id: c.id,
            contentId: c.id,
            data: String(c.postedAt ?? c.publishDate).slice(0, 10),
            serieId: c.seriesId,
            pilarId: c.pilarId,
            formatoVisual: c.formatoVisual,
            oticaIds: c.oticaIds,
            temaIds: c.temaIds,
            platformIds: c.plataformas.map(p => p.platformId),
            destinos: c.plataformas.map(p => ({
              platformId: p.platformId,
              formato: p.formatoPublicacao ?? c.formatoVisual ?? null,
              publicationKind: p.publicationKind ?? null,
            })),
            estado: c.postedAt ? 'publicado' : 'confirmado',
          }));
        result.ciclo_28d = avaliarDistribuicaoCiclo({
          regras: regrasCiclo,
          itens: itensCiclo,
          dataReferencia: inicio,
          series: ctx.series,
          temas: ctx.temasGrafo,
          relacoesTemas: ctx.relacoesTemas,
        });
      }

      return json(result);
    }),
  );
}
