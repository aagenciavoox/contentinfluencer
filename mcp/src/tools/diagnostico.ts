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
import type {PublicacaoStatus} from '../../../src/lib/databaseTypes.ts';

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
] as const;

const DISPONIBILIDADES = ['normal', 'reduzida', 'ampliada', 'pausa-gravacao'] as const;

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

export async function carregarContextoEditorial(session: Session) {
  const {client, userId} = session;
  const [lookups, temporadasRes, contentsRes, contaRes, pausas, postits, agenda] = await Promise.all([
    loadLookups(session),
    carregarTemporadas(session),
    readCompat(
      'conteúdos diagnóstico',
      `writing_mode, temporada_id, ${CONTENT_LIST_COLUMNS}`,
      cols => client.from('contents').select(cols).eq('user_id', userId).is('deleted_at', null).is('archived_at', null).limit(3000),
    ),
    readCompat(
      'editorial_conta diagnóstico',
      'rede_referencia_id, limite_semanal, minimo_semanal, maximo_semanal, gravacao_minimo_semanal, gravacao_meta_semanal, gravacao_maximo_semanal, reserva_prontos, reserva_fora_series_semanal, proporcao_funcoes, dias_gravacao, limite_gravacoes_dia, antecedencia_postagem_dias',
      cols => client.from('editorial_conta').select(cols).eq('user_id', userId).maybeSingle(),
    ),
    lerOpcional(
      'pausas',
      'id, inicio, fim, escopo, platform_id, serie_id, nota',
      cols => client.from('editorial_pausa').select(cols).eq('user_id', userId),
    ),
    lerOpcional(
      'postits',
      'id, date, texto, content_id, serie_id, pilar_id, objetivo, fixado',
      cols => client.from('planejamento_postits').select(cols).eq('user_id', userId),
    ),
    lerOpcional(
      'agenda',
      'id, date, title, tipo, completed_at',
      cols => client.from('agenda_items').select(cols).eq('user_id', userId).is('deleted_at', null),
    ),
  ]);

  const contentsRaw = (contentsRes.data ?? []) as Row[];
  const conta = (contaRes.data ?? null) as Row | null;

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
    plataformas: Array.isArray(row.content_plataformas)
      ? (row.content_plataformas as Row[]).map(p => ({
        id: String(p.id ?? ''),
        contentId: String(row.id),
        platformId: String(p.platform_id ?? ''),
        publishDate: typeof p.publish_date === 'string' ? p.publish_date : null,
        publishTime: typeof p.publish_time === 'string' ? p.publish_time : null,
        status: typeof p.status === 'string' ? (p.status as PublicacaoStatus) : undefined,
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
  }));

  const settingsMapeadas = {
    redeReferenciaId: typeof conta?.rede_referencia_id === 'string' ? conta.rede_referencia_id : null,
    limiteSemanal: typeof conta?.limite_semanal === 'number' ? conta.limite_semanal : null,
    reservaForaSeriesSemanal: typeof conta?.reserva_fora_series_semanal === 'number' ? conta.reserva_fora_series_semanal : null,
    proporcaoFuncoes: (conta?.proporcao_funcoes && typeof conta.proporcao_funcoes === 'object' ? conta.proporcao_funcoes : null) as Record<string, number> | null,
    diasGravacao: Array.isArray(conta?.dias_gravacao) ? conta.dias_gravacao as number[] : [],
    limiteGravacoesDia: typeof conta?.limite_gravacoes_dia === 'number' ? conta.limite_gravacoes_dia : null,
    gravacaoMetaSemanal: typeof conta?.gravacao_meta_semanal === 'number' ? conta.gravacao_meta_semanal : null,
    gravacaoMaximoSemanal: typeof conta?.gravacao_maximo_semanal === 'number' ? conta.gravacao_maximo_semanal : null,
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

  return {
    lookups,
    contents: contentsMapeados,
    series: seriesMapeadas,
    pilares: pilaresMapeados,
    temporadas: temporadasParaCapacidade,
    postIts: postItsMapeados,
    pausas: pausasMapeadas,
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

      const ctx = await carregarContextoEditorial(session);
      const result: Row = {hoje, intervalo};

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
        result.estoque = analisarEstoque({
          contents: ctx.contents,
          series: ctx.series,
          pilares: ctx.pilares,
          postIts: ctx.postIts,
          settings: ctx.settings,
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
          hoje,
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
          hoje,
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
          hoje,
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

      return json(result);
    }),
  );
}
