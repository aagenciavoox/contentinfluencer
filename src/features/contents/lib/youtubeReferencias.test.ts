import assert from 'node:assert/strict';
import {
  extractOrderedReferenceIdsFromHtml,
  extractYoutubeVideoId,
  isScriptReferenceNote,
  mergeScriptNotesWithReferences,
  orderReferencesByHtml,
  parseReferenceLinks,
  readYoutubeReferencias,
  resolveReferencePreview,
  splitScriptCommentsAndReferences,
} from './youtubeReferencias.ts';

// parseReferenceLinks
assert.deepEqual(
  parseReferenceLinks('https://i.pinimg.com/564x/aa/bb.jpg'),
  ['https://i.pinimg.com/564x/aa/bb.jpg'],
);

assert.deepEqual(
  parseReferenceLinks('https://exemplo.com/1.jpg,\nwww.exemplo.com/2.png)\nhttps://exemplo.com/1.jpg'),
  ['https://exemplo.com/1.jpg', 'https://www.exemplo.com/2.png'],
);

assert.deepEqual(
  parseReferenceLinks('javascript:alert(1) data:text/html,hi texto_solto https://ok.com/capa.webp'),
  ['https://ok.com/capa.webp'],
);

assert.deepEqual(parseReferenceLinks('   \n  '), []);

// extractYoutubeVideoId
assert.equal(extractYoutubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
assert.equal(extractYoutubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=12'), 'dQw4w9WgXcQ');
assert.equal(extractYoutubeVideoId('https://www.youtube.com/shorts/AbCdEf12345'), 'AbCdEf12345');
assert.equal(extractYoutubeVideoId('https://www.youtube.com/embed/AbCdEf12345'), 'AbCdEf12345');
assert.equal(extractYoutubeVideoId('https://exemplo.com/watch?v=dQw4w9WgXcQ'), null);

// resolveReferencePreview
const yt = resolveReferencePreview('https://youtu.be/dQw4w9WgXcQ');
assert.equal(yt.kind, 'youtube');
assert.equal(yt.previewUrl, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');

const img = resolveReferencePreview('https://i.pinimg.com/originals/12/34.jpg');
assert.equal(img.kind, 'image');
assert.equal(img.previewUrl, 'https://i.pinimg.com/originals/12/34.jpg');

const page = resolveReferencePreview('https://www.tiktok.com/@autor/video/12345');
assert.equal(page.kind, 'link');
assert.equal(page.previewUrl, null);
assert.equal(page.domain, 'tiktok.com');

// extractOrderedReferenceIdsFromHtml & orderReferencesByHtml
const html = '<p>Primeiro <span data-ref-id="r2">trecho dois</span> e <span data-ref-id="r1">trecho um</span> e de novo <span data-ref-id="r2">repetido</span>.</p>';
assert.deepEqual(extractOrderedReferenceIdsFromHtml(html), ['r2', 'r1']);

const ordered = orderReferencesByHtml(
  [
    { id: 'r1', trecho: 'trecho um', links: ['https://exemplo.com/1.jpg'] },
    { id: 'r3', trecho: 'sem ancora', links: ['https://exemplo.com/3.jpg'] },
    { id: 'r2', trecho: 'trecho dois', links: ['https://exemplo.com/2.jpg'] },
  ],
  html,
);
assert.deepEqual(ordered.map(item => item.id), ['r2', 'r1', 'r3']);

// readYoutubeReferencias
let seq = 0;
const refs = readYoutubeReferencias(
  [
    { id: 'r1', trecho: 'frase', links: ['https://a.com/1.jpg', ' https://a.com/1.jpg ', ''], nota: '  zoom  ' },
    { id: '', trecho: 'só nota', links: [], nota: 'b-roll' },
    { id: 'vazio', trecho: 'nada', links: [], nota: '   ' },
    null,
  ],
  () => `gen-${++seq}`,
);
assert.deepEqual(refs, [
  { id: 'r1', trecho: 'frase', links: ['https://a.com/1.jpg'], nota: 'zoom' },
  { id: 'gen-1', trecho: 'só nota', links: [], nota: 'b-roll' },
]);

// splitScriptCommentsAndReferences & mergeScriptNotesWithReferences
const mixedNotes = [
  {
    id: 'c1',
    text: 'olá',
    selection: { from: 1, to: 4 },
    comment: 'rever frase',
    color: 'yellow',
    createdAt: '2026-12-01T10:00:00.000Z',
    authorName: 'Anne',
  },
  {
    id: 'ref-1',
    kind: 'reference' as const,
    text: 'capa antiga',
    selection: { from: 5, to: 16 },
    comment: '2s',
    links: ['https://exemplo.com/capa.jpg'],
    color: 'var(--brand-accent)',
    createdAt: '2026-12-02T10:00:00.000Z',
    authorName: 'Anne',
  },
];

assert.equal(isScriptReferenceNote(mixedNotes[0]), false);
assert.equal(isScriptReferenceNote(mixedNotes[1]), true);

const split = splitScriptCommentsAndReferences(mixedNotes, [
  {
    id: 'b1',
    nome: 'Abertura',
    roteiro: '<p>Oi</p>',
    referencias: 'trilha calma',
    referenciasItens: [
      { id: 'ref-1', trecho: 'duplicado', links: ['https://nao-deve-sobrescrever.jpg'] },
      { id: 'ref-legacy', trecho: 'fundo', links: ['https://exemplo.com/fundo.jpg'], nota: 'lento' },
    ],
  },
]);
assert.equal(split.comments.length, 1);
assert.equal(split.comments[0]?.id, 'c1');
assert.deepEqual(split.references, [
  { id: 'ref-1', trecho: 'capa antiga', links: ['https://exemplo.com/capa.jpg'], nota: '2s' },
  { id: 'ref-legacy', trecho: 'fundo', links: ['https://exemplo.com/fundo.jpg'], nota: 'lento' },
]);
assert.equal(split.legacyBlockNotes, 'Abertura: trilha calma');

const merged = mergeScriptNotesWithReferences(
  mixedNotes,
  [
    { id: 'ref-1', trecho: 'capa antiga', links: ['https://exemplo.com/capa.jpg', 'https://exemplo.com/capa2.jpg'], nota: '3s' },
    { id: 'ref-2', trecho: 'novo trecho', links: ['https://exemplo.com/nova.png'] },
  ],
  'Anne',
);
assert.equal(merged.length, 3);
assert.equal(merged[0]?.id, 'c1');
assert.equal(merged[1]?.createdAt, '2026-12-02T10:00:00.000Z');
assert.deepEqual(merged[1]?.links, ['https://exemplo.com/capa.jpg', 'https://exemplo.com/capa2.jpg']);
assert.equal(merged[2]?.kind, 'reference');
assert.equal(merged[2]?.authorName, 'Anne');

console.log('ok - youtubeReferencias');
