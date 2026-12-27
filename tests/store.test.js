import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../app/lib/store.js';

function memory(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}
const stop = { id: 'a', name: 'Neumarkt', area: 'Köln', lat: 1, lon: 2 };

test('a favourite can be added, survives a reload, and can be removed', () => {
  const s = memory();
  createStore(s).toggleFavorite(stop);
  assert.deepEqual(createStore(s).favorites(), [stop]);
  assert.equal(createStore(s).isFavorite('a'), true);
  createStore(s).toggleFavorite(stop);
  assert.deepEqual(createStore(s).favorites(), []);
});

test('damaged or blocked storage leads to an empty list, not a crash', () => {
  assert.deepEqual(createStore(memory({ 'fahrplan.favorites': '{oops' })).favorites(), []);
  const blocked = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } };
  assert.deepEqual(createStore(blocked).favorites(), []);
  createStore(blocked).toggleFavorite(stop);
});
