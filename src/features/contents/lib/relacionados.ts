/**
 * Conteúdos derivados, versões (`nova-versao`) e dependências explícitas de publicação.
 * Módulo puro com tipos estruturais para uso compartilhado entre App e MCP.
 */

export type TipoDerivacao = 'derivado' | 'recorte' | 'adaptacao' | 'continuacao' | 'nova-versao';

export interface TipoDerivacaoMeta {
  readonly label: string;
  readonly descricao: string;
  readonly eVersao: boolean;
}

export const TIPOS_DERIVACAO: Readonly<Record<TipoDerivacao, TipoDerivacaoMeta>> = {
  derivado: {
    label: 'Derivado',
    descricao: 'Conteúdo independente que nasceu a partir deste.',
    eVersao: false,
  },
  recorte: {
    label: 'Recorte',
    descricao: 'Trecho ou corte independente extraído do conteúdo original.',
    eVersao: false,
  },
  adaptacao: {
    label: 'Adaptação',
    descricao: 'Mesma ideia adaptada para outro formato ou rede.',
    eVersao: false,
  },
  continuacao: {
    label: 'Continuação',
    descricao: 'Parte seguinte ou desdobramento do conteúdo original.',
    eVersao: false,
  },
  'nova-versao': {
    label: 'Nova versão',
    descricao: 'Revisão que substitui a versão anterior na fila.',
    eVersao: true,
  },
} as const;

export interface ConteudoRelacionavel {
  id: string;
  title: string;
  status?: string | null;
  origemConteudoId?: string | null;
  tipoDerivacao?: TipoDerivacao | string | null;
  dependeDaOrigem?: boolean | null;
  postedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  deletedAt?: string | null;
}

export interface ArvoreDeRelacionados<T extends ConteudoRelacionavel = ConteudoRelacionavel> {
  origem: T | null;
  derivados: T[];
  versoes: T[];
  versaoAtual: T | null;
  versaoVigente: T | null;
  ehVersaoVigente: boolean;
}

export interface DependenciaPublicacaoResultado {
  pendente: boolean;
  origemTitulo?: string;
}

export function ehNovaVersao(content: Pick<ConteudoRelacionavel, 'tipoDerivacao'>): boolean {
  return content.tipoDerivacao === 'nova-versao';
}

function timestampOrdenacao(content: ConteudoRelacionavel): number {
  const bruto = content.createdAt ?? content.updatedAt;
  if (!bruto) return 0;
  const parsed = Date.parse(bruto);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function estaPublicado(content: Pick<ConteudoRelacionavel, 'status' | 'postedAt'>): boolean {
  if (content.postedAt) return true;
  const status = (content.status ?? '').trim();
  return status === 'Publicado' || status === 'Postado';
}

/**
 * Monta a árvore de relacionados de um conteúdo (ignorando excluídos):
 * - `origem`: conteúdo pai direto, se existir e estiver ativo.
 * - `derivados`: derivados editoriais independentes (`derivado`, `recorte`, `adaptacao`, `continuacao`).
 * - `versoes`: cadeia de `nova-versao` ligada à mesma linhagem.
 * - `versaoAtual` / `versaoVigente`: a versão mais recente da linhagem (evitando que versões antigas inflem o estoque livre).
 */
export function arvoreDeRelacionados<T extends ConteudoRelacionavel>(
  contentId: string,
  contents: readonly T[],
): ArvoreDeRelacionados<T> {
  const ativos = contents.filter(c => c.deletedAt == null);
  const porId = new Map<string, T>();
  const filhosPorOrigem = new Map<string, T[]>();

  for (const item of ativos) {
    porId.set(item.id, item);
    if (item.origemConteudoId && item.origemConteudoId !== item.id) {
      const lista = filhosPorOrigem.get(item.origemConteudoId);
      if (lista) {
        lista.push(item);
      } else {
        filhosPorOrigem.set(item.origemConteudoId, [item]);
      }
    }
  }

  const atual = porId.get(contentId) ?? null;
  if (!atual) {
    return {
      origem: null,
      derivados: [],
      versoes: [],
      versaoAtual: null,
      versaoVigente: null,
      ehVersaoVigente: false,
    };
  }

  const origem = atual.origemConteudoId && atual.origemConteudoId !== atual.id
    ? (porId.get(atual.origemConteudoId) ?? null)
    : null;

  const filhosDiretos = filhosPorOrigem.get(atual.id) ?? [];
  const derivados = filhosDiretos.filter(filho => !ehNovaVersao(filho));

  // Sobe até a raiz da linhagem de versões (com proteção contra ciclos)
  let raizVersao: T = atual;
  const visitadosSubida = new Set<string>([atual.id]);
  while (ehNovaVersao(raizVersao) && raizVersao.origemConteudoId) {
    const pai = porId.get(raizVersao.origemConteudoId);
    if (!pai || visitadosSubida.has(pai.id)) break;
    visitadosSubida.add(pai.id);
    raizVersao = pai;
  }

  // Coleta todas as novas versões descendentes da raiz (BFS com proteção contra ciclos)
  const versoes: T[] = [];
  const fila: T[] = [raizVersao];
  const visitadosDescida = new Set<string>([raizVersao.id]);
  const temFilhoVersao = new Set<string>();

  while (fila.length > 0) {
    const corrente = fila.shift()!;
    const filhos = filhosPorOrigem.get(corrente.id) ?? [];
    for (const filho of filhos) {
      if (!ehNovaVersao(filho) || visitadosDescida.has(filho.id)) continue;
      visitadosDescida.add(filho.id);
      temFilhoVersao.add(corrente.id);
      versoes.push(filho);
      fila.push(filho);
    }
  }

  let versaoVigente: T = atual;
  if (versoes.length > 0) {
    // Folhas da cadeia de versões (versões que não foram substituídas por outra)
    const folhas = versoes.filter(v => !temFilhoVersao.has(v.id));
    const candidatas = folhas.length > 0 ? folhas : versoes;

    versaoVigente = candidatas.reduce((melhor, candidata) => {
      const tMelhor = timestampOrdenacao(melhor);
      const tCandidata = timestampOrdenacao(candidata);
      if (tCandidata > tMelhor) return candidata;
      if (tCandidata === tMelhor) return candidata; // última na ordem de entrada em empate
      return melhor;
    }, candidatas[0]!);
  }

  return {
    origem,
    derivados,
    versoes,
    versaoAtual: versaoVigente,
    versaoVigente,
    ehVersaoVigente: versaoVigente.id === atual.id,
  };
}

/**
 * Retorna verdadeiro se o conteúdo foi substituído por uma `nova-versao` ativa,
 * permitindo excluí-lo do cálculo de estoque livre.
 */
export function ehVersaoSubstituida(
  contentId: string,
  contents: readonly ConteudoRelacionavel[],
): boolean {
  const arvore = arvoreDeRelacionados(contentId, contents);
  return arvore.versaoVigente != null && arvore.versaoVigente.id !== contentId;
}

/**
 * Verifica se há dependência explícita de publicação pendente.
 * Só bloqueia quando `dependeDaOrigem === true` E a origem ativa ainda não foi publicada.
 * Ter apenas `origemConteudoId` NÃO força ordem de publicação.
 */
export function dependenciaDePublicacaoPendente(
  content: Pick<ConteudoRelacionavel, 'id' | 'origemConteudoId' | 'dependeDaOrigem'>,
  contents: readonly ConteudoRelacionavel[],
): DependenciaPublicacaoResultado {
  if (content.dependeDaOrigem !== true) {
    return { pendente: false };
  }
  if (!content.origemConteudoId || content.origemConteudoId === content.id) {
    return { pendente: false };
  }

  const origem = contents.find(c => c.id === content.origemConteudoId && c.deletedAt == null);
  if (!origem) {
    return { pendente: false };
  }

  if (estaPublicado(origem)) {
    return { pendente: false };
  }

  return {
    pendente: true,
    origemTitulo: origem.title,
  };
}
