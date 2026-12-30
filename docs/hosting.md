# Hosting on an Android phone

Meridian can run all the time on a phone with [Termux](https://termux.dev). A computer builds a release, and the phone only runs it with Node. Nothing is compiled on the phone, and no root access is needed.

The server listens on `127.0.0.1:4174` of the phone, so nothing outside the phone can reach it. These scripts set up no accounts, tunnels or firewall rules.

## What is needed

- Computer: Git, Node 22.13 or newer, npm, and the usual `tar` and `shasum`.
- Phone: Termux with Node 22.13 or newer including `node:sqlite` (check with `node -v`), and a way to copy files, such as a Termux SSH server that already works. Other programs in Termux share its packages, so check them before you upgrade Node.

## Folders on the phone

Everything is in `~/meridian`, readable only by the Termux user:

| Path | Content |
| --- | --- |
| `releases/meridian-COMMIT/` | Unpacked releases |
| `current` | Link to the active release |
| `data/news.sqlite` | The [news archive](archive.md). Updates and rollbacks leave it alone |
| `logs/meridian.log`, `meridian.log.1` | Output of the server and supervisor, at most about 1 MB each |
| `run/` | Lock and control socket |

## Install or update

1. On the computer, commit your changes, then build. The output folder should be outside the repository.

   ```sh
   scripts/termux/package.sh ~/meridian-releases
   ```

   It builds the committed `HEAD` in a temporary folder and writes `meridian-COMMIT.tar.gz` with a `.sha256` file. The archive holds `dist`, `server`, `src/data`, `src/lib`, the runtime npm packages and these scripts. Uncommitted and ignored files are left out.

2. Copy both files. `PHONE` stands for your own SSH host entry; Termux normally uses port 8022.

   ```sh
   scp -P 8022 ~/meridian-releases/meridian-COMMIT.tar.gz* PHONE:
   ```

3. In Termux on the phone, check, unpack and activate:

   ```sh
   cd ~
   sha256sum -c meridian-COMMIT.tar.gz.sha256
   mkdir -p ~/meridian/releases
   tar -xzf meridian-COMMIT.tar.gz -C ~/meridian/releases
   node ~/meridian/releases/meridian-COMMIT/scripts/termux/meridian.js activate
   ```

   Continue only if `sha256sum` says `OK`. `activate` checks Node, SQLite and the release, stops the running version, switches `current` and starts the new one. It succeeds only when `GET /healthz` answers 200, and otherwise names the log to read. The site is away for a few seconds.

**Roll back** by running `activate` from the older folder in `releases/`. Delete old releases by hand when you no longer need them, but never the one `current` points to.

## Daily use

```sh
node ~/meridian/current/scripts/termux/meridian.js status
```

| Command | Effect |
| --- | --- |
| `status` | Shows health, address, release and number of restarts. The exit code is 0 only when healthy |
| `start` | Starts the current release. Does nothing when it already runs |
| `stop` | Stops the supervisor and its server, and nothing else |
| `restart` | Both, in that order |

Set `PORT` before `start`, `restart` or `activate` to use another port. It is not remembered, so set it each time, including in the boot script. If another program has the port, nothing is started.

The supervisor starts the server again when it exits: after 1 second, then with doubling waits up to a minute. It does not restart a server that runs but does not answer, so look at `status` if a page hangs. It ignores `MERIDIAN_HOST` and `MERIDIAN_PUBLIC`, so a setting in the shell cannot open the server to the network.

## Keep it running

- Exclude Termux from battery optimisation in Android's settings, and hold a wake lock with `termux-wake-lock`. The lock covers all of Termux, so releasing it affects other programs too.
- Android 12 and newer may end background processes when an app has many. If the supervisor is killed, its server stops too, and `start` brings both back.

To start with the phone, install the Termux:Boot app from the same source as Termux, open it once, and copy the script under its own name:

```sh
mkdir -p ~/.termux/boot
cp -i ~/meridian/current/scripts/termux/boot.sh ~/.termux/boot/meridian
chmod 700 ~/.termux/boot/meridian
```

Other scripts in that folder are separate and need no change. Delete `~/.termux/boot/meridian` to undo this.

## Verify

```sh
node ~/meridian/current/scripts/termux/meridian.js status
curl -i http://127.0.0.1:4174/healthz
curl -s http://127.0.0.1:4174/api/news/status
curl -N http://127.0.0.1:4174/api/news/stream    # a line at least every 20 seconds; Ctrl+C ends it
```

`/healthz` tells whether the server answers, `/api/news/status` how the feeds are doing.

## Back up

Stop first, so that the file is complete:

```sh
cd ~/meridian
node current/scripts/termux/meridian.js stop
cp data/news.sqlite ~/news-backup.sqlite
node current/scripts/termux/meridian.js start
```

To restore, stop, copy the file back and start. The archive covers only seven days, so losing it costs the older part of the timeline and nothing else.

## If something forwards to it

A reverse proxy or tunnel is a separate decision. It must run on the phone, handle HTTPS, and pass `/api/news/stream` on unbuffered with an idle timeout well above 20 seconds, or pages will not notice new headlines. Check the terms of Esri and of each news publisher first, as the [README](../README.md#map) says.
