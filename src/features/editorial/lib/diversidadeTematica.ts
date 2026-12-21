/**
 * Motor puro de diversidade, concentração e continuidade temática.
 * Compartilhado entre frontend e MCP.
 *
 * Regras:
 * - Pesos configuráveis por relevância: principal (1), secundario (0.5), mencao (0).
 * - Relações hierárquicas ('pertence_a', 'criado_por', 'adaptacao_de') propagam para o nó pai
 *   (ex.: O Império Final -> Mistborn -> Cosmere -> Brandon Sanderson).
 * - Relações horizontais ('relacionado_a') NÃO propagam concentração indiscriminadamente.
 * - Deduplicação estrita: um único conteúdo nunca é contabilizado mais de uma vez para o mesmo
 *   autor/universo/tema, mesmo havendo múltiplos caminhos de associação (usa o maior peso).
 * - Continuidade temática é opcional: ultrapassar intervalo desejado dá prioridade; ultrapassar
 *   intervalo máximo gera oportunidade de retomada (nunca pendência obrigatória).
 */

export type CategoriaTema =
  | 'autor'
  | 'livro'
  | 'saga'
  | 'universo'
  | 'personagem'
  | 'genero'
  | 'subgenero'
  | 'comportamento'
  | 'jogo'
  | 'filme'
  | 'serie_audiovisual'
  | 'anime'
  | 'evento'
  | 'outro';

export type RelevanciaAssunto = 'principal' | 'secundario' | 'mencao';
export type TipoRelacaoTema = 'pertence_a' | 'criado_por' | 'adaptacao_de' | 'relacionado_a';

export const PESOS_RELEVANCIA_PADRAO: Record<RelevanciaAssunto, number> = {
  principal: 1,
  secundario: 0.5,
  mencao: 0,
};

const RELACOES_PROPAGAVEIS = new Set<TipoRelacaoTema>(['pertence_a', 'criado_por', 'adaptacao_de']);

export interface TemaNoGrafo {
  id: string;
  nome: string;
  categoria?: CategoriaTema | null;
  bibliotecaItemId?: string | null;
  sinonimos?: readonly string[];
}

export interface RelacaoTema {
  id?: string;
  temaOrigemId: string;
  temaDestinoId: string;
  tipoRelacao: TipoRelacaoTema;
}

export interface ObraBibliotecaRef {
  id: string;
  titulo: string;
  autorDiretor?: string | null;
  nomeDaSerie?: string | null;
  serieColecao?: string | null;
}

export interface VinculoTemaConteudo {
  temaId: string;
  relevancia?: RelevanciaAssunto | null;
}

export interface VinculoObraConteudo {
  bibliotecaItemId: string;
  relevancia?: RelevanciaAssunto | null;
}

export interface ConteudoTematico {
  id: string;
  titulo?: string | null;
  data: string; // yyyy-MM-dd
  seriesId?: string | null;
  pilarId?: string | null;
  platformIds?: readonly string[];
  temas?: readonly VinculoTemaConteudo[];
  temaIds?: readonly string[];
  obras?: readonly VinculoObraConteudo[];
  livroIds?: readonly string[];
  bibliotecaItemId?: string | null;
}

export interface AssuntoResolvido {
  chave: string; // 'tema:<id>' | 'autor:<norm>' | 'saga:<norm>' | 'obra:<id>'
  nome: string;
  categoria: CategoriaTema | 'obra';
  peso: number;
  relevancia: RelevanciaAssunto;
  /** Caminho explicativo da associação (ex.: ["O Império Final", "Mistborn", "Cosmere", "Brandon Sanderson"]). */
  caminho: string[];
}

export interface ConfigConcentracaoTematica {
  janelaDias?: number;
  limitePesoJanela?: number;
  pesosRelevancia?: Partial<Record<RelevanciaAssunto, number>>;
}

export interface ExcecaoConcentracaoTematica {
  tipo: string;
  alvoId: string;
  platformId?: string | null;
  inicio: string;
  fim: string;
}

export interface AlertaConcentracaoTematica {
  chaveAssunto: string;
  nomeAssunto: string;
  categoria: CategoriaTema | 'obra';
  pesoAcumulado: number;
  limitePeso: number;
  janelaInicio: string;
  janelaFim: string;
  conteudos: Array<{
    contentId: string;
    titulo: string;
    data: string;
    seriesId: string | null;
    peso: number;
    relevancia: RelevanciaAssunto;
    caminho: string[];
  }>;
  seriesDistintas: number;
  mensagem: string;
}

function normKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function diffDays(aIso: string, bIso: string): number {
  const a = new Date(`${aIso.slice(0, 10)}T12:00:00Z`).getTime();
  const b = new Date(`${bIso.slice(0, 10)}T12:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

/**
 * Resolve todos os assuntos (diretos + ancestrais propagáveis + autor/saga da biblioteca)
 * de um único conteúdo, deduplicados por chave (mantendo o maior peso se houver múltiplos caminhos).
 */
export function resolverAssuntosDoConteudo(input: {
  conteudo: ConteudoTematico;
  temas: readonly TemaNoGrafo[];
  relacoes: readonly RelacaoTema[];
  obras?: readonly ObraBibliotecaRef[];
  pesos?: Partial<Record<RelevanciaAssunto, number>>;
}): AssuntoResolvido[] {
  const pesos: Record<RelevanciaAssunto, number> = {
    ...PESOS_RELEVANCIA_PADRAO,
    ...(input.pesos ?? {}),
  };

  const temaPorId = new Map(input.temas.map(t => [t.id, t]));
  const temaPorBibId = new Map<string, TemaNoGrafo>();
  const temaPorNomeNorm = new Map<string, TemaNoGrafo>();
  for (const t of input.temas) {
    if (t.bibliotecaItemId) temaPorBibId.set(t.bibliotecaItemId, t);
    temaPorNomeNorm.set(normKey(t.nome), t);
    for (const sin of t.sinonimos ?? []) {
      if (sin.trim()) temaPorNomeNorm.set(normKey(sin), t);
    }
  }
  const obraPorId = new Map((input.obras ?? []).map(o => [o.id, o]));

  const relacoesPorOrigem = new Map<string, RelacaoTema[]>();
  for (const rel of input.relacoes) {
    if (!RELACOES_PROPAGAVEIS.has(rel.tipoRelacao)) continue;
    const list = relacoesPorOrigem.get(rel.temaOrigemId) ?? [];
    list.push(rel);
    relacoesPorOrigem.set(rel.temaOrigemId, list);
  }

  const resolvidos = new Map<string, AssuntoResolvido>();
  const registrar = (entry: AssuntoResolvido) => {
    const atual = resolvidos.get(entry.chave);
    if (!atual || entry.peso > atual.peso) {
      resolvidos.set(entry.chave, entry);
    }
  };

  const propagarTema = (
    temaId: string,
    relevancia: RelevanciaAssunto,
    peso: number,
    caminhoAtual: string[],
    visitados: Set<string>,
  ) => {
    if (visitados.has(temaId)) return;
    const tema = temaPorId.get(temaId);
    if (!tema) return;
    visitados.add(temaId);

    const caminho = [...caminhoAtual, tema.nome];
    registrar({
      chave: `tema:${tema.id}`,
      nome: tema.nome,
      categoria: tema.categoria ?? 'outro',
      peso,
      relevancia,
      caminho,
    });

    for (const rel of relacoesPorOrigem.get(tema.id) ?? []) {
      propagarTema(rel.temaDestinoId, relevancia, peso, caminho, new Set(visitados));
    }
  };

  // 1. Temas vinculados diretamente ao conteúdo
  const vinculosTemas: VinculoTemaConteudo[] = input.conteudo.temas?.length
    ? [...input.conteudo.temas]
    : (input.conteudo.temaIds ?? []).map(temaId => ({ temaId, relevancia: 'principal' as const }));

  for (const v of vinculosTemas) {
    const rel = v.relevancia ?? 'principal';
    const peso = pesos[rel] ?? 1;
    propagarTema(v.temaId, rel, peso, [], new Set());
  }

  // 2. Obras da biblioteca vinculadas ao conteúdo
  const vinculosObras: VinculoObraConteudo[] = input.conteudo.obras?.length
    ? [...input.conteudo.obras]
    : [
        ...(input.conteudo.livroIds ?? []),
        ...(input.conteudo.bibliotecaItemId ? [input.conteudo.bibliotecaItemId] : []),
      ]
        .filter((id, i, arr) => Boolean(id) && arr.indexOf(id) === i)
        .map(bibliotecaItemId => ({ bibliotecaItemId, relevancia: 'principal' as const }));

  for (const v of vinculosObras) {
    const rel = v.relevancia ?? 'principal';
    const peso = pesos[rel] ?? 1;
    const obra = obraPorId.get(v.bibliotecaItemId);
    const tituloObra = obra?.titulo ?? v.bibliotecaItemId;

    registrar({
      chave: `obra:${v.bibliotecaItemId}`,
      nome: tituloObra,
      categoria: 'obra',
      peso,
      relevancia: rel,
      caminho: [tituloObra],
    });

    // Se existir um tema vinculado a esta obra na tabela `temas`, propaga pelo grafo!
    const temaDaObra = temaPorBibId.get(v.bibliotecaItemId);
    if (temaDaObra) {
      propagarTema(temaDaObra.id, rel, peso, [], new Set());
    }

    // Aproveita autor e saga diretamente da biblioteca (sem exigir migração em massa)
    if (obra?.autorDiretor?.trim()) {
      const autores = obra.autorDiretor.split(/[,;&/]/).map(s => s.trim()).filter(Boolean);
      for (const autor of autores) {
        const temaAutor = temaPorNomeNorm.get(normKey(autor));
        if (temaAutor) {
          propagarTema(temaAutor.id, rel, peso, [tituloObra], new Set());
        } else {
          registrar({
            chave: `autor:${normKey(autor)}`,
            nome: autor,
            categoria: 'autor',
            peso,
            relevancia: rel,
            caminho: [tituloObra, autor],
          });
        }
      }
    }

    const sagaNome = obra?.nomeDaSerie?.trim() || obra?.serieColecao?.trim();
    if (sagaNome) {
      const temaSaga = temaPorNomeNorm.get(normKey(sagaNome));
      if (temaSaga) {
        propagarTema(temaSaga.id, rel, peso, [tituloObra], new Set());
      } else {
        registrar({
          chave: `saga:${normKey(sagaNome)}`,
          nome: sagaNome,
          categoria: 'saga',
          peso,
          relevancia: rel,
          caminho: [tituloObra, sagaNome],
        });
      }
    }
  }

  return [...resolvidos.values()];
}

/**
 * Analisa concentração temática/autor/universo/obra em janelas móveis, considerando relevância,
 * múltiplas séries/pilares e exceções intencionais.
 */
export function analisarConcentracaoTematica(input: {
  conteudos: readonly ConteudoTematico[];
  temas: readonly TemaNoGrafo[];
  relacoes: readonly RelacaoTema[];
  obras?: readonly ObraBibliotecaRef[];
  config?: ConfigConcentracaoTematica;
  excecoes?: readonly ExcecaoConcentracaoTematica[];
}): AlertaConcentracaoTematica[] {
  const janelaDias = input.config?.janelaDias ?? 7;
  const limitePeso = input.config?.limitePesoJanela ?? 2;
  const excecoes = input.excecoes ?? [];

  type Ocorrencia = {
    contentId: string;
    titulo: string;
    data: string;
    seriesId: string | null;
    platformIds: readonly string[];
    assunto: AssuntoResolvido;
  };

  const porAssunto = new Map<string, Ocorrencia[]>();
  for (const conteudo of input.conteudos) {
    if (!conteudo.data) continue;
    const assuntos = resolverAssuntosDoConteudo({
      conteudo,
      temas: input.temas,
      relacoes: input.relacoes,
      obras: input.obras,
      pesos: input.config?.pesosRelevancia,
    });
    for (const assunto of assuntos) {
      if (assunto.peso <= 0) continue; // menções (peso 0) não geram concentração
      const lista = porAssunto.get(assunto.chave) ?? [];
      lista.push({
        contentId: conteudo.id,
        titulo: conteudo.titulo?.trim() || conteudo.id,
        data: conteudo.data.slice(0, 10),
        seriesId: conteudo.seriesId ?? null,
        platformIds: conteudo.platformIds ?? [],
        assunto,
      });
      porAssunto.set(assunto.chave, lista);
    }
  }

  const alertas: AlertaConcentracaoTematica[] = [];
  for (const [chave, ocorrencias] of porAssunto.entries()) {
    const ordenadas = [...ocorrencias].sort((a, b) => a.data.localeCompare(b.data));
    let melhorJanela: { peso: number; itens: Ocorrencia[]; inicio: string; fim: string } | null = null;

    for (let i = 0; i < ordenadas.length; i += 1) {
      const inicio = ordenadas[i].data;
      const grupo: Ocorrencia[] = [];
      let pesoTotal = 0;
      const vistosNoGrupo = new Set<string>();

      for (let j = i; j < ordenadas.length; j += 1) {
        const oc = ordenadas[j];
        if (diffDays(inicio, oc.data) >= janelaDias) break;
        if (vistosNoGrupo.has(oc.contentId)) continue;
        vistosNoGrupo.add(oc.contentId);
        grupo.push(oc);
        pesoTotal += oc.assunto.peso;
      }

      if (pesoTotal >= limitePeso && grupo.length >= 2) {
        const fim = grupo[grupo.length - 1].data;
        if (!melhorJanela || pesoTotal > melhorJanela.peso) {
          melhorJanela = { peso: pesoTotal, itens: grupo, inicio, fim };
        }
      }
    }

    if (!melhorJanela) continue;

    // Verifica exceção intencional cobrindo a janela
    const alvoPuro = chave.includes(':') ? chave.slice(chave.indexOf(':') + 1) : chave;
    const cobertoPorExcecao = excecoes.some(ex =>
      (ex.alvoId === alvoPuro || ex.alvoId === chave)
      && ex.inicio.slice(0, 10) <= melhorJanela!.inicio
      && ex.fim.slice(0, 10) >= melhorJanela!.fim,
    );
    if (cobertoPorExcecao) continue;

    const primeiro = melhorJanela.itens[0].assunto;
    const seriesSet = new Set(melhorJanela.itens.map(it => it.seriesId).filter(Boolean));
    const resumoCaminhos = melhorJanela.itens
      .map(it => `"${it.titulo}" (${it.data}${it.assunto.caminho.length > 1 ? ` via ${it.assunto.caminho.join(' → ')}` : ''})`)
      .join(', ');

    alertas.push({
      chaveAssunto: chave,
      nomeAssunto: primeiro.nome,
      categoria: primeiro.categoria,
      pesoAcumulado: Number(melhorJanela.peso.toFixed(2)),
      limitePeso,
      janelaInicio: melhorJanela.inicio,
      janelaFim: melhorJanela.fim,
      conteudos: melhorJanela.itens.map(it => ({
        contentId: it.contentId,
        titulo: it.titulo,
        data: it.data,
        seriesId: it.seriesId,
        peso: it.assunto.peso,
        relevancia: it.assunto.relevancia,
        caminho: it.assunto.caminho,
      })),
      seriesDistintas: seriesSet.size,
      mensagem: `Concentração de "${primeiro.nome}" (peso ${Number(melhorJanela.peso.toFixed(2))} em ${janelaDias} dias, ${melhorJanela.inicio} a ${melhorJanela.fim}): ${resumoCaminhos}.`,
    });
  }

  return alertas.sort((a, b) => b.pesoAcumulado - a.pesoAcumulado || a.nomeAssunto.localeCompare(b.nomeAssunto, 'pt-BR'));
}

// ---------------------------------------------------------------------------
// Continuidade temática opcional (oportunidades de retomada, nunca pendência)
// ---------------------------------------------------------------------------

export interface RegraContinuidadeTematica {
  id: string;
  escopoTipo: 'tema' | 'serie' | 'familia' | 'quadro';
  alvoId: string;
  alvoNome?: string;
  platformId?: string | null;
  formato?: string | null;
  intervaloMinDias?: number | null;
  intervaloDesejadoDias?: number | null;
  intervaloMaxDias?: number | null;
  ativo?: boolean;
}

export interface StatusContinuidadeTematica {
  regraId: string;
  escopoTipo: RegraContinuidadeTematica['escopoTipo'];
  alvoId: string;
  alvoNome: string;
  ultimaAparicao: string | null;
  diasDesdeUltima: number | null;
  situacao: 'recente' | 'no-ritmo' | 'priorizar' | 'oportunidade-retomada' | 'sem-historico';
  bonusPrioridade: number;
  mensagem: string;
}

export function avaliarContinuidadeTematica(input: {
  regras: readonly RegraContinuidadeTematica[];
  ultimaAparicaoPorAlvo: ReadonlyMap<string, string>; // chave `${escopoTipo}:${alvoId}` -> yyyy-MM-dd
  hoje: string;
}): StatusContinuidadeTematica[] {
  const resultado: StatusContinuidadeTematica[] = [];

  for (const regra of input.regras) {
    if (regra.ativo === false) continue;
    const chave = `${regra.escopoTipo}:${regra.alvoId}`;
    const ultima = input.ultimaAparicaoPorAlvo.get(chave) ?? null;
    const nome = regra.alvoNome ?? regra.alvoId;

    if (!ultima) {
      resultado.push({
        regraId: regra.id,
        escopoTipo: regra.escopoTipo,
        alvoId: regra.alvoId,
        alvoNome: nome,
        ultimaAparicao: null,
        diasDesdeUltima: null,
        situacao: 'sem-historico',
        bonusPrioridade: 10,
        mensagem: `${nome}: ainda sem aparição registrada (oportunidade disponível).`,
      });
      continue;
    }

    const dias = Math.max(0, diffDays(ultima, input.hoje));
    if (regra.intervaloMinDias != null && dias < regra.intervaloMinDias) {
      resultado.push({
        regraId: regra.id,
        escopoTipo: regra.escopoTipo,
        alvoId: regra.alvoId,
        alvoNome: nome,
        ultimaAparicao: ultima,
        diasDesdeUltima: dias,
        situacao: 'recente',
        bonusPrioridade: -10,
        mensagem: `${nome}: apareceu há ${dias} dia(s) (intervalo mínimo de ${regra.intervaloMinDias}d).`,
      });
    } else if (regra.intervaloMaxDias != null && dias >= regra.intervaloMaxDias) {
      resultado.push({
        regraId: regra.id,
        escopoTipo: regra.escopoTipo,
        alvoId: regra.alvoId,
        alvoNome: nome,
        ultimaAparicao: ultima,
        diasDesdeUltima: dias,
        situacao: 'oportunidade-retomada',
        bonusPrioridade: 25,
        mensagem: `${nome}: há ${dias} dias sem aparecer (referência máxima ${regra.intervaloMaxDias}d) — oportunidade de retomada.`,
      });
    } else if (regra.intervaloDesejadoDias != null && dias >= regra.intervaloDesejadoDias) {
      resultado.push({
        regraId: regra.id,
        escopoTipo: regra.escopoTipo,
        alvoId: regra.alvoId,
        alvoNome: nome,
        ultimaAparicao: ultima,
        diasDesdeUltima: dias,
        situacao: 'priorizar',
        bonusPrioridade: 15,
        mensagem: `${nome}: há ${dias} dias sem aparecer (desejado ${regra.intervaloDesejadoDias}d) — ganha prioridade nas sugestões.`,
      });
    } else {
      resultado.push({
        regraId: regra.id,
        escopoTipo: regra.escopoTipo,
        alvoId: regra.alvoId,
        alvoNome: nome,
        ultimaAparicao: ultima,
        diasDesdeUltima: dias,
        situacao: 'no-ritmo',
        bonusPrioridade: 0,
        mensagem: `${nome}: última aparição há ${dias} dia(s), dentro do ritmo desejado.`,
      });
    }
  }

  return resultado;
}
