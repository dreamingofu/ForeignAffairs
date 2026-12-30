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
- **Live** shows the BBC News World RSS feed. The server fetches one fixed address and caches it for five minutes. The page checks again every five minutes.

The BBC feed has no coordinates or severity. Meridian estimates both from keywords, says so on screen, and leaves a story off the map when it finds no place. Estimates can be wrong. If the feed fails, the page keeps the last headlines with their original time, or shows none.

## Map

| Layer | Source | When |
| --- | --- | --- |
| World and region relief | Bundled in `public/maps` | Always, including offline |
| Terrain tiles | Esri World Physical Map | World map, zoomed in |
| Satellite tiles | Esri World Imagery | Field guides: zoomed in, with Satellite on, or for live stories |

The bundled relief is made from Mapzen terrain tiles, NASA GIBS Blue Marble and Natural Earth. Hillshading and sea colour are exaggerated for legibility, and drawn routes are illustrative, so do not navigate with it. Check Esri's and the BBC's terms before publishing this site anywhere.

To rebuild the relief after editing `src/data/regions.json`:

```sh
uv run --with numpy --with pillow --with scipy scripts/bake_maps.py          # everything
uv run --with numpy --with pillow --with scipy scripts/bake_maps.py hormuz   # one region
```

## Code

- `src/main.js`: state, routes and page rendering
- `src/map.js`: Leaflet map, layers, pins and guided tours
- `src/lib`: tested logic (filters, estimates, geometry, escaping)
- `src/data`: stories, glossary, place list
- `server`: static files and the news endpoint

`public/images/tanker.webp` is a generated illustration, not a news photo.
