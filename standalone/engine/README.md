# strdltn engine page

The Strudel engine of strdltn as a top-level browser page. It exists because Chrome gives the AudioWorklet thread of a
page real-time priority only when the page is the outermost frame ("Realtime AudioWorklet thread", measured on Windows
11 with Chrome 158). In a VS Code webview (an iframe) the thread is "Semi-Realtime" and the sound breaks up under load.

The page and its server are part of the extension now: `src/engine/` (the page, built to `dist/engine.js` by
`pnpm build`) and `src/extension/engineServer.ts` (the server, which the extension host runs with
`strdltn.experimental.engineHost` set to `browser`; "Engine page" in `doc/ARCHITECTURE.md`). This folder keeps the gauge, which
runs the same server from Node.

## Parts

| File | What it is |
|---|---|
| `gauge.mjs` | Plays a song in the engine page and prints one JSON result |
| `browser.mjs` | Starts and ends Chrome (or Edge) for the gauge, reads thread names, takes a screenshot through DevTools |
| `../../src/extension/engineServer.ts` | The server, run by Node as TypeScript (type stripping): the page, workspace files, the control channel |
| `../../src/engine/` | The page: upstream `repl` from `@strudel/core` with superdough, set up by the same modules as the song webview |

## Run

    pnpm build
    node standalone/engine/gauge.mjs .strdltn/demo-vanilla.strudel --seconds=30

The gauge starts the server on `127.0.0.1:8801` with a random token and opens `http://127.0.0.1:8801/<token>/`.
Started by the gauge, Chrome has `--autoplay-policy=no-user-gesture-required` and the sound starts with no click. In an
ordinary browser the first play shows "Click to enable sound" and plays after the click. `?visuals=0` keeps Hydra and the
painters from drawing. The stage draws at most 30 frames a second (`?fps=60` or `?fps=15` for another cap), and while a
song plays it looks at the output's underruns (`AudioContext.playbackStats`) once a second: on underruns it draws at
15, after 20 seconds without any it goes back up (`src/engine/stageGovernor.ts`, `src/shared/stageBudget.ts`;
`?adapt=0` turns this off). See "Underruns on two efficiency cores" for why.

## HTTP API

Every path starts with the session's token; a request without it gets 404, a request with another `Host` or `Origin`
than the server's loopback name 403.

| Request | Answer |
|---|---|
| `POST /<token>/play`, body: the song text | `{ ok: true }`, `{ ok: false, error }` for an evaluation error, `{ ok: false, needsClick: true }` when the sound waits for a click |
| `POST /<token>/stop` | `{ ok: true }` |
| `GET /<token>/state` | `booted`, `started`, `cycle`, `cps`, `error`, `evaluations`, `needsClick`, `visuals`, `stage`, `audio`, `failedFiles`, `warnings`, and `server.connected` |
| `POST /<token>/measure?bars=N` | The audio probe's result after N bars (the same JSON as `strdltn: Measure audio`) |
| `GET /<token>/files/<n>/<path>` | A sound or sample map of workspace folder `n` (the gauge has none) |

Every control request answers 503 when no engine page answered. Without workspace folders a song's packs come from
GitHub; the template's own pack from disk, which the spike's server did with git, is gone with it (the extension plays
it from its pack cache).

## Gauge

    node standalone/engine/gauge.mjs <song.strudel> [--bars=64] [--seconds=8] [--visuals=0|1] [--threads]
        [--screenshot=<file.png>] [--debug-port=9333] [--port=8801] [--browser=<chrome.exe>] [--build]
        [--wait=<s>] [--query=fps=60,adapt=0] [--flag=<chrome flag>]... [--profile=<dir>] [--host=chrome|electron]

It builds the extension when `dist/engine.js` is missing (or with `--build`), starts the server, starts Chrome as an app
window with its own temp profile and the flags `--autoplay-policy=no-user-gesture-required
--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows`, plays
the song, then measures `--bars` bars or plays `--seconds` seconds, and prints JSON: `play`, `measurement` (with
`--bars`), `state`, `audioThreads` and `rendererPids` (with `--threads`), `screenshot`. Then it ends every process of
that profile and removes it, also on Ctrl+C. Chrome is never muted: `--mute-audio` changes the audio sink and so the
measurement.

The profile's preferences allow WebMIDI with SysEx for the engine's origin (the page no longer asks for it; kept for a
song that does).

`--host=electron` opens the page in the standalone app's Electron instead (`standalone/app/`, downloaded on first use),
with only the engine window, the same window size, the same permission and autoplay settings as `pnpm standalone`, and
the same probe; `--flag` and `--browser` do not apply there. Electron's own output (the line with
the renderer's process id) comes before the JSON on stdout.

`--wait` waits that long between the boot and the play (to play after Chrome's own work after a launch, see below).
`--query` adds parameters to the page's address, with commas for `&` (`cmd /c` splits a line at `&`). `--flag` adds
a Chrome flag, once per flag. `--profile` uses that folder as the profile and keeps it, for a second launch on the
same profile.

To pin cores, start it with `start /affinity <mask>` from `cmd`; Chrome inherits the affinity:

    start /affinity 0xF /wait node standalone/engine/gauge.mjs .strdltn/demo-vanilla.strudel --bars=64

On the Core Ultra 7 258V of the spike, cores 0-3 are performance cores and 4-7 efficiency cores (efficiency class
from `GetSystemCpuSetInformation`): `0xF` is four P-cores, `0xF0` four E-cores, `0xC0` two E-cores.

## Underruns on two efficiency cores

Measured on 2026-12-04 with the gauge, 64 bars of `.strdltn/demo-vanilla.strudel`, Chrome 158, Core Ultra 7 258V.

- The audio thread ("Realtime AudioWorklet thread", TimeCritical) needs about 63 percent of an efficiency core for
  this song, with or without visuals, and about 31 percent of a performance core. On two E-cores (`0xC0`) it has
  little room: whatever else runs on the E-core cluster slows it, and the priority does not help. A busy loop on core 5,
  outside Chrome's affinity but in the same cluster, raised the thread's time for the same work from 62 to 77 percent
  of a core and gave 332 and 394 underruns with visuals off, against 0 and 1 without it. The slowdown is shared
  hardware (cache, memory or the cluster's clock; which one was not measured), not preemption. Putting the renderer in
  the High priority class made it worse (517, 307), and single-threaded V8 GC changed nothing (228, 173).
- Chrome does its own work about 60 to 75 seconds after a launch (the browser process at 25 to 65 percent of a core for
  a few seconds, `unzip`, `quarantine` and `request_header_integrity` utility processes, new renderers), on a new
  profile and again on the second launch of a kept one, and an `on_device_model` process appears at about 180 s. Bars
  33 to 39 of a gauge run fall on the first one: 140 to 230 underruns there, with visuals on or off (218 with visuals
  off). `--disable-component-update`, `--disable-background-networking`, `--disable-default-apps` and a set of the
  usual automation flags did not remove it. With `--wait=90` the play starts after it.
- After that work, with nothing else running, the visuals decide: at 60 frames a second 23, 5, 25 and 10 underruns
  (60 fps without and with the underrun governor), with visuals off 0 and 1, at 30 frames a second 0, 0, 52 and 0.
  At 30 the stage costs about half (main thread 37 -> 25 percent of a core, GPU process 19 -> 10).
- The governor (drop to 15 on underruns) comes too late for a burst of a bar or two: no measurable difference. It stays
  because it costs nothing and lowers the load once the machine is short.

## In Electron

The same page in the standalone app's Electron 45.6.1 (Chromium 156), 64 bars straight after launch, measured on
2026-12-04: 0 underruns in every run, on `0xC0` (3 runs with visuals, 2 without), `0xF0` (2) and all cores (1); a
Chrome 158 control run on `0xC0` the same night gave 78, in bars 33-35. The audio thread is the same "Realtime
AudioWorklet thread", TimeCritical. Details and the whole app in `standalone/README.md`.

## Checks

    pnpm typecheck
    pnpm lint
    node --test src/extension/engineServer.test.ts src/shared/enginePage.test.ts src/shared/engineControl.test.ts src/shared/stageBudget.test.ts

## Differences from the song webview

- The inline widgets (`._scope()`, `._pianoroll()` and the others) do nothing and return the pattern. In the webview
  each `._scope()` also adds an analyser to the audio graph, so the audio work is a little smaller here.
- `slider(value, min, max)` is the value, read when the pattern is queried, as upstream's `sliderWithID`.
- There is no code highlight, no Mixer meters (`levelStream`, `chainMeters`), no limiter, no firmware devices (`firmware()`
  warns once and their parts are silent), and no MIDI: `.midi()` returns the pattern, `midin()` knobs keep their start
  value, `midikeys()` plays nothing (`src/engine/pageScope.ts`). In the extension the song's silent webview sends the MIDI.
