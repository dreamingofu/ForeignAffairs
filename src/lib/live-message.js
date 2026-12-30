import { clock } from './events.js';

const ARRIVAL = { push: ' New headlines appear automatically.', polling: ' This page checks every minute.' };

/** One plain sentence or two on the state of live news. It claims automatic updates only while they work. */
export function liveMessage({ sources, error }, connection) {
  const loaded = sources.filter((s) => s.fetchedAt !== null);
  const failed = sources.filter((s) => s.error);
  const arrival = ARRIVAL[connection] ?? '';
  if (error) return `Could not get news from the Meridian server. ${loaded.length ? 'Showing the last headlines received. ' : ''}Meridian will keep trying.`;
  if (!sources.length) return 'Loading headlines…';
  if (!loaded.length) return 'None of the publishers’ feeds could be loaded. Meridian will keep trying.';
  if (failed.length) return `${failed.length} of ${sources.length} publishers’ feeds could not be refreshed.${arrival}`;
  return `Updated ${clock(Math.max(...loaded.map((s) => s.fetchedAt)))}.${arrival}`;
}
