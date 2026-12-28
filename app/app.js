import { createApi } from './lib/api.js';
import { h, icon, s } from './lib/dom.js';
import { LINES, RHINE, SIGNS, SIZE, STATIONS } from './lib/network.js';
import { createStore } from './lib/store.js';
import {
  OPERATORS, clock, countdown, durationText, filterDepartures, isoToLocalInput, localInputToIso,
  mergeStops, nextAt, nextByDestination, onLines, readableOn, sameLine, toDeparture, toItinerary,
} from './lib/logic.js';

const REFRESH_MS = 60000;
const TICK_MS = 10000;
const api = createApi();
const storage = (() => { try { return window.localStorage; } catch { return null; } })();
const store = createStore(storage);
const view = document.getElementById('view');
const side = document.getElementById('side');
const wide = window.matchMedia('(min-width: 60rem)');
const MANY = 150; // mit gemerkten Linien weiter vorausschauen, damit auch seltene dabei sind
const ROWS = 40;
const PREVIEWS = 5; // so viele gemerkte Haltestellen zeigen die nächsten Abfahrten

// ---------- Hilfen ----------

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

// Platzhalter in Form der Zeilen, die gleich kommen
const skeleton = (text, rows = 7) => h('div', { class: 'skeleton', role: 'status' }, h('span', { class: 'hidden' }, text),
  Array.from({ length: rows }, () => h('div', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))));

const lineStyle = (item) => ({ '--line': item.color, '--line-text': item.color && readableOn(item.color) });
const modeClass = (item) => `mode-${item.mode.toLowerCase()}`;
const badge = (item) => h('span', { class: `badge ${modeClass(item)}`, style: lineStyle(item) }, item.line);

function minutes(iso) {
  const c = countdown(iso, Date.now());
  return [h('b', {}, c.value), c.unit && ` ${c.unit}`];
}

function timing(planned, delay) {
  if (!delay) return h('span', { class: 'timing' }, clock(planned), delay === 0 && h('span', { class: 'hidden' }, ' pünktlich'));
  return h('span', { class: 'timing' }, clock(planned), ' ',
    h('span', { class: delay > 0 ? 'late' : 'early' }, `${delay > 0 ? '+' : '−'}${Math.abs(delay)}`));
}

const stopHref = (stop) => `#/halt?${new URLSearchParams({ id: stop.id, name: stop.name, area: stop.area ?? '', lat: stop.lat, lon: stop.lon })}`;

const loadDepartures = async (stop, signal) => {
  const data = await api.departures(stop, signal, store.linesAt(stop.id).length ? MANY : ROWS);
  return data.stopTimes.map(toDeparture).filter(Boolean);
};

// Gemerkte Strecken: ein Tipp sucht die Verbindungen ab jetzt.
const routeList = () => h('ul', { class: 'stops' }, store.routes().map(({ from, to }) => {
  const href = `#/verbindung?${new URLSearchParams({ from: from.id, fromName: from.name, to: to.id, toName: to.name })}`;
  return h('li', {}, h('a', { href, class: 'saved-route', onclick: () => { if (location.hash === href) navigate(); } },
    h('span', {}, from.name), h('span', { class: 'hidden' }, ' nach '), h('span', {}, to.name)));
}));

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
      list.replaceChildren(...stops.map((stop) => h('li', {},
        h('button', { type: 'button', onclick: () => pick(stop) }, h('strong', {}, stop.name), ' ', h('span', {}, stop.area)))));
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

// ---------- Seitenspalte: Suche und gemerkte Haltestellen ----------

function createSide() {
  const { box } = stopPicker({ label: 'Haltestelle', onpick: (stop) => { location.hash = stopHref(stop); } });
  const nearby = h('div', {});
  const saved = h('section', { class: 'saved' });
  const routes = h('section', { class: 'saved' });
  const previews = new Map();
  let loadedAt = 0;

  const link = (stop, preview) => h('li', {}, h('a', { href: stopHref(stop), 'data-stop': stop.id },
    h('span', { class: 'stop-name' }, stop.name, stop.area && h('span', { class: 'muted' }, ` ${stop.area}`)),
    preview && h('span', { class: 'preview' }, preview)));

  function draw() {
    const favorites = store.favorites();
    const focused = document.activeElement?.dataset?.stop;
    routes.hidden = !store.routes().length;
    if (!routes.contains(document.activeElement)) routes.replaceChildren(h('h2', {}, 'Strecken'), routeList());
    saved.replaceChildren(h('h2', {}, 'Gemerkt'), favorites.length
      ? h('ul', { class: 'stops' }, favorites.map((stop, i) => {
        const departures = previews.get(stop.id);
        if (i >= PREVIEWS) return link(stop);
        if (!departures) return link(stop, h('span', { class: 'muted' }, previews.has(stop.id) ? 'Gerade keine Live-Daten' : 'Abfahrten werden geladen'));
        const lines = store.linesAt(stop.id);
        if (lines.length) {
          const mine = nextByDestination(onLines(departures, lines), Date.now());
          return link(stop, mine.length
            ? mine.map((d) => h('span', { class: 'mine' }, badge(d), h('span', { class: 'mine-to' }, d.direction), h('span', { class: 'when' }, minutes(d.actual))))
            : h('span', { class: 'muted' }, 'Von deinen Linien fährt gerade nichts'));
        }
        const next = nextAt(departures, 3, Date.now());
        return link(stop, next.length
          ? next.map((d) => h('span', { class: 'next' }, badge(d), h('span', {}, minutes(d.actual))))
          : h('span', { class: 'muted' }, 'Gerade fährt hier nichts ab'));
      }))
      : h('p', { class: 'muted' }, 'Öffne eine Haltestelle und tippe auf „Merken“. Ihre nächsten Abfahrten stehen dann hier.'));
    mark();
    if (focused) saved.querySelector(`[data-stop="${CSS.escape(focused)}"]`)?.focus();
  }

  function mark() {
    const current = new URLSearchParams(location.hash.split('?')[1]).get('id');
    for (const a of side.querySelectorAll('[data-stop]')) {
      if (a.dataset.stop === current) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    }
  }

  async function load() {
    loadedAt = Date.now();
    await Promise.all(store.favorites().slice(0, PREVIEWS).map(async (stop) => {
      try {
        previews.set(stop.id, await loadDepartures(stop));
      } catch {
        previews.set(stop.id, null);
      }
    }));
    draw();
  }

  function locate() {
    if (!navigator.geolocation) { nearby.replaceChildren(loading('Dein Gerät gibt keinen Standort frei.')); return; }
    nearby.replaceChildren(loading('Standort wird bestimmt …'));
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const stops = mergeStops(await api.nearbyStops(coords.latitude, coords.longitude));
        nearby.replaceChildren(stops.length
          ? h('ul', { class: 'stops' }, stops.map((stop) => link(stop)))
          : loading('Keine Haltestelle in deiner Nähe gefunden.'));
      } catch (error) {
        nearby.replaceChildren(errorBox(error, locate));
      }
    }, () => nearby.replaceChildren(loading('Der Standort ist nicht freigegeben. Erlaube ihn im Browser oder suche nach dem Namen.')),
    { timeout: 10000, maximumAge: 60000 });
  }

  const visible = () => !document.hidden && side.offsetParent !== null;
  function refresh() {
    if (!visible()) return;
    if (Date.now() - loadedAt >= REFRESH_MS || store.favorites().slice(0, PREVIEWS).some((stop) => !previews.has(stop.id))) load();
    draw();
  }
  setInterval(refresh, TICK_MS);
  document.addEventListener('visibilitychange', refresh);

  side.replaceChildren(box,
    h('button', { type: 'button', class: 'button quiet', onclick: locate }, icon('locate'), 'In der Nähe'), nearby, saved, routes);
  return { refresh, changed: (id) => { previews.delete(id); refresh(); } };
}

// ---------- Startseite: Linienplan ----------

function mapView() {
  const path = (points) => `M${points.map((p) => p.join(' ')).join('L')}`;
  const station = (st) => {
    const left = st.side === 'left';
    const half = st.lines.length > 1 && st.id !== 'de-DELFI_de:05382:55101' ? (st.hub ? 15 : 11) : 7;
    const x = left ? st.x - half - 7 : st.x + half + 7;
    const reach = st.label.length * 7 + 14;
    return s('a', { href: stopHref({ ...st, area: '' }), class: st.hub ? 'station hub' : 'station', 'aria-label': st.name },
      s('rect', { class: 'hit', x: left ? x - reach : st.x - half - 6, y: st.y - 19, width: reach + half * 2 + 13, height: 38, rx: 6 }),
      s('rect', { class: store.isFavorite(st.id) ? 'dot saved' : 'dot', x: st.x - half, y: st.y - 7, width: half * 2, height: 14, rx: 7 }),
      s('text', { x, y: st.y + 5, 'text-anchor': left ? 'end' : 'start' }, st.label));
  };
  const colorOf = (name) => LINES.find((l) => l.name === name).color;
  const river = path(RHINE);
  view.replaceChildren(
    h('div', { class: 'map-head' }, h('h2', {}, 'Köln und Bonn'), h('p', { class: 'muted' }, 'Tippe auf eine Haltestelle für ihre Abfahrten.')),
    s('svg', { class: 'map', viewBox: `0 0 ${SIZE.width} ${SIZE.height}`, role: 'group', 'aria-label': 'Linienplan mit den Linien 16, 18, 66 und S12' },
      s('path', { class: 'river', d: river }),
      s('text', { class: 'river-name', x: 0, y: 0, transform: 'translate(226 268) rotate(-90)', 'aria-hidden': 'true' }, 'Rhein'),
      LINES.map((l) => s('path', { class: 'route', d: path(l.points), style: { stroke: l.color } })),
      SIGNS.map(({ line, x, y }) => s('g', { class: 'sign', 'aria-hidden': 'true' },
        s('rect', { x: x - 14, y: y - 10, width: 28, height: 20, rx: 3, style: { fill: colorOf(line) } }),
        s('text', { x, y: y + 5, 'text-anchor': 'middle', style: { fill: readableOn(colorOf(line)) } }, line))),
      STATIONS.map(station)));
  return () => {};
}

// ---------- Abfahrtstafel ----------

let operator = 'alle';

function stopView(params) {
  const stop = { id: params.get('id'), name: params.get('name'), area: params.get('area'), lat: Number(params.get('lat')), lon: Number(params.get('lon')) };
  const board = h('div', { class: 'board' }, skeleton('Abfahrten werden geladen'));
  const status = h('p', { class: 'muted stand', role: 'status' });
  const trips = new Map();
  const controller = new AbortController();
  let departures = null;
  let openTrip = null;
  let loadedAt = 0;
  let failed = null;
  let busy = false;
  if (store.linesAt(stop.id).length) operator = 'meine';
  else if (operator === 'meine') operator = 'alle';

  const saveLabel = h('span', {});
  const save = h('button', { type: 'button', class: 'button', onclick: () => { store.toggleFavorite(stop); showSaved(); draw(); sideList.changed(stop.id); } }, icon('save'), saveLabel);
  function showSaved() {
    const saved = store.isFavorite(stop.id);
    saveLabel.textContent = saved ? 'Gemerkt' : 'Merken';
    save.setAttribute('aria-pressed', saved);
  }

  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Nach Unternehmen filtern' },
    [{ id: 'meine', label: 'Meine' }, ...OPERATORS].map((o) => h('button', { type: 'button', 'data-id': o.id, onclick: () => { operator = o.id; draw(); } }, o.label)));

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
    const rest = data.filter((stop) => Date.parse(stop.arrival ?? stop.departure) > Date.parse(d.actual));
    return h('ol', { class: `strip ${modeClass(d)}`, style: lineStyle(d) }, rest.map((stop) => h('li', { class: stop.cancelled ? 'cancelled' : null },
      h('time', {}, clock(stop.arrival ?? stop.departure)), h('span', {}, stop.name, stop.cancelled ? ' (Halt entfällt)' : ''))));
  }

  function lineToggle(d) {
    const on = store.linesAt(stop.id).some((l) => sameLine(l, d));
    return h('button', { type: 'button', class: 'button wide line-toggle', 'aria-pressed': String(on), 'data-line': d.tripId, onclick: () => {
      store.toggleLine(stop, d);
      showSaved();
      draw();
      sideList.changed(stop.id);
      if (store.linesAt(stop.id).length === 1 && !on) load(); // ab jetzt weiter vorausschauen
    } }, icon('save'), h('span', {}, on ? `Linie ${d.line} in diese Richtung ist gemerkt` : `Linie ${d.line} in diese Richtung merken`));
  }

  function row(d) {
    const open = openTrip === d.tripId;
    return h('li', { class: d.cancelled ? 'departure cancelled' : 'departure' },
      h('button', { type: 'button', 'aria-expanded': String(open), 'data-trip': d.tripId, onclick: () => toggleTrip(d.tripId) },
        badge(d),
        h('span', { class: 'where' },
          h('span', { class: 'direction' }, d.direction),
          h('span', { class: 'meta' }, timing(d.planned, d.delay),
            d.platform && h('span', { class: d.trackChanged ? 'late' : null }, `${d.trackChanged ? 'heute ' : ''}${d.platform}`))),
        h('span', { class: 'when' }, d.cancelled ? h('span', { class: 'late' }, 'entfällt') : minutes(d.actual))),
      open && [h('div', { class: 'line-save' }, lineToggle(d)), d.alerts.map((a) => h('p', { class: 'alert' }, a)), tripDetail(d)]);
  }

  function draw() {
    const { trip: focused, line: focusedLine } = document.activeElement?.dataset ?? {};
    const lines = store.linesAt(stop.id);
    if (!lines.length && operator === 'meine') operator = 'alle';
    chips.firstChild.hidden = !lines.length;
    for (const chip of chips.children) chip.setAttribute('aria-pressed', chip.dataset.id === operator);
    if (!departures) {
      if (failed) board.replaceChildren(errorBox(failed, load));
      return;
    }
    const mine = operator === 'meine';
    const list = filterDepartures(mine ? onLines(departures, lines) : departures, mine ? 'alle' : operator, Date.now()).slice(0, ROWS);
    const name = OPERATORS.find((o) => o.id === operator)?.label;
    const empty = { alle: 'Gerade fährt hier nichts ab.', meine: 'Von deinen Linien fährt in nächster Zeit nichts.' };
    const hint = store.isFavorite(stop.id) && !lines.length && list.length > 0
      && h('p', { class: 'notice' }, 'Tippe auf eine Abfahrt, um ihre Linie zu merken. Die Startseite zeigt dann nur noch deine Linien.');
    board.replaceChildren(...[hint, list.length
      ? h('ol', { class: 'departures' }, list.map(row))
      : h('p', { class: 'notice' }, empty[operator] ?? `Unter den nächsten Abfahrten ist keine von „${name}“.`)].filter(Boolean));
    if (focused) board.querySelector(`[data-trip="${CSS.escape(focused)}"]`)?.focus();
    if (focusedLine) board.querySelector(`[data-line="${CSS.escape(focusedLine)}"]`)?.focus();
    status.textContent = failed ? `${errorText(failed)} Du siehst den Stand von ${clock(new Date(loadedAt))}.` : `Stand ${clock(new Date(loadedAt))}`;
  }

  async function load() {
    if (busy) return;
    busy = true;
    try {
      departures = await loadDepartures(stop, controller.signal);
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
    h('header', { class: 'head' },
      h('a', { class: 'back', href: '#/' }, icon('back'), 'Übersicht'),
      h('h1', {}, stop.name), stop.area && h('p', { class: 'muted' }, stop.area),
      h('div', { class: 'actions' }, save,
        h('a', { class: 'button', href: `#/verbindung?${new URLSearchParams({ from: stop.id, fromName: stop.name })}` }, 'Verbindung ab hier'))),
    chips, board, status);
  draw();
  load();
  return () => { controller.abort(); clearInterval(tick); clearInterval(retry); document.removeEventListener('visibilitychange', wake); };
}

// ---------- Verbindungen ----------

const search = { from: null, to: null, when: 'jetzt', time: '' };

function routeView(params) {
  if (params.get('from')) search.from = { id: params.get('from'), name: params.get('fromName') };
  if (params.get('to')) { search.to = { id: params.get('to'), name: params.get('toName') }; search.when = 'jetzt'; }
  const results = h('div', { class: 'results', 'aria-live': 'polite' });
  let controller;
  let pages = null;

  const form = h('form', { class: 'journey', onsubmit: (e) => { e.preventDefault(); start(); } });

  const saveLabel = h('span', {});
  const save = h('button', { type: 'button', class: 'button quiet', onclick: () => { store.toggleRoute(search.from, search.to); showSaved(); sideList.refresh(); } }, icon('save'), saveLabel);
  function showSaved() {
    save.hidden = !search.from || !search.to;
    if (save.hidden) return;
    const saved = store.isRoute(search.from, search.to);
    saveLabel.textContent = saved ? 'Strecke gemerkt' : 'Strecke merken';
    save.setAttribute('aria-pressed', saved);
  }
  const choose = (end) => ({ onpick: (stop) => { search[end] = stop; showSaved(); }, onclear: () => { search[end] = null; showSaved(); } });

  function drawForm() {
    const from = stopPicker({ label: 'Von', value: search.from?.name, ...choose('from') });
    const to = stopPicker({ label: 'Nach', value: search.to?.name, ...choose('to') });
    const time = h('input', { type: 'datetime-local', id: 'time', value: search.time || isoToLocalInput(new Date().toISOString()), 'aria-label': 'Datum und Uhrzeit', oninput: (e) => { search.time = e.target.value; } });
    time.hidden = search.when === 'jetzt';
    const when = h('select', { id: 'when', 'aria-label': 'Zeitpunkt', onchange: (e) => {
      search.when = e.target.value;
      time.hidden = search.when === 'jetzt';
      if (!time.hidden && !search.time) { time.value = isoToLocalInput(new Date().toISOString()); search.time = time.value; }
    } }, [['jetzt', 'Jetzt losfahren'], ['ab', 'Abfahrt um'], ['an', 'Ankunft bis']].map(([v, t]) => h('option', { value: v, selected: v === search.when }, t)));
    form.replaceChildren(
      h('h1', {}, 'Verbindung'),
      h('div', { class: 'from-to' }, from.box, to.box,
        h('button', { type: 'button', class: 'swap', 'aria-label': 'Start und Ziel tauschen', onclick: () => { [search.from, search.to] = [search.to, search.from]; drawForm(); form.querySelector('.swap').focus(); } }, icon('swap'))),
      h('div', { class: 'form-row' }, when, time, h('button', { type: 'submit', class: 'button primary' }, 'Suchen')), save);
    showSaved();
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
    if (!side) results.replaceChildren(skeleton('Verbindungen werden gesucht', 4));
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

  // Das Band zeigt die Fahrt im Maßstab der Zeit: breite Abschnitte dauern länger.
  function band(it) {
    if (!it.legs.some((l) => l.kind === 'ride')) return h('span', { class: 'band' }, h('span', { class: 'on-foot' }, 'Fußweg'));
    return h('span', { class: 'band' }, it.legs.map((l) => (l.kind === 'ride'
      ? h('span', { class: `ride-part ${modeClass(l)}`, style: { ...lineStyle(l), 'flex-grow': String(l.duration) } }, l.line)
      : h('span', { class: 'walk-part', style: { 'flex-grow': String(l.duration) } }, h('span', { class: 'hidden' }, ' Fußweg ')))));
  }

  function itinerary(it) {
    const first = it.legs.find((l) => l.kind === 'ride');
    const change = it.transfers === 0 ? 'ohne Umstieg' : `${it.transfers} ${it.transfers === 1 ? 'Umstieg' : 'Umstiege'}`;
    return h('li', { class: it.cancelled ? 'cancelled' : null }, h('details', {},
      h('summary', {},
        h('span', { class: 'span' }, `${clock(it.start)} – ${clock(it.end)}`),
        h('span', { class: 'length' }, durationText(it.duration)),
        band(it),
        h('span', { class: 'meta' }, it.cancelled ? h('span', { class: 'late' }, 'Fahrt entfällt') : change,
          first?.departureDelay > 0 && h('span', { class: 'late' }, `Abfahrt +${first.departureDelay}`),
          first?.fromPlatform && h('span', {}, `ab ${first.fromPlatform}`)),
        icon('open')),
      h('div', { class: 'legs' }, it.legs.map(legView))));
  }

  function legView(l) {
    if (l.kind === 'walk') return h('p', { class: 'walk' }, `${durationText(l.duration)} Fußweg${l.distance ? `, ${l.distance} m` : ''}`);
    const point = (name, planned, delay, platform, changed) => h('li', { class: 'end' }, timing(planned, delay),
      h('span', {}, h('strong', {}, name), platform && h('span', { class: changed ? 'late' : 'muted' }, ` ${changed ? 'heute ' : ''}${platform}`)));
    return h('div', { class: 'ride' },
      h('p', {}, badge(l), ' ', l.direction && `Richtung ${l.direction}`, l.cancelled && h('span', { class: 'late' }, ' entfällt')),
      l.alerts.map((a) => h('p', { class: 'alert' }, a)),
      h('ol', { class: `strip ${modeClass(l)}`, style: lineStyle(l) },
        point(l.from, l.plannedStart, l.departureDelay, l.fromPlatform, l.trackChanged),
        l.stops.length > 0 && h('li', { class: 'between' }, h('details', {}, h('summary', {}, `${l.stops.length} ${l.stops.length === 1 ? 'Zwischenhalt' : 'Zwischenhalte'}`),
          h('ul', {}, l.stops.map((stop) => h('li', {}, stop.time && `${clock(stop.time)} `, stop.name))))),
        point(l.to, l.plannedEnd, l.arrivalDelay, l.toPlatform, false)));
  }

  drawForm();
  view.replaceChildren(form, results);
  if (params.get('to')) start();
  else if (store.routes().length && !wide.matches) results.replaceChildren(h('h2', {}, 'Gemerkte Strecken'), routeList());
  return () => controller?.abort();
}

// ---------- Navigation ----------

const sideList = createSide();
let leave = () => {};
function navigate() {
  leave();
  const [path, query = ''] = location.hash.slice(1).split('?');
  const params = new URLSearchParams(query);
  const views = { '/halt': stopView, '/verbindung': routeView };
  document.body.dataset.view = views[path] ? path.slice(1) : 'home';
  leave = (views[path] ?? mapView)(params);
  sideList.refresh();
  const tab = path === '/verbindung' ? 'verbindung' : 'abfahrten';
  for (const a of document.querySelectorAll('[data-tab]')) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.title = path === '/halt' ? `${params.get('name')} – Fahrpläne` : 'Fahrpläne';
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => { navigate(); (document.body.dataset.view === 'home' && !wide.matches ? side : view).focus({ preventScroll: true }); });
navigate();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
