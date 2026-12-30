// Remembers in this browser when a page, such as Live intelligence, was last opened. Nothing is sent to the server.
export const VISIT_KEY = 'meridian-intelligence-visit';

const NOTHING = { previous: null, held: [] };

/** Reads a stored time, alone or in a record with the pages that were held then. */
function recall(stored, now) {
  let record = null;
  try { record = JSON.parse(stored); } catch { /* Not a record. */ }
  const at = record && typeof record === 'object' ? record.at : Number(stored);
  if (!Number.isFinite(at) || at <= 0 || at > now) return NOTHING;
  return { previous: at, held: Array.isArray(record?.held) ? record.held.filter((page) => typeof page === 'string') : [] };
}

/**
 * One visit lasts as long as the page stays loaded. Its snapshot is taken once, so redraws,
 * a change of mode or reading a story never shrink the list of what is new. Each `key` is a baseline of its own.
 */
export function createVisits(storage = () => globalThis.localStorage, key = VISIT_KEY) {
  let visit = null;
  return {
    current: () => visit ?? { status: 'waiting', previous: null },
    /**
     * Call only when live reports are on screen, so that a failed load does not use up the last visit.
     * With `held`, a function that lists the pages held now, the visit also has the pages of the last one.
     */
    enter(now = Date.now(), held = null) {
      if (visit) return visit;
      let last = NOTHING;
      let stored = true;
      try { last = recall(storage().getItem(key), now); } catch { stored = false; }
      try { storage().setItem(key, held ? JSON.stringify({ at: now, held: held() }) : String(now)); } catch { stored = false; }
      const { previous } = last;
      visit = { status: previous !== null ? 'returning' : stored ? 'first' : 'unavailable', previous, ...(held && { held: new Set(last.held) }) };
      return visit;
    },
  };
}
