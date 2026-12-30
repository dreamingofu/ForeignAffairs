# Relationship map

A desktop page at `relationships.html` that shows one country's ties with others: dated records, archived trade partners and shared organisations.

## Addresses

| Address | Shows |
| --- | --- |
| `relationships.html` | All 200 places |
| `relationships.html?country=cuba` | One country and its partners |
| `relationships.html?country=cuba&with=iran` | Two countries, with every dated record |
| `relationships.html?country=cuba&type=sanctions,money` | Only the chosen types |
| `relationships.html?country=ukraine&type=arms` | Only arms transfers. `alliance` does the same for defence treaties. |
| `relationships.html?country=cuba&with=iran&order=oldest` | Dated records with the oldest first. Without `order`, the newest come first. |

Unknown partners and types are ignored. An unknown country is named on the start page. Country pages, shared histories and the directory link here with ordinary links.

## Choosing countries

- The bar above the map has two boxes that list all 200 places. Typing narrows the list and also finds other names, such as Bharat.
- Arrow keys and Page Up or Page Down move through a list, Enter chooses and Escape closes it. The second box opens once a first country is chosen.
- A country cannot be compared with itself. If the first box takes the country of the second, the second is cleared.
- The filters and the reading order stay when a country changes. Swap turns the pair round, and Reset returns to the start page.
- With one country open, a click on any other place on the map compares the two. A pair without records says so.
- Newest first or Oldest first appears when a pair shows more than one dated record.

## Build

`npm run dev` serves the page as it is. The integrated `vite.config.js` already adds `relationships.html` to a production build whenever the file exists, so nothing more is needed there. The older config on the standalone `map-atlas` branch lists only `index.html` and `countries.html`. To build this page from that branch, use the integrated config. The page reads nothing from the news server.

## Files

| Path | Holds |
| --- | --- |
| `src/relationships/records.js` | Researched records and their sources. Edit by hand. |
| `src/relationships/shared.js` | Extra filters and transfer directions for entries of the shared histories. The entries stay in `src/countries/deep`. |
| `src/relationships/organisations.js` | Member lists, each with its source and the date it was checked |
| `src/relationships/lib.js` | Types, links, trade parsing, addresses and line shapes. No page elements. |
| `src/relationships/picker.js` | The two country boxes, and the reading order in the address |
| `src/relationships/views.js`, `map.js`, `main.js`, `relationships.css` | The page |
| `test/relationships.test.js`, `test/relationships-transfers.test.js`, `test/relationships-picker.test.js`, `test/relationships-views.test.js` | Rules for data, transfers, links, addresses, the picker and pages |

The Cuba–Iran records come from `src/countries/deep/cuba-iran.js`. Any shared history added to `deep/index.js` appears here too, so remove records for the same pair from `records.js` when you add one.

## Types and filters

A record has one `type`. It may also have a narrower one in `also`, and then both filters find it.

| Records | `type` | `also` |
| --- | --- | --- |
| Arms transfers | `security` | `arms` |
| Mutual defence treaties of the United States with Japan, South Korea, the Philippines and Australia | `security` | `alliance` |
| The 1965 war, Kargil in 1999, Zhenbao Island in 1969, and Japan's attack on the Philippines in 1941 and the Battle of Manila in 1945, from shared histories | `security` | `conflict` |

Older addresses with `type=security` therefore still find everything they found before. The world map's defence layer reads `type`, so it keeps these records too.

`lib.js` gives each record a `types` list, narrowest first. Three rules follow from it:

- `shownType(record, chosen)` is the one type a record is shown and drawn as, or `null` when the filter hides it. Use it instead of comparing `record.type` with the filter.
- `link.types` lists the lines to draw. A record adds one line, even when two filters find it.
- `link.filters` lists every filter that finds something. The key counts partners from it.

On the map, `lineRecords(link, type)` in `views.js` gives the records behind one line. Arrows, tooltips and dashes come from those records alone. A line is dash-dotted, and an arrow is hollow, when all the records behind it are alleged or disputed.

`visibleLinks` accepts links and also the result of `pairBetween`.

## Transfers

A record may have `transfer: { from, to, stage }`. The direction is always written out, because the order in `between` means nothing.

| Stage | Means |
| --- | --- |
| Pledged, Approved, Committed, Credit agreed, Grant agreed, Contract signed | Promised or agreed. The record does not show that it arrived. |
| Disbursed | The giver says that it sent the money |
| Delivered | A cited source says that the goods arrived or were delivered |
| Paused | The giver stopped, at least for a time |
| Alleged, Disputed | The evidence label of the record. Both sides are shown with it. |

- A stage describes the cited sources. It is not a current status, and a pledge may have been delivered since.
- US military aid to Ukraine is a commitment that covers services as well as weapons, so it is found under `security` and not under `arms`.
- The UK loan of 2025 is for military equipment, but it is money, so it is found under `money`.
- Soviet support for Cuba has no transfer, because the Soviet Union was not Russia. Venezuelan oil for Cuban doctors has none, because it went both ways.
- Transfers from Japan to the Philippines come from their shared history. Reparations appear twice: `Committed` for the 1956 agreement and `Delivered` for Japan's own report of 1976. The coastal radars also appear twice, as a grant in 2023 and a handover in 2026. They must not be added together.
- Patrol ships for the Philippine Coast Guard are found under `security` and not under `arms`, because the coast guard is a civilian service. The five used warships are `Pledged`, because only an announcement was found.
- `alliance` holds only the four treaties above. Security agreements without a promise to act against an attack stay under `security`. NATO and other bodies are listed as organisations.

Seven records were added from primary sources. They are examples and not a list of all transfers.

| Record | Limit |
| --- | --- |
| Canadian Leopard tanks for Ukraine | Listed as delivered, without a delivery date |
| British Challenger tanks for Ukraine | A pledge only |
| British loan instalment for Ukraine | Reported as sent. A loan, not a grant. |
| First Korean tanks and howitzers in Poland | The first batch only |
| First French Rafales in India | Dated by the ministry's statement, not by the arrival |
| Swedish Gripen fighters for Brazil | A contract with the company Saab, not aid and not a delivery |
| Japanese health grant for Tanzania | The amount agreed, not the amount paid |

`from` and `to` are places, so a company's sale is listed under its country. The text of the record names the company.

## What each layer can and cannot say

| Layer | Source | Limits |
| --- | --- | --- |
| Dated records | Cited on each entry | Centred on Cuba, Iran, Ukraine and the United States and on the shared histories of China and Russia, India and Pakistan, and Japan and the Philippines, with a few transfers elsewhere. Selective even there. |
| Top trade partners | Archived CIA World Factbook, closed 4 February 2026 | Rounded shares, mostly for 2023. Top partners only, as each country's page listed them. |
| Organisations | The body's own list, or a foreign ministry or the EU where that list could not be opened | 19 regional and political bodies. Suspended members may be included. |

- No tie is inferred from text. A country named in a history does not become a partner here.
- Shared membership is listed but never drawn as a line, because it is not a tie between two countries.
- Trade is never called an alliance. "No dated records" is described as a gap in our research.
- The Factbook's own membership lists are not used, because several are out of date.
- Holy See, Liechtenstein and Western Sahara have no lines at all.
- Hong Kong, American Samoa, Bermuda and the Cayman Islands appear in trade lists but not on the map.
- Map points are approximate centres. How far a line bends carries no meaning.

Records follow the evidence rules in [country-intelligence.md](country-intelligence.md), and the tests apply `checkEvidence` to each one. The `now` text describes the position on 29 December 2026. Review the US–Cuba, US–Iran and Russia–Ukraine entries first, because those events were still moving.

US military aid to Ukraine is given as committed, not delivered: more than $65.6 billion from February 2022 through September 2026, from the CRS report updated on 11 December 2026.
