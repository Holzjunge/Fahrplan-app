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

const to18 = { line: '18', directionId: '1', direction: 'Bonn Hbf' };
const to16 = { line: '16', directionId: '1', direction: 'Bonn Hbf' };

test('saving a line also saves its stop, and removing the line keeps the stop', () => {
  const s = createStore(memory());
  s.toggleLine(stop, to18);
  s.toggleLine(stop, to16);
  assert.deepEqual(s.linesAt('a'), [to18, to16]);
  assert.equal(s.isFavorite('a'), true);
  s.toggleLine(stop, { ...to18, direction: 'Köln Klettenbergpark' });
  assert.deepEqual(s.linesAt('a'), [to16]);
  s.toggleLine(stop, to16);
  assert.equal(s.isFavorite('a'), true);
  assert.deepEqual(s.linesAt('a'), []);
  assert.deepEqual(s.linesAt('unbekannt'), []);
});

test('a route is saved per direction and can be removed', () => {
  const s = memory();
  const a = { id: 'a', name: 'Neumarkt' };
  const b = { id: 'b', name: 'Bonn Hbf' };
  createStore(s).toggleRoute({ ...a, lat: 1 }, b);
  assert.deepEqual(createStore(s).routes(), [{ from: a, to: b }]);
  assert.equal(createStore(s).isRoute(a, b), true);
  assert.equal(createStore(s).isRoute(b, a), false);
  createStore(s).toggleRoute(a, b);
  assert.deepEqual(createStore(s).routes(), []);
});
