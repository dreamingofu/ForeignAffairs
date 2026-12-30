// Public RSS feeds that need no key. Each entry is one publisher. The first also covers bookmarks saved before sources existed.
export const sources = [
  { id: 'bbc', name: 'BBC News', home: 'https://www.bbc.co.uk/news/world', feed: 'https://feeds.bbci.co.uk/news/world/rss.xml', hosts: ['bbc.co.uk', 'bbc.com'] },
  { id: 'aljazeera', name: 'Al Jazeera', home: 'https://www.aljazeera.com', feed: 'https://www.aljazeera.com/xml/rss/all.xml', hosts: ['aljazeera.com'] },
  { id: 'dw', name: 'DW', home: 'https://www.dw.com/en/world/s-1429', feed: 'https://rss.dw.com/xml/rss-en-world', hosts: ['dw.com'] },
  { id: 'france24', name: 'France 24', home: 'https://www.france24.com/en/', feed: 'https://www.france24.com/en/rss', hosts: ['france24.com'] },
];

const find = (id = 'bbc') => sources.find((s) => s.id === id);
export const sourceName = (id) => find(id)?.name ?? 'Unknown source';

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
