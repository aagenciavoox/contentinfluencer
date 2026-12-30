import type { ContentPlataforma, OrigemPublicacao, PublicationKind } from '../../../lib/databaseTypes.ts';
import { redeDaConta, type ContaRef } from '../../contas/lib/contas.ts';
import { cicloDaPublicacao } from './cicloPublicacao.ts';
import { formatoDaPublicacao, rotuloDoFormato, type FormatoPublicacao } from './publicacoes.ts';
import { normalizePublicacaoStatus } from './publicacaoSituacao.ts';
import { linhaDaContaEm, type MetaDaContaVigencia } from './metasPorConta.ts';

/**
 * Motor puro de Produção Original vs Distribuição por Plataforma,
 * distinguindo: plataforma de origem, plataformas de distribuição,
 * exclusividade, republicação e publicação de teste (Reels de teste).
 *
 * Compartilhado entre frontend e MCP.
 */

export type ClassificacaoOrigemPublicacao =
  | 'exclusivo'
  | 'original-multidestino'
  | 'republicacao'
  | 'teste';

export interface ConteudoParaProducaoDistribuicao {
  id: string;
  title?: string | null;
  status: string;
  deletedAt?: string | null;
  archivedAt?: string | null;
  versaoVigente?: boolean | null;
  contaNaGrade?: boolean | null;
  formatoVisual?: string | null;
  writingMode?: string | null;
  publishDate?: string | null;
  postedAt?: string | null;
  plataformas?: readonly ContentPlataforma[] | null;
}

export interface ResumoPlataformaDistribuicao {
  platformId: string;
  nome: string;
  total: number;
  realizadas: number;
  previstas: number;
  exclusivas: number;
  originaisMultiplataforma: number;
  republicacoes: number;
  testes: number;
  metaTotal: number | null;
  metaExclusivos: { minimo: number | null; meta: number | null; maximo: number | null } | null;
  metaRepublicacoes: { minimo: number | null; meta: number | null; maximo: number | null } | null;
  porFormato: Array<{ formato: string; rotulo: string; total: number; exclusivas: number; republicacoes: number }>;
}

export interface ResumoProducaoEDistribuicao {
  periodo: { inicio: string; fim: string };
  producoesOriginais: {
    total: number;
    realizadas: number;
    previstas: number;
    porFormato: Array<{ formato: string; rotulo: string; total: number }>;
    testesIndependentes: number;
  };
  distribuicao: {
    totalPublicacoes: number;
    totalRealizadas: number;
    totalPrevistas: number;
    totalExclusivas: number;
    totalRepublicacoes: number;
    totalTestes: number;
    metaTotalPublicacoes: number | null;
    porPlataforma: ResumoPlataformaDistribuicao[];
  };
}

function diaIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return m?.[1] ?? null;
}

function publicacaoElegivel(p: ContentPlataforma): boolean {
  const st = normalizePublicacaoStatus(p.status);
  return st !== 'nao_publicada' && st !== 'removida';
}

/**
 * Classifica automaticamente uma publicação como:
 * - 'teste': publicationKind === 'teste' ou override 'teste' (sempre fora da meta regular).
 * - 'republicacao': repost explícito, ciclo > 1, ou destino secundário de um conteúdo multiplataforma.
 * - 'exclusivo': único destino ativo (não-teste) do conteúdo no ciclo 1 (reconhecido mesmo antes de publicar!).
 * - 'original-multidestino': plataforma de origem de um conteúdo distribuído em múltiplas redes (ex.: Reel do IG).
 *
 * Refinamento crítico: um conteúdo publicado em TikTok + YouTube Shorts (sem Instagram)
 * NÃO é classificado como exclusivo de ambos — a primeira plataforma é 'original-multidestino'
 * e a segunda é 'republicacao'.
 */
export function classificarOrigemPublicacao(input: {
  content: Pick<ConteudoParaProducaoDistribuicao, 'formatoVisual' | 'writingMode' | 'plataformas'>;
  publicacao: ContentPlataforma;
  redeReferenciaId?: string | null;
  contas?: readonly ContaRef[];
}): {
  classificacao: ClassificacaoOrigemPublicacao;
  plataformaOrigemId: string | null;
  origemManual: boolean;
} {
  const { content, publicacao, redeReferenciaId, contas = [] } = input;

  // 1. Override manual explícito (opcional, para casos excepcionais)
  if (publicacao.origemPublicacao === 'teste') {
    return { classificacao: 'teste', plataformaOrigemId: publicacao.platformId, origemManual: true };
  }
  if (publicacao.origemPublicacao === 'exclusivo') {
    return { classificacao: 'exclusivo', plataformaOrigemId: publicacao.platformId, origemManual: true };
  }
  if (publicacao.origemPublicacao === 'republicacao') {
    return { classificacao: 'republicacao', plataformaOrigemId: redeReferenciaId ?? null, origemManual: true };
  }

  // 2. Publicação de teste (Instagram Trial Reels, etc.)
  const kind: PublicationKind = publicacao.publicationKind ?? 'post';
  if (kind === 'teste') {
    return { classificacao: 'teste', plataformaOrigemId: publicacao.platformId, origemManual: false };
  }

  // 3. Repost explícito ou ciclo > 1
  const ciclo = cicloDaPublicacao(publicacao);
  if (kind === 'repost' || ciclo > 1) {
    return { classificacao: 'republicacao', plataformaOrigemId: redeReferenciaId ?? null, origemManual: false };
  }

  // 4. Análise dos destinos ativos no ciclo 1 (excluindo testes e stories)
  const contaPorId = new Map(contas.map(c => [c.id, c]));
  const ativosCiclo1 = (content.plataformas ?? []).filter(p => {
    if (!publicacaoElegivel(p)) return false;
    if ((p.publicationKind ?? 'post') === 'teste') return false;
    if ((p.publicationKind ?? 'post') === 'repost' || cicloDaPublicacao(p) > 1) return false;
    const rede = redeDaConta(contaPorId.get(p.platformId) ?? null);
    const fmt = formatoDaPublicacao(
      { formatoVisual: content.formatoVisual ?? null, writingMode: content.writingMode as never },
      rede,
      p,
    );
    return fmt !== 'stories';
  });

  const plataformasUnicas = [...new Set(ativosCiclo1.map(p => p.platformId))];
  if (plataformasUnicas.length <= 1) {
    return {
      classificacao: 'exclusivo',
      plataformaOrigemId: publicacao.platformId,
      origemManual: false,
    };
  }

  // Múltiplas plataformas no ciclo 1 -> determina a plataforma de origem:
  // a) Se a rede de referência (ex.: Instagram) está presente e o conteúdo não é vídeo longo, ela é a origem.
  const temRef = Boolean(redeReferenciaId && plataformasUnicas.includes(redeReferenciaId));
  const ehYoutubeLongo = ativosCiclo1.some(p => {
    const rede = redeDaConta(contaPorId.get(p.platformId) ?? null);
    return formatoDaPublicacao(
      { formatoVisual: content.formatoVisual ?? null, writingMode: content.writingMode as never },
      rede,
      p,
    ) === 'video-longo';
  });

  let plataformaOrigemId: string;
  if (temRef && !ehYoutubeLongo) {
    plataformaOrigemId = redeReferenciaId!;
  } else {
    // b) Caso contrário (ex.: TikTok + YouTube Shorts sem IG, ou YT longo + corte),
    // usa a publicação com data mais antiga (ou primeira na lista) como origem.
    const ordenados = [...ativosCiclo1].sort((a, b) => {
      const da = diaIso(a.realizadaManualEm ?? a.realizadaApiEm ?? a.publishDate) ?? '9999-99-99';
      const db = diaIso(b.realizadaManualEm ?? b.realizadaApiEm ?? b.publishDate) ?? '9999-99-99';
      return da.localeCompare(db);
    });
    plataformaOrigemId = ordenados[0]?.platformId ?? publicacao.platformId;
  }

  return {
    classificacao: publicacao.platformId === plataformaOrigemId ? 'original-multidestino' : 'republicacao',
    plataformaOrigemId,
    origemManual: false,
  };
}

/**
 * Consolida Produções Originais (ex.: 19) separadas de Publicações por Plataforma (ex.: 39 = 11 IG + 17 TT + 11 YT),
 * distinguindo exclusivas, originais multiplataforma, republicações e testes.
 */
export function resumoProducaoEDistribuicao(input: {
  contents: readonly ConteudoParaProducaoDistribuicao[];
  contas: ReadonlyArray<ContaRef & { nome?: string; ativo?: boolean }>;
  periodo: { inicio: string; fim: string };
  redeReferenciaId?: string | null;
  metasConta?: readonly MetaDaContaVigencia[];
}): ResumoProducaoEDistribuicao {
  const { periodo, redeReferenciaId } = input;
  const contasAtivas = input.contas.filter(c => c.ativo !== false);
  const contaPorId = new Map(contasAtivas.map(c => [c.id, c]));

  const prodPorFormato = new Map<string, number>();
  const conteudosOriginaisVistos = new Set<string>();
  const conteudosRealizados = new Set<string>();
  const conteudosTesteApenas = new Set<string>();

  type AccPlat = {
    total: number;
    realizadas: number;
    previstas: number;
    exclusivas: number;
    originaisMultiplataforma: number;
    republicacoes: number;
    testes: number;
    porFormato: Map<string, { total: number; exclusivas: number; republicacoes: number }>;
  };

  const porPlat = new Map<string, AccPlat>();
  for (const c of contasAtivas) {
    porPlat.set(c.id, {
      total: 0, realizadas: 0, previstas: 0, exclusivas: 0,
      originaisMultiplataforma: 0, republicacoes: 0, testes: 0,
      porFormato: new Map(),
    });
  }

  for (const content of input.contents) {
    if (content.deletedAt || content.archivedAt) continue;
    if (content.versaoVigente === false) continue;

    const plats = (content.plataformas ?? []).filter(publicacaoElegivel);
    let entrouRegularNoPeriodo = false;
    let entrouTesteNoPeriodo = false;
    let algumaRealizada = false;

    for (const pub of plats) {
      const st = normalizePublicacaoStatus(pub.status);
      const realizada = st === 'publicada';
      const dataPub = realizada
        ? (diaIso(pub.realizadaManualEm) ?? diaIso(pub.realizadaApiEm) ?? diaIso(pub.publishDate) ?? diaIso(content.postedAt) ?? diaIso(content.publishDate))
        : (diaIso(pub.publishDate) ?? diaIso(content.publishDate));
      if (!dataPub || dataPub < periodo.inicio || dataPub > periodo.fim) continue;

      const conta = contaPorId.get(pub.platformId);
      const rede = redeDaConta(conta ?? null);
      const fmt: FormatoPublicacao = formatoDaPublicacao(
        { formatoVisual: content.formatoVisual ?? null, writingMode: content.writingMode as never },
        rede,
        pub,
      );
      if (fmt === 'stories') continue;

      const { classificacao } = classificarOrigemPublicacao({
        content,
        publicacao: pub,
        redeReferenciaId,
        contas: contasAtivas,
      });

      const acc = porPlat.get(pub.platformId);
      if (classificacao === 'teste') {
        entrouTesteNoPeriodo = true;
        if (acc) acc.testes += 1;
        continue;
      }

      if (pub.contaNaGrade === false || content.contaNaGrade === false) continue;

      entrouRegularNoPeriodo = true;
      if (realizada) algumaRealizada = true;

      if (acc) {
        acc.total += 1;
        if (realizada) acc.realizadas += 1;
        else acc.previstas += 1;

        if (classificacao === 'exclusivo') acc.exclusivas += 1;
        else if (classificacao === 'original-multidestino') acc.originaisMultiplataforma += 1;
        else if (classificacao === 'republicacao') acc.republicacoes += 1;

        const fAcc = acc.porFormato.get(fmt) ?? { total: 0, exclusivas: 0, republicacoes: 0 };
        fAcc.total += 1;
        if (classificacao === 'exclusivo') fAcc.exclusivas += 1;
        else if (classificacao === 'republicacao') fAcc.republicacoes += 1;
        acc.porFormato.set(fmt, fAcc);
      }
    }

    // Conteúdo sem plataformas ainda, mas com publishDate no período -> entra na contagem de produção original
    if (!entrouRegularNoPeriodo && !entrouTesteNoPeriodo && plats.length === 0 && content.contaNaGrade !== false) {
      const d = diaIso(content.postedAt ?? content.publishDate);
      if (d && d >= periodo.inicio && d <= periodo.fim) {
        entrouRegularNoPeriodo = true;
        if (content.postedAt) algumaRealizada = true;
      }
    }

    if (entrouRegularNoPeriodo && !conteudosOriginaisVistos.has(content.id)) {
      conteudosOriginaisVistos.add(content.id);
      if (algumaRealizada) conteudosRealizados.add(content.id);
      const fmtBase = formatoDaPublicacao(
        { formatoVisual: content.formatoVisual ?? null, writingMode: content.writingMode as never },
        null,
        null,
      );
      prodPorFormato.set(fmtBase, (prodPorFormato.get(fmtBase) ?? 0) + 1);
    } else if (entrouTesteNoPeriodo && !entrouRegularNoPeriodo) {
      conteudosTesteApenas.add(content.id);
    }
  }

  const diasNoPeriodo = Math.max(
    1,
    Math.round((new Date(`${periodo.fim}T12:00:00Z`).getTime() - new Date(`${periodo.inicio}T12:00:00Z`).getTime()) / 86_400_000) + 1,
  );
  const fatorSemanas = diasNoPeriodo / 7;

  const porPlataforma: ResumoPlataformaDistribuicao[] = contasAtivas.map(conta => {
    const acc = porPlat.get(conta.id)!;
    const rede = redeDaConta(conta);
    const linhasPlat = (input.metasConta ?? [])
      .filter(m => m.platformId === conta.id)
      .sort((a, b) => a.vigenteDesde.localeCompare(b.vigenteDesde));
    const metaLinha = linhaDaContaEm(linhasPlat, periodo.inicio);
    const metaTotal = metaLinha?.limiteSemanal != null ? Math.round(metaLinha.limiteSemanal * fatorSemanas) : null;

    const escalarOrigem = (o?: { minimo?: number | null; meta?: number | null; maximo?: number | null } | null) =>
      o
        ? {
          minimo: o.minimo != null ? Math.round(o.minimo * fatorSemanas) : null,
          meta: o.meta != null ? Math.round(o.meta * fatorSemanas) : null,
          maximo: o.maximo != null ? Math.round(o.maximo * fatorSemanas) : null,
        }
        : null;

    return {
      platformId: conta.id,
      nome: conta.nome ?? conta.id,
      total: acc.total,
      realizadas: acc.realizadas,
      previstas: acc.previstas,
      exclusivas: acc.exclusivas,
      originaisMultiplataforma: acc.originaisMultiplataforma,
      republicacoes: acc.republicacoes,
      testes: acc.testes,
      metaTotal,
      metaExclusivos: escalarOrigem(metaLinha?.metasOrigem?.exclusivo),
      metaRepublicacoes: escalarOrigem(metaLinha?.metasOrigem?.republicacao),
      porFormato: [...acc.porFormato.entries()].map(([formato, stats]) => ({
        formato,
        rotulo: rotuloDoFormato(formato, rede),
        ...stats,
      })),
    };
  });

  const temAlgumaMeta = porPlataforma.some(p => p.metaTotal != null);

  return {
    periodo,
    producoesOriginais: {
      total: conteudosOriginaisVistos.size,
      realizadas: conteudosRealizados.size,
      previstas: conteudosOriginaisVistos.size - conteudosRealizados.size,
      porFormato: [...prodPorFormato.entries()].map(([formato, total]) => ({
        formato,
        rotulo: rotuloDoFormato(formato, null),
        total,
      })),
      testesIndependentes: conteudosTesteApenas.size,
    },
    distribuicao: {
      totalPublicacoes: porPlataforma.reduce((s, p) => s + p.total, 0),
      totalRealizadas: porPlataforma.reduce((s, p) => s + p.realizadas, 0),
      totalPrevistas: porPlataforma.reduce((s, p) => s + p.previstas, 0),
      totalExclusivas: porPlataforma.reduce((s, p) => s + p.exclusivas, 0),
      totalRepublicacoes: porPlataforma.reduce((s, p) => s + p.republicacoes, 0),
      totalTestes: porPlataforma.reduce((s, p) => s + p.testes, 0),
      metaTotalPublicacoes: temAlgumaMeta ? porPlataforma.reduce((s, p) => s + (p.metaTotal ?? 0), 0) : null,
      porPlataforma,
    },
  };
}
