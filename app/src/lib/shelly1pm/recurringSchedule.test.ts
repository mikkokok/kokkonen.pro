import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {createRecurringSchedule} from './recurringSchedule.ts';

void test('creates an on rule with weekdays in device order', () => {
  assert.equal(createRecurringSchedule('08:05', [6, 0, 2], true), '0805-026-on');
});

void test('creates an off rule for every day at midnight', () => {
  assert.equal(createRecurringSchedule('00:00', [0, 1, 2, 3, 4, 5, 6], false), '0000-0123456-off');
  assert.equal(createRecurringSchedule('23:59', [6], false), '2359-6-off');
});

void test('rejects invalid time or missing and invalid days', () => {
  assert.throws(() => createRecurringSchedule('24:00', [0], true));
  assert.throws(() => createRecurringSchedule('', [0], true));
  assert.throws(() => createRecurringSchedule('12:00', [], true));
  assert.throws(() => createRecurringSchedule('12:00', [7], true));
});
