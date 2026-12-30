// Background marks and lines on the world map, and popups that also work from the keyboard.
import L from 'leaflet';
import { esc, html } from '../lib/html.js';
import { storiesNaming } from './chokepoints.js';
import { BACKGROUND, detailLimits, detailSide, repeats, tuckedNames } from './lib.js';
import { chokepointDetail, infrastructureDetail, pairName, tieDetail } from './views.js';

/** A popup that opens on the side of its mark where the map can make room for it, and scrolls if that is not enough. */
const Detail = L.Popup.extend({
  _updateLayout() { // Leaflet calls this once the text is in place, and reads `offset` right after it.
    const layout = () => L.Popup.prototype._updateLayout.call(this);
    layout();
    const map = this._map;
    const { options } = this;
    const { y } = map.getSize();
    const limits = L.latLngBounds(map.options.maxBounds);
    const at = (lat) => map.project([lat, this._latlng.lng]).y;
    const mark = at(this._latlng.lat);
    const full = this._container.offsetHeight;
    const { below, height } = detailSide({
      height: full,
      lowest: mark - at(limits.getNorth()),
      highest: y - (at(limits.getSouth()) - mark),
      top: options.autoPanPaddingTopLeft[1],
      bottom: y - options.autoPanPaddingBottomRight[1],
    });
    if (height < full) {
      options.maxHeight = height - 28; // The frame around the text.
      layout();
    }
    options.offset = [0, below ? this._container.offsetHeight + 36 : 7]; // Its lower margin is 20 pixels, so this leaves 16 for the mark.
    this._container.classList.toggle('below', below);
  },
});

/** Opens a mark's details and moves focus into them. Escape closes them and goes `back` to where the reader was. */
export function openDetail(marker, back, takeFocus = true) {
  marker.openPopup();
  const box = marker.getPopup().getElement();
  if (!box) return;
  box.onkeydown = (press) => {
    if (press.key !== 'Escape') return;
    press.stopPropagation();
    marker.closePopup();
    back.focus();
  };
  if (takeFocus) box.querySelector('.leaflet-popup-content a, .leaflet-popup-close-button')?.focus({ preventScroll: true });
}

/** Gives a pin its name, and makes Enter and Space do what a click does. Leaflet does neither for these icons. */
export function pressable(marker, label, onPress) {
  marker.on('add', () => {
    const pin = marker.getElement();
    pin.setAttribute('aria-label', label);
    pin.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (onPress) onPress();
      else openDetail(marker, pin);
    });
  });
  return marker;
}

/** `content` is read each time the popup opens. `room` measures the free part of the map, and makes some when asked. */
export function bindDetail(layer, content, room, maxWidth = 280) {
  let shown = false;
  layer.on('popupopen', () => { shown = true; }).on('popupclose', () => { shown = false; });
  const popup = new Detail();
  return layer.bindPopup(popup.setContent(() => {
    const free = room(!shown);
    Object.assign(popup.options, detailLimits(free, maxWidth), {
      autoPanPaddingTopLeft: [free.left, free.top], autoPanPaddingBottomRight: [free.right, free.bottom],
    });
    return content();
  }));
}

/** The strokes of a path, from the lowest up. Each has a style for every day and one for while its details are open. */
const strokes = ({ color, dash, pipe }) => [
  [{ color: '#102a4c', weight: 13, opacity: 0 }, { color: '#102a4c', weight: 13, opacity: 0.95 }],
  [{ color: '#fff', weight: pipe ? 7 : 6, opacity: pipe ? 0.8 : 0.45 }, { color: '#ffd54d', weight: 10, opacity: 1 }],
  [{ color, weight: pipe ? 4.5 : 3.4, opacity: 1, dashArray: dash }, { color, weight: pipe ? 5.5 : 4.4, opacity: 1, dashArray: dash }],
  ...(pipe ? [[{ color: '#fff', weight: 1.2, opacity: 1 }, { color: '#fff', weight: 1.4, opacity: 1 }]] : []),
];

/**
 * Marks for single places, with a line where there is a path. `events` are the stories in view.
 * `onChoose` hears which item has its details open, and when they close.
 */
export function drawPlaces(id, items, room, events, onChoose) {
  const { one } = BACKGROUND[id];
  const group = L.layerGroup();
  const detail = (item, stories) => String(id === 'chokepoints' ? chokepointDetail(item, stories) : infrastructureDetail(item, stories));
  const marks = [];
  const markers = new Map();
  const paths = new Map(items.filter((item) => item.path).map((item) => [item.id, []]));
  /** Brings out the chosen item. Its path is traced in full, and the others of its layer step back. */
  const choose = (item, on) => {
    markers.get(item.id).getElement()?.classList.toggle('chosen', on);
    if (item.path) for (const [key, own] of paths) for (const { line, plain, strong } of own) {
      const chosen = on && key === item.id;
      line.setStyle(chosen ? strong : { ...plain, opacity: plain.opacity * (on ? 0.35 : 1) });
      if (chosen) line.bringToFront();
    }
    onChoose(item, on);
  };
  const add = (item, layer) => {
    const mark = { item, layer, seen: '' };
    marks.push(mark);
    group.addLayer(bindDetail(layer, () => {
      const stories = storiesNaming(item, events);
      mark.seen = titles(stories);
      return detail(item, stories);
    }, room));
    return layer.on('popupopen', () => choose(item, true)).on('popupclose', () => choose(item, false));
  };
  for (const item of items) for (const shift of item.path ? repeats(item.path) : []) {
    const line = item.path.map(([lat, lng]) => [lat, lng + shift]);
    for (const [plain, strong] of strokes(BACKGROUND[id])) {
      const stroke = L.polyline(line, { ...plain, interactive: false, smoothFactor: 0.5 });
      paths.get(item.id).push({ line: stroke, plain, strong });
      group.addLayer(stroke);
    }
    // A wide unseen line makes the thin one easy to click. The mark on it does the same for the keyboard.
    add(item, L.polyline(line, { color: '#000', opacity: 0, weight: 16 })).bindTooltip(esc(item.name), { sticky: true, className: 'tip' });
  }
  for (const item of items) markers.set(item.id, pressable(add(item, L.marker(item.at, {
    zIndexOffset: -400, // Stories lie on top. The name below the mark stays free.
    icon: L.divIcon({ html: String(html`<i></i><span>${item.short}</span>`), className: id === 'chokepoints' ? 'choke' : `choke place ${id}`, iconSize: [24, 24] }),
  })), `${item.name}, ${one.toLowerCase()}, background`));
  return {
    group,
    items,
    marker: (key) => markers.get(key),
    /** Redraws only details that are open and whose stories changed. */
    setEvents(next) {
      events = next;
      for (const { item, layer, seen } of marks) {
        if (layer.isPopupOpen() && titles(storiesNaming(item, events)) !== seen) layer.getPopup().update();
      }
    },
  };
}
const titles = (stories) => JSON.stringify(stories.map((e) => [e.id, e.title]));

/** Hides names that would cover another mark or name. They return on hover, on focus and closer in. */
export function tidyNames(stage) {
  const marks = [...stage.querySelectorAll('.choke')];
  const names = marks.map((el, mark) => ({ el, mark, fixed: !el.matches('.place') })).sort((a, b) => b.fixed - a.fixed);
  for (const { el } of names) el.classList.remove('tucked');
  for (const name of names) name.rect = name.el.querySelector('span').getBoundingClientRect();
  const tucked = tuckedNames(names, marks.map((el) => el.querySelector('i').getBoundingClientRect()));
  names.forEach(({ el }, i) => el.classList.toggle('tucked', tucked.has(i)));
}

export function drawTies(id, ties, room) {
  const { label, color, dash } = BACKGROUND[id];
  const group = L.layerGroup();
  const plain = { interactive: false, lineCap: 'butt', smoothFactor: 0.5 };
  for (const tie of ties) for (const shift of tie.copies) {
    const line = tie.line.map(([lat, lng]) => [lat, lng + shift]);
    group.addLayer(L.polyline(line, { ...plain, color: '#fff', weight: 5, opacity: 0.75 }));
    group.addLayer(L.polyline(line, { ...plain, color, dashArray: dash, weight: 2.6 }));
    for (const end of [line[0], line.at(-1)]) group.addLayer(L.circleMarker(end, { interactive: false, radius: 4, weight: 1.5, color: '#fff', fillColor: color, fillOpacity: 1 }));
    // A wide unseen line makes the thin one easy to click. The panel lists the same records for the keyboard.
    const hit = L.polyline(line, { color: '#000', opacity: 0, weight: 16 })
      .bindTooltip(`${esc(pairName(tie))}<br>${esc(label)}`, { sticky: true, className: 'tip' });
    group.addLayer(bindDetail(hit, () => String(tieDetail(tie)), room, 300));
  }
  return group;
}
