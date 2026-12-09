import { supabase } from '../supabase.ts';
import {
  type ContaMetrica,
  type ContentMetric,
  type GoldenRule,
  type PeriodoAnalise,
  type PostingTimeEntry,
  type RecordingBlock,
  type RecordingBlockContent,
  type Template,
} from '../databaseTypes.ts';
import {
  currentUserId,
  isMissingNamedColumn,
  resolvePlatformIds,
  tabelaAusente,
  upsertEDepoisApagar,
  type Row,
} from './helpers.ts';

function mapPostingTimeEntry(r: Row): PostingTimeEntry {
  return {
    id: r.id,
    userId: r.user_id,
    platformId: r.platform_id ?? null,
    weekday: r.weekday as PostingTimeEntry['weekday'],
    time: r.time,
    createdAt: r.created_at,
  };
}


// ============================================================================
// GRAVAÇÃO
// ============================================================================

export async function saveRecordingBlock(block: Omit<RecordingBlock, 'contents' | 'createdAt'>): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('recording_blocks').upsert({
    id: block.id, user_id: block.userId, name: block.name,
    look_label: block.lookLabel, cenario_label: block.cenarioLabel,
    production_notes: block.productionNotes, metadata: block.metadata || {},
  });
  if (error) throw new Error(`recording_blocks: ${error.message}`);
}

export async function saveRecordingBlockContents(blockId: string, contents: RecordingBlockContent[]): Promise<void> {
  if (!supabase) return;
  const rows = contents.map(c => ({
    block_id: blockId, content_id: c.contentId, ordem: c.ordem, gravado: c.gravado,
  }));
  const { error } = await upsertEDepoisApagar(
    'recording_block_contents',
    'block_id',
    blockId,
    rows,
    'block_id,content_id',
    'content_id',
    rows.map(row => row.content_id),
  );
  if (error) throw new Error(`recording_block_contents: ${error.message}`);
}

export async function deleteRecordingBlock(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('recording_blocks').delete().eq('id', id);
  if (error) throw new Error(`delete recording_block: ${error.message}`);
}

// ============================================================================
// TEMPLATES
// ============================================================================

export async function saveTemplate(template: Omit<Template, 'createdAt' | 'updatedAt'>): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('templates').upsert({
    id: template.id, user_id: template.userId, nome: template.nome,
    platform_id: template.platformId, series_id: template.seriesId,
    type: template.type || 'roteiro', estrutura: template.estrutura, ativo: template.ativo,
  });
  if (error) throw new Error(`templates: ${error.message}`);
}

export async function deleteTemplate(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('templates').delete().eq('id', id);
  if (error) throw new Error(`delete template: ${error.message}`);
}


// ============================================================================
// REGRAS DE OURO
// ============================================================================

export async function saveGoldenRule(rule: Omit<GoldenRule, 'createdAt'>): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('golden_rules').upsert({
    id: rule.id, user_id: rule.userId, descricao: rule.descricao, titulo: rule.titulo,
    cor: rule.cor, tipo: rule.tipo, condicao: rule.condicao, periodo: rule.periodo,
    valor: rule.valor, minimo: rule.minimo, maximo: rule.maximo, ativa: rule.ativa,
  });
  if (error) throw new Error(`golden_rules: ${error.message}`);
}

export async function deleteGoldenRule(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('golden_rules').delete().eq('id', id);
  if (error) throw new Error(`delete golden_rule: ${error.message}`);
}

// ============================================================================
// MÉTRICAS
// ============================================================================

/**
 * Métrica da publicação. Com `publicacaoId`, cada publicação tem a sua linha:
 * o mesmo vídeo em duas contas guarda dois resultados.
 * Sem a migração, volta ao formato antigo (uma linha por conteúdo e conta).
 */
export async function saveContentMetric(metric: Omit<ContentMetric, 'id' | 'createdAt'> & { id?: string }): Promise<void> {
  if (!supabase) return;
  const platformIds = await resolvePlatformIds([metric.platformId]);
  const platformId = platformIds.get(metric.platformId);
  if (!platformId) throw new Error(`content_metrics: conta não encontrada para "${metric.platformId}"`);
  const numeros = {
    user_id: metric.userId, content_id: metric.contentId, platform_id: platformId,
    views: metric.views, likes: metric.likes, comments: metric.comments,
    saves: metric.saves, shares: metric.shares, reposts: metric.reposts,
    new_followers: metric.newFollowers, accounts_reached: metric.accountsReached,
    watch_time: metric.watchTime, retention_rate: metric.retentionRate,
    completion_rate: metric.completionRate, qualitative_notes: metric.qualitativeNotes,
    registered_at: metric.registeredAt,
  };

  if (metric.publicacaoId) {
    const row = {
      ...numeros,
      publicacao_id: metric.publicacaoId,
      origem: metric.origem ?? 'manual',
      atualizado_em: metric.atualizadoEm ?? new Date().toISOString(),
    };
    const existente = metric.id
      ? { data: { id: metric.id }, error: null }
      : await supabase.from('content_metrics').select('id').eq('publicacao_id', metric.publicacaoId).maybeSingle();
    if (existente.error && !isMissingNamedColumn(existente.error.message ?? '', 'publicacao_id')) {
      throw new Error(`content_metrics: ${existente.error.message}`);
    }
    if (!existente.error) {
      const { error } = existente.data?.id
        ? await supabase.from('content_metrics').update(row).eq('id', existente.data.id)
        : await supabase.from('content_metrics').insert(row);
      if (!error) return;
      if (!['publicacao_id', 'origem', 'atualizado_em'].some(column => isMissingNamedColumn(error.message ?? '', column))) {
        throw new Error(`content_metrics: ${error.message}`);
      }
    }
  }

  const { error } = await supabase.from('content_metrics').upsert(numeros, { onConflict: 'content_id,platform_id' });
  if (error) throw new Error(`content_metrics: ${error.message}`);
}

/** Leitura manual da conta. A mesma data e origem atualiza a linha que já existe. */
export async function saveContaMetrica(leitura: ContaMetrica): Promise<void> {
  if (!supabase) return;
  const platformIds = await resolvePlatformIds([leitura.platformId]);
  const platformId = platformIds.get(leitura.platformId);
  if (!platformId) throw new Error(`conta_metrica: conta não encontrada para "${leitura.platformId}"`);
  const origem = leitura.origem === 'importacao' || leitura.origem === 'api' ? leitura.origem : 'manual';
  const registradoEm = leitura.registradoEm.slice(0, 10);
  const row = {
    user_id: leitura.userId,
    platform_id: platformId,
    registrado_em: registradoEm,
    seguidores: leitura.seguidores,
    alcance: leitura.alcance,
    visualizacoes: leitura.visualizacoes,
    interacoes: leitura.interacoes,
    janela_dias: leitura.janelaDias,
    extras: leitura.extras ?? {},
    origem,
    externo_ref: leitura.externoRef,
    nota: leitura.nota ?? '',
    updated_at: new Date().toISOString(),
  };
  const existente = await supabase
    .from('conta_metrica')
    .select('id')
    .eq('user_id', leitura.userId)
    .eq('platform_id', platformId)
    .eq('registrado_em', registradoEm)
    .eq('origem', origem)
    .maybeSingle();
  if (existente.error) {
    if (tabelaAusente(existente.error)) throw new Error('conta_metrica: a tabela ainda não existe neste projeto.');
    throw new Error(`conta_metrica: ${existente.error.message}`);
  }
  const gravacao = existente.data?.id
    ? await supabase.from('conta_metrica').update(row).eq('id', existente.data.id)
    : await supabase.from('conta_metrica').insert({ ...row, id: leitura.id });
  if (gravacao.error) {
    if (tabelaAusente(gravacao.error)) throw new Error('conta_metrica: a tabela ainda não existe neste projeto.');
    throw new Error(`conta_metrica: ${gravacao.error.message}`);
  }
}

/** Período de análise e as contas dele. Troca a lista de contas inteira. */
export async function savePeriodoAnalise(periodo: PeriodoAnalise): Promise<void> {
  if (!supabase) return;
  const inicio = periodo.inicio.slice(0, 10);
  const fim = periodo.fim.slice(0, 10);
  if (fim < inicio) throw new Error('periodo_analise: o fim é anterior ao início.');
  const contas = [...new Set(periodo.contaIds.filter(Boolean))];
  const platformIds = await resolvePlatformIds(contas);
  const linhas = contas.map(ref => {
    const platformId = platformIds.get(ref);
    if (!platformId) throw new Error(`periodo_analise: conta não encontrada para "${ref}"`);
    return { periodo_id: periodo.id, platform_id: platformId, user_id: periodo.userId };
  });
  const { error } = await supabase.from('periodo_analise').upsert({
    id: periodo.id,
    user_id: periodo.userId,
    nome: periodo.nome ?? '',
    inicio,
    fim,
    o_que_mudei: periodo.oQueMudei ?? '',
    conclusao: periodo.conclusao ?? '',
    updated_at: new Date().toISOString(),
  });
  if (error) {
    if (tabelaAusente(error)) throw new Error('periodo_analise: a tabela ainda não existe neste projeto.');
    throw new Error(`periodo_analise: ${error.message}`);
  }

  const apagar = await supabase
    .from('periodo_analise_conta')
    .delete()
    .eq('periodo_id', periodo.id)
    .eq('user_id', periodo.userId);
  if (apagar.error) {
    if (tabelaAusente(apagar.error)) throw new Error('periodo_analise_conta: a tabela ainda não existe neste projeto.');
    throw new Error(`periodo_analise_conta: ${apagar.error.message}`);
  }
  if (linhas.length === 0) return;
  const { error: insertError } = await supabase.from('periodo_analise_conta').insert(linhas);
  if (insertError) throw new Error(`periodo_analise_conta: ${insertError.message}`);
}


// ============================================================================
// HORARIOS DE POSTAGEM
// ============================================================================

export async function savePostingTimeEntry(
  entry: Omit<PostingTimeEntry, 'id' | 'createdAt'>
): Promise<PostingTimeEntry> {
  if (!supabase) throw new Error('posting_times: supabase not configured');
  const uid = await currentUserId();
  if (!uid) throw new Error('posting_times: unauthenticated');
  const { data, error } = await supabase
    .from('posting_times')
    .insert({
      user_id: uid,
      platform_id: entry.platformId ?? null,
      weekday: entry.weekday,
      time: entry.time,
    })
    .select()
    .single();
  if (error) throw new Error(`posting_times: ${error.message}`);
  return mapPostingTimeEntry(data);
}

export async function deletePostingTimeEntry(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('posting_times').delete().eq('id', id);
  if (error) throw new Error(`delete posting_time: ${error.message}`);
}

export async function replacePostingTimesForPlatform(
  platformId: string | null,
  weekday: PostingTimeEntry['weekday'],
  times: string[],
): Promise<void> {
  if (!supabase) return;
  const uid = await currentUserId();
  if (!uid) return;

  if (platformId === null) {
    await supabase
      .from('posting_times')
      .delete()
      .eq('user_id', uid)
      .eq('weekday', weekday)
      .is('platform_id', null);
  } else {
    await supabase
      .from('posting_times')
      .delete()
      .eq('user_id', uid)
      .eq('weekday', weekday)
      .eq('platform_id', platformId);
  }

  if (times.length === 0) return;

  const { error } = await supabase.from('posting_times').insert(
    times.map(function(time) {
      return {
        user_id: uid,
        platform_id: platformId ?? null,
        weekday: weekday,
        time: time,
      };
    })
  );
  if (error) throw new Error(`posting_times replace: ${error.message}`);
}
