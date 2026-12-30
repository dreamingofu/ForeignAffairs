# Map layers

The Layers button on the world map opens a panel with two separate groups. It is hidden in guides and on other pages.

| Group | Follows the timeline and filters | Shows |
| --- | --- | --- |
| Stories on the map | Yes, including archived stories | Eight subjects, all on at first |
| Background | No, and labelled as not live | Chokepoints and five kinds of dated records, all off at first |

Choices last until the page is reloaded. The story list beside the map always stays complete, and the closed button says how many stories are hidden.

## Files

| Path | Holds |
| --- | --- |
| `src/layers/lib.js` | Subjects, background layers and state. No page elements. |
| `src/layers/chokepoints.js` | Eight sea routes, their figures and source |
| `src/layers/ties.js` | Lines built from `src/relationships/`. Loaded only when a reader turns one on. |
| `src/layers/views.js`, `draw.js`, `index.js`, `layers.css` | The panel, the marks and the control |
| `test/layers.test.js` | Rules for subjects, state, data and text |

`src/map.js` creates the control, so `src/main.js` needs no change. The control must not use `data-action` or `data-filter`, because the page script handles those.

## Limits

- Subjects are English and Spanish keyword estimates from the headline and summary, even when a Spanish headline has no summary. Word boundaries include accented letters. A story can have several and stays while any of them is on. Without a match the topic decides.
- Spanish names for the eight shipping routes are recognized alongside their English names.
- Stories without a place are never on the map and are not counted.
- Records centre on Cuba, Iran, Ukraine and the United States. A missing line does not mean that no tie exists.
- Records that ended before 2022 are left out. Treaties stay, each with its date. The rule is `isCurrent` in `ties.js`.
- There is no background layer for humanitarian need or disasters, because the project holds no researched data for them.
- Chokepoint marks show a general area. No positions of ships, bases or forces are included.

## Updating the background

Change `REVIEWED` in `lib.js` only after checking the records again.

Oil figures come from the EIA analysis World Oil Transit Chokepoints of 3 March 2026. The EIA site refused an automated request, so the numbers were read from the DataHub copy of its tables on 29 December 2026. Compare them with the EIA page by hand when you next update them. They cover the first half of 2025, except Panama, which covers October 2024 to September 2025. They are older than the 2026 war that disrupted Hormuz. The short descriptions of each route are general geography, partly checked against search extracts of the EIA page.
