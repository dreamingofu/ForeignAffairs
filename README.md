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
| `npm run dev` | Development server with live reload, including the news endpoints |
| `npm run build` | Production build in `dist/` |
| `npm run serve` | Serve an existing build. Set `PORT` to change the port |
| `npm test` | Logic, markup, news service, server and build tests |

The server listens on this computer only. No keys, accounts or paid services are used.

To keep it running on an Android phone with Termux, see [docs/hosting.md](docs/hosting.md).

`npm run dev` and `npm run serve` keep the archive in `.data/news.sqlite`. Set `MERIDIAN_ARCHIVE` to use another file.

## Demo and Live

- **Demo** shows 16 invented stories set in real places. They are labelled "Illustrative" wherever they appear.
- **Live** shows headlines from public feeds that need no key. They cover six news feeds, BBC News (World), BBC Mundo in Spanish, Al Jazeera, DW (World), France 24 and Global Voices, and official releases of the UN, the EU Council, the UK Foreign Office and the US sanctions office OFAC. The US Geological Survey (USGS) adds the significant earthquakes of the past week. [docs/sources.md](docs/sources.md) lists each feed with its terms, times and gaps. The server collects these fixed addresses in the background for as long as it runs, whether or not a page is open.

The news feeds have no coordinates or severity. Meridian estimates both from keywords, says so on screen, and leaves a story off the map when it finds no place. Estimates can be wrong. Earthquakes are different: see [UN News and USGS](#un-news-and-usgs).

Each source has its own schedule, time and error. If one fails, the others carry on, and the page keeps that source's last headlines, marked with the time they were received. A source that has never loaded shows nothing.

Live also groups articles that are likely about the same event, and keeps a link to each original.

- Articles join a group only if they were published within 24 hours of each other, have compatible places and share enough distinctive headline words. The rule (`src/lib/coverage.js`) misses many real matches in order to avoid false ones, but it can still be wrong.
- The publisher count is the number of different news publishers in the group. Official sources are named beside it and not counted. It does not mean a report was verified or independently confirmed, because publishers often share agency reports.

### UN News and USGS

Neither is a news publisher, so their names always carry what they are: "UN institution" and "US government agency".

**UN News** is the United Nations' own news service. Its articles can join a group, but the guide says that they give the institution's account and are not independent confirmation. Meridian shows the headline, the feed's short summary and a link to the canonical page, never the article text. The feed dates every article 12:00 UTC, whenever it appeared. Meridian therefore shows only the day, lists the article for any time window that touches that day, and compares it with other reports as if it was published at noon.

**USGS** earthquakes keep the official title, event page, position, depth and magnitude.

- The time is when the earthquake happened. It is labelled "occurred", kept in `occurredAt`, and never used as a publication time, so `publishedAt` is `null`. Earthquakes are therefore not grouped with news reports.
- Severity is "not rated", because magnitude alone does not show harm. Meridian does not repeat the feed's alert level, felt reports or other impact fields.
- The summary says whether USGS marks the record as reviewed or automatic. USGS can revise or withdraw either kind.
- Many weeks have no significant earthquake. An empty list is a healthy answer, and the status box says so. A list in which no earthquake can be read counts as a failure.
- The feed covers the whole week, so an earthquake that disappears from it was withdrawn, revised or is over a week old. It is not replayed from the archive, unless USGS has not answered since the server started.

### Official releases and Spanish reports

The EU Council, the UK Foreign Office and the Federal Register, which prints the notices of OFAC, carry their role beside their name. They state an institution's own position, so they are no independent confirmation.

BBC Mundo is marked "in Spanish" and is not translated. Only its headlines and links are shown, so its estimates rest on the headline alone.

### Reading a live story

Under the publisher's headline and summary, the guide adds background from Meridian. It is matched by country names and subjects, not written about the report, so it neither confirms nor contradicts it.

- **Severity** opens to show which words led to the estimate.
- **The section bar** stays at the top of the guide and leads to Story, Countries, History, Money and Sources. It lists only the sections that a story has. Sections that are still loading are greyed out.
- **Return**, or the Escape key, goes back to where you were reading before the jump. Jumping never changes the address. After you follow a link to a country page, the browser's Back button reopens the story at the same place.
- **World view** returns to the story list where you left it.

With the keyboard, Tab reaches the bar and Enter jumps. Tab then continues from that section.

### How headlines stay current

One collector starts when `npm run dev` or `npm run serve` begins to listen, and stops with it. It asks every feed independently, so a slow one holds up nobody. Pages only read what the collector holds: opening more tabs or pressing Refresh causes no extra feed requests.

After each good answer, a feed is asked again when that answer stops being fresh according to its HTTP headers:

- `Cache-Control: max-age` counts, or else `Expires`. Time the answer already spent in a cache (`Age`, `Date`) is subtracted.
- The wait from HTTP headers is never under 15 seconds or over five minutes, unless the feed sets a longer minimum below. Without such headers it is one minute.
- Some feeds have a longer minimum, which also applies after a failure. It is one minute for USGS and BBC Mundo, five for the EU Council and the UK Foreign Office, and ten for the Federal Register and Global Voices.
- `ETag` and `Last-Modified` are sent back, so a publisher that supports them can answer "not changed" (304) without sending the feed again.
- After a failure the wait is 15 seconds, then doubles up to five minutes (or the feed’s longer minimum above). A longer `Retry-After` is respected, up to a day. A feed that is silent for ten seconds counts as failed. Its last good headlines stay.

When checked in December 2026, the BBC allowed about 4 seconds, so it is asked every 15. DW varied from 5 to 60 seconds. Al Jazeera and France 24 allowed five minutes. USGS allowed one minute. UN News gave no limit, so it is asked once a minute, and its answer had already spent 16 minutes in a cache.

The RSS `<ttl>` element is ignored on purpose. It is advice in whole minutes (BBC says 15, DW 10) and far coarser than the headers the same servers send. The price is more requests than `<ttl>` suggests, limited by the 15-second minimum.

| Endpoint | Answer |
| --- | --- |
| `GET /api/news` | Everything held now, as JSON. It waits only just after a start, until the first feed has loaded or all have failed. A source still on its way is listed with the error "The feed has not answered yet". The status is 502 while no feed has loaded |
| `GET /api/news/stream` | Server-sent events. An unnamed message, `data: change`, follows every feed result, including failures and "not changed". It means "read `/api/news` again" and carries no news. A comment every 20 seconds keeps the connection alive |

Messages are not replayed, so a page should also read `/api/news` whenever the stream opens or reopens. Browsers allow about six connections to one HTTP/1.1 server across all tabs, and each open stream uses one, so a page should close its stream while it is hidden.

### Timeline and archive

The server keeps the reports it has seen for seven days, so the timeline can replay headlines that have left the feeds. It records whenever it runs, with or without an open page. While it is stopped nothing is recorded, so gaps are possible. Archived stories are labelled and listed after current ones. Open "Timeline and archive" in the status box to see how far back the archive reaches. Details: [docs/archive.md](docs/archive.md).

### Limits of the sources

- They are not live wires. A story appears when its publisher adds it to the feed, plus the wait described above: 15 seconds to five minutes when the feed is healthy, or ten for the Federal Register and Global Voices.
- `GET /api/news/status` measures that delay only from real publication times. It has no samples for USGS, or for articles that carry only a date, as in UN News and the Federal Register.
- Al Jazeera and France 24 offer general feeds, so features and videos appear too. Items marked as sport are skipped.
- Summaries are cut to 300 characters. Links must be `https` pages on the publisher's own site, or the item is dropped.

To add a source, add an entry to `src/data/sources.js`. It must be RSS 2.0, Atom, or the USGS GeoJSON format with `format: 'geojson'`. The file explains the other options.

## Watchlist

Open the bell icon beside Saved stories, or visit `./?mode=live#/watchlist`, to follow countries and subjects in Live news.

Choose countries, subjects or both. Choose India and Sanctions to see only sanctions stories about India. The **Feed** tab shows current matches and alerts, **Daily** shows a rolling 24-hour briefing built from current and archived Live reports, and **Manage** holds countries, subjects, severity threshold, pause state and notification settings. Visit `./?mode=live#/daily` to open the Daily tab directly.

Keep Live open for open-tab alerts on reports published within the past two hours. Demo stories, archived reports, stale sources, undated entries and date-only items stay silent for breaking alerts. Watchlist rules stay in your browser by default.

If this Meridian server has background alerts enabled, **Manage** offers separate opt-in toggles for background breaking alerts and a daily 24-hour briefing alert at a chosen local time. Turning either on registers the minimal `public/meridian-sw.js` service worker and sends your browser push subscription, watchlist rules, schedule and time zone to this server using a random browser-generated device key. Notification text may appear on your lock screen, and pausing or clearing all rules suspends background sends. You can turn either off or remove the device at any time.

After opting in and syncing settings, **Send test alert** sends one generic test to this device only. No watchlist rules are required, and the alert contains no watchlist details. Meridian never sends test alerts automatically. Status separates push-service acceptance from browser confirmation. Confirmation means the browser reported displaying the alert, not that you saw it. To check manually, opt in, keep Manage open, click the button, and check the device notification and status. Automated tests never send alerts.

## Intelligence

The **Intelligence** link opens a Live editorial dashboard for 6, 24 or 48 hour publication windows. It ranks grouped reports into conflict escalation, emerging risks and diplomacy, and shows coverage counts, **Coverage by publication time**, and top place estimates. It is a reporting monitor. A demo mode label remains visible and points back to Live.

The view lists each lane in rank order and links both to the Meridian story guide and safe publisher originals. The compact methodology explains grouping, severity estimates, official-source accounts and attribution wording cues. Source outages and stale data stay visible. It reports selected coverage, not confirmed incidents.

**What changed**, at the top, has three parts.

- **Coverage** compares the number of stories, in total and per lane, with the previous window of the same length. When that window is not fully recorded, the view says why and shows no difference. These are counts of stories, so a rise does not show escalation.
- **Developments** lists every selected story, newest first, with its original links. Choose a lane or a topic, such as Military activity or Sanctions, to narrow the list. **Clear filters** returns to everything. If related reports are known, **Timeline** opens them from first to latest.
- **Since last visit** marks and filters stories published after you last opened Live Intelligence in this browser. That time stays in the browser's local storage and is never sent to the server. A visit lasts until the page is reloaded or closed, so refreshing headlines, switching to Demo or reading a story does not reset it, and neither does a failed load. A report that reached its feed late can have an earlier publication time and then counts as already published. The first visit has nothing to compare with, and a browser that blocks storage cannot mark new reports. The page says so in both cases.

Each story shows a short **source assessment**. Open it for the reasons, any points to check, such as repeated headlines, disputed wording or conflicting figures, and links to the official and publisher accounts, listed separately. It describes who reports a story and how, not whether it is true.

**Relationship map**, beside the page title, opens `relationships.html`. An open source assessment also has an **Explore ties** link when the report names one or two countries, and a Live story guide has one when it names two. The headline decides which two. When it names more, no pair is picked, and an estimated place alone gives no link. The link shows which countries are named. It does not say that they are allies, opponents or related through the event.

## Daily briefing

The daily briefing on the Briefings page picks at most five Live stories published in the last 24 hours. The window rolls, so it does not start at midnight. It uses all collected reports, unlike the **Daily** tab of the watchlist, which shows only stories that match your countries and subjects. The counts of stories, publishers and official sources cover every eligible story, not only the five.

- **Selection** uses the same stories as Intelligence, so undated, outdated and denied reports are left out. More sources, a higher severity estimate and a recent time raise a story. An official source counts as much as one publisher. Separate crises always come first, and conflict, risk and diplomacy are balanced among them. If only further stories on the same crises are left, one from a lane not yet shown goes first. Any lane can lead, and on some days one is missing.
- **Sources** come with the same assessment as in Intelligence. Official and disputed accounts stay in and are marked.
- **Why it may matter** gives one possible consequence and what to watch next. It is general background by Meridian, tied to a word in the report. Threats, forecasts and denials get no such consequence, and neither does wording that does not clearly fit. The page can then show a follow-up question to check instead, which is not a claim about the event.
- **Limits**. Selection rests on keywords and on the feeds that Meridian collects. It can miss important events, or show two stories on one crisis. Being listed does not mean that a report is confirmed.

In Demo, the briefing shows invented examples, labelled as such, with no source counts.

### Your briefing

**Your briefing**, a tab on the Briefings page at `./?mode=live#/briefings/personal`, shows the Live stories of the last 24 hours that match the countries and subjects of your Watchlist. **Manage interests** opens them, and a change shows at once, also when it is made in another tab. Alert severity and pause settings do not affect this page.

- **Matches.** Every matching story is listed once, with the interests it matched, its original reports, its source assessment and a save button. The order is that of the **Daily** tab of the Watchlist, and longer lists open on request.
- **Since your last visit.** The page names the time of your last visit to it and sets apart new stories and known stories with new reports. A page that a publisher only dates or lists again is not new, and a changed interest does not make older stories new. A report that reached its feed late can count as already published.
- **Visits.** This baseline is separate from that of Intelligence. It stays in the browser's local storage, with digests of the pages held at the time, and is never sent to the server. A visit counts once Live results for your interests are shown. Failed loads, Demo and a page without interests do not count. It lasts until the page is reloaded or closed.
- **Gaps.** Sources that could not be refreshed and a short archive are named, and without an answer, or when the archive does not cover the time since your last visit, the page does not claim that there is nothing new. If your last visit was more than 24 hours ago, it says which period is not shown.

### Past dates and comparison

`src/intelligence/history.js` rebuilds the briefing of any of the last seven completed dates and sets it beside another one. A date here runs from midnight to midnight UTC, unlike the rolling briefing above. Today is not included, because it is not over.

- **Saved editions.** If the server is running, it saves the briefing of a UTC date shortly after midnight, with or without an open page. The Archive shows it apart from the rebuilt one, with the time of capture and the gaps known then. The original never changes. Headlines that change in the feeds later are listed below it as numbered versions, without a claim that they are corrections. A date that ended while the server was stopped has no saved edition, and none is made up afterwards. [docs/archive.md](docs/archive.md#saved-editions) has the details.
- **Rebuilt editions**, comparisons and subject timelines never use saved editions. Meridian applies today's selection rules to the headlines it [still has](docs/archive.md), using only those published on that date. The result can differ from what the page showed then, and a publisher may have changed a headline since.
- **Counting.** Each report counts on the date it was published. A story that runs past midnight can appear on both dates, each time with that date's reports only. Subjects, such as Strikes, Sanctions or Talks, count every matching story, not only the five shown.
- **Zero or unavailable.** Zero means that reports from that date are kept and none matched. If none is kept, the numbers are unavailable, which does not show that nothing happened.
- **Subject timelines.** Choose a subject in the Archive to follow it through all seven dates, even if neither chosen date has it. Each date shows its count, its stories with their original reports and source assessments, and a link that compares it with the date before. The oldest date is compared with the one after it. The timeline gives no differences, because any date can have gaps. The address holds both dates and the subject, as in `#/briefings/archive/2026-12-29/2026-12-28/sanctions`. If the dates have expired, others are shown and the subject stays.
- **Partial dates.** All seven dates are checked. A date is marked partial when the archive cannot be read or starts too late, a source has not been read since the date ended, or no report was first seen for more than six hours. Its stories stay readable, its counts are minimums, and a subject without a match is shown as “None kept”, not as zero. The oldest date is always partial, because reports are deleted after seven days.
- **Comparison.** The two dates count as comparable only if neither is partial and the latest update worked. Even then, short gaps can go unnoticed. More or fewer reports do not show that events increased or decreased.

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
- `src/watch`: the Watchlist, its alerts and Your briefing
- `src/intelligence`: lanes, what changed, the daily briefing, past dates, saved editions, source assessments and the last visit
- `src/countries`: Country Intelligence pages and researched histories
- `src/lib`: tested logic (filters, estimates, coverage grouping, geometry, escaping)
- `src/data`: stories, glossary, place list, news sources
- `server/index.js`, `app.js`: the production server and its shutdown
- `server/vite.js`: the same news endpoints for the development server
- `server/news.js`, `schedule.js`, `archive.js`: collecting, when to ask again, and the archive
- `server/editions.js`: saving each day's briefing and noting later changes

`public/images/tanker.webp` is a generated illustration, not a news photo.
