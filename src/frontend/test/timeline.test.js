import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handoffWeek } from '../display.js';

const data = {
  dueDate: '2027-01-03',
  conflictCount: 2,
  conflicts: [{ dueDate: '2026-12-30' }, { dueDate: '2027-01-02' }],
};
const choices = [{ date: '2026-12-28' }, { date: '2026-12-31' }];
test('the date strip crosses a year boundary without timezone shifts', () => {
  const days = handoffWeek(data, choices);
  assert.equal(days.length, 7);
  assert.equal(days[0].iso, '2026-12-28');
  assert.equal(days[0].weekday, 'Mon');
  assert.equal(days.at(-1).iso, data.dueDate);
  assert.deepEqual(
    days.filter((day) => day.blocked).map((day) => day.day),
    ['30', '2'],
  );
});
test('show only the list when the strip would hide or mislabel dates', () => {
  assert.deepEqual(handoffWeek(data, []), []);
  assert.deepEqual(handoffWeek(data, [{ date: '2026-12-27' }]), []);
  assert.deepEqual(handoffWeek(data, [{ date: '2026-12-30' }]), []);
  assert.deepEqual(handoffWeek({ ...data, conflictCount: 3 }, choices), []);
  for (const dueDate of ['2026-12-27', '2027-01-03', '2027-01-04']) {
    assert.deepEqual(
      handoffWeek({ ...data, conflicts: [data.conflicts[0], { dueDate }] }, choices),
      [],
    );
  }
});
