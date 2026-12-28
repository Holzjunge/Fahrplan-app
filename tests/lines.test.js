import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextByDestination, onLines, toDeparture } from '../app/lib/logic.js';

const now = Date.parse('2026-12-28T20:00:00Z');
const dep = (line, directionId, direction, min, more = {}) => ({ line, directionId, direction, actual: new Date(now + min * 60000).toISOString(), ...more });

test('a departure knows its direction', () => {
  const raw = { displayName: '18', directionId: '1', headsign: 'Bonn Hbf', mode: 'TRAM', place: { departure: '2026-12-28T20:00:00Z' } };
  assert.equal(toDeparture(raw).directionId, '1');
});

test('saved lines match every trip in that direction, also short ones', () => {
  const lines = [{ line: '18', directionId: '1', direction: 'Bonn Hbf' }];
  const list = [dep('18', '1', 'Bonn Hbf', 1), dep('18', '1', 'Klettenbergpark', 2), dep('18', '0', 'Buchheim', 3), dep('16', '1', 'Bonn Hbf', 4)];
  assert.deepEqual(onLines(list, lines), list.slice(0, 2));
});

test('without a direction from the feed the destination decides', () => {
  const list = [dep('RE5', null, 'Koblenz', 1), dep('RE5', null, 'Wesel', 2)];
  assert.deepEqual(onLines(list, [{ line: 'RE5', directionId: null, direction: 'Wesel' }]), [list[1]]);
});

test('the overview shows the next trip for each destination and skips cancelled or past ones', () => {
  const list = [
    dep('18', '1', 'Bonn Hbf', -5), dep('18', '1', 'Bonn Hbf', 1, { cancelled: true }), dep('18', '1', 'Klettenbergpark', 2),
    dep('18', '1', 'Bonn Hbf', 6), dep('18', '1', 'Klettenbergpark', 9), dep('16', '1', 'Bonn Hbf', 12),
  ];
  assert.deepEqual(nextByDestination(list, now), [list[2], list[3], list[5]]);
});
