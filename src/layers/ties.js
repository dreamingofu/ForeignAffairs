// Lines between countries, from the dated records of the relationship map. Loaded only when a reader asks for one.
import { records } from '../relationships/records.js';
import { arc, linksFor, pageLink } from '../relationships/lib.js';
import { pairs } from '../countries/deep/index.js';
import { BACKGROUND } from './lib.js';

const RECENT = 2022;
/** Leaves out what ended long ago, which a line on today's map would misrepresent. Treaties stay, each with its date. */
export const isCurrent = (r) => r.sort >= RECENT || Boolean(r.now) || /\btoday\b/.test(r.date) || /\btreaty\b/i.test(r.title);

const BEND = Object.values(BACKGROUND).map((b) => b.type).filter(Boolean);
const researched = [...new Set([...records.flatMap((r) => r.between), ...Object.values(pairs).flatMap((p) => p.slugs)])].sort();

/** One line per pair of countries, with the records behind it, newest first. */
export function tiesFor(type, directory) {
  const find = (slug) => directory.find((c) => c.slug === slug);
  return researched.flatMap((slug) => linksFor(slug, { directory, profiles: null }).filter((link) => link.slug > slug).flatMap((link) => {
    const kept = link.records.filter((r) => r.type === type && isCurrent(r));
    if (!kept.length) return [];
    const between = [find(slug), find(link.slug)];
    const line = arc(between[0].at[0], between[1].at[0], 0.1 + BEND.indexOf(type) * 0.06); // Types between one pair stay apart.
    const lngs = line.map(([, lng]) => lng);
    // A line that leaves the map on one side is drawn again where it comes back on the other.
    const copies = Math.min(...lngs) < -180 ? [0, 360] : Math.max(...lngs) > 180 ? [0, -360] : [0];
    return [{ id: `${type}/${slug}/${link.slug}`, between, records: kept, line, copies, href: pageLink(slug, link.slug, [type]) }];
  }));
}
