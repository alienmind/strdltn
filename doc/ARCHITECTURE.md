# Architecture

How [str]dltn Live[code] is built, and what we know about the platform. Each fact says whether it
was measured or is only expected.

Naming: the panel users see as **strdltn::Faders** (it holds every fader of a song, not only the gain) is the Mixer in the code and in this file: `MixerView`, `src/mixer/`, the view id `strdltn.mixer` (kept, so layouts and keybindings carry over).
## Goal

An IDE for Strudel in two forms: a VS Code extension, for desktop VS Code and GitHub Codespaces, and a page in a browser
([The web editor](#the-web-editor)), which installs as an app. Both run the same host classes over a small model of our own
([The host model](#the-host-model)).

## Rules the design follows

**The sound is made in a webview.** In Codespaces the extension host runs on a remote
machine with no sound card. A webview runs in the user's browser. So the engine lives in
the webview and the same design works on desktop and in Codespaces.

**The extension host is the backend.** It reads the workspace with `workspace.fs` and
hands files to the webview through `asWebviewUri`. There is no HTTP server and no
database. Strudel's own backend only shares patterns publicly, which we do not need.

**We host upstream, we do not rebuild it.** The webview runs the upstream
`StrudelMirror` from `@strudel/codemirror`. Editor, engine, highlighting, inline widgets
and visuals are all upstream code. A new visual in a later Strudel release should arrive
with a version bump and no work here.

**The file is a real VS Code `TextDocument`.** The Strudel editor is a
`CustomTextEditorProvider`. VS Code owns save, reload from disk, the dirty marker and
hot exit. Anything that edits the document (another editor, git) reaches the
webview as a change event.

## Parts

```
extension host (Node, may be remote)          webview (browser)
+--------------------------------+            +---------------------------------+
| extension.ts                   |            | main.ts                         |
|   commands, custom editor,     |  messages  |   StrudelMirror (upstream)      |
|   stage panel, mode toggle     | <--------> |     CodeMirror editor           |
| session.ts                     |            |     repl + scheduler            |
|   one webview <-> one document |            |     superdough (Web Audio)      |
| samples.ts                     |  files via |     @strudel/draw, hydra        |
|   samples/ -> sample map       | asWebviewUri   dock for widgets in stage     |
+--------------------------------+            +---------------------------------+
```

| File | Job |
|---|---|
| `src/host/` | What the classes of `src/extension/` run in: the model, and VS Code and the browser behind it. See "The host model" |
| `src/extension/extension.ts` | `activate()`: makes the parts in order and hands each setup step the bag of parts (`Parts`, `parts.ts`), then returns the test API. It holds no logic of its own. See "Activation" |
| `src/extension/parts.ts` | `Parts`: every long-lived part of the extension. The parts hand each other callbacks that read the bag when the user acts, after `activate()` has filled it, so a part may name one made after it |
| `src/extension/songSessions.ts` | `SongSessions`: the engines of the open songs (one per Strudel editor tab or stage) and the questions about them: which is in front, which plays, which is ready |
| `src/extension/sessionHost.ts` | `createSessionHost`: what every engine reports to (`SessionHost`), and which view each report goes to |
| `src/extension/transport.ts` | `Transport`: the custom editor `strdltn.editor`, the stage, the mode toggle, and Play, Stop, Record, Render and Render to .mid for the song in front |
| `src/extension/songEdits.ts` | `SongEdits`: insert at the cursor, drop at a place (also the drop provider of VS Code's text editor), mute and solo, the cursor put at an offset |
| `src/extension/statusBar.ts` | `SongStatus`: the status bar item and the context key `strdltn.showPanels` |
| `src/extension/soundMemory.ts` | `SoundMemory`: the sound list kept between starts |
| `src/extension/editorPage.ts`, `src/webview/page.css` | `editorPageHtml`: the HTML of the Strudel editor's and the stage's page and its Content Security Policy; `page.css` (first in `dist/webview.css`, its colors tokens of `src/shared/tokens.css`) styles the parts the page draws itself (dock, line actions, audio unlock overlay, error toast) |
| `src/extension/browserRows.ts` | What a row of the Browser does when it is played, inserted, copied or asked for a firmware action. `BrowserView.handle` dispatches to it |
| `src/mixer/meters.ts`, `src/shared/meter.ts` | The Mixer's level meters (`Meters`: wells, peak numbers, the canvas) and the state of one meter (fall, peak hold, clip), pure with `meter.test.ts` |
| `src/shared/wav.ts` | The take of the recorder into a WAV: blocks joined, peak, scaling, the 16-bit stereo file. `wav.test.ts` holds the cases |
| `src/shared/rowText.ts` | What a Browser row says: its icon, a variation's label, a saved search's tooltip and whether it is the filter now |
| `src/extension/*Setup.ts`, `knobCommands.ts`, `cacheCommands.ts`, `watchers.ts` | One setup step each: the Browser, firmware, Mixer, Rack, hot-swap, clips, Arrangement, tutorial and Welcome parts made and wired with their commands; the knob and line commands; the cache commands; the file watchers |
| `src/extension/session.ts` | Binds one webview to one document. Text sync, sample scan, problems, HTML and CSP. |
| `src/extension/samples.ts` | Turns the samples folder into the map upstream `samples()` accepts. |
| `src/extension/browser.ts` | The host of the Browser: the items, one filter, colors and tags. See "Browser" |
| `src/extension/surface.ts` | `setPage` fills any of our webviews with its page. `Place` shows a page docked in a view or floating in an editor tab. See "Dock and float" |
| `src/extension/snippets.ts` | Reads the `.strudel` files under `lib/`, the snippets of the Browser. |
| `src/extension/files.ts` | Lists every `.strudel` file of the workspace, the songs of the Browser. |
| `src/shared/catalog.ts`, `tags.ts`, `search.ts`, `browser.ts` | The items of the Browser, their tags, the search, the messages. Tests beside them |
| `src/browser/main.ts` | The page of the Browser. Built as `dist/browser.js` |
| `src/extension/mixer.ts` | The Mixer in the bottom panel: follows the song in front and sends its model. See "Mixer" |
| `src/shared/chains.ts`, `chainSliders.ts`, `chainWalk.ts`, `mixer.ts` | The model of a song for the Mixer (chains, sliders, duck cables), read with acorn, and the messages. `chainSliders.ts` reads the sliders, their constants and their uses; `chainWalk.ts` holds the walker and the node helpers. `chains.test.ts` holds the cases |
| `src/engine/`, `src/extension/enginePage.ts`, `remoteEngine.ts`, `src/desktop/engineServer.ts` | The engine page in VS Code's integrated browser and its server on 127.0.0.1, with `strdltn.experimental.engineHost` set to `browser`. Built as `dist/engine.js`. See "Engine page" |
| `src/mixer/main.ts`, `cables.ts` | The page of the Mixer and its cables. Built as `dist/mixer.js`. Its pieces: `stripDrop.ts` (a Browser item dropped on the strips), `colorPopover.ts` (the track color picker), `cableDrag.ts` (duck cables in the hand), `chainStrip.ts` (the strip of one chain), `levels.ts` (meters, cable pulses and pump scopes from the engine's levels) |
| `src/extension/devices.ts` | The Devices view in the bottom panel: the firmware copies per engine, frames to the view, requests back. See "Devices" |
| `src/devices/main.ts` | The page of the Devices view: a panel per firmware copy with its display, F1 to F6 and its parameters. Built as `dist/devices.js` |
| `src/shared/devices.ts` | The messages between the engine, the host and the Devices view |
| `src/shared/snippet.ts` | Splits a snippet file into header fields and code. |
| `src/shared/context.ts` | The rules that name a slider or a visual from the code around it. `context.test.ts` holds the cases. |
| `src/extension/packs.ts` | Downloads the remote samples a song loads into `.strdltn/cache/`, measures the cache and empties it. |
| `src/shared/packs.ts` | Finds the packs a song names, resolves a name to an address and to a place in the cache. `packs.test.ts` holds the cases. |
| `src/shared/diagnostic.ts` | The rules that find the place of an evaluation error in the code. `diagnostic.test.ts` holds the cases. |
| `src/shared/protocol.ts` | Message types and `diffText`, used by both sides. |
| `src/webview/main.ts` | Creates `StrudelMirror`, syncs text, handles play and stop, fills the stage dock. |
| `src/webview/samplePrefetch.ts`, `src/shared/samplePrefetch.ts` | With `strdltn.experimental.samplePrefetch` (off by default): while the song plays, the bar that comes into a window of the next 4 bars is queried in idle time, and its samples that superdough has not decoded are loaded one at a time through superdough's own `getSampleBuffer`, so a sample's first hit is not lost to loading. A sample that failed is not tried again. |
| `src/webview/browserProbes.ts` | What the page's browser can do (MIDI, sound cards, WebGPU), tried once at the start and written to Output |
| `src/shared/quantize.ts` | The global launch quantization: Live's values, the boundary math (`nextBoundary`), the `// @quantize` header (`songQuantize`, `quantizeEdits`), the evaluation's split of a query (`switchSpans`, `songMoved`), the countdown (`firstPending`, `countdownLabel`). See "Global launch quantization" |
| `src/shared/songHeader.ts` | The one reader and writer of a song's header comments (`// @length`, `// @quantize`): the value changed in place, or a new line after the leading comments |
| `src/webview/launches.ts`, `src/webview/evalSwitch.ts` | What waits for the quantization where the song sounds (the song's webview and the engine page): the clip and scene launches, and an evaluation of the playing song. See "Global launch quantization" |
| `src/strip/quantizeControl.ts` | The Quantization menu of Music Controls |
| `src/extension/firmware.ts` | Lists workspace firmwares (`firmware/`), installs `.wasm`/`.fwsc` packages, and caches URL-loaded firmwares. See "Firmware" |
| `src/desktop/nativeFm1.ts` | Runs `.fwsc` firmwares in the native `fm1-live` JIT emulator as a child process, after the user downloaded it ("Native binaries") |
| `src/desktop/download.ts` | `askAndDownload`: the modal warning before the download of fm1-live, then the download and its check. See "Native binaries" |
| `src/extension/midiNative.ts`, `src/desktop/midiLoader.ts`, `nativeBinaries.ts` | The bundled native binaries: the path of MIDI's and the priority helper's binary for this machine under `dist/native/`, the loader the MIDI workers use, and the removal of the copies older versions downloaded. Pure parts in `src/shared/nativeBinaries.ts` and `tar.ts`, tests beside them; the build step is `scripts/native.mjs` |
| `src/desktop/fm1Flasher.ts`, `fm1-flash-worker.ts` | Experimental USB-MIDI SysEx firmware flasher for M-VAVE FM-1 hardware (`strdltn.experimental.fm1Flash`, off by default) |
| `src/shared/lineActions.ts` | Shared `M` / `S` / `C` line-control model aligned across both the Strudel editor gutter and the native VS Code editor, and the clip button of a melody or drum part |
| `src/extension/clips.ts`, `clipSlot.ts`, `clipOpener.ts`, `src/clip/` | The clip editor of one part, the piano roll or the step sequencer, in a popup over the song tab. Pure logic in `src/shared/clip.ts`, `mini.ts`, `euclid.ts`, `pianoroll.ts`, `steps.ts`. Bundled into the editor's `dist/webview.js`. See "Clip editors" |
| `src/ui/` | Page pieces shared by every view: `dom.ts`, `knob.ts`, `canvas.ts`, `popover.ts`, `menu.ts`. See "Shared page pieces" |
| `src/extension/api.ts` | The test API that `activate()` returns (`StrdltnApi`), built by `createApi` from the parts `activate()` hands it. Nothing in the extension calls it |
| `src/shared/ast.ts` | `parseSong` and the loose `AstNode` type, for every module that reads a song's code as a tree |
| `src/test/upstream.ts` | Upstream `@strudel/mini` and `@strudel/core` bundled for Node, for unit tests that compare with what upstream plays |
| `src/shared/firmware.ts` | Finds `firmware(...)` addresses, defines `DEFAULT_FIRMWARE_REPOS` (including `SHRUB (WASM)` and `SHRUB.fwsc`), and hardware MIDI profiles. `firmware.test.ts` holds the cases |
| `src/webview/vibe/core.ts` | Hosts one VIBE `.wasm` or auto-detected `ss_*` native WASM (e.g. `SHRUB (WASM)`) and renders audio + LCD frames. `core.test.ts` holds the cases |
| `src/webview/vibe/worklet.ts` | The AudioWorklet processor around `core.ts`. Built as `dist/vibe-worklet.js` |
| `src/webview/vibe/index.ts` | Registers the instrument `vibefm1`, picks the firmware of each hap, sends it notes, clock and transport |
| `src/webview/fm1/worklet.ts` | AudioWorklet processor for real FM-1 `.fwsc` packages on `fm1_web.wasm` (`fm1-emu`). Built as `dist/fm1-worklet.js` |
| `src/webview/fm1/index.ts` | Registers the instrument `fm1` (`s("fm1:<id>")`) alongside `vibefm1` for real `.fwsc` firmwares, plus disposable previews |
| `scripts/build.mjs` | esbuild: `dist/extension.cjs` (Node, CommonJS), `dist/webview.js` (browser, ESM), `dist/vibe-worklet.js` and `dist/fm1-worklet.js` (AudioWorklet scripts). |
| `scripts/smoke/` | The webview bundle in a plain browser with a fake `acquireVsCodeApi`. Muted. |
| `src/test/m0.ts` | Integration test that runs inside VS Code and records what happened. |
| `scripts/test-vscode.mjs` | Starts VS Code with that test and prints the result. |

## Activation

`activate()` in `extension.ts` is a list of calls. `createCore` makes the parts that need no other part
(the output channel, the engines' list, the pack and firmware caches, MIDI, the snippet and song lists) and the
ones that only hold the bag (`SongEdits`, `Transport`, `SongStatus`, the `SessionHost`). Then one setup step per
feature makes its parts, puts them in the bag and returns its disposables, which go into `context.subscriptions`:
Browser, firmware, Mixer (knob learn, limiter and automation first: the Mixer's first read asks for the automation
buttons), Rack, hot-swap, clips, tutorial, Arrangement. Last come the views, the commands, the file watchers, the
Welcome tab and the status bar, then `start` refreshes the lists and recalls the kept sound list.

The parts call each other both ways (the Browser inserts into a song through `SongEdits`, a song's engine reports to
the Browser through the `SessionHost`), so a constructor gets callbacks that read the bag later, when the user acts.
activate() runs to its end without waiting, so every part is in the bag before VS Code delivers the first event. A
new feature adds its part to `Parts`, a setup step in its own file, and one line in `activate()`.

## The host model

The classes in `src/extension/` never name VS Code. They import from `#host`, which has one object per interface of
`src/host/model/`: `songs`, `tabs`, `views`, `disk`, `project`, `home`, `settings`, `stores`, `actions`, `notices`, `desk`,
`texts`, `problems`. The words are those of a song tool (a `Song`, a `Place`, a tab with a page), not of an editor, and a member
comes in when a second caller needs it.

| Folder | What |
|---|---|
| `src/host/model/` | The interfaces, and the few classes that need no host: `Place` (an address), `Signal` (an event) |
| `src/host/vscode/` | The model over the VS Code API. The only folder that may import `vscode`: `no-restricted-imports` in `.oxlintrc.json` fails the lint elsewhere. `main.ts` is the extension's entry |
| `src/host/web/` | The model over a Web Worker, IndexedDB and the page |
| `src/desktop/` | What needs a computer around it: the engine's server, the native binaries, the workers for MIDI and the flasher, `/proc`, the clipboard with files. `#desktop` gives its parts in the extension, and `undefined` on the web page |

`#host` is a path of the compiler and of esbuild: `tsconfig.json` and `scripts/build.mjs` point it at `src/host/vscode/index.ts`,
`tsconfig.web.json` and `scripts/build-web.mjs` at `src/host/web/index.ts`. `pnpm typecheck` runs both, so a member that one host
lacks is an error of the build. `#desktop` works the same way.

Only `src/desktop/` and `src/host/vscode/` may name Node (`node:*`, `process`, `Buffer`); the lint fails elsewhere. A class in
`src/extension/` asks `machine` for the system it runs on and `threads` for a worker, and calls a part of the computer as
`desktop?.engineServer`: on the page the answer is `undefined`, and the caller goes on without or says so.

Two rules keep the hosts alike. An offset is always of the text with `\n` line ends, as the Strudel editor holds it; the VS Code
side turns it into a position of the document. And an edit goes through `song.edit`, which answers whether it was applied.

**The contract.** `src/test/contract/cases.ts` holds what every host promises: files and folders, searches, watchers, edits, two
edits that cross, `\r\n` files, renames, unsaved songs, settings, stores, commands. The same cases run on both:
`scripts/host-contract.test.mjs` runs them on the web side with a store in memory, as part of `pnpm test:unit`, and the step
`hostContract` of the integration test runs them in VS Code. A new member of the model gets its case there.

## Layouts

One webview bundle runs in two layouts. The layout is the `mode` field of the `init`
message.

| Layout | Where | What shows |
|---|---|---|
| `editor` | Custom editor tab for the `.strudel` file | Code in CodeMirror, widgets inline in the text |
| `stage` | strdltn::Visuals, in the bottom panel (`src/extension/visuals.ts`) | No code. Widgets in a dock, global visuals behind |

The toggle command (`strdltn.toggleMode`, title bar button, Ctrl+Alt+M) runs
`vscode.openWith` on the same file with the other editor type. Opening the Strudel
editor ends the stage of that file and empties its page, so one file never has two engines
("One engine per song" below).

Each webview has its own engine. Switching layout destroys one webview and creates
another, so the sound stops on a switch. What one shared engine would need is measured under "Engine".

**VS Code's keys in the Strudel editor.** A key that CodeMirror does not handle leaves the
webview, and VS Code runs whatever is bound to it. Measured by hand on 2026-11-22 (desktop,
F5): Ctrl+F and Ctrl+G reach our commands `strdltn.editor.find` and
`strdltn.editor.gotoLine`, bound under `activeCustomEditorId == strdltn.editor`; the
native editor keeps VS Code's own find; and a new key set in Keyboard Shortcuts works.
The command posts `editorAction` to the webview, which runs `openSearchPanel` or
`gotoLine` of `@codemirror/search`. Upstream's setup binds neither key (its
`searchKeymap` and `search()` are commented out in `@strudel/codemirror` 1.3.0).
`openSearchPanel` adds the search extension itself when the editor has none.

## Messages

| Direction | Message | Meaning |
|---|---|---|
| webview -> host | `ready` | The page loaded and wants its content |
| host -> webview | `init {text, mode, samples, settings}` | Document text, layout, the sample map, and theme and font |
| host -> webview | `settings {settings}` | A setting for theme or font changed |
| webview -> host | `push {version, updates}` | The user changed the code in CodeMirror: the changes, on top of the version the page has |
| host -> webview | `changes {updates}` | The changes the host took in, from this page or from somewhere else |
| host -> webview | `play`, `stop` | A VS Code command was run |
| host -> webview | `samples {samples}` | The samples folder changed. Register the new map |
| host -> webview | `packs {packs}` | The remote sample packs of the song, with the cached copy of the ones we have |
| host -> webview | `preview {name, index}` | Play one sound once, on the next beat while a song plays |
| host -> webview | `tap {part, sound, bank?, note?}` | Play a pad, or a key (`note`), at once, with the sound of its part. See "Pads played by hand" and "Keys played by hand" |
| host -> webview | `loadPads {part, sounds, bank?, notes?}` | Fetch and decode the samples of the pads on screen, or of the keys `notes` |
| host -> webview | `insert {text}` | Insert into the Strudel editor, by `insertPlan` (below); the page answers `inserted {part}` |
| host -> webview | `slider {index, value}` | Move a slider of the stage, as a drag would |
| host -> webview | `sliderValue {index, from, value, auto?}` | Move a slider as a fader does; `auto` for automation playback: the code is not written. See "Automation" |
| webview -> host | `sliderLive {from, value, auto?, cycle?}` | A slider moved live (a drag, a fader, a knob; or automation, with `auto` and the scheduler's cycle when it arrived) |
| webview -> host | `sounds {sounds}` | The engine's sound list, sent after loading and after every change |
| webview -> host | `state {started, audio, needsClick}` | The scheduler started or stopped, the `AudioContext` changed state, or the click overlay came or went |
| webview -> host | `evaluated {error?}` | An evaluation ended. With `error` it failed: the message, and the place in the code when a rule found one |
| webview -> host | `cacheFiles {id, base, files}` | A song called `samples(map, base)` with a remote base. Does the cache hold these files? |
| host -> webview | `cachedFiles {id, base?}` | The answer: the address of the cached folder when every file is in it |
| webview -> host | `log {level, message}` | Goes to the `strdltn` output channel |
| host -> webview | `activity {on}`, `launch {section}` | A song tab shows the Arrangement or the Session; jump to a section at the next bar. See "Arrangement view" |
| webview -> host | `activity {report}`, `jump {state, section, at, to}` | What each part plays per bar; a launch queued, landed or dropped |
| host -> webview | `clipQuery {id, chain, from, cycles}`; `clipEditorOpen {title, chain, clip}`, `clipEditor {message}`, `clipEditorClose` | What a part plays, for a clip editor; the clip window. See "Clip editors" |
| webview -> host | `clipHaps {id, haps?}`, `openClip {chain, cursor}`; `clipEditor {message}`, `clipEditorClosed` | The answer; the clip button of a part in the gutter, with the page's cursor; the popup's messages |

## Text sync

The text of a song is held twice, in the VS Code document and in the editor of the
webview, and both can change it at the same moment. `src/shared/sync.ts` keeps them
equal, with the scheme of CodeMirror's collab package written on `ChangeSet` of
`@codemirror/state` (adding `@codemirror/collab` itself was not allowed in that session,
and the part we need is small).

- The host is the authority and numbers the changes it accepts (`SyncHost`). `init`
  gives the webview the text and the version.
- The webview keeps its own changes that the host has not confirmed (`SyncClient`) and
  sends them with the version they start from (`push`). The host takes them only when
  that is its current version, and confirms them to the webview at once (`changes`).
- A change of the document from anywhere else (a save that trims spaces, the
  Browser into the native editor) is sent as `changes` too. The webview moves it over
  its unconfirmed changes and its unconfirmed changes over it, and sends them again. At
  the same place the host's text goes first, on both sides.
- The host writes into the document after it has confirmed (`DocumentWrites`). VS Code
  refuses a `WorkspaceEdit` made for a version of the document that has moved on
  (`applyEdit` gives false). An edit from elsewhere that crossed our write is then moved
  over what we have not written yet and passed on, and our write is moved over it and
  made again. `reset` starts the sync over and is only for a write refused 20 times.
  A write that changes nothing (a closing quote typed over the one the editor put there) is
  dropped: VS Code sends no change event for it, so it would stay on its way for ever, and
  nothing typed after it would reach the file (GitHub issue 19).
- Every text and offset between the two sides has `\n` line endings, as CodeMirror
  does. The host goes to the document by line and column, which do not depend on the
  line ending, and VS Code turns an inserted `\n` into the file's own line ending. The
  places that give offsets to the host (the Mixer, the error of an evaluation) read the
  document's text with `\n` too.

The first version sent the whole text each way and made each side equal to the other
with a diff. It broke in two ways, measured with real typing in the integration test:
two changes that crossed undid each other and left the two sides different, so the next
keystroke wrote stale text over the document; and on a file with `\r\n` line endings
(what git gives on Windows with `core.autocrlf`) each keystroke was a diff over almost
the whole file, so text came out scrambled, duplicated or lost in every case of the
test. `sync.test.ts` runs 200 random orders of crossing edits on each side and checks
that nothing is lost or doubled.

## Samples

`scanSamples` reads the folder named by the setting `strdltn.samplesFolder` (default
`samples`). We take the one nearest to the file: beside it, or in a parent folder, up to
the workspace root. A song in a subfolder of a bigger repo then still finds its own
samples. A subfolder is a sound name and its
audio files are the numbered variations. An audio file directly in the folder is a sound
named after the file. The URLs come from `asWebviewUri`.

A watcher on the samples folder sends a new map to every open webview when files are
added or removed, so a new sample works without a reload. A removed sample stays
registered in the engine until the webview is reloaded.

### Importing a sample pack

"Import a sample pack..." (the `...` menu of the Browser, `+` in Samples and Drums, the command `strdltn.importPack`, or a drop on
the Browser) turns a folder, files or a `.zip` into folders of the samples folder: `mypack_bd/`, `mypack_sd/` and so on. There is no second
way to load sounds: Strudel reads `s("bd:3").bank("mypack")` as `mypack_bd:3`, and the folders are listed in `strudel.json`, so a song finds
them on strudel.cc once the samples folder is on GitHub.

| Piece | Does | File |
|---|---|---|
| Rules | What a sound is, by its name, then by its folders, the nearest first. A folder that says loop wins over the name | `src/shared/packRules.ts` |
| Plan | Sorts the files, leaves out what is no sound or does not play here, gives each its name, leaves out what the pack has | `src/shared/packImport.ts` |
| Zip | Reads the directory of a zip, and then one file at a time. Refuses a password, zip64 (over 4 GB) and a file that is not as large as it says | `src/shared/zipEntries.ts` |
| Given files | The dialogs of the system (`webkitdirectory` for a folder), and the folders of a drop | `src/ui/givenFiles.ts` |
| Run | Look, compare, copy, cancel | `src/browser/importRun.ts` |
| Sheet | What the user sees, over the Browser | `src/browser/importSheet.ts`, `packImport.css` |
| Host | Reads what is there, writes each file, the list, and takes an import back | `src/extension/packImport.ts` |

The page has the files and asks the host one question at a time (`src/shared/packMessages.ts`): `packLook` before the plan, `packWrite` per
file, `packDone`, or `packUndo`. So VS Code, Codespaces and the web page go the same way, and one file is in the memory at a time.

- **Names.** A file is `0003_Kick_Deep.wav`: a number, then its own name. The variations of a sound are its files in the order of their names, and
  a file added later gets a number after those that are there, so the `:3` of a song stays the same sound. If a file made by hand would come
  after the numbers, the new ones get a `z` in front.
- **Duplicates.** Only files of the same size are read and hashed (SHA-256), and compared with the whole pack, not only with their category.
- **Limits.** The host writes only below the folders of the pack, only names of this form, and never over a file. A name such as `tr909` is refused, because
  the sounds would replace those of Strudel's drum machine. A file over 200 MB is left out. In the web page the room is asked of
  `navigator.storage.estimate()` before the first file, and a full storage has a message of its own.
- **Cancel.** A cancel, an error, and a Browser that closes in the middle remove the files and the folders this import made, and nothing else.
- **A kit.** A bank of the samples folder with two drum sounds or more is listed under Drums (`ownBanks` in `src/shared/tags.ts`), so the Drum Rack, the
  `+` menus and a hot-swap offer it as they do a drum machine.

A page cannot open the folder dialog in a test without DevTools, so the tests give the field its files (`scripts/web/packImport.test-page.mjs`) or make a drop in
the page (`src/test/m0/packImport.ts`). The dialog in a VS Code window and a drop from the system's file manager onto the side bar are expected to work, not tested.

VS Code 1.151 takes the mouse from a webview while something is dragged over it without Shift, and gives it back when the mouse moves over the window
with no button down. So a drop on the side bar needs Shift, and the drop a test makes says that Shift is held: without it the next click was lost.

## Default sounds

The webview loads the sounds strudel.cc loads. The list is the one upstream publishes
in `@strudel/repl` (`prebake.mjs`, 1.3.0): synths, ZZFX, the General MIDI soundfonts
from `@strudel/soundfonts`, and six sample maps from `raw.githubusercontent.com`
(`tidal-drum-machines`, `piano`, `Dirt-Samples`, `vcsl`, `mridangam`, `uzu-drumkit`),
plus the drum machine aliases. We add the tag `drum-machines` to two of them, as the
website does, so the view can group them. The list is ours to keep in step with
upstream.

Only the maps are downloaded at start. An audio file is fetched when it is first played.

The first play waits for the packs for up to 6 seconds. Without the wait, the first play
on a slow network said `sound bd not found`. With the cap, offline use still starts.
Each pack gets three tries, and a try that has no answer after 15 seconds is given up.
One run without retries lost every pack until the window was closed.

## Browser

The side bar is the browser of Ableton Live: one webview view, `strdltn.browser`, named Browser, with one list. A tree of VS Code
cannot draw color squares, chips or a search field, so the side bar is a webview only.

From the top:

| Piece | Shows | File |
|---|---|---|
| Search | Back, the field, the Filter button with the number of filters that are on | `head.ts` |
| Place row | Where the list is (All > Drums > Roland TR-909), each step a button, with the count; in a search the kinds it found with their numbers; in a hot-swap its Keep and Undo. The `...` menu at its end | `head.ts`, `pageMenu.ts` |
| Pills | The filters that are on; a click takes one off | `filterPop.ts` |
| Picks | On the first screen and in Drums: Recent, Find and Kits, one line of buttons each | `picks.ts`, `src/shared/picks.ts` |
| List | Places to walk into, or items | `list.ts`, `rowView.ts` |
| Details | Over the lower half of the list when open: what the picked row is, its code, the waveform with its trim, tags, colors | `details.ts` |
| Player | The picked row: Play or Stop, its waveform, the star, one large button (Add, Install, Open...) | `player.ts` |

**Places** (`src/shared/places.ts`, pure). `placesIn` says which places are inside the place the filter names, or that the list
shows items there: the first screen has Favorites, the categories and the saved searches; a category with children, or with more than 40
items in two groups or more, shows those first, with "All of ..." on top. `kindsOf` has the kinds of a search, `emptyOf` what an empty list
says and offers. From 440 px of width and 400 px of height the places stand in a tree beside the list (`tree.ts`,
`splitter.ts`), and the list then shows items only.

**The page.** `page.ts` makes the parts and is the `App` they know of each other (`app.ts`); `model.ts` holds the items, the filter, what it
found and the way back, with no DOM; `itemMenu.ts` has the main action of an item, which Add, Enter and the row's button all do, and its menu. The
page object owns its state, so it can be mounted twice.

**History.** Back is `Alt+Left`, forward `Alt+Right`, or the side buttons of a mouse. `BrowserHistory` in `src/shared/history.ts` keeps up to 50
stops in the webview's state across reloads: the filter and the unfolded places. Letters typed within 1.2 s are one stop.

**One filter.** One page (`dist/browser.js`) and one host object, `BrowserView`. The host keeps the filter (search
text, category, group, scope, color, built-in, chips) and stores it per workspace. The page sends each change to the
host; a filter the host sets (a command, the integration test) comes with `show`, and the page then goes there,
as a click would. Colors, tags and saved searches come from the one user file.

**What is listed.** Songs, audio and snippets in a folder that a `.gitignore` of the workspace leaves out (`tmp/`, `dist/`)
are scratch and not listed (`src/extension/ignored.ts` with the pure matcher `src/shared/gitignore.ts`: comments, `!`,
folder rules, anchors, `*`, `?`, `**`; every `.gitignore` for its own folder). Firmware is not filtered: installed
firmware lives in the ignored `firmware/` folder on purpose.

**How a search matches** (`searchItems` in `src/shared/search.ts`, with `phrase.ts` and `searchWords.ts`). Every word must be in an
item's name, text or a tag. `searchWords.ts` holds other words for a sound, so "hats" finds `hh`. The results are ranked by how well the
name fits; with equal fits what comes first in the order of the categories. A firmware is different: outside Plugins only its exact name finds it (`dark-1`,
`DARK 1`), so a hub firmware whose long description says "techno" does not crowd a search for sounds. In Plugins
its name matches fuzzily (`drk1` finds DARK-1).

**Built-in and Mine.** Where an item comes from is one more condition in the Filter: only what comes with Strudel, or only the
project and the packs it loads. It is the filter's `builtin`, read by `filterItems` from the item's `place`.

**The level of a preview.** `strdltn.browser.previewLevel` (0 to 1, default 0.5, `src/extension/previewLevel.ts`) counts on both ways a preview sounds: the page's own player gets it with `init`, `previewLevel` and the gallery's `playPreview`, and the engine of a playing song with each `preview` message, as `postgain` or the gain behind a firmware. A tap on a clip or a step stays at full level.

**Previews without a song, and disposal.** When no song is playing (including with no `.strudel` file open), the Browser page plays every preview itself (`src/browser/preview.ts`): the click on the row is a user gesture inside that webview, so audio starts without opening a song. The host builds the plan (`previewPlan` in `src/shared/preview.ts` and `firmwareFile` for FM-1 firmwares):

| Sound | Played by the Browser as |
|---|---|
| Samples, drum machines, the project's `samples/`, packs | Plain Web Audio, fetched and decoded; variation `n` wraps as in superdough. Short one-shots play their natural length; longer samples cap at 1 loop + fade |
| Wavetables (`wt_...`) | Its one cycle, looped at A3 for 1 loop + fade |
| `sine`/`sin`, `square`/`sqr`, `sawtooth`/`saw`, `triangle`/`tri` | An `OscillatorNode` at A3 for 1 loop + fade |
| `white`, `pink`, `brown` | Noise for 1 loop + fade |
| Soundfonts, `supersaw`, `zzfx` and the other Strudel synths | Lazily initialized `superdough` + `@strudel/soundfonts` inside the Browser on preview orbit 99 (faded via `orbit.output`), for 1 loop + fade |
| VIBE FM-1 firmwares (`.wasm`, Installed and Available) | Temporary `AudioWorkletNode` (`dist/vibe-worklet.js`) on its own `GainNode`, for 1 loop + fade, then `{ t: 'dispose' }` terminates the worklet processor |
| Real FM-1 firmwares (`.fwsc`, Installed and Available) | Temporary `AudioWorkletNode` (`dist/fm1-worklet.js`) loaded with cached `fm1_web.wasm` + `.fwsc`, for 1 loop + fade, then `{ t: 'dispose' }` |
| Hardware FM-1 MIDI profiles (SHRUB, FM-1 Stock) | Sends a single A3 note on/off over desktop MIDI (`MidiBridge.previewNote`) to the connected FM-1 output port |

A click on a sound plays its first variation that is not a file of silence (`firstVariation`): a pack may have one at 0 for
its rests. Every preview is time-limited to 1 cycle (`previewCycleSeconds`: 1 cycle of the active song, or 1 cycle at 120 BPM = 2.0 s when no song plays, clamped to `[0.5, 4]` s), fades out smoothly over 0.5 s (`PREVIEW_FADE`), and disposes its nodes. While a song plays, previews route to that song's engine so they land on the next beat; firmware previews there run in the same disposable `AudioWorkletNode` (`previewFirmware` in `src/webview/vibe/index.ts` or `previewFm1` in `src/webview/fm1/index.ts`), never polluting orbit 1 or the Devices view. Clicking another sound or pressing Stop (`strdltn.stop` / Controls Stop) fades out and disposes any running preview immediately (and sends MIDI note-off for hardware previews).

**Drag and drop into the editor and Mixer.** Every Browser item row is draggable (`DROP_MIME = 'application/vnd.strdltn.item'` plus `text/plain` and a host-side `lastDrag` fallback). Dropping onto either the Strudel editor (`browserDrop()` in `src/webview/main.ts` -> `onDrop`) or the native editor (`registerDocumentDropEditProvider('strudel', ...)`) runs `dropEdit` (`src/shared/drop.ts`): inside a string it inserts the bare name; dropping an effect function (`EFFECT_CALLS`, e.g. `lpf`, `room`, `delay`, `distort`) onto an existing chain line appends `.effect(...)` onto that chain's end; dropping an FM-1 synth (VIBE or .fwsc, not hardware) onto the line of a melody part makes it play that part: its `.s(...)` (or `.sound`) argument becomes `"vibefm1:<id>"` (or `"fm1:<id>"`), or `.s(...)` is added at its end, and the notes and effects stay (`synthSwapEdit`, `src/shared/synthSwap.ts`); on a drum part it makes a new part as before; anywhere else it inserts a full playable `$name:` line with a unique label and `.gain(slider(...))` on its own line without splitting existing code (handling VIBE `vibefm1:<id>`, emulated `fm1:<id>`, and Hardware MIDI `.midi(...).midimap(...)` profiles). Dropping an Available FM-1 firmware (`.wasm` or `.fwsc`) installs it into `firmware/<id>/` automatically before inserting, and dropping a Hardware MIDI profile adds its `midimaps(...)` block if missing. Dropping any Browser item onto the Mixer's strip area (`.strips`, dashed `.drop-ready` highlight) sends `{ type: 'dropItem' }` to append a new playable `$name:` strip at the bottom of the active song.

**Audio files from the computer.** The page reads and decodes the file (`src/ui/audioFiles.ts`: one it cannot decode is refused, and
the length gives the bars) and sends bytes and seconds as `dropSamples`. `SampleDrops` (`src/extension/sampleDrops.ts`) first tries
the edit on the text, so a refused drop leaves no file; then it writes the file into the song's nearest samples folder under a
safe, free name (one with the same bytes is used again), lists it in `strudel.json`, has the pages read the folder again, and
writes one edit. The edits are pure (`src/shared/sampleClip.ts`): a clip in a part of `s(...)` without `.bank()`, else a part of
its own; `"<vox ~@3>"` for a file of 4 bars, so it starts once and rings on. Undo takes the code back and leaves the file.
Whether VS Code lets a drag of a file from outside reach the page is not tested; the menus "Add a sample..." do not need it.

**Drop relay.** None of the drop handlers above ever sees a drag made with a real mouse. Measured on VS Code 1.147 on 2026-11-29 with a real OS drag (SetCursorPos and mouse_event on a test window): the Browser gets its own `dragstart`, `dragenter` and `dragleave`; the Strudel editor's page gets no drag event at all, and neither does the workbench page under the native editor. Chromium only gives the drag events of a page to pages of the same renderer process, and every webview runs in its own. The same drag made with the DevTools protocol (`Input.dispatchDragEvent`) does reach the editor and the line goes in, which is how the earlier version looked fine. What reaches the target with a real mouse is a `pointerover` and a `pointermove` at the drop point, about 1 ms after the button is let go, with the mouse still. So the host relays: the Browser posts `dragItem` (with `trim` when the drag comes from the waveform's "Insert trimmed" button) and `dragEnd { outside }`; the Strudel editor posts `pointerEnter { offset }` (`posAtCoords`, not precise) and the Mixer `pointerEnter { onStrips }` when the pointer comes in from outside the page (`relatedTarget === null`, no button held); `DropRelay` (`src/shared/dropRelay.ts`, unit-tested) counts the two within `RELAY_MS` (300 ms), in either order, as the drop, once per drag, and `BrowserView` runs the same `dropOntoDocument` as before. "Outside" is where the Browser's `dragend` says the pointer was, not its `dropEffect`, which is `none` for a release on the Browser too; a drag let go inside the Browser clears the drag. A drag cancelled with Escape over the editor comes in with the button still held, and the target ignores a pointer that comes in with a button down (expected, not measured). The relay is built on the two measurements; the whole chain with a real mouse was not measured yet (the screen locked). A drop onto the native text editor cannot be relayed: it posts no pointer event to us, so Insert is the way there. A drag let go over another place and followed within 300 ms by the pointer entering the editor still counts as a drop there.

**Firmware effects bus.** A firmware plays one stream per id and orbit, not a voice per note, so superdough's per-note chain never sees it, and `.lpf()`, `.room()` or `.gain()` on a `vibefm1` or `fm1` line did nothing (the stream went straight into `orbit.summingNode`). `createStreamBus` (`src/webview/streamBus.ts`, decision 14, built 2026-11-29) gives each copy one persistent chain, as superdough's `djf` is one per orbit: `node -> hpf -> lpf -> StereoPanner -> gain -> orbit.summingNode`, with room and delay sends from after the gain into the orbit's own `getReverb()` and `getDelay()` (the arguments superdough passes, so the firmware and the orbit's notes share one reverb). Every note sets the values at its own time (`setTargetAtTime`, 5 ms), with Strudel's aliases (`cutoff`, `hcutoff`, `sz`, `delayfb`...); a value the note lacks goes back to neutral (filters open, pan centred, gain 1, sends 0). The delay time follows the song: 3/16 of a cycle unless `delaytime` is set. A render gets the same chain in the offline context with every note's values. The chain's level meter listens after the gain, so the Mixer's gain fader now moves a firmware's meter and its sound. Two lines on one copy (same firmware, same orbit) share the chain and the last note wins; they need their own orbits to differ. Songs that had `.gain()` on a firmware line play at that gain now, where it was ignored before. Unit-tested with a fake AudioContext; the integration test sets `.gain(0)` on OBERVAVE's pad in example 07 and reads its meter (`firmwareGainBus`).

**`.fwsc` in WebAssembly.** The `strdltn-fm1` worklet (`src/webview/fm1/worklet.ts`) posts `ready` once the package is loaded, but the firmware then boots over many audio blocks, in slices so the audio thread never blocks, for up to `MAX_BOOT_QUANTA` (about 4 s). A MIDI note sent in that time is lost. The worklet posts `playing` with its first audio, and the Browser preview sends its note and starts its 2 s envelope only then; before, it sent the note 50 ms after `ready`, so a firmware that booted in more than 2 s previewed as silence. In a song, a firmware that misses the real-time budget trips the overload guard: the instance is dropped, the next note boots it again, and the log says it once. That is how a heavy firmware sounds once and then not at all. It is the emulation at 240 MHz on the audio thread, not a clash with Strudel's output. Run Native (`fm1-live`) is the way to play those.

**Song Undo and Redo.** Music Controls holds Undo and Redo buttons backed by a per-document `UndoStack` (`src/shared/undo.ts`), kept by `SongHistory` (`src/extension/songHistory.ts`) for `MixerView`. It tracks all document changes (typing, Mixer toggles, cables, inserts, drops), coalesces rapid small typing edits within 600 ms, syncs with native VS Code undo/redo reasons, applies minimal `diffText` edits without stealing focus from the Browser, and re-evaluates when the song plays and the restored text parses cleanly.

**Full-Screen Synths Gallery Tab.** **Synths gallery** in the Browser's `...` menu, or `strdltn: Open Synths Gallery`, opens an optional, closable editor-area `WebviewPanel` (`strdltn.synthsGallery`, hosted by `SynthsGallery` in `src/extension/gallery.ts`, page bundle `dist/gallery.js` + `dist/gallery.css`, shared filtering in `src/shared/gallery.ts`). It renders all FM-1 firmwares (Installed and Available) plus built-in Strudel synths, wavetables, and soundfonts in a responsive multi-column card grid with centered 3:2 screen previews (or SVG waveform/piano art for built-in synths), runtime/status badges (`WASM`, `FWSC`, `MIDI`, `EXT`), section pill tabs (`All`, `FM-1 Synths`, `Installed`, `Available`, `Built-in Synths`, `Soundfonts`), dynamic `Runtime/...` / `Repo/...` / `Type/...` filter chips, single-click audio audition (reusing `src/browser/preview.ts` or routing to a playing song engine), **Install** / **Download all**, **Insert**, **Screen**, **Run Native**, **Editor**, and **Repositories...** actions. Closing the tab leaves playback and the sidebar Browser untouched.

**Clean profile and panels that step aside.** VS Code has no API to hide its own panel tabs (Ports, Comments, Debug Console) per file type, so a profile does that part: `strdltn.code-profile` in the music folder is the "strdltn" profile (the extension, autosave off for `.strudel` and Markdown, those tabs unpinned, Faders, Devices and Visuals first). The Welcome tab opens the Profiles editor (`workbench.profiles.actions.manageProfiles`) with the file's URI in the clipboard, for its Import Profile... box: VS Code has no command that imports a profile (measured on VS Code 1.10x: the profile commands are create, createFromCurrentProfile, createTemporaryProfile, delete, export, switch, manage, help, newWindowWithProfile, cleanup, resetWorkspaces; `workbench.profiles.actions.importProfile` is not one, and Import is only in the editor), and a new profile is saved only by Create in that editor; the user manual documents `code --profile "strdltn" <folder>` and a Windows file association with `code --profile "strdltn" "%1"`. A profile installs the extension from the Marketplace and cannot choose the active side bar, which VS Code keeps per workspace: so the extension activates on `workspaceContains:strdltn.code-profile` or a top-level `.strudel`, and the first time a music folder opens it puts the strdltn side bar in front (`src/extension/firstOpen.ts`, once per workspace). Our own tabs hide themselves: the context key `strdltn.showPanels` is the `when` of the Faders, Devices and Visuals views, true while a `.strudel` file is the active tab (custom or text editor; `activeTextEditor` is undefined in the Strudel editor, so the active tab decides) or a song plays, false otherwise, unless `strdltn.panels.autoHide` is off. It follows `tabGroups.onDidChangeTabs`, `onDidChangeTabGroups`, the active editor, the setting and every play and stop. The integration test opens a Markdown file with nothing playing and reads `api.panelsShown()` (`panelsAutoHide`).

**First-Install Welcome Screen Tab.** `WelcomeScreen` (`src/extension/welcome.ts`, shared helpers in `src/shared/welcome.ts`, page bundle `dist/welcome.js` + `dist/welcome.css`) opens an onboarding `WebviewPanel` titled `Welcome to [str]dltn Live[code]` once on each start of the extension (suppressed when `strdltn.welcomeDismissed` is `true` in `globalState` or when running inside an automated test host) and can be reopened anytime via `strdltn: Open Welcome Screen`. `scripts/build.mjs` copies the six existing onboarding screenshots from `doc/` into `dist/welcome/` so they ship inside the `.vsix` under `dist/`. The page presents a hero header with a **Play the demo song** button (opens `demo.strudel` or creates a starter `.strudel` beat and plays it), six color-accented feature cards (**Play**, **Find**, **Mix**, **Devices & FM-1 Synths**, **MIDI**, **Render**) wired to real extension commands, on Linux an **Optional setup** strip under the header with the "Linux performance" row ("Audio thread of the engine"; its Details... opens the performance check), an **Import clean DAW Profile** banner, and a persisted **Do not show me this again** checkbox. It opens by itself on every start until that box is ticked, once per start (`WelcomeScreen.started`): the extension activates only in a music folder, so a window for other code does not get it. A home button in the title bar of the [str]dltn Live[code] side bar (`view/title`, `strdltn.openWelcome`) brings it back.

**Sound hot-swap.** As the hot-swap of Ableton Live: `strdltn.hotSwap` (Ctrl+Alt+H in either
editor, or Hot-swap in the menu of a sound) locks the Browser to the sound under the cursor, and Up and Down put the
next sound of the same kind into the playing song. The rules are pure, in `src/shared/hotSwap.ts` (`hotSwap.test.ts`):
`swapTokenAt` finds the token on the part's lines (the line of the cursor and the lines of its chain that start with
`.`): the word of `s("...")` or `sound("...")` under the cursor (a `:3` after it is kept out of the word), or the name of
`.bank("...")`; with the cursor elsewhere on the line, the first word of its `s("...")`. `swapCandidates` gives the list,
by group and then name: on a word, the sounds with the same `Drums/...` tag (every kick; only banked ones when the chain
has a bank), or for a sound without a drum role the sounds of its category and group (the synths); on a bank, one item
per bank that has the same short name (the banks with a `bd`). `swapTexts` says what a pick writes: on a chain with a
bank, the bank's name and the short name (`s("bd*4").bank("RolandTR909")` to the 808's kick writes `rolandtr808`, the
catalog's lower case, which plays the same); without one, the full name (`rolandtr808_bd`). `swapEdits` gives the edits
and the token's spans after them, so the next step finds its token without reading the code again. The host's `HotSwap`
(`src/extension/hotSwap.ts`) keeps the lock: the cursor of the Strudel editor comes with `askCursor` / `cursor`, the
native editor's from its selection; each step is a WorkspaceEdit of the token only, then the song is evaluated where it
plays (both editors follow, as for a Mixer button). Steps run one at a time; a token changed by hand ends the lock.
Enter keeps, Escape writes the original names back. The steps are one group of Music Controls' `UndoStack`
(`beginGroup` / `endGroup` in `src/shared/undo.ts`): every edit of the group is one undo stop, and an edit back to the
text where the group began truncates it, so after Escape there is no step left. VS Code's own undo of the document still
has one stop per WorkspaceEdit: an extension cannot merge or drop them (expected, not measured). The Browser page gets
`hotSwap {swap}` with the ids in order and the current one: the list shows only those, a badge "Hot-swap: bd (Enter
keeps, Esc reverts)" stands where the count is, with keep and revert buttons, and the Browser comes to the front with
the keys in the list. The page sends `hotSwapStep {delta}`, `hotSwapPick {id}` (a click on a row) and `hotSwapEnd
{keep}`; a pick in a tree while locked keeps the sound. The list needs the engine's sound list: before a song was played
once, there may be no kicks to step through.

**Songs as files and Places (`#5`, built 2026-11-30).** The Songs category works like the Explorer for `.strudel`
files. `strdltn.newTrack` (`+` in the place row while Songs shows, "New track" in the `...` menu, `$(add)` in
the Browser's title bar) writes `New Track.strudel` (`New Track 2.strudel` and on, `uniqueTrackName`) into the folder
picked under Songs (`SongList.folderOf(group)`), else the root of the first workspace folder, with a starter beat
(`starterTrack`: `// @title`, `setcpm(120/4)`, `$kick: s("bd*4")`; the lead chose a beat over an empty file on
2026-11-30). It opens in the Strudel editor, the Browser shows its folder, and the page gets `rename {id}` 400 ms later
(after the items reached it) to start the inline rename. The rename is a field over the row (not inside it: the virtual
list draws its rows again on each scroll), F2 or Rename... starts it, Enter sends `rename {id, name}`, Escape gives up.
The host checks the name (`renamedFile`: `.strudel` kept or added, no folder, none of `<>:"|?*`, no trailing dot or
space) and renames with `WorkspaceEdit.renameFile`, so VS Code moves the open editors (expected, the integration test
records `editorOnNewName`). The menu of a song or a snippet has Rename... (F2), Reveal in Explorer (`revealInExplorer`),
Reveal in File Explorer (`revealFileInOS`; the lead chose both; on the web page these are Show in Files and Download, by `Desk.downloads`), Copy path (the full path; "Copy the relative path" stays
too) and Delete...: a modal question, the song stopped where it plays, its tabs without unsaved changes closed, then
`fs.delete` with `useTrash: true`, and a second question to delete for good where there is no trash. Snippets in `lib/`
get the same menu but no `+`. Places: the setting `strdltn.browser.folders` lists folders, absolute (`D:/Music`,
`~/strudel`) or relative to the first workspace folder; `SongList` reads each with `readDirectory` (6 folders deep, 2000
files at most, without `node_modules`, `.strdltn` and `.git` inside it) and lists the songs the workspace search did not
find, under the Place's name (`placeLabels`: the last folder, with its parent when two clash), with a file watcher of
its own. A Place inside `.strdltn/` works too, as the workspace search skips that folder. Pure parts in
`src/shared/songFiles.ts` (`songFiles.test.ts`).

**Parts.**

| File | Job |
|---|---|
| `src/shared/catalog.ts` | The item of the Browser (`CatalogItem`), the categories and places, how sounds, snippets, songs and functions become items, and the project file `strdltn.index.json` |
| `src/shared/tags.ts` | The rules that tag an item from its name. `tags.test.ts` holds the cases |
| `src/shared/search.ts` | Search, chips, the grouping under headings. Used by the webview and by the host for the test. `search.test.ts` holds the cases |
| `src/shared/history.ts` | Back and forward of the Browser over the filter and the unfolded places. `history.test.ts` holds the cases |
| `src/shared/places.ts`, `src/shared/picks.ts` | The places of the Browser, and the buttons over the first screen. Tests beside them |
| `src/shared/undo.ts` | Per-song Undo/Redo text stack for Music Controls. `undo.test.ts` holds the cases |
| `src/shared/drop.ts` | Drag-and-drop line generation and placement (`dropLine`, `dropEdit`) for Browser items. `drop.test.ts` holds the cases |
| `src/shared/hotSwap.ts`, `src/extension/hotSwap.ts` | The sound hot-swap: the token, the list, the edits (pure), and the lock in the host |
| `src/shared/songFiles.ts` | New track names, the starter, rename checks and Place labels. `songFiles.test.ts` holds the cases |
| `src/shared/browser.ts` | The messages between the host and the Browser |
| `src/extension/browser.ts` | `BrowserView`: builds the items, keeps the project file, does what a row asks |
| `src/extension/snippets.ts`, `src/extension/files.ts` | `SnippetLibrary` and `SongList`: the files under `lib/` and every `.strudel` file |
| `src/browser/page.ts` and the parts it makes, `preview.ts` (with `previewLoad.ts`, `previewSources.ts`), `browser.css`, `icons.ts` | The page and standalone preview engine: plain DOM and CSS with the `--vscode-*` theme variables, no framework. Built to `dist/browser.js` and `dist/browser.css` |

**Items.** The host builds them from four sources and sends them all at once, 150 ms
after the last change (a pack registers hundreds of sounds one by one): the engine's
sound list (see below), the snippets under `lib/`, the songs, and the functions of
`@strudel/reference`. The build writes `dist/functions.json` from the reference: name,
synonyms, description as text, parameters, the first example and the source file, 518
functions after doubles and inner names (`_fast`) are left out, 166 KB. An item has a
stable id that the user data hangs on: `sound:bd`, `firmware:obervave`,
`snippet:drums/four-on-the-floor`, `song:examples/01-chords.strudel`, `fn:lpf`.

| Category | Holds | Headings |
|---|---|---|
| Sounds | Synths, soundfonts, wavetables, ZZFX | Synths, Soundfonts, Wavetables |
| Drums | Drum machine sounds, and pack sounds named `<bank>_<sound>` | The bank. Its button types `.bank("...")` |
| Samples | Local samples, the default samples, other pack sounds | Local samples, Default samples, each pack |
| Plugins > FM-1 Synths | FM-1 synths across three runtimes (`firmwareItems`): VIBE `.wasm` (`WASM` badge), real FM-1 `.fwsc` emulated via `fm1-emu` (`FWSC` badge), and Hardware MIDI profiles like SHRUB and FM-1 Stock (`MIDI` badge), filterable by `Runtime/...` chips. Each row shows a picture of the firmware's screen (or a runtime badge placeholder for `.fwsc`/MIDI) and an "Editor..." button when a companion web editor exists. Plugins is a parent: picking it shows its children's items (`inCategory`) | Installed, Hardware (MIDI), then Available (`groupRank`) |
| Snippets | The files under `lib/` | The `@category` |
| Songs | Every `.strudel` file, and the songs of the Places of `strdltn.browser.folders` | The folder, or the Place |
| Functions | The functions of Strudel | The group from the source file: Effect, Pattern, Signal, Tonal... |

Places say where an item comes from: Current project (local samples, firmwares,
snippets, songs), Packs (a pack a song loads by name), Built in. In "All" the headings are
the categories.

**Tags.** `Group/Tag`, as Live's filter groups. The rules read names only: the part after
the bank (`bd` is Drums/Kick, `oh` Drums/Hihat), the maker at the start of a bank
(`rolandtr909` is Maker/Roland, the short alias `tr909` has none), words in a sample or
soundfont name (`gm_acoustic_bass` is Sounds/Bass, `conga` Drums/Percussion), the kind of
synth, Source/Default, Local, Pack or Firmware. A snippet gets Category, its `@tags` as
Tag, and `@by` and `@credits` as Creator. Measured on a list of 1649
sounds: every drum machine sound has a Drums tag, and 20 other sounds have neither a
Drums nor a Sounds tag (`ka`, `dhin` and the other tabla syllables, `jazz`, `metal`).

**Filter.** The tags live in a panel over the list, opened by the button beside the search: the colors by name, Built-in or Mine, and the
tag groups. The groups that mean something in the place come first (`FITS` in `filterPop.ts`), the others are behind a button. Only the picked
ones stay on screen, as pills. The page reports `filterOpen` and `activeTags` for the integration test.

**Search and chips.** The search is split into words, and every word must match the
name, the item's text (bank, folder, description, the start of a snippet's code) or a
tag. `#kick` matches only tags. Chips: any chip of a group, and every group with a chosen
chip, which is what we expect Live to do (its manual does not say). A click on a chip
takes it alone in its group, Ctrl+click adds it. The chips shown are the tags of the
items the other filters leave, so a chip never leads to nothing, and a group with one
chip that every item has is left out. The scan is plain: about 2200 items.

**User data.** `strdltn.index.json` in the first workspace folder: the names of the seven
colors, colors and extra tags per item id, the saved searches. It is written sorted and
without empty entries, so it diffs well in git. A watcher reads it again when git or a
hand edit changes it. Without a workspace folder it is kept in `workspaceState`. Tags of a
snippet go into its own header instead (`setSnippetTags` in `src/shared/snippet.ts`
replaces or adds the `// @tags` line), so they travel with the file; only free tags
(`Tag/...`) go there.

**The list** is virtual: only the rows in sight exist, because 2000 rows made every keystroke slow. The place, the filter, the unfolded places, the
sounds added last and the width of the tree are kept in the webview's state, so they survive a reload of the window.
`retainContextWhenHidden` keeps the page while another side bar is shown.

**Keys and mouse.** In the list: arrows move, Right and Left open and close a sound's variations, Enter does the main action, a double click too, Space
plays, 1 to 7 give a color and 0 takes it off, Ctrl+click and Shift+click pick several. Ctrl+F in the page and
`strdltn.focusSearch` (Ctrl+Alt+F) put the cursor in the search field. A click on a row never types: it picks, and plays
with "Listen on click" on. Until the Sounds view had that rule, a click on a sound typed its name into any file that had the focus. On a touch screen
Enter in the search only puts the keyboard away.

**Preview, waveform, trim handles, and breadcrumbs.** With "Listen on click" on (the `...` menu, kept in `globalState`), a
click on a sound plays it once through `superdough()`, with the note `a3` for anything
that is not a plain sample list, as the sounds tab of strudel.cc does. While the song
plays, the preview starts on the next beat of the song and lasts one beat: the webview
works out the audio time of a cycle with the formula of upstream's Cyclist
(`(cycle - num_cycles_at_cps_change) / cps + seconds_at_cps_change + latency`,
`cyclist.mjs` of `@strudel/core` 1.2.6), one cycle being four beats. Measured in the quick
test: "preview: bd:0 on beat 2" while the stage played. Whether it is heard on the beat
is for the hand test.
The row currently previewing shows a 3-bar animated mini-EQ indicator (`.mini-eq`). For sample
and drum sounds (`CatalogItem.urls`), the Details pane renders a 40px zoomable waveform
`<canvas>` (`src/browser/waveform.ts`) reusing `preview.ts`'s `AudioBuffer` cache, with live
playhead, duration, sample rate, draggable `.begin()`/`.end()` trim handles (auditioning the
trimmed slice on release), and an **Insert trimmed** button.

**Insert as code.** A sound is inserted as the code that plays it (`soundCode` in
`src/shared/catalog.ts`): `s("bd")`, `s("bd:3")`, `s("bd").bank("RolandTR909")` for a
banked drum/sample sound, `note("c3").s("sawtooth")` for a synth, a soundfont or a wavetable,
which make no sound without a note, and `note("c3").s("vibefm1:obervave")` for a firmware.
When the cursor is inside a string of its line (`chooseInsertEdits` in `src/shared/context.ts`
and `dropEdits` in `src/shared/drop.ts`), only the short/bare name goes in: `s("bd hh <>")`
gets `sd`, not a call. For banked sounds inserted or dropped inside `s("...")` or `sound("...")`,
the short name goes into the string and `.bank("<bank>")` is added or updated on the enclosing
chain spine in the same undo step; inside `.bank("<>")` only the bank name goes in.
The host decides that for the native editor, the webview for the Strudel editor, from
the same function. Copy gives the name.

**Inserting** goes to the Strudel editor when it is the active tab, and to the native
editor when that shows a Strudel file. `window.activeTextEditor` is undefined while the
Strudel editor is active, because it is a webview. Nothing is inserted into a file of
another language. Banked drum and sample sounds emit the short name with `.bank("...")`
separately instead of concatenated `<bank>_<sound>`.

**The sound list.** superdough keeps every sound it can play in `soundMap`. The webview
sends that list to the host after loading and again whenever it changes (300 ms after
the last change). The Browser never has a list of its own, so it shows exactly what can
be played, including the workspace samples. The list lives in an engine, and an engine
exists only while a `.strudel` file is open. So the host writes the last list to a file,
2 seconds after it settles, and shows it at the next start before any file is open.
There are two files, both named `sounds.json`. The one in the workspace storage of the
extension (`context.storageUri`) holds the whole list. The one in the global storage
(`context.globalStorageUri`) leaves out the sounds that belong to one workspace, its own
samples and the packs of its songs, and is for a workspace that has no list yet. The list
of a running engine always replaces the kept one. Preview needs an engine and says so.

**Screenshots.** The pictures in `doc/` (`screenshot-*.png`, for the README and `doc/ABOUT.md`) and in `doc/manual/`
(for `doc/USERMANUAL.md`) come from one run of `pnpm test:vscode`. Step 9 plays `demo.strudel` with the cursor on `$hh` (so the
chains from `$kick` show with their scopes and sliders), the Browser on Drums > TR-909 and the Mixer with growl unfolded
(`doc-overview`); step 9b uses `browserStage` to go to a place and pick a row for the details: the Browser
(`manual-browser`), Functions on `lpf` (`manual-reference`) and FM-1 Synths with SHRUB selected
(`manual-fm1`). The stage and Devices shots come from their own steps of the full run, the Hydra shot from the step `hydra`, which runs only when named. Every shot first clears
the notifications, because a toast of an earlier step sat over the Mixer in every later picture. The files are then cut
with Pillow: whole window for overview, stage and Hydra; the side bar for the Browser, Reference and FM-1 Synths; the
editor group for the editor; the bottom panel for the Mixer and Devices. The pictures of 2026-11-26 came from a 1440 by
900 window (side bar x 48-348, y 40-868; editor x 353-1440, y 40-572; panel x 353-1440, y 576-868). Since 2026-11-29
the runner sets the window to 1920 by 1200 with Windows' `SetWindowPos` (DevTools' `Browser.setWindowBounds` does nothing in VS Code's Electron: measured, the pictures stayed 1440 by 900), and
the test grows the bottom panel (`workbench.action.increaseViewSize` on the Mixer) until the Mixer's page reports that
its strips, cables included, no longer scroll (`scrolls` in its state, `panelGrown` in the report): at 1440 by 900 the
cables hung below the panel in every picture. The runner saves the place of the side bar, the editor area and the panel beside every picture (`<name>.layout.json`), and `python scripts/doc-pictures.py` cuts the doc and manual pictures from them (which shot goes to which file is its `JOBS` list); no crop box is written by hand. The pictures of 0.6.0 were made this way on 2026-11-29.

**Logo and icons.** The Browser has no logo: its colors do not match the theme and it takes room. `doc/logo.jpg` stays for the README and `doc/ABOUT.md`.
`media/logo.png` is the same picture with a transparent ground. The web page shows it while it starts, for at least 1.2 seconds
(`started()` in `src/web/main.ts`), and the cover of a page that starts with a Push has it too. The display of the virtual Push
shows the logo of the real one's display for its first 4 seconds, or until a hand touches it.

Play and Stop in the editor's title are `media/play.svg` (green) and `media/stop.svg`
(a red square), fixed colors, because a codicon (`$(play)`) is drawn in the theme's one
color.

The extension has two icons, both two lines of the logo: `[str]` and `[code]` in
Consolas Bold, stretched tall to fill the square (the width is set by `[code]`, so the
height had room). The first version had four lines (`[str]`, `dltn`, `live`, `[code]`)
and could not be read in the activity bar. `media/icon.png` (256 by 256)
is the `icon` of `package.json`, shown in the Extensions view and the Marketplace, in the
blue of the logo (`#40A9C6`) on black. `media/strdltn.svg` is the activity bar icon, and
the icon of the Mixer's tab in the bottom panel. It is `[str]` over `dltn`, cut out of
`doc/logo.jpg` so both keep the fonts of the logo (a monospace `[str]`, a geometric sans
`dltn`), each scaled to the width of the square. VS Code uses the icon as a mask and
paints it in one color of the theme, so only its transparency counts: the SVG holds one
192 by 192 PNG, white, with the text as its alpha. The alpha comes from how far blue rises
above red for `[str]`, and from the darkest channel for the white `dltn`, which keeps the
smooth edges of the JPEG. Checked as a CSS mask in Edge in a dark and a light color at
24, 48 and 240 pixels. When `doc/logo.jpg`
changes, cut it again. `media/icon.png` still shows `[str]` over `[code]`. The icons inside the Browser are inline SVG in `src/browser/icons.ts`
that take the text color; `media/icons/` holds the older files the trees used.

**Title.** The side bar is called "strdltn", so its header reads "strdltn: Browser" like every command ("strdltn:
...") and the panel tabs ("strdltn::Faders"). VS Code capitalizes the title of the side bar: "[str]dltn
Live[code]" showed as "[Str]Dltn Live[Code]". Seen in the screenshots of the test. An extension cannot turn that off.

Measured in the quick test on VS Code 1.147 with the template: 2222 items (151 sounds,
1347 drum sounds in 139 banks, 153 samples, 22 snippets, 31 songs, 518 functions). "909
bd" gives 6 results, the chips Drums/Kick and Maker/Roland give 20, "lpf" in Functions
gives 6.

## Mixer

The **Mixer**, `strdltn.mixer`, a webview view in a container of its own in the bottom
panel (next to Terminal and Problems), or floating in a window of its own (see "Dock and
float"). It shows the song's name and the strips. **Music Controls** (Play, Stop, Record,
BPM) act on the same song but sit in the strip on top of it (below). The Mixer's host keeps the song and its
model: it sends the controls' state through `MixerActions.controls` to `StripHost`, and the clicks come back through
it to `MixerView.control`. The Browser's host keeps the state too, for the tempo of its previews.

**The strip** (`src/strip/strip.ts`, `Strip`) is Music Controls as one row: the views, the transport, the position, BPM, Quant,
Undo and Redo, the tools of the view in sight, and a menu. It never wraps or scrolls. When the row is too narrow, whole groups move into the menu,
in the order of `foldOrder` (`src/shared/strip.ts`, with `foldsNeeded` and their tests); the same elements move, so a group works
the same in both places. The row is measured again when its width, the view or the place changes, not while the menu is open or a
number is typed. Bars, Scale, REC IN, MIDI MAP, MAPPINGS, the renders, Sections, the folds and Settings are always in the menu.

The song's page draws the strip (`Viewport.strip`). In VS Code it is the first row of that page, above the code, and `body.with-strip`
gives the code a scroll of its own below it. On the web the page around the views hands the song's page an element for it
(`places {strip: {root, phone}}`, `readPlaces`): over all views, or in the top bar of a phone, where the views are left out.

`StripHost` (`src/extension/strip.ts`) sends `controls {state}` to the page of the song the Faders show, again when a page is
`ready`; any other open song's strip gets only its name and whether it plays. The page sends `strip {ask}`: a control, a view, a
fold or an entry of the menu. A press in a tab beside the one in front makes its song the front one first (`MixerView.use`).
A click in the strip is a click in the song's page, so Play there should also unlock its audio (expected, not tested).

**Code changed since Play.** `PlayedCode` (`src/shared/playedCode.ts`) keeps the code that the engine last took and compares it
with the text, without comments, spaces and slider numbers (a slider is heard at once). `Strip.setChanged` puts a dot on the lit Play.

**Where an insert goes.** `insertPlan` (`src/shared/newPart.ts`), used by both editors. Inside a part, a string or a selection, the text
goes there. A sound inserted on the title, a comment or behind a finished call (also in the middle of a chain) becomes a part of its own, `$name:`, at the end of
the song, because typed there it would break the line or never play. With the Arrangement or the Session in front of the code (`covered`)
it does so wherever the cursor is, since nobody sees the cursor. `SongEdits.sayInserted` says the new part's name.

**Errors in words.** `explainError` (`src/shared/errorWords.ts`) looks for the usual mistakes behind a syntax error (a bracket or a
quote not closed, one bracket too many, a missing comma) and gives a sentence and the place. The parser reports where it gave up, which is
often lines below the mistake. Any other error keeps the engine's words.

**Music Controls.** Play (green) and Stop (a red square) play the song the Mixer shows, through
its engine; with none, Play opens the song and plays it. Play is lit while the song
plays. Then the BPM box: the song's `setcpm()` or `setcps()` as beats a minute at 4 beats
a cycle (`readChains` gives `tempo`), or 120 in gray when the song has none, which is
Strudel's default (`cps = 0.5` in cyclist.mjs of @strudel/core 1.2.6). Typing a number and
Enter writes `setcpm(<bpm>/4)`, upstream's own form for BPM, in place of the call or as the
first statement after the header comments (`tempoEdit`). A double click takes the call
out, line and all. A tempo that is not plain arithmetic (a slider) disables the box. The
row is built once and updated in place, so a redraw while typing keeps the field.
**Beat-Synced Transport HUD, MIDI map mode, recording settings and speaker guard (`src/strip/`, `src/shared/controls.ts`, `src/mixer/master.ts`).**
Play and Stop, Record, Record Automation, and Undo and Redo each sit in a recessed `.transport-pill`
(`src/strip/transport.ts`). The menu has **MIDI MAP** (map mode for every Rack knob and fader at once) and
**MAPPINGS** (the song's mappings list; right-click: remove them all). The list is a popup over the song's main view in the Strudel editor (`src/webview/mappingsPopup.ts`; the host sends `mappings {rows}` from `mappingRows` of `src/extension/mappings.ts`, command `strdltn.mappings.show`), a quick pick over VS Code's text editor; a row's Remove sends `knobLearnAt {from, toggle}`, as the knob button of its slider does. The settings of the machine (MAP, Overdub, the record input) are owned by
`MachineControls` (`src/extension/machine.ts`); the extension takes them (`isMachineControl`) before `MixerView.control`,
and `MixerView` sends them with the Controls state. In the Faders view MAP outlines every fader of a slider and a click
learns a knob for it (`src/mixer/midiMap.ts`, `mapMode` both ways; Escape ends it), as its knob button does. The macro
bar's own mode, faders to macros with no MIDI, is called Assign so the two are not confused. Map mode and the speaker
guard are each a `Switch` (`src/shared/switch.ts`, a `Setting<boolean>`): a set to the state it has already tells nobody, so a page that
echoes the state back makes no loop. The extension takes `midiMap` from Music Controls before `MixerView.control`;
`RackHost` posts `rackMapMode` to the Devices page on a change and on a page's `ready`, `RackStack` puts every Rack (and
each new one) in map mode, and Escape in the page sends `rackMapMode` off. `MixerView` sends the Controls state again on
a change, with `midiMap` in it. The **LIM** button sits in the footer of the Faders view's Master strip, the output it
guards (`strdltn.masterLimiter` in `globalState`; `limiter` both ways between the Faders page and `MixerView`, sent on
`ready`). It inserts a brickwall `DynamicsCompressorNode` (`threshold -1.5 dB`, `ratio 20`) between
`destinationGain` and the speakers. It is a speaker guard, not part of the song, and its tooltip says so: Strudel has no
limiter on the summed mix (`compressor` in superdough 1.3.0 is per note), and Record and Render tap `destinationGain`,
before it, so neither hears it. Off by default. Beside the pills: a live `BAR.BEAT` readout (`tabular-nums`) and 4-dot beat LEDs
interpolated at 60 fps from engine `clock` snapshots (`scheduler.now()`, `scheduler.cps`), in a recessed box of the pill's
height (`--controls-row` in `src/strip/controls.css`); in the menu the **Bars** field (`src/strip/songLength.ts`): the song's length from `parseArrangement`, a number input with
arrow-key steps (its spin arrows hidden: they covered the number) that writes only on Enter or blur (Escape goes back). The host turns `length {bars}` into
one edit, one undo step, with `songLengthEdits` (`src/shared/songLength.ts`, via `controlEdits`, which also serves BPM
and Scale): in clip form every part's selector is padded with `~@n` or cut at the new end (`fitRuns`; one shorter than the song was
is first written out to the old end, where it looped, `loopRuns`; a run that crosses
the end is shortened) and every `/*auto` curve is held on at its last value or cut, a ramp that crosses the end stopping
at its value there (`fitCurveEdits` in autoCode.ts); a `// @length N` header gets the number; a song with neither gets
`// @length N` after its leading comments. The section names comment is left alone, so a cut that drops a section makes
the names count wrong and the sections show as S1, S2... A curve is written again from its breakpoints, so two
ramps on one straight line become one (measured on demo.strudel: `[16, 1->2], [16, 2->3]` became `[32, 1->3]`, the same
values). A song arranged with `arrange()` (its bar counts, `part(LIST)` lists, `BARS`) gets `lengthFixed` from
`parseArrangement`: the field is disabled and its tooltip says the arrangement in the code sets the length. Then a **BPM**
button with 4-tap Tap Tempo (`tapTempoBpm`) and vertical drag on the BPM input (`Shift` for 0.1 steps),
and a red border on the readout while the code has an error. The song's sections are an entry of the menu, and of the
views menu of the text editor (`strdltn.view.sections`, `ViewModes.pickSection`): a quick pick of the sections with their bars,
and the one picked shows in the Arrangement (a song in the text editor goes over to the Strudel editor), which gets
`showBar {bar}` and puts that bar at its left at its next draw (`ArrangementPane.showBar`, after the first fit).
Playback does not move. The sections are those of `parseArrangement`: the song's `arrange()` when it
has one; else the bar lines where the parts' clip selectors change run (`selectorSections`), named by a comment that
lists them by index (`//   0 COUNTDOWN  1 INTRO ...`, `sectionNames`), else S1, S2.
Record Automation is described under "Automation".

**Layout.** Every strip puts its parts in the same seven rows of one grid (`.strips` in `mixer.css`; strips and groups are
subgrids of it): color bar, header with fold arrow, color dot (a click opens the colors and writes `// @color <name>`), name and duck mark, stack row, faders,
LFO chips, buttons (M, S, L, A; LIM on Master), scope. A row that no strip in sight uses has no height, the faders take
all that is left (at least 110px, then the strips scroll), and every meter starts and ends at the same height, also inside
a group and on Master. A fader has three rows of its own: the peak of a metered one or the label of a slider, the track, the
value (`typeValue` in `src/mixer/faderParts.ts`: a click makes it a text field, and the strips are not drawn again until
it is closed). A gain that has no slider shows as the code has it (`gainTexts` in `src/shared/songParts.ts`, sent with the
model). The bus of a stack is one button that lists its calls in a popover. Scopes are hidden by default, see
"Drawing in the Faders view".

**The back.** The jacks and the cables are on the back of the strips, so they take no height from the faders. The button in the page's
bar, the duck mark of a strip and `strdltn.faders.turn` turn the set around (`turn {}` to the host, `extra {cables}` back). `Turn`
(`src/mixer/turn.ts`) turns the strips over, top to bottom, to 90 degrees, builds the other side while they are edge on, and turns them on from -90 to 0:
the back is never drawn mirrored and each part keeps its place. A turn sideways would look as if left and right changed
places. The cables made for the back start above their jacks and fall (`falls` in `cables.ts`). With reduced motion, or in a hidden page, the side changes at once.
**The order of the strips** is the order of the parts in the song. A strip dragged by its head, or Move left and Move right of its menu
(`src/mixer/stripOrder.ts`), sends `movePart`, and `ClipWriter.strip` writes it with `moveChain`, in one queue with the edits of the
Session. A strip is a statement, where the Session has a column for each voice of a stack: the stack moves whole.

The back of a strip (`backPlate` in `chainStrip.ts`) has the orbit and the jack; meters, faders and scopes are not made there. Which
side shows is kept by the host until the window closes, not in a setting.

**Look.** A strip and a Rack share their pieces, one copy each in `src/ui/`: `panel.css` (the night surface, its line, the
part's color fading out of the top edge, the fold arrow drawn from `aria-expanded`), `headButton.css` (the square M, S, L, A
and LIM) and the font Inter (`fonts/inter.css`). `mixer.css` has one scale of text (13px names, 11px numbers and buttons, 10px
captions) and one of corners (3, 5 and 8px). Popovers and menus keep the colors of VS Code's own. No strip animates on
hover or on a level: the Faders are the most expensive view to draw on a slow PC.

**Track colors (`src/shared/colors.ts`).** Curated 14-color Ableton-inspired palette fixed across themes. `readChains()` parses `// @color <name|#rrggbb>` comments directly above chains (allowing intervening comment lines; a blank line breaks the link) and deterministically auto-assigns unused palette colors to chains without one. The dot beside a strip's name writes, updates, or clears `// @color` in one undo step (`colorEdit`), and **Save Colors** writes missing comments in one batch (`assignMissingColorEdits`). The same color renders as a 3px vertical bar in both editors' gutter (`lineActionMap` / `lineActionSvg`), in Mixer strips and scopes, and as the owning-chain swatch on Devices panels.

**A color in the code.** In the Strudel editor a `// @color` line shows its color as a square (`src/webview/colorSquares.ts`). A hex code hides behind its square and comes back while the cursor is on it; a palette name stays beside the square. The text of the song is not changed by this. A click opens the picker (`src/ui/colorPicker.ts`, the one of the Faders too): the palette, a field of shades with a hue bar, and the code to type. A swatch writes its name and closes; the field writes `#rrggbb` when the hand lets go, one undo step each. The browser's own color window is not used: it takes the focus of the page, and a popover closes on that.

**Shared tokens, unlock overlay, frosted Stage, and inline error toast.** `src/shared/tokens.css` defines shared semantic CSS variables (`--strdltn-play`, `--strdltn-rec`, `--strdltn-warn`, `--strdltn-mute`, `--strdltn-solo`, `--strdltn-sidechain`, `--strdltn-midi`, `--strdltn-surface-raised`, `--strdltn-surface-recessed`) and `tabular-nums` for live numeric readouts. In `src/extension/session.ts` and `src/webview/main.ts`, `#unlock` uses a glassmorphic card, Stage `.dock-group` cards use a frosted `backdrop-filter: blur(8px)` backdrop over Hydra visuals, and eval errors show a dismissible bottom toast with a **Jump to error** button wired to `locateError()`.

**Dock and float.** The button with the window icon in the Mixer's title floats it:
`Place.float` in `src/extension/surface.ts` makes an editor tab (`strdltn.mixerTab`),
gives it the Mixer's page, and runs `workbench.action.moveEditorToNewWindow`. The context
key `strdltn.mixerFloating` hides the docked view meanwhile (its `when` in
`package.json`), so there is one Mixer at a time. The dock button in the tab's title, or
closing the tab, puts it back. Measured in the integration test, VS Code
1.147 on Windows: every move gives a new page, the move of the tab into a window of its
own too. The new page drew all 8 strips of `demo.strudel` with bass still unfolded, each
time. `MixerView` is a `Surface`: it never knows where it is
shown, it gets a `vscode.Webview` through `attach`. A move gives a new page, which starts
with every strip folded, so the host remembers which strips the page reported unfolded
and sends them on `ready`. A floating tab is not restored after a reload of the window
(no serializer): the Mixer comes back docked.

The Devices view floats and docks the same way, through its own `Place` (`DevicesView.place`, tab type
`strdltn.devicesTab`, context key `strdltn.devicesFloating`, commands `strdltn.devices.float` and
`strdltn.devices.dock`). `DevicesView` is a `Surface` too: `attach` opens a page, and its disposable closes it, which
stops the copies that page drew and tells the Rack its page is gone; the new page asks for the list, the Racks and the
frames again on `ready`. Two things differ from the Mixer. The tab opens beside the active editor
and stays in the main window, so the user drags it into any split (beside or under the song or the Faders tab); the
Mixer's float goes on to a window of its own. And the tab's page is not kept while hidden (`retain: false`), as the
docked view's is not: a hidden page draws nothing, and the page comes back on `ready`. A device taken out into its
own tab (`strdltn.deviceTab`) is not part of this: it stays where it is. Checked on 2026-11-30 with a muted probe of
`11-fm1-synths.strudel` (without its solo, see "Parts that have not played" under Devices): docked, floated, docked by
the tab's button, floated by the command and closed, each time the four panels (OBERVAVE on orbits 2, 3, 5, S1VAVE on
4) drew in the new page, the Devices tab of the panel was gone while the tab was open, and the floating tab was the
only one. Test API: `devicesPlace('float' | 'dock')`.

**The model.** `readChains` in `src/shared/chains.ts` parses the song with acorn 8.19.0,
the version and the options upstream's transpiler uses (`ecmaVersion: 2022`,
`allowAwaitOutsideFunction`). A chain is a top level labeled statement (`$kick: ...`,
`name: ...`), which is what the transpiler turns into `.p('name')`. Mute and solo follow
upstream's `Pattern.prototype.p` in `@strudel/core` 1.2.6: a label that starts or ends
with `_` is muted, one that starts with `S` and is longer than one letter is a solo.

**Bare chain.** A song without labels plays the value of its last expression, and most
snippets are written that way. Then that expression is the one chain (`bare`), found by
`findChains`: the last top-level expression that is not `await` and not a setup call
(`samples`, `setcps`, `initHydra`...). Its strip takes the file's name. M and S are
disabled on it, since there is no label to write on; G works. A song with at least one
label has only the labeled chains, as the transpiler plays them. Measured over
`strdltn-template/lib/`: every snippet has a strip now; before, 17 of 22 said "no chains".

**Shown on play.** When a song goes from stopped to playing, the Mixer comes to the
front (`Place.reveal`): `view.show(true)` for a view that exists, the floating tab's
`reveal(undefined, true)`, or the view's focus command and the focus back to the editor
for a view never opened. The cursor stays in the editor in the first two cases.

**Pump meter.** Under the faders of each strip, a box that pumps with the chain while the
song plays: a line of its level over the last two seconds or so, which jumps on each note
by the note's gain (times `velocity`) and halves every 0.12 s. It is drawn from the notes, not from
the audio. The engine tags the notes of each chain with the chain's label: in
`beforeEval`, right after the repl puts a fresh `Pattern.prototype.p` in place, we wrap it
(`tagChains` in `src/webview/main.ts`; anonymous `$:` are numbered `$#0`, `$#1` in order).
The repl's `defaultOutput` is wrapped too,
so each note is seen with the audio time it sounds; a timer sends each chain's level
every 50 ms (`scopes`, a `ScopeFrame` per chain), the host passes them to the Mixer of
that song, and the page keeps a short history per chain and draws it. Half a second
without frames (stopped) and the lines go flat.

The box is green and pumps for a chain with its own `._scope()` (`MixerChain.scope`), and
gray and flat otherwise. A click on a gray one adds `._scope()` at the end of the chain (so
the inline scope also shows in the editor), a click on a green one takes it out
(`scopeEdit` in `src/shared/chains.ts`), as G does for the gain.

The first build drew each chain's real waveform from its `._scope()` analyser
(`getAnalyzerData('time', id)`). With `demo.strudel` every frame read silence: its line
`all(x=>x.fft(4).scope({pos:0,smear:.95}))` puts `.scope()` (analyser 1) on every chain,
and `analyze` holds one id per note, so superdough had analyser `1` only (measured
2026-11-21, from the log). How
late the levels arrive through the host is not measured; the integration test
counts the frames that arrive while `demo.strudel` plays.

**Cable colors.** A sidechain cable is a solid line in the track color of the strip it plugs into (`CableSpec.color`, the `--cable` variable on its SVG group), so each ducked orbit has its own color; its plugs, pill and label take the same color, and a duck hit brightens it. With one color for all, cables cannot be told apart. The cable in the hand stays the plain sidechain color.

**Cable drags.** Every strip has one jack on its back. The cables the chain sends (its
duck) start there and the cables that duck it end there: two plugs on one strip are confusing.
A drag from a jack where a cable ends pulls that cable off; from a jack with none, or
with Alt held, it starts a new cable. A drag from it holds a cable
whose loose end is a marker under the pointer, drawn by the same spring as the others.
The strip under the pointer is outlined in the focus color when it takes the cable, in
the error color when it does not, and the cable turns red. Dropped on a strip, the page
sends `duck`; the host edits the text with `duckEdits` in `src/shared/chains.ts`: the
target's orbit (its own, or the one of the `const` it plays: `chainRouting.ts`) joins the `.duck("...")` of the first chain, or `.duck("n")` is added. A
target with no `.orbit()` of its own plays on orbit 1 with most of the song, so it gets
the next free orbit (one more than any orbit or duck in the song) in the same
`WorkspaceEdit`, and one undo takes both back. A cable is pulled off by its end at the
ducked strip: dropped on nothing it sends `unduck` (`unduckEdits`: the orbit leaves the
list, and `.duck()` goes with the last one); dropped on another strip it moves, one edit
of the list. Refused, with the reason in the status bar: a drop on itself, a target whose
`.orbit()` is not a plain number, a ducker whose `.duck()` is a pattern. The page checks
the same before the drop so the cable can turn red. Redraws of the model wait while a
cable is held, as for a fader. The integration test sends the drop messages on the
scratch song and reads the text; the drag gesture itself is tested by hand.

**M, S and the gain toggle.** M and S are two buttons above the scope, blue when on. The
gain toggle is in the menu of the strip (`menu` in `src/mixer/chainStrip.ts`, a right click), with the color, the scope, the
code and the cables; a chain without a gain fader has a button in its place that puts one in. Each
click is an edit of the code made by the host from the text as it is at that moment
(`toggledLabel`, `labelEdit`, `gainEdit` in `src/shared/chains.ts`), written into the
document with a `WorkspaceEdit`. The editor takes it as any edit from outside (see "Text
sync"). M and S flip `_` and `S` on the label. Both on is `Skick_`, because upstream
silences a label that ends with `_` before it looks at the solo. After a mute or solo
the host evaluates the song again if it plays (`MixerActions.evaluate`), since upstream
reads the labels only on evaluation. G adds `.gain(slider(1, 0, 1))` at the end of the
chain's own spine, makes a fixed `.gain(0.8)` a slider, or scales a gain that is not a
number, `.gain(KICK)` becoming `.gain(KICK.mul(slider(1, 0, 1)))`: a second `.gain()` after
it would win and silence the knob. G off removes the
`.gain(...)` call that holds the fader, or gives a scaled gain back as it was. The integration test clicks all three on a scratch song (`zz-mixer-test.strudel`)
and reads the text after each click.

Sliders are counted in the order of the code, the same order as the transpiler's widgets,
so a slider's index here is its index in the stage. A slider belongs to a chain when its
call is inside the chain or a top level `const` holding it is used there (also through
another `const`). The label of a fader is the call whose arguments hold the slider or the
constant, walking up through anything that is not a call: `.gain(KICK_VOL.mul(2))` gives
"gain". Arithmetic (`mul`, `add`, `sub`, `div`, `mod`) is walked through too, so a slider
that scales a curve, `.lpf(curve.mul(OPEN))`, gives "lpf"; the demo writes its arrangement
that way. `.orbit(n)` and `.duck("2:3:4")` count only on the chain's own calls; one inside a
function, or a value that is not a literal, makes the orbit unknown. superdough takes the
duck orbits as a list (`"2:3"`) or one per event (`"2,3,4"`, a stack), so both read as
the same set. We write only `"2:3"`: a stack plays the chain once per orbit. The demo's
`.duck("2,3,4,5")` played its kick four times over, and the whole mix peaked at 2.59 times
full scale; with `"2:3:4:5"` the same take peaked at 1.41 (measured 2026-11-21 with the recorder of the engine).

**The host.** `MixerView` follows the `.strudel` file of the active tab, in either
editor. Any other tab (the Mixer itself, a terminal, a stage) keeps the last song. The
model is read again 300 ms after the last change of the text. Code that does not parse
keeps the last good model, drawn dimmed, with the parser's message in the bar.

**The page.** Strips side by side, folded to the gain fader, unfolded to every slider;
which strips are unfolded is kept by name in the webview state. A click on a strip's name
puts the cursor at the chain, in the Strudel editor (message `select`) or the native one.
The cables are `src/mixer/cables.ts`: one SVG path per cable with a damped spring on its
sag, the constants of ableton-rackutils. The layer is inside the scrolling
strip area, 1 pixel big with `overflow: visible`: sized to the scroll area, as first
written, it made the scroll area grow by its own size. Labels sit near the target end; at
the middle of the curve the labels of cables from one jack covered each other.

**The hand on a fader** (`src/mixer/faderHand.ts`). Our own drag in place of the range input's, with the arithmetic of the knobs
(`src/shared/knobMath.ts`): a press beside the handle takes it there, Shift is fine, the wheel moves a notch, a double click sets the
default of the call it feeds (`KNOWN` in `src/shared/rack/ranges.ts`). A finger takes the fader anywhere on its meter, up or down;
sideways it scrolls the strips (`touch-action: pan-x`). While a hand or the wheel has it, a new model waits. The fader itself is
`src/mixer/fader.ts`; its input has an `aria-label`.

**Faders.** A fader moves the sound and writes the number, as described under
"Sliders". While it is held, a model sent from the host waits, so a redraw does not pull
the fader from under the pointer. The number is rounded to the slider's step (or a
thousandth of its range), so a drag writes `0.607` and not `0.6070000000000001`.

**Measured in the quick test on VS Code 1.147.** `demo.strudel` gives the table of the
plan: 8 strips, 9 sliders, kick ducks bass, lowendbass and riser on orbits 2, 3, 4. In the
default bottom panel (about 350 pixels high) the strips were first squeezed to the panel
and the faders ran out of them; the strips now keep their height and the area scrolls,
and the faders get shorter in a low panel. The first report of a Mixer opened by the test
came before the model reached it, so the test's `mixerShow` sends the model again with
each try.

`src/shared/chains.test.ts` holds the table of strips, sliders and duck cables of both test songs: the short
`src/test/workspace/demo.strudel` and the long `src/test/stress/sea-of-souls.strudel`.

### MIDI routing

The Faders view has no view switch and no MIDI strips: it is for levels. Which part plays which MIDI port and channel,
and which keyboard plays a part, is set on the part being made, by the MIDI button at the left of its Rack's head (see
"MIDI in the Rack" under "Devices").

The pure logic stays for the Rack: `src/shared/midiRoutes.ts` has `readMidiRoutes` (part, port, channel),
`midiDevices`, `midiRouteEdits`, `unmidiEdits`, `retuneEdits` and `quotePort`, tested in `midiRoutes.test.ts`. A
route is read from the part's own spine (`a.b().c()`, not a call inside a function): `.midi(port)` with the port as
written ('' for `.midi()`, upstream's first output), the channel from `{ midichannel: n }` of that call, else
`.midichan(n)` on the same spine, else 1, as upstream's `.midi()` does. A port or channel that is not a literal (a
variable) is unknown, and nothing writes over it. `midiRouteEdits` writes `.midi('Port').midichan(n)` at the end of the
part, or changes the port and channel in place where they are written. The port is written in single quotes: Strudel
reads a double-quoted string as mini-notation, and a name like `M-VAVE FM-1 (MIDI)` is not a pattern of words.

The MIDI outputs of the machine come from `MidiBridge.onPorts` (`src/extension/midi.ts`); the Library keeps the last
list (`BrowserView.setMidiPorts`). `MidiBridge.onOut` gives every event a song sends, before the worker picks its port,
for a note LED. Hardware MIDI needs the extension host on the user's machine: `vscode.env.remoteName` is set in a
Codespace or any remote window.

### Curve window

A value that changes over time is a list in mini-notation: `"<0.12@4 0.18@4>"`, a value per bar, or `"[.14 .09]*8"`, a value per step of
a bar. `src/ui/curveWindow.ts` draws it as bars that the mouse paints, one edit of the code per stroke, one undo. It knows no
host: `openCurve` gets the curve, the range, the sections and a `change(text)`.

| Opened from | Code |
|---|---|
| `<>` under a knob of the Rack, "Draw a curve..." in the menu of a knob | `src/devices/components/curveKnob.ts`, the message `rackCurve`, `rackCurveEdits` in `src/shared/rack/edits.ts` |
| A right click in the Strudel editor on a list, or on the number of a call the Rack knows | `src/webview/codeCurve.ts`, which writes in the editor itself |

`src/shared/valueCurve.ts` reads and writes the two forms (`readCurve`, `writeCurve`). Rests, nested groups and signals are no curve, and
notes, sample numbers and slices are not offered. A plain number starts as equal bars over the whole song. A `slider(...)` it is drawn over is
replaced; undo brings it back. The names of the sections stand over the bars only when the list is as long as the song, since a shorter one
repeats. The window stays open while the Rack draws itself again: `closeMenu` closes a menu and no other popover.

### LFO drawer

A right-click on a fader of the Faders view (a part's or a global
one on the Master), or on a knob of a device, offers "Modulate (LFO)...". The drawer (`src/ui/lfoDrawer.ts`) is a popover: the wave (`sine`, `tri`, `saw`, `isaw`, `square`,
`perlin`, `rand`, the continuous signals of `signal.mjs` in @strudel/core 1.2.6), the rate in cycles for one turn (4 is
`.slow(4)`, 0.25 is `.fast(4)`), min and max (the slider's range to start with), the code it will write, and a curve of
one turn of the wave (at least one cycle) with the song's playhead on it. The numbers move with the wheel and a drag
(`src/ui/numberHand.ts`), by the steps of `src/shared/numberStep.ts`: whole cycles for the rate, about a fiftieth of the range for
the ends, a tenth of that with Shift. The playhead comes from the engine's clock: the
host passes each `clock` to the page, and the page moves it on with `cps` between them. The preview of `rand` and
`perlin` is only alike: upstream seeds them with the song, the preview draws a fixed noise.

Apply writes the LFO in place of the slider, with what it replaced in a comment right after it:

```js
const VOL = slider(0.5, 0, 1)
$drums: s("bd*4").gain(sine.slow(4).range(0.2, 0.8)/*lfo VOL*/)
$bass: note("c2").lpf(saw.slow(2).range(200, 2000)/*lfo slider(800, 200, 4000).knob(74)*/)
```

A slider in a `const` is replaced where the part of the fader uses it (every use for a fader of the Master), and the
`const` stays, so the Faders view shows it as not used. An inline slider is replaced with its `.knob(cc)`, which lives on
in the comment. A knob of a device takes a wave over a plain number too, with the number in the comment (`rackLfoEdits` in
`src/shared/rack/edits.ts`), and the drawer opens around the number it has: an octave each way on a frequency, else a quarter
of the knob's range (`lfoFor` in `src/shared/rack/lfoKnob.ts`). Remove LFO puts the comment's text back, so the slider returns from the text alone, after a reload, an
undo or a hand edit; the drawer needs no state of its own and the song plays on strudel.cc unchanged. The LFOs of a song
are read back by that written form (`readLfos`, a comment inside a string is not one) and show as chips (`~ gain`) above
M and S of their part; a click opens the drawer to change the wave, rate or range in place, or to remove it. Each Apply
and Remove is one edit, one undo. Pure logic in `src/shared/lfo.ts` (`lfoEdits`, `lfoUpdateEdits`, `lfoRemoveEdits`,
`readLfos`) and `src/shared/lfoShape.ts` (`lfoExpression`, `shapeAt`, `lfoValue`; no parser, so the page does not need
acorn for the preview), tests in `lfo.test.ts`.

### Macros and snapshots

The Macro bar is in the line of the song's name in the Faders view: 8 macro knobs, Assign, 8 snapshot
slots and Morph. The knobs are folded until a macro is mapped or the user opens them (view state). The Morph target has its
frame only while Morph is above 0.

A macro turns several sliders of the song at once, each over a range of its own: at the macro's 0 the slider is at the
mapping's `min`, at 1 at `max`, and `min` above `max` turns it the other way. Map lights red: click a macro, then click
faders (a click on a fader then maps it and does not move it; a second click takes it off); the faders of the chosen
macro are outlined and carry `M1`. Escape or Map ends it. A right-click on a macro, or on a mapped fader in Map mode,
opens its mappings: each slider's two ends, Invert, Remove, and the macro's name. A knob turns with a vertical drag
(Shift for fine), and a double click puts it at 0. Record Automation records a turn as a hand move of the macro's
slider.

A snapshot keeps the value of every slider of the song. A click on an empty slot stores, on a filled one recalls (the
sliders jump there) and makes it the Morph target; a right-click offers Store here, Recall, Morph toward it and Clear.
Morph (0-100%) moves every slider the snapshot holds part of the way from where the sliders were when the morph began; the
start is kept while the control is dragged, so it stays linear, and when something else moved a slider since its last
step (a fader, a knob, automation) it starts again from there (`sameValues`). The values are the live ones: a slider moved
in the last 3 seconds counts with its live value, else with the number in the code.

Sliders are named as automation lanes are (`sliderKeys`): the constant, else `part.call`, never a place in the text, so a
mapping survives edits. Macros and snapshots are kept in the song (the golden rule), and the song still plays on
strudel.cc with the macro as one more slider:

```js
// @snapshot 1 CUT=800 VOL=0.2
// @macro 1 BUILDUP
const BUILDUP = slider(0.25, 0, 1)
const VOL = slider(0.5, 0, 1)
$drums: s("bd*4").gain(BUILDUP.range(0, 1)/*macro VOL*/)
$synth: note("c3 e3").lpf(BUILDUP.range(4000, 200)/*macro slider(1200, 200, 4000)*/)
```

A macro is a slider constant under a `// @macro <slot> <NAME>` line; its name is the constant. Each slider it moves is
written where it was as `NAME.range(min, max)`, with what it replaced in a comment after it (the in-place mark of the LFO
drawer, `src/shared/marks.ts`), so Remove puts the slider back from the text alone. A new macro goes below the last
macro's constant, else above the first statement, so it is declared before any use. Turning the knob moves the macro's
slider through the path of a fader (`MixerView.moveSlider`): the engine follows every `.range()` that reads it, and
the number in the code is written 150 ms later. A mapped slider is no longer a fader of its own; its mapping is in the
macro's menu. Renaming changes the header, the constant and every use, in upper case words joined by `_`, with a number
when the name is taken. A snapshot is a `// @snapshot <slot> NAME=value ...` line, in slot order above the macros and
the first statement; a name with a space is quoted. Recall and Morph move the sliders through the fader path. The
`songs` entry of `strdltn.index.json` of older builds of this branch is no longer read or written.

Pure logic in `src/shared/macroCode.ts` (`readPerformanceCode`, `macroMapEdits`, `macroMappingEdits`,
`macroRenameEdits`, `snapshotEdits`, `macroSliderValue`), tests in `macroCode.test.ts`; `src/shared/macros.ts` keeps the
page's model, `morphValues`, `sameValues` and `sliderText`. The host is `src/extension/performance.ts` (`Performance`,
owned by `MixerView`); the page part is `src/mixer/perform.ts`.

### Messages of step 5

| From | To | Message | What |
|---|---|---|---|
| host | page | `model {..., lfos}` | The LFOs of the song, for the chips |
| host | page | `performance {performance, keys, morph?}` | The song's macros and snapshots, the slider names by index |
| host | page | `clock {clock?}` | The LFO playhead |
| page | host | `lfo {slider, chain?, lfo}`, `lfoEdit {index, lfo?}` | Apply; change or (no `lfo`) Remove |
| page | host | `macro {macro, value}`, `macroMap {macro, slider}`, `macroEdit {macro, key?, min?, max?, remove?, name?}`, `snapshot {slot, action}`, `morph {slot, amount}` | The Macro bar |

API for the integration test, usable from a plain extensionTestsPath script, on the song in front of the Faders view:
`mixerLfos()` returns `lfos` (`index`, `chain`, `call`, `shape`, `period`, `min`, `max`, `source`, `text`) and `page`
(what the page drew: `macros`, `macrosMapped`, `snapshots`, `snapshotsFilled`, `lfos`); `mixerLfo({slider, chain?} | {lfo}, lfo?)` applies, changes or (no `lfo`) removes; `mixerMacro(macro, {map}
| {value} | {key, min?, max?, remove?} | {name})` and `mixerSnapshot(slot, 'store' | 'recall' | 'clear')`, each resolved when
the code is written; `mixerMorph(slot, amount)`; `mixerPerformance()` returns `macros`, `snapshots`, `values` (every
slider by name), `keys` and `code` (the lines that hold them). The integration test (`steps.macros`, picture `mixer-macros`) does all of it on
`zz-macro-test.strudel` and cleans up. Checked in headless Chrome with the built page and a fake host on
2026-11-30: the LFO drawer with its
curve and playhead, an LFO chip, Map mode with the outlined faders, and the messages of Apply, a map click and the
snapshot slots.

### Stacks

A part made of `stack(a, b, c)` is drawn as a group, as a group track of Live: the part's
strip and, after a click on "3 in stack" under its name, a strip per member inside a border in the part's color. The
part's strip keeps what is the part's own: its name, M and S (its label, as for any part), its scope, its jack and its
outer gain, the `.gain()` on the stack's spine; a slider used inside a member is on that member's strip. A member strip
has its name (`chainInstrument`: "bd" for `s("bd*4")`, else its place), its gain fader and, unfolded, its other sliders,
M and S, and a jack. A member that is a `stack(...)` itself is a group inside the group, folded on its own. Which groups
and members are unfolded is kept in the webview state (`groups`, by the part's name and `<part>/<member index>`).

`readChains` gives `stacks` (`StackGroup`: `index`, `chain`, `member` for a nested one, `from`/`to` of the `stack(...)`
call, `members`) and `members` (`StackMember`: `index`, `chain`, `parent` = its group, `stack` when it is one, `name`,
`from`/`to`, `muted`, `mutable`, `orbit`, `gain`, `controls`). A stack is found at the root of a part's spine and,
recursively, at the root of a member's; a `stack()` inside an argument of another call is not a group. Each slider use
belongs to the innermost member it is in, and the call it feeds says whether it is that member's gain. The chain list and
its indexes do not change, so the rest of the extension sees the part as before.

M and S of a member write upstream's own way to silence one pattern of a stack, `.hush()` (`Pattern.prototype.hush`
returns `silence` in @strudel/core 1.2.6, whose own example is `stack(s("bd").hush(), s("hh*3"))`): M puts `.hush()` at
the end of the member or takes its own off; S hushes every other member of the same stack and unhushes this one, and on
a member soloed that way it unhushes the others (`memberToggleEdits`, one edit list, one undo; `isMemberSoloed` lights S in the
Faders, the Arrangement and the Session). A member that is a `const` has its name. A member is "muted" when
its spine has `.hush()`. M and S are disabled on a member that cannot take `.hush()`: a single-quoted string is a plain
string in Strudel; a call, a name and a double-quoted string (mini-notation) can.

Duck cables: a member's orbit is its own spine `.orbit(n)`, else the part's spine orbit, else 1. A part whose members set
orbits of their own has no single orbit (`chain.orbit` undefined, as before). A cable to such a part lands on the group
when every member that is not a stack plays on the ducked orbit, else one cable per member on that orbit
(`DuckCable.member`); the page draws it to the member's jack while the group is open, to the group's jack while folded.
Dropping a cable on a member strip is not built: a drop targets parts.

Messages: `member {member, button}` from the page, `groups {open}` to it (for the test), and `groups` in the page's
`state` report (`name`, `open`, `members` with `name`, `muted`, `mutable`, `open`, `faders`, `cables`). API for the
integration test: `mixerStacks()` returns `stacks`, `members` (with `text`, the member's code) and `page`;
`mixerMember(member, 'mute' | 'solo')` clicks M or S; `mixerGroups(open)` unfolds groups by name and returns
`mixerStacks()`. Unit tests in `chains.test.ts`. Checked in headless Chrome with the built page and a fake host on
2026-11-30: a group with two members and a nested stack of two, a muted member, and a duck cable to the group.

## Shared page pieces

Every view's page builds its DOM from the same pieces in `src/ui/`. They hold no song logic (that is in `src/shared/`)
and each is written once.

| File | What |
|---|---|
| `dom.ts` | `el(tag, class, text)`, `svgEl(tag, attrs)`, and `vscodeApi<Message>()`: VS Code throws on a second `acquireVsCodeApi()` in a page, so every module of a page gets the one object from here |
| `knob.ts`, `knob.css` | `createKnob(options)`: the rotary knob of the Rack, the firmware panels, the macro bar and the Euclid ring. Drag up or down (Shift for fine), wheel, arrows, Home and End, double click for the default, right click for a menu. `onInput` hears every step (a live slider, a firmware), `onChange` the end of a gesture (a write to the code, one undo step). The arithmetic (log ranges, steps, value lists, the start of the arc of a range around zero, a wheel notch) is `src/shared/knobMath.ts`, with tests |
| `canvas.ts`, `canvas.css` | `fitCanvas` and `cssContext` (a sharp backing store on a dense screen, drawing in CSS pixels), `roundRect`, and `themeColors(names, host, changed)`: a canvas cannot read CSS variables, so each color is read from a hidden `.probe-<name>` span the page styles, and read again every 2 s because VS Code sends a webview no event on a theme change. `mixColors` and `parseCssColor` are in `src/shared/colors.ts` |
| `popover.ts` | `openPopover`, `closePopover`, `placeAt`, `placeUnder`: a page has one floating thing at a time; it stays inside the window and closes on a click outside, Escape or the page losing focus |
| `menu.ts`, `menu.css` | `showMenu(x, y, entries)` and `showMenuUnder(anchor, entries)`: the context menu, as the page's one popover. Entries are actions, headings and separators |

The colors a view uses are tokens of `src/shared/tokens.css` or track colors: no view `.css` has a color literal, not
even as the fallback of a VS Code variable (`var(--vscode-focusBorder, var(--strdltn-blue))`). `tokens.css` holds a
palette (the hues, VS Code's default dark colors as fallbacks, the firmware screen and its bezel, which are dark in
every theme), the neutral greys, black shades and white highlights by strength, and the semantic tokens built on them
(`--strdltn-play`, `--strdltn-mute`, `--strdltn-on-accent`...). A see-through hue is `color-mix(in srgb,
var(--strdltn-blue) 45%, transparent)`, the same color as the `rgba()` it replaced. Greys whose strength differed by
0.01 to 0.03 from a step of the scale took that step. A page that uses a token imports `tokens.css` in its stylesheet.

`pnpm lint` (oxlint, `.oxlintrc.json`) checks our rules: no `any` (except in the
engine page and the firmware runtimes, which call untyped `@strudel/*` code, and the one `AstNode` alias), no empty
block, the correctness rules; it warns on a function over 60 lines and a file over 600. On 2026-12-04 it gives no
error and 5 such warnings: the size of `src/browser/main.ts` (about 1500 lines of code, its state in module variables),
the size of `src/webview/main.ts` and its two long functions (the engine page, whose stages moved
pieces of it out), and the render loop of `src/webview/fm1/worklet.ts`. Music Controls (`src/strip/`), the Browser's previews (`preview.ts`: `PreviewPlayer` owns the state,
`previewLoad.ts` and `previewSources.ts`) and the Faders page (`stripDrop.ts`, `colorPopover.ts`, `cableDrag.ts`,
`levels.ts` own theirs) were split into pieces that own their state. `tsconfig.json` has `noUncheckedIndexedAccess`: an index read is narrowed, given the
value the code would produce anyway (`?? 0` for a typed array read inside its length), or read with `must()`
(`src/shared/must.ts`), which throws with the name of what was missing where the code knows the item is there.

## Clicks in the Strudel editor

The canvases of `._scope()` and `._pianoroll()` are block widgets of CodeMirror. A
`<canvas>` is `display: inline`, so it sat on a line box a few pixels taller than
itself, and CodeMirror, which measures the canvas, did not count them. Its idea of where
each line is drifted further with every widget above, and a click landed one or two
lines below the point. Measured in the integration test on `demo.strudel` while it
played: 4 of 6 clicks off by 24 to 95 characters, the stored top of a line 10 to 30
pixels above the real one, and CodeMirror's `posAtCoords` disagreeing with its own
`coordsAtPos`. A fresh `requestMeasure()` did not change it, nor did an
`estimatedHeight` for upstream's `BlockWidget`. The rule `#editor .cm-content > canvas {
display: block; }` in the page of the session fixed all six.

`BlockWidget.eq` of upstream says that every inline widget equals every other. With two scopes in a song CodeMirror
kept the canvas of one for the other, and the second part's lines were not drawn (GitHub issue 19).
`src/webview/widgetIdentity.ts` replaces it: two widgets are equal when they stand for the same canvas id.

A press on the thin edge of an inline slider, inside selected text, starts the browser's drag of that text (measured in
Edge on 2026-12-26: a press on the handle or the track moves the slider, one on the 4 px margin gives a `dragstart` on
the widget). `src/webview/sliderGestures.ts` stops a `dragstart` whose press began on a slider.

## Snippets

`SnippetLibrary` lists every `.strudel` file under a folder named by `strdltn.libFolder`
(default `lib`), anywhere in the workspace. One file is one snippet. A watcher refreshes
the list when a file is added, removed or saved. The Browser shows them under Snippets,
by category, and the details pane shows the description, the header fields and the first
30 lines of the code.

### Snippet header

A snippet describes itself in comments at the top of the file. The form is the one
Strudel uses for the metadata of a song, so a snippet is still an ordinary Strudel
file:

```
// @title Four on the floor
// @category drums
// @details Kick on every beat, clap on 2 and 4, open hat on the off beat.
// @tags house, techno, 909
// @by alienmind
// @credits Switch Angel
s("bd*4, ~ cp ~ cp, [~ oh]*4").bank("RolandTR909")
```

`parseSnippet` reads `// @name value` lines, the same lines inside one block comment,
and the older upstream form `// "title" @by author`. A value goes on over the next `//`
lines indented two spaces or more (`//   more`), and over the next lines without `@` in
a block comment, so a header line stays under 100 characters; `setSnippetTags` writes
after such lines, not between them. The header ends at the first line that is none of
these. A file whose top comment has no field has no header, and the comment
stays in the code. Every field is shown in the card. `@title` names the row, `@category`
picks the color, `@tags` become chips. The categories are `drums`, `bass`, `melody`,
`chords`, `texture`, `effect`, `function`, `song` and `visual`.

## Remote sample packs

A song can load remote samples in three ways, and all three are cached:

| In the song | What it is |
|---|---|
| `samples('github:eddyflux/crate')` | A pack by its GitHub name. The map is `strudel.json` in that repository |
| `samples('https://example.org/kit/strudel.json')` | A pack by the address of its map. Any `.json` name, no query |
| `samples({ bd: 'bd/x.wav' }, 'github:user/repo')` | A map written in the song, with a remote base: a `github:` name or an `https://` folder |

Nothing here changes upstream.

### A pack by name

**The pack is found before the song plays.** The host scans the text of the document
for `samples('github:...')` and `samples('https://....json')` (`findPackSources`), on
open and 1.5 seconds after the last edit, and tells the webview. The webview registers
the pack at once, so its sounds can be browsed and previewed before the first play.

**The pack shows in the Browser.** The song's scope has our own `samples`
(`taggedSamples`), put after `@strudel/webaudio` in `evalScope`. It calls the real one
and adds the pack's name as the `tag` when the first argument is a name. The Browser makes
a group of every tag that starts with `github:` or `https://`.

**The pack is copied into the workspace.** `PackCache` downloads the sample map and
every file it names, six at a time, with progress in the status bar. A marker file is
written last, and only a pack that has it is used. Then the webview is told again, with
the map and the webview address of the folder. For `github:` upstream lets us answer for
a prefix (`registerSamplesPrefix('github:', ...)`): a cached pack is answered from the
workspace, any other is fetched as upstream would. An `https://` map has no such hook,
so `taggedSamples` hands the cached map to upstream itself.

**The addresses are upstream's.** Upstream's `samples()` (superdough 1.3.0) gives a map
without `_base` the folder of the map WITHOUT its trailing slash as base (`getBaseURL`),
and glues base and file name as they are. A map whose paths do not start with `/` then
asks for `.../samplessos-vocals/...` and 404s on strudel.cc. The rules are copied in
`src/shared/packs.ts` (`mapFolder`, `resolveBase`, `sampleUrl`, `packFileUrls`), and the
cache downloads exactly the addresses upstream fetches, so a pack that fails upstream
fails here too. Each file is stored at its path below the pack's folder (or below its
`_base`'s folder when that is elsewhere), and the copy of the map is written relocated
(`relocateMap`: those paths, no `_base`), played with the cache folder as base. The
template's own `samples/strudel.json` writes its paths with a leading `/`, which works at
any commit a song pins; a `_base` would name one branch.

### A map in the song with a remote base

The host cannot read this from the text: the map is code. So the question is asked when
the song runs. `taggedSamples` sends the base and the file paths of the map to the host
(`cacheFiles`). The host answers with the address of the cached folder when it holds
every one of those files, and the song gets that address as its base. Otherwise the song
plays from the network, and the host downloads the missing files for the next
evaluation. The webview waits at most 2 seconds for the answer. There is no map and no
marker to keep, because the song has the map. A file counts when it is there.

### Where the files are

A remote folder has one place in the cache, whichever way a song names it
(`cacheSegments`):

| Address | Place below `.strdltn/cache/` |
|---|---|
| `https://raw.githubusercontent.com/<user>/<repo>/<branch>/...` and every `github:` name | `github/<user>/<repo>/<branch>/...` |
| `https://<host>/<path>/` | `https/<host>/<path>/` |

So a pack loaded by name and a map with the same base share their files. The copy of a
map is kept under its own name beside them. The marker of `strudel.json` is `.complete`,
the marker of any other map is `.complete.<name>`, because two maps can sit in one
folder. The marker holds the name the song uses.

Every file is written under the name `<file>.part` and renamed when it is whole. A file
with the right name is then never half a file, also when the window was closed during a
download.

`.strdltn/` has its own `.gitignore` with `*` in it, so the cache is never committed
and the `.gitignore` of the project is not touched.

### What is not cached

- A pack with more files than `strdltn.remoteSamples.maxFiles` (default 600).
- A map where a sound names its own `_base`. Its files do not sit below one folder.
- A map with a file whose upstream address is not `https://`, or whose path below the
  cache folder is unsafe (`unsafeFile`: a full address, a leading `/` after a base that
  ends in `/`, or `..`). The map comes from the network, and such a path would put a
  file outside the cache folder.
- An address with a query, for example what `shabda:` resolves to. Its answer is made on
  request.
- Anything while `strdltn.remoteSamples.cache` is off.

All of these still play from the network. Output > `strdltn` says why a pack was not
cached.

### Size and clearing

"strdltn: Show sample pack cache size" walks `.strdltn/cache/` of every workspace
folder and shows the bytes, the number of files and the packs that are whole. "strdltn:
Clear sample pack cache" asks first, in a modal dialog with the same numbers, and then
deletes that folder. It refuses while a download runs. Open webviews are told, drop
their cached copies and register the packs again from the network. Nothing is downloaded
again at that moment. A pack comes back the next time a song that loads it is opened or
edited.

## The songs that come with it

`content/` holds what is ours and not code. The licenses are in `content/LICENSE.md`. The songs themselves are in a repository of
their own, [strdltn-demos](https://github.com/alienmind/strdltn-demos): a folder per project, with its versions of the song and a
`samples/` folder for the sounds of our own. Any song loads those over the network, on strudel.cc too
(`samples('github:alienmind/strdltn-demos/main/sea-of-souls/samples')`).

| Folder | Holds |
|---|---|
| `songs.json` | Every demo and example: name, group, title, the address of its file, and the song itself packed as in a shared link (`#~...`, `src/shared/shareLink.ts`). The demos are "On My Way to Hell", with credit to Tinnitus: the song and `-session` (the song as clips: 14 scenes by 10 parts, over the song's 176 bars), and "Sea of Souls" by AlienMind, the club mix and `-video` (with two of the examples as more sections) |
| `snippets/` | Snippets by category, one folder each |
| `strdltn.code-profile` | The VS Code profile the Welcome tab imports |

**Our copy of the songs.** `strdltn-demos` writes `songs.json` (its `build.mjs`), and `pnpm songs` takes it from there into `content/`
(`pnpm songs <folder>` from a checkout). To change a song: change it there, run its `build.mjs`, push, run `pnpm songs` here. So no
build needs the network, and the page and the extension open every song offline. What a song loads (sample packs, a firmware)
still comes from the network the first time. The Browser shows the address of the file as `source`, and Files links to the repository.

`scripts/content.mjs` puts the songs, still packed, and the snippets into `content.json`, for both
builds. `BuiltInContent` reads it when the Browser starts and `unpackContent` unpacks the songs (one that is damaged is left out and
named in the output); `builtInItems` (`src/shared/builtIn.ts`) makes the rows. A unit test gets a song with `shippedSong(name)`
(`src/test/shippedSong.ts`).
A song or snippet of the user with the same file name, or with `demo-` or a number in front of it, hides the built-in one, so a project made from the older template does
not show each twice.

**Where they are found.** In the Browser under Songs; on the web page also in the Files view, under the user's own files
(`strdltn.examples` gives the list); and with the command `strdltn.openExample`, which asks which one. No folder has to be copied or cloned.

**A song without a file.** A row opens as a copy (`songs.create`): in VS Code an untitled document in our custom editor, on the page
a draft. It plays and takes edits from every view: the views ask `isSong` in `workspace.ts`, because an unsaved song has no
`.strudel` path. On the page its tab has the title of the song. Ctrl+S (`strdltn.saveSong`) asks
where it goes and the tab goes on with the file. What needs a folder of its own (a render, a MIDI file, the pack cache) goes
through `workspace.ts`, which knows what to use when no folder is open. Measured in VS Code 1.151:

- An untitled document opens in a custom text editor and is marked as changed from the start, so VS Code asks before it closes.
- "Reopen with" another editor loses the text of an untitled document. So a switch between our two editors makes a second
  untitled document with the text and closes the first (`swap` in `src/host/vscode/tabs.ts`).
- The tab of an untitled document shows its first line, cut at 40 characters, whatever title the editor sets. The title we set
  comes back from the API (`Tab.label`), so a test of that label says nothing about the picture.
- `window.activeTextEditor` is still empty for a moment after a switch to the text editor; the tab in front is right at once.
- `workbench.action.revertAndCloseActiveEditor` closes an untitled tab without the question. It is how the old tab goes after a
  save.
- After a save the file is another document with an engine of its own: a song that played starts again there.

**The tests** open `src/test/workspace/`, a project with songs of its own, so a change to a demo does not change what they play. Its `demo.strudel` is a short version of "On My Way to Hell", only the drop. It has 8 bars in four
sections of 2 (the sub and the growl bass, then the kick, then the breakbeat, then everything with the 909 snare and hats), 7
parts and no Hydra, so a step that waits for a section waits seconds. Measurements in this document that name
`strdltn-template/`, `demo.strudel` or `demo-vanilla.strudel` were made when the songs were in a repository of their own.

Rules for what goes in:

- A file by somebody else is only copied when it has a license that allows it. Its header keeps the author and the license.
- A technique learned from somebody without a license on their code is written again as our own code, and the snippet names
  the person in `@credits`.
- A snippet or example goes in when it has been played: a function or a sound name has to exist in the pinned Strudel
  version.

## Starting audio

A webview does not start an `AudioContext` without a real click inside it. Measured in
VS Code 1.130: after a play that came from a VS Code command, `context.resume()` never
resolves and `navigator.userActivation` is false. The Chromium switch
`--autoplay-policy=no-user-gesture-required` did not change that. `initAudio()` from
superdough resolves without resuming the context, so we call `resume()` ourselves.

So `withAudio()` in the webview tries to resume for 1.5 seconds. If the context is still
suspended it shows the overlay "Click to enable audio" and remembers what was asked. The
click on the overlay is the gesture, and the remembered action runs. Play and sound
preview both go through it. This happens once per webview.

Ctrl+Enter and Alt+Enter inside the Strudel editor go through it too. They are
upstream's keymap, which calls `StrudelMirror.evaluate()` directly, and upstream only
starts the audio on a mouse click in the page (`initAudioOnFirstClick` listens for
`mousedown`). Until 0.2.0 we thought a user who types Ctrl+Enter has always clicked in
the code first. Not after a reload: the editor has the focus, Ctrl+Enter runs the song,
and the `AudioContext` stays suspended with nothing to say why. So `init()` replaces the
`evaluate` method of our `StrudelMirror` instance with our `play()`, which calls the
original through `evaluateUpstream`. Upstream's code is not changed. A key press is a
user gesture for the browser, so `resume()` is expected to succeed there and no overlay
should show. Measured by hand: after a reload, Ctrl+Enter without a
click plays, online and offline.

Not measured: whether a real key press in the native editor counts as a gesture for the
stage. The test sends commands, which is not a key press.

The click is per `AudioContext`, and a context that had it keeps playing notes started later without a gesture,
also while its webview view is hidden or the window minimized (26 minutes, "Engine" below).

## Engine

What one long-lived engine shared by the Strudel editor and the text editor needs from VS Code. Measured on
2026-12-03 in throwaway windows of VS Code 1.149.0 (Electron 43, Chrome 150) on a Windows 11 machine,
unmuted and muted at the Windows mixer (Chromium's `--mute-audio` makes every page count as silent). These facts hold
whatever happens to the prototype below.

### Hidden webview views

A probe in the Browser view (a webview view with `retainContextWhenHidden`): its own `AudioContext` with a tone, and a
scheduler like upstream's Cyclist (a tick every 50 ms, notes 200 ms ahead, a slot every 250 ms). One click started the
context, then the view was hidden for 15-40 s each way:

| Output of the page | Explorer in front | Side bar closed | Window minimized |
|---|---|---|---|
| A tone at -14 dBFS | 20 ticks/s, 0 of 161 slots dropped, worst tick 93 ms | 20/s, 0 of 121, 69 ms | 20/s, 0 of 120, 66 ms |
| Silent | 8 ticks/s, 74 dropped, worst 1012 ms | 1.1 ticks/s, 64 dropped, worst 2292 ms | 18/s, 4 dropped, worst 943 ms |

A hidden view keeps playing and keeps its timers as long as it makes sound. A silent hidden page is throttled within
about 10 s and its renderer drops to the Windows priority class Idle; an audible one stays Normal, also minimized. The
page inside the frame reports `document.visibilityState` "visible" while the view is hidden, and "hidden" only when the
window is minimized.

### Keeping a hidden engine audible

Chromium counts a page as silent below about -72 dBFS (`kSilenceThresholdDBFS` of its `AudioStreamMonitor`). In the
E1 probe with only a quiet tone: a 220 Hz or a 10 Hz tone at -66 dBFS kept 20 ticks a second and 0 dropped slots hidden
every way, priority Normal; at -80 dBFS the page was throttled like a silent one (1.1 ticks a second, 121 slots dropped
in 30 s with the side bar closed). In the real engine, a hidden stage (panel closed) playing a song of one 1-second note
every 16 cycles (15 s of true silence), two 30 s windows each: without the tone 10 and 20 scheduler ticks in 30 s, 93
and 205 slots dropped, worst tick 7.3 s late; with a 10 Hz tone at -66 dBFS straight to the destination while playing,
475 and 491 ticks, 23 and 0 slots dropped (the 23 from one stall of 2.3 s, seen once, not explained). The tone is not in the extension.

### Notes from a command

A context that had its one click plays notes started later with no gesture (`navigator.userActivation.hasBeenActive`
stays true, `isActive` false). A new `AudioContext` made in the same page without a gesture stays "suspended": the
click is per context, and keeping one context alive is what saves the click. Checked for 26 minutes (the hour was cut
short because the test's own window restore hung, not the page): one click, then every 4.3 minutes the view hidden
another way (the Explorer, the side bar closed, the window minimized, the Search view) and a note started without a
gesture. At all 6 checks the context was "running", the note played, and its clock had moved with the wall clock
(1544 s of audio time at 25.7 minutes, with the S4 tone on).

### Evaluating in a Web Worker

`@strudel/core`, `mini`, `tonal` and `transpiler` 1.2.6 evaluate `demo.strudel` with no DOM and no `AudioContext` (a
Node worker thread, bundled with esbuild) in 42 ms, once these calls are forwarded to a page: `samples`, `firmware`,
`slider` (20, as `sliderWithID`), `._scope`/`.scope` (10), `._pianoroll` (3), and Hydra's `initHydra`, `src`, `osc`,
`H` (8). A hap's value crosses `postMessage`; our labels on notes and upstream's `onTrigger` contexts (functions) do
not. One tick's query at the FINAL DROP costs 1.9 ms at p50, 3.9 ms at p95 for a 25 ms tick.

In the engine page playing the demo with its visuals, a clock in a Web Worker (a message every 25 ms) against a 25 ms
timer on the page's main thread, 20 s each:

| | Worker message, delay p50 / p95 / p99 / worst | Main-thread timer, late p50 / p95 / p99 / worst | Dropped slots |
|---|---|---|---|
| No load | 0.1 / 22 / 61 / 118 ms | 0.1 / 25 / 62 / 120 ms | 0 of 402 |
| 8 busy cores | 0.1 / 23 / 49 / 93 ms | 0.1 / 34 / 69 / 96 ms | 0 of 402 |

A worker's message is handled on the page's main thread, so it arrives as late as a timer there, and superdough makes
its Web Audio nodes on the main thread. A worker saves the query time (about 2 ms a tick) and nothing on lateness.
Upstream's `neocyclist.mjs` with `clockworker.js` cannot span webviews.

### Drawing from another page's engine

Events are not sent. A page that draws a song another page plays (a mirror) evaluates the same code itself, so the
highlight, the painters, Hydra and the inline widgets come from its own pattern, and only the engine's clock crosses:
`{ cycle, cps, at }` with `at` in `Date.now()` milliseconds, which every process of the machine shares. The engine
already posts that clock at least every 400 ms while it plays. Measured with `demo.strudel` at the FINAL DROP: 2.2-2.5
clock messages a second into the mirror, and the mirror's `now()` against the engine's at the same wall time, 30
samples: median 0.3 ms (range -5.7 to 6.3); after a switch to the text editor and back, a new mirror: median -1 ms (-7.3
to 6.3); on a machine busy with three other test windows -2 ms (-7 to 2.7) and -0.3 ms (-5.3 to 4); a second song in
the same stage page 2.3 ms (-3.3 to 6.4). The ranges include the skew of reading two pages through DevTools. What a
mirror cannot draw from its own pattern: `.scope()` reads the audio of the page, and a mirror has none (expected from
the code, not looked at).

### Prototype

Built once and not kept: the stage in
strdltn::Visuals plays the song, the Strudel editor is a mirror, one stage page is kept across songs so a window
needs one click, and the stage plays the quiet tone of "Keeping a hidden engine audible". It costs 12-53 points of a core and about 250 MB more than one
engine per tab, because the song is evaluated twice (engine and mirror).

### Engine page

With `strdltn.experimental.engineHost` set to `browser` (default `webview`) a song sounds in one page of VS Code's integrated
browser, a top-level page whose audio thread Chromium makes real-time by itself (below). The song's webview
stays the editor: it evaluates as before, for the highlight, the widgets, the queries and the clocks of the views, with
its sound off and no scheduler ticks of its own: it draws in the page's time.

| Part | What |
|---|---|
| `src/engine/` | The page: `main.ts` (`EnginePage`: commands, state, a status line), `engine.ts` (upstream's `repl` with superdough), `control.ts` (its end of the channel), `stage.ts` (Hydra and the painters, capped at 30 fps, lower on underruns through `src/webview/soundGovernor.ts`, see "Drawing"), `stageCode.ts` (Code on stage, below), `audioStart.ts` (the click overlay for a browser that wants one), `pageScope.ts` (MIDI from the webview's module), `pageAudio.ts` (the firmwares, the meters and the spectrum, below), `clockReport.ts` (the page's clock up to the host), `pageClock.ts` (the scheduler's clock and timers), `songControls.ts` (the moves of a playing song, below), `pageTakes.ts` (Record and Render, below). Built to `dist/engine.js` and `dist/engine.css`; the firmwares' worklets `dist/vibe-worklet.js` and `dist/fm1-worklet.js` are served beside it |
| `src/desktop/engineServer.ts`, `engineChannel.ts`, `engineFiles.ts` | The server: Node `http` on `127.0.0.1`, no dependency and no `vscode` import, so Node runs it as TypeScript for the gauge (`scripts/gauge/gauge.mjs`) and its unit test |
| `src/extension/enginePage.ts` | `EnginePage`, the host class of one window: the server's lifetime, the tab, the song's sounds for the page, the fallback |
| `src/extension/remoteEngine.ts` | `RemoteEngine`: what the page plays, from the webviews' reports (`remoteStep` in `src/shared/remoteEngine.ts`), and the page's clock to the song it plays |
| `src/extension/pageTakes.ts` | `PageTakes`: Record and Render of a song as commands of the page, each take numbered and mapped to its song |
| `src/extension/pageRelay.ts` | `PageRelay`: the moves of the playing song to the page, the page's reports back as the webview's, the page as a client of the MIDI bridge |
| `src/extension/engineSetup.ts` | The setting: a change stops every song and tells every webview whether it is silent |
| `src/extension/stageCode.ts` | `StageCodeHost`: what Code on stage shows (below) |
| `src/shared/engineControl.ts`, `engineRelay.ts`, `enginePage.ts`, `bytesJson.ts`, `stageCode.ts`, `takeAssembly.ts` | The messages, read from `unknown`; which messages of the webview the page takes (`pageMessageFor`); the routing, token and path rules; where the engine runs (`engineHost`) and the notification when it cannot (`noBrowserNotice`); bytes in JSON as base64; what Code on stage shows and how the marks of an evaluation follow later typing (`mapLocations`); a take's raw parts put together as a WAV. Unit tested |

What the page and the webview share, the same modules: `src/webview/engineScope.ts` (`prebakeEngine`: the song's
scope, synths, soundfonts, `github:` packs; `playNote`: a note to superdough with the duck targets), `songSounds.ts`
(`SongSounds`: the default packs, the samples folder, `samples()` with the host's cache, the packs), `songFirmware.ts`
(the firmware hosts of `vibe/` and `fm1/`, set up once per page), `songMeters.ts` (`SongMeters`: `ChainMeters`,
`LevelStream`, `SpectrumStream` and the output that feeds them), `schedulerTick.ts`,
`audioProbe.ts`, `visuals.ts`, `audioHooks.ts`, `vibe/vp.ts`, `partTags.ts` (each part through the clip launcher),
`clipLauncher.ts`, `sectionLaunch.ts` (scene launch and seek), `songPreview.ts`, `limiter.ts`, `midi.ts` (with `sound.ts`,
so the page does not load the editor), and `transpileWithMidiIn` (`src/shared/midiIn.ts`). Still double: the page's
`Stage` and the webview's StrudelMirror each have a Drawer and Hydra (the webview draws behind the code unless
"Visuals in editor" is off, the page on its own canvas only while its tab is in sight), both evaluate the song, and
`Sliders` in the page stands for upstream's `sliderWithID` of `@strudel/codemirror`. Record and Render are
`src/webview/songTakes.ts` (`SongTakes`) on `recorder.ts` in both.

The sound's streams and the firmwares (stage 3). The page runs the firmwares and the meters with the webview's own
modules (`PageAudio` in `src/engine/pageAudio.ts`). The song's sounds (`sounds` command) carry the firmware folder's
list (`scanFirmware` with the server's addresses) and the cached copies of `firmware('https://...')`; the server sends
`.wasm`, `.zip` and `.fwsc` of the workspace and, as `extra/fm1_web.wasm`, fm1-emu's wasm from global storage once the
page asked for it (`ask` `emuWasm`). A firmware's stored files come with `ask` `firmwareStore` and go up as
`firmwareStore` posts, bytes as base64 (`bytesJson.ts`). `devices`, `scopes` and `spectrum` go up as `post` reports;
a firmware's screen, 300 KB a frame at up to 30 a second while a panel shows it, goes by `POST frame?key=&values=`
with the pixels as the body, not JSON. `PageRelay` hands all of them to the owner session's `receive`, so the
Devices view, the Faders and the Rack take them as the webview's. Down, `pageMessageFor` passes `device` (a knob, a
screen on or off, a painted frame), `meters` and `spectrum` (which streams a view reads, the same gating as the
webview: Faders in sight, Racks in sight 10 a second; the page sends the Faders' frames 10 a second, not 20, because
at 20 its scheduler dropped slots on 2 cores; `?meters=` in its address changes it); when the page starts a song it gets the owner's
current wants (`Session.streams`). A silent webview reads no meters and no spectrum (`SongMeters.apply` with
`sound.here`), so the views get one stream. The page sends its firmware list again on every play (`PageAudio.toggled`),
and when another song takes the page over the first song's webview stops and its Devices view gets an empty list
(`RemoteEngine.overtaken`). The page keeps the copies of a song it played before, so it lists only those the code that
plays can use (`devicesOf` in `src/shared/devices.ts`). A
silent webview's inline `._scope()`, `._tscope()`, `._fscope()` and `._spectrum()` draw the words "audio in the engine
page" on their canvas, at most every 500 ms (`src/webview/silentScopes.ts`): feeding them the page's analyser frames
would cross three processes at 60 a second per widget. The stage's full-page `.scope()` reads the page's own.

Record and Render (stage 4). The session asks its webview as in webview mode; the silent webview only plays the song
(Render: stop, then play), and `PageTakes` (`src/extension/pageTakes.ts`) makes the page's command of it: `record`
once the page plays that song, and `render` with the code in place of the `play` the webview's evaluation would send.
The page runs the webview's own `SongTakes`: Render plays the song once from cycle 0 with the speakers off and the
haps past its length filtered out, as in the webview (an offline render misses most notes). The file comes back as raw POSTs, not base64 JSON: `POST take?take=<n>&part=<i>` with about 1 MB of 16-bit
samples each (262144 frames, `pcmParts` in `src/shared/wav.ts`, read from the recorder's blocks as they are sent, so
the end of a long take costs no long task on the page's main thread), then `POST take?take=<n>&done=1&kind=&frames=
&rate=&peak=&seconds=`; the server puts the WAV together (`TakeAssembly`: parts in order, at most 512 MB, every frame
there) and the host hands it to the take's song as the webview's `audio` message, which writes the `.wav` and `.mp3`.
A take has a number (from the clock, so a page still sending a take of the window before a reload is not taken for a
new one) that maps it to its song: a recording ends when the page's song stops, also when another song takes the page
over, and is written next to the song it was made of. A render cut off that way ends without a file, as Cancel ends it
(`SongTakes.stopped`: its own look at the scheduler, every 100 ms, misses a stop that a play follows at once). A failed take comes back as a `take` report with its reason; a
render that ends stops the song's silent webview too. MIDI render (`.mid`) needs no audio: it queries the silent
webview's own evaluation, as in webview mode.

The cost of one POST a frame, measured on 2026-12-04 (a Node test of the server and a client, unpinned, Core Ultra 7
258V): 20 reports a second of a 12-part Faders frame cost the server 0.6 percent of a core above idle (0.89 against
0.31) and Node's fetch on the client side 2.7. So each frame is its own POST; batching or a long-lived stream was not
needed. What costs is reading the meters on the page's main thread, not sending them.

Code on stage (`strdltn.stage.showCode`, default off; the second chip of the library view's row). The page
makes the copy with upstream's `initEditor` of `@strudel/codemirror`, the editor's own setup, made read-only, so the
language, theme, flash and mini-notation highlight are the editor's. `StageCodeHost` sends a `code` command, at most
every 50 ms: the text of the song in front (`MixerView.front`, else the one playing) with `\n` line ends, its
selection (the Strudel editor's `caret`, or a native editor's selection), theme and font from `strdltn.editor.*`,
whether the page plays that song, and its error. The page diffs the text against what it shows (`changesFromDiff`),
so the marks move with typing; after its own evaluation it maps the transpiler's mini locations onto the shown text
(`mapLocations`), flashes, and lights the notes on the Drawer's frame from its own haps on its own clock (the Stage's
`highlight` hook). Ctrl and the wheel or `+`/`-` size the code (kept in the page's localStorage), `c` posts
`showCode`, which the host writes as the user setting. Only the Strudel text, not the Arrangement or the Session.
Importing `@strudel/codemirror` took `dist/engine.js` from 1.6 to 3.5 MB (its autocomplete data and key maps come
along).

Moves of a playing song (stage 2). `Session.post` tells `SessionHost.onPost` every message it sends a song's webview;
for the song the page plays, `pageMessageFor` picks those that change the song without an evaluation (`seek`,
`launch`, `launchClip`, `limiter`, `preview`, `midiMonitor`) and they go down as a `relay` command. The page runs them
with the webview's modules on its own scheduler (`SongControls`) and posts back what the webview would (`jump`,
`clipLaunches`), which `PageRelay` hands to the owner session's `receive` as if its webview had sent it. A clip launch
lands on the bar the page chose: its answer is that bar, and the webview gets the launch again with `at`, so the
highlight follows the same bar; a scene launch and a seek move the page's timeline, which the webview follows by the
clock. A slider moved live (a widget, a fader, a Rack knob, a macro, a MIDI knob through its pickup) is a `sliderLive`
of the webview with the slider's id (`slider_<offset>` of the evaluated code), passed to the page's `Sliders`. MIDI: the
page runs `src/webview/midi.ts` as one more client of the MIDI bridge (`strdltn-engine-page`), so `.midi()` notes leave on
the page's clock and `midin()`, `midikeys()` and `.midiin()` reach the page; the silent webview sends no notes. The
limiter's state goes with every play. Checked by `src/test/m0/enginePageMoves.ts` inside the `enginePage` step, from
what the page reports (`moves` of its state).

The clock. The page posts `{ cycle, cps, at }` (`clock` report, `src/engine/clockReport.ts`) on start, after each
evaluation or move, and every 400 ms while it plays. The host gives it to the views (`onClock`, as the webview's was) and
to the song's webview as `engineClock`. The silent webview's Cyclist runs no ticks (`SongClock` in
`src/webview/songClock.ts`: its timers do nothing while silent) and its `now()` is `cycleAt` of the page's clock: the
highlight, the painters, the inline widgets and the bar counter are in the time that is heard. Before the first clock
of a play its own clock stands in (a few tens of ms on a warm page, about 1.5 s on the first play).

Visuals in editor (`strdltn.visuals.inEditor`, default off, because on slower hardware its drawing broke the sound up): the chip "Visuals in editor" under the search of the library
view (`src/browser/viewToggles.ts`, the setting's host side `src/extension/viewToggles.ts`, the list in
`src/shared/viewToggles.ts`) writes the user setting, and every song webview takes it with its other settings at once
(`visualsGate`: off, the frame loop of the painters, the highlight and the Drawer is paused and Hydra's loop is closed).
The same in both engine hosts. While it is off each inline widget shows "visuals are off - click to show them"
(`src/webview/visualsNote.ts`), and a click on it turns the setting on (`showVisuals`); the highlight is cleared and the
full-page canvases are hidden, so nothing stays on its last frame. The engine page's stage does not read it: its tab draws only while it is in sight.

Transport: Server-Sent Events from the host to the page (`/<token>/events`, one command per event, each with an id),
`POST /<token>/report` back with the answer to an id or the page's state, and `POST /<token>/ask` for a question of the
page answered in the response (`cacheFiles`: the cached copy of a remote base). Not a WebSocket: Node has no WebSocket
server and the bundle has no dependency for one. A command and its answer took 0.8 to 1.7 ms (5 round trips, in the
integration test, muted, all cores). Commands: `play`, `stop`, `state`, `ping`, `measure`, `sounds`,
`relay`, `code`, `record`, `render`.

Security: the server listens on `127.0.0.1` only, answers a request only when its `Host` is the server's loopback name
and its `Origin`, if any, is the server (a page of another site behind a DNS name gets 403), and only below a token of
24 random bytes as the first segment of every path (`/<token>/engine.js`, a constant-time compare); without it, 404,
also for the page itself. Workspace files are served only below the workspace folders and only sounds and `.json`
maps (`readFilePath`). The page sends no referrer, so the token does not leave with a request for a sample. The port
and token are kept in the workspace's state: after a window reload VS Code restores the browser tab at its old address,
and the page's event stream finds the new server there (expected, not tested; EP6). Each window has its own server,
port and token.

Lifecycle:

- Play: a webview that evaluated well while playing sends its code (`evaluated` with `code`), its state report then
  says it plays, and `RemoteEngine` sends `play`; another song takes over with `stop` first; an evaluation error sends
  nothing. Before the first play `EnginePage` opens the page if no page is connected, waits for its boot (the default
  sounds, about 1 s), and sends the song's `sounds` (its samples folder and packs, the cached ones as addresses of the
  server) when they differ from the last.
- The tab: `workbench.action.browser.open` with the URL, in the active group (the song's), then
  `workbench.action.keepEditor` (a preview tab would be replaced by the next file opened with one click), then the song
  is revealed again. The command has no option to open in the background; the song takes the focus back at once. The
  page plays on hidden behind the song. `openToSide` was not chosen: it splits the editor area and
  locks the new group. The tab is found by its label, `strdltn engine`, the page's title: the browser tab has no input
  type of its own.
- A mode switch (`strdltn.toggleMode`, the Strudel editor to VS Code's text editor or back): the view that closes does
  not stop the page. For up to 4 s `RemoteEngine` looks for another view of the song (another ready session, or a text
  editor of it, whose stage `SongSessions.play` starts) and plays it; its evaluation takes the page over without a
  stop, so the page goes on at its cycle and the new view's mirror follows the page's clock. A view that loads while
  another view of its song plays in the page (the Strudel editor opened while the text editor's stage plays) plays
  too and takes it over the same way. With no other view within 4 s, the song stops. In `webview` mode a switch still
  stops the sound.
- A page that connects again while the host plays nothing (a window reloaded faster than the page's 3 s grace) is
  told to stop.
- The page closed while a song plays: its event stream ends; 2.5 s later, with no page back, the song stops
  (`Session.stop`) and the next Play opens a page again. The page stops its own song when its stream breaks (a reload,
  VS Code closed, the extension deactivated), so nothing plays on without a way to stop it.
- Fallback: without the command (VS Code for the Web, a version before 1.109, a Code - OSS build without the
  browser), or in a remote window (the extension host's 127.0.0.1 is not the desktop's; port forwarding not built), the
  songs play in their webviews. Whether the browser exists is decided by `workbench.action.browser.open` being among
  the commands, never by the app's name or version; a first play waits for that look. When the command is there but
  throws, or no page connects within 30 s (a build with the browser turned off, a page that cannot reach 127.0.0.1),
  the window falls back too (`failed`), and the user's next change of the setting tries the browser again. A
  notification says so once per window, with the case and an "Open Settings" button (`noBrowserNotice`; the version
  only picks the advice: "update" below 1.109, "a build without it" from 1.109 on); Output > strdltn has the line
  too. 1.109 is the release that brought the integrated browser by its release notes, read and not tried on a
  build (the oldest build tried is 1.149).
- A silent webview needs no AudioContext: its Cyclist's clock is `performance.now()` (`getTime` in
  `src/webview/main.ts`) and it follows the page's clock (above), so Play asks for no click.
- `strdltn.engine.highPriority` does nothing in browser mode (`AudioThread`'s `elsewhere`).
- `strdltn: Measure audio` measures in the page when the page plays the song; the report names `strdltn.experimental.engineHost`.
  After a Play from a stopped song the song's webview starts its scheduler before the page takes the song over, so the
  host waits up to 30 s for the page to own the song before it picks where to measure. Measured in that silent webview,
  whose context never runs, the bars never ended (EP31 on slower hardware, 2026-12-05).
- `strdltn: Performance check` in browser mode: the audio thread row is the page's (`ok` when Chromium named it
  `Realtime AudioWorklet thread`, with its level; `warn` for a frame's `Semi-Realtime` one); the main thread row shows
  the level the thread list reads for the main thread of the same renderer (`pageAudioThread` in
  `src/shared/engineThreads.ts`; on Linux it is often `SCHED_IDLE nice 0`, a `warn`, as below normal on Windows), that
  strdltn does not raise it and that Measure audio counts the slots it drops; the output buffer and underruns rows read the
  page's state (`playbackStats.underrunEvents`, `baseLatency`, `outputLatency`; `enginePerf`).
- The page's governor (`SoundGovernor` given the scheduler) counts the slots the scheduler drops as trouble, as it
  counts underruns: the page's audio thread does not underrun on a busy machine, its scheduler drops slots instead.
  `?drops=0` in the page's address turns that off, for a measurement.

Checked by the integration step `enginePage` (`src/test/m0/enginePage.ts`, muted, about 24 s, not in the smoke list
for that): the page opens behind the song, plays `examples/12-video.strudel`, the
AudioContext is `running`, the cycle advances, the audio thread is the `Realtime AudioWorklet thread`, the webview asks
for no click, a second song with workspace samples takes the page over and its files come from the server, a live edit
updates the page, an evaluation error leaves it playing, Stop stops it, closing the tab stops the song and Play opens
it again, and setting `webview` stops it. Stage 3 (`src/test/m0/enginePageAudio.ts`): a song with OBERVAVE plays in
the page and the Devices view lists it, its screen comes up the binary route, the Faders get frames with real peaks,
the Rack a part's spectrum, and Code on stage shows the song, marks its notes, draws them lit (outlines in its DOM)
with the page in front, hides with the setting off and comes back. Stage 4 (`src/test/m0/enginePageTakes.ts`,
`enginePageSwitch.ts`): Record writes a take of about its length, Render plays in the page and writes the song, its
tail and the pre-roll (5.86 s for 2 cycles at 0.5 cps) and the song stops after it, Render .mid works, a recording
ends when another song takes the page over and lands next to its own song, a render cut off by another song writes no
file, a scene launched lands on its section, and the song plays on in the page across
a switch to the text editor and back, its cycle advancing. The step opens the page with `drops=0`: muted, the hidden
page's timers run once a second and its scheduler drops most slots, which the governor would answer by slowing the
meters to a frame every 600 ms. On 2026-12-04 the step passed 45 of 47 there; the two that fail ("the song's
pack plays from the cache", "the page loads workspace sample files") fail the same way without the engine page: the `github:` pack's files are asked for at `.../main/samplessos-vocals/...`, without a slash. In this muted test, with the page out of sight, the
Faders got about 3 frames in 6 s instead of 120; Chromium's timer throttling of a hidden page that is not audible is
the likely cause, not proven.

Measured on 2026-12-04, VS Code 1.149.0 from `.vscode-test/`, Core Ultra 7 258V, the integration test's audio step as
the gauge (`STRDLTN_TEST_ONLY=audio`, `STRDLTN_AUDIO_SONG=.strdltn/demo-vanilla.strudel`, `STRDLTN_AUDIO_BARS=64`,
`--audible`, the Faders shown), VS Code started under `start /affinity`. Underruns are `AudioContext.playbackStats`
events; dropped slots and skipped notes as the probe reports them, in the page that plays. CPU is percent of one core
and private memory of every process of that VS Code, one 15 s window about 45 s after the audio step began, read by a
PowerShell sampler not pinned. One run each unless said.

| Run | Cores | Underruns | Dropped slots | Skipped | CPU % | Private MB |
|---|---|---|---|---|---|---|
| `browser` | `C0` (2 E-cores) | 0, 0, 0 | 355, 348, 302 | 280, 240, 219 | 193, 193, 193 | 2911, 2825, 2938 |
| `browser`, `strdltn.visuals.frameRate` 15 | `C0` | 0 | 334 | 239 | 194 | 2923 |
| `browser` | all | 0 | 0 | 0 | 119 | 2268 |
| `webview` with the audio helper (today's reference) | `C0` | 0 | 3 | 10 | 192 | 2123 |

The page keeps the sound whole on two E-cores, but its scheduler drops slots there, about 5 a bar, and so skips notes:
the two cores are full (193 of 200), and the page's main thread, where the scheduler runs, is at Normal like every other
renderer, while the helper of the reference raises the webview's main thread to Highest. On `C0` with `browser` the
other renderers (the silent song webview with its own scheduler and visuals, the workbench, the Faders) took 80-86, the
engine page renderer 39-51 (its `Realtime AudioWorklet thread` 22-31, its main thread about 10), and VS Code's main
process 39-45. The frame rate of the webview's visuals does not change it. Unpinned, 0 of everything. Memory: the page
adds about 400 MB, so `browser` used 2.8-2.9 GB on `C0` against 2.1 GB for `webview`.

Found with the page in the integrated browser: the main process's 40 percent came
from the test window's fresh profile, whose first minutes download the firmware hub's pictures, each of which made the
Browser post its whole list; after a 90 s settle stage 1 dropped 22 and 42 slots. The page's scheduler now runs 0.1 s
ahead of its audio clock (`src/engine/pageClock.ts`, `DEFAULT_TIMING` in `src/shared/pageTiming.ts`; `?lead=` in the
page's address, `STRDLTN_ENGINE_QUERY` for the test window, changes it), which took it to 0-16 dropped slots on `C0` (the webview with the helper: 18):
each note is queued 0.1 s earlier and an edit is heard 0.1 s later. The gauge's `STRDLTN_AUDIO_WAIT` waits before
Play, and the audio step records the page's state (`enginePageState`).

## The stage

The stage plays in strdltn::Visuals, a webview view in the bottom panel next to
strdltn::Faders and strdltn::Devices (`VisualsView`, `src/extension/visuals.ts`). It used to
open as an editor tab in a group split off under the code (`workbench.action.newGroupBelow`),
but a panel of visuals is out of place among the editors. A Session takes a
`SessionSurface`, which an editor tab (`WebviewPanel`) is and a lease of the Visuals view
(`VisualsSurface`) also is: disposing the lease ends that stage, not the view. One view, so
one stage at a time: playing another native file takes the view over and the stage before
stops. The view keeps its page while another panel tab is in front
(`retainContextWhenHidden`), so the song keeps playing. Showing the view for the first time
takes the focus; `openStage` gives it back to the code with `showTextDocument`. A second play
while this runs waits for the same stage instead of opening another.

## One engine per song

In webview mode (`strdltn.experimental.engineHost` = `webview`, the default) every Strudel editor tab and the stage
run an engine of their own, so one song could play in two of them. The rules, with the pure decisions in
`src/shared/oneEngine.ts` (unit tests beside it) and the queries in `SongSessions`:

- **A stage that ends empties its page.** A `VisualsSurface` lease that is released while the view lives sets the
  view's HTML to a line of text (`VisualsView.silence`), and the page's engine goes with it. Before, the lease ended
  (the Strudel editor of the same song opened, `strdltn.toggleMode`) and its Session was gone, but the page kept
  playing in strdltn::Visuals with nothing that could reach it: Stop, closing the song and switching views did not
  stop it, only a window reload did.
- **A song that starts in one engine stops in the others** (`rivalsOf`, called from the host's `onState`): a state
  report that says started stops every other engine of the same song, with a line `[engines] ...` in Output > strdltn.
  It acts on the report, so the other engine stops one evaluation later, not before.
- **A mode switch stops the song.** The Strudel editor opening ends the stage; the stage is only opened by a Play in
  the text editor. The new tab plays on Ctrl+Enter. That is webview mode; with the engine page the song plays on across the switch ("Engine page", Lifecycle).
- **Stop reaches the song wherever it plays** (`stopTargets`): every engine that plays the song in front, else every
  engine of the song heard where the user was last. Music Controls' Stop and `strdltn.stopAll` stop every engine of
  the window, with a clip take and the previews.
- **The last tab of a song closing stops its stage** (`stagesWithoutTab`), read 500 ms after the tabs change because a
  mode switch closes and opens the song's tab.
- **The safety net:** `VisualsView` listens to its page whoever owns it. A page that reports started or posts its
  clock while no stage holds the view is emptied, with one Output line. A message that was on its way from a page just
  emptied (within 1 s) does not count.

In browser mode the webviews are silent and the page plays one song (`remoteStep`); the same rules stop the silent
engines, and a stopped owner stops the page.

Checked by the integration step `oneEngine` (`src/test/m0/oneEngine.ts`, in the smoke suite): play in Text mode,
switch to the Strudel editor, play, Stop, then the stage again and every tab of the song closed; after each it lists
the engines that play the song, counting the Visuals page when no stage owns it and it still runs
(`api.visualsPage()`). Before the fix (measured on 1.149.0, `f4bd896`) the Visuals page played on with no owner after
the switch, beside the Strudel editor after its play, and after Stop; after the fix nothing plays after the switch,
the Strudel editor alone after its play, nothing after Stop and after the song's tabs closed. The same step reads the
Text mode's CodeLens (OE5).

**Buttons in Text mode.** VS Code's text editor has no strip: its title bar has Play or Stop in one place and a submenu with the views,
the sections and the folds (`strdltn.views` in `package.json`). The Strudel editor's margin has M, S, C and the clip button on a part's lines; VS Code's
text editor cannot put a clickable button in the margin, so it shows only what is on, as decorations: M of a muted
part, S of a soloed one, C of a mapped slider, with the actions in the hover (`KnobLearn`), and a CodeLens above each part's first line with Mute, Solo and the part's
piano roll or step sequencer (`PartLenses`, `src/extension/partLenses.ts`, from `lineActionMap`). The clip editor is a
popup over the Strudel editor's page, so its lens switches the tab to the Strudel editor first, which stops a song
that plays in the stage. Not the same: the inline widgets (sliders, scopes, piano roll visuals) need the page;
the part's fold is VS Code's own fold arrow.

## Typing `//` over a selection

In the Strudel editor, `//` typed over a selection comments the selected lines with
`// `, and the same keys on lines that all start with `// ` take that off again. The
rule is `toggleComment` in `src/shared/comment.ts`, with its cases in
`comment.test.ts`: the comment goes at the indentation the lines share, empty lines are
left alone, a selection that ends at the start of a line does not take that line, and
only the exact `// ` is removed, so `//x` written by hand stays.

The keys are caught by a CodeMirror `inputHandler` at `Prec.highest`, added with
`StateEffect.appendConfig` like our change listener. The first `/` over a selection is
held back. A second `/` makes the comment. Any other key types the held `/` and then
that key, over the selection, as if nothing had been held. A pause of half a second types the
held `/`, unless the selection moved since. Without a selection `/` is an ordinary key.

The native editor is not changed: VS Code already does the same with Ctrl+/ (the
`lineComment` of `language-configuration.json`), and catching typed keys in a text
editor would need the `type` command, which slows every key press of every editor.
Measured by hand: comment, uncomment, and a single `/` that replaces
the selection. The test sends commands and cannot type, so it does not cover this.

In the stage the code is hidden, so what the code would show inline is laid out as rows
in two groups: **Sliders**, then **Visuals**. Each row has a label on the left and the
slider or the canvas on the right.

### Visuals

Inline widgets (`._scope()`, `._pianoroll()`) draw on a canvas they look up by id and
create only when it is missing. Upstream then gives that canvas to CodeMirror. So:

1. Before the code runs, we transpile it ourselves with the same options, get the
   widget ids with `getWidgetID`, and put a canvas with that id in each row. A canvas
   that is already there is kept, so an update does not flash.
2. After the code runs, we clear CodeMirror's widget decorations with `updateWidgets`
   and move each canvas back to its row.

Step 2 must clear the decorations first. Moving a canvas out while CodeMirror still owns
it does not hold.

### Sliders

The transpiler reports every `slider(value, min, max, step)` with the position of its
first argument. Upstream keeps the value of a slider under the id `slider_<position>`
and listens for a window message `cm-slider` to change it.

The sliders are the faders of the Mixer, in both modes; the stage has no slider rows.
After each evaluation the page keeps the sliders it reported (`liveSliders`), with their
ids, and moves their positions with `ChangeSet.mapPos` on every change of the text. A
fader sends `sliderValue {index, from, value}` through the host, and the page does what
the inline slider does: it posts `cm-slider`, so the sound changes at once, and writes
the number into the code 150 ms after the last move. The page writes it, not the host,
because upstream's inline slider in the Strudel editor keeps the text of its number and
replaces that many characters on its next drag; the page tells that widget the new text
in the same step. `from` is missing when the host cannot parse the code at that moment
(half typed); then the slider is found by its index. A slider typed since the last
evaluation has no id, so only its number in the code changes. With no engine open on
the song, the Mixer writes the number itself.

### Labels

A label has to say which part of the song a row belongs to, and the language has no
name for that. `src/shared/context.ts` works one out from the code around the widget.
It is guessing by rule. The rules are written at the top of that file in the order they
are tried, and every label carries the name of the rule that gave it, which the stage
shows as a tooltip.

For a visual: the name of the pattern (`$kick:` or `kick:`), else the name of a
variable, else the comment right above the expression, else the start of the code.

For a slider: the variable it is assigned to (`const KICK_VOL = slider(...)` gives
"kick vol"), else the property it is the value of, else the call it is an argument of
(`.lpf(slider(...))` gives "lpf", with the name of the pattern in front when there is
one), else a comment, else the line.

A comment only counts when it reads as words: a banner drawn with characters, a ruler
of dashes and a `@field` line are skipped.

To tune a rule, add the code that got a wrong label to `src/shared/context.test.ts`
first, then change `context.ts`. `pnpm test:unit` runs the cases.
## Firmware

A VIBE FM firmware from thefirmwarehub.com plays through one instrument, `vibefm1`, with the firmware after the colon:
`note("c2 eb2").s("vibefm1:obervave")`. A firmware is one
`.wasm`, built from its own C source with the VIBE FM SDK. The same file runs in the VIBE FM VST plugin, the hub's
browser Playground and the VIBE FM hardware. We host it ourselves in the webview, so it needs no MIDI and works in
Codespaces.

**Where firmwares come from.** `scanFirmware` reads the folder named by `strdltn.firmwareFolder` (default
`firmware`), found the same way as the samples folder: beside the song or in a parent folder. Two layouts:
`<id>.wasm` with `<id>.json` beside it (the SDK repo's `firmwares/`), or `<id>/*.wasm` with `firmware.json` (an
unzipped package from the hub). The json gives name, author, version and license. The `.wasm` goes to the webview
as an `asWebviewUri` address, like a sample. A watcher sends the list again when the folder changes.

**The instrument.** superdough knows one sound, `vibefm1`: the firmware host. Mini-notation turns `vibefm1:obervave`
into `{ s: 'vibefm1', n: 'obervave' }` (checked with `@strudel/mini` 1.2.6, also for ids with `-` and `.`), and the
trigger picks the firmware from `n` on every hap. So the firmware is a pattern value: `s("vibefm1:<obervave sloop>")`
changes it per cycle. A number picks by position in the folder and wraps, as `bd:3` does for samples; no `n` is the
first one. An id that is not in the folder logs one error with the ids there are. The Browser shows each firmware
in Plugins > FM-1 Synths, see "FM-1 Synths" below.

The catch: a later `.n()` replaces the firmware. `s("vibefm1:obervave").n("0 2").scale("c2:minor")` ends up with
`n` gone, and then plays the first firmware. Put `n(...).scale(...)` first, or use `note`. The first time `vibefm1`
plays, every firmware of the folder is compiled, so a switch does not wait for a download. A firmware starts running
only with its first note, because a running one costs CPU even when silent.

**The host.** `VibeCore` is written from the SDK's Apache-2.0 headers and `sdk/src/vibe_sdk.c`. The SDK's browser
emulator (`emulator/`) is closed, all rights reserved, and nothing comes from it. The contract we use:

| Part | What |
|---|---|
| Imports, module `env` | `vibe_host_log(ptr, len)`, `vibe_host_request(what)` (ignored), `vibe_host_store(op, name, nameLen, data, len)` |
| Store ops | 0 read, 1 write, 2 size, 3 delete, 4 list (names, one per line), 5 read at the offset in the first 4 bytes. Kept in memory. 6 and up (media) answer -1 |
| Start | `vibe_sdk_version()` must be 1 to 8 (it is the host protocol, 7 in SDK 27), then `vibe_wasm_init(sampleRate)` |
| Audio | `vibe_wasm_io()` points at four float buffers of 256 frames: in, out L, out R, in 2. `vibe_wasm_audio(frames, 0)` fills out L and R. `frames` may be 1 to 256 |
| Events | `vibe_wasm_event(type, id, down, value, midi)`. We send type 5 (MIDI, the three bytes packed little-endian in `midi`), 8 (transport: id 0 play, id 1 tempo) and 10 (parameter) |
| Parameters | `vibe_wasm_param_count/info/value/set`. The info is a struct on wasm32: id, name (pointers), min, max, def (floats), unit (pointer), steps |
| Position | `vibe_wasm_transport()` points at a table we fill before every block: has, playing, bpm, time signature, beat (quarter notes), bar start |

`VibeCore.render` cuts a block at every queued event, so a note starts on its own frame. That is what the SDK asks a
host to do. It also remembers which notes are on, so that `stop()` can end them: a firmware does not have to know CC
123.

**In the webview.** One `AudioWorkletNode` runs one firmware on one orbit. superdough's `onTrigger` for a firmware
returns nothing, and superdough then skips the hap's own effects chain. The hap only sends a note on at
`round(t * sampleRate)` and a note off at the end of its duration, in context frames. The node is connected to the
orbit's `summingNode`. So the orbit's filter (`djf`) and ducking apply, a hap's own effects (`room`, `delay`, `lpf`,
`pan`, `gain`) do not. `note`, `n` with `scale`, `freq`, `velocity` and `midichan` (the track of a firmware with
tracks) are read. The compiled `WebAssembly.Module` is passed to the worklet in `processorOptions`.

**Firmwares from an address.** `firmware(...)` in a song adds firmwares next to the folder's, the way `samples()` adds
sounds: `firmware('https://.../obervave.wasm')` (the id is the file name, without a `-vibe` ending) or
`firmware({ obervave: 'https://...', boom: 'https://...zip' })`. A folder firmware of the same id wins. The file is
fetched by the webview on the first note, so the server must send CORS headers. `raw.githubusercontent.com` does
(`access-control-allow-origin: *`, checked). The first 4 bytes decide what it is: `\0asm` is used as it is, `PK` is a
package zip from the hub, unpacked with `fflate` 0.8.2 (MIT), first `.wasm` that is not `.aot.wasm`. Anything else
fails once, with a message, and is not fetched again. A `.fwsc` gets its own message.

**The cache of firmwares from an address.** Like the sample packs. After an edit (with the same 1.5 s pause) and when a
song opens, the host finds the addresses of its `firmware(...)` calls (`findFirmwareUrls`: both forms, over several
lines, not in `//` comments), downloads each one with Node into
`.strdltn/cache/firmware/<first 16 hex digits of the address' SHA-256>/<file name>`, and writes `.complete` with the
address last. The file is kept as it came, `.wasm` or `.zip`. The host sends the webview a map from address to the
`asWebviewUri` of each copy (`firmwareCache`). The webview loads a firmware from its copy when the map has one, and from
the address otherwise, also when the copy is gone. Because the host downloads, a server without CORS headers works
once the copy is there. A firmware already running keeps its module; the copy is used from the next load.

**Programs.** `.progNum(n)` sends a MIDI program change on the hap's channel before its note, only when the program of
that channel changes, because a program change reloads a sound. In OBERVAVE (`trk_load`, `prog_get` in its source)
programs 0 to 63 are its 64 factory sounds in the order of `FACTORY` in `obv_patches.h`, 64 to 69 drums and keys, the
rest INIT, unless the user saved over them.

**Channels.** `midichan` reaches the firmware, but what a channel means is the firmware's business. OBERVAVE plays its
selected track on every channel while its MIDI setting is OMNI, which is its default (`set.midi_ch` 0). Only with a
channel set on its GLOBAL page do the next three channels play tracks B to D. To get separate sounds from one firmware,
use another orbit: each orbit runs its own copy.

**Clock.** With each note and on play and stop, the page sends the scheduler's cycle at the current context frame and
its cps. The worklet turns that into the firmware's position: one cycle is a bar of four quarter notes, so the tempo
is `cps * 240` BPM. The tempo also goes out as a `VIBE_EV_TRANSPORT` tempo event whenever it changes: OBERVAVE's arp
and sequencer take their tempo only from that event, and read the position from the table (its `main.c`). On stop the page empties the firmware's queue, ends its notes and sends "play off".

**Display and controls.** Read from the SDK headers and `sdk/src/vibe_sdk.c`, SDK 28 (repo commit
`c6c4355`, 2026-11-20). Not run yet.

| Part | What |
|---|---|
| Display | `vibe_wasm_draw()` runs the firmware's `vibe_on_draw` and returns a pointer into wasm memory: 480 x 320 RGB565, row by row, the whole picture every call. 307,200 bytes a frame, so 30 frames a second is 9.2 MB a second. The SDK keeps no changed rectangle: a host that wants one compares frames itself |
| Stage | SDK 23, optional. `vibe_wasm_stage_info()` says if the firmware wants a second, bigger picture (480 x 270 to 1280 x 720, RGB565). `vibe_wasm_stage_draw()` paints it, at most 60 times a second and only while shown. Clicks come as `VIBE_EV_STAGE` (19), `value = y * 4096 + x` |
| Thread | The SDK calls drawing "the host's drawing thread", never inside `vibe_on_audio`. In our worklet the instance has one thread, so `vibe_wasm_draw` would run between two audio blocks and take time from them. The SDK asks a firmware to keep its drawing short; how long OBERVAVE takes is not measured |
| Encoders | `VIBE_EV_ENCODER` (4). id `VE_1`..`VE_4`, `VE_A`, `VE_B`, `VE_DATA` (0 to 6), a device's extras `VE_X1` (16) and up. `value` is the turn in detents, plus is clockwise, may be fractional. So a mouse wheel or a drag maps to it directly |
| Buttons | `VIBE_EV_BUTTON` (3). id from `enum vibe_button`: F1-F6 under the display (0 to 5), SHIFT, OCT-, OCT+, ENTER, K1-K6, RETURN, HOME, LEFT, MENU, RIGHT, REC, STOP, PLAY, DATA push (24). Only `down` matters, `value` is always 0. Extras from `VB_X1` (64) |
| Pads, keys, faders | `VIBE_EV_PAD` (1, id 0..15, value velocity), `VIBE_EV_KEY` (2, id 0..24, key 0 the lowest C), `VIBE_EV_FADER` (17, id 0..15, value 0..1 absolute) |
| Touch | `VIBE_EV_TOUCH` (16), SDK 18. id 0 down, 1 move, 2 up; `down` 1 while held; `value = y * 512 + x` in display pixels. Only for a firmware of the VIBE FM layout that opted in (`vf_clicks(1)`). Below y 282 is the row of soft keys F1-F6, which is not touch; on the knob columns (y 40 to 282) a drag turns the knob |
| Lights and labels | `vibe_wasm_leds()`, `vibe_wasm_pad_leds()` (SDK 20) and `vibe_wasm_labels()` (`VB_COUNT` x 8 characters) point at tables the panel can read to draw the buttons |

**The relay of the display.** Measured on 2026-11-21, desktop VS Code 1.147 on Windows 11, with a prototype
extension in `tmp/` (deleted once written here). A worklet ran OBERVAVE (`vibe_wasm_audio` every block, notes every
250 ms) and called `vibe_wasm_draw` at the asked rate. The frame went to the page through the worklet's port
(transferred), from the page to the host with `postMessage`, and from the host to a webview view in the side bar, which
painted it on a canvas. Six seconds a mode. Latency is from the page's send to the view's `message` event.

| Mode | Frames a second arrived | Latency p50 / p95 / max | Notes |
|---|---|---|---|
| Whole frame, `Uint8Array`, 30 a second | 28.9 (all 171 sent) | 4.0 / 5.1 / 13 ms | 8.8 MB a second |
| Whole frame, `Uint8Array`, 60 a second | 62.5 (all 375) | 3.9 / 5.7 / 19 ms | |
| Whole frame, `Uint8Array`, 120 a second | 125 (all 751) | 3.8 / 6.1 / 16 ms | 38 MB a second, as four panels at 30 |
| Whole frame, base64 string, 30 a second | 28.9 (all) | 5.9 / 7.3 / 10 ms | Encoding cost about 1 ms a frame in the page, decoding 1.3 ms in the view |
| One changed rectangle, 30 a second | all | 3.4 / 4.3 / 5 ms | Still 73% of the bytes: the level meter at the top right and the line at the bottom change together, so one box covers most of the screen. Finding the box cost 0.2 ms a frame |
| One changed rectangle, 60 a second | all but 5 unchanged frames | 2.8 / 4.0 / 17 ms | 36% of the bytes |

A `Uint8Array` arrives as a `Uint8Array` in the host and in the view, so `postMessage` carries binary without base64.
`vibe_wasm_draw` of OBERVAVE took 0.05 to 0.08 ms on the page's thread and in the worklet: nothing next to the
2.7 ms of a 128-frame block. Converting RGB565 to RGBA and `putImageData` cost 0.5 ms a frame in the view. So on
desktop: whole frames as `Uint8Array`, no base64, no rectangles; skip a frame only when it is the same as the last.

The same prototype in a Codespace, on 2026-11-21: VS Code 1.147 in the browser (`uiKind` web, `remoteName` codespaces),
the extension host in the Codespace, both webviews in the user's browser, so every frame crossed the network
twice. One run, on a home connection:

| Mode | Sent | Arrived at | Latency p50 / p95 |
|---|---|---|---|
| Whole frame, 30 a second | 173 | 15 a second | 3.6 / 5.4 s |
| One changed rectangle, 30 a second | 173 | 19.9 a second | 4.7 / 6.6 s |
| Whole frame, 60 a second | 375 | 12.1 a second | 18 / 29 s |

The relay carried about 4 MB a second, and nothing pushed back: the frames queued and the delay grew for as long as
the page sent. The summaries of the later modes did not come back before the run ended. So the rule for the display is
one frame in flight per panel: the view answers when it has painted, and only then does the engine send its newest
frame. On desktop that gives the full rate; in a Codespace it gives whatever the connection carries, about 12 to 15
frames a second for one panel on this one, with a delay of one frame instead of seconds. `Uint8Array` arrived as
`Uint8Array` there too. Compressing the frame (OBERVAVE's screen is mostly flat colour) is not measured.

**The hub's catalogs.** Read from Node on 2026-11-22, for the Firmware Marketplace.

| Address | What | Headers |
|---|---|---|
| `play.thefirmwarehub.com/firmware/index.json` | The Playground's list: a JSON array of 43 VIBE FM builds. Fields: `id`, `file` (relative, `firmware/<id>.wasm?v=<stamp>`), `name`, `version`, `author`, `description`, `order` (all 43), `license` (42; GPL-3.0 in three spellings, MPL-2.0, MIT), `protocol` (28, all 7), `cheat` (26, a cheat sheet `.html`), `stage` (5, `{w, h}`), `memory_mb`, `memory_whole`, `buffer_ms`, `touch`. No `sha256`, no picture | No CORS header. `cache-control: no-cache`, an `etag` and `last-modified` (changed that same day). The `.wasm` files: no CORS, `application/wasm` |
| `thefirmwarehub.com/catalog.json` | The list the hub offers app makers: 294 FM-1 firmwares as `.fwsc` packages, with `sha256`, `lic`, `source`, `card` (a picture) and more. No VIBE FM builds | `access-control-allow-origin: *`, `max-age=600` |
| `thefirmwarehub.com/fw/natives.json` | The native VIBE firmwares, an object by id: `version`, `date`, `repo`, `card`, `name`; one entry `held` with the reason | `access-control-allow-origin: *` |

The hub's rules for app makers (`thefirmwarehub.com/kb/#catalog`): `catalog.json` is CC BY 4.0 with attribution
("Firmware list: The Firmware Hub - thefirmwarehub.com", as a link); the makers' texts and pictures are theirs; read it
at most once a day with a User-Agent that names the app; do not read the pages; download packages from the makers'
releases, not from the hub; install only what matches its `sha256`. `index.json` is not mentioned; we read
it once a day with a User-Agent, see "FM-1 Synths". Native firmwares put a `.wasm`, a `.zip`, sometimes
`SHA256SUMS` and a screenshot on their own GitHub releases; converted ones (OBERVAVE among them) do not.

**FM-1 Synths.** Plugins > FM-1 Synths of the Library lists the firmwares on disk under Installed, and the hub's
others under Available. `FirmwareMarket` (`src/extension/market.ts`) keeps the items current from three sources:

| Part | What |
|---|---|
| `HubCatalog` | Reads `index.json` of the Playground (VIBE `.wasm` builds), `thefirmwarehub.com/catalog.json` (real FM-1 `.fwsc` packages), and configured `strdltn.firmware.repositories` (defaulting to `shrub-audio` with direct `SHRUB (WASM)` at `https://shrub.audio/sim/shrub_sim.wasm` and `SHRUB.fwsc` at `https://shrub.audio/editor/firmware/SHRUB.fwsc`), at most once a day with User-Agent `strdltn/<version> (VS Code extension; +https://github.com/alienmind/strdltn)`, kept in global storage for offline use. `mergeHubFirmwares` joins them so lightweight VIBE `.wasm` wins when both exist and `.fwsc` fills in the rest |
| `FirmwarePreviews` | Preloads lightweight Hub/SHRUB screen thumbnails for every firmware without downloading its binary: the `card` of the hub's `catalog.json` when it has one (239 of 346 on 2026-11-29), else `img/w160/<id>.webp`, which is a 404 for many `.fwsc` firmwares (a22, abyss, adrift) and left them without a picture; centered in the Browser card; also generates local PNGs for VIBE `.wasm` firmwares via `dist/preview-worker.cjs` and downloads/caches `fm1_web.wasm` (`FM1_EMU_WASM_URL`, MIT, `fm1-emu`) on demand into `firmware/files/` so no firmware or emulator binary is bundled in the universal `.vsix` |
| Install & Batch Download | A double click, Enter, row Install button, Screen popup Install, or batch **Download all (N)** (`strdltn.installAllFirmwares`): `FirmwareLibrary.install` downloads directly in Node (no browser window) and writes `firmware/installed/<id>/<id>.wasm` in global storage (or `<id>.fwsc`, verifying SHA-256 when provided) plus `firmware.json`. Songs play `.wasm` as `vibefm1:<id>` (including `vibefm1:shrub-wasm`, auto-detected via `ss_*` exports in `VibeCore` with ~48 ms boot fast-forward and ~0.4% CPU, upscaling its 240x240 RGB565 `ss_lcd()` into 480x320) or `.fwsc` as `fm1:<id>` (pre-compiled `fm1_web.wasm`, sliced boot budget, real-time overload circuit breaker, NaN clamping, and `pruneFm1()` on eval/stop so a heavy `.fwsc` can never stall or mute Strudel audio) or via native `fm1-live` (`Run Native`). An installed firmware is the user's and every project finds it (`installedFolder`). One in the project's own firmware folder wins over it. The row's menu has "Copy into this project", for a firmware that has to travel with the songs, and "Uninstall" |
| Hardware MIDI profiles & Experimental Flash | `HARDWARE_FM1_PROFILES` (`src/shared/firmware.ts`) lists real FM-1 hardware firmwares played over desktop MIDI: SHRUB (Xfer Records, cutoff CC 74 + macros CC 16-19, `shrub.audio/editor/`) and M-VAVE FM-1 Stock (cutoff CC 2). Inserting or dropping auto-detects a connected FM-1 MIDI output port (`MidiBridge.findOutput`), adds `midimaps(...)` via `midimapLoadEdit`, and inserts `$<id>: note(...).midi('<port>').midimap('<id>')`. Clicking "Editor..." opens the companion editor URL externally. Direct USB-MIDI SysEx hardware flashing (`src/desktop/fm1Flasher.ts`) is gated off by default behind `strdltn.experimental.fm1Flash` |

Measured on 2026-11-24 in `pnpm test:quick` (VS Code 1.147, Windows 11): the list had 44 firmwares; all 44
pictures were made, none failed, in the time the test waits (under 3 minutes, with the downloads). The first rows of
the Library get theirs first only by chance: the jobs run in list order.

The rest of what was "Firmware category": `FirmwareLibrary`
(`src/extension/firmware.ts`) finds every folder named by `strdltn.firmwareFolder` in the workspace (findFiles, both
layouts) and every finished download in `.strdltn/cache/firmware/` of each workspace folder (read with
`readDirectory`: the cache's `.gitignore` says `*`). A cached copy is named by its address (`firmwareIdFromUrl`, the same
function the engine uses) and described by the `firmware.json` in its `.zip`, when it is one; a bare `.wasm` has only
its id, shown in capitals. Watchers and `FirmwareCache.onDidChange` scan again, 300 ms after the last event. A folder
firmware wins over a cached one of the same id, as in the engine. A row plays a test note only when an engine knows the
firmware (by its position, as `vibefm1:3`); the Library shows every folder, but a song plays only the one nearest to it.

Insert types `$: note("c2 eb2 g2 bb2").s("vibefm1:<id>")`, or `vibefm1:<id>` inside a string. The `$:` matters: a
song plays only its last bare pattern, so without it a firmware line after a kick line was silent (hand test,
2026-11-24). A cached firmware plays only
in a song that loads it, so when the song has no `firmware('<url>')` for it, that line goes in first
(`firmwareLoadEdit`): after the song's last `firmware(` call, else after the comments at the top. It is a
`WorkspaceEdit`, applied before the insert at the cursor; both editors move the cursor with the text above it. Measured
in the integration test on 2026-11-22: the line lands after the comments, the note line at the cursor, and a second
insert adds no second load line.

**Firmware screen.** The screen button of a row (or "Screen..." in the details) opens a tab beside the song, without the
focus, reused for the next firmware. An Available one runs from its downloaded copy, and the tab's button says Install
until it is installed (`FirmwareScreen`, `src/extension/screen.ts`, page `src/screen/`). The page fetches
the file from disk (`asWebviewUri`, so it works in a Codespace), unpacks a `.zip` with `fflate`, compiles it and runs
`VibeCore` on its own thread, without sound: per animation frame it renders the frames the clock says have passed (at
most 0.1 s after the tab was hidden), and draws about 30 times a second. Its CSP adds `'wasm-unsafe-eval'` to
`script-src` and the webview's own source to `connect-src`. F1 to F6 and the scroll wheel send the same events as the
Devices view. The tab keeps no page while hidden; a new page says `ready` and gets the firmware again, which starts it
anew. Measured on 2026-11-22: OBERVAVE in Node renders 400 blocks of 128 frames and draws in 18 ms, and its first
frame that is not blank comes after 24 blocks (64 ms); in VS Code 1.147 the popup painted 30 frames with 236 parameters
read, with `new WebAssembly.Instance` on the page's main thread (no worker needed for this size).

## Level meters

Each strip of the Mixer has a level meter behind its gain fader, as in Live's mixer: two bars, left and right, on a
scale from 0 down to 60 dB, and above them the highest peak of the last 3 seconds in dB (a dash before any sound). It turns
orange once the level went above 0 dB, where it clips at the speakers, and stays orange until a click. Live's number
holds until a click; ours follows the level down after 3 s, because a held number after a gain fader was pulled down reads as a meter in front of the gain. A Master strip meters the whole mix. Since 2026-11-22 it comes first and is always
there, dim when no song is shown, and the global sliders (in `setcps()` or used by no chain) are its inner sliders,
folded and unfolded as a chain's own, so there is no strip "global" any more. The rows
of a strip are under "Layout"; a panel too low for them scrolls. Record had
measured the demo peaking at +8.3 dB.

The meters show the real audio, not the notes (the pump meter under the faders still shows the notes). superdough plays
each note through its own nodes and ends with `orbit.connectToOutput(post)`; `post` is that note's last node, after
its own effects and before the orbit's shared room and delay. superdough calls `getOrbit` before its first `await`
(read in superdough 1.3.0), so while our `defaultOutput` runs it the note's chain is still known (`ChainMeters.current`
in `src/webview/chainMeters.ts`, from the chain tag of the pump meter). `wrapOrbits` wraps the controller's `getOrbit` to hand back the orbit through a
`Proxy` whose `connectToOutput` also feeds the chain's meter: a gain, a channel splitter and two `AnalyserNode`s. A
song's own `.scope()` and `analyze` are untouched, which a per-chain `analyze` would not be. A firmware's node joins its orbit outside superdough, so `trigger` feeds the meter of the
chain the note comes from (`meter` of the firmware host); two chains on one firmware copy both see the whole copy. The
master meter taps `destinationGain`, the node in front of the speakers.

Every 50 ms, with the pump meter's levels, the engine reads the last 2048 samples (about 43 ms) of each meter and sends
the peak in dBFS (`ScopeFrame.peak`, null for silence, `@master` for the mix). The Mixer page lets a bar fall 24 dB a
second, keeps the peak, and draws both on a canvas under the fader, whose track is clear and whose thumb is a small
triangle. The scale's numbers are text in the page, at the heights of the canvas's ticks: drawn on the canvas, they
were stretched as a picture when the panel grew, until the next draw, which never came with the song stopped. A
`ResizeObserver` on each well draws the canvas again when it changes size.

Seen on 2026-11-22 in a development host with the demo playing: peaks of -8.92 dB (vocals) to -20.64 dB (bass), -Inf
for chains not yet heard, and -5.38 dB on the master. The meters are after the gain, measured the same day in a muted
window: in `examples/10-electro.strudel`, G on `bassline` and its fader from 1 to 0.1 took its meter from about -7 to
about -24 dB and back to -3 at 1; a sawtooth with `.gain(slider(1, 0, 1))` went from -15.1 to -35.1 dB at 0.1. A
note without pan is mono, and the meter's input mixes it up to two channels (`channelCountMode: 'explicit'`), or the
right bar read silence. Not measured: how close the meter's peak is to the true peak
between two reads (a read sees 43 ms of every 50 ms).

## Render and record

Two buttons of Music Controls, beside Play and Stop, write a song's audio next to it, as a `.wav` and then an `.mp3`.
The Library lists those files under Render; a click opens them in VS Code's own media preview, which plays them.

| Button | What it makes | Files |
|---|---|---|
| Record (the red circle) | What plays, in real time, as heard: it plays the song if it does not, and a second click or Stop ends the take | `<song>.rec-<YYYYMMDD-HHMMSS>.wav` and `.mp3`, a new pair per take |
| Render audio (the arrow down) | The whole song from its start, played once with the speakers off, as long as it lasts | `<song>.wav` and `.mp3`, replaced at each render |

**Record** uses the recorder of the engine (`src/webview/recorder.ts`): an
AudioWorklet (`recorderWorklet.ts`) on superdough's `destinationGain`, the node in front of the speakers. It was a
`ScriptProcessorNode`, which left out 3 to 5 ms now and then when the page was busy (measured with a ramp: 21 gaps in 16 s on
a loaded PC). For Record it keeps the
take as heard: a sample past full scale is clipped, as the speakers clipped it, and the host says the peak it found.

**Render** plays the song once from cycle 0 through the live engine, with the speakers off, and records superdough's
output with the recorder of Record, for the song's length plus 2 s of tail (`src/webview/songTakes.ts`). It
takes as long as the song, and the file is what the song sounds like: every effect, ducking, the firmwares. In order: the
song stops; `destinationGain` is disconnected from the speakers (the recorder and the master meter still hear it); MIDI
is muted (`setMidiMuted`), so a synth does not play along; the take starts; the song plays; the scheduler gets the same
pattern without the notes at or after the length (`filterHaps`), so it does not start a second round into the tail; at
the length the song stops, and the tail records what still sounds. The take keeps 0.25 s before the song starts. The
length is the song's header `// @length <cycles>`, else the length of its `arrange()`, else the setting
`strdltn.render.cycles` (16) (`renderCycles` in `src/shared/render.ts`).
The host shows a notification for the length of the render; its Cancel stops the song, which ends the render without a
file. Audio must be on: in a window where it never was, the render asks for a click in the editor.

Measured on 2026-11-22 in a muted window: the demo (104 cycles, 187.7 s) rendered in 194 s into 189.9 s of audio, every
bar of every section with sound where the arrangement has it and the END silent; an 8-bar song with the kick masked on its
last bar had its first kick 0.12 s in, its last kick at 12.2 s, and nothing after.


**The MP3** is encoded in the host with `@breezystack/lamejs` 1.2.7 (LGPL-3.0, a maintained fork of lamejs), in
slices of about a second so the host stays responsive, at `strdltn.render.mp3Bitrate` (320 kbit/s by default). It is
the last step: the WAV is on disk even when the encoding fails.

Measured on 2026-11-22 in a development host on Windows: `07-vibefm1-obervave.strudel`, 16 cycles at 118 BPM
(32.5 s), rendered in 5.4 s, WAV 6.2 MB and MP3 1.3 MB; a 9 s Record of the demo gave 8.4 s of audio. Both showed under
Render in the Library.

## Takes of a microphone

A take is a sound the user records into an empty cell of an audio part of the Session. An audio part plays whole files, one note as
long as the clip (`isAudioPart` in `src/shared/takeClip.ts`, made by `addEmptyPart(song, 'audio')`):

```
$audio: s("<~@2 Take1@4 ~@2>".pickRestart({ Take1: "<audio_take_1@4>" })).clip(1)
```

`.clip(1)` ends the file where its clip ends. The file is `samples/audio_take_1.wav` beside the song (the browser's storage on the web),
16-bit stereo, listed in `strudel.json` as a dropped file is (`SampleDrops.onTake`). strudel.cc plays the other parts of such a song and says
that it does not find this sound, until the samples folder is on GitHub.

| File | What it does |
|---|---|
| `src/shared/audioTake.ts` | The messages between the views, the host and the page with the input, their checks, and the bars of a take |
| `src/shared/takeCut.ts` | Cuts the recording to whole bars of the song's clock, with the delay taken off and 3 ms fades at the ends |
| `src/shared/soundDelay.ts` | The test sound, and where it is in what the input heard |
| `src/shared/inputTake.ts`, `src/webview/soundInput.ts` | An input as blocks of samples with their frames. The recorder's worklet runs in the context that plays the song, so both are on one clock |
| `src/webview/audioTakes.ts`, `takeSounds.ts`, `micSign.ts` | A take from the tap to the file: the input, the count-in, the take's bars, the take once more until the song plays its clip, and the sign that the microphone is open |
| `src/extension/audioTakes.ts` | Who asked, which page records, then the file and the clip |
| `src/arrangement/takeBar.ts`, `takeCells.ts` | The row under the Session and its red cells |
| `src/extension/surfaceAudio.ts`, `src/shared/controlSurface/audioPads.ts` | The same from a control surface: Record, and the red pads |
| `src/engine/pageMicrophone.ts`, `src/shared/takeParts.ts` | The same in the engine page. The file comes back in parts of 1 MB, one after the other, because a report holds 4 MB |

**The place of a take.** The cell's scene is launched on the next bar line (`SectionLaunch.launchForTake`), whatever `// @quantize` says, and the
take begins with it. So the take starts where its clip starts. The scene then stays, as after any launch. A song that stands starts at that scene, and
its first bar counts in with clicks. A take is as long as chosen, at most its scene and at most 180 seconds. Stop ends it at the next bar
line; Cancel, and Undo on a Push, keep nothing. A song that stops keeps the whole bars.

**The delay.** What is played with the song arrives late by the output and the input. The take is moved back by what the browser reports
(`baseLatency`, `outputLatency`, the track's `latency`), or by what "Measure its delay..." found: it plays a chirp of its own, and a
cross-correlation finds it in the input. The measured value is kept for each input. Checked in the browser test with the page's own output
as the input: the note of a take is within 15 ms of its place. Expected, not measured: how well the browser's own report fits a real microphone.

**The microphone.** It opens with the press that asks for a take and closes with the take. While it is open a red sign stands over the page, and
a click on it closes it. Echo cancellation, noise suppression and automatic gain are asked to be off. Its sound goes to no speaker and nowhere
outside the computer. A webview of VS Code gets no microphone: the main process allows its webviews the pointer lock, notifications and the
clipboard only (read in the code of 1.151.1). Its integrated browser asks the user for it per site (same version), so in VS Code a take needs
`strdltn.experimental.engineHost` = `browser`: the song plays in the engine page first, and a notification with Cancel stands as long as the
microphone is on, because that page can be behind another tab. Expected from that reading, not tried.

## Master plugins

A song can have plugins on its master: CLAP plugins compiled to WebAssembly, one `.wasm` file with its page inside. The song names
them in a comment, which strudel.cc skips:

```js
// @master 1 wclap "DAWCamWeb" id=eu.alienmind.dawcamweb state=V0RQMQ...
```

The number is the place in the chain, ` off` at the end bypasses it, and `state` is the plugin's own state in base64, left out while
it is as the plugin starts and never above 64 KB. A song never holds a path or an address: the plugin is found by its id among the
installed ones.

| Part | Where | Needs VS Code |
|---|---|---|
| The CLAP host: loads the wasm, runs it, carries state and messages | `src/shared/clap/` | No |
| The song's line, read and written | `src/shared/masterChain.ts` | No |
| The chain in the audio graph, one AudioWorkletNode per plugin | `src/webview/plugins/`, `src/webview/masterTap.ts` | No. The song's webview and the engine page (`src/engine/`) both use it |
| The page around a plugin's page | `src/pluginPage/` | No |
| Installed plugins, their windows, the commands `strdltn.plugins.show` and `strdltn.plugins.add` | `src/extension/plugins/` | Yes |

**The Library's list** (Plugins > WebCLAP). `src/shared/pluginCatalog.ts` holds the plugins known without a network, reads a catalog in
JSON and makes the rows; `src/extension/plugins/market.ts` reads `https://plugins.strdltn.com/catalog.json` once a day and installs. Without an
answer the known list is shown. An entry has the plugin's id, an https address (which may be relative to the catalog) and the SHA-256 of
the file: a download with another hash is not installed. An entry of the catalog replaces the known one of its id.

**A song with a plugin that is not installed** (`MasterPlugins.tellMissing`, `PluginCommands.offer`). The id of its `// @master` line is looked
up in the catalog: a plugin that is there installs with one click, and no address is asked. Only an unknown one leads to "Add a Plugin...". A
plugin with the camera or the screen is not offered on the web page or in a remote window, where its window cannot open.
An install waits until the catalog was read: a page may fetch from our address and not from a release on GitHub, which sends no CORS header.

```json
{ "plugins": [{ "id": "eu.alienmind.dawcamweb", "name": "DAWCamWeb", "vendor": "AlienMind", "version": "0.1.0", "license": "MIT", "description": "...",
  "features": ["audio-effect"], "url": "webclap/.../dawcamweb.wasm", "sha256": "...", "image": "...", "homepage": "...", "featured": true }] }
```

The files are downloaded by the extension host. A web page could not read them from a GitHub release: its download address sends no
`Access-Control-Allow-Origin` (measured on 2026-12-29); `raw.githubusercontent.com` sends `*`.

`masterTap()` is the last node before the speakers. The limiter, the recorder and the meters listen to it, so they hear the plugins,
and a change of the chain moves none of them.

VS Code gives a webview no camera and no screen. A plugin that says it needs them (its features `webdaw:camera` and
`webdaw:display-capture`) has its page opened in the user's browser, from a server on 127.0.0.1 whose address holds a secret, after a
question asked once per build of the plugin. Any other plugin gets an editor tab: a sandboxed frame without a network.

Measured on 2026-12-29 by the integration step `plugins`, in a muted window: a gain at 0 dB goes in while a tone plays with no hole in
the sound and a level within 0.1 dB; a state of -12 dB gives -12.0 dB in the webview and -11.9 dB in the engine page. The page has to be in sight for that
measurement: hidden and muted, it left notes out, with or without a plugin.

## Devices

The Devices view is a tab of the bottom panel beside the Mixer (`strdltn.devices`, in its own container
`strdltn-devices`). It shows one panel per firmware copy that plays: one per firmware and orbit, as `vibefm1` runs
them. A panel has the firmware's own display, six soft keys F1 to F6 under it, and the parameters the firmware
declared (`vibe_wasm_param_info`) as sliders beside it.

A panel sits inside the Rack of the part that plays it (below), in line with the part's other devices. A panel whose
part is not selected is not shown: a row of other parts' panels beside the Racks lined up with nothing. The node waits out of the page and comes back without a rebuild when its part is selected. Only when no Rack
is shown at all do the panels stand in the row, so Devices is not empty while a firmware plays. The firmware runs in the AudioWorklet of the engine that plays the song; the view is another webview. So:

| From | To | Message | What |
|---|---|---|---|
| worklet | engine page | `ready` with the parameter list | When the copy starts. The page keeps the copies that run in `running` (`src/webview/vibe/index.ts`) |
| engine | host | `devices {devices}` | When a copy starts or ends. The host keeps a list per engine (`DevicesView`) and sends the view all of them, with the song's file name and an id per engine |
| view | host | `request {engine, action, key, ...}` | Routed to the engine by its id, as `device {request}` |
| view | worklet | `draw {on}` | A panel's screen open and shown: draw. Folded (knobs only), or the view hidden: stop |
| worklet | view | `frame {px, values}` | `vibe_wasm_draw` between two blocks, about 30 a second, the whole 480 x 320 RGB565 frame as a `Uint8Array`, and every parameter's value. A frame equal to the last with the same values is not sent |
| view | worklet | `painted` | After the frame is on the canvas. The worklet sends no second frame before it: one frame in flight per panel. A page that goes away without answering leaves the worklet waiting, so it draws nothing more until a new page asks |
| view | worklet | `param {index, value}` | A slider moved: `vibe_wasm_param_set` at the current frame. The slider stops following the frames while the hand holds it |
| view | worklet | `control {event, id, down, value}` | F1 to F6 as `VIBE_EV_BUTTON` (3) ids 0 to 5, down and up; the mouse wheel on the display as `VIBE_EV_ENCODER` (4) id `VE_DATA` (6), one detent a notch |

The view's page is not kept while hidden (no `retainContextWhenHidden`): a hidden page draws nothing.

**Fold, maximize, take out.** A panel's arrow goes through three states, kept per `<id>@<orbit>` (`folded` and
`sliced` in the page's saved state), so the same firmware on the same orbit stays so in the next song: open (screen and
knobs) -> knobs only (the screen and its F keys hidden, frames stopped; a firmware without parameters shows its header)
-> a slice 28 px wide with its name upright over its track color, as a folded card, so the panels to its right move
left (frames stopped) -> open. The page's report gives each panel's `fold` (`open`, `knobs`, `slice`) beside `open`
(the screen draws) and `frames`. The knobs stand on a regular grid (`.params`: `repeat(auto-fill, minmax(60px, 1fr))`,
each cell `min-width: 0`, a label too long cut with "..." and whole in its tooltip with the id), 8 px left and right of
the columns; with the screen hidden the grid reaches the panel's right edge, so its scrollbar is the edge. A cell must
not get `overflow: hidden`: the rows of the scrolling grid then collapse to nothing (seen in the probe of 2026-11-30).
The knobs are `src/ui/knob.ts` at its 42 px. Maximize (the diagonal arrow) hides the other panels and
gives the screen the room of the view; the screen keeps its 3:2 with `object-fit: contain`. Take out (the arrow up
right) opens an editor tab `strdltn.deviceTab` with the same page for that one device. The firmware stays in the
engine; only its picture moves. The host keeps, per copy, the page that asked to draw it last (`owner` in
`DevicesView`): frames go only there, and a `draw off` or a `painted` from another page is ignored, so one frame
stays in flight per copy wherever it is shown. In the view, a panel that is in a tab says so; unfolding it brings
the picture back to the view, and the tab stops getting frames. A tab whose copy ends closes itself.

**In the Rack.** A firmware is the instrument of the part that plays it, so its panel is a device of that part's Rack:
right after the Source card that names it (`.s("vibefm1:<id>")`, any text with `fm1:`), else after the part's root
card. The host sends each device with `chain`, the index of its part in `readChains` (`deviceChain`, as for Insert
slider), and the page asks `RackStack.slot(song, chain)` for the place the Rack drew (`.rack-instrument`). `place()`
in `src/devices/main.ts` moves the panel's node there, or back to the row when the part has no Rack shown or the panel
is maximized; it runs on every `refresh()`, which the Racks call after each redraw (a redraw empties the place). The
node is moved, never built again, so the canvas, the knobs and the frame in flight carry on. A folded Rack stops the
screen as a folded panel does. In the Rack the panel is one card height (`--rack-card-h`): the screen scales to the
body, the soft keys stand in a 2 x 3 column beside it, and the knobs run in one row that scrolls sideways; search and
group pills are left to the panel in the row, maximized or in a tab. The page's state report says `where: "rack: ..."`
for a panel inside a Rack. Checked on 2026-11-30 with a muted probe of `11-fm1-synths.strudel`: OBERVAVE inside the
Rack of `acid` after its `s` card, a knob dragged, F1 clicked and the fold kept the frames right (stopped while
folded); with `kick` selected the panel was back in the row at full size (since 2026-12-01 it is not shown then).

**Hardware bezel, rotary arc knobs, and parameter search.** The 480x320 display sits inside a recessed
dark hardware bezel (`.bezel`) with tactile aligned F1-F6 soft keys underneath and an activity LED in the panel
header that glows on live frame updates and control presses (tinted by the owning chain's track color). Declared
parameters (`vibe_wasm_param_info`) render as a responsive grid of custom SVG 270-degree rotary arc knobs (bipolar
center-out when `min < 0 < max`): vertical pointer drag, `Shift`+drag fine control (0.1x), wheel and arrow-key
adjustment, double-click reset to `param.def`, and a right-click context menu offering **Copy `.vp("<id>", <val>)`**,
**Insert slider at cursor** (`.vp("<id>", slider(...))`), and **Reset to default**. For devices with more than 8
parameters (such as OBERVAVE's 236 parameters), a sticky toolbar above the knob grid provides free-text search and
prefix auto-grouping pills (`OSC`, `FLT`, `ENV`, `MOD`, `FX`, `MIX`, `OTHER`, implemented in
`src/shared/deviceParams.ts` with unit tests in `src/shared/deviceParams.test.ts`).

**Firmware runtime.**

- **`.vp(id, value)`.** Registered with upstream's `register` when `src/webview/vibe/index.ts` loads, so both arguments
  are patterns (a slider, `"<20 90>"`). It puts `{ vp: { [id]: value } }` on the hap; `trigger` turns each entry into a
  `param` event at the note's frame, before the note, so the note sounds with the value. `id` is the parameter's index,
  its id or its name (`vpParamIndex` in `src/shared/deviceParams.ts`); a name the firmware does not have is said once in
  the log. The value is in the parameter's own units (OBERVAVE's `a_cutoff` is 0 to 127). Only a `vibefm1` part reads
  it. A render does not apply `.vp()` yet: its copies are made before their parameter list is known.
- **Devices knobs and the code.** A turned knob changes the sound only. The
  code changes through the knob's menu: "Copy `.vp(...)`" copies `.vp("<id>", <value>)`, and "Insert slider" sends
  `insertSlider {engine, key, index, value}`. The host finds the part that plays the copy (`deviceChain` in
  `src/shared/vp.ts`: the part that names the firmware on the copy's orbit, else one that names it, else the part on
  that orbit) and applies `vpSliderEdits` as one WorkspaceEdit: `const <PART>_<ID> = slider(value, min, max[, step])`
  above the part and above the comments that belong to it (so `// @color` stays on the part), and `.vp("<id>", <NAME>)`
  at the end of the part, or the part's own `.vp("<id>", ...)` given the constant as its value. Then the song is
  evaluated where it plays.
- **The store.** `vibe_host_store` was in memory per copy. Now the worklet gets the files of an earlier session in
  `processorOptions.store` and posts `store {name, data}` on every write and delete; the page asks the host before a copy
  starts (`firmwareStoreRead` / `firmwareStoreFiles`, 3 s without an answer means none) and passes writes on
  (`firmwareStore {firmware, name, data}`). `FirmwareStore` (`src/extension/firmwareStore.ts`) keeps them in
  `.strdltn/firmware-store/<id>/` of the song's workspace folder, one file per name (`storeFileName`: anything but
  letters, digits, `.`, `_`, `-` as `%XX`, so no name leaves the folder). `.strdltn/.gitignore` says `*`, so git does
  not see them. Measured in Node on 2026-11-30 with OBERVAVE 3.4: at start it reads 19 names (`plob0`, `plob1`,
  `settings`, `blob0` to `blob7`, `psnd0` to `psnd7`) and writes nothing while its six soft keys and the encoder are
  pressed; its strings say it saves on "F5 (TAP): save" then a confirmation, which the test did not reach. So a write by
  OBERVAVE itself is not measured; the integration test writes through the engine's own message.
- **`.midi("vibefm1:<id>")`.** In `src/webview/midi.ts` a port named `vibefm1:<id>` is not a MIDI port: the messages
  `hapMessages` makes (notes, the CCs of the part's `midimaps`, program changes; sysex is left out) go to `routeMidi`,
  timed on the audio clock (`targetTime` plus each message's offset), into the copy of that firmware on the hap's orbit,
  else any copy of it, else a new copy on the hap's orbit. Each copy counts what it got (`midiIn` of `DeviceInfo`, sent
  again at most twice a second).
- **Clear firmware cache.** `strdltn.clearFirmwareCache` asks first (modal, with the size), stops fm1-live (its runner
  is a file of the cache, and Windows keeps a running file), and deletes `files/`, `pictures/`, `native/` and `flash/`
  of `<globalStorage>/firmware/` (`FirmwarePreviews.clear`). The hub's lists (`repos/`) stay, so FM-1 Synths still lists
  the firmwares offline; the pictures are asked for again while FM-1 Synths was seen. Installed firmwares (`installed/`) and
  the copies in `.strdltn/cache/firmware/` are not touched.

**SHRUB (historical note):** The experimental `strdltn.experimental.shrubEditor` iframe panel (`src/extension/shrub.ts`) was removed on 2026-11-26 once SHRUB gained full integration under `Plugins > FM-1 Synths` (`SHRUB (WASM)`, `SHRUB.fwsc` + `Run Native`, and Hardware MIDI profile with external `Editor...` link).

Checked by hand on 2026-11-21 in a development host on Windows, with `strdltn-template/examples/07-vibefm1-obervave.strudel`
playing: OBERVAVE's panels for orbits 2 and 3 in view, each with its own display ("56 DEEP BASS", "44 DARK PAD")
and its parameter values moving; the panel of orbit 4 is off to the right and was not looked at. Picture: `doc/screenshot-devices.png`. A second hand test of the same day passed: all three panels, the wheel, F3 and F4 (PRG- and PRG+), a parameter slider, fold and unfold. Maximize and take out were then checked in a
development host with clicks sent through DevTools, from screenshots: one panel fills the view; the tab shows the
whole screen while the view's panel says "in a tab" and the other panels keep drawing. The integration
test records the copies, the frames that reached the view and a picture while `07-vibefm1-obervave.strudel` plays
(`steps.devices`, `tmp/shots/devices.png`). Not checked: a Codespace.

**Parts that have not played.** A copy starts with the first note its part sends (`instanceFor` in `trigger` and in
`routeMidi`), and the engine reports only the copies that run. So a firmware part that is muted, soloed out (`S$` on
another part), silent so far, or never reached by the arrangement has no copy and no panel, in the row or in its Rack.
Every copy of the same firmware on another orbit and every other firmware is reported: measured on 2026-11-30 with a
muted probe of `11-fm1-synths.strudel`. As written with `S$acid`, one copy (`obervave@3`, acid); with the solo taken
out, four (`obervave@2` bassline, `obervave@3` acid, `obervave@5` pad, `s1vave@4` stab), each with its panel drawing.
Starting a copy for a part that does not play would cost the CPU of a running firmware for nothing, so such a part gets
a box instead of a panel: the synth's name, the part, and why ("not active: the part is muted", "...: another part is
soloed", "...: no note played yet"), with no screen and no knobs. `idleFirmware` (`src/shared/idleFirmware.ts`) lists
the parts whose code names `vibefm1:<id>` or `fm1:<id>` and that no reported copy belongs to (matched by
`deviceChain`). The host sends them as `idle` with every `devices` message, for every song whose engine has reported at
least once, and again 300 ms after the song's text changes. An engine reports only when its copies change, so a song
that never started a copy shows no boxes. The page (`IdleBoxes`, `src/devices/idleBoxes.ts`) puts each box where the
panel would go: in the part's Rack after its `s` card while that Rack is drawn, in the row when no Rack is shown. When
the copy starts the part is no longer listed and the panel takes its place. The page reports the boxes as `idle` in its
`state`.

### Rack

The Racks are the first column
of the Devices view: for each selected part of the song the Faders view shows, its cards left to right as the sound goes
through them, with an arrow between, and the Racks one under the other (the column scrolls). The parts are the one last
clicked in the Faders view (its name), or every part a cursor or a selection touches in the Strudel editor (the page
sends `caret` with the selection's head and anchor 200 ms after it rests) or in the native editor (every selection of
`onDidChangeTextEditorSelection`), mapped by `chainsInRanges` (`src/shared/selection.ts`); every part selected, with no limit (the Racks scroll); the first part until then. They are kept by name, so a part added above does not change them. A
click on a part's name in its Rack puts the cursor there. A device taken out into a tab has no Rack.

Expand all and Collapse all (two buttons in each Rack's head) unfold or fold every card of that Rack at once, as view
state with the other card folds; Expand all also opens a folded Rack. The arrow in a Rack's head folds it to one row: the part's name, then its chain as code, one piece per call with a dot
in the part's color between (`s(...) . bank("tr909") . gain(KICK_VOL)`), cut with "..." where the row ends. A piece
longer than 28 characters shows as `name(...)` and has its whole code in the tooltip; a call in a comment is struck
through. A click on a piece unfolds the Rack, scrolls sideways to the card that holds it (for a drum part the Sequence
or the Drum Rack, for a filter call its band) and outlines it for 2.5 s. The pieces are read with the cards
(`chainPieces`, `src/shared/rack/summary.ts`) and drawn by `src/devices/chainRow.ts`. The fold is kept per part with
the card folds (key `<part>/rack`). A card folds the other way, to an upright slice. Folded, the Rack's spectrum and
its firmware's screen stop. Every card has one height (`--rack-card-h`, 118 px), as the devices of a track in Live: a card with more knobs grows
sideways. Every Rack ends on a scope (below).

| Part | File | What |
|---|---|---|
| Model | `src/shared/rack/` | `read.ts` (`readRack`), `edits.ts` (`rackValueEdits`, `rackPinEdits`, `rackBypassEdits`, `rackOrderEdits`, `rackAddEdits`, `rackSlopeEdits`, `formatRackValue`, `engineLabel`), `spine.ts` (the calls of a part and of a bypass comment), `params.ts` (a knob or a text per argument), `ranges.ts` (`KNOWN`, `rangeFromDoc`, `argSpec`), `calls.ts` (Source calls, pattern FX, placed controls, what Add writes for a pattern FX), `components/` (one declaration per component), `types.ts`. Tests in `rack.test.ts`, `generic.test.ts`, `ranges.test.ts` |
| Curve math | `src/shared/filterCurve.ts` | `rbjDb`, `bandQ`, `ladderDb`, `responseDb`, `curvePoints`, `ghostSpecs`, `formants`, `spectrumBins`. Tests in `filterCurve.test.ts` |
| Host | `src/extension/rack.ts` | `RackHost`: the selected parts, the reads, the writes (one `WorkspaceEdit` on the part the message names by `chain`, then the song is evaluated where it plays), the spectrum of every shown part |
| Page | `src/devices/stack.ts`, `rack.ts`, `components/`, `curve.ts`, `scope.ts` | `RackStack`: one `RackPanel` per part, adds the part's `chain` to its messages, asks for the spectrum once for all. `RackPanel`: the head, the sections and arrows, folds, map mode (set by `RackStack` for every Rack), Add effect. `components/`: one file per component, `generic.ts` for every other card (knobs from `src/ui/knob.ts`), `context.ts` (`RackDrawing`, what one drawing lends its components). `FilterCurve`: the curve, its nodes and gestures. `ScopeView`: the wave |

**Cards.** `readRack(code, chain, signatures)` reads the calls of the part's spine (`a.b().c()`, not the calls inside
an argument) and makes a card of each, in this order of questions:

1. A Source call (`SOURCE` in `calls.ts`): a card of its own.
2. A pattern FX (`PATTERN_FX`), a function of a family (`faces.ts`), or a documented function of upstream's `pattern.mjs`,
   `signal.mjs`, `euclid.mjs` or `pick.mjs` that no component claims: a pattern card of its own (`p0`, `p1`...).
3. A call a component claims (`claimOf` in `components/index.ts`): the component's card, which gathers all its calls
   (`.delay(.4).delaytime(.375)` is one Delay card with two knobs).
4. A placed control (`PLACES`: `coarse`, `crush`, `pan`, `postgain`, `djf`, `orbit`): a card of its own in superdough's
   order, id and kind the control's name.
5. Anything else: a generic card in Other (`o0`, `o1`...).

Every card that is not a component's is a generic card: titled by the call as the code writes it, with a control per
argument (below). Sections, left to right:

- **Pattern FX**, one card per call, in the order of the code. Their order changes what plays. A card dragged onto another
  moves its call there (`rackOrderEdits`: the calls swap places, everything between them stays). The functions the song declares
  are dragged the same way, among themselves (`movable` of a card, `src/devices/cardOrder.ts`). The audio effects and the sends are not:
  superdough builds them in a fixed order, so another order in the code sounds the same.
- **Source**: what the spine hangs on (`note("c3 e3")`, `chord(...)`, `stack(...)`), titled by its call, then one card per
  call of `SOURCE` (`s`, `n`, `note`, `bank`, `scale`, `voicing`, `chord`, `arp`, `octave`...) in the order of the
  code (ids `src0`, `src1`...), each with its value as text or a knob (none for a call without an argument, `.voicing()`);
  then **Amp Envelope** (the `adsr` component: attack, decay, sustain, release, gain, velocity), which superdough applies
  at the source. A firmware's panel stands after the card that names it (see "In the Rack" under Devices).
- **Audio FX** in superdough's order, whatever order the code writes them in (the loop over `FX` in superdough.mjs):
  Low-pass, High-pass, Band-pass, Slope (`ftype`), Vowel, coarse, crush, Shape, Distort, Tremolo, Compressor, pan,
  Phaser, postgain. The filter cards and the slope are one Filter device with the curve (below).
- **Sends**: Delay (`delay`, `delaytime`, `delayfeedback`, `delaysync`), Reverb (`room`, `size`, `roomfade`, `roomlp`,
  `roomdim`, `ir`), djf, Duck, orbit.
- **Other**: MIDI out (`.midi('Port').midichan(n)`), and every call that has no place above, documented or not (`speed`,
  `fmi`, `color`, a function the song `register`s). A scope call (`scope`, `_scope`, `tscope`, `isScopeCall` in
  `src/shared/scope.ts`) is the scope card; a part without one gets an Output card.

The same control twice: the later call wins in superdough, so the knob shows it. A component's card shows its first
`shown` knobs (3 when not said) even when the code does not write them yet (Freq, Q and Env of a filter; Mix, Time and
Feedback of a Delay; Attack, Decay, Sustain and Release of the Amp Envelope, then Gain and Velocity when written); a turn
writes the call right after the card's last one.

A component may claim several calls; the card lists them: a line under its title with the calls the code writes for it,
in code order, once each (`resolves`, from `resolvedCalls` in `calls.ts`: "attack, decay, gain"), cut with "..." and
whole in its tooltip. The Filter device lists the calls of all its bands (the band cards inside do not repeat it), the
Sequence its `s`, the Drum Rack its `bank`. A generic card has none: its title is the function.

**Drum parts.** `s("~ cp").bank("RolandTR909")` says "this rhythm of these sounds on this drum machine", so a drum part
(`readClipSource` says drums) does not show its `s` and `bank` as two text cards. `readDrumPart`
(`src/shared/rack/drums.ts`) gives the host a `DrumPart`: the ids of the cards it stands for (`claims`: the `s` or
`sound` card, the root card when the chain starts with `s(...)`, the `bank` card), the Sequence (the string, its rows
by `readDrums` of steps.ts, an Euclid row with its ring by `ringOf`, editable or the reason it is not) and the Drum Rack
(the bank, the sounds in use, and `kit`: every sound of the machine). The page draws them first, Drum Rack then
Sequence (the pads pick the rows), and skips the claimed cards in the chain. The host fills `kit` with `drumKit`
(`src/shared/generator.ts`) from the sound list, in General MIDI order; with no bank it is the plain drum sounds. The
sound list names a bank in lower case (`rolandtr909_bd`), so the bank is matched in any case (measured: an exact match
gave an empty kit). Up to 16 pads: the kit, then any sound in use it lacks; a sound in use always keeps its pad. A pad
in use takes the part's color, the others are dark. A press plays the pad ("Pads played by hand", below). Its right-click menu
sends `rackPad {sound, clip?}`: a sound without a row gets one, a sound with a row loses it and its hits (`sequenceEdits` with `{pad}`, `padEdits`). A row with
no hit has no form in mini-notation, so the rows without a hit are listed in `// @drums sd hh` above the part
(`findTagComment` and `tagCommentEdit` of `src/shared/tagComment.ts`, which `// @color` uses too); `withListed` adds an
empty row for each listed sound the string does not play. Every grid then puts the rows in one order (`inDrumOrder`, `compareDrums` of `gmDrums.ts`):
by the note of the drum, as the pads go, then other sounds by name. The order of the string and of the list depends on which row got its first or
lost its last hit, and a row that follows it moves under the hand. An edit writes the string in the order of the grid.
Every pad or step edit rewrites the list with the rows left without a hit (`withEmptyList`), so a step click that takes
a row's last hit adds it to the list and the row stays, and the comment goes when every row has a hit. Pads match rows
by `drumBase()` (`padInUse`): a `bd:3` or `BD` row is the kit's `bd` pad, lit, and its menu removes that row. The Sequence's rows are all 22 px high and scroll, with a thin bar, when there are more than fit.
The step sequencer opened by Expand does not read `// @drums` yet.
The Sequence card (the `s` component) shows the string as a grid, a row per sound and a cell per step (a beat every 4);
a click on a cell sends `rackStep {change: {row, step}, clip?}` and the wheel on an Euclid row's ring
`rackStep {change: {row, euclid: {k, n, r}}}`; the host writes `sequenceEdits` (`toggleStep` or `setEuclid`, then
`drumEdits`, as the step sequencer writes). Folded (its card arrow) it shows the string on one line instead of a slice.
A part in clip form shows one clip: the one a tab picked (`rackClip {clip}`, kept per song and part), else the one playing
(`ClipEditors.playingClip`, `openingClip` of drumScene.ts at the song's cycle); `RackHost.clockTick` reads it again at
each new bar while a shown Sequence follows the song. A click on the lit tab follows again. The step that plays is lit (`stepAt` in
`src/shared/rack/hits.ts`). A drum part built by code
(`stack(...)`) shows the Sequence read-only with the reason. Expand opens the step sequencer popup as before. The Drum
Rack card (the `bank` component) has the machine button (`rackBank`, `bankEdits`) and a pad per sound (its
General MIDI note shown). A melody keeps its `s` card as its sound, and its Notes card first; the
Notes card of a part that starts with rests is drawn from the bar of its first note (`from` in
`src/shared/generator.ts`). The separate Euclid cards
are gone: an Euclid row's ring is in the Sequence.

**Help over a title.** The pointer resting about 600 ms on a card's title shows what the card does, from upstream's
reference: `cardHelp` (`src/shared/rack/help.ts`) gives a card of one call that function's help, a card of several the
component's `summary` line and the help of each call it covers (once per function), and a call the reference does not
know "No reference for <name>" with its call as written. The host adds `help` to each card it sends (and to the Sequence
and Drum Rack, `withDrumHelp`). The page draws it with `fillFunction` of `src/ui/functionCard.ts`, the renderer the
Strudel editor's hover uses, in VS Code's hover colors (`src/ui/functionCard.css`), through `hoverHelp`
(`src/ui/hoverHelp.ts`): one card on the page, gone when the pointer leaves, presses, or the Rack redraws. Over a title
only: a knob keeps its own tooltip.

**Generic cards and the reference.** The host passes upstream's reference to every read and write (`signatures()` of
`RackActions`, `browser.functionDocs()`: the `dist/functions.json` the build writes from `@strudel/reference`, as for
"Help under the pointer"). Every read and write of one gesture takes the same list, so a card id means one card; the host
reads the Racks again once the list has loaded. For a generic card each argument the code writes is:

- left out when it is a function (`x => x.add(12)`) or the reference types it `function`;
- a knob when the reference types it with `number` (a pattern or a signal there is `modulated`), or, undocumented, when
  the code writes a plain number;
- a text otherwise: a name, mini-notation, an object, or an undocumented argument that is not a plain number (`jux(rev)`
  shows `rev`).

A knob is labelled by the reference's name for the argument (`brightness` of `fmi`), else `arg 1`, `arg 2`. When the
reference declares a number after the last argument written and every argument written is a plain number, one more knob
stands for it as `missing`; a turn writes `, <value>` before the closing parenthesis (`.wobble(2)` becomes
`.wobble(2, 0.4)`). Only then: `adsr` declares four arguments and takes them as one `"a:d:s:r"`, so a missing knob
after a pattern would write nonsense. A call the reference does not know (a `register`ed function, a typo) gets the same
card from its raw arguments. A synonym the reference gives a claimed call goes to its component (`cutoff` of `lpf`), also
one this repo has never listed. So a function upstream adds, or a synonym it gives, shows with its controls without a line
here. Measured with the probe of 2026-11-30 below.

**Ranges.** What a knob turns between (`argSpec` in `ranges.ts`):

1. `KNOWN`, the table of the calls we know, by argument: superdough's controls with their labels (`Freq`, `Q`, `Mix`), the
   pattern FX (`euclid`: Pulses, Steps), the Source numbers (`n`, `octave`).
2. The reference's words for the argument (`rangeFromDoc`): `between 0 and 1`, `between 1 (...) to 16`, `from 0 to 1`,
   `(0 to 1)`, `(0-127)` give the range; `Hz`, `frequency` or `cutoff` make it a log knob from 20 Hz (also when the words
   say 0); `seconds` 0 to 2; `number of`, `steps`, `pulses`, `times` whole numbers.
3. Else 0 to 1, or to twice the value written.

The range always grows to hold the value written. A knob on a `slider(...)` takes the slider's own range.

**Knobs.** A knob's value is one of:

| Kind | What | A turn |
|---|---|---|
| `slider` | `slider(...)` in the call, or a `const` that holds one slider | Moves live on every step through the path of a fader (`MixerView.moveSlider`): the engine changes the sound, the inline slider and the fader follow, the number is written 150 ms later |
| `literal` | A number, or a string that is one number (`"800"`) | Changes nothing while held; on mouse-up (or 150 ms after the last wheel notch) the number is written in place, in its quotes for a string, as one edit, and the song is evaluated where it plays. Right-click: Pin as slider writes `slider(value, min, max)` with the knob's range, Modulate (LFO) a wave in place of the number ("LFO drawer") |
| `modulated` | A pattern or a signal (`sine.range(...)`, `"<400 800>"`) | None: the knob is dimmed and shows the code under it, `<>` in place of a string. `<>` on a plain list of numbers (`RackParam.list`, also one a `const` holds) opens the curve window. Right-click on a wave of the LFO drawer: Change the LFO |
| `text` | A name or mini-notation: `s`, `vowel`, `ftype`, `duck`, a string argument of a generic card | Shown as code, edited in the code |
| `missing` | The card has no such call yet, or its call no such argument | Written on mouse-up, after the card's last call, or as the call's next argument |

A frequency knob turns on a log scale. Numbers are rounded to the knob's step, or a thousandth of its range
(`formatRackValue`). A knob follows a slider moved elsewhere (`rackLive` from the host's `onSliderLive`).

**Bypass.** The power LED of a card puts its calls in a block comment where the first of them was, and keeps the calls
between them where they are: `.dist(2).room(.3).distvol(.3)` becomes `/* .dist(2).distvol(.3) */.room(.3)`. A comment
inside a part, or after its last call up to the next statement, whose text is calls (`/^\s*\.name(/`) is parsed as a spine
and read back as bypassed cards (`distort~0`), so the state lives in the code and plays the same on strudel.cc. A click on
a bypassed card's LED puts its calls back where the comment was. One edit each way, so one undo. Refused: a card whose
code holds `*/`, the Source, Duck and Orbit. An LFO's `/*lfo VOL*/` is not calls, so it is not a card.

**Take out.** The menu of a card's title, and Delete with the button of a device on a Push, take its calls out of the code (`rackRemoveEdits`, the message
`rackBypass` with `remove`), each with the line it had for itself. What cannot be bypassed cannot be taken out.

**Add effect.** `+ Add effect` lists the component cards and placed controls the part does not have, in superdough's order,
then the common pattern FX (`PATTERN_ADD`), then, under Other, the documented controls of one number whose range the
reference says in words (`saysRange`: `wt`, `begin`, `leslie`, `progNum`...). It appends the card's defaults at the end of
the part (`.dist(2).distvol(.4)`, `.delay(.3).delaytime(.25).delayfeedback(.4)`, `.rev()`; a documented control at the
low end of its range, `.leslie(0)`). With the reference loaded, a call it does not document is not offered, so a function
upstream drops leaves the menu.

The pattern functions of a family are listed under the family's title, the modulators, distortions and worklets under theirs
(`RackAddable.group`). A function that needs an argument only the song knows (`pick`) is not offered.

**Coverage.** `standingOf` (`coverage.ts`) says for each function of `@strudel/reference` where the Rack shows it: a device, a
picture of the notes, the source, a signal, "SuperDirt only", or no transformation of a part and why. `coverage.test.ts`
walks upstream's list with it, so a function a Strudel update adds fails the test until it has a place, and
`pnpm devices` writes `doc/DEVICES.md` from it. `SILENT` (`calls.ts`) holds the controls superdough 1.3.0 does not read
(found by reading its sources): their card says "SuperDirt only".

**Pictures of the notes.** The card of `.rev()` or `.euclid(3, 8)` draws what the engine plays before and after the call, not a
guess of what the function should do:

1. `lensPlan` (`lensCode.ts`) takes the part's chain apart: a program that applies one call after the other and keeps the
   pattern after each, with only the song's declarations the part uses. Visuals and outputs are left out.
2. `RackLens` (`src/extension/rackLens.ts`) sends it to the engine page as `lensQuery`. `LensEngine` (`src/webview/lens.ts`)
   evaluates it beside the song and queries 8 cycles, at most 600 notes and 60 ms, since that page also schedules the
   notes. It answers only for a text the page has already evaluated (slider numbers aside); for code still being typed
   the picture stays, dimmed.
3. `lens.ts` turns the notes before and after into cables, changed cycles, fates (kept, changed, added, gone), numbers or
   sample pieces, and `src/ui/lensPlots.ts` draws them by the face of the family.

While the song plays the pictures are of the cycles it is in, with a line at its place. The host posts the song's place
(`clock`), `SongPlace` (`src/devices/songPlace.ts`) runs on between two of them, and `RackLens` asks for the next 8 cycles
when the song leaves the ones it has (`lensQuery.from`). `restart`, `reset`, `mask` and `xfade` also send the values of their
own pattern (`lensHaps.controls`), so their pictures show the hits that start the notes again, the gate, or the crossfader's
position. Each note heard also reaches the page (`hits.ts`, `hitStream.ts`), which lights its pad and its step.

A part that cannot run apart from its song (it reads something the song makes on the way) says "no picture here", with the
error in the tooltip. A note after a call is matched to the one before by the atoms of the code it comes from
(`LensHap.at`).

**A name out of a list.** A parameter with `options` (`choice()` of `ranges.ts`: `warpmode`, `fmwave`, `ftype`, LFO shapes, vowels) is a
button with a menu; a pick sends `rackText` and `rackTextEdits` writes the name.

**Component library.** A component is named after the method it stands for and has up to two files of that name:

| Component | Model: `src/shared/rack/components/` claims | Page: `src/devices/components/` draws |
|---|---|---|
| `lpf` | `lpf`, `hpf`, `bpf` with their Q and envelope (`lpq`, `lpenv`, `lpattack`...), `ftype`, `vowel`, and aliases (`cutoff`, `resonance`, `hcutoff`, `bandf`...); `filterOf` gives the curve's spec. A corner of the filter's envelope drawn that the code has no call for is written as a new one (`withStages`), and with it every stage that superdough would no longer play at its default (`heldStages` in `envelopeCard.ts`): `.lpattack(.2)` alone takes the decay away | The Filter device: the cards of kinds `lpf`, `hpf`, `bpf`, `ftype` as one device with the slope pills, the band knobs and the curve, where the first of them stands |
| `distort` | `dist` (`distort`), `distvol`, `disttype`; `distortSettings` reads them, also from `distort("3:.5:diode")`; `distortCurve` is superdough 1.3.0's nine waveshapers written again (`src/shared/rack/distortion.ts`) | The Distort device, as Live's Saturator: the type as a menu in the head (S-Curve, Soft, Hard, Cubic, Diode, Asym, Fold, Sine Fold, Chebyshev; a pick writes `.disttype("...")` with `distortTypeEdits`, refused when the type is in the distort string), the transfer curve at the current drive left of the Drive and Volume knobs, following a knob in the hand |
| `adsr` | `attack`, `decay`, `sustain`, `release`, `gain`, `velocity` (`att`, `rel`, `vel`...): Amp Envelope, its four envelope knobs always (`shown: 4`) | The envelope left of the knobs (`envelopeEditor.ts`): attack, decay and release each in a quarter of the width, as wide as the cube root of its time over one second, or over the envelope's longest stage when that is longer (`fittedScale`, `src/shared/envelope.ts`), so a short attack is still a corner to take and a longer decay is always drawn wider; the release starts at the last quarter. A corner dragged sends `rackKnob` (`move` for a slider, `end` for all on release): attack; decay and sustain; sustain; release (`envelopeChanges`, `src/shared/rack/envelopeCard.ts`). What is not written plays superdough's defaults (`adsrOf`, `getADSRValues`): a synth's for an oscillator or no `s`, a sample's otherwise. A stage on a pattern or a signal has no corner. A filter band whose code writes its envelope amount (`.lpenv(4)`, `hpenv`, `bpenv`) draws the same editor beside its knobs in the Filter device, with prefix `lp`/`hp`/`bp` and `FILTER_ADSR`'s defaults; without the amount superdough plays no filter envelope, so none is drawn |
| `fmi`, `detune`, `penv` | FM (`fmi`, `fmh`, `fmwave`, `fmenv`, `fmattack`..`fmrelease`; `fm`), Unison (`detune`, `unison`, `spread`; `det`), Pitch Envelope (`penv`, `pattack`, `pdecay`, `psustain`, `prelease`, `pcurve`, `panchor`; `patt`...), all in the Source | FM: one cycle of the carrier bent by the modulator at the index and ratio, the plain sine dashed (`fmWave`, phase modulation as a picture of the shape). Unison: the voices as dots in a stereo field (`drawField`, `src/ui/field.ts`), across by `spread`, up and down by `detune` (`unisonVoices`: superdough's 5 voices, 0.18 and 0.6 by default). Pitch Envelope: the envelope's shape, upside down for a negative `penv`, its semitones in the hover (`pitchEnvelope`, `pitchAt`: superdough's defaults 0.2, 0.001, 1, 0.001, anchor at the sustain). `src/shared/rack/sourcePictures.ts` |
| `pan`, `orbit` | - (placed controls) | Pan: a dot in the stereo field (`panOf`). Orbit: under its knob, the other parts on the same orbit (`RackView.orbitPeers`, `orbitPeers` of `src/shared/rack/songFacts.ts`), which share its delay, reverb and ducking. The jack with a cable to the other Rack is the 0.8.1 item "`orbit()` as a jack" |
| `shape`, `distort`, `tremolo`, `compressor`, `phaser` | Their calls and aliases (`dist`, `distvol`, `disttype`; `phaserdepth`, `ph`...) | Shape: superdough's waveshaper as a transfer curve (`shapers.ts`). Compressor: the soft-knee transfer curve in dB, -60 to 0, threshold marked, from the knobs or the `"threshold:ratio:knee"` string, else superdough's defaults -3, 10, 10 (`dynamics.ts`); the browser's own knee and makeup gain are not drawn |
| `crush` | - (a placed control) | A sine before (dashed) and after the bit crusher: stair steps of `2^(bits-1)` (`shapers.ts`) |
| `begin` | `begin`, `end`, `speed`, `loop`, `loopBegin`, `loopEnd`, `clip`, `cut` (`loopb`, `loope`, `legato`): Sampler, in the Source. `sampleOfPart` (`src/shared/rack/sampler.ts`) gives the host the file the part plays: its `s` as one sound, its `bank`, its number (`bd:3` or `.n(3)`, wrapping as superdough does), from the sound list; else the reason (a synth, a pattern of sounds, a sound not in the list). `samplerMarks` reads the handles, and whether a speed below 0 turns the sample around | The Sampler device, as Simpler: the waveform of that file (`RackView.sample`) left of the knobs, with begin and end handles and the loop's when it loops. A handle let go writes its number as a knob does (`rackKnob`); a slider moves on every step; a mark written as a pattern is locked. With a speed below 0 the waveform is drawn turned around: superdough reverses the sample first, so `begin` and `end` count on the reversed one (`superdough` 1.3.0, `sampler.mjs`). A part with no sample file shows the knobs and the reason |
| `delay`, `room` | Delay (`delay`, `delaytime`, `delayfeedback`, `delaysync`), Reverb (`room`, `size`, `roomfade`, `roomlp`, `roomdim`, `ir`) | The Delay's taps on a beat strip (the hit, then each echo `feedback` times the last; lines every beat of the song's tempo; `delaytime` in seconds is put on that grid, `delayCycles`); the Reverb's tail (fade-in, 60 dB down at the size, gone at 1.5 times it, in dB so the fall is a line), dashed at full mix. `src/shared/rack/sendPictures.ts` |
| `arp`, `off` | - (a Source card and a pattern FX card) | `arp`: the order of the chord's notes as steps on rows joined by a staircase (`arpSteps`, wrapped by the chord size the Notes give). `off`: the part's first cycle of notes faint and their copy later by the time and moved by `.add(n)` (`readOff`, `offEchoes`; one note a beat when the notes are not known). `src/shared/rack/notePictures.ts`, drawn by `noteLane.ts` |
| `swing`, `fast` | - (pattern FX cards: `swing`, `swingBy`, `fast`, `slow`) | The groove (two steps a slice, the second later by half the amount of a slice, straight places faint); a block per copy of the pattern in one cycle. `src/shared/rack/timePictures.ts` |
| `duck` | `duck`, `duckdepth`, `duckattack`, `duckonset` (not bypassable) | The gain of the ducked orbits over one cycle as a beat strip: down to `1 - sqrt(depth)` at each hit of the part's Sequence (4 beats without one), back over the attack (`duckCurve`), one cycle as long as the song's |
| `chord`, `scale` | - (Source calls) | One keyboard per bar with the chord's notes lit and the root marked (`chordBars`, `harmony.ts`, common symbols only); the scale's notes lit (`scaleKeys`, the piano roll's `readScale`). `chord` also claims the root card and draws `chord(...)` roots, any other root the generic way |
| `lens` | Every pattern function without a picture of its own (`FAMILIES` of `faces.ts`): the card gets a `face` | The picture of what the call did to the notes, see "Pictures of the notes" |
| `fmi` (FM Operators) | `fmi2`..`fmi8`, their ratios, waves and envelopes, and the matrix `fmi00`..`fmi88` (`operators.ts`); `fm1` is the FM card's `fmi` | The operators as numbered circles, a column per step from the sound, a line per wire as thick as its index |
| `wt`, `pw`, `vib`, `noise`, `partials`, `bytebeat`, `zzfx` | The synths' controls (`components/wt.ts`, `source.ts`): Wavetable, Warp, Pulse Width, Vibrato, Noise, Crackle, Harmonics, Byte Beat, ZzFX | `synthPictures.ts`: the table as stacked frames with the position and its reach; a sine read through the warp (22 modes, `warp.ts`); the pulse; the vibrato's sine; the bytes of the formula as a raster (`byteBeat.ts` reads the formula itself, it does not evaluate it); the pitch of a ZzFX sound. `partials.ts`: a bar per harmonic to drag and the wave they make |
| `transient`, `bus` | Stretch, Transient; Bus, Dry, Outputs | A hit before and after; the ways the sound takes, as thick as their level |
| `vowel` | `vowel` | A mouth in the shape of the vowel and the formants; a menu of the vowels |
| `lfo` | `.lfo({...})`, `.env({...})`, `.bmod({...})` (`modulators.ts`), a card each, as they add up | The wave, the envelope or the bus that moves the control; the head names the control (the one written, else the last before the call). Map in the head, as Live's LFO has: `ModMap` (`src/devices/modMap.ts`) lights every knob and device superdough can move (`mapTargets.ts`: its `CONTROL_TARGETS`, checked name by name against 1.3.0; only calls the code writes, since there is no node for the others), and a click on one sends `rackModMap`, which writes the `control` key (`rackMapEdits`). Escape or a click beside them leaves the code as it is |
| `FX` | `.FX(...)`, `.K(...)`, `.worklet(...)` (`patch.ts`) | The effects or modules as boxes in the order of the sound |
| `sine` | - | Any generic knob whose argument is a signal `readSignal` knows (`sine`, `saw`, `perlin`, `rand`... with `slow`, `fast`, `range`, `rangex`, `segment`; `src/shared/rack/signal.ts`): its range as a band on the arc, a dot at its value moving with the song. The card's picture gets each value too (`onMove`), so the dot of `pan` and the curve of a filter go with the knob, its name under the knob (`~ sine/4`). Called from `generic.ts` |
| `midi` | `midi`, `midichan`: the MIDI out card | The MIDI button of the Rack's head |
| `note` | - | The Notes card of a melody part (`note(...)`, `n(...)`) and its Expand to the piano roll |
| `s` | A drum part's `s` or `sound` (`readDrumPart` of `drums.ts`) | The Sequence card of a drum part (the grid with Euclid rings, clip tabs, Expand to the step sequencer); a melody's `s` card, and the firmware panel's place after one that names `fm1:` |
| `bank` | A drum part's `bank` (`drums.ts`) | The Drum Rack card: the drum machine button and a pad per sound of the machine; a press plays it, its menu adds or takes out its Sequence row, the red arrow writes what was tapped |
| `_scope` | - | The scope card of `_scope`, `scope`, `tscope`; the Output card of a Rack without one |

The model's file declares a `RackComponentSpec` (`types.ts`): `method`, and its `cards`, each with a `kind` (the card's
id), `title`, `section`, `order` (superdough's), the `calls` it claims in the order of its knobs, `aliases`, the `add`
text, `bypassable: false` where a bypass makes no sense, the `summary` line of its help and `shown` (how many knobs show
before the code writes them). The knobs' ranges are the calls' entries in `KNOWN`; a call
missing there gets one from the reference. The page's file exports a `RackComponent` (`src/devices/components/types.ts`):
`method`, `claims` (the card kinds it draws), and any of `draw(card, ctx)` (the nodes in a claimed card's place, none to
leave it to an earlier card's node), `lead(ctx)` (cards before the chain, from what the part plays: `view.generator` of a
melody, `view.drums` of a drum part) and
`head(ctx)` (a button of the Rack's head). `ctx` is the `RackDrawing` of this drawing: `card()` draws a card the generic
way, `onMove` hears a knob in the hand or a slider moved elsewhere, `onSpectrum` gets the part's spectrum and wave,
`onDispose` and `onReport` (the page's state for the integration test), `hold`, `wheel`, `instrumentAfter`. A redraw
disposes the drawing, so nothing of an old card keeps listening. A card no page component claims is drawn by
`generic.ts`.

**Sample waveform.** The Library's Details pane and the Sampler card draw a sample with one widget, `WaveformView` (`src/ui/waveform.ts`, its colors in `waveform.css`), its arithmetic in `src/shared/waveform.ts` (peaks, marks kept apart, zoom around the pointer, `trimSuffix`). Both pages fetch and decode the file themselves through `decodeSample` (`src/ui/sampleBuffer.ts`, one fetch per file and page); the Devices page decodes with an `OfflineAudioContext`, which needs no click. For that the Devices page has the workspace folders as resource roots and `connect-src https: data: blob:`, as the Library has. Checked with a probe on 2026-12-01: a local `sos-vocals:1` and the default `bd` (from GitHub) drawn, a drag of the begin handle wrote `.begin(0.254)`.

**What moves in a card.** One loop per drawing (`components/motion.ts`) moves the signal dots, the song line of a picture, the
sweep of a pulse width, a wavetable, a vibrato, a tremolo, a phaser and an LFO, only for cards in sight and only while the song
plays. `strdltn.devices.animations` (and the button in the view's title bar, `deviceAnimations.ts`) stops all of it, with the
spectrum.

**Head and size of a card.** The line beside a title is the same for every card (`headLine.ts`): the calls it stands for, each
with its text arguments. A text has nothing to turn, so it is not among the knobs. A card is as high as the others and has one
of three widths (`deviceSize.ts`: S 150, M 264, L 372 px), the smallest its content fits in, measured by `DeviceSizes`
(`src/devices/sizes.ts`); the picture takes what is left. A card that needs more than L is as wide as it needs.

**Look.** The Rack looks like our Loudnalyzer plugin: night surfaces with one thin line, titles in small
capitals, Inter as the font (`src/ui/fonts/`, two weights, copied to `dist/` by the build), the sound in the part's color and
amber for what a hand or a pattern changes. A part whose own color is near amber gets cyan marks (`nearAmber` in
`src/shared/colors.ts`, `--device-mark` on the Rack). The colors are the night panel tokens of `tokens.css` (`--strdltn-panel`, `--strdltn-line`, `--strdltn-dim`...), with a
light set for `body.vscode-light`. `devices.css` has the view and the firmware panels, `rack.css` the Rack and its cards,
`rackDevices.css` the size of each display and the parts only one device has. The height of the cards follows the
view (`--rack-card-h`, 124 to 196 px, in `cqh` of the container `racks`); from 236 px of view the knobs stand in two rows.
Several Racks at once use 112 px. A number says its unit (`ParamSpec.unit`: `s`, `Hz`, `dB`, `st`) in the scale the code uses, so
0.10 s is `.attack(.1)`. The card of a part's sound (`components/soundCard.ts`) is an Oscillator for a
synth: two turns of its wave over its harmonics in dB (`soundWave.ts`, `src/ui/synthPlots.ts`; a supersaw also shows its
saws, a pattern of synths a pane each) and nine wave buttons that write the name (`rackText`). For a sample it draws the first 1.5 s of
the file (`RackView.sample`).

**Drum machines.** The Drum Rack shows the machine its bank comes from, with maker and model in text and no logo
(`components/machineBox.ts`; `machineOf` in `src/shared/rack/machines.ts` knows the 71 banks of tidal-drum-machines and
their short names). 33 have a small photo from Wikimedia Commons, with a license that allows it (public domain, CC BY, CC BY-SA); the
others have a drawing of their front from a list of parts (`src/ui/machineFront.ts`). `scripts/machine-photos.py` crops and
shrinks the photos into `src/ui/machines/` and writes `photos.css`, `photos.ts` (who took them) and `CREDITS.txt`, which the build copies to
`dist/MACHINE-PHOTOS.txt`. The photos are files beside the CSS (370 KB), one set for the Rack and the Browser, and a view loads the ones it shows.
`machinePicture` (`src/ui/machinePicture.ts`) gives the Browser the same picture: on the row of a kit under Drums (`PlaceRow.bank`) and in the details of its sounds.

**Pictures.** A card's picture is drawn with the shared drawings of `src/ui/`: `plotBox` (`plot.ts`: a canvas in a recessed well that draws again when its box changes size, colors from CSS: `color` is the track color, `--plot-grid`, `--plot-mark`, `--plot-text`; and the strokes every picture uses: `glowLine`, `ghostLine`, `area`, `gridAt`, `noteBlock`, `node`, `label`), `drawTransfer` (input across, output up; Distort, Shape, Compressor), `drawEnvelope`, `drawWave` (crush), `drawBeatStrip` (Duck, chance, every) and `drawKeyboards` (Chord, Scale; white keys at least 15 px wide, one keyboard under the other before they go side by side). `pictureCard` (`components/picture.ts`) puts the picture left of the card's knobs and draws it again from a knob in the hand. Measured with a muted probe on 2026-12-01: every picture card drawn, a drag up on the middle corner of the Amp Envelope wrote `.sustain(0.802)`.

**The song's tempo.** `RackView.cps` is the cycles a second the pictures run at (`rackCps` of `src/shared/rack/songFacts.ts`): the song's `setcpm`/`setcps` when it is a plain number, else the engine's clock (`RackHost.clockTick` from `onClock`), else Strudel's 0.5. The signal dots, the Duck's cycle and the Delay's grid read it (`songCps` of `src/devices/components/types.ts`). A new value sends the view again, which draws the Rack again.

**Adding a component.**

1. Write `src/shared/rack/components/<method>.ts` with its `RackComponentSpec`, and put it in `COMPONENTS` of
   `components/index.ts` (superdough's order: it is also the order of Add effect).
2. Give each claimed call its knob in `KNOWN` of `ranges.ts`, or let the reference give it.
3. Add a case to `generic.test.ts` (each component claims its calls is checked for every component already).
4. Only when the card needs its own look: `src/devices/components/<method>.ts` exporting a `RackComponent` that claims the
   card kinds, in `COMPONENTS` of that folder's `index.ts`.

**Checked** on 2026-11-30 with a muted probe of the built extension (desktop VS Code):
X1's lead (fast, note, s, the Filter device with Low-pass and the curve, Delay, Reverb, Output with the wave) and grp
as before; a clap `s("~ cp").bank("RolandTR909").room(.3)` (Sequence with the cp row, Drum Rack with the cp pad, Reverb,
Output: no `s` or `bank` card);
a part `.coarse(4).crush(8).speed(2).fmi(3).phaser(2).zoom(0, .5)` (generic cards `zoom` with two knobs in Pattern FX,
`coarse` and `crush` in Audio FX before Phaser, `speed` and `fmi` with one knob each in Other; a turn of `speed` wrote
`.speed(3)`, Depth of Phaser wrote `.phaserdepth(0.5)`); `$pad` of `07-vibefm1-obervave.strudel` (OBERVAVE's panel
after the `s` card, Amp Envelope, orbit, `progNum` as a modulated knob since `DARK_PAD` is a constant).

### Shared devices

The functions a song declares with `register('name', (amount, pat) => ...)` are devices that belong to no part. They are not the Master: that one works
on the mixed sound, a function does nothing until a part calls it. `src/shared/songFunctions.ts` reads and writes them, pure, with its test:

- `declaredFunctions(code)`: name, arguments (all but the last, the pattern), and who calls each: parts, other functions, constants. A call a power
  light put in a comment counts, since it comes back. The `knob` and `midiin` lines strdltn writes itself are left out.
- The range of an argument is a comment right over the definition, so it stays in the song and strudel.cc ignores it:
  `// @param density 0..2 = 1.5: how many steps are open`, with `step 1` after the range for whole numbers. Without it a knob goes around the value written.
- `readyFunctions(file)`: the functions of a snippet, of ours (`content/snippets/function/`, with the `@param` lines in the header) or of the user's library, each with the constants it
  needs. The user's wins over ours of the same name.
- `declareEdits`, `callEdits` (the definition too when it is missing, one undo), `removeEdits` (refused while something calls it). A definition goes after
  those before the first part, else under the header: a part that runs before the `register` would not know the function.

`SharedRack` (`src/extension/sharedRack.ts`) puts them around upstream's reference as `signatures()`: the song's own first, so the card of a call names
its knobs, and the library's last. The + of a part lists both (`file` is `song` or `ready`), with the kind `name()` so that none is taken for a control. The page
(`src/devices/shared.ts`) is the choice Shared of `partChoice.ts`, and the last Rack under All parts when the song has a function. The `racks` message has it as `shared`.

**The devices inside a function.** `register('acid', (amount, pat) => pat.s("sawtooth").lpf(180).lpenv(amount))` is a chain on `pat`, and the Rack
reads and writes it with the same code as a part. A chain is named by one number: a part by its index, the body of the function at `index` of
`declaredFunctions` by `bodyChain(index)`, which is below 0. `chainPlace` (`src/shared/rack/place.ts`) gives the expression and the span of either, and
only `readRack` and the edits that write at the end of a chain ask for it.

- `functionBody` (`src/shared/functionBody.ts`) reads an arrow or a `function` with one expression, also as a single `return`. A function that does
  more (`trancegate`) has no body here: its card shows its arguments, and its name leads to the code.
- A name of the song that an argument has too means the argument: `follow` and the sliders leave those names out.
- A control that reads an argument has `args`. No edit writes over it (`argumentRefusal`), since each part sets it in its own call.
- Every control says who an edit changes (`shared`, as for a const). The Rack of a body has no M, S, MIDI, scope or pictures of notes: nobody plays it.
- A function is not put into itself, nor into one that it uses (`callEdits`).
- `RackBodies` (`src/extension/rackBodies.ts`) keeps which functions are open, by song, and the `racks` message has them as `bodies`, apart from the
  `racks` of the parts, which a control surface follows.

**A slider inside a function** moves the sound only while every call of the function gives plain numbers. Upstream's `register` runs the function
once then; with a pattern or a slider for an argument it runs it at each query, and `sliderWithID` sets its value back to the number in the
code each time. Measured with @strudel/core 1.2.6 (`src/shared/rack/body.test.ts`). `runsOnce` tells the two apart: where it says no, such a slider is
written when the hand lets go, and "Pin as slider" is refused.

**"Make a shared device"** (`src/shared/rack/extract.ts`) takes neighbouring calls of a part, neighbours in the code and not in the Rack, which has
the engine's order. Their text goes into the function as it is, comments and switched off devices too, with the numbers picked as arguments. The
`// @param` lines say today's values and the knobs' ranges. The call and the definition are one edit. `extract.test.ts` plays songs in upstream
Strudel before and after, and compares the start, the end and the controls of every note, with plain numbers and with sliders for arguments.

- A slider is always an argument, by the rule above.
- What stays in the part, each with its reason: notes, orbit and duck, MIDI, the calls that draw, firmware, the fader (`.gain(slider(...))`), a recorded curve
  or a macro, a slider inside a longer expression, a `let` of the song, a call of a const or a helper, and a call before one that counts steps
  (`pace`, `take`): a function whose argument is a slider gives back a pattern without its step count.
- A pattern or a signal is not offered as an argument. The function would read it at the query and not at the note, so it stays in the body.
- `nameRefusal` (`functionName.ts`) keeps the names of upstream free: `register` would replace the function of every part. Its test goes over every method of `Pattern`.
- "Put it into the part again" (`putBack.ts`) writes the chain in place of the call, with the part's numbers for the arguments. The function stays for the others. It
  refuses a pattern as an argument, a slider that is used twice or calculated with, and a body that uses its pattern more than once.

The page has the form (`src/devices/shareForm.ts`): `rackShareForm` asks for the calls, `shareForm` brings them, `rackShare` writes, and `shareResult`
closes the form or puts the reason in it.

### MIDI in the Rack

The MIDI button at the left of each Rack's head (the `midi` component, `src/devices/components/midi.ts`) opens a menu with the ports of this
machine (`MidiBridge.onPorts` -> `RackHost.setMidiPorts`; empty in a remote window, which says hardware MIDI needs
desktop VS Code). It is lit in `--strdltn-midi` when the part sends or takes MIDI. Every choice is one edit, one undo.

- **Out**: None or a port, then a channel of 1 to 16. Written with `midiRouteEdits` and `unmidiEdits` of
  `src/shared/midiRoutes.ts`: `.midi('Port').midichan(n)`. While a part has an out route its audio effects and sends are
  dimmed and the head says "sent to MIDI: the audio effects make no sound". They are not commented out. Expected from
  upstream's `.midi()` (it sends the hap and plays no sound for it), not checked by ear.
- **In**: Off or a port. Written with `midiInEdits` of `src/shared/midiIn.ts` as two separate facts, each visible in the
  song: `.midiin('Port')` at the end of the part, with `register('midiin', (port, pat) => pat)` under a
  `// [str]dltn:` comment written once at the top (on strudel.cc the call does nothing), and the part's own notes off,
  kept in a comment: `note("~"/*off "c3 e3 g3 b3"*/)`. Choosing an input turns the notes off in the same edit; Off turns
  them on again; changing the port leaves them as they are.

The generator cards (Notes, Sequence) have the LED every card has. Off writes `"~"/*off "..."*/` in place of the
string (`generatorToggleEdits`), and the card is dimmed. `readClipSource` (`src/shared/clip.ts`) reads the kept string
as the part's `literal` with `off` set, so the Notes card, the piano roll, the step sequencer and recording show and
write the kept notes: an edit goes inside the comment and the part stays silent until the LED is on again.

A part in clip form (`n("<~@10 Intro@16 Verse@16>".pickRestart(BASS))`, see "Clips of a part") keeps its whole selector
in the comment instead: `n("~"/*off "<~@10 Intro@16 Verse@16>".pickRestart(BASS)*/)`. Every clip goes quiet at once and
the clips object is not touched, so turning the notes on puts the selector back as it was, one edit each way. Upstream
plays a rest; `BASS` is still defined and unused. Turning only the first clip off (what `readClipSource` gave before)
left the other clips playing over the keyboard. The readers of clip form see through the comment: `litCode` of
`src/shared/partClips.ts` turns `"~"/*off ` and `*/` around a `pickRestart` call into spaces, so the offsets stay the
song's own, and `partForms`, `readClipSource`, `clipKinds`, `selectorsPicking` and `selectorBounds` parse that text. The
Arrangement and the Session show and edit the part's clips as before (an edit of the runs lands inside the comment), and
`readClipSource` sets `off` and `selectorCall` (the span of the kept selector). A selector that holds `*/` cannot go into
a comment: MIDI in and the LED refuse with a message and write nothing, as for a string with `*/` or a quote.

The engine plays an input this way (`src/webview/midi.ts`, `withMidiIn` around upstream's transpiler). The transpiler
writes a generator's string as `m('<text>', <offset of the literal>)`; `midiInTranspiled` finds the generator call of
each part with `.midiin` by that offset (for a part in clip form that is on, `n(m('<...>', at).pickRestart(BASS))`) and puts `(await strdltnKeys('Port', 'note', rows))` in its place (notes off), or
`stack(<the call>, ...)` (notes on). The source text is not touched, so the offsets, and with them the ids of the
sliders, stay as they are. `strdltnKeys` is our port of upstream's `midikeys()` over the host bridge: a note on arrives as
`midiIn` from the host, becomes a hap at now plus 0.01 cycles, and is triggered at once through the scheduler's
pattern and trigger, as upstream does. `note` gets the MIDI note, `n` the same number as `n`, and a drum part
(`s`, `sound`) the sound of its row for that note (`drumRowFor`: the General MIDI drum, else rows from C1), else the
General MIDI name. A port that is not connected is listened to anyway with a warning in the song's log, so a keyboard
plugged in later plays and a song does not fail without it. Upstream's own `midikeys()` (@strudel/midi 1.3.0) needs
WebMIDI, which a VS Code webview does not have, and is a top-level `await`, so it is not the form we write.

**L and A** (`src/ui/liveArm.ts`, under M and S at the left of each Rack, and after M and S on each strip of the
Faders view, `src/mixer/stripButtons.ts`). L is a toggle of what the MIDI menu's In writes (`liveEdits` of
`src/shared/midiIn.ts`), on the port of REC IN in Music Controls, one undo step. "All MIDI inputs" is written
`.midiin('all')` (`ANY_INPUT`): the engine posts `midiListen {port: 'all'}` and the bridge passes it every input's
messages, also of an input plugged in later; the computer keyboard plays no part, so it is `'all'` too. `.midiin()` with
no port is not the form: upstream's `register` makes a call with no argument a silent pattern. A device named "all"
cannot be chosen by L. L is lit while the part has `.midiin` (`liveChains` for the strips, `RackView.midi.in` for the
Rack). A arms the part's recording with no editor open (`ClipEditors.armPart`, see "Recording into a clip"); it is red
while armed and blinks during the count-in (`RackView.armed`, `parts {live, armed}` to the Faders page, both from
`MachineControls.armedPart`).

**Pads played by hand.** The pads of the Drum Rack card, the Pads look of the clip window (`src/clip/pads.ts`) and the drum
pads of a control surface are one instrument. `padGrid` (`src/ui/padGrid.ts`) draws them and plays on `pointerdown`, not on a click,
so two fingers play two pads. The Rack sends `rackTap`, the clip window `tap`, a surface calls `PadTaps.tap`
(`src/extension/padTaps.ts`) itself; all end there. It does three things:

1. It sends `tap {part, sound, bank?}` to the engine that plays the song. `playTap` (`src/webview/padTap.ts`) plays it at once:
   `preview` waits for the next beat, which is right for the Browser and wrong for a hand. `tapValue` (`src/shared/padSound.ts`) copies the
   value of a note the part plays near that cycle, so the pad has the part's filter, gain and room, and changes the sound alone. A sample that took over
   a second to load is not played: it would come out of place.
2. While the part records, it hands the tap to `ClipRecorder.tap`, which takes it as a note of the take. Overdub decides as for a
   keyboard: on adds, off replaces.
3. Else it remembers the tap. Nothing is written until the red arrow (`rackCapture`, or `capture` of the clip window) calls
   `PadTaps.capture`. `RackView.tapped` and the clip model's `tapped` light the arrow.

Pads that come on screen load their samples first, so the first tap of a pad does not wait for a download: the Rack sends `rackLoadPads` with
its card, the clip window `loadPads` when Pads is picked, and `loadPads` of `padTap.ts` decodes them through superdough's own cache. While they come, `trackPadLoad`
(`src/shared/padLoading.ts`) reports `padLoad {load}` after 250 ms and `PadLoads` (`src/extension/padLoads.ts`) shows a notice that counts up, says ready and goes; the
sounds that failed are named in a warning. A tap on a pad with no sample yet does the same for its one sound. The step
sequencer loads none: a clip opened on a phone costs no data for sounds it does not play.

`tappedHits` (`src/shared/padTaps.ts`) turns the taps into steps. It takes the last bar tapped; a pause over 2.5 s starts again. With the song
playing the place of a tap is the cycle that was heard. With the song stopped the first tap is step 1, and the tempo of the hand is
fitted within a factor of 1.5 of the song's, with a cost for hits off the beat: without that cost four slow even taps were read as
steps 1, 6, 11 and 16. `addHits` adds the hits to the pattern and takes none out, with a new row for a pad that had none. A note of a
MIDI keyboard plays through the part as before and is not remembered.

**Keys played by hand.** The Piano view of the clip window (`src/clip/keys.ts`) is for a melody part what Pads are for drums: a
keyboard that lies, beside the piano roll that writes. `pianoKeys.ts` in `src/shared/` counts its keys from the width: whole octaves
of white keys a finger can hit, in two rows when it is high enough. Several fingers play, and a finger that slides plays the keys it
crosses. The clip window sends `note {pitch, on}`, and `ClipHand` (`src/extension/clipHand.ts`) does with it what `PadTaps` does
with a tap: it sounds, a take that is armed records it, else it is remembered until the red arrow. `playedNotes`
(`src/shared/keyTaps.ts`) then takes the last bars, as many as the clip shows, with the length each key was held.
superdough has to know a note's length when it starts, so a key always sounds for half a second; the length
that is written is the one the hand held.

The keys at the left of the piano roll send `note` with `heard`: they sound and are not remembered. A drag on them plays with a mouse and
scrolls with a finger. **Sound**, over both keyboards, reads and writes the part's `.s(...)` (`src/shared/partSound.ts`): one
plain sound for the whole part. A sound that is a pattern of several is shown and not replaced.

**A clip goes with its song.** The web page has one page for all its songs. When another song gets it, the clip window closes
(`Viewport.songChanged`) and the host drops its editor (`PageShare.lost`), so a clip is never shown over a song it is not in.

**Which view a clip opens in.** Under a finger with the song stopped, the hand's view: Pads or Piano. While the song plays, and with a mouse,
the sequencer: Steps or Notes. The editor of the Rack always opens the sequencer.

**Pads by MIDI note.** A drum part's pads are played by the note in `// @pads bd=36 sd=38` above the part
(`src/shared/padMap.ts`: `readPads`, `padsEdits`, one key plays one pad), else by General MIDI. `padNotes` of
`src/shared/gmDrums.ts` is the one pad map: recording (`drumRowFor(note, rows, pads)`), live play (`strdltnKeys` gets
the pads as a fourth argument) and the pads' labels read it. In MIDI map mode a pad is outlined; a click sends
`rackPadMap {sound}` and the host waits 10 s for a note on of REC IN (`MidiBridge.captureNote`, beside `captureCC`,
cancelled the same ways: map mode off, another learn) and writes the comment. In map mode a Rack knob on a slider with
`.knob(cc)` shows a `CC n` badge (`RackView.ccs`), and a fader's knob button shows its CC as a badge.

**Monitoring.** While a part is armed (from A or from an editor's Rec) the engine plays REC IN through it as if it had
`.midiin`, notes on, without writing it: the host sends `midiMonitor {chain, port}` to the song's engines and evaluates
the song again (`ClipActions.monitor`, `midiInTranspiled(..., monitor)`), and `midiMonitor {}` when the take ends.

**Latency.** The host stamps each input message with the time it read it (`midiIn.at`, `epochNow`); the engine converts
its own clock to the host's with the ping offset and keeps, for the last 64 notes played into a part
(`src/shared/midiLatency.ts`), the time to the sound scheduled (the trigger call) and to the speakers (the scheduled
audio time through `getOutputTimestamp`, so the device's output latency is in it). Written to the song's log every 32
notes and into `strdltn: Diagnostics`. Measured on Windows 11, VS Code with the test's injected notes
(`MidiBridge.inject`, so the worker's own read is not in it), 7 notes: to the sound scheduled median 2 ms, p95 307 ms
(the first note, while the input was being opened); to the speakers median 60 ms, with 40 ms output latency of the
device. A real controller adds the worker's read and its message to the host, not measured yet. Finger drumming needs
under about 20 ms, so the output latency of the audio device is the larger part.

Messages from the page: `rackMidiOut {port?, channel?}`, `rackMidiIn {port?}`, `rackGenerator`, `rackLive`, `rackArm`,
`rackPadMap {sound}` (Faders page: `live {chain}`, `arm {chain}`); the `RackView` carries
`midi {out?, in?, outputs, inputs}` and `generator.off`.

### Scope card

The last card of every Rack draws the part's wave form live in the track color, flat while the song is stopped. It is
the part's own `._scope()` card when it has one, else an Output card. The engine adds 128 points of the left analyser
of the part's meter (`getFloatTimeDomainData`, 2048 samples, about 46 ms at 44.1 kHz; `scopeWave` keeps the largest
sample of each stretch with its sign) to the spectrum frame it already sends, so there is no second timer: about 20
frames a second per shown part, about 4 KB a second. The frames are asked for whenever a Rack can be seen, not only
when it has a filter. Expected, not measured: the cost of these messages next to the audio of a busy song.

### Filter curve

The Filter device of the Rack draws, on a log axis from 20 Hz to 20 kHz and a dB axis
from +24 to -48, the response of the part's filters in series, over the part's live spectrum.
The band knobs stand on the left of the curve (180 px wide, the card's height), as an EQ Eight of Live; a knob in the
hand moves its band on the curve at once, also on a plain number that is only written on release (`moveBand` of
`src/devices/curve.ts`).

**The response** is computed, not measured. Read in superdough 1.3.0's source (`createFilter` in helpers.mjs, the filter
part of superdough.mjs): `.lpf`, `.hpf` and `.bpf` are each one `BiquadFilterNode` with `Q` set to `lpq`, `hpq` or `bpq`
as written (1 when not written), and `.ftype('24db')` puts a second identical node after it. The Web Audio spec reads `Q`
of a lowpass and a highpass in dB (alpha = sin(w0) / (2 * 10^(Q/20))) and of a bandpass as a plain Q, with the RBJ
cookbook's coefficients, so `rbjDb` is the cookbook and `bandQ` turns Strudel's number into the cookbook's Q: a lowpass is
`lpq` dB loud at its cutoff (1 dB with the default). The unit tests check the cookbook's -3.01 dB at the cutoff for Q
0.707, 12 dB an octave, -6.02 dB for 24dB, a 0 dB bandpass peak. `.ftype('ladder')` runs superdough's `ladder-processor`
worklet for all three filters, which is a lowpass whatever the type (so an `.hpf()` with ladder plays as a lowpass); the
curve draws it as an analog 4-pole ladder with superdough's feedback (`min(8, q * 0.13)`) and makeup gain, and the card
says it is approximate. Not measured against the engine's output.

Dashed curves ("ghosts") show where a cutoff moves: a modulated cutoff with `.range(a, b)` or a mini-notation string of
numbers draws at each of them (at most four) and the solid curve at their geometric middle; an envelope (`lpenv`) draws
the cutoff it opens to, `2^|env|` times the cutoff, as superdough's envelope does with `fanchor` 0. `.vowel("a")` marks
the first three formants of superdough's `vowelFormant` table (F1 to F3).

**Nodes.** One per filter: high-pass cyan, band-pass amber, low-pass in the track color (the palette's cyan `#39c5cf` and
amber `#e5a00d`, the tokens `--strdltn-hpf` and `--strdltn-bpf`). X is the frequency, Y the Q from 0 to 24. A drag moves both; a
slider moves live, numbers are written on mouse-up as one edit of both (`rackKnob` with two changes). The wheel on a
node changes Q by 0.25. A modulated cutoff draws a hollow node that does not move sideways. A double click where there is
no node adds the missing filter nearest to where it was clicked (a high-pass near 100 Hz, a band-pass near 1 kHz, a
low-pass near 5 kHz) at the frequency clicked. The pills 12dB, 24dB and Ladder write `.ftype('...')` in place or at the
end, in single quotes: a plain string, not mini-notation.

**The spectrum.** `meterOrbits()` in `src/webview/main.ts` already gives each part a meter of two `AnalyserNode`s
(fftSize 2048) after its notes (see "Level meters"). While the curve can be seen (the Rack unfolded, the page shown), the
page sends `rackSpectrum {on}`; the host asks the engines of the song (`spectrum {chain}`, the part's engine label
`$lead` or `$#n`, `engineLabel`) and every other engine to stop. The engine reads `getByteFrequencyData` of both
analysers every 50 ms, keeps the louder per bin, cuts the 1024 bins into 64 log bands from 20 Hz to 20 kHz (the loudest
bin of each, `spectrumBins`), and posts `spectrum {chain, bins}`; the host passes the bands of the Rack's part to the
page, which draws them as bars under the curve. No node is added to the audio graph. A page that goes away (the view
hidden: it keeps no page) or a fold stops it. Expected about 1.3 KB a second; not measured.

**Messages.**

| From | To | Message | What |
|---|---|---|---|
| host | Devices page | `rack {rack?}` | The `RackView`: `Rack` with `song`, `playing`, `stale` |
| host | Devices page | `spectrum {bins}`, `rackLive {slider, value}` | The part's bands; a slider moved elsewhere |
| Devices page | host | `rackKnob {changes, phase}`, `rackPin {card, param}`, `rackBypass {card}`, `rackOrder {order}`, `rackAdd {kind, values?}`, `rackSlope {slope}`, `rackSpectrum {on}`, `rackReveal` | What the hand did |
| Devices page | host | `state {..., rack}` | What it drew: `part`, `cards` (`id`, `title`, `bypassed`, `knobs`), `curve` (each band's dB at its cutoff), `spectrumFrames`, `spectrumNonzero` |
| host | engine | `spectrum {chain?}` | Send that part's spectrum, or stop |
| engine | host | `spectrum {chain, bins}`, `caret {offset}` | The bands; where the cursor rests |

**API for the integration test** (`StrdltnApi`, plain data, usable from a plain extensionTestsPath script):
`rack()` returns `song`, `part`, `rack` (the `RackView`: `chain`, `name`, `label`, `color`, `cards` with `id`, `kind`,
`title`, `section`, `order`, `bypassed`, `calls`, `params` of `name`, `call`, `label`, `kind`, `value`, `slider`, `min`,
`max`, `text`; `filter`; `addable`), `page` (the page's report), `spectrum` (`on`, `label`, `frames` passed to the page,
`nonzero` bands of the last) and `lastWrite` (`action`, `line` = the part's text after it, or `refused`).
`rackSelect(song, part)` takes the song as a uri string or a `vscode.Uri` and the part as an index, a name or a label,
and returns `rack()`. `rackKnob(card, param, value, phase?)` (`end` by default), `rackKnobs(changes, phase?)`,
`rackPin(card, param)`, `rackBypass(card)`, `rackOrder(ids)`, `rackAdd(kind, values?)`, `rackSlope(slope)` and
`rackMessage(message)` do what the page's messages do and return the write (`action`, `line` or `refused`).
`rackCurve()` returns `spec`, 64 `points` (`freq`, `db`) and `atCutoff` (`type`, `freq`, `db`); `rackSpectrum(on)`
turns the spectrum on or off as the page does; `rackPage()` is the page's last report. The integration test
(`steps.rack`, pictures `rack`, `rack-curve` and `mixer-stack`) does all of it on `zz-rack-test.strudel` and deletes it.
Checked in headless Chrome with the built page and a fake host on 2026-11-30: the sections and arrows,
a bypassed Distort read back from its comment, the Filter device with a low-pass and a high-pass node, vowel formants
and spectrum bars, and the messages the page sends.


## Central viewport

The song's editor tab has four modes, as Ableton Live's main viewport has two:
Strudel (the Strudel editor), Text (VS Code's text editor), Arrangement and Session. The strip on top of the song (see "Mixer")
switches between Clips, Arrange and Code. They are not in the tab's title bar: VS Code shows at most 9 icons in an editor's title row
and the rest go to "..." (measured: `overflowBehavior: { maxItems: 9 }` of the editor actions toolbar in VS Code 1.10x), other
extensions and git take some, and a title button has no pressed state. The breadcrumbs row takes no extension buttons (the only
other place, `editor/content`, is a proposed API, not for the Marketplace). The title bar has Save alone, while the song has no
file. The context key `strdltn.viewMode` says to the key bindings which view shows.

| Part | File | What |
|---|---|---|
| Modes and history | `src/shared/viewHistory.ts` | `ViewMode`, `visit`, `step`, `otherSongView`; up to 50 places, a new place drops what was ahead. Tests in `viewHistory.test.ts` |
| Host | `src/extension/viewModes.ts`, `ViewModes` | The commands, the context key, Back and Forward, `jump`/`jumped` for a click on a clip's code |
| Page | `src/webview/viewport.ts`, `Viewport` | Hides the code and mounts `ArrangementPanel` in the Strudel editor's page |
| Clip window | `src/webview/clipWindow.ts` | One clip in the place of the view it was opened from: the way back, name, length, and its notes, steps, sample or code. See "Clip editors" |

Strudel, Arrangement and Session are drawn by the engine's page, so the sound and the unlocked audio stay while the mode
changes; Text reopens the tab in VS Code's editor (`toggleMode`), which stops the song as before. The host's
`ArrangementView` sends its messages to each page whose viewport shows the Arrangement or the Session (`setPage`,
through the session's channel as `{ type: 'arrangement', message }`); these pages are its only surfaces. A double click on a clip
in the viewport opens the clip window on that clip; a click in its code goes to the Strudel mode at that place
(`viewJump`, a step of the history). The page loads `dist/webview.css` now (the styles of the pieces it imports).
The code in the clip window is a second CodeMirror view on the editor's state, read-only and without its inline visuals (`src/webview/inlineWidgets.ts`):
upstream's `BlockWidget` gives every view the same canvas element, so with a canvas in sight in both views each took it
back from the other in its mutation observer, without end, and the page froze (measured on 2026-12-26 with
`strdltn.visuals.inEditor` on, 3 of 3 runs; not after the fix, 1 run).

Keys: in the Arrangement and the Session the page answers Space (play, stop), Tab (`nextSongView`: the code, the Arrangement, the Session, and round again; in the code it is a key of `src/webview/codeHand.ts`) and Shift+Tab (the clip
window of the part at the cursor, Live's Device and Clip View) itself (`src/arrangement/songKeys.ts`, message `songKey`),
not VS Code's keybindings. A field keeps its keys; a button in focus is pressed with Enter. After Escape, Tab moves the focus as on
any page until another key is pressed, so a user without a mouse can leave the view; Ctrl+Alt+A and Ctrl+Alt+S show the Arrangement and the Session; Alt+Left and
Alt+Right go back and forward while the Strudel editor's page is in front (VS Code's own Go Back keeps them elsewhere).
Ctrl+Alt+A and Ctrl+Alt+S were not checked against every keymap.

Checked with a muted probe on 2026-11-30, with the buttons still in the title bar: the four modes switch, Arrangement
and Session fill the viewport while the song plays, Text shows the tint. Not checked by the probe: the popup (the
synthetic double click landed on the part heads), Back and Forward across songs.

### Help under the pointer

Resting the pointer on a function name in either editor shows its help: the call with its parameters
(`lpf(frequency)`), its other names, what it does, each parameter with its type, and the example of upstream's reference.
The doc comes from `dist/functions.json` (the build's digest of `@strudel/reference`, the same list as the Browser's
Functions); a synonym finds its function (`cutoff` shows `lpf`). A name inside a string or a comment shows nothing.
The pure parts are in `src/shared/functionHelp.ts` (`wordAt`, `inStringOrComment`, `findFunction`, `helpMarkdown`), tests
beside it. VS Code's text editor has a `HoverProvider` (`src/extension/functionHover.ts`); the Strudel editor has a CodeMirror
`hoverTooltip` (`src/webview/functionHover.ts`) that asks the host with `functionDoc {id, name}` and keeps each answer for
the page's life. A question unanswered in 2 s shows nothing.

**The song's own names.** `songNames` (`src/shared/songNames.ts`) scans the top level for `const`, `let`, `var` and `function`, with the
parameters of a function and its line, in the form of a `FunctionDoc`, so the hover, the signature and the completion of both
editors take them as they take upstream's functions. It is a scan because it is asked while the line does not parse. In the
Strudel editor `src/webview/ownNames.ts` puts them beside upstream's completion: that takes no other source and two completions
in one editor are refused, so upstream's own source is read out of the extension it makes, and both go into one of ours.

**Errors in the code.** `src/webview/songProblems.ts` underlines the syntax error 300 ms after the typing stops (`explainError`). After
an evaluation, also a failed one, it underlines what `unknownWords` (`src/shared/songWords.ts`) finds: names, methods and sounds
that nothing in the page answers to, with the nearest known name (`nearest.ts`). The known names come from the page at that
moment, as `register()` and `samples()` add to them. In doubt a name counts as known: a method only when its chain starts with a string or a Strudel
function and the song has no Hydra, a sound only once the default packs are there and every bank is written out. None of
the shipped songs gets a mark for a function or method Strudel has (checked on 2026-12-31). VS Code's text editor gets the syntax through `typingErrors.ts` and the
error of an evaluation as before.

**Signature help.** While the cursor is inside a call's parentheses, both editors show the call (`delay(level)`) with the
argument being typed in bold, that argument's type and description, and the first line of what the function does.
`callAt` in `src/shared/signatureHelp.ts` scans the text from its start to the cursor: strings (a template literal is
one string), comments and brackets; the innermost open `(` with a name before it is the call (a `[`, a `{` or a nameless
`(` inside it is looked through, `if (` is no call), and its argument is the commas at its own level. Past the last
parameter the reference names, nothing is highlighted. The text editor has a `SignatureHelpProvider` (trigger `(` and
`,`, retrigger `,`) in `src/extension/functionHelp.ts`, which registers the hover, this and the completion together.
The Strudel editor (`src/webview/signatureHelp.ts`) has a `StateField` that provides `showTooltip` and a `ViewPlugin`
that opens it when a `(` or `,` is typed and follows the cursor until it leaves every call, a click moves it, the
editor loses the focus or Escape (Escape goes to the completion list first when it is open); Ctrl+Shift+Space opens it
as in VS Code. Its docs come through the hover's `FunctionHelp` and its cache, with no new message.

**Completion.** In the text editor a `CompletionItemProvider` (trigger `.`) offers the functions whose name or synonym
starts with the word typed (`completionAt`: after a `.` that follows a value, or where an expression starts; not in a
string, a comment or a number, so `.4` offers nothing), ranked by `completeFunctions`: an exact name, then names, then
synonyms. An item shows the signature as its detail and the hover's help as its documentation, inserts `name($1)` (the
name alone when a `(` follows) and then opens the signature help. The Strudel editor uses upstream's own completion
(`isAutoCompletionEnabled` of `@strudel/codemirror` 1.3.0, `autocompletion()` of `@codemirror/autocomplete` 6.20.4, one
copy, which our bundle gets through `@strudel/codemirror` only): function names and synonyms from upstream's
`doc.json` with an info card, chord symbols in a chord's string and `voicing` modes. Its sound and bank names stay empty in
1.3.0: upstream left the import of `soundMap` as a TODO (measured in `autocomplete.mjs`). Upstream has it off by default; we
turn it on with the setting `strdltn.editor.autocomplete` (default on, `EditorSettings.autocomplete`, applied in
`src/webview/editorSettings.ts`) and give the list and its card VS Code's suggest and hover colors
(`src/webview/signatureHelp.css`). It inserts the name without parentheses.

### Parts as blocks

`src/shared/partBlocks.ts` gives each part's block: the comment lines right above `$name:` to the last line of its
statement, and the `$name:` line, from which a part folds. The Strudel editor (`src/webview/partFold.ts`, with
`@codemirror/language` 6.13.1 pinned, the version `@strudel/codemirror` uses, so one instance) folds a part to a bar
in its track color with its name and how many lines it hides, and tints its lines at 6% of the color. VS Code's text
editor (`src/extension/partShading.ts`) has a `FoldingRangeProvider` with the same ranges and a whole-line
decoration per color. Setting `strdltn.editor.partShading`: `tint` (default), `box` (a bar of the color at the left),
`off`; the Strudel editor uses `tint` for now. Collapse and Expand (`strdltn.parts.collapse`, `.expand`, in the menu of
the strip) fold every part in the editor in front. In the text editor the fold arrows of the parts always show
(`editor.showFoldingControls: always` for `[strudel]` in `configurationDefaults`), not only on hover. Folds are view state; nothing is written to the song. The contrast of comments over the tint
was not measured.

## Arrangement view

The Arrangement and the Session are two modes of the song's own tab ("Central viewport" above). One host class (`ArrangementView`)
follows the song in front (the `.strudel` file of the active tab, kept while the focus is elsewhere) and feeds every
page whose viewport shows either mode; the page's `Viewport` mounts one `ArrangementPanel` and tells it its layout
(`setMode`). A page gets the model of its own song only, and a gesture is written into the song of the page it comes
from, so two songs side by side do not edit each other. Clip gestures wait for each other, so each reads the text the last
one left; one that names a part which is no longer at that place is refused. The engines sample their parts only while at least one page shows either mode (`want`). The timeline's
drawing is `src/arrangement/timeline.ts`, the grid `src/arrangement/grid.ts`. Render .mid and Re-enable Automation
are in Music Controls. In the song's tab the timeline's tools go into the strip (`tools` of `ArrangementPanelOptions`) and what the panel has to
say is a line over the view; a panel beside the code on the web has a bar of its own.

- **Arrangement**: a bar ruler with the sections under it, one lane per part (`$name:`) with a header on the left
  (name, track color as a 3px border, M and S), and a clip where a part plays. Each clip has a title strip in the
  track color with the section's name (a clip of a part in clip form: its key, "Clips of a part" below) and a preview: note positions by pitch for a pitched part, ticks per hit for
  drums when the zoom is 16 px a bar or more, else the hit count of each bar as a bar chart. A muted part is drawn at
  42% opacity. The playhead follows the song clock. An overview strip at the bottom shows the whole song with the part
  in view outlined; a click or drag there scrolls.
- **Session**: a DOM grid, columns are parts, rows are sections (scenes), a launch button per scene on the right
  (sticky). A filled cell is what a part plays in that section, in the track color; a part in clip form adds rows below
  the scenes for its clips that no section plays ("Clips of a part" below). The scene that plays has a green
  border and its cells a progress bar; a queued scene blinks amber (steady under `prefers-reduced-motion`) and counts
  down bars and beats until it lands.

### Parts

| Part | File | What |
|---|---|---|
| Sections | `src/shared/controls.ts`, `parseArrangement` | `arrange([bars, part], ...)`, `// @length`, and, new here, `arrange(...BARS.map(...))` with `const BARS = [10, 16, ...]`. Names come from a comment that lists them by index (`0 COUNTDOWN  1 INTRO ... 8 FINAL DROP`, over one or more `//` lines; `sectionNames`), else S1, S2... A scene of an `arrange()` renamed by hand is in a list with its bars, `// Intro 6 = 6 bars`, which names the sections while the bars agree (`renamed`). Music Controls show the same names |
| Sampling | `src/webview/main.ts`, `sampleActivity` | Queries each part's evaluated pattern, bar by bar, in the engine page |
| Pure logic | `src/shared/arrangement.ts` | Which bars to sample, what a hap counts for, the clips, the timeline geometry, the bar a launch lands on, and the messages of the view. Tests in `src/shared/arrangement.test.ts` |
| Host | `src/extension/arrangement.ts`, `ArrangementView` | Not a webview provider: it posts to the pages that show the Arrangement or the Session (`setPage`), and shows a mode through `ViewModes.show` (the test API's `arrangementShow`). Follows the song in front, reads its parts with `readChains`, keeps the last sampling of each song, matches lanes to parts by label (`$:` parts by order, `$#0`, `$#1`; then without mute and solo marks, `laneKey`, so a lane keeps its clips right after an M click; while the text is newer than the sampling (`ActivityReport.code`), each clip shows the picture it had where it was, `src/shared/keepPreviews.ts`), routes seeks, launches and M/S |
| Panel | `src/arrangement/panel.ts`, `ArrangementPanel` | The toolbar, the mode and the host's messages (`handle`); the timeline is `pane.ts` (`TimelinePane`), the editing of automation points `editing.ts`, the state and the lane geometry `state.ts`. One canvas for ruler, lanes and overview, redrawn from a second canvas that holds everything but the playhead; DOM for headers and the Session grid |
| Page | `src/webview/viewport.ts`, `Viewport` | Mounts the `ArrangementPanel` in the Strudel editor's page, forwards the host's messages to it, keeps its view state in the page's saved state |

The panel is a class that mounts into any element: `new ArrangementPanel({ root, post, state, mode })`. All its state is
in its fields (`newArrangementState`), so a page can hold two. It adds no listener to `window` or `document`; `dispose()`
stops its animation frames, its `ResizeObserver` and the theme poll of `themeColors`, and takes its element out. The
saved view state (zoom, follow, snap, folded lanes) is read back through `readArrangementSaved`
(`src/shared/arrangementSaved.ts`), which checks what it gets. Every rule of `arrangement.css` is under
`.arrangement-panel`, so the panel sits in the Strudel editor's webview without restyling it.

### Sampling

After an evaluation that went well, the engine has each part's pattern: our wrapper of upstream's `Pattern.prototype.p`
(`tagChains`) keeps `this` by label before upstream turns a muted label (`_$kick`) into silence. 400 ms later (the new
code's first notes are scheduled first) `sampleActivity` queries `pattern.queryArc(bar, bar + 1, { _cps })` for each
part and each sampled bar, and counts the haps with an onset whose gain, velocity and postgain are not 0 (`audible`).
A part under `.mask()` has no haps where it is masked, which is how our songs switch parts per section. It keeps up to
16 hits a bar with their place in the bar and their pitch (`note` as a number or a name, or `freq`; `n` alone is a
sample index, not a pitch). The result goes to the host as `activity {report}` and from there to the view.

The work is bounded: every bar of a section up to 64 (a longer section at even steps, a bar that was not sampled counts
as the sampled bar before it), at most 1024 bars for the whole song, and it runs in slices of about 6 ms with a
`setTimeout(0)` between them, since the scheduler runs on the same thread. A newer evaluation stops an older sampling.
It runs only while a song tab shows the Arrangement or the Session: the host sends `activity {on}` to every engine when
that changes (and on `ready`), an evaluation while none shows them marks the sampling old, and showing one samples again.

Measured in Node (not in the webview), on 2026-11-29, with the song evaluated by `@strudel/transpiler` and the same
query code: `strdltn-template/examples/12-video.strudel`, 17 parts x 202 bars, 19447 haps, took 3.3 s of query work (`$hhr`
0.55 s, `$riser` 0.46 s, `$bass` 0.42 s); querying 2 to 32 bars at a time instead of one was not faster (3.0 to 3.4 s).
The cost is per hap, not per call. The engine logs `activity: <parts> parts, <bars> bars, <ms> ms` (work time, without
the yields) and the host writes it to Output > strdltn; the integration test records it as `sampleMs`.

A clip is one section of one part, from its first playing bar of the section to its last; rests inside stay in the
clip. Runs of playing bars as separate clips were tried first: 12-video's vocals, one word every other bar, became 49
clips of one bar.

### Messages

| From | To | Message | What |
|---|---|---|---|
| host | engine | `activity {on}` | A song tab shows the Arrangement or the Session, or none does: sample after each evaluation, or not |
| engine | host | `activity {report}` | Sections, sampled bars, per part the bars with hits, and the work time |
| view | host | `seek {cycle}` | A click on the ruler (that bar) or on a section (its start). The seek of Music Controls (`seek` to the engine): at once |
| view | host | `launch {section}` | A scene or a filled cell of the Session grid. Stopped: the host plays the song and seeks to the section once it runs |
| host | engine | `launch {section}` | Jump to the section's start at the next bar line |
| engine | host -> view | `jump {state, section, at, to}` | `queued` until bar `at`, `landed` there (the song now at cycle `to`), or `dropped` by a newer launch or a stop |
| view | host | `take {ask}` | A take of a microphone: record into a cell, stop, cancel, its length, its input, measure the delay. The view gets `take {take}` back (see "Takes of a microphone") |
| host | engine | `take {ask}` | Start, stop, cancel or measure; the engine answers with `take {take}`: the progress, the file, the end |
| view | host | `toggle {chain, button}` | M or S: the same label edit as the gutter and the Faders view (`labelEdit`), then evaluated if playing |
| view | host | `openClip {chain, bar}` | A double click on a clip: the part's clip editor from that bar (see "Clip editors") |
| host | view | `model`, `clock`, `playing`, `mode` | The song's parts, sections and lanes; the scheduler clock (every 400 ms, the page moves the playhead between them by `cps`); play state; mode |
| view | host | `state` | What the page drew, on `report`. For the integration test (`api.arrangement()`, `api.arrangementShow(mode)`) |

### A tick that ends a hair behind a boundary

The Cyclist's ticks are sums of floats, and at 120 BPM every 40th one is meant to end on a bar line. One that ended at 2.0000000000000004 was split at
bar 2 by a scene launch or a waiting evaluation into the old pattern up to 2 and the new one from 2 to that end. Upstream rounds both to fractions, so the query of
length 0 had the notes on the bar line, and the next tick had them again: they played twice, twice as loud (seen in the browser test of the takes, where one
sample fills the bar, then repeated in Node with upstream's patterns). `switchSpans` counts two cycles closer than 1e-9 as one and leaves the boundary to the next tick.

### Checks of what a view sends

A message of a view that writes into the song is checked before its host acts on it (`src/shared/viewMessages.ts`, with
the field checks of `messageCheck.ts`): the Rack, the Faders, Music Controls, the Arrangement and the clip editors. One
that is malformed, or that names a card, a part or a slider the code no longer has there, writes nothing, and Output >
strdltn says why.

### Global launch quantization

Live's global launch quantization, the grid on which a change of the playing song lands: None, 8 Bars, 4 Bars,
2 Bars, 1 Bar, 1/2, 1/2T, 1/4, 1/4T, 1/8, 1/8T, 1/16, 1/16T, 1/32. Our meaning: the song does not change until the
next boundary. It is the song's, so it is in the code (the golden rule): a header comment `// @quantize 1/4`, written
after the leading comments as `// @length` is, by one reader and writer for both (`headerEdits` in
`src/shared/songHeader.ts`). Reading forgives case, spaces and `bar`/`bars` (`readQuantize`); a song without the
header, or with a value that is none of Live's, plays at 1 Bar, Live's default, which is where the launches always
landed. The menu (`src/strip/quantizeControl.ts`, the cell QUANT of Music Controls, beside
the pill in a narrow side bar) shows the value the host reads (`quantize` of the controls state, `songControlsView`)
and a pick sends `{ type: 'quantize', value }`, written as one undo step as the Bars field's edit is
(`controlEdits`). Live's keys for it (Ctrl+0, 9, 8, 7, 6) are left out: VS Code uses them to focus the side bar and
open editor N.

One boundary function for everything: `nextBoundary(now, committed, value)`, the first grid point after
`scheduler.now()` that is also after `lastEnd`, what the scheduler has already queried and sent on its way; None is
`lastEnd` itself. One bar is one cycle and the grid starts at cycle 0; a triplet is two thirds of its straight value,
divided last so a bar line stays a whole number. It lands three things, in both engines, through one `Launches`
object (`src/webview/launches.ts`) that the song's webview and the engine page (`src/engine/songControls.ts`) each
hold:

- **A scene that stays.** After it lands, `SectionLaunch` keeps the scene (`held`) and jumps back to its start at its end,
  until another launch, a seek, a stop or `release` (Back to Arrangement, `src/arrangement/backButton.ts`). Each jump moves
  the song's time line, so the clips launched by hand are shifted with it (`shiftClips`) and play on. The host posts `held`
  to the panels. A song that says nowhere how long it is has no end of a scene, and plays on.
- **A scene launch** (`SectionLaunch`, below) and **a clip launch** (`ClipLauncher`, "One clip") take their cycle
  from it, reading the quantization from the code that plays.
- **An evaluation of the user's code in a playing song** (Ctrl+Enter, Play of a changed song, an edit typed in
  either editor) keeps the old pattern up to the boundary and plays the new one from
  it (`EvalSwitch`, `src/webview/evalSwitch.ts`). Before each evaluation `arm(code)` reads the new code's header; the
  next `scheduler.setPattern` call, which upstream's repl makes with the new pattern (@strudel/core 1.2.6,
  `repl.mjs`), gets a view of it whose `queryArc` answers below the boundary from the old pattern and above it from
  the new (`switchSpans`), as a scene launch answers across its bar. The call is wrapped on the instance and not the
  property `pattern`, which already has two watchers (the scene launch's getter and `slotWatch.ts`). A call that
  follows no `arm` (a render's own `setPattern` in `songTakes.ts`) takes its pattern at once. The switch lands when
  the Cyclist's query (its controls carry `cyclist: 'cyclist'`) reaches the boundary, when a query does not go on
  from the last one (a seek, a scene launch, a stop and a new start: `songMoved`, the old pattern's time is gone),
  or when `now()` passes it (a webview that only draws, whose Cyclist queries nothing); a stop drops it. A second
  edit before the boundary keeps the pattern that is heard. None is upstream's own behaviour: the new pattern from
  the first cycle not queried. A song that is stopped starts with the new code at once. `setcpm` in an edit changes
  the tempo at once: it is set while the code runs, not by the pattern. The clip recording's count-in
  (`recordStart` in `src/shared/midiRecord.ts`) stays a whole bar.
- **An edit a view writes plays at once**, as Live's Mute does at any quantization: Mute and
  Solo (Faders, Arrangement, CodeLens, Rack), the sound hot-swap, the Rack, Drum Rack, step sequencer and piano roll
  edits, macros, snapshots and automation writes. All of them evaluate through `SongSessions.evaluateIfPlaying`,
  which asks `evalTiming('view')` (`src/shared/quantize.ts`) and sends `{ type: 'play', at: 'now' }`; the user's own
  Play and Ctrl+Enter send no `at`, the boundary. The webview hands it to `Launches.next`, and its next evaluation
  arms the switch with None. With the engine page, a silent webview reports `at` with the code it evaluated
  (`evaluated`), and it travels with the page's `play` command (`RemoteSend`, `PlayCommand`, `EngineCommand`) to
  `Engine.play`. Sliders, knobs and faders that move a `slider()` are live values and never evaluate.

One countdown for whatever waits: the clock each engine posts (`EngineClock`, every 400 ms and after an evaluation,
a seek or a landed jump) carries `lands`, the first cycle a change waits for (`Launches.landsAt`, `firstPending`). It
travels through the host unchanged (`readEngineClock` keeps it) to Music Controls, which show it beside the
bar.beat counter, and to the Session, which shows it in the title of the scenes' column; a queued scene shows its own
on its button. All three use `countdownLabel` ("1.3": one bar and three beats). The integration step `quantize`
(checks Q1 to Q5, `src/test/m0/quantize.ts`) records the menu's write, a scene launch at 2 Bars and at 1/4 landing on
its grid, an edit at 1 Bar waiting for the next bar line (at None, nothing waits), and a Mute from the Faders view at
1 Bar with nothing waiting. Measured in a muted test window on 2026-12-05: all five pass, and the screenshot shows the countdown in both places; whether the switch is clean by ear
is expected from reading the Cyclist, not listened to.

### Quantized launch

**A scene that stays while the song is edited.** `SectionLaunch` holds a scene by its place in time. An edit can move that
place: a song of one scene of 16 bars that gets twelve more has some other scene at every later pass of the first. So after each
evaluation (`evaluated`) the scene is looked up again by its name, and the song goes on at the same bar of it, where the new
song has it, on the cycle where the new pattern starts. A launch that waits is aimed again the same way.

A seek moves the scheduler at once and cuts into a beat; a scene launch waits for the next boundary of the global
launch quantization (above; a bar line at the default 1 Bar). The cyclist of
@strudel/core 1.2.6 asks `this.pattern.queryArc(begin, end)` once a tick (about 50 ms) and times each hap from
`hap.whole.begin` against its anchor (`num_cycles_at_cps_change`, `seconds_at_cps_change`). `launchSection` picks the
first boundary after `scheduler.now()` that the scheduler has not queried yet (`nextBoundary`, against `lastEnd`) and
puts a getter on the scheduler's `pattern` property. For the one tick whose span holds that bar line, the getter's pattern
answers with the old place up to the bar and `pattern.early(to - at)` after it: the section, shifted onto the old
timeline, so every hap of that tick is on time. In a microtask after the tick (once the cyclist has timed its haps), the
scheduler is moved as `seekCycle` moves it (`lastBegin`, `lastEnd`, `num_ticks_since_cps_change = 0`,
`num_cycles_at_cps_change`), and the next tick goes on from the section. The target keeps the pass of the loop
(`launchTarget`), so the bar counter does not jump back to bar 1 on a song that already looped. An evaluation while a
launch waits keeps it: `setPattern` writes through the property's setter. Expected from reading the cyclist, not
measured by ear: the integration test records the bar it waited for, that it landed, and the clock after it.

**One clip.** A click on a cell of the grid launches its part alone, as Live's clip launch: from the next boundary
(`nextBoundary`) the part loops that section and the other parts go on; a click on the cell that loops, or on an empty
cell, stops the part at the next bar line. Nothing is written to the code: it is performance state, as automation
playback is. Each part's pattern, as upstream's `.p(label)` gets it at an evaluation, is wrapped by `launchable` in
`src/webview/main.ts`: a `Pattern` whose query reads the part's launch segments (`clipStates`, by label) when it is
queried and plays, piece by piece, the part as the song has it, nothing, or the part `early(offset)` so that cycle `t`
plays the section at `start + ((t - from) mod length)` (`clipPieces` in `src/shared/clipLaunch.ts`, with tests). A
launch therefore needs no evaluation, and an evaluation keeps the launches. A Stop of the song and a scene launch clear
them (a scene takes every part back to the song). The engine reports the launches (`clipLaunches`) and the grid draws a
launched cell outlined in green, a queued one blinking, and the title of a part that stops blinking, then dim.
Measured in a muted test window on 2026-11-30: a part silent in section A, launched to B while A played, read
-15.6 dBFS on its meter while the kick went on; its stop read silence; a scene launch cleared the launches.

### Clips of a part

In Live a column of the Session view is one device chain with several clips in
it. A part holds its clips the same way, in plain Strudel that plays on strudel.cc: an object of named strings, and one
selector string that says which clip plays for how many bars.

    // INTRO 4, VERSE 8, DROP 8 = 20 bars
    const BASS = { A: "c2 ~ c2 eb2", B: "<f2 ab2> ~ c3 g2" }
    $bass: note("<A@4 A@8 B@8>".pickRestart(BASS)).s("sawtooth").lpf(600)

A key of the object is a clip, a cell of the Session grid. A run `X@n` of the selector is a clip of n bars in the
Arrangement; `~@n` is an empty run. Two runs of the same key next to each other are two clips.

**What we measured** in node with @strudel/core 1.2.6, @strudel/mini and the transpiler, on 2026-11-30:

- `pickRestart` starts the clip from its own beginning at every run and loops it while the run lasts. With
  `A: "c2 e2"`, `B: "g2 a2 b2"` and `"<A@2 ~@1 B@2>"`, bars 0 and 1 play c2 e2, bar 2 nothing, bars 3 and 4 g2 a2 b2,
  and bar 5 starts again with A. A clip `"<c2 d2>"` in a run of 4 bars plays c2, d2, c2, d2.
- `pick` keeps absolute time (a 3-bar clip entering at bar 2 starts in its middle); `pickReset` only lines up the
  position in the cycle; `inhabit` and `squeeze` change the clip's tempo. A selector from `arrange()`, or a bare `"B"`,
  restarts every bar, so only the first bar of a longer clip plays: the selector must be one `<...>` alternation. A
  `slider()` or a signal as the selector plays nothing (`resetJoin` drops continuous haps).
- The code of a launch with no run (below), `note("<B@1024>".pickRestart(BASS))` with the song's declarations, evaluates
  with `evaluate` of @strudel/core and the transpiler, and `.late(3)` of it plays B from bar 3.

**Reading**, `src/shared/partClips.ts`. `partForm(code, chain)` (and `partForms(code)` for every part, reading the code
once) says what a part is: `clips` (the first call of the chain is `note`, `n`, `s` or `sound` and its argument is
`"<...>".pickRestart(X)` with `X` an object of the song, a top-level `const`, or written inline), `plain` (that argument is
one plain string in double quotes or backticks: its first edit turns it into clip form), or `other` with the reason (built
by code, `part(...)` lists, a selector of another shape, the off form `"~"/*off ...*/`). `parseRuns` reads a selector:
`<`, then tokens `KEY` or `KEY@n` or `~@n` with whole bar counts, then `>`. A key is a letter, then letters and digits: a
digit first would make mini-notation pick by index. The clip of a cut sample is the order of its slices, not the name of the
sample (`sliceOrder`): `s("breaks165").slice(16, "<Main@8 Chop@8>".pickRestart(BREAKS))`, and the same for `.splice`.

**A clip in several scenes** is one string, so an edit of it is heard in all of them. "Make it a clip of its own" (the `own`
gesture of `clipEdit.ts`) writes the string once more under a free name (`Main2`) and plays that at the bars of the one scene.

**A song without scenes** has its loop as the first one: a length given to it writes `// @length 16` and `// S1 16 = 16 bars`, a
name the same with 4 bars, and a new or a second scene writes two of 4 bars (`firstScenes` in `src/shared/sceneEdit.ts`).

**Sections.** A song with no `arrange()` and no `// @length` takes its sections from the selectors: one section from
each bar where any selector changes run to the next (`selectorBounds`), named from a comment that lists them by index
(`0 INTRO  1 VERSE  2 DROP`) when the count matches, else S1, S2... A comment that lists the scenes with their bars,
`// INTRO 4, VERSE 8, DROP 8 = 20 bars`, wins over the selectors when its scenes add up to their length (`src/shared/scenes.ts`). The sum behind `=` is only for the reader. In a song of plain loops, where no selector says a length, the list itself is the length: a scene typed into it counts, whatever `// @length` still says (clips placed since agree with the list, and keep it), and the next edit of a scene writes both again. The Bars field keeps the list too: the last scene grows, or the scenes behind the new end go. The example above gives INTRO 4, VERSE 8, DROP 8.
Drawing a short clip adds bounds, so the scenes follow the clips.

A list of clips that would pass 100 characters with a new one is written with a line for each clip (`clipLines`).

**Editing**, `src/shared/clipEdit.ts`. `clipGesture(code, chain, gesture, total)` returns the whole new song or a
refusal; the host writes the difference as one `WorkspaceEdit` (`singleEdit`: the text between the common start and end),
so a gesture is one undo step, then evaluates the song if it plays. `total` is the song's length in bars, from
`parseArrangement`.

- The first gesture on a plain part converts it in the same edit: `const BASS = { A: "c2 eb2" }` goes above the part and
  the comments right above it (`// @color`), and the string becomes `"<A@total>".pickRestart(BASS)`, which plays the same.
  The name is the part's in capitals, or `BASS_CLIPS` when the song uses `BASS` already.
- A clip placed over others replaces what it covers, as in Live (`overwrite`). A run cut in two keeps its key on both
  sides, but the right side then starts its clip from the beginning (`pickRestart` restarts at every run), where Live
  would go on from the middle. With one-bar clips there is no difference.
- Every edit fits the runs to `total` (`fitRuns`), cut at the song's end. A selector shorter than the song loops, so its
  first edit writes it out to the song's end (`loopRuns`) and the other bars play the same; the lane draws every pass. A
  plain string converted in a song with no length gets a run that lasts until the string and the bars shown start
  together again (`firstRunBars`). A part whose string is moved in time by a later call (`.slow(2)`, `.early(1)`) is
  refused, as its clips would not be heard at the bars they are drawn on (`timeCall`).
- Draw adds a key with an empty string (`"~"`) and a run of one bar. Paste into the same part reuses the clip; into
  another part it adds a key with the copied string, refused between a drum part and a melody part (`clipKinds`). Add
  and rename write the object and the selector; a new key is the next free letter (`nextKey`).

**The Arrangement**, `src/arrangement/clipEditing.ts`, as Live's Arrangement, snapped to bars:

| Gesture | Writes |
|---|---|
| Click in a part lane | Nothing: the cursor (`marker`, a white line with a dark edge and a flag on the ruler) goes to the nearest bar line, and the clip under the pointer is picked (outlined in the focus color) |
| Drag over the body of a clip or empty space; Shift and a click or an arrow | Nothing: picks bars (`clipPick` with `range`), which may hold several clips |
| Double click empty space | A new empty clip of one bar there (`draw`) |
| Drag a clip's title, Ctrl at the drop | Moves it (`move`), or a copy goes there (`move` with `copy`); a dashed outline shows where it lands. A finger drags the whole clip. Over the Clips button (or with Tab) the Session comes up, and a drop on a scene writes `place`: the clip there, as long as the scene (`src/arrangement/sceneDrop.ts` finds the cell on the page by its `data-scene`) |
| Drag a clip's edge | Longer or shorter from that side (`resize`) |
| Delete, Backspace | The picked clip goes (`delete`) |
| Ctrl+C, Ctrl+X, Ctrl+V | Copy, cut, paste at the insert marker. A copy (`copy`) keeps the clip's key and text in the host (`copyClip`), so a paste (`paste`) works after a cut or a move of the original, and in another song as a new clip; the marker moves to the pasted clip's end |
| Ctrl+D | The picked clip again right after it (`duplicate`) |
| Ctrl+E | The clip in two at the cursor, or cuts at both ends of the picked bars (`split`; `splitsAt` in `src/shared/clipSpan.ts`). Of a clip that is not the same in every bar the second half plays its own bars, see "Clips that move" |
| Ctrl+J | The picked clips as one (`join`) |
| Ctrl+Shift+J | The clip keeps its picked bars (`resize`) |
| Ctrl+R | The name in its title (`src/ui/nameBox.ts`), written by `rename` |

The pane stops these keys (`stopPropagation`), or VS Code would run its own commands of Ctrl+E, Ctrl+J and Ctrl+R too.

**Live's keys.** The keys for the whole song (Space, Tab, F1 to F8, F10, Ctrl+6 to Ctrl+0, the views) are one table,
`src/shared/songKeys.ts`; the panel answers what needs its cursor or its parts, `Viewport.keyed` the rest. `timeKeys.ts` has
those for time in the Arrangement, `gridMoves.ts` those of the Session, `src/clip/rollKeys.ts` those of the piano roll,
whose edits are pure (`src/shared/noteEdit.ts`).

**Time commands.** `timeEdit` in `src/shared/sceneEdit.ts` puts bars of all parts in again, moves them, takes them out or
puts silence in. It is the machine of the scene edits with free bar numbers: scenes that are cut stay two only when
something else comes between their halves. A repeat always starts a run of its own; a clip that lasts over a removal stays
one run. Ctrl+Shift+X only marks the bars, and the paste moves them in one edit, so there is one undo step and nothing to
lose between the two.

**The loop brace.** `SectionLaunch.loop` waits for the next time the song comes to the end of the loop and then goes back,
with the same one-tick jump as a scene. A scene that stays comes before it. The host keeps the brace of each song
(`ArrangementView.loops`) and sends it to the engine with every start; it is view state and never in the code.
`play {cycle}` starts a stopped song at the cursor: the host seeks when the engine says that it plays.

A section picked by name is scrolled into sight, and Follow waits until the playhead comes to it or the song stops
(`ArrangementPane.parked`).

Every gesture is checked first (`gestureProblem` in `src/shared/clipEdit.ts`): whole bars, a clip that starts
inside the song, and a target that fits whole inside it; anything else is refused with the reason in the status bar,
so a run is never cut, dropped or written with a fraction of a bar. The page draws the sections of the current text,
not of the last sampling. A rename of a clip of an object that two parts share rewrites every selector that picks
from it (`selectorsPicking` in `src/shared/partClips.ts`).
| Double click a clip | Its part's piano roll or step sequencer on that clip; in the song's viewport in the clip window, which shows a clip of one sample as its shape. A clip of a generated part (below) goes to the code instead |

A lane of a part in clip form draws its runs as the code says them (`runLane` in `src/shared/arrangement.ts`), named by
key, with the preview of what the engine sampled in those bars: it shows before any sampling and changes with the code. A
plain part draws its sampled clips per section as before. A part that cannot be edited says why in the toolbar for five
seconds. VS Code resolves the Ctrl+D of the Arrangement, a webview view, to the Strudel editor's select-next-match too
(measured in a probe: the next Delete removed the word `setcps` from the code); the editor page now does that action only
while it has the focus and shows the code.

**Generated parts.** A part whose notes are made by code (`$acid: n(irand(2).seg(16))`), which `partForm` reports as
`other`, is a generated part (the off form and `part(...)` lists are `other` too and count the same). The host marks its
lane `generated` (`lanes()` in `src/extension/arrangement.ts`) and its clips are read-only. They come from the engine's
sampling when there is one, one clip per section it plays in, as a plain part's. Before that they come from the code
(`src/shared/generatedClips.ts`): the bars where the automation curve on its `.mask(...)`, when it plays
(`/*auto ...*/`, read with `readAutoMarks`), is above 0 anywhere in a segment, widened to whole bars (`curveSpans`), else
one clip over the whole song. The timeline draws them with a lighter body under diagonal stripes (`hatch` in
`src/ui/canvas.ts`), and a lock and the name "code" in the title strip. A press, drag, Delete or paste on one writes
nothing and says why in the toolbar. A double click goes to the code: in the song's viewport the part's code in the clip window; should the host get an `openClip` for one, it sees `other` in `partForms` and reveals the part's
first line (`revealOffset`) in place of the clip editor. The page's viewport then shows the code if it showed the Arrangement or
the Session (`Viewport.goTo`, which every `select` message of the host goes through). In the Session a generated part has a striped cell
"code" with a lock in each scene where one of its clips is (`cellOf` kind `code`), lit in the scene that plays; a click
says it is read-only, a double click goes to the code. Measured in a probe on 2026-11-30 on `strdltn-template/demo.strudel`:
before play the acid lane showed bars 27 to 42 and 51 to 92; after play five clips, one per section from the VERSE and
from the DROP to 2 bars into the OUTRO; a double click in the bottom-panel view (since removed) opened no clip editor and put the cursor on
`$acid:`.

**The Session.** As in Live, a row is a scene: row i is section i of `parseArrangement`, and a part's cell in it is what
the part plays in that section (`src/shared/sessionGrid.ts`, `sessionRows` and `cellOf`). For a part in clip form that
is the key of its run at the section's first bar (`sceneKey`); a run never splits a section when the sections come from
the selectors, and a run over several sections shows its key in each of their rows, as a clip duplicated in Live's
slots. A `~` run is an empty slot. The keys of a part that no section plays (`unusedKeys`) get rows below the scenes,
one per key across all parts, with a disabled scene button named by the key; their cells launch as any other. A plain
part keeps a cell per scene, filled where it plays; a generated part has a code cell (above). Before this a part in clip
form had one cell per key in the order of its object, so the "Out" clips of a song were at different heights in each
column and a scene launch lit a cell in another row per part. The scene that plays lights its row in every column
(`columnState` in `src/shared/sessionColumn.ts`); a launch by hand lights the launched clip's cell, in the row that was
clicked when the clip shows in several. A click launches the clip from the next bar line (performance state, not written): a clip with a run loops its first run of the song; a clip with no run plays
from code of its own, the song's declarations and the part with its selector set to `"<KEY@1024>"` (`soloClipCode`),
which the engine evaluates beside the song (`src/webview/clipLauncher.ts`, an `alt` segment of `src/shared/clipLaunch.ts`)
and never writes. Measured in a probe on 2026-11-30: with the part's selector all `~` the part was silent, and after a
launch of a clip with no run its meter showed -12 to -17 dB. Expected, not tested: a `slider()` in that code plays its
written value, not where the slider is now. A double click on an empty cell in a scene's row adds an empty clip and plays it over
that section (`draw` with the section's start and length, one edit), so it lands in that row; below the scenes it adds a
clip with no run (`add`). A plain part turns into clip form either way. Ctrl+R on a clip renames it in its
cell, for the bars of the selected cells only (`rename` with `start` and `bars`, `renameAt` in `src/shared/clipEdit.ts`): a clip that
plays elsewhere too gets a second entry in the object, the next cell with the same new name shares it, and an entry that no
bar plays any more goes. The first clip of a plain part is named after the part (`firstClip`), and the Session shows
that name before the part has clips (`clipLabel`). Measured in a probe on 2026-11-30 on `strdltn-template/demo.strudel` and `strdltn-template/examples/12-video.strudel`: after a
click on the scene OUTRO every lit cell, in the bottom-panel view (since removed) and in the song's viewport, was on the OUTRO row.

**The Devices follow.** A click on a cell or a title, or an arrow key, sends `devices` with `quiet`: the Devices show that part when
they are set to one chosen part, and the view is not opened for it (`followPart` in `src/extension/partChoice.ts`).

**Blocks and scenes.** `GridEdits` (`src/arrangement/gridEdit.ts`) turns keys and menus into messages. Several cells
(`src/shared/sessionBlock.ts`) are the gestures of each cell with a `slot` that says which copied clip a paste takes; the host makes
one text of them (`blockGestures` in `src/shared/partGesture.ts`), so a block is one undo step, and a part that cannot be edited is
left and named. `ClipWriter` (`src/extension/clipWriter.ts`) keeps the clipboard and writes everything one after the other.
`sceneEdit` (`src/shared/sceneEdit.ts`) adds, duplicates, deletes or resizes scenes by moving the bars after them in all that lasts as long
as the song: selectors, masks, `arrange()` entries, automation curves, other `<...>` strings of that length, `// @length` and the list
of scenes. A shorter pattern loops on and is left. A run over the edited bars stays one run, so its clip does not start again. The
result is read back, and refused when its scenes are not the ones asked for (scenes made by code). A plain number equal to the old
length (`t % 176`) cannot be followed: it is counted, and the user is told.

**Columns.** `PartHeads` (`src/arrangement/partHeads.ts`) holds the titles of the parts: focus, keys, menu and a second `PlaceDrag`, whose
places are the titles as row -1. It sends `partEdit`, and `ClipWriter.part` writes it with `src/shared/partMove.ts`. A part is its
labeled statement with the comment lines above it, down from the last tag that is the song's (`@title`, `@length`). A move permutes these blocks over
their places, so the empty lines and the code between them stay. When a part would then stand above a `const`, a function or a
`register` that it reads, the blocks it passes are written after it at its old place instead: the order of the columns is the same and nothing is
read before it is declared. `copyPart` keeps those declarations with the part, and `pastePart` adds the ones the song does not have. A copy
of a part whose name is taken gets a copy of its clips object too. A color that came from the place in the song is written as
`// @color` when the place changes. The launches of the engine are kept by label, so they stay with their part; the rows they were launched
from are kept by column and are moved (`moveRows` in `src/extension/arrangement.ts`). The clipboard holds a part or clips, the last copied: a paste of
clips while it holds a part puts in the part. `renamePart` writes only the label, with the signs of mute and solo as they are: the clips object
keeps its name, and a part that was launched goes back to the arrangement. `+ Part` sends `new`, and `addEmptyPart` (`src/shared/emptyPart.ts`) writes a
part in clip form with no clips, `s("<~@8>".pickRestart({}))`: silent, as long as the song, and every cell can take a clip. A part of `s(...)` whose clips
name no sound yet counts as drums (`clipKinds`), so its first clip opens as steps.

**The keys of the Session.** `SessionGrid` keeps the selected cell (`picked`) over every redraw, and gives the focus back to its new
button. Arrow keys move it; Ctrl+C, Ctrl+X, Ctrl+V and Delete become gestures in `src/shared/sessionEdit.ts`. A cell is one scene, so
`clear` empties the bars of that scene only, and takes the clip out of the object when no selector plays it any more; a paste takes the
length of the scene, and the clip's own name when it is free. These messages carry `scenes: true`: when the edit moves the bars the
scenes were read from, `keepScenes` lists the scenes in a comment, or a delete could join two scenes and lose their names.

**The clip editors** take the clip too: `readClipSource(code, chain, clip)` gives the string of clip `clip`, or the
first, so the piano roll, the step sequencer, MIDI recording and the generator cards edit one clip's string as they edit a
plain part's.

**Older songs.** A part arranged with `part(LIST)` and `NAME_IN` lists (the form `strdltn-template/demo.strudel` had before its clips)
plays as before, and its lane is drawn and handled as a generated part's, read-only with the reason. No migration is
written.

Measured in a probe (a VS Code window with the muted kit) on 2026-11-30, on `<A@4 ~@4 B@8>`: a drag of B to bar 5 wrote
`<A@4 B@8 ~@4>`, a drag of A's right edge `<A@6 B@6 ~@4>`, a double click at bar 14 `<A@6 B@6 ~ C ~@2>`, Ctrl+D on A
`<A@6 A@6 ~ C ~@2>`, Delete `<A@6 ~@7 C ~@2>`, Ctrl+C on A and Ctrl+V at bar 15 `<A@6 ~@7 C A@2>`; a Delete on the plain
kick converted it to `const KICK = { A: "bd*4" }` with `<~@6 A@10>`.

### Parts and clips in other authors' forms

Our views read the code as other people write it and edit it only when the user acts, in the smallest span and in the
author's form.

- **Stack members are parts** (`src/shared/songParts.ts`). A labeled part is a part, and so is each member of a part's
  top-level `stack(...)` (two members or more). A member is named by the comment on the line above it, or at the end of
  its line when it starts the line, else as the Faders view names it. Its lane key is its chain's engine key and its
  place: `/0` for the first member of a song without labels, `$#0/2` for the third member of the first `$:`.
- **The engine samples members alone** (`src/webview/stackTags.ts`). Before each evaluation the page wraps the
  evaluation scope's global `stack`, so each member's notes carry their place (`strdltnStack`, a list: a nested stack
  adds its place first, the outer one last). Upstream's own functions (`layer`, `superimpose`) call their imported
  `stack` and are not wrapped. The sampling queries the part once and counts each note for the part and for its member
  (`countBar`). Expected cost: one more `withValue` per member and a copy of each note's value; not measured.
- **Tracks and lanes per part** (`src/shared/partLanes.ts`). The Arrangement and the Session get one track and one
  lane per part; the page's lane index is the part's index. The host (`src/extension/arrangement.ts`) maps a message's
  lane back to its part: M and S of a member write `.hush()` (`memberToggleEdits`, as the Faders view); a launch of a
  member alone is refused (the engine launches by label); a double click on a member's clip shows its code.
- **Clips in other authors' forms** (`src/shared/runSelector.ts`, `src/shared/partRuns.ts`). A selector string is read
  as runs in bars when it is one `< >` of plain steps with `@n` or `!n`, slowed with `/N` or sped up with `*N`: an array
  selector `"<~@8 0@4 1@4>".pickRestart([...])`, a selector at the head of the part, a selector held in a `const` shared
  by parts, stacked steps `[0,1]@12`, and masks of 0 and 1 runs `.mask("<0!3 1 0!12>")`. A step that is a sequence of
  its own (`[~@3 1]`) is not a run, and the part has no form we edit. Our own form stays with `partClips.ts`.
- **A moved clip takes its level and modulation along** (`src/shared/carriedMove.ts`, `src/shared/stackSplit.ts`). It is for
  the gestures that play a clip at other bars: move, copy, duplicate and a drop on a scene. A voice of a `stack(...)`
  becomes a part of its own first, as all voices of that stack do, each with the calls after the stack. That is only done when every such call does the
  same to a stack as to each member (`PER_VOICE`); else the voice is moved inside the stack, or, when a call after it changes from bar to bar,
  the move is refused with the reason. A part with a mask that also changes from bar to bar (`steady.ts`) gets blocks,
  `arrange([12, silence], [8, bass.ribbon(0, 8)])`, instead of its mask. The first time a part gets blocks its old code stays above it
  as a comment, and the page says so (`notice`, the line of `ArrangementPanel.say`). Not carried: the calls after a
  `pickRestart` of named clips, whose clips keep their editors, and automation lanes. A new name for a clip in the Arrangement that
  a mask lets through also makes blocks (`maskInBlocks`): a mask holds only 1 and 0. The tests compare with what upstream plays.
- **Edits in the author's form** (`src/shared/runGestures.ts`). Move, resize, delete, duplicate and draw rewrite only
  the selector string: a run keeps `@` or `!` as written (`A!3` restarts the clip every bar, `A@3` plays it once over
  three, so the style is part of what plays), a rest keeps `~` or `-`, `/N` stays, the spaces and line breaks between
  steps stay. A selector shorter than the song is repeated to the song's length first, so the other bars play the same. A selector shared by parts moves all of them. Copy, paste, add and rename
  are refused for these forms. Each case has a test that the text outside the selector is unchanged.
- **Clips that move** (`src/shared/steady.ts`, `clipBars.ts`). A part that plays for the whole song plays by the song's
  position, so bars 33 to 40 of it moved to bar 9 would play what the part has at bar 9. When the part is not the same in every
  bar, its `arrange` gets entries that carry their own bars: `[8, upper.ribbon(32, 8)]`. `.early(32)` in place of `ribbon`
  was measured wrong: from the second pass of the song on it plays other bars. The first cut starts from the clips the page shows
  (`shown`), so the silent bars become `silence` and the drag moves what is seen. Levels that follow the song outside the
  part's string (`.gain(...)` with a value per section) stay with the position.
- **First cut of a part with no form** (`src/shared/arrangeCut.ts`, `runGestures.ts`). A part that says nowhere when it
  plays (a plain string, code, a stack member) plays for the whole song. Its first cut or insert is written as the
  setting `strdltn.arrangementStyle` says. `arrange` (the default, the form most
  songs by other people with sections use): the part's expression moves into a `const` named after the part, declared on a line
  of its own above the part's statement (above the comment lines over it, so `// @color` and a naming comment stay
  with the part, and with the statement's indent and the file's line ending), and the part becomes
  `arrange([4, bass], [4, silence], [24, bass])`. The name comes from the part's name (`$bass` gives `bass`, an
  anonymous `$:` the comment above it, a stack member its comment or sound); a name the code already uses as a
  variable, or one the song or the transpiler calls (`s`, `note`, `silence`, `arrange`...), gets `Part`, `Part2`... A
  member's `const` goes above the whole statement of its stack. `mask`: `.mask("<1@4 0@4 1@24>")` at the end of the
  part and nothing else. Later gestures on either form rewrite only the arrange's entries (with the author's separator
  between them) or the mask string, and the unit tests check that nothing outside that span changes. An `arrange` of
  bar counts and names (also one written by hand, such as `arrange([16, kick1], [16, drums1])`) is read as the part's
  clips, keyed by the names. One that plays one name is the part's form, not the song's sections: `parseArrangement`
  leaves it out and `selectorBounds` takes the song's length from it. So does an `arrange` of many names that belongs to
  one part: in a song of several `$name:` parts, one inside a named part, or in a `const` that only one named part
  reads, itself or through another `const` (`partLocal`). A muted `_$:` and a soloed `S$:` are parts with no name, as
  `$:`. When a song has only such an `arrange`, it says how long the song is; two parts arranged over the same bars give
  the sections, as many songs are written with no common `arrange` (`partSections`). The break of demo.strudel, `$breaks: arrange([32, silence], [8, a], ...)`, is the break's clips, not 22
  sections of the song. Of the rest, an `arrange` that a `$` statement plays itself wins over one nested in a `const`,
  even when it plays one name, and so does the last line of a song without labels: `$: arrange([176, mix], [6, silence])` is the whole song's form, not the 21 entries of a
  `const breaks` inside `mix` (`songSectionsOf`). `arrange` starts its pattern again in each entry,
  as `pickRestart` does: after a cut, a pattern that changes from cycle to cycle (`<a b c>`) starts over in the next
  entry; the mask keeps the song's own cycle. A plain part is no longer turned into our object form. No lane is
  read-only any more: the Session's striped "code" cells of a part made by code are gone, its cells launch like any
  other part's (check C14 of the integration test).
- **Endless songs.** A song without `arrange()`, `// @length` or selectors is shown as one section `Endless` of 32 bars
  (`FALLBACK_BARS`, 8 before), the last quarter of the timeline fading out (CSS on `.arrangement.endless`). Its first cut
  writes an arrange (or a mask) of those 32 bars; the song then has a length from it (`selectorBounds`, which also reads
  array selectors, masks and a part's arrange; a selector sped up with `*N` gives no sections). Render to `.mid` of such
  a song is 32 bars long now.
- **The bus of a stack in the Faders view** (`stackBuses` in `songParts.ts`, `src/mixer/bus.ts`). The calls after a
  part's `stack(...)` closing `)` are listed as chips titled "Bus" in the group's own strip, the box around the member
  strips. They are shown, not edited there; the Rack of the part edits them.


### Helpers and constants

People write a part's sound once and use it in several: `const kit = x => s(x).bank("RolandTR909")`, then
`$kick: kit("bd*4")`. `follow` (`src/shared/follow.ts`) gives the tree of a part with those names replaced by what they
stand for, so the clip editors (`clip.ts`, `partClips.ts`) and the Rack (`rack/read.ts`) read `s("bd*4").bank("RolandTR909")`.

- **What is followed:** the head of the part's chain, when it is a `const` that holds a chain or a call of a helper: an
  arrow function of one expression, with plain parameters or defaults, and an argument for each. Helpers and consts may
  use others. A function with a body in braces, a spread, `let` and a helper that calls itself are left as they are, and
  so is a name inside an argument (`.hpf(rise)`).
- **The nodes are the song's own.** Only the ones above a replaced name are copied (`origin` is the original), so the
  place of each string and number is its real place in the text. `followedText` writes the chain out as code.
- **An edit goes where the value is written:** to the string at the call (`kit("bd*4")`), or into the helper. The Rack
  says so in the control's tooltip and the clip editor in its notices, with how many parts read it (`sharedAt`).
- **What is new goes into the part,** after the call of the helper (`after`): a knob the code does not have yet, a
  `.velocity(...)`.
- **What is refused:** the power LED and the order of a call written in a helper (a comment there changes every part), the
  LED of notes that several parts play, clips made from a string outside the part, and a knob on a sum of a parameter
  (`speed(137/x)`), which shows its value as code.
- **The pictures of the pattern functions** run the part written out (`writtenOut` in `rack/lensCode.ts`).

### A song split into tracks

The Arrangement has a lane per part, so a song with everything in one `$: arrange([4, intro], [8, stack(drums, bass)])` has one
lane. `planReorganize` (`src/shared/reorganize.ts`) reads that arrange, follows its constants through `stack`, nested `arrange`,
one-parameter helpers and the calls after them, and writes one part per instrument:
`$bass: "<~@4 Drums@8>".pickRestart({ Drums: bass })`. `pickRestart` starts a clip again at every run, as `arrange` starts its
pattern again in every entry. The names of the sections come from their comments, else from the names of their patterns, as a
list above the parts (`// 0 INTRO  1 DROP`).

`SongSplit` (`src/extension/songSplit.ts`) asks when a song comes to the front or 400 characters or more are pasted, once per song and
window, and only when two instruments play at once (`worthReorganizing`). "Not for this song" is kept in the workspace state. The
command is `strdltn.splitSong`.

A call moved from a stack to its members gives the same notes for most functions, not for all. So the engine decides: `compareSong
{code, cycles}` evaluates both versions of the stopped song without playing, counts every note with its time and all its values
(`src/shared/sameNotes.ts`), evaluates the song again and answers `songCompared {notes, different}`. One difference and nothing is
written. Checked in node over 320 songs by other people, those that have such an arrange: no difference in any over one pass.
From the second pass on, 5 of them differ: `arrange` goes on in a pattern longer than its section, `pickRestart` starts it again.
The comparison covers one pass.

## Clip editors

The clip window (`src/webview/clipWindow.ts`) takes the place of the central viewport of the song's tab, one at a
time as Live's clip view. Its head says which view it was opened from and goes back to it (`placeLine.ts`); Escape and the Back button of a mouse do the same.
Another view of the song closes it, since it would come unseen behind it.
The Devices view keeps showing the part's Rack (and a firmware's panel in it) while the notes are edited. The host (`ClipEditors`) talks to a `ClipSurface`; `ClipSlot`
(`src/extension/clipSlot.ts`) gives one on the Strudel editor's page of the song (messages `clipEditorOpen`,
`clipEditor`, `clipEditorClose` to the page, `clipEditor` and `clipEditorClosed` back, through the session's channel),
and the page mounts `mountClipEditor` in the window (held by the `Viewport`).
The head of the window has the name, Rename, Length and the views. What it says of a clip comes from `clipFacts`
(`src/shared/clipFacts.ts`), read from the text again after every edit: a clip of one sound that is no drum opens as the
shape of its sample (`clipSample.ts`), one the clip editor can read as notes or steps, anything else as code
(`clipCode.ts`). After a rename the window follows the clip that starts at the same bar. A page that closes or reloads closes it or gets it
back. A melody part gets a piano roll, a drum part a step sequencer with an Euclid ring. In a short window the velocity
lane shrinks (28 to 64 px, 22% of the height) so the notes keep most of it. The code stays the
song: every edit is written into the part's string as plain mini-notation, so the song still plays on strudel.cc.

Ways in: a fourth button in the line actions of the Strudel editor, after M / S / C, on the first line of a melody part
(three little notes) or a drum part (a pad grid); Expand on the Notes or Drum Rack card of a Rack; a double click on a
clip in the song tab's Arrangement or Session, or Edit the clip in its menu (the editor opens on that clip's first bar); the command
`strdltn.clip.open` (the part under the cursor, in either editor; the Strudel editor is asked with `askCursor`); and
"Open Clip Editor of this part" in the line-number menu of the native editor (`strdltn.clip.openLine`). All of them go
through `ClipOpener` (`src/extension/clipOpener.ts`): it takes the cursor (the native editor's when it shows the song,
else the Strudel editor's page is asked), shows the song in its Strudel editor first (a song in VS Code's text editor
is switched as Ctrl+Alt+M does, a song not open is opened, and the page is waited for until it is ready), selects the
part's Rack in the Devices view, and opens the editor.

### Parts

| Part | File | What |
|---|---|---|
| Which part, which string | `src/shared/clip.ts` | `clipKinds` and `readClipSource`, with acorn as `chains.ts`. Melody: `note(...)`, `chord(...)`, or `n(...)` with `.scale(...)` or with a sound that is not a drum. Drums: `s(...)`/`sound(...)` whose words are all drum names (`bd`, `sd`, `hh`, `tr909_bd`, `bd:3`...) or a part with `.bank(...)`. Finds the string of `note`/`n`/`s`/`sound`, `.velocity(...)`, `.scale(...)`, `.bank(...)`, and the calls after the string that change time or pitch (`fast`, `mask`, `add`...) |
| Mini-notation | `src/shared/mini.ts` | A reader for what we can write back: sequences, `~`/`-`, `[ ]`, `,`, `< >`, `@`, `_`, `!`, `*n`, `?`, `(k,n,r)` on one word, `.`, and `{a b c}%n` polymeters when the caller asks (`parseMini(text, { polymeter: true })`: the step sequencer does, the piano roll does not). `/`, `\|`, `..` and a pattern as an Euclid argument are refused with the reason. `events(node, cycle)` gives a cycle's events; `period` the cycles before it repeats |
| Euclid | `src/shared/euclid.ts` | Bjorklund's pairing as `@strudel/core` 1.2.6 does it, turned `r` steps to the right (`rotate(b, -r)` upstream); `findEuclid` finds `(k, n, r)` for a row |
| Piano roll model | `src/shared/pianoroll.ts` | `readMelody` (notes with start, length, pitch, velocity, chance), `writeMelody`, `melodyEdits`; note names as upstream (`c3` is 48, octave 3 by default); the scales upstream knows by name, for degree rows |
| Step model | `src/shared/steps.ts` | `readDrums` (rows of hits on 16, 12, 32, 24, 48 or 64 steps, from one string or a `stack` of strings), `writeDrums`, `writeDrumCode`, `drumEdits`, and the edits of the page: `toggleStep`, `cycleChance`, `setEuclid`, `setSteps`, `ringOf` |
| Row playing | `src/shared/stepRows.ts` | A row's own length, rate, direction and swing: `setLength`, `setRate`, `reverseRow`, `setDir`, `setSwing`, and how each is written and read back. See "Rows with their own length, rate and direction" below |
| Scale lock | `src/shared/scaleLock.ts`, `src/shared/songScale.ts` | See "Scale lock and the song scale" below |
| Model | `src/shared/clipModel.ts` | `buildClipModel`: the `ClipModel` the page draws, from the source, the string and what the engine played |
| Clips and scene | `src/shared/drumScene.ts` | `openingClip` (which clip a tab opens on), `playingClip` (the clip at a cycle), `sceneBar` and `drumGroups` (every drum part in one bar of the song). See "Clip tabs and the drum scene" below |
| Ways in | `src/extension/clipOpener.ts`, `ClipOpener` | The cursor, the Strudel editor first, the Rack, then `ClipEditors.open`; the commands `strdltn.clip.open` and `strdltn.clip.openLine` |
| Place | `src/extension/clipSlot.ts`, `ClipSlot`; `src/webview/clipWindow.ts` | The one window, on the song's page; the page's side mounts the editor |
| Host | `src/extension/clips.ts`, `ClipEditors` | One tab per part (found again by label, then without mute and solo marks); asks the engine what the part plays; writes the edits. What it keeps of a tab is `ClipTab` (`clipTab.ts`); the recording is `ClipRecorder` (`clipRecorder.ts`) |
| Page | `src/clip/` | `editor.ts`: `mountClipEditor(parent, post)` returns `{ set(message), dispose() }`; it owns the toolbar, the message line and the clip state (`state.ts`), and holds a `PianoRoll` (`roll.ts`: one canvas, keys, ruler, grid, velocity lane), a `StepSequencer` (`steps.ts`: the step grid as DOM, the ring as SVG with three shared knobs) and a `RecordBar` (`record.ts`). No state lives outside that object, so it can be mounted in another view. `main.ts` is the clip tab's page around one editor; the editor's CSS is all under `.clip-editor` (`clip.css`), the page's in `page.css` |
| Engine | `src/webview/main.ts`, `clipHaps` | Queries the part's pattern of the last good evaluation (`chainPatterns`, kept by the `.p` wrapper before a muted part is silenced) for the shown cycles |

### Reading

The grid edits the part's string; what it shows comes from two places. The notes and steps are read from the string
with our reader, because those are what a write changes. What the engine plays is asked for after each evaluation and
when the tab opens (`clipQuery {id, chain, from, cycles}`, answered with `clipHaps`: onsets with a sound, their pitch from
`note` or `freq`, their sample `s:n`, their velocity). Notes the engine plays that the string does not hold are drawn
as grey outlines: a part with `.fast(2)` or `.add(12)` after its string shows both, with a line in the tab that says
so. A part that cannot be written (notes built by code as `irand(12)`, `stack(...)`, `chord(...)` symbols, a string our
reader refuses, drums that change from cycle to cycle) opens read-only and draws what the engine plays, with the
reason. Before the song was evaluated once there is nothing from the engine, and the tab says to play it ("Play the song
to see its notes." on a read-only part, whose grid would otherwise be empty). The engine has a part's pattern only after
an evaluation, and an evaluation starts the song, so a stopped song that was never played has nothing to show. A
read-only part gets no line about the calls after its string.

Length: a melody shows its string's period (the cycles before it repeats, up to 16), and the toolbar offers 1, 2, 4
and 8 bars and that period. Fewer bars than the period is a view: an edit writes the shown bars into their place in
the loop and keeps the others (`wholeLoop` in `src/shared/pianoroll.ts`). Drums show one cycle, and a grid edit is
refused when the string has become `< >` meanwhile. The snap of the piano roll starts at the line's own subdivision
(the smallest of 1/4, 1/8, 1/16, 1/32 that holds every note), or 1/16 for an empty clip.

### Rows with their own length, rate and direction

Each row of a drum grid can play its own way, as Live's per-lane Steps, Rate, Dir and Swing, and stays plain Strudel
(`src/shared/stepRows.ts`; fields `rate`, `dir`, `swing` and `muted` of `DrumRow`, the row's length is `hits.length`):

| Setting | Written as | Where |
|---|---|---|
| Length (a drag across the row's cells to its last step) and rate (8, 16, 32 steps a cycle, or the grid's) | A polymeter: `{bd ~ bd ~ ~}%16` loops 5 steps at 16 a cycle, so rows of different lengths make polyrhythms | In the part's one string, also in a part in clip form |
| Reverse | The row's steps turned around in place | In the string |
| Backward, alternate, random, swing, muted, velocity | `.rev()`, `.palindrome()`, `.shuffle(rate)`, `.swingBy(by, rate / 2)`, `.hush()`, `.velocity("1 .5")` after the row's own string | The sound becomes `s(stack("bd*4, ~ sd", "hh*8".palindrome()))`, and a clip `{ Beat: stack(...) }` |

A call cannot reach one row inside a string, so a row with a direction or swing, or a muted one, is split out as its own string, with
its calls, in a `stack(...)` that replaces the argument of `s`. The rows keep their order: the rows between two split
rows share one string (`stack("bd*4", "~ sd ~ sd".swingBy(0.2, 8), "hh*8")`), and when every row plays forward again
the part goes back to one string. `readClipSource` reads such an argument as `drumStrings` (each string and the calls
after it); `readDrums` reads all strings onto one grid and gives each string's rows its calls. Only `.rev()`, `.hush()`, `.palindrome()`,
`.shuffle(n)` with n the row's steps a cycle, `.swingBy(x, n)` and `.velocity("...")` with a value for each step are read; any other call after a string makes the
part read-only with the reason. A clip can hold such a `stack(...)` too: `ClipEntry.strings` (`src/shared/drumStrings.ts`), and
copy, paste, rename and a clip of its own carry its code; a cut inside the clip or a join is refused. A plain part whose notes are off
cannot split a row out, as its string waits in a comment. A row of the grid's length at the grid's rate is a plain row again (`normalRow`).

Measured against upstream 1.2.6 in `stepRows.test.ts` and `mini.test.ts`: our reader plays polymeters as upstream
does (a lane's step `i` of cycle `c` is its item `(c * per + i) % length`, in that item's cycle
`floor((c * per + i) / length)`). `swingBy(x, n)` delays the second half of each of n slices by x half slices, so x is a
part of one step when n is half the row's rate, and 0.333 is upstream's `swing` (a triplet shuffle). `palindrome`
reverses every second cycle of the pattern: on a polymeter row that is the row's own second cycle turned around, not a
mirror of the first. `.rev()` plays a hit from where it ends, so `"bd*4".rev()` is `"bd*4"`: a backward row is written with every hit
one step long (`[bd ~ ~ ~]*4`), and a string with `.rev()` is read from the ends of its hits, which keeps what a song by
hand plays. `playedStep` gives the step of a row for the playheads.

Strudel has no solo inside a string: S on a row mutes the others of its part, and shows lit while they all are (`isRowSoloed`).

Length, direction, M and S are four buttons beside the name of every row (`src/clip/rowButtons.ts`), and plain signs in the Rack's
Sequence. The step sequencer shows the selected row's length (a knob, besides the drag), rate, direction, Reverse and swing under
its Euclid ring (`src/clip/rowTools.ts`); the Rack's Sequence has the drag and a right-click menu on the row's name.
Both draw the cells past a row's end dim (`beyond`), widen every row of a part to its longest row, and say how it plays in the
tooltip of its name (`rowBadge`). The hand on a row is `rowGestures`
(`src/ui/stepDrag.ts`): the row takes the pointer, so a click is taken from pointerup, a drag to another cell sets the
length, and a keyboard click (detail 0) still reaches the cell. The playhead of a row with its own length is its step in
its loop, counted from the cycles since the clip's first (`clipCycles`). Both editors read the empty rows of `// @drums`
and keep the comment to the rows without a hit (`readPartDrums`, `drumPartEdits` in `src/shared/rack/drums.ts`), so a
row added on a pad shows in the popup before its first hit.

### Clip tabs and the drum scene

A part in clip form (`const KICK = { Main: ..., Build: ... }` and `"<...>".pickRestart(KICK)`) is edited one clip at a
time: both editors write only into that clip's string, and the toolbar has a tab per clip (`clipTabs.ts`) and Follow.
The clip a tab opens on (`openingClip`): the one passed (a double click in the Arrangement or Session),
else the one whose string or selector run (`Build@8`) holds the cursor (of VS Code's text editor when it shows the
song, else of the Strudel editor, sent with the gutter's `openClip` or asked with `askCursor`), else the one playing now
(the engine's last clock, one bar a cycle, the selector looping at its own length, as `pickRestart` plays it), else the
first. `strdltn.clip.open` with the cursor inside a clips object opens the part that uses it. A clip tab sends
`clip {clip}` and turns Follow off; Follow (`follow {on}`) makes the host look at each new bar of the clock and switch
to the clip that plays (it keeps the last clip in an empty run).

The step sequencer is as high as the ring panel beside it: under the last row `drawLanes` draws dim, empty lanes on the
same columns, only whole ones, and they take no height of their own, so a song with many drum parts scrolls as before.

The step sequencer shows every drum part of the song (parts whose clip kind is drums), one group per part with its
name, color and clip at the left, all in one scene: a bar of the song (`sceneBar`). The bar is the one a double click
gave or the bar playing when the tab opened, while the selected clip plays there; else a bar of the selected clip where
it sounds (the cycles of `<~!7 [bd]*4>` before its last are empty) and where the most other drum parts play, the first
of equals. In `strdltn-template/demo.strudel` kick Main gets bar 51, beside snare Beat, clap Main, hh Main and hhr Main. Each other
part shows the clip its selector runs in that bar (counted from the run's first bar, as `pickRestart` restarts),
"rests here" in an empty run; a plain part shows its string. A clip that changes from cycle to cycle shows that bar's
cycle read-only; a part built by code shows only the reason. The selected part (the one opened) is tinted in its track
color. A step, a chance or the ring on another part's row sends `drums {drums, part {label, clip}}`: the host makes that
part the tab's part (its label and clip) and writes its clip as any edit, one undo step; the tint moves at once on the
page, and the Devices view selects that part's Rack (`ClipActions.selected` -> `RackHost.select`), as a click in the
Faders view does. The toolbar says the bar shown. Groups have 84 px heads and 30 px cells, taller than the 22 px of
the bottom panel, and the body scrolls when they do not fit.
The piano roll stays one part. Measured with a probe in VS Code 1.148 on a copy of `strdltn-template/demo.strudel`, 2026-11-30:
five groups on bar 51, Build on bar 50 with kick and snare read-only and clap resting, a click on the snare's first step
wrote `Beat` and moved the tint to `$snare`. Measured again with a muted probe in the popup on 2026-11-30: Expand on
kick's Drum Rack opened the step sequencer over the song tab with the five groups on bar 51 and the Devices view still
on kick's Rack; a click on the snare's first step made `$snare` the part and the Rack switched to snare; Escape closed
the popup; a double click on the bass lane in the Arrangement opened the piano roll of bass Drop from
bar 51 over the Arrangement, the Rack on bass. Not probed: the Strudel editor's cursor picking the clip.

### Writing

Each gesture sends the whole clip back (`notes {notes, velocity}` or `drums {drums}`). The host reads the part again
from the text as it is now, builds the edit with the pure writer, and applies one `WorkspaceEdit` (one undo step), as
the Faders view does; then the song is evaluated again if it plays. Writes wait for each other, so each reads the text
the last one left. The same text again is no edit. A write that cannot be made (the string changed under it, a
velocity set by code) is refused, the tab says why, and Output > strdltn logs it.

The forms we write, the shortest that play the same:

| Clip | Written |
|---|---|
| One cycle | `c3 ~ e3 g3`: equal slots, as few as hold every start and end, `~` for an empty slot |
| A held note | `c3@2` |
| Notes that start and end together | `[c3,e3]` |
| Notes that overlap otherwise | a second line after `,`: `c3 e3 g3 b3, c2`. The highest note starts the first line |
| Several cycles | `<[c3 e3] [g3 b3]>`; cycles that repeat are written once. A clip opened on bar 5 is turned so that bar 5 still plays its first shown cycle |
| Chance | `c3?` (one half), `c3?0.25` (drops a quarter) |
| Scale degrees | `0 ~ 2 4` under `.scale(...)`; note names keep flats when the string had them |
| Velocity | `.velocity("1 0.5 1 1")` after the note call, one value per slot of the whole cycle and never a stack (a stack in `.velocity` plays every note once per line, checked against upstream), `.velocity(0.8)` when all are equal. Written only after a velocity was changed in the tab, or when the line already has a velocity string, so its slots stay in step |
| A drum row | `bd*4`, `[~ hh]*4` (repeats, when the plain form is longer than four steps), `~ sd ~ sd`, `bd(3,8,2)` for a row set by the ring (or a long row that is an Euclid rhythm exactly) |
| Drums | rows as a stack, `bd*4, ~ sd ~ sd`; a string that was one sequence (`bd sd hh`) stays one while no two sounds share a step |

A row cleared by hand stays in the tab, empty, until the tab closes. A note drawn beside others gets the velocity of the notes that
start with it, else the one they all have, else 1 (`drawnVelocity` in `src/shared/pianoroll.ts`). The step count chosen in the toolbar stays while
the string read back still fits it (`hh*8` reads back on 16 steps and is shown on 8).

### Messages

| From | To | Message | What |
|---|---|---|---|
| Strudel editor | host | `openClip {chain, cursor}` | The clip button of a part in the gutter, with the page's cursor |
| host | Strudel editor | `clipEditorOpen {title, chain, clip}`, `clipEditor {message}`, `clipEditorClose` | The popup: open it on a part, a message of the table below for it, take it away |
| Strudel editor | host | `clipEditor {message}`, `clipEditorClosed` | A message of the editor; the popup closed by hand |
| Arrangement | host | `openClip {chain, bar}` | A double click on a clip |
| host | engine | `clipQuery {id, chain, from, cycles}` | What part `chain` (its label, `$#0` for the first `$:`) plays. After each evaluation (`evaluated`) and on the tab's `ready` |
| engine | host | `clipHaps {id, haps?}` | Onsets; no `haps` when the engine has no pattern for the part yet |
| host | page | `model`, `clock`, `playing`, `refused`, `report` | The part's clip (`ClipModel` in `src/shared/clipView.ts`), the scheduler clock for the playhead, play state, a refused write |
| page | host | `notes`, `drums`, `length`, `state` | An edit, another length, what the page drew (for the integration test: `api.clipOpen`, `api.clipShow`, `api.clips`, `api.clipMessage`) |
| page | host | `clip {clip}`, `follow {on}`, `drums {drums, part}` | A clip tab, the Follow toggle, a step of another drum part's group (that part becomes the tab's part) |
| page | host | `scaleLock {scale?, follow?}` | The Scale button: lock to a scale (`follow`: write `.scale(SCALE)`), or unlock without `scale` |
| Music Controls | host | `songScale {action: 'set', value}`, `songScale {action: 'follow', only?}` | Write `const SCALE`; make the literal scales follow it, or the ones equal to `only`. `ControlsState.scale` carries `{ value, following, own }` back |

### Checked

Measured in Node on 2026-11-30, in the unit tests (`mini.test.ts`, `clip.test.ts`), against upstream `@strudel/mini` and
`@strudel/core` 1.2.6 bundled by esbuild (`src/test/upstream.ts`; upstream does not load in plain Node, its import of
`@kabelsalat/web` is stubbed): our reader gives upstream's events for 23 strings (alternation in alternation, `*` on an
alternation, `.`, `!`, `_`, stacks of alternations) and for every `x(k,n,r)` with k <= n <= 32; every written melody
and drum string plays the same onsets as the string it was read from; a velocity string with two note lines plays
each note once. Measured in headless Chrome on 2026-11-30 with the built page and a fake host: the piano roll, the
degree rows and the step sequencer draw, a click adds a note, a velocity drag and a ring knob send their edit.
The integration test (`steps.clips`, pictures `pianoroll`, `pianoroll-edited`, `stepsequencer`) writes
`zz-clip-test.strudel`, opens both clips, adds a note, toggles a step, sets a ring, and records the lines and that the
song still plays.

### Scale lock and the song scale

As Live's Scale mode in a MIDI clip. The choice is the code: a part with
the lock off writes note names, `note("g3 bb3 c4")`, and the roll shows all twelve rows; with the lock on it writes
degrees, `n("0 2 3").scale("g:phrygian")`, and the roll shows the scale's rows only (labelled `2 bb3`), so a dragged note
or an arrow key moves one degree and a recorded key lands on the degree at or below it (`midiToDegree`). The Scale
button sits after Snap: lit, a click writes note names again; dark, it opens a menu with the song scale first and then a
root and its mode (`src/clip/scaleButton.ts`).

Turning the lock on or off converts the string word by word (`mapNoteWords` in `src/shared/scaleLock.ts`), not through
the roll's writer, so rests, chords, `@` weights, `!` and `*` counts, `?` chances, Euclid arguments and `< >` cycles stay
as the user wrote them; only the note words change, the call's name (`note` and `n`) and the `.scale(...)` call. A
`.scale(...)` the part already had (a part that quantized its note names) is replaced, not doubled. Unlock spells the
names with flats when the scale has a minor third, sixth or seventh, or a flat root. Unlock is refused while
`.scaleTranspose()` (or `scaleTrans`, `strans`) follows the string, because it needs the scale. A part whose own notes
are off (`"~"/*off "..."*/`) is refused until they are on.

A note outside the scale is written as the degree below with a sharp, `2#`. Measured in Node with @strudel/tonal 1.2.6
on 2026-11-30: `n("0 2# -1 3b").scale("g:phrygian")` plays G3, Cb4 (= B3), F3 and B3, so the mini-notation keeps `2#` as
a word and tonal adds a semitone per `#` (or `s`) and takes one per `b` (or `f`). The roll reads these words
(`readDegree`, `RollNote.accidental`), draws such a note in the dim color with its `2#` label, keeps the sharp when the
note is moved, and writes it back (`degreeToken`).

The song scale is one constant, `const SCALE = "g:phrygian"` at the start of a line (`src/shared/songScale.ts`).
Parts follow it with `.scale(SCALE)`: plain Strudel, so the song plays on strudel.cc, and changing the constant moves
every such part while parts with note names or their own literal stay. Music Controls show it as a root and a mode
(two selects, `src/strip/songScale.ts`); picking a root writes the constant before the first line of code when the
song has none, and a change replaces only its string. The button after the selects reads "2 of 5": the
parts that follow, of the ones whose scale could. It is lit while some do not, and its menu makes them follow, all or
one scale at a time: `.scale(SCALE)` in place of each `.scale("...")` literal, as one edit. A literal in an octave of its
own (`G2:phrygian`; octave 3 is the default) and a pattern of scales are not counted: the constant has no octave, so
such a part would jump. The scale lock offers the song scale
first and then writes `.scale(SCALE)`; the host reads a part with `.scale(SCALE)` as having the constant's scale
(`withSongScale`), so its rows, recording and unlock work as for a literal.

Measured on 2026-11-30: the unit tests (`scaleLock.test.ts`, `songScale.test.ts`, `clipModel.test.ts`) run the locked
strings through upstream (`upstreamSong`, with the transpiler and tonal) and get the same notes as the note names, also
through `const SCALE`. A muted probe in VS Code clicked Scale, the song scale, the lit Scale and the `...` menu, and
the lines changed as above and back. Expected, not tested: how a part that follows `SCALE` sounds an octave off from
what its author meant (the constant has no octave; a part can add `.trans(-12)`), light themes.

## MIDI clips

A part or a whole song is written to a Standard MIDI
File, and a MIDI keyboard (or the computer keyboard) is recorded into a part through the writers of the clip editors.

### MIDI files

`strdltn.renderMidi` ("strdltn: Render to MIDI file (.mid)"): in the Command Palette, and the note button beside Render in
Music Controls (`transport {action: 'renderMidi'}`), for the whole song; and "Render part .mid" in a clip tab's bar, for
that part.
A quick pick asks for the length: the song's length (`// @length`, else the sum of its `arrange()` sections) first when
it has one, else 8 bars, then 4, 8, 16, 32. The file goes next to the song as `<song>.mid`, or `<song>.<part>.mid`
for one part; a file that is there is replaced only after a modal "Replace".

| Part | File | What |
|---|---|---|
| Query | `src/webview/partHaps.ts`, `PartHaps.midi` | The parts' patterns as the Arrangement samples them (`chainPatterns`, kept by the `.p` wrapper before a muted part is silenced), queried over `[0, cycles)` 8 bars at a time with a pause between, so the window answers during a long song: every onset that makes a sound, with the fields of its value a file needs (`note`, `freq`, `n`, `s`, `velocity`, `gain`, `midichan`, `clip`, `legato`). A stopped song is evaluated first without playing (`repl.evaluate(code, false)`), so the file is the code as it is now; a playing song gives what is heard. At most 20000 haps a part |
| Mapper | `src/shared/midiRender.ts` | `hapToNote`: a pitch from `note` (number or name) or `freq`; a drum sound (`isDrumWord`: `bd`, `tr909_sd`, `hh:3`) is its General MIDI note on channel 10 (`src/shared/gmDrums.ts`: bd 36, rim 37, sd 38, cp 39, hh 42, lt 45, oh 46, mt 47, cr 49, ht 50, rd 51, tamb 54, cb 56, sh 70, perc 75, any other drum word 76). `n` alone is no pitch: superdough 1.3.0 plays a synth from `note` or `freq` only (`getFrequencyFromValue`). Velocity from `velocity`, else `gain`, as 1 to 127; channel `midichan`, else 1 (10 for drums); length times `clip` (or `legato`). `noteEvents`: of two notes of one pitch and channel that overlap, the first stops where the second starts; of two on one tick the louder stays; a note past the end stops there. `audibleParts`: a song render leaves muted parts out, and keeps only the soloed ones when one is |
| Writer | `src/shared/smf.ts` | `writeSmf`: format 1, 480 ticks a quarter, `MThd`, then one `MTrk` per track, every channel event with its status byte (no running status), events on one tick ordered meta, note off, the rest; `FF 2F 00` at the end. `readSmf` parses a file back (running status and SysEx too), for the tests |
| Host | `src/extension/midiExport.ts`, `MidiExport` | The quick pick, the engine query (`midiQuery` -> `midiHaps`; a song without an engine is opened in the Strudel editor), the file, the message |

The file: track 1 holds the song's name, the tempo (`FF 51`, cps * 240 beats per minute, one cycle being a bar of four
beats) and 4/4 (`FF 58`); then one track per part, named after its label without `$` and its marks (`$#0` is
"part 1"). Haps without a pitch or a drum sound are left out and counted in Output > strdltn. Checked in the unit tests
(`smf.test.ts`, `midiRender.test.ts`): the bytes of a small file one by one, variable-length quantities at every
boundary, a rendered song read back.

### A clip as a MIDI file

The menu of a clip (right-click in the timeline, `ClipEditor.menu`) sends `clipMidi {op, chain, start, bars?}`.
`ClipMidi` (`src/extension/clipMidi.ts`) asks the engine for the part's haps from the start of the song to the clip's end, so a clip
made by code gives what it plays.

| Piece | Where | What |
|---|---|---|
| Notes | `src/shared/midiClip.ts`, `clipNotes` | The haps that start inside the clip, from its first bar. A part without `velocity` has its gain as one, which is its place in the mix: those are raised together until the loudest is 100 |
| Out | `clipFile`, `src/desktop/fileClipboard.ts` | A file in the system's temp folder, then on the clipboard as a file: VS Code's clipboard holds only text, so this runs `Set-Clipboard -LiteralPath` (Windows), `osascript` (macOS), `wl-copy` or `xclip` (Linux). Refused when the extension host is remote. Only the read of the Windows clipboard's list is simple to check from a terminal; the macOS and Linux commands are not tested |
| Drag | `src/arrangement/midiDrag.ts` | The `.mid` chip: `DownloadURL` with the file as a data URL. The file is asked for when the pointer enters the chip, since a drag must have its data at its start. Expected to work in a VS Code webview, not tested |
| In | `midiInstruments`, `clipText`, `src/shared/midiPaste.ts` | One instrument per track and channel; channel 10 is drums. Times snap to the coarsest grid that fits (4 to 48 steps a bar). It goes in with the clip editor's paste when the part can take it, else as a new part `$name: note("<~@38 A@8 ~@46>".pickRestart({ A: "..." })).s("triangle")` |

Limits: the string of a clip has no velocities; a note held over a bar line is cut there; a member of a stack has no label in
the engine, so its clips cannot be copied as MIDI.

### Recording into a clip

A clip tab has Rec and a status: Rec arms this part, as a track is armed in Live. Overdub and the input (All MIDI inputs,
Computer keyboard, or one input by name) are settings of the machine in the REC IN row of Music Controls
(`src/strip/recordControls.ts`), kept in `globalState` (`strdltn.recordOverdub`, `strdltn.recordInput`) by
`MachineControls` (`src/extension/machine.ts`), the same owner as MAP; a change reaches a recording already armed
(`ClipRecorder.followSettings`). Music Controls shows the clip armed and its phase (`armed`, from
`ClipRecorder.showArmed`), and its Stop, like `strdltn.stop`, ends a take (`ClipEditors.stopTakes`: what was heard is
written, an armed take is called off) and the previews. The host keeps the recording (`ClipEditors`,
`src/extension/clips.ts`) and the page only shows it.

- **Time**: the host has the engine's clock (`clock {cycle, cps, at}`, every 400 ms) and places a note at
  `cycle + (t - at) * cps - 0.12 * cps`. The 0.12 s is the scheduler's latency (a hap plays 0.1 s after its cycle comes
  up) and an output delay, since a player plays along with what is heard. Expected from reading the cyclist of
  @strudel/core 1.2.6, not measured by ear. A MIDI note keeps the time the worker read it (`at` of its `input` message).
- **Count-in**: armed at cycle c, the count-in is the bar from the next bar line, and the recording starts one bar
  later (`recordStart`), so it starts on a downbeat after four beats. Armed while stopped, the song starts. The status
  shows the beats left; the recording runs for the clip's length (drums: one cycle) and ends there, on Rec (now Stop),
  or when the song stops, and then writes. A stop before the recording started writes nothing.
- **Notes** (`src/shared/midiRecord.ts`): `quantizeTakes` snaps each start to the tab's snap (the step count for
  drums), wraps it around the clip (a 2-bar clip from cycle 0 takes a note of cycle 5 as its second bar), pulls a note
  half a step early onto the first step, holds a note still down at the end until the end, cuts it at its bar line, and
  keeps it at least one step; velocity / 127 in hundredths. Replace writes the recorded notes alone; Overdub adds them to
  the clip (a recorded note replaces an old one on the same step and pitch). `.velocity(...)` is written only when the
  velocities differ or the line has a velocity string. A part in scale degrees gets degrees (`midiToDegree`, the degree
  below for a note outside the scale); `n(...)` without a scale is refused, it holds no pitch.
- **Drums**: a note goes to the row whose sound is its GM drum (38 -> the `sd` row, `tr909_sd` too), else to the rows
  in order from C1 (36 the first row); other notes are ignored. Replace clears the rows first, Overdub adds; a changed
  row loses its Euclid ring, as a hand edit does. Written through the steps writer.
- **Arm without an editor**: A of a Rack or a Faders strip (`ClipEditors.armPart`) arms the same recorder on a tab
  with an `ArmSurface`: no page, the take's end closes it. Count-in, length, REC IN, OVR, Stop and "Armed $x" are
  those of an editor's Rec; the snap is the drum steps or the notes' grid; with Computer keyboard as REC IN it takes
  every MIDI input. One part is armed at a time: A of another part ends the first take. An editor opened on the armed
  part takes the tab over and shows the take.
- **Inputs**: a MIDI recording opens every input (`MidiBridge.listenInputs`), or the chosen one, which starts the MIDI
  worker. The bridge fires `onInput` for every message of an open input, whether a song listens or not; the clip
  editors take note on and note off from it on any channel. The computer keyboard plays while armed: A W S E D F T G
  Y H U J K are one octave from C4 (C1 in a drum tab, so A is the first row), Z and X move the octave, velocity 100.
- **Live**: the host sends `record {view}` when something changed (up to 20 times a second): the phase, the beats
  left, the progress, and what was heard on the clip's grid. The piano roll draws those notes in the MIDI color with a
  red outline over the clip; the step grid outlines the heard steps.
- **Test**: `api.midiInject(port, bytes)` hands bytes to the bridge where the worker's input messages arrive
  (`MidiBridge.inject`), so a recording hears them as it hears a keyboard, without hardware or the worker.

### Messages

| From | To | Message | What |
|---|---|---|---|
| host | engine | `midiQuery {id, chains?, cycles}` | The haps of the parts (all when `chains` is missing) in `[0, cycles)` |
| engine | host | `midiHaps {id, cps, parts?, error?}` | Per part its label and haps; `error` when the song does not evaluate |
| clip page | host | `record {on, snap}` | Rec: arm, or stop and write; overdub and the input are the machine's |
| Music Controls | host | `overdub {on}`, `recordInput {input}` | The REC IN row |
| clip page | host | `key {pitch, on}`, `octave {octave}` | A key of the computer keyboard while armed |
| clip page | host | `renderMidi` | Render .mid of the tab's part |
| host | clip page | `record {view}` | `RecordView` in `src/shared/clipView.ts` |

API for the integration test, usable from a plain extensionTestsPath script: `midiRender(uri, part, cycles)` (no quick
pick, replaces the file, no message; returns the file, the tracks with their note counts, the BPM) and
`midiInject(port, bytes)`. Overdub and the input are set with `browserMessage({type: 'overdub' | 'recordInput', ...})`, and a
recording is armed with `clipMessage(label, {type: 'record', on: true,
snap})` as the page sends it, and `clips()[i].record` gives its phase, `now`, `start`, `end`, the notes heard and the
result. The integration test (`steps.midiClips`, picture `clip-recorded`) renders `zz-midi-test.strudel` and its
`$lead`, reads both files back, records four notes into `$lead` (replace) and two hits into `$drums` (overdub).

## Automation

Moves of sliders are recorded against the song's cycle and written
into the song as Strudel code, which the engine plays as any other code; the song tab's Arrangement draws and edits them
as lanes. Only sliders so far: no code snapshots, mute/solo or deck controls. Song data lives in the song (the golden rule):
no side file.

| Part | File | What |
|---|---|---|
| Curves in code | `src/shared/autoCode.ts` | `curveSegments` and `segmentPoints` (points to `arrange()` segments and back), `curveExpression`, `parseCurve`, `readAutoMarks`, `readAutoLanes`, `autoWriteEdits`, `reduceForCode`. Tests in `autoCode.test.ts` |
| In-place marks | `src/shared/marks.ts` | What the LFO drawer, automation and macros share: `placeMarks` (the part and the call of a mark, none inside a string), `sliderSiteEdits` (where a slider is used), `markKeys`, `sourceRange`, `sortEdits`. Tests through `lfo.test.ts`, `autoCode.test.ts`, `macroCode.test.ts` |
| Points | `src/shared/automation.ts` | `valueAt` (linear, a step where two points share a cycle), `thin` (at most `MAX_RATE` = 50 points a second), `simplify` (Ramer-Douglas-Peucker on the value, tolerance `SIMPLIFY` = 0.2% of the slider's range), `punchIn` and `mergeTake`, `sliderKeys`, and the edits of the lanes. Tests in `automation.test.ts` |
| Host | `src/extension/automation.ts`, `Automation` | Arming, takes, override, the edits of the lanes, the import |
| View | `src/arrangement/pane.ts`, `editing.ts`, `timeline.ts` `drawAutomation` | The lanes under the parts, their heads (name, LED, fold), the editing gestures |
| Music Controls | `src/strip/strip.ts` | Record Automation (empty red circle beside Record, lit while armed) and Re-enable (circular arrow, lit amber when a lane is off) |

### The code

A lane is written where its slider was, as the LFO drawer writes its curves, with what it replaced in a comment:

```js
$drums: s("bd*4").gain(arrange([4, saw.range(0.2, 0.8).slow(4)], [12, "0.8"])/*auto VOL*/)
$bass: note("c2").lpf(slider(800, 200, 4000)/*auto off arrange([2, saw.range(200, 4000).slow(2)], [2, "4000"])*/)
```

On (`/*auto SOURCE*/`): the curve plays and the slider waits in the comment. Off (`SOURCE/*auto off CURVE*/`): the slider
plays and the curve waits. `SOURCE` is the constant's name for a slider in a `const` (each use in a part gets its own
mark, the `const` stays, and the Faders view shows it as not used while the curve plays), else the slider call as it
was written, `.knob(cc)` included.

`arrange` plays each segment's own first N cycles over its N cycles (@strudel/core 1.2.6 `pattern.mjs`: `section.fast(cycles)`
inside a `stepcat`, slowed by the total). So `saw.range(a, b).slow(n)` over n cycles is one straight ramp from a to b, and
a quoted number holds. Measured in node with the 1.2.6 sources: a ramp of 2.5 cycles, a hold of 1.5 and a ramp of 0.25
give the right value on every eighth, and the curve loops at its total. A number is quoted because `arrange` calls
`.fast()` on each segment: a bare number has none, a double-quoted string is mini-notation and has (a single-quoted one is
not mini-notation, so neither is read back). Segment boundaries land on a sixteenth of a cycle (`CURVE_GRID`), values
on 4 decimals. The segments add up to the song's length (`arrange()` of the song or `// @length`), so the curve loops
with the song; without one, the curve ends on the whole cycle after its last point. Points past the song's end are cut
there.

Lanes are named by the slider (`sliderKeys`, `markKeys`): the constant (`KICK_VOL`), else the part and the call it feeds
(`bass.lpf`), else `slider 3`; a name taken twice gets ` 2`. Several marks of one constant are one lane, off when any
of them is off. Cycles are cycles of the song from its start: with `arrange()` or `// @length` the scheduler's cycle
modulo the song's length (the loop taken off, as the Arrangement view draws it), else the scheduler's cycle as it is.
`parseArrangement` skips an `arrange()` followed by `/*auto`: the song's sections are never a curve.

### Recording

Record Automation (`strdltn.automation.record`, the button in Music Controls) arms; there is one arm for the window, as
in Live. While a song plays and the arm is on, every `sliderLive` of that song is a move by hand: an inline slider
dragged in the Strudel editor, a fader of the Faders view, a MIDI `.knob(cc)`, a macro or a snapshot. Each goes into the
take of its slider at the heard cycle: the host's estimate of the scheduler's cycle now (`cycle + (t - at) * cps` from
the last `clock`) minus `HEARD` = 0.08 s. The 0.08 s is from reading the cyclist of @strudel/core 1.2.6:
`scheduler.now()` is the cycle of the scheduler's clock 0.05 s ago (`lastBegin + (t - lastTick - duration) * cps`, with
`duration` 0.05), and a hap sounds `latency` = 0.1 s after its place on that clock, so what is heard is 0.05 s behind
`now()`; the other 0.03 s is a guess for the audio output. Not measured by ear. (The clip recording uses 0.12 s for the
same thing; the two were not compared.) The page sends at most one `sliderLive` per slider per animation frame, or per
16 ms timer while the Strudel editor's tab is hidden (a hidden page gets no frames).

A take holds, per slider, runs: from the first move of that slider to the stop. A jump of the clock (a seek, a scene
launch, the loop of `arrange()`: the heard cycle went back more than 0.05 or forward more than 0.5 cycles between two
33 ms ticks) closes the runs and opens new ones where the clock went, holding the slider's last value. At the stop
(Record Automation off, or the song stops) each run is thinned to 50 points a second, simplified, and punched into the
lane (over the run's cycles the take replaces the curve, the last value is held to the run's end, and the old curve goes
on after it). Then `reduceForCode` simplifies again to `CODE_TOLERANCE` = 1% of the range (a hand on a fader wobbles by more), doubling it until the curve has at most `MAX_SEGMENTS`
= 16 segments, so the line stays readable, and every slider of the take is written as one edit (one undo), on. The song
is evaluated again where it plays, so the curve is heard at once. A slider whose curve plays when a take touches it is
turned off first (the override below), so the hand is heard during the take.

### Override and Re-enable

A move by hand of a slider whose curve plays, while the song plays, turns that lane off (Live's override: the hand wins):
one edit writes the off form at every mark of the slider. The lane's LED goes grey and its curve dashed; Re-enable
lights in the Arrangement toolbar and in Music Controls. Re-enable (`strdltn.automation.reenable`, either button) turns
every lane of the song on, one edit; the LED of a lane switches that lane alone. An inline slider whose curve plays is in
a comment and has no widget, so its override is the lane's LED; a constant's slider stays in the Faders view and can be
moved.

### The old file

Development builds before the curves kept lanes in `<song>.arrangement.json`. That file is not read: the
import was removed before 0.8.0, as no release wrote it. The key `strdltn.automation.offered` may remain in an old
`workspaceState` and is not used.

### Lanes in the Arrangement view

Under the part lanes, one lane per name, 48 px (20 px folded), with a head indented 12 px: a fold arrow, the name in the
editor font, and the LED (`--strdltn-rec` while on). The curve is in the color of the part it sits in, neutral when
none: the area under it at 18%, the line 1.5 px, breakpoints as 3 px circles with the editor background and a ring in
the color (filled when selected, with the value in a pill above), the slider's min and max at the left edge (from the
slider in the comment, or the constant's). Editing follows Live (`src/arrangement/editing.ts`, the shapes in
`src/shared/automationShape.ts`): a click on empty space adds a point, a drag moves a point (held between its neighbours
in time; with Snap on, snapped to a beat when beats show, else to a bar), Shift-drag moves the value at a tenth of the
speed and keeps the time, and a double click or Delete removes a point. A drag on the line between two points (within
6 px of it) moves that segment up or down (`moveSegment`); Shift-drag on it bends it (`bendSegment`: 40 px double or halve
the bend; up pulls the middle up whichever way the segment goes). A drag from empty space draws the curve by hand: the
pointer is sampled on a 1/64-cycle grid (going back draws over), and `drawInto` puts the drawing, reduced to the points
within 1% of the lane's range, in place of the points under it. A bend is the third element of a `Point`
(`[cycle, value, bend]`): the value goes as t^bend over the segment (`valueAt`), and the song writes it
`saw.pow(bend).range(a, b).slow(n)` (`pow` is a pattern operator of @strudel/core 1.2.6, so the curve plays on
strudel.cc); `parseCurve` reads it back, `simplify` keeps the ends of a bent segment, and the timeline draws it in 24
straight pieces. One message per gesture, on mouse-up (`automationPoints {key, points}`), and the host writes the curve
into the song (no points: the slider goes back); the page draws its own copy until the host's lane comes back. A folds
or shows every lane. The lane redraws on every change of the song's text.

The toolbar is in named groups with a bar between them: AUTOMATION (Lanes, On parts, Hide, one switch), GRID (Snap), VIEW (Follow, zoom out, zoom in, Fit). Lanes, On parts and Hide (`autoShow` in the saved view state) say where automation is drawn
(`autoBoxes` in `src/arrangement/state.ts`): in lanes of its own under the parts; over the row of its part, as Live's
automation mode, with no head and no area of its own (the host gives each lane its part, `chain`; a lane of no part keeps
its own lane); or not at all. Over a part, a press edits the curve, not the clips, and on a row with several curves the
one whose line passes nearest the pointer takes it.

### Messages

| From | To | Message | What |
|---|---|---|---|
| Music Controls | host | `automation {action}` | `record` or `reenable`. Music Controls get `automation {armed, overridden}` in their state |
| engine | host | `sliderLive {from, value}` | Every live move |
| host | Arrangement | `model {..., automation}`, `automation {automation}` | `AutomationView`: the lanes with their range and color; armed; overridden |
| Arrangement | host | `automationPoints {key, points}`, `automationOn {key, on}`, `automationReenable` | An edit (no points: the slider goes back), the LED, Re-enable |

API for the integration test, usable from a plain extensionTestsPath script: `automationRecord(on?)` arms as the button
does; `automation(uri)` waits for every write to land and returns `lanes` (`{key, points, on}`, points as a count),
`view` (the lanes as the Arrangement gets them), `code` (the lines with an `/*auto` mark), and the counts of overrides
and takes. `arrangement()` gives `automationLanes` and `automationPoints` from the host, also while the view is closed. A
move by hand is `mixerSlider(index, value)`, the path of the Faders view. The integration test (`steps.automation`,
picture `automation-lane`) records a sweep of `VOL` in `zz-auto-test.strudel` and records the line written, that the
engine plays it without an error, the override, Re-enable, and that no side file appears.

## Tutorial game

The tutorial game (`#6d`, built 2026-11-30) is a game in short stages, in the spirit of `rustlings` for Rust: a stage
is a `.strudel` file with comments that say what to write, a HUD in the Strudel editor checks the code against the
real engine, says what is wrong in plain words, and keeps a score. The reading tutorial
is the one on strudel.cc. The levels are our own text: nothing of
upstream's AGPL docs is copied into them.

### Parts

| File | What |
|---|---|
| `src/shared/levels.ts` | The levels: 5 chapters (Sounds, Drums, Notes, Effects, Arrange), 20 stages. Each has `id` (`1-2`), `chapter`, `index`, `title`, `brief`, `starterCode` (a header with the brief as comments and `// TODO:` lines), `hints[]` (tiered: the last nearly gives the answer), `checks[]`, `solution`, `parSeconds`. Bundled into `dist/extension.cjs` |
| `src/shared/tutorial.ts` | The check language, the scoring, the progress shape and the HUD message. Pure: the unit tests run it in Node, the host runs it on what the engine played |
| `src/extension/tutorial.ts` | `TutorialGame`: the stage files, the attempts, the Hardcore timers, Verify, the progress in `globalState`, the rows of Reference > Tutorial |
| `src/webview/tutorial.ts` | The HUD in the Strudel editor's page: draws what the host sends, the red wash, the green flash, the marked line, the countdown and the sounds |

### Stage files

A stage is `tutorial/<chapter>-<stage>.strudel` in the first workspace folder (`tutorial/1-2.strudel`), made from its
starter when it is missing. The file is kept, so the work shows next time; Retry writes the starter back (through the
open document, so both editors follow). A file is a stage when its path matches `stageIdOfPath` and it is inside a
workspace folder; the page of any other file never gets a HUD. Stages open from Tutorial in the Browser
(category `tutorial`, a group per chapter, one row per stage with its stars as `***` or `**-` in the detail; Play, Enter
or a double click open it), from `strdltn.tutorial.open` (a quick pick without an argument), and from "Play the
tutorial" on the Welcome tab (the first stage not passed yet).

### Checks

A check is data, so a level is data. Every failure says what it heard and what the stage wants, and the line it is about
when it knows one (else the line of the first `// TODO`):

| Kind | Reads | Fails with, for example |
|---|---|---|
| `evaluates` | The engine's evaluation | "The code stops with an error: Unexpected token (2:13)", on the error's line |
| `calls {name, min?}` | The code without comments: `name(` or `.name(` | "I do not see scale() in the code yet." |
| `mini {feature}` | The strings of the code: `multiply` (`*2`), `rest` (`~`), `group` (`[a b]`), `alternate` (`<a b>`), `euclid` (`(3,8)`), `chord` (`[a,b]`) | "No string in the code has a star yet, as in bd*4." |
| `sound {sound}` | The haps: `s` without the sample number | "I do not hear bd yet." |
| `onsets {sound?, count, cycles?}` | Onsets per cycle, in every checked cycle or in the ones named | "I hear 2 kicks (bd) per cycle, the stage wants 4. Try bd*4." |
| `notes {min, pitchClasses?, below?}` | Distinct pitches (`note` as a number or a name, `freq`) | "e3, b3 are outside the scale.", "the highest is eb4, the stage wants all below c3" |
| `chord {min}` | Pitches with the same onset | "I hear single notes, no chord yet." |
| `effect {name, min?, max?, sound?}` | A control in the haps; `lpf` is `cutoff`, `hpf` is `hcutoff` (@strudel/core 1.2.6 `controls.mjs`) | ".lpf() is 3000, the stage wants at most 2000." |
| `bank {bank?}` | `bank` in the haps, any case | "I hear the bank RolandTR909, the stage wants RolandTR808." |
| `parts {min}` | Named parts (`$kick:`) that sound; `$:` and muted `_$` parts do not count | "I hear 1 named part, the stage wants 2." |
| `varies {sound?}` | Whether the checked cycles differ | "Every cycle sounds the same over 4 cycles." |
| `tempo {bpm}` | The engine's cps after the evaluation, times 240 | "The song runs at 100 BPM, the stage wants 130." |

The pattern checks read the first 4 cycles (`cycles` of a stage changes that). A check's `tip` ends its failure message.

### Verify

Verify (the HUD's button, Ctrl+Alt+V, `strdltn.tutorial.verify`) in the Strudel editor first plays the code as
Ctrl+Enter does, so the user hears what is checked (the click is the gesture the audio needs), then sends
`tutorial {action: 'verify'}`. The host asks the engine with `tutorialQuery {id, cycles}`: the page evaluates the code
as it is now (`repl.evaluate(code, false)`: a stopped song stays stopped, a playing one takes the new code) and answers
`tutorialHaps {id, cps, parts, error?, errorFrom?}`, every hap with an onset of every part (by the labels of
`tagChains`) with every plain field of its value. `midiQuery` keeps only the MIDI fields; the checks need the effects
and the bank. Ctrl+Alt+V in the native editor, and the API, verify without playing. The engine of the file is found or
opened as Render to .mid finds it (`engineFor`).

The unit tests run the same checks on upstream Strudel in Node (`upstreamSong` in `src/test/upstream.ts`: core, mini,
tonal and the transpiler bundled once, `slider` as a constant, the parts taken by wrapping `.p` in `beforeEval`): every
solution passes its checks, every starter runs and fails one, and the solution written under the starter's header passes
too. Measured in headless Chrome on the built page with a scratch harness (2026-11-30): the starter of 1.2 gives four
`{s: 'bd'}` haps and fails, the solution passes, a syntax error comes back with its offset, and the HUD draws the fail,
pass and countdown states.

### Score and progress

| Rule | Value |
|---|---|
| Base | 100 points a pass |
| First try (no failed Verify in this attempt) | +50 |
| No hint | +50 |
| Hint | -25 each, at the pass; a pass is worth at least 10 |
| Hardcore speed bonus | 100 times the share of the par time left |
| Combo | The total times x1, x2 from a streak of 2, x3 from 4, x4 from 6 |
| Stars | 1 for a pass, +1 first try, +1 no hint; the best is kept |

The streak counts stages passed in a row. A failed Verify costs the first-try bonus, not the streak; a Hardcore timeout
breaks the streak and the Hardcore streak, and so does a Retry after a failed Verify or a hint. Passes at 3, 5, 10, 15
and 20 in a row play the longer fanfare. Ranks by score: Listener, Beat maker (500), Groover (1500), Producer (3000),
Live coder (6000). `globalState` keeps `strdltn.tutorial` (`readProgress` makes a stored value whole: `score`,
`streak`, `bestStreak`, `hardcoreStreak`, `hardcore`, `sfx`, `stages` by id with `stars`, `best`, `bestSeconds`,
`hardcore`, `passes`) and `strdltn.tutorialHud` (where the HUD was left and whether it is folded, as a webview's own
storage does not outlive its tab). The attempts (fails, hints, the deadline) live in the host only, so a reload of the
window starts a fresh attempt.

### Hardcore

The Hardcore button turns the mode on for every stage. An attempt that starts with it on gets a deadline of
`parSeconds`. The host's timer decides the timeout, not the page, so it works without the page in front. The page draws
the bar from `endsAt` (corrected by the host's clock in `now`), a tick each second of the last five and a heartbeat in
the last three. At zero the wash turns red, "Time is up", and the streaks break; Retry starts a fresh timed run. A pass
after the timeout still counts, without the speed bonus and the Hardcore mark. A stage whose tab was closed when its
time ran out loses the attempt without a penalty.

### HUD

`ToWebview tutorial {hud}` carries the whole HUD (`TutorialHud`: the stage, score, streak, multiplier, rank, stars, the
hints shown, Hardcore, the last result with each check's state, the next stage, `seq` and `event`, `now`, `place`). The
page draws it top right (dragged by its title bar, folded by its arrow), plays the sound of an event once per `seq`, and
reports `tutorialView {seq, wash, message, line, collapsed, secondsLeft, sfx}` after every draw. A failure puts a
translucent red wash over the editor that stays until a Verify passes (or Retry), and marks the line with a line
decoration (a `StateField` added with `appendConfig`). A pass flashes green and plays the fanfare. The sounds are
oscillators on the engine's own `AudioContext`, straight to its destination, with peaks of 0.03 to 0.16, so the song
stays in front (their level against a song was not measured); "Sound effects off" mutes them. The page sends
`tutorial {action}` for `hint`, `retry`, `next`, `hardcore` and `sfx`, and `tutorialPlace {place}` after a drag or a
fold.

### Messages

| From | To | Message | What |
|---|---|---|---|
| host | engine | `tutorial {hud}` | The HUD of a stage file, whole |
| host | engine | `tutorialQuery {id, cycles}` | Evaluate now and send every part's haps |
| host | engine | `tutorialVerify` | Ctrl+Alt+V: do what the Verify button does |
| engine | host | `tutorialHaps {id, cps, parts?, error?, errorFrom?}` | The answer |
| engine | host | `tutorial {action}` | A button: `verify` (after playing), `hint`, `next`, `retry`, `hardcore`, `sfx` |
| engine | host | `tutorialView {view}` | What the HUD drew |
| engine | host | `tutorialPlace {place}` | The HUD moved or folded |

API for the integration test, plain data, usable from a plain extensionTestsPath script:

| Call | Returns |
|---|---|
| `tutorialOpen(id, reset?)` | Opens `tutorial/<id>.strudel` (from the starter when missing or `reset`), waits for its page: `{uri, text}` |
| `tutorialVerify(uri)` | Verify without playing: `{stage, passed, result: {passed, results: [{label, ok, message?, line?}], failed?}, points? (first pass only), score, streak, error?}` |
| `tutorialAction(uri, action)` | A button (`hint`, `next`, `retry`, `hardcore`, `sfx`, `verify`); returns `tutorialState(uri)` |
| `tutorialHardcore(on, parSeconds?, uri?)` | Hardcore on or off; `parSeconds` replaces every par time (0 or none gives them back); starts the clock of stage `uri` |
| `tutorialState(uri?)` | `{progress, stage?, attempt?, hud?, view?, files}`: `attempt` has `fails`, `hints`, `passed`, `deadline`, `parSeconds`, `timedOut`; `view` is what the page drew (`wash` is `fail`, `pass` or `none`) |
| `tutorialReset()` | Forgets the progress and the attempts; the files stay |

The integration test (`steps.tutorial`, pictures `tutorial-fail`, `tutorial-pass`, `tutorial-timeout`) opens 1.1,
verifies the starter, writes the solution, verifies again, opens 1.2 with Next, takes a hint, runs Hardcore with a par of
1 s to the timeout, passes late, and deletes the files and the progress after.

## Guided tour

The guided tour (built 2026-12-01) walks a new user through Strudel code and our views, one callout at a time. It is
not the game above: a code step is checked when the song plays (Play on the bubble or Ctrl+Enter), a view step when the
right thing was clicked, and it goes on by itself. It reuses the game's checks and its engine probe.

### Parts

| File | What |
|---|---|
| `src/shared/tour.ts` | Types, the progress (`readTour`, `passStep`, `stepBack`, `unlockedChapters`), `codeMet`, `judgeCode` (a code step against the engine's probe), `matchesPattern` and `messageMet`, `fixCode` (what Skip writes), `solveCode` (what Solution writes), `lineOffset`, the messages `ToTourPage` and `FromTourPage` |
| `src/shared/tourSteps.ts` | `TOUR_SONG`, `TOUR_FILE` and `TOUR_SECTIONS`: 7 sections, 23 steps. Tests in `tourSteps.test.ts` walk the song from the start: every code step fails before and passes after its fix, Solution writes what the fix writes, `judgeCode` passes each step on the song as upstream Strudel evaluates it, and the song evaluates after every step |
| `src/ui/callout.ts`, `callout.css` | The bubble: importing the module puts it in a page. An arrow and a pulsing ring on the target, `Tour n/23 - <section>`, what to do, what to watch, why the last check failed, Play and Stop (the song), Back, Solution (code steps), Skip and x (stop the tour). It follows the target every 300 ms, as the Rack and the strips are redrawn often |
| `src/extension/tourPages.ts` | `tourPages`: every page the tour can draw in, and every message they send. `setPage` (surface.ts) attaches the Devices, Faders and Browser pages; the Strudel editor's page is attached on `ready` (sessionHost.ts) with its song |
| `src/extension/tour.ts` | `GuidedTour`: the song file, the step shown, the callout to the right page, edits and messages that meet a step, the progress in globalState, the row in Reference > Tutorial |
| `src/extension/tutorialSetup.ts` | Makes the game and the tour and wires them: the game asks the tour which chapters are open, the tour opens the views its steps need; the commands `strdltn.tutorial.open`, `strdltn.tutorial.verify` and `strdltn.tour.start` |
| `src/extension/tutorialApi.ts` | The game's and the tour's part of the API: `tourStart`, `tourAction`, `tourState`, `tourHeard`, `tourReset` |

### Steps

A step is `{ id, target, say, watch, until, open?, part?, fix? }`. The target is a view (`editor`, `devices`, `mixer`,
`browser`) and a CSS selector of its page, or for the editor a pattern of the song (the arrow points at the start of the
line it matches), and `where` in words. We used the hooks the pages already have for their tests (`[data-card="filter"]`,
`.strip[data-chain="1"] .fader`, `[data-macro="0"]`, `.slots .slot`, `.session .slot.filled`, `.seq-cell`), so no view
gained a `data-tour` attribute; the selector field takes one for an element without a hook. `until` is either code
or a message a page sends anyway, as a pattern (`{ type: 'rackKnob', phase: 'end' }`, `{ type: 'arrangement', message:
{ type: 'launchClip' } }`). The song tab's mode is not a page message: the host's `onViewMode` hands it to the tour as
`{ type: 'viewMode', mode }` from the editor.

A code step is not met by an edit. When the song's page says `evaluated` (Ctrl+Enter, or Play on the bubble) the host
asks the engine for a probe of 2 cycles (the game's `tutorialQuery`) and `judgeCode` passes the step when: the regular
expressions match the song with its comments blanked (only the color step reads comments, `comments: true`), the
game's code checks (`calls`, `mini`) pass, the code evaluates, a part that is not muted has haps, and the step's
`hears` checks pass (the game's hap checks: `sound` rim, hh or sd, `notes` of C minor, `varies`, `effect` lpf or room).
Otherwise the bubble shows why (`note`). So `s("bd*2 sd", rim(3,8))` (rim after the string) fails: `rim(3,8)` is
mini-notation and works only inside the quotes, which the step's text now shows whole. Coming forward to a code step
whose text is met already asks the probe at once. `solution` on a code step is the whole expected line and the lines it
replaces (`line`, a regular expression): Solution writes it over a line the learner changed more than asked, and falls
back to the fix when the line is missing.

| Section | Steps | Opens chapter |
|---|---|---|
| Sounds | play (Ctrl+Enter), `s("bd sd")`, a sound clicked in the Browser | 1 Sounds |
| Rhythm | `bd*2`, a cell of the Sequence card, `, rim(3,8)` | 2 Drums |
| Notes | `n(...).scale("C2:minor")`, a double click on the Notes card (piano roll), `<0 3>` | 3 Notes |
| Effects | `.lpf(600)`, the Filter card's knob or curve, `.room(.5)`, the bass fader | 4 Effects |
| Parts and colors | `$hats:`, `// @color cyan`, M of the drums in Faders | none |
| Clips and the song | Arrangement, Session, a cell launched, back to the code | 5 Arrange |
| Sliders and macros | `.lpf(slider(...))`, macro knob 1, snapshot slot 1 | none |

### Flow

The host sends `tourCallout` to every page of the target's view (for the editor, only the tour song's page) and
`null` to the others. Each page answers `tourShown {step, found, docked}` once per step. When no page found the target
within 1.5 s (the view is closed, the song shows the Session, the panels are hidden), the bubble docks at the top of the
song's tab with `Where:` in words. A target in VS Code's own UI
is docked from the start: a page cannot point outside itself. A met step turns the bubble green ("Done.") for 1.2 s,
then the next step. Back shows the step again without passing it. Skip of a code step writes its `fix` through the
open document, so the steps after it find the code they expect. A step with `open` shows Devices or Faders through
their `Place.reveal()` only when they are not on screen (it keeps the keyboard in the song), and the Browser with its
Sounds category; `part` makes the Rack show that part (`RackHost.select`).

The bubble never covers the code. In the Strudel editor the page gives `locateCallout` the right edge of the text of
the code lines on screen (`codeRight` in `src/webview/tutorial.ts`, 0 while the Arrangement or Session shows), and the
bubble sits right of it at the height of the target line, or, docked, at the top right. With no room there the page
reports it as not placed, the host docks the bubble in the Browser (or the song's tab when the Browser has no page) and
the editor keeps the ring on the line. Once a step's bubble moved, the target page's reports are not acted on again
(`dockedStep`), so a ring-only page does not start the docking over. Play and Stop of the bubble play or stop the tour's
song through its session (`TourActions.transport`); a click on the bubble is a click in a webview, and the song was
started by a key in the page at the first step, so the audio may start.

The "click here to enable sound" overlay of the engine page goes away by itself when the `AudioContext` reaches
`running` (`audioUnlocked` on `statechange`), and the request it held runs then. The cause we expect, read in the code
and not reproduced: a resume that takes longer than `withAudio` waits (1.5 s, on the first open of a page) shows the
overlay, and the context runs a moment later. There is one `AudioContext` per page (superdough's `getAudioContext`);
the tour's page has no second one.

### Song and progress

The song is `tutorial/tour.strudel` of the first workspace folder, written from `TOUR_SONG` when missing and kept: the
code is the song. `stageIdOfPath` wants `<n>-<n>`, so it gets no HUD. globalState keeps `strdltn.tour`: `step`,
`sections` done (the last step passed, met or skipped), `met` and `finished`. Start goes on from `step`; after the
last step it starts again at step 1.

### Game chapters

A chapter of the game is locked until the section that opens it is done: its rows in Reference > Tutorial say
`locked` with the section in the detail, the quick pick of `strdltn.tutorial.open` says `locked`, and opening one says
which section opens it, with a button that starts the tour. "Play the tutorial" on the Welcome tab opens the first open
stage, or the tour while every chapter is locked. The API's `tutorialOpen` opens any stage, for the test. The tour has
its own row, `tutorial:tour`, first in Reference > Tutorial, and a "Start the guided tour" button on the Welcome tab.

### Measured

Measured on 2026-12-01 with a scratch probe in a muted VS Code window, every step skipped through: the bubble found
its target in the Strudel editor (the drums and bass lines), the Browser (a sound row, Sounds shown), Devices (the
Sequence, Notes and Filter cards of the part the step selects), Faders (the bass fader, M of the drums, macro knob 1,
snapshot slot 1) and the Session (a cell); the three steps on the views, then in the title bar, docked in the song's tab, and
`strdltn.view.arrangement` and `strdltn.view.session` met them. The Browser's play buttons show on hover only, so
that step points at a row. A bottom panel is often lower than a fader or a Rack card plus the bubble: the bubble then
sits beside the target without an arrow, and a card past the end of a Rack is scrolled into sight once per step.

## Status bar

One item on the right of the status bar says what the song in front does. It replaced a
line of debug text in the corner of the webview.

| Text | When |
|---|---|
| `strdltn: loading` | The webview has no content yet |
| `strdltn: stopped`, `strdltn: playing` | The scheduler of that webview |
| `strdltn: click in the editor for sound` | The click overlay is up (see "Starting audio"). "stage" in the stage |
| `strdltn: error in the code`, `strdltn: playing, error in the code` | The last evaluation failed. Red background. The message is in the tooltip |
| `strdltn: <file> playing` | The tab in front is not a Strudel file and that song plays in another tab |

"The song in front" is the session whose panel is active (the Strudel editor or the
stage), or the stage of the native editor that is active. A Strudel file in the native
editor that has not played yet has no session and shows `stopped`. In any other tab the
item is hidden, unless a song plays in the background.

A click runs `strdltn.togglePlay`: stop when that song plays, play otherwise.

The webview sends `state` when the scheduler starts or stops, when the `AudioContext`
changes state, and when the overlay comes or goes.

## Stop

`strdltn.stop` (Ctrl+.) stops the song in front. When nothing plays there, it stops the
song that plays in another tab, the one the user was in last. So the key always ends a
sound that is heard, and a second press ends the next one. `strdltn.stopAll` stops
every song. It has no key.

## Errors in the code

Upstream reports a failed evaluation through `onEvalError`, as an `Error`. The webview
sends it to the host (`evaluated {error}`), and the host sets one diagnostic on the
document, with the source `strdltn`. It shows in the Problems view and as a squiggle in
the native editor. The Strudel editor is a webview and shows no squiggle. The status bar
item turns red in both.

An error is a message. Only a syntax error carries a position. `locateError` in
`src/shared/diagnostic.ts` finds a place by rule, in this order:

| Rule | Error | Place |
|---|---|---|
| position | A syntax error from the parser (acorn), which has `pos` | That character |
| mini line | `[mini] parse error at line N: ...` | Line N |
| name | `x is not defined` | The first use of the name `x` |
| call | `....x is not a function` | The first call of `.x(` |
| shown call | A message that shows a call, as our MIDI messages do: `... for example midin('...')` | The first call of `midin(` |

The last two take the first place the name is written outside a comment
(`withoutComments` blanks comments and skips strings, so the `//` of an address in a
string stays code). Before that, the `.midi()` in the header of
`examples/09-midi-out.strudel` took the mark. When the name is written more than once in
the code, that may still be the wrong one. An error that no rule places goes on the first
line.

The diagnostic is removed by the next evaluation that works, by closing the editor, and
by any edit of the document. After an edit the range would mark other text, and nothing
can check the code again without playing it. The status bar keeps the error and its
message until the next evaluation.

A sound that is not found, or a sample that does not load, is not an evaluation error.
It happens later, while the pattern plays, and only goes to Output > `strdltn`.

## Theme and font

| Setting | Default | Meaning |
|---|---|---|
| `strdltn.editor.theme` | `strudelTheme` | One of the 39 themes of `@strudel/codemirror` 1.3.0. It also colors the stage |
| `strdltn.editor.fontFamily` | empty | Empty: `editor.fontFamily` of VS Code |
| `strdltn.editor.fontSize` | 0 | 0: `editor.fontSize` of VS Code |

The host resolves the three values (`editorSettings`) and sends them with `init`, and
again as `settings` when one of them changes, so no reload is needed. Upstream keeps
theme and font in a store (`codemirrorSettings`) that `StrudelMirror` reads when it is
created. The webview sets the store before it creates the editor, so the editor never
shows the upstream defaults first, and calls `setTheme`, `setFontSize` and
`setFontFamily` on an editor that exists.

The list of themes in `package.json` is a copy of the keys of upstream `themes`. It has
to be checked when `@strudel/codemirror` is updated.

## Content Security Policy

The webview CSP is relaxed in five places. Each one has a reason:

| Rule | Reason |
|---|---|
| `script-src 'unsafe-eval'` | Strudel evaluates the user's code |
| `script-src data:` | superdough loads its AudioWorklets from `data:` URLs |
| `script-src https://unpkg.com` | Upstream `initHydra()` imports `hydra-synth` from there at run time. Our wrapper names one version (`HYDRA_SRC` in `src/webview/visuals.ts`), unless the song passes a `src` |
| `style-src 'unsafe-inline'` | CodeMirror and the Strudel themes inject style elements |
| `connect-src https:` | Sample packs from the network |

A song is a program: it runs in its page with `'unsafe-eval'` and may send to any `https:` address. What limits it is
what the page can reach:

- **Files:** `songRoots` (`src/extension/pageResources.ts`) lists the only folders the page may load from: every samples
  and firmware folder that could belong to the song, `.strdltn/` of its workspace folder, the global firmware cache and
  `dist/`. Before 0.8.0 it was the whole workspace. The engine page's server still serves the whole workspace folder,
  behind its token.
- **Messages:** `pageMessageProblem` (`src/shared/pageMessage.ts`) checks the shape of each message that writes a file or
  edits the song, before `Session.receive` acts on it. A wrong one is dropped with a line in the output.
- **Downloads:** the native fm1-live is checked against the sha256 of its release (`integrity` in
  `src/shared/nativeFm1.ts`); a new version of it needs the new sums there.

## Upstream facts

Read from the 1.2.6 / 1.3.0 packages in `node_modules`:

- Every `@strudel/*` dist imports its siblings as external packages, so the bundle has
  one copy of `@strudel/core` as long as the versions line up. We pin exact versions for
  that reason. A second copy of core would break pattern registration.
- The inline widgets are registered in `@strudel/codemirror` (`widget.mjs`), not in the
  website. That is why hosting `StrudelMirror` gives us all of them.
- `StrudelMirror` calls its `beforeEval` option with no arguments. The code has to be
  read from `mirror.code`.
- `StrudelMirror` sets an inline `display: block` on its root. Hiding the root needs
  `!important`.
- `StrudelMirror` builds the editor state itself and takes no extra extensions. We add
  our change listener afterwards with `StateEffect.appendConfig`.
- `@strudel/core` has a `SharedWorker` clock that is only used with the `sync` option.
  We do not use it.
- `initHydra()` creates its own canvas through `getDrawContext` and takes a `src` option
  for where to load `hydra-synth` from.

## Performance of a playing song

How the engine page keeps its cost down while a song plays, and does almost nothing when it does not.

### Stutter probe

`__strdltnTest.perf` (`src/webview/testHook.ts`) has `start()` and `read()`: a `StutterProbe`
(`src/webview/stutterProbe.ts`) counts, over the window `start()` opens, how late the scheduler wakes up, the 50 ms
slots it drops, the lead of each wake-up's first note, long tasks and the output underruns of Chrome's
`AudioContext.playbackStats`. Upstream's Cyclist reads `pattern` once per slot it queries, right after setting
`lastTick` to the slot's phase, and skips the read for a slot that is already late; an accessor on the instance sees
every queried slot, and a gap between two phases is the slots dropped in between (`src/shared/stutter.ts`, tested).
Nothing is installed until `start()`. The slot accessor is `watchSlots` (`src/webview/slotWatch.ts`), shared with the
audio probe below: one accessor serves every listener, and the plain property comes back when the last one goes. The
measuring harness and the integration test use it.

### Audio probe

`strdltn: Measure audio` (`src/extension/measureAudio.ts`) measures what a listener hears, bar by bar, in the song
tab that plays (or plays the song in front first). It posts `measureAudio {id, bars}` to the page;
`AudioProbePage` (`src/webview/audioProbePage.ts`) runs an `AudioProbe` (`src/webview/audioProbe.ts`) and answers
`audioMeasured {id, measurement}`, which the host checks as `unknown` (`checkMeasurement` in
`src/shared/audioReport.ts`). Cancel on the progress posts `measureAudioStop`: the page answers with the whole bars
it has. The host adds where it ran (VS Code, Electron and Chromium versions, CPU count and model, the strdltn views in
sight, `strdltn.engine.highPriority` and `strdltn.visuals.frameRate`), writes the table to the output channel, the
JSON to the clipboard and to `strdltn-audio-<time>.json` in the workspace's `.strdltn/` (or beside the song). The
numbers are pure functions with tests (`src/shared/audioProbe.ts`); the browser hooks are `src/webview/audioHooks.ts`,
each one installed for the measurement and taken away after it.

A bar is one cycle of upstream's Cyclist: the cycle heard at audio time T is Cyclist's own `targetTime` formula solved
for the cycle, `(T - latency - seconds_at_cps_change) * cps + num_cycles_at_cps_change`. The first whole bar is a
warm-up and is left out. The window is set only once the scheduler has started and ticked (`probeStep`): Cyclist's
`start()` zeroes the cycle count but keeps `seconds_at_cps_change` of the previous play until its first tick, so a
window set in between lies hundreds of bars ahead and never ends. This happens in the engine page, where the
measurement can arrive before the Play that the command sent: seen on slower hardware with beta7 (no answer); the
cause is read from Cyclist's source, the fast Windows PC did not reproduce it. A measurement
waits up to 30 s for the start; a stop after the song was seen playing ends it. A window that runs past one and a half
times its length at the tempo (`overdueMs`, at least 20 s) ends too, with a note in the report that names the heard
cycle, the window and the scheduler's clock, so the page always answers before the host's timeout. What each column means:

| Number | Source | Meaning |
|---|---|---|
| notes, lead | `start()` of every `AudioScheduledSourceNode` on the engine's context, patched on the prototypes (`AudioBufferSourceNode` declares its own `start`, where the samples start) | `when - currentTime` at the call. Under 0 the node starts at once, late (heard); under 20 ms it is at risk (the render thread may pass `when` before the start reaches it). Starts without a time (`start()`, superdough's modulators and noise) are counted apart, not as notes; starts over 1 s ahead are not notes (superdough parks a released node 5 s ahead) |
| skipped | superdough's own log: `skip hap`, `took too long` (the `strudel.log` event) and `cannot schedule sounds in the past` (`console.warn`) | A note superdough dropped because its time had passed when its async trigger got there. Upstream's logger drops a repeat of the same line within 1 s, so this is a lower bound |
| slots | `watchSlots` (`src/webview/slotWatch.ts`) with `recordSlot` of `src/shared/stutter.ts` | 50 ms of every part the scheduler skipped as too late |
| load, late quanta | `AudioContext.renderCapacity` (Chromium, `update` every 0.25 s) | Peak load of the audio thread and the share of render quanta that missed their deadline. Null where the context has none |
| underruns | `AudioContext.playbackStats` deltas | Output underruns (gaps at the device). Null where absent |
| long task | `PerformanceObserver` `longtask` | The longest main thread task in the bar: a cause, not something heard |

A bar glitched when a note was late, skipped or in a dropped slot, or the output underran. Lateness is the heard
number because superdough's trigger is async: the scheduler asks 100 to 300 ms ahead, then superdough awaits the
sample buffer and starts the node; a main thread stall in between eats that lead. In superdough 1.3.0 a note whose time
has passed is almost never started late: `superdough()` checks `t < currentTime` before and after `await onTrigger`,
and the sampler checks again after its `await getSampleBufferSource`, and each drops the note instead (with the log
lines above). So on our engine the heard errors show as `skipped` and `slots`, with a shrinking lead before them; a
late start shows only for a source outside superdough's checks. Measured once in the integration test step `audio`
(Electron 43, Chromium 150, 2026-12-03): `renderCapacity` is absent (load and late quanta null), `playbackStats`,
long tasks and the scheduler are there.

The same `AudioProbe` is bundled alone into `dist/strdltn-audio-probe.js` (`src/webview/audioProbeConsole.ts`, an
entry of `scripts/build.mjs`), shipped in the .vsix; `strdltn: Copy the audio probe for the browser` puts it on the
clipboard. Pasted into the DevTools console of upstream's page it installs `strdltnAudio.start(bars, cps)`,
`stop()` and `json()`. Upstream's website keeps its editor in `window.strudelMirror`
(`website/src/repl/useReplContext.jsx`), whose `repl.scheduler` is the same Cyclist; with the website's sync setting
on the scheduler is a NeoCyclist in a worker, and the probe counts bars from the audio clock and the `cps` given
(default 133/60/4), with no slot count. The context is `getAudioContext()` of the song's scope, or the context of the
first node that starts.

### Streams only to a view in sight

Every webview message crosses the workbench renderer, about 5 points of a core per 100 messages a second, so the
engine sends nothing a view in sight does not read:

| Stream | Who asks | Page side |
|---|---|---|
| `scopes` (meters, 20 a second) | `meters {on}`: a Faders view in sight that shows this song (`src/extension/meterFollow.ts`, on `Place.onDidChangeVisible` and on a change of the Faders' song) | `LevelStream` (`src/webview/levelStream.ts`): with metering off no note is counted and no meter read; the 50 ms timer still drives the limiter and the clock |
| `spectrum` (10 a second per Rack) | `spectrum {chains}`: the Racks of a Devices view in sight, and of those only the ones in the view's sight (the page sends `rackSpectrum {on, chains}` when that set changes; `chainsInSight` checks it on the host); the Devices page is not retained, so a hide is `RackHost.pageGone` and the page loaded again on show asks again | `SpectrumStream`: frames only while the song plays; on Stop one flat frame per part |
| `clock`, `sliderLive` to the Faders | Posted by `MixerView` only while its view is in sight; `shown()` sends the clock again | - |
| `controls` to the Browser | Posted only while the Library is in sight, again on show | - |

`EngineWants` (`src/shared/engineWants.ts`, tested) keeps what a page is asked for (activity, meters, spectrum),
sends only changes, and tells a page all of it when it becomes ready. `Place` (`src/extension/surface.ts`) fires
`onDidChangeVisible` only on a change of sight, also for a view that VS Code resolves already in sight (it sends no
visibility event then) and for a floating tab (whose view state also changes with the focus).

A note is tapped into its part's meter (`ChainMeters`, `src/webview/chainMeters.ts`) only while its part is read:
metering on, or the part in the spectrum list. The master tap leaves the graph when metering goes off. Firmware
nodes stay metered (they join once, at start).

### Drawing

`DrawClock` (`src/webview/drawClock.ts`) runs every painter (`.scope()`, `.pianoroll()`, `all(...)`) and the
highlight on one animation frame loop. It replaces `Pattern.prototype.draw` with upstream's logic (the frame step is
`src/shared/drawFrame.ts`, tested) and starts and stops the Drawer's Framer on its loop; upstream's
`cleanupDraw(clear, replId)` never stopped the painters of `all(...)`, which have the default id 1. On an
evaluation the painters the new code draws again replace the old ones; those it no longer draws end only when the
evaluation went well, so a typo while the song plays keeps the visuals. On Stop every painter ends.

The loop draws at most `strdltn.visuals.frameRate` frames a second (60, 30 or 15; default 60; `frameDue` in
`src/shared/drawFrame.ts`), sent to the page with the editor settings; Hydra gets the same cap through the global
`fps` that hydra-synth reads on every tick. Painters and the highlight do not query the pattern on every frame: an
`AheadQuery` fetches a quarter cycle of onset haps at a time and hands them out as the frames reach them, so a painter
asks the pattern about 8 times a second instead of 60 (the Drawer's frame is written again in
`src/webview/drawerFrame.ts` for that, as its closure cannot be reached). The full-page Strudel canvas (`#test-canvas`,
where `all(...)` painters draw and which Hydra's `feedStrudel` reads) is made at pixel ratio 1 before upstream makes
it at the display's; the inline widgets keep theirs at full resolution.

The sound comes before the pictures. `SoundGovernor` (`src/webview/soundGovernor.ts`) looks at the output's underruns
(`AudioContext.playbackStats`) once a second while a song plays, in the song's webview (`VisualBudget`,
`src/webview/visualBudget.ts`, while the song sounds there) and in the engine page (`Stage`). On a look with
underruns everything that follows the sound steps down one rate of `BUDGET_RATES` (60, 30, 15, 5 frames a second;
`src/shared/stageBudget.ts`, tested): the painters, the inline widgets (`._scope()` and the others draw through the
same loop), the highlight and Hydra; and the meters of the Faders and the spectra of the Rack are read and sent as many
times less often as the pictures slowed down (`budgetSlowdown`; `Pace` in `src/shared/pace.ts` skips frames, so the
song clock and the limiter, which ride on the levels' timer, keep their pace). The Faders draw only when a frame comes,
so they slow down with it. After 20 s without an underrun it steps back up, one rate at a time, never above
`strdltn.visuals.frameRate` (the engine page: `?fps=`, 30). The first step down and the return to full rate each write
one line to Output > strdltn. The first 2 s of a play are not looked at (`SETTLE_MS`): the samples load and the audio
threads are raised then. The budget stays when the song stops. Why: on a slow PC whose audio thread is not raised
(no helper, a Linux without `chrt` rights) the drawing takes the cores the audio needs, and in a
test by hand only the native editor with the panel on Output played clean (2026-12-04).

`Visuals` (`src/webview/visuals.ts`) decides with `visualsGate` (`src/shared/visualsGate.ts`): nothing draws while
the Arrangement or the Session covers the code (`Viewport.onMode`), and Hydra rests while the song is stopped.
Hydra's render loop cannot be reached from outside (hydra-synth keeps its own `requestAnimationFrame` and no loop
handle), so `initHydra` runs inside `FrameGate.during` (`src/webview/frameGate.ts`): the bundle takes the gate as its
`requestAnimationFrame`, and a closed gate parks the callback, which keeps the last picture on the canvas.

### Drawing in the Devices view

`Sight` (`src/ui/sight.ts`) is an `IntersectionObserver` with the page's document as its root: an element is in sight
when part of it shows in the webview, after the scrolling boxes above it cut it (the column of Racks, a Rack's row of
cards), and the page is not hidden. The root is the document, not the top window, which is behind VS Code's nested
cross-process frames. What depends on it: what moves in the cards (`Motion`, one per Rack drawing, at most 20 steps a second), the spectrum and wave of a Rack (each Rack watches its root), and a firmware screen (no
frames are asked of the firmware host for a screen out of sight; a screen taken out into a tab always draws). A
folded Rack builds only its head and chain row. A Rack sent again whose view differs only in code offsets
(`sameRackView`, `src/shared/rack/sameView.ts`, tested: the offsets of calls, params, inserts and comments) keeps its
drawing, so typing elsewhere does not rebuild the cards under the hand. Observers are released with their drawing.

### Drawing in the Faders view

The meters (`src/mixer/meters.ts`) draw at most once a frame and only a canvas whose picture changed (`meterPicture`
in `src/shared/meter.ts`: the levels to a quarter dB and the clip mark); a peak number is written only when its text
changes; sizes come from a `ResizeObserver`; colors from tokens (`--strdltn-meter-*`) read once and again on a theme
change. The cables (`src/mixer/cables.ts`) keep the jack positions, measured by offsets (the turn does not change them) after a change of layout (a strip that
resizes, folds or moves, the window, the fonts) instead of reading the layout every frame; the pulse of a duck cable is
a CSS class for 140 ms, not a frame loop. Nothing on a strip that follows the level has a
CSS transition: a transition on a value that changes 20 times a second animates on every display frame. The jacks with
their cables are made only while the strips show their back, and the scopes only with `strdltn.faders.scopes`: view state, never in
the song. `src/extension/fadersExtras.ts` has a `Switch` for each, sent to the page as `extra`. Hidden, no jack and no scope canvas is
made, `CableLayer` builds no cable, observes no strip and runs no spring loop, and no pulse starts; a mark at a strip's
name says that it ducks or is ducked (`duckHint`, `src/shared/fadersView.ts`). The pump scopes (`src/mixer/scopes.ts`, `PumpScopes`, history in
`src/shared/pump.ts`) draw once a frame and only the scopes with a new level, keyed by the part's label.

### Strips that follow the cursor

The Faders view shows the Master strip and the strips of the parts that the cursor or the selection of the song's
editor touches, as the Devices view shows a Rack per part touched: one part under a cursor, several for a selection
over several parts, every part for the whole song selected. Until a part is chosen, every strip shows. A cursor on a line
that is not a part (a comment, a `setcps`, an empty line) keeps the strips as they are, as the Devices view keeps its
last Rack. The mapping is the Rack's: `chainsInRanges` (`src/shared/selection.ts`) on the
offsets of the native editor's selections (`onStrudelSelection` in `src/extension/editorSelection.ts`, shared with
`RackHost`, 200 ms after the cursor rests) or the Strudel editor's `caret` (`onCaret` in `sessionHost.ts`).
`FadersSight` (`src/extension/fadersSight.ts`) keeps the parts in sight per song by name and place
(`foundChains`), so a part added above does not change which strip shows, and fires a change; half typed code keeps
the strips. `MixerView.sendSight` posts `sight {chains}` after every model and on a change. It is view state, kept
in memory only: it never goes into the song. The floating tab is the same page and host, so it follows the same rule.
A step of the guided tour with a `part` (the fader step at `$bass`, M at `$drums`) puts that part in sight. A part
that uses a slider mapped to a MIDI controller (`.knob(cc)` on it, `MixerSlider.knob`, the same data as the map
badges) is always in sight, as the Master, so a player who turns the hardware knob sees its strip (`withMapped` in
`src/shared/fadersSight.ts`, applied in `MixerView.inSight`); it is metered as any strip shown.

A strip not shown is not drawn: no DOM, no meter canvas, no pump scope, no LED, no cable. The engine does not meter
it either: `meters` carries `parts`, the engine labels of the parts in sight (`sightLabels` in
`src/shared/songParts.ts`), through `EngineWants`, `followMeters` and the engine page's relay; `ChainMeters`
taps a note into a part's analysers and reads its peaks only for a part in that list (or under the Rack's spectrum),
and `LevelStream` keeps no pump level for the others. The whole mix (`@master`) is always read. With the Master
alone a frame carries `@master` only (`FADERS-SIGHT` in `src/test/m0/idle.ts` reads the chains of the last frame,
`lastChains` of `ScopeTally`). What that saves in CPU is not measured.

### Audio thread of the engine

Chromium renders a page's whole audio graph on one AudioWorklet thread once the page has a worklet, and superdough
always has one. That thread gets real-time priority only when the page is the outermost main frame
(`AudioWorkletMessagingProxy::CreateWorkletThreadWithConstraints` in Chromium). In any iframe it is the
"Semi-Realtime AudioWorklet thread" at a display priority, and a VS Code webview is an iframe. The page's main thread
(`CrRendererMain`), where the scheduler runs, is at Normal in a webview, one step below the other pages of the window.
Measured on 2026-12-03 (Core Ultra 7 258V, Chrome 158, VS Code 1.149 with Electron 43 / Chrome 150): strudel.cc as a
top-level tab has its audio thread at TimeCritical (15); the same site inside an iframe in the same Chrome has it at
AboveNormal (9), as our webview does.

`AudioThread` (`src/extension/audioThread.ts`) gives both threads back what a browser tab has, from the extension host,
while a song plays. Setting `strdltn.engine.highPriority`, default on, Windows and Linux. The OS part is a `ThreadHost`
(`src/desktop/threadSources.ts`): on Windows the priority helper below, on Linux `/proc` and `chrt` ("Linux" below). On
Windows the audio thread goes to TimeCritical, as Chromium sets it for a top-level page, and the main thread to Highest:

- `WindowsThreads` (`src/desktop/windowsThreads.ts`) calls the priority helper, a Node-API addon of 122 lines of C
  (`alienmind/strdltn-priority-helper`, MIT) loaded with `require` from `dist/native/` ("Native binaries"):
  `children(pid)` lists the processes whose parent is VS Code's main process (the extension host's parent) with a
  Toolhelp snapshot, `threads(pid)` their threads with the name `GetThreadDescription` reads, `setPriority(tid, p)`
  calls `SetThreadPriority` and returns true or false. No child process and no PowerShell, so a machine that blocks
  scripts runs it. It takes one snapshot for the children and one per child (Koffi, before, took one for all: 64 ms
  with 505 processes; the helper's cost is not measured). The helper has no `GetThreadPriority`, so the log line of a
  raise on Windows says only what the thread is now ("the audio thread T of process P is TimeCritical now").
- `liftPlan` (`src/shared/audioThread.ts`, tested) picks, in every process with a thread whose name holds
  `AudioWorklet` (or is one of the Linux names below), that thread and its main thread: `CrRendererMain`, or the thread
  whose id is the process id (Linux; on Windows thread and process ids come from one table and never meet). It needs
  no detection of which page plays: only a page with sound has a worklet thread.
- The first look is 1 s after Play (the thread exists from the first sound), then every 2 s, up to 6 looks, until each
  playing song has a raised audio thread. The threads live as long as the page's `AudioContext`, so each song is done
  once; a page loaded again is done again on its next play.
- macOS does not let a process touch another's threads without root or a debugger entitlement (`task_for_pid`), and
  VS Code's hardened runtime blocks it. `threadSource` has none there. A script that reads the threads and
  does the process-wide part by hand is `scripts/macos-raise.sh`.
- `strdltn: Diagnostics` ends with an "engine threads" block (`AudioThread.report`, formatted by `engineThreadLines` of
  `src/shared/engineThreads.ts`, tested): for each renderer process with an AudioWorklet thread, its threads (at most 40,
  the audio and main thread first) with their priority (on Windows the one strdltn set, "not read" for the others, since the helper
  cannot read one) and "raised by strdltn" for those `AudioThread` raised; a warning line for a thread whose name holds `AudioWorklet` but is neither
  `Semi-Realtime AudioWorklet thread` nor `Realtime AudioWorklet thread` (a Chromium rename). On Linux the level is
  the policy and nice (`SCHED_RR 8`, `nice -10`). On macOS, in a remote window, or without the helper, one line says
  why there is no list.

#### Output buffer

`strdltn.engine.latency` (`interactive`, `balanced`, `playback` or seconds; default `interactive`, `src/shared/latency.ts`)
is the `latencyHint` of the page's `AudioContext`. superdough makes its own with `new AudioContext()` (interactive)
the first time anything asks for one, so `AudioOutput` (`src/webview/audioOutput.ts`) makes it first with the hint and
hands it over with `setAudioContext`, as the Browser's preview does: in the song's webview with the first settings
(`init`, before `reportEnvironment`, which was the first caller), in the engine page at the top of its constructor
from `?latency=` of its address (`pageQuery`, `src/shared/enginePage.ts`). Our nodes and superdough's are made on that
context (orbits, meters, limiter, worklets), so a change is not swapped in under them: it applies when the page loads
again (a song tab opened again, the engine page opened again), and the reports say "(X from the next load of this
page)" until then. Diagnostics' page line and `strdltn: Measure audio` name the hint, `baseLatency` and `outputLatency`.

Measured on 2026-12-04 on Windows (Core Ultra 7 258V, VS Code 1.149.0 from `.vscode-test/`, pinned to 2 E-cores with
`start /affinity C0`, 64 bars of `.strdltn/demo-vanilla.strudel`, the Faders shown, `STRDLTN_AUDIO_WAIT=90`, muted at
the Windows mixer, not with `--mute-audio`):

| Hint | Helper | Base / output latency | Underruns (time) | Dropped slots | Skipped notes | Lead p50 / p5 ms |
|---|---|---|---|---|---|---|
| interactive | off | 10 / 40 ms | 1075 (10.8 s), 902 (9.0 s) | 17, 9 | 4, 3 | 278 / 188, 276 / 192 |
| balanced | off | 10 / 40 and 10 / 32 ms | 2853 (28.5 s), 1977 (19.8 s) | 31, 25 | 9, 10 | 280 / 187, 264 / 156 |
| playback | off | 20 / 40 and 20 / 48 ms | 773 (15.5 s), 1459 (29.1 s) | 42, 24 | 9, 7 | 261 / 160, 271 / 173 |
| interactive | on | 10 / 40 ms | 1 (10 ms) | 0 | 2 | 296 / 255 |
| balanced | on | 10 / 40 ms | 2 (20 ms) | 0 | 1 | 295 / 256 |
| playback | on | 20 / 48 ms | 1 (10 ms) | 1 | 5 | 294 / 242 |

What it says: on Windows `balanced` is the same 10 ms buffer as `interactive` (the balanced rows differ only by run
noise), and `playback` doubles it to 20 ms, which adds 10 ms (and here up to 8 ms more output latency) to every sound.
Neither helps when the audio thread is starved: underruns stay in the thousands without the helper, and the raised
thread alone takes them to 0-2. So on Windows the helper is the answer and the buffer is not. The default is
`interactive`, what superdough makes by itself (`balanced` measured no better on Windows, 1977-2853 underruns with the
helper off against 902-1075); on Linux and macOS what each hint gives is not measured (expected: Chromium
asks PulseAudio/PipeWire for a larger stream with `playback`, which is what the forced PipeWire quantum did by hand on
slower hardware). The cost is the extra buffer on every sound, felt by a MIDI keyboard played into a part.

#### Linux

Built from Chromium's and the kernel's source and docs and from tests on slower hardware, below. Every decision is a pure function with unit tests over sample files and tool outputs; the thin
host classes (`src/desktop/linuxThreads.ts`, `linuxGather.ts`, `linuxSystem.ts`, `linuxPerformance.ts`) ran
on Linux once, in beta6, and found no renderer (below); the fix is expected to work, not tested.

- Threads: `LinuxThreads` walks `/proc` and `src/shared/linuxProcesses.ts` decides. A renderer of this VS Code is a
  process of this user (`Uid` of `/proc/<pid>/status`) with `--type=renderer` whose parents (`PPid` of `status`)
  lead to the same main process as the extension host's: the first process up the chain without a `--type=` argument.
  On a Linux PC (Code OSS 1.138 on `/usr/lib/electron42/electron`, read with `ps` while a song played) the
  chain is renderer -> zygote 1997 -> zygote 1995 -> main 1991, and the extension host is a `--type=utility
  --utility-sub-type=node.mojom.NodeService` child of 1991, so the Windows rule "children of the extension host's
  parent" does not carry over. The ancestry keeps out Chrome, a second VS Code instance and other Electron apps on the
  same system Electron. Only when a chain cannot be read does the executable decide: `/proc/<pid>/exe` (readable for
  Code OSS's renderers there; not readable for an undumpable process), else the start of the command line.
- A renderer's `/proc/<pid>/cmdline` is one string: Chromium's zygote rewrites a forked child's argv area with a
  title (`SetProcessTitleFromCommandLine`, `setproctitle("-%s")`), the executable and the arguments joined by spaces,
  without NUL between them. `ps` prints it like any other command line. The first version split the cmdline at NUL
  only, so argv[0] of every renderer was the whole title and `--type=renderer` was never an argument: beta6 found no
  renderer on that PC ("0 of 1 playing songs have a raised audio thread after 6 looks"). That cause comes from
  Chromium's source, not from the machine: the build with this fix never got that far, as its walk read no process
  ("Walk" below). Names come from `/proc/<pid>/task/<tid>/comm`, cut to 15 characters: `Semi-Realtime A` (webview)
  and `Realtime AudioW` (top-level page); the main thread keeps the process's name.
- Walk (`walkProc`, `src/shared/procWalk.ts`, over `procReader` of `src/desktop/linuxSystem.ts`): plain Node `fs` on
  `/proc`, each file read with a loop until a read gives 0 bytes, as `stat` reports size 0 for every `/proc` file. The
  names of `/proc` are kept when they are all digits. A read that fails with ENOENT or ESRCH is a process that ended
  during the walk and is only counted; any other failure is counted with the text of the first one. The pid filter of
  0.7.0-beta6 was `/^d+$/` (a lost backslash), which no pid matches: the walk read nothing and the Output said
  "scanned 0 processes of this user" on a Linux PC, with the main process not found. Every step of the walk
  now has a unit test over a `/proc` fixture of that PC (tab-separated `status`, one-string renderer cmdlines, an
  unreadable `exe`, kernel threads, a vanished process). The fix is expected to find the renderers there, not tested on
  Linux yet (LX10). When no audio thread is found the scan line goes on with the walk's counts and, when a step came
  back empty, `first empty step:` with that step: `list /proc: <error>`, `listing /proc gave N entries, none of them
  a pid`, `no cmdline of N pids could be read (first error: ...)`, `no status of N processes could be read (first
  error: ...)` or `own uid U; first status uid V: no status has the own uid`. The counts read `/proc listed N entries,
  P pids, C cmdlines (K kernel threads), S statuses, M with own uid U, V ended during the walk, E read errors (first:
  read /proc/<pid>/<file>: <error>)`.
- Raise (`linuxRaise`, `src/shared/linuxRaise.ts`): the kernel checks the target thread's own `RLIMIT_RTPRIO` and
  `RLIMIT_NICE`, read from `/proc/<pid>/limits` of the renderer. `SCHED_RR` through `chrt -r -p <prio> <tid>` when
  the soft RLIMIT_RTPRIO reaches it: 8 for the audio thread (Chromium's value for a top-level page), 7 for the main
  thread, so that the audio thread still preempts it (at equal priority SCHED_RR would let the main thread finish its
  100 ms slice). Else nice through `os.setPriority(tid, n)` (libuv's `setpriority(PRIO_PROCESS, tid)`, which takes
  a thread id) as low as `20 - RLIMIT_NICE` allows, at most -10 for audio and -8 for main (Chromium's values). Else
  rtkit's `MakeThreadHighPriorityWithPID` through `busctl` when rtkit's D-Bus service is installed (expected: rtkit
  may refuse a renderer whose `/proc` entry is root-owned; not tested). Each raise is read back from
  `/proc/<pid>/task/<tid>/stat` (policy field 41, rt_priority 40, nice 19) and logged before and after, as on Windows.
  Only `execFile`, never a shell, and no native module.
- Main thread on real-time is a choice (guess) from one test: `chrt -r -p 8` on the audio thread alone did
  nothing; on the main thread too it turned a hang into stutters. Chromium warns against real-time on a main thread; the
  kernel's real-time throttling (95% of each period) keeps the desktop alive if a song's code loops.
- "Linux performance" (`src/shared/linuxAdvice.ts`, `linuxSetup.ts`, `linuxFacts.ts`, all tested): facts from
  `/etc/os-release` (family by `ID`, then `ID_LIKE`: arch, debian, fedora, other), `os.release()`, `os.version()` and
  `/sys/kernel/realtime` (real-time kernel), `/proc/cpuinfo`, `/proc/self/status` with `/etc/group` (groups now, and
  the groups of the next login), `/etc/security/limits.conf` and `limits.d/*.conf` (which groups get rtprio or nice),
  the renderer's limits, rtkit's service file, the sound server (`$XDG_RUNTIME_DIR/pipewire-0`, `pw-metadata`,
  `pactl info`), PipeWire's `settings` metadata and VS Code's stream from `pw-dump` (`node.latency` of a node of a VS
  Code process; Chromium opens the output in its audio service process), the power profile (`powerprofilesctl get`,
  else `/sys/firmware/acpi/platform_profile`, else the cpufreq governor), and Flatpak (`/.flatpak-info`) or Snap
  (`SNAP`), where the raise is reported as not possible. State: raised (a song's audio thread was raised to
  real-time), ready (real-time allowed, no song raised yet), not found (a song played and its looks ended without its
  audio thread: the block then gives the scan, as does the Output line after the 6 looks and the "engine threads" block
  of Diagnostics when no renderer has an audio thread: processes of this user, how many have `--type=renderer`, how
  many of them are this VS Code's and with which main process, how many have an audio thread, and the extension host's
  executable), limited (nice or rtkit only), needs setup (nothing allowed), not possible, off. The limits shown are the
  renderer's once one is found, else the extension host's, and the line says which.
- What needs root is only shown, never run: per family the commands that give the account real-time (Arch: the
  `realtime-privileges` package and `gpasswd -a "$USER" realtime`; Debian/Ubuntu: a limits file
  `/etc/security/limits.d/95-strdltn-audio.conf` for `@audio` and `gpasswd -a`; a group that a limits file already
  gives real-time, such as Fedora's `pipewire`, is joined as it is; else a `realtime` group with its own file), and
  rtkit's package; each line with what it does and its undo, and "Copy commands" puts them on the clipboard as `sh`.
- What changes the whole desktop runs only on a click, with `execFile`, logged, with an undo: `powerprofilesctl set
  performance` (undo: the profile before) when the profile is not performance, `pw-metadata -n settings 0
  clock.force-quantum 1024` (undo: the value before, 0) when PipeWire plays VS Code's stream below 1024 frames, and
  `strdltn.engine.latency` `playback` as the change that stays inside strdltn. A change not undone is kept in global
  state and named in Diagnostics, and the next window asks once to undo or keep it.
- Where it shows: as rows of the performance check (below), whose dialog carries the action buttons; one
  notification per window after the first song's threads were looked at, when nothing could be raised, the profile is
  power-saver or the buffer is below 1024 ("Show details" opens the check, "Copy" copies it, "Don't ask again"); and
  on the Welcome tab a "Linux performance" row.
- Measured on 2026-12-04, by ear, on slower hardware (CachyOS, `cachyos-rt-bore` kernel, i7-8550U at
  15 W, PipeWire 1.6 with its PulseAudio layer, Code OSS 1.138 on the system's Electron 42, the user in `realtime` and
  `audio` with rtprio 98 and nice -11, no rtkit): the power profile `performance` helped clearly (in power-saver the
  CPU ran at about 20% of its top clock); `chrt -r -p 8` on the audio thread alone did nothing, on the main thread too it
  turned a hang into stutters; `renice -15` on the main thread felt similar; `clock.force-quantum 1024` (from 512)
  helped clearly, the best so far; `pw-top` showed Chrome's stream with no errors, so the breaks are inside the
  renderer. Chrome had set a covered tab's renderer to nice 5.

#### Performance check

`strdltn: Performance check` (`strdltn.performanceCheck`; `strdltn.linuxPerformance` stays as an alias, hidden from the
palette) is one list of rows for every OS, built by a pure function (`checkRows` in `src/shared/performanceCheck.ts`,
the thread and limit rows in `src/shared/performanceThreads.ts`, tested on slower hardware, its "not found" case
and Windows with and without the helper) from facts the host gathers (`src/extension/performanceCheck.ts`). One
formatter (`checkLines`) makes the modal's text, the text of its Copy button and the "performance check" block of
Diagnostics, so the three never disagree.

- Rows, in this order: strdltn build, editor, Electron and Chromium, OS, kernel (`[ok]` for a real-time Linux kernel,
  else info), CPU, power profile, audio thread, main thread, on Linux `RLIMIT_RTPRIO`, `RLIMIT_NICE`, groups and
  rtkit (one `[--]` "Limits" row elsewhere), sound server and its buffer, engine output buffer, engine host,
  underruns, views drawing.
- Marks: `[ok]`, `[ko]` (failed), `[wr]` (warning), `[in]` (information), `[--]` (does not apply). Two letters in
  brackets: the columns line up in a monospace paste, and nothing depends on a check or a
  cross glyph in the system font of VS Code's modal. The modal's text is not monospace, so there the values do not
  line up exactly.
- Every `[ko]`, and every `[wr]` the user can act on, has a hint and an explanation under it: why, "fix now" and "fix
  for good", with the command for this machine. Linux: `sudo chrt -r -p 8 <tid>` (audio) or `7 <pid>` (main) with the
  thread strdltn tried; when no audio thread was found, a `sudo sh -c '...'` one-liner (POSIX sh, any login shell) that
  raises every audio thread of the renderers whose `/proc/<pid>/exe` is this VS Code's `process.execPath` (VS Code's
  own build is `/usr/share/code/code`, not `electron`; `*electron*` when the path has odd characters); for good, the
  per-family commands of `src/shared/linuxSetup.ts`, each with its undo as a `#` comment. Power: `powerprofilesctl set
  performance` or Windows' `powercfg /setactive SCHEME_BALANCED`, with the undo. PipeWire below 1024 frames:
  `pw-metadata -n settings 0 clock.force-quantum 1024`. Windows thread failures point to the setting or the engine page;
  no `sudo` there. strdltn never runs a root command.
- Thread rows come from `AudioThread.status()`: the setting, a remote window, the engine page (info: it has the
  priority by itself), whether a way to raise exists (the Windows helper, Linux outside a Flatpak or Snap), and the
  last raise of each kind (level, pid, tid, error). Before a song played the row is `[--]`, on Linux with the plan
  ("would be SCHED_RR 8 (chrt)"), or `[ko]` when the account cannot raise at all.
- Windows' power plan: `powercfg /getactivescheme` (some tens of ms), told by the GUID of the shipped plans so the
  language of Windows does not matter (`src/shared/windowsPower.ts`). Windows 11's power mode slider is not in that
  output and is not read (guess: it matters as much as the plan; no cheap API found).
- Underruns: the song's page adds `output underruns N in S s of sound` to its Diagnostics lines, from
  `AudioContext.playbackStats.underrunEvents` and `currentTime`; both count from when the context was made, not from
  Play, and `currentTime` stops while the context is suspended, so N per S is a rate of the sound played. Thresholds,
  a guess to tune by ear: 0 is `[ok]`, up to 2 a minute (over at least one minute) `[wr]`, more `[ko]`. Skipped in
  the engine page (`strdltn: Measure audio` covers it) and outside Chromium.
- Views drawing lists the Faders, the Rack, the Arrangement and a stage in sight (the list of `strdltn: Measure
  audio`). Inline audio widgets and Hydra are left out: no part of the host knows them without asking each page.
- The Copy text: `strdltn performance check`, the build, an ISO time, the rows with their hints and explanations, then
  the "engine threads" block of Diagnostics (with the scan of `/proc` when no audio thread was found) and the
  desktop-wide changes not undone. The notification after the first play on Linux has "Copy" too.

The integration test plays with the helper of `dist/native/`, as a user does, so on Windows every test plays with the
threads raised. The `idle` step (smoke suite) reads the check without its dialog (`{ show: false }`) and checks, on
Windows, the audio and main threads `[ok]` after Play and the power plan row; everywhere, the playing song's output
latency. The audio step of the test takes `STRDLTN_AUDIO_SONG`,
`STRDLTN_AUDIO_BARS`, `STRDLTN_AUDIO_FADERS=0` and `STRDLTN_AUDIO_SETTINGS` (JSON of `strdltn.*` settings) from the
environment, so `STRDLTN_TEST_ONLY=audio` measures any song as a gauge.

### Integrated browser as the engine's page

The experiment behind "Engine page" (under "Engine"). Measured on 2026-12-04 with VS Code 1.149.0 (Electron 43.8.13,
Chrome 150) on Windows; `scripts/gauge/README.md` has the runs.

- A page in VS Code's integrated browser is an Electron `WebContentsView`: its own CDP target of type `page`,
  `window.top === window`. Its audio thread is the "Realtime AudioWorklet thread" at TimeCritical, also after the
  editor is moved to an auxiliary window. No helper is needed.
- 64 bars of `demo-vanilla.strudel` in an engine page there, on 2 E-cores: 0, 0 and 1 underruns, 0 dropped slots. On
  4 E-cores and unpinned: 0. The same page in a plain Electron window: 0.
- An extension opens it with `executeCommand('workbench.action.browser.open', url)` or
  `{ url, openToSide }`. It is always an editor, never a panel view. It shows in `tabGroups` with the page's title
  and no `input`; nothing says it is a browser. `reuseUrlFilter` opened a second page in two tries.
- Sound starts without a click.
- WebMIDI is refused without a prompt, and no setting or API grants it.
- Hidden (behind another tab, editor area hidden, window minimized): the picture stops, the sound and the scheduler
  go on with 0 underruns and 0 dropped slots.
- A toast, a menu, a hover or a quick input that overlaps the browser hides the page and shows a still picture of it
  ("Paused due to Notification"). The sound goes on (measured with a plain toast: 0 underruns, 0 dropped slots). A
  toast with buttons keeps the picture still until it is dismissed. No setting keeps the page in sight.
- Not on VS Code for the Web: the workbench turns the browser on only on desktop (read in the code).
- Expected, not measured: the same on macOS and Linux. The version that brought the browser is 1.109 by the release
  notes; no build older than 1.149 was tried.

### Scheduler tick

The scheduler (`Cyclist` with zyklus, `@strudel/core` 1.2.6) asks for a wake-up every 100 ms and fills a lookahead
of 200 ms in 50 ms slots; a wake-up more than about 100 ms late drops a slot. `src/webview/schedulerTick.ts` hands
StrudelMirror timers that wake it every 25 ms instead, so a stall of about 175 ms passes before a slot is lost. Nothing
is heard earlier or later: the latency of 0.1 s is unchanged. Measured with the audio helper on 2 cores, 4 runs each of
`demo-vanilla.strudel`: underruns 0 in every run against 0-10, dropped slots 3-12 against 5-20, no CPU difference
seen. Small, inside the spread of a single run; kept because it costs nothing measured. The engine page uses the same
ticks with its clock 0.1 s ahead ("Engine page" above).

### Audio at rest

`IdleAudio` (`src/webview/idleAudio.ts`) suspends the `AudioContext` 5 s after Stop, when nothing else needs it
(a render, a recording), so no worklet renders silence. Every way to a sound wakes it first: Play and Ctrl+Enter
(`withAudio`), a preview, a render, and a firmware knob turned while stopped (`param` and `control` requests of the
firmware host, which then rest again). `resume()` needs no new click: the page has had one (sticky activation). MIDI
keys sound only while the song plays (`midikeys`, `getIsStarted`), so a rest loses none. The integration step
`idle` checks the rest, the replay without a click, and that no meter frame reaches a hidden Faders view.

### Stop wins over a play on its way

A play is asynchronous in the page (the evaluation awaits the transpiler and the sounds), and the host may send one
just before a Stop: Stop during a clip take ends the take, ending the take turns the part's monitor off, and that
evaluates the song again. The page counts its Stops (`stops` in `src/webview/main.ts`), and a play whose evaluation
ends after a Stop stops the song again. The host side (`Session.stopping`) treats a state report that says "playing"
as stale until the page has reported the Stop, so the take written by the same Stop does not play the song through
`evaluateIfPlaying`. Measured: R10 (`src/test/m0/recordStop.ts`) waited for the stop and failed every time without
both, alone too; with both, 6 of 6 runs passed.

### Duck targets made on first use

superdough 1.3.0's `duck()` logs "duck target orbit N does not exist" and ducks nothing for an orbit no note has
played on yet. A kick that ducks a part that comes in later (the demo's kick ducks orbit 7, the FM part from bar
75) logged an error on every kick until then: 164 lines in the steps `editor`, `idle` and `audio`, 734 in a full
integration run. `wrapDuckTargets` (`src/shared/duckTargets.ts`, tested) wraps the controller's `duck` once, next
to `wrapOrbits`, and calls `getOrbit` for a target that does not exist yet, which is what the part's first note
would do. The songs keep their literal `.duck("2:3:4:5:7")`, which the Faders read for the sidechain cables.

### Reading the song while typing

After one keystroke about ten readers on the host (Faders, Rack, Arrangement, automation, clips, Devices) read the
same text, and the editor page reads it for its gutter and its part blocks. Measured on the experiment branch
`perf/host-parse`: typing with the song stopped 48 -> 35 points of a core; typing while it plays, no change.

- `textMemo` (`src/shared/textMemo.ts`, tested) keeps the last results of a pure function of the text, keyed by the
  text itself, errors included. `parseSong` and `parseSongWithComments` (`src/shared/ast.ts`) and `readChains`
  (`src/shared/chains.ts`) go through it, so every reader of one version shares one acorn tree and one model. They
  are shared read-only: under `node --test` (`NODE_TEST_CONTEXT`) they are frozen, deeply, so a reader that writes
  into one fails in its unit test.
- The Arrangement (`ArrangementView`), the Rack (`RackHost`) and the Devices list read an edit only while a page
  shows them. Hidden, an edit marks them unread; the next show, `ready`, message from the page or test API call
  (`current()`, `curve()`) reads first.
- Automation announces a song's lanes 300 ms after typing stops, and only when what the views draw of them changed.
  The Faders send Music Controls a state only when it differs from the last one; `StripHost` keeps the last
  one for a page that comes later.
- In the Strudel editor the line-action gutter (`src/webview/lineActionsGutter.ts`) and the part blocks
  (`src/webview/partFold.ts`) read the text through `PausedRead` (`src/webview/pausedRead.ts`, tested): once, then
  250 ms after the last edit, with an effect of its own that the gutter, the tint and the fold arrows
  (`foldingChanged`) redraw on. Between readings a state field keeps the changes since the last one: a line of the
  text now is looked up as the line it was then (both its ends must map back to that line's ends, so a line typed
  since has no buttons), and a fold range of the reading is mapped forward. The tint moves with the text. A click on
  a gutter button and Fold all (Collapse in the title bar) read the text as it is, never the drawn buttons.

## Measured

**Cost of a playing song, and the platform facts found while measuring it** (2026-12-02, VS Code 1.148, Chrome
150):

- Every webview is a renderer process of its own. A view page is 50-70 MB.
- The workbench renderer costs about 5 points of a core per 100 webview messages a second, whatever their size:
  every message of a page crosses it.
- A hidden webview runs no `requestAnimationFrame`, but its `document.visibilityState` still says `visible`, and
  its timers and message handlers run.
- A hidden webview whose audio output is silent gets its timers throttled to one a second and its process the
  Windows priority class Idle. Chromium's `--mute-audio` (the integration test uses it) counts as silent, so a
  hidden engine in the test plays about one slot in five.
- `os.setPriority` from the extension host works on a webview's renderer process. Chromium sets the class again
  when the page is shown or hidden.
- `argv.json` passes only a fixed list of Chromium switches; none of the throttling switches is in it.
- The AudioWorklet thread of a webview runs one priority step above normal, not real-time.
- Upstream's `cleanupDraw(clearScreen, id)` stops only the draw loops of that id, and hydra-synth keeps no handle
  to its loop: after Stop the `all(...)` painters and Hydra keep drawing.

In VS Code 1.130.0 on Windows (Electron 42, Chrome 148), with `pnpm test:vscode`:

| What | Result |
|---|---|
| The webview loads under our CSP and shows the document | Works |
| AudioWorklets load from `data:` URLs | Works |
| Audio starts after a click in the webview | Works |
| Audio starts from a command with no click | Does not. See "Starting audio" |
| A sample from `samples/` is fetched through `asWebviewUri` and decoded | Works (`blip`, 15.5 KiB in 16 ms) |
| Samples from `github:tidalcycles/dirt-samples` load | Works |
| Inline scope and piano roll are created in the editor | Works |
| The engine keeps running while its tab is hidden for 6 seconds | Works. Timing was not measured |
| `vscode.openWith` swaps the tab in place, both directions | Works. The command returns in 110 to 140 ms |
| Stage: opens on play from the native editor, widgets in the dock | Works |
| An edit to the document reaches the stage | Works |
| Hydra: `hydra-synth` loads from unpkg.com and creates its canvas | Works |
| `canPlayType` for wav, mp3, ogg, opus, flac, aac | All supported |
| `crossOriginIsolated` | false. `SharedArrayBuffer` is not available |
| WebMIDI (`navigator.requestMIDIAccess`) in the webview | Refused: "Midi has been disabled in this document by permissions policy" |
| WebGPU (`navigator.gpu.requestAdapter`) in the webview | Works, with a hardware adapter |
| The Sounds view lists the default packs and the local samples | Works |
| Preview of a local sample, a sample, a drum machine sound, a synth and a soundfont | Works |
| A new folder under `samples/` appears in the list without a reload | Works |
| Insert a sound name into the Strudel editor, and a snippet into the native editor | Works |
| Audio outputs seen by the webview (`enumerateDevices`) | 1, without a label. `AudioContext.setSinkId` exists |
| The microphone in a webview (`getUserMedia({ audio: true })`), to get the outputs' names (2026-11-22, VS Code 1.147) | Refused: `NotAllowedError: Permission denied`, at once. After it, still 1 output with an empty label and id, so `setSinkId` has nothing to pick |
| A native MIDI module (`@julusian/midi`) in the extension host's runtime | Loads, lists inputs and outputs, sends in 0.05 ms |
| A 20 ms timer in the extension host's runtime, Windows | Late by 10 ms in the middle, 16 ms at the 95th percentile, 80 ms at worst |
| Drum machine banks in the Sounds view | 138 |
| Every file in `strdltn-template/lib` and `strdltn-template/examples` plays | 27 files, no error |
| A song with `samples('github:eddyflux/crate')`: sounds listed before the first play | Works, 18 sounds |
| The same pack copied to `.strdltn/cache/` and then answered from there | Works: 367 files, 175 MB |

In VS Code 1.147.0 on Windows, with `pnpm test:vscode`:

| What | Result |
|---|---|
| Everything in the table above that the test covers | Still works. 134 drum machine banks now, the upstream list changed |
| A call of a function that does not exist (`.lfpx(200)`) | One problem on the document, on `lfpx` (rule "call"). The status bar says "playing, error in the code" and the old pattern keeps playing |
| A syntax error (`s("bd"))`) | One problem on the extra `)` (rule "position") |
| A mini-notation error (`s("bd [sd")`) | One problem on that line (rule "mini line") |
| An edit after an error | The problem is gone |
| A good evaluation after an error | The status bar says "playing" again |
| `strdltn.editor.theme` and `strdltn.editor.fontSize` changed while a song plays | The webview gets them without a reload. A new editor starts with the font of VS Code (Consolas, 14) |
| The sound list kept for the next start | 1651 sounds written and read back |
| Two songs playing, `strdltn.stop` in the tab of one | Only that one stops |
| `strdltn.stop` again, from a plain text tab | The status bar named the other song ("demo.strudel playing"), and it stops. Then the item hides |
| `strdltn.stopAll` with two songs playing | Both stop |
| `samples('https://raw.githubusercontent.com/tidalcycles/uzu-drumkit/main/strudel.json')` | Listed before the first play, 41 files cached, then answered from the cache |
| `samples({ zzbd: 'bd/BT0A0A7.wav' }, 'github:tidalcycles/dirt-samples')` | First play from the network, the file is cached, the next play is from the cache |
| The cache size the command reports | 188,956,347 bytes in 459 files, the same as the disk |

By hand, on 2026-11-20, in a normal VS Code with an installed build
`0.1.0-dev.20261120062215`: eleven checks, and all work. They were: the squiggle, the Problems entry and the red status
bar for an error, the squiggle gone after an edit, play and stop from the status bar
item, the font of VS Code in the Strudel editor, a theme change without a reload, stop
for the song in front and then for the other, stop all, the sound list in the Sounds
view after a window reload with no file open, the cache size message, and clearing the
cache with an open song still playing from the network.

With `pnpm test:quick` in VS Code 1.147.0, after the Files view and the new Snippets
view:

| What | Result |
|---|---|
| The Files view on `strdltn-template/` | 29 files. Top level: `examples`, `lib`, `demo.strudel` |
| A click on the name of a sound, in the Strudel editor and in the native editor with a stage | The sound is played and nothing is typed, both times |
| Insert a sound while a markdown file has the focus | Nothing is typed |
| The Snippets view as a tree | Seen in the screenshot: folders, a colored dot and the tags per row, the two buttons on the selected row |

Not seen: the hover of a snippet. The test cannot hover.

By hand, on 2026-11-20, in a normal VS Code with an installed build
`0.2.0-dev.20261120131811` of `main` after the merge of Firmware Hub (`d0e0de8`): the
side bar, sounds, snippets, stage, errors, status bar, stop and the sample pack cache
work. Firmware Hub works too: the "Firmware" group, a firmware from the folder and from
an address, both examples, an unknown id, stop, the folder watcher, and OBERVAVE from
the cache with the network off. Two things were seen. A firmware that changes source
restarts with a short silence. And Ctrl+Enter in the Strudel editor after a reload ran
the song without sound, while the play button worked: see "Starting audio".
`strdltn.editor.theme` only colors the Strudel editor and the stage, as built; the
native editor keeps the VS Code theme.

Full `pnpm test:vscode` for the release of 1.0.0, in VS Code 1.147.0 on Windows, build
`v0.1.0-35-g4c54aec`: every step passed, the 27 template files played with no problem,
the Files view listed 29 songs, and the Sounds view had no Firmware group. That build was
the stable line without Firmware Hub; `main` holds Firmware Hub again since the merge of
`experimental`, and no full test has run on it yet.

Full `pnpm test:vscode` for the release of 0.2.0, in VS Code 1.147.0 on Windows, build
`v0.1.0-13-g37b76fc` with the version set to 0.2.0: every step of the test passed, the
27 template files played with no problem, and the cache held 188,956,347 bytes in 459
files, as on the disk. The pictures in `doc/` are from this run.

Not measured by the test: what a restart shows in the Sounds view (the test has a new
profile on every run, it only reads the file back), clearing the cache, and a light
theme with a song that has no full page visual. The hand test above covers the first
two. In the screenshot `theme.png` the demo song paints
the page black, so only the gutter and the font size show the change.

The test cannot hear or see. "Works" for audio means the `AudioContext` is running, the
scheduler started and the samples decoded. It does not prove sound came out of the
speakers, or that a canvas shows the right picture.

In headless Chrome 148 on Linux, with the webview bundle in a page like `pnpm smoke`, and `obervave.wasm` from the
VIBE FM SDK repo (OBERVAVE 3.4, GPL-3.0), on 2026-11-20:

| What | Result |
|---|---|
| A firmware compiled in the page and passed to an AudioWorklet in `processorOptions` | Works |
| `note("c2 eb2 g2 bb2").s("vibefm1:obervave")` through superdough to the output | Sounds: peak 0.218. Silent after stop |
| `note("c2*4").s("vibefm1:<obervave second>")`, two firmwares, at cps 0.5 | The first sounds in cycle 0, the second in cycle 1. The first only rings out in cycle 1 |
| `vibefm1:1`, and a preview of variation 1 from the Sounds view | The second firmware plays |
| `vibefm1:nosuch` | One error, "no such firmware. There are: obervave, second". Nothing starts |
| `strdltn-template/examples/07-vibefm1-obervave.strudel`, OBERVAVE from GitHub through `firmware()` | Plays with no error. Three copies on orbits 2, 3, 4. Spectral centroid: bass about 150 Hz, pad 350 Hz, arp 3.6 kHz |
| `strdltn-template/examples/08-vibefm1-patterns.strudel`, `.progNum("<35 28 53 2>")` | The lead's centroid per cycle: 2939, 517, 723, 1406 Hz, then the same shape again. The program changes the sound |
| A package `.zip` (the wasm and `firmware.json` in a folder) through `firmware()` | Plays |
| A file named `.fwsc` through `firmware()` | One error that says it is an FM-1 hardware firmware. Not fetched again |
| `FirmwareCache` in Node with a stand-in for `vscode.workspace.fs`, OBERVAVE from raw.githubusercontent.com | One download for two requests at once, 846,689 bytes, `.complete` holds the address. A 404 is logged, not thrown |
| A song whose `firmware()` address cannot be reached, with a cached copy in the map | Plays from the copy, peak 0.186. Without the copy: one error, "Failed to fetch" |
| OBERVAVE's start | Host protocol 7, 236 parameters, logs "OberVave 3.4 (native VIBE)" |
| A note sent for frame 24000, rendered offline | First sample above 1e-4 at frame 24005 |
| CPU, rendered offline, each firmware holding a 4-note chord, Xeon at 2.1 GHz | 1 firmware: 1.1% of real time. 4 firmwares: 5.0% |

Not measured yet: inside VS Code, and in Codespaces.

In Chrome, with `pnpm smoke`: the editor, inline widgets, slider, note highlighting,
text sync in both directions and the stage dock were also checked by looking at the
page.

Looked at in screenshots of the same test: the Sounds view with its icons and banks, a
snippet card with its table and colored code, the inline scope, piano roll and slider,
the outlines on playing notes, and Hydra shapes behind the code.

In Codespaces, by hand, with version 0.0.1: a new Codespace installs the extension by
itself and `demo.strudel` plays with sound in the browser.

## Integration test

`pnpm test:vscode` builds the extension and runs `src/test/m0.ts` inside VS Code, in a
throwaway profile. The test drives the extension through its commands and reads the logs
of the webviews through the object that `activate` returns. It records facts instead of
asserting them and prints them as JSON.

**It runs on GitHub**, not on the computer of whoever works on the code: `.github/workflows/e2e.yml` runs on a push to a
`feature/` branch and to `main`, for a pull request, and on demand. `scripts/e2e.mjs` holds its parts, a Windows machine each: slices
of the steps in their order, the window without a folder, and the tests of the web page. `scripts/e2e.test.mjs` fails when a new
step is in no part. The pictures of a run are its artifacts. `node scripts/e2e.mjs rack` runs one part here.

`pnpm test:lanes "a,b" c` (`scripts/test-lanes.mjs`) runs named steps in windows side by side, a lane per argument, each
with its own profile and its own copy of the build and the workspace (`--isolated`). Two windows at a time by default.
A window that takes long to close after the last result was written is ended, and the run reports.

`node scripts/test-vscode.mjs --isolated --no-folder` runs the step `noFolder` in a window without a folder, as somebody has who
installed the extension a minute ago: the demo plays, a `.mid` is written, a firmware installs, the tutorial and the tour open.

Three sizes of the same test. `pnpm test:smoke` (`--smoke`, which sets `STRDLTN_TEST_SMOKE`)
runs the steps of the list `SMOKE` in `src/test/m0.ts`, one per area, for a check during the
work. `pnpm test:quick` runs every step and leaves out the long parts: the pack downloads,
the play of every template file, and most of the wait with a hidden tab; the smoke
suite leaves them out too. `pnpm test:vscode` is the full run, the regression test.
The step `hydra` runs only when `STRDLTN_TEST_ONLY` names it. `STRDLTN_TEST_STEP=<file.cjs> node scripts/test-vscode.mjs` runs a step of
your own instead: a CommonJS file with `run(t)`, where `t` is the `Ctx` of `src/test/m0/context.ts`.

`pnpm test:stress` (`--stress`) is separate and plays one long, heavy song from start to end:
`src/test/stress/sea-of-souls.strudel`, 104 bars with Hydra and samples from the network. It counts underruns and dropped
slots. No other run plays it. `STRDLTN_AUDIO_BARS=8` makes it short. For numbers that count, run it with `--audible`:
with `--mute-audio` Chromium plays into a fake output and the scheduler drops slots it would not drop otherwise.

Measured on 2026-12-01 on a Windows 11 machine: the smoke suite 85 to 95 s of steps
(about 100 s with the start of the window), the full run 787 s of steps against 1210 s before the
waits below (the same 335 of 340 checks passed). Most of what is left of the full run is the play
of every template file (about 220 s), the pack downloads (about 64 s) and `mixerModel` (80 s: each
`mixerShow` waits its 6 s, the page reports 11 strips where the host expects 12). The end of a run
prints the seconds of each step.

Every run starts VS Code with the Chromium switch `--mute-audio`, so nothing comes out of
the speakers while the engine runs as always; `--audible` plays it. That the window is
silent was not measured by us, the test cannot hear.

**Waits.** A step waits for the state it needs, not for a fixed time: `until(test, ms)`
looks every 50 ms, `changes(read, act)` runs an action and waits until what `read` gives
has changed and held still for 250 ms (a write that lands in two edits is read at its
end), `renewed(read, act)` waits for a host to make a new model object (the Faders, the
Rack and the Arrangement read the song again 300 ms after an edit, and the next edit of a
step may name a card or chain of that new model), and `steady(read)` waits until a value
holds still. A gesture takes an `until` test of what it reads; the runner then reads the
same webview again (by its DevTools target id, so a menu that closed is still read) until
the test passes. `settled(...)` is such a test that also wants two reads alike, for a fold
or a menu that animates. A gesture given `target` (the page of an earlier answer) acts in that webview only: a click
on `.menu .menu-item` once went to the Browser, where `batchB` left the Songs menu of its picture open, and that is why
STEPS3 and then M5-8 failed only in the full run (found on 2026-12-04; `batchB` now closes it with Escape). LAT1 failed
there because Diagnostics has a section per open song and the test read the first one, the demo's; it reads its own
song's now. `maximizePanel` (`gesture.ts`) maximizes the panel whatever an earlier step left: VS Code keeps a closed
panel maximized (`workbench.panel.opensMaximized` preserve), so a plain toggle can restore it instead. The runner's
debugging port is `STRDLTN_TEST_PORT` (default 9339): two test windows on one machine need two ports. A fixed wait is left only where nothing can be read: a
measurement over time (the meters over 3 s, every example played 3 s for its errors, the
tab hidden 6 s), a check that nothing happens (a cancelled drop, a click on a code cell),
the 500 ms a clean evaluation is given to show an error (`evaluation()`: only an error is
reported, a clean evaluation is not), a page that gets text from the document and reports
nothing back, and a few pictures. The runner looks for the test's requests every 30 ms
and answers through a temporary file and a rename, so the test reads an answer as soon as
it exists; it looks for the audio overlay every 400 ms in a loop of its own, because that
look opens a socket per webview. The whole run is killed after 30 minutes (a guard for a
hung window; each step has its own limit).

The switch has to be the first argument. VS Code reads the word after a switch it does
not know as the value of that switch, and at the end that word was the folder to open:
the test window came up without a workspace.

It downloads a stable VS Code into `.vscode-test/` once. Set `VSCODE_EXE` to use one you
already have. An installed VS Code with an update pending refuses to start a second
instance.

Nobody can click the audio overlay in a test. The runner clicks it through the Chrome
DevTools Protocol (`--remote-debugging-port`), with `Runtime.evaluate` and
`userGesture: true`. It first looks for the overlay without `userGesture`. An evaluation
with `userGesture` gives the page user activation even when it clicks nothing, and that
hid the fact that a click was needed.

The test can ask for a picture of the whole window. It drops a `<name>.request` file,
the runner takes a screenshot with `Page.captureScreenshot` and writes
`.strdltn/tmp/shots/<name>.png`. This is how we look at the UI without a person. Before each picture the runner takes "[Extension Development Host]" out of the title bar's text (VS Code has no setting for it), so the pictures in the docs show the plain title; the window itself keeps it. The pictures in `doc/` that
`doc/ABOUT.md` shows are copies of these.

**Workspace `.strdltn/` layout.** All extension-managed workspace folders live under `.strdltn/`
(`src/shared/workspace.ts`, `src/extension/workspace.ts`) with a self-contained `.strdltn/.gitignore`
ignoring `*` so user workspaces never collide with a project's own `tmp/` folder:
- `.strdltn/cache/` - remote sample packs (`PackCache`) and cached firmware URLs (`FirmwareCache`).
- `.strdltn/tmp/` - workspace scratch/temporary artifacts, local model weights, and temporary script/test outputs (`scripts/test-vscode.mjs`, `scripts/manual-pdf.mjs`).
- `.strdltn/firmware-store/<id>/` - what a VIBE firmware stored with `vibe_host_store` (`FirmwareStore`).
`SongList`, `SnippetLibrary`, and `FirmwareLibrary` all exclude `.strdltn/` via `STRDLTN_EXCLUDE_GLOB`.

The test can also click and type with real input. It drops `<name>.input`: the text the
target editor holds (`match`, because a Strudel editor kept in the background still says
it is visible) and a list of actions. The runner sends them to the window with
`Input.dispatchMouseEvent` and `Input.dispatchKeyEvent`, which the browser treats as a
person's input, and writes `<name>.done` with what the editor holds after. To aim a
click, it asks the page for the screen position of a character through a small
read-only hook (`window.__strdltnTest`), and adds the place of the webview's frame in
the window. The DevTools target of a webview is VS Code's outer page; ours is a frame
inside it, so the runner reaches it through `iframe.contentWindow`. The cases ("typing"
and "typingCrlf" in the report) click into a string, after an inline scope, type fast,
type while the host edits the file (once, and ten times 20 ms apart), type while a fader
writes, undo, and click six places of `demo.strudel` while it plays with its visuals.
Each says where the click put the cursor, whether the document is the text expected,
whether the editor holds the same, and whether the file kept its line endings.

**API of step 2a3l.** Plain data, for the test and for a probe script. `hotSwap(uri?, offset?)` locks (at an
offset of the `\n` text of a song, or at the cursor as the command does); `hotSwapStep(delta)`, `hotSwapEnd(keep)` and
`hotSwapState()` each give `{ active, kind, label, word, bank, original: {word, bank}, candidates, index, current,
line, steps, undoDepth }` (after the end: `active` false, `line` and `undoDepth` of the last song). `newTrack(group?)`
gives `{ uri, path, id, text }` without the inline rename; `songRename(id, name)` gives `{ uri, path }` or `{ error }`;
`songDelete(id)` deletes without asking; `songPlaces()` gives `{ label, uri, setting }`. `firmwareParam(id, param)`
gives `{ key, engine, index, value, midiIn }` of the first copy of a firmware (the value from the last frame: frames come
while a panel of the Devices view draws the copy); `firmwareInsertSlider(id, param, value)` gives `{ name, line }` or
`{ error }`; `firmwareStore()` gives `{ reads: {id, files}[], writes: {id, name, bytes}[] }`; `firmwareCacheUsage()`
gives `{ files, bytes }` and `firmwareCacheClear()` gives `{ before, after, kept }` without the question.
`browserStage(panes, select, menu)` opens the row's right-click menu when `menu` is true, for the picture of the Songs
menu. `editorMessage(uri, { type: 'firmwareStore', firmware, name, data })` writes into the store as a firmware would.

## Build pipeline

`.github/workflows/ci.yml` runs on pushes to `main`, on pull requests and on tags:

- `verify`: matrix across `ubuntu-latest` and `windows-latest`, and `macos-latest` on tags and on demand only, running
  `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test:unit`, and `pnpm build`.
- `package-universal` (`ubuntu-latest`): builds the one `.vsix` for every platform
  (`strdltn-<version>.vsix`, and a copy as `strdltn.vsix` for the devcontainers) and renders
  `strdltn-manual.pdf`. Before `pnpm package` it runs `node scripts/native.mjs --attest`, which fills the cache of
  the native binaries and checks each archive with `gh attestation verify` ("Native binaries").
- A beta is a tag of the release's version with a name after a dash (`v0.7.0-beta1`, `package.json` still `0.8.0`):
  the `release` job makes it a GitHub pre-release with the `.vsix` and the manual, for a manual install, and skips
  the Marketplace and Open VSX. Any other tag that does not match `package.json` fails before anything is published.
- `release` (on tags `v*`): verifies the tag matches `package.json`, creates a GitHub release
  with the `.vsix` files and `strdltn-manual.pdf`, and publishes the `.vsix` to
  the VS Code Marketplace (publisher `alienmind`) with trusted publishing: no secret, the job's
  OIDC token (`id-token: write`) traded by `vsce publish --oidc`, allowed by a policy on the
  publisher for `alienmind/strdltn` and `ci.yml`. Then the same `.vsix` goes to Open VSX (namespace `alienmind`) with
  `ovsx publish` and the repository secret `OVSX_PAT`, for Code - OSS, VSCodium and other editors without the
  Marketplace. Open VSX has no trusted publishing, so it needs that token; without the secret the step is skipped.

The integration test does not run in CI yet.

## Codespaces

| File | For | Gets the extension from |
|---|---|---|
| `.devcontainer/devcontainer.json` | Working on the extension | Builds it from the checkout |
| The one in the README | A music project of a user | The Marketplace |

The first installs with `code --install-extension` in `postAttachCommand`, because the
`code` command needs a connected editor. Measured in Codespaces: the command runs there
and reaches the installer ("Installing extensions on Codespaces").

The source configuration uses `scripts/codespace-install.sh`. `build` makes the `.vsix`
in `postCreateCommand`, and `install` installs it on attach and builds first when the
file is missing. The `.vsix` is kept in the home folder, so the Codespace runs the code of
the checked-out branch, a beta's included.

Projects made from the older [template repository](https://github.com/alienmind/strdltn-template) have a script of
their own that downloads `releases/latest/download/strdltn.vsix`, so a release keeps that file name.

Measured by hand: in an existing Codespace, `bash scripts/codespace-install.sh install`
built the `.vsix` and installed the extension. A new Codespace then came up with the
extension installed and played `demo.strudel` with sound. We did not record which of
the configurations that new Codespace used.

## Tooling

- pnpm 11 ignores the `pnpm` field in `package.json`. Build scripts are allowed in
  `pnpm-workspace.yaml` under `allowBuilds`.
- `package.json` has `"type": "module"`, so the extension host bundle is written as
  `dist/extension.cjs`.
- `vsce package` is run with `--no-dependencies` because everything is bundled.
- `vsce package` stops and asks a question in a terminal when `package.json` has no
  `repository` field. In a Codespace that hangs the container build. Keep the field.

## Two copies of the extension

A developer's machine has two copies, so that work in progress never changes the
editor they are working in.

| Copy | Where | Who loads it | Changes when |
|---|---|---|---|
| Work in progress | `dist/` | Only an Extension Development Host: F5, or `pnpm test:vscode` with its throwaway profile | Any build, at any moment |
| Promoted | `.bin/strdltn.vsix`, installed into your own VS Code | Every normal VS Code window | Only when `pnpm promote` runs |

`pnpm promote` makes a production build, packages it into `.bin/`, installs it with
`code --install-extension --force`, and puts the development build back in `dist/`.
`.bin/PROMOTED.txt` records which build that was. `.bin/` is not in git.

The installed copy is a copy. VS Code unpacks the `.vsix` into its own extensions
folder, so later builds in `dist/` do not reach it. A running window keeps the old copy
until "Developer: Reload Window". Nothing outside VS Code can trigger that.

A build that is not exactly a release tag is packaged as `<version>-dev.<time>`, for
example `0.0.3-dev.20261120051037`. `package.json` in the repo is not changed. We do
this because of what we saw once: a second install of the same version, 0.0.3 over
0.0.3, was correct on disk, but after "Restart Extension Host" the window still showed
the old side panel title and icon. We expect that VS Code treats an extension with the
same id and version as unchanged. Not proven, and not yet confirmed that the unique
version cures it.

In a development host the work in progress wins over the installed copy, because VS
Code prefers the extension under development with the same id.

To see which copy a window runs: the first line of Output > `strdltn`, or the command
"strdltn: Show version and build". It shows the version, the `git describe` of the
build, and `production` or `development`.

For a bug report from a tester: "strdltn: Diagnostics" (`src/extension/diagnostics.ts`). It writes one block to
Output > `strdltn` and copies it: the identity, `vscode.version` and `env.appName` ("Code - OSS" for a build from
source), the Electron, Chrome and Node versions, the OS, a Flatpak or Snap sandbox (`FLATPAK_ID`, `SNAP_NAME`), MIDI,
and per open song whether its page loaded, the AudioContext state and whether it waits for a click. Each loaded page
answers a `diagnose` message with its own lines through its log (`src/webview/diagnose.ts`): user agent, AudioContext
state, sample rate and latencies, AudioWorklet, `navigator.userActivation.hasBeenActive`, visibility, sounds loaded. The
host waits 1 s for them; the formatting is `src/shared/diagnostics.ts`. A Play sent to a page that has not loaded logs
`play waits for the page to load`, so a page that never loads leaves a trace. Made for a report of "Play does
nothing" on Linux Code - OSS, which turned out to be wrong.

For fast work on the work in progress: `pnpm watch`, press F5 once, and use "Developer:
Reload Window" in the development host after a change.

## MIDI

A webview may not use WebMIDI, so MIDI goes through the extension host with
`@julusian/midi` 3.9.0 (MIT).

```
webview (src/webview/midi.ts)          host (src/extension/midi.ts)     worker (midi-worker.ts)
.midi() onTrigger -> hapMessages   -> midiOut {port?, bytes, at} ->  resolves the port, queue,
  at = heard time on the host clock                                  sleeps, spins, sends
midiPing every 5 s                 <- midiPong {now}                 reads the ports every 2 s
midin()/midikeys() <- midiIn       <- for engines that listen    <- input message
stop -> midiPanic                  -> panic(engine)              -> notes off of that engine
```

- The Library's MIDI category lists the outputs ("Outputs: instruments") and the inputs
  ("Inputs: controllers") as `midiItem`s. The extension starts the worker at activation
  where the host is local (`vscode.env.remoteName` unset) and passes each new port list
  to the Browser (`MidiBridge.onPorts`), so a device plugged in shows within 2 s. A click
  types `.midi('name')` or `const cc = await midin('name')` (single quotes: a double-quoted
  string is mini-notation, a pattern of its words, which upstream's `midin` refuses; ours joins
  the words of its first cycle back into the name, so `midin("MPK mini 3")` works too, measured
  with loopMIDI on 2026-11-22). Inside a string it types the name alone, inside the empty
  parentheses of `.midi()`, `midin()` or `midikeys()` the name in quotes (`chooseInsert` in
  `src/shared/context.ts`, the item's `argument`). Copy copies the name.
- A knob's starting value, ours and not upstream's: `cc(n, { start: .8 })` reads .8 until the
  knob first sends a value (`knobOptions`); a channel number as the second argument works as
  upstream. Upstream reads 0 until then, so a song whose levels are knobs starts silent. The
  example `09-midi-out.strudel` uses it, and catches a missing controller
  (`midin(...).catch(...)` returning `pure(start)` per knob), because `midin` of a device that
  is not there throws and the whole song then plays nothing (seen 2026-11-24 with the MPK mini
  3 unplugged). Expected to play the band without the controller; not run since the change.
- Debugging: the setting `strdltn.midi.debug` (the command "strdltn: Show MIDI messages in
  the Output" turns it on and off) writes every message in and out to Output > strdltn as
  text (`describeMidi`): `in <- MPK mini 3: CC 70 = 64 (ch 1)`, `out -> M-VAVE FM-1: note on
  c3 (48) vel 94 (ch 1)`, and "no song listens to this device" when nothing called `midin`
  for it. While it is on, the bridge opens every input, so a controller shows before any
  song uses it. Seen on 2026-11-22 in a muted window: CC 70 = 94 sent into loopMIDI, and the
  next note of `velocity(knobs(70))` went out with velocity 94.
- Devices tried by hand on 2026-11-22: an MPK mini 3 sends CC 1 to 8 from its
  eight knobs; Xfer's SHRUB on the M-VAVE FM-1 takes CC 74 as its filter cutoff (the stock
  firmware has cutoff on CC 2). SHRUB's macros are said to be on CC 16 to 19, not tried.
- Our `.midi()`, `midin()`, `midikeys()`, `midimaps()` and `defaultmidimap()` take the
  upstream names and options, so a song from strudel.cc runs. `@strudel/midi` is not
  bundled (it needs WebMIDI). The rules that turn a hap into bytes, pick a port and keep
  the queue are in `src/shared/midi.ts`, with unit tests.
- Time: `onTrigger` gives the AudioContext time a note is due. The webview turns it into
  the time it is heard with `getOutputTimestamp()`, then into the host's clock
  (`performance.timeOrigin + performance.now()` on both sides) with the offset that
  `ClockOffset` keeps from pings: the guess of the shortest round trip of the last 8. A
  note leaves about 100 ms early; `latencyMs` of `.midi()` adds to its time.
- The worker starts with the first MIDI message of a song, so a song without MIDI never
  loads the native module. It owns every port (a WinMM port opens once only). It resolves
  the port a song names (index, name, part of a name, else the first IAC or first port)
  itself, because it reads the ports before it takes a message; so the first notes of a
  song do not wait for the port list. A port opens when its first events arrive, and an
  active sensing byte warms it up.
- Every message of an open input also goes out as `MidiBridge.onInput`, whether a song listens or not: the clip editors
  record from it ("Recording into a clip"). `inject(port, bytes)` puts bytes in at the same place, for the test API.
- Panic: a stop drops the engine's queued events and sends a note off for each note it
  holds; closing the extension sends CC 123 on every channel of every open port too.
- Packaging: the worker is its own bundle, `dist/midi-worker.cjs`, and so is the FM-1 flasher's,
  `dist/fm1-flash-worker.cjs`. Both bundle the JavaScript of `@julusian/midi` (the npm package 3.9.0, kept as a dev
  dependency for that and its types) but not its binary:
  an esbuild plugin in `scripts/build.mjs` swaps the package's `load-native.js` (which looks
  for `prebuilds/` beside the bundle) for `src/desktop/midiLoader.ts`, which `require`s the
  path in the worker's environment variable `STRDLTN_MIDI_BINARY`. The host sets it when it
  starts a worker, from `dist/native/midi-<platform>-<arch>.node` ("Native binaries"). Where the
  build has none (musl Linux, a remote window) the host does not start the worker: `MidiBridge.start()` returns false,
  and the Library and the Rack get `{ outputs: [], inputs: [], missing: true }` once; the Rack's MIDI menu says MIDI
  is not available. `pnpm-workspace.yaml` says `false` for the package's install script, which
  only checks for its prebuilds or runs node-gyp.

Measured end to end on 2026-11-21, in a muted VS Code 1.147 window with a song that sends
`note("c3*8")` at 120 BPM to loopMIDI, the notes taken back from loopMIDI's input by
another process: 55 notes, the spacing within 0.09 ms of 250 ms in the middle, 1.0 ms at
the 95th percentile, 1.34 ms at worst; the worker sent at most 0.02 ms late. A second run
with `midin('loopMIDI')` reading CC 7 into the velocity: the velocity followed the CC
(13, then 127), spacing 3.1 ms at worst. Not measured: how close the MIDI is to the sound
of the same song at the speakers.

We measured
how exactly the host can send, on 2026-11-21, on a Windows 11 machine, in
VS Code 1.147's Electron 43.8.9 run as Node (`ELECTRON_RUN_AS_NODE=1`), with
`@julusian/midi` 3.9.0. The setup: a `worker_thread` keeps the notes in a queue ordered
by due time; the main thread posts each note 100 to 150 ms before it is due, a new one
every 10 to 30 ms, and is kept busy 0 to 20 ms of every 50; 1000 notes a run.

| How the worker waits | Port | Late: middle | 95th | 99th | worst |
|---|---|---|---|---|---|
| Plain `setTimeout` on the main thread | loopMIDI | 0.16 ms | 10.9 ms | 16.2 ms | 20.9 ms |
| `Atomics.wait` to 1 ms before, then spin | loopMIDI | 0 | 1.0 ms | 10.0 ms | 35.7 ms |
| The same, process priority high | loopMIDI | 0 | 0.84 ms | 1.15 ms | 1.6 ms |
| The same, process priority high | UMC404HD (hardware) | 5.7 ms | 13.6 ms | 14.9 ms | 17.1 ms |
| `Atomics.wait` to 17 ms before, then spin, priority high | UMC404HD | 0 | 0 | 0.10 ms | 0.45 ms |
| The same | Microsoft GS Wavetable Synth | 0 | 0 | 0.02 ms | 10.6 ms |

What we learned from it:

- `Atomics.wait` sleeps in steps of Windows' timer tick, 15.6 ms, unless something in the
  process asked for a finer timer. Opening the loopMIDI port seems to do that (its runs
  overslept by about 1 ms); the hardware port and the GS synth do not (10 to 15 ms). A
  sender that trusts a short sleep is exact only by luck. So the worker sleeps until 17 ms
  before a note and spins from there. That costs CPU: the whole process used 0.55 of a
  core against 0.2 for the short margin, with the main thread's own load in both.
- High process priority (`os.setPriority`) removed the long outliers of 20 to 80 ms.
  It is the priority of the whole extension host, so every other extension is raised
  too. That is why it is the setting `strdltn.midi.highPriority`, off by default: the
  bridge raises the priority when its worker starts and puts the old one back when the
  worker ends or the setting goes off.
- The GS Wavetable Synth's `sendMessage` itself sometimes blocks 8 to 14 ms. It is a
  software synth; a hardware port returned in under 0.5 ms.
- A WinMM output can be open in one place only: a second `openPort` fails with
  `MMRESULT 4` (already allocated). One owner per port, the worker.
- The first notes after start are late (4 to 74 ms): the first send costs about 40 ms. A
  silent message at open warms it up.

## Control surfaces

`strdltn.experimental.controlSurfaces` (on by default) lets a Novation Launchkey MK3, an Ableton Push 2 or a Push 3 play
the song in front: its pads hold a frame of cells of the Session, its faders or encoders the gains of those parts. The
frame is drawn in the Session as Live draws one around the clips a surface controls. The profiles are written from the
makers' documents. The Launchkey's works on a Launchkey 88 MK3. The Push's screen and encoders were tried on a Push 3, its pads on a
simulated device only.

| File | What |
|---|---|
| `src/shared/controlSurface/model.ts` | What a hand does (`SurfaceAction`), a light (`LightTarget`, `LightColor`) and a device (`SurfaceProfile`) |
| `launchkey.ts`, `push.ts`, `detect.ts` | The bytes of each device, and its ports by name |
| `ring.ts`, `sessionPads.ts`, `levels.ts` | The frame, the light of each pad, faders with pickup and encoders |
| `songSession.ts` | The Session and the levels of a song, from its lanes and its code |
| `deviceControls.ts`, `drumPads.ts`, `viewFront.ts` | The devices of a part under the encoders, the pads of a Drum Rack, and which view the encoders follow |
| `drumRows.ts` | The open Drum Rack: its pads under the display and the row of one on the encoders |
| `menu.ts`, `menuHand.ts`, `addTree.ts` | The menu of the + and the Swap button: lists in lists, the controls that walk them, and what is in them |
| `notePads.ts`, `loopPads.ts`, `noteHand.ts` | Note mode: the notes of a melody part, or the steps of a sound over its Drum Rack with its loop beside it |
| `screen/` | What the screen of a Push shows (`view.ts`), its picture (`draw.ts`, `raster.ts`) and the sender (`sender.ts`) |
| `deviceLights.ts` | The lights of a Push's buttons around its display |
| `controller.ts`, `surfaces.ts` | One connected device on a `SurfaceHost`; all of them, as they are plugged in and out |
| `midiPort.ts`, `webMidi.ts`, `simulator.ts` | The MIDI behind an interface: WebMIDI in a page, simulated devices |
| `src/extension/surfaceMidi.ts`, `controlSurfaces.ts` | The MIDI of the extension host, and the `SurfaceHost` of the extension |
| `src/extension/surfaceDevices.ts` | The Rack of the part in front as the encoders and pads see it |
| `src/extension/surfaceMenu.ts`, `src/shared/addPart.ts` | What a choice of the menu writes into the song |
| `pushFace.ts`, `src/surface/`, `src/extension/virtualSurface.ts` | The virtual Push: where each control of the front is, its page, and its tab |
| `src/extension/surfaceScreen.ts`, `src/web/pushDisplay.ts` | When the screen shows what, and the USB device behind it on a page |
| `src/arrangement/rings.ts` | The frames in the Session grid |

**The song.** A pad does what a click on its cell does: `pressCell` (`src/shared/sessionGrid.ts`) decides for both, and
the launch goes through `ArrangementView.fromPage` as the page's own message. A pad on an empty cell stops its part, as
in Live. A fader goes through `MixerView.moveSlider`, so the sound follows at once and the number is written once, 150 ms
after the last move: a ride of the fader is one edit. A part whose gain has no slider gets one with the first move that
takes its level over, with the edit of its G button (`MixerView.toggle(chain, 'gain')`): a number becomes a slider around
it, no gain becomes `.gain(slider(1, 0, 1))`, a pattern is scaled by a slider. Later values wait until the engine has
evaluated that edit, because it moves only the sliders of its last evaluation. A member of a stack without a slider is
left alone, and the status bar says why.

**Pickup.** A fader stays where a hand left it, so it takes a level over only once it reaches it (`pickup` of
`src/shared/knob.ts`), and again after the frame moves to other parts. The Faders view shows where it waits. Encoders
have no position and need none.

**Lights.** Every 50 ms the lights are worked out from the song and only the changed ones are sent. A pad has the hue of
its part from the device's own color table; the clip that plays pulses with the beat, one that waits blinks green. The
devices can blink by themselves, but only to a MIDI clock, so we do it.

| | Launchkey MK3 | Push 2 and Push 3 |
|---|---|---|
| Port | The second one (DAW) | The second one (User) |
| Taken over with | Note 12 on channel 16 (DAW mode) | SysEx, User mode |
| Frame | 8 parts, 2 scenes | 8 parts, 8 scenes |
| Move the frame | Scene up and down, Track left and right; with Shift by its size | Arrows; Page and Octave by its size |
| Scenes | The two buttons right of the pads | The buttons right of the pads |
| Stop a part | The buttons under the faders | Stop Clip and a button under the display |
| Choose the part whose devices show | Click it | The buttons under the display |
| Stop every part | Shift and Arm/Select | Shift and Stop Clip |
| Mute or solo a part | | Mute or Solo: the part in front; held, or kept down by Lock, with a button under the display (`quickHolds.ts`) |
| Empty the clip in front | | Delete by itself |
| A look at the other pads | | Note or Session held for half a second or longer |
| Gains | Faders 1 to 8, with pickup | The 8 encoders, while Faders is in front |
| Controls of a device | The 8 pots, while Devices is in front | The 8 encoders, while Devices is in front |
| Pick a device, more controls | Click its card | The buttons over the display; Page left and right |
| Open a device, its pages, back | | The button of the picked device again; Page left and right; the same button |
| A device on or off | | Mute and its button |
| Turn finely; set back | | Shift and an encoder; Delete and a touch on it |
| Change the view | | Device, Mix |
| Play, stop | Play, Stop | Play |
| Add a part, a device or an effect; another sound | | +; Swap |
| Undo, redo | | Undo; Shift and Undo |
| What the pads are | | Note, Session; Octave changes the octave of the notes |
| Record into the part | | Record |
| Velocity; the grid of a clip | | Accent, and a layout of 16 velocities; Quantize |
| How clips are launched; the tempo | | Setup; Tap Tempo |
| Left to the song | The 8 pots, CC 21 to 28 on channel 16, unless a device has them | Nothing |
| Screen | The parts and scenes of the frame; a level while it moves | The picked device with its curve, or the levels |

**The encoders follow the view.** `ViewFront` keeps which of Devices and Faders a hand touched or opened last. While it is
Devices, the encoders are the first 8 controls of the picked device (`DevicePicker`), with the range and scale of the knobs
of its card. A slider moves the sound at once; a plain number is written 300 ms after the last turn, so a turn is one
edit. A control that follows a pattern does not turn, and the status bar says why. The pots of a Launchkey do the same,
with pickup, but a pot the song has a `.knob(cc)` for stays with the song, and so do all while MIDI learn or MIDI map waits.

**The devices of a Push** follow Live's Device view. A part is always chosen under the display (`SurfaceHost.selectPart`), a device over it, and a
second press opens that device: Page and the wheel then go through its pages of 8 controls, and the same button goes back. `DevicePicker` holds which device is picked, its page and whether it is open. All of it is
view state: the code is only written by a turn, by Mute and a device (`rackBypass`, the power light of the card) and by Delete and a touch
(the control's own default). Shift makes a turn count a tenth. The arrows move the frame also here, unlike in Live, because the pads stay on the clips.
`deviceLights.ts` works out the lights of these buttons. Mute, Delete, Stop Clip and the touch of the encoders have the numbers of Ableton's manual for Push 2;
that a Push 3 sends the same is expected, not tried.

The cards are read only while the Devices view is in sight, or while a surface shows them (`ControlSurfaces.showsDevices`): with the
view hidden its screen and its encoders would have the values from before the last edit.

**The Drum Rack on the display.** The picked pad shows in the name of the card and changes with the pad that is played, as on the device: nothing on the display takes the pads or the track buttons away.
The encoders are how the row of the picked pad plays: length, rate, direction, swing, and the Euclid ring as Hits, Over and Rotate
(`rowControls`). The pad that was played last is picked. A turn is a `SequenceChange` as the Sequence card sends it (`rackStep`), written 300 ms after the hand rests.
Hits comes first for a row without a hit, which is not in the string yet, and for steps set by hand that make no ring: the encoders that need one say so.
A pad without a row gets one with its first step or its first recorded hit.

**The menu of a Push.** `+` opens a list on the screen (`MenuHand`): Drums by maker, Instruments by family, the devices the part in
front can take, samples, snippets, the favorites of the Browser and what was added last. The wheel or an encoder moves the mark,
a press goes in or chooses, left goes back, and a button under the display is the entry over it: a list opens at once, a choice
is marked first and taken by the second press. The screen has one row of eight entries where Live has three columns, because our page has one
row of names over the buttons. A kit or an instrument is always a new part (`addPart`): silent, and with one clip over the whole song when the
song has sections or clips, so a step or a take has a place. The devices are those of the Rack's own `+`, sorted for both by
`src/shared/rack/addPlaces.ts`. Swap opens the kits or the instruments for the part in front and stays open. Preview is off
until its button is pressed, as in Live, and plays what the play button of the Browser plays. Every choice goes through the writer of the Clips view
or of the Rack, so it is one undo step. An installed FM-1 firmware is an instrument; its part comes with the line that loads it (`firmwareLoadEdit`).
Swap follows what the encoders are on (`SurfaceDevices.swappable`): an effect gives its place to another device in one edit (`rackSwapEdits`, a pattern effect at the same place in the chain), a pad of an open Drum Rack another sample of its drum (`bd:3`), and
anything else the sound of the part. The same drum of another machine is not offered: `.bank()` names one machine for the whole part. A control with named choices turns through them and is written as the menu of its card writes it (`rackText`).

**The clip of the hand.** `src/extension/surfaceClips.ts` knows which clip of a part the pads edit, the keys play into and Record records: the one New or
Duplicate made, else the one launched by hand, else the one that plays in the song. New adds an empty clip to the part's clips and Duplicate the text of the clip of
the hand (`clipButtons.ts`), as the Session's own gesture does, so a part of one line gets its clips that way; with the song playing the clip is launched at once.
Fixed Length is the number of bars of a new clip: `<~!4>` for a melody, and for drums the length of each row as its first hit is put in, up to 64 steps.
The keys are kept by the part's clip editor, and with none open by a tab of it that draws nothing (`handTab.ts`), so Capture and a take work without
an editor. A launched clip starts at its first bar where it landed, so the tab has that bar as its first (`ClipSpot`).

A launched clip that the song does not play by itself sounds from code of its own (`soloClipCode`). After each evaluation of the song the host sends that
code again with `refresh` (`launchedClips.ts`), and each engine puts the new pattern in the place of the old one without a launch, so a step is heard at once.

Scale writes `const SCALE`, as Music Controls do. Chromatic is a layout of the pads only: each row a fourth above the one below, the notes outside the scale dark.

**Note mode.** The Note button gives the pads to the part in front until Session takes them back; a click on the screen of the computer does
not end it, unlike the pads of a Drum Rack taken by their title. A melody part has its notes on the pads in the song's `SCALE`, or in C major without one,
each row three notes of the scale higher. A drum part has its Drum Rack at the bottom left and, in the four rows above, 32 steps of the
sound played last. At the bottom right is its loop (`loopPads.ts`): a pad is two rows of steps, so one bar at sixteenths and two at eighths, and only the pads within the longest row the Sequence takes (`MAX_LENGTH`, 64) do something. A pad
inside the loop shows its steps above, one after its end makes the row that long, and a double tap or a tap while another pad is held ends the loop with the pressed one.
With Delete it ends before it. A row of Strudel starts at its first step, so a loop does too; on the device it can start at any page. The length is that of the sound alone, as the Sequence card writes it, so a sound with no hit yet has none to set.
Page and the left and right arrows turn the pages of steps when there are two; until a hand picks one the page follows the song (`StepPages`). Layout puts 16 velocities of the picked sound in the place of the loop, then gives all 64 pads to the 16 sounds, four pads each. Repeat is not built, because a tap is not exact to the clock. For a melody Layout goes to the clip as a grid of
8 notes and 8 steps, then to the steps of the note played last in the upper four rows (`noteSteps.ts`) with 32 notes below.

**Steps of another length.** The buttons beside the pads set how many steps of a cycle the pads show (`STEP_RATES`, 48 to 4; triplets leave two columns dark). It is view state. `gridRows.ts` shows a row on that grid (`cellsOf`) and a
press works on the smallest grid that holds both the row's own steps and the shown ones (`editCell`), so looking loses nothing. Every change a pad makes names the sound and not the row (`{ sound, edit }` of `SequenceChange`) and goes
to the clip of the hand: the card can be a moment behind the code, in VS Code more than on the web, and a change by row went to the clip before or to no row at all.

**A finger on a step.** An empty step comes on at once; one that is there goes out when the finger leaves it within half a second and no encoder was turned (`StepHold`). Meanwhile the encoders are the step's (`SurfaceHeldStep`, `stepControls.ts`),
written when the hand rests, and the screen shows them after 200 ms, so a tap does not make it blink.
Nudge moves a note by quarters of a step, so a bar on sixteenths is written in 64 slots at most. A note up to a quarter of a step early still belongs to its step (`stepOf` in `noteSteps.ts`), but never over a bar line,
because a note is written in the cycle it starts in. Drums have no Nudge: a row is a string of even steps. Mute with a step writes velocity 0, so the step stays in the string; the velocity from before is not kept. The encoder ends at 5%.

**Held buttons.** `drumPads.ts` has the colors of the pads. Mute, Solo, Delete, Select and Duplicate with a pad of the Drum Rack are in `NoteHand`, with a pad of the Session in `ClipPads` and `surfaceSession.ts`, which writes the gestures of the
Session's own keys. Duplicate is the clip in front once more only when it is let go with no pad pressed. Double writes the steps of drums twice. A melody of two equal halves is the same string as one half, so there it only shows twice the bars, and the string
gets longer with the first change in the new half. A note is a key of the part's clip editor (`ClipHand`), so a take hears it. On a surface without Note mode Record arms the take as the A button of the part does.

**Names, colors and places.** Shift with a scene, a part or a clip is `SurfaceHost.name`: `nameTree.ts` makes the list, `MenuHand.show` opens it as a menu that came from no button (`which` is `name`, without Preview), and
`surfaceNames.ts` writes the choice with the messages of the Clips view and the Faders. A taken name gets a number. A Push 3 moves a scene with the wheel while its button is held; our buttons play at the press, so moving is in the list.

**Scenes.** New, Delete and Duplicate with the button of a scene are `ClipEdits.scene`. The setting `strdltn.launch.workflow` says whether New and Duplicate by themselves are for the clip in front or for a scene. `sceneCapture.ts` has the gestures that put what plays into a
new scene, for this and for the key of the Session. A part of one plain string plays in every scene, so one that is silent in the new scene is put into clip form. The new scene is launched once it is written, so the music goes on.

**Record on a Push** (`surfaceTake.ts`) adds to the clip of the hand while the clip goes round, as Live's Session Record does over an existing clip: press it once more and the clip plays on, again and it records on. A hit has the cycle it was
heard at, counted from the start of the clip, and goes to the nearest step of the record grid (`onGrid`, `playedHits.ts`). It is written once that step has passed, in lots of 250 ms: written sooner it would sound twice, and every
edit evaluates the song. The take ends with the song, but only after the song was heard, because a stopped song takes a moment to start.

**Velocity of a drum** (`stepVelocity.ts`) is a string of its own after the row's string, a number for each step: `"hh*4".velocity("1 .5 1 .25")`, in steps of 0.05. A row at full velocity has none, so the code of a song that never uses it does not change. A row with one is split out into
the `stack(...)` like a row with a swing. `PadForce` decides the velocity of a pad: full while Accent is on, which it is at the start, else that of the hit or of the last of the 16 velocity pads. Steps under one half have a low light.

**The Rhythm Generator** (`padRhythm.ts`) counts the spreads of `k` hits over `n` steps with the first hit in its place, `C(n-1, k-1)` of them, 0 being the Euclid one. What a row has is read back from its steps, so a rhythm set by hand or by the card can be varied too. It replaces the row's
steps and their velocities (`withRhythm`). On a Push a finger slides over a lane; the pads here send no slide, so each pad has a quarter of the values and a press more takes the next.

**Repeat** (`padRepeat.ts`) has a timer of its own for each step of a held pad: the refresh of the lights comes too seldom for a 1/32. The next step is counted again from the clock of the song after every hit, so a late timer does not
add up. While the song stands the steps count from the first pad that went down, in the tempo the song is written in. A pad in the mode of the clips does not repeat. Live also plays softer with less pressure; the pads send no pressure here, so a repeated hit is as hard as the first.

**Quantize** (`quantizedRows.ts`, `quantizedNotes` in `noteSteps.ts`): a press under half a second with nothing else done moves the clip; with a pad held down in the meantime it is that sound or note alone. Hits on the grid stay as they are written. Live's Quantize Amount
has no counterpart for drums: a step of the string is on its step or on another one.

**The settings of a surface** are a page in the form of a device (`settingsPage.ts`), so the encoders and the display need nothing of their own. Setup shows how clips are launched, Quantize its grids while it is held (after 200 ms, so a press does not blink). Launch quantization
is written into the song, the others are settings of the user (`strdltn.launch.*`, `strdltn.quantize.*`, `launchSettings.ts`). `pressCell` has the launch mode, for the Clips view and for `PadLaunches`, which keeps the pads that are down for Gate and Repeat. A click in the
Clips view has no release, so Gate plays on there. A scene button of a surface always launches, also in Toggle.

The numbers of +, Swap, Record, the wheel and the D-pad are those DrivenByMoss uses for Push 3; they are not in Ableton's manual and were not
tried on the device. On a Push 2 Add Device and Add Track both open the menu.

**The pads of a Drum Rack**, for a surface whose pads are clips otherwise. A click on the title of the Drum Rack gives the pads to its sounds: the 4 x 4 pads at the bottom left of
a Push, both halves of a Launchkey. A hit is a tap as on the screen ("Pads played by hand"): heard at once, recorded while the part
records, else kept for the red arrow. A click elsewhere, Escape or the caret in
the editor gives the pads back to the Session.

**The screen of a Push.** The format is that of Ableton's "Push 2 MIDI and Display Interface Manual": 960 x 160 pixels of 16
bits over USB. A Push 3 takes the same with its own product number (tried on a Push 3). The host makes a small description
of the screen (`ScreenView`) every 50 ms and sends it on when it changed; the thread `display-worker` draws and sends it,
again each second, because the display goes black after 2. Our logo shows for 4 seconds when the device comes or until it
is touched. On the web that thread is the page, by WebUSB: the browser asks which device the page may use, after a click
on "Push screen" in the status line, once. Live has the display while it runs. On the desktop it is a worker of its own
(`src/desktop/display-worker.ts`) with node-usb, whose binary for each system is in `dist/native/` (`USB_PREBUILDS` in
`src/shared/nativeBinaries.ts`; its npm package brings them). The same `PushScreen` sends the pictures, because node-usb has the calls of WebUSB.
While another program has the display, the worker asks again every 5 seconds.

The look is that of a Push 3: tabs over three rows of a cell (its name, its value in large digits, an arc), and the parts below, each in its
own color. A choice is no knob: its next two names stand under the chosen one (`next` of a `ScreenCell`), and on and off is a word with a
sign (`on`). `SurfaceMessages` (`src/extension/surfaceMessages.ts`) holds the one short message: `say` shows it on the display and in the
editor, `flash` on the display alone, for what the hand just set (the octave, the layout, the length of a step, the tempo). It covers the
controls for 1.5 to 5 seconds, by its length.

The line under a part's name is its level. The engine meters the parts in the frame of a Push while one is there (`metered` of
`ControlSurfaces`), besides those of the Faders in sight, and `PartMeters` lets them fall as the Faders do. That changes the picture 20
times a second, and a whole one takes 7 ms to draw (measured in Node on a desktop PC), so `ScreenPainter` keeps the last one and does only the 3 lines of the
levels again: 0.03 ms.

**Ports.** `MidiBridge.openSurface` opens both ports in the MIDI worker and answers when they are open. What the device
sends goes to its controller alone, so its pads are never recorded as notes nor learned as a knob. A control the surface
has no use for (`forSong` of the profile) goes on as any input does: `.knob(21)` to `.knob(28)`, `.midiin()` and MIDI
learn hear the pots of a Launchkey. `direct` sends
bytes beside the queue, which would take a light for a note to end. A device whose port does not open is tried again
every 5 seconds. The bridge gives every device back (lights off, mode off) before its worker ends. In a remote window the
devices are at another computer, so the setting does nothing there.

Measured on Windows 11 build 26300 with a loopMIDI port, whose driver may differ from that of a device: the worker returned
a message in 9 to 11 ms, a page over WebMIDI in Chrome 159 in 1.4 ms; and two processes held the port at the same time.

**In a browser.** `pnpm surface:page` serves a page on localhost with the same Session grid, the same core and WebMIDI, on
a song without sound; it has a simulated Launchkey and Push too. Chrome asks the user for MIDI and refuses without an
answer. SysEx is part of the same request: a Push needs it for User mode, a Launchkey only for its screen. A webview of
VS Code has no MIDI, so there the extension host is the only way.

**The virtual Push.** The command `strdltn.virtualSurface` opens a tab with a Push drawn on it. The host plugs a `SimulatedPush` in
for as long as the tab is open, with a `Surfaces` of its own, so a real device can be connected beside it. The page knows nothing of
songs: it sends the MIDI bytes that the real button, pad or encoder sends, and gets messages, each only when it changed, looked at every 50 ms:
the skin, the lights (pads and buttons as the device has them) and the screen as a `ScreenView`. `screenImage` (`screen/draw.ts`) draws that view
on a canvas with the code that draws for the USB display, so both show the same picture. `strdltn.virtualSurface.skin` picks the skin:
`push` is an SVG made from the plan in `pushFace.ts` (each button by its CC number, in the units of the front), `plain` is a grid of HTML buttons. A skin is
a function that mounts itself and gives back `lights` and `screen` (`src/surface/skin.ts`). A mouse has one pointer, so a right click keeps a button down
until the next right click: Mute, Shift and Delete need a second hand.

**A Push beside the editor.** `src/web/pushSplit.ts` splits the web page with a class on the body: the Push in one half, the shell of the editor in the other, on a wide page left and right,
on a high one above and below. `Frame.setSplit` makes the shell `small`, so the half is the page of a phone with its bar of views (`phone.ts`, `phone.css`), always in the form of a phone held
upright (`.split`). `contain: layout` on the shell makes what a view puts at the edges of the window stay in its half; the shell starts at the corner of the window either way, so menus placed by the mouse need no change.
The host runs `strdltn.virtualSurface`, and the page puts that view in its half and takes its tab out of the list (`Tabs.putAway`), so a song stays in front. The page tells the host that
the Devices and the Faders are in sight, because the display reads what they show. A key in the code that changes it gives the code the whole page (`push-typing`), and Ctrl+Enter or Eval ends that.
`initView.ts` reads the view the page starts with: `?initView=`, or `push` at an address that starts with `push.`. It starts with a cover then: full screen, sound, MIDI and the wake lock
(`navigator.wakeLock`) each wait for a tap. `Full` closes the tab of the virtual Push, which takes the device out.

**The waves.** One view of that half is drawn by the page of the Push (`src/surface/waves.ts`): the web page lends it the place with the message `waves`, and it tells the host, which sends `parts` and,
with each `scopes` of the engine, about 20 times a second, `peaks`. Only then does the engine meter every part (`metersWanted`). The newest peak is at the right edge. A tap on a row picks the part.

The Sets button (CC 80) opens the menu of songs (`songTree`), Save (CC 82) is `strdltn.surface.save`; both
numbers are those of DrivenByMoss, expected and not seen on the device.

`pnpm surface:probe` tries a device with neither: it lights a test picture and prints each control as the profile reads it.

## Sliders on knobs

`slider(800, 200, 4000).knob(74)`: CC 74 of any MIDI input moves that slider, as a drag
does. The rules are in `src/shared/knob.ts` with tests; the page side is in
`src/webview/main.ts` ("Sliders on knobs").

- The song defines `knob` itself, with a snippet that MIDI learn puts after the header
  the first time: `register('knob', (cc, pat) => pat)`, under a comment that starts `// [str]dltn:` so a reader
  knows where it comes from (a song with the older comment gets the new one at its next knob mapping). It returns the
  pattern as it is,
  so the song is standard Strudel and plays on strudel.cc, where the knob does nothing.
  This is less than the first design (the knob would change the sound on strudel.cc too):
  that needed `midin()`, and upstream's `midin()` without a name takes the first input
  and throws when there is none (read in `@strudel/midi` 1.2.6), while any
  controller should do, and none should be no failure. A knob there would also not know the
  slider's range.
- In [str]dltn the page reads the bindings from the code it evaluated (`findKnobs`), so
  each binding's `from` is the slider's id (`slider_<from>`). It listens to every MIDI
  input (`listenEverywhere`), and a CC goes through `pickup` and then `moveSlider`, the
  same path as a Mixer fader: the sound at once, the widget and the number in the code at
  most every 150 ms.
- Pickup: a knob moves the slider only once it reaches or passes
  the slider's value. The value it compares with is upstream's `sliderValues[id]`, not the
  number in the code: the code follows 150 ms late, so a turning knob would read its own
  move as a drag and let go. A drag, a fader or an edit that sets another value drops the
  knob until it catches up again. A new evaluation starts every knob over.
- MIDI learn is done by the host (`src/extension/knobs.ts`, `KnobLearn.learn`), which owns
  the ports: `MidiBridge.captureCC` opens every input and waits up to 10 s for the next CC.
  Then `knobEdits` writes `.knob(cc)` on the slider call, or changes the number of the one
  there, plus the snippet the first time, as one `WorkspaceEdit`, and the song is evaluated
  again where it plays, so the knob works at once. It works with no song playing and in
  either editor. The places that ask, each giving where the slider's number starts:
  - the knob button left of a line in the Strudel editor: a CodeMirror `gutter()` of ours
    with `Prec.highest`, so it comes before upstream's line numbers (`lineActions` in
    `src/webview/main.ts`). The page sends `knobLearnAt`;
  - a double click on a slider's widget (`knobLearnAt` too);
  - the knob button on every fader of the Mixer, which knows its slider's `from`.
    `readChains` reads `.knob(n)` on a slider as `MixerSlider.knob`, so the button shows
    the CC;
  - in the native editor: an icon in the glyph margin on every line with a slider
    (`gutterIconPath`, filled when mapped), and the line number menu
    (`editor/lineNumber/context`, "Map a MIDI knob to this line's slider");
  - `strdltn.knobLearn` (Ctrl+Alt+K) for the slider under the cursor, in either editor.
- The native editor's icon: VS Code's API gives no click on a gutter icon. A click in the
  glyph margin is expected to select the whole line, as a click on a line number does, and
  `onDidChangeTextEditorSelection` with `kind == Mouse` sees that. `KnobLearn` takes a whole
  line selected by the mouse on a line with a slider as a click on its knob, and logs it.
  Expected, not measured; the catch is that a click on that line's number does the same.
- The Mixer's faders follow live. The Mixer reads the code again only 300 ms after the
  last change, and a turning knob writes every 150 ms, so its fader waited until the knob
  stopped. Now the page passes every `cm-slider` message (a drag, a knob, a fader) to the
  host as `sliderLive` with where the number is now, and the Mixer moves the fader of the
  slider that starts there. Not while one of its own faders is held.
- The knob button's colors: empty and grey with no knob, red and
  blinking while it waits for a CC, green once mapped. `KnobLearn.onLearning` says which
  slider waits; the extension passes it to the pages of the song (`knobLearning`) and the
  Mixer, and the native editor gets a red icon on that line.
- A knob that waits for pickup shows where it is: the page sends `knobGhost` (the knob's
  position in slider units, or undefined once it caught the slider), at most once per
  slider per frame, and the Mixer draws a dim second handle on the fader: a triangle in the
  meter's lane for a gain, a dot on the track for the others. Without it a
  waiting knob looks dead.
- Knobs work before the song was ever played. Until the first
  evaluation no slider has an id or a value, so the page reads the bindings from the code as
  it is (`knobsOfTheCode`, read again when the text changes) and listens to MIDI as soon as
  the code has a `.knob(`. A knob then moves the number in the code (150 ms after it stops)
  and the Mixer's fader; the sound follows once the song plays. In the native editor this
  needs the stage open: without a page, nothing hears MIDI.
- A new evaluation starts every knob's pickup over. The page keeps each CC's last position
  across evaluations (`lastPosition`), so a knob that sits on its slider's value is caught
  on its first move. Without it, mapping a second knob (which evaluates the song) left the
  first one dead: it sat on the value it had written, moved away from it, and never crossed
  it again.
- The Mixer names a slider's other strips under a fader ("shared: oh"; also under a gain
  fader, whose other rows are blank), and dims a slider nothing uses ("not used", from
  `MixerSlider.unused`: no chain, no `setcps()`, no `all(...)` refers to it). "Show MIDI
  Mappings" warns when one CC moves more than one slider. The gain triangle on a chain
  without a gain writes `.gain(KICK)` when an unused constant is named after the chain
  (`KICK`, `KICK_VOL`, `kickGain`; `sameName` in `chains.ts`), not a new slider beside it.
- A click on a filled knob button (in the gutter of either editor or on a fader) takes that
  knob off (`unmapKnobEdit`). Ctrl+Alt+K, a double click on a widget and the line number
  menu always learn.
- While a knob turns, the sound and the handle of the slider's widget in the editor move on
  every message (`moveSlider` sets the widget's range input), and the number in the code is
  written once, 150 ms after the knob stops. Tried and dropped on 2026-11-22: writing the
  code every 15 ms while the knob turns, to make it snappier. Each write is an edit the
  editor parses, the host receives and the Mixer reads again; at about 60 a second the knob
  lagged by seconds. The Mixer gets the live value at most once per
  slider per frame (`sliderLive`).
- Lost and found on 2026-11-22: the page's `cm-slider` listener that tells the Mixer was
  cut out by a later edit of the knob code, so the Mixer stopped following knobs and drags
  without any error. Restored with the per-frame limit.
- The Mixer's actions are in VS Code's title bar of the view (or of its tab when floated), not in a row of the page:
  every view offers its actions in one place, with VS Code's own icons. The page reports
  after each draw which apply (`title` in `src/shared/mixer.ts`); `src/extension/mixerTitle.ts` sets the context keys
  `strdltn.mixer.canFold`, `.allOpen`, `.canSaveColors` and runs the commands. Expand all
  (`$(expand-all)`) unfolds the strips shown (their inner sliders and the Master's global ones) and Collapse all
  (`$(collapse-all)`, shown once the strips shown are open) folds them back to their gain, as the two buttons of a Rack
  act on its cards; a hidden strip keeps its fold (see "Strips that follow the cursor"), the same icons as the song tab's Collapse
  and Expand of parts. The palette writes the missing `// @color` comments. The MIDI mappings are not here but under MAPPINGS in
  Music Controls (one place for each machine setting): "strdltn: MIDI mappings of the song" (`strdltn.mappings.show`)
  opens a popup over the song's Strudel editor, as Live's MIDI Mappings, with per knob its CC, its line and that line's
  code and Remove; a row names its slider by CC and line, found again in the current text (`mappingFrom`,
  `src/shared/mappings.ts`), and the rows are posted again after each edit. Without an open Strudel editor it is a
  quick pick. MAPPINGS' right-click runs "strdltn: Remove every MIDI knob mapping from the song"
  (`strdltn.mappings.clear`): `removeKnobEdits` takes out every `.knob(cc)` and the snippet in one `WorkspaceEdit`.
  Both act on the song Music Controls names. Removing the last knob one by one also takes the snippet out.
- A knob already in the code should work on the stage too, as the fader does: expected,
  not tested.

## Native binaries

The `.vsix` ships two native binaries, built by GitHub Actions in our forks with no change to the
libraries' source, and loads the one for its OS and CPU. Nothing native is downloaded for them and nothing asks.

| Binary | Fork, tag | Platforms | Under `dist/native/` | Used by |
|---|---|---|---|---|
| node-midi 3.9.0 with RtMidi 6.1.0 (MIT; RtMidi's license is MIT with a non-binding request to send changes upstream) | `alienmind/strdltn-node-midi` `strdltn-v3.9.0-1`, whose submodule is `alienmind/strdltn-rtmidi` `strdltn-6.1.0-7e31b5b` (upstream's 6.1.0) | win32, darwin, linux; x64 and arm64 | `midi-<platform>-<arch>.node` | The MIDI worker and the FM-1 flasher (`src/desktop/midiLoader.ts`) |
| strdltn-priority-helper 1.0.0 (MIT, ours) | `alienmind/strdltn-priority-helper` `v1.0.0` | win32 x64 and arm64 | `priority-helper-win32-<arch>.node` | `WindowsThreads` ("Audio thread of the engine") |

- `native.json` at the root is the one place that names them: per binary the fork, the tag, the workflow that signs
  the release, the headings of `THIRD-PARTY-NOTICES.txt` that cover it, and per platform the sha256 of the release
  archive and of the `.node` inside it. `parseNativeManifest` (`src/shared/nativeBinaries.ts`, tested) refuses a
  sum that is not 64 lower-case hex digits, a platform outside win32/darwin/linux x64/arm64, or a binary without
  notices.
- `scripts/native.mjs` runs in every `pnpm build` (so `pnpm package` and the integration test too). Per platform
  it takes the archive `<name>-<platform>-<arch>.tar.gz` from `.strdltn/tmp/native/<owner>-<repo>/<tag>/` when its
  sum matches, else downloads it from `https://github.com/<repo>/releases/download/<tag>/<asset>`, checks the
  archive's sha256, reads `prebuilds/<name>-<platform>-<arch>/node-napi-v7.node` from it with `readTar`, checks that
  file's sha256 and writes it to `dist/native/`. A sum that does not match, or a notice heading missing from
  `THIRD-PARTY-NOTICES.txt`, fails the build. With a filled cache it builds offline. `--attest` (the
  `package-universal` job of `ci.yml`, with `GH_TOKEN`) also runs `gh attestation verify <archive> --repo <repo>
  --signer-workflow <repo>/<signer>` on each archive.
- At run time `bundledBinary` (`src/desktop/nativeBinaries.ts`) returns `dist/native/<name>-<key>.node` when it
  exists, where the key is `process.platform`-`process.arch`, and `-musl` on Linux without
  `glibcVersionRuntime` in `process.report` (no binary has that key: the builds need glibc 2.14 on x64, 2.17 on
  arm64, `GLIBCXX_3.4.21` and `libasound.so.2`). Else it logs one line, `[native] this build has no <name> binary
  for <key>: it stays off`, and MIDI or the raise of the threads stays off. In a remote window it returns nothing:
  the devices and the renderers are on the user's machine, not the remote host's.
- On the first start of a version without the downloads, the folder `native/` of global storage (MIDI support and
  Koffi as the downloads kept them) is removed, with a line in Output > strdltn. Nothing else lives there; fm1-live
  is under `firmware/native/`.
- `.vscodeignore` leaves out every `.node` but `dist/native/*.node`, and adds `THIRD-PARTY-NOTICES.txt` (the
  licenses of node-midi, RtMidi, node-addon-api and the helper).
- Measured on 2026-12-04 on Windows x64 (Node 24.10): the eight archives matched their sums and their attestations;
  from `dist/native/` the MIDI binary listed loopMIDI Port, Vienna Instruments MIDI and UMC404HD 192k MIDI In, and
  Microsoft GS Wavetable Synth, loopMIDI Port and UMC404HD 192k MIDI Out; the helper listed 12 named threads of a
  Node process and set a priority. The `.vsix` grew from 2,459,121 bytes (63 files, 6.9 MB unpacked) to 3,174,157 bytes
  (72 files, 8.7 MB unpacked): the eight binaries (1.8 MB unpacked) and `THIRD-PARTY-NOTICES.txt`. Not tried:
  win32-arm64, macOS (the binaries carry only the linker's ad-hoc signature and are not notarized, as upstream's npm
  prebuilds), Linux with a real ALSA sequencer.
- Updating a fork's release: build the new release in the fork (node-midi: `STRDLTN.md` in the fork; the helper: a
  new tag `v<next>` on `main`), then change its `tag` and the sums in `native.json`, from the release's
  `SHA256SUMS` and the `.node` inside each archive. If the source moved to a new upstream version, update the
  version named in `THIRD-PARTY-NOTICES.txt` and, for node-midi, the npm `@julusian/midi` whose JavaScript the
  workers bundle.

### fm1-live

`fm1-live` (Joakim Eriksson's fm1-emu, MIT) is somebody else's release, so it stays a download on request, after a
modal warning (`askAndDownload` in `src/desktop/download.ts`). The warning names what it is, its author and
license, the exact URL and the folder it goes to, and says to accept only if you trust that URL. Its buttons are
Download and Cancel; nothing is fetched before the click, and the choice is logged to Output > strdltn
(`[download] ...`).

- From: the fm1-emu GitHub release `v0.5.1` asset for the platform (`FM1_NATIVE_TARGETS` in
  `src/shared/nativeFm1.ts`). Checked: not empty, and the archive holds the binary. Kept in
  `firmware/native/v0.5.1/<platform>-<arch>/` of global storage. Asked for by Run Native.
- The archives are read in the extension (fflate's `unzipSync`, or `gunzipSync` and `readTar`), not with the
  system's `tar`. The setting `strdltn.fm1.nativeBinary` points at a binary of your own and skips the download.
- Measured on 2026-11-30 on Windows x64: the three fm1-live 0.5.1 archives (zip, and two tar.gz) gave their binary
  through that code.

## The web editor

The whole tool as a page in a browser, with nothing to install: `pnpm build:web` writes it to `dist-web/`, a folder of
static files for any web server, and a second, small page that only plays a song to `dist-play/`. `pnpm web` builds and serves
it on http://localhost:4190. `pnpm test:web` drives both
in a headless Chrome (`pnpm test:web tool`, `phone`, `app` or `play` for one). Neither is part of the `.vsix`.

A visit is counted on our own two addresses only (`src/shared/visitCount.ts`, `src/web/countVisit.ts`): a picture of one pixel asked of
GoatCounter, with no script of theirs in the page. Its path is `/livecode` or `/play`, and `/play/song/<code>` for a song from a link. The code
is the first 10 hex characters of the SHA-256 of the song, so the same song has the same code and the text is not sent.

It is a top-level page, so Chromium gives its audio thread real-time priority. There are no frames in it: the views are
elements of the one page, and a song that plays costs one audio context and one set of globals.

| Part | Where | What it does |
|---|---|---|
| The shell | `src/web/` | The Browser and the Files at the left, the song tabs with their title buttons, the panel with Devices, Faders, Visuals and the Output, dialogs, keys, the status line. It draws and sends what the hand does |
| The views | `src/webview/`, `src/browser/`, `src/mixer/`, `src/devices/`, `src/gallery/`... | The pages of the extension, unchanged, each mounted in an element |
| The host | `src/extension/`, in one Web Worker (`src/host/web/worker.ts`) | The host classes of the extension, unchanged, over the web side of [the host model](#the-host-model) |
| The app | `src/web/app/` | What makes the page installable and lets it start without a network |

**The worker.** `scripts/build-web.mjs` bundles `src/host/web/worker.ts`, which starts the same `activate()` as the extension,
with `#host` at the web side of the model and nothing behind `#desktop`. So a feature is written once. The
messages between the worker and the page are in `src/host/web/protocol.ts`. What a browser cannot do (the native FM-1, the
flasher, the priority helper, the cache of remote packs, a text editor beside ours) is not in the bundle, and its
commands and settings are hidden (`DESKTOP_ONLY` in `src/web/actions.ts`).

**The views in one page.** A view's bundle is written for a page of its own: it asks `document` for its elements and listens on
`window`. `scripts/web/scope.mjs` wraps each bundle in a function that gets these names as arguments, and puts its CSS under
`.view-<name>`. `src/web/scope.ts` gives every view a `document` and a `window` that see only its element, with its own
messages, keys, timers and frames. A hidden view draws nothing; the song's goes on, since it plays. The size of the window
becomes the size of the element: the two media queries the views use (`max-width: 420px`, `max-height: 320px`) are
attributes set by a `ResizeObserver`, and the build stops at a media query on the window's size that it does not know. The page's own CSS ends at a view
(`@scope` in `src/web/page.css`), since both use names such as `.status`.

**The songs.** Strudel writes its scope into the page's globals and has one audio context, so there is one page of the
song for all song tabs (`SongPage` in `src/host/web/pages.ts`). The tab in front owns it. Another song gets a second
`init`, which `openAnother` in `src/webview/main.ts` handles: it stops the song, takes the new text with a new undo history,
and clears what belonged to the song before. Messages the page had sent for the song before are dropped until it answers a
question that was asked after that `init`: a late push would be written into the wrong file. So one song is live at a
time. A Markdown file in front leaves the song playing.

**The files.** Files shows what the user made and nothing else: the demos, examples and snippets are rows of the Browser
([The songs that come with it](#the-songs-that-come-with-it)). They are kept in IndexedDB (`src/host/web/store.ts`,
`fileTree.ts`) and can be dropped in and taken out, one by one or as one `.zip`. The page asks the browser not to throw the
storage away when it is installed (`navigator.storage.persist`). An unsaved song is kept too, under `/drafts`, with its first text
under `/first`, so a reload loses nothing and closing a tab asks only when something was changed. The manual is in the
page (`scripts/web/project.mjs`). Two tabs of the page would overwrite each other's files, so the second one says that the
first is open (a Web Lock).

**The layout** is a tree of rows and columns with groups of tabs at its ends (`src/web/dock.ts`, pure, tests in `dock.test.ts`):
`place` gives each visible group a box, `moveView`, `moveLine`, `showView` and `hideView` change it, `LAYOUTS` are the ready ones and
`readDock` checks one that was kept. `Frame` (`src/web/frame.ts`) draws it. A view's element is made once and only its position
changes: an element that moves in the document loses its scroll position and its focus. A hidden view keeps its place in the tree.
When the names in a panel's head do not fit beside its buttons, the buttons fold into one menu (`src/web/headFold.ts`). The
Arrangement and the Session can have places of their own beside the code: the page hands their elements to the song's page
(`places {panes}`), which draws one more `ArrangementPanel` in each (`src/webview/songPanes.ts`), and that page tells the host, so the song's
parts are sent also while the viewport shows the code. In VS Code nobody sends `places`. `src/web/layouts.ts` keeps the layout in
`localStorage` (`strdltn.dock`).

**The bars and the scroll bars.** The rail at the left and the phone's bar share their keys (`neonKey.css`, `neonIcons.ts`): a color
per key, lit while what it opens is in sight. The rail comes when the mouse is within 4 pixels of the left edge, or by its key at the top left (`rail.ts`). A scroll
bar keeps its room and shows only while the pointer is within 26 pixels of its edge (`scrollBars.ts`, the end of `theme.css`).
A view that sets `scrollbar-width` itself takes `--scroll-bar`, else those rules do not reach it. VS Code draws its own.

**On a phone** (`src/web/frame.ts` says when, `phone.ts` and `phone.css` draw it) one thing fills the page: the clips, the
timeline, the code, the Devices, the Faders or the Browser, one tap each in the bar at the bottom. The strip is always in sight at
the top, under the place line, and the rest (files, Share, Settings, MIDI, Visuals, the commands of the view) is a list behind the dots. Held
sideways both bars are one column at the left, with Play, Stop and the strip's menu at its top. The parts stay mounted, so a song plays on behind the Browser. A song with
sections opens in the Session (`strdltn.view.opensIn`), one without as code. The first visit gets a new track, shown as clips on a phone (`fresh` in the worker's `ready`). Upright, a picture of a turning phone comes once (`rotateHint.ts`) until the phone was turned once.

What a finger does, in the views themselves, so a touch screen in VS Code has it too. The pointer's type decides per
gesture and `(pointer: coarse)` the sizes, so nothing changes for a mouse:

| Where | Finger |
|---|---|
| Session | A tap launches a clip, also in a stopped song, which starts after 300 ms (`DOUBLE_MS`): two taps open the clip and must not start it. A long press is the right click: edit, rename, a new clip, the part's devices. A tap on a part's title shows its devices |
| Timeline (`src/arrangement/touchPan.ts`) | One finger scrolls, two zoom, a tap is a click. Only the clip that is picked, or the lane of the point that is picked, moves with a finger |
| Knob (`src/ui/knob.ts`) | Up and down anywhere on its cell, with the value above the finger (`knobBubble.ts`). Sideways scrolls the view, two taps give the default, and a finger more than 70 px to the side turns finely |
| Filter curve, envelope, bars, sample handles | A touch on a handle holds it (`holdTouch`), one beside it scrolls. The handles reach twice as far |

**Two taps.** A browser sends `dblclick` for a finger only sometimes, so `src/web/doubleTap.ts` counts the taps of the page itself and sends
one. Every view that knows a double click then knows a double tap.

**Where the user is.** The web page has one place line (`src/web/placeBar.ts`), the first line of a phone and the one under the tabs of a large page: the file,
the view, and what is open over that view (`Clips > kick / Four`, `Arrange > More > Settings`). A step is a button that goes back to it, and the arrow before them is
one step back. The file in front (`.place-file`) opens the list of the open ones instead; on a phone it stands before the steps that scroll, so it is always in sight. In VS Code, whose breadcrumbs take nothing of ours, the head of the clip window has the line (`src/ui/placeLine.ts`); so has a phone held
sideways, where a line of its own costs too much height.

**Pages in place of dialogs** (`src/web/dialog.ts`). On a phone everything the page asks or lists takes the place of the views, not modal, so Play and the bar of
views work on; a key of the bar closes it (`closePages`). The views below are `inert` meanwhile. The menu of the strip is a page there too (`--page-top` and the others in `phone.css` say where).
On a large page that holds for Settings, Share and a clip; a question, a name and the list of commands stay small boxes, because one field in a window of 1400
pixels is harder to find than a box. A menu and a popover stay beside what they belong to everywhere, and have no step in the line.

**Back.** Back of the browser or the phone, the arrow, or a swipe from the edge closes what is on top, then goes to the view before, then leaves the page.
`BackStack` (`src/shared/backStack.ts`) keeps the steps and an entry of the browser's history for each; `Back` (`src/web/back.ts`)
joins it to `popstate`. There are two kinds of steps:

- A layer: a dialog, a menu, the clip window, a place of the Browser (`src/browser/wayBack.ts`). With a `title` it is in the place line, over the part `over`. On a large page only those count: a
  menu there has Escape. It calls `layerOpened(close, { title, over })` (`src/ui/layer.ts`) when it opens and the function that
  gives back when it goes. It sends a DOM event, so a view needs to know nothing of the page, and in VS Code nobody listens.
- A view: `ViewHistory` (`src/web/viewHistory.ts`) adds one when the page stands at another place for 150 ms, 12 at most.

A layer closed by its own button leaves an entry too many. `BackStack` takes it out 800 ms later, when no finger is down: the touch that
starts a swipe may close a menu, and going back before the swipe ends would go back twice. The arrow does not wait for the browser: `undo` takes the step and its entry goes later. An entry that is no step (an address
with a song) is one too many as well (`stray`); read as Back it undid every step.

**A track without a keyboard.** On a coarse pointer the gestures that need a key or a right click have buttons too:

| Where | What |
|---|---|
| Clips view (`src/arrangement/handBar.ts`, `handButtons` in `gridEdit.ts`) | A tapped clip, empty cell or scene stays picked and gets a row of buttons: Edit, its bars, Copy, Delete; New clip, Paste; Name, bars, Duplicate. After Copy each tapped cell takes a copy until Done |
| Dragging a clip (`src/ui/placeDrag.ts`, which also drags titles, strips and devices; `lift` in `touchPan.ts`) | A finger that rests 280 ms (`LIFT_MS` in `src/ui/touch.ts`) lifts the clip; the drop asks Move here or Copy here. Before that the finger scrolls |
| Tempo and bars (`src/ui/nudge.ts`) | - and + around the number. The value is sent 350 ms after the last tap: the answer of the host came between two taps and lost some |
| Piano roll (`src/clip/rollHand.ts`) | Delete, Duplicate, Lower, Higher; a drag on the keys scrolls. The rows are a fixed range, so they do not move after an edit |
| Step editor (`clip.css`, `stepDrag.ts`) | Eight steps to a line in a narrow window. A mouse keeps one line and scrolls it |

`src/web/longPress.ts` makes the long press a `contextmenu` event, since an iPhone sends none. On a finger's screen the M, S and clip buttons of a part
lie over its line number (`src/webview/page.css`), so they take no width. The line numbers scroll away
with the code there: the gutters are clear for the visuals behind them, and the code ran through the numbers.

**Which parts the Devices and the Faders show** (`src/extension/partChoice.ts`, `src/shared/partChoice.ts`): the chosen part
(at the cursor, or picked by its name), the parts that play now, or all, for each view on its own. One list has them all (`pickParts`), and
what is shown is said beside the name of the view (`views.describe`): in VS Code as the description in its title, where a button opens the list; on a large page as
that button; on a phone as the last step of the place line (`Devices > kick`), also held sideways, where only these two views have the line. Playing now means the section where the song is, from the lanes
the engine samples, with the clips launched and stopped by hand; the view changes only when that set changes.

**As an app.** `scripts/web/app.mjs` writes the manifest, the icons and `service-worker.js`, which has the list of all files of
the build and a version made of their content. The service worker keeps them in one cache per version, so the page
starts without a network. A new build is fetched beside the running one. A page that was only opened, or that is in the
background with no sound, saves the songs and restarts with it by itself; one in use says "New version" in the status line, and a
click does the same. The change does not wait for the browser: Chrome keeps the old service worker as long as one of its
requests has no answer, so one sound from a slow server was enough to hold the old version (measured in Chrome 159: 1.7 s
without such a request, not within 45 s with one). `src/shared/appVersion.ts` therefore keeps the name of the taken version in a cache of its own,
`strdltn-taken`. The new worker writes its name there when the page asks (`take`), the page loads again, and the old worker answers
from the cache with that name until the browser lets it go; `leave` tells it to drop what the page still loads. With the hanging
request the change now takes under a second. The page knows its own version from a `<meta>` that `app.mjs` writes, so it does not take
a waiting worker of the same version for a new one. The version in the status line (`versionLabel`: the number, and the commit
between two releases) looks for a new one on a click and restarts with it, except while a song plays: then it shows "New version". A page behind a sign-in must still get to that sign-in, so the first
request of a visit asks the server and goes by its answer only when that is a redirect or a refusal; else the kept page
opens. 

**Sounds without a network.** The service worker (`src/web/app/worker.ts`) keeps every sound file the page fetches from another address in one
cache, `strdltn-sounds`, which outlives the versions of the editor. `keptAs` in `src/shared/offlineSounds.ts` says what an address is: a sound file hardly
ever changes, so the kept copy answers first, and one older than a day is fetched again behind it for the next time; the `.json` list of a pack is asked from the network first and the kept one answers without it. "Keep the
sounds of the song offline" and "Keep these N sounds offline" in the Browser's `...` menu fetch into the same cache (`src/host/web/offline.ts`, six
at a time, can be stopped). For a song that is every variation of every sound its strings name (`songSoundUrls`), since `n` may pick any. Soundfonts load from a
script per instrument that no list names, so they are kept only once heard. Measured in a headless Chrome: the kept copy is
what `fetch` returns; 43 files of a song with a TR-909 hat and a break were 3.6 MB.

**Will the browser keep it.** A page's storage may be cleared when the disk is full unless the browser granted `persist()`. The page asks once there is
a file or an unsaved song, and the note under Files says what it got (`navigator.storage.persisted`) and how much is used (`filesView.ts`).

**Buttons that are drawn again.** The host repeats the lists of files, tabs and buttons whenever something changes. A button
that is replaced between the press and the release loses the click, so `src/web/redraw.ts` leaves the ones that look the same.

**MIDI** goes through Web MIDI (`src/web/midi.ts`) and is asked for only on a click on "MIDI" in the status line, or when the
browser has allowed it before. A view cannot ask by itself. The control surfaces work over it too: with
`strdltn.experimental.controlSurfaces` on, the page also asks for system messages, which a Push's screen needs. Tried with a
simulated Launchkey, not with a device. Master plugins (WebCLAP) are not on the page yet: their windows need a frame and a
server of their own, so their commands are hidden.

**Links.** A link holds the whole song behind its `#` (`src/shared/shareLink.ts`), in the two forms of strudel.cc: `#~` with
base64url of the zlib-compressed text, which we write, and the older URL-encoded base64, which we read too. What a link
unpacks to is limited to 2 MB. A song is a program and a link comes from anybody, so a song from a link never plays by
itself. The editor writes it as a file of its own under `shared/` and makes its address short again. The files are of the same
origin, so a linked song that is played can read them: a notice says so, and Share on `livecode.strdltn.com` makes links to
`play.strdltn.com`, another origin that keeps nothing.

**What a link leaves out.** `shareCheck` (`src/shared/shareCheck.ts`) lists the user's samples, firmwares and MIDI parts of a song, each with
its parts and lines, and what to start with: a synth for notes, the same hit of a TR-909 for a drum, else silence. `withInstead` writes the
choices into the copy in the link, with a comment for each on top. The song is not changed. A name the song computes can only be muted or kept.

### Git on the page

The Files view can clone a repository of GitHub, commit to it and push. It is there only when the build names a relay
(`STRDLTN_GIT_RELAY=https://git.example.com pnpm build:web`, a `<meta name="git-relay">` in the page) and that relay answers that it has its
settings. Else nothing of it is shown, and no database is made for it. VS Code has git of its own.

There is no git in the page. `src/shared/git/` speaks GitHub's REST API for git data (branches, commits, lists of files, files) and keeps
what git would keep in `.git` in an IndexedDB of its own, `strdltn-git`. The files of a clone are a folder among the user's files.

| Part | Where | What it does |
|---|---|---|
| The core | `src/shared/git/` | `repo.ts`: clone, changes, diff, commit, history, branches, going back. `send.ts`: pull and push. `checkout.ts`: brings the files from one commit to another. `github.ts`: the requests, through a `Line`. It knows no page and no browser storage |
| The worker's side | `src/host/web/git/` | `clones.ts` answers the page (`GitRequest` in `protocol.ts`) and sends the outbox, `store.ts` is the database |
| The pages | `src/web/git/` | The button and the signs in Files, "N not pushed" in the place line, and the pages for a clone |
| The relay | `src/gitRelay/` | The server between the page and GitHub, one file for a Cloudflare Worker: `dist-relay/git-relay.js` |

**Commits and the outbox.** A commit is written to the browser at once, with its files, and needs no network (`LocalCommit` in `state.ts`). The outbox goes out
after a commit, on the browser's `online` event, when the page opens or comes to the front, a minute after a try that failed, and on Push. Each commit keeps the
hash GitHub gave it as soon as it is made there, and the branch is moved last, so a push that was cut off at any request goes on and makes
nothing twice (`repo.test.ts` cuts it at each one). A branch is never moved with force.

**Both sides changed.** Files changed on one side only are put together in a commit with two parents. When the same file changed on both, or the history at GitHub was
written again, our commits go to a branch `strdltn/web-<date>-<time>` and the branch they were on becomes what it is at GitHub. Nothing is joined line by line.

**Files of the user.** A pull, another branch and going back write files only where they are as the commit before had them. One file in the way, also an ignored one,
stops it before the first is written, and all files are fetched before that. Songs are saved first, and an open song follows.

**What stays out of the browser**, and stays in the repository as it is: links, submodules, files of Git LFS, files over 70 MB, and paths that leave their folder. A
repository has up to 5000 files. Texts up to 100 KB go to GitHub inside the list of files, since GitHub allows about 80 new things a minute and a file of its own is one.

**The relay.** A song is JavaScript in the page, so it can read what the page can read and ask what the page can ask. So the page never has the
key, and what it can ask for is small:

- The tokens of GitHub are in a cookie, sealed with AES-GCM, `HttpOnly`, of the relay's own address. The server stores nothing and logs nothing.
- The user says on a page of the relay which repositories the editor may use. It holds for 12 hours. A song can open that page, but it is of another origin, cannot be framed, and its form
  is checked by origin and by a sealed value made for that session. The button takes no click for the first 1.2 seconds.
- Only the requests in `rules.ts` go through. Each body is written again from the fields that are known: a branch moves without force, nothing is deleted, the author is who signed in, and nothing is
  written under `.github/workflows`.
- Only pages of the addresses in `EDITORS` are answered, with a header that another page cannot send.

What is left: while a repository is open for the editor, a song that plays can read it and add commits and branches to it. History stays, so that can be undone. The page to choose says so.

| Setting of the relay | What |
|---|---|
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Of a GitHub App with expiring user tokens, `Contents: read and write`, and the callback address `<relay>/callback` |
| `GITHUB_APP` | The app's name in its address, for the link that adds repositories |
| `SESSION_KEY` | 32 random bytes as base64. A new one signs everybody out |
| `EDITORS` | The addresses of the web editors, with commas |
| `USERS` | Who may sign in, by name at GitHub, with commas, or `*` |

The relay has to be on the same site as the editor (two names of one domain): a browser may keep the cookies of another site from it. `pnpm test:web git` runs the page, the real relay and a GitHub in
memory (`fakeGitHub.ts`).

### The page that only plays

It (`src/web/play/`) has a song, Play, Stop, Share and a way to open a link. Its editor is
upstream's `StrudelMirror`, read-only, with the scope and the sounds of our other pages (`src/webview/engineScope.ts`,
`songSounds.ts`). It keeps nothing: the song stays in the address, "Source" leads to the commit of the build, and `firmware()` only says that its part is silent.

## Release

Work between releases is committed without changing the version and without a tag.

1. Set the new version in `package.json`. Update `doc/ABOUT.md` and `README.md` when a
   user can do something new.
2. `pnpm typecheck` and `pnpm test:unit` pass here, and the workflows `ci` and `e2e` on GitHub.
3. Commit and push the feature branch, and open a pull request. Once it is merged, tag `v<version>` on `main` and push the tag. The pipeline builds the GitHub
   release.
4. `pnpm promote`, to get the same build into your own VS Code. It warns when
   the checkout is not exactly the tag. Then run "Developer: Reload Window".

The `.vsix` carries the eight binaries of `native.json` under `dist/native/` and `THIRD-PARTY-NOTICES.txt`; `vsce ls
--no-dependencies` lists them, and no other `.node` ("Native binaries"). A new release of a fork needs only its tag
and sums changed in `native.json`.

The release also carries `scripts/macos-raise.sh`, the macOS priority script, as an
asset beside the `.vsix`, not inside it. And the user manual as a PDF, `strdltn-manual.pdf`: `ci.yml` runs
`pnpm manual` (`scripts/manual-pdf.mjs`), which turns `doc/USERMANUAL.md` into one HTML
page with its images inlined (`marked`) and prints it with the runner's Chrome. No pandoc
and no LaTeX. The Library links to `releases/latest/download/strdltn-manual.pdf`. Measured
locally on 2026-11-22 with Chrome on Windows: 19 pages, 680 KB.

