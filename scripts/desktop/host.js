// Runs the production server in this process, for this computer only. Guide: docs/desktop-host.md
import { existsSync, mkdirSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const HOST = '127.0.0.1';
const START_WAIT = 20e3;
const CHECK_EVERY = 5e3;

export function checkNode(version) {
  const [major, minor] = version.split('.').map(Number);
  if (major < 24 || (major === 24 && minor < 13)) throw new Error(`Node 24.13 or newer is needed, this is ${version}. Get the LTS version from https://nodejs.org`);
}

function portIsUsed(port) {
  return new Promise((resolve) => {
    const probe = connect(port, HOST, () => { probe.destroy(); resolve(true); });
    probe.once('error', () => resolve(false));
  });
}

/** One collector per user. The system drops this lock however the process ends, so it is never stale. */
function lock(file) {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const held = new DatabaseSync(file);
  try {
    held.exec('PRAGMA busy_timeout = 0; BEGIN EXCLUSIVE');
  } catch (error) {
    held.close();
    if (error.errcode === 5) throw new Error('Meridian is already running. Look for its other window.'); // SQLITE_BUSY
    throw error;
  }
  process.once('exit', () => held.close()); // Also keeps it from being garbage collected, which would release it.
}

const say = (text) => console.log(`${new Date().toLocaleString()}  ${text}`);

async function read(port, path) {
  const response = await fetch(`http://${HOST}:${port}${path}`, { signal: AbortSignal.timeout(2000) });
  if (!response.ok) throw new Error(`status ${response.status}`);
  return response.text();
}

async function summary(port) {
  try {
    const { sources, archive } = JSON.parse(await read(port, '/api/news/status'));
    const good = sources.filter((s) => s.lastSuccessAt !== null && s.consecutiveFailures === 0).length;
    return `Feeds answering: ${good} of ${sources.length}. Archive: ${archive.degraded ? 'NOT working' : 'working'}.`;
  } catch (error) {
    return `The server does not answer (${error.message}).`;
  }
}

/** Prints the health once, then the state of the news whenever it changes. Never keeps the process alive. */
async function report(port) {
  let healthy = false;
  for (const end = Date.now() + START_WAIT; !healthy && Date.now() < end;) {
    healthy = await read(port, '/healthz').then(() => true, () => false);
    if (!healthy) await sleep(250, null, { ref: false });
  }
  say(healthy ? `Healthy. Open http://${HOST}:${port}` : 'NOT healthy: the server did not answer in time.');
  for (let last = null; ; await sleep(CHECK_EVERY, null, { ref: false })) {
    const now = await summary(port);
    if (now !== last) say(now);
    last = now;
  }
}

/** Starts the server of the unpacked `release`, with its data in the folder `home`. Throws when it must not or cannot start. */
export async function host({ release, home, port }) {
  for (const file of ['dist/index.html', 'server/index.js', 'node_modules/fast-xml-parser']) {
    if (!existsSync(join(release, file))) throw new Error(`This copy is incomplete: ${file} is missing. Extract the whole ZIP again.`);
  }
  for (const folder of ['data', 'run']) mkdirSync(join(home, folder), { recursive: true, mode: 0o700 });
  lock(join(home, 'run/lock.sqlite'));
  if (await portIsUsed(port)) throw new Error(`Port ${port} is used by another program. Close that program first.`);

  const archive = join(home, 'data/news.sqlite');
  delete process.env.MERIDIAN_PUBLIC; // For this computer only, whatever the system has set.
  Object.assign(process.env, { NODE_ENV: 'production', MERIDIAN_HOST: HOST, PORT: String(port), MERIDIAN_ARCHIVE: archive });
  say(`Starting. News archive: ${archive}`);
  await import(pathToFileURL(join(release, 'server/index.js')).href);
  report(port);
}
