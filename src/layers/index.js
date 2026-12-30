// The Layers control of the world map. It lives beside #controls, which the page script redraws on its own.
import L from 'leaflet';
import directory from '../countries/directory.json';
import { html } from '../lib/html.js';
import { chokepoints } from './chokepoints.js';
import { drawChokepoints, drawTies } from './draw.js';
import { BACKGROUND, countSubjects, createState, hiddenStories, resetState, setAll, setLayer, storiesOn } from './lib.js';
import { openLabel, panel, rowDetail, storyCount } from './views.js';
import './layers.css';

/** `onChange` runs when a reader changes which stories show. */
export function createLayers(stage, { onChange }) {
  let state = createState();
  let events = [];
  let ties = null;
  const group = L.layerGroup();
  const drawn = new Map();

  const root = document.createElement('section');
  root.className = 'layers';
  root.hidden = true;
  root.setAttribute('aria-label', 'Map layers');
  root.innerHTML = html`<button type="button" class="layers-open" data-layers="open" aria-expanded="false" aria-controls="layers-panel"></button>
    <div class="layers-panel" id="layers-panel" hidden>${panel(state)}</div><p class="sr-only" role="status"></p>`;
  stage.insertBefore(root, stage.querySelector('#controls'));
  const opener = root.querySelector('.layers-open');
  const box = root.querySelector('.layers-panel');
  const announce = (text) => { root.querySelector('[role="status"]').textContent = text; };

  const edge = () => (box.hidden ? 0 : stage.getBoundingClientRect().right - box.getBoundingClientRect().left);
  const marks = drawChokepoints(edge);

  let label = '';
  /** Runs on every step of playback, so it writes only what changed and announces nothing. */
  function updateCounts() {
    for (const [id, count] of Object.entries(countSubjects(events))) {
      const el = root.querySelector(`[data-count="${id}"]`);
      if (el.textContent !== String(count)) el.textContent = count;
    }
    const next = String(openLabel(hiddenStories(events, state)));
    if (next !== label) opener.innerHTML = label = next;
  }

  function open(on) {
    box.hidden = !on;
    opener.setAttribute('aria-expanded', String(on));
    if (!on) opener.focus({ preventScroll: true });
  }

  const detail = (id) => root.querySelector(`[data-detail="${id}"]`);
  function erase(id) {
    if (drawn.has(id)) group.removeLayer(drawn.get(id));
    drawn.delete(id);
    detail(id).innerHTML = '';
  }

  async function draw(id) {
    const { type } = BACKGROUND[id];
    let items = chokepoints;
    if (type) {
      detail(id).innerHTML = '<p class="fine">Loading…</p>';
      try {
        items = (await (ties ??= import('./ties.js'))).tiesFor(type, directory);
      } catch {
        ties = null;
        state = setLayer(state, id, false);
        sync();
        detail(id).innerHTML = '<p class="fine">This layer did not load. Reload the page to try again.</p>';
        announce(`${BACKGROUND[id].label} did not load`);
        return;
      }
      if (!state.background.has(id) || drawn.has(id)) return; // Turned off, or on twice, while it loaded.
    }
    drawn.set(id, type ? drawTies(id, items, edge) : marks.group);
    group.addLayer(drawn.get(id));
    detail(id).innerHTML = rowDetail(id, items);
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
  }

  function change(next, text) {
    const stories = next.stories !== state.stories;
    state = next;
    sync();
    if (stories) onChange();
    const total = events.filter((e) => e.place).length;
    announce(text ?? `${storyCount(total - hiddenStories(events, state))} of ${total} on the map`);
  }

  const buttons = {
    open: () => open(box.hidden),
    close: () => open(false),
    reset: () => change(resetState(), 'Layers reset'),
    all: () => change(setAll(state, true)),
    none: () => change(setAll(state, false)),
  };
  root.addEventListener('click', (event) => buttons[event.target.closest('[data-layers]')?.dataset.layers]?.());
  root.addEventListener('change', ({ target }) => {
    const { layer } = target.dataset;
    if (layer) change(setLayer(state, layer, target.checked), BACKGROUND[layer] && `${BACKGROUND[layer].label} ${target.checked ? 'shown' : 'hidden'}`);
  });
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || box.hidden) return;
    event.stopPropagation();
    open(false);
  });
  updateCounts();

  return {
    /** Holds the background. It belongs to the world view only. */
    group,
    edge,
    show(on) { root.hidden = !on; },
    setEvents(next) {
      events = next;
      marks.setEvents(next);
      updateCounts();
    },
    visible: () => storiesOn(events, state),
  };
}
