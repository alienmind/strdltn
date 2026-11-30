# New Features - Detailed Pending Architecture

Single detailed architecture and design spec for every UNBUILT feature listed in `doc/TODO.md`.

> **Lifecycle rule (`CLAUDE.md`):** Only pending, unbuilt features live here. When a feature
> from `doc/TODO.md` is completed, DELETE its entry from `doc/TODO.md`, REMOVE its planned
> design from this file (so `doc/NEW_FEATURES.md` shrinks as work ships), consolidate the
> implemented architecture and measurements into `doc/ARCHITECTURE.md`, and add manual
> verification steps to `doc/PENDING-TESTING.md`.

Every feature obeys the project's core principle: **the code stays the song**. Every panel
either reflects the code or writes clean, undoable Strudel code that plays identically on
`strudel.cc` (apart from desktop MIDI and firmwares).

---

## 3. Songs as Files, Remainder (`#5`)

The sound hot-swap (`UX-4`), songs as files with Places (`#5`) and the tutorial game (`#6d`) are built ("Sound hot-swap"
and "Songs as files and Places" under "Browser", and "Tutorial game", in `doc/ARCHITECTURE.md`). Left: a new snippet
from the Browser (`lib/` has Rename, Delete and Reveal, no `+`).

---

## 5. Remaining Firmware Runtime (`UX-6` Runtime)

`.vp()`, Insert slider on the Devices knobs, the store in `.strdltn/firmware-store/<id>/`, `.midi("vibefm1:<id>")` and
"Clear firmware cache" are built ("Firmware runtime" under "Devices" in `doc/ARCHITECTURE.md`). Left:

- Verify transport sync on a self-sequencing firmware (SLOOP).
- `.vp()` in a render: the copies of a render are made before their parameter list is known, so it is ignored there.
- A write of OBERVAVE's own SAVE flow, by hand (manual check B14): the node spike did not reach it.

---

## 7. MIDI in the Library (`DAW-5` - Phase 5 remainder)

The stacks in the Faders view (`#6b`) are built ("Stacks" under "Mixer" in `doc/ARCHITECTURE.md`).

The MIDI strips, purple cables and the view switch of the Faders view are built ("MIDI routing" in
`doc/ARCHITECTURE.md`). Left:

- In Codespaces, the Browser's MIDI category shows an explicit note that hardware MIDI requires
  desktop VS Code (or Phase 7 browser engine), as the Faders view's MIDI view already does.
- MIDI learn on M and S of a strip.

---

## 8. DJ Two-Deck Performance Suite & Split-Mono Cue (`DAW-8` - Phase 8)

Adds a fourth Mixer view `[ ALL | CHAINS | MIDI | DECKS ]` for live DJing between two open
`.strudel` songs (each already runs its own `AudioContext` + scheduler with
`retainContextWhenHidden`).

- **Beat & phase sync:** Each scheduler knows `cps` and exact cycle (`BPM = cps * 240`, with
  `x2` / `/2`). Engines map audio time to shared wall clock via
  `AudioContext.getOutputTimestamp()` + `performance.timeOrigin` (Spike J1). Sync matches `cps`
  (re-applied in `afterEval` as a performance override, preserving master tempo) and aligns
  downbeats via short tempo nudges (`setCps`, Spike J4).
- **Deck audio chain (Spike J2):** Intercepts `getSuperdoughAudioController().output.destinationGain`
  (re-attaching after `reset()`):
  `destinationGain -> 3-band EQ / isolator -> bipolar DJ filter -> channel fader -> crossfader gain -> analyser -> destination`.
- **Deck strip controls:** Load to Deck A/B from Browser, Play/Stop/Cue (quantized to next bar),
  tempo slider (+-8%), BPM + `x2`/`/2`, Sync + nudge `-/+`, twin 4-beat scrolling phase bars,
  High/Mid/Low EQ knobs (with kill), bipolar Filter knob, channel fader, level meter, hold-to-engage
  beat-repeat / loop-freeze pads, and central horizontal Equal-Power / Hard-Cut crossfader
  (all MIDI-learnable).
- **Split-Mono Headphone Cueing (workaround for Spike S6):** Because VS Code webviews cannot
  enumerate audio output devices for `setSinkId` (Spike S6 -> Spike J3 blocked), provide a
  **"Split Mono Cue (L=Master / R=Cue)"** toggle using a `ChannelMergerNode(2)` so a standard
  DJ stereo-to-dual-mono splitter cable gives zero-latency headphone pre-listening on desktop
  and Codespaces.
- **Messages:** `clock {cps, cycle, wallTime}`, `deck {gain, xfade, eq, filter}`,
  `tempo {cps, keep}`, `nudge {factor, ms}`, `startAt {wallTime}`.
- **Decided (maintainer, 2026-11-29):** decks start at neutral EQ, filter and faders in every
  session (nothing remembered in `strdltn.index.json`); the EQ is a full-kill isolator, not a
  shelving EQ.

---

## 9. Recording (`DAW-9`), Arrangement View & Session Clip Matrix (`DAW-10`)

### Performance & Automation Recording (`DAW-9` - Phase 9, remainder)

Slider automation is built: Record Automation, `<song>.arrangement.json`, playback, override and Re-enable, and the
lanes in strdltn::Arrangement ("Automation" in `doc/ARCHITECTURE.md`). What is left:

- **More than sliders:** record evaluated code snapshots (diffs from `afterEval`), mute/solo/cable edits and deck
  controls against the scheduler's cycle into the same file, and play them back by evaluating ahead by the measured
  lead time (Spike A1).
- **Count-in** before an automation take, and **punch-in over a bar range** chosen in the Arrangement (now a lane is
  replaced from the first move of its slider to the stop).
- **Lane editing extras** from the design brief: Alt-drag a segment to curve it, Alt-double-click to straighten,
  draw mode (B) that paints steps one grid wide, a value readout on hover, a time selection to copy or clear, lane
  height resizing, and the small standalone strip in a slider's context menu.
- **Export to plain Strudel:** a lane written as a value pattern into the song (Spike A3), so it plays on strudel.cc.
- Decided (maintainer, 2026-11-29): an optional "record untried typing" toggle for code-writing video replay, off by
  default.

### Arrangement View & Live Session Clip Matrix (`DAW-10` - Phase 10, remainder)

The read-only view is built: strdltn::Arrangement with its timeline and Session grid, sections from `arrange()`, clips
sampled by the engine, playhead, seek, quantized scene launch, M and S ("Arrangement view" in `doc/ARCHITECTURE.md`).
What is left:

- **Editing that writes the song:** designed in section 13, step 5 (select, draw, copy, paste, move, resize, delete).
  Left after it: a loop brace and clips with their own notes per section.
- **`*.arrangement.json` custom editor** with code evaluation marks and deck lanes, after `DAW-9` records them (the
  slider lanes are drawn and edited in strdltn::Arrangement); **Export to plain Strudel** via `arrange([bars, part])`
  and value patterns (Spike A3).
- **Session grid extras:** scenes from `pick()` / `mask()` or recorded snapshots when a song has no `arrange()`; a
  launch quantization chooser (1 beat, 1 bar, 2 bars, 4 bars, none; now always 1 bar); Stop All; a double click on a
  slot that opens its section in the timeline; drag a slot to another row (rewrites `arrange()`).
- **Timeline extras from the design brief:** lane height (40, 24, 96 px, drag or Alt+wheel), activity LED in the
  headers, a time ruler, keyboard moves by section (Ctrl+Left/Right).

---

## 10. Advanced Sequencing, Melody/Drum Line Actions & MIDI Clips (`DAW-11`, `#17`, `#18`)

The piano roll and the step sequencer with its Euclid ring are built (strdltn::Clip, "Clip editors" in
`doc/ARCHITECTURE.md`), and so are recording into them and Render to `.mid` ("MIDI clips" there). What is left of this
section writes into the same strings through the same writers (`src/shared/pianoroll.ts`, `src/shared/steps.ts`).

- **Drum Rack pads:** in the step sequencer's tab, a 4x4 pad grid (C1 to D#2), sample names, M/S/play per pad, a
  MIDI note map that can be changed, and a loop-record arm that writes the hits into the rows.
- **Per-step velocity in the step sequencer:** needs one `.velocity("...")` per row, so the rows must become separate
  patterns (`stack(s("bd*4").velocity("..."), ...)`), or upstream gains a per-event velocity in mini-notation.
- **Visual Breakbeat Slicer:** Waveform cut into 4/8/16 clickable/MIDI-mappable pads writing
  `.slice(8, "0 3 [2 2] 5 4 7 6 1")` or `.splice(...)`.
- **Additional Phase 11 generators:** Chords/Arp (`chord(...).voicing().arp(...)`), Groove
  (`.swingBy()` / `.nudge()`), Chance (`.degradeBy()`), Note Repeat (`.ply()` / `"hh*8"`),
  Echo (`.echo()`).
- **LFO drawer, remainder:** the drawer is built on the faders of the Faders view ("LFO drawer" in
  `doc/ARCHITECTURE.md`); left: "Modulate (LFO)..." on the inline slider in the Strudel editor and on the knobs of the
  Devices view and of its Rack, writing the same `/*lfo ...*/` form. A Rack knob on a slider could open the same
  drawer for that slider.
- **MIDI clips, remainder (`#17`, `#18`):** CCs in a `.mid` file; monitoring a MIDI keyboard through the part while
  recording; a metronome click in the count-in; loop recording and takes as variations (`< >`).

---

## 11. Shared Browser Engine (`DAW-6`) & Browser Page Engine (`DAW-7`)

### One Shared Engine in the Browser (`DAW-6` - Phase 6)

- Move Strudel's `AudioContext` + `superdough` into the long-lived Browser webview
  (`retainContextWhenHidden`) and run code evaluation + clock + `queryArc` lookahead in a
  dedicated Web Worker (matching `m4l-gugelhupf`).
- Editors and Stage become lightweight views receiving highlight/draw events through the host.
- Until then a switch between the Strudel editor and the native editor stops the sound, as
  today (maintainer, 2026-11-29: keep it stopping until `DAW-6`).
- **Unlocks:** sound continues seamlessly across Strudel <-> native editor switches, one audio
  unlock per VS Code window, exact shared clock across decks, and Stage dock/float.
- **Gated by spikes:** E1 (hidden webview audio/timers), E2 (remote highlighting/drawing in
  editor), E4 (worker evaluation + superdough timing), E5 (long-lived `AudioContext` stability).

### Engine as a Browser Page (`DAW-7` - Phase 7)

- Serve the engine bundle + workspace files from a small host server and connect editor, Browser,
  and Mixer over WebSocket.
- Opened in the user's real browser (via forwarded port in Codespaces), giving **WebMIDI in
  Codespaces** and real output device selection (`setSinkId`) with upstream `@strudel/midi`
  unchanged. Gated by Spike E3.

---

## 12. Recommended Execution Batches

| Batch | Scope | Effort | Spikes / Dependencies |
|---|---|---|---|
| **Batch A (Active: `feat/ui-overhaul`)** | Visual UX/UI Overhaul (`UX-10` Full-Screen Synths Gallery, `UX-5` Welcome Screen with screenshots, `UX-6` Devices SVG Rotary Knobs/Param Search/Bezel) | 2-3 sessions | None (pure visual/ergonomic wins; no deep DAW spikes) |
| **Batch B (Interactive Tools)** | Built: `UX-4` hot-swap, `#5` songs as files and Places, `UX-6` runtime (`.vp()`, store, `.midi("vibefm1:...")`, cache clear), `#6d` tutorial game. Left: a new snippet from the Browser, the `UX-6` runtime remainder | - | - |
| **Batch C1 (Track DSP UI)** | Built: `UX-7` Rack and `UX-8` filter curve with spectrum (0.7.0 step 7) | - | - |
| **Batch C2 (Mixer & DJ)** | Built: `#6b` stacks. Left: `DAW-5` remainder (Library MIDI note, MIDI learn on M/S) + `DAW-8` DJ Two-Deck Suite & Split-Mono Cue | 3-4 sessions | Spikes J1, J2, J4 |
| **Batch C3 (Arrangement & Sequencing)** | `DAW-9/10` Recording, Arrangement & Session Matrix + `DAW-11` Sequencing/Slicer + `#17`/`#18` MIDI Clips | 4-6 sessions | Spikes A1-A3, Q1-Q2 |
| **Batch C4 (Engine Architecture)** | `DAW-6` Shared Browser Engine + `DAW-7` Browser Page Engine (Codespaces WebMIDI) | Largest | Spikes E1-E5 |

## 13. Devices as the place where a part is made (maintainer's review of 0.7.0 on 2026-11-30)

The maintainer tested 0.7.0 and found the views split in the wrong place: the Rack shows how a part sounds, and a
separate strdltn::Clip tab shows what it plays. Ableton Live shows both in one device chain. This section is the
agreed redesign. It is built on `feature/arrangement`, inside 0.7.0 (PR #18 stays open), in the steps below. Nothing
here is built. The piano roll itself stays as it is: the maintainer likes it.

### Decisions taken on 2026-11-30

| Question | Answer |
|---|---|
| Names of the two song views | Ableton's: the timeline stays strdltn::Arrangement, the grid becomes its own tab strdltn::Session. No mode switch |
| Where the piano roll and step sequencer live | In the Devices view. A small card in the Rack, and Expand draws the editor over the whole Devices panel. No editor tabs |
| Release | Inside 0.7.0, same branch |
| Drum Rack source | `../m4l-gugelhupf/src/app/drums-midi/DrumRack.tsx` (243 lines, React). The maintainer's own code, AGPL-3.0-or-later like this repo, so it may be ported. This repo has no React: port it to plain DOM as the other views |

### Answers of the maintainer on 2026-11-30

1. Play and Stop stay in the editor title bar.
2. A part that takes MIDI in is NOT muted in the engine. The code is the source of truth, always: what the Rack shows
   must be written in the song, and the song must still play on strudel.cc. The way to write it is "Disabling part of
   a line" below, agreed by the maintainer on 2026-11-30.
3. The Faders view draws no MIDI device strips. The switch goes whole.
4. The alignment rule of `ub-quality` stays off. The existing lines are not realigned.

### Disabling part of a line (agreed on 2026-11-30)

The song already stores view state as code in three ways, and each one plays on strudel.cc:

| What | Written as | Read by |
|---|---|---|
| A bypassed effect card | `/* .delay(.4).delaytime(.25) */` in place of the calls | `src/shared/rack.ts` |
| An LFO in place of a slider | `sine.slow(4).range(200, 4000)/*lfo CUT*/`: the new value, then a comment that keeps the old one | `src/shared/lfo.ts` |
| A MIDI knob on a slider | `.knob(74)`, with `register('knob', (cc, pat) => pat)` written once at the top: real code that does nothing elsewhere | `src/shared/knob.ts` |

MIDI in uses the same two ideas and adds no new one. It is two separate facts in the code:

1. **The generator card has a bypass LED, as every card has.** Its calls cannot go into a comment whole, because the
   rest of the part hangs on `note(...)`. So the argument is replaced by a rest and the comment keeps the original,
   the way the LFO does:

       $lead: note("~"/*off "c3 e3 g3 b3"*/).s("sawtooth").lpf(800)

   On strudel.cc this is a silent part with its sound chain whole. In the Rack the Notes card is dim, its picture and
   the piano roll show the kept notes as ghosts, and the LED writes the string back exactly as it was. A recording
   into the part writes into the kept string. The same works for `s("~"/*off "bd*4, hh*8"*/)` on a drum part, and it
   is useful without MIDI: it silences what a part plays and keeps its sound for the keyboard, the pads or later.
2. **MIDI in is a call, the mirror of `.midi('Port')` for MIDI out:**

       register('midiin', (port, pat) => pat)
       $lead: note("~"/*off "c3 e3 g3 b3"*/).s("sawtooth").lpf(800).midiin('Keystation')

   The `register` line is written once at the top, as the `knob` one is. On strudel.cc `.midiin()` does nothing. Here
   the engine plays the notes of that input through the part's chain. The MIDI popover's In select writes and removes
   the call; choosing an input also turns the generator's LED off in the same edit (one undo), and the user can turn
   it back on to play over the pattern.

Why two facts and not one: "the part listens to a keyboard" and "the part's own notes are off" are different things a
player wants apart (play along with the pattern, or replace it). Each is one visible piece of code, each has one
control in the Rack, and reading the song back gives the same Rack, with no line made twice.

To check before building: whether upstream Strudel has its own note input by now (`midin()` is for CCs and throws
without a device, see the comment in `src/shared/knob.ts`). If it has one that does not throw, use its name and its
arguments in place of `midiin`. Not checked: `@strudel/midi` is not installed here.

MIDI out needs nothing new. `.midi('Port').midichan(n)` is the code, and the audio FX after it are dimmed in the Rack
because Strudel does not use them for that part (to confirm with one played test). They are not commented out.

### What the code looks like today

Read these before a step. Line numbers are of commit `c4afd78`. Read "Code standards" in `CLAUDE.md` first: every step
follows it, and a new knob, popover or canvas helper comes from `src/ui/` (step 0), never from a copy.

| Part | Where | What to know |
|---|---|---|
| Rack page | `src/devices/rack.ts` (class `RackPanel`, 665 lines), `src/devices/devices.css` from line 352 | One instance, made in `src/devices/main.ts:79`. `draw()` builds sections and cards, `filterDevice()` builds the curve with the band cards under it, `knob()` holds the drag logic. A knob of kind `slider` posts `rackKnob` with phase `move` while dragged, a `literal` posts only `end` |
| Rack model | `src/shared/rack.ts` (`GROUPS`, `RackCard`, `RackParam`, `RackSection`), `src/shared/devices.ts` (`RackView`, messages `rack`, `spectrum`, `rackLive`, `rackKnob`, `rackPin`, `rackBypass`, `rackOrder`, `rackAdd`, `rackSlope`, `rackSpectrum`, `rackReveal`) | Pure, with unit tests. A card of an unknown call lands in section `other` |
| Rack host | `src/extension/rack.ts` (class `RackHost`) | Keeps ONE `selection` `{ uri, name, chain }`. `selectOffset()` follows the cursor of both editors with a 200 ms timer, `select()` a click in the Faders view. `followSpectrum()` asks the engine for one chain's spectrum |
| Spectrum | `src/webview/main.ts:2331-2360` | A 100 ms timer reads the two `AnalyserNode`s of the chain's meter (`meters`, made at line 2250) and posts `{ type: 'spectrum', chain, bins }`. One chain at a time (`spectrumChain`) |
| Clip host | `src/extension/clips.ts` (class `ClipEditors`, 635 lines) | Opens a `WebviewPanel` per part, builds the `ClipModel`, writes edits (`melodyEdits`, `drumEdits`), runs recording (`src/shared/midiRecord.ts`) |
| Clip page | `src/clip/main.ts` (1020 lines, module-level state, no classes), `src/clip/clip.css` | `drawRoll()` piano roll, `drawSeq()` step grid, `drawRing()` and `knob()` Euclid ring, `drawBar()` toolbar, `drawRecord()` |
| Clip model | `src/shared/clipView.ts` (`ClipModel`, `ToClip`, `FromClip`), `clip.ts` (`readClipSource`, `clipKinds`), `steps.ts` (`readDrums`, `ringOf`, `setEuclid`, `toggleStep`), `pianoroll.ts`, `euclid.ts` | Pure, with unit tests. Keep as they are |
| Clip entry points | Gutter button posts `openClip` (`src/webview/main.ts:246` and `:1420`), commands `strdltn.clip.open` and `strdltn.clip.openLine` (`src/extension/extension.ts:811`), a double click on a clip in the Arrangement (`openClip` action, `extension.ts:638`) | All end in `clips.open(document, chain, bar)` |
| Arrangement | `src/extension/arrangement.ts` (one `WebviewViewProvider`, `mode` kept in `workspaceState`), `src/arrangement/main.ts` (canvas timeline to line 799, DOM grid `drawSession()` from line 800), `src/shared/arrangement.ts` (`ArrangementMode`, `launchBar`, `launchTarget`) | One view id `strdltn.arrangement`, command `strdltn.arrangement.toggleMode` |
| Scene launch | `src/webview/main.ts:1700-1775` (`launchSection`, `pendingJump`, `jumpPattern`) | The scheduler's `pattern` property is replaced by a getter that answers `queryArc` across the bar line with `inner.early(offset)`. It moves the WHOLE song. Per-part patterns exist as `chainPatterns` (a `Map` of chain name to pattern, used at lines 1531 and 1582) |
| MIDI in the Faders view | `src/mixer/main.ts:41` (`viewButtons`), `:337-376`, `:448`, `:538`, `:960`; `src/mixer/cables.ts` (kind `midi`); `src/extension/mixer.ts:385`, `:637-707`; `src/shared/midiRoutes.ts` (`readMidiRoutes`, `midiRouteEdits`, `unmidiEdits`, `retuneEdits`, `midiDevices`) | `src/shared/midiRoutes.ts` stays: the Rack will call the same edits |
| MIDI learn | `src/extension/knobs.ts` (learn with a 10 s timeout, the C button of the code lines), `src/shared/knob.ts` (`knobEdits` writes `.knob(cc)` on a `slider(...)`) | Works on sliders only |
| MIDI input | `src/extension/midi.ts` (`midiListen`), protocol `midiIn` with raw bytes | Used by recording into a clip |
| Scope data | `ScopeFrame` in `src/shared/protocol.ts:176` | Carries `level` and `peak` only. NO wave form. The waves of the Faders strips are drawn from the level history |
| One-shot sound | Protocol `preview` (`src/shared/protocol.ts:85`), sent by `src/extension/session.ts:194` | Plays a sound by name in the engine. To check: whether it takes a bank |

### Review of the branch (2026-11-30)

The maintainer asked for a review of what the branch added (104 files of `src`, 26343 lines added against `main`),
for standards, reuse and structure. Read by search and by sampling, not line by line. What is good and what is not:

**Good.** The logic of every new feature is a pure module in `src/shared/` with unit tests (44 test files for 56
modules, 354 tests; `steps.ts`, `pianoroll.ts` and `euclid.ts` are covered through `clip.test.ts`, `midiRecord.test.ts`
and `mini.test.ts`). The messages between host and pages are typed unions. Comments say why. Only 13
`@ts-ignore`/`eslint-disable` lines and 3 TODO markers in the whole of `src`.

**Not good: the pages do not share anything.** Each view was written as if it were the only one.

| Finding | Count | Where |
|---|---|---|
| `el()` DOM helper written again | 11 copies | `src/arrangement/main.ts`, `browser/main.ts`, `browser/waveform.ts`, `clip/main.ts`, `devices/main.ts`, `devices/rack.ts`, `gallery/main.ts`, `mixer/dom.ts`, `screen/main.ts`, `webview/tutorial.ts`, `welcome/main.ts` |
| Rotary knob written again | 4 | `src/devices/knobs.ts` (`knobSvg`, `drawKnob`, the only shared one, used by 2 files), `src/mixer/perform.ts:23` (its own `knobSvg`), `src/clip/main.ts:814` (`knob()` with its own `arc()`), and the drag, wheel, double-click and Shift logic repeated in `src/devices/rack.ts:317-356` and `src/devices/main.ts` |
| Canvas helpers written again | 2 each | `roundRect`, `readColors` with `PROBES`, `size(target, w, h)` in `src/arrangement/main.ts` and `src/clip/main.ts`; `devicePixelRatio` set-up in 6 files |
| Popover placed inside the window | 5 | `src/devices/rack.ts` (2), `src/mixer/dom.ts` (2), `src/browser/main.ts` |
| `acquireVsCodeApi` + `post` set-up | 9 | every page |
| Color literals in views | 250+ hex and `rgba()` in the CSS files, 10 hex strings in view code | `src/devices/devices.css` has 57 literals and 8 uses of a `--strdltn` token; `mixer.css` 94 and 61 |
| Module-level `let` state | 23, 29, 22, 42 | `src/clip/main.ts`, `src/arrangement/main.ts`, `src/mixer/main.ts`, `src/webview/main.ts`. This is why the clip editor cannot be mounted inside the Devices view without a rewrite (step 2) |

**Not good: three files hold too much.**

| File | Lines | Problem |
|---|---|---|
| `src/extension/extension.ts` | 1844 | `activate()` is ONE function of 1536 lines (308 to 1844) with 44 `registerCommand` calls and the whole test API inside it. Nothing in it can be tested alone |
| `src/webview/main.ts` | 2366 | The engine page: editor, gutter, scheduler hooks, meters, spectrum, scene launch, clip sampling, MIDI, tutorial hooks in one module with 42 `let` and 31 `any` |
| `src/test/m0.ts` | 2103 | Every step of the integration test in one file |

**Smaller.** `tsconfig.json` is strict but has no `noUncheckedIndexedAccess`. There is no linter and no formatter, so
nothing checks any of this. `src/shared/gmDrums.ts` and `src/shared/lfoShape.ts` have no test. 12 places drop an
error without a word. The test API is inconsistent (the handover lists it: `tutorialOpen` returns a string where
`tutorialVerify` wants a `vscode.Uri`, a firmware id where the others take a copy key, a chain index where the others
take a name).

**Verdict.** The domain layer is sound and can be trusted. The view layer works but was built by copying, and the
redesign below would copy more (a knob in the Euclid card, a popover for MIDI, a canvas for the scope). So the
redesign starts with step 0.

### Step 0: Shared view pieces (built)

Built on 2026-11-30: `src/ui/` (DOM, one knob, canvas, popover and menu), the color tokens in the Devices, clip and
Arrangement styles, the clip page as `mountClipEditor()`, the test API in `src/extension/api.ts`, `src/shared/ast.ts`,
and `pnpm lint` (oxlint, not ESLint: see the drawer). How it works is "Shared page pieces" in `doc/ARCHITECTURE.md`.
Left, in `doc/TODO.md`: the command registrations out of `activate()`, split by the view that owns each, the Mixer and
Browser tokens, and the 60 size warnings of `pnpm lint`. Every later step uses these pieces and adds no copy.

### Step 1: Rack layout

Goal: every card the same height, a smaller filter with its knobs on the left, a curve that follows the hand, a live
scope, and one Rack per selected part.

1. **Equal height.** In `devices.css`, `.rack-row` gets `align-items: stretch` (it is `flex-start`) and `.rack-card` a
   fixed `height` from one custom property, `--rack-card-h` (start with 104px: head 16, knob 44, name 12, value 12,
   padding). `.card-knobs` gets `flex: 1; align-items: center`. A card with more knobs than fit grows sideways, never
   down.
2. **Filter card.** In `filterDevice()` build one row: band knob groups on the left, the canvas on the right. The band
   cards lose their own border and head and become a labelled group (LED, "Low-pass", its knobs), stacked sideways.
   The slope pills stay in the head. The canvas becomes `width: 180px; height: 100%` (it is 300 by 120). The note
   "Ladder: the curve is approximate" moves to the canvas `title` and a `~` after the Ladder pill, so it takes no row.
   By default show only Freq, Q and Env of a band. The rest (Attack, Decay, Sustain, Release of the filter envelope)
   hide behind a small `...` button on the group, shown when one of them is in the code.
3. **Curve follows a knob.** In `showValue()` (or in the knob's `move`), when `FILTER_KINDS.has(knob.card.kind)`, write
   the value into `this.spec.bands` the way `live()` does at lines 122-130, then `drawCurve()`. Today only sliders do
   this, through the round trip by the host. A plain number then moves the curve while dragged and is still written on
   mouse-up. The sound of a plain number still changes only on release: say so in the knob's `title` (it does).
4. **Live scope.** Add wave form data to the spectrum path, do not add a second timer. Protocol
   `{ type: 'spectrum'; chain; bins; wave?: number[] }`: 128 points of `getFloatTimeDomainData` of the left analyser,
   rounded to 3 decimals. `src/shared/devices.ts` message `spectrum` gets the same field. In the Rack every part gets
   an **Output** card as its last card, in section `other`: a 120 px wide canvas that draws the wave in the track
   color, flat when stopped. When the part has `._scope()` or `.scope()`, that call's card IS this card (title
   `_scope`), with a bypass LED. `followSpectrum()` on the page must then ask for the spectrum whenever the Rack is
   shown, not only when a filter curve exists (`want` at line 157 tests `!!this.canvas`).
   Measure before keeping: the cost of 10 frames a second of 64 + 128 numbers through two `postMessage` hops while a
   song plays. If it shows in the audio, drop to 64 points.
5. **One Rack per selected part.** `RackHost.selection` becomes a list. The native editor: every part that a selection
   of `event.selections` touches (line 70-77 reads only `selections[0].active`). The Strudel editor: its page already
   posts `caret`; add the selection's `from` and `to` to that message and map both ends to chains. A click on a name
   in the Faders view selects one; Ctrl+click adds one. Messages: `{ type: 'rack'; rack }` becomes
   `{ type: 'racks'; racks: RackView[] }`, and every `rack*` message from the page gets a `chain: number` field. The
   page keeps a `Map<number, RackPanel>` and stacks them in a column (`.racks { display: flex; flex-direction:
   column }`) before the firmware panels. Spectrum: `spectrumChain` in the engine becomes a set, one message per
   chain per tick. Cap at 4 Racks drawn, with a note "n more parts selected".
6. Tests: unit tests for the selection-to-chains mapping (put it in `src/shared/rack.ts` as a pure function
   `chainsInRange(model, from, to)`). In `src/test/m0.ts` step `rack`: assert `state().cards` heights are equal, the
   scope card reports frames, and a two-part selection reports two Racks. `RackPageState` needs `racks: [...]`.
7. Manual checks to add: X15 equal heights and knob-left filter, X16 the curve follows a plain-number knob, X17 the
   scope moves, X18 two parts selected. Revise X1 and X8 (the curve's place) and X11 (the bars and the scope).

### Step 2: Note generators as the first cards

Goal: what a part plays is the first device of its Rack. The strdltn::Clip tabs go.

1. **Model.** `RackView` gets `generator?: { kind: 'melody' | 'drums'; clip: ClipModel }`, filled by the host with the
   code that `ClipEditors` uses today to build a `ClipModel`. Move that builder out of `clips.ts` into a function both
   can call while the tabs still exist, then delete the tab code at the end of the step.
2. **Euclid card** (drums, only when `ringOf(drums, row).euclid` is true for a row): section `source`, first. Folded:
   the row's name and `3 / 8 / 2` as text, the card's normal height. A fold arrow unfolds it to the ring with its
   three knobs (`StepSequencer.drawRing()` of `src/clip/steps.ts` and `createKnob` of `src/ui/knob.ts`), drawn at the card's height, the
   ring 80 px. One card per Euclid row. Turning a knob calls the existing `setEuclid` path.
3. **Drum Rack card** (drums): section `source`, after Euclid. Head: LED, "Drum Rack", the bank's name as a button.
   The button opens a list of every drum machine that has the part's sounds (the hot-swap already computes this list:
   `src/extension/hotSwap.ts`, "one row per drum machine that has a `bd`") and writes `.bank("...")` as one edit.
   Body: a 4 by 4 pad grid, bottom-up as Live draws it, one pad per sound of the part (`Drums.rows`), empty pads dim.
   A pad shows the sound's word and, small, its mapped MIDI note (default from `src/shared/gmDrums.ts`: bd 36, sd 38).
   A click on a pad plays the sound once through `preview` (check that it takes the bank; add `bank` to the message
   if not) and selects that row. Port the pad layout, the note names (`padNoteName`: MIDI 36 is C1) and the "one pad,
   one word" rule from `DrumRack.tsx`. Leave out its word palette and scroll stripe for now.
   An **Expand** button in the head opens the step sequencer overlay.
4. **Notes card** (melody): section `source`, first. A 120 px mini picture of the notes of bar 1 (`ClipModel` notes as
   rectangles in the track color, no interaction), and Expand.
5. **Overlay.** Expand draws the editor over the whole Devices page: a `div.rack-editor` that covers the row
   (`position: absolute; inset: 0`), with a close button (Esc closes). The editor is `mountClipEditor(parent, post)`
   of `src/clip/editor.ts` (built in step 0): import it into the Devices bundle and mount it in the overlay. Then
   delete the clip tab's page (`src/clip/main.ts`, `page.css`), its build entry and its webview panel. The step sequencer is "the same, smaller": cap the cell size at 22 px and center it.
   The piano roll takes the full panel. The Devices panel is short: on Expand, if the panel is under 260 px high, run
   `workbench.action.toggleMaximizedPanel` once and undo it on close (to test: whether the command is reliable from a
   view; if not, drop this and let the user size the panel).
6. **Host.** `ClipEditors` loses its `WebviewPanel` code and becomes the editor behind the Rack: the Devices view
   forwards `FromClip` messages (wrap them: `{ type: 'rackClip'; chain; message: FromClip }`) to it, and it posts
   `ToClip` back through the Devices view. Recording (`Rec`, Overdub, the MIDI input select) and Render .mid move to
   the overlay's toolbar unchanged.
7. **Entry points.** The fourth gutter button, `strdltn.clip.open`, `strdltn.clip.openLine` and a double click on a
   clip now: select the part in the Rack, focus `strdltn.devices`, and expand the editor (at that clip's bar). Keep
   the command ids. Rename their titles from "Open Clip Editor" to "Edit notes in Devices".
8. **API and tests.** `clipShow`, `clipState` and the other clip calls of `StrdltnApi` keep their names and return the
   same shapes, read from the Devices page, so `steps.clips` and `steps.midiClips` of `src/test/m0.ts` change little.
   Check `activeWebviewPanelId` uses of the clip tab in `package.json` and remove them.
9. Manual checks: rewrite P1 to P13 and R4, R6 to R10 for the new place (same gestures, "in the Devices tab" for "in
   the clip tab"). Add checks for the bank list, a pad click, and the Euclid card's fold.
10. Docs: "Clip editors" in `doc/ARCHITECTURE.md` is rewritten as part of "Rack". Add an entry to
    `doc/DRAWER_OF_FAILED_IDEAS.md`: "A tab per clip beside the song", with the maintainer's reason (two places for
    one part; Live has one chain).

### Step 3: Arrangement and Session as two tabs

1. **Two views.** `package.json`: a new view container `strdltn-session` with view `strdltn.session`, name
   `strdltn::Session`, the same `when` as the others. Remove the command `strdltn.arrangement.toggleMode`, its two
   menu entries and the Session button of the Arrangement toolbar (`src/arrangement/main.ts:123`).
   Add `strdltn.session` to whatever lists the panel views (`strdltn.showPanels`, `strdltn.panels.autoHide`, README).
2. **Page split.** Move `drawSession()`, `tickSession()`, `sessionLoop()`, `moveFocus()` and the grid's CSS into
   `src/session/main.ts` and `src/session/session.css`. What both pages need (`readColors`, `roundRect`, the clip
   sampling model) goes to `src/shared/` or a small `src/arrangement/common.ts`. Add the bundle to
   `scripts/build.mjs`.
3. **Host split.** One class that feeds both pages is simpler than two: `ArrangementView` keeps the model and gets a
   second `WebviewViewProvider` face for the Session page. `mode` and its `workspaceState` key go. `actions.want()`
   is true while either view is visible. API: `arrangementShow(mode)` stays for the test and focuses the right view.
4. **One clip.** New behavior, the part that needs care.
   - A click on a filled cell (part P, section S): P plays section S from the next bar line, the other parts go on. A
     click on the cell that plays: P stops at the next bar line. A scene button launches the row as today and clears
     every per-part state. An empty cell of a part that plays: stops it (Live's stop button).
   - Engine (`src/webview/main.ts`): keep `clipState: Map<chain, { at: number; to?: number }>` (`to` undefined means
     stopped). It can only work when the song has per-part patterns (`chainPatterns.size > 0`, a song of `$name:`
     parts). The scene launch wraps the scheduler's one pattern. A clip launch must wrap ONE part: build the stack
     the scheduler plays from the wrapped parts, the same `queryArc` trick as `jumpPattern()` per part (`before` from
     the part as it was, `after` from `part.early(to - at)` or silence).
     To find out first, as a spike: where the scheduler's pattern is put together from the `$name:` parts, and
     whether replacing it with a stack of wrapped parts keeps mute, solo, the meters and the level reports right
     (they read `chainPatterns`). If it cannot be done cleanly, record why in the drawer and stop the step here.
   - A section of S bars loops in the cell: `to` is the section's start and the part wraps at its length
     (`inner.early(offset)` of a pattern restricted to the section: `.ribbon(start, length)`. To check that `ribbon`
     exists in @strudel/core 1.2.6). Without the loop the part would walk on into the next section, which is not
     what a clip does.
   - State is performance state, as automation playback is: nothing is written to the code. An evaluation keeps it
     (the wrap is applied again after each evaluation). Stop clears it.
   - Protocol: to the engine `{ type: 'launchClip'; chain: string; section?: number }`; from it
     `{ type: 'clipJump'; chain; state: 'queued' | 'landed' | 'stopped'; section?; at }`. The grid shows a queued cell
     blinking amber and a playing cell with the green bar, as scenes do.
5. **Staying in the view.** Fixed in `4416544`: a song that starts no longer brings the Faders tab to the front while
   the Arrangement or Devices tab is visible. Add `session.visible` to that test (`src/extension/extension.ts`, in
   `onState`).
6. Tests: unit tests for the per-part target math beside `launchTarget` in `src/shared/arrangement.ts`. Integration:
   `steps.arrangement` gets a clip launch on `music/examples/12-video.strudel` and reads `clipJump`.
7. Manual checks: rewrite A5 to A8 for the Session tab, add A9 (one clip starts on the bar, the others go on), A10 (the
   same cell stops it), A11 (a scene clears them).

### Step 4: MIDI in the Rack, and mapping a controller

1. **Remove from the Faders view.** The `ALL | CHAINS | MIDI` switch, the device strips, `+ device`, the MIDI jacks and
   the purple cables (`src/mixer/main.ts`, `cables.ts` kind `midi`, `mixer.css` `.view-midi`), the messages
   `midiRoute`, `unmidi`, `midiRetune` of `FromMixer`, the API `mixerMidiRoute` and its part of `steps.macros`. The
   `mixerView` state key goes. Record it in the drawer: "MIDI devices as strips with cables in the Faders view".
   Keep `src/shared/midiRoutes.ts` and its tests.
2. **MIDI button.** At the left of each Rack's head, a button `MIDI`, lit purple (`--strdltn-midi`) when the part has a
   route. It opens a popover with two rows:
   - **Out**: port select (the list `midiPorts` the host already has) and channel 1 to 16, `None` removes. It writes
     with `midiRouteEdits`, `retuneEdits`, `unmidiEdits`, and `.midi("vibefm1:<id>")` targets are listed too. While a
     part has an out route its Audio FX and Sends cards are dimmed with one line "sent to MIDI: these make no sound".
     They are not commented out: Strudel ignores them already for a `.midi()` part (to confirm with one played test).
   - **In**: input port select and `Off`. It writes `.midiin('Port')` and bypasses the generator card, as "Disabling
     part of a line" above says. Nothing is kept outside the code. On the Drum Rack card the notes go through the pad
     map to sounds.
     This is the "monitoring" that section 10 lists as not built. Latency through the host bridge is not measured:
     measure it (note in to sound out) and write the number in `doc/ARCHITECTURE.md` before calling it playable.
     Finger drumming needs under about 20 ms.
3. **Map mode.** A `C` button in the Devices toolbar (and the same in the Faders toolbar), styled as the C of the code
   lines. While on, every mappable control gets a purple outline and its mapped CC or note as a badge.
   - Click a Rack knob, then move a hardware knob: on a slider it calls the existing `knobEdits` (writes `.knob(cc)`).
     On a plain number it first pins it (`rackPin`, which writes `slider(v, min, max)`) and then maps it, as ONE edit.
     Click a mapped control and press Delete: `unmapKnobEdit`.
   - Click a Drum Rack pad, then hit a hardware pad: the note is written in the song, as the color is: a comment
     `// @pads bd:36 sd:40` above the part, read by MIDI in and by recording (`src/shared/midiRecord.ts` uses the GM
     map today). Not in `strdltn.index.json`: the code is the source of truth. Only pads that differ from the GM map
     are written.
   - The 10 s learn timeout of `src/extension/knobs.ts` stays per control; the mode itself stays on until C or Esc.
   - Faders, macro knobs and firmware knobs (`src/devices/main.ts`) follow the same rule later; start with the Rack.
4. Tests: unit tests for "pin and map as one edit" in `src/shared/rack.test.ts`. Integration: the test already feeds
   fake MIDI in for recording; reuse it for a map and for one monitored note.
5. Manual checks: delete M5-2 to M5-7, rewrite M5-1 (no switch). Add checks for the MIDI popover (out, in), the dimmed
   FX, map a knob, map a pad, play a part from a keyboard.

### Step 5: Editing clips in the Arrangement as in Live

Asked by the maintainer on 2026-11-30: select a clip, copy, paste, double click to draw a new clip, "all of that
should work same as Ableton Live". The view is read-only today. The clips it draws are what the engine heard per bar;
that stays, so after an edit and its evaluation the picture is again what plays.

**What a clip is in the code.** The maintainer's songs (`music/demo.strudel`, `music/examples/12-video.strudel`)
already hold an arrangement as plain Strudel, and the editing writes that form and nothing else:

    const BARS = [10, 16, 16, 8]                                     // the sections' lengths
    const part = (list) => arrange(...BARS.map((bars, i) => [bars, i < list.length ? reify(list[i]) : silence]))
    const KICK_IN = [0, 1, 1, "<0!7 1>"]                             // one entry per section: off, on, or bar by bar
    $kick: s("bd*4").mask(part(KICK_IN))

- A clip of part P is a run of bars where P's gate list (`KICK_IN`) is on. An entry is `0`, `1`, or a mini-notation
  string with one step per bar of the section (`"<0!7 1>"`: off for 7 bars, on for 1).
- What a clip holds is every other per-section list the part uses through `part(...)` (`SNARE_PATTERN[i]`,
  `BUILD_HPF[i]`, `BASS_CUTOFF[i]`): the entries of that section.

**Gestures, as in Live's Arrangement, and what each writes.** One undo step per gesture.

| Gesture | In Live | Writes |
|---|---|---|
| Click a clip | Selects it | Nothing |
| Shift+click, drag over empty lane | Adds to the selection, selects a time range | Nothing. A range snaps to bars, or to sections with Snap on |
| Click an empty place | Sets the insert marker | Nothing |
| Double click an empty place | Makes an empty clip one grid cell long | The gate on for that section (Snap on) or for the bars of the grid cell (`0` becomes `"<0!4 1!4>"`) |
| Delete, Backspace | Deletes the clips or the range | The gate off for those bars |
| Ctrl+C, Ctrl+X, Ctrl+V | Copy, cut, paste at the insert marker | Paste sets the gate and copies the section's entries of the part's other lists. Onto the same part only: another part's lists mean another sound, so a paste there is refused with one line that says why |
| Ctrl+D | Duplicates after the selection | The same as copy and paste at the clip's end |
| Drag a clip, Ctrl+drag | Moves, copies | Cut and paste, copy and paste |
| Drag a clip's edge | Makes it longer or shorter | The gate's bars |
| Drag a section's edge in the ruler | - | The section's number in `BARS` |
| Double click a clip | Opens it in the clip view | Opens the part's editor in Devices (step 2) at that bar |
| Ctrl+Z | Undo | The song's own undo: every gesture is one edit of the document |

**Songs written another way.**

- A part without a gate: the first edit of its lane asks once, "Make this part arrangeable?", and writes `NAME_IN`
  filled with `1` and `.mask(part(NAME_IN))` at the end of the part. A song without `BARS` and `part` gets them
  first, from its sections, or one section of the song's length (`// @length`) when it has none.
- A part that calls `arrange([4, a], [8, b])` itself, or anything the reader does not know: its lane stays read-only
  and says why on hover, as a clip of a part built by code does today.

**How to build it.**

1. `src/shared/arrangeEdit.ts`, pure, with unit tests written first: `readGates(code)` (the `BARS` list, each part's
   gate list and its other lists, with their positions), `gateBars(entry, bars)` and `writeGate(bars[])` (the
   shortest of `0`, `1`, `"<0!7 1>"`), and one function per gesture that returns text edits or `{ refused: reason }`,
   the shape `drumEdits` and `melodyEdits` have. `parseArrangement` in `src/shared/controls.ts` already finds
   `BARS`: reuse it, do not parse twice.
2. Page (`src/arrangement/main.ts`): a selection model (clips, range, insert marker), drawn on the existing canvas;
   keys only while the view has the focus. Use `src/ui/` of step 0 for anything new.
3. Host (`src/extension/arrangement.ts`): one message `{ type: 'arrange'; gesture }`, applied as one `WorkspaceEdit`,
   then an evaluation if the song plays.
4. The clipboard is the page's own (a clip is not text). Copy also puts the entries on the system clipboard as text,
   so a paste into the code gives something readable.
5. Tests: the unit tests of step 1; in `src/test/m0.ts` a draw, a copy and paste and a delete on a copy of
   `music/examples/12-video.strudel`, each read back from the document and from the clips the engine reports.
6. Manual checks A12 to A19, one per row of the table.

Not in this step: clips with their own notes per section (a double click that edits `SNARE_PATTERN[3]` in the piano
roll), a loop brace, fades, clip names and colors, and time signature changes. This step replaces the bullet "Editing
that writes the song" of section 9.

### Step 6: Scale lock in the piano roll, and the song's scale

Asked by the maintainer on 2026-11-30, as Ableton Live's Scale mode in a MIDI clip.

**Scale lock in the piano roll.** A `Scale` button in the piano roll's toolbar, beside Snap. Its choice is the code,
as everything else:

- Off: the part writes absolute notes, `note("c3 eb3 g3")`. The rows are all twelve notes.
- On: the part writes degrees of a scale, `n("<-1 0 2 0 1>").scale("g:phrygian")` (or `.scale(SCALE)`, below). The
  rows are the scale's notes only, labelled `2 bb2` as today's degree rows are; a note dragged up or down moves a
  degree, and a key or a MIDI note recorded lands on the nearest degree.
- Turning it on converts the line in one edit: `note(...)` becomes `n(...)` with the degrees and `.scale(...)` is
  added (the song's scale, or one the user picks in the button's menu). Turning it off converts back to note names.
  Velocity, chance, lengths and `< >` cycles are kept, as `writeMelody` keeps them today.
- A note outside the scale: refuse the lock and name the notes, unless upstream writes a sharpened degree. To check in
  @strudel/tonal 1.2.6 before building: whether `n("2#").scale(...)` plays a sharpened degree. If it does, write the
  note that way and mark it in the roll (Live draws it on a grey row).
- The reading exists: `src/shared/pianoroll.ts` reads degree parts (`style: 'degrees'`, `scaleSteps`) and the roll
  draws them. New: `toDegrees(notes, scale)` and `toNames(notes, scale)`, pure, with tests, and the two edits.

**The song's scale.** One control in Music Controls (the Controls section at the top of the Browser): a root and a
mode, `G phrygian`. It writes and reads one constant at the top of the song:

    const SCALE = "g:phrygian"

- Parts that should follow it say `.scale(SCALE)`. Changing the control changes the constant: every such part moves
  at once, parts with absolute notes (`note("c3")`) do not, as the maintainer asked. Plain Strudel: it plays on
  strudel.cc.
- A part with its own literal, `.scale("g:phrygian")`, keeps it. The control's menu offers "Make every scale follow
  the song's scale", which writes `.scale(SCALE)` in place of each literal that equals the old value (one edit).
- The scale lock above uses `SCALE` when the song has it.
- Reading: a new `readSongScale(code)` beside `parseArrangement` in `src/shared/controls.ts`; the edits in a new
  `src/shared/songScale.ts`, with tests.

### Step 7: Parts in the code as foldable, colored blocks

Asked by the maintainer on 2026-11-30: the code of one part should fold and unfold as a group of Session view does,
folded to one bar in the part's color, and the lines of a part should be told apart by a subtle background in the
part's color (screenshot of `$bass` over four lines, 2026-11-30).

**What a part's block is.** From the comment lines just above `$name:` (they describe the part) to the last line of
its expression. `src/shared/chains.ts` already finds each part's `from` and `to`; the block adds the comment lines
above. Pure, in `src/shared/chains.ts`, with tests.

**Folding.**

- Strudel editor (CodeMirror 6): a `foldService` that returns each part's block, so a part folds from its first line.
  The folded placeholder is a bar in the track color with the part's name, its M and S, and the number of lines
  (`placeholderDOM` of `codeFolding()`). The fold arrow sits in the gutter after M, S, C and the clip button.
- Native editor: a `FoldingRangeProvider` for the `strudel` language with the same blocks. VS Code draws its own
  folded line; the color comes from the decoration below.
- Commands: "Fold all parts" and "Unfold all parts", and the Faders view's fold arrow on a strip folds the part in
  the editor too.
- Folds are view state, not code: VS Code keeps them per editor. Nothing is written to the song.

**Background.** Each line of a part gets its track color at a low strength behind the text: about 6% over the
editor's background, so the syntax colors keep their contrast. The code's `// @color` stays the source of the color.

- Strudel editor: a `Decoration.line` with `background: color-mix(in srgb, <track color> 6%, transparent)` on every
  line of the block, and the 3 px bar in the gutter that exists today.
- Native editor: one `TextEditorDecorationType` per palette color (16), `isWholeLine`, with the same mix.
- A setting `strdltn.editor.partShading`: `tint` (default), `box` (a 1 px border around the block instead of the tint,
  the maintainer's second idea), `off`.
- To measure before calling it done: the contrast of the theme's comment color over the tinted background in the
  default dark and light themes (the WCAG ratio should stay above 4.5).

### Order and size

Build in the order 1, 2, 3, 4, 5, then 6 and 7 (each expected one to two sessions; 6 and 7 do not depend on 1 to 5 and can come first if the maintainer wants them sooner): each step leaves the extension working, steps 1 to 4 use the shared pieces of
step 0 (expected: one to two sessions), and step 2 depends on the card layout of step 1. A rough size, expected and not measured: step 1 one session, step 2 two (the clip page refactor is the bulk),
step 3 one to two (the per-part launch is the risk), step 4 two. After each step: `pnpm typecheck`,
`pnpm test:unit`, `pnpm build`, a muted probe of the changed view with a screenshot, the docs, one commit per piece.
The full `pnpm test:vscode` runs once at the end.

### Risks

- Per-part launch may not fit how the scheduler builds its pattern. It has a spike and a way out (step 3, point 4).
- MIDI in latency through the host bridge may be too high to play.
- The Devices panel is short for a piano roll. The overlay with a maximized panel is the answer; if the maintainer
  finds it cramped, the fallback is the editor tab kept for the piano roll only (the third choice of 2026-11-30).
- Wave form frames add message traffic while a song plays.
- Light and high-contrast themes are still unchecked for every new card.
