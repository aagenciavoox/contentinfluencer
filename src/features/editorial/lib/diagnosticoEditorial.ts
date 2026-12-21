import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import type {
  ContentPlataforma,
  EnergiaNivel,
  EstadoEditorial,
  FuncaoEditorial,
  FuncaoPadraoSerie,
  SerieTipoAgrupamento,
  StatusSerie,
} from '../../../lib/databaseTypes.ts';
import { CONTENT_STATUS, normalizeContentStatus } from '../../contents/lib/contentPipeline.ts';
import { checkEditorialConfig, type EditorialConfigInput } from './checkEditorialConfig.ts';
import { estadoDaSerie, membrosDoRodizio, serieOperacional } from './estadoEditorial.ts';
import { estaProntoParaPublicar, formatoDispensaGravacao } from './estoque.ts';
import { objetivoDoConteudo, pilarDoConteudo } from './herancaSerie.ts';
import { normalizePublicacaoStatus, publicacaoAtiva } from './publicacaoSituacao.ts';
import { tipoNaArvore } from './regraDeOuro.ts';
import { caminhoDaSerie } from './serieArvore.ts';
import { formatOpenItems, getSerieOpenItems } from './serieCompleteness.ts';

export type SeveridadeDiagnostico =
  | 'opcional'
  | 'sugestao'
  | 'inconsistencia'
  | 'pendencia'
  | 'impedimento';

export type CodigoDiagnostico =
  | 'sem-pilar'
  | 'sem-funcao'
  | 'sem-formato'
  | 'sem-energia'
  | 'sem-info-gravacao'
  | 'edicao-nao-finalizada'
  | 'sem-legenda'
  | 'sem-plataforma'
  | 'data-prevista-vencida'
  | 'publicacao-incompleta'
  | 'conteudo-parado'
  | 'titulo-duplicado'
  | 'serie-incompleta'
  | 'alternada-orfa'
  | 'config-editorial';

export type DiagnosticoItem = {
  id: string;
  entidade: 'conteudo' | 'serie' | 'config';
  entidadeId: string | null;
  codigo: CodigoDiagnostico;
  severidade: SeveridadeDiagnostico;
  etapa?: string;
  titulo: string;
  mensagem: string;
  detalhes?: Record<string, unknown>;
};

export type DiagnosticoContent = {
  id: string;
  title?: string | null;
  status: string;
  deletedAt?: string | null;
  archivedAt?: string | null;
  versaoVigente?: boolean | null;
  pilarId?: string | null;
  pilarOrigem?: string | null;
  seriesId?: string | null;
  funcao?: FuncaoEditorial | null;
  funcaoOrigem?: string | null;
  classificacaoCongeladaEm?: string | null;
  formatoVisual?: string | null;
  writingMode?: string | null;
  energiaNecessaria?: EnergiaNivel | null;
  recordedAt?: string | null;
  postedAt?: string | null;
  edicaoConcluidaEm?: string | null;
  edicaoDispensada?: boolean | null;
  legendaBase?: string | null;
  publishDate?: string | null;
  recordingDate?: string | null;
  dataGravacaoPrevista?: string | null;
  statusEnteredAt?: string | null;
  updatedAt?: string | null;
  blocoGravacaoId?: string | null;
  inRecordingBlock?: boolean | null;
  localGravacao?: string | null;
  notasGravacao?: string | null;
  plataformas?: readonly ContentPlataforma[] | null;
};

export type DiagnosticoSerie = {
  id: string;
  name: string;
  parentId?: string | null;
  ativa?: boolean | null;
  status?: StatusSerie | null;
  estadoEditorial?: EstadoEditorial | null;
  tipoAgrupamento?: SerieTipoAgrupamento | null;
  usaTemporadas?: boolean | null;
  semPilar?: boolean;
  pilarPrincipalId?: string | null;
  pilarIds?: string[];
  funcaoPadrao?: FuncaoPadraoSerie | null;
  frequenciaRecomendada?: string | null;
  formatoVisualPadrao?: string[];
  energiaPadrao?: EnergiaNivel | null;
  legendaBase?: string | null;
};

export type DiagnosticoPilar = {
  id: string;
  nome: string;
  ativo?: boolean;
};

export type DiagnosticoSettings = {
  redeReferenciaId?: string | null;
  proporcaoFuncoes?: Partial<Record<FuncaoEditorial, number>> | null;
  distribuicaoFuncoes?: Partial<Record<FuncaoEditorial, number>> | null;
  preferencias?: {
    redeReferenciaId?: string | null;
  } | null;
};

export type ResultadoDiagnostico = {
  itens: DiagnosticoItem[];
  contadoresPorSeveridade: Record<SeveridadeDiagnostico, number>;
  porConteudo: Record<string, DiagnosticoItem[]>;
  total: number;
};

export type FiltroPendencia =
  | 'sem-funcao'
  | 'sem-pilar'
  | 'sem-formato'
  | 'sem-energia'
  | 'sem-plataforma'
  | 'parados'
  | 'data-vencida';

const DIAS_CONTEUDO_PARADO = 30;
const SIMILARIDADE_MINIMA_DUPLICADO = 0.8;

function diaIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match?.[1] ?? null;
}

function hojePadrao(hoje?: string): string {
  return diaIso(hoje) ?? format(new Date(), 'yyyy-MM-dd');
}

function normalizarTexto(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function similaridadeTitulos(a: string, b: string): number {
  const normA = normalizarTexto(a);
  const normB = normalizarTexto(b);
  if (normA.length < 4 || normB.length < 4) return 0;
  if (normA === normB) return 1;
  const tokensA = new Set(normA.split(' ').filter(t => t.length >= 2));
  const tokensB = new Set(normB.split(' ').filter(t => t.length >= 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersecao = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) intersecao += 1;
  }
  const uniao = new Set([...tokensA, ...tokensB]).size;
  return uniao > 0 ? intersecao / uniao : 0;
}

function resolverFormato(
  content: DiagnosticoContent,
  series: readonly DiagnosticoSerie[],
): string | null {
  if (content.formatoVisual?.trim()) return content.formatoVisual.trim();
  if (content.writingMode === 'carrossel') return 'Carrossel';
  if (!content.seriesId) return null;
  const porId = new Map(series.map(s => [s.id, s]));
  for (const no of caminhoDaSerie(content.seriesId, series).reverse()) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === 'familia') continue;
    const primeiro = (s.formatoVisualPadrao ?? []).map(v => v.trim()).find(Boolean);
    if (primeiro) return primeiro;
  }
  return null;
}

function resolverEnergia(
  content: DiagnosticoContent,
  series: readonly DiagnosticoSerie[],
): EnergiaNivel | null {
  if (content.energiaNecessaria) return content.energiaNecessaria;
  if (!content.seriesId) return null;
  const porId = new Map(series.map(s => [s.id, s]));
  for (const no of caminhoDaSerie(content.seriesId, series).reverse()) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === 'familia') continue;
    if (s.energiaPadrao) return s.energiaPadrao;
  }
  return null;
}

function temLegendaResolvida(
  content: DiagnosticoContent,
  series: readonly DiagnosticoSerie[],
): boolean {
  if (content.legendaBase?.trim()) return true;
  if ((content.plataformas ?? []).some(p => publicacaoAtiva(p) && Boolean(p.legenda?.trim()))) {
    return true;
  }
  if (!content.seriesId) return false;
  const porId = new Map(series.map(s => [s.id, s]));
  for (const no of caminhoDaSerie(content.seriesId, series).reverse()) {
    const s = porId.get(no.id);
    if (!s || tipoNaArvore(s.id, series) === 'familia') continue;
    if (s.legendaBase?.trim()) return true;
  }
  return false;
}

function plataformasAtivas(content: DiagnosticoContent): ContentPlataforma[] {
  return (content.plataformas ?? []).filter(publicacaoAtiva);
}

function dataPrevistaDoConteudo(content: DiagnosticoContent): string | null {
  const datasPlats = plataformasAtivas(content)
    .map(p => diaIso(p.publishDate))
    .filter((d): d is string => Boolean(d))
    .sort();
  return datasPlats[0] ?? diaIso(content.publishDate);
}

function estaProgramadoOuDatado(content: DiagnosticoContent): {
  datado: boolean;
  programado: boolean;
  dataPrevista: string | null;
} {
  const ativas = plataformasAtivas(content);
  const programado = ativas.some(p => normalizePublicacaoStatus(p.status) === 'programada');
  const dataPrevista = dataPrevistaDoConteudo(content);
  return {
    datado: Boolean(dataPrevista) || programado,
    programado,
    dataPrevista,
  };
}

function diasParadoNaEtapa(content: DiagnosticoContent, hoje: string): number | null {
  const entrada = diaIso(content.statusEnteredAt);
  if (!entrada) return null;
  const diff = differenceInCalendarDays(parseISO(hoje), parseISO(entrada));
  return Number.isFinite(diff) && diff >= 0 ? diff : null;
}

function temInfoGravacao(content: DiagnosticoContent): boolean {
  if (formatoDispensaGravacao(content)) return true;
  if (content.recordedAt) return true;
  if (content.blocoGravacaoId || content.inRecordingBlock) return true;
  if (content.localGravacao?.trim() || content.notasGravacao?.trim()) return true;
  return false;
}

/**
 * Diagnóstico editorial progressivo do acervo (Seção 14):
 * - `Ideia`: ZERO obrigatoriedades (nunca gera alertas bloqueantes ou cobranças).
 * - `Roteiro` / `Revisado`: `'sugestao'` para pilar, função, formato ou energia ausentes.
 * - `Produção`: `'pendencia'` para formato visual, energia ou informações de gravação ausentes.
 * - `Edição`: `'pendencia'` para finalização (`edicaoConcluidaEm`/`edicaoDispensada`) ou legenda ausente.
 * - `Publicação` (datado/programado): `'pendencia'` / `'impedimento'` para plataforma ausente,
 *   data prevista vencida ou material incompleto.
 * - Também detecta conteúdos parados (> 30 dias em etapas ativas não-Ideia), títulos duplicados,
 *   séries incompletas, séries `alternada` órfãs e inconsistências de configuração.
 */
export function diagnosticarAcervo(input: {
  contents: readonly DiagnosticoContent[];
  series?: readonly DiagnosticoSerie[];
  pilares?: readonly DiagnosticoPilar[];
  settings?: DiagnosticoSettings | null;
  plataformas?: ReadonlyArray<{ id: string; ativo?: boolean }>;
  hoje?: string;
}): ResultadoDiagnostico {
  const series = input.series ?? [];
  const pilares = input.pilares ?? [];
  const settings = input.settings ?? {};
  const hoje = hojePadrao(input.hoje);

  const itens: DiagnosticoItem[] = [];
  const ativos = input.contents.filter(
    c => !c.deletedAt && !c.archivedAt && c.versaoVigente !== false,
  );

  const push = (item: DiagnosticoItem) => {
    itens.push(item);
  };

  for (const content of ativos) {
    const status = normalizeContentStatus(content.status);
    const tituloRef = content.title?.trim() || content.id;

    // Ideia: ZERO obrigatoriedades — nunca gera pendência, impedimento nem cobrança.
    if (status === CONTENT_STATUS.IDEIA) continue;

    // Publicado: não gera pendências de fluxo nem alerta de conteúdo parado.
    if (status === CONTENT_STATUS.POSTADO || content.postedAt) continue;

    const pilar = pilarDoConteudo(content, series);
    const funcao = objetivoDoConteudo(content, series);
    const formato = resolverFormato(content, series);
    const energia = resolverEnergia(content, series);

    // 1. Roteiro / Revisado -> sugestões leves
    if (status === CONTENT_STATUS.ROTEIRO || status === CONTENT_STATUS.REVISADO) {
      if (!pilar && content.pilarOrigem !== 'nenhuma') {
        push({
          id: `${content.id}:sem-pilar`,
          entidade: 'conteudo',
          entidadeId: content.id,
          codigo: 'sem-pilar',
          severidade: 'sugestao',
          etapa: status,
          titulo: tituloRef,
          mensagem: 'Defina um pilar para organizar o roteiro no planejamento.',
        });
      }
      if (!funcao && content.funcaoOrigem !== 'nenhuma') {
        push({
          id: `${content.id}:sem-funcao`,
          entidade: 'conteudo',
          entidadeId: content.id,
          codigo: 'sem-funcao',
          severidade: 'sugestao',
          etapa: status,
          titulo: tituloRef,
          mensagem: 'Escolha uma função editorial para acompanhar o equilíbrio da grade.',
        });
      }
      if (!formato) {
        push({
          id: `${content.id}:sem-formato`,
          entidade: 'conteudo',
          entidadeId: content.id,
          codigo: 'sem-formato',
          severidade: 'sugestao',
          etapa: status,
          titulo: tituloRef,
          mensagem: 'Defina o formato visual antes de levar para produção.',
        });
      }
      if (!energia) {
        push({
          id: `${content.id}:sem-energia`,
          entidade: 'conteudo',
          entidadeId: content.id,
          codigo: 'sem-energia',
          severidade: 'sugestao',
          etapa: status,
          titulo: tituloRef,
          mensagem: 'Estime a energia necessária para planejar melhor sua semana.',
        });
      }
    }

    // 2. Produção -> pendências operacionais
    if (status === CONTENT_STATUS.PRODUCAO) {
      if (!formato) {
        push({
          id: `${content.id}:sem-formato`,
          entidade: 'conteudo',
          entidadeId: content.id,
          codigo: 'sem-formato',
          severidade: 'pendencia',
          etapa: status,
          titulo: tituloRef,
          mensagem: 'Falta definir o formato visual para produzir este conteúdo.',
        });
      }
      if (!energia) {
        push({
          id: `${content.id}:sem-energia`,
          entidade: 'conteudo',
          entidadeId: content.id,
          codigo: 'sem-energia',
          severidade: 'pendencia',
          etapa: status,
          titulo: tituloRef,
          mensagem: 'Falta estimar a energia necessária na etapa de produção.',
        });
      }
      if (!temInfoGravacao(content)) {
        push({
          id: `${content.id}:sem-info-gravacao`,
          entidade: 'conteudo',
          entidadeId: content.id,
          codigo: 'sem-info-gravacao',
          severidade: 'pendencia',
          etapa: status,
          titulo: tituloRef,
          mensagem: 'Faltam informações de gravação (bloco, local/notas ou registro de gravação).',
        });
      }
    }

    // 3. Edição -> pendências de finalização e legenda
    if (status === CONTENT_STATUS.EDICAO) {
      const finalizado = Boolean(content.edicaoConcluidaEm) || content.edicaoDispensada === true;
      if (!finalizado) {
        push({
          id: `${content.id}:edicao-nao-finalizada`,
          entidade: 'conteudo',
          entidadeId: content.id,
          codigo: 'edicao-nao-finalizada',
          severidade: 'pendencia',
          etapa: status,
          titulo: tituloRef,
          mensagem: 'A edição ainda não foi marcada como concluída ou dispensada.',
        });
      }
      if (!temLegendaResolvida(content, series)) {
        push({
          id: `${content.id}:sem-legenda`,
          entidade: 'conteudo',
          entidadeId: content.id,
          codigo: 'sem-legenda',
          severidade: 'pendencia',
          etapa: status,
          titulo: tituloRef,
          mensagem: 'Adicione uma legenda antes de publicar.',
        });
      }
    }

    // 4. Publicação (datado ou programado) -> pendências / impedimentos
    const pub = estaProgramadoOuDatado(content);
    if (pub.datado) {
      const ativas = plataformasAtivas(content);
      const vencida = Boolean(pub.dataPrevista && pub.dataPrevista < hoje);
      const pronto = estaProntoParaPublicar(content);

      if (ativas.length === 0) {
        push({
          id: `${content.id}:sem-plataforma`,
          entidade: 'conteudo',
          entidadeId: content.id,
          codigo: 'sem-plataforma',
          severidade: vencida || pub.dataPrevista === hoje ? 'impedimento' : 'pendencia',
          etapa: 'Publicação',
          titulo: tituloRef,
          mensagem: 'Conteúdo com data prevista, mas sem nenhuma plataforma selecionada.',
        });
      }

      if (vencida) {
        push({
          id: `${content.id}:data-prevista-vencida`,
          entidade: 'conteudo',
          entidadeId: content.id,
          codigo: 'data-prevista-vencida',
          severidade: 'impedimento',
          etapa: 'Publicação',
          titulo: tituloRef,
          mensagem: `A data prevista (${pub.dataPrevista}) já passou e o conteúdo não foi publicado.`,
          detalhes: { dataPrevista: pub.dataPrevista },
        });
      }

      if (!pronto) {
        const urgente = pub.programado || vencida || pub.dataPrevista === hoje;
        push({
          id: `${content.id}:publicacao-incompleta`,
          entidade: 'conteudo',
          entidadeId: content.id,
          codigo: 'publicacao-incompleta',
          severidade: urgente ? 'impedimento' : 'pendencia',
          etapa: 'Publicação',
          titulo: tituloRef,
          mensagem: 'Conteúdo datado/programado ainda não está pronto para publicar.',
          detalhes: { dataPrevista: pub.dataPrevista, programado: pub.programado },
        });
      }
    }

    // 5. Conteúdo parado: só alerta itens com compromisso efetivo (data prevista/agendada ou gravação prevista).
    // Ideias, roteiros, revisados, vídeos gravados aguardando edição e prontos sem compromisso são acervo criativo.
    const temCompromissoEfetivo = Boolean(
      pub.dataPrevista
      || pub.programado
      || (typeof content.dataGravacaoPrevista === 'string' && content.dataGravacaoPrevista.trim().length > 0)
      || (typeof content.recordingDate === 'string' && content.recordingDate.trim().length > 0),
    );
    const diasParado = temCompromissoEfetivo ? diasParadoNaEtapa(content, hoje) : null;
    if (diasParado != null && diasParado > DIAS_CONTEUDO_PARADO) {
      push({
        id: `${content.id}:conteudo-parado`,
        entidade: 'conteudo',
        entidadeId: content.id,
        codigo: 'conteudo-parado',
        severidade: 'sugestao',
        etapa: status,
        titulo: tituloRef,
        mensagem: `Compromisso parado em ${status} há ${diasParado} dias.`,
        detalhes: { diasParado },
      });
    }
  }

  // 6. Possíveis títulos duplicados (entre conteúdos ativos com título >= 4 chars)
  const vistosDuplicados = new Set<string>();
  for (let i = 0; i < ativos.length; i += 1) {
    const a = ativos[i];
    const tituloA = a.title?.trim() ?? '';
    if (normalizarTexto(tituloA).length < 4) continue;
    for (let j = i + 1; j < ativos.length; j += 1) {
      const b = ativos[j];
      const tituloB = b.title?.trim() ?? '';
      const sim = similaridadeTitulos(tituloA, tituloB);
      if (sim >= SIMILARIDADE_MINIMA_DUPLICADO) {
        const chavePar = [a.id, b.id].sort().join('::');
        if (vistosDuplicados.has(chavePar)) continue;
        vistosDuplicados.add(chavePar);
        push({
          id: `duplicado:${chavePar}`,
          entidade: 'conteudo',
          entidadeId: a.id,
          codigo: 'titulo-duplicado',
          severidade: 'inconsistencia',
          titulo: tituloA,
          mensagem: `Possível título duplicado com "${tituloB}".`,
          detalhes: { outroContentId: b.id, outroTitulo: tituloB, similaridade: Math.round(sim * 100) },
        });
      }
    }
  }

  // 7. Séries incompletas e alternadas órfãs
  const contentsParaSerie = ativos.map(c => ({
    seriesId: c.seriesId ?? null,
    deletedAt: c.deletedAt ?? null,
  }));

  for (const serie of series) {
    if (!serieOperacional(serie)) continue;
    const abertos = getSerieOpenItems(serie, { series, contents: contentsParaSerie });
    if (abertos.length > 0) {
      push({
        id: `serie:${serie.id}:incompleta`,
        entidade: 'serie',
        entidadeId: serie.id,
        codigo: 'serie-incompleta',
        severidade: 'sugestao',
        titulo: serie.name,
        mensagem: `Série com informações em aberto: ${formatOpenItems(abertos)}.`,
        detalhes: { camposEmAberto: abertos.map(a => a.key) },
      });
    }

    if (estadoDaSerie(serie) === 'alternada') {
      const membros = membrosDoRodizio(serie, series);
      if (membros.length < 2) {
        push({
          id: `serie:${serie.id}:alternada-orfa`,
          entidade: 'serie',
          entidadeId: serie.id,
          codigo: 'alternada-orfa',
          severidade: 'inconsistencia',
          titulo: serie.name,
          mensagem: 'Série marcada como alternada, mas não há outra série alternada no mesmo grupo.',
        });
      }
    }
  }

  // 8. Configuração editorial
  const redeReferenciaId =
    settings.preferencias?.redeReferenciaId ?? settings.redeReferenciaId ?? null;
  const configInput: EditorialConfigInput = {
    pilares,
    series: series.map(s => ({
      id: s.id,
      name: s.name,
      ativa: s.ativa ?? true,
      funcaoPadrao: s.funcaoPadrao,
      frequenciaRecomendada: s.frequenciaRecomendada,
      pilarPrincipalId: s.pilarPrincipalId,
      pilarIds: s.pilarIds ? [...s.pilarIds] : undefined,
    })),
    settings: {
      redeReferenciaId,
      proporcaoFuncoes: settings.proporcaoFuncoes ?? null,
      distribuicaoFuncoes: settings.distribuicaoFuncoes ?? null,
    },
    plataformas: input.plataformas,
  };

  for (const nota of checkEditorialConfig(configInput)) {
    push({
      id: `config:${nota.chave}`,
      entidade: 'config',
      entidadeId: null,
      codigo: 'config-editorial',
      severidade: 'inconsistencia',
      titulo: 'Configuração editorial',
      mensagem: nota.mensagem,
      detalhes: { chave: nota.chave },
    });
  }

  const contadoresPorSeveridade: Record<SeveridadeDiagnostico, number> = {
    opcional: 0,
    sugestao: 0,
    inconsistencia: 0,
    pendencia: 0,
    impedimento: 0,
  };
  const porConteudo: Record<string, DiagnosticoItem[]> = {};

  for (const item of itens) {
    contadoresPorSeveridade[item.severidade] += 1;
    if (item.entidade === 'conteudo' && item.entidadeId) {
      const lista = porConteudo[item.entidadeId] ?? [];
      lista.push(item);
      porConteudo[item.entidadeId] = lista;
    }
  }

  return {
    itens,
    contadoresPorSeveridade,
    porConteudo,
    total: itens.length,
  };
}

/**
 * Filtros rápidos por pendência para a Central de Criação (`CreationHubPage`).
 * Respeita herança de série para pilar, função, formato e energia.
 */
export function filtrarConteudosPorPendencia<T extends DiagnosticoContent>(
  contents: readonly T[],
  series: readonly DiagnosticoSerie[],
  filtro: FiltroPendencia,
  hoje?: string,
): T[] {
  const hojeRef = hojePadrao(hoje);

  return contents.filter(content => {
    if (content.deletedAt || content.archivedAt) return false;
    if (content.versaoVigente === false) return false;

    const status = normalizeContentStatus(content.status);
    const publicado = status === CONTENT_STATUS.POSTADO || Boolean(content.postedAt);

    switch (filtro) {
      case 'sem-funcao':
        return !objetivoDoConteudo(content, series) && content.funcaoOrigem !== 'nenhuma';
      case 'sem-pilar':
        return !pilarDoConteudo(content, series) && content.pilarOrigem !== 'nenhuma';
      case 'sem-formato':
        return !resolverFormato(content, series);
      case 'sem-energia':
        return !resolverEnergia(content, series);
      case 'sem-plataforma':
        return !publicado && plataformasAtivas(content).length === 0;
      case 'parados': {
        if (publicado || status === CONTENT_STATUS.IDEIA) return false;
        const dias = diasParadoNaEtapa(content, hojeRef);
        return dias != null && dias > DIAS_CONTEUDO_PARADO;
      }
      case 'data-vencida': {
        if (publicado) return false;
        const dataPrevista = dataPrevistaDoConteudo(content);
        return Boolean(dataPrevista && dataPrevista < hojeRef);
      }
    }
  });
}
