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

## 11. Shared Engine (`DAW-6`, 0.9.0) & Browser Page Engine (`DAW-7`, 0.8.0)

### One Shared Engine (`DAW-6`, 0.9.0)

- What VS Code allows is measured ("Engine" in `doc/ARCHITECTURE.md`): a hidden retained webview view keeps playing
  while it is audible (E1), a 10 Hz tone at -66 dBFS keeps it audible through silence (S4), one click keeps an
  `AudioContext` for good (E5), an editor draws from its own evaluation and the engine's clock within about 7 ms (E2),
  and a Web Worker does not help superdough (E4, drawer).
- A prototype is kept on `exp/shared-engine` (`c3cb44f`, not merged, behind `strdltn.experimental.sharedEngine`): the
  stage in strdltn::Visuals plays, the Strudel editor is a mirror. It costs 12-53 points of a core and about 250 MB
  more, because the song is evaluated twice (`doc/PERFORMANCE.md` "Shared engine", measured with S1 on).
- Depends on the engine replacement (section 17): with an engine in a worklet the scheduler could leave the main
  thread, which changes where the engine lives and what a mirror must evaluate.
- Open: the cost (the hidden stage's extra 35 points with the song tab alone, the double evaluation); Browser and
  Gallery previews, record and render through the engine; `.scope()` in the mirror from the engine's audio; the
  Faders, Devices and Rack following the engine of a song shown in a mirror.
- Until it ships a switch between the Strudel editor and the native editor stops the sound, as
  today (maintainer, 2026-11-29: keep it stopping until `DAW-6`).
- **Unlocks:** sound continues across Strudel <-> native editor switches, one audio unlock per VS Code window, a
  shared clock across decks, and Stage dock/float.

### Engine as a Browser Page (`DAW-7`, 0.8.0)

Stage 1 is built (`strdltn.engine.host` = `browser`, default `webview`; "Engine page" in `doc/ARCHITECTURE.md`): the
song's sound runs in a top-level page in VS Code's integrated browser, served by the extension host, and the song's
webview evaluates silently for the highlight, the widgets and the clocks of the views. What is left is everything that
moves the engine or reads from it without an evaluation. The map below is read from the code of this branch; the
stages after it move each item to the page.

Why, measured: Chromium gives the audio thread real-time priority only in a top-level page, and a webview is an iframe
(`doc/PERFORMANCE.md` "Audio thread in a webview"). The integrated browser refuses WebMIDI, so MIDI stays in the
extension host. VS Code for the Web has no integrated browser: there the webview stays the engine (spike E7 is for that
fallback only).

#### A. What changes the engine of a playing song without an evaluation

Today each of these acts on the song's webview (`src/webview/main.ts` unless named) and so, in browser mode, on the
silent webview only: the page goes on with what it evaluated last.

| Gesture | Host side, message | In the webview, what it calls |
|---|---|---|
| Session clip launch | `Session.launchClip` (`src/extension/session.ts`) from `ArrangementView` (`arrangement.ts`, `arrangementSetup.ts`), `launchClip` | `ClipLauncher.launch` (`src/webview/clipLauncher.ts`): wraps each part's pattern, evaluates a clip's own code beside the song |
| Session scene launch, Arrangement jump to a section | `Session.launch`, `launch` | `launchSection` -> `jumpPattern` on `scheduler.pattern` at the next bar |
| Arrangement seek (click in the ruler, Music Controls) | `Session.seek`, `seek` | `seekCycle`: sets `lastBegin`, `lastEnd`, `num_cycles_at_cps_change` of upstream's Cyclist |
| Slider, Faders fader, Rack knob, macro and snapshot morph | `Session.moveSlider` from `mixerSetup.ts` (Faders, Rack), `performance.ts` (macros, morph), `sliderValue` | `moveSlider`: `cm-slider` window message to upstream's `sliderWithID` value, then a text write after a pause (no evaluation) |
| MIDI-mapped knob (`.knob(cc)`, MIDI learn) | `midiIn` from `src/extension/midi.ts` | `onControlChange` -> pickup -> the same live slider value, `sliderLive` back |
| `midin()` CC values in a song | `midiIn` | `src/webview/midi.ts`: `ccs` read by `ref()` at each query |
| MIDI keyboard into a part (`midikeys`, `.midiin`, an armed part) | `midiIn`, `midiMonitor` (`clipSetup.ts`) | `src/webview/midi.ts` `triggerKeys`: superdough at once, outside the scheduler |
| Master limiter | `Session.setLimiter` from `mixerSetup.ts`, `limiter` | `setMasterLimiter` (`src/webview/limiter.ts`) on the audio graph |
| Firmware knob, screen, program | `Session.device` from `src/extension/devices.ts`, `device` | `deviceRequest` (`src/webview/vibe/index.ts`), FM-1 in `src/webview/fm1/` |
| Sound preview while the song plays | `Session.preview` from `browser.ts`, `preview` | `preview`: superdough on the next beat |
| Record, Render | `Session.record`, `Session.render`, `record`, `render` | `recordTake` (`recorder.ts`), `renderSong` (offline context) |
| Stop | `Session.stop`, `stop` | `stopEverything`; in browser mode the page also gets `stop` (built) |

Mute and solo, tempo, automation curves (`arrange()` in the code), clip and step edits, the macro bar's writes and the
Arrangement's clip gestures all write the song and evaluate it: they reach the page today.

#### B. What the views read from the engine

| Stream | Made by | Message, rate | Read by |
|---|---|---|---|
| Clock: cycle, cps, wall time | `postClock`, on every evaluation and toggle and at least every 400 ms while playing | `clock` (`readEngineClock`, `src/shared/engineEvents.ts`) | `sessionHost.ts` `onClock`: clips, Rack, Faders, Arrangement, automation, the bar counter |
| Started, audio state, needs a click | `postState` | `state` | `SongStatus`, Faders, Arrangement, `RemoteEngine` |
| Pump levels and meter peaks per part | `LevelStream` and `ChainMeters` (`levelStream.ts`, `chainMeters.ts`), from `defaultOutput` and analysers on each orbit | `scopes`, 20 a second, only while a Faders view shows the song (`meters`) | `MixerView.setScopes` |
| Spectrum and wave per part | `SpectrumStream` | `spectrum`, 10 a second, only for Racks in sight (`spectrum`) | `RackHost.spectrumFrame` |
| What each part plays per bar | `sampleActivity` (queries the patterns) | `activity`, when asked (`activity`) | Arrangement |
| Jump queued, landed, dropped; clip launches | `launchSection`, `ClipLauncher` | `jump`, `clipLaunches` | Arrangement, Session |
| Live slider values, ghost of a knob waiting for pickup | `moveSlider`, knobs | `sliderLive`, `knobGhost` | Rack, Faders, automation recording |
| Haps for the highlight, inline widgets, piano rolls, Hydra | the webview's own pattern and scheduler | none (drawn in the page) | the song's editor |
| Clip haps, MIDI haps, tutorial haps | pattern queries | `clipHaps`, `midiHaps`, `tutorialHaps` on request | clip editors, Render to .mid, the tutorial |
| Firmware devices and screens | `src/webview/vibe/`, `fm1/` | `devices`, `frame` | Devices view |
| Measure audio | `AudioProbePage` | `audioMeasured` | `MeasureAudio`; in browser mode the page measures (built) |
| Record, Render | `recorder.ts`, `renderSong` | `audio` (a WAV) | `audioCameBack` in `sessionHost.ts` |

The highlight, the widgets and the queries come from the webview's own evaluation and need no stream (spike E2): only
the clock must agree. In browser mode the webview's silent scheduler runs on `performance.now()` and starts a few tens of
ms (first play: the page's boot, about 1.5 s) apart from the page's, so everything clocked by the webview trails or
leads the sound by that much (not measured).

#### C. MIDI

- Out: `.midi()` in the webview (`src/webview/midi.ts`) queues `midiOut` with a host time per note; the extension host
  (`src/extension/midi.ts`, `midi-worker.ts`, native `@julusian/midi`) sends at that time. A silent webview has no
  running AudioContext, so its host time is its scheduler's clock (built). The engine page sends no MIDI (its `.midi()`
  is a no-op, `src/engine/pageScope.ts`), so notes are not doubled; they follow the webview's clock, not the page's.
- In: ports listed and opened in the extension host (`midiListen`), bytes to the webview (`midiIn`): CC values for
  `midin()` and mapped knobs, notes for `midikeys` and recording into a clip (`clipRecorder.ts`), the clock ping.
- What must stay in the extension host: every port (the integrated browser refuses WebMIDI and no API grants it), the
  native helper, the timing worker, MIDI learn and the mappings. What can move: the scheduling of `.midi()` notes from
  the page's haps, so that MIDI follows the clock that is heard.

#### Next stages

Measured after stage 1 ("Engine page" in `doc/ARCHITECTURE.md`): on two E-cores the page keeps the sound whole (0
underruns) but its scheduler drops about 5 slots a bar, where the webview with the audio helper drops 3 in 64 bars. The
cores are full; the silent webview still runs a scheduler and draws, and VS Code's main process took 40 percent there
(not explained). Taking the webview's own scheduler off (it follows the page's clock instead, stage 2) is the first
thing that should lower it; measure again after it.

1. **Stage 2, A through the transport.** The page gets the same handlers as the webview for every row of A, as commands
   on the channel: `seek`, `launch`, `launchClip`, `slider` (live value by slider id), `ccs`, `limiter`, `preview`,
   `midiIn` notes. Start by taking `seekCycle`, `launchSection` and `ClipLauncher` out of `src/webview/main.ts` into
   modules that take a scheduler, so both pages run them, and by sending each A message to the page beside the webview
   (`RemoteEngine` forwards what `Session` posts). Firmware devices last: their worklets and screens are the largest
   piece. Biggest risk: the two schedulers drift apart (a launch lands at the next bar in each, by its own clock); the
   webview should follow the page's clock (`{ cycle, cps, at }`, as the shared-engine prototype's mirror does).
2. **Stage 3, B back to the views.** The page sends `clock`, `state`, `scopes`, `spectrum`, `jump`, `clipLaunches` up the
   channel; the host sends them to the same `SessionHost` handlers as the webview's. `ChainMeters` and `LevelStream`
   move to the page (they hang on superdough's orbits). The webview stops sending them in browser mode. Biggest risk:
   the rate: 20 meter frames a second per song as POSTs; a WebSocket would need a dependency (none in `package.json`
   today), so measure the POST cost first.
3. **Stage 4, Record, Render, Measure in the page; the default flips.** `recorder.ts` and `renderSong` run in the page
   and the WAV comes back over `POST`; Measure audio is there already. The silent webview stops drawing Hydra (the page
   shows it). Then `strdltn.engine.host` defaults to `browser` where the integrated browser exists, and the integration
   test runs every song both ways. Biggest risk: a render is an offline context of minutes of audio, tens of MB to send
   back; and the visuals: the song's editor loses its Hydra background if only the page draws it.

The shared engine of 0.9.0 (one engine, every view a mirror) uses the same channel: the page is that one engine.

---

## 12. Recommended Execution Batches

| Batch | Scope | Effort | Spikes / Dependencies |
|---|---|---|---|
| **Batch A (Active: `feat/ui-overhaul`)** | Visual UX/UI Overhaul (`UX-10` Full-Screen Synths Gallery, `UX-5` Welcome Screen with screenshots, `UX-6` Devices SVG Rotary Knobs/Param Search/Bezel) | 2-3 sessions | None (pure visual/ergonomic wins; no deep DAW spikes) |
| **Batch B (Interactive Tools)** | Built: `UX-4` hot-swap, `#5` songs as files and Places, `UX-6` runtime (`.vp()`, store, `.midi("vibefm1:...")`, cache clear), `#6d` tutorial game. Left: a new snippet from the Browser, the `UX-6` runtime remainder | - | - |
| **Batch C1 (Track DSP UI)** | Built: `UX-7` Rack and `UX-8` filter curve with spectrum (0.7.0 step 7) | - | - |
| **Batch C2 (Mixer & DJ)** | Built: `#6b` stacks. Left: `DAW-5` remainder (Library MIDI note, MIDI learn on M/S) + `DAW-8` DJ Two-Deck Suite & Split-Mono Cue | 3-4 sessions | Spikes J1, J2, J4 |
| **Batch C3 (Arrangement & Sequencing)** | `DAW-9/10` Recording, Arrangement & Session Matrix + `DAW-11` Sequencing/Slicer + `#17`/`#18` MIDI Clips | 4-6 sessions | Spikes A1-A3, Q1-Q2 |
| **Batch C4 (Engine Architecture)** | `DAW-6` Shared Browser Engine + `DAW-7` Browser Page Engine (Codespaces WebMIDI) | Largest | Engine replacement (section 17); spike E3 |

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

---

## 17. Engine replacement (0.9.0)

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
  `doc/TODO.md` 0.7.1.

So 0.9.0 is not planned on supradough. The checklist below was made from supradough 1.2.4 against superdough 1.3.0,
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

## 18. Stage window: visuals and a copy of the code (0.8.0, asked by the maintainer on 2026-12-04)

The engine page is also the stage. It can be moved to a window of its own (`workbench.action.moveEditorToNewWindow`),
for a second screen or a projector, and keeps playing (measured, "Integrated browser as the engine's page" in
`doc/ARCHITECTURE.md`).

- Two checkboxes in one row of the library view, each a boolean setting, so the view and the Settings show the same:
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
- "Code on stage" (stage 3): a read-only copy of the active song's code over the visuals, in the editor's theme and
  font. It follows the text as it is typed, the cursor and the selection, and scrolls with the cursor. The notes
  light up from the page's own clock, so they match the sound. An evaluation flashes, an error shows as in the editor.
  It follows the active song. The size of the code changes with Ctrl and the wheel or `+` and `-` on the stage, and a
  key on the stage hides the code (it writes the same setting).
- Guesses: only the Strudel text is mirrored, not the Arrangement or the Session; text that is typed and not yet
  evaluated shows as it is, with no mark.
- Known limit: inside VS Code a toast, a menu or a hover over the stage tab holds its picture still while the sound
  goes on. Whether a stage in its own window is hit less is not measured.

## 19. Settings window (0.8.0, asked by the maintainer on 2026-12-04)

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
- The two checkboxes of section 18 stay in the library view and are in the settings window too.
- Pieces to reuse: the views' form controls in `src/ui/`. The parsing of the configuration is a pure function in
  `src/shared/` with a unit test.
- Size: about half a day. After stage 3.

## 20. Native binaries in the vsix, built from our forks (0.8.0, decided by the maintainer on 2026-12-04)

This replaces the download on consent of 2026-12-03 ("Native downloads" in `doc/ARCHITECTURE.md`): one vsix holds
the native binaries for every platform and the extension loads the one for its OS and CPU. It needs no network, and
the Welcome page loses its "Optional downloads" strip. Native MIDI stays needed with the engine page, because the
integrated browser refuses WebMIDI. The audio helper is used only with the webview engine on Windows.

Step 1, bundle what upstream publishes:

- `@julusian/midi` (all its prebuilt platforms) and `@koromix/koffi-win32-x64` and `-arm64`, at the versions
  `pnpm-lock.yaml` pins, copied into `dist/native/<platform>-<arch>/` by `scripts/build.mjs`.
- The loaders (`src/extension/midiNative.ts`, `midiLoader.ts`, `audioHelper.ts`) read from there. The download code,
  its commands and the consent prompts go.
- A platform without a binary gets one line in the output channel and the feature stays off.
- Record the vsix size before and after.

Step 2, build them ourselves:

| Part | Upstream | Our fork |
|---|---|---|
| Native MIDI | `Julusian/node-midi` (wraps RtMidi) | `alienmind/node-midi` |
| Audio helper | Koffi | `alienmind/koffi` |

- A fork is upstream's source at a pinned tag, built by us, with no change to the source. A change we need goes
  upstream first ("Tooling" in `CLAUDE.md`).
- The fork's GitHub Actions build a matrix (Windows x64 and arm64, macOS x64 and arm64, Linux x64 and arm64) and
  publish the binaries as a release of the fork, with their sha256 and a build attestation.
- Our `ci.yml` and `pnpm build` fetch those files by tag and check each sha256 against a list in this repo, then pack
  them as in step 1.
- An update: bring the fork to upstream's new tag, let it build, change the tag and the sums here.
- Order: native MIDI first. Koffi is a general library and we call three Windows functions through it; its build is
  the large part, and the helper may not be needed once the engine page holds on 2 cores. Decide after stage 2's
  numbers.
- Not checked: the licenses of both (MIT from memory), where Koffi's source lives and how it builds, whether a
  binary we build loads in VS Code on macOS without a signature, Linux with musl.
- The two forks are public repositories of the maintainer: creating them waits for the maintainer's word.
