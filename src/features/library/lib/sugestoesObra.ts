/**
 * Sugestões editoriais derivadas de obras da biblioteca e rastreamento de reuso de anotações.
 * Módulo puro com tipos estruturais para uso compartilhado entre App e MCP.
 */

export interface GeneroObraLike {
  id?: string;
  nome: string;
}

export interface ObraSugestaoLike {
  id?: string;
  titulo: string;
  generos?: readonly (string | GeneroObraLike)[] | null;
  tagsPersonalizadas?: readonly string[] | null;
  ficha?: {
    tagsPersonalizadas?: readonly string[] | null;
  } | null;
}

export interface ObraEditorialLike extends ObraSugestaoLike {
  id: string;
  status?: string | null;
  tipo?: string | null;
  potencialConteudo?: number | null;
  generoIds?: readonly string[] | null;
  deletedAt?: string | null;
}

export interface TemaCatalogoLike {
  id: string;
  nome: string;
}

export interface ConteudoVinculadoObraLike {
  id: string;
  title: string;
  status: string;
  bibliotecaItemId?: string | null;
  livroIds?: readonly string[] | null;
  deletedAt?: string | null;
  archivedAt?: string | null;
  postedAt?: string | null;
  publishDate?: string | null;
  updatedAt?: string | null;
  createdAt?: string | null;
}

export interface SugestaoTemaObra {
  label: string;
  temaIdExistente?: string;
  origemObraTitulo: string;
}

export interface OpcoesRelacionadosObra {
  referencia?: Date | string;
  janelaDias?: number;
  limiteRepeticao?: number;
}

export interface AvisoRepeticaoObra {
  ativo: boolean;
  quantidadeRecente: number;
  janelaDias: number;
  mensagem: string | null;
}

export interface ResultadoRelacionadosObra<T extends ConteudoVinculadoObraLike = ConteudoVinculadoObraLike> {
  obraId: string;
  total: number;
  conteudos: T[];
  porEtapa: Record<string, T[]>;
  recentesCount: number;
  avisoRepeticao: AvisoRepeticaoObra;
}

export interface FiltroPotencialEditorial {
  tag?: string | null;
  genero?: string | null;
  generoId?: string | null;
  status?: string | null;
  potencialConteudo?: number | null;
  potencialMinimo?: number | null;
  potencialMaximo?: number | null;
  apenasSemConteudo?: boolean;
}

export interface ObraComPotencialEditorial<T extends ObraEditorialLike = ObraEditorialLike> {
  obra: T;
  potencialConteudo: number;
  conteudosVinculadosCount: number;
  semConteudo: boolean;
}

export interface VinculoAnotacaoConteudoLike {
  anotacaoId: string;
  conteudoId: string;
  createdAt?: string | null;
}

export interface ConteudoResumoUsoLike {
  id: string;
  title: string;
  status: string;
  deletedAt?: string | null;
}

export interface UsoAnotacaoItem<T extends ConteudoResumoUsoLike = ConteudoResumoUsoLike> {
  conteudoId: string;
  titulo: string;
  status: string;
  vinculadoEm: string | null;
  conteudo: T;
}

export interface ResultadoUsosAnotacao<T extends ConteudoResumoUsoLike = ConteudoResumoUsoLike> {
  anotacaoId: string;
  disponivelParaReuso: true;
  totalUsos: number;
  jaUsada: boolean;
  conteudos: UsoAnotacaoItem<T>[];
}

const MS_POR_DIA = 24 * 60 * 60 * 1000;

function limparTexto(valor: string): string {
  return valor.trim().replace(/\s+/g, ' ');
}

function normalizarChave(valor: string): string {
  return limparTexto(valor)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

function normalizarEtapa(status: string): string {
  const limpo = limparTexto(status);
  if (limpo === 'Gravado') return 'Edição';
  if (limpo === 'Postado') return 'Publicado';
  if (limpo === 'Revisado') return 'Roteiro';
  return limpo || 'Sem etapa';
}

function extrairTagsDaObra(obra: ObraSugestaoLike): string[] {
  const brutas: string[] = [];
  if (Array.isArray(obra.tagsPersonalizadas)) {
    brutas.push(...obra.tagsPersonalizadas);
  }
  if (Array.isArray(obra.ficha?.tagsPersonalizadas)) {
    brutas.push(...obra.ficha.tagsPersonalizadas);
  }
  return brutas;
}

function extrairGenerosNomesDaObra(obra: ObraSugestaoLike): string[] {
  if (!Array.isArray(obra.generos)) return [];
  const nomes: string[] = [];
  for (const genero of obra.generos) {
    if (typeof genero === 'string') {
      nomes.push(genero);
    } else if (genero && typeof genero.nome === 'string') {
      nomes.push(genero.nome);
    }
  }
  return nomes;
}

function extrairGeneroIdsDaObra(obra: ObraEditorialLike): string[] {
  const ids: string[] = [];
  if (Array.isArray(obra.generoIds)) {
    ids.push(...obra.generoIds);
  }
  if (Array.isArray(obra.generos)) {
    for (const genero of obra.generos) {
      if (typeof genero !== 'string' && genero?.id) {
        ids.push(genero.id);
      }
    }
  }
  return ids;
}

function conteudoVinculadoAObra(content: ConteudoVinculadoObraLike, obraId: string): boolean {
  if (content.deletedAt != null) return false;
  if (content.bibliotecaItemId === obraId) return true;
  return Array.isArray(content.livroIds) && content.livroIds.includes(obraId);
}

function mapearContagemConteudosPorObra(contents: readonly ConteudoVinculadoObraLike[]): Map<string, number> {
  const contagem = new Map<string, number>();
  for (const content of contents) {
    if (content.deletedAt != null) continue;
    const obrasDoConteudo = new Set<string>();
    if (content.bibliotecaItemId) {
      obrasDoConteudo.add(content.bibliotecaItemId);
    }
    if (Array.isArray(content.livroIds)) {
      for (const id of content.livroIds) {
        if (id) obrasDoConteudo.add(id);
      }
    }
    for (const obraId of obrasDoConteudo) {
      contagem.set(obraId, (contagem.get(obraId) ?? 0) + 1);
    }
  }
  return contagem;
}

/**
 * Coleta gêneros e tags personalizadas das obras vinculadas e sugere temas selecionáveis.
 * Nunca copia automaticamente para o conteúdo nem modifica o catálogo.
 */
export function sugerirTemasDasObras(
  obras: readonly ObraSugestaoLike[],
  temasExistentes: readonly TemaCatalogoLike[],
  temasJaNoConteudo: readonly string[] = [],
): SugestaoTemaObra[] {
  const temaPorChave = new Map<string, TemaCatalogoLike>();
  const temaPorId = new Map<string, TemaCatalogoLike>();

  for (const tema of temasExistentes) {
    const chave = normalizarChave(tema.nome);
    if (chave && !temaPorChave.has(chave)) {
      temaPorChave.set(chave, tema);
    }
    temaPorId.set(tema.id, tema);
  }

  const idsJaSelecionados = new Set<string>();
  const chavesJaSelecionadas = new Set<string>();

  for (const item of temasJaNoConteudo) {
    if (!item) continue;
    idsJaSelecionados.add(item);
    const chave = normalizarChave(item);
    if (chave) chavesJaSelecionadas.add(chave);
    const temaEncontrado = temaPorId.get(item);
    if (temaEncontrado) {
      const chaveTemaExistente = normalizarChave(temaEncontrado.nome);
      if (chaveTemaExistente) chavesJaSelecionadas.add(chaveTemaExistente);
    }
  }

  const sugestoes: SugestaoTemaObra[] = [];
  const chavesSugeridas = new Set<string>();

  for (const obra of obras) {
    const candidatos = [
      ...extrairGenerosNomesDaObra(obra),
      ...extrairTagsDaObra(obra),
    ];

    for (const bruto of candidatos) {
      const labelLimpo = limparTexto(bruto);
      if (!labelLimpo) continue;

      const chave = normalizarChave(labelLimpo);
      if (!chave || chavesSugeridas.has(chave) || chavesJaSelecionadas.has(chave)) {
        continue;
      }

      const existente = temaPorChave.get(chave);
      if (existente && idsJaSelecionados.has(existente.id)) {
        continue;
      }

      chavesSugeridas.add(chave);
      sugestoes.push({
        label: existente ? existente.nome : labelLimpo,
        ...(existente ? { temaIdExistente: existente.id } : {}),
        origemObraTitulo: obra.titulo,
      });
    }
  }

  return sugestoes;
}

function ehConteudoRecente(
  content: ConteudoVinculadoObraLike,
  referenciaMs: number,
  janelaDias: number,
): boolean {
  if (content.archivedAt != null) return false;
  const dataRef = content.postedAt ?? content.publishDate ?? content.updatedAt ?? content.createdAt;
  if (!dataRef) return true;

  const parsed = Date.parse(dataRef);
  if (Number.isNaN(parsed)) return true;

  const diffDias = (referenciaMs - parsed) / MS_POR_DIA;
  return diffDias <= janelaDias;
}

/**
 * Lista todos os conteúdos não excluídos ligados à obra via `bibliotecaItemId` ou `livroIds`,
 * agrupados por etapa, com aviso de repetição quando N >= 2 conteúdos recentes usam a mesma obra.
 */
export function conteudosRelacionadosAObra<T extends ConteudoVinculadoObraLike>(
  obraId: string,
  contents: readonly T[],
  opcoes: OpcoesRelacionadosObra = {},
): ResultadoRelacionadosObra<T> {
  const janelaDias = opcoes.janelaDias ?? 30;
  const limiteRepeticao = opcoes.limiteRepeticao ?? 2;
  const referenciaMs = opcoes.referencia instanceof Date
    ? opcoes.referencia.getTime()
    : typeof opcoes.referencia === 'string'
      ? Date.parse(opcoes.referencia)
      : Date.now();
  const refValida = Number.isNaN(referenciaMs) ? Date.now() : referenciaMs;

  const conteudos = contents.filter(content => conteudoVinculadoAObra(content, obraId));
  const porEtapa: Record<string, T[]> = {};

  for (const content of conteudos) {
    const etapa = normalizarEtapa(content.status);
    if (!porEtapa[etapa]) {
      porEtapa[etapa] = [];
    }
    porEtapa[etapa].push(content);
  }

  const recentesCount = conteudos.filter(content => ehConteudoRecente(content, refValida, janelaDias)).length;
  const ativo = recentesCount >= limiteRepeticao;

  return {
    obraId,
    total: conteudos.length,
    conteudos,
    porEtapa,
    recentesCount,
    avisoRepeticao: {
      ativo,
      quantidadeRecente: recentesCount,
      janelaDias,
      mensagem: ativo
        ? `Esta obra já aparece em ${recentesCount} conteúdos recentes (últimos ${janelaDias} dias).`
        : null,
    },
  };
}

/**
 * Retorna obras não excluídas que ainda não possuem nenhum conteúdo ativo vinculado.
 */
export function obrasSemConteudo<T extends ObraEditorialLike>(
  obras: readonly T[],
  contents: readonly ConteudoVinculadoObraLike[],
): T[] {
  const contagem = mapearContagemConteudosPorObra(contents);
  return obras.filter(obra => obra.deletedAt == null && (contagem.get(obra.id) ?? 0) === 0);
}

/**
 * Ordena e filtra obras por potencial editorial (tag, gênero, status e potencialConteudo).
 * Obras com maior potencial e ainda sem conteúdo sobem primeiro.
 */
export function obrasPorPotencialEditorial<T extends ObraEditorialLike>(
  obras: readonly T[],
  contents: readonly ConteudoVinculadoObraLike[],
  filtro: FiltroPotencialEditorial = {},
): ObraComPotencialEditorial<T>[] {
  const contagem = mapearContagemConteudosPorObra(contents);
  const tagAlvo = filtro.tag ? normalizarChave(filtro.tag) : null;
  const generoAlvo = filtro.genero ? normalizarChave(filtro.genero) : null;
  const generoIdAlvo = filtro.generoId ? filtro.generoId.trim() : null;
  const statusAlvo = filtro.status ? normalizarChave(filtro.status) : null;

  const resultados: ObraComPotencialEditorial<T>[] = [];

  for (const obra of obras) {
    if (obra.deletedAt != null) continue;

    const vinculados = contagem.get(obra.id) ?? 0;
    const semConteudo = vinculados === 0;
    if (filtro.apenasSemConteudo && !semConteudo) continue;

    if (statusAlvo) {
      const statusObra = obra.status ? normalizarChave(obra.status) : '';
      if (statusObra !== statusAlvo) continue;
    }

    if (tagAlvo) {
      const tags = extrairTagsDaObra(obra).map(normalizarChave);
      if (!tags.includes(tagAlvo)) continue;
    }

    if (generoIdAlvo) {
      const ids = extrairGeneroIdsDaObra(obra);
      if (!ids.includes(generoIdAlvo)) continue;
    }

    if (generoAlvo) {
      const generosNomes = extrairGenerosNomesDaObra(obra).map(normalizarChave);
      const generoIdsNorm = extrairGeneroIdsDaObra(obra).map(normalizarChave);
      if (!generosNomes.includes(generoAlvo) && !generoIdsNorm.includes(generoAlvo)) {
        continue;
      }
    }

    if (filtro.potencialConteudo != null) {
      if (obra.potencialConteudo !== filtro.potencialConteudo) continue;
    }

    if (filtro.potencialMinimo != null) {
      if (obra.potencialConteudo == null || obra.potencialConteudo < filtro.potencialMinimo) continue;
    }

    if (filtro.potencialMaximo != null) {
      if (obra.potencialConteudo == null || obra.potencialConteudo > filtro.potencialMaximo) continue;
    }

    resultados.push({
      obra,
      potencialConteudo: obra.potencialConteudo ?? 0,
      conteudosVinculadosCount: vinculados,
      semConteudo,
    });
  }

  return resultados.sort((a, b) => {
    if (b.potencialConteudo !== a.potencialConteudo) {
      return b.potencialConteudo - a.potencialConteudo;
    }
    if (a.semConteudo !== b.semConteudo) {
      return a.semConteudo ? -1 : 1;
    }
    if (a.conteudosVinculadosCount !== b.conteudosVinculadosCount) {
      return a.conteudosVinculadosCount - b.conteudosVinculadosCount;
    }
    return a.obra.titulo.localeCompare(b.obra.titulo, 'pt-BR');
  });
}

/**
 * Rastreia em quais conteúdos ativos uma anotação já foi usada (relação M:N).
 * A anotação sempre permanece disponível para reuso (`disponivelParaReuso: true`).
 */
export function usosDaAnotacao<T extends ConteudoResumoUsoLike>(
  anotacaoId: string,
  vinculos: readonly VinculoAnotacaoConteudoLike[],
  contents: readonly T[],
): ResultadoUsosAnotacao<T> {
  const conteudosAtivosPorId = new Map<string, T>();
  for (const content of contents) {
    if (content.deletedAt != null) continue;
    conteudosAtivosPorId.set(content.id, content);
  }

  const vistos = new Set<string>();
  const usos: UsoAnotacaoItem<T>[] = [];

  for (const vinculo of vinculos) {
    if (vinculo.anotacaoId !== anotacaoId) continue;
    if (vistos.has(vinculo.conteudoId)) continue;

    const content = conteudosAtivosPorId.get(vinculo.conteudoId);
    if (!content) continue;

    vistos.add(vinculo.conteudoId);
    usos.push({
      conteudoId: content.id,
      titulo: content.title,
      status: normalizarEtapa(content.status),
      vinculadoEm: vinculo.createdAt ?? null,
      conteudo: content,
    });
  }

  return {
    anotacaoId,
    disponivelParaReuso: true,
    totalUsos: usos.length,
    jaUsada: usos.length > 0,
    conteudos: usos,
  };
}
