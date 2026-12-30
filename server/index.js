import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createArchive } from './archive.js';
import { readConfig } from './config.js';
import { createNewsService } from './news.js';
import { createPush } from './push.js';

function run({ host, port }) {
  const service = createNewsService({ archive: createArchive() });
  const push = createPush({ service });
  const { server, shutdown } = createApp({
    service,
    push,
    root: fileURLToPath(new URL('../dist', import.meta.url)),
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, shutdown); // A second signal ends the process at once.
  server.listen(port, host, () => {
    const name = host === '127.0.0.1' ? 'localhost' : host.includes(':') ? `[${host}]` : host;
    console.log(`Meridian is running at http://${name}:${server.address().port}`);
  });
}

let config = null;
try {
  config = readConfig(process.env);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
if (config) run(config);
