const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value) => String(value).replace(/[&<>"']/g, (c) => entities[c]);

class Safe {
  constructor(value) { this.value = value; }
  toString() { return this.value; }
}

const render = (value) => {
  if (value === null || value === undefined || value === false) return '';
  if (Array.isArray(value)) return value.map(render).join('');
  return value instanceof Safe ? value.value : esc(value);
};

/** Tagged template that escapes every interpolation except nested html`` results. */
export const html = (strings, ...values) =>
  new Safe(strings.reduce((out, s, i) => out + render(values[i - 1]) + s));
/** Marks a trusted, hard-coded string (icons) as safe. */
export const raw = (value) => new Safe(value);
