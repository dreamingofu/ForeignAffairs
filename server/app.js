import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { editionsHandler, newsHandler, statusHandler, streamHandler } from './news.js';

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

/** `/healthz` says only that the process answers. It ignores the state of the news, which a restart would not improve. */
function health(request, response) {
  const allowed = request.method === 'GET' || request.method === 'HEAD';
  const body = allowed ? 'ok' : '';
  response.writeHead(allowed ? 200 : 405, {
    'Content-Type': 'text/plain', 'Content-Length': body.length, 'Cache-Control': 'no-store', ...(!allowed && { Allow: 'GET, HEAD' }),
  });
  response.end(body);
}

/** The production server: the built site in `root`, news of `service`, and optional Web Push controller. */
export function createApp({ service, root, push = null }) {
  const news = newsHandler(service);
  const stream = streamHandler(service);
  const status = statusHandler(service);
  const editions = editionsHandler(service);

  const server = createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (path === '/healthz') return health(request, response);
      if (path === '/api/news') return await news(request, response);
      if (path === '/api/news/stream') return stream(request, response);
      if (path === '/api/news/status') return status(request, response);
      if (path === '/api/news/editions') return editions(request, response);
      if (path === '/api/push' && push) return await push.handle(request, response);
      if (path === '/api/push/test' && push) return await push.handleTest(request, response);
      const file = normalize(join(root, path === '/' ? 'index.html' : path));
      if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) throw new Error('not found');
      response.writeHead(200, {
        'Content-Type': types[extname(file)] ?? 'application/octet-stream',
        'Cache-Control': path.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });
      createReadStream(file).on('error', () => response.destroy()).pipe(response); // Unhandled, it would end the process.
    } catch {
      if (!response.headersSent) response.writeHead(404, { 'Content-Type': 'text/plain' });
      response.end('Not found');
    }
  });
  server.once('listening', () => {
    service.start();
    push?.start();
  });

  return {
    server,
    /** Push and news stop first, because an open stream would keep the server from closing. */
    shutdown() {
      push?.stop();
      service.stop();
      server.close();
      server.closeAllConnections();
    },
  };
}
