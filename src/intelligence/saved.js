// What the page knows about saved editions. The news answer brings a mark, and the editions are read only when it is a new one.
import { isEdition, isStory, isVersion } from '../lib/editions.js';

/**
 * `supported` is null before the first answer and false for a server without saved editions. `loaded` is the mark of what
 * was read. `damaged` says that the server could not read all of them, `failed` that a missing one may still exist.
 */
export const NO_EDITIONS = { supported: null, mark: null, loaded: null, items: [], damaged: false, failed: false };

export const needsEditions = ({ supported, mark, loaded }) => supported === true && mark !== null && mark !== loaded;

/** Takes the `editions` field of a news answer. Older servers send none. */
export function noteEditions(previous, answer) {
  const field = answer?.editions;
  if (!field || typeof field !== 'object') return { ...NO_EDITIONS, supported: false };
  const mark = typeof field.mark === 'string' ? field.mark : null;
  if (field.error === true) return { ...previous, supported: true, mark: mark ?? previous.mark, failed: true };
  if (mark === null) return { ...NO_EDITIONS, supported: true };
  return { ...previous, supported: true, mark, failed: previous.damaged };
}

const usable = (edition) => isEdition(edition) && edition.stories.every((story) => story?.hidden === true || isStory(story))
  && Array.isArray(edition.versions) && edition.versions.every(isVersion);

/** Takes the answer of `/api/news/editions`, or null when there was none. Trouble keeps what an earlier answer brought. */
export function takeEditions(previous, answer, mark) {
  if (!Array.isArray(answer?.editions)) return { ...previous, failed: true };
  const items = answer.editions.filter(usable);
  const damaged = answer.error === true || items.length < answer.editions.length;
  return { ...previous, loaded: mark, items, damaged, failed: damaged };
}
