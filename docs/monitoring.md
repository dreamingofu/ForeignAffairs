# Monitoring from outside

`scripts/monitor.mjs` checks a running Meridian as a visitor would see it. It only sends GET requests, needs no login, changes nothing and stores nothing. It needs Node 22.13 or newer, preferably 24, and no npm packages.

```sh
node scripts/monitor.mjs                                  # https://meridian.felipejmiranda.com
node scripts/monitor.mjs --base http://localhost:4174     # a server on this machine
```

| Option | Effect |
| --- | --- |
| `--base ORIGIN` | Checks another address. It must use HTTPS, except on `localhost`, `127.x.x.x` and `[::1]`, and may hold no user, password or path |
| `--live` | Also reads `/api/news`, and waits for the first message of `/api/news/stream` |
| `--strict` | Treats degraded as not good enough |
| `--wait SECONDS` | Repeats everything until the result is good or the time is up, at most 900 seconds. The last round may end up to a minute later |

| Result | Exit code | Meaning |
| --- | --- | --- |
| `OK` | 0 | Everything works |
| `DEGRADED` | 0, or 1 with `--strict` | The site works, but something needs an eye |
| `FAILED` | 1 | The site or its news does not work |
| | 2 | Wrong options. Nothing was asked |

## What is checked

| Check | `OK` needs |
| --- | --- |
| `homepage` | The page of Meridian, and the script it names |
| `healthz` | The answer `ok` |
| `status` | The rules below, from `/api/news/status` |
| `news` (`--live`) | Readable articles, or none, and at least one source that has loaded |
| `stream` (`--live`) | A first message at once, so nothing on the way holds messages back |

| In the status | `DEGRADED` | `FAILED` |
| --- | --- | --- |
| Collector | | Not running, without sources, or over 2 minutes late for its own next step |
| One source | Any failure in a row, or not loaded yet | No success for 30 minutes, counted from the start of the collector if it never loaded |
| All sources together | | None has loaded yet, or none has for 10 minutes |
| Server clock | Over 30 seconds off | Over 5 minutes off. A status cached on the way looks the same |
| Archive | Off, or cannot store articles | |

The sources are whatever the server lists, so adding or removing one needs no change here. This also means that a source removed by mistake is not noticed. A feed with 0 items is fine as long as it was read.

The scheduler caps HTTP-derived waits at 5 minutes, unless a source sets a longer `minWait` in `src/data/sources.js` (currently up to 10 minutes for Global Voices and the Federal Register). The limits are constants at the top of the script. If `server/schedule.js` or a source's `minWait` changes, check them again.

One attempt of a check may take 10 seconds. A failure is tried again after 2 and then 5 seconds, except for answers that will not change by themselves, such as 403, 404 or a redirect. A whole run therefore ends within about 40 seconds.

## Is a new host ready?

Run this on the new host, or through an SSH tunnel to it, before pointing the public address there:

```sh
node scripts/monitor.mjs --base http://localhost:4174 --live --strict --wait 120
```

Exit code 0 means that the site, every source, the archive, the clock and the stream work. With `--strict`, one publisher with a problem is enough to say no. Read the lines, and repeat without `--strict` if only that source is the reason.

Releases for the phone do not hold this script. It imports nothing from the repository, so copying the single file is enough. Without copying, forward the port from a computer: `ssh -N -L 4174:127.0.0.1:4174 PHONE`.

Afterwards run it once more with `--live` and without `--base`, from another network. Only that also tests DNS, the certificate and the tunnel.

## GitHub Actions

`.github/workflows/meridian-health.yml` runs the basic checks at 7, 22, 37 and 52 minutes past each hour, and by hand under **Actions > Meridian health > Run workflow**, with an optional address and `--live`. Problems appear as annotations of the run. Only `FAILED` makes a run fail. The workflow can only read the repository, uses no secrets, and sends nothing itself.

Before relying on it:

- **It starts only on the default branch.** Both the schedule and the button need the workflow file there.
- **Runs can be late or missing.** GitHub delays scheduled runs when it is busy, most of all at the start of an hour, and may drop some. The odd minutes make this rarer. A missing run says nothing about the site, and a short outage between two runs goes unseen.
- **It pauses after 60 days.** In a public repository, GitHub turns scheduled workflows off after 60 days without repository activity. Turn it on again under **Actions > Meridian health > Enable workflow**. Look there from time to time, because silence can also mean that nothing runs.
- **GitHub may notify you.** Depending on your own [notification settings](https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs), GitHub tells the person who last changed the schedule about completed or failed runs.

Sources: GitHub on [the schedule event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

## Tests

```sh
node --test test/monitor.test.js
```

They replace requests, time and pauses, and use no network. One of them compares the script with what the server in this repository really answers.
