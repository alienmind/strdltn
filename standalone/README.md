# strdltn standalone (spike)

    pnpm install
    pnpm standalone [folder]

strdltn without desktop VS Code: our extension runs in the Code-OSS web workbench, and the songs sound in an engine
page of their own, in two windows of a pinned Electron. The first run downloads Electron 45.6.1 (a 159 MB zip, sha256
pinned in `app/fetch.mjs`) and the VSCodium web server (about 96 MB, checked against its published `.sha256`) into
`.strdltn/tmp/standalone/`, and builds the extension and the engine page when their builds are missing (`--build`
builds them again). `folder` defaults to `strdltn-template/`. Closing the workbench window ends everything; Ctrl+C in
the terminal too. This is a spike on the `exp/standalone` branch. It was run from this worktree, where the VSCodium server was already
downloaded; the Electron download and extraction ran from scratch. A fresh clone was not tried.

| Part | README | What |
|---|---|---|
| `app/` | this file | `launch.mjs` (the command above), `main.mjs` (Electron's main process: the two windows), `fetch.mjs` (Electron), `measure.mjs` with `cdp.mjs` and `processes.mjs` (the whole-app measurement) |
| `shell/` | [shell/README.md](shell/README.md) | The VSCodium web server with our extension, behind a proxy on `localhost:8800`; `launch.mjs` there opens it in the installed Chrome instead (fallback) |
| `engine/` | [engine/README.md](engine/README.md) | The engine page on `127.0.0.1:8801` (sound, stage, WebMIDI) and its HTTP control; the gauge |

## What the maintainer sees

Two windows. `strdltn` is the workbench with the strdltn side bar, the Welcome tab and the folder. `strdltn stage` is
the engine page: black until a song plays, then its Hydra and painters. Play, Stop and Ctrl+Enter in a song's Strudel
editor make the stage window play; the editor highlights, the bar counter moves, the Faders meters stay at -Inf.

## How it works

- `app/launch.mjs` (plain Node) starts the engine server in its own process, the VSCodium server with
  `STRDLTN_ENGINE_URL=http://127.0.0.1:8801/` in its environment, the proxy, and then `electron.exe standalone/app`
  with the two addresses. Under `start /affinity <mask>` everything inherits the affinity.
- `app/main.mjs` opens the engine page and the workbench as two top-level `BrowserWindow`s, both with
  `backgroundThrottling: false`, sets `autoplay-policy=no-user-gesture-required` (no click anywhere, also for the
  webviews of the workbench), grants `midi` and `midiSysex` to the engine page's origin only (every other permission
  stays Electron's default), sends `window.open` links to the default browser, and prints each window's renderer
  process id for the measurement.
- The extension (`src/extension/remoteEngine.ts`, decisions in `src/shared/remoteEngine.ts` with a unit test): when
  `STRDLTN_ENGINE_URL` is a loopback http address, the editor settings sent to every song webview carry `silent`. A
  silent webview evaluates as always (highlight, widgets, sliders, the clock and the clip data of the views) but its
  notes go nowhere (`defaultOutput` skips superdough), and each good evaluation sends its code back. When the webview
  then reports that it plays, the host posts that code to `/play`; when the song that plays there reports a stop, or its
  tab closes, the host posts `/stop`. Another song that starts takes the engine page over with a stop first, so the page
  starts at cycle 0 like the new song's webview. An evaluation error sends nothing: the page goes on with the last good
  code, as the webview does. Without the variable nothing changes in desktop VS Code.
- Samples: the engine server serves the folder's `samples/` and answers the template's
  `github:alienmind/strdltn-template/<ref>/samples` pack from there when the folder is a git checkout of the template
  at that ref (as `strdltn-template/` is). Any other pack, and a folder that differs, loads from GitHub.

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
| WebMIDI in the engine page | Ports listed: loopMIDI Port, Vienna Instruments MIDI, UMC404HD 192k MIDI In; outputs loopMIDI Port, UMC404HD 192k MIDI Out |
| The webviews are silent | Their renderer's `Semi-Realtime AudioWorklet thread` used 1.7 percent of a core while a song played, against 15 for the engine's |

Does not work in standalone mode, or not checked:

- Faders meters, the Rack's spectrum and scope, pump levels: they come from the webview's audio graph, which plays
  nothing. They stay at -Inf or flat.
- Record, Render and Render to `.mid` capture the webview: Record and Render give silent files (expected from the code,
  not tested); Render to `.mid` reads patterns and should still work (not tested). `strdltn: Measure audio` measures
  the silent webview; use `POST /measure` on the engine server.
- Anything that moves the webview's scheduler without an evaluation does not reach the engine page: Session clip
  launches, Arrangement seek and jump, slider drags and MIDI-mapped knobs (they change the webview's value live; the
  engine page reads the code at the next evaluation), the master limiter.
- MIDI out from a song: the webview still sends `.midi()` notes through the extension host and the engine page sends
  them again through WebMIDI, so they would play twice (expected from the code, not tested).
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

1. Listen to it (`doc/PENDING-TESTING.md`, "Standalone app").
2. Stop the double drawing: a silent webview could keep its visuals off (the stage shows them), which saves most of the
   workbench side's CPU.
3. Route what the views read (levels, spectrum, clip launches, seek, slider values) over the engine server's event
   stream, so Faders, Rack, Session and Arrangement work against the engine page.
4. Firmware devices in the engine page, so `demo.strudel` plays as written.
