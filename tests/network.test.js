import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LINES, STATIONS } from '../app/lib/network.js';

test('every station on the map can be opened as a stop', () => {
  for (const s of STATIONS) {
    assert.match(s.id, /^de-DELFI_de:\d+:\d+/, s.name);
    assert.ok(s.lat > 50.6 && s.lat < 51 && s.lon > 6.8 && s.lon < 7.3, s.name);
  }
  assert.equal(new Set(STATIONS.map((s) => s.id)).size, STATIONS.length);
});

test('every station sits on each of the lines it names', () => {
  const near = (p, [a, b]) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) <= 9;
  };
  for (const s of STATIONS) {
    for (const name of s.lines) {
      const { points } = LINES.find((l) => l.name === name);
      assert.ok(points.slice(1).some((b, i) => near([s.x, s.y], [points[i], b])), `${s.name} auf ${name}`);
    }
  }
});
