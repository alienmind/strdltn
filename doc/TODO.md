# TODO

What goes in each release, what waits for the maintainer, and what we do not know yet. Finished work is deleted from
here: git history and `doc/ARCHITECTURE.md` hold it. Detailed designs of unbuilt features are in
`doc/NEW_FEATURES.md`; the manual test list is `doc/PENDING-TESTING.md`.

## Now

- **Released:** 0.6.1 (tag `v0.6.1`). `main` has everything up to it.
- **0.8.0, being released:** the branch `feature/arrangement`, with the pull request to `main` open again (#18 was closed
  on 2026-12-13). It is the work the betas called 0.7.0 (`v0.7.0-beta1` to `beta8`): the maintainer decided on 2026-12-26
  that it ships as 0.8.0. No 0.7.0 is released. The scope is frozen: only what the test pass finds goes in.
- **Left before the tag:** the maintainer's test pass (sessions 1 to 4 of `doc/PENDING-TESTING.md`), the merge, the tag
  `v0.8.0`, and the video ("0.8.0" below).
- **The extension is frozen after 0.8.0** (the maintainer, 2026-12-27). VS Code alone takes 1.2 GB, and a webview's sound gets
  a lower priority than a browser tab's (`doc/PERFORMANCE.md`): no work on the extension changes that. After 0.8.0 it gets fixes
  for serious bugs only (a song lost, no sound, a crash). Every feature is made for the web page.
- **Next, in this order:** the spike WEB1 (`doc/NEW_FEATURES.md` section 22), then how strdltn writes an arrangement (section 23,
  spike AF1 first): in sections by default, as most people do, our clips as the second style, and our own songs written again. It
  is shared code and needs no VS Code. WEB2 and the work packages of the web page follow WEB1.
- **Renamed plans:** 0.7.5 is 0.8.5, the web page, the stage window and the settings window are 0.9.0, the engine
  replacement is 0.10.0, and DJ, Push, pack import, the wave editor and Ableton import are 1.0.0. 0.8.1
  takes the bugs known and not fixed in 0.8.0.
- **The engine page** (the songs' sound in the integrated browser) is complete and stays behind
  `strdltn.experimental.engineHost` until the maintainer makes it the default. The default is one webview engine per tab,
  and one song never plays in two. The prototype of a shared webview engine is parked (tag `archive/exp/shared-engine`).
- **For the maintainer to do:** add the trusted publishing policy on the Marketplace publisher page (owner
  `alienmind`, repository `strdltn`, workflow `ci.yml`, no environment). `ci.yml` already publishes with
  `vsce publish --oidc`; until the policy exists, a release does not publish by itself. Agreed on 2026-11-30.
- **For the maintainer to do, Open VSX:** make the namespace `alienmind` on open-vsx.org (sign in with GitHub, sign
  the publisher agreement, `npx ovsx create-namespace alienmind -p <token>`) and store the token as the repository
  secret `OVSX_PAT`. `ci.yml` then publishes each tagged release there too; until then that step is skipped.

## 0.8.0 - in work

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
- One universal `.vsix` with the native binaries inside: native MIDI for Windows, macOS and Linux (x64 and arm64) and
  the priority helper for Windows (x64 and arm64), built by the maintainer's forks and checked by sha256 at build time
  ("Native binaries" in `doc/ARCHITECTURE.md`). fm1-live stays a download after a consent dialog.
- The priority helper (Windows): a playing song's audio thread and scheduler get the priority a browser tab has, the
  cause of the stutter found on 2026-12-03 (`doc/PERFORMANCE.md` "Audio thread in a webview"). The Welcome tab opens
  on every start until dismissed. Waits for slower hardware (`doc/PENDING-TESTING.md` AT1-AT4).
- "strdltn: Diagnostics" for bug reports.
- The music template in its own repository, `alienmind/strdltn-template`, held here as the submodule
  `strdltn-template/`; the tests play their own copy in `src/test/workspace/` ("The music template" in
  `doc/ARCHITECTURE.md`).

Built on 2026-12-01, waiting for the manual test pass with the rest: the guided tour (7 sections, 23 steps, unlocking
the game's chapters); the Rack's pictures (envelope, signal knobs, compressor, duck, shape, crush, distort, chord,
scale, chance, conditions, Sampler waveform, arp, off, swing, fast, struct, delay, reverb); a device or a picture of
the notes for every transformation function of Strudel (`doc/DEVICES.md`); step sequencer rows with
their own length, rate, direction and swing; Expand all and Collapse all per Rack; the box of a firmware part that is
not running; L (Live) and A (Arm) per part, drum pads mapped by MIDI note in `// @pads`; CC badges in map mode; the
MIDI in latency in Diagnostics; publishing on Open VSX (waits for the token, "Now").

To do for 0.8.0:

- **The 0.8 video**, from editor to DAW: `video/strdltn-v0.8.0.json`, plan and commands in `doc/VIDEO.md`. Taken on
  2026-12-26; waits for the maintainer to watch it.
- **A new showcase** (`doc/VIDEO.md`, "Showcase"): the demo song from start to end with no voice, recorded again with the
  new device look. English only. Its take is kept and now ends with the song; it waits for a new render. The maintainer
  saw the UI lag in it. How much of that is the recorder and how much is the extension is not measured.
- **Every video in German too** (the functions video and the 0.8 video, not the showcase), with the same voice.
  `doc/VIDEO.md`, "Languages". Each after its English version is accepted, so a change is not translated twice.
- **Corrections to the functions video**, collected while the maintainer watches the English version (2026-12-27). More are
  coming. **No video is recorded until every item here is fixed and checked** (the maintainer, 2026-12-27). Then all three
  languages are recorded whole, in slow motion (`CAP_SLOW=4`, `doc/VIDEO.md`, "Slow motion"), and rendered one last time.
  1. Voice, Spanish sounds and slow acronyms: done in the English voice, checked with a phoneme recognizer (`doc/VIDEO.md`,
     "How the voice says a word"). The next recording uses it.
  2. Voice, German: the same check is not made yet. Its acronyms are still written with hyphens, which is slow.
  3. Picture: the `djf` device stands still while the sound goes from low pass to high pass. The example writes a pattern,
     `.djf("<.3 .5 .7>")`, and `playedValue` (`src/shared/rack/played.ts`) knows only a number or a slider, so the picture
     stays at the default .5, a flat line. Expected fix, not tested: the example starts at `.djf(.5)` and the video changes
     the number to .3 and .7 as the voice says it, as other parts do. That needs no change in the extension. The example of
     `transient("<.8 -.8>")` goes through the same code: check it too.
  4. Order in the same part: the voice says "At a half, nothing happens" while .3 plays, and "Below, it is a low pass" while
     .5 plays. The change of the number on the spoken word (3) fixes this too.
  5. Magnifier: at the start of the `djf` part it shows the filter of the part before for a moment, until the Rack changes.
     Check the start of the other parts for the same.
  6. Text arguments of a device take a column of their own: "piano" in Sound, `"1 2 3 4"` in `take`, `"<1 [1 0]>"` in `mask`,
     `rev` in `jux`. One rule for every device: a text or a function goes in the header, as the code has it,
     `take (value: "1 2 3 4")`, and only what can be turned stays in the body. Go through all devices against this rule.
     This is a change in the extension, made before the tutorial is recorded again.
  7. Drum Rack (`src/devices/components/bank.ts`): the pads do not react to the song. A lit pad only says that the Sequence has a
     row for its sound. A pad should flash on each hit of its sound, and a pad in use look calmer between hits, so the
     two are told apart. This is a change in the extension, made before the tutorial is recorded again.
  8. Parts that explain several functions keep the device of the first: "Ribbon takes a loop out of a long pattern" over the `zoom`
     device. It was made so, a line per family, to keep the video short. Counted: 28 of 94 parts, about 50 functions that
     the voice explains and nothing shows (`compress`, `linger`, `ribbon`, `brak`, `morph`, `layer`, `striate`, `splice`,
     `soft`, `hard`...). Each should be written into the line as the voice names it (`change` of the part), so its device
     shows and it is heard. The magnifier has to follow to the new device. Another 106 names are only listed, not spoken: they
     need to look different from the one that is playing.
     The three scripts do this now, and every step of every example was evaluated (it found `add` on `n()`, which changed
     nothing in the old video). Open: the picture side, the magnifier and the listed names.
  9. `mask` (and `struct`): the picture is a step row of the first cycle only (`src/devices/components/struct.ts`), so
     `<1 [1 0]>` is one lit square and says nothing. Draw every cycle of the pattern, with the hits of the part through it,
     bright where the gate is open and dim where it is closed, and a line for now.
  10. `restart` and `reset`: the picture is right (checked against Strudel for `<1 1 [1 1]>`) but marks only the cycles that
     sound different. Mark each restart, and draw the cycles of a pattern longer than one: `restart` goes back to the first
     cycle, `reset` to the start of the one that plays, and with a pattern of one cycle the two look the same.
  11. The pictures the engine feeds (`src/ui/lensPlots.ts`: `pick`, `restart`, `sometimes`...) stand still and show the first
     cycles of the song, not the ones that play: "The top row shows which one plays" is not true, and at cycle 40 the dice are
     others than the ones drawn. They need a playhead and the cycles around it, `pick` lights only the pick that plays, and
     draws all the cycles of its pattern (`<0 1 0 2>` shows two of four).
  12. The magnifier of `pickRestart` shows `pick`, the part before: the same fault as 5, so look for it in every part. The
     recorder has to wait until the device of the new part is in the Rack.
  13. `xfade` as a DJ crossfader: a circled 1 on the left in one color, a circled 2 on the right in another, and between them a
     segment for each number of the pattern in a blend of the two, by how loud each side is there. The handle follows the song
     and the segment that plays is lit. The header has the position alone, `xfade (pos: "<0 .25 .5 .75 1>")`.
  14. The envelope pictures stood squeezed at the left, drawn at the knobs' ranges. Changed: drawn at the envelope's own times
     (`fittedScale` in `src/shared/envelope.ts`). Not seen on the screen yet; `penv` and `env` draw with scales of their own.
  15. Sizes: the devices need not be equally wide. One height for all, and three widths, S, M and L, by what the device
     needs. A device takes the smallest that holds it, and its picture gets the room that is left. One that needs more
     than L (a filter with three bands) is as wide as it needs.
  16. Pulse Width stands still while its sweep moves the width: the picture follows it. The same for the other devices whose
     sound moves by itself (tremolo, phaser, vibrato, the wavetable's LFO).
  17. A switch for every animation inside the devices, on by default, to save the CPU of a slow computer
     (`strdltn.devices.animations`).
  18. A knob that follows a signal moves and its picture stands still (`pan(sine)`). Changed: the picture follows the signal,
     on every device with a picture.
  19. The ladder filter has to growl when the voice says so, and "the gate of trance music" plays the gate of the demo song.
     Changed in `video/functions/script.mjs`; no new speech.
  20. A Map button on the modulators (LFO, Envelope, Bus Mod), as in Live: what can be moved lights up, a click on a knob or
     a device writes its name as the control. Changed: `src/devices/modMap.ts`.
- **The functions video in Spanish too**, with the same voice: it is the maintainer's own, a professional clone in
  ElevenLabs. They approved a sample on 2026-12-27. It needs a script (`video/functions/es.mjs`, beside `de.mjs`) and a
  recording of its own, `functions-es`, because the gestures wait for spoken words.
- **The public page** (`doc/ABOUT.md`) is redesigned and waits for the maintainer to read it. Its videos are assets of the
  release `v0.8.0` (`strdltn-showcase.mp4`, `strdltn-video.mp4`, `strdltn-strudel-tutorial.mp4`, the last two also with
  `-de`): the links work once they are uploaded there. The pictures of `README.md` and the welcome screen
  (`doc/screenshot-*.png`) still show the old look: `scripts/doc-pictures.py` makes them after the full integration run.

## 0.8.1 - known bugs and code health

Known in 0.8.0 and not fixed there: none loses a song or its sound in the default setup. With the extension frozen, 0.8.1 is
made only when a serious bug turns up. A bug below that is in shared code (`src/shared`, a page) is fixed for the web page; one
that is VS Code's own stays.

Bugs:

1. **The bugs of the review of 2026-12-01** not fixed yet (the report "strdltn 0.8.0 - review of
   feature/arrangement"): the checks of page messages (V1 to V10; the messages of a song's page that write a file or edit
   the song are checked in `src/shared/pageMessage.ts`, the other views' are not), M1, M2, M3, M9, M19 to M21, M23, M24. For M20 and
   M21 (converting a plain part to clips, and a gesture on a selector shorter than the song, can change what plays)
   the maintainer decided on 2026-12-03: repeat the runs to the song's length, so the sound stays the same, then edit.
2. **What the maintainer's test of 0.8.0 finds** (`doc/PENDING-TESTING.md`). Found by the automated round of beta7 on
   Windows (2026-12-04, the installed vsix, one test window at a time unless said); each was seen at least once,
   none is fixed:
   - AR4: after a switch between two song tabs, the title bar lights the mode icon of the tab before.
   - AR5: with Follow on (the default), a section picked from the Sections icon opens the Arrangement but the view stays
     on the playhead, not on the section's first bar. With Follow off it works.
   - CE1: drawing a note that needs a second layer resets `.velocity("1 0.37 1 ~")` to `.velocity(1)`.
   - GT2: the tour's bubbles 11 (Filter card) and 13 (bass fader) in a low panel dock at the top right of the song tab
     instead of beside their card; bubble 19 (launch a Session cell) shows in the Browser while the tab is on the code.
   - RK2: the Distort card is cut off (Drive clipped, Volume not visible).
   - RD8: on the Filter's envelope picture (`.lpenv`) only the decay corner writes; the attack and release corners
     write nothing. The value labels under the Filter knobs are clipped.
   - SQ1: the Rack's Sequence card draws no playhead (the popup does).
   - AR8: a double click on the last point of an automation lane removes nothing.
   - Faders: once, after every tab was closed and the song opened again, the meters stayed at -Inf for a whole play
     with the Faders shown; a switch to Devices and back brought them back.
   - Render to `.mid` of a long song holds the window: some 12 s for the 202 bars of 12-video (seen once in a video
     take, the cause not looked into).
   - CH1: the preview of `sos-vocals` plays `00-silence.mp3`, a silent file.
   - The performance check counts underruns over the whole play: on 2 E-cores with the helper, 1 underrun in the 64
     measured bars became 8 and 42 while the check and Diagnostics ran just after. Once, a check run at once after
     `strdltn: Measure audio` had no answer from the page ("not reported (no playbackStats)").
   - VB3 on the fast PC: "the sound ran short ... 30 frames a second" is logged in the first second of a play, before
     the helper has raised the threads.
   - "[engines] strdltn::Visuals played with no stage to own it" logged 4 times in a row after a switch to the Strudel
     editor.
   - Engine page (`browser`, experimental): a scene launch never lands (EP11, 3 of 3; it lands in `webview` mode); a
     song switch leaves the first song's silent webview saying it plays (EP3); after a takeover the previous song's
     firmware stays listed under the new song (EP29); Render of a song with `arrange()` and no `// @length` renders 16
     cycles, and a Play on another song during a render writes a short clipped file and leaves Music Controls saying
     playing (EP25); a reload of the engine page while it plays goes silent while the song shows playing; the page's
     status line reads "cycle -1" while it plays. Seen only under the load of four test windows, not again alone: the
     page not loading at window start, and Play right after closing the engine tab getting no answer.
3. **The Notes card of the Rack draws nothing** (`doc/NEW_FEATURES.md` section 15): find why. Drawing the notes as the
   Arrangement's clips do, one shared routine in `src/ui/`, is the fix if the cause is that it has no picture.
4. **Flaky checks** (`scripts/known-failures.mjs`): A1 (12-video sampled with clips) and W2 (the demo's playhead moves)
   fail now and then in full runs: the engine's sampling report of 12-video never comes after the earlier steps, so a
   longer wait does not help. B12 (a firmware's parameter "and 90 after the change") read 20 once, TOUR1 failed once.
   On a loaded PC the gesture steps fail in numbers: one window then (`STRDLTN_TEST_WINDOWS=1`).
5. **Template sample pack:** pushed on 2026-12-04 (template `9534cff`, paths that start with `/`); the vocals and
   blip load from GitHub here and on strudel.cc. Check SP1 confirms it by ear.

Code health:

6. **Code health, the rest:** 5 warnings of `pnpm lint` left, and the duplicates D2 to D9 of the review.
   `src/browser/main.ts` is about 1500 lines of code with its state in module variables: it needs turning into a
   class (or a few that own the results, the tree, the menus and the search) before it can be split under 600; its
   functions are under 60 lines now. `src/webview/main.ts`: the engine page has moved its meters, firmware and
   scope out (now about 1460 lines); its size and its two long functions (`init` and the one at the top) can be
   split now. The FM-1 worklet's `process` stays one function, for the render loop.
7. **From the architecture review of 2026-12-26:** checks for the messages of the other views (Rack, Faders, Arrangement,
   clips); the shared audio modules out of `src/webview/` (the engine page imports them); one `applyEdits`
   (`src/extension/textEdits.ts`) in place of the copies in the host files; the color literals of
   `src/webview/tutorial.ts` and `src/mixer/cables.ts` as tokens; the smoke suite in CI on one system, once the list in
   `scripts/known-failures.mjs` is short; a page policy that keeps a song from sending to any address (`connect-src` is
   open because songs load samples from anywhere).

Docs:

8. **Refresh `doc/USERMANUAL.md`** (asked on 2026-12-02): it lags behind what 0.8.0 does. Walk it against the
   features of 0.8.0 (the four views, clips, the Rack, the clip editors, automation, the guided tour, the settings
   added by the performance waves) and fix or add what changed; its screenshots come from the integration test's
   `docShots` step.
9. **Rewrite `doc/ARCHITECTURE.md` from scratch, much shorter** (asked on 2026-12-02): about 4000 lines, partly out
    of date, and hard for a person to read. Keep how each shipped part works and the measured platform facts; move
    history and the long measurement logs out (git, `doc/PERFORMANCE.md`); one short section per part, a map of the
    parts first. The house rules for writing apply. Do it after the performance work, so the new parts go in once.

## 0.8.5 - not a release any more, its items go to the web page

The extension is frozen, so these wait for the web page and are planned again after its beta. Item 1 goes first, as
`doc/NEW_FEATURES.md` section 23.

The clip and Arrangement model the corpus calls for, set by the maintainer on 2026-12-03 as its own release so it is
tested apart from the shared engine (now 0.10.0), and on 2026-12-04 the features that were planned for 0.8.1. Grouped
by what they share, so each group is designed once.

1. **The model from the corpus.** The corpus run (`doc/CORPUS.md`; `pnpm test:corpus`, `scripts/test-corpus.mjs`,
   step `corpus` of `src/test/m0.ts`; the adapted songs (188) and the technique songs (25) in `src/test/corpus/`, the
   template as control group) and a first build of the model are on this branch ("Parts and clips in other authors'
   forms" in `doc/ARCHITECTURE.md`). The maintainer's choices left are listed at the end of `doc/CORPUS.md`. The
   model: keep the author's form and edit only, and surgically, when the user acts in one of our tools; stack
   members are parts; the effects after a stack's closing `)` are bus effects, shown as a parent box in the Faders
   view; no read-only mode: a song without `arrange` shows every part for its whole length, an endless Arrangement
   fading out to the right, and the first cut or insert adds an `arrange` (or a mask, setting
   `strdltn.arrangementStyle`). Still open: a Rack per stack member, a clip editor on a member or an array clip, `@`
   and `/` inside `< >` in `parseMini`, sections from named constants. The demo song may be rewritten in the
   majority technique if the results show one. On top of the model, the Arrangement features of section 9: a
   selection of several clips or a time range, a section's edge in the ruler, editing songs with `part(LIST)`. The
   launch quantization chooser is built in 0.8.0 (the Quantization menu of Music Controls).
2. **One picture for any mini-notation string** (`doc/NEW_FEATURES.md` section 15, spike MN1 first): drawn from
   upstream's query and parse tree, edits only where the text edit is exact, the leaf by context. It is the base of
   the Rack's Sound card (the `s` card as "Sound" with a select, layers and "Arrange"; a basic waveform such as
   `s("sawtooth")` drawn as a one-operator synth with its shape and name, any other named synth or sample as its name
   only) and of the folded Rack (calls
   as spaced, colored blocks with their knobs inside).
3. **Routing as cables:** `orbit()` as a jack in the Rack (a plug hole with an animated cable to the Rack of the orbit
   it sends to; a drag writes `.orbit()`), with the Faders' jack and cable taken out into `src/ui/` first, one copy
   for both views; the bus effects of item 1 use the same pieces.
4. **Clip editors and MIDI clips** (`doc/NEW_FEATURES.md` section 10, "Line actions" below): recording into the piano
   roll, per-step drum velocity, a note held across a bar line, the ring inside the Euclid card, a take as a new
   variation, the Visual Breakbeat Slicer, groove; CCs in the `.mid` file, monitoring a keyboard while recording, a
   metronome in the count-in, loop recording.
5. **MIDI and audio files dropped into a song** (`doc/NEW_FEATURES.md` section 16, spike D1 first: does a file
   dragged from the Explorer or the OS reach a webview): a `.mid` makes one `$name:` line per instrument (notes as
   mini-notation, `.s("sine")`, drums as General MIDI names; method from `eventsToMini` of the sibling project
   `m4l-gugelhupf`, written again under `src/shared/`); a `.wav` is copied into `samples/` and played as a clip.
6. **Automation** (section 9): code snapshots of mute and solo, count-in, draw mode. Spike A1 first.
7. **The performance check as a page of its own** (the maintainer's check PC1 on the Linux PC, 2026-12-04: the modal
   is hard to read and the multi-line rows are confusing; asked: rendered rows with colors, not text). A webview page
   like the other views, opened by `strdltn: Performance check` in an editor tab (later also in the settings window
   of 0.9.0, `doc/NEW_FEATURES.md` section 19), built from the components in `src/ui/` and the tokens in
   `src/shared/tokens.css` (our views use no React; the maintainer asked for "React components", read as components
   of their own). One row per measure: a colored mark (ok, ko, wr, in, --), the label, the value; a row with a fix
   unfolds to the "why" in plain words. Only the commands to paste into a terminal are text: in a monospace block
   on a dark background, each with its own Copy button. A Copy button for the whole report as plain text stays (the
   text of today's modal, from the same rows). The rows keep coming from `checkRows` in
   `src/shared/performanceCheck.ts`, so the page, the copied text and Diagnostics cannot disagree.
8. **Smaller pieces**, each on its own: the LFO drawer from the editor's inline slider, the Devices knobs and a Rack
   knob; a scale picked by key from the notes, and the octave of a part that follows `SCALE`; the Faders view's fold
   arrow folding the code; map mode on firmware knobs; MIDI learn on M and S, the MIDI mappings in the UI, and a note in the Library's empty MIDI category in a Codespace ("MIDI" below);
   keybindings in the Strudel editor that follow VS Code's ("Keybindings" below); firmware runtime transport sync on
   SLOOP and `.vp()` in a render (section 5).
9. **Native editor feedback (M2):** note highlighting through decorations, sliders in the stage with write-back, one
   undo history.

Dropped in this replanning: Drum Rack pads with a MIDI note map, built in 0.8.0 as `// @pads`.

## 0.9.0 - planned

strdltn as a web page, beside the VS Code extension and from the same code (decided on 2026-12-27; design, spikes and work
packages in `doc/NEW_FEATURES.md` section 22). It starts after 0.8.0 is merged.

1. **The web page** (`DAW-7`): our own page with the sound in it, the views as they are, and the host classes in a Web
   Worker. The host classes move from the `vscode` API to a model of our own (`Song`, `Project`, `Views`...), with VS Code
   behind a thin adapter, because the page is expected to be the main product. Supported on desktop Chrome and Edge, iPads
   and Android tablets. First the spikes WEB1 (the sound with everything in one tab) and WEB2 (the same on real tablets), then WP1 to WP7 as a public beta. Share links, MIDI, settings and touch
   complete 0.9.0.

2. **The engine in a top-level page** (`DAW-7` widened, asked by the maintainer on 2026-12-03; design in
   `doc/NEW_FEATURES.md` section 11). The sound of a song runs in a page that is not an iframe, so Chromium gives its
   audio thread real-time priority by itself, on every OS. The priority helper of 0.8.0 does that on Windows only.
   Same messages as the shared engine of 0.10.0 (one engine, the views as mirrors), so the two are one design:
   build the transport here, put the shared engine on it later. Spike E6 is answered: VS Code's integrated browser is a top-level page
   ("Integrated browser as the engine's page" in `doc/ARCHITECTURE.md`), so the page goes there first. Spike E7 is
   for the fallback only (VS Code for the Web, a VS Code without the integrated browser).
   Stages 1 to 3 are built and merged into this branch, behind `strdltn.experimental.engineHost` (default
   `webview`): the page, its server and the transport, Play, Stop, live edits, song switch, samples, the page's clock
   for the webview and the views, the moves of a playing song (seek, launches, sliders, limiter, previews, MIDI in
   and out), the firmwares, the meters, the spectrum and Code on stage ("Engine page" in `doc/ARCHITECTURE.md`, checks
   EP1-EP22). Stage 4 and the gaps are built on `feature/engine-page-stage4` (checks EP23-EP30): the page is complete
   as the shared engine and stays gated; when it becomes the default is the maintainer's call (below).

3. **Stage window** (asked on 2026-12-04; design in `doc/NEW_FEATURES.md` section 18). The engine page is the stage:
   visuals, and a read-only copy of the code that follows the coder. Two switches in the library view, "Visuals in
   editor" and "Code on stage", give the four combinations. Both are built (stages 2 and 3); what is left is the
   known limit of section 18 (a toast or menu over the stage holds its picture).

4. **Settings window** (asked on 2026-12-04; design in `doc/NEW_FEATURES.md` section 19). A gear in the library view
   opens a page with every setting of the extension, made from `package.json`. Stage 3 is built, so it can start.

5. **One MIDI interface with two back ends** (asked by the maintainer on 2026-12-02; in 0.9.0 because the web
   page needs it): the native binding (`@julusian/midi`, a binary in the vsix, notes sent through the extension
   host) is not wanted in the long run, and a standalone app must be able to use WebMIDI without a rewrite. Today
   the code talks to `MidiBridge`
   (`src/extension/midi.ts`) and its worker directly. To do: one interface in `src/shared/` for everything the rest
   of the code needs from MIDI (list ports and hear them change, send a timed message, receive input, SysEx for the
   FM-1 flasher), with the native binding as its first back end and WebMIDI as a second one that runs in a page.
   Callers (the engine page, the Rack's MIDI button, knob learn, the Browser's hardware preview, the flasher) use
   only the interface. Nothing changes for a song: `.midi()` stays upstream's. WebMIDI does not work in a VS Code
   webview (measured on 1.130, "WebMIDI in the webview" in the drawer), so inside VS Code the native back end stays
   until that changes: spike M1 checks 1.148 and the web build.

## 0.10.0 - planned

Set by the maintainer on 2026-12-03, in this order:

- **Engine replacement** (set for 0.10.0 by the maintainer on 2026-12-03 as "experimental `supradough` support";
  research in `doc/NEW_FEATURES.md` section 17): an engine that renders every voice in one AudioWorklet, as an
  engine to opt into. One synth on the audio thread could cost less than a chain of audio nodes per note and keep a
  busy page from making the music stutter (expected from the performance study, not measured). Upstream deleted
  supradough on 2026-10-15; its successor is `dough-synth` (WASM), wired by `@strudel/dough`, not on npm yet. Which
  engine is a decision for the maintainer (below). The checklist G1-G17 says what any replacement must have for our
  songs, meters and firmware host. Background under "A native engine" in "Later".
- **One engine that keeps playing across a mode switch** (`DAW-6`): no longer waits for the engine replacement. The
  shared engine is the engine page (decided on 2026-12-04), built behind `strdltn.experimental.engineHost`, where a
  song now plays on across the switch; when it becomes the default is the maintainer's call. The webview prototype
  is parked indefinitely. Without an integrated browser the songs keep one engine per tab, one song in one engine at
  a time, and a switch stops the sound.

## 1.0.0 - planned

Moved here from 0.9.0 by the maintainer on 2026-12-27, to make room for the web page:

- **DJ** (`DAW-8`, design in `doc/NEW_FEATURES.md` section 8): a Decks view with two decks, Sync and nudge, crossfader,
  3-band kill EQ and filter, beat-repeat pads, and Split-Mono Cue (master left, cue right on headphones). Spikes J1, J2
  and J4 first (see "Spikes"). The sound card output picker is blocked in a webview (spike S6, "Sound card" below);
  Split-Mono Cue is the way around it. Two decks were planned on the shared engine, now in 0.10.0: whether the decks wait
  for it or start as two engines is decided when DJ starts.
- **Ableton Push as a controller** ("Ableton Push" below).
- **Import sample packs** from the file system ("Importing sample packs" below).
- **Wave editor** on AudioMass ("Wave editor" below).
- **Import from Ableton Live sets** (asked on 2026-12-03, no design yet): a Rack from the device chain of a Live
  track, and a Session from a Live set's clips and scenes (`.als`, gzipped XML). Each Live device maps to the
  Strudel calls nearest to it, and what has no Strudel form is left out and listed; the result is plain code
  (golden rule). First step: a spike on a few real `.als` files of the maintainer, what is in them and what maps.

## Later - not scheduled

- **A device for `K`, the modular synth** (asked by the maintainer on 2026-12-27, for a version after 1.0 at the earliest). `K()`
  builds a graph of modules with Kabelsalat's functions, so a row of knobs says nothing about it: it needs a device larger than
  the others, with each module as a box, its inputs and outputs as jacks and a cable per connection. Open: whether the page can
  read the graph from the code alone, and whether a cable pulled by hand can be written back as code. Not looked into.

- **Standalone app on Linux and macOS** (the zips of the release, `standalone/README.md`, "Packaged app"): built by
  `ci.yml` but not started on either system yet; the macOS app is signed ad hoc only, so Gatekeeper asks every user to
  open it anyway. To do: the checks SA6 to SA12 of `doc/PENDING-TESTING.md` on a Linux PC and a Mac, after the first
  tag that runs the job; an app icon; a Developer ID signature and notarization if the app stays.

- **`defaultOutput` becomes `onSchedule` upstream**, with the next `@strudel/*` update: Strudel main renamed the repl
  option (commit `4a0d9de664`, not on npm yet) and makes `defaultOutput` throw. Our hook in `init()` of
  `src/webview/main.ts` (the Mixer's pump meter and `chainMeters`) breaks then: rename it in the same change as that
  update. Read in the upstream commit list only, not in the code.

- **ASIO and a native audio output** (asked by the maintainer on 2026-12-04; read, nothing tried). Chromium has no
  ASIO: Web Audio plays through the system mixer (WASAPI shared on Windows), so ASIO can only come with the sound
  leaving Chromium. Two forms: (1) Chromium renders and a native process plays the samples through ASIO: the samples
  would cross the webview, the extension host and a native addon, adding latency and a new place to break, so worse
  than today (expected); (2) the engine itself runs outside Chromium, in a Node worker of the extension host, with a
  Web Audio implementation for Node (for example `node-web-audio-api`, Rust; whether it runs superdough's
  AudioWorklets and offers ASIO is not checked) or the WASM engine of 0.10.0 (`dough-synth`), and a native output
  (ASIO or WASAPI exclusive on Windows, CoreAudio, JACK or PipeWire). Gain: output latency of a few ms instead of
  40-50, and an audio thread the driver runs at high priority on every OS. It does not give a slow CPU more time:
  the breaks measured so far are CPU time in the renderer. Licenses: Steinberg's ASIO SDK is offered under GPLv3 or
  its own license, to check before any build. First step, if wanted: a spike of superdough on `node-web-audio-api`
  in a Node worker, playing `demo-vanilla.strudel`, measured like the engine page.

- **fm1-live built and bundled like MIDI** (asked by the maintainer on 2026-12-04). fm1-live (Joakim Eriksson, MIT,
  0.5.1) is still a download after a consent dialog. Same path as `strdltn-node-midi`: a fork under the maintainer's
  account with an `strdltn-` prefix (the maintainer creates it), a release workflow per platform with sums and
  attestations, an entry in `native.json`, the binaries in `dist/native/`, the download and its dialog removed, its
  license in `THIRD-PARTY-NOTICES.txt`. First: which platforms fm1-live builds for and how (read its repository).
- **Requirements in the README:** written on 2026-12-04 from what was measured and expected; update it when a platform
  is tried (Windows on ARM, macOS, the oldest VS Code that works) or when a slower machine is measured.

- **The priority helper on macOS** (spike, `scripts/macos-raise.sh`, written on 2026-12-05, not run on a Mac yet;
  `doc/NEW_FEATURES.md` section 21 has what is known and the sources). No script can raise the audio thread of a
  VS Code renderer: that needs its task port, refused without `get-task-allow`, also to root. The script reads every
  thread with its name and level (`proc_pidinfo`, no root) and does what is left, process-wide: `renice`,
  `taskpolicy -B`, App Nap and Low Power Mode off, with an undo. Next: the maintainer runs MAC1-MAC9 of
  `doc/PENDING-TESTING.md` on the Mac. Then wire what helps into the extension as on Linux and Windows: a thread
  readout for Diagnostics in `src/extension/threadSources.ts`, and a command with its undo in the performance check
  if a process-wide change measurably helps. The engine page stays the answer on macOS until the test says otherwise.
- **Linux performance helper, after its first test** (the first version is built, `doc/ARCHITECTURE.md` "Audio thread
  of the engine", "Linux"; beta6 found no renderer on Linux, fixed and not yet run there). Left: the maintainer's run of LX1-LX9 in
  `doc/PENDING-TESTING.md`, and what it finds. Open: whether rtkit accepts a renderer whose `/proc` entry is
  root-owned (the rtkit route is built, not tried); whether a Flatpak VS Code's renderers are visible at all (reported as
  "not possible" for now, as is a Snap, whose VS Code is a classic snap and might well work: guess, to check); whether
  Chromium's stream asks PipeWire for a larger buffer with `strdltn.engine.latency` `playback` (would make the
  forced quantum unneeded). A native Linux build of `strdltn-priority-helper` is not needed: `/proc`,
  `os.setPriority` and `chrt` cover it.
- **Performance check, after its first test** (`doc/ARCHITECTURE.md` "Performance check", PC1-PC5 in
  `doc/PENDING-TESTING.md`). Guesses to confirm: the underrun thresholds (0 ok, up to 2 a minute a warning); whether
  Windows 11's power mode slider should be read beside the plan; whether the modal's proportional font makes the rows
  hard to read (then a webview or a text document in place of the modal); inline audio widgets and Hydra as rows.
- **The bundled binaries on the platforms not tried yet** ("Native binaries" in `doc/ARCHITECTURE.md`). Only
  win32-x64 has run with real ports (the maintainer's PC). Not tried: win32-arm64; macOS, whose binaries carry only the
  linker's ad-hoc signature and are not notarized (as upstream's npm prebuilds; whether VS Code loads them on a Mac
  with Gatekeeper is to see); Linux with a real ALSA sequencer (CI runners have none, so RtMidi could not open it
  there). musl Linux has no binary: MIDI stays off there with one line in the output channel.
- **The output buffer on Linux and macOS** (`strdltn.engine.latency`, built, measured on Windows only): what each hint
  gives on slower hardware (LX9) and on a Mac, and whether the default `interactive` should differ per OS (for example `playback` on Linux).
- **A native engine (Rust or C compiled to WebAssembly), far future.** Asked by the maintainer on 2026-12-02 during
  the performance study. Not planned and nothing is built. First read of it, from the baseline of that day (playing
  `demo.strudel` costs 188% of one core): drawing is about 100 points of it and is canvas, WebGL and GPU work that a
  rewrite does not touch. The audio is about 60 points: superdough builds a chain of browser audio nodes per note,
  and one synth in a single AudioWorklet would be cheaper and could schedule notes on the audio thread, which is
  what keeps a busy page from making the music stutter. Upstream had that engine in JavaScript (`supradough`,
  deleted on 2026-10-15) and now builds it in C compiled to WASM (`dough-synth`; see "Engine replacement" in 0.10.0).
  The pattern engine (`@strudel/core`, with `fraction.js` at 16% of the page's main thread in the profile) could be
  faster in WebAssembly, but a song is JavaScript that calls it with
  its own functions, so every call would cross the boundary, and the song must still play on strudel.cc (the golden
  rule). A rewrite of ours would also be a fork, against "Strudel comes from upstream npm, pinned". So the order is:
  the measures of `doc/PERFORMANCE.md` first; then upstream's worklet engine as the engine (0.10.0, "Engine
  replacement"). Upstream is now writing a native engine itself, so a rewrite of ours is not needed; a contribution
  upstream is written by the maintainer (their `AGENTS.md` does not accept LLM-written code).
- **Our own build of Code-OSS** (asked by the maintainer on 2026-12-03). code-server (Coder), openvscode-server
  (Gitpod) and `code serve-web` serve VS Code from a container to a browser. Hosting alone does not fix the audio:
  extension webviews are still iframes in the workbench page. A build of our own could run the engine in the
  workbench's top-level page (web) or a hidden window of its own (desktop), on every OS, with only our extension
  and what it needs. The cost: a rebase on every monthly VS Code release, Open VSX instead of the Microsoft
  Marketplace (no Copilot, Pylance, Remote or Live Share), and installers, signing and updates of our own. To weigh
  against the engine in a top-level page (0.9.0) once its spikes are done.
- **Ideas** ("Noted for later" at the end).

## Decisions waiting for the maintainer

- **When the engine page becomes the default.** Decided on 2026-12-04: its implementation is finished in 0.8.0 behind
  the experimental setting, and the default stays the webview engines for now. Built since: Record, Render and
  Measure audio in the page, the Devices list on a song switch, a note in the inline audio widgets, the song kept
  playing across a mode switch, the fallback by the command's presence. The beta7 round on slower hardware
  (`doc/PERFORMANCE.md`, "Slower hardware, beta7") found Code - OSS 1.138 has the integrated browser, and the page played
  64 bars with 0 underruns in every variant against 33-60 glitch bars in the webview; our recommendation from it is to
  move the flip forward, at least on Linux. The maintainer's listen on 2026-12-05 turned that around: by ear, with
  Hydra and the editor's visuals off, the webview with the helper played cleanest and the page had small hiccups
  (`doc/PERFORMANCE.md`, "By ear, the laptop's speakers"), so no flip on the strength of that PC. Left before a flip: EP9 by ear on slower hardware, one measured run of
  `demo-vanilla.strudel` with Hydra on in the page, the page on macOS, and the dropped slots with the Faders on 2 E-cores
  (`doc/PERFORMANCE.md`). Then the flip itself is a default in
  `package.json` and the integration test run both ways (`doc/NEW_FEATURES.md` section 11).
- **Helper in browser mode** (bug, found 2026-12-05 on slower hardware): when the engine page takes over, the
  helper leaves the song's webview raised (main RR 7, audio RR 8, reverb RR 7), and the webview keeps a silent audio
  thread and its reverb threads running. It should lower the webview again, or not raise it, and the webview should
  close its AudioContext while the page plays.
- **Sample prefetch on by default?** (`strdltn.experimental.samplePrefetch`, `src/webview/samplePrefetch.ts`, off by
  default; check SP1): it halved the notes lost to loading ("Render-ahead and sample prefetch" in
  `doc/PERFORMANCE.md`) and cost nothing measurable. Our guess: yes, after a listen on the slow PC. Render-ahead
  itself is dropped and stays on the tag `archive/exp/render-ahead`.

- **Which engine for 0.10.0.** supradough is deleted upstream (its last npm release 1.2.4 lacks a filter fix);
  `dough-synth` with `@strudel/dough` is the candidate, not read yet: the maintainer reads it. Checklist and open
  questions for upstream in `doc/NEW_FEATURES.md` section 17.
- **A website of our own, with 0.8.0** (the maintainer, 2026-12-27): `website/`, one static page for www.strdltn.com with
  the links to the extension and "Available soon" for the browser version. Published to Cloudflare Pages, the domain stays
  at Scaleway (bought on 2026-12-27). Visits are counted by Cloudflare Web Analytics, switched on in the Pages project
  (Metrics); installs and downloads by the Marketplace and GitHub. `doc/ABOUT.md` stays as it is. Open: the Pages project, its DNS record, and new pictures after the device
  corrections. The browser version goes to the same address later, because songs kept in a browser belong to the address.
- **What the web page still needs decided:** its host and two addresses, where a song from a link may run, and the
  standalone app's future (`doc/NEW_FEATURES.md` section 22, "Decisions left").
- **Defaults of the two switches** "Visuals in editor" (`strdltn.visuals.inEditor`) and "Code on stage" (`strdltn.stage.showCode`), both built: both on is our guess
  (`doc/NEW_FEATURES.md` section 18).
- **Default of `strdltn.faders.cables`**, built: on is our guess, so the Faders look the same for anyone who does not
  touch the eye. The visuals now give way to the sound by themselves on underruns, which covers a slow PC either way.
- **Start the visuals lower on a slow PC?** The visuals' budget steps the pictures and meters down only after the output underran,
  so on a slow PC a few underruns are heard first (measured on 2 E-cores with the helper off, Faders shown: 817-1820
  against 4282-4684 before, 220-351 with the Faders hidden). Whether to start lower on a slow machine is open.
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
| MN1 | Mini-notation picture (0.8.5) | Does every event of a real string map to a word of it, do node spans built from events stay right for rests and `?`, and what does a 64-cycle query cost per edit? | Node, every string of `strdltn-template/` and its `reference/`, upstream `@strudel/mini` 1.2.6 | `doc/NEW_FEATURES.md` section 15 |
| AF1 | Arrangement form | Can one `const` used in several sections be one part: its meter, its mute, its Rack? | Node and the engine page, the five songs named in section 23 | `doc/NEW_FEATURES.md` section 23 |
| J1 | 1.0.0 | How closely do two webviews agree on time through `getOutputTimestamp()` and the wall clock? | Two engines click on every beat; compare wall times | "Decks" in `doc/ARCHITECTURE.md` |
| J2 | 1.0.0 | Can a deck's EQ, filter and fader chain sit between superdough's `destinationGain` and the destination and survive `reset()`? | In the webview with `demo.strudel` | "Decks" in `doc/ARCHITECTURE.md` |
| J4 | 1.0.0 | How close does Sync by tempo nudge align two downbeats, and how fast? | Two songs at 128 and 124 BPM, offset per bar | "Decks" in `doc/ARCHITECTURE.md` |
| A1 | Later | How long does an evaluation take, and can a recorded one apply ahead so it lands on its cycle? | Evaluate `demo.strudel` at known cycles, log the first event's cycle | "Recording" in `doc/ARCHITECTURE.md` |
| A2 | 0.8.0 test | Does automation playback sound smooth, and does a move land on its beat? | Record a gain and a filter sweep by hand, listen; read `leadMs` of `steps.automation` | "Automation" in `doc/ARCHITECTURE.md` |
| A3 | Later | Does a recording exported with `arrange()` match its playback? | Compare haps cycle by cycle | "Recording" in `doc/ARCHITECTURE.md` |
| E7 | 0.9.0 | How does an engine page in the user's browser hold up: a click per session, background tab throttling, how late the highlight and the scopes are when fed over a socket from the host? | A bare engine page served by the extension host, driven by `demo-vanilla.strudel` | "Engine" in `doc/ARCHITECTURE.md` |
| WEB1 | 0.9.0 | Does one browser tab carry the engine, the host and the views and sound as clean as strudel.cc? | A throwaway page in `.strdltn/tmp/web/`, on a quiet PC | "WEB1" in `doc/NEW_FEATURES.md` section 22 |
| WEB2 | 0.9.0 | Does it play and answer to touch on a real iPad and a real Android tablet? | The page of WEB1 over the local network | "WEB2" there |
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

Decided on 2026-11-29: publish on the VS Code Marketplace. Its homepage is `https://www.strdltn.com/` since 2026-12-27, so
the page has to be up before 0.8.0 is published. `package.json` has it as `homepage`, and `bugs` points at the GitHub issues.
The publisher is `alienmind`, so the extension id is `alienmind.strdltn`. What we learned from
code.visualstudio.com/api/working-with-extensions/publishing-extension on 2026-11-29:

- The Marketplace hosts the `.vsix`; no link to a GitHub build is needed. The `.vsix` on GitHub
  Releases stays for people who install by hand.
- The homepage is a plain link.
- The verified-publisher check mark is separate and later: it needs a domain that is not a
  subdomain (`strdltn.com`, not `www.`), a DNS TXT record, and 6 months on the Marketplace.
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
- **What fits our stack:** the pads, encoders and LEDs are MIDI and go through our MIDI bridge (the bundled
  `@julusian/midi`, `src/extension/midi.ts`) with no new native code. The Push 2 display is a USB bulk device (libusb),
  so drawing on it needs one more native module, built by a fork and bundled like MIDI, or is left out at first.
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
