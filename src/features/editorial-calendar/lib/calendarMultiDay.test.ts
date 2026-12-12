import assert from 'node:assert/strict';
import test from 'node:test';
import {eachDayOfInterval, parseISO} from 'date-fns';
import {
  buildSpanSegments,
  describeSpanProgress,
  formatShortDateRange,
  isMultiDayAgendaItem,
  type MultiDaySpanItem,
} from './calendarMultiDay.ts';

test('isMultiDayAgendaItem detects multi-day vs single-day items', () => {
  assert.equal(isMultiDayAgendaItem({date: '2026-12-01', dateEnd: '2026-12-05'}), true);
  assert.equal(isMultiDayAgendaItem({date: '2026-12-01', dateEnd: '2026-12-01'}), false);
  assert.equal(isMultiDayAgendaItem({date: '2026-12-01', dateEnd: null}), false);
});

test('describeSpanProgress computes current day index and total days', () => {
  const result = describeSpanProgress('2026-11-07', '2026-11-05', '2026-11-12');
  assert.equal(result.dayIndex, 3);
  assert.equal(result.totalDays, 8);
  assert.equal(result.label, 'Dia 3 de 8');
  assert.ok(result.rangeLabel.includes('5'));
  assert.ok(result.rangeLabel.includes('12'));
});

test('formatShortDateRange formats single month and cross-month ranges', () => {
  const sameMonth = formatShortDateRange('2026-11-05', '2026-11-12');
  assert.ok(sameMonth.startsWith('5 – 12'));
  const crossMonth = formatShortDateRange('2026-11-28', '2026-12-03');
  assert.ok(crossMonth.includes('28') && crossMonth.includes('3'));
});

test('buildSpanSegments clips to week boundaries and allocates non-overlapping lanes', () => {
  const week = eachDayOfInterval({
    start: parseISO('2026-12-07'),
    end: parseISO('2026-12-13'),
  });
  const items: MultiDaySpanItem[] = [
    {id: 'a', agendaId: 'a', label: 'Leitura A', dateStart: '2026-12-05', dateEnd: '2026-12-09'},
    {id: 'b', agendaId: 'b', label: 'Leitura B', dateStart: '2026-12-08', dateEnd: '2026-12-15'},
    {id: 'c', agendaId: 'c', label: 'Leitura C', dateStart: '2026-12-10', dateEnd: '2026-12-12'},
  ];

  const layout = buildSpanSegments(week, items);
  // A is cols 0..2, C is cols 3..5 -> both fit in lane 0! B is cols 1..6 -> lane 1.
  assert.equal(layout.maxLanes, 2);
  assert.equal(layout.lanes[0].length, 2);
  assert.equal(layout.lanes[0][0].item.id, 'a');
  assert.equal(layout.lanes[0][0].startCol, 0);
  assert.equal(layout.lanes[0][0].colSpan, 3);
  assert.equal(layout.lanes[0][0].continuesBefore, true);
  assert.equal(layout.lanes[0][0].continuesAfter, false);

  assert.equal(layout.lanes[0][1].item.id, 'c');
  assert.equal(layout.lanes[0][1].startCol, 3);
  assert.equal(layout.lanes[0][1].colSpan, 3);

  assert.equal(layout.lanes[1].length, 1);
  assert.equal(layout.lanes[1][0].item.id, 'b');
  assert.equal(layout.lanes[1][0].startCol, 1);
  assert.equal(layout.lanes[1][0].colSpan, 6);
  assert.equal(layout.lanes[1][0].continuesBefore, false);
  assert.equal(layout.lanes[1][0].continuesAfter, true);
});
