# Walkthrough video: script

A long tour of [str]dltn Live[code], about 14 minutes in 12 chapters, written to be read
aloud: by a text-to-speech voice, or by the maintainer into a microphone. Each chapter is a
separate recording, so one can be redone alone. Draft 3, rewritten on 2026-11-29 for what
the extension does on the branch `feat/ui-overhaul`.

How to read this file:

- **Screen** is what the capture shows while the line is spoken. **Say** is the narration.
- The narration is written as speech: short sentences, "you" and "we", contractions. It
  is meant to sound like someone showing a friend their setup, not like a feature list.
  Change any wording that does not sound like you; keep the order of the screen actions.
- Pauses are marked `(pause)`. Let the music play there: it is part of the demo.
- Times are a guide at about 140 words a minute, plus the pauses.
- The capture window is 1920x1200 with the [str]dltn Browser open in the side bar, as the
  integration test sets it up (see "Screenshots" in `doc/ARCHITECTURE.md`).

The short promo is `video/script.json`; how both are captured and put together is in
`doc/VIDEO.md`.

---

## 1. Hello (0:50)

**Screen:** A fresh VS Code with the extension just installed: the Welcome tab, with its six
cards. Click **Play the demo song**: `demo.strudel` opens in the Strudel editor and plays. The
code lights up, the strdltn::Mixer tab below comes alive.

**Say:**
This is VS Code, the first time [str]dltn starts. (pause)
One click on "Play the demo song", and we've got music.
It's written in Strudel, a little language for making music with code, and it plays right
inside my editor, with the real Strudel engine. Around it there's a mixer, a sound browser,
MIDI knobs, and real hardware synths.
Let me show you around.

## 2. Your first sound (0:50)

**Screen:** A new file, `hello.strudel`. Type `s("bd sd, hh*4")`, Ctrl+Enter. Then change
`hh*4` to `hh*8` and press Ctrl+Enter again. Then Ctrl+. to stop.

**Say:**
Let's start from nothing. A new file, ending in dot strudel. One line: a kick, a snare, and
four hi-hats. Control and Enter plays it.
Now I change four hats to eight, and Control Enter again. Notice the music doesn't stop. It
just picks up the change on the next beat. That's live coding.
Control and dot stops it.

## 3. The Strudel editor (1:30)

**Screen:** Back to `demo.strudel`, playing. Zoom on the colored bar and the M and S buttons
left of a part. Then an inline scope under a line, then a piano roll. Then a `slider(...)`
in the code: drag it, the sound changes, the number updates when released. Then type a
mistake: a small toast at the bottom says what is wrong; click **Jump to error**, fix it, and
the toast goes away while the music never stopped.

**Say:**
Back to the demo. This is the same editor you'd get on strudel.cc, so everything works the
way you'd expect, with a few extras.
Every part of the song gets its own color, and these little M and S buttons mute and solo it
right from the code.
The waves under the lines are scopes. They show what each part is doing right now. This one
is a piano roll, so you can see the notes go by.
And this, inside the code, is a slider. I can grab it while the song plays. (pause)
The sound changes straight away, and when I let go, the number in the code changes too.
If I make a typo, the old version keeps playing, and this little message takes me straight
to the problem.

## 4. Two editors, one file (1:00)

**Screen:** Ctrl+Alt+M: the same file in the native VS Code editor. Press play. The bottom
panel switches to the strdltn::Visuals tab: the visuals of the song, with each widget
labelled. Click the Terminal tab and back: the music never stops. Ctrl+Alt+M back.

**Say:**
Sometimes you want a plain code editor: your own shortcuts, your extensions. One key switches
the same file over.
When you play from here, the visuals get their own tab down in the panel, next to the mixer.
Each one is named from your code: the name of the part, a variable, or the comment above it.
I can look at the terminal and come back; the song keeps going.
And one more press brings me back to the Strudel editor.

## 5. The Browser (2:00)

**Screen:** The side bar: the [str]dltn Browser. First the Controls at the top: play, stop,
record, the bar and beat counter, the BPM (tap it four times), the LIM button and the bar of
the song's length. Then the Library: open Drums, pick the TR-909. Click a few sounds (they
play). Click **Filter** next to the colors, pick Kick and a maker, close it: only those two
tags stay on top. Select `bd`: its waveform in the details; drag the two trim handles, press
Play. Drag the **Insert trimmed** button onto a blank line of the song. Then drag a synth row
onto the Mixer. Then the gallery icon on Sounds: the full-screen Synths Gallery.

**Say:**
On the left is the Browser. At the top are the transport controls: play, stop, record, and
where we are in the song. Tap the BPM four times to set the tempo, and LIM keeps the master
from clipping.
Below it is the Library. Every sound Strudel knows is in here: drum machines, synths,
sampled instruments, and your own samples too.
Click a sound and you hear it, even with nothing playing. (pause)
If a song is playing, the preview waits for the next beat, so you hear it in time.
There are thousands of sounds, so there's a filter. Pick the tags you want, close it, and
only your picks stay on screen.
Samples show their waveform. I can trim it, hear just that slice, and drag it into my song.
That's a new line, ready to play.
Drag anything onto the mixer, and it becomes a new part at the end of the song.
And if you'd rather browse with pictures, this opens a full gallery of every synth.

## 6. The Mixer (2:00)

**Screen:** The strdltn::Mixer tab. Point at the Master, then at the colored strips. Click a
strip's color bar and pick another color; the `// @color` comment appears in the code. Drag
a fader; the number in the code follows. Press M on `hh`, then S on `bass`, then undo both.
Point at the colored cables under the strips; drag a new one from the kick's jack onto the
pad. Then **Expand all**, then **Collapse all**.

**Say:**
Down below is the mixer. The Master comes first, and then one strip for each part of the
song, in the same colors as the code. Click the color bar to pick another one; it's saved in
the song.
Here's the nice bit: the mixer reads your code. Every part with a name gets a strip, and the
slider inside its gain becomes the fader. Nothing to set up.
Move a fader, and look at the code. (pause) It's the same number. The mixer doesn't keep a
copy of anything; everything it does is an edit of your song, so you can undo it like any
other edit.
M mutes, S solos. Same thing: they're written into the code.
These meters show the real level of each part. The numbers on top turn orange if a part
clips.
And these cables are sidechains. The kick is pushing the bass and the pad down every time it
hits. That's what makes it pump. Each cable has the color of the part it ducks. To add one,
I drag from the kick to another strip.
Expand all opens every strip with all its sliders, and Collapse all folds them back.

## 7. MIDI knobs (1:40)

**Screen:** A MIDI controller in shot, or a picture of it. The knob button under a fader in
the Mixer: click it, it turns red. Turn a knob: the button turns green, `.knob(74)` appears
in the code. Play and turn: the slider and the fader follow. Open **MIDI Mappings** in the
Mixer's bar.

**Say:**
If you have a MIDI controller, every slider can be a real knob.
See this little knob under the fader? I click it, it turns red, it's listening. I turn a knob
on my controller, and it turns green. That's it. It's mapped.
Now when I turn it, the slider moves, the sound changes, and the fader moves too. (pause)
The knob only grabs the slider once it gets to the same value. So if your knob is sitting
somewhere else, the sound won't suddenly jump. Just sweep past the value and it catches on.
The mapping is saved in your code, so it's still there tomorrow. And MIDI Mappings lists all
of them, with a button to remove each one.

## 8. MIDI out (0:50)

**Screen:** `examples/09-midi-out.strudel`. The Library's MIDI category with the devices.
Click a device: `.midi('...')` is typed. Play: a hardware synth plays along (or the MIDI
messages scroll in the Output).

**Say:**
MIDI goes the other way too. Any part of your song can play a hardware synth or a drum
machine.
The Library lists the devices you have plugged in. Click one, and the code to use it is typed
for you. Then the notes go out, in time with everything else.

## 9. FM-1 synths (2:00)

**Screen:** Library > Plugins > FM-1 Synths: **Installed** and **Available**, each synth with
its screen picture and a badge (WASM, FWSC, MIDI). Double click an Available one: it
installs. Then `examples/07-vibefm1-obervave.strudel` playing and the strdltn::Devices tab:
OBERVAVE's live screen in its bezel, the F1 to F6 keys, the grid of knobs. Drag a knob, type
in the parameter search, click the FLT group. In the code, add `.lpf(600).room(.5)` to the
bass and play: it gets darker, with a tail.

**Say:**
This one's a bit special. The M-VAVE FM-1 is a little hardware synth, and people write
firmwares for it: whole new synths. Hundreds of them are listed right here, with a picture
of each one's screen.
Some run straight in VS Code, some run as the real FM-1 firmware, and some play a real FM-1
over MIDI. The badges tell you which.
Double click one, and it's installed. (pause)
When a song plays a firmware, it gets its own panel, with its real screen. Press its buttons,
turn its knobs, search its parameters. Turning a knob here changes the sound; when you like
it, copy it into your code.
And in the code, a firmware is just one more sound, so the usual effects work on it: a
filter, some reverb, a delay.

## 10. Recording (0:50)

**Screen:** The Controls at the top of the Browser. Press Record, play with a knob for a few
bars, press Record again. The take appears under Render in the Library; click it to play it.
Then the Render button and its notification.

**Say:**
When something sounds good, keep it. The red circle up here records exactly what you hear,
knob moves and all, into a wav and an mp3 next to your song.
And the arrow next to it renders the whole song, from start to end, without you having to sit
through it.
Your takes show up in the Library, ready to play.

## 11. Reference and help (0:40)

**Screen:** The Reference pane: Functions, search `lpf`, its details with parameters and
**Insert an example**. Then **User manual (PDF)** under the list. Then the home icon in the
side bar's title: the Welcome tab again.

**Say:**
Forgot how a function works? Every Strudel function is in the Reference, with its parameters
and an example you can drop into your song.
The full manual is one click away, right under it. And this little house brings the welcome
page back whenever you want it.

## 12. It's all just files (1:00)

**Screen:** The Explorer: songs, `samples/`, `lib/`. A sample dropped into `samples/`
appears in the Library. The demo's `samples('github:...')` line. Then the end card: logo,
`www.alienmind.eu/strdltn` and `github.com/alienmind/strdltn`.

**Say:**
Last thing, and maybe my favourite. Everything here is a plain file. Your songs, your
samples, your snippets. Drop a sound in the samples folder and it's in the Library a second
later.
That means git works, and you can even open the whole project in a Codespace and play it
from a browser.
And because it's real Strudel, you can paste a song into strudel.cc and it just plays.
[str]dltn is free and open source. Have fun making music.

---

## Notes for recording

- Read each chapter twice before recording it. If a sentence trips you up, change it: the
  words here are a starting point, not a script to follow letter by letter.
- Leave a second of silence at the start and end of each file; the composition trims it.
- Record the voice before the capture: the length of each chapter sets the length of its
  scene, as for the promo.
- The name: say it however you say it, or not at all. The end card shows it written.
- Not shown on purpose, because they do not work there: dragging from the Browser into the
  native text editor (only the Strudel editor and the Mixer take drops), and clicking the M
  and S badges in the native editor (they work in the Strudel editor).
- A heavy `.fwsc` firmware can be too much for the computer in VS Code; for chapter 9 use
  OBERVAVE (WASM), which plays smoothly.
