// Decides when to load the news. The server's stream only says that something changed; `load` fetches it.

const BURST = 250; // Publishers often change together, so one load covers them.
const GRACE = 5e3; // Browsers usually restore a dropped stream within this time.
const FALLBACK = 60e3; // Between checks while there is no stream.
const SAFETY = 5 * 60e3; // Between checks while the stream is open but silent.
const CLOSED = 2; // EventSource.CLOSED: the browser has given up and will not reconnect.

/** `connection` is 'connecting' until the first answer, then 'push' or 'polling'. Loads never overlap. */
export function createLiveUpdates({
  url, load, onConnection = () => {}, EventSource = globalThis.EventSource,
  setTimeout = (run, delay) => globalThis.setTimeout(run, delay), clearTimeout = (id) => globalThis.clearTimeout(id),
}) {
  let active = false;
  let connection = 'connecting';
  let source = null;
  let open = false;
  let running = null;
  let again = false;
  let burst = null;
  let check = null;

  function setConnection(next) {
    if (next === connection) return;
    connection = next;
    onConnection();
  }

  /** The one timer for the next check, counted from the last load. */
  function schedule() {
    clearTimeout(check);
    check = null;
    if (!active || running) return;
    check = setTimeout(() => {
      if (!open) {
        setConnection('polling');
        connect();
      }
      run();
    }, open ? SAFETY : connection === 'polling' ? FALLBACK : GRACE);
  }

  /** A request made during a load is answered by one more load, because the current one may already be out of date. */
  function run() {
    clearTimeout(burst);
    burst = null;
    if (running) again = true;
    else {
      running = (async () => {
        do {
          again = false;
          try { await load(); } catch { /* `load` reports its own failures. The next check tries again. */ }
        } while (again);
        running = null;
        schedule();
      })();
    }
    return running;
  }

  function notify() {
    if (running) again = true;
    else burst ??= setTimeout(run, BURST);
  }

  /** Opens a stream unless one is open or the browser is still retrying it. */
  function connect() {
    if (!EventSource) return setConnection('polling');
    if (source && source.readyState !== CLOSED) return;
    const stream = new EventSource(url);
    source = stream;
    stream.onopen = () => {
      if (stream !== source) return;
      open = true;
      setConnection('push');
      notify(); // Something may have changed while there was no stream.
    };
    stream.onmessage = () => { if (stream === source) notify(); };
    stream.onerror = () => {
      if (stream !== source || !open) return; // Repeated failures must not keep postponing the next check.
      open = false;
      schedule();
    };
  }

  return {
    get connection() { return connection; },
    /** Turns updates on or off. Turning on loads at once; turning off closes the stream and clears every timer. */
    set(next) {
      if (next === active) return;
      active = next;
      if (active) {
        connect();
        run();
        return;
      }
      source?.close();
      source = null;
      open = false;
      again = false;
      clearTimeout(burst);
      burst = null;
      schedule();
    },
    /** Loads now. Resolves when no newer load is waiting. */
    refresh: run,
    /** For when the network returns. */
    retry() {
      if (!active) return;
      connect();
      run();
    },
  };
}
