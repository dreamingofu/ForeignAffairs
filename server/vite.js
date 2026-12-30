import { createArchive } from './archive.js';
import { createNewsService, editionsHandler, newsHandler, statusHandler, streamHandler } from './news.js';

/**
 * Gives Vite's development server the news endpoints of the production server.
 * A restart makes a new HTTP server and closes the old one before the new one listens, so one collector runs at a time.
 */
export function newsPlugin({ createService = () => createNewsService({ archive: createArchive() }) } = {}) {
  return {
    name: 'meridian-news',
    configureServer({ httpServer, middlewares }) {
      const service = createService();
      // Without its own HTTP server (middleware mode), collecting starts with the first request instead.
      httpServer?.once('listening', service.start);
      httpServer?.once('close', service.stop);
      middlewares.use('/api/news/stream', streamHandler(service)); // Before /api/news, because Vite matches by prefix.
      middlewares.use('/api/news/status', statusHandler(service));
      middlewares.use('/api/news/editions', editionsHandler(service));
      middlewares.use('/api/news', newsHandler(service));
    },
  };
}
