import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { newsHandler, streamHandler } from './news.js';

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

/** The production server: the built site in `root` and the news of `service`, which is collected while the server listens. */
export function createApp({ service, root }) {
  const news = newsHandler(service);
  const stream = streamHandler(service);

  const server = createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (path === '/api/news') return await news(request, response);
      if (path === '/api/news/stream') return stream(request, response);
      const file = normalize(join(root, path === '/' ? 'index.html' : path));
      if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) throw new Error('not found');
      response.writeHead(200, {
        'Content-Type': types[extname(file)] ?? 'application/octet-stream',
        'Cache-Control': path.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });
      createReadStream(file).pipe(response);
    } catch {
      if (!response.headersSent) response.writeHead(404, { 'Content-Type': 'text/plain' });
      response.end('Not found');
    }
  });
  server.once('listening', service.start);

  return {
    server,
    /** The news stops first, because an open stream would keep the server from closing. */
    shutdown() {
      service.stop();
      server.close();
      server.closeAllConnections();
    },
  };
}
