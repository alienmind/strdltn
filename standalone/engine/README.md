# strdltn engine page

The Strudel engine of strdltn as a top-level browser page, with a small Node server that serves it and drives it.
There is no editor in the page. It exists because Chrome gives the AudioWorklet thread of a page real-time priority
only when the page is the outermost frame ("Realtime AudioWorklet thread", measured on Windows 11 with Chrome 158).
In a VS Code webview (an iframe) the thread is "Semi-Realtime" and the sound breaks up under load. A top-level page on
localhost can also use WebMIDI, which a webview may not.

This is a spike on the `exp/standalone` branch, not part of the extension.

## Parts

| File | What it is |
|---|---|
| `server.mjs` | The server: `createEngineServer({ port, sampleRoots, pageDir, log })`, and a command line entry. Plain Node, no dependencies |
| `channel.mjs` | The control channel: Server-Sent Events from the server to the page, POST `/report` back |
| `files.mjs` | The page's files, the sample folders (with byte ranges and CORS), and the template's pack from disk |
| `browser.mjs` | Starts and ends Chrome (or Edge) for the gauge, reads thread names, takes a screenshot through DevTools |
| `gauge.mjs` | Plays a song in the engine page and prints one JSON result |
| `build.mjs` | Bundles `page/` with the repo's esbuild into `out/` (gitignored) |
| `page/` | The engine page: upstream `repl` from `@strudel/core` with superdough, the transpiler, mini, tonal, soundfonts, Hydra, `@strudel/midi`, and the default sounds of strudel.cc |

The page reuses, unchanged, the audio probe (`src/webview/audioProbe.ts`), the 25 ms scheduler tick
(`src/webview/schedulerTick.ts`), the visuals gate of the song webview (`src/webview/visuals.ts`) and its duck
wrapper (`src/shared/duckTargets.ts`).

## Run

    node standalone/engine/build.mjs
    node standalone/engine/server.mjs            # http://127.0.0.1:8801/

Then open `http://127.0.0.1:8801/` in Chrome. Started by the gauge, Chrome has
`--autoplay-policy=no-user-gesture-required` and the sound starts with no click. In an ordinary browser the first
play shows "Click to enable sound" and plays after the click. `?visuals=0` keeps Hydra and the painters from drawing.

## HTTP API

Only `127.0.0.1` and `localhost` on the server's port are answered; a request with another `Host` or `Origin` gets 403.

| Request | Answer |
|---|---|
| `POST /play`, body: the song text | `{ ok: true }`, `{ ok: false, error }` for an evaluation error, `{ ok: false, needsClick: true }` when the sound waits for a click |
| `POST /stop` | `{ ok: true }` |
| `GET /state` | `booted`, `started`, `cycle`, `cps`, `error`, `evaluations`, `needsClick`, `visuals`, `audio` (context state, sample rate, latencies), `midi` (`enabled`, `inputs`, `outputs`), `failedFiles`, `warnings`, and `server` (sample files served, packs asked for) |
| `POST /measure?bars=N` | The audio probe's result after N bars (the same JSON as `strdltn: Measure audio`) |
| `GET /samples/<root>/<file>` | A file of a sample folder. The default root `template` is `strdltn-template/samples/` |
| `GET /pack?source=github:...` | Used by the page: the sample map and base of a pack the server has on disk, or `{ onDisk: false }` |

Every control request answers 503 when no engine page is connected.

A `github:alienmind/strdltn-template/<ref>/samples` pack plays from `strdltn-template/samples/` when that folder has
no changes against `<ref>` (`git diff --quiet <ref> -- .`). Any other pack comes from GitHub, with the pack's folder
as its base: upstream joins a base without a slash to the file names, and our `strudel.json` has no `_base`.

## Gauge

    node standalone/engine/gauge.mjs <song.strudel> [--bars=64] [--seconds=8] [--visuals=0|1] [--threads]
        [--screenshot=<file.png>] [--debug-port=9333] [--port=8801] [--browser=<chrome.exe>] [--build] [--local-packs=0]

It builds the page when `out/` is missing (or with `--build`), starts the server, starts Chrome as an app window with
its own temp profile and the flags `--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling
--disable-renderer-backgrounding --disable-backgrounding-occluded-windows`, plays the song, then measures `--bars`
bars or plays `--seconds` seconds, and prints JSON: `play`, `measurement` (with `--bars`), `state`, `audioThreads`
and `rendererPids` (with `--threads`), `screenshot`. Then it ends every process of that profile and removes it, also
on Ctrl+C. Chrome is never muted: `--mute-audio` changes the audio sink and so the measurement.

The profile's preferences allow WebMIDI with SysEx for the engine's origin, so that no permission prompt waits.

To pin cores, start it with `start /affinity <mask>` from `cmd`; Chrome inherits the affinity:

    start /affinity 0xF /wait node standalone/engine/gauge.mjs .strdltn/demo-vanilla.strudel --bars=64

## Checks

    pnpm exec tsc -p standalone/engine/tsconfig.json
    pnpm exec oxlint -c .oxlintrc.json standalone/engine
    node --test src/shared/githubPack.test.ts src/shared/byteRange.test.ts src/shared/engineControl.test.ts

## Differences from the song webview

- The inline widgets (`._scope()`, `._pianoroll()` and the others) do nothing and return the pattern. In the webview
  each `._scope()` also adds an analyser to the audio graph, so the audio work is a little smaller here.
- `slider(value, min, max)` is the value, read when the pattern is queried, as upstream's `sliderWithID`.
- There is no code highlight, no Mixer meters (`levelStream`, `chainMeters`), no limiter, no
  firmware devices, and MIDI is upstream's WebMIDI instead of our extension host's ports.
