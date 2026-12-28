// Reine Funktionen ohne DOM und Netzwerk: Rohdaten der Auskunft -> Anzeige.

const ZONE = 'Europe/Berlin';
const RAIL = new Set([
  'RAIL', 'HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL', 'REGIONAL_FAST_RAIL', 'REGIONAL_RAIL', 'SUBURBAN',
]);

export const OPERATORS = [
  { id: 'alle', label: 'Alle' },
  { id: 'bahn', label: 'Bahn' },
  { id: 'kvb', label: 'KVB' },
  { id: 'swb', label: 'SWB' },
  { id: 'vrs', label: 'Übriger VRS' },
];

export function delayMinutes(planned, actual) {
  return Math.round((Date.parse(actual) - Date.parse(planned)) / 60000);
}

export function operatorOf(agencyName, mode) {
  const name = agencyName ?? '';
  if (/\bKVB\b|Kölner (VB|Verkehrs)/i.test(name)) return 'kvb';
  if (/\bSWB\b|Stadtwerke Bonn/i.test(name)) return 'swb';
  return RAIL.has(mode) ? 'bahn' : 'vrs';
}

function lineOf(raw) {
  const name = raw.displayName || raw.routeShortName || raw.tripShortName || '?';
  return name.replace(/\s*\(\d+\)$/, '');
}

function platformOf(track, mode) {
  if (!track) return null;
  return `${mode === 'BUS' || mode === 'COACH' ? 'Steig' : 'Gleis'} ${track}`;
}

function colorOf(hex) {
  return /^#?[0-9a-f]{6}$/i.test(hex ?? '') ? `#${hex.replace('#', '')}` : null;
}

// Die Textfarben in den Fahrplandaten sind oft schlecht lesbar, deshalb nach Kontrast wählen.
export function readableOn(hex) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const onWhite = 1.05 / (luminance + 0.05);
  const onDark = (luminance + 0.05) / (0.0144 + 0.05);
  return onWhite >= onDark ? '#FFFFFF' : '#16203A';
}

function trackChange(place) {
  return Boolean(place.track && place.scheduledTrack && place.track !== place.scheduledTrack);
}

function alertTexts(alerts) {
  const texts = (alerts ?? []).map((a) => a.headerText || a.descriptionText).filter(Boolean);
  return [...new Set(texts)];
}

export function toDeparture(st) {
  const { place } = st;
  const planned = place.scheduledDeparture ?? place.departure;
  if (!planned) return null;
  const actual = place.departure ?? planned;
  return {
    tripId: st.tripId,
    line: lineOf(st),
    direction: st.headsign || st.tripTo?.name || '',
    directionId: st.directionId || null,
    planned,
    actual,
    delay: st.realTime ? delayMinutes(planned, actual) : null,
    cancelled: Boolean(st.cancelled || st.tripCancelled || place.cancelled),
    platform: platformOf(place.track ?? place.scheduledTrack, st.mode),
    trackChanged: trackChange(place),
    mode: st.mode,
    agency: st.agencyName ?? '',
    operator: operatorOf(st.agencyName, st.mode),
    color: colorOf(st.routeColor),
    alerts: alertTexts(place.alerts),
  };
}

const clockFormat = new Intl.DateTimeFormat('de-DE', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' });
export function clock(iso) {
  return clockFormat.format(new Date(iso));
}

export function countdown(iso, now) {
  const minutes = Math.floor((Date.parse(iso) - now) / 60000);
  if (minutes < 1) return { value: 'jetzt', unit: '' };
  if (minutes < 60) return { value: String(minutes), unit: 'min' };
  return { value: clock(iso), unit: '' };
}

export function filterDepartures(departures, operator, now) {
  return departures
    .filter((d) => operator === 'alle' || d.operator === operator)
    .filter((d) => Date.parse(d.actual) > now - 60000)
    .sort((a, b) => Date.parse(a.actual) - Date.parse(b.actual));
}

export function mergeStops(matches) {
  const stops = [];
  for (const m of matches) {
    const twin = stops.some((s) => s.name === m.name && Math.abs(s.lat - m.lat) < 0.005 && Math.abs(s.lon - m.lon) < 0.008);
    if (twin) continue;
    const town = (m.areas?.find((a) => a.default) ?? m.areas?.[0])?.name ?? '';
    stops.push({ id: m.id, name: m.name, area: m.name.includes(town) ? '' : town, lat: m.lat, lon: m.lon });
  }
  return stops;
}

function toLeg(leg) {
  const base = {
    from: leg.from.name, to: leg.to.name, start: leg.startTime, end: leg.endTime, duration: leg.duration,
  };
  if (!leg.tripId && !leg.displayName && !leg.routeShortName) {
    return { ...base, kind: 'walk', distance: Math.round(leg.distance ?? 0) };
  }
  return {
    ...base,
    kind: 'ride',
    line: lineOf(leg),
    direction: leg.headsign ?? '',
    mode: leg.mode,
    operator: operatorOf(leg.agencyName, leg.mode),
    color: colorOf(leg.routeColor),
    plannedStart: leg.scheduledStartTime,
    plannedEnd: leg.scheduledEndTime,
    departureDelay: leg.realTime ? delayMinutes(leg.scheduledStartTime, leg.startTime) : null,
    arrivalDelay: leg.realTime ? delayMinutes(leg.scheduledEndTime, leg.endTime) : null,
    fromPlatform: platformOf(leg.from.track, leg.mode),
    toPlatform: platformOf(leg.to.track, leg.mode),
    trackChanged: trackChange(leg.from),
    cancelled: Boolean(leg.cancelled || leg.from.cancelled || leg.to.cancelled),
    stops: (leg.intermediateStops ?? []).map((s) => ({ name: s.name, time: s.departure ?? s.arrival ?? null })),
    alerts: alertTexts([...(leg.alerts ?? []), ...(leg.from.alerts ?? [])]),
  };
}

export function toItinerary(raw) {
  const legs = raw.legs.map(toLeg).filter((l) => l.kind === 'ride' || l.duration >= 60);
  return {
    start: raw.startTime,
    end: raw.endTime,
    duration: raw.duration,
    transfers: raw.transfers,
    legs,
    cancelled: legs.some((l) => l.cancelled),
  };
}

export function durationText(seconds) {
  const total = Math.round(seconds / 60);
  const h = Math.floor(total / 60);
  const min = total % 60;
  return [h && `${h} h`, (min || !h) && `${min} min`].filter(Boolean).join(' ');
}

const inputFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});
export function isoToLocalInput(iso) {
  return inputFormat.format(new Date(iso)).replace(' ', 'T');
}

export function localInputToIso(value) {
  const asUtc = Date.parse(`${value}:00Z`);
  const offset = Date.parse(`${isoToLocalInput(new Date(asUtc).toISOString())}:00Z`) - asUtc;
  return new Date(asUtc - offset).toISOString();
}

export function nextAt(departures, count, now) {
  return filterDepartures(departures.filter((d) => !d.cancelled), 'alle', now).slice(0, count);
}

// Kurzläufer und Verstärker haben andere Ziele, gehören aber zur selben Richtung.
export const sameLine = (a, b) => a.line === b.line
  && (a.directionId && b.directionId ? a.directionId === b.directionId : a.direction === b.direction);

export function onLines(departures, lines) {
  return departures.filter((d) => lines.some((l) => sameLine(l, d)));
}

export function nextByDestination(departures, now) {
  const seen = new Set();
  return nextAt(departures, Infinity, now).filter((d) => {
    const key = `${d.line}|${d.direction}`;
    return !seen.has(key) && seen.add(key);
  });
}
