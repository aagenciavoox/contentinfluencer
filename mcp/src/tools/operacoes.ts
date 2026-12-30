import type {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {z} from 'zod';
import {
  CONTENT_STATUSES,
  FUNCOES,
  check,
  invalidateLookups,
  json,
  loadLookups,
  newId,
  normalizeStatus,
  nowIso,
  readCompat,
  resolvePilar,
  resolveSerie,
  todaySaoPaulo,
  tool,
  writeCompat,
  type Row,
} from '../lib.ts';
import type {Session} from '../supabase.ts';
import {
  assinaturaRegistros,
  planejarReversaoSegura,
  simularAtualizacaoEmLote,
  type ConteudoLoteLike,
  type SnapshotAlteracaoLote,
} from '../../../src/features/editorial/lib/operacoesLote.ts';
import {
  sugerirGradeSemana,
  type ModoPlanejamento,
} from '../../../src/features/planejamento/lib/sugerirGradeSemana.ts';
import {
  simularCenarios,
  sugerirGradeMultiSemana,
  type TipoCenarioSimulacao,
} from '../../../src/features/planejamento/lib/sugerirGradeMultiSemana.ts';
import type {ModoDisponibilidadeSemana} from '../../../src/features/planejamento/lib/capacidadeProducao.ts';
import {lerCenariosCapacidade, POLITICA_RECUPERACAO_PADRAO} from '../../../src/features/editorial/lib/cenariosCapacidade.ts';
import {carregarContextoEditorial} from './diagnostico.ts';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD');

const CAMPO_PARA_COLUNA: Record<string, string> = {
  pilarId: 'pilar_id',
  pilarOrigem: 'pilar_origem',
  seriesId: 'series_id',
  formatoVisual: 'formato_visual',
  energiaNecessaria: 'energia_necessaria',
  funcao: 'funcao',
  funcaoOrigem: 'funcao_origem',
  contaNaGrade: 'conta_na_grade',
  contaNaGradeOrigem: 'conta_na_grade_origem',
  temporadaId: 'temporada_id',
  dependeDaOrigem: 'depende_da_origem',
  versaoVigente: 'versao_vigente',
  fluxoProducao: 'fluxo_producao',
  oticasOrigem: 'oticas_origem',
  status: 'status',
};

const COLUNAS_LOTE = [
  'id',
  'title',
  'status',
  'pilar_id',
  'pilar_origem',
  'series_id',
  'formato_visual',
  'energia_necessaria',
  'funcao',
  'funcao_origem',
  'conta_na_grade',
  'conta_na_grade_origem',
  'temporada_id',
  'depende_da_origem',
  'versao_vigente',
  'classificacao_congelada_em',
  'deleted_at',
  'updated_at',
].join(', ');

function addDaysIso(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function rowParaConteudoLote(row: Row): ConteudoLoteLike & Record<string, unknown> {
  return {
    id: String(row.id),
    title: typeof row.title === 'string' ? row.title : '',
    status: normalizeStatus(row.status),
    pilarId: typeof row.pilar_id === 'string' ? row.pilar_id : null,
    pilarOrigem: typeof row.pilar_origem === 'string' ? row.pilar_origem : null,
    seriesId: typeof row.series_id === 'string' ? row.series_id : null,
    formatoVisual: typeof row.formato_visual === 'string' ? row.formato_visual : null,
    energiaNecessaria: typeof row.energia_necessaria === 'string' ? row.energia_necessaria : null,
    funcao: typeof row.funcao === 'string' ? row.funcao : null,
    funcaoOrigem: typeof row.funcao_origem === 'string' ? row.funcao_origem : null,
    contaNaGrade: row.conta_na_grade !== false,
    contaNaGradeOrigem: typeof row.conta_na_grade_origem === 'string' ? row.conta_na_grade_origem : null,
    temporadaId: typeof row.temporada_id === 'string' ? row.temporada_id : null,
    dependeDaOrigem: row.depende_da_origem === true,
    versaoVigente: row.versao_vigente !== false,
    classificacaoCongeladaEm: typeof row.classificacao_congelada_em === 'string' ? row.classificacao_congelada_em : null,
    deletedAt: typeof row.deleted_at === 'string' ? row.deleted_at : null,
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
  };
}

function patchCamelParaDb(patch: Record<string, unknown>): Row {
  const out: Row = {};
  for (const [chave, valor] of Object.entries(patch)) {
    const coluna = CAMPO_PARA_COLUNA[chave];
    if (coluna) out[coluna] = valor;
  }
  return out;
}

async function gravarOperacaoLog(
  session: Session,
  input: {tipo: string; resumo: string; snapshotAntes: unknown; afetadosCount: number},
): Promise<string | null> {
  const id = newId();
  const res = await session.client.from('editorial_operacoes_log').insert({
    id,
    user_id: session.userId,
    tipo: input.tipo,
    origem: 'mcp',
    resumo: input.resumo,
    snapshot_antes: input.snapshotAntes,
    afetados_count: input.afetadosCount,
  });
  if (res.error) {
    if (/editorial_operacoes_log|does not exist|schema cache|could not find/i.test(res.error.message ?? '')) {
      return null;
    }
    throw new Error(`editorial_operacoes_log: ${res.error.message}`);
  }
  return id;
}

export function registerOperacoes(server: McpServer) {
  server.registerTool(
    'atualizar_conteudos_em_lote',
    {
      title: 'Atualizar conteúdos em lote',
      description:
        'Atualiza metadados de vários conteúdos de forma segura com simulação prévia (simular=true por padrão) e assinatura de versão. ' +
        'Nunca altera texto/HTML de roteiros. Ao aplicar (simular=false), exige a assinatura retornada na simulação para bloquear aplicação defasada, ' +
        'grava apenas os campos alterados e registra a operação em editorial_operacoes_log (origem="mcp").',
      inputSchema: {
        ids: z.array(z.string().min(1)).min(1).max(100),
        patch: z.object({
          pilar: z.string().nullable().optional().describe('Nome ou id do pilar (null limpa)'),
          serie: z.string().nullable().optional().describe('Nome ou id da série (null limpa)'),
          formato: z.string().nullable().optional(),
          energia: z.enum(['baixa', 'média', 'alta']).nullable().optional(),
          funcao: z.enum([...FUNCOES, 'da_serie', 'nenhuma']).nullable().optional(),
          conta_na_grade: z.boolean().optional(),
          temporada_id: z.string().nullable().optional(),
          depende_da_origem: z.boolean().optional(),
          versao_vigente: z.boolean().optional(),
          fluxo_producao: z.enum(['completo', 'simplificado']).nullable().optional(),
          oticas_origem: z.enum(['herdada', 'escolhida', 'nenhuma']).optional(),
          status: z.enum(CONTENT_STATUSES).optional(),
        }),
        simular: z.boolean().default(true).describe('true = apenas simula e devolve assinatura; false = aplica'),
        assinatura: z.string().optional().describe('Assinatura retornada por simular=true (obrigatória quando simular=false)'),
      },
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const patchCamel: Record<string, unknown> = {};

      if (args.patch.pilar !== undefined) {
        const pilarId = args.patch.pilar === null || args.patch.pilar === '' ? null : (resolvePilar(lookups, args.patch.pilar) ?? null);
        patchCamel.pilarId = pilarId;
        patchCamel.pilarOrigem = pilarId ? 'escolhida' : 'nenhuma';
      }
      if (args.patch.serie !== undefined) {
        patchCamel.seriesId = args.patch.serie === null || args.patch.serie === '' ? null : (resolveSerie(lookups, args.patch.serie) ?? null);
      }
      if (args.patch.formato !== undefined) patchCamel.formatoVisual = args.patch.formato || null;
      if (args.patch.energia !== undefined) patchCamel.energiaNecessaria = args.patch.energia;
      if (args.patch.funcao !== undefined) {
        if (args.patch.funcao === null) {
          patchCamel.funcao = null;
          patchCamel.funcaoOrigem = null;
        } else if (args.patch.funcao === 'da_serie') {
          patchCamel.funcao = null;
          patchCamel.funcaoOrigem = 'herdada';
        } else if (args.patch.funcao === 'nenhuma') {
          patchCamel.funcao = null;
          patchCamel.funcaoOrigem = 'nenhuma';
        } else {
          patchCamel.funcao = args.patch.funcao;
          patchCamel.funcaoOrigem = 'escolhida';
        }
      }
      if (args.patch.conta_na_grade !== undefined) {
        patchCamel.contaNaGrade = args.patch.conta_na_grade;
        patchCamel.contaNaGradeOrigem = 'manual';
      }
      if (args.patch.temporada_id !== undefined) patchCamel.temporadaId = args.patch.temporada_id || null;
      if (args.patch.depende_da_origem !== undefined) patchCamel.dependeDaOrigem = args.patch.depende_da_origem;
      if (args.patch.versao_vigente !== undefined) patchCamel.versaoVigente = args.patch.versao_vigente;
      if (args.patch.status !== undefined) patchCamel.status = args.patch.status;

      if (Object.keys(patchCamel).length === 0) throw new Error('Nenhum campo de metadados informado em patch.');

      const loaded = await readCompat('lote de conteúdos', COLUNAS_LOTE, cols =>
        session.client.from('contents').select(cols).eq('user_id', session.userId).in('id', args.ids));
      const contents = ((loaded.data ?? []) as Row[]).map(rowParaConteudoLote);
      const seriesLote = lookups.series.map(s => ({
        id: String(s.id),
        name: typeof s.name === 'string' ? s.name : '',
        deletedAt: typeof s.deleted_at === 'string' ? s.deleted_at : null,
      }));

      const simulacao = simularAtualizacaoEmLote({
        contents,
        ids: args.ids,
        patch: patchCamel,
        series: seriesLote,
      });

      if (args.simular) {
        return json({
          simulado: true,
          afetados_count: simulacao.afetadosCount,
          alteracoes: simulacao.alteracoes,
          conflitos: simulacao.conflitos,
          assinatura: simulacao.assinatura,
        });
      }

      if (!args.assinatura) {
        throw new Error(
          'Para aplicar (simular=false), informe a assinatura obtida em simular=true. ' +
          `Assinatura atual: ${simulacao.assinatura}`,
        );
      }
      const assinaturaAtual = assinaturaRegistros(contents.filter(c => c.deletedAt == null));
      if (args.assinatura !== simulacao.assinatura || args.assinatura !== assinaturaAtual) {
        throw new Error(
          'Os conteúdos foram alterados desde a simulação (assinatura defasada). ' +
          `Esperada: ${args.assinatura}; atual: ${simulacao.assinatura}. Execute simular=true novamente.`,
        );
      }

      const now = nowIso();
      const omitidas = new Set<string>();
      for (const alt of simulacao.alteracoes) {
        const dbPatch = patchCamelParaDb(alt.depois);
        if (Object.keys(dbPatch).length === 0) continue;
        const dropped = await writeCompat('aplicar lote', {...dbPatch, updated_at: now}, row =>
          session.client.from('contents').update(row).eq('id', alt.id).eq('user_id', session.userId));
        for (const col of dropped) omitidas.add(col);
      }

      const operacaoId = await gravarOperacaoLog(session, {
        tipo: 'atualizar_conteudos_em_lote',
        resumo: `Atualizou em lote ${simulacao.afetadosCount} conteúdo(s): ${Object.keys(patchCamel).join(', ')}`,
        snapshotAntes: simulacao.alteracoes,
        afetadosCount: simulacao.afetadosCount,
      });

      return json({
        aplicado: true,
        operacao_id: operacaoId,
        afetados_count: simulacao.afetadosCount,
        conflitos: simulacao.conflitos,
        ...(omitidas.size > 0 ? {colunas_omitidas: [...omitidas]} : {}),
      });
    }),
  );

  server.registerTool(
    'mesclar_series',
    {
      title: 'Mesclar séries',
      description:
        'Reaponta conteúdos, temporadas, séries filhas e post-its de uma série de origem para uma série de destino e opcionalmente arquiva a origem. ' +
        'simular=true (padrão) retorna a prévia de quantos itens serão afetados sem alterar o banco; simular=false chama a RPC transacional mesclar_series e registra no log.',
      inputSchema: {
        origem: z.string().min(1).describe('Nome ou id da série de origem'),
        destino: z.string().min(1).describe('Nome ou id da série de destino'),
        arquivar_origem: z.boolean().default(true).describe('Arquiva a série de origem após mesclar'),
        simular: z.boolean().default(true).describe('true = apenas prévia; false = executa RPC mesclar_series'),
      },
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const origemId = resolveSerie(lookups, args.origem);
      const destinoId = resolveSerie(lookups, args.destino);
      if (!origemId) throw new Error(`Série de origem não encontrada: ${args.origem}`);
      if (!destinoId) throw new Error(`Série de destino não encontrada: ${args.destino}`);
      if (origemId === destinoId) throw new Error('Origem e destino devem ser séries distintas.');

      const origemNome = lookups.serieName(origemId);
      const destinoNome = lookups.serieName(destinoId);

      const [contentsRes, temporadasRes, filhasRes, postitsRes] = await Promise.all([
        session.client.from('contents').select('id', {count: 'exact', head: true}).eq('user_id', session.userId).eq('series_id', origemId),
        session.client.from('temporadas').select('id', {count: 'exact', head: true}).eq('user_id', session.userId).eq('serie_id', origemId),
        session.client.from('series').select('id', {count: 'exact', head: true}).eq('user_id', session.userId).eq('parent_id', origemId).neq('id', destinoId),
        session.client.from('planejamento_postits').select('id', {count: 'exact', head: true}).eq('user_id', session.userId).eq('serie_id', origemId),
      ]);

      const contagem = {
        contents: contentsRes.count ?? 0,
        temporadas: temporadasRes.error ? 0 : (temporadasRes.count ?? 0),
        series_filhas: filhasRes.count ?? 0,
        postits: postitsRes.error ? 0 : (postitsRes.count ?? 0),
      };

      if (args.simular) {
        return json({
          simulado: true,
          origem: {id: origemId, nome: origemNome},
          destino: {id: destinoId, nome: destinoNome},
          arquivar_origem: args.arquivar_origem,
          afetados_previstos: contagem,
          aviso: 'Nenhuma alteração feita. Chame novamente com simular=false para executar.',
        });
      }

      const rpcRes = await session.client.rpc('mesclar_series', {
        p_origem_id: origemId,
        p_destino_id: destinoId,
        p_arquivar_origem: args.arquivar_origem,
      });
      if (rpcRes.error) {
        throw new Error(`mesclar_series: ${rpcRes.error.message}`);
      }
      invalidateLookups();

      const totalAfetados = contagem.contents + contagem.temporadas + contagem.series_filhas + contagem.postits;
      const operacaoId = await gravarOperacaoLog(session, {
        tipo: 'mesclar_series',
        resumo: `Mesclou série "${origemNome}" em "${destinoNome}"`,
        snapshotAntes: {
          origem: {id: origemId, nome: origemNome},
          destino: {id: destinoId, nome: destinoNome},
          arquivar_origem: args.arquivar_origem,
          contagem,
        },
        afetadosCount: totalAfetados,
      });

      return json({
        mesclado: true,
        origem: {id: origemId, nome: origemNome},
        destino: {id: destinoId, nome: destinoNome},
        resultado: rpcRes.data ?? contagem,
        operacao_id: operacaoId,
      });
    }),
  );

  server.registerTool(
    'propor_planejamento',
    {
      title: 'Propor planejamento semanal ou multi-semana',
      description:
        'Usa o planejador determinístico do app (sugerirGradeSemana / sugerirGradeMultiSemana) para propor a grade de 1 a 8 semanas ou comparar cenários ' +
        '(recuperacao, minima, desejada, ampliada, disponibilidade-reduzida) sem alterar configurações permanentes. ' +
        'Distinção explícita: `disponibilidade` ajusta a capacidade operacional de produção/gravação mantendo a meta semanal vigente; ' +
        '`cenarios` ajusta as metas editoriais (globais e por plataforma) em conjunto com a capacidade operacional. ' +
        'Com aplicar=false (padrão), retorna a prévia explicada sem modificar nenhum dado. Com aplicar=true (apenas para 1 semana), grava apenas post-its preliminares (origem="sugestao").',
      inputSchema: {
        semana_inicio: dateSchema.describe('Segunda-feira (ou primeiro dia) da semana inicial (AAAA-MM-DD)'),
        semanas: z.number().int().min(1).max(8).default(1).describe('Horizonte em semanas (1 a 8). >1 executa simulação multi-semana sem persistir'),
        cenarios: z.array(z.enum(['recuperacao', 'minima', 'desejada', 'ampliada', 'disponibilidade-reduzida'])).optional()
          .describe('Se informado, compara cenários lado a lado sem alterar dados'),
        modo: z.enum(['organizar-estoque', 'planejar-semana', 'reorganizar', 'reorganizar-sugestoes', 'reorganizar-tudo']).default('planejar-semana'),
        disponibilidade: z.enum(['recuperacao', 'normal', 'reduzida', 'ampliada', 'pausa-gravacao']).default('normal'),
        politica_recuperacao: z.object({
          preservarObrigatorios: z.boolean().default(true),
          preservarSomenteConfirmados: z.boolean().default(false),
          apenasEstoquePronto: z.boolean().default(true),
          suspenderCobrancas: z.boolean().default(true),
        }).optional(),
        aplicar: z.boolean().default(false).describe('false = só prévia explicada; true = grava post-its preliminares (requer semanas=1 e sem cenarios)'),
      },
    },
    tool(async (args, session) => {
      const semana = {
        inicio: args.semana_inicio,
        fim: addDaysIso(args.semana_inicio, 6),
      };
      const hoje = todaySaoPaulo();
      const ctx = await carregarContextoEditorial(session, semana.inicio);

      const compromissosAgenda = ctx.agenda.map(a => ({
        id: String(a.id),
        date: String(a.date).slice(0, 10),
        titulo: typeof a.title === 'string' ? a.title : null,
      }));

      const vigenciasMapeadas = (ctx.vigencias ?? []).map(v => ({
        vigenteDesde: String(v.vigente_desde).slice(0, 10),
        limiteSemanal: typeof v.limite_semanal === 'number' ? v.limite_semanal : null,
        minimoSemanal: typeof v.minimo_semanal === 'number' ? v.minimo_semanal : null,
        maximoSemanal: typeof v.maximo_semanal === 'number' ? v.maximo_semanal : null,
        gravacaoMinimoSemanal: typeof v.gravacao_minimo_semanal === 'number' ? v.gravacao_minimo_semanal : null,
        gravacaoMetaSemanal: typeof v.gravacao_meta_semanal === 'number' ? v.gravacao_meta_semanal : null,
        gravacaoMaximoSemanal: typeof v.gravacao_maximo_semanal === 'number' ? v.gravacao_maximo_semanal : null,
        proporcaoFuncoes: (v.proporcao_funcoes && typeof v.proporcao_funcoes === 'object' ? v.proporcao_funcoes : null) as never,
      }));
      const regrasCicloMapeadas = (ctx.distribuicaoCiclo ?? []).map(r => ({
        id: String(r.id),
        nome: String(r.nome ?? ''),
        ativo: r.ativo !== false,
        modoCiclo: (r.modo_ciclo === 'movel' ? 'movel' : 'encadeado') as 'encadeado' | 'movel',
        periodoDias: typeof r.periodo_dias === 'number' ? r.periodo_dias : 28,
        dataAncora: typeof r.data_ancora === 'string' ? r.data_ancora.slice(0, 10) : '2026-12-28',
        vigenteDesde: typeof r.vigente_desde === 'string' ? r.vigente_desde.slice(0, 10) : null,
        vigenteAte: typeof r.vigente_ate === 'string' ? r.vigente_ate.slice(0, 10) : null,
        platformId: typeof r.platform_id === 'string' ? r.platform_id : null,
        formato: typeof r.formato === 'string' ? r.formato : null,
        origemPublicacao: (r.origem_publicacao === 'exclusivo' || r.origem_publicacao === 'republicacao' ? r.origem_publicacao : 'todos') as 'todos' | 'exclusivo' | 'republicacao',
        alvoTipo: r.alvo_tipo as never,
        alvoId: typeof r.alvo_id === 'string' ? r.alvo_id : null,
        excluirSeriesIds: Array.isArray(r.excluir_series_ids) ? (r.excluir_series_ids as string[]) : [],
        incluirSeriesIds: Array.isArray(r.incluir_series_ids) ? (r.incluir_series_ids as string[]) : [],
        minimo: typeof r.minimo === 'number' ? r.minimo : null,
        desejado: typeof r.desejado === 'number' ? r.desejado : null,
        maximo: typeof r.maximo === 'number' ? r.maximo : null,
        tipoVaga: (r.tipo_vaga === 'adicional' || r.tipo_vaga === 'transversal' ? r.tipo_vaga : 'regular') as 'regular' | 'adicional' | 'transversal',
        rotacaoFilhos: r.rotacao_filhos !== false,
      }));

      const cenariosConfig = lerCenariosCapacidade(ctx.settings.cenariosCapacidade);
      const politicaRecEfetiva = args.disponibilidade === 'recuperacao'
        ? (args.politica_recuperacao ?? cenariosConfig.recuperacao.politicaRecuperacao ?? POLITICA_RECUPERACAO_PADRAO)
        : (args.politica_recuperacao ?? null);

      const baseMulti = {
        semanaInicio: args.semana_inicio,
        semanas: args.semanas,
        modo: args.modo as ModoPlanejamento,
        contents: ctx.contents,
        series: ctx.series,
        postIts: ctx.postIts,
        compromissosAgenda,
        compromissosFixos: ctx.compromissosFixos,
        focos: ctx.focos,
        regrasCiclo: regrasCicloMapeadas,
        vigencias: vigenciasMapeadas,
        politicaRecuperacao: politicaRecEfetiva,
        regrasDiasSemana: ctx.settings.regrasDiasSemana,
        temasGrafo: ctx.temasGrafo,
        relacoesTemas: ctx.relacoesTemas,
        obrasBiblioteca: ctx.obrasBiblioteca,
        regrasContinuidadeTematica: ctx.regrasContinuidadeTematica,
        settings: ctx.settings,
        pausas: ctx.pausas,
        disponibilidade: args.disponibilidade as ModoDisponibilidadeSemana,
        hoje,
      };

      if (args.cenarios && args.cenarios.length > 0) {
        const comparacao = simularCenarios({
          base: baseMulti,
          cenarios: args.cenarios.map(tipo => ({
            id: tipo,
            nome: tipo,
            tipo: tipo as TipoCenarioSimulacao,
          })),
          metas: {
            minima: ctx.settings.minimoSemanal,
            desejada: ctx.settings.limiteSemanal,
            ampliada: ctx.settings.maximoSemanal,
          },
          cenariosConfig,
        });
        return json({
          aplicado: false,
          simulacao_cenarios: true,
          semanas: args.semanas,
          cenarios: comparacao,
        });
      }

      if (args.semanas > 1) {
        const multi = sugerirGradeMultiSemana(baseMulti);
        return json({
          aplicado: false,
          simulacao_multi_semana: true,
          ...multi,
        });
      }

      const proposta = sugerirGradeSemana({
        modo: args.modo as ModoPlanejamento,
        semana,
        contents: ctx.contents,
        series: ctx.series,
        postIts: ctx.postIts,
        compromissosAgenda,
        compromissosFixos: ctx.compromissosFixos,
        focos: ctx.focos,
        regrasCiclo: regrasCicloMapeadas,
        politicaRecuperacao: politicaRecEfetiva,
        regrasDiasSemana: ctx.settings.regrasDiasSemana,
        temasGrafo: ctx.temasGrafo,
        relacoesTemas: ctx.relacoesTemas,
        obrasBiblioteca: ctx.obrasBiblioteca,
        regrasContinuidadeTematica: ctx.regrasContinuidadeTematica,
        settings: ctx.settings,
        pausas: ctx.pausas,
        disponibilidade: args.disponibilidade as ModoDisponibilidadeSemana,
        hoje: semana.fim,
      });

      if (!args.aplicar) {
        return json({
          aplicado: false,
          semana,
          vigencia_aplicada: ctx.vigenciaAtiva?.vigente_desde ?? null,
          modo: args.modo,
          disponibilidade: args.disponibilidade,
          parametrosEfetivos: proposta.parametrosEfetivos ?? null,
          itensPreservados: proposta.itensPreservados,
          itensSugeridos: proposta.itensSugeridos,
          lacunas: proposta.lacunas,
          vagasCompromissos: proposta.vagasCompromissos ?? [],
          vagasResumo: proposta.vagasResumo ?? null,
          gargaloPrincipal: proposta.gargaloPrincipal ?? 'nenhum',
          avaliacaoCiclo: proposta.avaliacaoCiclo ?? null,
          alertasAlternancia: proposta.alertasAlternancia,
          alertasConcentracao: proposta.alertasConcentracao ?? [],
          oportunidadesContinuidade: proposta.oportunidadesContinuidade ?? [],
          conflitos: proposta.conflitos,
          resumoCapacidade: proposta.resumoCapacidade,
        });
      }

      // Nunca altera contents.publish_date nem post-its fixados: só cria/atualiza post-its preliminares.
      const now = nowIso();
      const postItsSemana = ctx.postIts.filter(p => p.date && p.date >= semana.inicio && p.date <= semana.fim);
      const criados: Row[] = [];
      const atualizados: Row[] = [];

      for (const item of proposta.itensSugeridos) {
        const existente = item.contentId
          ? postItsSemana.find(p => p.contentId === item.contentId && !p.fixado)
          : null;
        if (existente) {
          const patch: Row = {
            date: item.data,
            texto: item.titulo,
            serie_id: item.serieId,
            pilar_id: item.pilarId,
            objetivo: item.funcao,
            updated_at: now,
          };
          check('atualizar post-it do planejamento', await session.client
            .from('planejamento_postits')
            .update(patch)
            .eq('id', existente.id)
            .eq('user_id', session.userId));
          atualizados.push({id: existente.id, data: item.data, titulo: item.titulo, content_id: item.contentId});
        } else {
          const id = newId();
          const row: Row = {
            id,
            user_id: session.userId,
            date: item.data,
            texto: item.titulo,
            content_id: item.contentId,
            serie_id: item.serieId,
            pilar_id: item.pilarId,
            objetivo: item.funcao,
            fixado: false,
            origem: 'sugestao',
            updated_at: now,
          };
          await writeCompat('criar post-it do planejamento', row, payload =>
            session.client.from('planejamento_postits').insert(payload));
          criados.push({id, data: item.data, titulo: item.titulo, content_id: item.contentId});
        }
      }

      for (const lacuna of proposta.lacunas) {
        const id = newId();
        const textoLacuna = lacuna.serieNome ? `Sugestão: ${lacuna.serieNome}` : 'Sugestão de pauta';
        const row: Row = {
          id,
          user_id: session.userId,
          date: lacuna.data,
          texto: textoLacuna,
          content_id: null,
          serie_id: lacuna.serieId,
          pilar_id: lacuna.pilarId,
          objetivo: lacuna.funcao,
          fixado: false,
          origem: 'sugestao',
          updated_at: now,
        };
        await writeCompat('criar post-it de lacuna', row, payload =>
          session.client.from('planejamento_postits').insert(payload));
        criados.push({id, data: lacuna.data, titulo: textoLacuna, content_id: null});
      }

      const operacaoId = await gravarOperacaoLog(session, {
        tipo: 'propor_planejamento',
        resumo: `Aplicou rascunho de planejamento (${args.modo}) para ${semana.inicio} a ${semana.fim}`,
        snapshotAntes: {
          semana,
          modo: args.modo,
          postits_criados: criados.map(c => c.id),
          postits_atualizados: atualizados.map(a => a.id),
        },
        afetadosCount: criados.length + atualizados.length,
      });

      return json({
        aplicado: true,
        operacao_id: operacaoId,
        semana,
        modo: args.modo,
        postits_criados: criados,
        postits_atualizados: atualizados,
        itensPreservados: proposta.itensPreservados,
        alertasAlternancia: proposta.alertasAlternancia,
        conflitos: proposta.conflitos,
        resumoCapacidade: proposta.resumoCapacidade,
      });
    }),
  );

  server.registerTool(
    'historico_operacoes',
    {
      title: 'Histórico e reversão segura de operações',
      description:
        'Lista as operações registradas em editorial_operacoes_log ou reverte uma operação em lote usando planejarReversaoSegura ' +
        '(nunca sobrescreve silenciosamente campos que sofreram edição posterior). simular=true (padrão) mostra o plano antes de aplicar.',
      inputSchema: {
        acao: z.enum(['listar', 'reverter']),
        limite: z.number().int().min(1).max(50).default(20).describe('Para acao=listar'),
        operacao_id: z.string().uuid().optional().describe('Id da operação em editorial_operacoes_log (para acao=reverter)'),
        simular: z.boolean().default(true).describe('Para acao=reverter: true = prévia segura; false = executa reversão'),
      },
    },
    tool(async (args, session) => {
      if (args.acao === 'listar') {
        const res = await session.client
          .from('editorial_operacoes_log')
          .select('id, tipo, origem, resumo, afetados_count, revertida_em, created_at')
          .eq('user_id', session.userId)
          .order('created_at', {ascending: false})
          .limit(args.limite);
        if (res.error) {
          if (/editorial_operacoes_log|does not exist|schema cache|could not find/i.test(res.error.message ?? '')) {
            return json({itens: [], aviso: 'Tabela editorial_operacoes_log ainda não aplicada no banco.'});
          }
          throw new Error(`editorial_operacoes_log: ${res.error.message}`);
        }
        return json({itens: res.data ?? []});
      }

      // acao === 'reverter'
      if (!args.operacao_id) throw new Error('Informe operacao_id para reverter.');
      const logRow = check('operação', await session.client
        .from('editorial_operacoes_log')
        .select('*')
        .eq('user_id', session.userId)
        .eq('id', args.operacao_id)
        .maybeSingle()) as Row | null;
      if (!logRow) throw new Error(`Operação não encontrada: ${args.operacao_id}`);
      if (logRow.revertida_em) {
        throw new Error(`Esta operação já foi revertida em ${logRow.revertida_em}.`);
      }

      if (logRow.tipo === 'converter_estrutura_serie' && logRow.snapshot_antes && typeof logRow.snapshot_antes === 'object') {
        const snap = logRow.snapshot_antes as {
          serie?: {id: string; name?: string; tipo_agrupamento: string | null; parent_id: string | null};
          filhos?: Array<{id: string; name?: string; tipo_agrupamento: string | null; parent_id: string | null}>;
        };
        if (!snap.serie?.id) throw new Error('Snapshot de conversão incompleto.');
        if (args.simular) {
          return json({
            simulado: true,
            operacao_id: logRow.id,
            tipo: logRow.tipo,
            resumo: logRow.resumo,
            serie_restaurada: snap.serie,
            filhos_restaurados: snap.filhos ?? [],
          });
        }
        const now = nowIso();
        await writeCompat('reverter conversão série', {
          tipo_agrupamento: snap.serie.tipo_agrupamento,
          parent_id: snap.serie.parent_id,
          updated_at: now,
        }, row => session.client.from('series').update(row).eq('id', snap.serie!.id).eq('user_id', session.userId));
        for (const filho of snap.filhos ?? []) {
          await writeCompat('reverter filho conversão', {
            tipo_agrupamento: filho.tipo_agrupamento,
            parent_id: filho.parent_id,
            updated_at: now,
          }, row => session.client.from('series').update(row).eq('id', filho.id).eq('user_id', session.userId));
        }
        check('marcar operação revertida', await session.client
          .from('editorial_operacoes_log')
          .update({revertida_em: now})
          .eq('id', logRow.id)
          .eq('user_id', session.userId));
        invalidateLookups();
        return json({
          revertida: true,
          operacao_id: logRow.id,
          serie_restaurada: snap.serie.id,
          filhos_restaurados: (snap.filhos ?? []).length,
        });
      }

      if (logRow.tipo === 'propor_planejamento' && logRow.snapshot_antes && typeof logRow.snapshot_antes === 'object') {
        const snap = logRow.snapshot_antes as {postits_criados?: string[]};
        const idsCriados = snap.postits_criados ?? [];
        if (args.simular) {
          return json({
            simulado: true,
            operacao_id: logRow.id,
            tipo: logRow.tipo,
            resumo: logRow.resumo,
            postits_sugeridos_a_remover: idsCriados,
          });
        }
        if (idsCriados.length > 0) {
          // Remove apenas post-its que ainda são sugestões não fixadas (preserva decisões manuais!)
          check('reverter postits sugeridos', await session.client
            .from('planejamento_postits')
            .delete()
            .in('id', idsCriados)
            .eq('user_id', session.userId)
            .eq('fixado', false)
            .eq('origem', 'sugestao'));
        }
        check('marcar operação revertida', await session.client
          .from('editorial_operacoes_log')
          .update({revertida_em: nowIso()})
          .eq('id', logRow.id)
          .eq('user_id', session.userId));
        return json({revertida: true, operacao_id: logRow.id, postits_removidos_tentados: idsCriados.length});
      }

      if (!Array.isArray(logRow.snapshot_antes)) {
        throw new Error(`A operação "${logRow.tipo}" não possui snapshot reversível por registro.`);
      }

      const snapshotAntes = logRow.snapshot_antes as SnapshotAlteracaoLote[];
      const ids = [...new Set(snapshotAntes.map(item => item.id).filter(Boolean))];
      const loaded = await readCompat('conteúdos para reversão', COLUNAS_LOTE, cols =>
        session.client.from('contents').select(cols).eq('user_id', session.userId).in('id', ids));
      const registrosAtuais = ((loaded.data ?? []) as Row[]).map(rowParaConteudoLote);

      const plano = planejarReversaoSegura({
        logEntry: {
          id: String(logRow.id),
          operacao: String(logRow.tipo),
          executadoEm: String(logRow.created_at),
          snapshotAntes,
        },
        registrosAtuais,
      });

      if (args.simular) {
        return json({
          simulado: true,
          operacao_id: logRow.id,
          tipo: logRow.tipo,
          resumo: logRow.resumo,
          revertidos: plano.revertidos,
          ignorados_por_edicao_posterior: plano.ignoradosPorEdicaoPosterior,
          conflitos: plano.conflitos,
          assinatura_atual: plano.assinaturaAtual,
        });
      }

      const now = nowIso();
      for (const item of plano.revertidos) {
        const dbPatch = patchCamelParaDb(item.patch);
        if (Object.keys(dbPatch).length === 0) continue;
        await writeCompat('reverter operação', {...dbPatch, updated_at: now}, row =>
          session.client.from('contents').update(row).eq('id', item.id).eq('user_id', session.userId));
      }

      check('marcar operação revertida', await session.client
        .from('editorial_operacoes_log')
        .update({revertida_em: now})
        .eq('id', logRow.id)
        .eq('user_id', session.userId));

      return json({
        revertida: true,
        operacao_id: logRow.id,
        registros_revertidos: plano.revertidos.length,
        ignorados_por_edicao_posterior: plano.ignoradosPorEdicaoPosterior,
        conflitos: plano.conflitos,
      });
    }),
  );

  server.registerTool(
    'converter_estrutura_serie',
    {
      title: 'Converter série, quadro ou família',
      description:
        'Converte o tipo estrutural de um agrupamento (familia, serie ou quadro) preservando conteúdos, temporadas, vínculos e histórico. ' +
        'simular=true (padrão) mostra impacto em conteúdos, temporadas e filhos incompatíveis antes de aplicar. ' +
        'Se uma série tiver quadros filhos ao virar quadro, exige destino_filhos explícito (mover_para_pai ou promover_series) — nunca altera filhos silenciosamente. ' +
        'Registra snapshot em editorial_operacoes_log para reversão via historico_operacoes.',
      inputSchema: {
        serie: z.string().min(1).describe('Nome ou id da série/quadro/família a converter'),
        novo_tipo: z.enum(['familia', 'serie', 'quadro']),
        novo_pai: z.string().nullable().optional().describe('Nome ou id do novo pai (obrigatório quando novo_tipo="quadro")'),
        destino_filhos: z.enum(['bloquear', 'mover_para_pai', 'promover_series']).default('bloquear')
          .describe('O que fazer com quadros filhos quando uma série vira quadro'),
        simular: z.boolean().default(true).describe('true = apenas prévia de impacto; false = executa conversão transacional'),
      },
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const serieId = resolveSerie(lookups, args.serie);
      if (!serieId) throw new Error(`Série/agrupamento não encontrado: ${args.serie}`);
      const serieRow = lookups.series.find(s => s.id === serieId)!;
      const novoPaiId = args.novo_pai ? resolveSerie(lookups, args.novo_pai) : null;
      if (args.novo_pai && !novoPaiId) throw new Error(`Agrupamento pai não encontrado: ${args.novo_pai}`);

      if (args.novo_tipo === 'familia' && novoPaiId) {
        throw new Error('Uma família não pode ficar dentro de outro agrupamento.');
      }
      if (args.novo_tipo === 'quadro' && !novoPaiId) {
        throw new Error('Um quadro precisa de uma série pai (informe novo_pai).');
      }
      if (novoPaiId === serieId) {
        throw new Error('Um agrupamento não pode ficar dentro de si mesmo.');
      }

      const [contentsCountRes, temporadasCountRes] = await Promise.all([
        session.client.from('contents').select('id', {count: 'exact', head: true}).eq('user_id', session.userId).eq('series_id', serieId),
        session.client.from('temporadas').select('id', {count: 'exact', head: true}).eq('user_id', session.userId).eq('serie_id', serieId),
      ]);
      const filhos = lookups.series.filter(s => s.parent_id === serieId);

      if (args.simular) {
        const bloqueado = args.novo_tipo === 'quadro' && filhos.length > 0 && args.destino_filhos === 'bloquear';
        return json({
          simulado: true,
          serie: {id: serieId, nome: serieRow.name, tipo_atual: serieRow.tipo_agrupamento ?? 'serie', parent_atual: serieRow.parent_id ?? null},
          conversao: {novo_tipo: args.novo_tipo, novo_pai: novoPaiId, destino_filhos: args.destino_filhos},
          preservados: {
            conteudos: contentsCountRes.count ?? 0,
            temporadas: temporadasCountRes.count ?? 0,
          },
          filhos_afetados: filhos.map(f => ({id: f.id, nome: f.name, tipo: f.tipo_agrupamento ?? 'quadro'})),
          bloqueado_por_filhos: bloqueado,
          aviso: bloqueado
            ? `Esta série possui ${filhos.length} filho(s). Escolha destino_filhos="mover_para_pai" ou "promover_series" antes de aplicar.`
            : 'Nenhuma alteração feita. Chame novamente com simular=false para executar.',
        });
      }

      const rpcRes = await session.client.rpc('converter_tipo_serie', {
        p_serie_id: serieId,
        p_novo_tipo: args.novo_tipo,
        p_novo_parent_id: novoPaiId,
        p_destino_filhos: args.destino_filhos,
        p_origem: 'mcp',
      });
      if (rpcRes.error) {
        throw new Error(`converter_tipo_serie: ${rpcRes.error.message}`);
      }
      invalidateLookups();
      return json({
        convertido: true,
        resultado: rpcRes.data,
      });
    }),
  );
}
