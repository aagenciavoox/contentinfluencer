import type { AppState } from '../app/providers/appState';
import {
  archiveCreation,
  contentFromLegacyIdea,
  demoteContentToIdea,
  findContentForLegacyIdea,
  promoteContentToScript,
  restoreCreation,
  transitionCreationStatus,
  updateContentFromLegacyIdea,
} from '../features/contents/lib/creationContent.ts';
import {blocosAoVoltarDaGravacao} from '../features/recording/lib/recordingWorkflow.ts';
import type * as db from '../lib/database.ts';
import { exclusivaDoClube, moverConteudosDePasta, reordenarVinculos } from '../features/clubes/lib/clubeLista.ts';
import type { AppAction } from './reducer';
import { lerAnotacaoDaAcao } from './anotacaoDaAcao.ts';

type DatabaseModule = typeof import('../lib/database.ts');

export type PersistenceApi = Pick<DatabaseModule,
  | 'saveDnaVoz'
  | 'saveContent'
  | 'saveContentPlataformas'
  | 'saveBookProgress'
  | 'saveBibliotecaItem'
  | 'saveItemGeneros'
  | 'deleteBibliotecaItem'
  | 'saveAnotacao'
  | 'deleteAnotacao'
  | 'deleteContent'
  | 'fetchContentsByIds'
  | 'saveIdea'
  | 'deleteIdea'
  | 'saveProjeto'
  | 'saveProjetoEtapa'
  | 'saveProjetoEtapas'
  | 'saveProjetoConteudos'
  | 'saveProjetoLivro'
  | 'deleteProjetoLivro'
  | 'deleteProjetoEtapa'
  | 'deleteProjeto'
  | 'savePilar'
  | 'savePilarPlataformas'
  | 'clearPilarReferences'
  | 'deletePilar'
  | 'saveSerie'
  | 'saveSeriePilares'
  | 'saveSeriePlataformas'
  | 'saveSerieAcompanhamentos'
  | 'saveSerieMetas'
  | 'deleteSerie'
  | 'saveTema'
  | 'updateTema'
  | 'deleteTema'
  | 'mergeTemas'
  | 'saveTemporada'
  | 'deleteTemporada'
  | 'saveClube'
  | 'deleteClube'
  | 'saveClubeConteudos'
  | 'deleteClubeConteudo'
  | 'deleteClubeConteudosDoConteudo'
  | 'saveClubePasta'
  | 'deleteClubePasta'
  | 'saveClubeSeries'
  | 'deleteClubeSerie'
  | 'saveContentTemas'
  | 'saveCenario'
  | 'deleteCenario'
  | 'saveLook'
  | 'deleteLook'
  | 'saveContentMetric'
  | 'deleteContentMetric'
  | 'saveContaMetrica'
  | 'savePeriodoAnalise'
  | 'saveAgendaItem'
  | 'deleteAgendaItem'
  | 'savePlanejamentoPostIt'
  | 'deletePlanejamentoPostIt'
  | 'saveRecordingBlock'
  | 'saveRecordingBlockContents'
  | 'deleteRecordingBlock'
  | 'saveTemplate'
  | 'deleteTemplate'
  | 'savePreference'
  | 'deletePreference'
  | 'saveEditorial'
  | 'saveEditorialVisao'
  | 'saveGoldenRule'
  | 'deleteGoldenRule'
  | 'savePlatform'
  | 'deletePlatform'
  | 'moverEpisodios'
>;

interface PersistActionParams {
  action: AppAction;
  userId: string;
  state: AppState;
  api?: PersistenceApi;
}

async function getPersistenceApi(api?: PersistenceApi): Promise<PersistenceApi> {
  if (api) return api;
  return import('../lib/database.ts');
}

export async function persistContentRecord(
  content: db.Content,
  userId: string,
  api?: PersistenceApi,
  previous?: db.Content
): Promise<void> {
  const persistenceApi = await getPersistenceApi(api);
  await persistenceApi.saveContent({ ...content, userId });
  // Plataformas e temas so regravam quando mudaram, e em paralelo: antes eram
  // ~5 idas ao servidor em fila a cada tecla salva no roteiro.
  const samePlataformas = previous !== undefined
    && JSON.stringify(previous.plataformas ?? []) === JSON.stringify(content.plataformas ?? []);
  const sameTemas = previous !== undefined
    && JSON.stringify(previous.temaIds ?? []) === JSON.stringify(content.temaIds ?? []);
  const jobs: Promise<void>[] = [];
  if (!samePlataformas) {
    jobs.push(persistenceApi.saveContentPlataformas(content.id, content.plataformas));
  }
  if (content.temaIds !== undefined && !sameTemas) {
    jobs.push(persistenceApi.saveContentTemas(content.id, content.temaIds));
  }
  await Promise.all(jobs);
}

export async function persistAction({ action, userId, state, api }: PersistActionParams): Promise<void> {
  const persistenceApi = await getPersistenceApi(api);

  switch (action.type) {
    case 'UPDATE_BOOK_PROGRESS':
      await persistenceApi.saveBookProgress(userId, action.payload);
      return;
    case 'ADD_BOOK':
    case 'UPDATE_BOOK':
    case 'ADD_BIBLIOTECA_ITEM':
    case 'UPDATE_BIBLIOTECA_ITEM':
      if (action.payload.generoIds && (action.type === 'UPDATE_BOOK' || action.type === 'UPDATE_BIBLIOTECA_ITEM')) {
        // O item ja existe: item e generos gravam ao mesmo tempo.
        await Promise.all([
          persistenceApi.saveBibliotecaItem({ ...action.payload, userId }),
          persistenceApi.saveItemGeneros(action.payload.id, action.payload.generoIds),
        ]);
        return;
      }
      await persistenceApi.saveBibliotecaItem({ ...action.payload, userId });
      if (action.payload.generoIds) {
        await persistenceApi.saveItemGeneros(action.payload.id, action.payload.generoIds);
      }
      return;

    case 'DELETE_BOOK':
    case 'DELETE_BIBLIOTECA_ITEM':
      await persistenceApi.deleteBibliotecaItem(action.payload);
      return;

    case 'ADD_ANNOTATION':
    case 'UPDATE_ANNOTATION':
    case 'ADD_ANOTACAO':
    case 'UPDATE_ANOTACAO': {
      const { anotacao: annotation, itemId } = lerAnotacaoDaAcao(action.payload);
      await persistenceApi.saveAnotacao({ ...annotation, itemId, userId });
      return;
    }

    case 'DELETE_ANNOTATION':
    case 'DELETE_ANOTACAO': {
      const annotationId = 'annotationId' in action.payload ? action.payload.annotationId : action.payload.anotacaoId;
      await persistenceApi.deleteAnotacao(annotationId);
      return;
    }

    case 'DISTILL_ANNOTATION': {
      const book = state.bibliotecaItems.find(item => item.id === action.payload.livroId);
      const note = book?.anotacoes.find(item => item.id === action.payload.annotationId);
      if (note) {
        await persistenceApi.saveAnotacao({ ...note, destilada: true, itemId: action.payload.livroId, userId });
      }
      return;
    }

    case 'ADD_CONTENT':
    case 'UPDATE_CONTENT':
      await persistContentRecord(action.payload, userId, persistenceApi);
      return;

    case 'MOVER_EPISODIOS':
      await persistenceApi.moverEpisodios(action.payload.conteudos, action.payload.ordem);
      return;

    case 'SET_CONTENT_STATUS': {
      // Em lote, Publicado fica desativado: só o formulário registra publicação.
      if (action.payload.status === 'Publicado' || action.payload.status === 'Postado') {
        return;
      }
      const contentIds = new Set(action.payload.contentIds);
      const contents = state.contents.filter(content => contentIds.has(content.id));
      const nextContents = contents.map(content => transitionCreationStatus(content, action.payload.status));
      await Promise.all(nextContents.map(content => persistContentRecord(content, userId, persistenceApi)));
      const {alterados} = blocosAoVoltarDaGravacao(state.recordingBlocks, nextContents);
      await Promise.all(alterados.map(block => persistenceApi.saveRecordingBlockContents(block.id, block.contents)));
      return;
    }

    case 'ARCHIVE_CONTENTS': {
      const contentIds = new Set(action.payload);
      await Promise.all(state.contents
        .filter(item => contentIds.has(item.id))
        .map(content => persistContentRecord(archiveCreation(content), userId, persistenceApi)));
      return;
    }

    case 'RESTORE_CONTENTS': {
      const contentIds = new Set(action.payload);
      await Promise.all(state.contents
        .filter(item => contentIds.has(item.id))
        .map(content => persistContentRecord(restoreCreation(content), userId, persistenceApi)));
      return;
    }

    case 'DELETE_CONTENT':
      await persistenceApi.deleteClubeConteudosDoConteudo(action.payload);
      await persistenceApi.deleteContent(action.payload);
      return;

    case 'FORGET_CONTENT':
    case 'APPLY_CONTENT_BODY':
      return;

    case 'ADD_IDEA': {
      const idea = {...action.payload, userId};
      const existing = findContentForLegacyIdea(state.contents, idea.id);
      const content = existing
        ? updateContentFromLegacyIdea(existing, idea)
        : contentFromLegacyIdea(idea, {
            id: action.payload.canonicalContentId,
          });
      await persistContentRecord(content, userId, persistenceApi);
      return;
    }

    case 'UPDATE_IDEA': {
      const idea = {...action.payload, userId};
      const existing = findContentForLegacyIdea(state.contents, idea.id);
      const content = existing
        ? updateContentFromLegacyIdea(existing, idea)
        : contentFromLegacyIdea(idea, {
            id: action.payload.canonicalContentId,
          });
      await persistContentRecord(content, userId, persistenceApi);
      return;
    }

    case 'PROMOTE_IDEA': {
      const existing = findContentForLegacyIdea(state.contents, action.payload.ideaId);
      const sourceIdea = state.ideas.find(idea => idea.id === action.payload.ideaId);
      const canonicalContent = existing
        ? promoteContentToScript(existing)
        : promoteContentToScript(
            sourceIdea
              ? contentFromLegacyIdea({...sourceIdea, userId}, {
                  ...action.payload.content,
                  legacyIdeaId: sourceIdea.id,
                  createdAt: sourceIdea.createdAt,
                })
              : {
                  ...action.payload.content,
                  legacyIdeaId: action.payload.ideaId,
                }
          );
      await persistContentRecord(canonicalContent, userId, persistenceApi);
      return;
    }

    case 'DEMOTE_CONTENTS_TO_IDEAS': {
      const contentIds = action.payload.contentIds;
      const fetchedContents = await persistenceApi.fetchContentsByIds(userId, contentIds);
      const fetchedById = new Map(fetchedContents.map(content => [content.id, content]));
      const payloadById = new Map((action.payload.contents ?? []).map(content => [content.id, content]));
      const demoteContents = contentIds
        .map(contentId => fetchedById.get(contentId) ?? payloadById.get(contentId) ?? state.contents.find(content => content.id === contentId))
        .filter((content): content is db.Content => Boolean(content));

      await Promise.all(demoteContents.map(content => persistContentRecord(
        demoteContentToIdea(content),
        userId,
        persistenceApi,
      )));
      return;
    }

    case 'DELETE_IDEA': {
      const existing = findContentForLegacyIdea(state.contents, action.payload);
      if (existing) {
        await persistContentRecord(archiveCreation(existing), userId, persistenceApi);
      } else {
        await persistenceApi.deleteIdea(action.payload);
      }
      return;
    }

    case 'ADD_PROJETO':
    case 'UPDATE_PROJETO':
      await persistenceApi.saveProjeto({ ...action.payload, userId });
      await Promise.all([
        persistenceApi.saveProjetoEtapas(action.payload.etapas || []),
        persistenceApi.saveProjetoConteudos(action.payload.id, action.payload.contentIds || []),
        ...(action.type === 'ADD_PROJETO'
          ? (action.payload.livros ?? []).map(livro => persistenceApi.saveProjetoLivro({ ...livro, userId }))
          : []),
      ]);
      return;

    case 'ADD_PROJETO_ETAPA':
    case 'UPDATE_PROJETO_ETAPA':
      await persistenceApi.saveProjetoEtapa(action.payload.etapa);
      return;

    case 'DELETE_PROJETO_ETAPA':
      await persistenceApi.deleteProjetoEtapa(action.payload.etapaId);
      return;

    case 'DELETE_PROJETO':
      await persistenceApi.deleteProjeto(action.payload);
      return;

    case 'ADD_PILAR':
    case 'UPDATE_PILAR':
      await persistenceApi.savePilar({ ...action.payload, userId });
      if (action.payload.plataformas) {
        await persistenceApi.savePilarPlataformas(action.payload.id, action.payload.plataformas);
      }
      return;

    case 'DELETE_PILAR':
      await persistenceApi.clearPilarReferences(action.payload);
      await persistenceApi.deletePilar(action.payload);
      return;

    case 'ADD_SERIE':
    case 'UPDATE_SERIE': {
      // A série precisa existir antes das tabelas filhas (chaves estrangeiras).
      // Depois, cada tabela filha grava em paralelo; metas e acompanhamentos gravam o novo antes de apagar o antigo.
      await persistenceApi.saveSerie({ ...action.payload, userId });
      const serieJobs: Promise<void>[] = [];
      if (action.payload.pilarIds) {
        serieJobs.push(persistenceApi.saveSeriePilares(action.payload.id, action.payload.pilarIds));
      }
      if (action.payload.plataformas) {
        serieJobs.push(persistenceApi.saveSeriePlataformas(action.payload.id, action.payload.plataformas));
      }
      if (action.payload.acompanhamentos) {
        serieJobs.push(persistenceApi.saveSerieAcompanhamentos(action.payload.id, userId, action.payload.acompanhamentos));
      }
      if (action.payload.metasPorEscopo) {
        serieJobs.push(persistenceApi.saveSerieMetas(action.payload.id, userId, action.payload.metasPorEscopo));
      }
      await Promise.all(serieJobs);
      return;
    }

    case 'DELETE_SERIE':
      await persistenceApi.deleteSerie(action.payload);
      return;

    case 'ADD_TEMA':
      await persistenceApi.saveTema({ ...action.payload, userId });
      return;

    case 'UPDATE_TEMA':
      await persistenceApi.updateTema({ ...action.payload, userId });
      return;

    case 'DELETE_TEMA':
      await persistenceApi.deleteTema(action.payload);
      return;

    case 'MERGE_TEMA':
      await persistenceApi.mergeTemas(action.payload.origemId, action.payload.destinoId);
      return;

    case 'ADD_TEMPORADA':
    case 'UPDATE_TEMPORADA':
      await persistenceApi.saveTemporada({ ...action.payload, userId });
      return;

    case 'DELETE_TEMPORADA':
      await persistenceApi.deleteTemporada(action.payload);
      return;

    case 'ADD_CLUBE':
    case 'UPDATE_CLUBE':
      await persistenceApi.saveClube({ ...action.payload, userId });
      return;

    case 'DELETE_CLUBE': {
      const exclusivas = state.contents.filter(content => exclusivaDoClube(action.payload, content));
      await Promise.all(exclusivas.map(async content => {
        await persistenceApi.deleteClubeConteudosDoConteudo(content.id);
        await persistenceApi.deleteContent(content.id);
      }));
      await persistenceApi.deleteClube(action.payload);
      return;
    }

    case 'VINCULAR_CLUBE':
      await persistenceApi.saveClubeConteudos([{ ...action.payload, userId }]);
      return;

    case 'DESVINCULAR_CLUBE':
      await persistenceApi.deleteClubeConteudo(action.payload.clubeId, action.payload.contentId);
      return;

    case 'REORDENAR_CLUBE': {
      const pastaId = action.payload.pastaId ?? null;
      const ordenados = reordenarVinculos(state.clubeConteudos ?? [], action.payload.clubeId, action.payload.contentIds, pastaId)
        .filter(vinculo => vinculo.clubeId === action.payload.clubeId && (vinculo.pastaId ?? null) === pastaId)
        .map(vinculo => ({ ...vinculo, userId }));
      await persistenceApi.saveClubeConteudos(ordenados);
      return;
    }

    case 'MOVER_CONTEUDOS_CLUBE': {
      const antes = new Map((state.clubeConteudos ?? []).map(vinculo => [vinculo.id, vinculo]));
      const mudaram = moverConteudosDePasta(
        state.clubeConteudos ?? [],
        action.payload.clubeId,
        action.payload.contentIds,
        action.payload.pastaId,
      ).filter(vinculo => {
        const original = antes.get(vinculo.id);
        return original && ((original.pastaId ?? null) !== (vinculo.pastaId ?? null) || original.ordem !== vinculo.ordem);
      }).map(vinculo => ({ ...vinculo, userId }));
      await persistenceApi.saveClubeConteudos(mudaram);
      return;
    }

    case 'ADD_CLUBE_PASTA':
    case 'UPDATE_CLUBE_PASTA':
      await persistenceApi.saveClubePasta({ ...action.payload, userId });
      return;

    case 'DELETE_CLUBE_PASTA':
      await persistenceApi.deleteClubePasta(action.payload);
      return;

    case 'VINCULAR_SERIE_CLUBE':
    case 'ATUALIZAR_SERIE_CLUBE':
      await persistenceApi.saveClubeSeries([{ ...action.payload, userId }]);
      return;

    case 'DESVINCULAR_SERIE_CLUBE':
      await persistenceApi.deleteClubeSerie(action.payload.clubeId, action.payload.serieId);
      return;

    case 'ADD_CENARIO':
    case 'UPDATE_CENARIO':
      await persistenceApi.saveCenario({ ...action.payload, userId });
      return;

    case 'DELETE_CENARIO':
      await persistenceApi.deleteCenario(action.payload);
      return;

    case 'ADD_LOOK':
    case 'UPDATE_LOOK':
      await persistenceApi.saveLook({ ...action.payload, userId });
      return;

    case 'DELETE_LOOK':
      await persistenceApi.deleteLook(action.payload);
      return;

    case 'ADD_CONTENT_METRIC':
    case 'UPDATE_CONTENT_METRIC':
      await persistenceApi.saveContentMetric({ ...action.payload, userId });
      return;

    case 'DELETE_CONTENT_METRIC':
      await persistenceApi.deleteContentMetric(action.payload);
      return;

    case 'ADD_CONTA_METRICA':
    case 'UPDATE_CONTA_METRICA':
      await persistenceApi.saveContaMetrica({ ...action.payload, userId });
      return;

    case 'ADD_PERIODO_ANALISE':
    case 'UPDATE_PERIODO_ANALISE':
      await persistenceApi.savePeriodoAnalise({ ...action.payload, userId });
      return;

    case 'SAVE_PROJETO_LIVRO':
      await persistenceApi.saveProjetoLivro({ ...action.payload, userId }, action.atualizarExistente);
      return;

    case 'DELETE_PROJETO_LIVRO':
      await persistenceApi.deleteProjetoLivro(action.payload.projetoId, action.payload.livroId);
      return;

    case 'ADD_AGENDA_ITEM':
    case 'UPDATE_AGENDA_ITEM':
      // Ordem: livro da Biblioteca, livro do projeto e então o evento (chaves estrangeiras).
      if ('livroBibliotecaNovo' in action && action.livroBibliotecaNovo) {
        await persistenceApi.saveBibliotecaItem({ ...action.livroBibliotecaNovo, userId });
      }
      if ('livroNovo' in action && action.livroNovo) {
        await persistenceApi.saveProjetoLivro({ ...action.livroNovo, userId });
      }
      await persistenceApi.saveAgendaItem({ ...action.payload, userId });
      return;

    case 'DELETE_AGENDA_ITEM':
      await persistenceApi.deleteAgendaItem(action.payload);
      return;

    case 'SAVE_PROJECT_BOOK':
      if (action.livroBibliotecaNovo) {
        await persistenceApi.saveBibliotecaItem({ ...action.livroBibliotecaNovo, userId });
      }
      await persistenceApi.saveProjetoLivro({ ...action.payload, userId });
      return;

    case 'DELETE_PROJECT_BOOK':
      await persistenceApi.deleteProjetoLivro(action.payload.livroId);
      return;

    case 'CONVERT_POST_IT':
      // O conteúdo precisa existir antes do vínculo (chave estrangeira).
      await persistContentRecord(action.payload.content, userId, persistenceApi);
      await persistenceApi.savePlanejamentoPostIt({...action.payload.postIt, userId});
      return;

    case 'ADD_POST_IT':
      await persistenceApi.savePlanejamentoPostIt({ ...action.payload, userId });
      return;

    case 'UPDATE_POST_IT': {
      const origem = action.payload.origem === 'sugestao' ? 'manual' : action.payload.origem;
      await persistenceApi.savePlanejamentoPostIt({ ...action.payload, origem, userId });
      return;
    }

    case 'UPDATE_POST_ITS':
      await Promise.all(action.payload.map(item => {
        const origem = item.origem === 'sugestao' ? 'manual' : item.origem;
        return persistenceApi.savePlanejamentoPostIt({ ...item, origem, userId });
      }));
      return;

    case 'DELETE_POST_IT':
      await persistenceApi.deletePlanejamentoPostIt(action.payload);
      return;

    case 'DELETE_POST_ITS':
      await Promise.all(action.payload.map(id => persistenceApi.deletePlanejamentoPostIt(id)));
      return;

    case 'ADD_RECORDING_BLOCK':
      await persistenceApi.saveRecordingBlock({ ...action.payload, userId });
      if (action.payload.contents.length > 0) {
        try {
          await persistenceApi.saveRecordingBlockContents(action.payload.id, action.payload.contents);
        } catch (error) {
          try { await persistenceApi.deleteRecordingBlock(action.payload.id); } catch { /* Mantém o erro da gravação. */ }
          throw error;
        }
      }
      return;

    case 'UPDATE_RECORDING_BLOCK':
      await persistenceApi.saveRecordingBlock({ ...action.payload, userId });
      return;

    case 'UPDATE_BLOCK_CONTENTS':
      await persistenceApi.saveRecordingBlockContents(action.payload.blockId, action.payload.contents);
      return;

    case 'DELETE_RECORDING_BLOCK':
      await persistenceApi.deleteRecordingBlock(action.payload);
      return;

    case 'ADD_TEMPLATE':
    case 'UPDATE_TEMPLATE':
      await persistenceApi.saveTemplate({ ...action.payload, userId });
      return;

    case 'DELETE_TEMPLATE':
      await persistenceApi.deleteTemplate(action.payload);
      return;

    case 'UPDATE_DNA_VOZ':
      await persistenceApi.saveDnaVoz(action.payload, userId);
      return;

    case 'SET_PREFERENCE':
    case 'UPDATE_PREFERENCE':
      await persistenceApi.savePreference(action.payload.key, action.payload.value);
      return;

    case 'DELETE_PREFERENCE':
      await persistenceApi.deletePreference(action.payload);
      return;

    case 'SET_EDITORIAL':
      await persistenceApi.saveEditorial(action.payload);
      return;

    case 'SET_EDITORIAL_VISAO':
      await persistenceApi.saveEditorialVisao(action.payload);
      return;

    case 'ADD_GOLDEN_RULE':
    case 'UPDATE_GOLDEN_RULE':
      await persistenceApi.saveGoldenRule({ ...action.payload, userId });
      return;

    case 'DELETE_GOLDEN_RULE':
      await persistenceApi.deleteGoldenRule(action.payload);
      return;

    case 'ADD_PLATFORM':
    case 'UPDATE_PLATFORM':
      await persistenceApi.savePlatform({ ...action.payload, userId });
      return;

    case 'DELETE_PLATFORM':
      await persistenceApi.deletePlatform(action.payload);
      return;

    case 'DELETE_MULTIPLE_CONTENTS':
      await Promise.all(action.payload.map(async id => {
        await persistenceApi.deleteClubeConteudosDoConteudo(id);
        await persistenceApi.deleteContent(id);
      }));
      return;

    case 'SET_THEME':
      await persistenceApi.savePreference('theme', action.payload);
      return;

    case 'LOG_ENERGY':
    case 'SET_DATA':
    case 'SET_LOADED':
    case 'RESET_SESSION':
      return;

    default: {
      const exhaustiveCheck: never = action;
      return exhaustiveCheck;
    }
  }
}
