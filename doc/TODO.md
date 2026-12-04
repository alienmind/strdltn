# TODO

What goes in each release, what waits for the maintainer, and what we do not know yet. Finished work is deleted from
here: git history and `doc/ARCHITECTURE.md` hold it. Detailed designs of unbuilt features are in
`doc/NEW_FEATURES.md`; the manual test list is `doc/PENDING-TESTING.md`.

## Now

- **Released:** 0.6.1 (tag `v0.6.1`). `main` has everything up to it.
- **In work:** 0.7.0 on the branch `feature/arrangement`, pull request #18. Decided by the maintainer on 2026-12-01:
  everything planned for 0.7.1 goes into 0.7.0 too, so the parts redone by it are tested once. 0.7.0 is no longer
  frozen; it closes when the list below is built and the maintainer's test pass is done.
- **In work, performance:** every change of `doc/PERFORMANCE.md` planned for 0.7.0, built in waves on this branch and
  measured after each (decided by the maintainer on 2026-12-02). Built and measured: waves 0-5 (the stutter probe; C1, C2,
  C3, C10; S1 priority, S3 tick; C6 Rack, C7 Faders; C4 frame rate, C5 query ahead, C8 canvas; C9 host parse). The
  maintainer stopped the round there on 2026-12-03: wave 6 ("Show" buttons per view, a cap on open Racks) is not
  built, and the shared engine left the round (now in 0.9.0). Results in `doc/PERFORMANCE.md`.
- **Experiment, engine page:** the branch `feature/engine-page` (stages 1 and 2 of `doc/NEW_FEATURES.md` section 11)
  goes into 0.7.0 as an experiment, behind `strdltn.experimental.engineHost` (default `webview`): experimental in
  0.7.0, default in 0.8.0 once the 2-core problem is fixed. The default product stays the webview with the audio helper
  (`strdltn.engine.highPriority`). The native binaries in the vsix (section 20, under 0.7.0 below) go into 0.7.0 too,
  built by another agent after stage 2.
- **Experiment, shared engine:** the branch `exp/shared-engine` (`c3cb44f`, not merged) holds the spikes of the shared
  engine (answers in `doc/ARCHITECTURE.md` "Engine") and a prototype behind `strdltn.experimental.sharedEngine`. Its
  behavior-neutral refactor (`2e4b289`) is already on this branch.
- **After that:** 0.7.1 on a new branch: bug fixing, then the features moved into it on 2026-12-03. Then 0.7.5, the
  clip and Arrangement model the corpus calls for.
- **For the maintainer to do:** add the trusted publishing policy on the Marketplace publisher page (owner
  `alienmind`, repository `strdltn`, workflow `ci.yml`, no environment). `ci.yml` already publishes with
  `vsce publish --oidc`; until the policy exists, a release does not publish by itself. Agreed on 2026-11-30.
- **For the maintainer to do, Open VSX:** make the namespace `alienmind` on open-vsx.org (sign in with GitHub, sign
  the publisher agreement, `npx ovsx create-namespace alienmind -p <token>`) and store the token as the repository
  secret `OVSX_PAT`. `ci.yml` then publishes each tagged release there too; until then that step is skipped.

## 0.7.0 - in work

Still to build in 0.7.0: **native binaries in the vsix, from our forks** (decided on 2026-12-04; design in
`doc/NEW_FEATURES.md` section 20). One vsix with native MIDI and the audio helper for every platform, no download. First
with upstream's binaries, right after stage 2 of the engine page; then built by the pipeline of our forks
`alienmind/node-midi` and `alienmind/koffi`.

From editor to DAW. Built, waiting for the manual test pass:

- The song tab's four modes (Strudel, Text, Arrangement, Session) with Back and Forward and Live's keys; a clip's code
  in a popup.
- Clips per part (`"<A@4 B@8>".pickRestart(X)`), edited in the Arrangement as in Live; Session rows are scenes.
- The Rack: generic cards from upstream's reference, specialized components, drum parts as Drum Rack (a pad per sound
  of the machine, a click adds or removes its row, listed in `// @drums`) and Sequence, MIDI out and in, firmware
  panels, folding to a slice. LIM sits on the Master strip.
- One control per setting of the machine, in Music Controls: MAP (every Rack knob and fader, with the mappings on its
  right-click), REC IN and OVR for every clip recording with the armed clip shown, Render .mid beside Render; Stop also
  ends a take and the previews. The macro bar's mode is Assign.
- Clip editors in a popup over the song tab: piano roll with scale lock and the song scale, step sequencer of all drum
  parts.
- Song data in the song: automation as `arrange()` curves, macros, snapshots. No side files.
- Parts fold and are tinted in their color in both editors.
- Hover help and signature help while typing.
- Render to `.mid`, MIDI recording into clips, the LFO drawer, the sound hot-swap, songs as files, the firmware runtime,
  the tutorial game (20 code-only stages).
- MIDI support and fm1-live downloaded only after a consent dialog; one universal `.vsix`.
- The audio helper (Windows): a playing song's audio thread and scheduler get the priority a browser tab has, the
  cause of the stutter found on 2026-12-03 (`doc/PERFORMANCE.md` "Audio thread in a webview"). Downloaded after the
  same consent dialog, offered with MIDI support on the Welcome tab, which now opens on every start until dismissed.
  Waits for the slower PC (`doc/PENDING-TESTING.md` AT1-AT4).
- "strdltn: Diagnostics" for bug reports.
- The music template in its own repository, `alienmind/strdltn-template`, held here as the submodule
  `strdltn-template/`; the tests play their own copy in `src/test/workspace/` ("The music template" in
  `doc/ARCHITECTURE.md`).

Built on 2026-12-01, waiting for the manual test pass with the rest: the guided tour (7 sections, 23 steps, unlocking
the game's chapters); the Rack's pictures (envelope, signal knobs, compressor, duck, shape, crush, distort, chord,
scale, chance, conditions, Sampler waveform, arp, off, swing, fast, struct, delay, reverb); step sequencer rows with
their own length, rate, direction and swing; Expand all and Collapse all per Rack; the box of a firmware part that is
not running; L (Live) and A (Arm) per part, drum pads mapped by MIDI note in `// @pads`; CC badges in map mode; the
MIDI in latency in Diagnostics; publishing on Open VSX (waits for the token, "Now").

Still to build for 0.7.0 (the rest moved to 0.7.1 by the maintainer on 2026-12-03):

1. **The Faders page reports 11 strips of `demo.strudel` where the host expects 12** (found by the test speed-up of
   2026-12-01: each `mixerShow` of the integration test waits its full 6 s). Either a strip is missing on the page or
   the host counts one too many; not looked at yet. A1 (12-video sampled with clips) also failed once in three runs.
2. **The 0.7 video, from editor to DAW** (asked on 2026-12-02): draft 1 of the script is `video/daw.json` (13 scenes on
   `examples/12-video.strudel`, plan in `doc/VIDEO.md`). To do, in order: refine the script with the maintainer;
   write the capture steps in `video/scripts/scenes-daw.cjs` (a placeholder now); `pnpm --dir video run voice:daw`
   (ElevenLabs credits); `pnpm --dir video run capture:daw` and `render:daw-draft` for a look; `render:daw` (or
   `pnpm daw`) for the final. Nothing is voiced or rendered until the script is final.
3. **Refresh `doc/USERMANUAL.md`** (asked on 2026-12-02): it lags behind what 0.7.0 does. Walk it against the
   features of 0.7.0 (the four views, clips, the Rack, the clip editors, automation, the guided tour, the settings
   added by the performance waves) and fix or add what changed; its screenshots come from the integration test's
   `docShots` step.
4. **Rewrite `doc/ARCHITECTURE.md` from scratch, much shorter** (asked on 2026-12-02): about 4000 lines, partly out of
   date, and hard for a person to read. Keep how each shipped part works and the measured platform facts; move
   history and the long measurement logs out (git, `doc/PERFORMANCE.md`); one short section per part, a map of the
   parts first. The house rules for writing apply. Do it after the performance waves, so the new parts go in once.

## 0.7.1 - planned

Bug fixing first: what the maintainer's test of 0.7.0 finds, and the bugs of the review of
2026-12-01 that were not fixed in 0.7.0 (the report "strdltn 0.7.0 - review of feature/arrangement"): the checks of
page messages (V1 to V10), M1, M2, M3, M9, M19 to M21, M23, M24, the duplicates D2 to D9 and the size warnings.
For M20 and M21 (converting a plain part to clips, and a gesture on a selector shorter than the song, can change
what plays) the maintainer decided on 2026-12-03: repeat the runs to the song's length, so the sound stays the
same, then edit.

- **Bug: the template's sample pack does not load in upstream Strudel.**
  `samples('github:alienmind/strdltn-template/<sha>/samples')` plays in strdltn but 404s in upstream Strudel 1.3.0:
  upstream takes the base from the URL without its last slash (`new URL('.', url).href.replace(/\/$/, '')` in
  superdough) and asks for `.../samplessos-vocals/00-silence.mp3`. `samples/strudel.json` has no `_base`. Fix in
  the template (a `_base`, or paths that start with `/`) and make our pack loader resolve exactly as upstream does,
  so a song that plays here plays on strudel.cc (golden rule).

Found by the maintainer on 2026-12-03 in the tour and the tutorial:

- **Tour: "click here to enable sound" while it plays.** The first time `tour.strudel` opens, Ctrl+Enter plays at
  once and the unlock button still shows. Check whether the tour page has two `AudioContext`s, or the button is
  only not hidden after the resume.
- **Tutorial: a Solution button on each callout** that writes the whole expected line, for a learner who changed
  more than the exercise asked.
- **Tutorial 7/23, `rim()`:** written after the mini-notation string and before the sound closes, it is not
  understood. Check the expected answer and what the stage teaches.
- **Tutorial: the callout covers the code.** It must never overlap the lines; place it beside them, or over the
  strdltn Browser if there is no room.
- **Tutorial: Play and Stop on the callout**, to try the code quickly.
- **Tutorial: Check runs the code.** Check evaluates as Ctrl+Enter does, and passes only when the code parses and
  sounds. Today the comparison passes when the expected text is found anywhere in the line, also in a wrong line.

Moved from 0.7.0 by the maintainer on 2026-12-03:

- **Rack component library, the rest:** `pan`, `orbit`, `fmi`, `detune`, `penv` (item 12 of the plan in
  `doc/NEW_FEATURES.md` section 14), and the filter envelope curve in the Filter device (`cardEnvelope` is ready).
  The Rack's pictures run at 0.5 cycles a second: the host should send the song's cps in `RackView`.
- **Code health, the rest:** the 12 size warnings of `pnpm lint` left are the pages that keep their state in module
  variables (`src/browser/main.ts`, `src/webview/main.ts`, `src/mixer/main.ts`, `src/browser/controls.ts`,
  `src/browser/preview.ts`): each needs turning into a class or factory before it can be split. The FM-1 worklet's
  `process` stays one function, for the render loop. The color literals of the canvas draws in `.ts` files
  (`src/mixer/meters.ts`, `src/extension/editorPage.ts`'s inline styles) are not tokens yet.
- **Integration test, the checks that fail only in the full run** (run of 2026-12-03, 346 of 348): STEPS3 (the
  ping-pong menu item) fails after the other steps and passes alone. LAT1 failed the same way: fixed by playing
  notes until Diagnostics counts them, passes alone, still failed in the full run of 2026-12-03 (353 of 356). Find
  which earlier step leaves state behind.
- **The corpus run** (`doc/CORPUS.md`, set for 0.7.1 by the maintainer on 2026-12-03): built on the branch
  `exp/corpus-model`, now all on this branch (`pnpm test:corpus`, `scripts/test-corpus.mjs`, step `corpus` of `src/test/m0.ts`), with the
  adapted songs (188) and the technique songs (25) in `src/test/corpus/`, the template as control group, and a
  baseline run of the model the branch started with. Waits for the maintainer's choice of what to merge.
- **Remove the import of `<song>.arrangement.json`** (decided by the maintainer on 2026-12-03): only builds of
  `feature/arrangement` wrote that file.
- **`defaultOutput` becomes `onSchedule` upstream:** Strudel main renamed the repl option (commit `4a0d9de664`, not on
  npm yet) and makes `defaultOutput` throw. Our hook in `init()` of `src/webview/main.ts` (about line 320, the Mixer's
  pump meter and `chainMeters`) breaks on the next `@strudel/*` update: rename it in the same change as that update.
  Read in the upstream commit list only, not in the code.

Unbuilt features left from the 0.7.0 design, if time allows (they are not bugs; none is needed for 0.7.0):

- Arrangement (`doc/NEW_FEATURES.md` section 9): a selection of several clips or a time range, a section's edge in
  the ruler, editing songs with `part(LIST)`, a launch quantization chooser.
- Automation (section 9): code snapshots of mute and solo, count-in, draw mode. Spike A1 first.
- Clip editors (section 10): recording into the piano roll, Drum Rack pads with a MIDI note map, per-step drum
  velocity, a note held across a bar line, the ring inside the Euclid card, a take as a new variation; Visual
  Breakbeat Slicer, groove. See "Line actions" below.
- MIDI clips (section 10): CCs in the `.mid` file, monitoring a keyboard while recording, a metronome in the
  count-in, loop recording.
- LFO drawer from the editor's inline slider, the Devices knobs and a Rack knob.
- Scale: a scale picked by key from the notes, the octave of a part that follows `SCALE`.
- Parts as blocks: the Faders view's fold arrow folding the code.
- Map mode on firmware knobs.
- Firmware runtime (section 5): transport sync on SLOOP, `.vp()` in a render.
- **One picture for any mini-notation string** (`doc/NEW_FEATURES.md` section 15, asked on 2026-12-02, set for 0.7.1
  by the maintainer): drawn from upstream's query and parse tree, edits only where the text edit is exact, the leaf
  by context. Spike MN1 first.
- **`orbit()` as a jack in the Rack** (`doc/NEW_FEATURES.md` section 15, set for 0.7.1 by the maintainer on 2026-12-02):
  a plug hole with an animated cable to the Rack of the orbit it sends to; a drag writes `.orbit()`. The Faders' jack
  and cable taken out into `src/ui/` first, one copy for both views.
- **The Notes card of the Rack draws nothing** (`doc/NEW_FEATURES.md` section 15, set for 0.7.1 by the maintainer on
  2026-12-02): find why, then draw the notes as the Arrangement's clips do, one shared routine in `src/ui/`.

Moved into 0.7.1 from "Later" by the maintainer on 2026-12-03:

- **Rack: folded chain and Sound card** (`doc/NEW_FEATURES.md` section 15, asked on 2026-12-02, set for 0.7.1 by
  the maintainer on 2026-12-03): a folded Rack whose calls are spaced, colored blocks with their knobs inside; the
  `s` card as "Sound" with a select, layers and "Arrange" (on the mini-notation picture of 0.7.1).
- **MIDI, remaining** ("MIDI" below): Codespaces note in the Library, MIDI learn on M and S, MIDI mappings in the UI,
  the download offered from the Library.
- **Keybindings in the Strudel editor** that follow VS Code's ("Keybindings" below).
- **Native editor feedback (M2):** note highlighting through decorations, sliders in the stage with write-back, one undo
  history.

## 0.7.5 - planned

The clip and Arrangement model the corpus run of 0.7.1 calls for, set by the maintainer on 2026-12-03 as its own
release so it is tested apart from the shared engine (now 0.9.0).

- **The model from the corpus** (the maintainer's decisions in `doc/CORPUS.md`; a first build from the branch
  `exp/corpus-model`, now on this branch, "Parts and clips in other authors' forms" in `doc/ARCHITECTURE.md`; still open:
  a Rack per stack member, a clip editor on a member or an array clip, `@` and `/` inside `< >` in `parseMini`,
  sections from named constants; the first cut writes an `arrange` over a `const` of the part, or a mask with the
  setting `strdltn.arrangementStyle`): keep the author's form and edit
  only, and surgically, when the user acts in one of our tools; stack members are parts; the effects after a
  stack's closing `)` are bus effects, shown as a parent box in the Faders view; no read-only mode: a song without
  `arrange` shows every part for its whole length, an endless Arrangement fading out to the right, and the first
  cut or insert adds an `arrange`. Then what the run's results add. The demo song may be rewritten in the
  majority technique if the results show one.
- **MIDI and audio files dropped into a song** (`doc/NEW_FEATURES.md` section 16, asked on 2026-12-02; moved
  here from 0.7.1 on 2026-12-03 because it writes clips): a `.mid` makes one `$name:` line per instrument (notes as
  mini-notation, `.s("sine")`, drums as General MIDI names; method from
  `eventsToMini` of the sibling project `m4l-gugelhupf`, written again under `src/shared/`); a `.wav` is copied into
  `samples/` and played as a clip. Into the code, the Arrangement, the Session and the clip editors. Spike D1 first:
  does a file dragged from the Explorer or the OS reach a webview.

## 0.8.0 - planned

The shared engine (`DAW-6`), item 1 here until 2026-12-03, moved to 0.9.0: it depends on the engine replacement.

1. **DJ** (`DAW-8`, design in `doc/NEW_FEATURES.md` section 8): a Decks view with two decks, Sync and nudge, crossfader,
3-band kill EQ and filter, beat-repeat pads, and Split-Mono Cue (master left, cue right on headphones). Spikes J1, J2
and J4 first (see "Spikes"). The sound card output picker is blocked in a webview (spike S6, "Sound card" below);
Split-Mono Cue is the way around it. Two decks were planned on the shared engine, now in 0.9.0: whether the decks wait
for it or start as two engines is for the maintainer (below).

2. **The engine in a top-level page** (`DAW-7` widened, asked by the maintainer on 2026-12-03; design in
   `doc/NEW_FEATURES.md` section 11). The sound of a song runs in a page that is not an iframe, so Chromium gives its
   audio thread real-time priority by itself, on every OS. The audio helper of 0.7.0 does that on Windows only.
   Same messages as the shared engine of 0.9.0 (one engine, the views as mirrors), so the two are one design:
   build the transport here, put the shared engine on it later. Spike E6 is answered: VS Code's integrated browser is a top-level page
   ("Integrated browser as the engine's page" in `doc/ARCHITECTURE.md`), so the page goes there first. Spike E7 is
   for the fallback only (VS Code for the Web, a VS Code without the integrated browser).
   Stages 1 and 2 are built on the branch `feature/engine-page`, behind `strdltn.experimental.engineHost` (default
   `webview`): the page, its server and the transport, Play, Stop, live edits, song switch, samples, the page's clock
   for the webview and the views, and the moves of a playing song (seek, launches, sliders, limiter, previews, MIDI in
   and out) ("Engine page" in `doc/ARCHITECTURE.md`, checks EP1-EP16). Experimental in 0.7.0, default in 0.8.0 once
   the 2-core problem is fixed. Next: stage 3 (the audio streams and the firmwares in the page) and stage 4 (Record,
   Render, the default flips).

3. **Stage window** (asked on 2026-12-04; design in `doc/NEW_FEATURES.md` section 18). The engine page is the stage:
   visuals, and a read-only copy of the code that follows the coder. Two switches in the library view, "Visuals in
   editor" and "Code on stage", give the four combinations. "Visuals in editor" comes with stage 2, the code on the
   stage with stage 3.

4. **Settings window** (asked on 2026-12-04; design in `doc/NEW_FEATURES.md` section 19). A gear in the library view
   opens a page with every setting of the extension, made from `package.json`. After stage 3.


Moved into 0.8.0 from "Later" by the maintainer on 2026-12-03, after the one above:

- **Ableton Push as a controller** ("Ableton Push" below).
- **Import sample packs** from the file system ("Importing sample packs" below).
- **Wave editor** on AudioMass ("Wave editor" below).
- **Import from Ableton Live sets** (asked on 2026-12-03, no design yet): a Rack from the device chain of a Live
  track, and a Session from a Live set's clips and scenes (`.als`, gzipped XML). Each Live device maps to the
  Strudel calls nearest to it, and what has no Strudel form is left out and listed; the result is plain code
  (golden rule). First step: a spike on a few real `.als` files of the maintainer, what is in them and what maps.

## 0.9.0 - planned

Set by the maintainer on 2026-12-03, in this order:

- **Engine replacement** (set for 0.9.0 by the maintainer on 2026-12-03 as "experimental `supradough` support";
  research in `doc/NEW_FEATURES.md` section 17): an engine that renders every voice in one AudioWorklet, as an
  engine to opt into. One synth on the audio thread could cost less than a chain of audio nodes per note and keep a
  busy page from making the music stutter (expected from the performance study, not measured). Upstream deleted
  supradough on 2026-10-15; its successor is `dough-synth` (WASM), wired by `@strudel/dough`, not on npm yet. Which
  engine is a decision for the maintainer (below). The checklist G1-G17 says what any replacement must have for our
  songs, meters and firmware host. Background under "A native engine" in "Later".
- **One engine that keeps playing across a mode switch** (`DAW-6`, `doc/NEW_FEATURES.md` section 11; moved here from
  0.8.0 on 2026-12-03 because it depends on the engine replacement above). Today each webview has its own engine, so
  switching the song tab between the Strudel editor and Text stops the song, and the new page needs a click before it
  may play again. Asked by the maintainer on 2026-11-30. Spikes E1, E2, E4, E5 and S4 answered what VS Code allows
  ("Engine" in `doc/ARCHITECTURE.md`). A prototype stays on `exp/shared-engine` (`c3cb44f`, not merged, behind
  `strdltn.experimental.sharedEngine`); it costs 12-53 points of a core and about 250 MB more, because the song is
  evaluated twice (engine and mirror), measured with S1 on (`doc/PERFORMANCE.md` "Shared engine").
- **The engine as a browser page, which is strdltn outside VS Code** (`DAW-7`, `doc/NEW_FEATURES.md` section 11;
  the two items merged by the maintainer on 2026-12-03). One page that mounts the engine and the views without
  VS Code; inside VS Code it serves WebMIDI in Codespaces. Spike E3 first. The levels weighed on 2026-12-02 (from
  `doc/PERFORMANCE.md`): (A) openvscode-server in a container with strdltn and a workspace installed: no port, but
  it has a backend; (B) the web build of Code - OSS as static files with strdltn as a web extension: no backend,
  the extension host becomes a Web Worker, so every Node part (the MIDI, flasher and preview workers, the sample
  cache on disk) must be written again, and the playing cost stays; (C) a page of our own: the smallest, about
  what strudel.cc costs (0.8 GB against 1.8 GB, and none of the 17-25 points of a core VS Code adds while
  playing), with WebMIDI. C is the one this item builds. It needs the host classes to stop using the `vscode` API
  directly, which the shared engine above prepares.
- **One MIDI interface with two back ends** (asked by the maintainer on 2026-12-02; in 0.9.0 because the browser
  page above needs it): the native binding (`@julusian/midi`, a downloaded binary, notes sent through the extension
  host) is not wanted in the long run, and a standalone app must be able to use WebMIDI without a rewrite. Today
  the code talks to `MidiBridge`
  (`src/extension/midi.ts`) and its worker directly. To do: one interface in `src/shared/` for everything the rest
  of the code needs from MIDI (list ports and hear them change, send a timed message, receive input, SysEx for the
  FM-1 flasher), with the native binding as its first back end and WebMIDI as a second one that runs in a page.
  Callers (the engine page, the Rack's MIDI button, knob learn, the Browser's hardware preview, the flasher) use
  only the interface. Nothing changes for a song: `.midi()` stays upstream's. WebMIDI does not work in a VS Code
  webview (measured on 1.130, "WebMIDI in the webview" in the drawer), so inside VS Code the native back end stays
  until that changes: spike M1 checks 1.148 and the web build.

## Later - not scheduled

- **The audio helper on Linux and macOS** (researched on 2026-12-04 from source and docs, nothing run; the report with
  every source is outside the repo, `C:\Users\jaime\src\strdltn-native\RESEARCH-PRIORITY-MAC-LINUX.md`).
  - macOS: no way. Raising a thread of another process needs its task port (root or a debugger entitlement, and
    VS Code's renderer has no `get-task-allow`). In a webview the audio thread is already at the highest QoS below
    real time, so the loss may be smaller than on Windows (expected). The integrated-browser engine is the answer.
  - Linux: the kernel checks the limits of the target thread (`RLIMIT_RTPRIO`, `RLIMIT_NICE`), both 0 by default, so
    the extension host can raise the renderer's threads only for users in an `audio`, `pipewire` or `realtime`
    group, or through rtkit (`MakeThreadHighPriorityWithPID`, nice down to -15, allowed for a local session by polkit;
    whether it accepts a renderer that is not dumpable is unknown). No addon is needed: `/proc`, `os.setPriority`
    and D-Bus cover it. On a default Linux desktop Chromium's own real-time request fails too, so the
    integrated-browser engine gains nothing there (expected).
  - `liftPlan` in `src/shared/audioThread.ts` would find nothing on Linux: thread names are cut to 15 characters
    (`Semi-Realtime A`), the main thread keeps its process name, and renderers are children of the zygote. It runs on
    Windows only today, so nothing is broken.
  - Next: the test plan in section 6 of the report, on a real Linux box and a Mac.
  - First data point, by the maintainer on 2026-12-04 on a slow Linux PC (Code OSS, Chrome): `demo-vanilla.strudel`
    collapses a few bars in under strdltn beta5, and on strudel.cc in Chrome right before the first trancegate (with
    no samples: the template's pack 404s upstream). `sudo chrt -r -p 8` on Chrome's `Realtime AudioW` thread did not
    move the collapse. The same on the renderer's main thread as well (its TID is the process ID) turned the hang into
    many stutters: the song kept going. Judged by ear, not measured. So on Linux the main thread, where the
    scheduler runs, matters at least as much as the audio thread, and a Linux helper raises both, as the Windows one
    does. What is left on that PC is CPU time.
  - That PC (CachyOS, kernel `cachyos-rt-bore`, i7-8550U at 15 W, PipeWire 1.6, the user in `realtime` and `audio`
    with rtprio 98 and nice -11, no rtkit) ran at about 20% of its top clock in the power saver profile. Setting
    `powerprofilesctl set performance` helped clearly, by ear; not yet clean. Chrome had also set a covered tab's
    renderer to nice 5. For the user manual: a "song stutters on Linux" note with the power profile, keeping the
    window in sight, and the `audio` group.
  - On the same PC `pw-top` showed Chrome's stream at 512 frames (10.7 ms) with no errors, so the breaks are inside
    Chrome's renderer. A bigger PipeWire buffer (`pw-metadata -n settings 0 clock.force-quantum 1024`) still helped
    clearly, the best result there so far by ear, not clean. The last 2-3 of these runs had the song's Hydra part removed,
    so the heaviest drawing was gone; whether other painters of the song still drew is not recorded. Lessons: that PC may be below what Strudel needs, and both
    raised threads and a bigger output buffer help.
- **A bigger audio buffer from inside the extension** (from the Linux test of 2026-12-04, not built, not measured):
  superdough makes its context with `new AudioContext()`, so Chromium picks its smallest output buffer
  (`latencyHint: 'interactive'`). `setAudioContext` of `@strudel/webaudio`, which the Browser's preview already uses,
  takes a context we make with a larger `latencyHint` (`'playback'` or seconds). That is the PipeWire test done by the
  page, on every OS, with no user setup. Cost: every sound is later by the extra buffer, which matters for a MIDI
  keyboard played into a part. Shape: a setting `strdltn.engine.latency` (`interactive`, `balanced`, `playback`).
  Unknown: how much Chromium's buffer grows on Windows and macOS for each hint. First step: measure underruns on 2
  E-cores and on the slow Linux PC with each hint.

- **A native engine (Rust or C compiled to WebAssembly), far future.** Asked by the maintainer on 2026-12-02 during
  the performance study. Not planned and nothing is built. First read of it, from the baseline of that day (playing
  `demo.strudel` costs 188% of one core): drawing is about 100 points of it and is canvas, WebGL and GPU work that a
  rewrite does not touch. The audio is about 60 points: superdough builds a chain of browser audio nodes per note,
  and one synth in a single AudioWorklet would be cheaper and could schedule notes on the audio thread, which is
  what keeps a busy page from making the music stutter. Upstream had that engine in JavaScript (`supradough`,
  deleted on 2026-10-15) and now builds it in C compiled to WASM (`dough-synth`; see "Engine replacement" in 0.9.0).
  The pattern engine (`@strudel/core`, with `fraction.js` at 16% of the page's main thread in the profile) could be
  faster in WebAssembly, but a song is JavaScript that calls it with
  its own functions, so every call would cross the boundary, and the song must still play on strudel.cc (the golden
  rule). A rewrite of ours would also be a fork, against "Strudel comes from upstream npm, pinned". So the order is:
  the measures of `doc/PERFORMANCE.md` first; then upstream's worklet engine as the engine (0.9.0, "Engine
  replacement"). Upstream is now writing a native engine itself, so a rewrite of ours is not needed; a contribution
  upstream is written by the maintainer (their `AGENTS.md` does not accept LLM-written code).
- **Our own build of Code-OSS** (asked by the maintainer on 2026-12-03). code-server (Coder), openvscode-server
  (Gitpod) and `code serve-web` serve VS Code from a container to a browser. Hosting alone does not fix the audio:
  extension webviews are still iframes in the workbench page. A build of our own could run the engine in the
  workbench's top-level page (web) or a hidden window of its own (desktop), on every OS, with only our extension
  and what it needs. The cost: a rebase on every monthly VS Code release, Open VSX instead of the Microsoft
  Marketplace (no Copilot, Pylance, Remote or Live Share), and installers, signing and updates of our own. To weigh
  against the engine in a top-level page (0.8.0) once its spikes are done.
- **Ideas** ("Noted for later" at the end).

## Decisions waiting for the maintainer


- **Which engine for 0.9.0.** supradough is deleted upstream (its last npm release 1.2.4 lacks a filter fix);
  `dough-synth` with `@strudel/dough` is the candidate, not read yet: the maintainer reads it. Checklist and open
  questions for upstream in `doc/NEW_FEATURES.md` section 17.
- **Ask the Strudel community about our name?** Their `AGENTS.md` asks projects not to use "strudel" in their name
  without their blessing. Ours is `strdltn` ([str]dltn Live[code]), and "Strudel" is only used for the language and
  the `.strudel` extension. Upstream does not accept LLM-written issues, so the maintainer would ask.
- **DJ before or after the shared engine.** The two decks of 0.8.0 were planned on the shared engine, which moved to
  0.9.0.
- **Create the forks** `alienmind/node-midi` and `alienmind/koffi` (public repositories; `doc/NEW_FEATURES.md`
  section 20). And whether Koffi is forked at all: on 2 E-cores the engine page with its 0.1 s lead matched the webview
  with the helper (`doc/PERFORMANCE.md`), but the default stays the webview with the helper until the page is the
  default, so the helper stays for now.
- **Defaults of the two switches** "Visuals in editor" (built, `strdltn.visuals.inEditor`) and "Code on stage": both on is our guess
  (`doc/NEW_FEATURES.md` section 18).
- **Two changes to ask upstream Strudel for**, written by the maintainer because upstream takes no text from an LLM:
  the scheduler's tick and lookahead as options of `repl` with the worker clock, and a sample cache that can be freed
  ("Upstream" in `doc/PERFORMANCE.md`).

## Open questions

Things we do not know yet. Each says how we would find out.

- Does a real key press in the native editor count as a click for the stage? A command sent by the test does not.
- Does the scheduler keep exact time in a hidden tab? The test only saw that it kept running.
- Does a second install of the same version leave the old side bar title and icon in a running window, and does a
  version of its own cure it? Seen once.
- Does the pack cache work in Codespaces, where the workspace is remote? (Spike S7.)
- **How `lib/` is reused.** Today a snippet is pasted. A prelude that evaluates the `function` snippets before the song
  would make their functions global.
- **Flaky typing cases of the integration test** (seen 2026-11-21 and 22, not since): one of `typingWhileAFaderMoves`,
  `typingWhileTheHostEdits` or `undo` failed in 3 of 4 runs, a different one each time; editor and document always
  agreed, so not the text sync. Next step if it comes back: run `pnpm test:quick` several times with the Mixer's reveal
  on play off, and several with it on.

### Spikes

Each spike answers one question. Do it under `.strdltn/tmp/`, write the answer where the last column says, then delete
the spike. None is started.

| # | For | Question | How | Write the answer in |
|---|---|---|---|---|
| MN1 | Mini-notation picture (0.7.1) | Does every event of a real string map to a word of it, do node spans built from events stay right for rests and `?`, and what does a 64-cycle query cost per edit? | Node, every string of `strdltn-template/` and its `reference/`, upstream `@strudel/mini` 1.2.6 | `doc/NEW_FEATURES.md` section 15 |
| J1 | 0.8.0 | How closely do two webviews agree on time through `getOutputTimestamp()` and the wall clock? | Two engines click on every beat; compare wall times | "Decks" in `doc/ARCHITECTURE.md` |
| J2 | 0.8.0 | Can a deck's EQ, filter and fader chain sit between superdough's `destinationGain` and the destination and survive `reset()`? | In the webview with `demo.strudel` | "Decks" in `doc/ARCHITECTURE.md` |
| J4 | 0.8.0 | How close does Sync by tempo nudge align two downbeats, and how fast? | Two songs at 128 and 124 BPM, offset per bar | "Decks" in `doc/ARCHITECTURE.md` |
| A1 | Later | How long does an evaluation take, and can a recorded one apply ahead so it lands on its cycle? | Evaluate `demo.strudel` at known cycles, log the first event's cycle | "Recording" in `doc/ARCHITECTURE.md` |
| A2 | 0.7.0 test | Does automation playback sound smooth, and does a move land on its beat? | Record a gain and a filter sweep by hand, listen; read `leadMs` of `steps.automation` | "Automation" in `doc/ARCHITECTURE.md` |
| A3 | Later | Does a recording exported with `arrange()` match its playback? | Compare haps cycle by cycle | "Recording" in `doc/ARCHITECTURE.md` |
| E7 | 0.8.0 | How does an engine page in the user's browser hold up: a click per session, background tab throttling, how late the highlight and the scopes are when fed over a socket from the host? | A bare engine page served by the extension host, driven by `demo-vanilla.strudel` | "Engine" in `doc/ARCHITECTURE.md` |
| E3 | 0.9.0 | Does the engine page work in a normal browser from a forwarded port with WebMIDI? | Serve `dist/`, open in Chrome, desktop and Codespace | "Engine" in `doc/ARCHITECTURE.md` |
| M1 | 0.9.0 | Does `navigator.requestMIDIAccess()` work in a webview of VS Code 1.148, and in a webview of the web build (vscode.dev)? | Call it in the engine page in both, log the error | "WebMIDI in the webview" in the drawer |
| Q1 | Later | How exact is a tap from a bottom-panel view after the relay to the engine? | Tap on 32 beats of a click, log the offset | "Measured" in `doc/ARCHITECTURE.md` |
| S7 | Later | Does the pack cache work in Codespaces? | `samples('github:eddyflux/crate')` in a Codespace | "Measured" in `doc/ARCHITECTURE.md` |
| W1-W4 | Later | Welcome screen video: codec (VP9 `.webm`), size, first-start state, VS Code walkthrough | A test clip in `pnpm test:vscode` | `doc/NEW_FEATURES.md` section 4 |

Done spikes are in `doc/ARCHITECTURE.md` and the drawer.

## Known gaps

- A firmware that changes source restarts, with a short silence. That happens when a
  song loads a firmware by address and the same id is added to or removed from the
  `firmware/` folder while it plays. Seen by the maintainer. The two files can be the
  same bytes, so the running firmware could be kept when they are.

- Undo in the Strudel editor is CodeMirror's own history. It should go through VS Code
  so there is one history across both modes. Measured with real keys: typing `zz` and
  Ctrl+Z takes both back, as expected.
- Cursor and scroll position are not carried across a mode switch.
- Notes that are playing are not highlighted in the native editor.
- A sample that was deleted stays in the Browser until the editor is reloaded.
- Before a `.strudel` file is open, the Browser shows the sound list the last engine
  reported. It can name a sample that was deleted since.
- An error in the code shows no squiggle in the Strudel editor, only in the Problems
  view and in the status bar.
- The place of an error is found by rule from its message. For a name that is written
  more than once it can be the wrong place. An error no rule places is on line 1.
- A sound that is not found while the pattern plays is not a problem of the file. It
  only goes to Output > `strdltn`.
- The theme of the Strudel editor does not follow the VS Code theme.
- The list of themes in `package.json` is a copy of upstream's. Nothing checks it when
  `@strudel/codemirror` is updated.
- A sound with more than 64 variations only shows the first 64.
- A snippet is a whole file. Several snippets in one file are not possible.
- Inline completion of Copilot does not read the instruction files. Only Chat and agents
  do.
- The Browser is a webview: a screen reader gets no list roles from it yet, and its
  keyboard handling is our own (arrows, Enter, Space, 1 to 7). Not tested with a reader.
- The tags of samples come from their names. 20 of the 1649 sounds on the maintainer's
  list get no Drums or Sounds tag (the tabla syllables `ka`, `dhin`, and `jazz`, `metal`).
- The samples of a map written in the song (`samples({...}, 'github:...')`) are not
  listed and not cached before the song has played once.
- Not cached: a map where a sound has its own `_base`, an address with a query (what
  `shabda:` resolves to), and a pack over the file limit. See "What is not cached" in
  `doc/ARCHITECTURE.md`.
- The integration test does not clear the pack cache. Clearing is only tested by hand.
- A kick that ducks an orbit logs "duck target orbit 2 does not exist" once, when it
  hits before anything has played on that orbit. It comes from upstream and is harmless.
- The grammar only reuses JavaScript highlighting. Mini-notation is not highlighted in
  the native editor.
- The integration test does not run in CI. A runner has no sound card and needs a
  virtual display. It also takes about ten minutes now, because it plays every file of
  the template.
- The integration test leaves `demo.strudel` marked as changed in its own window. It
  does not save, so the file on disk is untouched.
- The default sound packs need the network. Offline, only synths, ZZFX, local samples
  and cached packs play.

# Details

Background for the items above.

## Publishing

Decided on 2026-11-29: publish on the VS Code Marketplace, with `https://www.alienmind.eu/strdltn/` as the
homepage. `package.json` has it as `homepage`, and `bugs` points at the GitHub issues.
The publisher is `alienmind`, so the extension id is `alienmind.strdltn`. What we learned from
code.visualstudio.com/api/working-with-extensions/publishing-extension on 2026-11-29:

- The Marketplace hosts the `.vsix`; no link to a GitHub build is needed. The `.vsix` on GitHub
  Releases stays for people who install by hand.
- The homepage is a plain link. It answers HEAD with 200 (checked).
- The verified-publisher check mark is separate and later: it needs a domain that is not a
  subdomain (`alienmind.eu`, not `www.`), a DNS TXT record, and 6 months on the Marketplace.
- Azure DevOps global PATs are retired on 2026-12-01. The release workflow publishes with
  `VSCE_PAT`; it moves to GitHub Actions trusted publishing (`vsce publish` with OIDC), set up
  on the publisher's page.

`ci.yml` publishes with `vsce publish --oidc` (trusted publishing; a personal access token did not work for the
maintainer). Left: the policy on the publisher page ("Now"), then a tagged release publishes. After the first
release on the Marketplace, the three devcontainer files install by id (`customizations.vscode.extensions`) and drop
the `.vsix` download. Open VSX: `ci.yml` publishes there once the secret `OVSX_PAT` exists ("Now").

## Ableton Push

Launch clips from Push's pad grid (Session cells and scenes), turn the Rack's knobs with its encoders, and light the pads
in the parts' colors. Research of 2026-11-30, from Ableton's own documents (not tried with hardware):

- **User mode:** pressing User on Push hands its pads, buttons and encoders to any MIDI software as plain notes and CCs
  on its User port ("Ableton Push (Port 2)" on Windows, "Ableton Push (User Port)" on macOS). LED feedback (pad colors)
  goes back through the User output port. Push 3 has the same separate User port beside its Live and External ports
  (help.ableton.com articles 209071249 and 26201367296924).
- **Push 2 is fully documented:** Ableton's "Push 2 MIDI and Display Interface Manual" (github.com/Ableton/push-interface)
  gives the MIDI mapping of every control, the SysEx commands (LED palette, touch strip, settings) and the display
  protocol. Libraries already follow it (ableton-push2 for Node.js, push2-python).
- **What fits our stack:** the pads, encoders and LEDs are MIDI and go through our MIDI bridge (the downloaded
  `@julusian/midi`, `src/extension/midi.ts`) with no new native code. The Push 2 display is a USB bulk device (libusb),
  so drawing on it needs one more native module, downloaded with consent like MIDI support, or is left out at first.
- **Not known yet:** whether Push 3's display is open to outside software as Push 2's is; whether User mode must be
  pressed by hand each time or can be entered by SysEx (the Push 2 manual lists the mode commands).
- **Prior work in `../m4l-jweb`:** a working Push 3 takeover (pads, buttons, encoders, jog wheel, measured on a Push 3,
  pad palette from Live's own `colors.pyc`, see its `doc/MAX-FACTS.md` and `doc/PUSH-USECASES.md`). It grabs controls
  through the Live API from Max for Live, so it needs Live running; strdltn without Live goes through User mode instead.
  Its control-name tables and palette carry over. `Display` is in the grabbable names, but no code there draws on the
  screen yet, so a custom Push 3 screen is still unproven.
- **A first cut:** an 8x8 pad map of the Session (parts as columns, scenes as rows, colors from `// @color`), the
  encoders on the selected part's Rack knobs (the map mode's `.knob(cc)`), play and stop. Everything written as code
  as today: a launch stays performance state, a knob map is `.knob(cc)`.

## MIDI

Desktop MIDI bridge (`@julusian/midi` worker, `.midi()`, `midin()`, `midikeys()`, `midimaps()`,
`defaultmidimap()`, Library MIDI category, MIDI knobs on sliders, `09-midi-out.strudel`) is
shipped and documented in `doc/ARCHITECTURE.md`. What remains:

1. **Codespaces notice in Library:** in a Codespace the MIDI category is empty and should show
   a clear note that hardware MIDI requires desktop VS Code (or `DAW-7` Browser Page Engine).
2. **MIDI learn on mute and solo (`DAW-5`):** a knob or pad of a controller on M and S of a part. MIDI out and in
   are set by the Rack's MIDI button ("MIDI in the Rack" in `doc/ARCHITECTURE.md`), whose menu says that hardware
   MIDI needs desktop VS Code.
3. **Demo `midin` lines:** optional preset/example with `midin` lines for the maintainer's MPK mini 3.
4. **Sidebar MIDI mappings:** configure controller CCs and synth maps in the UI without hand-written
   setup code (`midimaps`, `defaultmidimap`, `midin`).
5. **Download MIDI support from the Library:** MIDI support and `fm1-live` are downloads behind a
   warning since 2026-11-30 ("Native downloads" in `doc/ARCHITECTURE.md`, checks N1 to N7). The
   Rack's MIDI menu, the command and a song that uses MIDI offer the download; the Library's MIDI
   category only shows no ports until it is installed, and could offer it too.

## Importing sample packs

The maintainer already wrote this sorting once. The latest version is `patchbay`
(`../patchbay/scripts/fetch_samples.py`, last commit 2026-08-01, MIT, by AlienMind). Its
rules started from an older one in `../trackster` (`src/utils/autoTag.ts`, which tags
instead of copying, plus MFCC k-means in `src/utils/clustering.ts`; that repo has no
license). `../ableton-rackutils` has none. What patchbay does:

- Classifies by names only, in stages, the first answer wins: the enclosing folder says
  loop, break or sequence; then regexes over the file name (with `_-.()[]` as spaces);
  then the same regexes over the parent folders, nearest first.
- Categories in rule order: loop, ohat, hat, clap, rim, snare, kick, tom, misc (perc,
  cymbals, glitch), fx (vox, synth, risers, bass). `\d{2,3}\s?bpm` in a file name means a
  loop. The key in a name is not read.
- Copies to `<target>/<category>/<category>_NNN.<ext>`, numbering on from the highest
  number there, never renames or deletes, logs each copy to `manifests/reorg_log.csv`.
  A SHA-1 match skips a duplicate. Unknowns are reported and left. Loops are recognised
  but not placed. Only `.wav`, `.aif`, `.aiff`, `.flac`. Dry run unless `--apply`.

For us: the rules ported to TypeScript in `src/shared/`, with unit tests from patchbay's
cases (it is the maintainer's own MIT code, so the rules may come over as they are). The
target is a folder the Browser already reads as a pack, with a `strudel.json`, so the
sorted sounds play as `s("mypack_kick:3")` or a bank. Open: whether the numbered names
(`kick_001`) are right for Strudel, where index order already numbers them; whether
loops get a folder of their own; whether audio features (trackster's k-means, or
patchbay's planned "third stage") come in later for files with names that say nothing.
Dragging from the OS onto a webview view: not measured yet.

## Wave editor

A panel to edit a sample's wave in the IDE: select, cut, copy, paste, trim, fade,
normalize, and save back. The maintainer does not want to write a wave editor; the base
is AudioMass (audiomass.co, github.com/pkalogiros/AudioMass, MIT, "bundled third-party
libraries keep their own licenses", see its `THIRD_PARTY_NOTICES.md`). It is plain
JavaScript on wavesurfer.js with its regions plugin, and has a multitrack mode, effects,
LUFS, an EQ, markers, a recorder, a tempo estimator, a denoiser (RNNoise in wasm), and
WAV, MP3 and FLAC encoders. It is not on npm and has no releases or tags, so it comes from
the maintainer's fork `github.com/alienmind/AudioMass` at the tag `strdltn-1` (commit
`21f5ee1` of the branch `production`, made on 2026-11-22; decision 16). A newer AudioMass
gets a new tag `strdltn-<n>` on the fork. Expected, not tested: pnpm takes it as
`github:alienmind/AudioMass#strdltn-1`, so no submodule and no copy. Expected, not tested: it runs in a webview panel, with its file loading
and saving replaced by messages to the host. First spike: load AudioMass in a webview,
open a WAV from the workspace, save one back.

## Sound card

Spike S6 ran on 2026-11-22 (ARCHITECTURE "Measured"): VS Code refuses the microphone to a
webview, so the page sees one output without a name or an id, and `setSinkId` has nothing
to switch to. The editor's page cannot pick its own sound card. What is left:

- Windows' per-app output (Settings, System, Sound, Volume mixer): moves VS Code's sound
  alone, not all of Windows. Works today, by hand.
- The browser page of phase 7 (`doc/NEW_FEATURES.md` section 11): a real browser tab may ask for the
  microphone and then pick an output. Not tried.
- A Chrome device id cannot be made in the extension host: Chrome salts it per origin.

The maintainer wants it now (2026-11-22): the M-VAVE FM-1 is a USB sound card too, and
playing SHRUB on it by MIDI next to Strudel's sound on the computer's card splits the
mix in two. Until this is built, Windows can send VS Code alone to the FM-1: Settings,
System, Sound, Volume mixer, the output device of Visual Studio Code.

Seen by the maintainer the same day: with SHRUB on it, the FM-1 is not listed as a sound
card; with the stock firmware it is, and works. So SHRUB's firmware seems to leave out the
USB audio. For later: a spike with another firmware on the FM-1 (stock, or one of the
hub's), and asking Xfer again (decision 15) whether SHRUB can keep the FM-1's USB audio.

## Line actions

Asked by the maintainer on 2026-11-22. The buttons, the piano roll and the step sequencer are built
(strdltn::Clip, "Clip editors" in `doc/ARCHITECTURE.md`): a melody or drum part is recognized from its
calls (`src/shared/clip.ts`), notes are written absolute or as scale degrees in the form the line
uses, the snap starts at the line's own subdivision, and a part built by code (`irand`, `.rib(...)`,
`stack(...)`) opens read-only with the reason. Left:

- **Recording a melody: a new variation.** Recording is built with replace and overdub ("MIDI clips"
  in `doc/ARCHITECTURE.md`). The third option the maintainer asked about, a take as a new variation
  (`< >`), is not.
- **Drum pads.** A grid of pads as Live's Drum Rack in the drum tab (the maintainer's picture: four
  by four, each pad named by its note, C1 to D#2, the sample's name on a pad that has one, M and S
  and a play button on each). Each pad is mapped to a note of a MIDI controller, and the mapping can
  be changed. A record button: arm it, play the pads while the song plays, and the hits are written
  into the rows, quantized.
- A note held across a bar line, and per-step velocity of drums, are not written yet
  (`doc/NEW_FEATURES.md` section 10).

## Keybindings

The maintainer asked (2026-11-22) that the Strudel editor answer VS Code's keys as the
user has bound them: Ctrl+F opens the search, and the same for the other editing
actions. A user can change the keys, so the mapping must follow the actions, not fixed
keys. Not designed, not measured. What we know and what we expect:

- VS Code has no API that tells an extension which keys a command has. The user's
  `keybindings.json` can be read from the profile folder, but it holds only the changes,
  not the defaults, and profiles, Settings Sync and remote hosts move it. Expected
  fragile; not tried.
- Expected, not measured here: a key a webview does not handle goes on to the workbench,
  which runs its own keybinding for it (that is how Ctrl+P works inside a webview).
  CodeMirror's keymap takes Ctrl+F first today.
- The way that follows the actions: our own commands (`strdltn.editor.find`,
  `.replace`, `.gotoLine`, `.selectNextOccurrence`, `.toggleComment`, ...) with the same
  default keys as VS Code's, under `when: activeCustomEditorId == strdltn.editor`. The
  webview lets those keys go through (they leave CodeMirror's keymap), VS Code runs our
  command, and the command tells the webview which CodeMirror action to run. A user
  rebinds them in Keyboard Shortcuts like any command. What this does not do: follow a
  rebinding of VS Code's own `actions.find` by itself.
- Read in `@strudel/codemirror` 1.3.0: upstream binds no Ctrl+F and no Ctrl+G. Its
  `searchKeymap` is commented out, and `search()` too, so nothing is to be removed.
- The spike, built on `feat/knobs` as the first piece of the real thing: the commands
  `strdltn.editor.find` (Ctrl+F) and `strdltn.editor.gotoLine` (Ctrl+G) under
  `activeCustomEditorId == strdltn.editor`. The webview runs `openSearchPanel` and
  `gotoLine` of `@codemirror/search` 6.7.2 (the copy upstream already uses, now a pinned
  dependency of ours). The host writes `[keys] find: the key reached VS Code` to the
  Output strdltn, so the hand test shows which way the key went. Passed the hand test
  on 2026-11-22 (ARCHITECTURE "VS Code's keys in the Strudel editor").
- Left: the list of actions to map. Keys CodeMirror's `defaultKeymap` already takes with
  VS Code's own default (Alt+Up moves a line, Ctrl+/ comments, Ctrl+Shift+K deletes a
  line, Ctrl+[ and Ctrl+] indent, Ctrl+Alt+Up adds a cursor) work today but do not follow
  a rebinding: CodeMirror takes the key first. Not tried: whether a key CodeMirror handled
  still reaches VS Code. Ctrl+H (replace), Ctrl+D (select the next match) and
  Ctrl+Shift+L (select every match) are built the same way as Ctrl+F, waiting for the
  hand test.

## Noted for later

**Ideas from openDAW.** openDAW (opendaw.org, github.com/andremichelle/openDAW, AGPL-3.0,
TypeScript) is a DAW in the browser. AGPL means we take ideas from it, not code. From
its device list (read 2026-11-21), the ones that fit a Strudel DAW: Playfield (a sample
drum computer with an effect chain per pad, close to our drum pad of phase 11); Composite
and FX Composite (several instruments or effect chains under one set of notes, mixed
dry/wet, like our Stacks in the Mixer); Frequency Split and Stereo Split (an effect chain
per band or per side); Maximizer (a brickwall limiter on the master, which would have
caught the demo's clipping); Revamp (an equalizer with a spectrum); Apparat, Werkstatt and
Spielwerk (an instrument, an effect and a MIDI effect scripted in JavaScript); Tone3000
(Neural Amp Modeler); a vocoder and autotune. It also hosts WebCLAP plugins (CLAP built
to wasm) with their own windows and automation, which is an option beside WAM for
"Plugins on Strudel channels" below. And Live Rooms, a shared session.

**Plugins on Strudel channels.** Load an audio plugin with something like
`.vst("name")` and insert it on that pattern's orbit. In the Strudel editor the call
renders as a block with the plugin name and small sliders for its macros, and a click
opens the plugin's own window. The plugin format in a webview is WAM (Web Audio Modules
2): wasm DSP with a web GUI. First question: does superdough let us insert a node on
one orbit, or does that need a change upstream?

**Native VST3 on desktop.** Only possible outside the webview: a sidecar host process,
with audio streamed out and back. Large, adds latency, never works in Codespaces.

**A skill that ports open-source VST3 plugins to WAM.** From source (JUCE, iPlug2, DPF,
Faust), not from a binary. See the drawer for why not from a binary.

**Engine channel.** A setting to load the engine bundle from a CDN at run time, to get
new Strudel releases without an extension release. Breaks offline use.
