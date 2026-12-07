import assert from 'node:assert/strict';
import {
  applyDatetimeToAllRows,
  resolveSharedDatetime,
  rowsShareSameDatetime,
  type MarkPostedRow,
} from './markPostedForm.ts';

const baseRows: MarkPostedRow[] = [
  { id: 'ig', label: 'Instagram', realizadaData: '2026-12-07', realizadaHora: '18:00', postUrl: 'https://ig.test/1' },
  { id: 'tt', label: 'TikTok', realizadaData: '2026-12-07', realizadaHora: '18:00', postUrl: 'https://tt.test/1' },
];

// Uma única conta não ativa o modo compartilhado.
assert.equal(rowsShareSameDatetime([baseRows[0]]), false);
assert.equal(rowsShareSameDatetime([]), false);

// Múltiplas contas com mesma data e horário ativam o modo compartilhado.
assert.equal(rowsShareSameDatetime(baseRows), true);

// Contas com data ou horário distintos não começam vinculadas.
assert.equal(
  rowsShareSameDatetime([
    baseRows[0],
    { ...baseRows[1], realizadaHora: '19:30' },
  ]),
  false,
);
assert.equal(
  rowsShareSameDatetime([
    baseRows[0],
    { ...baseRows[1], realizadaData: '2026-12-08' },
  ]),
  false,
);

// resolveSharedDatetime prioriza a primeira conta com data e hora preenchidas.
assert.deepEqual(
  resolveSharedDatetime([
    { realizadaData: '2026-12-07', realizadaHora: '' },
    { realizadaData: '2026-12-08', realizadaHora: '20:15' },
  ]),
  { realizadaData: '2026-12-08', realizadaHora: '20:15' },
);
assert.deepEqual(resolveSharedDatetime([]), { realizadaData: '', realizadaHora: '' });

// applyDatetimeToAllRows atualiza todas as contas sem perder links ou rótulos.
const updated = applyDatetimeToAllRows(baseRows, { realizadaData: '2026-12-09', realizadaHora: '11:30' });
assert.deepEqual(updated, [
  { id: 'ig', label: 'Instagram', realizadaData: '2026-12-09', realizadaHora: '11:30', postUrl: 'https://ig.test/1' },
  { id: 'tt', label: 'TikTok', realizadaData: '2026-12-09', realizadaHora: '11:30', postUrl: 'https://tt.test/1' },
]);

// Atualizar apenas a data preserva o horário atual.
const onlyDate = applyDatetimeToAllRows(updated, { realizadaData: '2026-12-10' });
assert.equal(onlyDate[0].realizadaData, '2026-12-10');
assert.equal(onlyDate[0].realizadaHora, '11:30');
assert.equal(onlyDate[1].realizadaData, '2026-12-10');
assert.equal(onlyDate[1].realizadaHora, '11:30');

console.log('markPostedForm tests passed');
