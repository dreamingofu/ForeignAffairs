import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createArchive } from './archive.js';
import { createNewsService } from './news.js';

const port = Number(process.env.PORT ?? 4173);
const { server, shutdown } = createApp({
  service: createNewsService({ archive: createArchive() }),
  root: fileURLToPath(new URL('../dist', import.meta.url)),
});

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, shutdown); // A second signal ends the process at once.
server.listen(port, '127.0.0.1', () => console.log(`Meridian is running at http://localhost:${port}`));
