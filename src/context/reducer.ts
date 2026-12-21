import { initialState, type AppState } from '../app/providers/appState';
import { lerAnotacaoDaAcao, type PayloadDeAnotacao } from './anotacaoDaAcao.ts';
import { comCoresDaSerie, nextFreeSerieColor, serieColorKey } from '../features/settings/lib/serieColors';
import { conteudoApagado, liberarConteudoApagado, liberarConteudosApagados, marcarConteudoApagado, marcarConteudosApagados } from '../lib/conteudosApagados.ts';
import { exclusivaDoClube, moverConteudosDePasta, reordenarVinculos } from '../features/clubes/lib/clubeLista.ts';
import { upsertContent } from '../features/contents/lib/contentBody';
import { mergeGenerosNoEstado } from '../features/library/lib/libraryGenres';
import { removerLivroId } from '../lib/livroIds.ts';
import { isAppTheme, type AppTheme } from '../lib/themeStorage';
import {
  archiveCreation,
  contentFromLegacyIdea,
  demoteContentToIdea,
  findContentForLegacyIdea,
  promoteContentToScript,
  restoreCreation,
  transitionCreationStatus,
  updateContentFromLegacyIdea,
} from '../features/contents/lib/creationContent';
import {blocosAoVoltarDaGravacao} from '../features/recording/lib/recordingWorkflow';
import type {
  AppData,
  Content, Idea, Pilar, Serie, Tema, Temporada, Clube, ClubeConteudo, ClubePasta, ClubeSerie, Cenario, Look,
  BibliotecaItem, BookProgress, Anotacao, Projeto, ProjetoEtapa, ProjetoLivro,
  RecordingBlock, RecordingBlockContent, Template,
  AgendaItem, GoldenRule, ContentMetric, ContaMetrica, PeriodoAnalise, Platform, DnaVoz, PlanejamentoPostIt,
} from '../lib/database';

// ============================================================================
// ACTION TYPES
// ============================================================================

export type AppAction =
  // ─── Sincronização ──────────────────────────────────────────────────────────
  | { type: 'SET_DATA';    payload: Partial<AppData> }
  | { type: 'RESET_SESSION' }
  | { type: 'SET_LOADED';  payload?: boolean }
  | { type: 'SET_THEME';   payload: AppTheme }
  | { type: 'SET_PREFERENCE'; payload: { key: string; value: unknown } }
  | { type: 'UPDATE_PREFERENCE'; payload: { key: string; value: unknown } }
  | { type: 'DELETE_PREFERENCE'; payload: string }
  | { type: 'SET_EDITORIAL'; payload: AppData['editorial'] }
  | { type: 'SET_EDITORIAL_VISAO'; payload: NonNullable<AppData['editorialVisao']> }

  // ─── DNA de Voz ─────────────────────────────────────────────────────────────
  | { type: 'UPDATE_DNA_VOZ'; payload: Pick<DnaVoz, 'promessaCentral' | 'publico' | 'tom' | 'naoFaco' | 'alertas'> }

  // ─── Conteúdos ──────────────────────────────────────────────────────────────
  | { type: 'ADD_CONTENT';              payload: Content }
  | { type: 'UPDATE_CONTENT';           payload: Content }
  /** Corpo buscado no servidor. Não grava de novo e não reinsere roteiro já apagado. */
  | { type: 'APPLY_CONTENT_BODY';       payload: Content }
  | { type: 'DELETE_CONTENT';           payload: string }
  | { type: 'DELETE_MULTIPLE_CONTENTS'; payload: string[] }
  /** Tira da lista um roteiro que o servidor já não devolve. Não grava de novo. */
  | { type: 'FORGET_CONTENT';           payload: string }
  | { type: 'SET_CONTENT_STATUS'; payload: { contentIds: string[]; status: string } }
  | { type: 'ARCHIVE_CONTENTS'; payload: string[] }
  | { type: 'RESTORE_CONTENTS'; payload: string[] }
  /** Só a posição na série. Não mexe em updatedAt nem em nenhum outro campo. */
  | { type: 'MOVER_EPISODIOS'; payload: { conteudos: Content[]; ordem: string[] | null } }

  // ─── Ideias ─────────────────────────────────────────────────────────────────
  | { type: 'ADD_IDEA';    payload: Idea & { canonicalContentId?: string } }
  | { type: 'UPDATE_IDEA'; payload: Idea & { canonicalContentId?: string } }
  | { type: 'DELETE_IDEA'; payload: string }
  | { type: 'PROMOTE_IDEA'; payload: { ideaId: string; contentId: string; content: Content } }
  | { type: 'DEMOTE_CONTENTS_TO_IDEAS'; payload: { contentIds: string[]; contents?: Content[] } }

  // ─── Pilares ────────────────────────────────────────────────────────────────
  | { type: 'ADD_PILAR';    payload: Pilar }
  | { type: 'UPDATE_PILAR'; payload: Pilar }
  | { type: 'DELETE_PILAR'; payload: string }

  // ─── Séries ─────────────────────────────────────────────────────────────────
  | { type: 'ADD_SERIE';    payload: Serie }
  | { type: 'UPDATE_SERIE'; payload: Serie }
  | { type: 'DELETE_SERIE'; payload: string }
  | { type: 'ADD_TEMA';     payload: Tema }
  | { type: 'UPDATE_TEMA';  payload: Tema }
  | { type: 'DELETE_TEMA';  payload: string }
  | { type: 'MERGE_TEMA';   payload: { origemId: string; destinoId: string } }
  | { type: 'ADD_TEMPORADA';    payload: Temporada }
  | { type: 'UPDATE_TEMPORADA'; payload: Temporada }
  | { type: 'DELETE_TEMPORADA'; payload: string }
  | { type: 'ADD_CLUBE'; payload: Clube }
  | { type: 'UPDATE_CLUBE'; payload: Clube }
  | { type: 'DELETE_CLUBE'; payload: string }
  | { type: 'VINCULAR_CLUBE'; payload: ClubeConteudo }
  | { type: 'DESVINCULAR_CLUBE'; payload: { clubeId: string; contentId: string } }
  | { type: 'REORDENAR_CLUBE'; payload: { clubeId: string; contentIds: string[]; pastaId?: string | null } }
  | { type: 'MOVER_CONTEUDOS_CLUBE'; payload: { clubeId: string; contentIds: string[]; pastaId: string | null } }
  | { type: 'ADD_CLUBE_PASTA'; payload: ClubePasta }
  | { type: 'UPDATE_CLUBE_PASTA'; payload: ClubePasta }
  | { type: 'DELETE_CLUBE_PASTA'; payload: string }
  | { type: 'VINCULAR_SERIE_CLUBE'; payload: ClubeSerie }
  | { type: 'ATUALIZAR_SERIE_CLUBE'; payload: ClubeSerie }
  | { type: 'DESVINCULAR_SERIE_CLUBE'; payload: { clubeId: string; serieId: string } }

  // ─── Cenários ───────────────────────────────────────────────────────────────
  | { type: 'ADD_CENARIO';    payload: Cenario }
  | { type: 'UPDATE_CENARIO'; payload: Cenario }
  | { type: 'DELETE_CENARIO'; payload: string }

  // ─── Looks ──────────────────────────────────────────────────────────────────
  | { type: 'ADD_LOOK';    payload: Look }
  | { type: 'UPDATE_LOOK'; payload: Look }
  | { type: 'DELETE_LOOK'; payload: string }

  // ─── Biblioteca ─────────────────────────────────────────────────────────────
  | { type: 'ADD_BIBLIOTECA_ITEM';    payload: BibliotecaItem }
  | { type: 'UPDATE_BIBLIOTECA_ITEM'; payload: BibliotecaItem }
  | { type: 'DELETE_BIBLIOTECA_ITEM'; payload: string }
  | { type: 'ADD_ANOTACAO';    payload: { itemId: string; anotacao: Anotacao } }
  | { type: 'UPDATE_ANOTACAO'; payload: { itemId: string; anotacao: Anotacao } }
  | { type: 'DELETE_ANOTACAO'; payload: { itemId: string; anotacaoId: string } }
  // Aliases for Biblioteca
  | { type: 'ADD_BOOK';    payload: BibliotecaItem }
  | { type: 'UPDATE_BOOK_PROGRESS'; payload: BookProgress & { id: string; updatedAt: string } }
  | { type: 'UPDATE_BOOK'; payload: BibliotecaItem }
  | { type: 'DELETE_BOOK'; payload: string }
  | { type: 'ADD_ANNOTATION';    payload: PayloadDeAnotacao }
  | { type: 'UPDATE_ANNOTATION'; payload: PayloadDeAnotacao }
  | { type: 'DELETE_ANNOTATION'; payload: { livroId: string; annotationId: string } }
  | { type: 'DISTILL_ANNOTATION'; payload: { livroId: string; annotationId: string } }

  // ─── Projetos ───────────────────────────────────────────────────────────────
  | { type: 'ADD_PROJETO';    payload: Projeto }
  | { type: 'UPDATE_PROJETO'; payload: Projeto }
  | { type: 'DELETE_PROJETO'; payload: string }
  | { type: 'ADD_PROJETO_ETAPA';    payload: { projetoId: string; etapa: ProjetoEtapa } }
  | { type: 'UPDATE_PROJETO_ETAPA'; payload: { projetoId: string; etapa: ProjetoEtapa } }
  | { type: 'DELETE_PROJETO_ETAPA'; payload: { projetoId: string; etapaId: string } }
  | { type: 'SAVE_PROJETO_LIVRO'; payload: ProjetoLivro; atualizarExistente: boolean }
  | { type: 'DELETE_PROJETO_LIVRO'; payload: { projetoId: string; livroId: string } }

  // ─── Resultados ─────────────────────────────────────────────────────────────

  // ─── Gravação ───────────────────────────────────────────────────────────────
  | { type: 'ADD_RECORDING_BLOCK';    payload: RecordingBlock }
  | { type: 'UPDATE_RECORDING_BLOCK'; payload: RecordingBlock }
  | { type: 'DELETE_RECORDING_BLOCK'; payload: string }
  | { type: 'UPDATE_BLOCK_CONTENTS';  payload: { blockId: string; contents: RecordingBlockContent[] } }

  // ─── Templates ──────────────────────────────────────────────────────────────
  | { type: 'ADD_TEMPLATE';    payload: Template }
  | { type: 'UPDATE_TEMPLATE'; payload: Template }
  | { type: 'DELETE_TEMPLATE'; payload: string }

  // ─── Agenda ─────────────────────────────────────────────────────────────────
  | { type: 'ADD_AGENDA_ITEM';    payload: AgendaItem; livroNovo?: ProjetoLivro; livroBibliotecaNovo?: BibliotecaItem }
  | { type: 'UPDATE_AGENDA_ITEM'; payload: AgendaItem; livroNovo?: ProjetoLivro; livroBibliotecaNovo?: BibliotecaItem }
  | { type: 'ADD_POST_IT';        payload: PlanejamentoPostIt }
  | { type: 'UPDATE_POST_IT';     payload: PlanejamentoPostIt }
  | { type: 'UPDATE_POST_ITS';    payload: PlanejamentoPostIt[] }
  | { type: 'CONVERT_POST_IT'; payload: {content: Content; postIt: PlanejamentoPostIt} }
  | { type: 'DELETE_POST_IT';     payload: string }
  | { type: 'DELETE_POST_ITS';    payload: string[] }
  | { type: 'DELETE_AGENDA_ITEM'; payload: string }
  | { type: 'SAVE_PROJECT_BOOK';  payload: ProjetoLivro; livroBibliotecaNovo?: BibliotecaItem }
  | { type: 'DELETE_PROJECT_BOOK'; payload: { projetoId: string; livroId: string } }

  // ─── Regras de Ouro ─────────────────────────────────────────────────────────
  | { type: 'ADD_GOLDEN_RULE';    payload: GoldenRule }
  | { type: 'UPDATE_GOLDEN_RULE'; payload: GoldenRule }
  | { type: 'DELETE_GOLDEN_RULE'; payload: string }

  // ─── Métricas ───────────────────────────────────────────────────────────────
  | { type: 'ADD_CONTENT_METRIC';    payload: ContentMetric }
  | { type: 'UPDATE_CONTENT_METRIC'; payload: ContentMetric }
  | { type: 'DELETE_CONTENT_METRIC'; payload: string }
  | { type: 'ADD_CONTA_METRICA'; payload: ContaMetrica }
  | { type: 'UPDATE_CONTA_METRICA'; payload: ContaMetrica }
  | { type: 'ADD_PERIODO_ANALISE'; payload: PeriodoAnalise }
  | { type: 'UPDATE_PERIODO_ANALISE'; payload: PeriodoAnalise }

  // ─── Plataformas ────────────────────────────────────────────────────────────
  | { type: 'ADD_PLATFORM';    payload: Platform }
  | { type: 'UPDATE_PLATFORM'; payload: Platform }
  | { type: 'DELETE_PLATFORM'; payload: string }

  // ─── Energia ────────────────────────────────────────────────────────────────
  | { type: 'LOG_ENERGY'; payload: unknown };

// ============================================================================
// HELPERS
// ============================================================================

// Sem tema salvo nas preferências, fica o que já está na tela (vindo do navegador).
function deriveTheme(prefs: Record<string, string>, current: AppTheme): AppTheme {
  const saved = prefs?.['theme'];
  return isAppTheme(saved) ? saved : current;
}

// ============================================================================
// REDUCER
// ============================================================================

function serieWithFreeColor(serie: Serie, series: readonly Serie[]): Serie {
  // Quadro com "Usar da série": a cor vem da série, não precisa ser única.
  if (serie.usaCorDaSerie) return serie;
  const key = serieColorKey(serie.cor);
  const taken = Boolean(key) && series.some(item => item.id !== serie.id && serieColorKey(item.cor) === key);
  if (key && !taken) return serie.cor === key ? serie : {...serie, cor: key};
  return {...serie, cor: nextFreeSerieColor(series, serie.id)};
}

function comLivroNoProjeto(state: AppState, livro: ProjetoLivro | undefined): AppState {
  if (!livro) return state;
  return {
    ...state,
    projetos: state.projetos.map(projeto => {
      if (projeto.id !== livro.projetoId) return projeto;
      const livros = projeto.livros ?? [];
      // Livro já no projeto: atualiza (ex.: passou a apontar para a Biblioteca).
      if (livros.some(atual => atual.id === livro.id)) {
        return {...projeto, livros: livros.map(atual => atual.id === livro.id ? {...atual, ...livro} : atual)};
      }
      return {...projeto, livros: [...livros, livro]};
    }),
  };
}

/** Livro novo cadastrado pelo período de leitura entra na Biblioteca. */
function comLivroNaBiblioteca(state: AppState, livro: BibliotecaItem | undefined): AppState {
  if (!livro || state.bibliotecaItems.some(atual => atual.id === livro.id)) return state;
  return {...state, bibliotecaItems: [livro, ...state.bibliotecaItems]};
}

function mesmaLeitura(item: ContaMetrica, leitura: ContaMetrica): boolean {
  return item.id === leitura.id
    || (
      item.platformId === leitura.platformId
      && item.registradoEm.slice(0, 10) === leitura.registradoEm.slice(0, 10)
      && item.origem === leitura.origem
    );
}

function gravarLeitura(lista: readonly ContaMetrica[], leitura: ContaMetrica): ContaMetrica[] {
  return [leitura, ...lista.filter(item => !mesmaLeitura(item, leitura))];
}

function gravarPeriodo(lista: readonly PeriodoAnalise[], periodo: PeriodoAnalise): PeriodoAnalise[] {
  return [periodo, ...lista.filter(item => item.id !== periodo.id)]
    .sort((a, b) => b.inicio.localeCompare(a.inicio) || a.nome.localeCompare(b.nome, 'pt-BR'));
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {

    // ─── Sincronização ──────────────────────────────────────────────────────
    case 'SET_DATA': {
      const prefs = action.payload.preferences ?? state.preferences;
      const contents = action.payload.contents?.filter(content => !conteudoApagado(content.id));
      return {
        ...state,
        ...action.payload,
        ...(contents ? { contents } : {}),
        temporadas: action.payload.temporadas ?? state.temporadas ?? [],
        clubes: action.payload.clubes ?? state.clubes ?? [],
        clubeConteudos: action.payload.clubeConteudos ?? state.clubeConteudos ?? [],
        clubePastas: action.payload.clubePastas ?? state.clubePastas ?? [],
        clubeSeries: action.payload.clubeSeries ?? state.clubeSeries ?? [],
        theme: deriveTheme(prefs, state.theme),
      };
    }
    case 'RESET_SESSION':
      return { ...initialState, theme: state.theme, isLoaded: true };
    case 'SET_LOADED':
      return { ...state, isLoaded: action.payload !== false };
    case 'SET_THEME':
      return { ...state, theme: action.payload, preferences: { ...state.preferences, theme: action.payload } };
    case 'SET_PREFERENCE':
    case 'UPDATE_PREFERENCE':
      return { ...state, preferences: { ...state.preferences, [action.payload.key]: action.payload.value } };
    case 'DELETE_PREFERENCE': {
      const preferences = { ...state.preferences };
      delete preferences[action.payload];
      return { ...state, preferences };
    }
    case 'SET_EDITORIAL':
      return { ...state, editorial: action.payload };
    case 'SET_EDITORIAL_VISAO':
      return { ...state, editorialVisao: action.payload };

    // ─── DNA de Voz ─────────────────────────────────────────────────────────
    case 'UPDATE_DNA_VOZ':
      return {
        ...state,
        dnaVoz: state.dnaVoz
          ? { ...state.dnaVoz, ...action.payload }
          : { id: '', userId: '', updatedAt: new Date().toISOString(), ...action.payload },
      };

    // ─── Conteúdos ──────────────────────────────────────────────────────────
    case 'ADD_CONTENT':
      liberarConteudoApagado(action.payload.id);
      return { ...state, contents: [action.payload, ...state.contents] };
    case 'UPDATE_CONTENT': {
      liberarConteudoApagado(action.payload.id);
      const exists = state.contents.some(content => content.id === action.payload.id);
      const {blocks} = blocosAoVoltarDaGravacao(state.recordingBlocks, [action.payload]);
      return {
        ...state,
        recordingBlocks: blocks,
        contents: exists
          ? state.contents.map(content =>
              content.id === action.payload.id ? action.payload : content
            )
          : [action.payload, ...state.contents],
      };
    }
    case 'APPLY_CONTENT_BODY':
      if (conteudoApagado(action.payload.id)) return state;
      return { ...state, contents: upsertContent(state.contents, action.payload) };
    case 'MOVER_EPISODIOS': {
      // Troca só os movidos e numera a ordem (1, 2, 3…); o resto fica igual.
      const movidos = new Map(action.payload.conteudos.map(content => [content.id, content]));
      const posicao = new Map((action.payload.ordem ?? []).map((id, indice) => [id, indice + 1]));
      return {
        ...state,
        contents: state.contents.map(content => {
          const base = movidos.get(content.id) ?? content;
          const nova = posicao.get(content.id);
          return nova === undefined ? base : { ...base, ordemEpisodio: nova };
        }),
      };
    }
    case 'DELETE_CONTENT':
      marcarConteudoApagado(action.payload);
      return {
        ...state,
        contents: state.contents.filter(c => c.id !== action.payload),
        clubeConteudos: (state.clubeConteudos ?? []).filter(vinculo => vinculo.contentId !== action.payload),
      };
    case 'DELETE_MULTIPLE_CONTENTS':
      marcarConteudosApagados(action.payload);
      return {
        ...state,
        contents: state.contents.filter(c => !action.payload.includes(c.id)),
        clubeConteudos: (state.clubeConteudos ?? []).filter(vinculo => !action.payload.includes(vinculo.contentId)),
      };
    case 'FORGET_CONTENT':
      marcarConteudoApagado(action.payload);
      return {
        ...state,
        contents: state.contents.filter(c => c.id !== action.payload),
        clubeConteudos: (state.clubeConteudos ?? []).filter(vinculo => vinculo.contentId !== action.payload),
      };
    case 'SET_CONTENT_STATUS': {
      // Em lote, Publicado fica desativado: só o formulário registra publicação.
      const nextStatus = action.payload.status;
      if (nextStatus === 'Publicado' || nextStatus === 'Postado') {
        return state;
      }
      const contentIds = new Set(action.payload.contentIds);
      const contents = state.contents.map(content =>
        contentIds.has(content.id)
          ? transitionCreationStatus(content, nextStatus)
          : content
      );
      const {blocks} = blocosAoVoltarDaGravacao(
        state.recordingBlocks,
        contents.filter(content => contentIds.has(content.id)),
      );
      return {...state, contents, recordingBlocks: blocks};
    }
    case 'ARCHIVE_CONTENTS': {
      const contentIds = new Set(action.payload);
      return {
        ...state,
        contents: state.contents.map(content =>
          contentIds.has(content.id) ? archiveCreation(content) : content
        ),
      };
    }
    case 'RESTORE_CONTENTS': {
      liberarConteudosApagados(action.payload);
      const contentIds = new Set(action.payload);
      return {
        ...state,
        contents: state.contents.map(content =>
          contentIds.has(content.id) ? restoreCreation(content) : content
        ),
      };
    }

    // ─── Ideias ─────────────────────────────────────────────────────────────
    case 'ADD_IDEA': {
      const existing = findContentForLegacyIdea(state.contents, action.payload.id);
      const content = existing
        ? updateContentFromLegacyIdea(existing, action.payload)
        : contentFromLegacyIdea(action.payload, {
            id: action.payload.canonicalContentId,
          });
      return {
        ...state,
        contents: existing
          ? state.contents.map(item => item.id === existing.id ? content : item)
          : [content, ...state.contents],
      };
    }
    case 'UPDATE_IDEA': {
      const existing = findContentForLegacyIdea(state.contents, action.payload.id);
      const content = existing
        ? updateContentFromLegacyIdea(existing, action.payload)
        : contentFromLegacyIdea(action.payload, {
            id: action.payload.canonicalContentId,
          });
      return {
        ...state,
        contents: existing
          ? state.contents.map(item => item.id === existing.id ? content : item)
          : [content, ...state.contents],
        ideas: state.ideas.map(idea =>
          idea.id === action.payload.id ? {...idea, ...action.payload} : idea
        ),
      };
    }
    case 'DELETE_IDEA': {
      const existing = findContentForLegacyIdea(state.contents, action.payload);
      return {
        ...state,
        contents: existing
          ? state.contents.map(content =>
              content.id === existing.id ? archiveCreation(content) : content
            )
          : state.contents,
        ideas: state.ideas.map(idea =>
          idea.id === action.payload ? {...idea, archived: true} : idea
        ),
      };
    }
    case 'PROMOTE_IDEA': {
      const existing = findContentForLegacyIdea(state.contents, action.payload.ideaId);
      const sourceIdea = state.ideas.find(idea => idea.id === action.payload.ideaId);
      const canonicalContent = existing
        ? promoteContentToScript(existing)
        : promoteContentToScript(
            sourceIdea
              ? contentFromLegacyIdea(sourceIdea, {
                  ...action.payload.content,
                  legacyIdeaId: sourceIdea.id,
                  createdAt: sourceIdea.createdAt,
                })
              : {
                  ...action.payload.content,
                  legacyIdeaId: action.payload.ideaId,
                }
          );
      return {
        ...state,
        ideas: state.ideas.map(i =>
          i.id === action.payload.ideaId
            ? { ...i, promotedToContentId: canonicalContent.id, archived: true }
            : i
        ),
        contents: existing
          ? state.contents.map(content =>
              content.id === existing.id ? canonicalContent : content
            )
          : [canonicalContent, ...state.contents],
      };
    }
    case 'DEMOTE_CONTENTS_TO_IDEAS': {
      const contentIdSet = new Set(action.payload.contentIds);

      return {
        ...state,
        contents: state.contents.map(content =>
          contentIdSet.has(content.id) ? demoteContentToIdea(content) : content
        ),
        recordingBlocks: state.recordingBlocks.map(block => ({
          ...block,
          contents: block.contents.filter(item => !contentIdSet.has(item.contentId)),
        })),
      };
    }

    // ─── Pilares ────────────────────────────────────────────────────────────
    case 'ADD_PILAR':
      return { ...state, pilares: [...state.pilares, action.payload] };
    case 'UPDATE_PILAR':
      return { ...state, pilares: state.pilares.map(p => p.id === action.payload.id ? action.payload : p) };
    case 'DELETE_PILAR':
      return {
        ...state,
        pilares: state.pilares.filter(p => p.id !== action.payload),
        contents: state.contents.map(c =>
          c.pilarId === action.payload ? { ...c, pilarId: null } : c
        ),
        ideas: state.ideas.map(i =>
          i.pilarId === action.payload ? { ...i, pilarId: null } : i
        ),
        series: state.series.map(s =>
          s.pilarIds.includes(action.payload)
            ? { ...s, pilarIds: s.pilarIds.filter(id => id !== action.payload) }
            : s
        ),
      };

    // ─── Séries ─────────────────────────────────────────────────────────────
    case 'ADD_SERIE': {
      // Com a tabela de acompanhamento lida, série nova já nasce com as listas (vazias) para editar por escopo.
      const comTabela = state.series.some(serie => serie.acompanhamentos !== undefined);
      const nova = comTabela
        ? { ...action.payload, acompanhamentos: action.payload.acompanhamentos ?? [], metasPorEscopo: action.payload.metasPorEscopo ?? [] }
        : action.payload;
      return { ...state, series: comCoresDaSerie([...state.series, serieWithFreeColor(nova, state.series)]) };
    }
    case 'UPDATE_SERIE':
      return { ...state, series: comCoresDaSerie(state.series.map(s => s.id === action.payload.id ? serieWithFreeColor(action.payload, state.series) : s)) };
    case 'DELETE_SERIE':
      return {
        ...state,
        series: state.series
          .filter(s => s.id !== action.payload)
          .map(s => s.parentId === action.payload ? { ...s, parentId: null } : s),
        temporadas: state.temporadas.filter(t => t.serieId !== action.payload),
        clubeSeries: (state.clubeSeries ?? []).filter(vinculo => vinculo.serieId !== action.payload),
        contents: state.contents.map(c =>
          c.seriesId === action.payload ? { ...c, seriesId: null } : c
        ),
      };
    case 'ADD_TEMA':
      if (state.temas.some(tema => tema.id === action.payload.id)) return state;
      return { ...state, temas: [...state.temas, action.payload] };
    case 'UPDATE_TEMA':
      return {
        ...state,
        temas: state.temas.map(tema =>
          tema.id === action.payload.id ? { ...tema, nome: action.payload.nome } : tema
        ),
      };
    case 'DELETE_TEMA':
      return {
        ...state,
        temas: state.temas.filter(tema => tema.id !== action.payload),
        contents: state.contents.map(content => (
          content.temaIds?.includes(action.payload)
            ? { ...content, temaIds: content.temaIds.filter(id => id !== action.payload) }
            : content
        )),
      };
    case 'MERGE_TEMA': {
      const { origemId, destinoId } = action.payload;
      if (!origemId || !destinoId || origemId === destinoId) return state;
      return {
        ...state,
        temas: state.temas.filter(tema => tema.id !== origemId),
        contents: state.contents.map(content => {
          if (!content.temaIds?.includes(origemId)) return content;
          const nextIds = [...new Set(content.temaIds.map(id => (id === origemId ? destinoId : id)))];
          return { ...content, temaIds: nextIds };
        }),
      };
    }
    case 'ADD_TEMPORADA':
      if (state.temporadas.some(item => item.id === action.payload.id)) {
        return {
          ...state,
          temporadas: state.temporadas.map(item =>
            item.id === action.payload.id ? action.payload : item
          ),
        };
      }
      return { ...state, temporadas: [...state.temporadas, action.payload] };
    case 'UPDATE_TEMPORADA':
      return {
        ...state,
        temporadas: state.temporadas.map(item =>
          item.id === action.payload.id ? action.payload : item
        ),
      };
    case 'DELETE_TEMPORADA':
      return {
        ...state,
        temporadas: state.temporadas.filter(item => item.id !== action.payload),
        contents: state.contents.map(c =>
          c.temporadaId === action.payload ? { ...c, temporadaId: null } : c
        ),
      };
    case 'ADD_CLUBE':
      if ((state.clubes ?? []).some(clube => clube.id === action.payload.id)) {
        return {
          ...state,
          clubes: state.clubes.map(clube => clube.id === action.payload.id ? action.payload : clube),
        };
      }
      return { ...state, clubes: [...(state.clubes ?? []), action.payload] };
    case 'UPDATE_CLUBE':
      return {
        ...state,
        clubes: (state.clubes ?? []).map(clube => clube.id === action.payload.id ? action.payload : clube),
      };
    case 'DELETE_CLUBE':
      return {
        ...state,
        clubes: (state.clubes ?? []).filter(clube => clube.id !== action.payload),
        clubePastas: (state.clubePastas ?? []).filter(pasta => pasta.clubeId !== action.payload),
        clubeSeries: (state.clubeSeries ?? []).filter(vinculo => vinculo.clubeId !== action.payload),
        clubeConteudos: (state.clubeConteudos ?? []).filter(vinculo => vinculo.clubeId !== action.payload),
        contents: state.contents.filter(content => !exclusivaDoClube(action.payload, content)),
      };
    case 'VINCULAR_CLUBE': {
      const atuais = state.clubeConteudos ?? [];
      const ja = atuais.some(vinculo =>
        vinculo.clubeId === action.payload.clubeId && vinculo.contentId === action.payload.contentId,
      );
      if (ja) return state;
      return { ...state, clubeConteudos: [...atuais, action.payload] };
    }
    case 'DESVINCULAR_CLUBE':
      return {
        ...state,
        clubeConteudos: (state.clubeConteudos ?? []).filter(vinculo =>
          vinculo.clubeId !== action.payload.clubeId || vinculo.contentId !== action.payload.contentId,
        ),
      };
    case 'REORDENAR_CLUBE':
      return {
        ...state,
        clubeConteudos: reordenarVinculos(
          state.clubeConteudos ?? [],
          action.payload.clubeId,
          action.payload.contentIds,
          action.payload.pastaId ?? null,
        ),
      };
    case 'MOVER_CONTEUDOS_CLUBE':
      return {
        ...state,
        clubeConteudos: moverConteudosDePasta(
          state.clubeConteudos ?? [],
          action.payload.clubeId,
          action.payload.contentIds,
          action.payload.pastaId,
        ),
      };
    case 'ADD_CLUBE_PASTA':
      if ((state.clubePastas ?? []).some(pasta => pasta.id === action.payload.id)) {
        return {
          ...state,
          clubePastas: (state.clubePastas ?? []).map(pasta => pasta.id === action.payload.id ? action.payload : pasta),
        };
      }
      return { ...state, clubePastas: [...(state.clubePastas ?? []), action.payload] };
    case 'UPDATE_CLUBE_PASTA':
      return {
        ...state,
        clubePastas: (state.clubePastas ?? []).map(pasta => pasta.id === action.payload.id ? action.payload : pasta),
      };
    case 'DELETE_CLUBE_PASTA':
      return {
        ...state,
        clubePastas: (state.clubePastas ?? []).filter(pasta => pasta.id !== action.payload),
        clubeSeries: (state.clubeSeries ?? []).map(vinculo =>
          vinculo.pastaId === action.payload ? { ...vinculo, pastaId: null } : vinculo,
        ),
        clubeConteudos: (state.clubeConteudos ?? []).map(vinculo =>
          vinculo.pastaId === action.payload ? { ...vinculo, pastaId: null } : vinculo,
        ),
      };
    case 'VINCULAR_SERIE_CLUBE': {
      const atuais = state.clubeSeries ?? [];
      const ja = atuais.some(vinculo =>
        vinculo.clubeId === action.payload.clubeId && vinculo.serieId === action.payload.serieId,
      );
      if (ja) return state;
      return { ...state, clubeSeries: [...atuais, action.payload] };
    }
    case 'ATUALIZAR_SERIE_CLUBE':
      return {
        ...state,
        clubeSeries: (state.clubeSeries ?? []).map(vinculo =>
          vinculo.id === action.payload.id ? action.payload : vinculo,
        ),
      };
    case 'DESVINCULAR_SERIE_CLUBE':
      return {
        ...state,
        clubeSeries: (state.clubeSeries ?? []).filter(vinculo =>
          vinculo.clubeId !== action.payload.clubeId || vinculo.serieId !== action.payload.serieId,
        ),
      };

    // ─── Cenários ───────────────────────────────────────────────────────────
    case 'ADD_CENARIO':
      return { ...state, cenarios: [...state.cenarios, action.payload] };
    case 'UPDATE_CENARIO':
      return { ...state, cenarios: state.cenarios.map(c => c.id === action.payload.id ? action.payload : c) };
    case 'DELETE_CENARIO':
      return { ...state, cenarios: state.cenarios.filter(c => c.id !== action.payload) };

    // ─── Looks ──────────────────────────────────────────────────────────────
    case 'ADD_LOOK':
      return { ...state, looks: [...state.looks, action.payload] };
    case 'UPDATE_LOOK':
      return { ...state, looks: state.looks.map(l => l.id === action.payload.id ? action.payload : l) };
    case 'DELETE_LOOK':
      return { ...state, looks: state.looks.filter(l => l.id !== action.payload) };

    // ─── Biblioteca ─────────────────────────────────────────────────────────
    case 'ADD_BIBLIOTECA_ITEM':
    case 'ADD_BOOK':
      return {
        ...state,
        bibliotecaItems: [action.payload, ...state.bibliotecaItems],
        bibliotecaGeneros: mergeGenerosNoEstado(
          state.bibliotecaGeneros,
          action.payload.generoIds,
          action.payload.userId ?? '',
        ),
      };
    case 'UPDATE_BOOK_PROGRESS':
    case 'UPDATE_BIBLIOTECA_ITEM':
    case 'UPDATE_BOOK':
      return {
        ...state,
        bibliotecaGeneros: action.type === 'UPDATE_BOOK_PROGRESS' ? state.bibliotecaGeneros : mergeGenerosNoEstado(
          state.bibliotecaGeneros,
          action.payload.generoIds,
          action.payload.userId ?? '',
        ),
        bibliotecaItems: state.bibliotecaItems.map(b => {
          if (b.id !== action.payload.id) return b;
          const next = action.type === 'UPDATE_BOOK_PROGRESS'
            ? { ...b, ...action.payload }
            : { ...b, ...action.payload, ficha: action.payload.ficha ?? b.ficha };
          // Atualiza o histórico de progresso em memória para o indicador "Hoje" refletir na hora.
          const usarPct = !(next.totalPaginas && next.totalPaginas > 0) && next.percentualLido != null;
          const valorAntes = usarPct ? (b.percentualLido ?? 0) : (b.paginasLidas ?? 0);
          const valorDepois = usarPct ? (next.percentualLido ?? 0) : (next.paginasLidas ?? 0);
          const delta = valorDepois - valorAntes;
          if (delta !== 0) {
            const evento = {
              id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              itemId: b.id,
              occurredAt: new Date().toISOString(),
              delta,
              valorAtual: valorDepois,
              unidade: usarPct ? ('percentual' as const) : (next.unidadeProgresso ?? (next.tipo === 'manga' ? 'capitulos' : 'paginas')),
            };
            return { ...next, progressoEventos: [...(b.progressoEventos ?? []), evento] };
          }
          return next;
        }),
      };
    case 'DELETE_BIBLIOTECA_ITEM':
    case 'DELETE_BOOK':
      return {
        ...state,
        bibliotecaItems: state.bibliotecaItems.filter(b => b.id !== action.payload),
        contents: state.contents.map(content => removerLivroId(content, action.payload)),
      };
    case 'ADD_ANOTACAO':
      return {
        ...state,
        bibliotecaItems: state.bibliotecaItems.map(b =>
          b.id === action.payload.itemId
            ? { ...b, anotacoes: [...b.anotacoes.filter(a => a.id !== action.payload.anotacao.id), action.payload.anotacao] }
            : b
        ),
      };
    case 'ADD_ANNOTATION':
      const { anotacao: addedAnnotation, itemId: addLivroId } = lerAnotacaoDaAcao(action.payload);
      return {
        ...state,
        bibliotecaItems: state.bibliotecaItems.map(b =>
          b.id === addLivroId
            ? { ...b, anotacoes: [...b.anotacoes.filter(a => a.id !== addedAnnotation.id), addedAnnotation] }
            : b
        ),
      };
    case 'UPDATE_ANOTACAO':
      return {
        ...state,
        bibliotecaItems: state.bibliotecaItems.map(b =>
          b.id === action.payload.itemId
            ? { ...b, anotacoes: b.anotacoes.map(a => a.id === action.payload.anotacao.id ? action.payload.anotacao : a) }
            : b
        ),
      };
    case 'UPDATE_ANNOTATION':
      const { anotacao: updatedAnnotation, itemId: updateLivroId } = lerAnotacaoDaAcao(action.payload);
      return {
        ...state,
        bibliotecaItems: state.bibliotecaItems.map(b =>
          b.id === updateLivroId
            ? { ...b, anotacoes: b.anotacoes.map(a => a.id === updatedAnnotation.id ? updatedAnnotation : a) }
            : b
        ),
      };
    case 'DELETE_ANOTACAO':
      return {
        ...state,
        bibliotecaItems: state.bibliotecaItems.map(b =>
          b.id === action.payload.itemId
            ? { ...b, anotacoes: b.anotacoes.filter(a => a.id !== action.payload.anotacaoId) }
            : b
        ),
      };
    case 'DELETE_ANNOTATION':
      return {
        ...state,
        bibliotecaItems: state.bibliotecaItems.map(b =>
          b.id === action.payload.livroId
            ? { ...b, anotacoes: b.anotacoes.filter(a => a.id !== action.payload.annotationId) }
            : b
        ),
      };
    case 'DISTILL_ANNOTATION':
      return {
        ...state,
        bibliotecaItems: state.bibliotecaItems.map(b =>
          b.id === action.payload.livroId
            ? { ...b, anotacoes: b.anotacoes.map(a => a.id === action.payload.annotationId ? { ...a, destilada: true } : a) }
            : b
        ),
      };

    // ─── Projetos ───────────────────────────────────────────────────────────
    case 'ADD_PROJETO':
      return { ...state, projetos: [action.payload, ...state.projetos] };
    case 'UPDATE_PROJETO':
      return { ...state, projetos: state.projetos.map(p => p.id === action.payload.id ? action.payload : p) };
    case 'DELETE_PROJETO':
      return { ...state, projetos: state.projetos.filter(p => p.id !== action.payload) };
    case 'SAVE_PROJETO_LIVRO':
      return comLivroNoProjeto(state, action.payload);
    case 'DELETE_PROJETO_LIVRO': {
      const { projetoId, livroId } = action.payload;
      return {
        ...state,
        projetos: state.projetos.map(projeto => projeto.id === projetoId
          ? { ...projeto, livros: (projeto.livros ?? []).filter(livro => livro.id !== livroId) }
          : projeto),
        agendaItems: state.agendaItems.map(item => item.projetoLivroId === livroId
          ? { ...item, projetoLivroId: null }
          : item),
      };
    }
    case 'ADD_PROJETO_ETAPA':
      return {
        ...state,
        projetos: state.projetos.map(p =>
          p.id === action.payload.projetoId
            ? { ...p, etapas: [...p.etapas, action.payload.etapa] }
            : p
        ),
      };
    case 'UPDATE_PROJETO_ETAPA':
      return {
        ...state,
        projetos: state.projetos.map(p =>
          p.id === action.payload.projetoId
            ? { ...p, etapas: p.etapas.map(e => e.id === action.payload.etapa.id ? action.payload.etapa : e) }
            : p
        ),
      };
    case 'DELETE_PROJETO_ETAPA':
      return {
        ...state,
        projetos: state.projetos.map(p =>
          p.id === action.payload.projetoId
            ? { ...p, etapas: p.etapas.filter(e => e.id !== action.payload.etapaId) }
            : p
        ),
      };

    // ─── Resultados ──────────────────────────────────────────────────────────

    // ─── Gravação ───────────────────────────────────────────────────────────
    case 'ADD_RECORDING_BLOCK':
      return { ...state, recordingBlocks: [action.payload, ...state.recordingBlocks] };
    case 'UPDATE_RECORDING_BLOCK':
      return { ...state, recordingBlocks: state.recordingBlocks.map(b => b.id === action.payload.id ? action.payload : b) };
    case 'DELETE_RECORDING_BLOCK':
      return { ...state, recordingBlocks: state.recordingBlocks.filter(b => b.id !== action.payload) };
    case 'UPDATE_BLOCK_CONTENTS':
      return {
        ...state,
        recordingBlocks: state.recordingBlocks.map(b =>
          b.id === action.payload.blockId ? { ...b, contents: action.payload.contents } : b
        ),
      };

    // ─── Templates ──────────────────────────────────────────────────────────
    case 'ADD_TEMPLATE':
      return { ...state, templates: [action.payload, ...state.templates] };
    case 'UPDATE_TEMPLATE':
      return { ...state, templates: state.templates.map(t => t.id === action.payload.id ? action.payload : t) };
    case 'DELETE_TEMPLATE':
      return { ...state, templates: state.templates.filter(t => t.id !== action.payload) };

    // ─── Agenda ─────────────────────────────────────────────────────────────
    case 'ADD_AGENDA_ITEM':
      return {
        ...comLivroNoProjeto(comLivroNaBiblioteca(state, action.livroBibliotecaNovo), action.livroNovo),
        agendaItems: [...state.agendaItems, action.payload],
      };
    case 'UPDATE_AGENDA_ITEM':
      return {
        ...comLivroNoProjeto(comLivroNaBiblioteca(state, action.livroBibliotecaNovo), action.livroNovo),
        agendaItems: state.agendaItems.map(a => a.id === action.payload.id ? action.payload : a),
      };
    case 'DELETE_AGENDA_ITEM':
      return { ...state, agendaItems: state.agendaItems.filter(a => a.id !== action.payload) };
    case 'SAVE_PROJECT_BOOK':
      return comLivroNoProjeto(comLivroNaBiblioteca(state, action.livroBibliotecaNovo), action.payload);
    case 'DELETE_PROJECT_BOOK':
      return {
        ...state,
        projetos: state.projetos.map(projeto => (
          projeto.id === action.payload.projetoId
            ? { ...projeto, livros: (projeto.livros ?? []).filter(l => l.id !== action.payload.livroId) }
            : projeto
        )),
      };
    case 'CONVERT_POST_IT': {
      const {content, postIt} = action.payload;
      const exists = state.contents.some(item => item.id === content.id);
      return {
        ...state,
        contents: exists ? state.contents.map(item => item.id === content.id ? content : item) : [content, ...state.contents],
        postIts: state.postIts.map(item => item.id === postIt.id ? postIt : item),
      };
    }
    case 'ADD_POST_IT':
      return { ...state, postIts: [...state.postIts, action.payload] };
    case 'UPDATE_POST_IT': {
      const promovido = action.payload.origem === 'sugestao'
        ? { ...action.payload, origem: 'manual' as const }
        : action.payload;
      return { ...state, postIts: state.postIts.map(item => item.id === promovido.id ? promovido : item) };
    }
    case 'UPDATE_POST_ITS': {
      const byId = new Map(
        action.payload.map(item => [
          item.id,
          item.origem === 'sugestao' ? { ...item, origem: 'manual' as const } : item,
        ]),
      );
      return { ...state, postIts: state.postIts.map(item => byId.get(item.id) ?? item) };
    }
    case 'DELETE_POST_IT':
      return { ...state, postIts: state.postIts.filter(item => item.id !== action.payload) };
    case 'DELETE_POST_ITS': {
      const ids = new Set(action.payload);
      return { ...state, postIts: state.postIts.filter(item => !ids.has(item.id)) };
    }

    // ─── Regras de Ouro ─────────────────────────────────────────────────────
    case 'ADD_GOLDEN_RULE':
      return { ...state, goldenRules: [...state.goldenRules, action.payload] };
    case 'UPDATE_GOLDEN_RULE':
      return { ...state, goldenRules: state.goldenRules.map(r => r.id === action.payload.id ? action.payload : r) };
    case 'DELETE_GOLDEN_RULE':
      return { ...state, goldenRules: state.goldenRules.filter(r => r.id !== action.payload) };


    // ─── Plataformas ────────────────────────────────────────────────────────
    case 'ADD_PLATFORM':
      return { ...state, platforms: [...state.platforms, action.payload] };
    case 'UPDATE_PLATFORM':
      return { ...state, platforms: state.platforms.map(p => p.id === action.payload.id ? action.payload : p) };
    case 'DELETE_PLATFORM':
      return { ...state, platforms: state.platforms.filter(p => p.id !== action.payload) };

    // ─── DNA da Voz ─────────────────────────────────────────────────────────
    // ─── Resultados / Métricas ──────────────────────────────────────────────────
    case 'ADD_CONTENT_METRIC':
      return { ...state, contentMetrics: [action.payload, ...state.contentMetrics] };
    case 'UPDATE_CONTENT_METRIC':
      return { ...state, contentMetrics: state.contentMetrics.map(m => m.id === action.payload.id ? action.payload : m) };
    case 'DELETE_CONTENT_METRIC':
      return { ...state, contentMetrics: state.contentMetrics.filter(m => m.id !== action.payload) };

    case 'ADD_CONTA_METRICA':
    case 'UPDATE_CONTA_METRICA':
      return { ...state, contasMetricas: gravarLeitura(state.contasMetricas ?? [], action.payload) };
    case 'ADD_PERIODO_ANALISE':
    case 'UPDATE_PERIODO_ANALISE':
      return { ...state, periodosAnalise: gravarPeriodo(state.periodosAnalise ?? [], action.payload) };

    // ─── Energia ──────────────────────────────────────────────────────────────
    case 'LOG_ENERGY':
      return state;

    default:
      return state;
  }
}
