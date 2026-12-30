// Explicitly generates VAPID keys for Web Push inside a private directory on the host.
// Usage: node scripts/enable-push.mjs <dir> <https-origin>
import { chmodSync, closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateVAPIDKeys } from 'web-push';
import { parseHttpsOrigin, validateVapidConfig } from '../server/push-validate.js';

/** Creates `<dir>/config.json` (0700/0600) idempotently without printing secrets. */
export function enablePush(dir, originInput) {
  const origin = parseHttpsOrigin(originInput);
  if (!origin) {
    const err = new Error('Origin must be an exact https:// origin with no path, query, fragment, credentials, port, or loopback host.');
    err.exitCode = 2;
    throw err;
  }
  const targetDir = resolve(dir);
  if (existsSync(targetDir)) {
    const stat = lstatSync(targetDir);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new Error('Target directory must be a real directory, not a symlink or file.');
    }
  } else {
    mkdirSync(targetDir, { recursive: true, mode: 0o700 });
  }
  chmodSync(targetDir, 0o700);

  const configPath = join(targetDir, 'config.json');
  if (existsSync(configPath)) {
    const fileStat = lstatSync(configPath);
    if (fileStat.isSymbolicLink() || !fileStat.isFile()) {
      throw new Error('Existing config.json must be a regular file.');
    }
    let existingRaw;
    try {
      existingRaw = JSON.parse(readFileSync(configPath, 'utf8'));
    } catch {
      throw new Error('Existing config.json is invalid; refusing to overwrite.');
    }
    const existing = validateVapidConfig(existingRaw);
    if (!existing) throw new Error('Existing config.json is invalid; refusing to overwrite.');
    if (existing.origin !== origin) {
      throw new Error('Existing config.json uses a different origin; refusing to overwrite.');
    }
    chmodSync(configPath, 0o600);
    return { created: false, dir: targetDir, origin };
  }

  const keys = generateVAPIDKeys();
  const tempPath = join(targetDir, `.config.${process.pid}.tmp`);
  const payload = `${JSON.stringify({ origin, publicKey: keys.publicKey, privateKey: keys.privateKey }, null, 2)}\n`;
  let fd;
  try {
    fd = openSync(tempPath, 'wx', 0o600);
    writeFileSync(fd, payload, 'utf8');
    fsyncSync(fd);
    closeSync(fd);
    fd = undefined;
    renameSync(tempPath, configPath);
    chmodSync(configPath, 0o600);
  } catch (error) {
    if (fd !== undefined) closeSync(fd);
    try { rmSync(tempPath, { force: true }); } catch { /* Cleanup best effort. */ }
    throw error;
  }
  return { created: true, dir: targetDir, origin };
}

function main(args) {
  if (args.length !== 2) {
    console.error('Usage: node scripts/enable-push.mjs <dir> <https-origin>');
    return 2;
  }
  try {
    const result = enablePush(args[0], args[1]);
    console.log(result.created ? `Push enabled for ${result.origin} in ${result.dir}` : `Push already enabled for ${result.origin} in ${result.dir}`);
    return 0;
  } catch (error) {
    console.error(error.message);
    return error.exitCode ?? 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
