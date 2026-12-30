# Meridian

A world map of events. Open a story and the map flies to the place, where a field guide explains one key term and why it matters.

## Run it

Needs Node 22 or newer.

```sh
npm install
npm start        # builds, then serves http://localhost:4173
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server with live reload, including `/api/news` |
| `npm run build` | Production build in `dist/` |
| `npm run serve` | Serve an existing build. Set `PORT` to change the port |
| `npm test` | Logic and news service tests |

The server listens on this computer only. No keys, accounts or paid services are used.

## Demo and Live

- **Demo** shows 16 invented stories set in real places. They are labelled "Illustrative" wherever they appear.
- **Live** shows headlines from four public RSS feeds that need no key: BBC News (World), Al Jazeera, DW (World) and France 24. The server fetches these fixed addresses and caches each for five minutes. The page checks again every five minutes.

The feeds have no coordinates or severity. Meridian estimates both from keywords, says so on screen, and leaves a story off the map when it finds no place. Estimates can be wrong.

Each source has its own cache, time and error. If one fails, the others carry on, and the page keeps that source's last headlines, marked with the time they were received. A source that has never loaded shows nothing.

Live also groups articles that are likely about the same event, and keeps a link to each original.

- Articles join a group only if they were published within 24 hours of each other, have compatible places and share enough distinctive headline words. The rule (`src/lib/coverage.js`) misses many real matches in order to avoid false ones, but it can still be wrong.
- The publisher count is the number of different publishers in the group. It does not mean a report was verified or independently confirmed, because publishers often share agency reports.

Limits of the sources:

- They are not live wires. A story appears when its publisher adds it to the feed, plus up to about ten minutes of caching and page refresh.
- Al Jazeera and France 24 offer general feeds, so features and videos appear too. Items marked as sport are skipped.
- Summaries are cut to 300 characters. Links must be `https` pages on the publisher's own site, or the item is dropped.

To add a source, add an entry to `src/data/sources.js`. It must be RSS 2.0.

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
- `src/lib`: tested logic (filters, estimates, coverage grouping, geometry, escaping)
- `src/data`: stories, glossary, place list, news sources
- `server`: static files and the news endpoint

`public/images/tanker.webp` is a generated illustration, not a news photo.
