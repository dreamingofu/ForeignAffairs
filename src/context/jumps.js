// Section navigation for a long live guide. It scrolls inside the guide and never touches the route.
import { html, raw } from '../lib/html.js';

const LABELS = { story: 'Story', countries: 'Countries', history: 'History', money: 'Money', sources: 'Sources' };
const NEAR = 2; // Browsers round scroll positions, so equality needs some slack.

/** Sections to offer. While parts are loading, the missing ones hold their place but cannot be used. */
export function jumpItems(present, loading) {
  const items = Object.keys(LABELS).map((key) => ({ key, label: LABELS[key], ready: present.includes(key) })).filter((i) => i.ready || loading);
  return items.length > 1 ? items : [];
}

export const jumpBar = (items, current) => html`${items.map(({ key, label, ready }) => html`<button data-action="jump" data-jump="${key}" ${raw(key === current ? 'aria-current="true"' : '')} ${raw(ready ? '' : 'disabled')}>${label}</button>`)}`;

/** `marks` are in reading order. The last one counts as reached at the end, even if it is too short to scroll to the top. */
export function currentSection(marks, { top, end }) {
  if (end > 0 && top >= end - NEAR) return marks.at(-1)?.key;
  return (marks.findLast((m) => m.top <= top + NEAR) ?? marks[0])?.key;
}

/** Where "Return" leads. Jumps in a row keep the first reading place; reading on after a jump sets a new one. */
export const returnPoint = (jump, top) => (jump && Math.abs(jump.to - top) <= NEAR ? jump.from : top);

/** Runs the bar of one open guide. `resume` is a scroll position to restore as sections load. */
export function followSections(scroll, { resume = 0, onMove }) {
  const bar = scroll.querySelector('.jumps');
  const list = bar.querySelector('.jump-list');
  const back = bar.querySelector('.jump-back');
  const closing = new AbortController();
  const { signal } = closing;
  let jump = null;
  let drawn = '';
  let timer = 0;

  const marks = () => {
    const base = scroll.getBoundingClientRect().top - scroll.scrollTop + bar.offsetHeight + 14;
    return [...scroll.querySelectorAll('[data-section]')].map((el) => {
      const key = el.dataset.section;
      return { key, el, top: key === 'story' ? 0 : el.getBoundingClientRect().top - base };
    });
  };
  const loading = () => Boolean(scroll.querySelector('[data-pending]'));
  const held = () => jump && Math.abs(jump.to - scroll.scrollTop) <= NEAR;

  function draw() {
    const found = marks();
    const current = held() ? jump.key : currentSection(found, { top: scroll.scrollTop, end: scroll.scrollHeight - scroll.clientHeight });
    const items = jumpItems(found.map((m) => m.key), loading());
    const next = JSON.stringify(items);
    if (next !== drawn) {
      drawn = next;
      const focused = list.contains(document.activeElement) && document.activeElement.dataset.jump;
      list.innerHTML = jumpBar(items, current);
      if (focused) list.querySelector(`[data-jump="${focused}"]`)?.focus({ preventScroll: true });
      bar.hidden = !items.length;
    }
    for (const button of list.children) {
      if (button.dataset.jump === current) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
    back.hidden = !jump || Math.abs(jump.from - scroll.scrollTop) <= NEAR;
  }

  function align(key) {
    const mark = marks().find((m) => m.key === key);
    if (mark) scroll.scrollTop = mark.top;
    return mark;
  }

  /** Late sections change the height, so the place the reader asked for is found again. */
  function settle() {
    if (resume) {
      scroll.scrollTop = resume;
      if (scroll.scrollTop >= resume - NEAR || !loading()) resume = 0;
    } else if (held()) {
      align(jump.key);
      jump.to = scroll.scrollTop;
    }
    draw();
  }

  const save = () => {
    clearTimeout(timer);
    if (!resume) onMove(scroll.scrollTop);
  };
  scroll.addEventListener('scroll', () => {
    draw();
    clearTimeout(timer);
    timer = setTimeout(save, 150);
  }, { passive: true, signal });
  for (const type of ['wheel', 'pointerdown', 'keydown']) scroll.addEventListener(type, () => { resume = 0; }, { passive: true, signal });
  const observer = new MutationObserver((changes) => {
    if (changes.some((c) => !bar.contains(c.target))) settle();
  });
  observer.observe(scroll, { childList: true, subtree: true });
  settle();

  return {
    save,
    to(key) {
      const from = returnPoint(jump, scroll.scrollTop);
      const mark = align(key);
      if (!mark) return;
      resume = 0;
      jump = { key, from, to: scroll.scrollTop };
      mark.el.focus({ preventScroll: true }); // Tab continues from the section, and screen readers announce it.
      draw();
    },
    /** Returns false when there is nowhere to return to. */
    back() {
      if (back.hidden) return false;
      const { key, from } = jump;
      jump = null;
      scroll.scrollTop = from;
      draw();
      list.querySelector(`[data-jump="${key}"]`)?.focus({ preventScroll: true });
      return true;
    },
    close() {
      clearTimeout(timer);
      observer.disconnect();
      closing.abort();
    },
  };
}
