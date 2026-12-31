import assert from 'node:assert/strict';
import {
  buildFolbitRatingFromCriaki,
  formatAudioDurationLabel,
  isBibliographicType,
  mapFolbitEditionToCreateForm,
  mapFolbitWorkOnlyToCreateForm,
  type FolbitCatalogEdition,
  type FolbitCatalogWorkDetail,
} from './folbitCatalogMap.ts';

// 1. Apenas tipos bibliográficos (livro, quadrinho, manga) integram com Folbit
assert.equal(isBibliographicType('livro'), true);
assert.equal(isBibliographicType('quadrinho'), true);
assert.equal(isBibliographicType('manga'), true);
assert.equal(isBibliographicType('filme'), false);
assert.equal(isBibliographicType('série'), false);
assert.equal(isBibliographicType('anime'), false);
assert.equal(isBibliographicType('outro'), false);

// 2. Edição física: preenche metadados, preserva IDs externos separados e Thema+ARCO estruturados
const physicalEdition: FolbitCatalogEdition = {
  work_id: 'fb_wrk_duna',
  edition_id: 'fb_edn_duna_phys',
  item_type: 'livro',
  title: 'Duna',
  subtitle: null,
  authors: [
    { name: 'Frank Herbert', role: 'author' },
    { name: 'Maria do Carmo Zanini', role: 'translator' },
  ],
  cover: {
    asset_id: 'cov_1',
    url: 'https://cdn.folbit.example/duna.webp',
    url_type: 'public_stable',
    expires_at: null,
  },
  isbn13: '9788576573135',
  publisher: 'Aleph',
  publication_year: 2017,
  language: 'pt-BR',
  format: 'physical',
  pages: 680,
  audio_duration_seconds: null,
  series: { name: 'Crônicas de Duna', volume: '1' },
  classifications: [
    { scheme: 'thema', code: 'FL', label: 'Ficção científica', version: '1.5', source_level: 'work', is_primary: true },
    { scheme: 'arco', code: 'ARCO-1', label: 'Épico', version: '2026.1', source_level: 'edition' },
  ],
};

const mappedPhysical = mapFolbitEditionToCreateForm(physicalEdition);
assert.equal(mappedPhysical.titulo, 'Duna');
assert.equal(mappedPhysical.autor, 'Frank Herbert');
assert.equal(mappedPhysical.traducao, 'Maria do Carmo Zanini');
assert.equal(mappedPhysical.isbn, '9788576573135');
assert.equal(mappedPhysical.serieColecao, 'Crônicas de Duna');
assert.equal(mappedPhysical.volumeSerie, '1');
assert.equal(mappedPhysical.totalPaginas, 680);
assert.equal(mappedPhysical.formatoLeitura, 'physical');
assert.equal(mappedPhysical.folbitVinculo.externalWorkId, 'fb_wrk_duna');
assert.equal(mappedPhysical.folbitVinculo.externalEditionId, 'fb_edn_duna_phys');
assert.equal(mappedPhysical.classificacoesBibliograficas.length, 2);

// 3. Audiobook: nunca inventa totalPaginas, preserva duração em segundos
const audioEdition: FolbitCatalogEdition = {
  ...physicalEdition,
  edition_id: 'fb_edn_duna_audio',
  format: 'audiobook',
  pages: null,
  audio_duration_seconds: 75600,
};
const mappedAudio = mapFolbitEditionToCreateForm(audioEdition);
assert.equal(mappedAudio.formatoLeitura, 'audiobook');
assert.equal(mappedAudio.totalPaginas, null);
assert.equal(mappedAudio.duracao, '75600');
assert.equal(formatAudioDurationLabel(75600), '21h');

// 4. Vínculo apenas à obra (sem edição escolhida): externalEditionId = null e formatoLeitura = null
const workOnly: FolbitCatalogWorkDetail = {
  work_id: 'fb_wrk_duna',
  title: 'Duna',
  authors: [{ name: 'Frank Herbert', role: 'author' }],
  series: { name: 'Crônicas de Duna', volume: '1' },
  classifications: physicalEdition.classifications,
  editions: [physicalEdition, audioEdition],
};
const mappedWork = mapFolbitWorkOnlyToCreateForm(workOnly);
assert.equal(mappedWork.folbitVinculo.externalWorkId, 'fb_wrk_duna');
assert.equal(mappedWork.folbitVinculo.externalEditionId, null);
assert.equal(mappedWork.formatoLeitura, null);
assert.equal(mappedWork.isbn, '');

// 5. Avaliação literária de 6 critérios preservando 0 vs null e compatibilidade rating_legacy 1..5
const zeroCriteria = buildFolbitRatingFromCriaki({
  avaliacaoCriterios: { personagens: 0, escrita: 0 },
  avaliacao: null,
  updatedAt: '2026-10-18T10:00:00-03:00',
});
assert.equal(zeroCriteria.rating_method, 'criteria');
assert.equal(zeroCriteria.rating_criteria.personagens, 0);
assert.equal(zeroCriteria.rating_criteria.plot, null);
assert.equal(zeroCriteria.rating_mean, 0);
assert.equal(zeroCriteria.rating_legacy, null); // compatível com escala 1..5

const partialCriteria = buildFolbitRatingFromCriaki({
  avaliacaoCriterios: { personagens: 4.5, escrita: 5, cenario: 5, divertimento: 0, envolvimento: 4 },
  updatedAt: '2026-10-18T10:00:00-03:00',
});
assert.equal(partialCriteria.rating_mean, 3.7);
assert.equal(partialCriteria.rating_legacy, 4);

const directLegacy = buildFolbitRatingFromCriaki({ avaliacao: 5, updatedAt: '2026-10-18T10:00:00-03:00' });
assert.equal(directLegacy.rating_method, 'direct');
assert.equal(directLegacy.rating_mean, null);
assert.equal(directLegacy.rating_legacy, 5);
assert.equal(directLegacy.rating_criteria.escrita, null);

const noRating = buildFolbitRatingFromCriaki({});
assert.equal(noRating.rating_method, 'none');
assert.equal(noRating.rating_mean, null);
assert.equal(noRating.rating_legacy, null);

console.log('folbitCatalogMap.test.ts: all assertions passed');
