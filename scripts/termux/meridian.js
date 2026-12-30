// Runs a packaged Meridian release on a phone, inside Termux. Guide: docs/hosting.md
import { spawn } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, mkdirSync, realpathSync, renameSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HOST = '127.0.0.1';
const LOG_LIMIT = 1024 * 1024; // One older file is kept, so logs use at most twice this.
const START_WAIT = 20e3;
const STOP_WAIT = 10e3;
const STABLE = 60e3; // After running this long, the wait before a restart is back at its shortest.
const MAX_DELAY = 60e3;

const release = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
const home = process.env.MERIDIAN_HOME || join(homedir(), 'meridian');
const current = join(home, 'current');
const socket = join(home, 'run/control.sock');
const logFile = join(home, 'logs/meridian.log');
const tunnelConfig = join(home, 'tunnel/config.yml');

function preflight() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 13)) throw new Error(`Node 22.13 or newer is needed, this is ${process.versions.node}.`);
  if (process.getuid() === 0) throw new Error('Do not run Meridian as root.');
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite') ?? {};
  if (!DatabaseSync) throw new Error('This Node has no node:sqlite, which the news archive needs.');
  new DatabaseSync(':memory:').close();
  for (const folder of ['', 'releases', 'data', 'logs', 'run']) mkdirSync(join(home, folder), { recursive: true, mode: 0o700 });
  chmodSync(home, 0o700);
  return DatabaseSync;
}

function readPort() {
  const port = Number(process.env.PORT || 4174);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('PORT must be a number from 1024 to 65535.');
  return port;
}

/** Sends one word to the running supervisor. Returns its answer when it hangs up, or null when none runs. */
function ask(word) {
  return new Promise((resolve, reject) => {
    let answer = '';
    const client = connect(socket, () => client.write(word));
    client.setEncoding('utf8').on('data', (text) => { answer += text; });
    client.once('error', (error) => {
      if (['ENOENT', 'ECONNREFUSED'].includes(error.code)) resolve(null);
      else if (error.code !== 'ECONNRESET' && error.code !== 'EPIPE') reject(error); // Those two are a hang-up as well.
    });
    client.once('close', () => resolve(answer));
  });
}

const state = async () => JSON.parse(await ask('status') || 'null');

async function healthy(port) {
  try {
    const response = await fetch(`http://${HOST}:${port}/healthz`, { signal: AbortSignal.timeout(2000) });
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}

/** Connects instead of listening, because a test listener could itself be in the way of a server that is starting. */
function portIsUsed(port) {
  return new Promise((resolve) => {
    const probe = connect(port, HOST, () => { probe.destroy(); resolve(true); });
    probe.once('error', () => resolve(false));
  });
}

async function status() {
  const running = await state();
  if (!running) {
    console.log('Meridian is stopped.');
    return false;
  }
  const ok = running.pid !== null && await healthy(running.port);
  console.log(`Meridian is ${ok ? 'healthy' : 'NOT healthy'}: http://${HOST}:${running.port}, release ${running.release}, restarts ${running.restarts}`);
  if (running.tunnel) console.log(`Tunnel connector: ${running.tunnel.pid ? 'running' : 'waiting to restart'}, restarts ${running.tunnel.restarts}`);
  return ok;
}

async function start() {
  preflight();
  if (await state()) return status(); // Starting twice is harmless.
  if (!existsSync(current)) throw new Error('No release is active. Run "activate" from an unpacked release first.');
  const port = readPort();
  if (await portIsUsed(port)) {
    if (await state()) return status(); // Another start was faster.
    throw new Error(`Port ${port} is used by another program. Nothing was started.`);
  }
  const script = join(realpathSync(current), 'scripts/termux/meridian.js');
  spawn(process.execPath, [script, 'supervise'], { cwd: home, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } }).unref();
  for (const end = Date.now() + START_WAIT; Date.now() < end; await sleep(250)) {
    if ((await state())?.pid && await healthy(port)) return status();
  }
  console.error(`Meridian did not become healthy. See ${logFile}`);
  return status();
}

async function stop() {
  const wasRunning = await ask('stop') !== null; // The supervisor hangs up when it exits.
  console.log(wasRunning ? 'Meridian has stopped.' : 'Meridian is not running.');
  return true;
}

/** Makes the release that holds this script the current one. Running it from an older release rolls back. */
async function activate() {
  preflight();
  if (dirname(release) !== realpathSync(join(home, 'releases'))) throw new Error(`Unpack the release in ${join(home, 'releases')} first.`);
  for (const file of ['dist/index.html', 'server/index.js', 'node_modules']) {
    if (!existsSync(join(release, file))) throw new Error(`The release is incomplete: ${file} is missing.`);
  }
  await stop();
  const link = join(home, 'run/next');
  rmSync(link, { force: true });
  symlinkSync(join('releases', basename(release)), link);
  renameSync(link, current);
  return start();
}

function log(text) {
  try {
    if (existsSync(logFile) && statSync(logFile).size + text.length > LOG_LIMIT) renameSync(logFile, `${logFile}.1`);
    appendFileSync(logFile, text, { mode: 0o600 });
  } catch { /* Full storage must not stop the site. */ }
}
const note = (text) => log(`${new Date().toISOString()} supervisor: ${text}\n`);

/** Keeps the process that `launch` starts running until `stop`, which resolves once it has ended. */
function keep(name, launch) {
  let child = null;
  let timer = null;
  let restarts = 0;
  let delay = 1000;
  let stopped = null;

  function run() {
    const started = Date.now();
    child = launch();
    child.stdout.on('data', log);
    child.stderr.on('data', log);
    let ended = false;
    const onEnd = (reason) => {
      if (ended) return;
      ended = true;
      child = null;
      if (stopped) return stopped();
      if (Date.now() - started >= STABLE) delay = 1000;
      note(`the ${name} ended (${reason}), next start in ${delay / 1000} s`);
      timer = setTimeout(run, delay);
      delay = Math.min(delay * 2, MAX_DELAY);
      restarts += 1;
    };
    child.once('error', (error) => onEnd(error.message));
    child.once('exit', (code, signal) => onEnd(signal ?? `code ${code}`));
  }

  process.once('exit', () => child?.kill()); // Only finds one when the supervisor itself fails.
  run();
  return {
    state: () => ({ pid: child?.pid ?? null, restarts }),
    stop: () => new Promise((resolve) => {
      stopped = resolve;
      clearTimeout(timer);
      if (!child) return resolve();
      child.kill('SIGTERM');
      setTimeout(() => child?.kill('SIGKILL'), STOP_WAIT);
    }),
  };
}

function launchServer(port) {
  const env = { ...process.env, NODE_ENV: 'production', PORT: String(port), MERIDIAN_ARCHIVE: join(home, 'data/news.sqlite') };
  delete env.MERIDIAN_HOST; // The server is for this phone only, whatever the shell has set.
  delete env.MERIDIAN_PUBLIC;
  const guard = pathToFileURL(join(release, 'scripts/termux/guard.js')).href;
  return spawn(process.execPath, ['--import', guard, 'server/index.js'], { cwd: release, env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
}

function launchTunnel() {
  const env = { ...process.env };
  delete env.LD_LIBRARY_PATH; // node.sh sets it for Node alone.
  return spawn('cloudflared', ['tunnel', '--config', tunnelConfig, 'run'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] });
}

/** Keeps one server, and one tunnel connector if it is configured, running until told to stop. */
function supervise() {
  const DatabaseSync = preflight();
  const port = readPort();
  // The system drops this lock however the process ends, so unlike a process number in a file it is never stale.
  const lock = new DatabaseSync(join(home, 'run/lock.sqlite'));
  try {
    lock.exec('PRAGMA busy_timeout = 0; BEGIN EXCLUSIVE');
  } catch {
    return note('another supervisor is running, so this one ends');
  }

  note(`starting ${basename(release)} on ${HOST}:${port}`);
  const server = keep('server', () => launchServer(port));
  const tunnel = existsSync(tunnelConfig) ? keep('tunnel connector', launchTunnel) : null;

  let stopping = false;
  async function end() {
    if (stopping) return;
    stopping = true;
    await Promise.all([server.stop(), tunnel?.stop()]);
    note('stopped');
    rmSync(socket, { force: true });
    lock.close();
    process.exit();
  }

  rmSync(socket, { force: true }); // Left over from a killed supervisor: the lock shows that none runs.
  createServer((client) => {
    client.on('error', () => {});
    client.once('data', (word) => {
      if (String(word) === 'stop') return end();
      client.end(JSON.stringify({ port, release: basename(release), ...server.state(), tunnel: tunnel?.state() }));
    });
  }).listen(socket);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, end);
}

const commands = { activate, start, stop, status, restart: async () => { await stop(); return start(); }, supervise };
const command = commands[process.argv[2]];
if (!command) {
  console.error('Usage: node meridian.js activate | start | stop | restart | status');
  process.exitCode = 2;
} else {
  try {
    if (await command() === false) process.exitCode = 1;
  } catch (error) {
    if (command === supervise) note(error.message);
    console.error(error.message);
    process.exitCode = 1;
  }
}
