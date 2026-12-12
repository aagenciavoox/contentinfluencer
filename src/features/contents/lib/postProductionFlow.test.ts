import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import type {ContentPlataforma} from '../../../lib/databaseTypes.ts';
import {CONTENT_STATUS} from './contentPipeline.ts';
import {
  getCurrentPostProductionStep,
  getDefaultPostProductionTab,
  getPostProductionSteps,
  isPostProductionMode,
  type PostProductionContent,
} from './postProductionFlow.ts';

function makeContent(overrides: Partial<PostProductionContent> = {}): PostProductionContent {
  return {
    status: CONTENT_STATUS.ROTEIRO,
    edicaoConcluidaEm: null,
    postedAt: null,
    publishDate: null,
    writingMode: 'texto',
    plataformas: [],
    ...overrides,
  };
}

function scheduledPlatform(): ContentPlataforma {
  return {
    status: 'programada',
  } as Pick<ContentPlataforma, 'status'> as ContentPlataforma;
}

describe('postProductionFlow — video transitions', () => {
  it('stays outside post-production mode during Roteiro and Produção', () => {
    assert.equal(isPostProductionMode(makeContent({status: CONTENT_STATUS.ROTEIRO})), false);
    assert.equal(isPostProductionMode(makeContent({status: CONTENT_STATUS.PRODUCAO})), false);
  });

  it('treats Edição without edicaoConcluidaEm as em_edicao with default tab gestao', () => {
    const content = makeContent({
      status: CONTENT_STATUS.EDICAO,
      edicaoConcluidaEm: null,
    });

    assert.equal(isPostProductionMode(content), true);
    assert.equal(getCurrentPostProductionStep(content), 'em_edicao');
    assert.equal(getDefaultPostProductionTab(content), 'gestao');
    assert.deepEqual(getPostProductionSteps(content), [
      {id: 'em_edicao', label: 'Em edição', state: 'current'},
      {id: 'editado', label: 'Editado', state: 'upcoming'},
      {id: 'programado', label: 'Programado', state: 'upcoming'},
      {id: 'publicado', label: 'Publicado', state: 'upcoming'},
    ]);
  });

  it('treats Edição with edicaoConcluidaEm as editado with default tab publicacao', () => {
    const content = makeContent({
      status: CONTENT_STATUS.EDICAO,
      edicaoConcluidaEm: '2026-10-28T12:00:00.000Z',
    });

    assert.equal(isPostProductionMode(content), true);
    assert.equal(getCurrentPostProductionStep(content), 'editado');
    assert.equal(getDefaultPostProductionTab(content), 'publicacao');
    assert.deepEqual(getPostProductionSteps(content), [
      {id: 'em_edicao', label: 'Em edição', state: 'done'},
      {id: 'editado', label: 'Editado', state: 'current'},
      {id: 'programado', label: 'Programado', state: 'upcoming'},
      {id: 'publicado', label: 'Publicado', state: 'upcoming'},
    ]);
  });

  it('treats scheduled ready video as programado with default tab publicacao', () => {
    const content = makeContent({
      status: CONTENT_STATUS.EDICAO,
      edicaoConcluidaEm: '2026-10-28T12:00:00.000Z',
      plataformas: [scheduledPlatform()],
    });

    assert.equal(isPostProductionMode(content), true);
    assert.equal(getCurrentPostProductionStep(content), 'programado');
    assert.equal(getDefaultPostProductionTab(content), 'publicacao');
    assert.deepEqual(getPostProductionSteps(content), [
      {id: 'em_edicao', label: 'Em edição', state: 'done'},
      {id: 'editado', label: 'Editado', state: 'done'},
      {id: 'programado', label: 'Programado', state: 'current'},
      {id: 'publicado', label: 'Publicado', state: 'upcoming'},
    ]);
  });

  it('treats Publicado (status or postedAt) as publicado with default tab publicacao', () => {
    const byStatus = makeContent({
      status: CONTENT_STATUS.POSTADO,
      edicaoConcluidaEm: '2026-10-28T12:00:00.000Z',
    });
    const byPostedAt = makeContent({
      status: CONTENT_STATUS.ROTEIRO,
      postedAt: '2026-10-29T12:00:00.000Z',
    });

    for (const content of [byStatus, byPostedAt]) {
      assert.equal(isPostProductionMode(content), true);
      assert.equal(getCurrentPostProductionStep(content), 'publicado');
      assert.equal(getDefaultPostProductionTab(content), 'publicacao');
      assert.deepEqual(getPostProductionSteps(content), [
        {id: 'em_edicao', label: 'Em edição', state: 'done'},
        {id: 'editado', label: 'Editado', state: 'done'},
        {id: 'programado', label: 'Programado', state: 'done'},
        {id: 'publicado', label: 'Publicado', state: 'current'},
      ]);
    }
  });
});

describe('postProductionFlow — carousel transitions', () => {
  it('stays outside post-production mode in Produção without edicaoConcluidaEm', () => {
    const content = makeContent({
      status: CONTENT_STATUS.PRODUCAO,
      writingMode: 'carrossel',
      edicaoConcluidaEm: null,
    });

    assert.equal(isPostProductionMode(content), false);
  });

  it('enters post-production mode in Produção with edicaoConcluidaEm as Design pronto (3 steps)', () => {
    const content = makeContent({
      status: CONTENT_STATUS.PRODUCAO,
      writingMode: 'carrossel',
      edicaoConcluidaEm: '2026-10-28T12:00:00.000Z',
    });

    assert.equal(isPostProductionMode(content), true);
    assert.equal(getCurrentPostProductionStep(content), 'editado');
    assert.equal(getDefaultPostProductionTab(content), 'publicacao');
    assert.deepEqual(getPostProductionSteps(content), [
      {id: 'editado', label: 'Design pronto', state: 'current'},
      {id: 'programado', label: 'Programado', state: 'upcoming'},
      {id: 'publicado', label: 'Publicado', state: 'upcoming'},
    ]);
  });

  it('tracks Programado for carousel with 3 steps', () => {
    const content = makeContent({
      status: CONTENT_STATUS.PRODUCAO,
      writingMode: 'carrossel',
      edicaoConcluidaEm: '2026-10-28T12:00:00.000Z',
      plataformas: [scheduledPlatform()],
    });

    assert.equal(isPostProductionMode(content), true);
    assert.equal(getCurrentPostProductionStep(content), 'programado');
    assert.equal(getDefaultPostProductionTab(content), 'publicacao');
    assert.deepEqual(getPostProductionSteps(content), [
      {id: 'editado', label: 'Design pronto', state: 'done'},
      {id: 'programado', label: 'Programado', state: 'current'},
      {id: 'publicado', label: 'Publicado', state: 'upcoming'},
    ]);
  });

  it('tracks Publicado for carousel with 3 steps', () => {
    const content = makeContent({
      status: CONTENT_STATUS.POSTADO,
      writingMode: 'carrossel',
      edicaoConcluidaEm: '2026-10-28T12:00:00.000Z',
      postedAt: '2026-10-30T12:00:00.000Z',
    });

    assert.equal(isPostProductionMode(content), true);
    assert.equal(getCurrentPostProductionStep(content), 'publicado');
    assert.equal(getDefaultPostProductionTab(content), 'publicacao');
    assert.deepEqual(getPostProductionSteps(content), [
      {id: 'editado', label: 'Design pronto', state: 'done'},
      {id: 'programado', label: 'Programado', state: 'done'},
      {id: 'publicado', label: 'Publicado', state: 'current'},
    ]);
  });
});
