/**
 * Motor puro de simulação segura em lote, detecção de defasagem (staleness)
 * e planejamento de reversão não destrutiva.
 * Usa tipos estruturais para ser importável tanto pelo App quanto pelo MCP.
 */

/** Campos de corpo/HTML que nunca entram em snapshots de metadados em lote. */
export const CAMPOS_BLOQUEADOS_NO_LOTE = new Set<string>([
  'script',
  'writingNotes',
  'carouselSlides',
  'youtubeBlocos',
  'scriptNotes',
]);

export interface RegistroVersionadoLike {
  id: string;
  updatedAt?: string | null;
}

export interface ConteudoLoteLike extends RegistroVersionadoLike {
  title: string;
  deletedAt?: string | null;
  classificacaoCongeladaEm?: string | null;
}

export interface SerieLoteLike {
  id: string;
  name?: string;
  deletedAt?: string | null;
}

export interface AlteracaoLoteItem {
  id: string;
  titulo: string;
  antes: Record<string, unknown>;
  depois: Record<string, unknown>;
}

export type TipoConflitoLote =
  | 'nao_encontrado'
  | 'excluido'
  | 'campo_bloqueado'
  | 'serie_inexistente'
  | 'classificacao_congelada';

export interface ConflitoLote {
  id: string;
  titulo?: string;
  tipo: TipoConflitoLote;
  campo?: string;
  mensagem: string;
}

export interface EntradaSimulacaoLote<
  TContent extends ConteudoLoteLike = ConteudoLoteLike,
  TSerie extends SerieLoteLike = SerieLoteLike,
> {
  contents: readonly TContent[];
  ids: readonly string[];
  patch: Record<string, unknown>;
  series?: readonly TSerie[];
}

export interface ResultadoSimulacaoLote {
  afetadosCount: number;
  alteracoes: AlteracaoLoteItem[];
  conflitos: ConflitoLote[];
  assinatura: string;
}

export interface SnapshotAlteracaoLote {
  id: string;
  titulo?: string;
  antes: Record<string, unknown>;
  depois?: Record<string, unknown>;
}

export interface LogOperacaoLoteLike {
  id?: string;
  operacao?: string;
  executadoEm?: string;
  snapshotAntes: readonly SnapshotAlteracaoLote[];
}

export interface ItemReversaoPlanejada {
  id: string;
  titulo?: string;
  patch: Record<string, unknown>;
  camposRevertidos: string[];
}

export interface CampoIgnoradoReversao {
  id: string;
  titulo?: string;
  campo: string;
  valorAntes: unknown;
  valorEsperadoAposOperacao: unknown;
  valorAtual: unknown;
}

export type TipoConflitoReversao =
  | 'nao_encontrado'
  | 'excluido'
  | 'sem_estado_depois'
  | 'campo_bloqueado';

export interface ConflitoReversao {
  id: string;
  titulo?: string;
  tipo: TipoConflitoReversao;
  campo?: string;
  mensagem: string;
}

export interface EntradaReversaoSegura<TContent extends ConteudoLoteLike = ConteudoLoteLike> {
  logEntry: LogOperacaoLoteLike;
  registrosAtuais: readonly TContent[];
}

export interface PlanoReversaoSegura {
  revertidos: ItemReversaoPlanejada[];
  ignoradosPorEdicaoPosterior: CampoIgnoradoReversao[];
  conflitos: ConflitoReversao[];
  assinaturaAtual: string;
}

const CAMPOS_CLASSIFICACAO_CONGELADA = new Set(['funcao', 'pilarId', 'seriesId']);

function fnv1a32(texto: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < texto.length; i += 1) {
    hash ^= texto.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function clonarValor<T>(valor: T): T {
  if (Array.isArray(valor)) {
    return valor.map(item => clonarValor(item)) as unknown as T;
  }
  if (valor !== null && typeof valor === 'object') {
    const copia: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      copia[k] = clonarValor(v);
    }
    return copia as T;
  }
  return valor;
}

function valoresIguais(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a == null || b == null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, idx) => valoresIguais(item, b[idx]));
  }
  if (typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const keysA = Object.keys(a as Record<string, unknown>);
    const keysB = Object.keys(b as Record<string, unknown>);
    if (keysA.length !== keysB.length) return false;
    return keysA.every(k =>
      Object.prototype.hasOwnProperty.call(b, k)
      && valoresIguais((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
    );
  }
  return false;
}

/**
 * Gera uma assinatura leve e determinística baseada em `id + updatedAt` dos registros.
 * Independente da ordem de entrada; muda se qualquer registro for alterado, incluído ou removido.
 */
export function assinaturaRegistros(registros: readonly RegistroVersionadoLike[]): string {
  const ordenados = [...registros].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const canonico = ordenados.map(r => `${r.id}:${r.updatedAt ?? ''}`).join('|');
  return `v1:${ordenados.length}:${fnv1a32(canonico)}`;
}

/**
 * Verifica se os registros mudaram desde a simulação (bloqueando aplicação defasada).
 */
export function simulacaoEstaDesatualizada(
  assinaturaSimulada: string,
  registrosAtuais: readonly RegistroVersionadoLike[],
): boolean {
  return assinaturaRegistros(registrosAtuais) !== assinaturaSimulada;
}

/**
 * Simula uma atualização em lote sem mutar nenhum registro.
 * Armazena apenas as chaves de metadados efetivamente alteradas (nunca o HTML completo do roteiro).
 */
export function simularAtualizacaoEmLote<
  TContent extends ConteudoLoteLike,
  TSerie extends SerieLoteLike = SerieLoteLike,
>({
  contents,
  ids,
  patch,
  series,
}: EntradaSimulacaoLote<TContent, TSerie>): ResultadoSimulacaoLote {
  const porId = new Map<string, TContent>();
  for (const content of contents) {
    porId.set(content.id, content);
  }

  const seriesAtivas = series
    ? new Set(series.filter(s => s.deletedAt == null).map(s => s.id))
    : null;

  const conflitos: ConflitoLote[] = [];
  const camposPermitidos: Array<[string, unknown]> = [];

  for (const [campo, valor] of Object.entries(patch)) {
    if (valor === undefined) continue;
    if (CAMPOS_BLOQUEADOS_NO_LOTE.has(campo)) {
      conflitos.push({
        id: '*',
        tipo: 'campo_bloqueado',
        campo,
        mensagem: `O campo "${campo}" não pode ser alterado em lote.`,
      });
      continue;
    }
    camposPermitidos.push([campo, valor]);
  }

  const alteracoes: AlteracaoLoteItem[] = [];
  const registrosAlvoAtivos: TContent[] = [];
  const idsUnicos = new Set<string>();

  for (const id of ids) {
    if (idsUnicos.has(id)) continue;
    idsUnicos.add(id);

    const content = porId.get(id);
    if (!content) {
      conflitos.push({
        id,
        tipo: 'nao_encontrado',
        mensagem: `Conteúdo "${id}" não encontrado.`,
      });
      continue;
    }

    if (content.deletedAt != null) {
      conflitos.push({
        id: content.id,
        titulo: content.title,
        tipo: 'excluido',
        mensagem: `Conteúdo "${content.title}" está excluído e foi ignorado.`,
      });
      continue;
    }

    registrosAlvoAtivos.push(content);

    const antes: Record<string, unknown> = {};
    const depois: Record<string, unknown> = {};

    for (const [campo, novoValor] of camposPermitidos) {
      if (campo === 'seriesId' && typeof novoValor === 'string' && novoValor !== '' && seriesAtivas && !seriesAtivas.has(novoValor)) {
        conflitos.push({
          id: content.id,
          titulo: content.title,
          tipo: 'serie_inexistente',
          campo: 'seriesId',
          mensagem: `Série "${novoValor}" não existe ou está excluída.`,
        });
        continue;
      }

      if (content.classificacaoCongeladaEm && CAMPOS_CLASSIFICACAO_CONGELADA.has(campo)) {
        const valorAtual = (content as unknown as Record<string, unknown>)[campo];
        if (!valoresIguais(valorAtual, novoValor)) {
          conflitos.push({
            id: content.id,
            titulo: content.title,
            tipo: 'classificacao_congelada',
            campo,
            mensagem: `Conteúdo "${content.title}" já tem classificação congelada; campo "${campo}" não foi alterado.`,
          });
        }
        continue;
      }

      const valorAtual = (content as unknown as Record<string, unknown>)[campo];
      if (!valoresIguais(valorAtual, novoValor)) {
        antes[campo] = clonarValor(valorAtual ?? null);
        depois[campo] = clonarValor(novoValor);
      }
    }

    if (Object.keys(depois).length > 0) {
      alteracoes.push({
        id: content.id,
        titulo: content.title,
        antes,
        depois,
      });
    }
  }

  return {
    afetadosCount: alteracoes.length,
    alteracoes,
    conflitos,
    assinatura: assinaturaRegistros(registrosAlvoAtivos),
  };
}

/**
 * Planeja uma reversão segura comparando `snapshotAntes` (e `depois`) contra os registros atuais.
 * Só reverte campos que NÃO foram editados posteriormente — nunca sobrescreve edições mais novas.
 */
export function planejarReversaoSegura<TContent extends ConteudoLoteLike>({
  logEntry,
  registrosAtuais,
}: EntradaReversaoSegura<TContent>): PlanoReversaoSegura {
  const atualPorId = new Map<string, TContent>();
  for (const registro of registrosAtuais) {
    atualPorId.set(registro.id, registro);
  }

  const revertidos: ItemReversaoPlanejada[] = [];
  const ignoradosPorEdicaoPosterior: CampoIgnoradoReversao[] = [];
  const conflitos: ConflitoReversao[] = [];
  const registrosVerificados: TContent[] = [];

  for (const item of logEntry.snapshotAntes) {
    const atual = atualPorId.get(item.id);
    if (!atual) {
      conflitos.push({
        id: item.id,
        titulo: item.titulo,
        tipo: 'nao_encontrado',
        mensagem: `Registro "${item.id}" não encontrado para reversão.`,
      });
      continue;
    }

    if (atual.deletedAt != null) {
      conflitos.push({
        id: atual.id,
        titulo: atual.title ?? item.titulo,
        tipo: 'excluido',
        mensagem: `Registro "${atual.title ?? item.id}" está excluído e não pode ser revertido.`,
      });
      continue;
    }

    registrosVerificados.push(atual);

    if (!item.depois) {
      conflitos.push({
        id: atual.id,
        titulo: atual.title ?? item.titulo,
        tipo: 'sem_estado_depois',
        mensagem: `Registro "${atual.title ?? item.id}" não possui estado posterior registrado para validar edições posteriores.`,
      });
      continue;
    }

    const patch: Record<string, unknown> = {};
    const camposRevertidos: string[] = [];

    for (const [campo, valorAntes] of Object.entries(item.antes)) {
      if (CAMPOS_BLOQUEADOS_NO_LOTE.has(campo)) {
        conflitos.push({
          id: atual.id,
          titulo: atual.title ?? item.titulo,
          tipo: 'campo_bloqueado',
          campo,
          mensagem: `Campo "${campo}" não é elegível para reversão em lote.`,
        });
        continue;
      }

      const valorAtual = (atual as unknown as Record<string, unknown>)[campo] ?? null;
      const valorEsperadoAposOperacao = item.depois[campo] ?? null;

      if (valoresIguais(valorAtual, valorEsperadoAposOperacao)) {
        patch[campo] = clonarValor(valorAntes);
        camposRevertidos.push(campo);
      } else if (!valoresIguais(valorAtual, valorAntes ?? null)) {
        ignoradosPorEdicaoPosterior.push({
          id: atual.id,
          titulo: atual.title ?? item.titulo,
          campo,
          valorAntes: clonarValor(valorAntes),
          valorEsperadoAposOperacao: clonarValor(valorEsperadoAposOperacao),
          valorAtual: clonarValor(valorAtual),
        });
      }
    }

    if (camposRevertidos.length > 0) {
      revertidos.push({
        id: atual.id,
        titulo: atual.title ?? item.titulo,
        patch,
        camposRevertidos,
      });
    }
  }

  return {
    revertidos,
    ignoradosPorEdicaoPosterior,
    conflitos,
    assinaturaAtual: assinaturaRegistros(registrosVerificados),
  };
}
