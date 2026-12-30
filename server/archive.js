import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { safeLink } from '../src/data/sources.js';
import { dateOf, DAY, DAYS } from '../src/intelligence/history.js';

export const RETENTION = 7 * 24 * 3600e3;
const BUSY_TIMEOUT = 250; // SQLite calls block the server, so a locked file must give up quickly.
// Made with the first edition, so that an archive which can only be read still opens.
const EDITION_TABLES = `
  CREATE TABLE IF NOT EXISTS editions (date TEXT PRIMARY KEY, captured_at INTEGER NOT NULL, edition TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS edition_changes (
    date TEXT NOT NULL, version INTEGER NOT NULL, report TEXT NOT NULL, seen_at INTEGER NOT NULL, change TEXT NOT NULL, PRIMARY KEY (date, version, report)
  );
  CREATE TRIGGER IF NOT EXISTS editions_fixed BEFORE UPDATE ON editions BEGIN SELECT RAISE(ABORT, 'A saved edition never changes'); END`;
/** The first of the completed UTC dates that are still kept. */
const oldestDate = (now) => dateOf((Math.floor(now / DAY) - DAYS) * DAY);
const defaultPath = fileURLToPath(new URL('../.data/news.sqlite', import.meta.url));

/**
 * Keeps the articles seen in real feeds for seven days in a local SQLite file.
 * The file is opened on first use. No method throws: the live feeds must work without the archive.
 */
export function createArchive({ path = process.env.MERIDIAN_ARCHIVE || defaultPath } = {}) {
  let db = null;
  const reported = new Map(); // The last failure of the archive and of the editions in it.

  function open() {
    if (db) return db;
    // Loaded here, because a Node version without SQLite should only lose the archive.
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
    mkdirSync(dirname(path), { recursive: true });
    const opened = new DatabaseSync(path);
    try {
      opened.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT};
        CREATE TABLE IF NOT EXISTS articles (
          id TEXT PRIMARY KEY, item TEXT NOT NULL, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL
        )`);
    } catch (error) {
      opened.close();
      throw error;
    }
    db = opened;
    return db;
  }

  function close() {
    try { db?.close(); } catch { /* It is unusable either way. */ }
    db = null;
  }

  /** Runs one step. After a failure the file is opened again next time, so a passing problem heals itself. */
  function attempt(step, name = 'news archive') {
    try {
      const value = step(open());
      reported.delete(name);
      return { ok: true, value };
    } catch (error) {
      close();
      if (reported.get(name) !== error.message) console.warn(`The ${name} is unavailable: ${error.message}`);
      reported.set(name, error.message);
      return { ok: false };
    }
  }

  const attemptEditions = (step) => attempt(step, 'store of saved briefings');
  const hasEditions = (database) => database.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'editions'").get() !== undefined;

  return {
    /** Stores `sightings` of `{ item, firstSeen, lastSeen }` and removes what was last seen over seven days ago. Returns whether it worked. */
    record(sightings, now) {
      return attempt((database) => {
        database.exec('BEGIN IMMEDIATE');
        const save = database.prepare(`INSERT INTO articles (id, item, first_seen, last_seen) VALUES (?, ?, ?, ?)
          ON CONFLICT (id) DO UPDATE SET item = excluded.item, last_seen = excluded.last_seen
          WHERE excluded.last_seen >= last_seen`); // Another server on this file may have written something newer.
        for (const { item, firstSeen, lastSeen } of sightings) save.run(item.id, JSON.stringify(item), firstSeen, lastSeen);
        database.prepare('DELETE FROM articles WHERE last_seen < ?').run(now - RETENTION);
        database.exec('COMMIT');
      }).ok; // Closing the file after a failure also rolls back.
    },

    /** Articles first seen in the last seven days that are not in `current`, newest first. */
    read(current, now) {
      const { ok, value } = attempt((database) => {
        const rows = database.prepare('SELECT id, item, first_seen FROM articles WHERE first_seen >= ? ORDER BY last_seen DESC, first_seen DESC')
          .all(now - RETENTION);
        const ids = new Set(current.map((i) => i.id));
        // A publisher can reissue one page under a new id. Only its latest version is listed.
        const links = new Set(current.map((i) => i.link));
        const items = rows.flatMap((row) => {
          const item = JSON.parse(row.item);
          if (ids.has(row.id) || links.has(item.link) || !safeLink(item.link, item.source)) return [];
          links.add(item.link);
          return [{ ...item, archivedAt: row.first_seen }];
        }).sort((a, b) => b.archivedAt - a.archivedAt || (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
        return { items, since: rows.length ? Math.min(...rows.map((r) => r.first_seen)) : null };
      });
      return { ok, items: value?.items ?? [], since: value?.since ?? null };
    },

    /** Per page, however often it was reissued: its source, and publication and first sight in milliseconds. A date without a time counts as no publication time. */
    firstSightings() {
      const { ok, value } = attempt((database) => database.prepare(`SELECT json_extract(item, '$.source') AS source,
          CASE WHEN json_extract(item, '$.dateOnly') THEN NULL ELSE json_extract(item, '$.publishedAt') END AS publishedAt, min(first_seen) AS firstSeen
        FROM articles GROUP BY json_extract(item, '$.link')`).all()); // SQLite takes the other columns from the row with the minimum.
      return { ok, rows: value ?? [] };
    },

    /** Keeps the edition of a date. If the date has one already, that one stays. Returns whether it worked. */
    saveEdition(edition) {
      return attemptEditions((database) => {
        database.exec(EDITION_TABLES);
        database.prepare('INSERT OR IGNORE INTO editions (date, captured_at, edition) VALUES (?, ?, ?)').run(edition.date, edition.capturedAt, JSON.stringify(edition));
      }).ok;
    },

    /** Notes what changed after an edition was saved. The edition itself stays as it is. */
    addVersion(date, version, seenAt, changes) {
      return attemptEditions((database) => {
        database.exec('BEGIN IMMEDIATE');
        const add = database.prepare('INSERT OR IGNORE INTO edition_changes (date, version, report, seen_at, change) VALUES (?, ?, ?, ?, ?)');
        for (const change of changes) add.run(date, version, change.report, seenAt, JSON.stringify(change));
        database.exec('COMMIT');
      }).ok;
    },

    /** The rows of the last seven completed dates, newest first, as they are stored. `server/editions.js` reads them. */
    editionRows(now) {
      const { ok, value } = attemptEditions((database) => (!hasEditions(database) ? null : {
        editions: database.prepare('SELECT date, edition FROM editions WHERE date >= ? ORDER BY date DESC').all(oldestDate(now)),
        changes: database.prepare('SELECT date, version, seen_at AS seenAt, change FROM edition_changes WHERE date >= ? ORDER BY version, seen_at').all(oldestDate(now)),
      }));
      return { ok, editions: value?.editions ?? [], changes: value?.changes ?? [] };
    },

    /** A text that differs whenever the rows would, or null when there are none. */
    editionsMark(now) {
      const { ok, value } = attemptEditions((database) => {
        if (!hasEditions(database)) return null;
        const { count, latest, changes } = database.prepare(`SELECT count(*) AS count, max(captured_at) AS latest,
          (SELECT count(*) FROM edition_changes WHERE date >= ?) AS changes FROM editions WHERE date >= ?`).get(oldestDate(now), oldestDate(now));
        return count ? `${count}-${latest}-${changes}` : null;
      });
      return { ok, mark: value ?? null };
    },

    /** Deletes the editions of dates that the Archive no longer offers. */
    pruneEditions(now) {
      return attemptEditions((database) => {
        if (!hasEditions(database)) return;
        for (const table of ['edition_changes', 'editions']) database.prepare(`DELETE FROM ${table} WHERE date < ?`).run(oldestDate(now));
      }).ok;
    },

    close,
  };
}
