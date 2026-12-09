import type { AgendaItem, BibliotecaItem, Projeto, ProjetoLivro } from '../../../lib/databaseTypes.ts';
import { isPeriodoLeitura, tituloLeitura } from './agendaEventos.ts';

export type PeriodoLeituraDatas = {
  inicio: string | null;
  fim: string | null;
  progressoInicial?: number | null;
};

function normalizarDia(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const limpo = valor.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(limpo) ? limpo : null;
}

/** Normaliza início e fim do período/meta garantindo sempre formato YYYY-MM-DD (ou null). */
export function normalizarPeriodoDatas(
  inicio: string | null | undefined,
  fim: string | null | undefined,
): { inicio: string | null; fim: string | null } {
  const i = normalizarDia(inicio);
  const f = normalizarDia(fim);
  if (!i && !f) return { inicio: null, fim: null };
  const inicioEfetivo = i ?? f;
  const fimEfetivo = f ?? i;
  if (inicioEfetivo && fimEfetivo && fimEfetivo < inicioEfetivo) {
    return { inicio: inicioEfetivo, fim: inicioEfetivo };
  }
  return { inicio: inicioEfetivo, fim: fimEfetivo };
}

/** Mantém `dataInicio`/`dataFim` e `dataInicioMeta`/`dataFimMeta` idênticos em `ProjetoLivro`. */
export function aplicarPeriodoNoProjetoLivro(
  livro: ProjetoLivro,
  datas: PeriodoLeituraDatas,
): ProjetoLivro {
  const { inicio, fim } = normalizarPeriodoDatas(datas.inicio, datas.fim);
  return {
    ...livro,
    dataInicio: inicio,
    dataFim: fim,
    dataInicioMeta: inicio,
    dataFimMeta: fim,
    ...(datas.progressoInicial !== undefined ? { progressoInicial: datas.progressoInicial } : {}),
  };
}

/** Mantém `metaDataInicio` e `metaDataFim` da Biblioteca alinhados ao período/meta unificado. */
export function aplicarPeriodoNoLivroBiblioteca(
  livro: BibliotecaItem,
  datas: PeriodoLeituraDatas,
  nowIso: string,
): BibliotecaItem {
  const { inicio, fim } = normalizarPeriodoDatas(datas.inicio, datas.fim);
  return {
    ...livro,
    metaDataInicio: inicio,
    metaDataFim: fim,
    ...(datas.progressoInicial !== undefined ? { metaProgressoInicial: datas.progressoInicial } : {}),
    updatedAt: nowIso,
  };
}

/** Projetos ativos que contêm este livro vinculado. */
export function projetosLivrosVinculados(
  projetos: readonly Projeto[],
  bibliotecaItemId: string,
): ProjetoLivro[] {
  const vinculados: ProjetoLivro[] = [];
  for (const projeto of projetos) {
    if (projeto.status === 'arquivado' || projeto.status === 'concluido') continue;
    for (const pl of projeto.livros ?? []) {
      if (pl.bibliotecaItemId === bibliotecaItemId) {
        vinculados.push(pl);
      }
    }
  }
  return vinculados;
}

/** Localiza o evento de "Período de leitura" na agenda correspondente a um livro (de projeto ou solto). */
export function encontrarEventoPeriodoLeitura(
  agendaItems: readonly AgendaItem[],
  alvo: { projetoLivroId?: string | null; bibliotecaItemId?: string | null },
): AgendaItem | null {
  if (alvo.projetoLivroId) {
    const porProjetoLivro = agendaItems.find(
      ev => isPeriodoLeitura(ev.tipo) && ev.projetoLivroId === alvo.projetoLivroId,
    );
    if (porProjetoLivro) return porProjetoLivro;
  }
  if (alvo.bibliotecaItemId) {
    const porLivro = agendaItems.find(
      ev => isPeriodoLeitura(ev.tipo) && ev.bibliotecaItemId === alvo.bibliotecaItemId,
    );
    if (porLivro) return porLivro;
  }
  return null;
}

/** Monta o payload do evento "Período de leitura" preservando id/notas/título quando já existe. */
export function montarEventoPeriodoLeitura(params: {
  existente: AgendaItem | null;
  novoId: string;
  userId: string;
  nomeLivro: string;
  inicio: string;
  fim: string;
  projetoId?: string | null;
  projetoLivroId?: string | null;
  bibliotecaItemId?: string | null;
  nowIso: string;
}): AgendaItem {
  const { existente } = params;
  return {
    id: existente?.id ?? params.novoId,
    userId: existente?.userId || params.userId,
    title: existente?.title || tituloLeitura(params.nomeLivro),
    date: params.inicio,
    dateEnd: params.fim,
    time: existente?.time ?? null,
    tipo: 'Período de leitura',
    projetoId: params.projetoId !== undefined ? params.projetoId : (existente?.projetoId ?? null),
    projetoLivroId: params.projetoLivroId !== undefined ? params.projetoLivroId : (existente?.projetoLivroId ?? null),
    bibliotecaItemId: params.bibliotecaItemId !== undefined ? params.bibliotecaItemId : (existente?.bibliotecaItemId ?? null),
    notes: existente?.notes ?? null,
    planoLeitura: existente?.planoLeitura,
    createdAt: existente?.createdAt ?? params.nowIso,
  };
}
