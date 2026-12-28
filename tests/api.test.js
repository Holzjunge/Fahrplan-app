import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApi, ApiError } from '../app/lib/api.js';

function fake(status, body) {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(new URL(url));
    return new Response(JSON.stringify(body), { status });
  };
  return { api: createApi({ fetchFn }), calls };
}

test('stop search asks for stops near Köln/Bonn in German', async () => {
  const { api, calls } = fake(200, []);
  await api.searchStops('Neumarkt');
  const p = calls[0].searchParams;
  assert.equal(calls[0].pathname, '/api/v1/geocode');
  assert.equal(p.get('text'), 'Neumarkt');
  assert.equal(p.get('type'), 'STOP');
  assert.equal(p.get('language'), 'de');
  assert.ok(p.get('place'));
});

test('departures fall back to the coordinates when a saved stop id has changed', async () => {
  const { api, calls } = fake(200, { stopTimes: [] });
  await api.departures({ id: 'x_1', lat: 50.9, lon: 6.9 });
  const p = calls[0].searchParams;
  assert.equal(calls[0].pathname, '/api/v6/stoptimes');
  assert.equal(p.get('stopId'), 'x_1');
  assert.equal(p.get('center'), '50.9,6.9');
  assert.ok(p.get('radius'));
});

test('a connection search passes stops, time and arrival mode', async () => {
  const { api, calls } = fake(200, { itineraries: [] });
  await api.connections({ from: { id: 'a' }, to: { id: 'b' }, time: '2026-12-27T19:00:00.000Z', arriveBy: true });
  const p = calls[0].searchParams;
  assert.equal(calls[0].pathname, '/api/v6/plan');
  assert.equal(p.get('fromPlace'), 'a');
  assert.equal(p.get('toPlace'), 'b');
  assert.equal(p.get('arriveBy'), 'true');
  assert.equal(p.get('time'), '2026-12-27T19:00:00.000Z');
});

test('failures are told apart: overloaded, broken, unreachable', async () => {
  await assert.rejects(fake(429, {}).api.searchStops('x'), (e) => e instanceof ApiError && e.kind === 'busy');
  await assert.rejects(fake(500, {}).api.searchStops('x'), (e) => e.kind === 'server');
  const offline = createApi({ fetchFn: async () => { throw new TypeError('Failed to fetch'); } });
  await assert.rejects(offline.searchStops('x'), (e) => e.kind === 'offline');
});

test('an aborted request stays an abort', async () => {
  const api = createApi({ fetchFn: async (_u, { signal }) => { signal.throwIfAborted(); } });
  const c = new AbortController(); c.abort();
  await assert.rejects(api.searchStops('x', c.signal), (e) => e.name === 'AbortError');
});

test('an unknown stop id is retried with the coordinates alone', async () => {
  const urls = [];
  const api = createApi({ fetchFn: async (url) => {
    urls.push(new URL(url));
    return urls.length === 1 ? new Response('{"error":"unknown feed id"}', { status: 404 }) : new Response('{"stopTimes":[]}');
  } });
  await api.departures({ id: 'alt_1', lat: 50.9, lon: 6.9 });
  assert.equal(urls.length, 2);
  assert.equal(urls[1].searchParams.get('stopId'), null);
  assert.equal(urls[1].searchParams.get('center'), '50.9,6.9');
});

test('more departures can be requested so that rare lines are included', async () => {
  const { api, calls } = fake(200, { stopTimes: [] });
  await api.departures({ id: 'x', lat: 1, lon: 2 }, undefined, 150);
  assert.equal(calls[0].searchParams.get('n'), '150');
});
