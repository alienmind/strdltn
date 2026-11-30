# TODO

What goes in each release, what waits for the maintainer, and what we do not know yet. Finished work is deleted from
here: git history and `doc/ARCHITECTURE.md` hold it. Detailed designs of unbuilt features are in
`doc/NEW_FEATURES.md`; the manual test list is `doc/PENDING-TESTING.md`.

## Now

- **Released:** 0.6.1 (tag `v0.6.1`). `main` has everything up to it.
- **In test:** 0.7.0 on the branch `feature/arrangement`, pull request #18. Its scope is frozen. `pnpm test:vscode` ran
  in full twice on 2026-11-30, clean. Next: the maintainer's manual test pass (`doc/PENDING-TESTING.md`), fixes, then
  the maintainer merges and releases.
- **After that:** 0.7.1 on a new branch.

## 0.7.0 - in test, frozen

From editor to DAW. Built, waiting for the manual test pass:

- The song tab's four modes (Strudel, Text, Arrangement, Session) with Back and Forward and Live's keys; a clip's code
  in a popup.
- Clips per part (`"<A@4 B@8>".pickRestart(X)`), edited in the Arrangement as in Live; Session rows are scenes.
- The Rack: generic cards from upstream's reference, specialized components, drum parts as Sequence and Drum Rack, MIDI
  out and in, map mode, firmware panels, folding to a slice.
- Clip editors in a popup over the song tab: piano roll with scale lock and the song scale, step sequencer of all drum
  parts.
- Song data in the song: automation as `arrange()` curves, macros, snapshots. No side files.
- Parts fold and are tinted in their color in both editors.
- Hover help and signature help while typing.
- Render to `.mid`, MIDI recording into clips, the LFO drawer, the sound hot-swap, songs as files, the firmware runtime,
  the tutorial game (20 code-only stages).
- MIDI support and fm1-live downloaded only after a consent dialog; one universal `.vsix`.
- "strdltn: Diagnostics" for bug reports.

Nothing new goes in. A request that comes up during the test goes to 0.7.1 or later.

## 0.7.1 - planned

In this order:

1. **Guided tutorial.** A tour of Strudel code through our views: callouts pinned to a line, a view or a control, that
   wait until the code matches or the right thing is clicked. Each section of the tour unlocks a chapter of the
   tutorial game, which can then be practiced again at any time. Design: `doc/NEW_FEATURES.md` section 15.
2. **Rack component library.** One component per method, each with unit tests, a probe screenshot and an X check
   (`doc/ARCHITECTURE.md` "Rack", "Adding a component"; ideas in `doc/NEW_FEATURES.md` section 14):

   | Order | Component | What |
   |---|---|---|
   | 1 | `begin` (Sampler) | The Library's waveform (`src/browser/waveform.ts`) made reusable: its pure part to `src/shared/`, the widget to `src/ui/`; a card for begin, end, loop, loopBegin, loopEnd, speed, clip, cut with draggable handles that write the code |
   | 2 | Shared drawings | An envelope curve, a wave picture, a transfer curve and a beat strip in `src/ui/`, used by the components below |
   | 3 | `adsr` | The envelope drawn above its knobs, corners draggable; the same curve for the filter's `lpenv` |
   | 4 | `sine` | A signal as an argument (`sine.range(...)`, `perlin`, `rand`) drawn as a small LFO on the knob's arc |
   | 5 | `chord`, `scale` | The chord of each bar on a small keyboard; the scale's notes lit |
   | 6 | `degradeBy`, `every` | Chance per step; the cycles where a conditional function applies |
   | 7 | `arp`, `off` | Arpeggiator note order; note echoes drawn offset |
   | 8 | `compressor`, `duck` | Transfer curve; the sidechain pump over a beat |
   | 9 | `shape`, `crush` | Waveshaping curve; stair steps |
   | 10 | `swing`, `fast`, `struct` | Groove grid, repeat bar, mask row |
   | 11 | `delay`, `room` | Echo taps on a beat grid; reverb tail |
   | 12 | `fmi`, `wt`, `detune`, `penv`, `pan`, `orbit`, `midi` CCs, `_spectrum` | As time allows |

3. **Step sequencer rows with their own length, rate, direction and swing.** Drag on a row's squares to set its last
   step: the row becomes a polymeter `{bd ~ bd ~ ~}%16`, so rows of different lengths make polyrhythms. Rate per row
   (`%8`, `%16`, `%32`); reverse in place; ping-pong, random and swing split the row out as its own pattern. As Ableton
   Live's per-lane Steps, Rate, Dir and Swing.
4. **Leftovers of 0.7.0, if the maintainer wants them:** pads in `// @pads`, CC badges in map mode, the MIDI latency
   measure, a placeholder panel for firmware parts that have not played (see "Decisions waiting for the maintainer").
5. **Code health, as files are touched:** move the command registrations out of `activate()` to the view that owns
   each; replace the color literals of `mixer.css` and `browser.css` by tokens; fix the size warnings of `pnpm lint`;
   then `noUncheckedIndexedAccess` (599 type errors today).

## 0.8.0 - planned

**DJ** (`DAW-8`, design in `doc/NEW_FEATURES.md` section 8): a Decks view with two decks, Sync and nudge, crossfader,
3-band kill EQ and filter, beat-repeat pads, and Split-Mono Cue (master left, cue right on headphones). Spikes J1, J2
and J4 first (see "Spikes"). The sound card output picker is blocked in a webview (spike S6, "Sound card" below);
Split-Mono Cue is the way around it.

## Later - not scheduled

- **Ableton Push as a controller** ("Ableton Push" below).
- **One shared engine and the engine as a browser page** (`DAW-6`, `DAW-7`, `doc/NEW_FEATURES.md` section 11): sound
  across editor switches, WebMIDI in Codespaces. Spikes E1 to E5 first.
- **Rest of the 0.7.0 features:**
  - Arrangement (`doc/NEW_FEATURES.md` section 9): a selection of several clips or a time range, a section's edge in
    the ruler, editing songs with `part(LIST)`, a launch quantization chooser.
  - Automation (section 9): code snapshots of mute and solo, count-in, curved segments, draw mode. Spike A1 first.
  - Clip editors (section 10): recording into the piano roll, Drum Rack pads with a MIDI note map, per-step drum
    velocity, a note held across a bar line, the ring inside the Euclid card, a take as a new variation; Visual
    Breakbeat Slicer, groove. See "Line actions" below.
  - MIDI clips (section 10): CCs in the `.mid` file, monitoring a keyboard while recording, a metronome in the
    count-in, loop recording.
  - LFO drawer from the editor's inline slider, the Devices knobs and a Rack knob.
  - Scale: a scale picked by key from the notes, the octave of a part that follows `SCALE`.
  - Parts as blocks: the Faders view's fold arrow folding the code.
  - Map mode on faders and firmware knobs.
  - Firmware runtime (section 5): transport sync on SLOOP, `.vp()` in a render.
- **MIDI, remaining** ("MIDI" below): Codespaces note in the Library, MIDI learn on M and S, MIDI mappings in the UI,
  the download offered from the Library.
- **Import sample packs** from the file system ("Importing sample packs" below).
- **Wave editor** on AudioMass ("Wave editor" below).
- **Keybindings in the Strudel editor** that follow VS Code's ("Keybindings" below).
- **Local model** for completion and smart features ("Local model" below).
- **Native editor feedback (M2):** note highlighting through decorations, sliders in the stage with write-back, one undo
  history.
- **Ideas** ("Noted for later" at the end).

## Decisions waiting for the maintainer

| # | Question | What we do meanwhile |
|---|---|---|
| 1 | Firmware parts that have not played yet: a grey placeholder panel in Devices, or nothing? | Nothing, as now |
| 2 | Publish on Open VSX too, for Code OSS and VSCodium? Needs an Open VSX token | Marketplace only |
| 3 | Marketplace trusted publishing: add the policy on the publisher page (owner `alienmind`, repository `strdltn`, workflow `ci.yml`, no environment). `ci.yml` already publishes with `vsce publish --oidc` | No automatic publish |
| 4 | Local model: which of the eight uses matter most ("Local model" below) | Nothing built |
| 5 | Where the music template lives: its own GitHub template repo (`music/.devcontainer/` is ready for it) or `music/` here | `music/` in this repo |
| 6 | Pictures of the drum machines: who draws them, and how true to the device | Not started |

## Open questions

Things we do not know yet. Each says how we would find out.

- **Play does nothing on Linux Code - OSS** (a tester's report). Cause unknown. Ask for the report of "strdltn:
  Diagnostics" after pressing Play.
- Does a real key press in the native editor count as a click for the stage? A command sent by the test does not.
- Does the scheduler keep exact time in a hidden tab? The test only saw that it kept running.
- Does a second install of the same version leave the old side bar title and icon in a running window, and does a
  version of its own cure it? Seen once.
- Does the pack cache work in Codespaces, where the workspace is remote? (Spike S7.)
- **Sound across a mode switch.** Each webview has its own engine, so a switch stops the sound. Options: restart in the
  new webview at the same cycle (but a new webview needs a new click); one long-lived panel that holds the engine; a
  hidden engine webview with a silent copy in the editor for visuals. `DAW-6` is the larger answer.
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
| J1 | 0.8.0 | How closely do two webviews agree on time through `getOutputTimestamp()` and the wall clock? | Two engines click on every beat; compare wall times | "Decks" in `doc/ARCHITECTURE.md` |
| J2 | 0.8.0 | Can a deck's EQ, filter and fader chain sit between superdough's `destinationGain` and the destination and survive `reset()`? | In the webview with `demo.strudel` | "Decks" in `doc/ARCHITECTURE.md` |
| J4 | 0.8.0 | How close does Sync by tempo nudge align two downbeats, and how fast? | Two songs at 128 and 124 BPM, offset per bar | "Decks" in `doc/ARCHITECTURE.md` |
| A1 | Later | How long does an evaluation take, and can a recorded one apply ahead so it lands on its cycle? | Evaluate `demo.strudel` at known cycles, log the first event's cycle | "Recording" in `doc/ARCHITECTURE.md` |
| A2 | 0.7.0 test | Does automation playback sound smooth, and does a move land on its beat? | Record a gain and a filter sweep by hand, listen; read `leadMs` of `steps.automation` | "Automation" in `doc/ARCHITECTURE.md` |
| A3 | Later | Does a recording exported with `arrange()` match its playback? | Compare haps cycle by cycle | "Recording" in `doc/ARCHITECTURE.md` |
| E1 | Later | Does a webview view with `retainContextWhenHidden` keep playing and keep timers when hidden? | Play in the Browser, switch to Explorer, log tick times | "Engine" in `doc/ARCHITECTURE.md` |
| E2 | Later | Can the editor highlight and draw from events sent by another webview? | Feed engine events to a silent `StrudelMirror` | "Engine" in `doc/ARCHITECTURE.md` |
| E3 | Later | Does the engine page work in a normal browser from a forwarded port with WebMIDI? | Serve `dist/`, open in Chrome, desktop and Codespace | "Engine" in `doc/ARCHITECTURE.md` |
| E4 | Later | Can a Web Worker evaluate a song and feed superdough in the Browser page on time? | `demo.strudel` against the editor's engine | "Engine" in `doc/ARCHITECTURE.md` |
| E5 | Later | Does one click in the Browser keep its `AudioContext` running across side bar switches, minimize, one hour? | Click once, play from a command at those points | "Starting audio" in `doc/ARCHITECTURE.md` |
| Q1 | Later | How exact is a tap from a bottom-panel view after the relay to the engine? | Tap on 32 beats of a click, log the offset | "Measured" in `doc/ARCHITECTURE.md` |
| S1 | Later | How fast does a small model run in the webview, on the GPU and the CPU? | transformers.js through `pnpm test:vscode`, WebGPU and WebAssembly; Gemma 3 270M, 1B, then a code model | "Local model" below |
| S2 | Later | Can model weights be served from `.strdltn/tmp/models/` through `asWebviewUri`? | With S1 | "Local model" below |
| S3 | Later | Does a completion extension with a local server complete `.strudel` files? | llama.cpp or Ollama plus `llama.vscode` or Continue | "Local model" below |
| S4 | Later | Do local reference files change what stock completion offers? | Copilot on, a rare function, with and without the file open | "Local model" below |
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

Decided on 2026-11-29: publish on the VS Code Marketplace, with `https://www.alienmind.eu/strdltn/` (the page built
from `doc/ABOUT.md`) as the homepage. `package.json` has it as `homepage`, and `bugs` points at the GitHub issues.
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
maintainer). Left: the policy on the publisher page (decision 3), then a tagged release publishes. After the first
release on the Marketplace, the three devcontainer files install by id (`customizations.vscode.extensions`) and drop
the `.vsix` download. Open VSX is decision 2.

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
