import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readlink, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const scripts = fileURLToPath(new URL('../scripts/termux', import.meta.url));

// Stands in for the real server, so that no feeds are read. /crash ends it as a fault would.
const stub = `import { createServer } from 'node:http';
const server = createServer((request, response) => {
  if (request.url === '/crash') process.exit(7);
  const { PORT, MERIDIAN_ARCHIVE, MERIDIAN_HOST, MERIDIAN_PUBLIC } = process.env;
  response.end(JSON.stringify({ pid: process.pid, PORT, MERIDIAN_ARCHIVE, MERIDIAN_HOST, MERIDIAN_PUBLIC }));
}).listen(process.env.PORT, '127.0.0.1', () => console.log('stub is listening'));
process.once('SIGTERM', () => { server.close(); server.closeAllConnections(); });
`;

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function phone(t) {
  const home = await realpath(await mkdtemp('/tmp/mer-')); // Short, because socket paths are limited to about 100 characters.
  const port = await freePort();
  const env = { ...process.env, MERIDIAN_HOME: home, PORT: String(port), MERIDIAN_HOST: '0.0.0.0', MERIDIAN_PUBLIC: '1' };
  const run = (script, command) => new Promise((resolve) => {
    execFile(process.execPath, [script, command], { env }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, out: stdout + stderr }));
  });
  const add = async (name) => {
    const release = join(home, 'releases', name);
    for (const folder of ['dist', 'server', 'node_modules']) await mkdir(join(release, folder), { recursive: true });
    await writeFile(join(release, 'package.json'), '{"type":"module"}');
    await writeFile(join(release, 'dist/index.html'), '');
    await writeFile(join(release, 'server/index.js'), stub);
    await cp(scripts, join(release, 'scripts/termux'), { recursive: true });
    return join(release, 'scripts/termux/meridian.js');
  };
  const get = async (path = '/') => (await fetch(`http://127.0.0.1:${port}${path}`, { headers: { connection: 'close' } })).json();
  const active = join(home, 'current/scripts/termux/meridian.js');
  t.after(async () => {
    if (await stat(active).catch(() => null)) await run(active, 'stop');
    await rm(home, { recursive: true, force: true });
  });
  return { home, port, run, add, get, active };
}

test('a release is activated, started once, restarted after a crash and stopped', async (t) => {
  const { home, port, run, add, get, active } = await phone(t);
  const first = await run(await add('one'), 'activate');
  assert.equal(first.code, 0, first.out);
  assert.match(first.out, /is healthy: .*release one, restarts 0/);
  const { pid, ...env } = await get();
  assert.deepEqual(env, { PORT: String(port), MERIDIAN_ARCHIVE: join(home, 'data/news.sqlite') }, 'the public settings of the shell are dropped');
  assert.equal((await stat(home)).mode & 0o777, 0o700);

  assert.equal((await run(active, 'start')).code, 0);
  assert.equal((await get()).pid, pid, 'a second start changes nothing');

  await assert.rejects(get('/crash'));
  let after = null;
  for (let i = 0; i < 50 && !after; i++) { await sleep(200); after = await get().catch(() => null); }
  assert.ok(after && after.pid !== pid, 'the server came back');
  assert.match((await run(active, 'status')).out, /restarts 1/);
  assert.match(await readFile(join(home, 'logs/meridian.log'), 'utf8'), /stub is listening[^]*the server ended \(code 7\)/);

  assert.equal((await run(active, 'stop')).code, 0);
  await assert.rejects(get());
  const stopped = await run(active, 'status');
  assert.equal(stopped.code, 1);
  assert.match(stopped.out, /is stopped/);
});

test('activating another release switches to it, and the older one rolls back', async (t) => {
  const { home, run, add } = await phone(t);
  const [one, two] = [await add('one'), await add('two')];
  for (const [script, name] of [[one, 'one'], [two, 'two'], [one, 'one']]) {
    assert.match((await run(script, 'activate')).out, new RegExp(`is healthy: .*release ${name},`));
    assert.equal(await readlink(join(home, 'current')), `releases/${name}`);
  }
});

test('starts at the same moment leave one supervisor', async (t) => {
  const { home, run, add, active } = await phone(t);
  await run(await add('one'), 'activate');
  await run(active, 'stop');
  const results = await Promise.all([1, 2, 3].map(() => run(active, 'start')));
  assert.deepEqual(results.map((r) => r.code), [0, 0, 0], results.map((r) => r.out).join(''));
  assert.match((await run(active, 'status')).out, /restarts 0/);
  assert.doesNotMatch(await readFile(join(home, 'logs/meridian.log'), 'utf8'), /EADDRINUSE/);
});

test('a port in use is reported, and a checkout cannot be activated', async (t) => {
  const { port, run, add } = await phone(t);
  const other = createServer();
  await new Promise((resolve) => other.listen(port, '127.0.0.1', resolve));
  const busy = await run(await add('one'), 'activate');
  other.close();
  assert.equal(busy.code, 1);
  assert.match(busy.out, /used by another program/);
  const checkout = await run(join(scripts, 'meridian.js'), 'activate');
  assert.equal(checkout.code, 1);
  assert.match(checkout.out, /Unpack the release in/);
});

test('logs are moved aside at one megabyte', async (t) => {
  const { home, run, add, active } = await phone(t);
  const script = await add('one');
  await mkdir(join(home, 'logs'));
  await writeFile(join(home, 'logs/meridian.log'), 'x'.repeat(1024 * 1024));
  await run(script, 'activate');
  await run(active, 'stop');
  assert.equal((await stat(join(home, 'logs/meridian.log.1'))).size, 1024 * 1024);
  assert.ok((await stat(join(home, 'logs/meridian.log'))).size < 2000);
});

test('the server ends when its supervisor is gone', async () => {
  const guard = pathToFileURL(join(scripts, 'guard.js')).href;
  const child = spawn(process.execPath, ['--import', guard, '--eval', 'setInterval(() => {}, 1000); console.log("ready")'],
    { stdio: ['ignore', 'pipe', 'inherit', 'ipc'] });
  const ended = new Promise((resolve) => child.once('exit', (code, signal) => resolve(signal)));
  await new Promise((resolve) => child.stdout.once('data', resolve));
  child.disconnect(); // What the server sees when the supervisor dies.
  assert.equal(await ended, 'SIGTERM');
});
