# Hosting on an Android phone

Meridian can run all the time on a phone with [Termux](https://termux.dev). A computer builds a release, and the phone only runs it with Node. Nothing is compiled on the phone, and no root access is needed.

The server listens on `127.0.0.1:4174` of the phone, so nothing outside the phone can reach it. These scripts create no accounts, tunnels or firewall rules. If you already have a named Cloudflare Tunnel, they can [run its connector](#cloudflare-tunnel).

## What is needed

- Computer: Git, Node 22.13 or newer, npm, and the usual `tar` and `shasum`.
- Phone: Termux with Node 22.13 or newer including `node:sqlite`, and a way to copy files, such as a Termux SSH server that already works. Other programs in Termux share its packages, so do not upgrade them for Meridian alone. If Node lacks a library, see [separate OpenSSL](#separate-openssl).

## Folders on the phone

Everything is in `~/meridian`, readable only by the Termux user:

| Path | Content |
| --- | --- |
| `releases/meridian-COMMIT/` | Unpacked releases |
| `current` | Link to the active release |
| `data/news.sqlite` | The [news archive](archive.md). Updates and rollbacks leave it alone |
| `logs/meridian.log`, `meridian.log.1` | Output of the server, supervisor and tunnel connector, at most about 1 MB each |
| `run/` | Lock and control socket |
| `runtime/` | Optional [separate OpenSSL](#separate-openssl) |
| `tunnel/` | Optional [tunnel](#cloudflare-tunnel) configuration and credentials |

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
   cd ~/meridian/releases/meridian-COMMIT/scripts/termux
   sh node.sh meridian.js activate
   ```

   Continue only if `sha256sum` says `OK`. `node.sh` runs Node, with the separate OpenSSL if there is one. `activate` checks Node, SQLite and the release, stops the running version, switches `current` and starts the new one. It succeeds only when `GET /healthz` answers 200, and otherwise names the log to read. The site is away for a few seconds.

**Roll back** by running the last two commands in the older folder in `releases/`. A release from before `node.sh` existed has no tunnel support and needs plain `node`. Delete old releases by hand when you no longer need them, but never the one `current` points to.

### Separate OpenSSL

Only needed when `node -v` fails because `libcrypto.so.4` is missing, and upgrading OpenSSL could disturb other programs. This unpacks Termux's package into Meridian's folder without installing it:

```sh
mkdir -p ~/meridian/runtime ~/meridian-download
cd ~/meridian-download
apt download openssl
dpkg-deb -x openssl_*.deb ~/meridian/runtime
ls ~/meridian/runtime/data/data/com.termux/files/usr/lib/libcrypto.so.4
```

If the last line finds the file, `node.sh` points `LD_LIBRARY_PATH` at that folder, for Meridian's Node only. This copy gets no updates from `pkg upgrade`, so repeat the steps for security fixes, or delete `~/meridian/runtime` once the installed packages fit together again. Restart Meridian afterwards.

## Daily use

```sh
cd ~/meridian/current/scripts/termux
sh node.sh meridian.js status
```

| Command | Effect |
| --- | --- |
| `status` | Shows health, address, release, number of restarts and the tunnel connector, if any. The exit code is 0 only when the server is healthy, whatever the connector does |
| `start` | Starts the current release. Does nothing when it already runs |
| `stop` | Stops the supervisor, its server and its tunnel connector, and nothing else |
| `restart` | Both, in that order |

Set `PORT` before `start`, `restart` or `activate` to use another port. It is not remembered, so set it each time, including in the boot script. If another program has the port, nothing is started.

The supervisor starts the server or the tunnel connector again when it exits, each on its own: after 1 second, then with doubling waits up to a minute. It does not restart a server that runs but does not answer, so look at `status` if a page hangs. It ignores `MERIDIAN_HOST` and `MERIDIAN_PUBLIC`, so a setting in the shell cannot open the server to the network.

## Keep it running

- Exclude Termux from battery optimisation in Android's settings, and hold a wake lock with `termux-wake-lock`. The lock covers all of Termux, so releasing it affects other programs too.
- Android 12 and newer may end background processes when an app has many. If the supervisor is killed, its server stops too, and `start` brings both back. A tunnel connector may then live on until it next writes to its log, so for a while two can run. Both lead to the same server.

To start with the phone, install the Termux:Boot app from the same source as Termux, open it once, and copy the script under its own name:

```sh
mkdir -p ~/.termux/boot
cp -i ~/meridian/current/scripts/termux/boot.sh ~/.termux/boot/meridian
chmod 700 ~/.termux/boot/meridian
```

If you copied `boot.sh` from an older release, copy it again. Other scripts in that folder are separate and need no change. Delete `~/.termux/boot/meridian` to undo this.

## Verify

```sh
sh ~/meridian/current/scripts/termux/node.sh ~/meridian/current/scripts/termux/meridian.js status
curl -i http://127.0.0.1:4174/healthz
curl -s http://127.0.0.1:4174/api/news/status
curl -N http://127.0.0.1:4174/api/news/stream    # a line at least every 20 seconds; Ctrl+C ends it
```

`/healthz` tells whether the server answers, `/api/news/status` how the feeds are doing.

## Back up

Stop first, so that the file is complete:

```sh
cd ~/meridian/current/scripts/termux
sh node.sh meridian.js stop
cp ~/meridian/data/news.sqlite ~/news-backup.sqlite
sh node.sh meridian.js start
```

To restore, stop, copy the file back and start. The archive covers only seven days, so losing it costs the older part of the timeline and nothing else.

## Cloudflare Tunnel

This makes the site public to anyone with the address. Check the terms of Esri and of each news publisher first, as the [README](../README.md#map) says.

You need `cloudflared` in Termux, and a named tunnel with its credentials file and DNS name already made in your own account. The supervisor runs the connector only if `~/meridian/tunnel/config.yml` exists when it starts.

1. Create the folder, and put the tunnel's credentials file in it:

   ```sh
   mkdir -p ~/meridian/tunnel
   chmod 700 ~/meridian/tunnel
   ```

2. Write `~/meridian/tunnel/config.yml` with your own values for the words in capitals:

   ```yaml
   tunnel: TUNNEL_ID
   credentials-file: /data/data/com.termux/files/home/meridian/tunnel/TUNNEL_ID.json
   no-autoupdate: true
   ingress:
     - hostname: HOSTNAME
       service: http://127.0.0.1:4174
     - service: http_status:404
   ```

3. Protect both files and restart:

   ```sh
   chmod 600 ~/meridian/tunnel/*
   cd ~/meridian/current/scripts/termux
   sh node.sh meridian.js restart
   ```

The supervisor runs `cloudflared tunnel --config ~/meridian/tunnel/config.yml run`, without the separate OpenSSL. Do not also start this tunnel by hand or as a service, or two connectors will run. Tunnels of other programs are not touched.

`status` says whether the connector process runs, not whether Cloudflare accepts it. For that, read `~/meridian/logs/meridian.log` and open the public address. Leave `/api/news/stream` out of any caching or buffering rule, or pages will not notice new headlines.

To turn it off, rename `config.yml` and run `restart`. The credentials file is a secret: never copy it into the repository or a release.
