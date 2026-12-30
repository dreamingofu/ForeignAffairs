// Remembers in this browser when Live intelligence was last opened. Nothing is sent to the server.
export const VISIT_KEY = 'meridian-intelligence-visit';

const usable = (stored, now) => {
  const at = Number(stored);
  return Number.isFinite(at) && at > 0 && at <= now ? at : null;
};

/**
 * One visit lasts as long as the page stays loaded. Its snapshot is taken once, so redraws,
 * a change of mode or reading a story never shrink the list of what is new.
 */
export function createVisits(storage = () => globalThis.localStorage) {
  let visit = null;
  return {
    current: () => visit ?? { status: 'waiting', previous: null },
    /** Call only when live reports are on screen, so that a failed load does not use up the last visit. */
    enter(now = Date.now()) {
      if (visit) return visit;
      let previous = null;
      let stored = true;
      try { previous = usable(storage().getItem(VISIT_KEY), now); } catch { stored = false; }
      try { storage().setItem(VISIT_KEY, String(now)); } catch { stored = false; }
      visit = { status: previous !== null ? 'returning' : stored ? 'first' : 'unavailable', previous };
      return visit;
    },
  };
}
