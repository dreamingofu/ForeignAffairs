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

Entries in `items` have no `archivedAt`, because they are returned unchanged. When no feed has loaded, the status is still 502 and `items` is empty, but `archiveItems` is still filled.

## Behaviour

- **Recording happens in the background** while the server runs, as soon as each feed answers. Page requests only read. Reports that enter and leave a feed while the server is stopped, or between two reads of the feed, are missed, so a gap in the timeline does not mean nothing happened. The README explains [when feeds are read](../README.md#how-headlines-stay-current).
- **A "not changed" answer (304)** counts as seeing the feed's articles again. A failed one does not.
- **Duplicates** are removed by article id. When a publisher reissues a page under a new id, only the latest version is listed.
- **Changed headlines** replace the stored text and keep the first `archivedAt`.
- **Retention:** every feed result, even a failure, deletes articles last seen in a feed over seven days ago. An article that stays in a feed longer than that keeps its original first sighting on disk and is not listed as new when it leaves.
- **Estimates** such as place, severity and topic are stored as they were when the article was last seen.
- **Failures** never affect the live feeds. The server logs the reason, sets `archiveError` and opens the file again at the next feed result or page request. If only writing fails, stored articles are still returned, and the missed ones are kept in memory with their true times until a write works or the server stops. SQLite calls block the server, so each attempt on a locked file delays everything by about a quarter of a second.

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
