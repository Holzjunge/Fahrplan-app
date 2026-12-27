// Merkt sich Haltestellen im Browser. Ohne Speicherzugriff läuft die App ohne Favoriten weiter.

const KEY = 'fahrplan.favorites';

export function createStore(storage) {
  function favorites() {
    try {
      const list = JSON.parse(storage.getItem(KEY));
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function toggleFavorite(stop) {
    const list = favorites();
    const next = list.some((s) => s.id === stop.id) ? list.filter((s) => s.id !== stop.id) : [...list, stop];
    try {
      storage.setItem(KEY, JSON.stringify(next));
    } catch { /* Speicher gesperrt oder voll */ }
  }

  return { favorites, toggleFavorite, isFavorite: (id) => favorites().some((s) => s.id === id) };
}
