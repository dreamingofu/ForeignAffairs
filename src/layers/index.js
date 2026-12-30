// The Layers and Infrastructure controls of the world map. They live beside #controls, which the page script redraws on its own.
import L from 'leaflet';
import directory from '../countries/directory.json';
import { html } from '../lib/html.js';
import { chokepoints } from './chokepoints.js';
import { drawPlaces, drawTies, openDetail, tidyNames } from './draw.js';
import {
  BACKGROUND, INFRASTRUCTURE, countSubjects, createState, enterInfrastructure, freeRoom, hiddenStories, resetState, setAll, setInfrastructure, setLayer, storiesOn,
} from './lib.js';
import { infrastructurePanel, itemList, openInfrastructure, openLabel, panel, rowDetail, storyCount } from './views.js';
import './layers.css';

const CLOSE_UP = 5.2; // Near enough to show every name.
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/** `onChange` runs when a reader changes which stories show, and `onWorld` when they ask for the whole map. */
export function createLayers(stage, { map, onChange, onWorld }) {
  let state = createState();
  let events = [];
  let entered = false; // The first visit to Infrastructure turns its layers on. Later ones keep the reader's choice.
  const loading = {};
  const waiting = new Set(); // Layers whose data is on its way.
  const data = new Map([['chokepoints', chokepoints]]);
  const group = L.layerGroup();
  const drawn = new Map();

  const root = document.createElement('section');
  root.className = 'layers';
  root.hidden = true;
  root.setAttribute('aria-label', 'Map layers');
  root.innerHTML = html`<div class="layers-bar">
      <button type="button" class="layers-open" data-layers="infrastructure" aria-expanded="false" aria-controls="infrastructure-panel"></button>
      <button type="button" class="layers-open" data-layers="layers" aria-expanded="false" aria-controls="layers-panel"></button></div>
    <div class="layers-panel" id="infrastructure-panel" hidden>${infrastructurePanel(state)}</div>
    <div class="layers-panel" id="layers-panel" hidden>${panel(state)}</div><p class="sr-only" role="status"></p>`;
  stage.insertBefore(root, stage.querySelector('#controls'));
  const panels = Object.fromEntries(['infrastructure', 'layers'].map((name) => [name, {
    opener: root.querySelector(`.layers-open[data-layers="${name}"]`), box: root.querySelector(`#${name}-panel`), label: '',
  }]));
  let current = null; // The open panel. There is room for one.
  const announce = (text) => { root.querySelector('[role="status"]').textContent = text; };

  const edge = () => (current ? stage.getBoundingClientRect().right - panels[current].box.getBoundingClientRect().left : 0);

  /** While a panel covers the right of the map, the map may move further, so marks in the far east can come clear of it. */
  const bounds = map.options.maxBounds;
  const stretched = L.latLngBounds(bounds.getSouthWest(), [bounds.getNorth(), bounds.getEast() + 180]);
  function stretch() {
    const next = current && !root.hidden ? stretched : bounds;
    if (map.options.maxBounds !== next) map.setMaxBounds(next);
  }

  /** The part of the map that no control covers. A panel over most of a narrow map closes when details need `space`. */
  function room(space) {
    if (space && edge() > map.getSize().x / 2) open(null);
    const rects = (selector) => [...stage.querySelectorAll(selector)].map((el) => el.getBoundingClientRect());
    return freeRoom(stage.getBoundingClientRect(), { top: rects('.filters, .layers-bar, .notice'), left: rects('.zoom'), bottom: rects('.timeline') }, edge());
  }

  function relabel(name, markup) {
    const { opener, label } = panels[name];
    if (label !== String(markup)) opener.innerHTML = panels[name].label = String(markup);
  }
  /** Runs on every step of playback, so it writes only what changed and announces nothing. */
  function updateCounts() {
    for (const [id, count] of Object.entries(countSubjects(events))) {
      const el = root.querySelector(`[data-count="${id}"]`);
      if (el.textContent !== String(count)) el.textContent = count;
    }
    relabel('layers', openLabel(hiddenStories(events, state)));
    relabel('infrastructure', openInfrastructure(state));
  }

  /** Opens one panel, or none. Closing returns focus to the button that opened it. */
  function open(name) {
    const last = current;
    current = name;
    for (const [id, { opener, box }] of Object.entries(panels)) {
      box.hidden = id !== name;
      opener.setAttribute('aria-expanded', String(id === name));
    }
    stretch();
    if (!name) { if (last) panels[last].opener.focus({ preventScroll: true }); return; }
    if (last) panels[name].opener.focus({ preventScroll: true }); // The button pressed may be in the panel that closed.
    if (name !== 'infrastructure' || entered) return;
    entered = true;
    const next = enterInfrastructure(state);
    if (next !== state) change(next, 'All infrastructure layers shown');
  }

  /** Marks the item whose details are open in the list, and says so when its path is traced. */
  function onChoose(id, item, on) {
    root.querySelector(`[data-find="${id}/${item.id}"]`)?.[on ? 'setAttribute' : 'removeAttribute']('aria-current', 'true');
    if (on && item.path) announce(`${item.name} highlighted on the map`);
  }

  let frame = 0;
  function tidy() {
    cancelAnimationFrame(frame);
    if (drawn.size) frame = requestAnimationFrame(() => tidyNames(stage));
  }
  map.on('zoomend', tidy);

  const detail = (id) => root.querySelector(`[data-detail="${id}"]`);
  const list = (id) => root.querySelector(`[data-list="${id}"]`);
  const note = (id, text) => {
    const markup = html`<p class="fine">${text}</p>`;
    detail(id).innerHTML = markup;
    if (list(id)) list(id).innerHTML = markup;
  };

  function erase(id) {
    if (drawn.has(id)) group.removeLayer(drawn.get(id).group);
    drawn.delete(id);
    detail(id).innerHTML = '';
  }

  function fillLists() {
    for (const id of INFRASTRUCTURE) if (data.has(id) && !list(id).querySelector('details')) list(id).innerHTML = itemList(id, data.get(id));
  }
  fillLists();

  /** Fetches what a layer needs. The three from infrastructure.js arrive together. */
  async function load(id) {
    const { type } = BACKGROUND[id];
    const file = type ? 'ties' : 'infrastructure';
    try {
      const module = await (loading[file] ??= type ? import('./ties.js') : import('./infrastructure.js'));
      if (type) data.set(id, module.tiesFor(type, directory));
      else for (const kind of INFRASTRUCTURE.slice(1)) data.set(kind, module.infrastructure.filter((item) => item.kind === kind));
    } catch (error) {
      delete loading[file];
      throw error;
    }
    fillLists();
  }

  async function draw(id) {
    const { type, label } = BACKGROUND[id];
    if (!data.has(id)) {
      if (waiting.has(id)) return;
      waiting.add(id);
      note(id, 'Loading…');
      try {
        await load(id);
      } catch {
        waiting.delete(id);
        state = setLayer(state, id, false);
        sync();
        note(id, 'This layer did not load. Reload the page to try again.');
        announce(`${label} did not load`);
        return;
      }
      waiting.delete(id);
      if (!state.background.has(id)) return; // Turned off while it loaded.
    }
    const items = data.get(id);
    drawn.set(id, type ? { group: drawTies(id, items, room) } : drawPlaces(id, items, room, events, (item, on) => onChoose(id, item, on)));
    group.addLayer(drawn.get(id).group);
    detail(id).innerHTML = type || id === 'chokepoints' ? rowDetail(id, items) : '';
    tidy();
  }

  /** Brings the boxes and the background in line with the state. */
  function sync() {
    for (const input of root.querySelectorAll('[data-layer]')) {
      const { layer } = input.dataset;
      input.checked = state.stories.has(layer) || state.background.has(layer);
    }
    for (const id of Object.keys(BACKGROUND)) {
      if (!state.background.has(id)) erase(id);
      else if (!drawn.has(id)) draw(id);
    }
    updateCounts();
    tidy();
  }

  function change(next, text) {
    const stories = next.stories !== state.stories;
    state = next;
    sync();
    if (stories) onChange();
    const total = events.filter((e) => e.place).length;
    announce(text ?? `${storyCount(total - hiddenStories(events, state))} of ${total} on the map`);
  }

  /** Moves the map to an item and opens its details there. */
  let wanted = null;
  function find(id, key, button) {
    if (!state.background.has(id)) change(setLayer(state, id, true), `${BACKGROUND[id].label} shown`);
    const { items, marker: markerOf } = drawn.get(id);
    const item = items.find((i) => i.id === key);
    const marker = markerOf(key);
    let back = button;
    if (edge() > map.getSize().x / 2) { back = panels[current].opener; open(null); } // The panel would cover the place.
    wanted = null; // Stopping a flight ends it, which must not open what it was heading for.
    map.stop();
    map.closePopup();
    wanted = marker;
    map.once('moveend', () => {
      if (wanted !== marker) return;
      wanted = null;
      if (map.hasLayer(marker)) openDetail(marker, back, document.activeElement === back);
    });
    const bounds = L.latLngBounds(item.path ? [...item.path, item.at] : [item.at]);
    const { top, left, right, bottom, width, height } = room();
    const [x, y] = [width, height].map((free) => Math.max(0, Math.min(20, (free - 80) / 2))); // Air around a path.
    const view = { paddingTopLeft: [left + x, top + y], paddingBottomRight: [right + x, bottom + y], maxZoom: CLOSE_UP };
    if (reducedMotion.matches) map.fitBounds(bounds, { ...view, animate: false });
    else map.flyToBounds(bounds, { ...view, duration: 1.1 });
  }

  const buttons = {
    infrastructure: () => open(current === 'infrastructure' ? null : 'infrastructure'),
    layers: () => open(current === 'layers' ? null : 'layers'),
    close: () => open(null),
    reset: () => { entered = false; change(resetState(), 'Layers reset'); },
    all: () => change(setAll(state, true)),
    none: () => change(setAll(state, false)),
    'infrastructure-all': () => change(setInfrastructure(state, true), 'All infrastructure layers shown'),
    'infrastructure-none': () => change(setInfrastructure(state, false), 'All infrastructure layers hidden'),
    world: () => { wanted = null; map.closePopup(); onWorld(); },
  };
  root.addEventListener('click', ({ target }) => {
    buttons[target.closest('[data-layers]')?.dataset.layers]?.();
    const item = target.closest('[data-find]');
    if (item) find(...item.dataset.find.split('/'), item);
  });
  root.addEventListener('change', ({ target }) => {
    const { layer } = target.dataset;
    if (layer) change(setLayer(state, layer, target.checked), BACKGROUND[layer] && `${BACKGROUND[layer].label} ${target.checked ? 'shown' : 'hidden'}`);
  });
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !current) return;
    event.stopPropagation();
    open(null);
  });
  updateCounts();

  return {
    /** Holds the background. It belongs to the world view only. */
    group,
    room,
    show(on) {
      root.hidden = !on;
      stretch();
      wanted = null;
      if (on) tidy(); // The marks were made anew.
    },
    setEvents(next) {
      events = next;
      for (const layer of drawn.values()) layer.setEvents?.(next);
      updateCounts();
    },
    visible: () => storiesOn(events, state),
  };
}
