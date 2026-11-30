# TODO

What is in flight, what is undecided, and what to try next. Finished work is deleted
from here.

## Versions

What each coming version holds. Released versions are in git tags and the GitHub releases; the sections below this table
hold the details.

| Version | State | What |
|---|---|---|
| 0.6.1 | Released | The walkthrough and FM-1 videos; see the tag `v0.6.1` |
| **0.7.0** | **Frozen, in test** (branch `feature/arrangement`, PR #18) | From editor to DAW: the song tab's four modes (Strudel, Text, Arrangement, Session) with Back and Forward, clips per part (`pickRestart`), the Rack (generic cards from upstream's reference plus a component library, MIDI out and in, map mode, firmware panels inside it), clip editors in a popup (piano roll, all-drum-parts step sequencer, clip tabs, scale lock), song data in the song (automation curves, macros, snapshots), part folding and tint, hover help and signature help, native downloads after consent, the demo and the video song in clip form. Nothing new goes in; the test pass is `doc/PENDING-TESTING.md` |
| 0.7.1 | Planned | The Rack component library in "Plan for 0.7.1" below (the Sampler first, reusing the Library's waveform), the guided tutorial (`doc/NEW_FEATURES.md` section 15), and the 0.7.0 leftovers the maintainer wants (pads in `// @pads`, CC badges, MIDI latency, a placeholder for firmware parts that have not played) |
| 0.8.0 | Planned | DJ: Batch D below (two decks, Sync and nudge, crossfader, isolator EQ, beat-repeat pads, Split-Mono Cue), spikes J1, J2, J4 first; designs in `doc/NEW_FEATURES.md` section 8 |
| Later | Not scheduled | Ableton Push as a controller ("Ableton Push as a controller" below), engine as one shared engine and as a browser page (DAW-6, DAW-7, spikes E1-E5), sample pack import, wave editor, the rest of the keybindings, publishing on Open VSX (needs the maintainer's token) |

## State

**`main` holds everything up through version 0.5.1 (PR #14 merged on 2026-11-26, `5b5fbf0`).**
The extension is [str]dltn Live[code]: id `alienmind.strdltn`, commands and settings
`strdltn.*`, cache `.strdltn/`, so it installs beside vstrudel without a clash.

Merged through 0.5.1:
- **0.2.0 - 0.5.0 (PRs #4 - #13):** Browser, Music Controls, Mixer with sidechain cables and
  level meters, Master strip, Devices view, desktop MIDI bridge (`@julusian/midi`), Record and
  Render to `.wav`/`.mp3`, MIDI knobs on sliders (`.knob(cc)`), showcase video, and PDF user
  manual.
- **0.5.1 (PR #14):** Unified `Plugins > FM-1 Synths` catalog (`Installed` / `Available`,
  custom repos, batch **Download all**, centered preloaded screens, `WASM`/`FWSC`/`MIDI`
  badges), native **`SHRUB (WASM)`** inside `VibeCore` (`s("vibefm1:shrub-wasm")`), real
  `.fwsc` support (`fm1-emu` AudioWorklet with overload guard & pruning + native `fm1-live`
  runner + Hardware MIDI profiles + gated experimental USB-MIDI SysEx flashing), unified
  4-pane Browser (Controls, Back/Forward history, Undo/Redo, single-click previews, full
  drag-to-insert), and aligned `M / S / C` line controls in both editors.

**Released: 0.6.1** (tag `v0.6.1`, the walkthrough and FM-1 videos on its release). **In flight: `feature/arrangement`**, version 0.7.0: Batch B and Batch C without DJ (the plan below), in a pull request for the maintainer to merge after his manual test pass (`doc/PENDING-TESTING.md`).
Focus for this batch: **low-hanging fruits and the visual UX/UI overhaul** (Batch A below)
without going deep into DAW/engine features yet. Detailed pending specs live in
`doc/NEW_FEATURES.md` (shrink it and consolidate into `doc/ARCHITECTURE.md` as each item
ships). Pending manual verification lives in `doc/PENDING-TESTING.md`.

---

### Batch A - Next Up: Low-Hanging Fruits & Visual UX/UI Overhaul (Active Focus)

No blocking spikes; mostly visual, layout, and ergonomic improvements in the existing views.

| Order | ID | What | Pointer |
|---|---|---|---|
| - | - | Batch A is done: `UX-12` and the rename of `template/` to `music/` (#19) shipped on `feat/ui-overhaul` on 2026-11-29 | - |

### Plan for 0.7.0 (branch `feature/arrangement`, decided by the maintainer on 2026-11-29)

Batch B whole, and Batch C whole except the DJ features, which move to a new Batch D. Built in this
order, each step with unit tests, new steps in the integration test (`src/test/m0.ts`), its manual
checks in `doc/PENDING-TESTING.md`, and its design moved from `doc/NEW_FEATURES.md` to
`doc/ARCHITECTURE.md` as it ships. The visual parts (arrangement, session grid, piano roll, step
sequencer) take Ableton Live as the model and keep our own look (`doc/ARCHITECTURE.md`, the visual
language of the Faders and Devices views).

| Step | ID | What |
|---|---|---|
| 1 | DAW-10 | Arrangement view and session grid, from the song's `arrange()` sections. Built read-only (timeline, Session grid, quantized scene launch, M/S): waits for the integration test and the manual checks A1-A8. Editing the song from the view and export to `arrange()` are left (`doc/NEW_FEATURES.md` section 9) |
| 2 | DAW-11 | Built: strdltn::Clip, a piano roll for melody parts and a step sequencer with an Euclid ring for drum parts, writing mini-notation ("Clip editors" in `doc/ARCHITECTURE.md`). Waits for the integration test (`steps.clips`) and the manual checks P1-P13. Left: recording, drum pads, per-step drum velocity (`doc/NEW_FEATURES.md` section 10) |
| 3 | 17, 18 | Built: Render to `.mid` of a song or one part, and recording MIDI (or the computer keyboard) into a clip with a count-in, replace or overdub ("MIDI clips" in `doc/ARCHITECTURE.md`). Waits for the integration test (`steps.midiClips`) and the manual checks R1-R10. Left: CCs in the file, monitoring, metronome, loop recording (`doc/NEW_FEATURES.md` section 10) |
| 4 | DAW-9 | Built: Record Automation of sliders, written into the song as `arrange()` curves in place of the slider (redesign step 8), override by hand and Re-enable, editable lanes in strdltn::Arrangement ("Automation" in `doc/ARCHITECTURE.md`). Waits for the integration test (`steps.automation`) and the manual checks U1-U10. Left: code snapshots and mute/solo, count-in, curved segments, draw mode (`doc/NEW_FEATURES.md` section 9) |
| 5 | DAW-5, UX-9 | Built: the LFO drawer on a fader's right-click, 8 macro knobs and 8 slider snapshots with Morph kept in the song (redesign step 8) ("LFO drawer", "Macros and snapshots" under "Mixer" in `doc/ARCHITECTURE.md`). Waits for the integration test (`steps.macros`) and the manual checks M5-1 and M5-8 to M5-12 (the MIDI strips went to the drawer; MIDI is in the Rack, step 4 of the redesign). Left: the LFO drawer from the editor's inline slider and the Devices knobs, the Codespaces note in the Library, MIDI learn on M and S |
| 6 | UX-4, 5, UX-6, 6d | 6a built: the sound hot-swap (Ctrl+Alt+H, Up/Down, Enter keeps, Esc reverts, one undo group), songs as files (`+` New Track, F2 rename, Reveal, Copy path, Delete to the trash) and Places (`strdltn.browser.folders`), and the firmware runtime (`.vp()`, Insert slider on a Devices knob, `.strdltn/firmware-store/`, `.midi("vibefm1:<id>")`, Clear firmware cache) ("Sound hot-swap", "Songs as files and Places", "Firmware runtime" in `doc/ARCHITECTURE.md`). Waits for the integration test (`steps.batchB`, `steps.firmwareCacheClear`) and the manual checks B1-B16. 6b built: the tutorial game, 20 stages in 5 chapters as `tutorial/<chapter>-<stage>.strudel`, a HUD in the Strudel editor with Verify (Ctrl+Alt+V), hints, score, streak and combo, the red wash until a pass, Web Audio sounds and Hardcore mode, played from Reference > Tutorial and the Welcome tab ("Tutorial game" in `doc/ARCHITECTURE.md`). Waits for the integration test (`steps.tutorial`) and the manual checks T1-T11 |
| 7 | UX-7, UX-8, 6b | Built: the Rack in the Devices view (cards of the selected part in the engine's order, knobs on sliders live and on numbers on mouse-up, Pin as slider, bypass as a `/* comment */`, reorder of pattern FX, `+ Add effect`), the filter curve with the part's live spectrum and draggable nodes, and `stack()` parts as group strips with member strips, M and S as `.hush()` ("Rack" under "Devices", "Stacks" under "Mixer" in `doc/ARCHITECTURE.md`). Waits for the integration test (`steps.rack`) and the manual checks X1-X14. Left: the LFO drawer from a Rack knob (`doc/NEW_FEATURES.md` section 10) |
| later | DAW-6, DAW-7, 10, 11, 14 | Engine architecture (spikes E1-E5 first), sample pack import, wave editor, the rest of the keybindings |

### Redesign after the maintainer's review of 0.7.0 (2026-11-30, in flight)

PR #18 stays open until this is built and tested again. The detailed plan, with the files to change, the open
questions and the risks, is `doc/NEW_FEATURES.md` section 13. Steps 0 to 10 are built, all for 0.7.0. The same
section holds the review of the branch that step 0 answered.

| Step | What | State |
|---|---|---|
| 1 | Rack layout: equal card height, knobs left of the curve, the curve follows a dragged knob, live scope, one Rack per selected part | Built on 2026-11-30, waits for X1, X3, X11, X15 to X18 |
| 2 | Euclid, Drum Rack and Notes cards as the first cards of the Rack; the step sequencer and piano roll expand into a large popup over the song tab while Devices keeps the Rack; the strdltn::Clip tabs go | Built on 2026-11-30 (left: the ring inside the Euclid card), waits for X19 to X23 and the P checks |
| 3 | strdltn::Session as its own tab, the mode switch goes, a cell click starts or stops one clip on the next bar | Built on 2026-11-30, waits for A5 to A11 |
| 4 | MIDI in and out from a MIDI button in the Rack, the MIDI mode of the Faders view goes, C button to map knobs | Built on 2026-11-30, waits for X24 to X30. Left: pads (`// @pads`), CC badges, map mode on faders and firmware knobs, the latency measure (`doc/NEW_FEATURES.md` step 4) |
| 5 | Clips edited in the Arrangement as in Live: select, double click to draw, copy, cut, paste, duplicate, move, resize, delete; several clips per part as an object of strings chosen by `"<A@4 B@8>".pickRestart(X)`, Session rows are the scenes with each part's clip of that scene in its row and unused clips below | Built on 2026-11-30 ("Clips of a part" in `doc/ARCHITECTURE.md`), waits for C1 to C15 and the integration test (`steps.partClips`). Left: a selection of several clips or a time range, a section's edge in the ruler, songs with `part(LIST)` stay read-only to the gestures (`doc/NEW_FEATURES.md` step 5) |
| 6 | Scale lock in the piano roll (`n("...").scale(...)` in place of `note(...)`) and the song's scale as `const SCALE` in Music Controls | Built on 2026-11-30 ("Scale lock and the song scale" in `doc/ARCHITECTURE.md`), waits for S1 to S8. Left: a scale picked by key from the notes, the octave of a part that follows `SCALE` |
| 7 | Parts in the code fold to one bar in their color (Strudel editor and native editor), and their lines get a subtle tint of it; Collapse and Expand in the title bar | Built on 2026-11-30 ("Parts as blocks" in `doc/ARCHITECTURE.md`), waits for W7 and W8. Left: the Faders view's fold arrow folding the code, the setting in the Strudel editor, the contrast measure |
| 8 | Song data back into the code (the golden rule): automation as `arrange()` curves in place of the slider, macros as slider constants with `.range()`, snapshots as `// @snapshot` comments; no `<song>.arrangement.json`, no `songs` in `strdltn.index.json` | Built on 2026-11-30 ("Automation" and "Macros and snapshots" in `doc/ARCHITECTURE.md`), waits for U1 to U10 and M5-10 to M5-12. MIDI device strips added by hand go with step 4 |
| 9 | The song's central viewport: Strudel, Text, Arrangement and Session as modes of the song's tab, buttons in its title bar, Back and Forward, Live's keys, a popup of a clip's code on a double click | Built on 2026-11-30 ("Central viewport" in `doc/ARCHITECTURE.md`), waits for W1 to W6 |
| 10 | The strdltn::Arrangement and strdltn::Session tabs of the bottom panel go: they duplicated the song tab's modes. Render .mid moves to the song tab's title bar in those modes | Built on 2026-11-30, waits for A1, A5, A7, R5 |
| 11 | The Rack follows upstream: a call with no component is a generic card with a control per argument from upstream's reference, the specialized cards are components named after their method, a drum part is a Sequence and a Drum Rack, a card shows its calls and its help over the title; a Rack and a firmware panel fold to a slice | Built on 2026-11-30 ("Rack" and "Devices" in `doc/ARCHITECTURE.md`), waits for D1, X1, X11, X16, X19, X20, X27, X31, X34 to X37 |

Nothing waits for the maintainer: "Disabling part of a line" was agreed on 2026-11-30.

Left from step 0 (built on 2026-11-30): move the command registrations out of `activate()`, each to the view that owns
it (one function holding 47 locals is not an improvement); replace the color literals of `mixer.css` and
`browser.css` by tokens when they are next touched; fix the 60 size warnings of `pnpm lint` file by file as files are
touched; `noUncheckedIndexedAccess` (599 type errors today) after that.

### Plan for 0.7.1 (decided by the maintainer on 2026-11-30)

Besides the components below: the guided tutorial, a tour of Strudel code through our views with callouts that wait
for the right code or the right click (`doc/NEW_FEATURES.md` section 15). The maintainer asked for it on 2026-11-30.

0.7.0's scope is frozen: what is built goes through the test pass, nothing new is added. 0.7.1 builds the Rack's component
library out of the ideas of `doc/NEW_FEATURES.md` section 14, in this order. Each is one component named after its method
(`doc/ARCHITECTURE.md` "Rack", "Adding a component"), with unit tests, a probe screenshot and an X check.

| Order | Component | What | Why first |
|---|---|---|---|
| 1 | `begin` (Sampler) | Reuse the Library's waveform (`src/browser/waveform.ts`): its pure part (peaks, `.begin().end()` text) to `src/shared/`, the widget to `src/ui/` with an injected decoder, the Browser unchanged; a Rack card for begin, end, loop, loopBegin, loopEnd, speed, clip, cut with the part's sample and draggable handles that write the code | Reuses a piece that exists; samples are in most songs |
| 2 | Shared drawings | An envelope curve, a wave picture, a transfer curve and a cycle/beat strip in `src/ui/`, used by the components below | Every later component needs one of them |
| 3 | `adsr` curve | The envelope drawn above its knobs, corners draggable; the same curve in the filter's `lpenv` | Most-used card |
| 4 | `sine` (modulated values) | A signal as an argument (`sine.range(...)`, `perlin`, `rand`) drawn as a small LFO with its band on the knob's arc, in place of "modulated"; shared with the Faders' LFO drawer | Today a modulated value is a dead knob |
| 5 | `chord`, `scale` | The chord of each bar and its voicing on a small keyboard; the scale's notes lit on a keyboard, the song's `SCALE` when followed | Harmony is invisible in the Rack today |
| 6 | `degradeBy`, `every` | Chance per step (sometimes, often, rarely...) and the cycles where a conditional function applies (every, firstOf, within, chunk) | Elektron-style trig conditions, very Strudel |
| 7 | `arp`, `off` | Arpeggiator mode as note-order pictures; note echoes drawn offset | Live MIDI effects players know |
| 8 | `compressor`, `duck` | Transfer curve with threshold and knee; the sidechain pump over a beat | Dynamics are guesswork today |
| 9 | `shape` (saturator), `crush` | Waveshaping curve of the type (shape, distort, soft, hard, fold...); stair-step for crush and coarse | Live's Saturator and Redux |
| 10 | `swing`, `fast`, `struct` | Groove grid, repeat/stretch bar, mask row | Rhythm cards |
| 11 | `delay`, `room` drawings | Echo taps on a beat grid; reverb tail | Upgrade of built cards |
| 2b | Step sequencer rows with their own length, rate, direction and swing | Drag on a row's squares to set its last step: the row becomes a polymeter `{bd ~ bd ~ ~}%16` inside the string, so rows of different lengths make polyrhythms; a Rate per row (`%8`, `%16`, `%32`); Direction forward or reverse in place, ping-pong and random and a Swing per row by splitting that row out as `stack("...", "...".rev())` (only when chosen). As in Ableton Live's step sequencer with per-lane Steps, Rate, Dir and Swing | The maintainer loves the step sequencer; polyrhythms in one gesture |
| 12 | `fmi`, `wt`, `detune`, `penv`, `pan`, `orbit`, `midi` CCs, `_spectrum` | The rest of section 14 | As time allows |

Also for 0.7.1: the leftovers of 0.7.0 in "Left" notes of `doc/ARCHITECTURE.md` (pads in `// @pads`, CC badges in map mode,
MIDI latency measure, a placeholder panel for firmware parts that have not played), if the maintainer wants them.

### Ableton Push as a controller (later, not scheduled)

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

### Batch B - Interactive Tools & Browser Power Features

| ID | What | Pointer |
|---|---|---|
| UX-6 (Runtime) | **Firmware runtime, remainder**: `.vp()`, the store, `.midi("vibefm1:...")` and the cache clear are built (0.7.0 step 6a); left: transport sync on SLOOP, `.vp()` in a render | `doc/NEW_FEATURES.md` section 5 |

### Batch C - MIDI, Automation, Arrangement & Sequencing (everything but DJ)

| ID | What | State / Pointer |
|---|---|---|
| DAW-10 | **Arrangement View & Live Session Clip Matrix (Phase 10), remainder**: the read-only view is built ("Arrangement view" in `doc/ARCHITECTURE.md`); left: editing clips and sections from the view, `*.arrangement.json` lanes, export to `arrange()`, launch quantization chooser | `doc/NEW_FEATURES.md` section 9 |
| DAW-11 | **Advanced Sequencing (Phase 11), remainder**: the piano roll, step sequencer and Euclid ring are built (a popup over the song tab), and the LFO drawer on the faders (0.7.0 step 5); left: recording into the piano roll, Drum Rack pads with a MIDI note map, per-step drum velocity, Visual Breakbeat Slicer, chords/arp, groove, echo, the LFO drawer from the editor's inline slider and the Devices knobs | `doc/NEW_FEATURES.md` section 10 and "Line actions: melody and drums" below |
| DAW-9 | **Performance & Automation Recording (Phase 9), remainder**: slider automation is built (0.7.0 step 4, in the song since step 8); left: code snapshots, mute/solo and deck controls, count-in, curve shapes and draw mode | Spike A1 for code snapshots. `doc/NEW_FEATURES.md` section 9 |
| 17, 18 | **MIDI clips, remainder**: Render to `.mid` and recording into a clip are built (0.7.0 step 3); left: CCs in the file, monitoring a keyboard while recording, a metronome in the count-in, loop recording and takes as variations | `doc/NEW_FEATURES.md` section 10 |
| DAW-5 | **MIDI in Mixer (Phase 5), remainder**: MIDI routing moved from the Faders view to the MIDI button of the Rack (redesign step 4); left: the Codespaces note in the Library's MIDI category, MIDI learn on M and S | `doc/NEW_FEATURES.md` section 7 and "MIDI (remaining)" below |
| DAW-6 | **One Shared Engine in the Browser (Phase 6)**: shared `AudioContext` in Browser + Web Worker scheduler (audio across editor switches, unlocks Stage dock/float) | Spikes E1, E2, E4, E5 first. `doc/NEW_FEATURES.md` section 11 |
| DAW-7 | **Engine as a Browser Page (Phase 7)**: local/forwarded browser engine over WebSocket for Codespaces WebMIDI | Spike E3 first. `doc/NEW_FEATURES.md` section 11 |
| 10 | **Import sample packs from file system**: drag OS files/folders, `patchbay` classification rules | Not designed. See "Importing sample packs" below |
| 11 | **Wave editor panel**: built on `github:alienmind/AudioMass#strdltn-1` | Not designed. See "Wave editor" below |
| 14 | **Strudel editor keybindings**: Ctrl+H, Ctrl+D, Ctrl+Shift+L built; CodeMirror-owned defaults still ignore rebindings | Partial. See "Keybindings in the Strudel editor" below |

### Batch D - DJ (0.8.0)

| ID | What | State / Pointer |
|---|---|---|
| DAW-8 | **DJ Two-Deck Performance Suite + Split-Mono Headphone Cueing (Phase 8)**: `[ DECKS ]` view, twin decks, Sync/nudge, crossfader, 3-band kill-isolator EQ, filter, beat-repeat pads, Split-Mono Cue (`L=Master / R=Cue`) | Spikes J1, J2, J4 first. `doc/NEW_FEATURES.md` section 8 |
| 2 | **Sound card output picker**: blocked in VS Code webview (Spike S6); use Windows per-app output, Split-Mono Cue (`DAW-8`), or `DAW-7` | Blocked in webview (S6). See "Sound card" below |

## Next: test by hand

The live manual testing checklist now lives in `doc/PENDING-TESTING.md` so multiple features
can be batched into a single test run. Update it on every feature change and remove items once
verified.

`pnpm test:quick` passed on 2026-11-25 before the last small change (the tree unfolding for a
filter set by a command): every Browser step showed Contents alone, FM-1 Synths > Installed 1
row, > Available 50, 52 pictures made, none failed. Three runs after that change did not
finish: the test window of VS Code closed itself (exit code 0, no error from the extension),
once in the middle of the Mixer steps, twice within seconds of starting. Not explained yet;
`pnpm test:vscode` is still to run.

## Open leads

### Integration test

A lead, not a known bug. On 2026-11-21 the typing cases of the integration test
started to fail now and then, a different case each time, after about 8 runs in a row
with none: 3 of 4 runs had one failure.

| Run | Case | What was wrong | Editor same as document |
|---|---|---|---|
| 1 | `typingWhileAFaderMoves`, `\r\n` song | One extra line break at the end of the file | Yes |
| 2 | `typingWhileTheHostEdits`, `\n` song | The line the test writes from the host is missing | Yes |
| 3 | `undo`, `\n` song | Ctrl+Z after typing `zz` did nothing | Yes |
| 4 (2026-11-22, `feat/open-snippets`) | `undo`, `\r\n` song | The same: `zz` still there after Ctrl+Z | Yes |

Editor and document always agreed, so it is not the text sync. The test now records
whether VS Code took the host's edit; in run 3 it did. What changed just before:
the Mixer is revealed when a song starts (`Place.reveal`), Play/Stop and BPM (now in
Music Controls), and Results opens by itself. Next step: run `pnpm test:quick` a few times with
the reveal on play switched off, and a few with it on, to see whether the failures follow
it.

## Decisions waiting for the maintainer

Only genuinely open decisions live here. Decided and shipped items are deleted and recorded in
`doc/ARCHITECTURE.md` or turned into concrete tasks in `doc/NEW_FEATURES.md`.

- **The tutorial game beside the guided tutorial:** keep the 0.7.0 game (20 code-only stages) as practice after the
  tour, or fold its stages into the tour. Meanwhile: the tour reuses the game's checks and the game stays.
- **Firmware parts that have not played:** a grey placeholder panel in Devices, or nothing as now.
- **Open VSX:** publish there too, for Code OSS and VSCodium (needs an Open VSX token).

| # | Question | What we do meanwhile |
|---|---|---|

## Marketplace publishing

Decided (maintainer, 2026-11-29): publish on the VS Code Marketplace, with
`https://www.alienmind.eu/strdltn/` (the page built from `doc/ABOUT.md`) as the homepage.
`package.json` has it as `homepage`, and `bugs` points at the GitHub issues. What we learned from
code.visualstudio.com/api/working-with-extensions/publishing-extension on 2026-11-29:

- The Marketplace hosts the `.vsix`; no link to a GitHub build is needed. The `.vsix` on GitHub
  Releases stays for people who install by hand.
- The homepage is a plain link. It answers HEAD with 200 (checked).
- The verified-publisher check mark is separate and later: it needs a domain that is not a
  subdomain (`alienmind.eu`, not `www.`), a DNS TXT record, and 6 months on the Marketplace.
- Azure DevOps global PATs are retired on 2026-12-01. The release workflow publishes with
  `VSCE_PAT`; it moves to GitHub Actions trusted publishing (`vsce publish` with OIDC), set up
  on the publisher's page.

Trusted publishing replaces the token (a personal access token did not work for the maintainer,
2026-11-29): `ci.yml` publishes with `vsce publish --oidc`. Left for the maintainer: the policy on
the publisher page (owner `alienmind`, repository `strdltn`, workflow `ci.yml`, no environment).
Before that, from the older notes: the publisher exists (`alienmind`, set in `package.json` on
2026-11-29, so the extension id is `alienmind.strdltn`); set up trusted publishing for
`alienmind/strdltn`; say when to switch the workflow to it. Releases stay the maintainer's call.

## MIDI (remaining)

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

## Line actions: melody and drums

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

## Keybindings in the Strudel editor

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

## Open design questions

**Sound across a mode switch.** Each webview has its own engine, so a switch stops the
sound. Upstream `StrudelMirror` keeps editor, scheduler and drawing in one page, which
makes a separate engine webview costly: highlighting and scopes need the haps and the
analyser data where the editor is. Options to try:
1. Accept the gap and restart playback in the new webview at the same cycle position.
2. One long-lived panel that holds the engine and is moved or shown differently, instead
   of two webview kinds.
3. A separate hidden engine webview, with the editor webview running a silent copy of
   the pattern for visuals.

A new webview also needs a new click before it may play. Option 1 would show the
overlay on every switch. That counts against it.

**How `lib/` is reused.** Today a snippet is pasted. Strudel has no module system for
local files. A second way to reuse code would be a prelude that evaluates the
`function` snippets before the song, so that their functions are global.

**Where the template lives.** It is the folder `music/` in this repo for now, so F5
and the test have something to open. It should become its own GitHub template repo
before M5. `music/.devcontainer/` is already written for that.

## Publishing

Decided: music projects get the extension from the VS Code Marketplace. The pipeline
already has the publish step. It does nothing until the repository has a `VSCE_PAT`
secret. What is left, in order:

1. Done: the publisher is `alienmind` and `package.json` says so (2026-11-29). The extension
   id is `alienmind.strdltn`, also written in `src/test/m0.ts`, the video drivers and
   `music/strdltn.code-profile`. 0.6.0 is published by hand from a local build with it; the
   GitHub release of 0.6.0 still has `strdltn.strdltn`, and 0.6.1 will be the first release with it.
2. A token for the publisher.
3. Add the token to the GitHub repository as the secret `VSCE_PAT`.
4. Tag a release. The pipeline publishes it.
5. Change the three devcontainer files to install by id
   (`customizations.vscode.extensions`) and drop the `.vsix` download.

Until then the devcontainers install the `.vsix` from a GitHub release. Open VSX is not
planned yet.

## Open questions

- Does a real key press in the native editor count as a click for the stage? A command
  sent by the test does not.
- Does the scheduler keep exact time in a hidden tab? The test only saw that it kept
  running.
- Does a second install of the same version leave the old side bar title and icon in a
  running window, and does a version of its own cure it? Seen once, not confirmed.
- Does the pack cache work in Codespaces, where the workspace is remote?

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
- The Songs of the Browser have no button to create/rename/delete a song (`#5`).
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

## Milestones

| Milestone | Content |
|---|---|
| M2 | Native mode feedback: note highlighting through decorations, sliders in the stage with write-back, one undo history |

## Spikes to run

Each spike answers one question. Do it under `tmp/`, write the answer where the last
column says, then delete the spike. None of these is started unless it says so.

| # | Question | How | Record | Write the answer in |
|---|---|---|---|---|
| S1 | How fast does a small model run in the webview on the maintainer's machine, on the GPU and on the CPU? | Load one model with transformers.js in the webview through `pnpm test:vscode`. Run it once with WebGPU and once with WebAssembly. Start with Gemma 3 270M, then 1B, then a code model (CodeGemma 2B or Qwen2.5-Coder 1.5B) | Tokens per second, time to the first token, memory, size of the download, and whether our Content Security Policy needs a new rule | "Measured" in `doc/ARCHITECTURE.md`, and "Which model" below |
| S2 | Can the weights be served from `.strdltn/tmp/models/` through `asWebviewUri`, or does the runtime insist on its own download? | Same spike as S1, with the files fetched by the extension host first | Works or not, and what had to be configured | "Local model" below |
| S3 | Does a completion extension with a local server complete `.strudel` files? | Install llama.cpp (or Ollama) on the host and `llama.vscode` (or Continue) in the test profile. Type in a `.strudel` file in the native editor | Whether it offers anything, whether it needs `.strudel` mapped to JavaScript, tokens per second on the CPU | "Completion from another extension" below |
| S4 | Do local reference files change what stock completion offers? | With Copilot on, type the start of a rare function in a `.strudel` file, first without and then with a reference file open in another tab, then with it only on disk | What was offered in each of the three cases | "Strudel's documentation as local examples" below |
| S7 | Does the pack cache work in Codespaces? | Open a song with `samples('github:eddyflux/crate')` in a Codespace | Whether the files arrive in `.strdltn/cache/` and play from there | "Measured" in `doc/ARCHITECTURE.md` |
| J1 | How closely do two webviews agree on time through `getOutputTimestamp()` and the wall clock? | Two engines play clicks on every beat; compare reported wall times | Offset in ms (gates DAW-8 Two Decks) | "Decks" in `doc/ARCHITECTURE.md` |
| J2 | Can the deck EQ/filter/fader chain sit between superdough's `destinationGain` and destination and survive `reset()`? | In webview with `demo.strudel` | Works across `reset()` (gates DAW-8) | "Decks" in `doc/ARCHITECTURE.md` |
| J4 | How close does Sync by tempo nudge align two downbeats, and how fast? | Two songs at 128 and 124 BPM, Sync, log offset per bar | Offset per bar (bar is 5 ms, gates DAW-8) | "Decks" in `doc/ARCHITECTURE.md` |
| A1 | How long does an evaluation take, and can a recorded one apply ahead so it lands on its cycle? | `demo.strudel`: evaluate at known cycles, log first event cycle | Lead time ms (gates DAW-9 Recording) | "Recording" in `doc/ARCHITECTURE.md` |
| A2 | Does automation playback sound smooth, and does a move land on the beat it was made on? | Record a gain sweep and a filter sweep by hand on `demo.strudel`, play back, listen; read `leadMs` of `steps.automation` | By ear, and the lead measured (the rate is known: one value per frame, thinned to 50 a second) | "Automation" in `doc/ARCHITECTURE.md` |
| A3 | Does a recording exported with `arrange()` and value patterns match its playback? | Export short recording, compare haps cycle by cycle | Parity check (gates DAW-10 export) | "Recording" in `doc/ARCHITECTURE.md` |
| E1 | Does a webview view with `retainContextWhenHidden` keep playing and keep timers when hidden? | Play in Browser, switch to Explorer, log scheduler tick times | Drift/throttling (gates DAW-6) | "Engine" in `doc/ARCHITECTURE.md` |
| E2 | Can the editor highlight and draw from events sent by another webview? | Feed engine events to a silent `StrudelMirror` | Works or not (gates DAW-6) | "Engine" in `doc/ARCHITECTURE.md` |
| E3 | Does the engine page work in a normal browser from a forwarded port with WebMIDI? | Serve `dist/` from host, open in Chrome desktop + Codespace | Works or not (gates DAW-7) | "Engine" in `doc/ARCHITECTURE.md` |
| E4 | Can a Web Worker evaluate a song and feed superdough in the Browser page on time? | Play `demo.strudel` vs editor engine; compare event times | Timing offset (gates DAW-6) | "Engine" in `doc/ARCHITECTURE.md` |
| E5 | Does one click in Browser keep its `AudioContext` running across sidebar switches / minimize / 1 hour? | Click once, play from command at those points | Running or suspended (gates DAW-6) | "Starting audio" in `doc/ARCHITECTURE.md` |
| Q1 | How exact is a tap from a bottom-panel view after host relay to the engine? | Tap on 32 beats of a click, log offset | Offset ms (gates DAW-11) | "Measured" in `doc/ARCHITECTURE.md` |
| Q2 | Can the parser write back mini-notation while preserving user spaces and comments? | Unit test cases on `music/demo.strudel` and examples | Pass/fail (gates DAW-11) | `src/shared/chains.test.ts` |
| W1-W4 | Welcome screen video codec (VP9 `.webm`), bundle size, first-start version state, and VS Code walkthrough integration | Test clip in `pnpm test:vscode` (optional if Welcome uses screenshots first) | Codec + size (gates UX-5 clips) | `doc/NEW_FEATURES.md` section 4 |

Already done (removed from open spikes, answers in `doc/ARCHITECTURE.md` and the drawer):
sound in a webview, WebMIDI in a webview (refused), WebGPU in a webview (works), native MIDI
module in extension host, worker-thread MIDI timing (S5, passed), audio outputs seen by a
webview / microphone permission (S6, refused -> superseded J3 with Split-Mono Cue in DAW-8),
chain event tagging (D1, built), Browser drag-and-drop into editor & Mixer (D4, built),
Devices framebuffer & SDK events (F1, F2, built), SHRUB iframe (F3, built then removed),
`fm1-emu` `.fwsc` worklet + native `fm1-live` (F4, built), and Mixer dock/float (`Place`, W1).
## Local model

Planned, not started. No code until the maintainer says so. The goal: completion and
the smart features below from a model that runs on the user's own machine, with no
network, and that also works when the project is opened in a container.

### What the maintainer decided

Said on 2026-11-20. These are settled, do not ask again.

- The plan below is wanted. It moved from "noted for later" to planned.
- Model files are cached under `.strdltn/tmp/models/` of the workspace (unified under `.strdltn/` on 2026-11-26), which git ignores.
- The size of the model is whatever the maintainer's machine runs well. That machine is
  an Intel Core Ultra 7 258V (8 cores) with an Intel Arc 140V built-in GPU and 31.5 GB
  of memory. The GPU has no memory of its own, it shares the system's.
- There should be a fallback to the CPU, so that it also works in Codespaces.
- The maintainer wants to open the project in a container on this machine and work with
  no network, with completion and the smart features still working.
- A second extension may be recommended in the workspace to give completion from a
  local model.

Not decided yet, the maintainer was asked and has not answered: which of the eight uses
below matter most, and the open points at the end of this section.

### Where the model runs

Two places are possible, and they are good at different things.

| | In the webview | A local server (llama.cpp, Ollama) |
|---|---|---|
| Uses the Intel GPU | Yes, through WebGPU. Measured: the webview gets a hardware adapter | Not by default. Ollama does not use an Intel GPU. llama.cpp can with a Vulkan or SYCL build |
| Falls back to the CPU | Yes, the same runtime runs as WebAssembly | Yes |
| Codespaces | Works: the webview runs in the user's browser, on the user's GPU or CPU | Runs on the Codespace's few CPU cores. Slow |
| A container on this machine | Works, the webview is outside the container | Works. The server runs on the host or in a second container |
| Other extensions can use it | No | Yes. This is what a third-party completion extension needs |
| Our own features can use it | Yes | Yes, from the extension host |

Proposal: our own features use the webview, because one runtime covers the GPU, the CPU
and Codespaces. A local server is only added for the third-party completion extension
(see "Completion from another extension"). Our code talks to "a model" through one small
interface, so the place can change.

Runtime to try first in the webview: transformers.js (ONNX Runtime Web), which has both
WebGPU and WebAssembly. WebLLM is the alternative, faster on a GPU but with no CPU
fallback. To be confirmed by the spike, this is from knowledge and not measured.

### Which model

Two jobs need two kinds of model:

- **Completion while typing** needs a model trained to fill in the middle of code.
  General Gemma models are not. Candidates: CodeGemma 2B (the Gemma family's code
  model), Qwen2.5-Coder 0.5B, 1.5B and 3B.
- **Everything else** (explain, write from a description, name things) is chat. A
  general Gemma works: Gemma 3 270M and 1B to start, 4B if the machine keeps up.

Size is decided by measuring, not by guessing. The spike runs each candidate in the
webview on this machine and records tokens per second on WebGPU and on WebAssembly, the
time to first token, and the memory used. Proposed bar: completion needs 20 tokens per
second or more to feel like typing. Expected, not measured: 1B to 2B models pass on this
GPU, 4B is usable for chat, and on the CPU only the smallest ones pass.

The weights are downloaded once by the extension host into `.strdltn/tmp/models/` and
given to the webview through `asWebviewUri`, the way the pack cache works. That keeps
them out of the browser's own storage, which a webview does not keep reliably.

### What it is used for

In the order we would build them:

1. **Smart insert, without a model.** A key opens a quick pick with fuzzy search over
   everything the panels know: sound names, banks, snippets, functions. Most of the
   value, no download, the same in both editors. Proposed key: Alt+I ("insert"). It is
   free in VS Code, does not depend on the keyboard layout, and is not a character of
   the language. `/` is the divide sign and is used in mini-notation, Ctrl+Space is VS
   Code's completion, Ctrl+I its inline chat. A typed trigger as a second way in: `,,`
   and then the text.
2. **Search by meaning.** A small embedding model finds a snippet from its description
   ("a bass that pumps with the kick") and a function from what it does.
3. **Completion while typing**, from our own `InlineCompletionItemProvider`. It gives
   the model what a general tool cannot know: the sound names that exist, the snippets
   of the project, the reference of the functions near the cursor. It works in the
   native editor through the VS Code API and needs a bridge for the Strudel editor.
4. **Explain the selection**: what this pattern does, in words.
5. **A pattern from a description**: "four on the floor with an off beat hat" becomes
   code, built from the project's own snippets where one fits.
6. **A variation** of the selected pattern.
7. **Better names in the stage** when the rules in `context.ts` fall back to showing
   code.
8. **Headers for snippets**: propose `@title`, `@category`, `@details` and `@tags` for a
   file that has none.

### Completion from another extension

A quick way to get completion in the native editor before we build our own: recommend
an extension that turns a local model into inline completion, in
`.vscode/extensions.json` and in the devcontainer. Candidates: `llama.vscode` (from the
llama.cpp project) and Continue. Both talk to a local server, so this path needs one.
The names and their settings are from knowledge and have to be checked.

What it will not do: it only works in the native editor, not in the Strudel editor,
which is a webview. It knows nothing about our sounds and snippets. And `.strudel` is a
language it has never heard of, so it may need to be told to treat it as JavaScript.

### Strudel's documentation as local examples

The idea: put every function of Strudel into the workspace as a small `.strudel` file
with its description and examples, so that completion has more to learn from.

What we expect, not measured:

- Stock inline completion (GitHub Copilot) reads the file being edited and a few open or
  related tabs. It does not read the whole workspace. Files on disk that are not open
  help it little. VS Code's own word suggestions only use open documents.
- It helps a great deal everywhere else: an agent or a chat searches the workspace and
  finds them, our own completion and search by meaning can use them as their source, and
  the help panel can show them.

So the files are worth making, as the source for our own features more than for stock
completion. The data exists: `@strudel/reference` has every function with its
parameters and examples. The tutorial pages of the Strudel site can be converted later.

Open: where the files live. In the template (`reference/`), they are part of every
project and every tool sees them. Generated into `tmp/`, they stay out of git, but
agents and search tools often skip ignored folders.

### Working without a network

Possible, with these pieces. None of it is tested.

| Piece | Today | Needed |
|---|---|---|
| The extension | Installed from a `.vsix` | Nothing |
| Our own model | Not built | Weights in `.strdltn/tmp/models/`, fetched once |
| The model server for another extension | Not set up | llama.cpp or Ollama on the host, reached from the container as `host.docker.internal`, or a second container with the weights in a volume |
| The completion extension itself | Installed from the Marketplace | Installed once while online, or its `.vsix` kept in the image |
| Default sounds | Maps from the network at every start, audio on first play | Kept in the cache like remote packs |
| Hydra | Loaded from unpkg.com | Bundled |
| Soundfonts | From the network on first use | Kept in the cache |

A container on this machine does not change where our model runs: the webview stays
outside the container, on the real GPU. Docker is installed here. Ollama is not.

### Open points

- Runtime in the webview: transformers.js or WebLLM. The spike decides.
- Which model for each job, by the measurements above.
- The license of the weights. Gemma has its own terms of use, which are not an open
  source license. We download weights, we do not ship them, but the terms still apply to
  the user.
- How to tell a good completion from a bad one. A small set of Strudel lines with the
  end cut off, scored by whether the result evaluates.
- Whether the weights in `.strdltn/tmp/models/` are shared between projects or downloaded for each one.

### Order of work

1. Spike: one small model in the webview on this machine, WebGPU and WebAssembly,
   numbers written into `doc/ARCHITECTURE.md`.
2. Smart insert without a model (use 1).
3. The reference as local examples.
4. Search by meaning (use 2).
5. Our own completion (use 3).
6. The chat features (uses 4 to 8).
7. The recommended completion extension and the offline container, as its own piece of
   work, since it needs a server.
## Noted for later, not planned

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

**Pictures of the drum machines.** The maintainer asked for a hover on each drum machine
bank that shows the real instrument: a diagram of the device from above, all devices at
one size. The details pane of the Browser can show an image that ships with the extension. The work is the pictures. There are 134
banks. A photo by somebody else needs a license that allows it, so the plan is our own
drawings (SVG), one per device. Open: who draws them, how true to the device they must
be, and whether a drawing of a commercial product needs anything from its maker. A first
step is five or six of the best known machines, to see the size and the style.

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
