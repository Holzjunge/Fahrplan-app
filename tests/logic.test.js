import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  delayMinutes, operatorOf, toDeparture, countdown, filterDepartures,
  mergeStops, toItinerary, clock, durationText, localInputToIso, isoToLocalInput, readableOn, nextAt,
} from '../app/lib/logic.js';

const NOW = Date.parse('2026-12-27T19:00:00Z');

function stopTime(over = {}, place = {}) {
  return {
    place: {
      name: 'Neumarkt', scheduledDeparture: '2026-12-27T19:05:00Z', departure: '2026-12-27T19:08:00Z',
      scheduledTrack: '1', track: '1', ...place,
    },
    mode: 'TRAM', realTime: true, headsign: 'Bensberg', agencyName: 'Kölner VB', displayName: '1',
    routeShortName: '1', tripId: 't1', cancelled: false, tripCancelled: false, ...over,
  };
}

test('delay is the rounded difference in minutes', () => {
  assert.equal(delayMinutes('2026-12-27T19:05:00Z', '2026-12-27T19:08:10Z'), 3);
  assert.equal(delayMinutes('2026-12-27T19:05:00Z', '2026-12-27T19:04:00Z'), -1);
});

test('operators are recognised by the names used in the feeds', () => {
  assert.equal(operatorOf('Kölner VB', 'TRAM'), 'kvb');
  assert.equal(operatorOf('Kölner Verkehrs-Betriebe AG', 'BUS'), 'kvb');
  assert.equal(operatorOf('SWB Bus und Bahn', 'TRAM'), 'swb');
  assert.equal(operatorOf('Stadtwerke Bonn Verkehrs-GmbH', 'BUS'), 'swb');
  assert.equal(operatorOf('DB Fernverkehr AG', 'HIGHSPEED_RAIL'), 'bahn');
});

test('trains of other railways count as Bahn, other buses as the rest of the VRS', () => {
  assert.equal(operatorOf('National Express', 'REGIONAL_RAIL'), 'bahn');
  assert.equal(operatorOf('RVK Regionalverkehr Köln', 'BUS'), 'vrs');
  assert.equal(operatorOf('', 'BUS'), 'vrs');
});

test('a departure carries planned time, live time and delay', () => {
  const d = toDeparture(stopTime());
  assert.equal(d.line, '1');
  assert.equal(d.direction, 'Bensberg');
  assert.equal(d.planned, '2026-12-27T19:05:00Z');
  assert.equal(d.actual, '2026-12-27T19:08:00Z');
  assert.equal(d.delay, 3);
  assert.equal(d.operator, 'kvb');
});

test('without live data the delay is unknown, not zero', () => {
  const d = toDeparture(stopTime({ realTime: false }, { departure: '2026-12-27T19:05:00Z' }));
  assert.equal(d.delay, null);
});

test('a skipped stop and a cancelled trip both count as cancelled', () => {
  assert.equal(toDeparture(stopTime({ cancelled: true })).cancelled, true);
  assert.equal(toDeparture(stopTime({ tripCancelled: true })).cancelled, true);
});

test('a changed platform is flagged only when it differs from the plan', () => {
  assert.equal(toDeparture(stopTime({}, { scheduledTrack: '4', track: '7' })).trackChanged, true);
  assert.equal(toDeparture(stopTime({}, { scheduledTrack: '4', track: '4' })).trackChanged, false);
  assert.equal(toDeparture(stopTime({}, { scheduledTrack: undefined, track: '4' })).trackChanged, false);
});

test('a trip that ends here is no departure', () => {
  assert.equal(toDeparture(stopTime({}, { departure: undefined, scheduledDeparture: undefined })), null);
});

test('line colours are only taken from the feed when they are valid', () => {
  assert.equal(toDeparture(stopTime({ routeColor: 'ED1C24' })).color, '#ED1C24');
  assert.equal(toDeparture(stopTime({ routeColor: 'red;x' })).color, null);
  assert.equal(toDeparture(stopTime()).color, null);
});

test('countdown shows now, minutes, then the clock', () => {
  assert.deepEqual(countdown('2026-12-27T19:00:20Z', NOW), { value: 'jetzt', unit: '' });
  assert.deepEqual(countdown('2026-12-27T19:08:30Z', NOW), { value: '8', unit: 'min' });
  assert.deepEqual(countdown('2026-12-27T20:30:00Z', NOW), { value: '21:30', unit: '' });
});

test('clock uses German time wherever the device is', () => {
  assert.equal(clock('2026-12-27T19:05:00Z'), '20:05');
  assert.equal(clock('2026-07-01T19:05:00Z'), '21:05');
});

test('departures are filtered by operator, sorted, and past ones dropped', () => {
  const deps = [
    toDeparture(stopTime({ tripId: 'late' }, { departure: '2026-12-27T19:20:00Z' })),
    toDeparture(stopTime({ tripId: 'gone' }, { departure: '2026-12-27T18:57:00Z' })),
    toDeparture(stopTime({ tripId: 'soon' })),
    toDeparture(stopTime({ tripId: 'ice', agencyName: 'DB Fernverkehr AG', mode: 'HIGHSPEED_RAIL' })),
  ];
  assert.deepEqual(filterDepartures(deps, 'kvb', NOW).map((d) => d.tripId), ['soon', 'late']);
  assert.equal(filterDepartures(deps, 'alle', NOW).length, 3);
});

test('stops with the same name close together are offered once', () => {
  const m = (id, name, lat, lon) => ({ type: 'STOP', id, name, lat, lon, areas: [{ name: 'Köln', default: true }] });
  const out = mergeStops([
    m('a', 'Köln Hbf', 50.943, 6.959), m('b', 'Köln Hbf', 50.9431, 6.9592), m('c', 'Neumarkt', 50.936, 6.948),
    m('d', 'Neumarkt', 50.73, 7.1),
  ]);
  assert.deepEqual(out.map((s) => s.id), ['a', 'c', 'd']);
});

test('an itinerary keeps rides and real walks, and drops zero-length ones', () => {
  const place = (name) => ({ name, lat: 1, lon: 1 });
  const it = toItinerary({
    duration: 1800, startTime: '2026-12-27T19:00:00Z', endTime: '2026-12-27T19:30:00Z', transfers: 0,
    legs: [
      { mode: 'WALK', duration: 0, from: place('START'), to: place('A'), startTime: '2026-12-27T19:00:00Z', endTime: '2026-12-27T19:00:00Z' },
      { mode: 'TRAM', duration: 1500, displayName: '18', headsign: 'Bonn Hbf', agencyName: 'Kölner VB', realTime: true, from: { ...place('A'), track: '2' }, to: place('B'),
        scheduledStartTime: '2026-12-27T18:58:00Z', startTime: '2026-12-27T19:00:00Z', scheduledEndTime: '2026-12-27T19:25:00Z', endTime: '2026-12-27T19:25:00Z', intermediateStops: [place('X')] },
      { mode: 'WALK', duration: 300, distance: 320, from: place('B'), to: place('END'), startTime: '2026-12-27T19:25:00Z', endTime: '2026-12-27T19:30:00Z' },
    ],
  });
  assert.deepEqual(it.legs.map((l) => l.kind), ['ride', 'walk']);
  assert.equal(it.legs[0].departureDelay, 2);
  assert.equal(it.legs[0].arrivalDelay, 0);
  assert.equal(it.legs[0].stops.length, 1);
  assert.equal(it.cancelled, false);
});

test('durations read naturally', () => {
  assert.equal(durationText(1500), '25 min');
  assert.equal(durationText(3900), '1 h 5 min');
  assert.equal(durationText(7200), '2 h');
});

test('the time field is read and written as German time', () => {
  assert.equal(localInputToIso('2026-12-27T20:05'), '2026-12-27T19:05:00.000Z');
  assert.equal(localInputToIso('2026-07-01T21:05'), '2026-07-01T19:05:00.000Z');
  assert.equal(isoToLocalInput('2026-12-27T19:05:00Z'), '2026-12-27T20:05');
});

test('the internal train number is left off regional lines but kept for long-distance trains', () => {
  assert.equal(toDeparture(stopTime({ displayName: 'RE9 (10969)' })).line, 'RE9');
  assert.equal(toDeparture(stopTime({ displayName: 'ICE 1038' })).line, 'ICE 1038');
});

test('buses leave from a Steig, trains from a Gleis', () => {
  assert.equal(toDeparture(stopTime({ mode: 'BUS' }, { track: 'B1' })).platform, 'Steig B1');
  assert.equal(toDeparture(stopTime({}, { track: '2' })).platform, 'Gleis 2');
  assert.equal(toDeparture(stopTime({}, { track: undefined, scheduledTrack: undefined })).platform, null);
});

test('text on a line colour is dark on light colours and white on dark ones', () => {
  assert.equal(readableOn('#F29EC4'), '#16203A');
  assert.equal(readableOn('#17348F'), '#FFFFFF');
});

test('the town is left out when the stop name already says it', () => {
  const [a, b] = mergeStops([
    { id: '1', name: 'Köln Neumarkt', lat: 1, lon: 1, areas: [{ name: 'Köln', default: true }] },
    { id: '2', name: 'Hauptbahnhof', lat: 2, lon: 2, areas: [{ name: 'Stuttgart', default: true }] },
  ]);
  assert.equal(a.area, '');
  assert.equal(b.area, 'Stuttgart');
});

test('a saved stop previews its next departures and leaves out cancelled ones', () => {
  const deps = [
    toDeparture(stopTime({ tripId: 'b' }, { departure: '2026-12-27T19:20:00Z' })),
    toDeparture(stopTime({ tripId: 'x', cancelled: true })),
    toDeparture(stopTime({ tripId: 'a' })),
    toDeparture(stopTime({ tripId: 'c' }, { departure: '2026-12-27T19:30:00Z' })),
  ];
  assert.deepEqual(nextAt(deps, 2, NOW).map((d) => d.tripId), ['a', 'b']);
});
