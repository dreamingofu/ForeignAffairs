# News archive

The server keeps the reports it has seen in the live feeds for seven days, so the map can show a timeline. The archive is one local SQLite file, opened with Node's built-in `node:sqlite`. It holds only articles parsed from the real feeds. Demo stories are never stored.

## Response

`GET /api/news` returns `items` and `sources` as before, plus:

| Field | Meaning |
| --- | --- |
| `archiveItems` | Articles first seen in the last seven days that are not in `items`, newest first. Each has the fields of a live item plus `archivedAt` |
| `archiveItems[].archivedAt` | When this server first saw the article, in milliseconds. This is not the publication time, which stays in `publishedAt` and can be `null` |
| `archiveSince` | The earliest first sighting in the last seven days, in milliseconds, including articles that are still current. `null` when there is none |
| `archiveError` | `true` when the archive could not be read or written for this response |

Entries in `items` have no `archivedAt`, because they are returned unchanged. When no feed has loaded, the status is still 502 and `items` is empty, but `archiveItems` is still filled.

## Behaviour

- **Recording happens only during requests.** There is no background polling. Reports published while nobody has the page open are missed, so a gap in the timeline does not mean nothing happened.
- **Duplicates** are removed by article id. When a publisher reissues a page under a new id, only the latest version is listed.
- **Changed headlines** replace the stored text and keep the first `archivedAt`.
- **Retention:** each request deletes articles last seen in a feed over seven days ago. An article that stays in a feed longer than that keeps its original first sighting on disk and is not listed as new when it leaves.
- **Estimates** such as place, severity and topic are stored as they were when the article was last seen.
- **Failures** never affect the live feeds. The server logs the reason, sets `archiveError` and opens the file again on the next request. If only writing fails, stored articles are still returned. A locked file delays a response by about a quarter of a second for each failed attempt.

## File

The default is `.data/news.sqlite` in the project folder, which git ignores and neither server exposes. `npm run dev` and `npm run serve` share it. Set `MERIDIAN_ARCHIVE` to use another path. A damaged file is never deleted automatically: stop the server and delete the file to start again.

`node:sqlite` needs Node 22.13 or later. On older 22 releases the site works, with `archiveError` set.
