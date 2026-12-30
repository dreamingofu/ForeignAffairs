# Meridian

A world map of events. Open a story and the map flies to the place, where a field guide explains one key term and why it matters. Live stories also show the countries involved, earlier history, money ties and sources.

Meridian is designed for desktop browsers, 1280 pixels wide or more. Narrower windows get a simpler layout without the guide's section bar.

## Run it

Needs Node 22.13 or newer. The news archive uses Node's built-in SQLite, which earlier 22 releases do not offer without a flag. On those the site still runs, without an archive.

```sh
npm install
npm start        # builds, then serves http://localhost:4173
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server with live reload, including `/api/news` |
| `npm run build` | Production build in `dist/` |
| `npm run serve` | Serve an existing build. Set `PORT` to change the port |
| `npm test` | Logic, markup, news service and build tests |

The server listens on this computer only. No keys, accounts or paid services are used.

`npm run dev` and `npm run serve` keep the archive in `.data/news.sqlite`. Set `MERIDIAN_ARCHIVE` to use another file.

## Demo and Live

- **Demo** shows 16 invented stories set in real places. They are labelled "Illustrative" wherever they appear.
- **Live** shows headlines from four public RSS feeds that need no key: BBC News (World), Al Jazeera, DW (World) and France 24. The server fetches these fixed addresses and caches each for five minutes. The page checks again every five minutes.

The feeds have no coordinates or severity. Meridian estimates both from keywords, says so on screen, and leaves a story off the map when it finds no place. Estimates can be wrong.

Each source has its own cache, time and error. If one fails, the others carry on, and the page keeps that source's last headlines, marked with the time they were received. A source that has never loaded shows nothing.

Live also groups articles that are likely about the same event, and keeps a link to each original.

- Articles join a group only if they were published within 24 hours of each other, have compatible places and share enough distinctive headline words. The rule (`src/lib/coverage.js`) misses many real matches in order to avoid false ones, but it can still be wrong.
- The publisher count is the number of different publishers in the group. It does not mean a report was verified or independently confirmed, because publishers often share agency reports.

### Reading a live story

Under the publisher's headline and summary, the guide adds background from Meridian. It is matched by country names and subjects, not written about the report, so it neither confirms nor contradicts it.

- **Severity** opens to show which words led to the estimate.
- **The section bar** stays at the top of the guide and leads to Story, Countries, History, Money and Sources. It lists only the sections that a story has. Sections that are still loading are greyed out.
- **Return**, or the Escape key, goes back to where you were reading before the jump. Jumping never changes the address. After you follow a link to a country page, the browser's Back button reopens the story at the same place.
- **World view** returns to the story list where you left it.

With the keyboard, Tab reaches the bar and Enter jumps. Tab then continues from that section.

### Timeline and archive

The server keeps the reports it has seen for seven days, so the timeline can replay headlines that have left the feeds. It records only when a page asks for news, so gaps are possible. Archived stories are labelled and listed after current ones. Open "Timeline and archive" in the status box to see how far back the archive reaches. Details: [docs/archive.md](docs/archive.md).

### Limits of the sources

- They are not live wires. A story appears when its publisher adds it to the feed, plus up to about ten minutes of caching and page refresh.
- Al Jazeera and France 24 offer general feeds, so features and videos appear too. Items marked as sport are skipped.
- Summaries are cut to 300 characters. Links must be `https` pages on the publisher's own site, or the item is dropped.

To add a source, add an entry to `src/data/sources.js`. It must be RSS 2.0.

## Country Intelligence

`countries.html`, linked as Countries, has a searchable page for each country with history, ties, money and security. Some countries, such as Cuba and Iran, have researched, sourced timelines. The other pages use archived CIA World Factbook text. Details: [docs/country-intelligence.md](docs/country-intelligence.md).

## Map

| Layer | Source | When |
| --- | --- | --- |
| World and region relief | Bundled in `public/maps` | Always, including offline |
| Terrain tiles | Esri World Physical Map | World map, zoomed in |
| Satellite tiles | Esri World Imagery | Field guides: zoomed in, with Satellite on, or for live stories |

The bundled relief is made from Mapzen terrain tiles, NASA GIBS Blue Marble and Natural Earth. Hillshading and sea colour are exaggerated for legibility, and drawn routes are illustrative, so do not navigate with it. Check the terms of Esri and of each news publisher before publishing this site anywhere.

To rebuild the relief after editing `src/data/regions.json`:

```sh
uv run --with numpy --with pillow --with scipy scripts/bake_maps.py          # everything
uv run --with numpy --with pillow --with scipy scripts/bake_maps.py hormuz   # one region
```

## Code

- `src/main.js`: state, routes and page rendering
- `src/map.js`: Leaflet map, layers, pins and guided tours
- `src/context`: background for live guides, section bar and archive handling
- `src/countries`: Country Intelligence pages and researched histories
- `src/lib`: tested logic (filters, estimates, coverage grouping, geometry, escaping)
- `src/data`: stories, glossary, place list, news sources
- `server`: static files, the news endpoint and the archive

`public/images/tanker.webp` is a generated illustration, not a news photo.
