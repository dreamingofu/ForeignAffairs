import { places } from '../data/gazetteer.js';
import { byline, sourceRole, sources } from '../data/sources.js';
import { isSpanish } from './language.js';

// Groups articles that probably describe the same event, by comparing headline wording.
// It prefers to miss a match over joining two different events, and it verifies nothing.

const WINDOW = 24 * 3600e3;
const MIN_SHARED = 3;
const MIN_DISTINCTIVE = 2;
const MIN_OVERLAP = 0.55;
const MIN_DISTINCTIVE_SAME_ES = 4;
const MIN_OVERLAP_SAME_ES = 0.72;

const TRACKING_PARAMS = new Set(['fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ocid', 'ref', 'src', 'at_medium', 'at_campaign', 'at_bbc_team', 'ns_mchannel', 'ns_source', 'ns_campaign', 'ns_linkname', 'ns_fee']);

/** Feeds belonging to one publisher share an id so they are counted once. Works before and after news-sources merge. */
export function publisherOf(id, list = sources) {
  const entry = list.find((s) => s.id === id);
  return entry?.publisher ?? entry?.id ?? id;
}

const roleOf = (id, list = sources) => list.find((s) => s.id === id)?.role ?? (list === sources ? sourceRole(id) : null);
const sourceLanguage = (id, list = sources) => list.find((s) => s.id === id)?.language ?? 'en';

/** Canonical page address for duplicate detection, keeping non-tracking query parameters. */
export function canonicalLink(value) {
  try {
    const url = new URL(value);
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (key.startsWith('utm_') || TRACKING_PARAMS.has(key.toLowerCase())) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url.href;
  } catch {
    return null;
  }
}

const SPELLING = [
  [/\bzelenskyy\b/gi, 'Zelensky'],
  [/\bkiev\b/gi, 'Kyiv'],
  [/\bodessa\b/gi, 'Odesa'],
  [/\bkharkov\b/gi, 'Kharkiv'],
];

const stemEn = (word) => (word.length > 4 ? word.replace(/(ings?|ed|es|s|e)$/, '') : word);
const stemEs = (word) => {
  if (word.length <= 4) return word;
  return word.replace(/ciones$/, 'cion').replace(/s$/, '').replace(/(?<=[a-z]{4})[oa]$/, '');
};
const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’']s\b/g, '').replace(/[’']/g, '');
const cleanHeadline = (text) => {
  let out = String(text ?? '')
    .replace(/^(?:live|breaking|replay|watch|video|updated?|analysis|opinion|en vivo|en direct[oa]|ultima hora|última hora|v[íi]deo)\s*[:–—-]\s*/iu, '')
    .replace(/\s*[|–—-]\s*(?:bbc(?: news| mundo)?|dw|france ?24|al jazeera|un news)\s*$/iu, '')
    .trim();
  for (const [pattern, replacement] of SPELLING) out = out.replace(pattern, replacement);
  return out;
};
const words = (text) => plain(text).match(/[\p{L}\d]+/gu) ?? [];
const token = (word, lang = 'en') => (lang === 'es' ? stemEs : stemEn)(word.toLowerCase());
const tokens = (text, lang = 'en') => words(text).map((w) => token(w, lang));

const IGNORED_EN = new Set(tokens(`a an the and or but nor of in on at to for from by with without into onto over under after before during as is are was were be been
  being it its this that these those he she they his her their we you your our who what when where why how which will would could can may might must should do does did
  has have had not no more most than then up down out off about against between amid near while if so`));
const IGNORED_ES = new Set(tokens(`el la los las un una unos unas de del al y e o u ni en por para con sin sobre tras entre contra desde hasta ante bajo hacia que como cual quien quienes cuando donde porque
  se su sus le les lo es son fue era ser estar esta este estos estas ese esa esos esas mas pero no si ya muy otra otras otro otros`, 'es'));

// Common news words. They describe countless events, so sharing them says little.
const COMMON_EN = new Set([...places.flatMap((p) => p.names.flatMap((n) => tokens(n, 'en'))), ...tokens(`un one two three four five six seven eight nine ten dozens hundreds thousands
  dead die dies died dying death deaths kill kills killed killing injured injures wounded hurt victims people man woman men women children
  war attack attacks strike strikes struck airstrike air missile missiles drone drones bomb bombs bombing military troops army forces fire fighting conflict ceasefire truce
  shooting crash earthquake quake flood floods flooding storm storms wildfire heatwave protest protests protesters rally evacuate evacuation force forced emergency crisis threat threaten
  president prime minister pm government parliament court election elections vote votes leader leaders official officials police meeting talks deal
  say says said tell tells told warn warns warned call calls urge urges hit hits claim claims report reports video live updates analysis explained know
  new year years day days week month hours time first last next latest top major world country state city north south east west northern southern eastern western central
  january february march april june july august september october november december monday tuesday wednesday thursday friday saturday sunday`)]);

const COMMON_ES = new Set([...places.flatMap((p) => [...p.names, ...p.es].flatMap((n) => tokens(n, 'es'))), ...tokens(`onu ee uu eeuu uno dos tres cuatro cinco seis siete ocho nueve diez decenas cientos miles
  muerto muerta muertos muertas fallecidos fallecidas muere murio murieron muerte heridos heridas victimas personas hombre mujer ninos
  guerra ataque ataques ataco bombardeo bombardeos misil misiles dron drones bomba bombas ejercito militar tropas fuerzas conflicto tregua tiroteo choque operacion capacidad
  terremoto sismo inundacion inundaciones tormenta incendio incendios huracan protesta protestas manifestantes evacuar emergencia crisis amenaza amenazan supuesta supuesto
  presidente primer ministro gobierno parlamento congreso tribunal eleccion elecciones voto votos lider lideres oficial oficiales policia reunion conversaciones acuerdo medidas seguridad habla reforma pensiones
  dice dicen dijo afirma asegura niega advierte pide insta deja saldo reporte video vivo noticias ultima hora analisis nuevo nueva nuevos nuevas expertos preguntas
  ano anos dia dias semana mes horas tiempo primero ultimo proximo mundo pais estado ciudad isla norte sur este oeste centro costa`, 'es')]);

const ignoredFor = (lang) => (lang === 'es' ? IGNORED_ES : IGNORED_EN);
const commonFor = (lang) => (lang === 'es' ? COMMON_ES : COMMON_EN);

const RECURRING = /\b(?:list of key events|press briefing|rueda de prensa|resumen diario|live updates)\b/i;
const EDITION_MARK = /\b(?:day\s+[\d,]+|(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}|\d{1,2}\s+de\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre))\b/i;

function editionOf(title) {
  if (!RECURRING.test(title)) return null;
  return title.match(EDITION_MARK)?.[0].toLowerCase() ?? null;
}

/** Capitalised words that do not open a sentence: probably names. */
function namesIn(text, lang) {
  const parts = text.split(/\s+/);
  const ignored = ignoredFor(lang);
  const common = commonFor(lang);
  return parts.slice(1).filter((word, i) => /^[^\p{L}]*\p{Lu}/u.test(word) && !/[.:!?|–—][”’"')]*$/.test(parts[i]))
    .flatMap((w) => tokens(w, lang)).filter((t) => !common.has(t) && !ignored.has(t));
}

const normPlace = (name) => name.replace(/^United States$/, 'US');
const placeList = (place) => (place?.name ? [normPlace(place.name), ...(place.also ?? []).map(normPlace)] : []);

function describe(article, feedSources = sources) {
  const cleanedTitle = cleanHeadline(article.title);
  const declared = sourceLanguage(article.source, feedSources);
  const lang = declared.startsWith('es') || isSpanish(`${cleanedTitle} ${article.summary ?? ''}`) ? 'es' : 'en';
  const ignored = ignoredFor(lang);
  const names = new Set([...namesIn(cleanedTitle, lang), ...namesIn(article.summary ?? '', lang)]);
  const title = new Set(tokens(cleanedTitle, lang).filter((t) => !ignored.has(t)));
  return {
    source: article.source,
    page: canonicalLink(article.link),
    edition: editionOf(cleanedTitle),
    lang,
    time: article.publishedAt,
    title,
    names: [...title].filter((t) => names.has(t)),
    all: new Set([...title, ...tokens(article.summary ?? '', lang)]),
    places: placeList(article.place),
  };
}

/** Same label, or a city or state and its own country ("Kyiv, Ukraine" and "Ukraine"). */
const samePlace = (a, b) => a === b || a.endsWith(`, ${b}`) || b.endsWith(`, ${a}`);
const placesMatch = (a, b) => a.some((x) => b.some((y) => samePlace(x, y)));

function sameEvent(a, b, feedSources = sources) {
  if (a.page && b.page && a.page === b.page && a.source === b.source) return true;
  // Distinct notices from the same official institution must never collapse by template wording.
  if (a.source === b.source && roleOf(a.source, feedSources)) return false;
  if (a.lang !== b.lang) return false;
  if (a.edition && b.edition && a.edition !== b.edition) return false;
  if (a.time === null || b.time === null || Math.abs(a.time - b.time) > WINDOW) return false;
  const placed = a.places.length > 0 && b.places.length > 0;
  if (placed && !placesMatch(a.places, b.places)) return false;
  // Each headline names something the other article never mentions.
  if (a.names.some((t) => !b.all.has(t)) && b.names.some((t) => !a.all.has(t))) return false;
  const common = commonFor(a.lang);
  const shared = [...a.title].filter((t) => b.title.has(t));
  const anchored = placed || shared.some((t) => a.names.includes(t) || b.names.includes(t));
  const samePublisherEs = a.lang === 'es' && publisherOf(a.source, feedSources) === publisherOf(b.source, feedSources);
  const minDistinctive = samePublisherEs ? MIN_DISTINCTIVE_SAME_ES : MIN_DISTINCTIVE;
  const minOverlap = samePublisherEs ? MIN_OVERLAP_SAME_ES : MIN_OVERLAP;
  return Boolean(anchored) && shared.length >= MIN_SHARED
    && shared.filter((t) => !common.has(t)).length >= minDistinctive
    && shared.length / Math.min(a.title.size, b.title.size) >= minOverlap;
}

/** Adds a `group` to each article. An article joins a group only if it matches every member. */
export function groupCoverage(articles, feedSources = sources) {
  const groups = [];
  const found = new Map();
  const oldestFirst = [...articles].sort((a, b) => (a.publishedAt ?? 0) - (b.publishedAt ?? 0));
  for (const article of oldestFirst) {
    const about = describe(article, feedSources);
    let group = groups.find((g) => g.members.every((m) => sameEvent(m, about, feedSources)));
    if (!group) groups.push(group = { id: article.id, members: [] });
    group.members.push(about);
    found.set(article, group.id);
  }
  return articles.map((article) => ({ ...article, group: found.get(article) }));
}

const newestFirst = (a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0);
const pageKeyOf = (article) => {
  const page = canonicalLink(article.link);
  return page ? `${article.source}:${page}` : null;
};

/** One story per group: its newest article, with deduplicated coverage and older page aliases. */
export function toStories(articles, pool = articles) {
  const stories = new Map();
  for (const article of articles) {
    const key = article.group ?? article.id;
    if (!stories.has(key) || newestFirst(article, stories.get(key)) < 0) stories.set(key, article);
  }
  return [...stories.values()].map((story) => {
    if (!story.group) return story;
    const seenIds = new Set();
    const members = pool
      .filter((a) => a.group === story.group && !seenIds.has(a.id) && seenIds.add(a.id))
      .sort(newestFirst);
    const chosenPage = pageKeyOf(story);
    const keptPages = new Map();
    const aliases = [];
    for (const member of members) {
      const pageKey = pageKeyOf(member);
      if (!pageKey) {
        keptPages.set(member.id, member);
        continue;
      }
      if (!keptPages.has(pageKey)) {
        keptPages.set(pageKey, member);
      } else if (member.id === story.id && pageKey === chosenPage) {
        aliases.push(keptPages.get(pageKey).id);
        keptPages.set(pageKey, member);
      } else {
        aliases.push(member.id);
      }
    }
    const coverage = [...keptPages.values()].sort(newestFirst).map(({
      id, source, title, summary, link, publishedAt, dateOnly, occurredAt, archivedAt, place, author, summaryTruncated,
    }) => ({
      id,
      source,
      title,
      ...(summary !== undefined && { summary }),
      link,
      publishedAt,
      ...(dateOnly && { dateOnly }),
      ...(occurredAt !== undefined && { occurredAt }),
      ...(archivedAt !== undefined && { archivedAt }),
      ...(place && { place }),
      ...(author !== undefined && { author }),
      ...(summaryTruncated && { summaryTruncated }),
    }));
    return { ...story, coverage, ...(aliases.length > 0 && { aliases }) };
  });
}

const sourcesOf = (story) => [...new Set((story.coverage ?? []).map((c) => c.source))];
/** Different news publishers. Feeds sharing a publisher count once, and institutions never count as publishers. */
export const publisherCount = (story) => new Set(sourcesOf(story).filter((id) => !sourceRole(id)).map((id) => publisherOf(id))).size;

/** "2 publishers", with any institution named beside them. */
export function publishersText(story) {
  const count = publisherCount(story);
  const institutions = sourcesOf(story).filter(sourceRole).map(byline);
  return [...(count ? [`${count} ${count === 1 ? 'publisher' : 'publishers'}`] : []), ...institutions].join(' and ');
}

/** Takes a new response, but keeps the last headlines of any source the server has nothing for. */
export function mergeLive(previous, { items, sources: nextSources }) {
  const kept = (id) => previous.sources.find((s) => s.id === id && s.fetchedAt !== null);
  const lost = new Set(nextSources.filter((s) => s.fetchedAt === null && kept(s.id)).map((s) => s.id));
  return {
    items: groupCoverage([...items, ...previous.items.filter((i) => lost.has(i.source))]),
    sources: nextSources.map((s) => (lost.has(s.id) ? { ...s, fetchedAt: kept(s.id).fetchedAt, stale: true } : s)),
  };
}
