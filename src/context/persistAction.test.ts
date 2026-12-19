import assert from 'node:assert/strict';
import { DEFAULT_EDITORIAL_SETTINGS } from '../features/editorial/lib/editorialSettings.ts';
import type { AppState } from '../app/providers/appState.ts';
import type { Content, ProjetoLivro } from '../lib/database.ts';
import { persistAction, persistContentRecord, type PersistenceApi } from './persistAction.ts';

function createMockApi(contentsById: Content[] = []) {
  const calls: Array<{ name: keyof PersistenceApi; args: unknown[] }> = [];
  const record = <K extends keyof PersistenceApi>(name: K) =>
    (...args: unknown[]) => {
      calls.push({ name, args });
      return Promise.resolve();
    };

  const api: PersistenceApi = {
    saveDnaVoz: record('saveDnaVoz'),
    saveContent: record('saveContent'),
    saveContentPlataformas: record('saveContentPlataformas'),
    saveBookProgress: record('saveBookProgress'),
    saveBibliotecaItem: record('saveBibliotecaItem'),
    saveItemGeneros: record('saveItemGeneros'),
    deleteBibliotecaItem: record('deleteBibliotecaItem'),
    saveAnotacao: record('saveAnotacao'),
    deleteAnotacao: record('deleteAnotacao'),
    deleteContent: record('deleteContent'),
    fetchContentsByIds: async (_userId: string, ids: readonly string[]) => {
      calls.push({ name: 'fetchContentsByIds', args: [ids] });
      return contentsById.filter(content => ids.includes(content.id));
    },
    saveIdea: record('saveIdea'),
    deleteIdea: record('deleteIdea'),
    saveProjeto: record('saveProjeto'),
    saveProjetoEtapa: record('saveProjetoEtapa'),
    saveProjetoEtapas: record('saveProjetoEtapas'),
    saveProjetoConteudos: record('saveProjetoConteudos'),
    saveProjetoLivro: record('saveProjetoLivro'),
    deleteProjetoLivro: record('deleteProjetoLivro'),
    deleteProjetoEtapa: record('deleteProjetoEtapa'),
    deleteProjeto: record('deleteProjeto'),
    savePilar: record('savePilar'),
    savePilarPlataformas: record('savePilarPlataformas'),
    clearPilarReferences: record('clearPilarReferences'),
    deletePilar: record('deletePilar'),
    saveSerie: record('saveSerie'),
    saveSeriePilares: record('saveSeriePilares'),
    saveSeriePlataformas: record('saveSeriePlataformas'),
    saveSerieAcompanhamentos: record('saveSerieAcompanhamentos'),
    saveSerieMetas: record('saveSerieMetas'),
    deleteSerie: record('deleteSerie'),
    saveTema: record('saveTema'),
    updateTema: record('updateTema'),
    deleteTema: record('deleteTema'),
    mergeTemas: async (...args: unknown[]) => {
      calls.push({ name: 'mergeTemas', args });
      return 0;
    },
    saveTemporada: record('saveTemporada'),
    deleteTemporada: record('deleteTemporada'),
    saveClube: record('saveClube'),
    saveClubePasta: record('saveClubePasta'),
    deleteClubePasta: record('deleteClubePasta'),
    saveClubeSeries: record('saveClubeSeries'),
    deleteClubeSerie: record('deleteClubeSerie'),
    deleteClube: record('deleteClube'),
    saveClubeConteudos: record('saveClubeConteudos'),
    deleteClubeConteudo: record('deleteClubeConteudo'),
    deleteClubeConteudosDoConteudo: record('deleteClubeConteudosDoConteudo'),
    saveContentTemas: record('saveContentTemas'),
    saveCenario: record('saveCenario'),
    deleteCenario: record('deleteCenario'),
    saveLook: record('saveLook'),
    deleteLook: record('deleteLook'),
    saveContentMetric: record('saveContentMetric'),
    deleteContentMetric: record('deleteContentMetric'),
    saveContaMetrica: record('saveContaMetrica'),
    savePeriodoAnalise: record('savePeriodoAnalise'),
    saveAgendaItem: record('saveAgendaItem'),
    deleteAgendaItem: record('deleteAgendaItem'),
    savePlanejamentoPostIt: record('savePlanejamentoPostIt'),
    deletePlanejamentoPostIt: record('deletePlanejamentoPostIt'),
    saveRecordingBlock: record('saveRecordingBlock'),
    saveRecordingBlockContents: record('saveRecordingBlockContents'),
    deleteRecordingBlock: record('deleteRecordingBlock'),
    saveTemplate: record('saveTemplate'),
    deleteTemplate: record('deleteTemplate'),
    savePreference: record('savePreference'),
    deletePreference: record('deletePreference'),
    saveEditorial: record('saveEditorial'),
    saveEditorialVisao: record('saveEditorialVisao'),
    saveGoldenRule: record('saveGoldenRule'),
    deleteGoldenRule: record('deleteGoldenRule'),
    savePlatform: record('savePlatform'),
    deletePlatform: record('deletePlatform'),
    moverEpisodios: record('moverEpisodios'),
  };

  return { api, calls };
}

function createState(overrides: Partial<AppState> = {}): AppState {
  return {
    platforms: [],
    preferences: {},
    dnaVoz: null,
    pilares: [],
    series: [],
    temas: [],
    temporadas: [],
    clubes: [],
    clubeConteudos: [],
    clubePastas: [],
    clubeSeries: [],
    cenarios: [],
    looks: [],
    bibliotecaGeneros: [],
    bibliotecaItems: [],
    contents: [],
    ideas: [],
    projetos: [],
    recordingBlocks: [],
    templates: [],
    agendaItems: [],
    postIts: [],
    goldenRules: [],
    contentMetrics: [],
    contasMetricas: [],
    periodosAnalise: [],
    postingTimeEntries: [],
    editorial: DEFAULT_EDITORIAL_SETTINGS,
    editorialVisao: null,
    theme: 'light',
    isLoaded: true,
    ...overrides,
  };
}

function createContent(overrides: Partial<Content> = {}): Content {
  return {
    id: 'content-1',
    userId: 'user-1',
    title: 'Conteúdo teste',
    status: 'Ideia',
    slotType: null,
    seriesId: null,
    pilarId: null,
    lookId: null,
    cenarioId: null,
    bibliotecaItemId: null,
    formatoVisual: null,
    energiaNecessaria: null,
    funcao: null,
    funcaoOrigem: null,
    classificacaoCongeladaEm: null,
    contaNaGrade: true,
    publishDate: null,
    publishDateEnabled: false,
    recordingDate: null,
    recordingDateEnabled: false,
    link: null,
    script: null,
    scriptNotes: [],
    tags: [],
    notes: null,
    referencias: null,
    createdAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-01T00:00:00.000Z',
    deletedAt: null,
    plataformas: [],
    ...overrides,
  };
}

async function testPersistContentRecordUsesContentAndPlatforms() {
  const { api, calls } = createMockApi();
  const content = createContent({
    plataformas: [{
      id: 'platform-row',
      contentId: 'content-1',
      platformId: 'Instagram',
      legenda: 'Legenda',
      hashtags: '#a',
      publishDate: null,
      publishDateEnabled: false,
    }],
  });

  await persistContentRecord(content, 'user-99', api);

  assert.deepEqual(calls.map(call => call.name), ['saveContent', 'saveContentPlataformas']);
  assert.equal((calls[0]?.args[0] as Content & { userId: string }).userId, 'user-99');
  assert.equal(calls[1]?.args[0], 'content-1');
}

async function testPersistActionPromoteIdeaUsesStableCanonicalContentId() {
  const { api, calls } = createMockApi();
  const canonicalId = '11111111-1111-4111-8111-111111111111';
  const content = createContent({ id: canonicalId });
  const state = createState({
    ideas: [{
      id: 'idea-1',
      userId: 'user-1',
      title: 'Ideia',
      notes: null,
      text: 'Ideia',
      pilarId: null,
      seriesId: null,
      origemId: null,
      promotedToContentId: null,
      demotedFromContentId: null,
      archived: false,
      createdAt: '2026-05-01T00:00:00.000Z',
    }],
  });

  await persistAction({
    action: {
      type: 'PROMOTE_IDEA',
      payload: {
        ideaId: 'idea-1',
        contentId: canonicalId,
        content,
      },
    },
    userId: 'user-1',
    state,
    api,
  });

  assert.deepEqual(calls.map(call => call.name), ['saveContent', 'saveContentPlataformas', 'saveContentTemas']);
  const savedContent = calls[0]?.args[0] as Content;
  assert.equal(savedContent.id, canonicalId);
  assert.equal(savedContent.legacyIdeaId, 'idea-1');
  assert.equal(savedContent.status, 'Roteiro');
}

async function testPersistActionDemoteContentKeepsStableId() {
  const content = createContent({ id: 'content-linked', title: 'Roteiro editado', notes: 'corpo das observações' });
  const { api, calls } = createMockApi([content]);
  const state = createState({
    contents: [content],
    ideas: [{
      id: 'idea-1',
      userId: 'user-1',
      title: 'Ideia original',
      notes: null,
      text: 'Ideia original',
      pilarId: null,
      seriesId: null,
      origemId: null,
      promotedToContentId: 'content-linked',
      demotedFromContentId: null,
      archived: true,
      createdAt: '2026-05-01T00:00:00.000Z',
    }],
  });

  await persistAction({
    action: {
      type: 'DEMOTE_CONTENTS_TO_IDEAS',
      payload: { contentIds: ['content-linked'] },
    },
    userId: 'user-1',
    state,
    api,
  });

  assert.deepEqual(calls.map(call => call.name), [
    'fetchContentsByIds',
    'saveContent',
    'saveContentPlataformas',
  ]);
  const savedContent = calls.find(call => call.name === 'saveContent')?.args[0] as Content;
  assert.equal(savedContent.id, 'content-linked');
  assert.equal(savedContent.status, 'Ideia');
  assert.equal(savedContent.title, 'Roteiro editado');
  assert.equal(calls.some(call => call.name === 'deleteContent'), false);
  assert.equal(calls.some(call => call.name === 'saveIdea'), false);
}

async function testPersistActionDemoteUnlinkedContentRemainsContent() {
  const content = createContent({ id: 'content-new', title: 'Só roteiro', notes: 'Sem ideia anterior' });
  const { api, calls } = createMockApi([content]);
  const state = createState({ contents: [content], ideas: [] });

  await persistAction({
    action: {
      type: 'DEMOTE_CONTENTS_TO_IDEAS',
      payload: { contentIds: ['content-new'] },
    },
    userId: 'user-1',
    state,
    api,
  });

  assert.deepEqual(calls.map(call => call.name), [
    'fetchContentsByIds',
    'saveContent',
    'saveContentPlataformas',
  ]);
  const savedContent = calls.find(call => call.name === 'saveContent')?.args[0] as Content;
  assert.equal(savedContent.id, 'content-new');
  assert.equal(savedContent.status, 'Ideia');
  assert.equal(calls.some(call => call.name === 'saveIdea'), false);
}

async function testPersistActionAdaptsLegacyAddIdeaToContent() {
  const {api, calls} = createMockApi();
  const state = createState();

  await persistAction({
    action: {
      type: 'ADD_IDEA',
      payload: {
        id: 'idea-new',
        canonicalContentId: '22222222-2222-4222-8222-222222222222',
        userId: '',
        title: 'Gancho novo',
        notes: 'Desenvolver depois',
        text: 'Gancho novo',
        pilarId: null,
        seriesId: null,
        origemId: null,
        promotedToContentId: null,
        demotedFromContentId: null,
        archived: false,
        createdAt: '2026-05-01T00:00:00.000Z',
      },
    },
    userId: 'user-1',
    state,
    api,
  });

  assert.deepEqual(calls.map(call => call.name), ['saveContent', 'saveContentPlataformas', 'saveContentTemas']);
  const savedContent = calls[0]?.args[0] as Content;
  assert.equal(savedContent.id, '22222222-2222-4222-8222-222222222222');
  assert.equal(savedContent.legacyIdeaId, 'idea-new');
  assert.equal(savedContent.status, 'Ideia');
  assert.equal(calls.some(call => call.name === 'saveIdea'), false);
}

async function testPersistActionWritesLooksAndCenarios() {
  const { api, calls } = createMockApi();
  const state = createState();

  await persistAction({
    action: {
      type: 'ADD_LOOK',
      payload: {
        id: 'look-1',
        userId: 'user-1',
        numero: 1,
        descricao: 'Look principal',
        cenarioId: null,
        ativo: true,
        createdAt: '2026-05-01T00:00:00.000Z',
      },
    },
    userId: 'user-1',
    state,
    api,
  });

  await persistAction({
    action: {
      type: 'ADD_CENARIO',
      payload: {
        id: 'cenario-1',
        userId: 'user-1',
        nome: 'Estúdio',
        descricao: 'Fundo claro',
        tempoSetupMinutos: 5,
        ativo: true,
        createdAt: '2026-05-01T00:00:00.000Z',
      },
    },
    userId: 'user-1',
    state,
    api,
  });

  assert.deepEqual(calls.map(call => call.name), ['saveLook', 'saveCenario']);
}

async function testTemaPersisteForaDaSerie() {
  const { api, calls } = createMockApi();
  const state = createState();
  const content = createContent({
    seriesId: 'serie-1',
    temaIds: ['tema-halloween'],
  });

  await persistContentRecord(content, 'user-1', api);
  await persistAction({
    action: {
      type: 'ADD_TEMA',
      payload: {
        id: 'tema-halloween',
        userId: 'user-1',
        nome: 'Halloween',
        createdAt: '2026-10-04T12:00:00.000Z',
      },
    },
    userId: 'user-1',
    state,
    api,
  });

  assert.deepEqual(calls.map(call => call.name), [
    'saveContent',
    'saveContentPlataformas',
    'saveContentTemas',
    'saveTema',
  ]);
  assert.deepEqual(calls.find(call => call.name === 'saveContentTemas')?.args, [
    'content-1',
    ['tema-halloween'],
  ]);
  assert.equal(calls.some(call => call.name === 'saveSerie'), false);
  assert.equal((calls.find(call => call.name === 'saveContent')?.args[0] as Content).seriesId, 'serie-1');
}

async function testTemaClaroEscuroFicaSalvo() {
  const { api, calls } = createMockApi();

  await persistAction({
    action: { type: 'SET_THEME', payload: 'dark' },
    userId: 'user-1',
    state: createState(),
    api,
  });

  assert.deepEqual(calls, [{ name: 'savePreference', args: ['theme', 'dark'] }]);
}

async function testAlteracoesEmUmLivroDoProjeto() {
  const { api, calls } = createMockApi();
  const livro: ProjetoLivro = {
    id: 'livro-1', projetoId: 'projeto-1', userId: '', nome: 'Duna',
    bibliotecaItemId: 'biblioteca-1', createdAt: '2026-12-05T00:00:00.000Z',
    totalPaginas: 600, metaPaginasDia: 30, dataInicio: '2026-12-05', dataFim: '2026-12-24',
  };
  const context = { userId: 'user-1', state: createState(), api };

  await persistAction({ ...context, action: { type: 'SAVE_PROJETO_LIVRO', payload: livro, atualizarExistente: false } });
  await persistAction({ ...context, action: {
    type: 'SAVE_PROJETO_LIVRO', payload: { ...livro, metaPaginasDia: null }, atualizarExistente: true,
  } });
  await persistAction({ ...context, action: {
    type: 'DELETE_PROJETO_LIVRO', payload: { projetoId: livro.projetoId, livroId: livro.id },
  } });

  assert.deepEqual(calls, [
    { name: 'saveProjetoLivro', args: [{ ...livro, userId: 'user-1' }, false] },
    { name: 'saveProjetoLivro', args: [{ ...livro, userId: 'user-1', metaPaginasDia: null }, true] },
    { name: 'deleteProjetoLivro', args: [livro.projetoId, livro.id] },
  ]);
}

async function testSalvarProgresso() {
  const { api, calls } = createMockApi();
  const payload = { id: 'livro', paginasLidas: 70, totalPaginas: 200, percentualLido: 35, updatedAt: '2026-12-18T12:00:00Z' };
  const action = { type: 'UPDATE_BOOK_PROGRESS' as const, payload };
  await persistAction({ action, userId: 'user-1', state: createState(), api });
  assert.deepEqual(calls, [{ name: 'saveBookProgress', args: ['user-1', payload] }]);
  api.saveBookProgress = async () => { throw new Error('sem conexão'); };
  await assert.rejects(persistAction({ action, userId: 'user-1', state: createState(), api }), /sem conexão/);
}

const tests: Array<[string, () => Promise<void>]> = [
  ['progresso não regrava ficha ou gêneros e propaga falhas', testSalvarProgresso],
  ['persistContentRecord saves content and platforms together', testPersistContentRecordUsesContentAndPlatforms],
  ['persistAction promotes an idea with a stable canonical content id', testPersistActionPromoteIdeaUsesStableCanonicalContentId],
  ['persistAction demotes content by updating its canonical status', testPersistActionDemoteContentKeepsStableId],
  ['persistAction keeps unlinked demoted content in contents', testPersistActionDemoteUnlinkedContentRemainsContent],
  ['persistAction adapts ADD_IDEA to a canonical content write', testPersistActionAdaptsLegacyAddIdeaToContent],
  ['persistAction persists looks and cenarios through the unified adapter', testPersistActionWritesLooksAndCenarios],
  ['tema de roteiro persiste sem virar série', testTemaPersisteForaDaSerie],
  ['modo claro/escuro fica salvo nas preferências', testTemaClaroEscuroFicaSalvo],
  ['plano de leitura persiste por livro e desvincula pelo projeto', testAlteracoesEmUmLivroDoProjeto],
];

for (const [name, fn] of tests) {
  await fn();
  console.log(`ok - ${name}`);
}

// Conteúdo e vínculo mudam em uma única ação; a gravação respeita a dependência.
{
  const {createEmptyPostIt, transformPostIt} = await import('../features/planejamento/lib/postIt.ts');
  const original = createEmptyPostIt({id:'pauta-conversao', texto:'Pauta real', date:'2026-10-31'});
  const result = transformPostIt({postIt:original, contents:[], target:'ideia'});
  assert.ok(result.ok);
  if (result.ok) {
    const {api,calls} = createMockApi();
    await persistAction({action:{type:'CONVERT_POST_IT',payload:{content:result.content,postIt:result.postIt}},userId:'user-1',state:createState({postIts:[original]}),api});
    const names = calls.map(call => call.name);
    assert.equal(names[names.length-1], 'savePlanejamentoPostIt');
    assert.ok(names.indexOf('saveContent') < names.indexOf('savePlanejamentoPostIt'));
    assert.equal((calls[calls.length-1].args[0] as typeof result.postIt).contentId,result.content.id);
    const failing = createMockApi();
    failing.api.saveContent = async () => {throw new Error('falha de conteúdo');};
    await assert.rejects(persistAction({action:{type:'CONVERT_POST_IT',payload:{content:result.content,postIt:result.postIt}},userId:'user-1',state:createState({postIts:[original]}),api:failing.api}), /falha de conteúdo/);
    assert.equal(failing.calls.some(call => call.name === 'savePlanejamentoPostIt'), false, 'não grava vínculo com conteúdo ausente');
  }
  console.log('ok - conversão persiste conteúdo antes do vínculo e interrompe em falha');
}
