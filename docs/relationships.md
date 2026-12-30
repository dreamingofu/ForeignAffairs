# Relationship map

A desktop page at `relationships.html` that shows one country's ties with others: dated records, archived trade partners and shared organisations.

## Addresses

| Address | Shows |
| --- | --- |
| `relationships.html` | All 200 places |
| `relationships.html?country=cuba` | One country and its partners |
| `relationships.html?country=cuba&with=iran` | Two countries, with every dated record |
| `relationships.html?country=cuba&type=sanctions,money` | Only the chosen types |

Unknown partners and types are ignored. An unknown country is named on the start page. Country pages, shared histories and the directory link here with ordinary links.

## Build

`npm run dev` serves the page as it is. The integrated `vite.config.js` already adds `relationships.html` to a production build whenever the file exists, so nothing more is needed there. The older config on the standalone `map-atlas` branch lists only `index.html` and `countries.html`. To build this page from that branch, use the integrated config. The page reads nothing from the news server.

## Files

| Path | Holds |
| --- | --- |
| `src/relationships/records.js` | Researched records and their sources. Edit by hand. |
| `src/relationships/organisations.js` | Member lists, each with its source and the date it was checked |
| `src/relationships/lib.js` | Types, links, trade parsing, addresses and line shapes. No page elements. |
| `src/relationships/views.js`, `map.js`, `main.js`, `relationships.css` | The page |
| `test/relationships.test.js`, `test/relationships-views.test.js` | Rules for data, links, addresses and pages |

The Cuba–Iran records come from `src/countries/deep/cuba-iran.js`. Any shared history added to `deep/index.js` appears here too, so remove records for the same pair from `records.js` when you add one.

## What each layer can and cannot say

| Layer | Source | Limits |
| --- | --- | --- |
| Dated records | Cited on each entry | Centred on Cuba, Iran, Ukraine and the United States. Selective even there. |
| Top trade partners | Archived CIA World Factbook, closed 4 February 2026 | Rounded shares, mostly for 2023. Top partners only, as each country's page listed them. |
| Organisations | The body's own list, or a foreign ministry or the EU where that list could not be opened | 19 regional and political bodies. Suspended members may be included. |

- No tie is inferred from text. A country named in a history does not become a partner here.
- Shared membership is listed but never drawn as a line, because it is not a tie between two countries.
- Trade is never called an alliance. "No dated records" is described as a gap in our research.
- The Factbook's own membership lists are not used, because several are out of date.
- Holy See, Liechtenstein and Western Sahara have no lines at all.
- Hong Kong, American Samoa, Bermuda and the Cayman Islands appear in trade lists but not on the map.
- Map points are approximate centres. Line shapes carry no meaning.

Records follow the evidence rules in [country-intelligence.md](country-intelligence.md), and the tests apply `checkEvidence` to each one. The `now` text describes the position on 29 December 2026. Review the US–Cuba, US–Iran and Russia–Ukraine entries first, because those events were still moving.

US military aid to Ukraine is given as committed, not delivered: more than $65.6 billion from February 2022 through September 2026, from the CRS report updated on 11 December 2026.
