# Hosting on a desktop PC

Meridian can run on a spare Windows 11 PC. A ZIP holds the finished site and its server. You extract it and double-click one file. Nothing is installed, and no Windows setting changes.

The server answers only at `http://127.0.0.1:4174` on that PC. That is meant for trying it out: nothing outside the PC can reach it until you [switch over](#switch-over) yourself.

## What is in the ZIP

```
meridian-desktop-COMMIT/
  Start Meridian.cmd       double-click this
  node.exe                 only if it was packed
  node-LICENSE.txt         only if node.exe was packed
  NOTICES.txt, licenses/    licences and credits of third-party material
  package.json, package-lock.json
  dist/                    the built site
  server/                  the production server
  src/data/, src/lib/      data and logic the server uses
  scripts/desktop/         host.js, start.js
  node_modules/            fast-xml-parser and its dependencies, JavaScript only
```

The news archive stays outside, in the `meridian` folder of your user folder, so updates do not touch it:

| Path | Content |
| --- | --- |
| `%USERPROFILE%\meridian\data\news.sqlite` | [News archive](archive.md) |
| `%USERPROFILE%\meridian\run\lock.sqlite` | Lock that prevents two servers at once |

## Build the ZIP

On the development computer (macOS or Linux, with Git, Node, npm, `zip` and `shasum`), commit first. The output folder must exist and be outside the repository.

```sh
scripts/desktop/package.sh OUTPUT_FOLDER              # the PC needs Node installed
scripts/desktop/package.sh OUTPUT_FOLDER NODE_FOLDER  # packs node.exe as well
```

`NODE_FOLDER` is the extracted official "Windows Binary (.zip)" for x64 of Node 24 LTS, 24.13 or newer. The script takes `node.exe` and `LICENSE` from it and downloads neither. Check the origin of `node.exe` yourself, with the checksums on nodejs.org or on Windows with `Get-AuthenticodeSignature node.exe`.

The script builds the committed `HEAD` and writes `Meridian-Windows-x64.zip`, or `meridian-desktop-COMMIT.zip` without `node.exe`, and a `.sha256` file. Uncommitted and ignored files, such as a local archive, are left out. Never add tunnel keys or other credentials to the ZIP.

### Test a published release

The workflow `windows-release.yml` tests `Meridian-Windows-x64.zip` from a GitHub release of this repository on a fresh Windows machine. It runs only when started by hand, and the file must already be on the default branch:

```sh
gh workflow run windows-release.yml -f tag=v0.2.0 -f sha256=HASH_FROM_THE_SHA256_FILE
```

It compares the hash before it runs anything, then starts the launcher and checks the health, the pages, the collector and the lock. It needs at least one of the news feeds to answer. It cannot change the repository.

## Start it on the PC

1. Copy the ZIP to the PC. To check it, compare the output of this PowerShell command with the `.sha256` file:

   ```powershell
   Get-FileHash .\Meridian-Windows-x64.zip
   ```

2. If the ZIP was downloaded, right-click it, open **Properties**, tick **Unblock** if it is shown, and press **OK**. Only do this if the checksum matched.
3. Right-click the ZIP and choose **Extract All**. Use a folder that stays, such as `C:\Users\YOU\meridian\releases`. Starting from inside the ZIP does not work.
4. If `node.exe` was not packed, install Node 24 LTS from [nodejs.org](https://nodejs.org), or put its `node.exe` next to `Start Meridian.cmd`.
5. Double-click **Start Meridian.cmd**.

A window opens and stays open. It shows `Healthy`, then how many feeds answer and whether the archive works, and a new line whenever that changes. Open <http://127.0.0.1:4174> on the PC to see the site.

To stop, press Ctrl+C in the window and confirm, or close the window.

| Message | What to do |
| --- | --- |
| Files are missing | Extract the whole ZIP, then start from the extracted folder |
| Node.js was not found, or Node 24.13 or newer is needed | See step 4 |
| Meridian is already running | Use the window that is already open |
| Port 4174 is used by another program | Close that program |
| It starts again in 15 seconds | The server failed and is restarted. The reason is above that line |
| Feeds answering: 0 | Check the internet connection. The site keeps running |

For more detail, open <http://127.0.0.1:4174/api/news/status>.

**Linux:** extract the ZIP and run `node scripts/desktop/start.js` in the extracted folder, not as root. The folder for data is `~/meridian`. This command does not restart by itself after a fault.

**Update:** extract the new ZIP beside the old one, stop the old one and start the new one. To go back, do the reverse.

## Start automatically

This is optional, and you do it by hand:

1. Right-click `Start Meridian.cmd`, choose **Show more options**, **Send to**, **Desktop (create shortcut)**.
2. Press Windows+R, enter `shell:startup`, and move the shortcut into the folder that opens.

Meridian now starts when you sign in. Delete the shortcut to undo it, and replace it after an update, because it points to one release. After a restart, including one by Windows Update, nothing runs until somebody signs in.

## Leave it running

- **Sleep:** in **Settings > System > Power**, set the PC never to sleep while plugged in. The screen may turn off. A sleeping PC serves nothing and collects nothing.
- **Restarts:** set active hours in **Settings > Windows Update > Advanced options**, and look at the site after updates.
- **Power cuts:** many PCs have a firmware setting that turns them on again when power returns. Someone must still sign in.
- **Heat:** stand it on a hard surface with free vents, out of cupboards and sun, and clean out dust first. Meridian itself needs little computing power. If fans stay loud or the case gets hot while idle, find the cause before leaving it alone.
- **Electricity:** an old desktop can use far more than a phone or small computer, even when idle. A plug-in power meter shows how much.
- **Network:** a cable is steadier than Wi-Fi.

## Copy an existing archive

Without this step the timeline starts empty and fills over seven days. An archive in use may be copied incompletely, so stop both sides first.

1. Stop Meridian on the old host. On the phone, see [Daily use](hosting.md#daily-use).
2. Stop Meridian on the PC.
3. If the PC already has `news.sqlite` in `%USERPROFILE%\meridian\data`, rename it as a backup.
4. Copy the old host's `news.sqlite` into that folder. On the phone it is in `~/meridian/data`.
5. Start Meridian on the PC and look for `Archive: working`.

Copy only this file, not the folders around it: on the phone, `~/meridian/tunnel` holds secret keys.

## Switch over

Try the PC first while the old host stays public. Both then ask the publishers for news, which doubles the requests, so do not leave it like that for long.

1. Let the PC run for a day or so. Check that the window says `Healthy`, that the feeds answer, and that it survives a restart of Windows.
2. Stop the old host, including its tunnel connector. The site is away from here on.
3. [Copy the archive](#copy-an-existing-archive) and start Meridian on the PC.
4. Wait for `Healthy`, and open the site on the PC.
5. Point your own tunnel or HTTPS proxy, running on the PC, to `http://127.0.0.1:4174`. This package neither contains nor starts one. Keep its keys out of the release folder and the repository. `/api/news/stream` must pass without buffering.
6. Open the public address from another network, and check that headlines load.
7. Turn off automatic start on the old host, so that it does not come back beside the new one. Two connectors on one tunnel would send visitors to either host.

To go back, stop the tunnel and Meridian on the PC, then start the old host. News collected on the PC in the meantime is missing there unless you copy the archive back the same way.
