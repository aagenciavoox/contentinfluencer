import type {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {z} from 'zod';
import {
  FUNCOES,
  check,
  json,
  loadLookups,
  newId,
  nowIso,
  readCompat,
  resolvePlatform,
  resolveSerie,
  tool,
  writeCompat,
  type Row,
} from '../lib.ts';
import type {Session} from '../supabase.ts';
import {acharTema, carregarTemas} from '../temas.ts';
import {estatisticasDeTemas, temasSemelhantes} from '../../../src/features/contents/lib/temas.ts';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD');
const escopoPausaSchema = z.enum(['publicacao', 'producao', 'gravacao', 'conta', 'serie']);

async function lerEditorialConta(session: Session, columns: string): Promise<{data: Row | null; omitidas: string[]}> {
  const res = await readCompat('editorial_conta', columns, cols =>
    session.client.from('editorial_conta').select(cols).eq('user_id', session.userId).maybeSingle());
  return {data: (res.data ?? null) as Row | null, omitidas: res.omitidas};
}

async function gravarEditorialConta(session: Session, patch: Row): Promise<string[]> {
  return writeCompat('editorial_conta', {user_id: session.userId, ...patch, updated_at: nowIso()}, row =>
    session.client.from('editorial_conta').upsert(row, {onConflict: 'user_id'}));
}

async function registrarLogOperacao(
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

export function registerConfigEditorial(server: McpServer) {
  server.registerTool(
    'atualizar_direcao_editorial',
    {
      title: 'Atualizar direção editorial',
      description:
        'Atualiza o DNA da voz (promessa_central, publico, tom, nao_faco, alertas) e/ou o perfil_editorial e publico_linguagem em editorial_conta. ' +
        'Campos omitidos são preservados.',
      inputSchema: {
        promessa_central: z.string().nullable().optional(),
        publico: z.string().nullable().optional(),
        tom: z.string().nullable().optional(),
        nao_faco: z.array(z.string()).optional(),
        alertas: z.array(z.string()).optional(),
        publico_linguagem: z.string().nullable().optional(),
        perfil_editorial: z.record(z.string(), z.unknown()).optional().describe(
          'Campos do perfil editorial (ex.: motivacaoPublico, linguagens, assuntos). Mesclado com o valor atual; null em uma chave limpa.',
        ),
      },
    },
    tool(async (args, session) => {
      const mexeVoz = args.promessa_central !== undefined
        || args.publico !== undefined
        || args.tom !== undefined
        || args.nao_faco !== undefined
        || args.alertas !== undefined;
      const mexeConta = args.perfil_editorial !== undefined || args.publico_linguagem !== undefined;
      if (!mexeVoz && !mexeConta) throw new Error('Nenhum campo enviado para atualizar.');

      const omitidas: string[] = [];
      let vozSalva: Row | null = null;
      let contaSalva: Row | null = null;

      if (mexeVoz) {
        const atual = check('DNA da voz', await session.client
          .from('dna_voz')
          .select('*')
          .eq('user_id', session.userId)
          .maybeSingle()) as Row | null;
        const payload: Row = {
          user_id: session.userId,
          promessa_central: args.promessa_central !== undefined ? (args.promessa_central?.trim() ?? '') : (atual?.promessa_central ?? ''),
          publico: args.publico !== undefined ? (args.publico?.trim() ?? '') : (atual?.publico ?? ''),
          tom: args.tom !== undefined ? (args.tom?.trim() ?? '') : (atual?.tom ?? ''),
          nao_faco: args.nao_faco !== undefined ? args.nao_faco : (atual?.nao_faco ?? []),
          alertas: args.alertas !== undefined ? args.alertas : (atual?.alertas ?? []),
          updated_at: nowIso(),
        };
        if (atual?.id) {
          check('atualizar DNA da voz', await session.client.from('dna_voz').update(payload).eq('id', atual.id).eq('user_id', session.userId));
        } else {
          check('criar DNA da voz', await session.client.from('dna_voz').insert({id: newId(), ...payload}));
        }
        vozSalva = check('DNA da voz', await session.client.from('dna_voz').select('*').eq('user_id', session.userId).maybeSingle());
      }

      if (mexeConta) {
        const atual = await lerEditorialConta(session, 'perfil_editorial, publico_linguagem');
        const patch: Row = {};
        if (args.publico_linguagem !== undefined) {
          patch.publico_linguagem = args.publico_linguagem?.trim() || null;
        }
        if (args.perfil_editorial !== undefined) {
          const base = (atual.data?.perfil_editorial && typeof atual.data.perfil_editorial === 'object' && !Array.isArray(atual.data.perfil_editorial))
            ? {...(atual.data.perfil_editorial as Record<string, unknown>)}
            : {};
          for (const [k, v] of Object.entries(args.perfil_editorial)) {
            if (v === null) delete base[k];
            else base[k] = v;
          }
          patch.perfil_editorial = base;
        }
        omitidas.push(...await gravarEditorialConta(session, patch));
        contaSalva = (await lerEditorialConta(session, 'perfil_editorial, publico_linguagem')).data;
      }

      return json({
        ...(vozSalva ? {
          dna_da_voz: {
            promessa_central: vozSalva.promessa_central ?? '',
            publico: vozSalva.publico ?? '',
            tom: vozSalva.tom ?? '',
            nao_faco: vozSalva.nao_faco ?? [],
            alertas: vozSalva.alertas ?? [],
          },
        } : {}),
        ...(contaSalva ? {
          publico_linguagem: contaSalva.publico_linguagem ?? null,
          perfil_editorial: contaSalva.perfil_editorial ?? null,
        } : {}),
        ...(omitidas.length ? {campos_ignorados: omitidas} : {}),
      });
    }),
  );

  server.registerTool(
    'atualizar_metas_editoriais',
    {
      title: 'Atualizar metas editoriais',
      description:
        'Atualiza metas semanais de postagem/gravação, reserva de prontos, reserva fora de séries, rede de referência, ' +
        'dias e limite de gravação, antecedência, hashtags fora de séries, vigências (editorial_vigencia), metas por conta/formato (editorial_conta_meta), ' +
        'pausas (editorial_pausa) e destinos padrão (editorial_destino_padrao). Campos omitidos são preservados.',
      inputSchema: {
        minimo_semanal: z.number().int().min(0).max(100).nullable().optional(),
        limite_semanal: z.number().int().min(0).max(100).nullable().optional(),
        maximo_semanal: z.number().int().min(0).max(100).nullable().optional(),
        gravacao_minimo_semanal: z.number().int().min(0).max(100).nullable().optional(),
        gravacao_meta_semanal: z.number().int().min(0).max(100).nullable().optional(),
        gravacao_maximo_semanal: z.number().int().min(0).max(100).nullable().optional(),
        reserva_prontos: z.number().int().min(0).max(200).nullable().optional(),
        reserva_fora_series_semanal: z.number().int().min(0).max(50).nullable().optional(),
        reserva_oportunidades_semanal: z.number().int().min(0).max(50).nullable().optional(),
        regras_dias_semana: z.record(z.string(), z.object({
          tipo: z.enum(['obrigatorio', 'preferencial', 'opcional', 'indisponivel']),
          minimo: z.number().int().min(0).max(20).nullable().optional(),
          desejado: z.number().int().min(0).max(20).nullable().optional(),
          maximo: z.number().int().min(0).max(20).nullable().optional(),
        })).nullable().optional().describe('Mapa de dia da semana ("0"=dom .. "6"=sáb) com tipo e min/desejado/max diários'),
        compromissos: z.object({
          criar: z.array(z.object({
            nome: z.string().min(1),
            serie_id: z.string().nullable().optional(),
            pilar_id: z.string().nullable().optional(),
            platform_id: z.string().nullable().optional(),
            formato: z.string().nullable().optional(),
            dias_semana: z.array(z.number().int().min(0).max(6)).nullable().optional(),
            frequencia_minimo: z.number().int().min(1).nullable().optional(),
            frequencia_vezes: z.number().int().min(1).nullable().optional(),
            frequencia_maximo: z.number().int().min(1).nullable().optional(),
            frequencia_unidade: z.enum(['semana', 'quinzena', 'mes', 'bimestre', 'trimestre', 'semestre']).default('semana'),
            data_referencia: dateSchema.nullable().optional(),
            obrigatoriedade: z.enum(['obrigatorio', 'preferencial', 'opcional']).default('obrigatorio'),
            tipo_vaga: z.enum(['regular', 'adicional']).default('regular'),
            ocupa_vaga_familia: z.boolean().default(true),
            observacoes: z.string().nullable().optional(),
          })).optional(),
          atualizar: z.array(z.object({
            id: z.string().min(1),
            nome: z.string().min(1).optional(),
            dias_semana: z.array(z.number().int().min(0).max(6)).nullable().optional(),
            frequencia_vezes: z.number().int().min(1).nullable().optional(),
            frequencia_unidade: z.enum(['semana', 'quinzena', 'mes', 'bimestre', 'trimestre', 'semestre']).optional(),
            data_referencia: dateSchema.nullable().optional(),
            obrigatoriedade: z.enum(['obrigatorio', 'preferencial', 'opcional']).optional(),
            tipo_vaga: z.enum(['regular', 'adicional']).optional(),
            ocupa_vaga_familia: z.boolean().optional(),
            ativo: z.boolean().optional(),
          })).optional(),
          remover_ids: z.array(z.string().min(1)).optional(),
        }).optional(),
        distribuicao_ciclo: z.object({
          criar: z.array(z.object({
            nome: z.string().min(1),
            modo_ciclo: z.enum(['encadeado', 'movel']).default('encadeado'),
            periodo_dias: z.number().int().min(7).max(365).default(28),
            data_ancora: dateSchema.default('2026-12-28'),
            vigente_desde: dateSchema.nullable().optional(),
            vigente_ate: dateSchema.nullable().optional(),
            plataforma: z.string().nullable().optional(),
            formato: z.string().nullable().optional(),
            origem_publicacao: z.enum(['todos', 'exclusivo', 'republicacao']).default('todos'),
            alvo_tipo: z.enum(['familia', 'serie', 'quadro', 'pilar', 'independentes', 'tema', 'otica']),
            alvo_id: z.string().nullable().optional(),
            excluir_series_ids: z.array(z.string()).optional(),
            incluir_series_ids: z.array(z.string()).optional(),
            minimo: z.number().int().min(0).nullable().optional(),
            desejado: z.number().int().min(0).nullable().optional(),
            maximo: z.number().int().min(0).nullable().optional(),
            tipo_vaga: z.enum(['regular', 'adicional', 'transversal']).default('regular'),
            rotacao_filhos: z.boolean().default(true),
            observacoes: z.string().nullable().optional(),
          })).optional(),
          atualizar: z.array(z.object({
            id: z.string().min(1),
            nome: z.string().min(1).optional(),
            ativo: z.boolean().optional(),
            vigente_desde: dateSchema.nullable().optional(),
            vigente_ate: dateSchema.nullable().optional(),
            minimo: z.number().int().min(0).nullable().optional(),
            desejado: z.number().int().min(0).nullable().optional(),
            maximo: z.number().int().min(0).nullable().optional(),
            excluir_series_ids: z.array(z.string()).optional(),
            incluir_series_ids: z.array(z.string()).optional(),
            tipo_vaga: z.enum(['regular', 'adicional', 'transversal']).optional(),
            rotacao_filhos: z.boolean().optional(),
            observacoes: z.string().nullable().optional(),
          })).optional(),
          remover_ids: z.array(z.string().min(1)).optional(),
        }).optional(),
        cenarios_capacidade: z.record(z.string(), z.unknown()).nullable().optional().describe('Presets reutilizáveis (recuperacao, minimo, desejado, ampliado)'),
        simular: z.boolean().default(false).describe('true = retorna prévia das alterações sem gravar'),
        rede_referencia: z.string().nullable().optional().describe('Nome ou id da plataforma de referência (null limpa)'),
        dias_gravacao: z.array(z.number().int().min(1).max(7)).optional().describe('Dias ISO da semana (1=seg ... 7=dom)'),
        limite_gravacoes_dia: z.number().int().min(1).max(50).nullable().optional(),
        antecedencia_postagem_dias: z.number().int().min(0).max(90).nullable().optional(),
        hashtags_fora_series: z.string().nullable().optional(),
        vigencia: z.object({
          vigente_desde: dateSchema,
          minimo_semanal: z.number().int().min(0).max(100).nullable().optional(),
          limite_semanal: z.number().int().min(0).max(100).nullable().optional(),
          maximo_semanal: z.number().int().min(0).max(100).nullable().optional(),
          gravacao_minimo_semanal: z.number().int().min(0).max(100).nullable().optional(),
          gravacao_meta_semanal: z.number().int().min(0).max(100).nullable().optional(),
          gravacao_maximo_semanal: z.number().int().min(0).max(100).nullable().optional(),
          proporcao_funcoes: z.record(z.enum(FUNCOES), z.number().int().min(0).max(100)).nullable().optional(),
          remover: z.boolean().optional(),
        }).optional(),
        metas_conta: z.array(z.object({
          plataforma: z.string().min(1).describe('Nome ou id da plataforma'),
          vigente_desde: dateSchema.optional().describe('Padrão: data de hoje'),
          minimo_semanal: z.number().int().min(0).max(100).nullable().optional(),
          limite_semanal: z.number().int().min(0).max(100).nullable().optional(),
          maximo_semanal: z.number().int().min(0).max(100).nullable().optional(),
          parcelas_formato: z.record(z.string(), z.number().int().min(0).max(100)).nullable().optional(),
          faixas_formato: z.record(z.string(), z.unknown()).nullable().optional(),
          metas_origem: z.record(z.string(), z.unknown()).nullable().optional().describe('Faixas semanais para exclusivo e republicacao nesta conta'),
          regras_dias_semana: z.record(z.string(), z.unknown()).nullable().optional().describe('Regras diárias específicas desta conta (por formato/origem)'),
          remover: z.boolean().optional(),
        })).optional(),
        pausas: z.object({
          criar: z.array(z.object({
            inicio: dateSchema,
            fim: dateSchema,
            escopo: escopoPausaSchema.default('publicacao'),
            plataforma: z.string().optional().describe('Nome ou id (quando escopo=conta)'),
            serie: z.string().optional().describe('Nome ou id (quando escopo=serie)'),
            nota: z.string().optional(),
          })).optional(),
          remover_ids: z.array(z.string().min(1)).optional(),
        }).optional(),
        destinos_padrao: z.array(z.string().min(1)).optional().describe('Substitui a lista de plataformas padrão'),
      },
    },
    tool(async (args, session) => {
      const lookups = await loadLookups(session);
      const omitidas: string[] = [];
      const resumo: Row = {};

      const patchConta: Row = {};
      if (args.minimo_semanal !== undefined) patchConta.minimo_semanal = args.minimo_semanal;
      if (args.limite_semanal !== undefined) patchConta.limite_semanal = args.limite_semanal;
      if (args.maximo_semanal !== undefined) patchConta.maximo_semanal = args.maximo_semanal;
      if (args.gravacao_minimo_semanal !== undefined) patchConta.gravacao_minimo_semanal = args.gravacao_minimo_semanal;
      if (args.gravacao_meta_semanal !== undefined) patchConta.gravacao_meta_semanal = args.gravacao_meta_semanal;
      if (args.gravacao_maximo_semanal !== undefined) patchConta.gravacao_maximo_semanal = args.gravacao_maximo_semanal;
      if (args.reserva_prontos !== undefined) patchConta.reserva_prontos = args.reserva_prontos;
      if (args.reserva_fora_series_semanal !== undefined) patchConta.reserva_fora_series_semanal = args.reserva_fora_series_semanal;
      if (args.reserva_oportunidades_semanal !== undefined) patchConta.reserva_oportunidades_semanal = args.reserva_oportunidades_semanal;
      if (args.regras_dias_semana !== undefined) patchConta.regras_dias_semana = args.regras_dias_semana;
      if (args.cenarios_capacidade !== undefined) patchConta.cenarios_capacidade = args.cenarios_capacidade;
      if (args.simular) {
        return json({
          simulado: true,
          editorial_conta: patchConta,
          vigencia: args.vigencia ?? null,
          metas_conta: args.metas_conta ?? null,
          pausas: args.pausas ?? null,
          compromissos: args.compromissos ?? null,
          distribuicao_ciclo: args.distribuicao_ciclo ?? null,
        });
      }
      if (args.rede_referencia !== undefined) {
        patchConta.rede_referencia_id = args.rede_referencia ? resolvePlatform(lookups, args.rede_referencia) : null;
      }
      if (args.dias_gravacao !== undefined) patchConta.dias_gravacao = [...new Set(args.dias_gravacao)].sort((a, b) => a - b);
      if (args.limite_gravacoes_dia !== undefined) patchConta.limite_gravacoes_dia = args.limite_gravacoes_dia;
      if (args.antecedencia_postagem_dias !== undefined) patchConta.antecedencia_postagem_dias = args.antecedencia_postagem_dias;
      if (args.hashtags_fora_series !== undefined) patchConta.hashtags_fora_series = args.hashtags_fora_series?.trim() || null;

      if (Object.keys(patchConta).length > 0) {
        omitidas.push(...await gravarEditorialConta(session, patchConta));
        resumo.editorial_conta = patchConta;
      }

      if (args.compromissos) {
        const criadosComp: string[] = [];
        const atualizadosComp: string[] = [];
        for (const c of args.compromissos.criar ?? []) {
          const cid = newId();
          await writeCompat('criar compromisso editorial', {
            id: cid,
            user_id: session.userId,
            nome: c.nome.trim(),
            serie_id: c.serie_id ?? null,
            pilar_id: c.pilar_id ?? null,
            platform_id: c.platform_id ?? null,
            formato: c.formato ?? null,
            dias_semana: c.dias_semana ?? null,
            frequencia_minimo: c.frequencia_minimo ?? null,
            frequencia_vezes: c.frequencia_vezes ?? 1,
            frequencia_maximo: c.frequencia_maximo ?? null,
            frequencia_unidade: c.frequencia_unidade,
            data_referencia: c.data_referencia ?? null,
            obrigatoriedade: c.obrigatoriedade,
            tipo_vaga: c.tipo_vaga,
            ocupa_vaga_familia: c.ocupa_vaga_familia,
            ativo: true,
            observacoes: c.observacoes ?? null,
            updated_at: nowIso(),
          }, payload => session.client.from('compromissos_editoriais').insert(payload));
          criadosComp.push(cid);
        }
        for (const c of args.compromissos.atualizar ?? []) {
          const {id: cid, ...rest} = c;
          await writeCompat('atualizar compromisso editorial', {...rest, updated_at: nowIso()}, payload =>
            session.client.from('compromissos_editoriais').update(payload).eq('id', cid).eq('user_id', session.userId));
          atualizadosComp.push(cid);
        }
        if (args.compromissos.remover_ids?.length) {
          check('remover compromissos', await session.client
            .from('compromissos_editoriais')
            .delete()
            .in('id', args.compromissos.remover_ids)
            .eq('user_id', session.userId));
        }
        resumo.compromissos = {criados: criadosComp, atualizados: atualizadosComp, removidos: args.compromissos.remover_ids ?? []};
      }

      if (args.distribuicao_ciclo) {
        const criadosCiclo: string[] = [];
        const atualizadosCiclo: string[] = [];
        for (const r of args.distribuicao_ciclo.criar ?? []) {
          const rid = newId();
          await writeCompat('criar regra distribuição ciclo', {
            id: rid,
            user_id: session.userId,
            nome: r.nome.trim(),
            ativo: true,
            modo_ciclo: r.modo_ciclo,
            periodo_dias: r.periodo_dias,
            data_ancora: r.data_ancora,
            vigente_desde: r.vigente_desde ?? null,
            vigente_ate: r.vigente_ate ?? null,
            platform_id: r.plataforma ? resolvePlatform(lookups, r.plataforma) : null,
            formato: r.formato ?? null,
            origem_publicacao: r.origem_publicacao,
            alvo_tipo: r.alvo_tipo,
            alvo_id: r.alvo_id ?? null,
            excluir_series_ids: r.excluir_series_ids ?? [],
            incluir_series_ids: r.incluir_series_ids ?? [],
            minimo: r.minimo ?? null,
            desejado: r.desejado ?? null,
            maximo: r.maximo ?? null,
            tipo_vaga: r.tipo_vaga,
            rotacao_filhos: r.rotacao_filhos,
            observacoes: r.observacoes ?? null,
            updated_at: nowIso(),
          }, payload => session.client.from('editorial_distribuicao_ciclo').insert(payload));
          criadosCiclo.push(rid);
        }
        for (const r of args.distribuicao_ciclo.atualizar ?? []) {
          const {id: rid, ...rest} = r;
          await writeCompat('atualizar regra distribuição ciclo', {...rest, updated_at: nowIso()}, payload =>
            session.client.from('editorial_distribuicao_ciclo').update(payload).eq('id', rid).eq('user_id', session.userId));
          atualizadosCiclo.push(rid);
        }
        if (args.distribuicao_ciclo.remover_ids?.length) {
          check('remover regras distribuição ciclo', await session.client
            .from('editorial_distribuicao_ciclo')
            .delete()
            .in('id', args.distribuicao_ciclo.remover_ids)
            .eq('user_id', session.userId));
        }
        resumo.distribuicao_ciclo = {
          criados: criadosCiclo,
          atualizados: atualizadosCiclo,
          removidos: args.distribuicao_ciclo.remover_ids ?? [],
        };
      }

      if (args.vigencia) {
        const v = args.vigencia;
        if (v.remover) {
          check('remover vigência', await session.client
            .from('editorial_vigencia')
            .delete()
            .eq('user_id', session.userId)
            .eq('vigente_desde', v.vigente_desde));
          resumo.vigencia_removida = v.vigente_desde;
        } else {
          const rowVig: Row = {
            user_id: session.userId,
            vigente_desde: v.vigente_desde,
            ...(v.minimo_semanal !== undefined ? {minimo_semanal: v.minimo_semanal} : {}),
            ...(v.limite_semanal !== undefined ? {limite_semanal: v.limite_semanal} : {}),
            ...(v.maximo_semanal !== undefined ? {maximo_semanal: v.maximo_semanal} : {}),
            ...(v.gravacao_minimo_semanal !== undefined ? {gravacao_minimo_semanal: v.gravacao_minimo_semanal} : {}),
            ...(v.gravacao_meta_semanal !== undefined ? {gravacao_meta_semanal: v.gravacao_meta_semanal} : {}),
            ...(v.gravacao_maximo_semanal !== undefined ? {gravacao_maximo_semanal: v.gravacao_maximo_semanal} : {}),
            ...(v.proporcao_funcoes !== undefined ? {proporcao_funcoes: v.proporcao_funcoes} : {}),
          };
          omitidas.push(...await writeCompat('editorial_vigencia', rowVig, row =>
            session.client.from('editorial_vigencia').upsert(row, {onConflict: 'user_id,vigente_desde'})));
          resumo.vigencia_salva = v.vigente_desde;
        }
      }

      if (args.metas_conta?.length) {
        const hoje = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo'}).format(new Date());
        const salvas: string[] = [];
        for (const item of args.metas_conta) {
          const platformId = resolvePlatform(lookups, item.plataforma);
          const vigenteDesde = item.vigente_desde ?? hoje;
          if (item.remover) {
            check('remover meta de conta', await session.client
              .from('editorial_conta_meta')
              .delete()
              .eq('user_id', session.userId)
              .eq('platform_id', platformId)
              .eq('vigente_desde', vigenteDesde));
          } else {
            const rowMeta: Row = {
              user_id: session.userId,
              platform_id: platformId,
              vigente_desde: vigenteDesde,
              ...(item.minimo_semanal !== undefined ? {minimo_semanal: item.minimo_semanal} : {}),
              ...(item.limite_semanal !== undefined ? {limite_semanal: item.limite_semanal} : {}),
              ...(item.maximo_semanal !== undefined ? {maximo_semanal: item.maximo_semanal} : {}),
              ...(item.parcelas_formato !== undefined ? {parcelas_formato: item.parcelas_formato} : {}),
              ...(item.faixas_formato !== undefined ? {faixas_formato: item.faixas_formato} : {}),
              ...(item.metas_origem !== undefined ? {metas_origem: item.metas_origem} : {}),
              ...(item.regras_dias_semana !== undefined ? {regras_dias_semana: item.regras_dias_semana} : {}),
            };
            omitidas.push(...await writeCompat('editorial_conta_meta', rowMeta, row =>
              session.client.from('editorial_conta_meta').upsert(row, {onConflict: 'user_id,platform_id,vigente_desde'})));
            salvas.push(lookups.platformName(platformId));
          }
        }
        resumo.metas_conta = salvas;
      }

      if (args.pausas) {
        if (args.pausas.remover_ids?.length) {
          check('remover pausas', await session.client
            .from('editorial_pausa')
            .delete()
            .eq('user_id', session.userId)
            .in('id', args.pausas.remover_ids));
          resumo.pausas_removidas = args.pausas.remover_ids.length;
        }
        if (args.pausas.criar?.length) {
          const criadas: Row[] = [];
          for (const p of args.pausas.criar) {
            if (p.inicio > p.fim) throw new Error(`Pausa inválida: inicio (${p.inicio}) > fim (${p.fim}).`);
            const id = newId();
            const row: Row = {
              id,
              user_id: session.userId,
              inicio: p.inicio,
              fim: p.fim,
              escopo: p.escopo,
              platform_id: p.plataforma ? resolvePlatform(lookups, p.plataforma) : null,
              serie_id: p.serie ? resolveSerie(lookups, p.serie) ?? null : null,
              nota: p.nota?.trim() ?? '',
            };
            check('criar pausa', await session.client.from('editorial_pausa').insert(row));
            criadas.push({id, inicio: p.inicio, fim: p.fim, escopo: p.escopo});
          }
          resumo.pausas_criadas = criadas;
        }
      }

      if (args.destinos_padrao !== undefined) {
        const ids = [...new Set(args.destinos_padrao.map(ref => resolvePlatform(lookups, ref)))];
        check('limpar destinos padrão', await session.client
          .from('editorial_destino_padrao')
          .delete()
          .eq('user_id', session.userId));
        if (ids.length > 0) {
          check('salvar destinos padrão', await session.client
            .from('editorial_destino_padrao')
            .insert(ids.map(platformId => ({user_id: session.userId, platform_id: platformId}))));
        }
        resumo.destinos_padrao = ids.map(id => lookups.platformName(id));
      }

      if (Object.keys(resumo).length === 0) throw new Error('Nenhum campo enviado para atualizar.');
      return json({atualizado: resumo, ...(omitidas.length ? {campos_ignorados: omitidas} : {})});
    }),
  );

  server.registerTool(
    'gerenciar_regras_editoriais',
    {
      title: 'Gerenciar regras editoriais',
      description:
        'CRUD de regras de ouro (golden_rules), configuração de avisos em editorial_conta.avisos (incluindo limite por série da Regra de Ouro e saturação), ' +
        'regras de concentração (editorial_conta.concentracao) e exceções de concentração (concentracao_excecao).',
      inputSchema: {
        regras_ouro: z.object({
          criar: z.array(z.object({
            titulo: z.string().nullable().optional(),
            descricao: z.string().min(1),
            cor: z.string().optional(),
            tipo: z.string().optional(),
            condicao: z.string().optional(),
            periodo: z.string().optional(),
            valor: z.number().nullable().optional(),
            minimo: z.number().nullable().optional(),
            maximo: z.number().nullable().optional(),
            ativa: z.boolean().default(true),
          })).optional(),
          atualizar: z.array(z.object({
            id: z.string().min(1),
            titulo: z.string().nullable().optional(),
            descricao: z.string().min(1).optional(),
            cor: z.string().nullable().optional(),
            tipo: z.string().nullable().optional(),
            condicao: z.string().nullable().optional(),
            periodo: z.string().nullable().optional(),
            valor: z.number().nullable().optional(),
            minimo: z.number().nullable().optional(),
            maximo: z.number().nullable().optional(),
            ativa: z.boolean().optional(),
          })).optional(),
          remover_ids: z.array(z.string().min(1)).optional(),
        }).optional(),
        avisos: z.record(z.string(), z.unknown()).optional().describe(
          'Mesclado em editorial_conta.avisos (ex.: limite_por_serie, saturacao). null em uma chave remove.',
        ),
        concentracao: z.record(z.string(), z.unknown()).optional().describe(
          'Mesclado em editorial_conta.concentracao. null em uma chave remove.',
        ),
        excecoes_concentracao: z.object({
          criar: z.array(z.object({
            tipo: z.string().min(1),
            alvo_id: z.string().nullable().optional(),
            plataforma: z.string().optional(),
            inicio: dateSchema,
            fim: dateSchema,
            nota: z.string().optional(),
          })).optional(),
          remover_ids: z.array(z.string().min(1)).optional(),
        }).optional(),
        simular: z.boolean().default(false).describe('true = prévia sem gravar no banco'),
      },
    },
    tool(async (args, session) => {
      if (args.simular) {
        return json({simulado: true, regras_ouro: args.regras_ouro ?? null, avisos: args.avisos ?? null, concentracao: args.concentracao ?? null, excecoes_concentracao: args.excecoes_concentracao ?? null});
      }
      const lookups = await loadLookups(session);
      const omitidas: string[] = [];
      const resumo: Row = {};

      if (args.regras_ouro) {
        const criadas: string[] = [];
        const atualizadas: string[] = [];
        for (const r of args.regras_ouro.criar ?? []) {
          const id = newId();
          omitidas.push(...await writeCompat('criar regra de ouro', {
            id,
            user_id: session.userId,
            titulo: r.titulo ?? null,
            descricao: r.descricao.trim(),
            cor: r.cor ?? null,
            tipo: r.tipo ?? 'editorial',
            condicao: r.condicao ?? null,
            periodo: r.periodo ?? null,
            valor: r.valor ?? null,
            minimo: r.minimo ?? null,
            maximo: r.maximo ?? null,
            ativa: r.ativa,
          }, row => session.client.from('golden_rules').insert(row)));
          criadas.push(id);
        }
        for (const r of args.regras_ouro.atualizar ?? []) {
          const patch: Row = {};
          if (r.titulo !== undefined) patch.titulo = r.titulo;
          if (r.descricao !== undefined) patch.descricao = r.descricao.trim();
          if (r.cor !== undefined) patch.cor = r.cor;
          if (r.tipo !== undefined) patch.tipo = r.tipo;
          if (r.condicao !== undefined) patch.condicao = r.condicao;
          if (r.periodo !== undefined) patch.periodo = r.periodo;
          if (r.valor !== undefined) patch.valor = r.valor;
          if (r.minimo !== undefined) patch.minimo = r.minimo;
          if (r.maximo !== undefined) patch.maximo = r.maximo;
          if (r.ativa !== undefined) patch.ativa = r.ativa;
          if (Object.keys(patch).length > 0) {
            omitidas.push(...await writeCompat('atualizar regra de ouro', patch, row =>
              session.client.from('golden_rules').update(row).eq('id', r.id).eq('user_id', session.userId)));
            atualizadas.push(r.id);
          }
        }
        if (args.regras_ouro.remover_ids?.length) {
          check('remover regras de ouro', await session.client
            .from('golden_rules')
            .delete()
            .eq('user_id', session.userId)
            .in('id', args.regras_ouro.remover_ids));
        }
        resumo.regras_ouro = {
          criadas,
          atualizadas,
          removidas: args.regras_ouro.remover_ids?.length ?? 0,
        };
      }

      if (args.avisos !== undefined || args.concentracao !== undefined) {
        const atual = await lerEditorialConta(session, 'avisos, concentracao');
        const patch: Row = {};
        if (args.avisos !== undefined) {
          const base = (atual.data?.avisos && typeof atual.data.avisos === 'object' && !Array.isArray(atual.data.avisos))
            ? {...(atual.data.avisos as Record<string, unknown>)}
            : {};
          for (const [k, v] of Object.entries(args.avisos)) {
            if (v === null) delete base[k];
            else base[k] = v;
          }
          patch.avisos = base;
          resumo.avisos = base;
        }
        if (args.concentracao !== undefined) {
          const base = (atual.data?.concentracao && typeof atual.data.concentracao === 'object' && !Array.isArray(atual.data.concentracao))
            ? {...(atual.data.concentracao as Record<string, unknown>)}
            : {};
          for (const [k, v] of Object.entries(args.concentracao)) {
            if (v === null) delete base[k];
            else base[k] = v;
          }
          patch.concentracao = base;
          resumo.concentracao = base;
        }
        omitidas.push(...await gravarEditorialConta(session, patch));
      }

      if (args.excecoes_concentracao) {
        if (args.excecoes_concentracao.remover_ids?.length) {
          check('remover exceções de concentração', await session.client
            .from('concentracao_excecao')
            .delete()
            .eq('user_id', session.userId)
            .in('id', args.excecoes_concentracao.remover_ids));
          resumo.excecoes_removidas = args.excecoes_concentracao.remover_ids.length;
        }
        if (args.excecoes_concentracao.criar?.length) {
          const criadas: Row[] = [];
          for (const ex of args.excecoes_concentracao.criar) {
            if (ex.inicio > ex.fim) throw new Error(`Exceção inválida: inicio (${ex.inicio}) > fim (${ex.fim}).`);
            const id = newId();
            check('criar exceção de concentração', await session.client.from('concentracao_excecao').insert({
              id,
              user_id: session.userId,
              tipo: ex.tipo,
              alvo_id: ex.alvo_id ?? null,
              platform_id: ex.plataforma ? resolvePlatform(lookups, ex.plataforma) : null,
              inicio: ex.inicio,
              fim: ex.fim,
              nota: ex.nota?.trim() ?? '',
            }));
            criadas.push({id, tipo: ex.tipo, inicio: ex.inicio, fim: ex.fim});
          }
          resumo.excecoes_criadas = criadas;
        }
      }

      if (Object.keys(resumo).length === 0) throw new Error('Nenhum campo enviado para atualizar.');
      return json({atualizado: resumo, ...(omitidas.length ? {campos_ignorados: omitidas} : {})});
    }),
  );

  server.registerTool(
    'gerenciar_temas',
    {
      title: 'Gerenciar temas editoriais',
      description:
        'Lista temas com contagem de uso e sugestões de semelhantes, renomeia, mescla (RPC mesclar_temas com simular=true por padrão), exclui, ' +
        'configura categoria/sinônimos/vínculo com biblioteca, gerencia relações hierárquicas entre temas (pertence_a, criado_por, adaptacao_de, relacionado_a) ' +
        'e configura continuidade temática opcional (intervalos mínimo/desejado/máximo).',
      inputSchema: {
        acao: z.enum([
          'listar',
          'renomear',
          'mesclar',
          'excluir',
          'configurar',
          'vincular_relacao',
          'remover_relacao',
          'listar_relacoes',
          'definir_continuidade',
          'listar_continuidade',
        ]),
        sem_uso: z.boolean().optional().describe('Para acao=listar: true retorna só temas sem conteúdos'),
        busca: z.string().optional().describe('Para acao=listar: filtra por nome ou busca semelhantes'),
        tema: z.string().optional().describe('Nome ou id do tema'),
        novo_nome: z.string().min(1).optional().describe('Para acao=renomear'),
        categoria: z.enum([
          'autor', 'livro', 'saga', 'universo', 'personagem',
          'genero', 'subgenero', 'comportamento', 'jogo',
          'filme', 'serie_audiovisual', 'anime', 'evento', 'outro',
        ]).nullable().optional().describe('Para acao=configurar'),
        sinonimos: z.array(z.string().min(1)).optional().describe('Para acao=configurar'),
        biblioteca_item_id: z.string().nullable().optional().describe('Para acao=configurar: vincula o tema a uma obra da biblioteca'),
        origem: z.string().optional().describe('Nome ou id do tema de origem (mesclar/relação)'),
        destino: z.string().optional().describe('Nome ou id do tema de destino (mesclar/relação)'),
        tipo_relacao: z.enum(['pertence_a', 'criado_por', 'adaptacao_de', 'relacionado_a']).default('pertence_a')
          .describe('Para vincular_relacao / remover_relacao'),
        escopo_tipo: z.enum(['tema', 'serie', 'familia', 'quadro']).default('tema').describe('Para definir_continuidade'),
        alvo_id: z.string().optional().describe('Id do alvo (para definir_continuidade)'),
        intervalo_min_dias: z.number().int().min(0).nullable().optional(),
        intervalo_desejado_dias: z.number().int().min(1).nullable().optional(),
        intervalo_max_dias: z.number().int().min(1).nullable().optional(),
        platform_id: z.string().nullable().optional(),
        formato: z.string().nullable().optional(),
        ativo: z.boolean().default(true).describe('Para definir_continuidade'),
        simular: z.boolean().default(true).describe('Para acao=mesclar: true só simula e mostra quantos conteúdos serão movidos'),
        confirmar_em_uso: z.boolean().default(false).describe('Para acao=excluir: true permite excluir mesmo se estiver em uso'),
      },
    },
    tool(async (args, session) => {
      const catalogo = await carregarTemas(session);
      if (catalogo.ausente) throw new Error('A tabela de temas ainda não existe no banco.');

      if (args.acao === 'listar') {
        const [contentsRes, linksRes] = await Promise.all([
          session.client.from('contents').select('id, deleted_at').eq('user_id', session.userId).is('deleted_at', null).limit(5000),
          session.client.from('content_temas').select('content_id, tema_id').limit(10000),
        ]);
        const ativos = new Set(((contentsRes.data ?? []) as Row[]).map(r => String(r.id)));
        const temasPorConteudo = new Map<string, string[]>();
        for (const link of ((linksRes.data ?? []) as Row[])) {
          const cid = String(link.content_id);
          if (!ativos.has(cid)) continue;
          const lista = temasPorConteudo.get(cid) ?? [];
          lista.push(String(link.tema_id));
          temasPorConteudo.set(cid, lista);
        }
        const contentsInput = [...ativos].map(id => ({id, temaIds: temasPorConteudo.get(id) ?? [], deletedAt: null}));
        let stats = estatisticasDeTemas(catalogo.itens, contentsInput, 'uso');
        if (args.sem_uso === true) stats = stats.filter(s => s.semUso);
        if (args.sem_uso === false) stats = stats.filter(s => !s.semUso);
        const semelhantes = args.busca ? temasSemelhantes(args.busca, catalogo.itens) : [];
        if (args.busca) {
          const termo = args.busca.trim().toLowerCase();
          stats = stats.filter(s => s.nome.toLowerCase().includes(termo));
        }
        return json({
          total: stats.length,
          itens: stats.map(s => ({
            id: s.temaId,
            nome: s.nome,
            contagem: s.contagem,
            sem_uso: s.semUso,
            semelhantes: temasSemelhantes(s.nome, catalogo.itens.filter(t => t.id !== s.temaId)).map(m => ({
              id: m.tema.id,
              nome: m.tema.nome,
              motivo: m.motivo,
            })),
          })),
          ...(args.busca ? {
            semelhantes_a_busca: semelhantes.map(m => ({id: m.tema.id, nome: m.tema.nome, motivo: m.motivo})),
          } : {}),
        });
      }

      if (args.acao === 'configurar') {
        if (!args.tema) throw new Error('Informe tema para configurar.');
        const alvo = acharTema(catalogo.itens, args.tema);
        if (!alvo) throw new Error(`Tema não encontrado: ${args.tema}`);
        const patch: Row = {updated_at: nowIso()};
        if (args.categoria !== undefined) patch.categoria = args.categoria;
        if (args.sinonimos !== undefined) patch.sinonimos = args.sinonimos.map(s => s.trim()).filter(Boolean);
        if (args.biblioteca_item_id !== undefined) patch.biblioteca_item_id = args.biblioteca_item_id;
        await writeCompat('configurar tema', patch, payload =>
          session.client.from('temas').update(payload).eq('id', alvo.id).eq('user_id', session.userId));
        return json({configurado: true, id: alvo.id, nome: alvo.nome, patch});
      }

      if (args.acao === 'listar_relacoes') {
        const res = check('tema_relacoes', await session.client
          .from('tema_relacoes')
          .select('id, tema_origem_id, tema_destino_id, tipo_relacao, created_at')
          .eq('user_id', session.userId));
        return json({relacoes: res ?? []});
      }

      if (args.acao === 'vincular_relacao') {
        if (!args.origem || !args.destino) throw new Error('Informe origem e destino para vincular relação.');
        const origem = acharTema(catalogo.itens, args.origem);
        const destino = acharTema(catalogo.itens, args.destino);
        if (!origem) throw new Error(`Tema de origem não encontrado: ${args.origem}`);
        if (!destino) throw new Error(`Tema de destino não encontrado: ${args.destino}`);
        if (origem.id === destino.id) throw new Error('Origem e destino devem ser temas distintos.');
        check('vincular relação temática', await session.client
          .from('tema_relacoes')
          .upsert({
            user_id: session.userId,
            tema_origem_id: origem.id,
            tema_destino_id: destino.id,
            tipo_relacao: args.tipo_relacao,
          }, {onConflict: 'user_id,tema_origem_id,tema_destino_id,tipo_relacao'}));
        return json({
          vinculado: true,
          origem: {id: origem.id, nome: origem.nome},
          destino: {id: destino.id, nome: destino.nome},
          tipo_relacao: args.tipo_relacao,
        });
      }

      if (args.acao === 'remover_relacao') {
        if (!args.origem || !args.destino) throw new Error('Informe origem e destino para remover relação.');
        const origem = acharTema(catalogo.itens, args.origem);
        const destino = acharTema(catalogo.itens, args.destino);
        if (!origem || !destino) throw new Error('Tema de origem ou destino não encontrado.');
        check('remover relação temática', await session.client
          .from('tema_relacoes')
          .delete()
          .eq('user_id', session.userId)
          .eq('tema_origem_id', origem.id)
          .eq('tema_destino_id', destino.id)
          .eq('tipo_relacao', args.tipo_relacao));
        return json({removido: true, origem: origem.id, destino: destino.id, tipo_relacao: args.tipo_relacao});
      }

      if (args.acao === 'listar_continuidade') {
        const res = check('continuidade_tematica', await session.client
          .from('continuidade_tematica')
          .select('*')
          .eq('user_id', session.userId));
        return json({regras: res ?? []});
      }

      if (args.acao === 'definir_continuidade') {
        const alvoId = args.alvo_id ?? (args.tema ? acharTema(catalogo.itens, args.tema)?.id : undefined);
        if (!alvoId) throw new Error('Informe alvo_id ou tema para definir continuidade.');
        const row: Row = {
          user_id: session.userId,
          escopo_tipo: args.escopo_tipo,
          alvo_id: alvoId,
          platform_id: args.platform_id ?? null,
          formato: args.formato ?? null,
          intervalo_min_dias: args.intervalo_min_dias ?? null,
          intervalo_desejado_dias: args.intervalo_desejado_dias ?? null,
          intervalo_max_dias: args.intervalo_max_dias ?? null,
          ativo: args.ativo,
          updated_at: nowIso(),
        };
        check('definir continuidade temática', await session.client.from('continuidade_tematica').insert(row));
        return json({salvo: true, regra: row});
      }

      if (args.acao === 'renomear') {
        if (!args.tema || !args.novo_nome?.trim()) throw new Error('Informe tema e novo_nome.');
        const alvo = acharTema(catalogo.itens, args.tema);
        if (!alvo) throw new Error(`Tema não encontrado: ${args.tema}`);
        const novoNome = args.novo_nome.trim();
        const duplicado = acharTema(catalogo.itens.filter(t => t.id !== alvo.id), novoNome);
        if (duplicado) throw new Error(`Já existe um tema chamado "${duplicado.nome}". Use acao=mesclar para unificar.`);
        check('renomear tema', await session.client
          .from('temas')
          .update({nome: novoNome, updated_at: nowIso()})
          .eq('id', alvo.id)
          .eq('user_id', session.userId));
        return json({renomeado: true, id: alvo.id, de: alvo.nome, para: novoNome});
      }

      if (args.acao === 'mesclar') {
        if (!args.origem || !args.destino) throw new Error('Informe origem e destino para mesclar.');
        const origem = acharTema(catalogo.itens, args.origem);
        const destino = acharTema(catalogo.itens, args.destino);
        if (!origem) throw new Error(`Tema de origem não encontrado: ${args.origem}`);
        if (!destino) throw new Error(`Tema de destino não encontrado: ${args.destino}`);
        if (origem.id === destino.id) throw new Error('Origem e destino devem ser temas diferentes.');

        const linksRes = check('vínculos do tema', await session.client
          .from('content_temas')
          .select('content_id')
          .eq('tema_id', origem.id)) ?? [];
        const afetadosCount = linksRes.length;

        if (args.simular) {
          return json({
            simulado: true,
            origem: {id: origem.id, nome: origem.nome},
            destino: {id: destino.id, nome: destino.nome},
            conteudos_vinculados_na_origem: afetadosCount,
            aviso: 'Nenhuma alteração feita. Chame novamente com simular=false para executar.',
          });
        }

        const rpcRes = await session.client.rpc('mesclar_temas', {
          p_origem_id: origem.id,
          p_destino_id: destino.id,
        });
        if (rpcRes.error) {
          throw new Error(`mesclar_temas: ${rpcRes.error.message}`);
        }
        const operacaoId = await registrarLogOperacao(session, {
          tipo: 'mesclar_temas',
          resumo: `Mesclou tema "${origem.nome}" em "${destino.nome}"`,
          snapshotAntes: {origem, destino, content_ids: (linksRes as Row[]).map(r => r.content_id)},
          afetadosCount,
        });
        return json({
          mesclado: true,
          origem: {id: origem.id, nome: origem.nome},
          destino: {id: destino.id, nome: destino.nome},
          vinculos_movidos: rpcRes.data ?? afetadosCount,
          operacao_id: operacaoId,
        });
      }

      // acao === 'excluir'
      if (!args.tema) throw new Error('Informe o tema a excluir.');
      const alvo = acharTema(catalogo.itens, args.tema);
      if (!alvo) throw new Error(`Tema não encontrado: ${args.tema}`);
      const links = check('uso do tema', await session.client
        .from('content_temas')
        .select('content_id')
        .eq('tema_id', alvo.id)) ?? [];
      if (links.length > 0 && !args.confirmar_em_uso) {
        throw new Error(
          `O tema "${alvo.nome}" está em uso em ${links.length} conteúdo(s). ` +
          'Envie confirmar_em_uso=true para excluir mesmo assim, ou use acao=mesclar.',
        );
      }
      check('excluir tema', await session.client
        .from('temas')
        .delete()
        .eq('id', alvo.id)
        .eq('user_id', session.userId));
      return json({excluido: true, id: alvo.id, nome: alvo.nome, vinculos_removidos: links.length});
    }),
  );
}
