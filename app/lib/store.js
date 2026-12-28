// Merkt sich Haltestellen, Linien und Strecken im Browser. Ohne Speicherzugriff läuft die App ohne sie weiter.

import { sameLine } from './logic.js';

const STOPS = 'fahrplan.favorites';
const ROUTES = 'fahrplan.routes';

export function createStore(storage) {
  function read(key) {
    try {
      const list = JSON.parse(storage.getItem(key));
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function write(key, list) {
    try {
      storage.setItem(key, JSON.stringify(list));
    } catch { /* Speicher gesperrt oder voll */ }
  }

  const favorites = () => read(STOPS);
  const isFavorite = (id) => favorites().some((s) => s.id === id);
  const linesAt = (id) => favorites().find((s) => s.id === id)?.lines ?? [];

  function toggleFavorite(stop) {
    write(STOPS, isFavorite(stop.id) ? favorites().filter((s) => s.id !== stop.id) : [...favorites(), stop]);
  }

  function toggleLine(stop, { line, directionId, direction }) {
    const item = { line, directionId, direction };
    const before = linesAt(stop.id);
    const lines = before.some((l) => sameLine(l, item)) ? before.filter((l) => !sameLine(l, item)) : [...before, item];
    write(STOPS, isFavorite(stop.id)
      ? favorites().map((s) => (s.id === stop.id ? { ...s, lines } : s))
      : [...favorites(), { ...stop, lines }]);
  }

  const routes = () => read(ROUTES);
  const sameRoute = (from, to) => (r) => r.from.id === from.id && r.to.id === to.id;
  const isRoute = (from, to) => routes().some(sameRoute(from, to));

  function toggleRoute(from, to) {
    const same = sameRoute(from, to);
    const short = ({ id, name }) => ({ id, name });
    write(ROUTES, isRoute(from, to) ? routes().filter((r) => !same(r)) : [...routes(), { from: short(from), to: short(to) }]);
  }

  return { favorites, isFavorite, toggleFavorite, linesAt, toggleLine, routes, isRoute, toggleRoute };
}
