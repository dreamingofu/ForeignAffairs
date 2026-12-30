import { defineConfig } from 'vite';
import { newsHandler } from './server/news.js';

export default defineConfig({
  plugins: [{
    name: 'meridian-news',
    configureServer: (server) => { server.middlewares.use('/api/news', newsHandler()); },
  }],
});
