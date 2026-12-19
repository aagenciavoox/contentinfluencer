import type { EstadoEditorial, Serie, StatusSerie } from '../../../lib/databaseTypes.ts';
import { ESTADOS_EDITORIAIS } from '../../../lib/databaseTypes.ts';

export type { EstadoEditorial };
export { ESTADOS_EDITORIAIS };

/** Como a série participa da grade (separado da situação operacional). */
export const MODOS_PARTICIPACAO = ['recorrente', 'alternada', 'sob-demanda'] as const;
export type ModoParticipacao = (typeof MODOS_PARTICIPACAO)[number];

/** Situação operacional da série (separada do modo de participação). */
export const SITUACOES_SERIE = ['ativa', 'pausada', 'arquivada'] as const;
export type SituacaoSerie = (typeof SITUACOES_SERIE)[number];

export const ROTULO_MODO_PARTICIPACAO: Record<ModoParticipacao, string> = {
  recorrente: 'Recorrente',
  alternada: 'Alternada',
  'sob-demanda': 'Sob demanda',
};

export const DESCRICAO_MODO_PARTICIPACAO: Record<ModoParticipacao, string> = {
  recorrente: 'Participa regularmente da grade com ritmo próprio ou coletivo.',
  alternada: 'Alterna com outras séries da mesma família para cumprir uma frequência coletiva.',
  'sob-demanda': 'Entra quando houver uma boa oportunidade. Não gera cobrança.',
};

export const ROTULO_SITUACAO_SERIE: Record<SituacaoSerie, string> = {
  ativa: 'Ativa',
  pausada: 'Pausada',
  arquivada: 'Arquivada',
};

export const DESCRICAO_SITUACAO_SERIE: Record<SituacaoSerie, string> = {
  ativa: 'Em operação normal nas sugestões e no acompanhamento.',
  pausada: 'Fora das sugestões e da cobrança, mas continua aceitando novas ideias e preserva histórico.',
  arquivada: 'Encerrada. Mantém o histórico sem aceitar novas ideias nem gerar cobrança.',
};

/**
 * Estado editorial: a série existe (com episódios, ideias e histórico) em qualquer estado.
 * Só o modo de participação e a situação decidem se ela entra na grade, nas sugestões e na cobrança.
 */
export type SerieComEstado = {
  modoParticipacao?: ModoParticipacao | null;
  situacao?: SituacaoSerie | null;
  estadoEditorial?: EstadoEditorial | null;
  status?: StatusSerie | null;
  ativa?: boolean | null;
  estadoInicio?: string | null;
  estadoFim?: string | null;
  retomarEm?: string | null;
};

const MODOS_SET = new Set<string>(MODOS_PARTICIPACAO);
const SITUACOES_SET = new Set<string>(SITUACOES_SERIE);

function ehModoParticipacao(valor: unknown): valor is ModoParticipacao {
  return typeof valor === 'string' && MODOS_SET.has(valor);
}

function ehSituacaoSerie(valor: unknown): valor is SituacaoSerie {
  return typeof valor === 'string' && SITUACOES_SET.has(valor);
}

export const ROTULO_ESTADO: Record<EstadoEditorial, string> = {
  fixa: 'Fixa',
  recorrente: 'Recorrente',
  alternada: 'Alternada',
  'em-temporada': 'Em temporada',
  'sob-demanda': 'Sob demanda',
  experimental: 'Experimental',
  pausada: 'Pausada',
  encerrada: 'Encerrada',
};

export const DESCRICAO_ESTADO: Record<EstadoEditorial, string> = {
  fixa: 'Participa regularmente da grade, com meta própria.',
  recorrente: 'Participa regularmente da grade, com meta própria.',
  alternada: 'Divide uma meta com as outras séries alternadas da família.',
  'em-temporada': 'Tem meta só durante o período escolhido.',
  'sob-demanda': 'Entra quando houver uma boa oportunidade. Não gera pendência.',
  experimental: 'Está sendo testada. Mostra o andamento sem cobrar.',
  pausada: 'Preserva histórico e ideias. Não é sugerida nem cobrada.',
  encerrada: 'Mantém o acervo sem gerar pendências.',
};

/**
 * Modo de participação da série (compatível com valores legados de `estadoEditorial`):
 * - 'fixa' | 'em-temporada' -> 'recorrente'
 * - 'alternada' -> 'alternada'
 * - 'experimental' | 'sob-demanda' -> 'sob-demanda'
 * - 'pausada' | 'encerrada' -> preserva `modoParticipacao` ou 'recorrente'
 */
export function modoDaSerie(serie: SerieComEstado | null | undefined): ModoParticipacao {
  if (!serie) return 'recorrente';
  if (ehModoParticipacao(serie.modoParticipacao)) return serie.modoParticipacao;
  switch (serie.estadoEditorial) {
    case 'alternada':
      return 'alternada';
    case 'sob-demanda':
    case 'experimental':
      return 'sob-demanda';
    case 'fixa':
    case 'em-temporada':
    case 'pausada':
    case 'encerrada':
      return 'recorrente';
    default:
      if (serie.status === 'rascunho') return 'sob-demanda';
      return 'recorrente';
  }
}

/**
 * Situação operacional gravada da série (compatível com valores legados):
 * - 'pausada' -> 'pausada'
 * - 'encerrada' | status 'arquivada' | ativa === false -> 'arquivada'
 * - demais -> 'ativa'
 */
export function situacaoDaSerie(serie: SerieComEstado | null | undefined): SituacaoSerie {
  if (!serie) return 'ativa';
  if (ehSituacaoSerie(serie.situacao)) return serie.situacao;
  if (serie.estadoEditorial === 'pausada') return 'pausada';
  if (serie.estadoEditorial === 'encerrada') return 'arquivada';
  if (serie.estadoEditorial) return 'ativa';
  if (serie.status === 'arquivada' || serie.ativa === false) return 'arquivada';
  return 'ativa';
}

/**
 * Situação efetiva na data local (`hoje`).
 * Se a série estiver pausada e `retomarEm <= hoje`, ela é considerada automaticamente retomada ('ativa').
 */
export function situacaoEfetiva(
  serie: SerieComEstado | null | undefined,
  hoje: string = hojeLocal(),
): SituacaoSerie {
  const situacao = situacaoDaSerie(serie);
  if (situacao === 'pausada' && serie?.retomarEm && serie.retomarEm.slice(0, 10) <= hoje) {
    return 'ativa';
  }
  return situacao;
}

/** Séries ativas e pausadas continuam aceitando novas ideias; apenas arquivadas não aceitam. */
export function aceitaNovasIdeias(serie: SerieComEstado | null | undefined): boolean {
  if (!serie) return false;
  return situacaoDaSerie(serie) !== 'arquivada';
}

/**
 * A série entra na cobrança editorial (gera pendência) no intervalo/data?
 * Requer situação efetiva 'ativa' e modo diferente de 'sob-demanda'.
 * Séries legadas 'em-temporada' também respeitam a sobreposição com estadoInicio/estadoFim.
 */
export function entraNaCobranca(
  serie: SerieComEstado | null | undefined,
  intervalo?: { inicio: string; fim: string },
  hoje?: string,
): boolean {
  if (!serie) return false;
  const dia = hoje ?? hojeLocal();
  if (situacaoEfetiva(serie, dia) !== 'ativa') return false;
  if (modoDaSerie(serie) === 'sob-demanda') return false;
  const periodo = periodoDoEstado(serie);
  if (!periodo) return true;
  const alvo = intervalo ?? { inicio: dia, fim: dia };
  if (periodo.inicio && periodo.inicio > alvo.fim) return false;
  if (periodo.fim && periodo.fim < alvo.inicio) return false;
  return true;
}

/** A série aparece nas sugestões editoriais na data? Apenas quando a situação efetiva é 'ativa'. */
export function entraNasSugestoes(
  serie: SerieComEstado | null | undefined,
  hoje: string = hojeLocal(),
): boolean {
  if (!serie) return false;
  return situacaoEfetiva(serie, hoje) === 'ativa';
}

export type ConteudoParaConflitoPausa = {
  id: string;
  title?: string | null;
  serieId?: string | null;
  seriesId?: string | null;
  scheduledDate?: string | null;
  dataPublicacao?: string | null;
  status?: string | null;
  publications?: readonly {
    platformId?: string | null;
    scheduledDate?: string | null;
    publishedAt?: string | null;
    status?: string | null;
  }[] | null;
};

export type CompromissoParaConflitoPausa = {
  id: string;
  title?: string | null;
  titulo?: string | null;
  serieId?: string | null;
  seriesId?: string | null;
  date?: string | null;
  data?: string | null;
  status?: string | null;
};

export type ConflitoDePausa = {
  tipo: 'conteudo' | 'compromisso';
  id: string;
  titulo: string;
  data: string;
  mensagem: string;
};

const STATUS_IGNORADO_PAUSA = new Set(['cancelado', 'descartado', 'arquivado']);

function dataNoIntervaloPausa(data: string | null | undefined, inicio: string, fim: string | null | undefined): string | null {
  if (!data) return null;
  const dia = data.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return null;
  if (dia < inicio.slice(0, 10)) return null;
  if (fim && dia > fim.slice(0, 10)) return null;
  return dia;
}

/**
 * Identifica publicações agendadas/confirmadas e compromissos de agenda dentro do período de pausa
 * de uma série, apenas para avisar — nunca cancela nem altera os itens.
 */
export function conflitosDePausa(
  serieId: string,
  inicio: string,
  fim: string | null | undefined,
  contents: readonly ConteudoParaConflitoPausa[] = [],
  agendaItems: readonly CompromissoParaConflitoPausa[] = [],
): ConflitoDePausa[] {
  const conflitos: ConflitoDePausa[] = [];
  const inicioDia = inicio.slice(0, 10);
  const fimDia = fim ? fim.slice(0, 10) : null;

  for (const content of contents) {
    const idDaSerie = content.serieId ?? content.seriesId ?? null;
    if (idDaSerie !== serieId) continue;
    if (content.status && STATUS_IGNORADO_PAUSA.has(content.status.toLowerCase())) continue;

    const datas = new Set<string>();
    if (Array.isArray(content.publications) && content.publications.length > 0) {
      for (const pub of content.publications) {
        if (pub.status && STATUS_IGNORADO_PAUSA.has(pub.status.toLowerCase())) continue;
        const dia = dataNoIntervaloPausa(pub.scheduledDate ?? pub.publishedAt, inicioDia, fimDia);
        if (dia) datas.add(dia);
      }
    }
    if (datas.size === 0) {
      const dia = dataNoIntervaloPausa(content.scheduledDate ?? content.dataPublicacao, inicioDia, fimDia);
      if (dia) datas.add(dia);
    }

    const titulo = content.title?.trim() || 'Conteúdo agendado';
    for (const data of [...datas].sort()) {
      conflitos.push({
        tipo: 'conteudo',
        id: content.id,
        titulo,
        data,
        mensagem: `"${titulo}" está agendado para ${curta(data)} durante a pausa e não será cancelado automaticamente.`,
      });
    }
  }

  for (const item of agendaItems) {
    const idDaSerie = item.serieId ?? item.seriesId ?? null;
    if (idDaSerie !== serieId) continue;
    if (item.status && STATUS_IGNORADO_PAUSA.has(item.status.toLowerCase())) continue;
    const dia = dataNoIntervaloPausa(item.date ?? item.data, inicioDia, fimDia);
    if (!dia) continue;
    const titulo = item.title?.trim() || item.titulo?.trim() || 'Compromisso';
    conflitos.push({
      tipo: 'compromisso',
      id: item.id,
      titulo,
      data: dia,
      mensagem: `Compromisso "${titulo}" em ${curta(dia)} cai durante a pausa e permanece mantido na agenda.`,
    });
  }

  return conflitos.sort((a, b) => a.data.localeCompare(b.data) || a.titulo.localeCompare(b.titulo, 'pt-BR'));
}

/** Estado da série. Banco sem a coluna: deduz pelos campos novos ou pelo status antigo. */
export function estadoDaSerie(serie: SerieComEstado | null | undefined): EstadoEditorial {
  if (!serie) return 'fixa';
  if (serie.estadoEditorial) return serie.estadoEditorial;
  if (serie.situacao === 'pausada') return 'pausada';
  if (serie.situacao === 'arquivada') return 'encerrada';
  if (serie.modoParticipacao === 'alternada') return 'alternada';
  if (serie.modoParticipacao === 'sob-demanda') return 'sob-demanda';
  if (serie.status === 'rascunho') return 'experimental';
  if (serie.status === 'arquivada' || serie.ativa === false) return 'encerrada';
  return 'fixa';
}

/** Pausada e encerrada saem da operação (sugestões, seletores, grade). As outras seguem no dia a dia. */
export function estadoOperacional(estado: EstadoEditorial): boolean {
  return estado !== 'pausada' && estado !== 'encerrada';
}

export function serieOperacional(serie: SerieComEstado | null | undefined): boolean {
  return estadoOperacional(estadoDaSerie(serie));
}

/** Fixa, alternada e em temporada participam da grade (têm meta). */
export function estadoNaGrade(estado: EstadoEditorial): boolean {
  return estado === 'fixa' || estado === 'alternada' || estado === 'em-temporada';
}

export function serieNaGrade(serie: SerieComEstado | null | undefined): boolean {
  return estadoNaGrade(estadoDaSerie(serie));
}

/** Período em que a série em temporada tem meta. Null fora desse estado; limites abertos valem como sem limite. */
export function periodoDoEstado(serie: SerieComEstado): { inicio: string | null; fim: string | null } | null {
  if (estadoDaSerie(serie) !== 'em-temporada') return null;
  return { inicio: serie.estadoInicio?.slice(0, 10) || null, fim: serie.estadoFim?.slice(0, 10) || null };
}

/**
 * A série gera pendência no intervalo? Fixa e alternada sempre; em temporada só quando o período toca o intervalo.
 * Sem intervalo, responde se a série cobra hoje (`hoje`, padrão: data local).
 */
export function geraPendencia(
  serie: SerieComEstado | null | undefined,
  intervalo?: { inicio: string; fim: string },
  hoje?: string,
): boolean {
  if (!serie) return false;
  const estado = estadoDaSerie(serie);
  if (!estadoNaGrade(estado)) return false;
  const periodo = periodoDoEstado(serie);
  if (!periodo) return true;
  const alvo = intervalo ?? (() => {
    const dia = hoje ?? hojeLocal();
    return { inicio: dia, fim: dia };
  })();
  if (periodo.inicio && periodo.inicio > alvo.fim) return false;
  if (periodo.fim && periodo.fim < alvo.inicio) return false;
  return true;
}

/** Recorta uma janela de acompanhamento pelo período da série em temporada. */
export function recortarPeloEstado<J extends { inicio?: string | null; termino?: string | null }>(
  serie: SerieComEstado,
  janela: J | null | undefined,
): (J & { inicio: string | null; termino: string | null }) | null {
  const periodo = periodoDoEstado(serie);
  if (!periodo) return janela ? { ...janela, inicio: janela.inicio ?? null, termino: janela.termino ?? null } : null;
  const base = (janela ?? {}) as J;
  const inicioJanela = base.inicio ?? null;
  const terminoJanela = base.termino ?? null;
  const inicio = [inicioJanela, periodo.inicio].filter((dia): dia is string => Boolean(dia)).sort().at(-1) ?? null;
  const termino = [terminoJanela, periodo.fim].filter((dia): dia is string => Boolean(dia)).sort()[0] ?? null;
  return { ...base, inicio, termino };
}

/** Pausada com "retomar em" que já chegou: só lembra; não reativa sozinha. */
export function retomadaChegou(serie: SerieComEstado, hoje: string = hojeLocal()): boolean {
  return estadoDaSerie(serie) === 'pausada' && Boolean(serie.retomarEm) && serie.retomarEm!.slice(0, 10) <= hoje;
}

type SerieDoRodizio = SerieComEstado & Pick<Serie, 'id' | 'name'> & { parentId?: string | null };

/**
 * Chave do rodízio: apenas séries alternadas vinculadas a uma família (`parentId`) formam rodízio.
 * Séries alternadas sem família retornam `null` (sem bucket global `rodizio:raiz`).
 */
export function chaveDoRodizio(serie: { parentId?: string | null }): string | null {
  const parentId = serie.parentId?.trim();
  return parentId ? `rodizio:${parentId}` : null;
}

/**
 * Séries alternadas que dividem a meta com esta (incluindo ela), em ordem de nome.
 * Se a série é alternada mas não pertence a nenhuma família (`parentId` ausente), retorna `[]`.
 */
export function membrosDoRodizio<S extends SerieDoRodizio>(serie: S, series: readonly S[]): S[] {
  if (modoDaSerie(serie) !== 'alternada') return [serie];
  const chave = chaveDoRodizio(serie);
  if (!chave) return [];
  return series
    .filter(item => modoDaSerie(item) === 'alternada' && chaveDoRodizio(item) === chave)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || a.id.localeCompare(b.id));
}

/** Campos que gravar junto do estado: `status` e `ativa` seguem o estado (compatibilidade). */
export function comEstado<T extends { ativa: boolean; status?: StatusSerie | null; estadoEditorial?: EstadoEditorial | null }>(
  serie: T,
  estado: EstadoEditorial,
): T {
  const status: StatusSerie = estadoOperacional(estado) ? 'ativa' : 'arquivada';
  return { ...serie, estadoEditorial: estado, status, ativa: status === 'ativa' };
}

/** Texto curto do estado para selos e listas ("Em temporada até 28/02", "Pausada até 10/03"). */
export function textoDoEstado(serie: SerieComEstado): string {
  const estado = estadoDaSerie(serie);
  const rotulo = ROTULO_ESTADO[estado];
  if (estado === 'em-temporada') {
    const { inicio, fim } = periodoDoEstado(serie) ?? { inicio: null, fim: null };
    if (inicio && fim) return `${rotulo} · ${curta(inicio)}–${curta(fim)}`;
    if (fim) return `${rotulo} · até ${curta(fim)}`;
    if (inicio) return `${rotulo} · desde ${curta(inicio)}`;
  }
  if (estado === 'pausada' && serie.retomarEm) return `${rotulo} · retomar em ${curta(serie.retomarEm)}`;
  return rotulo;
}

function curta(dia: string): string {
  const [, mes, data] = dia.slice(0, 10).split('-');
  return `${data}/${mes}`;
}

function hojeLocal(): string {
  const agora = new Date();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${agora.getFullYear()}-${mes}-${dia}`;
}
