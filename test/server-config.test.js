import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig } from '../server/config.js';

test('without settings the server is local and on its usual port', () => {
  assert.deepEqual(readConfig({}), { host: '127.0.0.1', port: 4173 });
  assert.deepEqual(readConfig({ MERIDIAN_HOST: '', PORT: '' }), { host: '127.0.0.1', port: 4173 }, 'an empty host must not mean every interface');
});

test('the port can be any valid number, and 0 lets the system choose', () => {
  assert.equal(readConfig({ PORT: '0' }).port, 0);
  assert.equal(readConfig({ PORT: '8080' }).port, 8080);
  for (const PORT of ['65536', '-1', '80.5', 'http', '0x50', ' ']) assert.throws(() => readConfig({ PORT }), /PORT/, PORT);
});

test('an address other machines can reach needs a deliberate MERIDIAN_PUBLIC=1', () => {
  for (const MERIDIAN_HOST of ['0.0.0.0', '::', '192.168.1.5', 'example.org', '128.0.0.1', '127.example.org', '::ffff:0.0.0.0', ' ']) {
    for (const MERIDIAN_PUBLIC of [undefined, '', '0', 'true', 'yes', ' 1']) {
      assert.throws(() => readConfig({ MERIDIAN_HOST, MERIDIAN_PUBLIC }), /MERIDIAN_PUBLIC=1/, `${MERIDIAN_HOST} ${MERIDIAN_PUBLIC}`);
    }
    assert.deepEqual(readConfig({ MERIDIAN_HOST, MERIDIAN_PUBLIC: '1' }), { host: MERIDIAN_HOST, port: 4173 });
  }
});

test('local addresses need no permission, and permission alone opens nothing', () => {
  for (const MERIDIAN_HOST of ['127.0.0.1', '127.0.0.2', '::1', 'localhost']) assert.equal(readConfig({ MERIDIAN_HOST }).host, MERIDIAN_HOST);
  assert.equal(readConfig({ MERIDIAN_PUBLIC: '1' }).host, '127.0.0.1');
});

/** Runs the real server until it ends by itself. 192.0.2.1 is reserved for documentation, so no port can open there. */
async function run(t, settings) {
  const dir = mkdtempSync(join(tmpdir(), 'meridian-config-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const archive = join(dir, 'news.sqlite');
  const env = { PATH: process.env.PATH, MERIDIAN_HOST: '192.0.2.1', PORT: '0', MERIDIAN_ARCHIVE: archive, ...settings };
  const result = await new Promise((resolve) => {
    execFile(process.execPath, [fileURLToPath(new URL('../server/index.js', import.meta.url))], { env }, (error, stdout, stderr) => resolve({ code: error?.code, stdout, stderr }));
  });
  assert.equal(existsSync(archive), false, 'nothing is collected before the server listens');
  return result;
}

test('the real server refuses unsafe settings in one sentence', { timeout: 20e3 }, async (t) => {
  const { code, stdout, stderr } = await run(t, {});
  assert.deepEqual([code, stdout], [1, '']);
  assert.match(stderr, /MERIDIAN_PUBLIC=1/);
  assert.doesNotMatch(stderr, /\n\s+at /);
});

test('the real server listens on the chosen address once that is allowed', { timeout: 20e3 }, async (t) => {
  const { code, stderr } = await run(t, { MERIDIAN_PUBLIC: '1' });
  assert.equal(code, 1);
  assert.match(stderr, /EADDRNOTAVAIL.*192\.0\.2\.1/);
});
