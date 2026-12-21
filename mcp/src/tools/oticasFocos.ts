import type {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {z} from 'zod';
import {check, json, loadLookups, newId, nowIso, readCompat, todaySaoPaulo, tool, writeCompat, type Row} from '../lib.ts';
import {detectarConflitosFocos, type FocoEditorial} from '../../../src/features/editorial/lib/focosEditoriais.ts';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD');

function focoDaLinha(r: Row): FocoEditorial {
  return {
    id: String(r.id),
    nome: String(r.nome ?? ''),
    alvoTipo: r.alvo_tipo as FocoEditorial['alvoTipo'],
    alvoId: typeof r.alvo_id === 'string' ? r.alvo_id : null,
    alvoNome: typeof r.alvo_nome === 'string' ? r.alvo_nome : null,
    inicio: String(r.inicio).slice(0, 10),
    fim: String(r.fim).slice(0, 10),
    status: (r.status ?? 'ativo') as FocoEditorial['status'],
    encerradoEm: typeof r.encerrado_em === 'string' ? r.encerrado_em : null,
    platformIds: Array.isArray(r.platform_ids) ? r.platform_ids : [],
    formatos: Array.isArray(r.formatos) ? r.formatos : [],
    frequenciaMinimo: typeof r.frequencia_minimo === 'number' ? r.frequencia_minimo : null,
    frequenciaDesejada: typeof r.frequencia_desejada === 'number' ? r.frequencia_desejada : null,
    frequenciaMaximo: typeof r.frequencia_maximo === 'number' ? r.frequencia_maximo : null,
    frequenciaUnidade: (typeof r.frequencia_unidade === 'string' ? r.frequencia_unidade : null) as FocoEditorial['frequenciaUnidade'],
    ocupaVagaSeriePai: r.ocupa_vaga_serie_pai !== false,
    acaoExcedente: (typeof r.acao_excedente === 'string' ? r.acao_excedente : 'sinalizar') as FocoEditorial['acaoExcedente'],
    prioridade: (typeof r.prioridade === 'string' ? r.prioridade : 'media') as FocoEditorial['prioridade'],
    flexibilizarConcentracao: (r.flexibilizar_concentracao && typeof r.flexibilizar_concentracao === 'object'
      ? r.flexibilizar_concentracao : null) as FocoEditorial['flexibilizarConcentracao'],
    observacoes: typeof r.observacoes === 'string' ? r.observacoes : null,
  };
}

export function registerOticasFocos(server: McpServer) {
  server.registerTool(
    'gerenciar_oticas',
    {
      title: 'Gerenciar óticas editoriais',
      description:
        'Lista, cria, edita, arquiva ou reativa óticas editoriais (perspectivas independentes de pilares, funções e temas). ' +
        'Suporta simular=true antes de aplicar alterações.',
      inputSchema: {
        acao: z.enum(['listar', 'criar', 'editar', 'arquivar', 'reativar']),
        incluir_arquivadas: z.boolean().default(false).describe('Para acao=listar'),
        id: z.string().optional().describe('Id da ótica (para editar/arquivar/reativar)'),
        nome: z.string().min(1).max(80).optional(),
        descricao: z.string().max(400).nullable().optional(),
        cor: z.string().max(30).nullable().optional(),
        ordem: z.number().int().min(0).optional(),
        simular: z.boolean().default(false).describe('true = prévia sem gravar no banco'),
      },
    },
    tool(async (args, session) => {
      if (args.acao === 'listar') {
        const res = await readCompat(
          'oticas',
          'id, nome, descricao, cor, ativo, arquivada_em, ordem, created_at, updated_at',
          cols => {
            let q = session.client.from('oticas').select(cols).eq('user_id', session.userId).order('ordem').order('nome');
            if (!args.incluir_arquivadas) q = q.eq('ativo', true);
            return q;
          },
        );
        return json({oticas: res.data ?? []});
      }

      const now = nowIso();

      if (args.acao === 'criar') {
        if (!args.nome?.trim()) throw new Error('Informe o nome da ótica.');
        const id = newId();
        const row: Row = {
          id,
          user_id: session.userId,
          nome: args.nome.trim(),
          descricao: args.descricao?.trim() || null,
          cor: args.cor?.trim() || null,
          ativo: true,
          arquivada_em: null,
          ordem: args.ordem ?? 0,
          updated_at: now,
        };
        if (args.simular) return json({simulado: true, acao: 'criar', otica: row});
        await writeCompat('criar ótica', row, payload => session.client.from('oticas').insert(payload));
        return json({criada: true, otica: row});
      }

      if (!args.id) throw new Error(`Informe o id da ótica para ${args.acao}.`);

      if (args.acao === 'editar') {
        const patch: Row = {updated_at: now};
        if (args.nome !== undefined) patch.nome = args.nome.trim();
        if (args.descricao !== undefined) patch.descricao = args.descricao?.trim() || null;
        if (args.cor !== undefined) patch.cor = args.cor?.trim() || null;
        if (args.ordem !== undefined) patch.ordem = args.ordem;
        if (args.simular) return json({simulado: true, acao: 'editar', id: args.id, patch});
        check('editar ótica', await session.client
          .from('oticas')
          .update(patch)
          .eq('id', args.id)
          .eq('user_id', session.userId));
        return json({atualizada: true, id: args.id, patch});
      }

      if (args.acao === 'arquivar') {
        const patch: Row = {ativo: false, arquivada_em: now, updated_at: now};
        if (args.simular) return json({simulado: true, acao: 'arquivar', id: args.id, patch});
        check('arquivar ótica', await session.client
          .from('oticas')
          .update(patch)
          .eq('id', args.id)
          .eq('user_id', session.userId));
        return json({arquivada: true, id: args.id});
      }

      // reativar
      const patch: Row = {ativo: true, arquivada_em: null, updated_at: now};
      if (args.simular) return json({simulado: true, acao: 'reativar', id: args.id, patch});
      check('reativar ótica', await session.client
        .from('oticas')
        .update(patch)
        .eq('id', args.id)
        .eq('user_id', session.userId));
      return json({reativada: true, id: args.id});
    }),
  );

  server.registerTool(
    'gerenciar_focos_editoriais',
    {
      title: 'Gerenciar focos editoriais temporários',
      description:
        'Lista (ativos, futuros e histórico), cria, edita, pausa, retoma ou encerra antecipadamente focos editoriais temporários ' +
        'sem alterar configurações permanentes. Detecta conflitos entre focos simultâneos e com séries pai (nunca expande série pai automaticamente). ' +
        'Suporta simular=true antes de gravar.',
      inputSchema: {
        acao: z.enum(['listar', 'criar', 'editar', 'pausar', 'retomar', 'encerrar']),
        filtro: z.enum(['todos', 'ativos', 'futuros', 'passados']).default('todos').describe('Para acao=listar'),
        id: z.string().optional().describe('Id do foco (para editar/pausar/retomar/encerrar)'),
        nome: z.string().min(1).max(120).optional(),
        alvo_tipo: z.enum(['pilar', 'familia', 'serie', 'quadro', 'tema', 'livro', 'autor', 'universo', 'campanha']).optional(),
        alvo_id: z.string().nullable().optional(),
        alvo_nome: z.string().nullable().optional(),
        inicio: dateSchema.optional(),
        fim: dateSchema.optional(),
        platform_ids: z.array(z.string()).optional(),
        formatos: z.array(z.string()).optional(),
        frequencia_minimo: z.number().int().min(1).nullable().optional(),
        frequencia_desejada: z.number().int().min(1).nullable().optional(),
        frequencia_maximo: z.number().int().min(1).nullable().optional(),
        frequencia_unidade: z.enum(['semana', 'quinzena', 'mes']).nullable().optional(),
        ocupa_vaga_serie_pai: z.boolean().optional(),
        acao_excedente: z.enum(['sinalizar', 'usar_vagas_existentes', 'expandir_serie_temporariamente', 'ajustar_foco']).optional(),
        prioridade: z.enum(['baixa', 'media', 'alta']).optional(),
        flexibilizar_concentracao: z.object({
          ignorarObra: z.boolean().optional(),
          ignorarAssunto: z.boolean().optional(),
          ignorarSaturacaoQuadro: z.boolean().optional(),
        }).nullable().optional(),
        observacoes: z.string().max(1000).nullable().optional(),
        simular: z.boolean().default(false).describe('true = prévia com análise de conflitos sem gravar'),
      },
    },
    tool(async (args, session) => {
      const hoje = todaySaoPaulo();
      const existentesRes = await readCompat(
        'focos_editoriais',
        '*',
        cols => session.client.from('focos_editoriais').select(cols).eq('user_id', session.userId).order('inicio', {ascending: false}),
      );
      const todos = ((existentesRes.data ?? []) as Row[]).map(focoDaLinha);

      if (args.acao === 'listar') {
        const filtrados = todos.filter(f => {
          if (args.filtro === 'ativos') return f.status === 'ativo' && f.inicio <= hoje && f.fim >= hoje;
          if (args.filtro === 'futuros') return f.status !== 'encerrado' && f.inicio > hoje;
          if (args.filtro === 'passados') return f.status === 'encerrado' || f.fim < hoje;
          return true;
        });
        const lookups = await loadLookups(session);
        const conflitos = detectarConflitosFocos({
          focos: todos,
          janela: {inicio: hoje, fim: hoje},
          series: lookups.series.map(s => ({
            id: String(s.id),
            name: String(s.name ?? ''),
            parentId: typeof s.parent_id === 'string' ? s.parent_id : null,
            tipoAgrupamento: typeof s.tipo_agrupamento === 'string' ? s.tipo_agrupamento : null,
            frequenciaVezes: typeof s.frequencia_vezes === 'number' ? s.frequencia_vezes : null,
            frequenciaUnidade: typeof s.frequencia_unidade === 'string' ? s.frequencia_unidade : null,
          })),
        });
        return json({hoje, total: filtrados.length, focos: filtrados, conflitos_ativos: conflitos});
      }

      const now = nowIso();

      if (args.acao === 'criar') {
        if (!args.nome?.trim() || !args.alvo_tipo || !args.inicio || !args.fim) {
          throw new Error('Informe nome, alvo_tipo, inicio e fim para criar um foco editorial.');
        }
        if (args.fim < args.inicio) throw new Error('A data de término (fim) deve ser maior ou igual à data de início.');
        const id = newId();
        const row: Row = {
          id,
          user_id: session.userId,
          nome: args.nome.trim(),
          alvo_tipo: args.alvo_tipo,
          alvo_id: args.alvo_id ?? null,
          alvo_nome: args.alvo_nome ?? null,
          inicio: args.inicio,
          fim: args.fim,
          status: 'ativo',
          encerrado_em: null,
          platform_ids: args.platform_ids ?? [],
          formatos: args.formatos ?? [],
          frequencia_minimo: args.frequencia_minimo ?? null,
          frequencia_desejada: args.frequencia_desejada ?? null,
          frequencia_maximo: args.frequencia_maximo ?? null,
          frequencia_unidade: args.frequencia_unidade ?? null,
          ocupa_vaga_serie_pai: args.ocupa_vaga_serie_pai ?? true,
          acao_excedente: args.acao_excedente ?? 'sinalizar',
          prioridade: args.prioridade ?? 'media',
          flexibilizar_concentracao: args.flexibilizar_concentracao ?? null,
          observacoes: args.observacoes ?? null,
          updated_at: now,
        };
        const lookups = await loadLookups(session);
        const conflitos = detectarConflitosFocos({
          focos: [...todos, focoDaLinha(row)],
          janela: {inicio: args.inicio, fim: args.fim},
          series: lookups.series.map(s => ({
            id: String(s.id),
            name: String(s.name ?? ''),
            parentId: typeof s.parent_id === 'string' ? s.parent_id : null,
            tipoAgrupamento: typeof s.tipo_agrupamento === 'string' ? s.tipo_agrupamento : null,
            frequenciaVezes: typeof s.frequencia_vezes === 'number' ? s.frequencia_vezes : null,
            frequenciaUnidade: typeof s.frequencia_unidade === 'string' ? s.frequencia_unidade : null,
          })),
        });
        if (args.simular) return json({simulado: true, acao: 'criar', foco: focoDaLinha(row), conflitos});
        await writeCompat('criar foco editorial', row, payload => session.client.from('focos_editoriais').insert(payload));
        return json({criado: true, foco: focoDaLinha(row), conflitos});
      }

      if (!args.id) throw new Error(`Informe o id do foco para ${args.acao}.`);

      if (args.acao === 'pausar' || args.acao === 'retomar' || args.acao === 'encerrar') {
        const patch: Row = {
          status: args.acao === 'pausar' ? 'pausado' : args.acao === 'retomar' ? 'ativo' : 'encerrado',
          ...(args.acao === 'encerrar' ? {encerrado_em: now} : {}),
          updated_at: now,
        };
        if (args.simular) return json({simulado: true, acao: args.acao, id: args.id, patch});
        check(`${args.acao} foco`, await session.client
          .from('focos_editoriais')
          .update(patch)
          .eq('id', args.id)
          .eq('user_id', session.userId));
        return json({atualizado: true, acao: args.acao, id: args.id, patch});
      }

      // editar
      const patch: Row = {updated_at: now};
      if (args.nome !== undefined) patch.nome = args.nome.trim();
      if (args.inicio !== undefined) patch.inicio = args.inicio;
      if (args.fim !== undefined) patch.fim = args.fim;
      if (args.platform_ids !== undefined) patch.platform_ids = args.platform_ids;
      if (args.formatos !== undefined) patch.formatos = args.formatos;
      if (args.frequencia_minimo !== undefined) patch.frequencia_minimo = args.frequencia_minimo;
      if (args.frequencia_desejada !== undefined) patch.frequencia_desejada = args.frequencia_desejada;
      if (args.frequencia_maximo !== undefined) patch.frequencia_maximo = args.frequencia_maximo;
      if (args.frequencia_unidade !== undefined) patch.frequencia_unidade = args.frequencia_unidade;
      if (args.ocupa_vaga_serie_pai !== undefined) patch.ocupa_vaga_serie_pai = args.ocupa_vaga_serie_pai;
      if (args.acao_excedente !== undefined) patch.acao_excedente = args.acao_excedente;
      if (args.prioridade !== undefined) patch.prioridade = args.prioridade;
      if (args.flexibilizar_concentracao !== undefined) patch.flexibilizar_concentracao = args.flexibilizar_concentracao;
      if (args.observacoes !== undefined) patch.observacoes = args.observacoes;
      if (args.simular) return json({simulado: true, acao: 'editar', id: args.id, patch});
      check('editar foco', await session.client
        .from('focos_editoriais')
        .update(patch)
        .eq('id', args.id)
        .eq('user_id', session.userId));
      return json({atualizado: true, id: args.id, patch});
    }),
  );
}
