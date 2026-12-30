import { takeArchive } from '../src/context/archive.js';
import { safeLink } from '../src/data/sources.js';
import { buildEdition, dateOf, DAY } from '../src/intelligence/history.js';
import { canonicalLink } from '../src/lib/coverage.js';
import { FORMAT, isEdition, isStory, isVersion } from '../src/lib/editions.js';

const GRACE = 15 * 60e3; // How long after midnight a source may take before the edition is saved without it.
const LIMIT = 3600e3; // Anything saved later would no longer show how the date ended.
const MAX_VERSIONS = 50; // Some publishers test headlines against each other, without an end.
const MAX_IDS = 20; // Kept per report, because some publishers reissue a page with every update.

/* ---------- Capture ---------- */

/** What may be kept of a report: headline, attribution and link. Summaries stay out. */
const reportOf = ({ id, source, title, link, publishedAt, author }) => ({ id, source, title, link, publishedAt, ...(author && { author }) });

const storyOf = ({ story, at, lane, place, reason, point, evidence }) => ({
  ...reportOf(story), aliases: story.aliases ?? [], at, lane, place, estimated: story.place?.basis !== 'reported', reason, point, evidence,
  coverage: (story.coverage ?? [story]).map(reportOf),
});

/** The edition of a date that has just ended, from what a page would get now. It uses the rules of the Archive page. */
function capture(body, date, now) {
  const archive = takeArchive(undefined, body);
  const held = [...body.items, ...archive.items.map((item) => ({ ...item, archived: true }))];
  const { rows, ...figures } = buildEdition(held, { now, sources: body.sources, archive, day: date });
  return {
    format: FORMAT, ...figures, capturedAt: now, archiveSince: archive.since,
    sources: body.sources.map(({ id, fetchedAt }) => ({ id, fetchedAt })), stories: rows.map(storyOf),
  };
}

/* ---------- Later changes ---------- */

/** What was last noted of each report in an edition, and all ids it is known to have had. `reissues` are the stored rows of all editions. */
function lastNoted({ date, stories, versions }, reissues) {
  const latest = new Map(stories.flatMap((story) => story.coverage).map((r) => [r.id, { report: r.id, source: r.source, title: r.title, link: r.link, ids: new Set([r.id]) }]));
  for (const { report, id } of reissues.filter((row) => row.date === date)) latest.get(report)?.ids.add(id);
  for (const { report, to } of versions.flatMap((v) => v.changes)) {
    const known = latest.get(report);
    if (!known) continue;
    Object.assign(known, { title: to.title, link: to.link });
    known.ids.add(to.id);
  }
  return [...latest.values()];
}

/** The items on the page of a report. A reissue has a new id and the same page. */
function onPage({ source, link }, items) {
  const page = canonicalLink(link);
  return items.filter((item) => item.source === source && canonicalLink(item.link) === page);
}

/** Reports whose headline or address in a feed differs from what was last noted. Why it differs is not known. */
function findChanges(noted, items) {
  return noted.flatMap((known) => {
    const { report, source, title, link, ids } = known;
    const same = onPage(known, items);
    const found = same.length ? same.find((item) => item.title === title) ?? same[0] : items.find((item) => item.source === source && ids.has(item.id));
    if (!found || (same.length && found.title === title)) return [];
    return [{ report, source, from: { title, link }, to: { id: found.id, title: found.title, link: found.link } }];
  });
}

/** Reports whose page a feed lists under an id that is not known yet. Without it, a later move of the page could not be followed. */
function findReissues(noted, items) {
  return noted.flatMap((known) => {
    const ids = onPage(known, items).slice(0, MAX_IDS).map((item) => item.id).filter((id) => id !== known.report);
    return ids.some((id) => !known.ids.has(id)) ? [{ report: known.report, ids }] : [];
  });
}

/* ---------- Reading ---------- */

const isSound = (edition) => isEdition(edition) && edition.stories.every(isStory);

/** One stored edition with its later versions. Throws when any part of it is not as this file writes it. */
function parseEdition({ date, edition }, changes) {
  const value = JSON.parse(edition);
  if (!isSound(value) || value.date !== date) throw new Error('it has another form');
  const versions = new Map();
  for (const { version, seenAt, change } of changes.filter((row) => row.date === date)) {
    if (!versions.has(version)) versions.set(version, { version, seenAt, changes: [] });
    versions.get(version).changes.push(JSON.parse(change));
  }
  if (![...versions.values()].every(isVersion)) throw new Error('a later version has another form');
  return { ...value, versions: [...versions.values()] };
}

/** Every edition that can be read. One that cannot leaves the others alone, and `ok` is then false. */
function readEditions(archive, now) {
  const { ok, editions, changes, ids } = archive.editionRows(now);
  const rows = editions.flatMap((row) => {
    try { return [parseEdition(row, changes)]; } catch { return []; }
  });
  return { ok: ok && rows.length === editions.length, rows, ids };
}

/** Leaves out the wording of reports that may not be shown any more. `isGone` knows what a source has taken back. */
function visible(edition, isGone) {
  const shown = (report) => Boolean(safeLink(report.link, report.source)) && !isGone(report);
  const hidden = new Set();
  const stories = edition.stories.map((story) => {
    const coverage = story.coverage.filter((report) => shown(report) || !hidden.add(report.id));
    if (!coverage.length) return { hidden: true };
    if (coverage.length === story.coverage.length) return story;
    // The rest of the story stays, under a headline that may be shown. The assessment and the context were about all of it.
    return { ...story, ...(shown(story) ? {} : { author: undefined, ...coverage[0], reason: null }), point: null, evidence: null, coverage };
  });
  const versions = edition.versions.map((version) => ({ ...version, changes: version.changes.filter((c) => !hidden.has(c.report)) }))
    .filter((version) => version.changes.length);
  return { ...edition, stories, versions, capped: edition.versions.at(-1)?.version >= MAX_VERSIONS };
}

/* ---------- Service ---------- */

/**
 * Saves the briefing of each UTC date when the date ends, and notes later changes to its headlines.
 * It acts only on feed results that arrive anyway. A date that ended while the server was not running gets no edition.
 */
export function createEditions(archive) {
  let done = null; // The last date saved in this run.
  let pruned = null;
  let failed = false; // Whether an edition that is due could not be saved yet.
  let reported = false;

  /** Keeps the steps apart, so that trouble with a past edition does not cost the next one. */
  function attempt(step) {
    try {
      return step();
    } catch (error) {
      if (!reported) console.warn(`A briefing could not be saved: ${error.message}`);
      reported = true;
      return false;
    }
  }

  /** Returns false when an edition was due and could not be stored. */
  function save({ startedAt, now, statuses, read }) {
    const today = Math.floor(now / DAY) * DAY;
    const date = dateOf(today - DAY);
    if (done === date || startedAt >= today || now - today > LIMIT) return true;
    const late = now >= today + GRACE;
    if (!late && !statuses().every((s) => s.fetchedAt !== null && s.fetchedAt >= today)) return true;
    const body = read();
    if (!late && body.archiveError) return true;
    const edition = capture(body, date, now);
    if (!isSound(edition)) throw new Error('it has a form that could not be read again');
    if (!archive.saveEdition(edition)) return false;
    done = date;
    return true;
  }

  function note(items, now) {
    const { rows, ids } = readEditions(archive, now);
    for (const edition of rows) {
      const version = (edition.versions.at(-1)?.version ?? 1) + 1; // The original is the first.
      if (version > MAX_VERSIONS) continue;
      const noted = lastNoted(edition, ids);
      const changes = findChanges(noted, items);
      const reissues = findReissues(noted, items);
      if (changes.length) archive.addVersion(edition.date, version, now, changes);
      if (reissues.length) archive.addReportIds(edition.date, reissues, MAX_IDS); // No version, because nothing that a reader sees has changed.
    }
  }

  function prune(now) {
    const today = Math.floor(now / DAY) * DAY;
    if (pruned !== today && archive.pruneEditions(now)) pruned = today;
  }

  return {
    /** Runs after each feed result. `observed` is the answer of one feed, or null after a failure. Never throws. */
    update({ observed, now, ...state }) {
      attempt(() => prune(now));
      if (observed?.items.length) attempt(() => note(observed.items, now)); // What cannot be noted now is noticed again at the next answer.
      failed = !attempt(() => save({ now, ...state }));
    },

    /** Says whether there is something new to read, so that pages need not ask. */
    describe(now, saved) {
      const { ok, mark } = archive.editionsMark(now);
      return { mark, error: failed || !ok || !saved };
    },

    list(now, isGone) {
      const { ok, rows } = readEditions(archive, now);
      return { editions: rows.map((edition) => visible(edition, isGone)), error: !ok };
    },
  };
}
