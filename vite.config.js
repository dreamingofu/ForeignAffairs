import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { newsHandler } from './server/news.js';

const pages = ['index.html', 'countries.html', 'relationships.html']
  .filter((page) => existsSync(fileURLToPath(new URL(page, import.meta.url))));

export default defineConfig({
  build: { rolldownOptions: { input: pages } },
  server: {
    watch: { ignored: ['**/.data/**'] },
    // Setting this replaces Vite's own list, so its defaults are repeated before the archive folder.
    fs: { deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**', '**/.data/**'] },
  },
  plugins: [{
    name: 'meridian-news',
    configureServer: (server) => { server.middlewares.use('/api/news', newsHandler()); },
  }],
});
