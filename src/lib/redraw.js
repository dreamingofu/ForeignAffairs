// Replaces parts of a page without disturbing the reader: only what changed, keeping focus and place.

const ATTRIBUTES = ['href', 'data-action', 'data-id'];
const same = (a, b) => a.tagName === b.tagName && ATTRIBUTES.every((name) => a.getAttribute(name) === b.getAttribute(name));

/** Ignores wording such as "5m ago", which the page keeps current by itself. */
const lasting = (markup) => markup.replace(/(<time\b[^>]*>)[^<]*/g, '$1');
export const sameMarkup = (a, b) => typeof a === 'string' && lasting(a) === lasting(b);

/** The counterpart of `control` after a redraw. Repeated controls are matched by their order. */
export function findAgain(before, control, after) {
  const matches = after.filter((c) => same(c, control));
  const index = before.filter((c) => same(c, control)).indexOf(control);
  return matches[index] ?? matches[0] ?? null;
}

/** How far the first of `before` that is still listed has moved, or null if none is. */
export function scrollShift(before, after) {
  const kept = before.find(({ key }) => after.has(key));
  return kept ? after.get(kept.key) - kept.top : null;
}

const drawn = new WeakMap();
/** Fills `box` with named parts and redraws only those whose markup changed. */
export function paint(box, parts) {
  const names = Object.keys(parts);
  if ([...box.children].map((el) => el.dataset.part).join() !== names.join()) {
    box.replaceChildren(...names.map(() => document.createElement('div')));
    names.forEach((name, i) => { box.children[i].dataset.part = name; });
  }
  names.forEach((name, i) => {
    const el = box.children[i];
    const markup = String(parts[name] || '');
    if (sameMarkup(drawn.get(el), markup)) return;
    drawn.set(el, markup);
    el.innerHTML = markup;
  });
}

const controls = (box) => [...box.querySelectorAll('a, button, summary')];
/** A story in a subject timeline or a saved edition can also be a headline of the page, so there its own id is the key. Hidden ones have no place. */
const headlines = (box) => [...box.querySelectorAll(':is(h2, h3) a[href^="#/story/"], .subject-day h4 a, .saved-story h4 a')].filter((el) => !el.closest('details:not([open])'))
  .map((el) => ({ key: el.dataset.id ?? el.getAttribute('href'), rect: el.getBoundingClientRect() }));

/** Runs `draw`, then puts focus and the story being read back where they were. A reader at the top stays there. */
export function keepPlace(box, draw) {
  const top = box.scrollTop;
  const focused = box.contains(document.activeElement) ? document.activeElement : null;
  const before = focused && controls(box);
  const edge = box.getBoundingClientRect().top;
  const reading = top > 0 ? headlines(box).filter(({ rect }) => rect.bottom > edge).map(({ key, rect }) => ({ key, top: rect.top })) : [];
  draw();
  if (top > 0) {
    const shift = scrollShift(reading, new Map(headlines(box).map(({ key, rect }) => [key, rect.top])));
    box.scrollTop = shift === null ? top : box.scrollTop + shift;
  }
  if (focused && !focused.isConnected) (findAgain(before, focused, controls(box)) ?? box.closest('main'))?.focus({ preventScroll: true });
}
