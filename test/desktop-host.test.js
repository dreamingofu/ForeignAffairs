import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkNode } from '../scripts/desktop/host.js';

const scripts = fileURLToPath(new URL('../scripts/desktop', import.meta.url));

// Stands in for the real server, so that no feeds are read. /quit ends it like a normal stop, /crash like a fault.
const stub = `import { createServer } from 'node:http';
const { PORT, NODE_ENV, MERIDIAN_ARCHIVE, MERIDIAN_HOST, MERIDIAN_PUBLIC } = process.env;
const news = { sources: [{ lastSuccessAt: 1, consecutiveFailures: 0 }, { lastSuccessAt: null, consecutiveFailures: 1 }], archive: { degraded: false } };
const server = createServer((request, response) => {
  if (request.url === '/crash') process.exit(7);
  response.end(JSON.stringify(request.url === '/env' ? { PORT, NODE_ENV, MERIDIAN_ARCHIVE, MERIDIAN_HOST, MERIDIAN_PUBLIC } : news));
  if (request.url === '/quit') { server.close(); server.closeAllConnections(); }
}).listen(PORT, MERIDIAN_HOST);
`;

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** A computer with an unpacked release, in a folder with a space as on many Windows accounts. */
async function desktop(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'mer desktop-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const [release, home, port] = [join(root, 'release'), join(root, 'home/meridian'), await freePort()];
  for (const folder of ['dist', 'server', 'node_modules/fast-xml-parser']) await mkdir(join(release, folder), { recursive: true });
  await writeFile(join(release, 'package.json'), '{"type":"module"}');
  await writeFile(join(release, 'dist/index.html'), '');
  await writeFile(join(release, 'server/index.js'), stub);

  /** Starts it with the given settings. `seen` waits for a text in the output, and `ended` for the exit code. */
  const start = (options = {}) => {
    const code = `import { host } from ${JSON.stringify(pathToFileURL(join(scripts, 'host.js')).href)};
      try { await host(${JSON.stringify({ release, home, port, ...options })}); } catch (error) { console.error(error.message); process.exit(2); }`;
    const child = spawn(process.execPath, ['--input-type=module', '--eval', code],
      { env: { ...process.env, MERIDIAN_HOST: '0.0.0.0', MERIDIAN_PUBLIC: '1', PORT: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    t.after(() => child.kill());
    const run = { out: '' };
    let look = () => {};
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (text) => { run.out += text; look(); });
    run.ended = new Promise((resolve) => child.once('close', resolve));
    run.seen = (pattern) => Promise.race([
      new Promise((resolve) => { look = () => { if (pattern.test(run.out)) resolve(); }; look(); }),
      run.ended.then(() => assert.match(run.out, pattern)),
    ]);
    return run;
  };
  const get = async (path) => (await fetch(`http://127.0.0.1:${port}${path}`, { headers: { connection: 'close' } })).json();
  return { release, home, port, start, get };
}

test('the server runs for this computer only, reports its state and ends cleanly', { timeout: 30e3 }, async (t) => {
  const { home, port, start, get } = await desktop(t);
  const run = start();
  await run.seen(/Feeds answering: 1 of 2\. Archive: working\./);
  assert.match(run.out, new RegExp(`Healthy\\. Open http://127\\.0\\.0\\.1:${port}`));
  assert.deepEqual(await get('/env'), {
    PORT: String(port), NODE_ENV: 'production', MERIDIAN_HOST: '127.0.0.1', MERIDIAN_ARCHIVE: join(home, 'data/news.sqlite'),
  }, 'public settings of the system are dropped, and the archive is outside the release');
  await get('/quit');
  assert.equal(await run.ended, 0, 'the status report does not keep it alive');
});

test('a second start is refused, and a crash leaves nothing in the way of the next', { timeout: 30e3 }, async (t) => {
  const { start, get } = await desktop(t);
  const first = start();
  await first.seen(/Healthy/);
  const second = start({ port: await freePort() });
  assert.equal(await second.ended, 2);
  assert.match(second.out, /already running/);

  await assert.rejects(get('/crash'));
  assert.equal(await first.ended, 7);
  const third = start();
  await third.seen(/Healthy/);
  await get('/quit');
  assert.equal(await third.ended, 0);
});

test('a used port and an incomplete copy are explained', { timeout: 30e3 }, async (t) => {
  const { release, port, start } = await desktop(t);
  const other = createServer();
  await new Promise((resolve) => other.listen(port, '127.0.0.1', resolve));
  const busy = start();
  assert.equal(await busy.ended, 2);
  other.close();
  assert.match(busy.out, /used by another program/);
  await rm(join(release, 'dist'), { recursive: true });
  const incomplete = start();
  assert.equal(await incomplete.ended, 2);
  assert.match(incomplete.out, /dist\/index\.html is missing/);
});

test('Node older than 24.13 is refused', () => {
  for (const version of ['22.22.0', '24.12.9']) assert.throws(() => checkNode(version), /Node 24\.13 or newer/);
  for (const version of ['24.13.0', '24.20.1', '26.0.0']) checkNode(version);
});

test('the start scripts agree on their files, exit code and port', async () => {
  const [cmd, start] = await Promise.all(['start.cmd', 'start.js'].map((name) => readFile(join(scripts, name), 'utf8')));
  assert.match(start, /port: 4174 \}/);
  assert.match(start, /process\.exit\(2\)/);
  assert.match(cmd, /if "%errorlevel%"=="2" goto problem/);
  assert.match(cmd, /set "runtime=%~dp0node\.exe"/);
  const labels = new Set([...cmd.matchAll(/^:(\w+)$/gm)].map(([, label]) => label));
  for (const [, label] of cmd.matchAll(/goto (\w+)/g)) assert.ok(labels.has(label), `the label ${label} exists`);
  assert.doesNotMatch(cmd, /[^\x00-\x7f]/, 'cmd.exe would garble other characters');
});

test('the packager refuses the repository as its output folder, and a folder without Node', { skip: process.platform === 'win32' }, async (t) => {
  const { release } = await desktop(t);
  const pack = (...args) => new Promise((resolve) => {
    execFile(join(scripts, 'package.sh'), args, (error, stdout, stderr) => resolve({ code: error?.code, stderr }));
  });
  assert.ok((await stat(join(scripts, 'package.sh'))).mode & 0o100);
  for (const [args, reason] of [[[scripts], /outside the repository/], [[join(release, 'none')], /does not exist/], [[release, release], /node\.exe or LICENSE is missing/]]) {
    const { code, stderr } = await pack(...args);
    assert.equal(code, 1);
    assert.match(stderr, reason);
  }
});

test('the release workflow only reads, and treats its inputs as data', async () => {
  const workflow = await readFile(new URL('../.github/workflows/windows-release.yml', import.meta.url), 'utf8');
  assert.deepEqual(workflow.match(/^on:\n {2}\w+:|^permissions:\n {2}.*\n(?=\n)/gm), ['on:\n  workflow_dispatch:', 'permissions:\n  contents: read\n']);
  assert.doesNotMatch(workflow, /secrets\.|uses:/);
  for (const line of workflow.split('\n').filter((l) => l.includes('${{'))) {
    assert.match(line, /^(run-name| {10}[A-Z_0-9]+): /, 'expressions never become part of a script');
  }
  assert.ok(workflow.indexOf('Get-FileHash') < workflow.indexOf('Expand-Archive'));
});
