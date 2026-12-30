import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createArchive } from '../server/archive.js';

const script = fileURLToPath(new URL('../scripts/backup.mjs', import.meta.url));
const NOW = Date.parse('2026-12-29T12:00:00Z');
const root = process.getuid?.() === 0 && 'root ignores file permissions';

function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), 'meridian-backup-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'out'));
  return dir;
}

/** Runs the command as a person would. MERIDIAN_ARCHIVE is always set, so no test can reach the real archive. */
const run = (args, { archive = '/nonexistent/news.sqlite', file = script, node = [] } = {}) => new Promise((resolve) => {
  execFile(process.execPath, [...node, file, ...args], { env: { PATH: process.env.PATH, MERIDIAN_ARCHIVE: archive } },
    (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr }));
});

const sighting = (i) => ({ firstSeen: NOW - i * 1000, lastSeen: NOW, item: { id: `live-${i}`, source: 'bbc', title: `Story ${i}`, summary: 'word '.repeat(40), link: `https://www.bbc.co.uk/news/${i}`, publishedAt: null } });
/** An archive as the server itself writes it. */
function makeArchive(path, count = 200) {
  const archive = createArchive({ path });
  assert.ok(archive.record(Array.from({ length: count }, (_, i) => sighting(i)), NOW));
  archive.close();
  return path;
}
function query(path, sql) {
  const db = new DatabaseSync(path, { readOnly: true });
  try { return db.prepare(sql).all(); } finally { db.close(); }
}
const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

test('a snapshot is a private, complete file that a second server can start from', async (t) => {
  const dir = folder(t);
  const source = makeArchive(join(dir, 'news.sqlite'));
  const before = sha256(source);
  const target = join(dir, 'out', 'copy.sqlite');
  const { code, stdout, stderr } = await run([target, '--source', source]);
  assert.deepEqual([code, stderr], [0, '']);
  assert.match(stdout, /200 articles/);
  assert.ok(stdout.includes(sha256(target)));
  assert.equal(statSync(target).mode & 0o777, 0o600);
  assert.deepEqual(readdirSync(join(dir, 'out')), ['copy.sqlite'], 'no other files');
  assert.equal(sha256(source), before);
  const all = 'SELECT * FROM articles ORDER BY id';
  assert.deepEqual(query(target, all), query(source, all));

  const second = createArchive({ path: target });
  t.after(() => second.close());
  assert.equal(second.read([], NOW).items.length, 200);
  assert.ok(second.record([sighting(500)], NOW));
});

test('saved editions and their later versions are copied, and unreadable ones are refused', async (t) => {
  const dir = folder(t);
  const source = makeArchive(join(dir, 'news.sqlite'), 3);
  const archive = createArchive({ path: source });
  assert.ok(archive.saveEdition({ date: '2026-12-28', capturedAt: NOW, stories: [] }));
  assert.ok(archive.addVersion('2026-12-28', 2, NOW, [{ report: 'live-1' }]));
  archive.close();
  const target = join(dir, 'out', 'copy.sqlite');
  const { code, stdout } = await run([target, '--source', source]);
  assert.equal(code, 0);
  assert.match(stdout, /3 articles.*\n1 saved edition\n/);
  for (const table of ['editions', 'edition_changes']) assert.deepEqual(query(target, `SELECT * FROM ${table}`), query(source, `SELECT * FROM ${table}`));
  const db = new DatabaseSync(source);
  db.exec("UPDATE edition_changes SET change = '{'");
  db.close();
  const refused = await run([join(dir, 'out', 'second.sqlite'), '--source', source]);
  assert.equal(refused.code, 1);
  assert.match(refused.stderr, /saved editions cannot be read/);
});

test('the source is MERIDIAN_ARCHIVE unless one is named', async (t) => {
  const dir = folder(t);
  const archive = makeArchive(join(dir, 'a.sqlite'), 3);
  const other = makeArchive(join(dir, 'b.sqlite'), 5);
  assert.match((await run([join(dir, 'out', '1')], { archive })).stdout, /3 articles/);
  assert.match((await run([join(dir, 'out', '2'), '--source', other], { archive })).stdout, /5 articles/);
});

test('the copy is asked for in one step, in a way that every Node version accepts', async (t) => {
  const dir = folder(t);
  const source = makeArchive(join(dir, 'news.sqlite'), 2000);
  assert.ok(query(source, 'PRAGMA page_count')[0].page_count > 100, 'more than the usual step');
  // Node 24 refuses a rate that is not positive, while Node 22 and 26 allow it. This applies the strict rule on all of them.
  const strict = join(dir, 'strict.mjs');
  writeFileSync(strict, `import * as sqlite from 'node:sqlite';
    export const { DatabaseSync } = sqlite;
    export function backup(from, path, options) {
      if (!(options.rate > 0)) throw new RangeError('The "options.rate" argument must be a positive integer.');
      return sqlite.backup(from, path, { ...options, progress: () => console.error('more than one step') });
    }`);
  const swap = join(dir, 'swap.mjs');
  writeFileSync(swap, `import { registerHooks } from 'node:module';
    registerHooks({ resolve: (name, context, next) => (name === 'node:sqlite' && context.parentURL.endsWith('/backup.mjs')
      ? { url: new URL('strict.mjs', import.meta.url).href, shortCircuit: true } : next(name, context)) });`);
  const { code, stdout, stderr } = await run([join(dir, 'out', 'copy.sqlite'), '--source', source], { node: ['--import', swap] });
  assert.deepEqual([code, stderr], [0, '']);
  assert.match(stdout, /2000 articles/);
});

test('a live WAL source gives what is committed, in one self-contained file', async (t) => {
  const dir = folder(t);
  const source = makeArchive(join(dir, 'news.sqlite'), 10);
  const live = new DatabaseSync(source);
  t.after(() => live.close());
  live.exec(`PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0;
    INSERT INTO articles VALUES ('committed', '{}', 1, 2);
    BEGIN IMMEDIATE; INSERT INTO articles VALUES ('unfinished', '{}', 1, 2)`);
  assert.ok(statSync(`${source}-wal`).size > 0, 'the change is not in the main file yet');
  const target = join(dir, 'out', 'copy.sqlite');
  const { code, stderr } = await run([target, '--source', source]);
  assert.deepEqual([code, stderr], [0, '']);
  live.exec('COMMIT');
  assert.deepEqual(query(target, 'SELECT count(*) AS n, sum(id = \'committed\') AS committed, sum(id = \'unfinished\') AS unfinished FROM articles').map((r) => ({ ...r })),
    [{ n: 11, committed: 1, unfinished: 0 }]);
  assert.equal(query(target, 'PRAGMA journal_mode')[0].journal_mode, 'delete');
  assert.deepEqual(readdirSync(join(dir, 'out')), ['copy.sqlite']);
});

for (const mode of ['DELETE', 'WAL']) {
  test(`a source that is written to all the time (${mode}) gives a consistent moment`, async (t) => {
    const dir = folder(t);
    const source = makeArchive(join(dir, 'news.sqlite'), 1000);
    const live = new DatabaseSync(source, { timeout: 5000 });
    t.after(() => live.close());
    live.exec(`PRAGMA journal_mode = ${mode}`);
    const save = live.prepare('INSERT INTO articles VALUES (?, ?, ?, ?)');
    let pairs = 0;
    let finished = false;
    const target = join(dir, 'out', 'copy.sqlite');
    const result = run([target, '--source', source]).finally(() => { finished = true; });
    while (!finished) {
      live.exec('BEGIN IMMEDIATE');
      for (const half of ['a', 'b']) save.run(`${half}${pairs}`, '{}', 1, 2);
      live.exec('COMMIT');
      pairs += 1;
      await new Promise(setImmediate);
    }
    const { code, stderr } = await result;
    assert.deepEqual([code, stderr], [0, '']);
    assert.ok(pairs > 1);
    const [{ a, b }] = query(target, 'SELECT sum(id LIKE \'a%\') AS a, sum(id LIKE \'b%\') AS b FROM articles');
    assert.equal(a, b, 'never half of a change');
  });
}

test('a source that stays locked is given up without leaving anything', async (t) => {
  const dir = folder(t);
  const source = makeArchive(join(dir, 'news.sqlite'));
  const other = new DatabaseSync(source);
  t.after(() => other.close());
  other.exec('BEGIN EXCLUSIVE');
  const { code, stderr } = await run([join(dir, 'out', 'copy.sqlite'), '--source', source]);
  assert.equal(code, 1);
  assert.match(stderr, /locked/);
  assert.deepEqual(readdirSync(join(dir, 'out')), []);
});

test('a missing source is an error and is not created', async (t) => {
  const dir = folder(t);
  const source = join(dir, 'none.sqlite');
  for (const [args, options] of [[['--source', source], {}], [[], { archive: source }]]) {
    const { code, stderr } = await run([join(dir, 'out', 'copy.sqlite'), ...args], options);
    assert.equal(code, 1);
    assert.match(stderr, /no file/i);
  }
  assert.deepEqual(readdirSync(dir), ['out']);
  assert.deepEqual(readdirSync(join(dir, 'out')), []);
});

test('nothing at the destination is ever replaced', async (t) => {
  const dir = folder(t);
  const source = makeArchive(join(dir, 'news.sqlite'));
  const out = join(dir, 'out');
  writeFileSync(join(out, 'file'), 'precious');
  writeFileSync(join(out, 'empty'), '');
  mkdirSync(join(out, 'folder'));
  symlinkSync(join(dir, 'elsewhere'), join(out, 'dangling'));
  // SQLite would apply a leftover journal to the new file.
  for (const suffix of ['-journal', '-wal', '-shm']) writeFileSync(join(out, `side${suffix}${suffix}`), 'precious');
  const names = readdirSync(out);
  for (const name of ['file', 'empty', 'folder', 'dangling', 'side-journal', 'side-wal', 'side-shm']) {
    const { code, stderr } = await run([join(out, name), '--source', source]);
    assert.equal(code, 1, name);
    assert.match(stderr, /already exists/, name);
  }
  assert.equal((await run([source, '--source', source])).code, 1);
  assert.deepEqual(readdirSync(out), names);
  assert.equal(readFileSync(join(out, 'file'), 'utf8'), 'precious');
  assert.ok(lstatSync(join(out, 'dangling')).isSymbolicLink());
  assert.equal(existsSync(join(dir, 'elsewhere')), false);
});

test('a source that is not a sound archive leaves nothing behind', async (t) => {
  const dir = folder(t);
  const make = (name, sql) => {
    const path = join(dir, name);
    const db = new DatabaseSync(path);
    db.exec(sql);
    db.close();
    return path;
  };
  const damaged = makeArchive(join(dir, 'damaged'));
  const bytes = readFileSync(damaged);
  bytes.fill(0xff, 4096 * 3, 4096 * 4);
  writeFileSync(damaged, bytes);
  const text = join(dir, 'text');
  writeFileSync(text, 'not a database '.repeat(500));
  const columns = 'item TEXT NOT NULL, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL';
  const cases = {
    damaged, text,
    folder: join(dir, 'out'),
    'no articles': make('other', 'CREATE TABLE notes (id TEXT)'),
    'other columns': make('columns', 'CREATE TABLE articles (id TEXT PRIMARY KEY, item TEXT NOT NULL)'),
    'no key': make('key', `CREATE TABLE articles (id TEXT, ${columns})`),
    'unreadable row': make('row', `CREATE TABLE articles (id TEXT PRIMARY KEY, ${columns}); INSERT INTO articles VALUES ('a', '{"id":', 1, 2)`),
    'text for a time': make('time', `CREATE TABLE articles (id TEXT PRIMARY KEY, ${columns}); INSERT INTO articles VALUES ('a', '{}', 'soon', 2)`),
  };
  await Promise.all(Object.entries(cases).map(async ([name, source]) => {
    const { code, stdout, stderr } = await run([join(dir, 'out', 'copy.sqlite'), '--source', source]);
    assert.deepEqual([code, stdout], [1, ''], name);
    assert.match(stderr, /\S/, name);
    assert.doesNotMatch(stderr, /\n\s+at |not an error/, name);
  }));
  assert.deepEqual(readdirSync(join(dir, 'out')), []);
});

test('an interrupted write in the source is left for the server to repair', async (t) => {
  const dir = folder(t);
  const source = makeArchive(join(dir, 'live.sqlite'));
  const live = new DatabaseSync(source);
  t.after(() => live.close());
  // With so small a cache the change reaches the file before it is finished, as when the phone dies halfway.
  live.exec('PRAGMA cache_size = 1; BEGIN IMMEDIATE; UPDATE articles SET item = \'{}\'');
  const dead = join(dir, 'dead.sqlite');
  for (const suffix of ['', '-journal']) copyFileSync(source + suffix, dead + suffix);
  const before = [sha256(dead), sha256(`${dead}-journal`)];
  const { code, stderr } = await run([join(dir, 'out', 'copy.sqlite'), '--source', dead]);
  assert.equal(code, 1);
  assert.match(stderr, /start Meridian/i);
  assert.deepEqual([sha256(dead), sha256(`${dead}-journal`)], before);
  assert.deepEqual(readdirSync(join(dir, 'out')), []);
});

test('an unusable destination folder is reported', { skip: root }, async (t) => {
  const dir = folder(t);
  const source = makeArchive(join(dir, 'news.sqlite'));
  assert.equal((await run([join(dir, 'missing', 'copy.sqlite'), '--source', source])).code, 1);
  assert.equal(existsSync(join(dir, 'missing')), false);
  chmodSync(join(dir, 'out'), 0o500);
  const { code, stderr } = await run([join(dir, 'out', 'copy.sqlite'), '--source', source]);
  chmodSync(join(dir, 'out'), 0o700);
  assert.equal(code, 1);
  assert.doesNotMatch(stderr, /\n\s+at /);
});

test('--check accepts a good file without writing anything', { skip: root }, async (t) => {
  const dir = folder(t);
  const out = join(dir, 'out');
  const target = join(out, 'odd name?#%41.sqlite');
  await run([target, '--source', makeArchive(join(dir, 'news.sqlite'))]);
  chmodSync(target, 0o400);
  chmodSync(out, 0o500);
  const { code, stdout, stderr } = await run(['--check', target]);
  chmodSync(out, 0o700);
  assert.deepEqual([code, stderr], [0, '']);
  assert.match(stdout, /200 articles/);
  assert.ok(stdout.includes(sha256(target)), 'to compare with the first host');
  assert.equal(readdirSync(out).length, 1);
});

test('--check rejects what a failed transfer leaves', async (t) => {
  const dir = folder(t);
  const good = join(dir, 'good.sqlite');
  await run([good, '--source', makeArchive(join(dir, 'news.sqlite'))]);
  const { size } = statSync(good);
  const bad = [];
  for (const length of [0, 50, 100, 4096, Math.floor(size / 2), size - 4096, size - 1]) {
    const path = join(dir, `cut-${length}`);
    copyFileSync(good, path);
    truncateSync(path, length);
    bad.push(path);
  }
  const page = join(dir, 'zeros');
  const bytes = readFileSync(good);
  bytes.fill(0, 4096 * 2, 4096 * 3);
  writeFileSync(page, bytes);
  const journal = join(dir, 'journal');
  copyFileSync(good, journal);
  writeFileSync(`${journal}-wal`, 'left over');
  bad.push(page, journal, join(dir, 'none'), join(dir, 'out'));
  const names = readdirSync(dir);
  await Promise.all(bad.map(async (path) => {
    const { code, stdout, stderr } = await run(['--check', path]);
    assert.deepEqual([code, stdout], [1, ''], path);
    assert.ok(stderr.includes(path), stderr);
    assert.doesNotMatch(stderr, /\n\s+at /);
  }));
  assert.deepEqual(readdirSync(dir), names, 'nothing is created or removed');
});

test('a wrong call explains itself and does nothing', async (t) => {
  const dir = folder(t);
  const archive = makeArchive(join(dir, 'news.sqlite'));
  const target = join(dir, 'out', 'copy.sqlite');
  for (const args of [[], [target, 'extra'], ['--check'], ['--check', archive, '--source', archive], ['--force', target], [target, '--source'], ['']]) {
    const { code, stderr } = await run(args, { archive });
    assert.equal(code, 2, args.join(' '));
    assert.match(stderr, /^Usage:/);
  }
  assert.deepEqual(readdirSync(join(dir, 'out')), []);
});

test('the released copy works alone and through the link to the current release', async (t) => {
  const dir = folder(t);
  mkdirSync(join(dir, 'release/scripts'), { recursive: true });
  copyFileSync(script, join(dir, 'release/scripts/backup.mjs'));
  symlinkSync('release', join(dir, 'current'));
  const { code, stdout } = await run([join(dir, 'out', 'copy.sqlite'), '--source', makeArchive(join(dir, 'news.sqlite'))], { file: join(dir, 'current/scripts/backup.mjs') });
  assert.equal(code, 0);
  assert.match(stdout, /200 articles/);
  assert.match(readFileSync(new URL('../scripts/termux/package.sh', import.meta.url), 'utf8'), /^cp scripts\/backup\.mjs "\$release\/scripts\/"$/m);
});
