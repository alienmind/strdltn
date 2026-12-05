# strdltn standalone (experimental)

    pnpm install
    pnpm standalone [folder]

Packaged for users as `strdltn-standalone-<target>.zip` on each GitHub release; see "Packaged app" below.

strdltn without desktop VS Code: our extension runs in the Code-OSS web workbench, and the songs sound in an engine
page of their own, in two windows of a pinned Electron. The first run downloads Electron 45.6.1 (a 159 MB zip, sha256
pinned in `app/fetch.mjs`) and the VSCodium web server (about 96 MB, checked against its published `.sha256`) into
`.strdltn/tmp/standalone/`, and builds the extension and the engine page when their builds are missing (`--build`
builds them again). `folder` defaults to `strdltn-template/`. Closing the workbench window ends everything; Ctrl+C in
the terminal too. This is a spike on the `exp/standalone` branch. It was run from this worktree, where the VSCodium server was already
downloaded; the Electron download and extraction ran from scratch. A fresh clone was not tried.

| Part | README | What |
|---|---|---|
| `app/` | this file | `launch.mjs` (the command above), `main.mjs` (Electron's main process: the two windows), `packaged.mjs` (the packaged app starts the servers itself), `engineUrl.mjs`, `fetch.mjs` (Electron), `measure.mjs` with `cdp.mjs` and `processes.mjs` (the whole-app measurement) |
| `shell/` | [shell/README.md](shell/README.md) | The VSCodium web server with our extension, behind a proxy on `localhost:8800`; `launch.mjs` there opens it in the installed Chrome instead (fallback) |
| `engine/` | [engine/README.md](engine/README.md) | The engine page on `127.0.0.1:8801` (sound, stage, WebMIDI) and its HTTP control; the gauge |

## Packaged app

    pnpm package                  the .vsix, strdltn-<version>.vsix
    pnpm standalone:package       strdltn-standalone-<target>.zip for this machine
    pnpm standalone:package --target=linux-x64 --vsix=strdltn.vsix --out=<dir>

`scripts/standalone-package.mjs` puts together, for one target (`win32-x64`, `linux-x64`, `darwin-arm64`,
`darwin-x64`): Electron 45.6.1 (sha256 pinned per target in `app/fetch.mjs`), the VSCodium web server of that target
(checked against its `.sha256`, trimmed as in `shell/fetch.mjs`; it brings its own `node`), the `extension/` folder
of the `.vsix`, the files git tracks in `strdltn-template/`, and the licenses. It needs only Node: no
`pnpm install`, no new dependency. The downloads are shared with the dev setup in `.strdltn/tmp/standalone/downloads/`
and the staging folder is `.strdltn/tmp/standalone-pkg/<target>/`. The app is a separate release asset; nothing of it
goes into the `.vsix`, and `ci.yml` builds it on tags and on a manual run ("Release" in `doc/ARCHITECTURE.md`).

What a user downloads, unzipped (Windows and Linux; on macOS the same `resources` are `strdltn.app/Contents/Resources`):

| Path | What |
|---|---|
| `strdltn.exe`, `strdltn` (`strdltn.app`) | Electron, renamed. No icon of our own yet |
| `resources/app/` | `app/main.mjs`, `packaged.mjs`, `engineUrl.mjs` and the `shell/` modules they import, with a `package.json` named `strdltn-standalone` (Electron's default app is removed) |
| `resources/server/` | The VSCodium web server, 9 built-in extensions |
| `resources/extension/` | The extension, as the `.vsix` holds it |
| `resources/songs/` | The template songs |
| `LICENSES/` | strdltn (MIT) and its third-party notices, Electron (MIT) and Chromium, VSCodium (MIT, also for Code - OSS), Node.js |
| `README.txt` | How to start it |

Without `--strdltn-engine` on the command line, `main.mjs` runs as the packaged app: one instance only (the ports
8799, 8800 and 8801 are fixed), `packaged.mjs` copies the extension to the user's extensions folder (an older version
there is removed), takes the music folder, starts the server and the proxy in Electron's main process with a fresh
engine address, and the two windows open as in the dev setup. Quitting stops the server's process tree. Where it
writes:

| What | Where |
|---|---|
| Electron profile, the server's data, the extension, `logs/server.log` | `%APPDATA%strdltn-standalone`, `~/.config/strdltn-standalone`, `~/Library/Application Support/strdltn-standalone` |
| The music folder | The first argument, else `Documents/strdltn`, which the first start fills with the template songs; an existing folder of that name is opened as it is |

Each target is meant to be zipped on its own OS: the tar of Windows writes no Unix file modes or links, and only
macOS can rename the app in `Info.plist` and sign it again ad hoc (`codesign --sign -`), which adding
`resources/app` makes necessary. The app has no Developer ID signature: Windows SmartScreen and macOS Gatekeeper warn,
`README.md` says how to open it anyway. On Linux Electron may stop when its `chrome-sandbox` is not set up (it needs
root to be set up); `--no-sandbox` starts it then.

Checked on 2026-12-05 on Windows 11, not by ear: `win32-x64` packaged with a `.vsix` of the working tree (231 MB),
unzipped into `.strdltn/tmp/standalone-pkg/run/` and started with a scratch profile (`--strdltn-user-data`), a
scratch copy of the template as the folder and `--remote-debugging-port=9340`. The workbench opened with the
strdltn side bar (screenshot), `demo-vanilla.strudel` opened through Quick Open, Play in Music Controls: the engine's
`/state` said `started: true`, the cycle went up at 0.55 a second (133 bpm), AudioContext `running`, and the status
bar said `strdltn: playing`. Closing the windows left no process of the app. Not checked: the copy to
`Documents/strdltn` (the run gave a folder, to leave the maintainer's Documents alone), the sound by ear. The
`linux-x64` (205 MB) and `darwin-arm64` (196 MB) zips were built on Windows to look at their contents; neither was
started, and those zips are not for users. The VSCodium server prints `File not found` for grammars of trimmed
built-in extensions (merge-conflict, typescript-basics) in `server.log`; harmless as far as seen.

## What the maintainer sees

Two windows. `strdltn` is the workbench with the strdltn side bar, the Welcome tab and the folder. `strdltn stage` is
the engine page: black until a song plays, then its Hydra and painters. Play, Stop and Ctrl+Enter in a song's Strudel
editor make the stage window play; the editor highlights, the bar counter moves, the Faders meters stay at -Inf.

## How it works

Since stage 1 of the engine page (`doc/NEW_FEATURES.md` section 11) the engine page and its server are the extension's
own (`src/engine/`, `src/extension/engineServer.ts`, `src/extension/enginePage.ts`); this app only opens the windows.

- `app/launch.mjs` (plain Node) makes an address with a fresh token, `STRDLTN_ENGINE_URL=http://127.0.0.1:8801/<token>/`,
  starts the VSCodium server with it in its environment, the proxy, and then `electron.exe standalone/app` with the two
  addresses. Under `start /affinity <mask>` everything inherits the affinity. `app/measure.mjs` gives its own address
  in the same variable, to drive the page too.
- The extension takes the port and the token from that variable (`externalEngine` in `src/shared/remoteEngine.ts`),
  serves the engine page there and plays the songs in it, as with `strdltn.experimental.engineHost` set to `browser`, but opens no
  tab: the app's stage window is the page.
- `app/main.mjs` opens the engine page and the workbench as two top-level `BrowserWindow`s, both with
  `backgroundThrottling: false`, sets `autoplay-policy=no-user-gesture-required` (no click anywhere, also for the
  webviews of the workbench), grants `midi` and `midiSysex` to the engine page's origin only (every other permission
  stays Electron's default), sends `window.open` links to the default browser, and prints each window's renderer
  process id for the measurement. The stage window loads its address again every second until the extension serves it.
- The songs' webviews are silent: they evaluate as always (highlight, widgets, sliders, the clock and the clip data of
  the views) but their notes go nowhere, and each good evaluation goes to the page. Details in "Engine page" in
  `doc/ARCHITECTURE.md`.
- Samples: the workspace's `samples/` folder and the pack cache (`.strdltn/cache/`), served by the extension's server
  below the token. The template's pack plays from the cache once the extension has downloaded it; the spike's git
  comparison against the template's checkout is gone.

Checked after the move on 2026-12-04, not by ear and not through the workbench: `launch.mjs` with a given address
started, the stage window loaded the page once the extension served it, the page booted, and `POST /<token>/play`
and `/stop` played and stopped a song (`started`, cycle 1.55 after 3 s, AudioContext `running`). The tables below were
measured with the spike's own server.

## What works and what does not

Checked by driving the workbench through the DevTools protocol on 2026-12-04 (screenshots, the engine's `/state`), not
by ear:

| Works | How it was checked |
|---|---|
| Play from Music Controls and from the command palette, no click | `/state` `started: true` within 2 s |
| Stop from Music Controls | `started: false`, cycle 0 |
| Live update: Ctrl+Enter after an edit while playing | `setCps(133/60/4)` -> `150/60/4`: the engine's `cps` went from 0.554 to 0.625 without a stop |
| An evaluation error while playing | Error shown in the editor; the engine kept the last good code (evaluations did not count up) |
| Another song: open, Play | The engine took the new tempo (0.55); the stop-first rule was added after this check, built, and runs in the measurements, but was not checked by hand |
| Highlight in the editor, bar counter in Music Controls | Screenshots; it is the webview's own silent scheduler, started a few tens of ms apart from the engine's (not measured) |
| Template samples from disk | `/state` `packs` shows the pack served from `http://127.0.0.1:8801/samples/template/` |
| Real-time audio thread | `Realtime AudioWorklet thread`, TimeCritical, in the engine renderer (gauge `--host=electron --threads`) |
| WebMIDI in the engine page (the spike's page; the extension's page does not turn it on, MIDI stays with the webview) | Ports listed: loopMIDI Port, Vienna Instruments MIDI, UMC404HD 192k MIDI In; outputs loopMIDI Port, UMC404HD 192k MIDI Out |
| The webviews are silent | Their renderer's `Semi-Realtime AudioWorklet thread` used 1.7 percent of a core while a song played, against 15 for the engine's |

Does not work in standalone mode, or not checked:

- Faders meters, the Rack's spectrum and scope, pump levels: they come from the webview's audio graph, which plays
  nothing. They stay at -Inf or flat.
- Record, Render and Render to `.mid` capture the webview: Record and Render give silent files (expected from the code,
  not tested); Render to `.mid` reads patterns and should still work (not tested). `strdltn: Measure audio` measures
  the silent webview; use `POST /measure` on the engine server.
- Since stage 2 a seek, scene and clip launches, live slider moves, the limiter, previews and MIDI reach the engine
  page through the extension ("Engine page" in `doc/ARCHITECTURE.md`); MIDI goes through the extension host's bridge,
  not the page's WebMIDI. Not checked in the standalone app.
- Firmware devices (VIBE FM, OBERVAVE, FM-1) are not in the engine page: `demo.strudel` does not play as written; the
  measurements use `.strdltn/demo-vanilla.strudel`, a copy without the OBERVAVE line.
- Hydra and the painters draw twice: in the song webview (behind the code) and on the stage. The webview's renderer
  main thread took about 29 percent of a core with two songs open and playing silently (one rough reading), and the
  webview renderers 51 percent in the measured run below.
- Songs that played before another took over keep their silent webview scheduler running (as in desktop VS Code, where
  both would sound). Only CPU.
- Local samples in the folder's `samples/` that a song uses by name without `samples('github:...')`: the webview loads
  them, the engine page does not. Not tested.

## Numbers

Measured on 2026-12-04, Core Ultra 7 258V (cores 0-3 performance, 4-7 efficiency), Windows 11, 64 bars of
`.strdltn/demo-vanilla.strudel` (133 bpm) played straight after launch, each run a new Electron profile. Underruns
are `AudioContext.playbackStats` events, dropped slots and skips as the probe reports them. The maintainer's own
Chrome was open during all runs (about 20 processes, idle as far as we know). Electron 45.6.1 is Chromium 156; last
night's Chrome numbers are Chrome 158.

### Engine page alone

`node standalone/engine/gauge.mjs .strdltn/demo-vanilla.strudel --host=electron --bars=64`, visuals on at 30 fps
unless said.

| Host | Mask | Visuals | Underruns per run | Dropped | Skipped |
|---|---|---|---|---|---|
| Electron | `C0` (2 E-cores) | on | 0, 0, 0 | 0, 0, 0 | 0, 0, 1 |
| Electron | `F0` (4 E-cores) | on | 0, 0 | 0, 0 | 1, 0 |
| Electron | `FF` (8 cores) | on | 0 | 0 | 0 |
| Electron | `C0` | off | 0, 0 | 0, 0 | 0, 0 |
| Chrome 158 (control, same night) | `C0` | on | 78 (bars 33-35: 33, 30, 12; bar 2: 3) | 2 | 9 |
| Chrome 158 (last night) | `C0` | on/off | 130 to 290, in bars 33-39 | | |

In every run with visuals the stage lowered its frame rate once (`lowered: 1`), so the page saw at least one underrun
before the probe's first bar (the probe drops a warm-up bar); with visuals off it did not. When exactly was not
measured. Boot (page loaded and default sounds in) took 0.8 to 1.1 s.

Windows open during these runs: only the run's engine window (one Electron window, 1280x800). The Chrome control had
one Chrome app window of its own. No window or process of an earlier run was alive (checked with a process listing
between batches; each run ends its process tree).

### Whole app

`node standalone/app/measure.mjs .strdltn/demo-vanilla.strudel --bars=64`: `pnpm standalone` with `--debug` and a new
profile, the song opened with Quick Open, Play pressed through the command palette ("strdltn: Play / Update") about 22
to 24 s after launch, then 64 bars. Windows open: the workbench (strdltn side bar, the Welcome tab, the song in its
Strudel editor, the panel as the extension opens it on Play) and the stage window with visuals at 30 fps.

| Mask | Sampler | Underruns per run | Dropped slots | Skipped | Note |
|---|---|---|---|---|---|
| `C0` | off | 0, 1 | 64, 17 | 19, 9 | Drops spread over bars 23-64 |
| `C0` | on | 9, 12 | 63, 7 | 17, 4 | Sampler (PowerShell) ran on the same two cores mid-song; disturbed, kept only for the record |
| `FF` | on | 0, 1 | 0, 0 | 0, 0 | |

On two E-cores the whole app keeps the sound almost whole (0 and 1 underruns) but the engine page's scheduler drops
slots: the engine's main thread shares the two cores with the workbench, the silent webview's scheduler and its Hydra,
the GPU process and the servers. For comparison, VS Code with the priority helper gave 0 to 10 underruns on `C0`
(dropped slots of that run not at hand).

CPU and private memory at `FF`, around bar 32, one 13.7 s window, run `w-FF-2`. CPU is percent of one core;
each counter carries the time it was read. The first `FF` run's sample read all counters against one window and is
not used (its fix is in `app/processes.mjs`).

| Process group | Processes | CPU % | Private MB |
|---|---|---|---|
| Engine renderer (of it: the `Realtime AudioWorklet thread` 33.4, main thread 17.6) | 1 | 53.2 | 390 |
| GPU | 1 | 35.3 | 388 |
| Webview renderers (the song's silent editor with its Hydra, the side bar and panel views) | 3 | 50.8 | 345 |
| Workbench renderer | 1 | 2.7 | 214 |
| Electron main | 1 | 1.3 | 46 |
| Electron other utility processes | 2 | 0.6 | 54 |
| Audio service | 1 | 1.4 | 10 |
| Code-OSS server | 1 | 0.0 | 79 |
| Extension host | 1 | 3.6 | 112 |
| File watcher | 1 | 0.0 | 59 |
| Launcher (engine server, proxy) | 1 | 1.9 | 73 |
| Total | 14 | 150.8 | 1770 |

Against VS Code with the helper for the same song with all views (about 165 to 189 percent CPU, 2040 to 2090 MB),
this is lower in both, but the views differ: here the Faders and Rack show nothing, and a third of the CPU is the silent
webview drawing Hydra a second time.

## Guesses and open questions

- That Electron has none of Chrome's background work after a launch (component updater, `unzip`, `quarantine`,
  `request_header_integrity`, `on_device_model`) is the likely reason the bars 33-39 burst is gone; we did not sample
  Electron's processes per second around bar 33 to show that nothing runs there, only that nothing underran. The
  Chrome control run on the same night, same mask, did show the burst (78 underruns in bars 33-35).
- Chromium 156 (Electron) against 158 (Chrome) is a second difference we did not separate.
- The webview's silent scheduler and the engine page's scheduler start a few tens of ms apart; whether the highlight
  visibly trails the sound was not judged by eye.

## Next

The stages of `doc/NEW_FEATURES.md` section 11, built in the extension, bring the rest here too. Listen to it
(`doc/PENDING-TESTING.md`, "Standalone app").

## Spike E6: VS Code's integrated browser

Question: is a page in VS Code's integrated browser (the built-in browser editor, not the Simple Browser webview) a
top-level frame, so that its AudioWorklet thread gets real-time priority? Answer: yes. Measured on 2026-12-04 with VS
Code 1.149.0 (commit `fd90a6d`, Electron 43.8.13, Chrome 150) from `.vscode-test/`, a new profile per run, our engine
page from `engine/server.mjs`: the thread is `Realtime AudioWorklet thread`, priority TimeCritical (15), in every run
and also after moving the browser editor to an auxiliary window. The page is its own DevTools target of type `page`
(an Electron `WebContentsView`, read in `out/mainImpl.js`), `window.top === window`, no ancestor origins.

### How an extension opens it

- `vscode.commands.executeCommand('workbench.action.browser.open', url)` works (tried from a throwaway extension). The
  argument is a URL string or `{ url, openToSide, reuseUrlFilter }`. `openToSide` opens it in a side group and locks
  that group. `reuseUrlFilter` should focus an open page with a matching URL; in two tries it opened a second page
  instead (reason not found).
- It is an editor, never a panel view. `workbench.action.moveEditorToNewWindow` moves it to an auxiliary window and
  `workbench.action.restoreEditorsToMainWindow` back; the page is not reloaded and the song plays on.
- The extension sees it in `vscode.window.tabGroups` as a tab labelled with the page title and `input` undefined (an
  unknown input type), and `tabGroups.close(tab)` closes it (the page and its process end). There is no event or API
  that names it as a browser; the label is the only handle.
- `vscode.env.openExternal('http://127.0.0.1:...')` opened the default browser, not the integrated one, with
  `workbench.browser.openLocalhostLinks` at its default (false in 1.149.0; the docs say true) and also after setting
  it to true through the API (tried once each; why not was not found). `simpleBrowser.show` is offered only in VS
  Code for the Web; the integrated browser registers as the external opener `workbench.integratedBrowser`
  (`simpleBrowser.open` is an alternate id), for `workbench.externalUriOpeners`.
- The feature came in as a preview in 1.109 (from release-note summaries, not checked in a 1.109 build).

### Sound, MIDI, hidden

- Autoplay: the AudioContext was `running` right after the page loaded, with no click and
  `navigator.userActivation.hasBeenActive` false. `/play` sounded straight away.
- WebMIDI: denied at once, no prompt: `requestMIDIAccess()` rejects with "Permission to use Web MIDI API was not
  granted." in 2 ms, and `permissions.query({ name: 'midi' })` is `denied`. The browser's permission table
  (`out/mainImpl.js`) knows location, camera, microphone, sensors, clipboard, notifications and usb/serial/hid; a
  permission outside it is refused without asking. No setting or extension API adds MIDI (read only). The page asks for
  MIDI at boot and has no query option to skip that; in the integrated browser the refusal costs nothing.
- Hidden: with the browser tab behind another editor tab, with the editor area hidden, and with the whole window
  minimized, `document.visibilityState` is `hidden`, `requestAnimationFrame` stops, and the audio and the scheduler go
  on: 16 bars each, 0 underruns, 0 dropped slots (all cores). 64 bars on `C0` with the tab behind another: 0 and 0.
- Overlays pause the page. When a notification toast, a menu, a hover, the quick input or a workbench (non-native)
  dialog overlaps the browser's area, the workbench hides the page (`setVisible(false)`) and shows a screenshot of it,
  renewed each second, with "Paused due to Notification" for a toast (`webContentsViewHost`, read in the workbench
  source). Measured with a song playing: a plain `showInformationMessage` toast made the page `hidden` with 0 frames
  a second; the audio stayed `running`, the cycle went on, 0 underruns and 0 dropped slots over the 64 bars; the page
  came back by itself when the toast timed out (between 5.5 and 9.5 s). A toast with buttons (the Git "repository
  found in the parent folders" one) stays until dismissed, so the picture stays frozen (seen by the maintainer, not
  measured). The quick open list here did not reach down to the page and did not pause it; a modal message from the
  extension is a native dialog on Windows and did not pause it. So the sound is safe; only the picture stops.
  `workbench.browser.dimOnOverlay` (default true) only turns off the dimming for overlays other than notifications;
  nothing we found keeps the page visible under an overlay.
- Not available in VS Code for the Web: the workbench turns it on only when not on the web (`integratedBrowserAvailable
  ?? !isWeb`), and the VSCodium 1.143 web server we have has none of its commands (verified by search). So not in
  Codespaces in a browser (expected); in Codespaces opened from desktop VS Code the browser runs on the desktop side
  (expected, not tried).

### Numbers

64 bars of `.strdltn/demo-vanilla.strudel`, measured with `POST /measure?bars=64`, VS Code started under
`start /affinity <mask>` with the engine server (the engine renderer's affinity read back each run). The browser
editor filled the editor area of a default-size window (the page about 780x760). Git and toasts were off in these
runs (`git.enabled` false, a workspace outside any repository). Clock times 05:53 to 06:12.

| Run | Mask | Visuals | Underruns | Dropped | Skipped | Note |
|---|---|---|---|---|---|---|
| c0-1 | `C0` | on | 0 | 0 | 0 | |
| c0-2 | `C0` | on | 0 | 0 | 0 | |
| c0-3 | `C0` | on | 1 (bar 53) | 0 | 0 | Stage lowered its frame rate once |
| c0-novis | `C0` | off | 0 | 0 | 0 | |
| f0-1 | `F0` | on | 0 | 0 | 0 | |
| c0-hidden | `C0` | on | 0 | 0 | 0 | Browser tab behind another editor tab |
| ff-sample | all | on | 0 | 0 | 0 | CPU and memory below |
| Electron reference | `C0` | on | 0 | 0 | 0 | `gauge.mjs --host=electron`, same session, 06:09 |

An earlier set of the same runs (05:33 to 05:50) had the Git toast over the page, so the page was hidden for at least
part of them; they are void. They gave 0 underruns everywhere but one `F0` run (2).

CPU (percent of one core) and private memory in the `ff-sample` run, one 15 s window starting about 40 s into the song, every process of
that VS Code profile:

| Process | CPU % | Private MB |
|---|---|---|
| Engine page renderer (of it: `Realtime AudioWorklet thread` 31.1, main thread 13.5) | 53.6 | 420 |
| GPU | 6.9 | 252 |
| Workbench renderer | 0.6 | 238 |
| Main | 1.1 | 91 |
| Node utility processes (extension host and the others) | 0.0 | 265 |
| Audio service and other utility | 0.7 | 24 |
| Total VS Code | 62.9 | 1290 |

The engine server (Node) used about 76 MB besides. This VS Code had no strdltn extension, no song webview and an
empty workspace, so it is not comparable with the whole-app tables above.

### Not tested, guesses

- Not tried on macOS or Linux; that the thread is real-time there too is expected (same Chromium rule), not measured.
- Not by ear: the numbers are the probe's.
- Whether the integrated browser exists for an extension user who never turned on anything: it was on by default in
  this build with a new profile; an experiment may change that elsewhere.
- Under real load (the strdltn webviews playing silently beside it) not measured.
- The `openExternal` tries of this spike opened two tabs of the engine page (ports 8801 and 8802) in the maintainer's default
  browser; one of them showed Chrome's MIDI prompt, which the maintainer allowed by hand. That grant sits in the
  maintainer's Chrome profile for that origin. No measured run used those tabs.
