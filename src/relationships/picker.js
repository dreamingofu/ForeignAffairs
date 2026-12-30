// The two-country picker: comboboxes over the whole directory, and the address each choice leads to.
import { matchCountries } from '../countries/match.js';
import { html, raw } from '../lib/html.js';
import { icons } from '../icons.js';
import { pageLink } from './lib.js';

const SIDES = { first: 'First country', second: 'Second country' };
const PAGE = 8;

/* ---------- Choices ---------- */

/** Everything the box offers. The country on the other side stays listed, but it cannot be chosen twice. */
export function optionsFor(directory, query, taken = '') {
  const found = query.trim() ? matchCountries(directory, query) : directory;
  return found.map((c) => ({ slug: c.slug, name: c.name, region: c.region, taken: c.slug === taken }));
}

/** The option a key moves to, or -1 when none can be chosen. Arrows go round at the ends. */
export function step(options, active, key) {
  const free = options.flatMap((o, i) => (o.taken ? [] : [i]));
  const next = {
    ArrowDown: () => free.find((i) => i > active) ?? free[0],
    ArrowUp: () => free.findLast((i) => i < active) ?? free.at(-1),
    PageDown: () => free.find((i) => i >= active + PAGE) ?? free.at(-1),
    PageUp: () => free.findLast((i) => i <= active - PAGE) ?? free[0],
  }[key]();
  return next ?? -1;
}

/* ---------- Addresses ---------- */

/** Where a choice on one side leads. The other side and the filters stay. */
export const pickAddress = ({ slug, other, types }, side, picked) => (side === 'first'
  ? pageLink(picked, picked === other ? '' : other, types)
  : pageLink(slug, picked, types));

export const isOldest = (search) => new URLSearchParams(search).get('order') === 'oldest';
/** Adds or removes the reading order of dated records. The start page has none. */
export function withOrder(address, oldest) {
  const plain = address.replace('&order=oldest', '');
  return oldest && plain.includes('?') ? `${plain}&order=oldest` : plain;
}

/* ---------- Markup ---------- */

export function optionList(side, options, active, query) {
  if (!options.length) return html`<li role="option" aria-disabled="true" aria-selected="false">No country matches “${query}”.</li>`;
  return html`${options.map((o, i) => html`<li id="${side}-${i}" role="option" aria-selected="${String(i === active)}" data-slug="${o.slug}" ${o.taken ? raw('aria-disabled="true"') : ''}><span>${o.name}</span><small>${o.taken ? 'Already chosen' : o.region}</small></li>`)}`;
}

const box = (side, placeholder) => html`<div class="pick">
    <label for="pick-${side}">${SIDES[side]}</label>
    <input id="pick-${side}" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="options-${side}" autocomplete="off" spellcheck="false" placeholder="${placeholder}" />
    ${icons.down}
    ${side === 'second' && html`<button class="clear" data-action="clearSecond" aria-label="Remove the second country" title="Remove the second country" hidden>${icons.close}</button>`}
    <ul class="options" id="options-${side}" role="listbox" aria-label="${SIDES[side]}" hidden></ul>
  </div>`;

export const pickerView = () => html`${box('first', 'Type or choose a country')}
  <button class="swap" data-action="swap" aria-label="Swap the two countries" title="Swap the two countries"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h17m-5-5 5 5-5 5M21 16H4m5-5-5 5 5 5"/></svg></button>
  ${box('second', 'Add a country to compare')}
  <a class="reset" href="relationships.html">Reset</a>
  <p class="fine">Choose one country to see its ties, or any two to see what is recorded between them.</p>`;

/* ---------- Behaviour ---------- */

/** `onPick` receives the address of the new selection. `update` shows the page that is open. */
export function createPicker(root, { directory, onPick }) {
  root.innerHTML = pickerView();
  let page = { slug: '', other: '', types: [] };
  const chosen = (side) => (side === 'first' ? page.slug : page.other);
  const nameOf = (slug) => directory.find((c) => c.slug === slug)?.name ?? '';

  function combobox(side) {
    const input = root.querySelector(`#pick-${side}`);
    const list = root.querySelector(`#options-${side}`);
    let options = [];
    let active = -1;

    function paint(query) {
      list.innerHTML = optionList(side, options, active, query);
      mark();
    }
    function mark() {
      list.querySelectorAll('[data-slug]').forEach((el, i) => el.setAttribute('aria-selected', String(i === active)));
      if (active < 0) { input.removeAttribute('aria-activedescendant'); return; }
      input.setAttribute('aria-activedescendant', `${side}-${active}`);
      list.children[active].scrollIntoView({ block: 'nearest' });
    }
    function show(query) {
      options = optionsFor(directory, query, chosen(side === 'first' ? 'second' : 'first'));
      const current = query.trim() ? -1 : options.findIndex((o) => o.slug === chosen(side));
      active = current >= 0 ? current : step(options, -1, 'ArrowDown');
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      paint(query.trim());
    }
    /** Closes the list and puts back the name of the open page, so a half-typed name never looks chosen. */
    function close() {
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      input.value = nameOf(chosen(side));
    }
    function pick(index) {
      const option = options[index];
      if (!option || option.taken) return;
      const same = option.slug === chosen(side);
      const address = pickAddress(page, side, option.slug);
      close();
      if (!same) onPick(address);
      input.select();
    }

    input.addEventListener('focus', () => input.select());
    input.addEventListener('click', () => (list.hidden ? show('') : close()));
    input.addEventListener('input', () => show(input.value));
    input.addEventListener('blur', close);
    input.addEventListener('keydown', (event) => {
      if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'].includes(event.key)) {
        event.preventDefault();
        if (list.hidden) show('');
        else { active = step(options, active, event.key); mark(); }
      } else if (event.key === 'Enter' && !list.hidden) { event.preventDefault(); pick(active); }
      else if (event.key === 'Escape' && !list.hidden) { event.preventDefault(); close(); input.select(); }
    });
    list.addEventListener('mousedown', (event) => event.preventDefault()); // Keeps focus, and so the list, until the click lands.
    list.addEventListener('click', (event) => {
      const option = event.target.closest('[data-slug]');
      if (option) pick([...list.children].indexOf(option));
    });
    return { input, close };
  }

  const boxes = { first: combobox('first'), second: combobox('second') };
  return {
    focus: (side) => boxes[side].input.focus(),
    update(next) {
      const moved = next.slug !== page.slug || next.other !== page.other;
      page = next;
      if (moved) { boxes.first.close(); boxes.second.close(); } // A redraw of the same page leaves an open list alone.
      boxes.second.input.disabled = !page.slug;
      root.querySelector('.swap').disabled = !page.other;
      root.querySelector('.clear').hidden = !page.other;
      root.querySelector('.reset').hidden = !page.slug;
    },
  };
}
