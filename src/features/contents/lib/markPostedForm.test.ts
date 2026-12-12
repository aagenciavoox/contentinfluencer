import assert from 'node:assert/strict';
import test from 'node:test';
import type { Content, ContentPlataforma } from '../../../lib/databaseTypes';
import {
  applyDatetimeToAllRows,
  nowLocalDateTime,
  resolveSharedDatetime,
  rowsShareSameDatetime,
  seedMarkPostedRows,
  type MarkPostedRow,
} from './markPostedForm.ts';

function makePlataforma(overrides: Partial<ContentPlataforma> = {}): ContentPlataforma {
  return {
    id: 'cp-1',
    contentId: 'c-1',
    platformId: 'plat-ig',
    legenda: '',
    hashtags: '',
    publishDate: null,
    publishTime: null,
    postUrl: null,
    ...overrides,
  };
}

function makeContent(
  overrides: Partial<Pick<Content, 'plataformas' | 'publishDate' | 'publishTime' | 'link'>> = {},
): Pick<Content, 'plataformas' | 'publishDate' | 'publishTime' | 'link'> {
  return {
    plataformas: [],
    publishDate: null,
    publishTime: null,
    link: null,
    ...overrides,
  };
}

const platformNames: Record<string, string> = {
  'plat-ig': 'Instagram',
  'plat-tt': 'TikTok',
  'plat-yt': 'YouTube',
};

const nameOf = (platformId: string) => platformNames[platformId] ?? platformId;

test('rowsShareSameDatetime identifica quando contas compartilham data e hora', () => {
  const baseRows: MarkPostedRow[] = [
    { id: 'ig', label: 'Instagram', realizadaData: '2026-12-07', realizadaHora: '18:00', postUrl: 'https://ig.test/1' },
    { id: 'tt', label: 'TikTok', realizadaData: '2026-12-07', realizadaHora: '18:00', postUrl: 'https://tt.test/1' },
  ];

  assert.equal(rowsShareSameDatetime([baseRows[0]]), false);
  assert.equal(rowsShareSameDatetime([]), false);
  assert.equal(rowsShareSameDatetime(baseRows), true);
  assert.equal(
    rowsShareSameDatetime([baseRows[0], { ...baseRows[1], realizadaHora: '19:30' }]),
    false,
  );
  assert.equal(
    rowsShareSameDatetime([baseRows[0], { ...baseRows[1], realizadaData: '2026-12-08' }]),
    false,
  );
});

test('resolveSharedDatetime e applyDatetimeToAllRows preservam dados das contas', () => {
  assert.deepEqual(
    resolveSharedDatetime([
      { realizadaData: '2026-12-07', realizadaHora: '' },
      { realizadaData: '2026-12-08', realizadaHora: '20:15' },
    ]),
    { realizadaData: '2026-12-08', realizadaHora: '20:15' },
  );
  assert.deepEqual(resolveSharedDatetime([]), { realizadaData: '', realizadaHora: '' });

  const baseRows: MarkPostedRow[] = [
    { id: 'ig', label: 'Instagram', realizadaData: '2026-12-07', realizadaHora: '18:00', postUrl: 'https://ig.test/1' },
    { id: 'tt', label: 'TikTok', realizadaData: '2026-12-07', realizadaHora: '18:00', postUrl: 'https://tt.test/1' },
  ];

  const updated = applyDatetimeToAllRows(baseRows, { realizadaData: '2026-12-09', realizadaHora: '11:30' });
  assert.deepEqual(updated, [
    { id: 'ig', label: 'Instagram', realizadaData: '2026-12-09', realizadaHora: '11:30', postUrl: 'https://ig.test/1' },
    { id: 'tt', label: 'TikTok', realizadaData: '2026-12-09', realizadaHora: '11:30', postUrl: 'https://tt.test/1' },
  ]);

  const onlyDate = applyDatetimeToAllRows(updated, { realizadaData: '2026-12-10' });
  assert.equal(onlyDate[0].realizadaData, '2026-12-10');
  assert.equal(onlyDate[0].realizadaHora, '11:30');
  assert.equal(onlyDate[1].realizadaData, '2026-12-10');
  assert.equal(onlyDate[1].realizadaHora, '11:30');
});

test('seedMarkPostedRows prioriza realizadaManualEm com origem real', () => {
  const content = makeContent({
    publishDate: '2026-12-10',
    publishTime: '18:00',
    plataformas: [
      makePlataforma({
        id: 'cp-ig',
        platformId: 'plat-ig',
        publishDate: '2026-12-11',
        publishTime: '19:00',
        realizadaManualEm: '2026-12-09T14:25:00',
        postUrl: 'https://ig.test/post',
      }),
    ],
  });

  const rows = seedMarkPostedRows(content, nameOf, { now: '2026-12-09T20:00:00' });
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], {
    id: 'cp-ig',
    platformId: 'plat-ig',
    label: 'Instagram',
    origem: 'real',
    realizadaData: '2026-12-09',
    realizadaHora: '14:25',
    postUrl: 'https://ig.test/post',
  });
});

test('seedMarkPostedRows pré-preenche com publishDate e publishTime da própria conta', () => {
  const content = makeContent({
    publishDate: '2026-12-10',
    publishTime: '18:00',
    plataformas: [
      makePlataforma({
        id: 'cp-tt',
        platformId: 'plat-tt',
        publishDate: '2026-12-12',
        publishTime: '20:30:00',
      }),
    ],
  });

  const rows = seedMarkPostedRows(content, nameOf, { now: '2026-12-09T10:15:00' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].origem, 'previsto');
  assert.equal(rows[0].realizadaData, '2026-12-12');
  assert.equal(rows[0].realizadaHora, '20:30');
  assert.equal(rows[0].platformId, 'plat-tt');
});

test('seedMarkPostedRows usa publishDate e publishTime do conteúdo quando a conta não tem próprios', () => {
  const content = makeContent({
    publishDate: '2026-12-15',
    publishTime: '12:00',
    plataformas: [
      makePlataforma({
        id: 'cp-ig',
        platformId: 'plat-ig',
        publishDate: null,
        publishTime: null,
      }),
    ],
  });

  const rows = seedMarkPostedRows(content, nameOf, { now: '2026-12-09T09:45:00' });
  assert.equal(rows[0].origem, 'previsto');
  assert.equal(rows[0].realizadaData, '2026-12-15');
  assert.equal(rows[0].realizadaHora, '12:00');
});

test('seedMarkPostedRows mantém data prevista e usa hora de fallback quando não há horário previsto', () => {
  const content = makeContent({
    publishDate: '2026-12-15',
    publishTime: null,
    plataformas: [
      makePlataforma({
        id: 'cp-ig',
        platformId: 'plat-ig',
        publishDate: null,
        publishTime: null,
      }),
    ],
  });

  const rows = seedMarkPostedRows(content, nameOf, { now: '2026-12-09T16:40:00' });
  assert.equal(rows[0].origem, 'previsto');
  assert.equal(rows[0].realizadaData, '2026-12-15');
  assert.equal(rows[0].realizadaHora, '16:40');
});

test('seedMarkPostedRows cai para now com origem agora quando não há data prevista', () => {
  const content = makeContent({
    publishDate: null,
    publishTime: null,
    plataformas: [
      makePlataforma({
        id: 'cp-yt',
        platformId: 'plat-yt',
        publishDate: null,
        publishTime: null,
      }),
    ],
  });

  const rows = seedMarkPostedRows(content, nameOf, { now: '2026-12-09T17:05:00' });
  assert.equal(rows[0].origem, 'agora');
  assert.equal(rows[0].realizadaData, '2026-12-09');
  assert.equal(rows[0].realizadaHora, '17:05');
});

test('rowsShareSameDatetime reflete datas previstas iguais e distintas entre contas', () => {
  const samePlanned = seedMarkPostedRows(
    makeContent({
      publishDate: '2026-12-14',
      publishTime: '18:00',
      plataformas: [
        makePlataforma({ id: 'cp-ig', platformId: 'plat-ig' }),
        makePlataforma({ id: 'cp-tt', platformId: 'plat-tt' }),
      ],
    }),
    nameOf,
    { now: '2026-12-09T10:00:00' },
  );
  assert.equal(rowsShareSameDatetime(samePlanned), true);

  const distinctPlanned = seedMarkPostedRows(
    makeContent({
      publishDate: '2026-12-14',
      publishTime: '18:00',
      plataformas: [
        makePlataforma({ id: 'cp-ig', platformId: 'plat-ig', publishDate: '2026-12-14', publishTime: '18:00' }),
        makePlataforma({ id: 'cp-tt', platformId: 'plat-tt', publishDate: '2026-12-14', publishTime: '20:00' }),
      ],
    }),
    nameOf,
    { now: '2026-12-09T10:00:00' },
  );
  assert.equal(rowsShareSameDatetime(distinctPlanned), false);
});

test('nowLocalDateTime retorna data e hora locais no formato esperado', () => {
  const result = nowLocalDateTime(new Date(2026, 11, 9, 8, 5));
  assert.deepEqual(result, {
    realizadaData: '2026-12-09',
    realizadaHora: '08:05',
  });
});
