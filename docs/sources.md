# News sources

`src/data/sources.js` holds every feed. The server reads only these fixed addresses. None needs a key or an account, and no web page is scraped. Meridian shows the headline, at most 300 characters of the feed's own summary, and a link to the original page. Where the permission for summaries is not clear, it shows only headline and link.

## Regional and official feeds

Each address was read with Node on 30 December 2026.

| Source | Covers | Language | Role shown | Link host | Shortest wait |
| --- | --- | --- | --- | --- | --- |
| [BBC Mundo](https://feeds.bbci.co.uk/mundo/rss.xml) | Latin America and the world | Spanish | News, part of the BBC | `www.bbc.com`, `www.bbc.co.uk` | 1 minute |
| [Global Voices](https://globalvoices.org/feed/) | Community reporting from many regions, one or two stories a day | English | News | `globalvoices.org` | 10 minutes |
| [EU Council](https://www.consilium.europa.eu/en/rss/pressreleases.ashx) | Diplomacy, sanctions and other decisions | English | EU institution | `www.consilium.europa.eu` | 5 minutes |
| [UK Foreign Office](https://www.gov.uk/search/news-and-communications.atom?organisations%5B%5D=foreign-commonwealth-development-office) | Statements, speeches and news | English | UK government department | `www.gov.uk` | 5 minutes |
| [Federal Register](https://www.federalregister.gov/api/v1/documents.rss?conditions%5Bagencies%5D%5B%5D=foreign-assets-control-office) | Notices of OFAC, the US sanctions office | English | US government sanctions notices | `www.federalregister.gov` | 10 minutes |

These five feeds enforce exact `https://` origins (no subdomains and no custom ports). The README describes [UN News and USGS](../README.md#un-news-and-usgs).

## What the times mean

- **BBC Mundo and Global Voices** give a publication time. BBC Mundo sometimes leaves it out, and then none is shown.
- **EU Council** gives the time of the release in Brussels. Midnight stands for a day without a time, so only the day is shown.
- **UK Foreign Office** gives the time of the latest major update. For most pages this is the first publication. An older page that changes can move up again.
- **Federal Register** gives only the day of the issue. A notice often appears days after OFAC acted, so this is no fast alert for new sanctions.

A date without a time has `dateOnly` and is stored as noon UTC of that day. It never counts as a measure of delay.

## Waiting between requests

A feed is asked again when its HTTP headers say that the answer is old. The wait is at least the time in the table. Global Voices, the EU Council and the UK Foreign Office can answer "not changed", which saves a download. The Federal Register forbids caching, so without its own minimum it would be asked every 15 seconds for a list that changes once on a working day.

## Fields for the interface

| Function in `src/data/sources.js` | Gives |
| --- | --- |
| `sourceLanguage(id)` | The language of headline and summary as a BCP 47 tag, `en` when nothing else is set |
| `publisherOf(id)` | One id for all feeds of a publisher. BBC News and BBC Mundo both give `bbc` |
| `sourceRole(id)` | What an official source is, or `null` for a news publisher |
| `sourceNote(id, item)` | The source note and attribution, adding Global Voices author and CC BY 3.0 URL, `© European Union` with release year for EU Council, and noting when Meridian shortened the summary |
| `byline(id)` | The name with role and language, such as "BBC Mundo (in Spanish)" |

Items carry no language of their own. Severity, topic, key term and place come from `src/lib/estimate.js` for every language.

## Terms

- **BBC Mundo.** The [BBC terms](https://www.bbc.co.uk/usingthebbc/terms-of-use/) let people add the BBC News feed to a website when it is unchanged and credited with a link. Business use needs permission. They do not name BBC Mundo, so Meridian shows only its headlines, the credit and the link, and no logo.
- **Global Voices.** Its [republishing guidelines](https://globalvoices.org/about/global-voices-attribution-policy/) allow any use with credit, under [Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/). For Global Voices, `server/news.js` reads `<dc:creator>` into `item.author` when present; `sourceNote(id, item)` names the author, links the licence URL (`https://creativecommons.org/licenses/by/3.0/`), and notes when Meridian shortens a summary. `src/main.js` still needs to pass the item to `sourceNote(e.source, e)` and display `e.author` near the original link (or switch Global Voices to `headlinesOnly` if author attribution near the link is not yet rendered).
- **UK Foreign Office.** Most content is under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/), and [GOV.UK offers its feeds](https://www.gov.uk/help/terms-conditions) to other websites. The source note includes the Open Government Licence v3.0 attribution (unless stated otherwise on the linked page), and notes when Meridian shortens a summary.
- **EU Council.** Its [copyright notice](https://www.consilium.europa.eu/en/about-site/copyright/) (checked in a browser) allows reuse with attribution, provided changes are marked and the original meaning is preserved. The source note credits `© European Union` with the release year, and explicitly notes when Meridian shortens a summary (at most 300 characters) without changing its meaning.
- **Federal Register.** This is the official journal of the US government. Its terms page refused automated reading and was not checked.

Check these again before any commercial use.

## Tried and left out

| Feed | Reason |
| --- | --- |
| OFAC Recent Actions | OFAC [ended its RSS feed](https://content.govdelivery.com/accounts/USTREAS/bulletins/3c36623) in early 2025 and offers email instead |
| US State Department, MercoPress | Refused the request with status 403 |
| EU External Action Service | The tested address gave a web page and no feed |
| European Commission | Works, but one release dated 28 December carried a time on 27 December. The EU Council covers sanctions more directly |
| UK sanctions office OFSI | Works, but it mostly lists changes to guidance and licences |
| CNA | Works, but its feeds are only for [personal, non-commercial use](https://www.channelnewsasia.com/rss) |
| Africanews | Works, but its links are not HTTPS |
| allAfrica | Works, but it collects the reports of other publishers |
| El País | Works, but one answer holds over 400 kilobytes |
| DW, France 24 and UN News in Spanish | Work, but repeat publishers that are already here |

Asia, Africa and the Middle East have no regional news feed of their own yet. Al Jazeera and Global Voices cover them in part.
