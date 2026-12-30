// Public feeds that need no key: RSS 2.0, unless `format` says otherwise. Each entry is one publisher. The first also covers bookmarks saved before sources existed.
// `role` marks an institution that reports its own work or data. It is shown beside the name, and the entry never counts as a news publisher.
export const sources = [
  { id: 'bbc', name: 'BBC News', home: 'https://www.bbc.co.uk/news/world', feed: 'https://feeds.bbci.co.uk/news/world/rss.xml', hosts: ['bbc.co.uk', 'bbc.com'] },
  { id: 'aljazeera', name: 'Al Jazeera', home: 'https://www.aljazeera.com', feed: 'https://www.aljazeera.com/xml/rss/all.xml', hosts: ['aljazeera.com'] },
  { id: 'dw', name: 'DW', home: 'https://www.dw.com/en/world/s-1429', feed: 'https://rss.dw.com/xml/rss-en-world', hosts: ['dw.com'] },
  { id: 'france24', name: 'France 24', home: 'https://www.france24.com/en/', feed: 'https://www.france24.com/en/rss', hosts: ['france24.com'] },
  {
    id: 'un', name: 'UN News', home: 'https://news.un.org/en/', feed: 'https://news.un.org/feed/subscribe/en/news/all/rss.xml', hosts: ['news.un.org'],
    guidLinks: true, // <link> is a redirect. The canonical address is in <guid>.
    noonDates: true, // Every article is dated 12:00 UTC, whenever it appeared.
    role: 'UN institution',
    note: 'UN News is the United Nations’ own news service. It gives the institution’s account, which is not independent confirmation.',
  },
  {
    id: 'usgs', name: 'USGS', home: 'https://earthquake.usgs.gov/earthquakes/map/', feed: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/significant_week.geojson', hosts: ['earthquake.usgs.gov'],
    format: 'geojson',
    minWait: 60e3, // USGS renews the file once a minute.
    complete: true, // The feed lists the whole week, so what is missing from it was withdrawn or revised.
    empty: 'no significant earthquakes in the past week',
    role: 'US government agency',
    note: 'The USGS is the US Geological Survey. It can revise or withdraw a record as more measurements arrive. Meridian wrote the summary sentence from the record’s fields.',
  },
];

const find = (id = 'bbc') => sources.find((s) => s.id === id);
export const sourceName = (id) => find(id)?.name ?? 'Unknown source';
export const sourceRole = (id) => find(id)?.role ?? null;
export const sourceNote = (id) => find(id)?.note ?? null;
/** The name, with what kind of institution it is when it is not a news publisher. */
export const byline = (id) => (sourceRole(id) ? `${sourceName(id)} (${sourceRole(id)})` : sourceName(id));

/** The address if it is an https page on that publisher's own site, otherwise null. */
export function safeLink(value, id) {
  try {
    const url = new URL(value);
    const own = find(id)?.hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
    return own && url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
