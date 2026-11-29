# Walkthrough video: script

A tour of [str]dltn Live[code], about 9 minutes in 10 chapters, written to be read aloud: by
a text-to-speech voice, or by the maintainer into a microphone. Each chapter is a separate
recording, so one can be redone alone. Draft 6, 2026-11-29.

The viewer knows Strudel. The tour does not explain it and does not write a song: everything
is shown on `demo.strudel`, playing. The three main features come first and in detail (the
Mixer, the synths, the Browser); the rest follows, shorter.

How to read this file:

- **Screen** is what the capture shows while the line is spoken. **Say** is the narration.
- The narration is plain: it names the feature and says what it does, in short sentences.
  No jokes, no opinions, no explaining why it is useful. The details are on screen.
- Pauses are marked `(pause)`. Let the music play there.
- Times are a guide at about 140 words a minute, plus the pauses.
- The capture window is 1920x1200 with the [str]dltn Browser open in the side bar, as the
  integration test sets it up (see "Screenshots" in `doc/ARCHITECTURE.md`).

The short promo is `video/script.json`; how both are captured and put together is in
`doc/VIDEO.md`.

---

## 1. Intro (0:30)

**Screen:** `demo.strudel` at its DROP, in the Strudel editor: the code lights up, the Mixer
meters move, the visuals run behind the code. A title over it: [str]dltn Live[code].

**Say:**
(pause)
This is [str]dltn Live, a VS Code extension that turns the editor into a DAW for Strudel.
It adds a mixer, synths, a sound browser, MIDI and recording. Here's a tour, starting with
the mixer.

## 2. The Mixer (2:00)

**Screen:** The strdltn::Mixer tab with `demo.strudel` playing.
1. The Master strip, then the colored strips, one per part; their names match the labels in
   the code.
2. Drag the `hh` fader; zoom on the gain number in the code changing with it. Ctrl+Z.
3. M on `hh`, S on `bass`; zoom on the `_` and `S` written in front of the labels. Undo both.
4. The meters and the dB numbers on Master; a peak turning orange.
5. Click the `pad` strip's color bar, pick another color; zoom on `// @color` in the code and
   the color bar beside the code changing too.
6. The sidechain cables from the kick: each in the color of the strip it plugs into. Drag a
   new one from the kick's jack onto `acid`; zoom on `.duck()` in the code. Pull it off again.
7. **Expand all**: every strip opens with all its sliders (filters, effects). **Collapse all**.
8. The float button in the panel's title: the Mixer moves to its own window, then back.

**Say:**
The Mixer reads the song and builds a strip for every labelled part. Nothing to set up.
A fader is the gain slider of that part, so moving it changes the number in the code, and
undo works as usual.
M and S mute and solo, and they're written into the code too.
The meters show each part's real level, and the master shows the numbers.
Each part has a color. Pick a new one and it's saved in the song, and the code uses it too.
These cables are sidechains. Drag from one strip's jack to another to make one part duck
under the other. Pull the cable off to remove it.
Expand all opens every strip with all of its sliders.
And the whole mixer can float in its own window.

## 3. Synths (2:00)

**Screen:**
1. Library > Plugins > FM-1 Synths: **Installed** and **Available**, each synth with its
   screen picture. Zoom on the badges: WASM, FWSC, MIDI.
2. Scroll the Available list. Double click one: it installs and moves to Installed.
3. The `+` on Plugins: the repository list. **Download all** in the result bar.
4. The gallery icon: the full-screen Synths Gallery tab, with every synth as a card.
5. Back to `demo.strudel`, jumped to the FINAL DROP with the song's length bar (the `$fm:` part plays
   OBERVAVE only there). The strdltn::Devices tab: the live
   screen in its bezel, the F1 to F6 keys, the grid of knobs in the part's color.
6. Turn a knob, Shift+drag for a fine turn, double click to reset. Search `cut` in the
   parameters; click the FLT group. Right click a knob: Copy `.vp(...)`.
7. In the code, add `.lpf(800).room(.5)` to the `$fm:` line: the sound changes.

**Say:**
FM-1 Synths lists synths made for the M-VAVE FM-1 hardware synth, from The Firmware Hub and
other repositories. Each one shows its screen.
The badge says how it runs: WASM runs in VS Code, FWSC is the real FM-1 firmware, emulated,
and MIDI plays a real FM-1 over MIDI.
A double click installs one, and Download all installs everything in the list.
The gallery shows the same synths as big cards.
In a song, a synth is just a sound name. While it plays, the Devices tab shows its real
screen, its buttons and all its parameters as knobs, with search and groups.
Knobs change the sound right away. To keep a setting, copy it as code.
And Strudel's effects work on synths too: filter, pan, gain, reverb and delay.

## 4. The Browser (2:00)

**Screen:**
1. The Controls at the top: play, stop, record, render; the bar and beat counter; the BPM
   (tap it four times); LIM; the length bar of the song (click a point: playback jumps there).
2. The Library: Sounds, Drums (open the TR-909), Samples, Plugins, MIDI, Songs, Snippets.
3. Click a few drum sounds: they preview, in time with the song.
4. Type `909 bd` in the search: Results. Back and forward with the arrows.
5. **Filter**: the tag groups; pick Kick and Roland, close: only those two tags stay on top.
6. Color a sound with the color dots; click a color in the top row: only that color's sounds.
7. A sample: its waveform in the details; drag the trim handles, Play, then drag
   **Insert trimmed** onto a blank line of the song.
8. Drag a drum row into the song: a new playable line. Drag a synth row onto the Mixer: a new
   strip at the end of the song.

**Say:**
The Browser starts with the transport: play, stop, record and render, where you are in the
song, and the tempo. Tap the BPM to set it. LIM is a limiter on the master. Click the song's
bar to jump to that point.
The Library has every sound Strudel knows, plus your own samples, the synths, your MIDI
devices, songs and snippets.
Click a sound to hear it. While a song plays, the preview comes in on the beat.
Search looks everywhere, and back and forward work like in a web browser.
The Filter narrows the list by tags: the kind of sound, the maker, the synth type.
Colors work as collections. Click a color to see only those sounds.
Samples show their waveform. Trim one, listen, and drag just that part in.
Anything can be dragged into the song as a new line, or onto the Mixer as a new part.

## 5. The editor (0:40)

**Screen:** The demo playing. Zoom on the color bar and the M and S buttons beside a part;
click them. A `slider(...)` dragged in the code. A typo: the toast, **Jump to error**, fixed.

**Say:**
In the editor, each part has its color and its own mute and solo buttons beside the code.
Sliders can be dragged while the song plays. On an error, the music keeps playing and a
message takes you to the line.

## 6. MIDI (0:50)

**Screen:** A MIDI controller in shot. The knob button under a fader: red, then a knob turned,
green, `.knob(74)` in the code; turn it, the fader follows. **MIDI Mappings**. Then the
Library's MIDI category: click a device, `.midi('...')` is typed.

**Say:**
To map a MIDI knob, click the knob button and turn a knob on your controller. The mapping is
saved in the song, and MIDI Mappings lists them all.
MIDI out works too: pick a device in the Library and a part plays it.

## 7. Native editor and visuals (0:30)

**Screen:** Ctrl+Alt+M: the demo in the native VS Code editor. Play: the strdltn::Visuals tab
shows the visuals. Ctrl+Alt+M back.

**Say:**
Control Alt M opens the same file in the normal VS Code editor. The visuals then play in the
Visuals tab, next to the Mixer.

## 8. Recording (0:30)

**Screen:** Record pressed, a few bars, Record again: the notification. Render. The takes in
the Library under Render.

**Say:**
Record saves what you hear as a wav and an mp3 next to the song. Render does the whole song.
The takes show up in the Browser.

## 9. Reference and help (0:30)

**Screen:** The Reference pane: search `lpf`, its details and **Insert an example**. **User
manual (PDF)** under the list. The home icon in the side bar's title: the Welcome tab.

**Say:**
The Reference has every Strudel function with an example to insert. The user manual is right
below it, and the home button opens the welcome page.

## 10. Files and end (0:30)

**Screen:** The Explorer: songs, `samples/`, `lib/`. A sample dropped into `samples/` shows up
in the Library. Then the demo at its FINAL DROP, and the end card: the logo,
`www.alienmind.eu/strdltn` and `github.com/alienmind/strdltn`.

**Say:**
Songs, samples and snippets are plain files, so git works, and it all runs in a Codespace
too.
[str]dltn Live is free and open source. (pause)

---

## Notes for recording

- If a sentence trips you up, change it: the words here are a starting point.
- Leave a second of silence at the start and end of each file; the composition trims it.
- Record the voice before the capture: the length of each chapter sets the length of its
  scene, as for the promo.
- The name: say it however you say it, or not at all. The title and the end card show it.
- Every chapter uses `demo.strudel`, the maintainer's own song. Edits made for the capture
  (a color, a cable, `.lpf()` on `$fm:`) are undone before the next chapter.
- Not shown on purpose, because they do not work there: dragging from the Browser into the
  native text editor (only the Strudel editor and the Mixer take drops), and clicking the M
  and S badges in the native editor (they work in the Strudel editor).
- A heavy `.fwsc` firmware can be too much for the computer in VS Code; for chapter 3 use
  OBERVAVE (WASM), which plays smoothly.
