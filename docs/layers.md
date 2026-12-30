# Map layers

The Layers button on the world map opens a panel with two separate groups. A separate Infrastructure button on the desktop world map opens a panel for bases, pipelines, sea routes and chokepoints. Both panels share one state, so a choice made in one also counts in the other. The controls are hidden in guides and on other pages.

| Group | Follows the timeline and filters | Shows |
| --- | --- | --- |
| Stories on the map | Yes, including archived stories | Eight subjects, all on at first |
| Background | No, and labelled as not live | Bases, pipelines, sea routes, chokepoints and five kinds of dated records, all off at first |

Choices last until the page is reloaded. The story list beside the map always stays complete, and the closed button says how many stories are hidden.

## Files

| Path | Holds |
| --- | --- |
| `src/layers/lib.js` | Subjects, background layers and state. No page elements. |
| `src/layers/chokepoints.js` | Eight sea routes, their figures and source |
| `src/layers/infrastructure.js` | Well-known bases, pipelines and sea routes, with their sources |
| `src/layers/ties.js` | Lines built from `src/relationships/`. Loaded only when a reader turns one on. |
| `src/layers/views.js`, `draw.js`, `index.js`, `layers.css` | The panel, the marks and the control |
| `test/layers.test.js` | Rules for subjects, state, data and text |
| `test/infrastructure-data.test.js` | Rules for the infrastructure data, its paths, links and story names |

`src/map.js` creates the control, so `src/main.js` needs no change. The control must not use `data-action` or `data-filter`, because the page script handles those.

## Limits

- Subjects are English and Spanish keyword estimates from the headline and summary, even when a Spanish headline has no summary. Word boundaries include accented letters. A story can have several and stays while any of them is on. Without a match the topic decides.
- Spanish names for the eight shipping routes are recognized alongside their English names.
- Stories without a place are never on the map and are not counted.
- Records centre on a few countries, such as Cuba, Iran, Japan, the Philippines, Ukraine and the United States. A missing line does not mean that no tie exists.
- Records that ended before 2022 are left out. Treaties stay, each with its date. The rule is `isCurrent` in `ties.js`.
- There is no background layer for humanitarian need or disasters, because the project holds no researched data for them.
- Chokepoint marks show a general area. No positions of ships or forces are included.
- The infrastructure data is a short selection of famous examples, not a full list. A missing base, pipeline or route means nothing.
- A base has one mark for its town or island and a general role. Its facilities, units and activity are left out on purpose.
- Pipeline and sea route lines are rough sketches to a tenth of a degree. They are not surveyed routes, shipping lanes or navigation advice, and they do not say whether anything is open or flowing.
- A story is linked to an item only by an explicit name in English or Spanish. Short forms such as BTC and TAP, and city names alone such as Rota, Portsmouth or Yokosuka, are not matched, so some stories are missed.
- A story that names only a chokepoint, such as the Suez Canal or the Strait of Hormuz, is listed under that chokepoint and not under the whole sea route. Trouble at one point does not mean that the whole route is affected.

## Updating the background

Change `REVIEWED` in `lib.js` only after checking the records again.

Oil figures come from the EIA analysis World Oil Transit Chokepoints of 3 March 2026. The EIA site refused an automated request, so the numbers were read from the DataHub copy of its tables on 29 December 2026. On 30 December 2026 the project supervisor checked all eight values directly against [Table 1 of the EIA analysis](https://www.eia.gov/international/content/analysis/special_topics/World_Oil_Transit_Chokepoints/), which covers 2020 to the first half of 2025, and all eight matched. They cover the first half of 2025, except Panama, which covers October 2024 to September 2025. They are older than the 2026 war that disrupted Hormuz. The short descriptions of each route are general geography, partly checked against search extracts of the EIA page.

### Infrastructure

The infrastructure data was reviewed on 30 December 2026. The project supervisor verified the sources and supplied the links. Label points, paths and the plain statements of why a place matters are general geography written for this project, and the sources do not give them as coordinates.

| Kind | Items | Publisher |
| --- | --- | --- |
| Bases | Rota, Yokosuka, Pearl Harbor, Camp Lemonnier | US Navy |
| Bases | Portsmouth | Royal Navy |
| Bases | HMAS Stirling | Australian Department of Defence |
| Pipelines | Trans-Alaska | Alyeska Pipeline Service Company |
| Pipelines | Baku–Tbilisi–Ceyhan | BP |
| Pipelines | Trans Adriatic | Trans Adriatic Pipeline |
| Pipelines | Bolivia–Brazil | TBG |
| Pipelines | SUMED, Power of Siberia | US Energy Information Administration |
| Sea routes | Suez, round Africa | UN Trade and Development |
| Sea routes | Gulf to East Asia | US Energy Information Administration |
| Sea routes | Panama | Panama Canal Authority |
| Sea routes | Northern Sea Route | Arctic Council |

The exact links are in `infrastructure.js`. When you add an item, use an official public page, keep to the role and leave out figures, live status and anything about how a site is protected. The test checks that sea routes stay off the simplified land outline of the site, except around the Suez and Panama canals. That outline has no small islands, so also look at a new route on the map. No line may cross the 180th meridian.
