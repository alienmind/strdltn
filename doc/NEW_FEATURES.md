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

- **Editing that writes the song:** drag a clip edge to change a section's bar count (writes `arrange()` or the `BARS`
  list), move or Alt-copy a clip, delete a range (inserts a mute/unmute pair), loop brace, time selection, range
  copy/paste. One undo step per gesture, as `setColor`.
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
agreed redesign. It is built on `feature/arrangement`, inside 0.7.0, in the steps below. Nothing here is built yet
unless a step says so.

### Step 1: Rack layout

- Every card of the Rack has the same height. The filter card is no taller than the others.
- A card with a picture (the filter curve) has its knobs on the left and the picture on the right.
- A knob that is dragged moves the curve at once, also when the value is a plain number that is only written on
  mouse-up.
- The `_scope` card draws the part's live wave form while the song plays (today it says "no knobs").
- A selection that covers several parts shows one Rack per part, one under the other.

### Step 2: Note generators as the first cards

The strdltn::Clip tabs and the fourth gutter button's own tab go. What they did moves into the first cards of the Rack:

- **Euclid** card, only when the part has a Euclid pattern (`bd(3,8,2)`): folded it shows hits, steps and rotate as
  text; unfolded it shows the ring and its three knobs.
- **Drum Rack** card for a drum part: the bank's name (a click lists every drum machine of the sample library and
  writes `.bank("...")`), and a 4 by 4 grid of pads, one per sound of the part, that plays the sound on a click. The
  model is the Drum Rack of `../m4l-gugelhupf` (`src/app/drums-sampler`, the maintainer's own code, AGPL-3.0 like this
  repo). Expand opens the step sequencer.
- **Notes** card for a melody part: a small picture of the notes. Expand opens the piano roll.
- Expand draws the step sequencer or the piano roll over the whole Devices panel, with a close button that goes back to
  the Rack. Not an editor tab. The drawing code of `src/clip/` is reused.
- The fourth gutter button and a double click on a clip open the Devices tab on that part with the editor expanded.
- Rec, Overdub, the MIDI input select and Render .mid move to the expanded editor's toolbar.

### Step 3: Arrangement and Session as two tabs

- strdltn::Arrangement keeps the timeline. The Arrangement / Session switch goes.
- The grid becomes its own panel tab, strdltn::Session.
- A click on one cell of the grid starts or stops that clip on the next bar line, the other parts go on. This is
  performance state like automation: the engine keeps "this part plays section N" or "this part is stopped" per part,
  and the code is not written. A scene button still launches a whole row and clears the per-part state.

### Step 4: MIDI in the Rack

- The `ALL | CHAINS | MIDI` switch, the MIDI device strips and the purple cables leave the Faders view.
- A **MIDI** button at the left of each Rack opens two choices:
  - **MIDI out**: a port and a channel, written as `.midi('Port').midichan(n)`. The audio FX cards after it are dimmed,
    because a part sent to MIDI makes no sound of its own. They are not commented out: Strudel ignores them already.
  - **MIDI in**: an input port. The part's sound is played from that keyboard (or pads, on the Drum Rack card) while
    the song plays, and Rec records what is played into the part. Open question: the maintainer asked for the part's
    own notes to be commented out while MIDI in is on. Expected, not tested: muting the pattern in the engine for that
    part does the same without touching the code.
- A global **C** (map controller) button in the Devices toolbar, like the C of the code lines. While it is on, a click
  on a knob and then a move of a hardware knob maps them; a click on a pad and then a hit on a hardware pad maps the
  note. A knob on a plain number becomes `slider(v, min, max).knob(cc)` in the code, as Pin as slider does today. Pad
  notes are kept per song in `strdltn.index.json` beside the macros.
