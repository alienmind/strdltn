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

- The engine is the stage in strdltn::Visuals (a retained webview view), playing every song; the Strudel editor is a
  mirror that evaluates the same code to draw and takes only the engine's clock. No Web Worker. Decided from spikes E1,
  E2, E4, E5 and S4 on 2026-12-03 ("Engine" in `doc/ARCHITECTURE.md`, "Evaluating the song in a Web Worker" in the
  drawer). A prototype is on `exp/shared-engine` behind `strdltn.experimental.sharedEngine`.
- Until it ships a switch between the Strudel editor and the native editor stops the sound, as
  today (maintainer, 2026-11-29: keep it stopping until `DAW-6`).
- Left to build: one stage page for every song (the page loads a new song instead of being made again, so the click
  is once per window); Browser and Gallery previews, record and render through the engine; `.scope()` in the mirror
  from the engine's audio (the `scopes` stream exists); the stage draws only while no Strudel editor shows its song;
  the Faders, Devices and Rack follow the engine of a song shown in a mirror.
- **Unlocks:** sound continues seamlessly across Strudel <-> native editor switches, one audio
  unlock per VS Code window, exact shared clock across decks, and Stage dock/float.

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
Arrangement and Session modes show the same (see the drawer). Left: a launch quantization chooser (always one bar now), a "back to the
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

## 14. Rack component ideas (from the 518 functions of the reference, 2026-11-30)

The Rack shows every call as a generic card with one control per argument (`doc/ARCHITECTURE.md` "Rack"). A component in
the library replaces the generic card of the calls it claims with a picture of what they do. This section goes through
the functions of `@strudel/reference` (the build's `dist/functions.json`: controls.mjs 203, pattern.mjs 159, signal.mjs
61, pick.mjs 13, euclid.mjs 5, tonal, voicings, midi, scope and others) and proposes components, each named after the
method it is about, with what it claims, what it draws, and the device it stands for in Live or another DAW. Built today:
`lpf`, `adsr`, `delay`, `room`, `duck`, `midi`, `shape`, `distort`, `tremolo`, `compressor`, `phaser` (as factored knob
cards), `note`, `euclid`, `s` (Drum Rack, firmware slot), `_scope`. Priority 1 is the most useful for a player.

### Sound sources

| Component | Claims | Draws | Like | Priority |
|---|---|---|---|---|
| `begin` (sample) | begin, end, loop, loopBegin, loopEnd, speed, accelerate, clip, cut, unit, stretch | The sample's waveform with begin and end handles and the loop region dragged on it; speed as a knob with a direction arrow | Live's Simpler (Classic mode) | 1 |
| `slice` (slicer) | chop, striate, slice, splice, loopAt, fit (pattern.mjs) | The waveform cut into its slices, numbered; the slices the pattern plays lit as it plays | Simpler (Slice mode), Ableton's Slice to MIDI | 2 |
| `fmi` (FM) | fmi, fmh, fmwave, fmenv, fmattack, fmdecay, fmsustain, fmrelease | Two operators (carrier and modulator) as boxes with the ratio (fmh) between them, the index as a knob, the modulator's envelope as a curve | Live's Operator (two operators) | 1 |
| `wt` (wavetable) | wt, wtenv, wtattack..wtrelease, wtrate, wtsync, wtdepth, wtshape, wtdc, wtskew, wtphaserand, warp* | The wavetable as stacked frames with the playing position, the warp mode as a select, its own envelope and LFO small | Live's Wavetable, Serum | 2 |
| `detune` (unison) | detune, unison, spread | A fan of voices spread in pitch and stereo, like a supersaw's spread | Serum unison, Wavetable's unison | 2 |
| `pw` (pulse) | pw, pwrate, pwsweep | The pulse wave with its width, moving with its rate | Analog / Drift's shape | 3 |
| `penv` (pitch envelope) | penv, pattack, pdecay, prelease, pcurve, panchor | A pitch curve over time from the start pitch to the note, in semitones | Operator's pitch envelope, 808 tuning sweep | 2 |
| `noise` | noise | A colour bar from the oscillator to noise | Drift's noise mix | 3 |
| `vib` (vibrato) | vib, vibmod | A small sine with its rate and depth in semitones | Any synth's vibrato LFO | 3 |
| `progNum` | progNum (with an `s("vibefm1:...")` part) | The firmware's preset by number and name, picked from a list; inside the firmware's panel | A synth's preset browser | 2 |

### Filters, envelopes and modulation

| Component | Claims | Draws | Like | Priority |
|---|---|---|---|---|
| `lpf` (built) | adds lprate, lpsync, lpdepth, lpdepthfrequency, lpshape, lpdc, lpskew (and hp*, bp*) | The filter LFO on the curve: the node swinging between its depths, its wave small | Auto Filter's LFO | 1 |
| `lpenv` (filter envelope) | lpenv, lpattack, lpdecay, lpsustain, lprelease (and hp*, bp*) | An envelope curve whose height is the amount, inside the Filter card | Auto Filter's envelope, any synth's filter envelope | 1 |
| `adsr` (built) | attack, decay, sustain, release, gain, velocity, adsr | The envelope as a drawn curve with draggable corners, above the four knobs | Every synth's amp envelope | 1 |
| `djf` | djf | One big knob with the low-pass and high-pass sides marked and the curve drawn | A DJ mixer's filter, Live's Auto Filter in DJ mode | 2 |
| `sine` (modulated value) | a signal as an argument: sine, saw, square, tri, perlin, rand, with range, rangex, slow, fast, segment | Instead of "modulated": the wave, its range on the knob's arc as a moving band, its rate. Shared with the LFO drawer of the Faders view | Bitwig modulators, Live's LFO modulation | 1 |
| `mousex` (input) | mousex, mousey, the motion sensors | A badge "mouse X" or "tilt" on the knob it drives | A macro mapped to a controller | 3 |

### Dynamics and colour

| Component | Claims | Draws | Like | Priority |
|---|---|---|---|---|
| `compressor` | compressor (its `threshold:ratio:knee:attack:release` string), postgain | The transfer curve (input to output level) with threshold and knee, and the gain reduction while it plays | Live's Compressor | 1 |
| `duck` (sidechain) | duck, duckorbit, duckdepth, duckonset, duckattack | The pump curve over a beat and the orbit it listens to, with the Faders view's cable color | Sidechain compression, Live's Compressor with sidechain, kickstart plugins | 1 |
| `shape` (saturator) | shape, distort, distortvol, distorttype, drive, and the pattern.mjs shapers soft, hard, cubic, diode, asym, fold, sinefold, chebyshev | The waveshaping curve of the chosen type, a sine before and after | Live's Saturator (curve types) | 1 |
| `crush` | crush, coarse, squiz | A stair-step wave for the bits, a held-sample wave for the downsampling | Live's Redux | 2 |

### Modulation effects and space

| Component | Claims | Draws | Like | Priority |
|---|---|---|---|---|
| `delay` (built) | delay, delaytime, delayfeedback, delaysync, delayspeed | The echo taps as fading bars on a beat grid, synced to the song | Live's Echo, Delay | 2 |
| `room` (built) | room, size, roomfade, roomlp, roomdim, iresponse, irspeed, irbegin | The decay tail as a fading shape whose length is the size, the damping as its colour; the impulse response's name when one is loaded | Live's Reverb, Hybrid Reverb | 2 |
| `chorus` | chorus | Two or three wavering copies of a line | Live's Chorus-Ensemble | 3 |
| `phaser` (built as knobs) | phaser, phasersweep, phasercenter, phaserdepth | The notches of the phaser sweeping over a spectrum line | Live's Phaser-Flanger | 3 |
| `tremolo` (built as knobs) | tremolo, tremolosync, tremolodepth, tremoloskew, tremolophase, tremoloshape | The volume wave with its depth | Live's Auto Pan in tremolo mode | 3 |
| `leslie` | leslie, lrate, lsize | A rotating speaker drawing that spins at the rate | Logic's Rotor Cabinet | 3 |
| `pan` | pan, jux, juxBy | A stereo field: a dot for pan; for jux two dots, left original and right transformed, with the function's name | Live's mixer pan, Utility's width | 2 |
| `orbit` (sends) | orbit, bus, busgain | The send or bus as a chip with the color of what else shares it, a click shows the Faders view's cable | Live's Sends and Return tracks | 2 |

### Time, rhythm and chance (pattern FX)

| Component | Claims | Draws | Like | Priority |
|---|---|---|---|---|
| `swing` (groove) | swing, swingBy, early, late, nudge-like shifts | A beat grid with the shifted steps moved, the amount as a knob | Live's Groove Pool | 1 |
| `fast` (tempo of the part) | fast, slow, hurry, ply, cpm | The cycle as a bar that repeats N times or stretches, with the number | Live's clip warp x2, /2 | 2 |
| `degradeBy` (chance) | degradeBy, degrade, sometimesBy, sometimes, often, rarely, almostNever, almostAlways, someCyclesBy | A probability bar with the percentage on each step it affects, dice icon; per cycle or per event | Live 12's note chance, Elektron probability | 1 |
| `every` (conditions) | every, firstOf, lastOf, when, within, chunk, chunkBack, iter, iterBack | A strip of cycles (1 2 3 4...) with the cycles where the function applies lit, and what it applies (rev, fast 2) | Elektron trig conditions (1:4, 2:4) | 1 |
| `off` (echoes of notes) | off, echo, stut, echoWith, superimpose, layer | The note copies drawn offset in time and pitch after the original, fading | Live 12's Note Echo MIDI effect | 2 |
| `arp` | arp, arpWith | Arpeggiator mode (up, down, updown...) as pictures of the note order, rate | Live's Arpeggiator MIDI effect | 1 |
| `struct` (rhythm mask) | struct, mask, binary, binaryN | A step row of the mask, editable like a step sequencer row | A gate pattern, Live's MIDI effect "Velocity" with a mask | 2 |
| `rev` (transforms) | rev, palindrome, brak, press, pressBy, linger, zoom, compress, inside, outside, iter | An icon and a tiny before/after of one cycle's events | Clip transforms of Live 12 (reverse, stretch) | 3 |
| `euclid` (built) | euclid, euclidRot, euclidLegato, euclidLegatoRot, and `(k,n,r)` in mini-notation | The ring | Euclidean sequencers (Pulsar, Elektron) | built |
| `pickRestart` (clips) | pick, pickRestart, pickmod, inhabit, squeeze, arrange, cat, seq, stack | The clips of the part and which plays, as the Session column | Live's Session clips | built (Session) |

### Harmony

| Component | Claims | Draws | Like | Priority |
|---|---|---|---|---|
| `chord` | chord, voicing, dictionary, anchor, mode, octave, octaves, rootNotes, voicings | The chord symbol of each bar and the voicing on a small keyboard, the anchor note marked | Live 12's Chord MIDI effect, Scaler | 1 |
| `scale` | scale, scaleTranspose, transpose | A keyboard octave with the scale's notes lit, root marked; the song's scale (`const SCALE`) when it follows it | Live 12's scale awareness, Scale MIDI effect | 1 |

### MIDI and visuals

| Component | Claims | Draws | Like | Priority |
|---|---|---|---|---|
| `midi` (built) | adds ccn, ccv, nrpnn, nrpv, midicmd, control, sysex, progNum, midiport | The CC numbers and values as small faders labelled with the CC, program change as a number | Live's MIDI track with CC envelopes | 2 |
| `_spectrum` | _spectrum, fscope | A spectrum analyser card at the end of the chain | Live's Spectrum | 2 |
| `_pianoroll` | _pianoroll, wordfall, _spiral, _pitchwheel | A small live visual card for each, beside the inline one in the code | Live's clip view preview | 3 |

### What a component needs

Each proposal is one file in `src/shared/rack/components/` (what it claims, its parameters) and one in
`src/devices/components/` (what it draws), named after the method, as "Adding a component" in `doc/ARCHITECTURE.md` says.
Shared drawings to make once and reuse: an envelope curve (adsr, lpenv, penv, wtenv, fm env), a wave picture (LFO,
signals, tremolo, pw), a transfer curve (compressor, shape), a beat or cycle strip (swing, every, struct, delay taps).
A first batch, if the maintainer agrees: the envelope curve in `adsr`, `sine` for modulated values, `chord`, `scale`,
`degradeBy`, `every`, `arp`, `begin` (sample), `compressor`, `shape`.

## 15. Rack: the Notes picture, `orbit()` as a jack, a readable folded chain, the Sound card (asked by the maintainer on 2026-12-02)

Planned, not built. The mini-notation picture, `orbit()` as a jack and the empty Notes card are set for 0.7.1; the rest is not scheduled.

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
