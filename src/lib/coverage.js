import { places } from '../data/gazetteer.js';
import { byline, sourceRole } from '../data/sources.js';

// Groups articles that probably describe the same event, by comparing headline wording.
// It prefers to miss a match over joining two different events, and it verifies nothing.

const WINDOW = 24 * 3600e3;
const MIN_SHARED = 3;
const MIN_DISTINCTIVE = 2;
const MIN_OVERLAP = 0.55;

const stem = (word) => (word.length > 4 ? word.replace(/(ings?|ed|es|s|e)$/, '') : word);
const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’']s\b/g, '').replace(/[’']/g, '');
const words = (text) => plain(text).match(/[\p{L}\d]+/gu) ?? [];
const token = (word) => stem(word.toLowerCase());
const tokens = (text) => words(text).map(token);

const IGNORED = new Set(tokens(`a an the and or but nor of in on at to for from by with without into onto over under after before during as is are was were be been
  being it its this that these those he she they his her their we you your our who what when where why how which will would could can may might must should do does did
  has have had not no more most than then up down out off about against between amid near while if so`));
// Common news words. They describe countless events, so sharing them says little.
const COMMON = new Set([...places.flatMap((p) => p.names.flatMap(tokens)), ...tokens(`un one two three four five six seven eight nine ten dozens hundreds thousands
  dead die dies died dying death deaths kill kills killed killing injured injures wounded hurt victims people man woman men women children
  war attack attacks strike strikes struck airstrike air missile missiles drone drones bomb bombs bombing military troops army forces fire fighting conflict ceasefire truce
  shooting crash earthquake quake flood floods flooding storm storms wildfire heatwave protest protests protesters rally evacuate evacuation force forced emergency crisis threat threaten
  president prime minister pm government parliament court election elections vote votes leader leaders official officials police meeting talks deal
  say says said tell tells told warn warns warned call calls urge urges hit hits claim claims report reports video live updates analysis explained know
  new year years day days week month hours time first last next latest top major world country state city north south east west northern southern eastern western central
  january february march april june july august september october november december monday tuesday wednesday thursday friday saturday sunday`)]);

/** Capitalised words that do not open a sentence: probably names. */
function namesIn(text) {
  const parts = text.split(/\s+/);
  return parts.slice(1).filter((word, i) => /^[^\p{L}]*\p{Lu}/u.test(word) && !/[.:!?|–—][”’"')]*$/.test(parts[i]))
    .flatMap(tokens).filter((t) => !COMMON.has(t) && !IGNORED.has(t));
}

function describe(article) {
  const names = new Set([...namesIn(article.title), ...namesIn(article.summary)]);
  const title = new Set(tokens(article.title).filter((t) => !IGNORED.has(t)));
  return {
    time: article.publishedAt,
    title,
    names: [...title].filter((t) => names.has(t)),
    all: new Set([...title, ...tokens(article.summary)]),
    place: article.place?.name.replace(/^United States$/, 'US') ?? null,
  };
}

/** Same label, or a city or state and its own country ("Kyiv, Ukraine" and "Ukraine"). */
const samePlace = (a, b) => a === b || a.endsWith(`, ${b}`) || b.endsWith(`, ${a}`);

function sameEvent(a, b) {
  if (a.time === null || b.time === null || Math.abs(a.time - b.time) > WINDOW) return false;
  const placed = a.place && b.place;
  if (placed && !samePlace(a.place, b.place)) return false;
  // Each headline names something the other article never mentions.
  if (a.names.some((t) => !b.all.has(t)) && b.names.some((t) => !a.all.has(t))) return false;
  const shared = [...a.title].filter((t) => b.title.has(t));
  const anchored = placed || shared.some((t) => a.names.includes(t) || b.names.includes(t));
  return Boolean(anchored) && shared.length >= MIN_SHARED
    && shared.filter((t) => !COMMON.has(t)).length >= MIN_DISTINCTIVE
    && shared.length / Math.min(a.title.size, b.title.size) >= MIN_OVERLAP;
}

/** Adds a `group` to each article. An article joins a group only if it matches every member. */
export function groupCoverage(articles) {
  const groups = [];
  const found = new Map();
  const oldestFirst = [...articles].sort((a, b) => (a.publishedAt ?? 0) - (b.publishedAt ?? 0));
  for (const article of oldestFirst) {
    const about = describe(article);
    let group = groups.find((g) => g.members.every((m) => sameEvent(m, about)));
    if (!group) groups.push(group = { id: article.id, members: [] });
    group.members.push(about);
    found.set(article, group.id);
  }
  return articles.map((article) => ({ ...article, group: found.get(article) }));
}

const newestFirst = (a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0);

/** One story per group: its newest article, with every article from the pool in `coverage`. */
export function toStories(articles, pool = articles) {
  const stories = new Map();
  for (const article of articles) {
    const key = article.group ?? article.id;
    if (!stories.has(key) || newestFirst(article, stories.get(key)) < 0) stories.set(key, article);
  }
  return [...stories.values()].map((story) => (story.group ? {
    ...story,
    coverage: pool.filter((a) => a.group === story.group).sort(newestFirst)
      .map(({ id, source, title, link, publishedAt, dateOnly }) => ({ id, source, title, link, publishedAt, ...(dateOnly && { dateOnly }) })),
  } : story));
}

const sourcesOf = (story) => [...new Set((story.coverage ?? []).map((c) => c.source))];
/** Different news publishers. An institution that reports on itself is not one. */
export const publisherCount = (story) => sourcesOf(story).filter((id) => !sourceRole(id)).length;

/** "2 publishers", with any institution named beside them. */
export function publishersText(story) {
  const count = publisherCount(story);
  const institutions = sourcesOf(story).filter(sourceRole).map(byline);
  return [...(count ? [`${count} ${count === 1 ? 'publisher' : 'publishers'}`] : []), ...institutions].join(' and ');
}

/** Takes a new response, but keeps the last headlines of any source the server has nothing for. */
export function mergeLive(previous, { items, sources }) {
  const kept = (id) => previous.sources.find((s) => s.id === id && s.fetchedAt !== null);
  const lost = new Set(sources.filter((s) => s.fetchedAt === null && kept(s.id)).map((s) => s.id));
  return {
    items: groupCoverage([...items, ...previous.items.filter((i) => lost.has(i.source))]),
    sources: sources.map((s) => (lost.has(s.id) ? { ...s, fetchedAt: kept(s.id).fetchedAt, stale: true } : s)),
  };
}
