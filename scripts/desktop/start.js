// Start with: node scripts/desktop/start.js
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkNode, host } from './host.js';

try {
  checkNode(process.versions.node);
  if (process.getuid?.() === 0) throw new Error('Do not run Meridian as root.');
  await host({ release: fileURLToPath(new URL('../..', import.meta.url)), home: join(homedir(), 'meridian'), port: 4174 });
} catch (error) {
  console.error(`\nMeridian was not started. ${error.message}`);
  process.exit(2); // Tells the Windows launcher that trying again will not help.
}
