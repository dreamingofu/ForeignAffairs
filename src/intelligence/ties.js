// Ways from a report to the relationship map. A link says which countries a report names, never how they relate.
import directory from '../countries/directory.json' with { type: 'json' };
import { countriesIn } from '../context/actors.js';
import { html } from '../lib/html.js';

/**
 * The one or two countries a report is about, or none. The headline decides if it names a pair.
 * With several countries no pair is picked, and the estimated place is not used, because it is not a name in the text.
 */
export function tiesOf({ title, summary }) {
  const found = countriesIn(title, summary, directory);
  const headline = found.filter((c) => c.from === 'headline');
  const about = found.length <= 2 ? found : headline.length <= 2 ? headline : [];
  return about.map((c) => c.country);
}

/** The same address as `pageLink` in relationships/lib.js, which would bring every dated record into this page. */
const address = ([here, other]) => `relationships.html?country=${here.slug}${other ? `&with=${other.slug}` : ''}`;

/** `id` lets a redraw return focus to this link. `pairOnly` is for places that already link single countries. */
export function tiesLink(story, { id, pairOnly = false }) {
  const countries = tiesOf(story);
  if (!countries.length || (pairOnly && countries.length < 2)) return '';
  return html`<p class="ties-link"><a href="${address(countries)}" data-id="${id}">Explore ties: ${countries.map((c) => c.name).join(' and ')}</a> <span>Named in this report</span></p>`;
}
