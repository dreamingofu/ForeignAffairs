import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readFile, readlink, realpath, rm, stat, writeFile } from 'node:fs/promises';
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

// Stands in for cloudflared. It notes its starts and ends, and fails when it finds a file named crash.
const connector = `#!${process.execPath}
const fs = require('node:fs');
const note = (event) => fs.appendFileSync('connector.jsonl', JSON.stringify({ event, pid: process.pid, args: process.argv.slice(2), lib: process.env.LD_LIBRARY_PATH }) + '\\n');
note('start');
console.log('connector is running');
process.once('SIGTERM', () => { note('end'); process.exit(); });
setInterval(() => {
  if (!fs.existsSync('crash')) return;
  fs.rmSync('crash');
  note('end');
  process.exit(3);
}, 20);
`;

async function until(check) {
  for (let i = 0; i < 50; i++) {
    const value = await check();
    if (value) return value;
    await sleep(200);
  }
  assert.fail('waited too long');
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function phone(t, path = process.env.PATH) {
  const home = await realpath(await mkdtemp('/tmp/mer-')); // Short, because socket paths are limited to about 100 characters.
  const port = await freePort();
  const env = { ...process.env, MERIDIAN_HOME: home, PORT: String(port), MERIDIAN_HOST: '0.0.0.0', MERIDIAN_PUBLIC: '1', PATH: `${home}/bin:${path}`, LD_LIBRARY_PATH: '/only/for/node' };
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
  const after = await until(() => get().catch(() => null));
  assert.notEqual(after.pid, pid, 'the server came back');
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

test('a configured tunnel runs once beside the server, comes back after a failure and ends with it', async (t) => {
  const { home, run, add, get, active } = await phone(t);
  await mkdir(join(home, 'bin'));
  await writeFile(join(home, 'bin/cloudflared'), connector);
  await chmod(join(home, 'bin/cloudflared'), 0o755);
  const events = async () => (await readFile(join(home, 'connector.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const names = async () => (await events()).map((e) => e.event).join(' ');

  const without = await run(await add('one'), 'activate');
  assert.doesNotMatch(without.out, /Tunnel/);
  assert.equal(await names(), '', 'no configuration, no connector');

  await mkdir(join(home, 'tunnel'));
  await writeFile(join(home, 'tunnel/config.yml'), '');
  assert.match((await run(active, 'restart')).out, /is healthy[^]*Tunnel connector: running, restarts 0/);
  await until(async () => await names() === 'start');
  const [first] = await events();
  assert.deepEqual(first.args, ['tunnel', '--config', join(home, 'tunnel/config.yml'), 'run']);
  assert.equal(first.lib, undefined, 'the libraries for Node are not passed on');

  const { pid } = await get();
  await run(active, 'start');
  await writeFile(join(home, 'crash'), '');
  await until(async () => await names() === 'start end start');
  assert.equal((await get()).pid, pid, 'the server is not disturbed');
  assert.match((await run(active, 'status')).out, /release one, restarts 0\nTunnel connector: running, restarts 1/);

  await assert.rejects(get('/crash'));
  await until(() => get().catch(() => null));
  assert.equal(await names(), 'start end start', 'the connector stays while the server restarts');

  await run(active, 'restart');
  await until(async () => await names() === 'start end start end start');
  await run(active, 'stop');
  assert.equal(await names(), 'start end start end start end');
  assert.match(await readFile(join(home, 'logs/meridian.log'), 'utf8'), /connector is running[^]*the tunnel connector ended \(code 3\)/);
});

test('a missing cloudflared does not disturb the site', async (t) => {
  const { home, run, add } = await phone(t, '/nowhere'); // So that an installed cloudflared is never found.
  await mkdir(join(home, 'tunnel'));
  await writeFile(join(home, 'tunnel/config.yml'), '');
  const { code, out } = await run(await add('one'), 'activate');
  assert.equal(code, 0, out);
  assert.match(out, /Tunnel connector: waiting to restart/);
  assert.match(await readFile(join(home, 'logs/meridian.log'), 'utf8'), /the tunnel connector ended \(.*ENOENT\)/);
});

test('the launcher and the boot script use the separate OpenSSL only when it is there', async (t) => {
  const home = await realpath(await mkdtemp('/tmp/mer-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const current = join(home, 'meridian/current/scripts/termux');
  await cp(scripts, current, { recursive: true });
  await mkdir(join(home, 'bin'));
  await writeFile(join(home, 'bin/node'), '#!/bin/sh\necho "lib=$LD_LIBRARY_PATH"\nprintf "%s\\n" "$@"\n');
  await writeFile(join(home, 'bin/termux-wake-lock'), '#!/bin/sh\n');
  for (const name of ['node', 'termux-wake-lock']) await chmod(join(home, 'bin', name), 0o755);
  const env = { HOME: home, PATH: `${home}/bin:/usr/bin:/bin` };
  const sh = (...args) => new Promise((resolve, reject) => {
    execFile('/bin/sh', args, { env }, (error, stdout) => (error ? reject(error) : resolve(stdout.trimEnd().split('\n'))));
  });
  assert.deepEqual(await sh(join(current, 'node.sh'), 'a b', 'c'), ['lib=', 'a b', 'c']);
  const lib = join(home, 'meridian/runtime/data/data/com.termux/files/usr/lib');
  await mkdir(lib, { recursive: true });
  await writeFile(join(lib, 'libcrypto.so.4'), '');
  assert.deepEqual(await sh(join(current, 'node.sh'), 'a b', 'c'), [`lib=${lib}`, 'a b', 'c']);
  assert.deepEqual(await sh(join(current, 'boot.sh')), [`lib=${lib}`, join(current, 'meridian.js'), 'start']);
});
