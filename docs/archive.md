# News archive

The server keeps the reports it has seen in the live feeds for seven days, so the map can show a timeline. The archive is one local SQLite file, opened with Node's built-in `node:sqlite`. It holds only articles parsed from the real feeds. Demo stories are never stored.

## Response

`GET /api/news` returns `items` and `sources` as before, plus:

| Field | Meaning |
| --- | --- |
| `archiveItems` | Articles first seen in the last seven days that are not in `items`, newest first. Each has the fields of a live item plus `archivedAt` |
| `archiveItems[].archivedAt` | When this server first saw the article, in milliseconds. This is not the publication time, which stays in `publishedAt` and can be `null` |
| `archiveSince` | The earliest first sighting in the last seven days, in milliseconds, including articles that are still current. `null` when there is none |
| `archiveError` | `true` when the archive could not be read for this response, or its latest write failed |
| `editions.mark` | A text that changes when a [saved edition](#saved-editions) or a version is added or removed, or `null` when there is none. Pages read the editions only when it is new |
| `editions.error` | `true` when the mark could not be read or an edition that is due could not be saved |

Entries in `items` have no `archivedAt`, because they are returned unchanged. When no feed has loaded, the status is still 502 and `items` is empty, but `archiveItems` is still filled.

## Behaviour

- **Recording happens in the background** while the server runs, as soon as each feed answers. Page requests only read. Reports that enter and leave a feed while the server is stopped, or between two reads of the feed, are missed, so a gap in the timeline does not mean nothing happened. The README explains [when feeds are read](../README.md#how-headlines-stay-current).
- **A "not changed" answer (304)** counts as seeing the feed's articles again. A failed one does not.
- **Duplicates** are removed by article id. When a publisher reissues a page under a new id, only the latest version is listed.
- **Changed headlines** replace the stored text and keep the first `archivedAt`.
- **Retention:** every feed result, even a failure, deletes articles last seen in a feed over seven days ago. An article that stays in a feed longer than that keeps its original first sighting on disk and is not listed as new when it leaves.
- **Estimates** such as place, severity and topic are stored as they were when the article was last seen.
- **Failures** never affect the live feeds. The server logs the reason, sets `archiveError` and opens the file again at the next feed result or page request. If only writing fails, stored articles are still returned, and the missed ones are kept in memory with their true times until a write works or the server stops. SQLite calls block the server, so each attempt on a locked file delays everything by about a quarter of a second.

## Saved editions

The same file holds the briefing of each completed UTC date, as it was selected shortly after the date ended.

- **When.** The server saves after midnight UTC, as soon as every source has been read again. If one does not answer, it saves with the first feed result after 00:15 and names the gap. It uses feed results that arrive anyway and sends no request of its own. Nothing is saved later than 01:00.
- **Never afterwards.** Only a server that was started before midnight saves the date. A first start, a restart after midnight or a computer that slept through that hour leaves the date without an edition. Rebuilt editions do not fill the gap.
- **What.** Up to five selected stories, each with the headline, source, link, publication time and author credit of its reports, and Meridian's own place estimate, reason, assessment and general background. Also the counts, the time of capture, when each source was last read and the known gap. Summaries and article text are not stored. Counts are `null` when no report was held, which is not zero.
- **Original.** The first edition of a date stays as it is, also with two servers on one file. The database refuses to update it.
- **Versions.** The original is version 1. When a feed shows another headline or address for one of its reports, that becomes the next version, with the time it was noticed. A reissue under a new id is recognised by its source and page address without tracking parameters. Its id is noted with the report, also when the headline is the same, so that a later move of the page is still followed after a restart. That alone is no version and is not part of any answer. The latest 20 ids of a report are kept. The headline alone never links two reports. The reason for a change is unknown, so none is called a correction. A report that only leaves the feed has not changed. After version 50 nothing more is noted for that date.
- **Withdrawn reports.** Reports whose source has a complete feed that no longer lists them, or whose link fails the publisher check, are left out of answers together with their versions and the assessment of their story. If nothing is left of a story, only `{ "hidden": true }` remains.
- **Retention.** The last seven completed dates are kept, with their versions and noted ids.
- **Failures** never affect the live feeds or the archive. While the archive cannot be written, a due edition waits for the next feed result until 01:00. A damaged edition hides only its own date.

`GET /api/news/editions` returns `{ editions, error }`, newest first. `error` is `true` when some could not be read. `src/lib/editions.js` defines the form, and `test/fixtures/saved-editions.json` is an example answer made from invented feeds. Older servers send no `editions` field in `/api/news`, and the page then does not ask.

## File

The default is `.data/news.sqlite` in the project folder, which git ignores and neither server exposes. `npm run dev` and `npm run serve` share it. If both run, each collects on its own, which doubles the requests to publishers. Neither overwrites a newer record of the other. Set `MERIDIAN_ARCHIVE` to use another path. A damaged file is never deleted automatically: stop the server and delete the file to start again.

## Backup and moving to another host

`scripts/backup.mjs` copies the archive to a new file while the server keeps running. It needs Node 24 and nothing else, and is part of the phone release. Do not copy a live archive with `cp`: a write halfway through can leave the copy unusable.

```sh
node scripts/backup.mjs NEW_FILE                     # copies MERIDIAN_ARCHIVE, or else .data/news.sqlite
node scripts/backup.mjs NEW_FILE --source ARCHIVE    # copies the archive you name
node scripts/backup.mjs --check FILE                 # checks a copy and changes nothing
```

On the phone, `MERIDIAN_ARCHIVE` is set for the server only, so name the source. `node.sh` picks the right libraries:

```sh
cd ~/meridian/current/scripts
sh termux/node.sh backup.mjs ~/news-backup.sqlite --source ~/meridian/data/news.sqlite
```

- The copy includes the saved editions and their versions.
- The copy holds one committed moment. It is a single file that only its owner can read, and it appears under its name only after passing the same checks as `--check`.
- Nothing is ever replaced. The command stops if the new file, or a `-journal`, `-wal` or `-shm` file beside it, exists. The folder must exist too.
- The source is opened for reading only and never created. If it stays locked for three seconds, the command fails. If it says that an interrupted write must be repaired, start Meridian with that archive once.
- A failure leaves no copy. Only when the command itself is killed can a folder named `NEW_FILE.partial-…` remain, which you can delete.
- The exit code is 0 for success, 1 for a failure and 2 for a wrong call.

### Restore to an empty place

The same command restores, because it only writes where nothing is.

1. Make the copy on the old host and note the SHA-256 it prints.
2. Transfer the file by any private means.
3. On the new host, run `--check` on it. The SHA-256 must be the same. The check finds missing and damaged parts, but only the SHA-256 shows a changed letter inside a headline.
4. Leave Meridian on the new host stopped, and make sure its archive folder exists and holds no archive. If there is one, move it away together with its `-journal`, `-wal` and `-shm` files.
5. Copy the file into place, then start Meridian:

   ```sh
   node scripts/backup.mjs .data/news.sqlite --source ~/news-backup.sqlite
   ```

   Use the path in `MERIDIAN_ARCHIVE` instead if the new host sets one. On a phone it is `~/meridian/data/news.sqlite`.

Move within seven days. Articles last seen longer ago than that are deleted as soon as the new server reads its first feed. Reports that the old host collects after the copy are not in it, and two archives cannot be merged.

## Node versions

`node:sqlite` needs Node 22.13 or later. On older 22 releases the site works, with `archiveError` set.
