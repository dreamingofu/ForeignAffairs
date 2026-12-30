import { defineConfig } from 'vite';
import { newsHandler } from './server/news.js';

export default defineConfig({
  build: { rolldownOptions: { input: ['index.html', 'countries.html'] } },
  plugins: [{
    name: 'meridian-news',
    configureServer: (server) => { server.middlewares.use('/api/news', newsHandler()); },
  }],
});
