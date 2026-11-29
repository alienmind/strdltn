# Walkthrough video: script

A long tour of [str]dltn Live[code], about 13 minutes in 12 chapters, written to be read
aloud: by a text-to-speech voice, or by the maintainer into a microphone. Each chapter is a
separate recording, so one can be redone alone. Draft 4, 2026-11-29.

The tour is a story, not a list: we build one track from an empty file, and every feature
turns up when the track needs it. The finished demo song opens and closes the video.

How to read this file:

- **Screen** is what the capture shows while the line is spoken. **Say** is the narration.
- The narration is speech: short sentences, "you" and "I", contractions, a bit of fun. It
  says what a feature is good for, not every button it has; the buttons are in **Screen**.
  Change any wording that does not sound like you; keep the order of the screen actions.
- Pauses are marked `(pause)`. Let the music play there: it is part of the demo.
- Times are a guide at about 140 words a minute, plus the pauses.
- The capture window is 1920x1200 with the [str]dltn Browser open in the side bar, as the
  integration test sets it up (see "Screenshots" in `doc/ARCHITECTURE.md`).

The short promo is `video/script.json`; how both are captured and put together is in
`doc/VIDEO.md`.

---

## 1. Cold open (0:50)

**Screen:** Straight in: `demo.strudel` at its DROP, in the Strudel editor. The code lights
up as it plays, the Mixer meters jump, the sidechain cables pump, the Hydra visuals move
behind the code. Hold for a few bars. Then a title over it: [str]dltn Live[code].

**Say:**
(pause)
That's not a DAW. That's VS Code. (pause)
This is [str]dltn Live, an extension that turns your code editor into a music studio, built
around Strudel.
For those who don't know it: Strudel is live coding for music. You write a pattern, it
plays, and you change it while it plays. It started on strudel.cc, in the browser.
What I wanted was that, plus the things I miss from a real DAW: a mixer, a sound browser,
knobs, hardware synths. Without leaving the editor.
So let's build a track from nothing, and I'll show you all of it on the way.

## 2. First beat (0:50)

**Screen:** A new file, `my-track.strudel`. Type `$drums: s("bd sd, hh*4")`, Ctrl+Enter.
Then change `hh*4` to `hh*8` and press Ctrl+Enter again; the beat never stops.

**Say:**
Empty file. One line: kick, snare, four hi-hats. Control Enter. (pause)
Too sleepy. Eight hats. Control Enter again.
Hear that? It didn't stop, it didn't restart. It just changed on the next beat. That's the
whole trick of live coding, and once you've felt it, going back is hard.

## 3. Finding sounds (1:40)

**Screen:** The Browser. Open Drums, pick the TR-909; click a few sounds (they preview in
time with the beat). Drag the open hi-hat row onto a blank line: a new `$hats:` line goes in
and plays. Click **Filter**, pick Kick and Roland, close it: only those two tags stay on top.
Select a long sample, drag the trim handles on its waveform, press Play, then drag
**Insert trimmed** into the song.

**Say:**
Typing sound names from memory isn't fun, so here's the Browser. Every sound Strudel knows
is in here, and your own samples too.
Click one and you hear it. And with music playing, it waits for the beat, so you hear it in
context. (pause)
Like it? Drag it into the song. It arrives as a full line, ready to play.
There are thousands of sounds, so when you know what you want, filter: kicks, by Roland.
Done.
And for samples, I can cut out just the bit I want, right here, and drag that in.

## 4. The editor (1:20)

**Screen:** The song, now four or five lines, playing. Zoom on the colored bar and the M and
S buttons beside a part; click M, then S. A scope under a line, a piano roll. A
`slider(...)`: drag it, the sound changes, the number updates on release. Then a typo: the
music keeps playing, a toast appears; **Jump to error**, fix it, the toast goes.

**Say:**
The song's growing, so let's look at the editor. It's the same one as on strudel.cc, plus a
few things.
Each part has a color, and these two buttons mute and solo it. Quick A and B, no hunting.
Little scopes show what each part is doing. And sliders live right in the code. Grab one,
the sound moves, and when you let go, the number is saved. (pause)
Oh, and typos happen. When they do, the music keeps going, and this tells you where it broke.

## 5. The Mixer (1:50)

**Screen:** The strdltn::Mixer. The colored strips, one per part. Drag the hats' fader; the
number in the code follows. Click a color bar, pick a new color. Drag a cable from the kick's
jack onto the bass strip: the bass pumps; zoom on the new `.duck()` in the code. Press
**Expand all**, look at the bass's filter sliders, **Collapse all**.

**Say:**
Down here is the mixer, and here's my favourite part: I never set it up. It reads the song.
Every part gets a strip, in the same color as the code.
Hats too loud? Pull the fader. And look at the code: same number. The mixer doesn't keep its
own copy of anything. Everything it does is just an edit, so undo works like you'd expect.
(pause)
Now, sidechain. Drag a cable from the kick to the bass, and the bass ducks every time the
kick hits. That pump is half of dance music, and it's one drag. Each cable gets the color of
the part it ducks, so you can still tell them apart when there are five.

## 6. Knobs (1:30)

**Screen:** A MIDI controller in shot. Under the bass's filter fader, click the small knob
button: it turns red. Turn a knob on the controller: the button turns green and `.knob(74)`
appears in the code. Turn it while the song plays: fader, slider and sound follow. Open
**MIDI Mappings**.

**Say:**
Mice are fine. Knobs are better.
Click this little knob, it goes red. Turn something on your controller. Green. That's the
whole setup. (pause)
And now that filter is in my hand. The fader follows, the code follows.
It's polite, too: the knob only takes over once it reaches the current value, so nothing
jumps when you grab it. And the mapping lives in the song, so it's still there tomorrow.

## 7. Real synths (2:00)

**Screen:** Library > Plugins > FM-1 Synths: **Installed** and **Available**, each with its
screen picture and a badge. Scroll the Available list. Double click OBERVAVE: it installs.
Add `$pad: chord("<Am F C G>").voicing().s("vibefm1:obervave")` to the song and play. The
strdltn::Devices tab: OBERVAVE's live screen in its bezel, F1 to F6, the grid of knobs; turn
one, search a parameter, click the FLT group. Then add `.lpf(800).room(.6)` to the pad line.

**Say:**
The track needs a pad, and this is where it gets a bit nerdy.
There's a tiny hardware synth called the M-VAVE FM-1, and people write whole new synths for
it. Hundreds of them. They're all listed here, with a picture of each one's screen.
Double click one, and it's installed. (pause)
And now it's just a sound in my song. With its real screen, its buttons, all its knobs.
Turning a knob here changes the sound; when I like it, I copy it into the code.
And since it's just a sound, the usual effects work: a filter, a bit of reverb, and it sits
right in the mix.

## 8. MIDI out (0:40)

**Screen:** The Library's MIDI category with a connected synth. Click it: `.midi('...')` is
typed. A hardware synth plays along (or the MIDI messages scroll in the Output).

**Say:**
Got real gear on your desk? It works the other way round too. Pick your synth from the list,
and any part of the song plays it, in time with everything else.

## 9. Your editor, your visuals (0:50)

**Screen:** Ctrl+Alt+M: the song in the native VS Code editor. Play: the bottom panel shows
the strdltn::Visuals tab with the song's visuals. Click Terminal and back; the music never
stopped. Ctrl+Alt+M back.

**Say:**
Some days you want your plain old VS Code: your keys, your extensions, your copilot. One key,
same file.
The visuals don't disappear, they just move into their own tab down here. Jump to the
terminal, come back, the track's still going.

## 10. Keep the take (0:50)

**Screen:** The Controls at the top of the Browser. LIM on. Press Record, ride the filter knob
for a few bars, press Record again: the notification with the .wav and .mp3. Then Render:
the whole song as a file. The takes appear in the Library under Render; click one to play it.

**Say:**
When it sounds good, keep it.
Record captures exactly what you hear, knob moves and all, as a wav and an mp3 next to your
song. LIM keeps the master from clipping while you get carried away.
Render does the whole song, start to finish, and your takes are right there in the Browser.

## 11. When you're stuck (0:40)

**Screen:** The Reference pane: search `lpf`, its parameters and **Insert an example**. Then
**User manual (PDF)** under the list. Then the home icon in the side bar's title: the
Welcome tab.

**Say:**
Forgot what a function does? Every Strudel function is in the Reference, with an example you
can drop straight in. The full manual is right under it. And the little house brings back the
welcome page whenever you need a fresh start.

## 12. It's just files (1:00)

**Screen:** The Explorer: songs, `samples/`, `lib/`. A sample dropped into `samples/` appears
in the Library a second later. A Codespace in the browser, the same song playing. Then back
to `demo.strudel` at its FINAL DROP, and the end card: the logo, `www.alienmind.eu/strdltn`
and `github.com/alienmind/strdltn`.

**Say:**
One last thing, and it's the one I like most. Everything here is a plain file. Songs,
samples, snippets. So git works, diffs work, and you can open the whole project in a
Codespace and play it from a browser.
And it's real Strudel, so a song made here pastes straight into strudel.cc.
That's [str]dltn Live. It's free and open source. Go make some noise. (pause)

---

## Notes for recording

- Read each chapter twice before recording it. If a sentence trips you up, change it: the
  words here are a starting point, not a script to follow letter by letter.
- Leave a second of silence at the start and end of each file; the composition trims it.
- Record the voice before the capture: the length of each chapter sets the length of its
  scene, as for the promo.
- The name: say it however you say it, or not at all. The title and the end card show it.
- The track built in chapters 2 to 7 is a scratch file of the capture, deleted after; the
  cold open and the ending use `demo.strudel`, the maintainer's own song.
- Not shown on purpose, because they do not work there: dragging from the Browser into the
  native text editor (only the Strudel editor and the Mixer take drops), and clicking the M
  and S badges in the native editor (they work in the Strudel editor).
- A heavy `.fwsc` firmware can be too much for the computer in VS Code; for chapter 7 use
  OBERVAVE (WASM), which plays smoothly.
