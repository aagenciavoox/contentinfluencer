import type { Tema } from '../../../lib/databaseTypes.ts';
import { UserFacingError } from '../../../lib/saveFeedback.ts';

/** Campos que só uma série tem. Um tema não carrega nenhum deles. */
const CAMPOS_DE_SERIE = ['name', 'template', 'funcaoPadrao', 'pilarIds', 'slotPadrao', 'plataformas'] as const;

export interface NovoTema {
  userId: string;
  now: string;
  novoId: () => string;
}

export function normalizarNomeTema(nome: string): string {
  return nome.trim().replace(/\s+/g, ' ');
}

export function chaveTema(nome: string): string {
  return normalizarNomeTema(nome).toLocaleLowerCase('pt-BR');
}

export function temaNaoESerie(tema: object): boolean {
  return CAMPOS_DE_SERIE.every(campo => !(campo in tema));
}

/**
 * Liga os nomes pedidos aos temas do catálogo.
 * Nome novo vira tema. Nome que já existe é reaproveitado.
 * A série do roteiro não entra nesta conta.
 */
export function sincronizarTemasDoRoteiro(
  catalogo: readonly Tema[],
  nomes: readonly string[],
  criar: NovoTema,
  idsAtuais: readonly string[] = [],
): { temaIds: string[]; catalogo: Tema[]; criados: Tema[] } {
  const proximo = [...catalogo];
  const criados: Tema[] = [];
  const temaIds: string[] = [];
  const vistos = new Set<string>();

  for (const bruto of nomes) {
    const nome = normalizarNomeTema(bruto);
    if (!nome) continue;

    const chave = chaveTema(nome);
    if (vistos.has(chave)) continue;
    vistos.add(chave);

    const existente = proximo.find(tema => chaveTema(tema.nome) === chave)
      ?? proximo.find(tema => tema.id === bruto);
    if (existente) {
      temaIds.push(existente.id);
      continue;
    }

    if (idsAtuais.includes(bruto)) {
      temaIds.push(bruto);
      continue;
    }

    const tema: Tema = {
      id: criar.novoId(),
      userId: criar.userId,
      nome,
      createdAt: criar.now,
    };
    if (!temaNaoESerie(tema)) {
      throw new UserFacingError('Tema não pode ser uma série.');
    }
    proximo.push(tema);
    criados.push(tema);
    temaIds.push(tema.id);
  }

  return { temaIds, catalogo: proximo, criados };
}

/**
 * Atualiza só os temas do roteiro. Série, pilar e função permanecem.
 */
export function vincularTemasNoRoteiro<T extends {
  seriesId: string | null;
  temaIds?: readonly string[] | null;
}>(
  roteiro: T,
  catalogo: readonly Tema[],
  nomes: readonly string[],
  criar: NovoTema,
): { roteiro: T & { temaIds: string[] }; catalogo: Tema[]; criados: Tema[] } {
  const sync = sincronizarTemasDoRoteiro(catalogo, nomes, criar, roteiro.temaIds ?? []);
  return {
    roteiro: {
      ...roteiro,
      seriesId: roteiro.seriesId,
      temaIds: sync.temaIds,
    },
    catalogo: sync.catalogo,
    criados: sync.criados,
  };
}

export type MotivoSemelhancaTema = 'exato' | 'plural' | 'aproximado';

export interface TemaSemelhante<T extends { id: string; nome: string } = { id: string; nome: string }> {
  tema: T;
  motivo: MotivoSemelhancaTema;
  distancia: number;
}

export interface EstatisticaTema<T extends { id: string; nome: string } = { id: string; nome: string }> {
  tema: T;
  temaId: string;
  nome: string;
  contagem: number;
  semUso: boolean;
  conteudoIds: string[];
}

function chaveSemAcento(nome: string): string {
  return normalizarNomeTema(nome)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

function ehParPluralSingularPalavra(a: string, b: string): boolean {
  if (a === b) return true;
  return `${a}s` === b || `${b}s` === a || `${a}es` === b || `${b}es` === a;
}

function ehPluralSingular(a: string, b: string): boolean {
  if (a === b) return false;
  const palavrasA = a.split(' ');
  const palavrasB = b.split(' ');
  if (palavrasA.length !== palavrasB.length) return false;
  return palavrasA.every((palavra, i) => ehParPluralSingularPalavra(palavra, palavrasB[i]!));
}

function distanciaLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let anterior = new Array<number>(n + 1);
  let atual = new Array<number>(n + 1);

  for (let j = 0; j <= n; j += 1) {
    anterior[j] = j;
  }

  for (let i = 1; i <= m; i += 1) {
    atual[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      atual[j] = Math.min(
        anterior[j]! + 1,
        atual[j - 1]! + 1,
        anterior[j - 1]! + custo,
      );
    }
    const troca = anterior;
    anterior = atual;
    atual = troca;
  }

  return anterior[n]!;
}

const PRIORIDADE_MOTIVO: Record<MotivoSemelhancaTema, number> = {
  exato: 0,
  plural: 1,
  aproximado: 2,
};

/**
 * Sugere temas já existentes no catálogo que se parecem com o nome digitado
 * (exato sem acento/caixa, plural/singular `s`/`es`, ou Levenshtein <= 2 para >= 5 caracteres).
 * Apenas sugere — nunca mescla automaticamente.
 */
export function temasSemelhantes<T extends { id: string; nome: string }>(
  nomeDigitado: string,
  catalogo: readonly T[],
): TemaSemelhante<T>[] {
  const chaveAlvo = chaveSemAcento(nomeDigitado);
  if (!chaveAlvo) return [];

  const encontrados: TemaSemelhante<T>[] = [];

  for (const tema of catalogo) {
    const chaveAtual = chaveSemAcento(tema.nome);
    if (!chaveAtual) continue;

    if (chaveAtual === chaveAlvo) {
      encontrados.push({ tema, motivo: 'exato', distancia: 0 });
      continue;
    }

    if (ehPluralSingular(chaveAlvo, chaveAtual)) {
      encontrados.push({
        tema,
        motivo: 'plural',
        distancia: Math.abs(chaveAlvo.length - chaveAtual.length),
      });
      continue;
    }

    if (Math.min(chaveAlvo.length, chaveAtual.length) >= 5) {
      const distancia = distanciaLevenshtein(chaveAlvo, chaveAtual);
      if (distancia > 0 && distancia <= 2) {
        encontrados.push({ tema, motivo: 'aproximado', distancia });
      }
    }
  }

  return encontrados.sort((a, b) => {
    const diffMotivo = PRIORIDADE_MOTIVO[a.motivo] - PRIORIDADE_MOTIVO[b.motivo];
    if (diffMotivo !== 0) return diffMotivo;
    if (a.distancia !== b.distancia) return a.distancia - b.distancia;
    return a.tema.nome.localeCompare(b.tema.nome, 'pt-BR');
  });
}

/**
 * Calcula quantos conteúdos ativos usam cada tema do catálogo, sinalizando temas sem uso.
 */
export function estatisticasDeTemas<T extends { id: string; nome: string }>(
  temas: readonly T[],
  contents: readonly { id: string; temaIds?: readonly string[] | null; deletedAt?: string | null }[],
  ordenarPor: 'uso' | 'nome' = 'uso',
): EstatisticaTema<T>[] {
  const conteudosPorTema = new Map<string, string[]>();

  for (const content of contents) {
    if (content.deletedAt != null) continue;
    if (!Array.isArray(content.temaIds)) continue;

    const vistosNoConteudo = new Set<string>();
    for (const temaId of content.temaIds) {
      if (!temaId || vistosNoConteudo.has(temaId)) continue;
      vistosNoConteudo.add(temaId);

      const lista = conteudosPorTema.get(temaId);
      if (lista) {
        lista.push(content.id);
      } else {
        conteudosPorTema.set(temaId, [content.id]);
      }
    }
  }

  const estatisticas: EstatisticaTema<T>[] = temas.map(tema => {
    const conteudoIds = conteudosPorTema.get(tema.id) ?? [];
    return {
      tema,
      temaId: tema.id,
      nome: tema.nome,
      contagem: conteudoIds.length,
      semUso: conteudoIds.length === 0,
      conteudoIds,
    };
  });

  return estatisticas.sort((a, b) => {
    if (ordenarPor === 'nome') {
      return a.nome.localeCompare(b.nome, 'pt-BR');
    }
    if (b.contagem !== a.contagem) {
      return b.contagem - a.contagem;
    }
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });
}
