// Public feeds that need no key: RSS 2.0 or Atom, unless `format` says otherwise. The first also covers bookmarks saved before sources existed.
// `publisher` names the entry a feed belongs to when one publisher has several. `language` is a BCP 47 tag, and English when absent.
// `headlinesOnly` leaves out the summaries, where the permission to show them is not clear.
// `exactOrigin` limits links to the exact https origin (no subdomains or custom ports). Older feeds keep trusted subdomains.
// `readAuthor` extracts `<dc:creator>` into `item.author` for feeds whose licence expects author credit.
// `role` marks an institution that reports its own work or data. It is shown beside the name, and the entry never counts as a news publisher.
export const sources = [
  { id: 'bbc', name: 'BBC News', home: 'https://www.bbc.co.uk/news/world', feed: 'https://feeds.bbci.co.uk/news/world/rss.xml', hosts: ['bbc.co.uk', 'bbc.com'] },
  { id: 'aljazeera', name: 'Al Jazeera', home: 'https://www.aljazeera.com', feed: 'https://www.aljazeera.com/xml/rss/all.xml', hosts: ['aljazeera.com'] },
  { id: 'dw', name: 'DW', home: 'https://www.dw.com/en/world/s-1429', feed: 'https://rss.dw.com/xml/rss-en-world', hosts: ['dw.com'] },
  { id: 'france24', name: 'France 24', home: 'https://www.france24.com/en/', feed: 'https://www.france24.com/en/rss', hosts: ['france24.com'] },
  {
    id: 'un', name: 'UN News', home: 'https://news.un.org/en/', feed: 'https://news.un.org/feed/subscribe/en/news/all/rss.xml', hosts: ['news.un.org'],
    guidLinks: true, // <link> is a redirect. The canonical address is in <guid>.
    placeholderTime: /12:00:00/, // Every article is dated 12:00 UTC, whenever it appeared.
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
  {
    id: 'mundo', name: 'BBC Mundo', home: 'https://www.bbc.com/mundo', feed: 'https://feeds.bbci.co.uk/mundo/rss.xml', hosts: ['www.bbc.com', 'www.bbc.co.uk'],
    exactOrigin: true,
    publisher: 'bbc',
    language: 'es',
    headlinesOnly: true,
    minWait: 60e3, // Its headers allow a request every two seconds.
    note: 'BBC Mundo is the BBC’s news service in Spanish. Meridian does not translate it, and shows only the headline with a link to the report.',
  },
  {
    id: 'globalvoices', name: 'Global Voices', home: 'https://globalvoices.org/', feed: 'https://globalvoices.org/feed/', hosts: ['globalvoices.org'],
    exactOrigin: true,
    readAuthor: true,
    minWait: 10 * 60e3, // One or two stories a day, in a file of 250 kB.
    note: 'Global Voices is an international community of writers who report from their own regions.',
  },
  {
    id: 'eucouncil', name: 'EU Council', home: 'https://www.consilium.europa.eu/en/press/press-releases/', feed: 'https://www.consilium.europa.eu/en/rss/pressreleases.ashx', hosts: ['www.consilium.europa.eu'],
    exactOrigin: true,
    placeholderTime: /T00:00:00/,
    minWait: 5 * 60e3,
    role: 'EU institution',
    note: 'These are press releases of the Council of the EU and the European Council, including sanctions decisions. They give the institution’s own account, which is not independent confirmation.',
  },
  {
    id: 'fcdo', name: 'UK Foreign Office', home: 'https://www.gov.uk/government/organisations/foreign-commonwealth-development-office', hosts: ['www.gov.uk'],
    exactOrigin: true,
    feed: 'https://www.gov.uk/search/news-and-communications.atom?organisations%5B%5D=foreign-commonwealth-development-office',
    minWait: 5 * 60e3,
    role: 'UK government department',
    note: 'These are statements and news of the UK Foreign, Commonwealth and Development Office. They give the government’s own position, which is not independent confirmation. The time is that of the latest major update. Contains public sector information licensed under the Open Government Licence v3.0, unless stated otherwise on the linked page.',
  },
  {
    // OFAC ended its own RSS feed in early 2025. Its notices also appear in the Federal Register, the official journal.
    id: 'ofac', name: 'Federal Register', home: 'https://www.federalregister.gov/agencies/foreign-assets-control-office', hosts: ['www.federalregister.gov'],
    exactOrigin: true,
    feed: 'https://www.federalregister.gov/api/v1/documents.rss?conditions%5Bagencies%5D%5B%5D=foreign-assets-control-office',
    placeholderTime: /0[45]:00:00/, // Midnight in Washington. Only the day of the issue is meant.
    minWait: 10 * 60e3, // It has one issue on each working day.
    role: 'US government sanctions notices',
    note: 'These are legal notices of OFAC, the sanctions office of the US Treasury. A notice can add or remove names, and it often appears days after the decision took effect.',
  },
];

const find = (id = 'bbc') => sources.find((s) => s.id === id);
export const sourceName = (id) => find(id)?.name ?? 'Unknown source';
export const sourceRole = (id) => find(id)?.role ?? null;
const noteYear = (item) => (Number.isFinite(item?.publishedAt) ? new Date(item.publishedAt).getUTCFullYear() : null);
/** The source note with applicable attribution, including Global Voices author and licence URL, EU Council year, and explicit truncation when shortened. */
export function sourceNote(id, item) {
  const source = find(id);
  if (!source?.note) return null;
  const parts = [source.note];
  if (source.id === 'globalvoices') {
    const author = typeof item?.author === 'string' ? item.author.trim() : '';
    if (author) parts.push(`Author: ${author}.`);
    parts.push('Attributed to Global Voices under the Creative Commons Attribution 3.0 licence (https://creativecommons.org/licenses/by/3.0/).');
  }
  if (source.id === 'eucouncil') {
    const year = noteYear(item);
    parts.push(year ? `© European Union, ${year}.` : '© European Union.');
  }
  if (item?.summaryTruncated) {
    parts.push(source.id === 'eucouncil'
      ? 'Summary shortened to at most 300 characters by Meridian; original meaning preserved.'
      : 'Summary shortened to at most 300 characters by Meridian.');
  }
  return parts.join(' ');
}
/** Feeds of one publisher share this id, so that they can be counted once. */
export const publisherOf = (id) => find(id)?.publisher ?? find(id)?.id ?? id;
export const sourceLanguage = (id) => find(id)?.language ?? 'en';
const languageNames = new Intl.DisplayNames('en', { type: 'language' });
/** The name, with what kind of institution it is when it is not a news publisher, and with the language when it is not English. */
export function byline(id) {
  const language = sourceLanguage(id);
  const details = [sourceRole(id), language !== 'en' && `in ${languageNames.of(language)}`].filter(Boolean);
  return details.length ? `${sourceName(id)} (${details.join(', ')})` : sourceName(id);
}

/** The address if it is an https page on that publisher's own site (exact origin when `exactOrigin` is set), otherwise null. */
export function safeLink(value, id) {
  try {
    const url = new URL(value);
    const source = find(id);
    if (!source || url.protocol !== 'https:' || url.port || url.username || url.password) return null;
    const own = source.exactOrigin
      ? source.hosts.some((host) => url.origin === `https://${host}`)
      : source.hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
    return own ? url.href : null;
  } catch {
    return null;
  }
}
