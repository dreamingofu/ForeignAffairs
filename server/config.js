import { isIPv4 } from 'node:net';

// Anything not recognised here counts as reachable from outside, which only asks for permission once too often.
const isLoopback = (host) => host === 'localhost' || host === '::1' || (isIPv4(host) && host.startsWith('127.'));

/**
 * The production server's settings from environment variables. Throws a readable message when they are unsafe or invalid.
 * An empty variable counts as unset. In particular, Node would take an empty host to mean every interface.
 */
export function readConfig(env) {
  const host = env.MERIDIAN_HOST || '127.0.0.1';
  const port = env.PORT || '4173';
  if (!/^\d+$/.test(port) || Number(port) > 65535) throw new Error('PORT must be a number from 0 to 65535. 0 lets the system choose.');
  if (!isLoopback(host) && env.MERIDIAN_PUBLIC !== '1') {
    throw new Error('MERIDIAN_HOST lets other machines reach this server, which has no login. Set MERIDIAN_PUBLIC=1 if the site is meant to be public, and put a TLS proxy in front of it.');
  }
  return { host, port: Number(port) };
}
