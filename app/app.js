import { createApi } from './lib/api.js';
import { createStore } from './lib/store.js';
import {
  OPERATORS, clock, countdown, durationText, filterDepartures, isoToLocalInput, localInputToIso,
  mergeStops, readableOn, toDeparture, toItinerary,
} from './lib/logic.js';

const REFRESH_MS = 60000;
const TICK_MS = 10000;
const api = createApi();
const storage = (() => { try { return window.localStorage; } catch { return null; } })();
const store = createStore(storage);
const view = document.getElementById('view');

// ---------- Hilfen ----------

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'style') for (const [k, v] of Object.entries(value)) { if (v) el.style.setProperty(k, v); }
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const ERRORS = {
  offline: 'Keine Verbindung zur Fahrplanauskunft. Prüfe dein Internet und versuche es noch einmal.',
  timeout: 'Die Fahrplanauskunft antwortet gerade nicht. Versuche es gleich noch einmal.',
  busy: 'Zu viele Anfragen an die Fahrplanauskunft. Warte eine Minute und versuche es dann noch einmal.',
  server: 'Die Fahrplanauskunft hat eine Störung. Versuche es später noch einmal.',
  request: 'Die Fahrplanauskunft kennt diese Anfrage nicht. Suche die Haltestelle neu.',
};
const errorText = (error) => ERRORS[error.kind] ?? 'Das hat nicht geklappt. Versuche es noch einmal.';

function errorBox(error, retry) {
  if (!error.kind) console.error(error);
  return h('div', { class: 'notice notice-error', role: 'alert' },
    h('p', {}, errorText(error)),
    h('button', { type: 'button', class: 'button', onclick: retry }, 'Noch einmal versuchen'));
}

const loading = (text) => h('p', { class: 'notice', role: 'status' }, text);

function badge(item) {
  return h('span', { class: `badge mode-${item.mode.toLowerCase()}`, style: { '--line': item.color, '--line-text': item.color && readableOn(item.color) } }, item.line);
}

function timing(planned, delay) {
  if (delay === null) return h('span', { class: 'timing' }, clock(planned));
  const state = delay > 0 ? 'late' : 'ontime';
  const label = delay === 0 ? 'pünktlich' : `${delay > 0 ? '+' : '−'}${Math.abs(delay)}`;
  return h('span', { class: 'timing' }, clock(planned), ' ', h('span', { class: state }, label));
}

const stopHref = (s) => `#/halt?${new URLSearchParams({ id: s.id, name: s.name, area: s.area ?? '', lat: s.lat, lon: s.lon })}`;

// ---------- Haltestellensuche ----------

function stopPicker({ label, value = '', onpick, onclear }) {
  const id = `stop-${label.toLowerCase().replace(/\W/g, '')}`;
  const list = h('ul', { class: 'suggestions', id: `${id}-list`, hidden: true });
  const input = h('input', {
    id, type: 'search', value, autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search',
    placeholder: 'Haltestelle oder Bahnhof',
  });
  let timer;
  let controller;

  const close = () => { list.hidden = true; list.replaceChildren(); };
  const message = (text) => { list.replaceChildren(h('li', { class: 'hint', role: 'status' }, text)); list.hidden = false; };
  const pick = (stop) => { controller?.abort(); clearTimeout(timer); input.value = stop.name; close(); onpick(stop); };

  async function search() {
    const text = input.value.trim();
    controller?.abort();
    if (text.length < 2) return close();
    controller = new AbortController();
    const { signal } = controller;
    try {
      const stops = mergeStops(await api.searchStops(text, signal));
      if (signal.aborted) return undefined;
      if (!stops.length) return message('Keine Haltestelle gefunden. Prüfe die Schreibweise.');
      list.replaceChildren(...stops.map((s) => h('li', {},
        h('button', { type: 'button', onclick: () => pick(s) }, h('strong', {}, s.name), ' ', h('span', {}, s.area)))));
      list.hidden = false;
    } catch (error) {
      if (error.name !== 'AbortError') message(errorText(error));
    }
    return undefined;
  }

  input.addEventListener('input', () => { onclear?.(); clearTimeout(timer); timer = setTimeout(search, 300); });
  const box = h('div', { class: 'picker' }, h('label', { for: id }, label), input, list);
  box.addEventListener('keydown', (event) => {
    const buttons = [...list.querySelectorAll('button')];
    const at = buttons.indexOf(document.activeElement);
    if (event.key === 'Escape') { close(); input.focus(); }
    if (event.key === 'Enter' && document.activeElement === input && buttons.length) { event.preventDefault(); buttons[0].click(); }
    if (event.key === 'ArrowDown' && buttons.length) { event.preventDefault(); buttons[Math.min(at + 1, buttons.length - 1)].focus(); }
    if (event.key === 'ArrowUp' && at >= 0) { event.preventDefault(); (buttons[at - 1] ?? input).focus(); }
  });
  box.addEventListener('focusout', (event) => { if (!box.contains(event.relatedTarget)) setTimeout(close, 150); });
  return { box, input };
}

// ---------- Startseite ----------

function homeView() {
  const { box } = stopPicker({ label: 'Haltestelle suchen', onpick: (s) => { location.hash = stopHref(s); } });
  const nearby = h('div', {});
  const favorites = store.favorites();
  const stopList = (stops) => h('ul', { class: 'stops' }, stops.map((s) => h('li', {},
    h('a', { href: stopHref(s) }, h('strong', {}, s.name), ' ', h('span', {}, s.area)))));

  function locate() {
    if (!navigator.geolocation) return nearby.replaceChildren(loading('Dein Gerät gibt keinen Standort frei.'));
    nearby.replaceChildren(loading('Standort wird bestimmt …'));
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const stops = mergeStops(await api.nearbyStops(coords.latitude, coords.longitude));
        nearby.replaceChildren(stops.length ? stopList(stops) : loading('Keine Haltestelle in deiner Nähe gefunden.'));
      } catch (error) {
        nearby.replaceChildren(errorBox(error, locate));
      }
    }, () => nearby.replaceChildren(loading('Der Standort ist nicht freigegeben. Erlaube ihn im Browser oder suche nach dem Namen.')),
    { timeout: 10000, maximumAge: 60000 });
    return undefined;
  }

  view.replaceChildren(
    h('header', { class: 'plate' }, h('h1', {}, 'Wo steigst du ein?'), box),
    h('section', { class: 'block' },
      h('button', { type: 'button', class: 'button', onclick: locate }, 'Haltestellen in der Nähe'), nearby),
    h('section', { class: 'block' },
      h('h2', {}, 'Deine Haltestellen'),
      favorites.length ? stopList(favorites) : h('p', { class: 'muted' }, 'Suche eine Haltestelle und tippe auf „Merken“. Sie steht dann hier.')),
  );
  return () => {};
}

// ---------- Abfahrtstafel ----------

let operator = 'alle';

function stopView(params) {
  const stop = { id: params.get('id'), name: params.get('name'), area: params.get('area'), lat: Number(params.get('lat')), lon: Number(params.get('lon')) };
  const board = h('div', { class: 'board' }, loading('Abfahrten werden geladen …'));
  const status = h('p', { class: 'muted', role: 'status' });
  const trips = new Map();
  const controller = new AbortController();
  let departures = null;
  let openTrip = null;
  let loadedAt = 0;
  let failed = null;
  let busy = false;

  const save = h('button', { type: 'button', class: 'button on-plate', onclick: () => { store.toggleFavorite(stop); showSaved(); } });
  function showSaved() {
    const saved = store.isFavorite(stop.id);
    save.textContent = saved ? 'Gemerkt' : 'Merken';
    save.setAttribute('aria-pressed', saved);
  }

  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Nach Unternehmen filtern' },
    OPERATORS.map((o) => h('button', { type: 'button', 'data-id': o.id, onclick: () => { operator = o.id; draw(); } }, o.label)));

  async function toggleTrip(id) {
    openTrip = openTrip === id ? null : id;
    draw();
    if (!openTrip || Array.isArray(trips.get(id))) return;
    trips.set(id, 'loading');
    draw();
    try {
      const it = await api.trip(id, controller.signal);
      trips.set(id, it.legs.flatMap((l) => [l.from, ...(l.intermediateStops ?? []), l.to]));
    } catch (error) {
      if (error.name === 'AbortError') return;
      trips.set(id, error);
    }
    draw();
  }

  function tripDetail(d) {
    const data = trips.get(d.tripId);
    if (data instanceof Error) return h('p', { class: 'trip-note' }, errorText(data));
    if (!Array.isArray(data)) return h('p', { class: 'trip-note', role: 'status' }, 'Halte werden geladen …');
    const rest = data.filter((s) => Date.parse(s.arrival ?? s.departure) > Date.parse(d.actual));
    return h('ol', { class: 'strip', style: { '--line': d.color } }, rest.map((s) => h('li', { class: s.cancelled ? 'cancelled' : null },
      h('time', {}, clock(s.arrival ?? s.departure)), h('span', {}, s.name, s.cancelled ? ' (Halt entfällt)' : ''))));
  }

  function row(d) {
    const c = countdown(d.actual, Date.now());
    const open = openTrip === d.tripId;
    return h('li', { class: d.cancelled ? 'departure cancelled' : 'departure' },
      h('button', { type: 'button', 'aria-expanded': String(open), 'data-trip': d.tripId, onclick: () => toggleTrip(d.tripId) },
        badge(d),
        h('span', { class: 'where' },
          h('span', { class: 'direction' }, d.direction),
          h('span', { class: 'meta' }, timing(d.planned, d.delay),
            d.platform && h('span', { class: d.trackChanged ? 'late' : null }, `${d.trackChanged ? 'heute ' : ''}${d.platform}`))),
        h('span', { class: 'when' }, d.cancelled ? h('span', { class: 'late' }, 'entfällt') : [h('b', {}, c.value), c.unit && ` ${c.unit}`])),
      open && [d.alerts.map((a) => h('p', { class: 'alert' }, a)), tripDetail(d)]);
  }

  function draw() {
    const focused = document.activeElement?.dataset?.trip;
    for (const chip of chips.children) chip.setAttribute('aria-pressed', chip.dataset.id === operator);
    if (!departures) {
      if (failed) board.replaceChildren(errorBox(failed, load));
      return;
    }
    const list = filterDepartures(departures, operator, Date.now());
    const name = OPERATORS.find((o) => o.id === operator).label;
    board.replaceChildren(list.length
      ? h('ol', { class: 'departures' }, list.map(row))
      : h('p', { class: 'notice' }, operator === 'alle' ? 'Gerade fährt hier nichts ab.' : `Unter den nächsten Abfahrten ist keine von „${name}“.`));
    if (focused) board.querySelector(`[data-trip="${CSS.escape(focused)}"]`)?.focus();
    status.textContent = failed ? `${errorText(failed)} Du siehst den Stand von ${clock(new Date(loadedAt))}.` : `Stand ${clock(new Date(loadedAt))}`;
  }

  async function load() {
    if (busy) return;
    busy = true;
    try {
      const data = await api.departures(stop, controller.signal);
      departures = data.stopTimes.map(toDeparture).filter(Boolean);
      loadedAt = Date.now();
      failed = null;
    } catch (error) {
      if (error.name === 'AbortError') return;
      failed = error;
    } finally {
      busy = false;
    }
    draw();
  }

  const tick = setInterval(() => {
    if (document.hidden) return;
    if (departures && Date.now() - loadedAt >= REFRESH_MS && !failed) load(); else draw();
  }, TICK_MS);
  const retry = setInterval(() => { if (!document.hidden && failed) load(); }, REFRESH_MS);
  const wake = () => { if (!document.hidden && Date.now() - loadedAt >= REFRESH_MS) load(); };
  document.addEventListener('visibilitychange', wake);

  showSaved();
  view.replaceChildren(
    h('header', { class: 'plate' }, h('h1', {}, stop.name), stop.area && h('p', {}, stop.area),
      h('div', { class: 'plate-actions' }, save,
        h('a', { class: 'button on-plate', href: `#/verbindung?${new URLSearchParams({ from: stop.id, fromName: stop.name })}` }, 'Verbindung ab hier'))),
    chips, board, status);
  draw();
  load();
  return () => { controller.abort(); clearInterval(tick); clearInterval(retry); document.removeEventListener('visibilitychange', wake); };
}

// ---------- Verbindungen ----------

const search = { from: null, to: null, when: 'jetzt', time: '' };

function routeView(params) {
  if (params.get('from')) search.from = { id: params.get('from'), name: params.get('fromName') };
  const results = h('div', { class: 'results', 'aria-live': 'polite' });
  let controller;
  let pages = null;

  const form = h('form', { class: 'plate', onsubmit: (e) => { e.preventDefault(); start(); } });

  function drawForm() {
    const from = stopPicker({ label: 'Von', value: search.from?.name, onpick: (s) => { search.from = s; }, onclear: () => { search.from = null; } });
    const to = stopPicker({ label: 'Nach', value: search.to?.name, onpick: (s) => { search.to = s; }, onclear: () => { search.to = null; } });
    const time = h('input', { type: 'datetime-local', id: 'time', value: search.time || isoToLocalInput(new Date().toISOString()), 'aria-label': 'Datum und Uhrzeit', oninput: (e) => { search.time = e.target.value; } });
    time.hidden = search.when === 'jetzt';
    const when = h('select', { id: 'when', 'aria-label': 'Zeitpunkt', onchange: (e) => {
      search.when = e.target.value;
      time.hidden = search.when === 'jetzt';
      if (!time.hidden && !search.time) { time.value = isoToLocalInput(new Date().toISOString()); search.time = time.value; }
    } }, [['jetzt', 'Jetzt losfahren'], ['ab', 'Abfahrt um'], ['an', 'Ankunft bis']].map(([v, t]) => h('option', { value: v, selected: v === search.when }, t)));
    form.replaceChildren(
      h('h1', {}, 'Wohin geht es?'), from.box, to.box,
      h('div', { class: 'form-row' }, when, time),
      h('div', { class: 'form-row' },
        h('button', { type: 'submit', class: 'button primary' }, 'Verbindung suchen'),
        h('button', { type: 'button', class: 'button on-plate', onclick: () => { [search.from, search.to] = [search.to, search.from]; drawForm(); } }, 'Tauschen')));
  }

  function start() {
    if (!search.from || !search.to) {
      const missing = search.from ? 'Nach' : 'Von';
      results.replaceChildren(h('p', { class: 'notice', role: 'alert' }, `Wähle unter „${missing}“ eine Haltestelle aus der Liste.`));
      form.querySelector(search.from ? '#stop-nach' : '#stop-von').focus();
      return;
    }
    const now = search.when === 'jetzt' || !search.time;
    pages = {
      items: [], earlier: null, later: null,
      query: { from: search.from, to: search.to, time: now ? new Date().toISOString() : localInputToIso(search.time), arriveBy: search.when === 'an' && !now },
    };
    load();
  }

  async function load(side) {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    const current = pages;
    if (!side) results.replaceChildren(loading('Verbindungen werden gesucht …'));
    results.setAttribute('aria-busy', 'true');
    try {
      const data = await api.connections({ ...current.query, pageCursor: side && current[side] }, signal);
      const items = data.itineraries.map(toItinerary);
      current.items = [...current.items, ...items].sort((a, b) => Date.parse(a.start) - Date.parse(b.start) || Date.parse(a.end) - Date.parse(b.end));
      if (side !== 'later') current.earlier = data.previousPageCursor;
      if (side !== 'earlier') current.later = data.nextPageCursor;
      drawResults();
    } catch (error) {
      if (error.name === 'AbortError') return;
      if (side) drawResults(); else results.replaceChildren();
      results.append(errorBox(error, () => load(side)));
    }
    results.removeAttribute('aria-busy');
  }

  function drawResults() {
    if (!pages.items.length) {
      results.replaceChildren(h('p', { class: 'notice' }, 'Keine Verbindung gefunden. Versuche eine andere Zeit oder eine Haltestelle in der Nähe.'));
      return;
    }
    const more = (side, text) => pages[side] && h('button', { type: 'button', class: 'button wide', onclick: () => load(side) }, text);
    results.replaceChildren(...[more('earlier', 'Frühere Verbindungen'), h('ol', { class: 'itineraries' }, pages.items.map(itinerary)), more('later', 'Spätere Verbindungen')].filter(Boolean));
  }

  function itinerary(it) {
    const rides = it.legs.filter((l) => l.kind === 'ride');
    const change = it.transfers === 0 ? 'ohne Umstieg' : `${it.transfers} ${it.transfers === 1 ? 'Umstieg' : 'Umstiege'}`;
    return h('li', { class: it.cancelled ? 'cancelled' : null }, h('details', {},
      h('summary', {},
        h('span', { class: 'span' }, `${clock(it.start)} – ${clock(it.end)}`),
        h('span', { class: 'length' }, durationText(it.duration)),
        h('span', { class: 'badges' }, rides.length ? rides.map(badge) : 'Fußweg'),
        h('span', { class: 'meta' }, it.cancelled ? h('span', { class: 'late' }, 'Fahrt entfällt') : change,
          rides[0]?.departureDelay > 0 && h('span', { class: 'late' }, `Abfahrt +${rides[0].departureDelay}`))),
      h('div', { class: 'legs' }, it.legs.map(legView))));
  }

  function legView(l) {
    if (l.kind === 'walk') return h('p', { class: 'walk' }, `${durationText(l.duration)} Fußweg${l.distance ? `, ${l.distance} m` : ''}`);
    const point = (name, planned, delay, platform, changed) => h('li', { class: 'end' }, timing(planned, delay),
      h('span', {}, h('strong', {}, name), platform && h('span', { class: changed ? 'late' : 'muted' }, ` ${changed ? 'heute ' : ''}${platform}`)));
    return h('div', { class: 'ride' },
      h('p', {}, badge(l), ' ', l.direction && `Richtung ${l.direction}`, l.cancelled && h('span', { class: 'late' }, ' entfällt')),
      l.alerts.map((a) => h('p', { class: 'alert' }, a)),
      h('ol', { class: 'strip', style: { '--line': l.color } },
        point(l.from, l.plannedStart, l.departureDelay, l.fromPlatform, l.trackChanged),
        l.stops.length > 0 && h('li', { class: 'between' }, h('details', {}, h('summary', {}, `${l.stops.length} ${l.stops.length === 1 ? 'Zwischenhalt' : 'Zwischenhalte'}`),
          h('ul', {}, l.stops.map((s) => h('li', {}, s.time && `${clock(s.time)} `, s.name))))),
        point(l.to, l.plannedEnd, l.arrivalDelay, l.toPlatform, false)));
  }

  drawForm();
  view.replaceChildren(form, results);
  return () => controller?.abort();
}

// ---------- Navigation ----------

let leave = () => {};
function navigate() {
  leave();
  const [path, query = ''] = location.hash.slice(1).split('?');
  const params = new URLSearchParams(query);
  const views = { '/halt': stopView, '/verbindung': routeView };
  leave = (views[path] ?? homeView)(params);
  const tab = path === '/verbindung' ? 'verbindung' : 'abfahrten';
  for (const a of document.querySelectorAll('[data-tab]')) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.title = path === '/halt' ? `${params.get('name')} – Fahrpläne` : 'Fahrpläne';
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => { navigate(); view.focus({ preventScroll: true }); });
navigate();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
