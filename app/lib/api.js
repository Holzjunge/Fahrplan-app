// Zugriff auf Transitous (https://transitous.org), eine freie Auskunft auf Basis von MOTIS.

const BASE = 'https://api.transitous.org';
const REGION = '50.85,7.02'; // zwischen Köln und Bonn, bevorzugt Treffer in der Nähe
const TIMEOUT_MS = 20000;

export class ApiError extends Error {
  constructor(kind, message) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind; // 'offline' | 'timeout' | 'busy' | 'server' | 'request'
  }
}

export function createApi({ fetchFn = (...args) => fetch(...args) } = {}) {
  async function get(path, params, signal) {
    const url = new URL(path, BASE);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
    }
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    let response;
    let body;
    try {
      response = await fetchFn(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
      if (response.ok) body = await response.json();
    } catch (error) {
      if (signal?.aborted) throw new DOMException('Abgebrochen', 'AbortError');
      if (timeout.aborted) throw new ApiError('timeout', 'Zeitüberschreitung');
      throw new ApiError('offline', error.message);
    }
    if (response.ok) return body;
    if (response.status === 429) throw new ApiError('busy', 'HTTP 429');
    throw new ApiError(response.status >= 500 ? 'server' : 'request', `HTTP ${response.status}`);
  }

  return {
    searchStops: (text, signal) =>
      get('/api/v1/geocode', { text, type: 'STOP', language: 'de', place: REGION, placeBias: 10, numResults: 12 }, signal),

    nearbyStops: (lat, lon, signal) =>
      get('/api/v1/reverse-geocode', { place: `${lat},${lon}`, type: 'STOP' }, signal),

    async departures(stop, signal, count = 40) {
      const query = { center: `${stop.lat},${stop.lon}`, radius: 50, n: count, language: 'de' };
      try {
        return await get('/api/v6/stoptimes', { stopId: stop.id, ...query }, signal);
      } catch (error) {
        // Kennungen ändern sich mit neuen Fahrplänen, gemerkte Haltestellen sollen das überstehen.
        if (error.kind !== 'request') throw error;
        return get('/api/v6/stoptimes', query, signal);
      }
    },

    trip: (tripId, signal) =>
      get('/api/v6/trip', { tripId, detailedLegs: false, language: 'de' }, signal),

    connections: ({ from, to, time, arriveBy, pageCursor }, signal) =>
      get('/api/v6/plan', {
        fromPlace: from.id, toPlace: to.id, time, arriveBy: arriveBy ? true : undefined,
        pageCursor, numItineraries: 5, detailedLegs: false, language: 'de',
      }, signal),
  };
}
