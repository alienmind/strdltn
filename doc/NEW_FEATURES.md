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

Slider automation is built: Record Automation, the lanes written into the song as `arrange()` curves, override and
Re-enable, and the lanes in strdltn::Arrangement ("Automation" in `doc/ARCHITECTURE.md`). What is left:

- **More than sliders:** record evaluated code snapshots (diffs from `afterEval`), mute/solo/cable edits and deck
  controls against the scheduler's cycle, written into the song as Strudel (the golden rule: no side file), for
  example mute and solo as `arrange()` of `.hush()` sections (Spike A1).
- **Count-in** before an automation take, and **punch-in over a bar range** chosen in the Arrangement (now a lane is
  replaced from the first move of its slider to the stop).
- **Lane editing extras** from the design brief: Alt-drag a segment to curve it, Alt-double-click to straighten,
  draw mode (B) that paints steps one grid wide, a value readout on hover, a time selection to copy or clear, lane
  height resizing, and the small standalone strip in a slider's context menu.
- Decided (maintainer, 2026-11-29): an optional "record untried typing" toggle for code-writing video replay, off by
  default.

### Arrangement View & Live Session Clip Matrix (`DAW-10` - Phase 10, remainder)

The read-only view is built: the Arrangement and the Session, modes of the song's tab, sections from `arrange()`, clips
sampled by the engine, playhead, seek, quantized scene launch, M and S ("Arrangement view" in `doc/ARCHITECTURE.md`).
What is left:

- **Editing that writes the song:** built for clips in clip form (section 13, step 5). Left: a loop brace, a selection
  of several clips or a time range, and a drag of a section's edge.
- **Session grid extras:** scenes from `pick()` / `mask()` or recorded snapshots when a song has no `arrange()`; Stop All; a double click on a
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

## 11. Shared Engine (`DAW-6`) & Browser Page Engine (`DAW-7`)

The engine page is the shared engine (decided by the maintainer on 2026-12-04): one engine per window in a top-level
page of VS Code's integrated browser, every editor a silent mirror on its clock. Stages 1 to 4 and the known gaps are
built ("Engine page" in `doc/ARCHITECTURE.md`), behind `strdltn.experimental.engineHost` = `browser`; the default stays
the webview engines, and in Codespaces, VS Code for the Web and a build without the integrated browser they are the
only engine. The webview prototype (`archive/exp/shared-engine`) is parked indefinitely.

What is left, none of it needed for the page to work:

- **The default flip** is the maintainer's call (`doc/TODO.md`). Before it: EP9 on slower hardware by ear, and the page
  on macOS and on Linux (the maintainer's Code - OSS 1.138: whether it has the integrated browser is not known; the
  extension decides by the command, and falls back when the page does not open).
- **Inline audio widgets fed from the page.** A silent webview's `._scope()`, `._fscope()` and `._spectrum()` say
  "audio in the engine page" instead of drawing (`src/webview/silentScopes.ts`). Feeding them the page's analyser
  frames would cross three processes at 60 a second per widget; not built.
- **A remote window** (SSH, a container, Codespaces): the page would need the server's port forwarded. Not built; the
  webviews play there.
- **Dropped slots on 2 E-cores with the Faders shown**: back at stage 3's level (18-24 in 64 bars, the webview with
  the helper 3) with the governor counting them, at the price of the meters at 5 frames a second there
  (`doc/PERFORMANCE.md` "Engine page in the integrated browser"). Lower would need the scheduler off the page's
  main thread (the engine replacement, section 17).

---

## 12. Recommended Execution Batches

| Batch | Scope | Effort | Spikes / Dependencies |
|---|---|---|---|
| **Batch A (Active: `feat/ui-overhaul`)** | Visual UX/UI Overhaul (`UX-10` Full-Screen Synths Gallery, `UX-5` Welcome Screen with screenshots, `UX-6` Devices SVG Rotary Knobs/Param Search/Bezel) | 2-3 sessions | None (pure visual/ergonomic wins; no deep DAW spikes) |
| **Batch B (Interactive Tools)** | Built: `UX-4` hot-swap, `#5` songs as files and Places, `UX-6` runtime (`.vp()`, store, `.midi("vibefm1:...")`, cache clear), `#6d` tutorial game. Left: a new snippet from the Browser, the `UX-6` runtime remainder | - | - |
| **Batch C1 (Track DSP UI)** | Built: `UX-7` Rack and `UX-8` filter curve with spectrum (0.8.0 step 7) | - | - |
| **Batch C2 (Mixer & DJ)** | Built: `#6b` stacks. Left: `DAW-5` remainder (Library MIDI note, MIDI learn on M/S) + `DAW-8` DJ Two-Deck Suite & Split-Mono Cue | 3-4 sessions | Spikes J1, J2, J4 |
| **Batch C3 (Arrangement & Sequencing)** | `DAW-9/10` Recording, Arrangement & Session Matrix + `DAW-11` Sequencing/Slicer + `#17`/`#18` MIDI Clips | 4-6 sessions | Spikes A1-A3, Q1-Q2 |
| **Batch C4 (Engine Architecture)** | `DAW-6` Shared Browser Engine + `DAW-7` Browser Page Engine (Codespaces WebMIDI) | Largest | Engine replacement (section 17); spike E3 |

## 13. Devices as the place where a part is made (maintainer's review of 0.8.0 on 2026-11-30)

The maintainer tested 0.8.0 and found the views split in the wrong place: the Rack shows how a part sounds, and a
separate strdltn::Clip tab shows what it plays. Ableton Live shows both in one device chain. This section is the
agreed redesign. It is built on `feature/arrangement`, inside 0.8.0 (PR #18 stays open), in the steps below. Nothing
here is built. The piano roll itself stays as it is: the maintainer likes it.

### Decisions taken on 2026-11-30

| Question | Answer |
|---|---|
| Names of the two song views | Ableton's: the timeline stays strdltn::Arrangement, the grid becomes its own tab strdltn::Session. No mode switch |
| Where the piano roll and step sequencer live | In the Devices view. A small card in the Rack, and Expand draws the editor over the whole Devices panel. No editor tabs |
| Release | Inside 0.8.0, same branch |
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
| A bypassed effect card | `/* .delay(.4).delaytime(.25) */` in place of the calls | `src/shared/rack/spine.ts` |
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
| Rack model | `src/shared/rack/` (`readRack`, the components in `components/`, `RackCard`, `RackParam`, `RackSection` in `types.ts`), `src/shared/devices.ts` (`RackView`, messages `rack`, `spectrum`, `rackLive`, `rackKnob`, `rackPin`, `rackBypass`, `rackOrder`, `rackAdd`, `rackSlope`, `rackSpectrum`, `rackReveal`) | Pure, with unit tests. A card of an unknown call lands in section `other` |
| Rack host | `src/extension/rack.ts` (class `RackHost`) | Keeps ONE `selection` `{ uri, name, chain }`. `selectOffset()` follows the cursor of both editors with a 200 ms timer, `select()` a click in the Faders view. `followSpectrum()` asks the engine for one chain's spectrum |
| Spectrum | `src/webview/main.ts:2331-2360` | A 100 ms timer reads the two `AnalyserNode`s of the chain's meter (`meters`, made at line 2250) and posts `{ type: 'spectrum', chain, bins }`. One chain at a time (`spectrumChain`) |
| Clip host | `src/extension/clips.ts` (class `ClipEditors`, 635 lines) | Opens a `WebviewPanel` per part, builds the `ClipModel`, writes edits (`melodyEdits`, `drumEdits`), runs recording (`src/shared/midiRecord.ts`) |
| Clip page | `src/clip/main.ts` (1020 lines, module-level state, no classes), `src/clip/clip.css` | `drawRoll()` piano roll, `drawSeq()` step grid, `drawRing()` and `knob()` Euclid ring, `drawBar()` toolbar, `drawRecord()` |
| Clip model | `src/shared/clipView.ts` (`ClipModel`, `ToClip`, `FromClip`), `clip.ts` (`readClipSource`, `clipKinds`), `steps.ts` (`readDrums`, `ringOf`, `setEuclid`, `toggleStep`), `pianoroll.ts`, `euclid.ts` | Pure, with unit tests. Keep as they are |
| Clip entry points | Gutter button posts `openClip` (`src/webview/main.ts:246` and `:1420`), commands `strdltn.clip.open` and `strdltn.clip.openLine` (`src/extension/extension.ts:811`), a double click on a clip in the Arrangement (`openClip` action, `extension.ts:638`) | All end in `clips.open(document, chain, bar)` |
| Arrangement | `src/extension/arrangement.ts` (one `WebviewViewProvider`, `mode` kept in `workspaceState`), `src/arrangement/main.ts` (canvas timeline to line 799, DOM grid `drawSession()` from line 800), `src/shared/arrangement.ts` (`ArrangementMode`, `launchTarget`), `src/shared/quantize.ts` (`nextBoundary`) | One view id `strdltn.arrangement`, command `strdltn.arrangement.toggleMode` |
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

### Step 1: Rack layout (built)

Built on 2026-11-30: one card height, the filter's knobs left of a 180 px curve that follows a knob in the hand, a live
scope as the last card of every Rack, and a Rack per selected part (up to four). How it works is "Rack", "Scope card"
and "Filter curve" in `doc/ARCHITECTURE.md`; the checks are X1, X3, X11 and X16 to X18. Left: Ctrl+click on a strip's
name in the Faders view to add a part (today a click selects one), and a measure of what the scope frames cost next to
the audio of a busy song.

### Step 2: Note generators as the first cards (built, with what is left)

Built on 2026-11-30: a Notes section first in every Rack, with a Notes card (a picture of the notes) for a melody, and
an Euclid card per Euclid row plus a Drum Rack card (the drum machine as a button that lists the machines having every
sound of the part and writes `.bank("...")`, a 4 by 4 pad grid bottom-up as Live, a click plays the pad) for drums.
Expand, the fourth gutter button, the commands and a double click on a clip open the part's piano roll or step
sequencer over the Devices view (`ClipSlot`, `ClipOverlay`, `mountClipEditor`), one at a time, with the part's Rack;
the strdltn::Clip tab, its page and its bundle are gone. Cards fold to a slice and the Racks are compact when several
are shown (the maintainer's notes of 2026-11-30). How it works: "Rack" and "Clip editors" in `doc/ARCHITECTURE.md`.

Left:

- The Euclid card unfolds only into the step sequencer; the ring and its three knobs inside the card are not built.
- Pads take no MIDI note yet (step 4's map mode writes `// @pads`).
- The drum machine list reads the Browser's sound list, so a machine whose samples are not listed yet is missing.
- The piano roll in a short bottom panel has few rows; maximizing the panel was not used because it hides the editor
  and slows the engine page's timers (measured in step 1's probes).

### Step 3: Arrangement and Session as two tabs (built)

Built on 2026-11-30: strdltn::Session is its own tab next to strdltn::Arrangement (one host class and one page script
feed both), the mode switch is gone, and a cell launches its part alone from the next bar line (loop of that section,
or stop), without writing the code. How it works: "Arrangement view" and "One clip" under "Quantized launch" in
`doc/ARCHITECTURE.md`; checks A5 to A11. The two bottom-panel tabs were removed later the same day: the song tab's
Arrangement and Session modes show the same (see the drawer). Left: a "back to the
song" for one part without a scene launch, and clip launches recorded by Record Automation.

### Step 4: MIDI in the Rack (built, with what is left)

Built: the Faders view's MIDI mode is gone (drawer), the MIDI button of the Rack sets MIDI out and in, the generator LED,
`.midiin('Port')` played by the engine, and map mode for Rack knobs ("MIDI in the Rack" in `doc/ARCHITECTURE.md`). Left:

- **Pads:** map mode on a Drum Rack pad writes `// @pads bd:36 sd:40` above the part (only pads that differ from the
  General MIDI map), read by MIDI in and by recording (`src/shared/midiRecord.ts` uses the GM map today).
- **Badges:** the mapped CC as a badge on a knob in map mode; Delete on a mapped knob takes the knob off (`unmapKnobEdit`).
- **More controls:** the same map mode on faders, macro knobs and firmware knobs; a C button in the Devices toolbar.
- **Latency:** measure a key to its sound through the host bridge and write the number in `doc/ARCHITECTURE.md`.
- **Integration test:** a map with fake MIDI in and one monitored note (`midiInject`).

### Step 5: Clips in the Arrangement and the Session as in Live (built)

Built on 2026-11-30 with several clips per part: an object of named strings chosen by one `"<A@4 B@8>".pickRestart(X)`
selector ("Clips of a part" under "Arrangement view" in `doc/ARCHITECTURE.md`), checks C1 to C13. Left: a selection of
several clips or a time range, a drag of a section's edge in the ruler, the copied clip as text on the system clipboard,
a migration of songs written with `part(LIST)` and `NAME_IN` (they stay read-only to the gestures), and a run cut in
two that goes on from the middle of its clip (`pickRestart` starts it again).

### Step 6: Scale lock in the piano roll, and the song's scale (built)

Built on 2026-11-30: "Scale lock and the song scale" in `doc/ARCHITECTURE.md`, checks S1 to S8.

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

## 14. Rack component ideas

Every function of the reference has its place in the Rack (`doc/DEVICES.md`). What the first list also proposed and is not
built:

- **Preset browser** for `progNum`: the firmware's preset by number and name, picked from a list, inside the firmware's panel.
- **Input badges**: "mouse X" or "tilt" on the knob that `mousex`, `mousey` or a motion sensor drives. Today the knob draws
  the signal's range without its dot.
- **Slices lit while they play** on the `chop`, `slice` and `splice` cards, over the sample's own waveform.
- **Compressor gain reduction** while the part plays.
- **MIDI out in the chain**: `ccn`, `ccv`, `nrpnn`, `nrpv` as small faders with the CC's number. The MIDI button of the
  Rack's head has the port and the channel.
- **Visual cards**: `_spectrum`, `_pianoroll`, `_spiral`, `_pitchwheel` at the end of the chain, beside the inline one.
- **Colon strings on the knobs**: `delay(".8:.125:.5")` sets three controls; the knob of the first says `~ modulated`.

## 15. Rack: the Notes picture, `orbit()` as a jack, a readable folded chain, the Sound card (asked by the maintainer on 2026-12-02)

Planned, not built. The mini-notation picture and `orbit()` as a jack are set for 0.8.5, the empty Notes card is a 0.8.0 bug; the rest is not scheduled.

### Notes card shows nothing

Seen on 2026-12-02 in the Rack of a part of `demo.strudel` with the song stopped: the Notes card is an empty black
box. `src/devices/components/note.ts` is meant to draw the part's notes as small bars in the track color, so either
the generator carries no notes for this part (a `note()` built from a variable or a signal, not a literal) or the
canvas is drawn before it has a size. Find which first. The picture to aim for is the clip body of the Arrangement
(`drawClipBody` in `src/arrangement/timeline.ts`): each note at its place in the cycle and its height in the
part's range. Take that drawing out into `src/ui/` as one shared routine and use it in both, no second copy. Where
the notes come only from the engine (no literal), read them as the clip editors do (`clipQuery`), for one cycle or
the part's loop length.

### `orbit()` as a jack between Racks

An `orbit(n)` card shows a plug hole, as the strips of the Faders do. With several Racks in sight, a cable runs from
the jack of one Rack to the Rack of the orbit it sends to, animated as in the Faders (the swing of the cable, the
pulse while sound flows). Dragging a cable to another Rack writes the `orbit` of the part, as a cable does in the
Faders (`duckEdits` and the orbit edits in `src/shared/chains.ts`): the code stays the only record. To do first:
take the jack and the cable out of the Faders (`src/mixer/cables.ts` and the jack drawing in `src/mixer/main.ts`)
into `src/ui/` so the Faders and the Devices view use the same pieces. The pulse follows the meter stream only while
the view is in sight (the rule of the performance round).

### Folded Rack: a readable chain

Today a folded Rack is one line, the chain as code with a dot between calls (`src/devices/chainRow.ts`). Wanted:
each call a small block of its own with more space between, in the part's color, its name on top as in the code
(`.lpf(`), and its parameters as small knobs inside the brackets, each with its name, so the row still reads as
functional notation: `s(...) . lpf( [cutoff] [q] ) . room( [size] )`. A click on a name unfolds that one device
and keeps the rest of the chain folded, as the partial fold of the Rack does now. The knobs write the code as the
Rack's knobs do (`src/devices/` knob pieces), no second knob. Open question: how wide a row may get before it
wraps; the Devices panel is often 150-250 px high.

### Sound card: name, layers, and a small arrangement

Seen on 2026-12-02: a melody part whose `s` is a pattern over time (`s("<Count@10 Intro@16 ...>")`, a sample per
section of the song) shows a card titled `s` with the raw string cut off, which says nothing. Wanted:

- Title "Sound", not `s` (the code name stays in the tooltip and in the folded chain).
- Inside, the sample or synth name, in a select box that lists the sounds of the Browser (`p.browser.all()`, the
  catalog the Rack already gets): picking one rewrites the name in the string, as a drop from the Browser does.
- Layers: the card is a list of sounds, one select per layer, and "+" adds one. Layers are written with the
  mini-notation comma, which plays them together: `s("sawtooth,supersaw")`. Removing a layer takes its name and
  its comma out. One undo step each, the code stays the only record.
- A string that does more than name one sound (layers, a change over time, anything) shows the mini-notation
  picture below, with the sound select as its leaf. "Arrange" opens the same picture as a popup, wide.
- The basic waveforms (`sawtooth`, `square`, `triangle`, `sine`, and the others upstream knows by shape) draw as a
  synth with one operator: the waveform's shape with its name in it. Asked by the maintainer on 2026-12-04. Any
  other synth or sample with a name (`supersaw`, a firmware, a bank sample) shows only its name in the select, no
  shape. So only the known forms have a picture; everything else is text. The shape has to be one a user knows at a
  glance, as on the waveform selector of a hardware synth: a ramp with a vertical drop for saw, a square step, a
  triangle, a smooth sine, a jagged line for noise. Look at how synths and pictures on the web draw them, then draw
  our own path (a canvas routine in `src/ui/`, one copy for every view that shows a waveform); a picture from the web
  goes in only with a license that allows it (house rule "Other people's work").

### One picture for any mini-notation string

Asked on 2026-12-02 after the Sound card above: special cases (layers, `<a@10 b@16>`) would not cover what
mini-notation can say, and would break on the next combination. So one picture for every string, in every place a
string is shown (the Sound card, the Notes card, the step rows, the clip popups), with only the leaf changing by
context.

What mini-notation can say (read in `@strudel/mini` 1.2.6, `krill.pegjs` and `mini.mjs`). Every construct is one of
four things, and the picture has one way to show each:

| What it does | Syntax | How the picture shows it |
|---|---|---|
| Divides a time span among children | `a b c`, `[ ]`, `@n` and `_` (weights), `!n` (repeat), `.` (feet) | Boxes side by side, widths by weight |
| Layers children over the same time | `,` inside `" "`, `[ ]`, `< >` or `{ }`; `{ }%n` (polymeter, each layer its own step) | Lanes, one under the other |
| Picks one child per cycle | `< >` (in turn, weights in cycles), `|` (at random, seeded) | Blocks along the cycles; random ones with a dice mark |
| Changes time or presence of a child | `*n`, `/n` (also with a pattern: `*<2 3>`), `(k,n,r)` Euclid, `?` and `?0.3` (chance, seeded), `~` and `-` (rest) | A badge on the box; rests as gaps; chance as a faded event |
| Builds a value | `:` (`bd:3`, `c:maj`), `..` (`0..3`), `^` (step marker) | The leaf's label |

The picture is drawn from two things, never from a copy of the rules:

1. **What plays**, from upstream: the string queried as a pattern by `@strudel/mini` over its period (`period()` in
   `src/shared/mini.ts`, capped at 64 cycles). Each event carries the places in the string of the words that made it
   (`withLoc`, `context.locations`). This is the truth for every construct, also the ones we cannot write, also
   random ones (Strudel's randomness is seeded by the cycle, so a query gives the same answer each time).
2. **The tree**, from upstream's parser (`mini2ast`), with the place in the string of every node.

Joined by place: a node of the tree owns the events whose words lie inside its text. From that, with no rule of
Strudel written again:

- **Lanes**: a layer (`,`) owns its events, so each layer gets its lane, nested layers nested lanes.
- **Blocks**: a node that owns events for one cycle or more is drawn as a block over those cycles (the arrangement
  level: `<Count@10 Intro@16>` gives a block of 10 cycles and one of 16). A node inside one cycle is drawn as boxes
  inside the cycle (the pattern level). One zoom, two levels of detail: blocks when zoomed out, steps when zoomed in.
- **Events**: small marks in the boxes, colored by the word that made them; hovering a word lights its events and
  the other way round.
- **Badges** for what changes time or presence (`*2`, `/4`, `(3,8)`, `?`, dice), read from the tree.

Editing is a separate, smaller layer: only gestures whose effect on the text is exact, each one a text edit at the
place of the node it touches, so a construct the edit does not know survives untouched:

- the leaf: replace one word (the sound select, a note, a number), always allowed;
- a layer: add (`,x` at the end of that stack) or remove (the word and its comma);
- a block of `< >` or a box of a sequence: drag its edge (writes its `@n`), drag it to reorder (swaps two texts),
  delete it;
- a badge: change its number (`*2` to `*3`).

Anything else is shown but not edited there, with the reason on hover and a click to the code, as the clip editors
already do with what `src/shared/mini.ts` refuses. The leaf is the only part that knows the context: a sound select
in the Sound card, a pitch in the Notes card, a bar height for numbers (`gain`, `pan`), a chord name for `chord`.

What lies outside the string (`.slow(4)`, `.every(...)`, `arrange(...)`, a `slider`) changes what is heard but not
the string. The picture shows the string as written; a toggle "as played" queries the whole part instead, read only.

Risks and the spike to run first (MN1): that every event of a real string maps to at least one word (an argument
pattern such as `*<2 3>` adds its own location), that node spans built from events stay right for rests and `?`,
and the cost of querying 64 cycles of a long string on each edit. Run it in Node on every string of
`strdltn-template/` and `strdltn-template/reference/` (the same corpus as `mini.test.ts`). Our own reader
`src/shared/mini.ts` stays for the clip editors that write whole strings; the picture does not use it for drawing.

## 16. MIDI and audio files dropped into a song (asked by the maintainer on 2026-12-02)

Planned, not built, not scheduled.

A `.mid` file dropped from the Explorer (or the Browser) into a song makes one part per instrument of the file, each
a `$name:` line with the notes as mini-notation and a default sound: `$piano: note("c4 [e4,g4] ~ c5@2").s("sine")`.
A drum track (channel 10) becomes `s("bd ~ sd ~, hh*8")` with the General MIDI names. The code is the only record:
nothing of the file is kept beside the song.

What exists already:

- `src/shared/smf.ts` `readSmf` parses a file (format 0 and 1, running status, SysEx), written for the tests of
  Render to `.mid`. `src/shared/gmDrums.ts` maps drum words to General MIDI notes; the reverse map is the same table.
- `src/shared/mini.ts` and the clip editors write notes on a grid as mini-notation for one part.
- The sibling project `m4l-gugelhupf` (same author, same AGPL-3.0 license) turns a Live MIDI clip into mini-notation
  in `src/lib/mini/unparse.ts`, `eventsToMini`: notes quantized to `grid` steps a bar, notes on one step stacked
  `[a,b]`, empty steps `~`, a held note `name@k`, one token per step; round trip tested in
  `src/lib/mini/__tests__/roundtrip.test.ts`. Take the method, written again in our style under `src/shared/`, with
  our note names (`src/shared/` pitch helpers) and our tests.

Steps:

1. Split the file into instruments: by track, and within a track by channel; a track with a name gives the part its
   name (`$piano`), else `$midi1`, `$midi2`.
2. Length and grid: the tempo (`FF 51`) and the time signature (`FF 58`) give the bars and `setcps` if the song has
   none; the grid is the coarsest of 4, 8, 16, 32 steps a bar that keeps every note within a tolerance of its time.
   A file longer than a few bars becomes `<bar1 bar2 ...>` with one bar per step of the alternation, or `@n` blocks
   for repeated bars.
3. Write: chords with `,`, held notes with `@k`, rests with `~`; velocity as `.velocity("...")` only when it varies.
4. Insert at the drop point, one line per instrument, as one undo step, through the existing drop path of the editor
   (`DROP_MIME`, `src/shared/drop.ts`).

Open questions: what to do with a piano track of hundreds of bars (a cap and a message, or `arrange()`); polyphony
that overlaps across steps (split into two lines, or `legato`); whether the default sound is `sine` or the
General MIDI program of the track mapped to a sound of the Browser.

### An audio file

A `.wav` (and `.mp3`, `.ogg`, `.flac`) dropped into a song makes a part that plays it as a clip:
`$vox: s("vox").slow(4)`, the file once every 4 cycles at its own speed, 4 being its length in bars at the song's
tempo, rounded up. The file is copied into the project's `samples/` folder (the name made safe and unique) and added
to `samples/strudel.json`, so the sound has a name and the song still plays on strudel.cc once the folder is pushed,
as `demo.strudel` does with its vocals. A file already inside `samples/` is used where it is.

Open question: which form a clip takes. `.slow(n)` keeps the pitch and drifts from the bars when the tempo changes;
`.loopAt(n)` follows the tempo and changes the pitch; `.fit()` and `.splice()` cut it into slices. A menu at the drop
point, with `.slow` as the default, is the likely answer.

### Where a file can be dropped

| Target | MIDI file | Audio file |
|---|---|---|
| The code (Strudel editor) | One line per instrument at the drop point | One line playing the file |
| The code (native text editor) | The same, through VS Code's `DocumentDropEditProvider` | The same |
| The Arrangement, on a lane at a bar | The notes of the file as a clip of that part from that bar (`<~@k ...@n>`); on empty space below the lanes, new parts | The file as a clip of that part from that bar, or a new part on empty space |
| The Session, on a cell | A clip of that part in that cell | A clip of that part in that cell |
| A clip editor (piano roll, step grid) | The notes into the clip shown, from the bar under the pointer | Its sound replaces the clip's sound |

Each is one undo step and writes only code (the golden rule). The Arrangement and the Session write through the clip
edits they already have (`src/shared/clipEdit.ts`, `src/shared/clipLaunch.ts`); the converters (MIDI to
mini-notation, audio to a clip) are shared by every target.

A spike first (D1): whether a file dragged from VS Code's Explorer or from the OS reaches a webview at all. Measured
on 2026-11-29: a drag from the Browser does not reach the Strudel editor's page with a real mouse (every webview is a
renderer of its own), which is why the drop relay exists ("Drop relay" in `doc/ARCHITECTURE.md`). A drag from the
Explorer carries a file, not a Browser item, so the relay does not know what was dragged. Ways to try: VS Code's
webview drop with Shift held, the `DocumentDropEditProvider` for the native editor, and "Insert into song" in the
Explorer's context menu as the way that always works.

---

## 17. Engine replacement (0.10.0)

Research for replacing superdough with an engine that renders every voice in one AudioWorklet, done on 2026-12-03.
Nothing here was played or measured: "read" means read in code, "expected" means it follows from the code but was not
run. This section holds research only, no patch text: upstream Strudel's `AGENTS.md` says that code, docs, issues and
pull requests must not be written by LLM agents, so any contribution upstream is written by the maintainer.

### State upstream

- **supradough is deleted.** Commit `f440d7869c` "remove supradough" (2026-10-15) on `codeberg.org/uzu/strudel` main
  removes `packages/supradough/` and `packages/webaudio/supradough.mjs`. npm `supradough@1.2.4` (2025-11-12) is the
  last release, and it lacks the fix for an unstable filter (#1593, merged the same day after the publish:
  `TwoPoleFilter.update` has no clamp on `c`). No change to supradough can be sent upstream.
- **Its successor is `dough-synth`**, a C engine compiled to WASM (`codeberg.org/uzu/dough`, npm `dough-synth` 0.5.1 of
  2026-12-02), wired into Strudel by a new package `@strudel/dough` (`Pattern.prototype.dough()`,
  `pat.onSchedule(doughOutput)`), which is not on npm yet. `dough-synth` was not analysed: its README asks AI agents not
  to process it, so the maintainer reads it.
- **`defaultOutput` becomes `onSchedule`** (commit `4a0d9de664`, not on npm yet), with or without a new engine; see
  `doc/TODO.md` "Later".

So 0.10.0 is not planned on supradough. The checklist below was made from supradough 1.2.4 against superdough 1.3.0,
and holds for any engine that replaces superdough, `dough-synth` included.

### Checklist for a replacement engine

What strdltn and `demo.strudel` use, and what supradough 1.2.4 lacked (read). Sizes: S under a day, M a few days, L a
week or more, all estimates. "Outside" means from our own glue, without a patch or a fork.

| # | Gap in supradough | What it needs | Size | Outside? |
|---|---|---|---|---|
| G1 | No orbits: `orbit` is never read, one output for every voice | One sum and one output per orbit | M | Expected yes: one worklet node per orbit, routed by `orbit` in our glue |
| G2 | Nothing per part to tap (Faders, Rack spectrum, `chainMeters.ts`) | Follows from G1 if a part has its own orbit | S after G1 | Partly: one node per part |
| G3 | No reverb (`room`, `size`, `fade`, `lp`, `dim`, `ir`) | A reverb per orbit | L | Yes after G1: Web Audio `ConvolverNode` sends per node |
| G4 | One global delay set by the last voice; no `delaysync`, no feedback clamp | Delay per orbit, `delaysync` from `cps`, clamp at 0.98 | S-M | Partly: sync and clamp in the glue; per orbit needs G1 |
| G5 | No duck (`duckorbit`, `duckonset`, `duckattack`, `duckdepth`) | A gain ramp on an orbit's sum | S after G1 | Yes: a `GainNode` per orbit node |
| G6 | No `djf`, `dry`, `bus`, `busgain`, `bmod` | Per-orbit filter and sends | S each after G1 | Yes with per-orbit nodes |
| G7 | No analyser (`.scope()`, `analyze`, the scopes stream) | An analyser send per orbit | S | Yes after G1/G2 |
| G8 | Filters: one 2-pole SVF, no `ftype`, q on another scale, own envelope formulas, `fanchor` unused, no filter LFOs, no #1593 fix | superdough's filter maths | M | No |
| G9 | No FM matrix (`fmi2`...), vowel, phaser, tremolo, compressor, `shape`, `distorttype`, `lfo`/`env` modulators | Per-voice DSP for each | M-L | No |
| G10 | Synths: no wavetables, no zzfx, supersaw params ignored and a stereo bug, levels scaled by 0.2 | Inside the voice | M | No |
| G11 | No sound registry: soundfonts (`gm_*`), our firmwares (`vibefm1`, `fm1`), custom sounds | Register a buffer set or an outside source | M | Partly: soundfonts decoded by us and sent as samples (expected); firmwares stay outside |
| G12 | First hit of each `s:n` is silent: the note is sent before its sample is decoded | Wait for the buffer, or a preload call | S | Yes: the glue awaits the decode or preloads after evaluation |
| G13 | No `begin`, `end`, `loop`, `loopBegin`, `cut`, `clip` semantics, negative `speed` | In the sample player and the gate | M | No |
| G14 | Every sample is cut at the hap's end (superdough plays it whole unless `clip`, `loop` or `release`) | Gate samples as `sampler.mjs` does | S | Partly: the glue sets the duration to the sample length (expected) |
| G15 | No polyphony limit (superdough: 128); O(n) queue insert and voice removal | Cap voices; a heap or ring buffer | S | No |
| G16 | No one-off play (Browser previews on orbit 99) and no list of loaded sounds | Export a `play(value, time)` and the list | S | Yes: our own glue |
| G17 | The processor listens only to `this.port` | Accept a transferred `MessagePort` | S | Yes with our own processor ("Worker to worklet" below) |

Also read: supradough has a chorus superdough lacks; its pan, `coarse`, `crush`, pitch envelope and vibrato are close;
its ADSR and filter envelope curves differ (expected to sound different). It hard clips to -1..1 before our limiter
(expected harmless at normal levels). An offline render becomes possible, since the engine runs without Web Audio. If
gaps were raised upstream, the order would be G1 first (everything per orbit depends on it), then G12 and G14 (songs
sound wrong without them), G17, G4, G15, then G8, G9, G10, G13, last G11.

### What strdltn changes to switch

Every place that calls superdough internals or relies on its graph (read in our code):

| Place | What it uses | With a worklet engine |
|---|---|---|
| `defaultOutput` in `src/webview/main.ts` | `webaudioOutput` per hap, `chainMeters.wrapOrbits()` | Our own glue posts each note (and sample loads) to our node; under the `onSchedule` name |
| `src/webview/chainMeters.ts` | Wraps `controller.getOrbit`, proxies `connectToOutput` | Meters on our per-orbit or per-part nodes (G1, G2) |
| `src/webview/limiter.ts`, Record, Render, master meter in `main.ts` | `controller.output.destinationGain` | Works while superdough's controller stays the destination path; else our own master node |
| `src/webview/streamBus.ts`, `fm1/index.ts`, `vibe/index.ts` | `getOrbit(orbit).summingNode`, `getReverb`, `getDelay` | Our own per-orbit bus with its own reverb and delay (G3) |
| `fm1/index.ts`, `vibe/index.ts` | `registerSound`, `soundMap.setKey` | The glue routes firmware names to the firmware host before the engine (G11) |
| Sound list in `main.ts`, `diagnose.ts` | nanostores `soundMap` | Our own list of loaded and known sounds (G16) |
| Previews in `main.ts` and `src/browser/preview.ts` | `superdough(value, at, duration)` on orbit 99 | A one-off note on our node (G16) |
| `samples(...)`, `registerSamplesPrefix`, `aliasBank` in `main.ts` | superdough's sampler and our cache URLs | Resolved URLs to our loader; `bank` and `n` joined into `s:n` keys by the glue |
| `registerSoundfonts` in `main.ts` | `@strudel/soundfonts` on superdough | Decode soundfont buffers ourselves (G11), or drop `gm_*` |
| `src/shared/rack/*`, `filterCurve.ts`, `envelope.ts`, `waveform.ts` | Draw superdough's curves and ranges | Redrawn for the new engine's curves (G8, G10) |
| `src/shared/chains.ts` | Writes `.duck()` and `.orbit()` code | No change; the sound of `.duck()` needs G5 |
| `src/shared/audioProbe.ts`, the stutter probe | Count late and dropped notes at the superdough call | The count moves to our glue; drops inside the worklet are not visible |

`@strudel/webaudio` 1.3.0 already registers the supradough worklet module, so our pages load it today without using it
(read); a later `@strudel/webaudio` will not.

### Worker to worklet

Can a Web Worker evaluate the song and send notes into an AudioWorklet over a `MessageChannel`, with no note passing
the page's main thread? With superdough no: every note builds Web Audio nodes, and those exist only on the main thread
(read; spike E4 measured that a worker does not help it). With an engine that renders in a worklet, feasible in
principle (expected, nothing built or measured). It needs:

1. Our own worklet processor that takes a port transferred in (the page makes a `MessageChannel` and posts one end to
   the worklet through `node.port`, the other to the worker). With supradough this was possible without a patch:
   `dough.mjs` exports `Dough` and has no imports.
2. A clock from the worklet: the worker cannot read `currentTime`, so the worklet posts it (or its sample count) every
   few ms, and the worker schedules ahead from it as the Cyclist does with `getTime`.
3. Decoding: `decodeAudioData` exists only on an `AudioContext`, so decoding stays on the main thread (once per
   sample, not per note), or moves to WebCodecs `AudioDecoder` in the worker (expected available in VS Code's
   Electron, not checked). Decoded channels go to the worklet once, transferred.
4. Every call a song makes on the page still forwarded (sliders, scopes, pianorolls, Hydra, MIDI out, firmwares): E4
   found 10 kinds for the demo. Firmware notes still go to the page.

The gain would be that the main thread no longer builds a graph per note, not a better clock (E4: a worker clock is as
late as a main-thread timer). Whether a worklet engine costs less than superdough's node graph is not measured, and
with the gaps open a song would sound different, so a comparison is not like for like. For `dough-synth` (WASM in a
worklet, and a `dough-sab.wasm` that suggests a SharedArrayBuffer build) the same question is open.

### Open questions for upstream

For the maintainer to ask on the Strudel community channels or Codeberg:

1. Is `dough-synth` with `@strudel/dough` the planned replacement for superdough in the REPL, and when? Will
   superdough keep getting releases meanwhile?
2. Will `@strudel/dough` be published on npm, and will it pin `dough-synth`?
3. Does `dough-synth` have, or plan, orbits with their own outputs, reverb, duck and analyser taps, so a host can meter
   each orbit?
4. Can a host register its own sounds (soundfonts, outside sources) with it?
5. Is feeding it from a Web Worker over a `MessagePort` or a SharedArrayBuffer a supported use?
6. When do the `defaultOutput` -> `onSchedule` rename and the `@strudel/pattern` split reach npm?
7. Is our name fine with them (the naming question under "Decisions waiting for the maintainer" in `doc/TODO.md`)?

## 18. Stage window: visuals and a copy of the code (0.9.0, asked by the maintainer on 2026-12-04)

The engine page is also the stage. It can be moved to a window of its own (`workbench.action.moveEditorToNewWindow`),
for a second screen or a projector, and keeps playing (measured, "Integrated browser as the engine's page" in
`doc/ARCHITECTURE.md`).

- Two switches in one row of the library view, under the search, each a boolean setting, so the view and the Settings
  show the same. They are the Browser's chips, lit while on (`src/browser/viewToggles.ts`), not a new kind of control:
  `strdltn.visuals.inEditor` ("Visuals in editor", default on) and `strdltn.stage.showCode` ("Code on stage", default
  on). The defaults are a guess for the maintainer to confirm. The stage always shows the visuals, the editor always
  shows the code.

| Visuals in editor | Code on stage | Editor tab | Stage | For |
|---|---|---|---|---|
| on | on | code and visuals | visuals and code | The default: the stage mirrors the editor |
| on | off | code and visuals | visuals | The coder sees the visuals, the audience a clean picture |
| off | on | code | visuals and code | A live coding show: a calm editor, the whole show on the projector |
| off | off | code | visuals | The least drawing |

- "Visuals in editor" off: the song's webview draws no Hydra, no scopes and runs no Drawer, in both engine hosts.
  Built in stage 2.
- "Code on stage": built in stage 3 ("Engine page" in `doc/ARCHITECTURE.md`).
- Known limit: inside VS Code a toast, a menu or a hover over the stage tab holds its picture still while the sound
  goes on. Whether a stage in its own window is hit less is not measured.

## 19. Settings window (0.9.0, asked by the maintainer on 2026-12-04)

The options have grown: 23 settings in `package.json` today (editor 5, firmware 5, samples 3, render 2, MIDI 2,
library 2, engine 1, visuals 1, panels 1, arrangement 1), and this branch adds more. A user should reach every one
of them from the library view.

- A gear button in the header of the library view opens "strdltn settings" as an editor tab.
- The page is made from `contributes.configuration` in `package.json` (type, `enum`, default, description), not from a
  list kept by hand. A unit test fails when a setting has no control, so every setting of a release is reachable.
- A control per type: checkbox, dropdown, number, text, folder picker, list editor. Reset per setting.
- Groups: Engine, Visuals and stage, Editor, MIDI, Samples and library, Firmware, Render, Experimental. The group of
  a setting comes from its id, with a small table for the ids that do not say it.
- It reads and writes VS Code's own settings (`workspace.getConfiguration`), for the user or for the workspace, and
  follows a change made elsewhere (`onDidChangeConfiguration`). VS Code's Settings keep working.
- Read-only rows for what a user asks about: the engine host in use, the VS Code version and whether it has the
  integrated browser, which bundled binaries loaded.
- The two switches of section 18 stay in the library view and are in the settings window too.
- Pieces to reuse: the views' form controls in `src/ui/`. The parsing of the configuration is a pure function in
  `src/shared/` with a unit test.
- Size: about half a day. After stage 3.

## 21. Priority helper on macOS (spike)

A first script for the maintainer's Mac, `scripts/macos-raise.sh`, not wired into the extension. Written on Windows
from XNU's, Chromium's and Apple's source and docs; nothing in it has run on a Mac. Its test is MAC1-MAC9 in
`doc/PENDING-TESTING.md`; what the test answers decides what goes into the extension. The earlier research with the
Linux half is `C:\Users\jaime\src\strdltn-native\RESEARCH-PRIORITY-MAC-LINUX.md`, outside the repo.

### What the script does

- `sh scripts/macos-raise.sh` (read only, no root): the machine (macOS version, chip, performance and efficiency
  cores, power source, Low Power Mode), each running VS Code (Visual Studio Code, Insiders, Code - OSS, VSCodium, by
  bundle id) with its App Nap default and the code signature of its renderer helper, then every renderer of that VS Code
  of this user: its nice value, the role Chromium gave it, and for the one with an AudioWorklet thread every thread with
  its name, policy, priority, base, cap and CPU. It marks the audio thread (webview or engine page, by its name) and
  the main thread `CrRendererMain`. Last, the audio service's threads above default (Core Audio's real-time thread is
  expected there) and what `--raise` would change.
- `sudo sh scripts/macos-raise.sh --raise`: for each renderer that plays, `renice -10` (root) and `taskpolicy -B`;
  App Nap off for that VS Code (`defaults write <bundle id> NSAppSleepDisabled -bool YES`, from its next start); Low
  Power Mode off when on. Each command is printed with its undo, the thread levels before and after, and the old values
  go to `/var/tmp/strdltn-macos-raise.state`.
- `sudo sh scripts/macos-raise.sh --undo`: puts the old values back. A renderer is put back only when its pid and start
  time are the ones recorded, so a reused pid is never touched.
- Thread names need python3 (ctypes on `proc_pidinfo`), which comes with the Xcode Command Line Tools
  (`xcode-select --install`, git needs them too). Without them `--check` falls back to `ps -M` (levels, no names) and
  `--raise` stops: it cannot tell which renderer plays.

### Known, read in source

- Listing another process's threads with names: `proc_pidinfo` with `PROC_PIDLISTTHREADS` (6) and
  `PROC_PIDTHREADINFO` (5) gives `proc_threadinfo` with `pth_name` (64 bytes), `pth_policy`, `pth_curpri`,
  `pth_priority` (base) and `pth_maxpriority`. The only check is the same uid (`proc_security_policy`,
  `CHECK_SAME_USER`), so no root. XNU `bsd/kern/proc_info.c`, `bsd/sys/proc_info.h`
  (github.com/apple-oss-distributions/xnu). `ps -M` lists threads with priorities but no names (ps(1)); `spindump`
  (root) prints thread QoS, darwinbg and importance (spindump(8)).
- Changing one thread of another process (`thread_policy_set`: time constraint, precedence) needs its task port.
  `task_for_pid` is refused for a target without `get-task-allow`, also to root and to a debugger
  (developer.apple.com, `com.apple.security.cs.debugger`; Apple DTS, developer.apple.com/forums/thread/701647). VS
  Code's renderer helper has only `com.apple.security.cs.allow-jit`
  (microsoft/vscode `build/azure-pipelines/darwin/helper-renderer-entitlements.plist`). So the audio thread cannot be
  raised from outside, by any script.
- `setpriority(PRIO_PROCESS)` (`renice`): a lower nice needs root (`donice`, `bsd/kern/kern_resource.c`). The nice
  value goes into the task's base priority (`task->importance`, "factor in 'nice' value", `osfmk/kern/task_policy.c`),
  which only a thread without a QoS class uses: a QoS thread's priority is the QoS's own number
  (`thread_recompute_priority`, `osfmk/kern/thread_policy.c`, with the comment "TODO: factor in renice priority here?").
- Priorities (`osfmk/kern/sched.h`): 97 and up real-time, 47 user-interactive QoS in the frontmost app (46 otherwise),
  37 user-initiated, 31 default, 20 utility, 4 background. A thread's cap (`pth_maxpriority`) is 63 in a normal
  process, 28 when the task's CPU is suppressed, 4 when it is low-priority CPU (`task_policy.c`).
- Chromium on macOS sets each renderer's priority itself through its task port (`base/process/process_mac.cc`):
  user-blocking is `TASK_FOREGROUND_APPLICATION`, user-visible is `TASK_BACKGROUND_APPLICATION`, best-effort is
  `TASK_BACKGROUND_APPLICATION` plus a suppression policy "to match the effect of App Nap" (low-priority CPU, timers
  coalesced at latency tier 5, suppressed CPU). The role reads back for a process of the same user through
  `getpriority(PRIO_DARWIN_ROLE, pid)` (6; foreground is 1, background 4; `proc_get_darwin_role`,
  `proc_task_role_to_darwin_role`). The suppression cannot be read or lifted from outside (task port); a cap of 28 or
  4 on the renderer's threads shows it.
- `taskpolicy -B -p <pid>` is `setpriority(PRIO_DARWIN_PROCESS, pid, 0)`, allowed for the same user
  (apple-oss-distributions/system_cmds `taskpolicy.c`; `do_background_proc`). Whether a process is in darwin
  background cannot be read back: `getpriority(PRIO_DARWIN_PROCESS, pid)` answers for the caller, not the target
  (`get_background_proc` reads `current_task()`).
- Chromium's audio thread on macOS (from the research report): in a frame (a webview) it is the semi-real-time thread
  at `QOS_CLASS_USER_INTERACTIVE`; in a top-level page (the engine page) Chromium makes it a time-constraint thread
  itself (`SetPriorityRealtimeAudio`, `base/threading/platform_thread_apple.mm`).

### Expected, not tested

- The thread names show (the renderer's sandbox allows `pthread_setname_np`), as `Semi-Realtime AudioWorklet thread`
  in a webview and `Realtime AudioWorklet thread` in the engine page, as on Windows.
- `--raise` moves no thread that matters: the audio thread and most of Chromium's threads have a QoS class, so
  `renice` leaves them where they are. The script prints the levels before and after to show it.
- The engine page's audio thread is real-time (priority 97 or more) with no help, as on Windows.
- Chromium keeps a renderer that plays sound at user-blocking even when its tab is hidden; if not, the hidden song's
  renderer shows role 4 and a cap of 28 or 4, and nothing outside can lift it.
- App Nap does not nap an app that plays audio (Apple's energy guide), so turning it off is expected to change nothing
  while a song plays. Low Power Mode lowers the clock of the whole machine and is expected to matter on battery.

### Not known

- Whether a webview's audio thread at user-interactive QoS breaks up at all on a loaded Mac (Windows needed the helper
  because the frame's thread sat at a display priority below other work; an Apple chip has more performance cores).
- What the hint of `strdltn.engine.latency` does on macOS.

### What is left after the Mac test

- If the engine page is real-time and the webview is enough: on macOS the performance check names the engine page as
  the answer (as it does now) and Diagnostics' "engine threads" block lists the threads, read through `proc_pidinfo`
  (a macOS build of `strdltn-priority-helper` with `threads(pid)` only, or a `darwinThreads.ts` without a binary if
  one is found) in `src/extension/threadSources.ts`.
- If `renice`, `taskpolicy -B` or Low Power Mode off measurably helps: the performance check offers the command with
  its undo, as Linux's `raiseAllCommand` does (`src/shared/performanceThreads.ts`); strdltn never runs root itself.
- If the hidden webview's renderer is capped: say so in the performance check and point to the engine page.

---

## 22. The web page (0.9.0)

The whole tool as a page in a browser, with no VS Code, while the VS Code extension goes on from the same code. Planned on
2026-12-27 from the code and the docs. Nothing here is built and nothing was run. "Counted" means counted in the source that
day; "measured" points to a measurement in `doc/`; "expected" means not tested.

### Decisions taken on 2026-12-27

| Question | Decided by the maintainer |
|---|---|
| DJ, Push, sample pack import, wave editor, import from Ableton Live sets | 1.0.0 |
| Public beta | Yes, at WP7. 0.9.0 is WP1 to WP10 with WP14 |
| Browsers | Desktop Chrome and Edge, **and iPads and Android tablets** ("Browsers and tablets" below) |
| The interface between our code and its host | **A model of our own, not a copy of the `vscode` API.** The web page is expected to be the main product; the extension is the part that may be dropped one day. VS Code gets a thin adapter |
| Our name | `strdltn` stays and nobody has to be asked: the Strudel community knows it from Reddit and nobody objected |

### Summary

- One static site. Its top-level page holds the shell and the sound (`src/engine/`, already a top-level page today).
  The views (`src/webview`, `src/browser`, `src/mixer`, `src/devices`...) stay the pages they are, each in a frame.
- The host classes (`src/extension` today) talk to our own model: `Song`, `Project`, `Views`, `Actions`, `Settings`, `Notices`,
  `Store`. On the page the model is the real thing, in a Web Worker. In VS Code an adapter translates it to `vscode`.
- A feature is written once, in `src/shared`, a page, or a host class. Only the two hosts differ.
- First step: spike WEB1, which measures the sound with everything in one tab.
- The public beta: work packages WP1 to WP7. Share links, Web MIDI, settings and touch follow, before 0.9.0 is called complete.

### What 0.9.0 is for a user

A user opens an address, sees a song, clicks Play and hears it. The song tab (Strudel, Arrangement, Session), the
Browser, Faders, Devices with the Rack, the clip editors and Music Controls are the ones of the extension.

| Better than in VS Code | Why |
|---|---|
| Sound without the priority helper | A top-level page gets a real-time audio thread by itself: 5 underruns in 64 bars on 2 cores against 3780 in a webview (measured, `doc/PERFORMANCE.md` "Audio thread in a webview") |
| MIDI from the page | Web MIDI works in a top-level page, after a permission question. It is refused in a webview and in the integrated browser (measured) |
| Links to a song | The page has an address |
| No install; expected less memory | strudel.cc took about 0.9 GB against 1.95 GB for VS Code (measured). Our page will be above strudel.cc; how far is for WEB1 |

| Not on the page | Instead |
|---|---|
| fm1-live, the FM-1 flasher, the priority helper, the Linux and macOS performance parts | The WASM emulators stay. The rest is not needed or stays in VS Code |
| VS Code's text editor (mode "Text"), git, terminal, AI assistants, other extensions | Strudel's own editor. Files leave by zip or by a real folder |
| A folder on disk in Firefox and Safari | Browser storage, with zip import and export |

Out of scope: accounts, a server, storing songs for users, working together on one song, pushing to GitHub, a phone
layout, DJ decks.

### Architecture

#### What the code gives us (counted)

| Part | Files | Lines | `vscode` |
|---|---|---|---|
| `src/shared` | 224, and 177 tests | 26188, and 12422 of tests | None. One module imports Node (`nativeBinaries.ts`) |
| `src/ui` and the pages (`webview`, `engine`, `browser`, `mixer`, `devices`, `arrangement`, `clip`, `gallery`, `screen`, `welcome`) | 211 | 25409 | None. They reach the host only through `vscodeApi()` in `src/ui/dom.ts` |
| `src/extension` | 117 | 17509 | 100 modules, 15875 lines; 9 of them import only its types |

The 117 host modules by what the page needs of them:

| Group | Modules | Lines | On the page |
|---|---|---|---|
| Native, or the loopback engine server: `audioThread`, `threadSetup`, `threadSources`, `processPriority`, `linux*`, `windowsThreads`, `performanceCheck`, `nativeFm1`, `fm1Flasher`, `fm1-flash-worker`, `nativeBinaries`, `download`, `midiNative`, `midiLoader`, `midi-worker`, `engineServer`, `engineChannel`, `engineFiles` | 21 | 2555 | Left out |
| Only for VS Code's text editor: `partShading`, `partLenses`, `functionHover`, `functionHelp`, `editorSelection` | 5 | 229 | Left out |
| The rest | 91 | about 14700 | Runs in both |

The VS Code API used by the rest is about 90 names, types included. The most used, in modules out of all 100:

| Need | API used | Modules |
|---|---|---|
| Documents and edits | `TextDocument` 41, `Range` 21, `WorkspaceEdit` and `applyEdit` 12, `openTextDocument` 10, `onDidChangeTextDocument` 10 | `session`, `textEdits`, `songEdits`, `songHistory`... |
| Files | `Uri` 44, `workspace.fs` 22, `workspaceFolders` 15, `findFiles` 6, `createFileSystemWatcher` 3 | `files`, `samples`, `packs`, `firmware`... |
| Settings and state | `getConfiguration` 28, `onDidChangeConfiguration` 13, `ExtensionContext` 30 | 29 settings in `package.json` |
| Commands and keys | `registerCommand` 22, `executeCommand` 21 | 78 commands, 18 keys. `vscode.openWith` (9 calls) and `setContext` (7) are the built-in ones used most |
| Views and tabs | `createWebviewPanel` 5, `registerWebviewViewProvider` 4, `tabGroups` 9, `registerCustomEditorProvider` 1 | `surface`, `transport`, `visuals`, `viewModes` |
| Dialogs and notices | `showInformationMessage` 28, `showErrorMessage` 11, `showQuickPick` 8, `withProgress` 8, `showInputBox` 2, `showOpenDialog` 2 | many |
| Secrets | none | |

Node is used outside the native group in `firmware`, `hub`, `previews` (`createHash`), `enginePage` (`randomBytes`),
`previews` and `midi` (`worker_threads`), `png` (`zlib`), `diagnostics` and `measureAudio` (`os`), and as
`process.env` in `files` and `welcome`.

#### Options

| | Option | For | Against |
|---|---|---|---|
| A | VS Code's web workbench (Code - OSS as static files, or `monaco-vscode-api`) with strdltn as a web extension | Tabs, text editor, commands and settings come for free | The engine must still leave the webview, and the views stay frames in someone else's layout. A monthly VS Code to follow. A web extension runs in a worker with no child process and no Node `fs`, so every Node part is rewritten anyway. Weighed on 2026-12-02 too, and a page of our own was chosen |
| B | A thin shell of our own around the pages, with a new host written for it | Smallest download, no old code | The 14700 lines of host logic (text sync, Faders, Rack, clips, Arrangement, packs) are written twice, and every later feature too. This breaks "written once" |
| C | Our own shell, and `src/extension` behind an interface with two implementations | One code base for the logic and the views. VS Code keeps working at each step | We write and keep a small implementation of the API we use |

**Chosen: C, with an interface of our own.** The host classes stop using `vscode` names and shapes. A copy of the
`vscode` interface was weighed and dropped: it would change only import lines, but it promises to behave like VS Code in
every detail, for ever, and keeps ideas that do not fit a song (line and column positions, editor tabs, edits that may be
refused). The work it would save is small: of the 14725 lines of the 91 modules, 1291 name `vscode` (counted), 26
modules have 5 such lines or fewer, and 6 have none at all.

#### The model

| Ours | What it is | Replaces | Lines that name it today |
|---|---|---|---|
| `Song` | The text with `\n` line endings and offsets, never lines and columns. `edit([{ from, to, insert }])` is one undo step. A version number, `onChange` with the edits and who made them, `undo`, `redo` | `TextDocument`, `Range`, `Position`, `WorkspaceEdit` | about 370, in 44 modules |
| `Project` | Files by path from the project's root: `list`, `read`, `write`, `remove`, `watch`, and `url(path)` for a page to load one | `workspace.fs`, `Uri`, watchers, `asWebviewUri` | about 380, in 42 |
| `Views` | Show, hide, which are in sight, a message to one and from one, its saved state | Webview panels and views, `tabGroups` | about 100, in 28 |
| `Actions` | A named command with a title and a key; run one | `commands`, `setContext` | about 110, in 34 |
| `Settings` | Typed by the list in `package.json`; read, write, `onChange` | `getConfiguration` | about 50, in 23 |
| `Notices` | Say, warn, ask one of several, ask for a line, progress | Messages, quick pick, input box, status bar | about 95, in 34 |
| `Store` | Small values kept between visits, for the project or for all | `ExtensionContext` | about 30, in 26 |

The rest of the 1291 lines is mostly `Disposable` and events, which become one small `Signal` in `src/shared/`.
The counts overlap where a line uses two of them.

Rules of the model:

- It says what a song tool needs, in our words. A member goes in when a second caller needs it, not because VS Code has it.
- `edit` always lands or says why not, on every host. In VS Code an edit can be refused because the text changed
  meanwhile: the adapter retries on the new text (`DocumentWrites` in `src/shared/sync.ts` does this today) and the host
  classes never see it.
- `Song` is the one place where the adapter is not thin. In VS Code the user's typing, git and AI assistants
  change the document too, so it follows both ways, with `src/shared/sync.ts` as its core. `applyEdits`
  (`src/extension/textEdits.ts`) already takes `{ from, to, insert }`, so the edits of most views need little change.
- What only one host has (a real folder, native MIDI) is a capability of the model (`project.canOpenFolder`), never a
  question for the host's name.
- **Dropping VS Code one day** means deleting `src/host/vscode/` and the native modules. Nothing else may need to change;
  the lint rule below proves it every day.

#### Parts of the page

```
top-level page (origin of the app)                     Web Worker
+------------------------------------------+           +-----------------------------+
| shell: tabs, docks, menu, keys, dialogs  | messages  | src/extension, 91 modules   |
| engine: src/engine (sound, stage, MIDI)  | <-------> | src/host/web: documents,    |
|   +--------------+ +-------------------+ |           |   files, settings, commands |
|   | frame: song  | | frames: Browser,  | |           +-----------------------------+
|   | (webview.js, | | Faders, Devices   | |
|   |  silent)     | | (as they are)     | |
|   +--------------+ +-------------------+ |
+------------------------------------------+
```

- **The host in a worker.** In VS Code it is already another process that talks by messages, so nothing in it expects a
  DOM. In a worker it cannot block the scheduler, which runs on the page's main thread (spike E4).
- **The song tab is a silent webview** and the engine page plays, as with `strdltn.experimental.engineHost` =
  `browser`. That mode is complete for VS Code ("Engine page" in `doc/ARCHITECTURE.md`): clock, sliders, launches,
  meters, spectrum, firmwares, Record, Render. The price is known: the song is evaluated twice.
- **`acquireVsCodeApi`** is given to each frame by a small script, as `scripts/smoke/smoke.html` already does for
  `webview.js`. `getState` and `setState` are kept per view by the shell.
- **Colors:** the pages read 75 `--vscode-*` variables (counted). The shell sets them from one theme file.
- **Undo:** the song tab keeps CodeMirror's history. Undo in Music Controls is `SongHistory`, our own stack per song,
  and works as it is. The other views use that stack too on the page, where VS Code's document undo does not exist.
- **Commands, keys and settings** are read from `contributes` in `package.json` at build time, so both hosts have one
  list. The `when` clauses of our keys need only `==`, `=~`, `&&` and `||`.

#### standalone/

It is not the start of the host interface: it runs the unchanged extension in a real VS Code web server (VSCodium) and
stubs no API. What it gives us is the proof of the layout: the engine in a top-level page, the views as silent mirrors,
0 underruns in most runs on 2 E-cores (`standalone/README.md`), and the tools (`engine/gauge.mjs`, `app/cdp.mjs`).
The start of the frame half is `scripts/smoke/`.

Recommendation: leave it as it is during 0.9.0. Afterwards it becomes the web build in Electron, with files on disk and
native MIDI as extras. The VSCodium server (about 96 MB to download) and the proxy go away. If nobody uses the
standalone app by then, drop it (decision D8).

### One repo, two builds

| Folder | Holds | May import |
|---|---|---|
| `src/shared` | Pure logic | Nothing of a host, no DOM |
| `src/ui`, the pages | Views | `src/shared` |
| `src/host/model/` (new) | The model: types, and the parts that are the same everywhere (undo, `Signal`) | `src/shared` |
| `src/host/vscode/` (new) | The adapter from the model to `vscode`, and the native modules | `src/host/model`, `vscode`, Node |
| `src/host/web/` (new) | The model in the worker: storage, settings, messages to the shell | `src/host/model`, browser API |
| `src/extension` | Host classes, both hosts. Renamed `src/app` when the last one is moved | `src/shared`, `src/host/model` |
| `src/web` (new) | The shell in the top-level page | `src/shared`, `src/ui`, `src/engine` |

- **Build:** `scripts/build.mjs` keeps its targets and gets `--web`, which writes `dist-web/` (shell, worker, service
  worker, the pages, `functions.json`, the template). An esbuild alias picks `src/host/vscode` or `src/host/web`.
- **Two activation lists.** `activate()` is already a list of setup calls. The web gets a list of its own without the
  native and text editor parts; no `if (web)` inside a host class. What differs is asked as a capability
  (`host.can.midiFlash`), never as a host name.
- **The rule that keeps `vscode` out**, in three layers: (1) `no-restricted-imports` in `.oxlintrc.json` for `vscode`
  and `node:*` everywhere but `src/host/vscode` and the tests; (2) a second `tsconfig.web.json` without the types
  `vscode` and `node` (today's `tsconfig.json` gives both to every file), checked by `pnpm typecheck`; (3) the web
  bundle fails to build when either gets in.
- **Tests:**

| Test | VS Code | Web |
|---|---|---|
| Unit tests (186 files) | Same | Same |
| Contract test of the model (new): the same cases for edits, crossing writes, undo, `\r\n` files, files, settings, watchers | Runs as a step of `src/test/m0.ts` | Runs in Node against `src/host/web` with an in-memory file system |
| Integration steps of `src/test/m0/` | As today | The same step files. They use the test API of `activate()` (`src/extension/api.ts`) and DevTools gestures. A second runner starts Chrome with a throwaway profile and `--mute-audio` |

  A step says which hosts it runs in. The steps for native parts, the text editor and the engine tab are VS Code only.
  First target on the web is the smoke list (10 steps). CI builds both on every pull request.

### Engine and page

**One AudioContext** for songs, in the top-level page. The Browser's preview has a context of its own
(`src/browser/preview.ts`); on the page its previews go to the engine (`relay` of `preview` exists).

**Frames are kept for the views, never for the sound.** Three reasons: every page assumes it owns `document.body` and a
global message listener; `src/webview/main.ts` (1337 lines) and `src/browser/main.ts` (1758) hold module-level state;
and a frame with `sandbox` and without `allow-same-origin` gets its own process on desktop Chromium since version 127
[1], so drawing stays off the engine's main thread, as in VS Code. Mounting views directly in the page can come
later, view by view.

What a sandboxed frame costs, all to be checked in WEB1: no `localStorage`, its scripts need
`Access-Control-Allow-Origin` from the host, and the service worker does not serve it, so workspace samples for a
waveform (`src/ui/sampleBuffer.ts`) must come through a message. On Firefox, Safari and Android the frames may share
the main thread. iPads and Android tablets are supported, so WEB2 measures what that costs there.

**Autoplay click:** one per load, the overlay of `src/engine/audioStart.ts`. The Play button sits in a frame, so its
click may not count for the page: `allow="autoplay"` and activation across frames are for WEB1 to answer. The fallback
is a Play button in the shell.

**Transport:** `src/engine/control.ts` talks Server-Sent Events and POST to a loopback server. It becomes one
interface with two ends: HTTP for VS Code, a `MessagePort` for the page.

**COOP and COEP: not needed.** They are for `SharedArrayBuffer`, and the only use of it in `src/` is the native
`midi-worker.ts`. Do not turn them on: with `COEP: require-corp`, embeds and some remote files break. To be looked
at again with the engine replacement.

#### Isolation

A song is a program: it runs with `eval`, may fetch any address, and in the top-level page it can read everything its
origin holds: the other projects, and the handles of folders the user opened. The engine cannot go into a sandboxed
frame, because Chromium then takes the real-time audio thread away (measured). So the line is drawn between
origins:

| Origin | Runs | Can reach |
|---|---|---|
| App | The user's own projects | Their storage and folders |
| Shared (a second host name, the same files) | A song from a link | Nothing of the user. Storage is empty and temporary |

- A shared song opens as text and **never plays by itself**. Play is a click, below a line that says a song is code.
- "Keep in my projects" sends the text to the app origin. There it opens as text again, and the first Play of a song
  that came from outside (link, zip, GitHub) asks once.
- No secret is ever stored in the app origin: no GitHub token, no key. This is why pushing to GitHub is out.
- Two host names under one domain are two origins, so storage is separate. Different sites would be stronger
  (Chromium may put two origins of one site in one process [1]). Two host names are enough for storage.
- The page has a Content Security Policy like the one in `src/extension/editorPage.ts`. It cannot limit a song much,
  because a song needs `unsafe-eval` and `https:`.

#### Licenses

- The code is AGPL-3.0-or-later, as Strudel is. Section 13 asks a modified version that users reach over a network to
  offer them its source prominently [2]. The page shows "Source" in its menu and on the start screen, linked to the
  exact commit of the build (`__BUILD__` exists), with `LICENSE` and `THIRD-PARTY-NOTICES.txt` served beside it. This
  is our reading, not legal advice.
- The machine photos (`src/devices/machines/CREDITS.txt`) need their credits on the page.
- Default sounds are loaded from their own addresses, as strudel.cc does. We host none of them. For firmwares the page
  loads what the user picks and hosts no copy.

### Projects, samples and links

**Storage.** `workspace.fs` gets one interface with two back ends:

| Back end | Browsers | Use |
|---|---|---|
| Origin private file system (OPFS) | All current ones, since March 2023 [3] | The default. The first visit copies the template in |
| A real folder (File System Access) | Chrome and Edge. Not in Firefox and Safari [4] | "Open folder". Chrome keeps the permission across visits since 122, if the user allows it [5]. Files edited outside are seen by reading again on focus |

- Browser storage can be deleted: Safari removes it after 7 days of browser use without a visit, others when the disk
  is full [6]. So the page calls `navigator.storage.persist()`, says where the songs are, and reminds of an export.
- **Zip** import and export of a project, with `fflate`, already used in `src/`.
- **GitHub:** open a public repository read-only as a copy. `api.github.com` and `raw.githubusercontent.com` answer
  any origin (checked with one request each). Unauthenticated calls are limited per hour; one tree call and raw files
  keep it low.

**Samples and packs.** Host classes ask `asWebviewUri` for an address. On the page that is `/files/<path>`, answered
by a service worker from OPFS or the folder. `PackCache` then works unchanged and writes `.strdltn/cache/` in OPFS.
Packs that need an address with no CORS header play in VS Code only.

**Firmwares.** From one request each: SHRUB (both files), fm1-emu's `fm1_web.wasm` and the catalog of The Firmware Hub
answer any origin. The VIBE index at `play.thefirmwarehub.com` sends no `Access-Control-Allow-Origin`, so the page
cannot read it; its `.wasm` files were not checked. We ask the hub to add the header. We do not run a proxy.

**Offline:** the service worker keeps the app's own files, so the page starts without a network. Default sounds work
offline once cached. Installing it as an app comes with a manifest.

**Share links.** The golden rule makes them simple, because the text is the whole song:

- We write the long form of strudel.cc, `#` and `code2hash(code)`, exported by `@strudel/core` 1.2.6 (URL-encoded
  base64 of UTF-8). The same hash opens in both. That strudel.cc reads this form is from its docs and from memory; a
  test by hand in WP8 proves it.
- We read a pasted strudel.cc link of that form. Its short links point to its database [7]: we do not write there, and
  reading them is out.
- What does not travel: samples and firmwares of the project folder. The dialog lists what will be missing.
- The text sits behind the `#`, so the web server never sees it. Very long songs make long links; the dialog offers the
  file instead above a limit found by test.

### Hosting

Everything is static files. Needed from any host: HTTPS, two host names ("Isolation" above), and
`Access-Control-Allow-Origin: *` on scripts for the sandboxed frames.

| Host | Headers of our own | Notes |
|---|---|---|
| GitHub Pages | No [8] | Sends `Access-Control-Allow-Origin: *` (seen on one Pages site). Free, deploys from `ci.yml`. No headers of ours are needed in this plan; the CSP goes in a `<meta>`. A second host name needs a second Pages site |
| A static host with a headers file (Cloudflare Pages [9], Netlify and similar) | Yes | Previews per branch, both host names from one build |
| A bucket and a CDN, or our own server | Yes | More to look after |

Recommendation: a static host with a headers file, because the CSP and caching can then be set properly. Host, account
and name are the maintainer's (D3). `ci.yml` builds `dist-web/` as an artifact on every pull request; it deploys only
on a tag, and only once the maintainer turned it on.

### Browsers and tablets

| Where | 0.9.0 says |
|---|---|
| Desktop Chrome and Edge | Supported, tested, everything above |
| iPad (Safari; the other browsers there run on the same engine, WebKit) | Supported: opens, edits and plays by touch. No Web MIDI [10], no folder on disk [4] |
| Android tablet (Chrome) | Supported: opens, edits and plays by touch. Web MIDI [10] |
| Desktop Firefox | Should work, from browser storage. Web MIDI since 108 [10]. No folder on disk |
| Desktop Safari | Should work. It has the iPad's engine, so most of what WEB2 finds holds there too. No Web MIDI [10], no folder |
| Phone | A shared song opens and plays, read-only. No editing layout |

AudioWorklet is in all of them (Chrome 66, Firefox 76, Safari 14.1) [11]. How well a song plays outside desktop Chromium has
not been measured by us.

What a tablet needs that the desktop page does not:

| Need | What we know | Plan |
|---|---|---|
| The sound with less CPU, and the views perhaps on the engine's main thread | Not measured. The largest risk of tablet support | Spike WEB2, before WP3 fixes the layout |
| Touch instead of a mouse | Nearly all gestures listen to pointer events already, which touch sends too. `src/browser/main.ts` and `src/webview/lineActionsGutter.ts` still have mouse-only ones, and only 4 rules set `touch-action` (counted) | WP14 |
| Something in place of the right mouse button and of hover | Menus open on `contextmenu`, which Safari on an iPad does not send for a long press (from memory, for WEB2 to check). Help texts and some buttons show on hover | WP14: a long press of our own in `src/ui/`, buttons shown when the pointer is coarse |
| Hit targets for a finger | Knobs and buttons are sized for a mouse | WP14: larger under `@media (pointer: coarse)` |
| A layout for 1024 to 1366 pixels, upright too | The shell is new | WP3: one main view, the Browser and the bottom panel as drawers |
| The keyboard on the screen, which covers half of it | Strudel's editor is CodeMirror 6, which supports touch. Not tried with our gutters and widgets | WP14: a row of keys for `"`, `(`, `<`, `~`, `*` and Play and Stop over the keyboard |
| Songs that stay | Safari removes storage after 7 days of use without a visit [6]; a page added to the Home Screen is exempt (from memory, to check) | The manifest moves from WP13 to WP5, and the page asks an iPad user to add it to the Home Screen |
| Sound that comes back | A tablet stops a page's sound when it goes to the background or a call comes | WP4: the engine page resumes on the next tap and says so |

### Work packages

Sizes are lines to write and files to touch, from the counts above, not time: small is up to about 500 new lines,
medium 500 to 1500, large more, or a change across most of a folder.

#### WEB1 - Spike: the sound with the whole tool in one tab

The riskiest assumption is that one browser tab carries the engine, the host and the views and still sounds as clean as
strudel.cc. The second is that the host classes run outside VS Code with little change. One spike answers both, in
`.strdltn/tmp/web/`, on copies of three host classes and with no edit in `src/`: a top-level page with `src/engine`, the
host in a worker with a first `Song`, `Project` and `Views` for `Session`, `MixerView` and `EnginePage`, one song from memory, and the song
tab and Faders in sandboxed frames.

| Check | Pass | Fail |
|---|---|---|
| Sound: `demo-vanilla.strudel`, 64 bars, Chrome, Faders shown, visuals in the editor off, three runs | All cores: at most 2 underruns and 0 dropped slots. 2 cores: at most 5 underruns and 25 dropped slots, what strudel.cc gave in a top-level tab | More than that in two of three runs |
| Text: type in the song tab while a fader moves | Editor and document equal at the end | They differ |
| The model: the three host classes written against it | No member of it had to be shaped after `vscode` | `Song` or `Views` does not cover them |
| Frames: scripts load, a workspace sample draws its waveform, one click starts the sound | All three, or a written way around | No way around |

If the sound fails: measure again without Faders, then with the views in frames of the same origin, to see which part
costs. If it still fails, the page ships with fewer views in sight while playing. If the model does not cover them, it is
changed here, before 85 modules use it. Size: medium, thrown away afterwards. Needs a machine with nothing else running.

#### WEB2 - Spike: the sound and a touch on real tablets

Right after WEB1, with its page, served over HTTPS on the local network. It needs a real iPad and a real Android tablet: a
desktop browser that pretends to be one has the desktop's processor and engine.

| Check | Pass | Fail |
|---|---|---|
| Sound: `demo-vanilla.strudel`, 64 bars, one view in sight, three runs, underruns and dropped slots counted, and by ear | No break heard, and at most what WEB1 allows on 2 cores | Breaks heard in two of three runs |
| Memory: the default sounds and `demo.strudel` loaded | The page is not reloaded by the system in 10 minutes | It is |
| Touch: type a line, turn a knob, move a clip, open a menu | Each works or has a written way around | No way around |
| One tap starts the sound, and it comes back after the page was in the background | Both | Either does not |

If the sound fails: fewer voices and no pictures while playing on a tablet, then measure again. If it still fails, the
maintainer decides between a tablet version that plays simple songs and tablet support after 0.9.0, with the engine
replacement (section 17). Size: small.

#### Packages

| # | Result | Touches | Check | Needs | Size, and why |
|---|---|---|---|---|---|
| WP1 | The model, and the host classes moved to it inside the VS Code build, one area after the other: WP1a `Settings`, `Notices`, `Store`, `Signal`; WP1b `Project`; WP1c `Song`; WP1d `Views`, `Actions` and the native modules moved. No change for a user | `src/host/model/`, `src/host/vscode/`, about 85 modules and 1300 lines in all, Node calls of 8 modules, `.oxlintrc.json`, both `tsconfig` | `typecheck`, `lint`, `test:unit`, `test:smoke` after each; `test:vscode` once at the end of each | WEB1, 0.8.0 merged | Large: four changes that can each be released |
| WP2 | The model on the page: songs with undo, files in memory and OPFS, settings, store, actions, notices | `src/host/web/`, `tsconfig.web.json` | The contract test in Node and in VS Code | WP1 | Medium: seven interfaces of our own |
| WP3 | The shell: song tabs, side bar, bottom panel, frames, theme, menu, keys, command list, notices | `src/web/`, `scripts/build.mjs`, a theme file | Each view opens and answers; pictures looked at | WP2 | Large: a new UI, the pages unchanged |
| WP4 | Sound: the engine in the shell over a `MessagePort`, Play, Stop, meters, Record and Render as a download | `src/engine/control.ts`, `main.ts`, a web version of `enginePage.ts` (350 lines) | WEB1's sound check on the real build; `enginePage` steps still pass in VS Code | WP2, with WP3 | Medium: one transport and one class |
| WP5 | Projects: template on the first visit, new, open, zip in and out, samples and packs through the service worker | `src/host/web/`, `src/web/`, `packs.ts`, `samples.ts` | A project with its own samples survives a reload and a zip round trip, on an iPad too | WP2, WP4 | Medium: two back ends, one service worker |
| WP6 | The smoke suite in Chrome, and both builds in CI | `scripts/test-web.mjs`, `src/test/m0.ts`, `m0/context.ts`, `ci.yml` | The 10 smoke steps pass in both, or are marked with a reason | WP3 to WP5 | Medium: 57 step files exist, the runner is new |
| WP7 | Release needs: Source and licenses, start screen, help on storage, CSP, deploy job (off) | `src/web/`, `ci.yml`, `README.md`, `doc/ABOUT.md` | A read-through; page works from a static folder | WP3 | Small |
| | **Public beta: WP1 to WP7** | | | | |
| WP8 | Share links, the shared origin, "Keep in my projects", the question before the first Play | `src/shared/shareLink.ts`, `src/web/` | Our link plays on strudel.cc and theirs here; a shared song cannot read the app's storage | WP7, D3 | Medium: little code, two origins to test |
| WP9 | One MIDI interface, Web MIDI as the second back end: ports, clock, input, recording, learn | `src/shared/midi*.ts`, `src/extension/midi.ts` (385 lines), `src/webview/midi.ts` | The loopMIDI spacing test of `doc/ARCHITECTURE.md`, both back ends | WP4 | Medium |
| WP10 | Settings window, made from `package.json`, for both hosts | `src/settings/`, `src/shared/` | The unit test that every setting has a control | WP3 | Small: `doc/NEW_FEATURES.md` section 19 |
| WP11 | Open a folder on disk (Chrome, Edge) | `src/host/web/` | Edit, save, change the file outside, see it | WP5 | Small |
| WP12 | Firmwares on the page: catalogs that allow it, pictures, own files | `firmware.ts`, `hub.ts`, `previews.ts`, `preview-worker.ts` | `demo.strudel` plays with OBERVAVE | WP5 | Medium: a Node worker becomes a Web Worker |
| WP13 | Offline start and install; open a public GitHub repository as a copy | The service worker, a manifest, `src/web/` | Starts with the network off; a repository opens | WP5 | Small |
| WP14 | Touch: long press, `touch-action`, sizes for a finger, the row of keys, the two mouse-only files | `src/ui/`, the pages' CSS, `src/browser/main.ts`, `src/webview/lineActionsGutter.ts` | A checklist by hand on both tablets; a unit test for the long press | WEB2, WP3 | Medium: small changes in every view |

- WP1 to WP4 are in order. WP5 and WP3 can overlap. WP8 to WP14 can go in any order; the beta says that touch is not
  finished until WP14 is in.
- The beta has: every view, projects in the browser, zip, samples and packs, Record
  and Render. It does not have links, MIDI, firmwares or folders. Until WP8 it opens no link that contains a song.
- 0.9.0 is WP1 to WP10 with WP14. WP11 to WP13 may ship as 0.9.x.
- Every package leaves the extension releasable. WP1 touches most of its files, so each of its four steps is merged before
  the next, and no other branch stays open for long. After each step lint forbids that area's `vscode` names outside
  `src/host/vscode`, so nothing slips back.
- In the same change as each package: `doc/ARCHITECTURE.md`, `doc/TODO.md` and `doc/PENDING-TESTING.md`. Manual checks
  the terminal cannot prove: by ear on two PCs, an iPad and an Android tablet, a MIDI keyboard, Firefox, Safari on a Mac.

### Risks

| Risk | What we do |
|---|---|
| The page's main thread carries the scheduler, the engine and the shell; slots drop on slow PCs | WEB1 first. The host is in a worker, the views in processes of their own, and the governor steps drawing down |
| The song is evaluated twice (measured cost of the shared engine prototype: 12 to 53 points of a core) | Accepted for 0.9.0. Letting the engine page be the editor is a later step |
| The model behaves differently on the two hosts in a detail (order of events, crossing edits) | The contract test runs in both. `src/shared/sync.ts` already holds the hard part as pure code |
| The model grows into a second `vscode` | The rule above: a member needs two callers and a name of ours. Reviewed at the end of each step of WP1 |
| The extension breaks while about 85 modules change | Four steps by area, each proven by the integration test before the next |
| Users lose songs in browser storage | `persist()`, export, a clear text, a folder on disk where possible |
| A shared song does harm | The second origin, no autoplay, no secrets in the app origin. It can still use CPU and the network, as on strudel.cc |
| A tablet is too slow for a full song, or the system ends the page for its memory | WEB2 before the layout is built |
| Two hosts to test by hand | The same steps run in both; the manual list says which host each check is for |
| Download size: `engine.js` 3.5 MB and `webview.js` 3.8 MB in the present development build | Production build, compression, shared chunks if it is slow. Not measured |

### Decisions left for the maintainer

| # | Question | Recommendation |
|---|---|---|
| D3 | Host and the two host names | A static host with a headers file. Name and account are yours |
| D4 | May a song from a link run in the app's origin after one question, or only in the second origin? | Only in the second origin until the user keeps it |
| D7 | Does the extension need the engine page as its default first? | No. Independent |
| D8 | The standalone app | Leave it during 0.9.0, then rebuild it on the web build or drop it |
| D9 | Ask The Firmware Hub for a CORS header | Yes, you write to them |
| D10 | Count visitors? | No analytics in 0.9.0 |

### Sources

Read on 2026-12-27. Browser facts are from these pages, not from tests of ours.

1. Chromium, "Process Model and Site Isolation": https://chromium.googlesource.com/chromium/src/+show/main/docs/process_model_and_site_isolation.md
2. GNU AGPL v3, section 13: https://www.gnu.org/licenses/agpl-3.0.en.html
3. MDN, origin private file system: https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system
4. caniuse, `showDirectoryPicker`: https://caniuse.com/mdn-api_window_showdirectorypicker (also lists Chrome for Android; read through a search summary)
5. Chrome, persistent permissions: https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api
6. MDN, storage quotas and eviction: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
7. Strudel, "Using Strudel in your Project": https://strudel.cc/technical-manual/project-start (read through a search summary)
8. GitHub community, headers on Pages: https://github.com/orgs/community/discussions/13309 (read through a search summary)
9. Cloudflare Pages, headers: https://developers.cloudflare.com/pages/configuration/headers/ (read through a search summary)
10. caniuse, Web MIDI: https://caniuse.com/midi (Firefox asks the user to allow it per site; Firefox for Android has none)
11. caniuse, AudioWorklet: https://caniuse.com/mdn-api_audioworklet

`SharedArrayBuffer` needs cross-origin isolation:
https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer. Limits of a VS Code
web extension: https://code.visualstudio.com/api/extension-guides/web-extensions.

## 23. How strdltn writes an arrangement

What code our tools write when somebody arranges a song, taken from how other people write theirs. Planned on 2026-12-27 from
the corpus (`doc/CORPUS.md`). It is shared code (`src/shared`) and the views' pages, so the web page and the extension both
have it. Nothing here is built.

### What people write

Counted on 2026-12-27 over the stored and adapted songs, without the 25 songs written to fill gaps. A song can count in more
than one row. A match on the text, not an evaluation.

| Form | Example | Songs |
|---|---|---|
| Sections of the whole song, a stack per section | `$: arrange([16, intro], [8, stack(kick, bass)])` | 27 |
| One part, a named pattern per section | `$: arrange([8, silence], [24, synth])` | 14 |
| One part, patterns written in place | `$: arrange([3, "a b"], [1, "c d"])` | 9 |
| Array of clips and a selector | `"<0@8 1@4>".pickRestart([...])` | 55 |
| Mask per part | `.mask("<0!3 1>")` | 25 |
| Object of named clips and a selector: **ours** | `"<Main@16 ~@8>".pickRestart(KICK)` | 4 |

- Most songs (163 of 295) have no form at all: a loop.
- Array selectors are often used for chords and melodies inside a part, not for the form of the song, so 55 is not 55 arranged
  songs. How many are is not counted.
- `arrange` is the word people use for the form, and mostly for whole sections. Our demo uses `arrange` only for automation
  curves, and names its clips in the form that almost nobody else writes.

### What is there already

Our views read all of these forms except the first, and edit each in place without changing it to another ("Parts and clips in
other authors' forms" in `doc/ARCHITECTURE.md`). The first cut of a part with no form writes the second form. Missing:

- Sections of stacks are found as sections, but their members are not lanes and cannot be moved.
- A bar count that is a name (`[INTRO, kick1]`) is not read.
- `@` and `/` inside `< >` are refused by `parseMini` (125 and 114 songs), so those clips open read-only.

### Proposal

1. **A song keeps the form it has.** No tool changes one form into another. This is decided already.
2. **A song with no form gets sections**, the form most people write, unless the setting below says clips:

       const kick = s("bd*4").bank("tr909")
       const bass = note("<c2 eb2>").s("sawtooth")

       $: arrange(
         [16, kick],
         [16, stack(kick, bass)],
         [8, bass.lpf(400)],
       )

   One line per section, so the text reads as the song goes. An entry is a row of the Session, a `const` is a part, and a part
   that changes in one section says so there.
3. **A part that does not follow the sections gets its own `arrange`**, as the first cut writes today.
4. **Our object form stays as the second style**, for songs made to be improvised with.
5. **Our own songs are written again in sections** (decided by the maintainer on 2026-12-27): `demo.strudel`,
   `demo-vanilla.strudel` and `examples/12-video.strudel`, the three with an arrangement. They must play the same events. The other
   songs of the template are loops, as most songs in the corpus are; whether they get sections is a musical choice, song by song.
   Not before 0.8.0 is out: its videos show the demo as it is.

### The two styles and the setting

Decided by the maintainer on 2026-12-27: a setting picks the style, what people do is the default and our form is the second
choice. `strdltn.arrangementStyle` exists already (`arrange` or `mask`, for the first cut of a part). It becomes:

| Value | What is written |
|---|---|
| `sections` (default) | `$: arrange([16, intro], [8, stack(kick, bass)])`, and an `arrange` of its own for a part that does not follow the sections |
| `clips` | `const BASS = { Verse: "...", Drop: "..." }` and `$bass: n("<Verse@16 Drop@8>".pickRestart(BASS))` |

`mask` stays a way we read and edit, not one the setting offers. The setting only counts for a song that has no arrangement yet: a
song with one keeps its style, whatever the setting says.

| | Sections | Clips |
|---|---|---|
| Reads as | The song from top to bottom, one line per section | One line per part, each with its own timeline |
| Other Strudel users know it | Yes, 27 songs | Hardly, 4 songs |
| Add, move or repeat a section | One line | An edit in every part |
| Move one part's clip against the others | Splits a section, or the part leaves the sections | One word in one string |
| Variations of a part | A second `const`, or `bass.lpf(400)` in that section | A named clip in the object |
| Spare clips that are not in the song, to launch live | None by itself: a `const` no section uses could be shown as one | Yes, any clip of the object. Works today |
| An effect or automation over the whole song | Has to be split by section | One chain per part, so one curve. Works today |
| Mute, solo, meter, Rack per part | Spike AF1 | Works today |

Which fits whom:

- **Arranged beforehand** (Arrangement view): sections. The song is a list of sections, and its text is that list.
- **Improvised live** (Session view): clips. Each part has its own bank of clips, and one part changes while the others go on.
- Both views work with both styles. Launching never writes the code (`src/shared/clipLaunch.ts`), so a song in sections can be
  improvised with too: its scenes are the sections, its clips what each part plays in them. What it lacks is the spare clips.

**From one style to the other:** a command, `Rewrite the arrangement as sections` (or `as clips`), only when the user asks for it. It
compares the events of every bar before and after and writes nothing when they differ. We use the same command for our own songs.

### Names of sections

A comment after the entry, on the same line, as people write it already (5 corpus songs, 29 sections):

    $: arrange(
      [16, stack(kick, hats)],        // INTRO
      [32, stack(kick, hats, bass)],  // DROP: the bass comes in
      [8, breakdown],
    )

| The entry | Its name |
|---|---|
| A stack or other code, with a comment | The comment up to the first `:`, so a remark can follow the name: `DROP` |
| A `const` | The name of the `const`: `breakdown` |
| A `const` with a comment of at most three words and no `:` | The comment. One `const` can be two sections: `[8, verse], // Verse 2` |
| Neither | `S1`, `S2`... |

- The comment belongs to its line: moving, copying or deleting a section takes it along. Our numbered list above the bar counts
  (`0 COUNTDOWN  1 INTRO ...`) loses its count when a section is cut. It is still read, and no longer written.
- Renaming a section in a view writes the comment. It never renames a `const`, which other sections may use.
- `tupleLabel` in `src/shared/controls.ts` reads the comment today, the whole of it cut at 18 letters, and lets it win over a `const`.
  In `course-open-road` that calls the section `intro` "guitar alone: hea". The rules above are a change to it, with its tests.
- strudel.cc ignores comments, so nothing changes in what plays.

### Known problems

- **Mute, solo and meters go by label.** A `const` inside a section has no label. The engine can already tell stack members
  apart (`src/webview/stackTags.ts`), by their place. A part used in five sections is five places and has to be one part. AF1 answers
  whether the name of the `const` can be the key, also for `bass.lpf(400)`.
- **`arrange` starts its pattern again in each entry.** A four bar phrase over two sections of 6 bars restarts at the
  second. Splitting a section can therefore change what plays; the edit has to notice and say so, or not be offered.
- **Automation over the whole song** (`arrange([10, "0.2"], ...)` on a control) counts bars from the start of the song. Inside
  a section it would count from the start of the section. Curves have to be split by section, or stay on parts with
  an `arrange` of their own.
- **Clips not aligned to a section** split it, or move that part to point 3. Which one, when, is to be tried on real songs.

### Work packages

| # | What | Done when |
|---|---|---|
| AF1 | Spike: one part from a `const` used in several sections. Songs: `adapted-notjoe-360CharlieXCX`, `adapted-share-blue-monday`, `adapted-mango-JerkItOut`, `aalokok-w06-05`, and the demo written by hand in the new form | Each part has one meter, one mute and one Rack over all sections, or we know why not |
| AF2 | Reader: one pure function from code to sections, parts and runs, for every form in the table, with named bar counts | The five songs and the 11 of the template give the sections and parts a person reads in them, written down by hand first |
| AF3 | `@` and `/` inside `< >` in `parseMini` | The strings of the corpus read the same as `@strudel/mini` |
| AF4 | Writer: add, remove, move, resize, split and copy a section; put a part into a section or take it out | The round trip below passes |
| AF5 | Views: a lane per part and a row per section from AF2; gestures call AF4 | The maintainer arranges a loop into a song without touching the text |
| AF6 | The setting, and the command that turns one style into the other | Every corpus song it accepts plays the same events after; the ones it refuses are listed with the reason |
| AF7 | Our three arranged songs in sections | Same events as before, and the maintainer has listened |

**Round trip, the check that matters.** In Node, without a window: evaluate each corpus song, make an edit, evaluate again and
compare the events of every bar. The bars and parts not edited must be the same, and no text outside the edited span may change. The
songs that evaluate in Node set the coverage, and the check prints how many were left out.

### Decisions left for the maintainer

- **What happens if AF1 finds that a part in sections cannot have its own mute, meter and Rack:** wait with the default, or ship
  it with that missing. The demo in both styles side by side will show it.
