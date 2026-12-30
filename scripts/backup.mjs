// Copies the news archive to a new file, also while the server uses it, or checks such a copy. Guide: docs/archive.md
import { createHash } from 'node:crypto';
import { closeSync, lstatSync, mkdtempSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const USAGE = `Usage: node backup.mjs NEW_FILE [--source ARCHIVE]
       node backup.mjs --check FILE
The source is MERIDIAN_ARCHIVE, or else .data/news.sqlite in the project folder, unless --source names one.`;
const LOCK_WAIT = 3000; // The server holds its lock for a moment only.
// One step, because every write in between would start the copy over. This is the most Node accepts; Node 24 refuses SQLite's own -1.
const ALL_PAGES = 2 ** 31 - 1;
const SIDE_FILES = ['-journal', '-wal', '-shm'];
// As server/archive.js creates it.
const COLUMNS = JSON.stringify([
  { name: 'id', type: 'TEXT', notnull: 0, pk: 1 },
  { name: 'item', type: 'TEXT', notnull: 1, pk: 0 },
  { name: 'first_seen', type: 'INTEGER', notnull: 1, pk: 0 },
  { name: 'last_seen', type: 'INTEGER', notnull: 1, pk: 0 },
]);

const exists = (path) => lstatSync(path, { throwIfNoEntry: false }) !== undefined; // A link to nothing counts too.

function requireFile(path) {
  if (!statSync(path, { throwIfNoEntry: false })?.isFile()) throw new Error(`There is no file at ${path}`);
}

function requireVacant(path) {
  for (const name of [path, ...SIDE_FILES.map((suffix) => path + suffix)]) {
    if (exists(name)) throw new Error(`${name} already exists. Nothing was changed.`);
  }
}

/** Reads a file that no one is using. Throws unless it is a complete, sound archive. */
function inspect(path) {
  const url = pathToFileURL(path);
  url.searchParams.set('immutable', '1'); // SQLite then creates no files beside it.
  const db = new DatabaseSync(url, { readOnly: true });
  try {
    // The check below overlooks a last page that is cut short.
    const { bytes } = db.prepare('SELECT page_size * page_count AS bytes FROM pragma_page_size, pragma_page_count').get();
    if (bytes !== statSync(path).size) throw new Error('it is not complete');
    const [{ integrity_check: result }] = db.prepare('PRAGMA integrity_check').all();
    if (result !== 'ok') throw new Error(`it is damaged (${result.split('\n')[0]})`);
    const columns = db.prepare(`SELECT name, type, "notnull", pk FROM pragma_table_info('articles')`).all();
    if (JSON.stringify(columns) !== COLUMNS) throw new Error('it has no articles table as Meridian makes it');
    const { bad } = db.prepare(`SELECT count(*) AS bad FROM articles
      WHERE NOT json_valid(item) OR typeof(first_seen) <> 'integer' OR typeof(last_seen) <> 'integer'`).get();
    if (bad) throw new Error(`${bad} of its articles cannot be read`);
    // Made with the first saved edition, so older archives have neither table.
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name IN ('editions', 'edition_changes')").all().map((t) => t.name);
    for (const [table, column] of [['editions', 'edition'], ['edition_changes', 'change']]) {
      if (tables.includes(table) && db.prepare(`SELECT count(*) AS bad FROM ${table} WHERE NOT json_valid(${column})`).get().bad) throw new Error('some of its saved editions cannot be read');
    }
    const editions = tables.includes('editions') ? db.prepare('SELECT count(*) AS count FROM editions').get().count : 0;
    return { ...db.prepare('SELECT count(*) AS count, min(first_seen) AS first, max(last_seen) AS last FROM articles').get(), editions };
  } finally {
    db.close();
  }
}

function describe({ count, first, last, editions }, path) {
  const range = count ? `, first seen ${new Date(first).toISOString()}, last seen ${new Date(last).toISOString()}` : '';
  return `${count} articles${range}${editions ? `\n${editions} saved ${editions === 1 ? 'edition' : 'editions'}` : ''}\nSHA-256 ${createHash('sha256').update(readFileSync(path)).digest('hex')}`;
}

/** Copies one committed moment of `source` to `path`, an empty file. The source is opened for reading only. */
async function copy(source, path) {
  const from = new DatabaseSync(source, { readOnly: true, timeout: LOCK_WAIT });
  try {
    from.prepare('SELECT count(*) FROM sqlite_schema').get(); // `backup` alone does not say why it cannot read.
    await backup(from, path, { rate: ALL_PAGES });
  } catch (error) {
    if ((error.errcode & 0xff) === 8) throw new Error('an interrupted write must be repaired first. Start Meridian with this archive once, then try again');
    throw error.errcode === 0 ? new Error('it stayed locked') : error;
  } finally {
    from.close();
  }
  const to = new DatabaseSync(path);
  try {
    to.exec('PRAGMA journal_mode = DELETE'); // A copy in WAL mode would need more files beside it.
  } finally {
    to.close();
  }
}

/** The new file appears under its name only when it is complete and checked. */
async function save(source, target) {
  requireFile(source);
  requireVacant(target);
  const work = mkdtempSync(`${target}.partial-`); // Only its owner can enter. Beside the target, so that renaming works.
  try {
    const path = join(work, 'news.sqlite');
    writeFileSync(path, '', { mode: 0o600 });
    let content;
    try {
      await copy(source, path);
      content = inspect(path);
    } catch (error) {
      throw new Error(`${source} could not be copied: ${error.message}`);
    }
    if (process.platform !== 'win32' && statSync(path).mode & 0o077) throw new Error('This folder cannot keep files private. Choose another, not shared storage.');
    const report = describe(content, path);
    requireVacant(target);
    closeSync(openSync(target, 'wx', 0o600)); // Claims the name, because renaming alone would replace a file made meanwhile.
    try {
      renameSync(path, target);
    } catch (error) {
      rmSync(target);
      throw error;
    }
    return `Saved ${target}\n${report}`;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function check(path) {
  requireFile(path);
  const extra = SIDE_FILES.map((suffix) => path + suffix).find(exists);
  if (extra) throw new Error(`${extra} is beside it, so ${path} is in use or was copied without this command.`);
  try {
    return `Sound: ${path}\n${describe(inspect(path), path)}`;
  } catch (error) {
    throw new Error(`${path} is not a usable archive: ${error.message}`);
  }
}

function readArguments() {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: { source: { type: 'string' }, check: { type: 'boolean' } } });
    const [path] = positionals;
    if (positionals.length !== 1 || !path || values.source === '' || (values.check && values.source !== undefined)) return null;
    const source = values.source ?? (process.env.MERIDIAN_ARCHIVE || fileURLToPath(new URL('../.data/news.sqlite', import.meta.url)));
    return { check: values.check, path: resolve(path), source: resolve(source) };
  } catch {
    return null;
  }
}

const options = readArguments();
if (!options) {
  console.error(USAGE);
  process.exitCode = 2;
} else {
  try {
    console.log(options.check ? check(options.path) : await save(options.source, options.path));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
