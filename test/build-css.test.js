import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

/** The styles of the built map page, in the order a browser applies them. */
async function builtStyles() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const { output } = await build({ root, logLevel: 'silent', build: { write: false } });
  const page = output.find((file) => file.fileName === 'index.html').source;
  const links = [...page.matchAll(/<link rel="stylesheet"[^>]*href="\/([^"]+)"/g)].map(([, href]) => href);
  assert.ok(links.length);
  return links.map((href) => output.find((file) => file.fileName === href).source).join('\n');
}

test('in the production build, app styles come after Leaflet’s, so pins keep their halo centred', async () => {
  const css = await builtStyles();
  const leaflet = css.lastIndexOf('.leaflet-marker-shadow{display:block}');
  assert.ok(leaflet >= 0, 'Leaflet’s marker rule is in the build');
  // Each of these overrides a Leaflet rule of equal weight, so only the order decides.
  for (const rule of [/\.pin\{[^}]*display:grid/, /\.label\{[^}]*display:grid/, /img\.leaflet-tile\{mix-blend-mode:normal/]) {
    const at = css.search(rule);
    assert.ok(at > leaflet, `${rule} at ${at} must follow Leaflet at ${leaflet}`);
  }
});
