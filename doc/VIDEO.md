# Promo video

How to make a promo video of [str]dltn Live[code]: a walkthrough of the features, captured from a real VS Code
window, with zooms, captions, a voice-over, and a song of ours as the music. The recipe was ported on 2026-11-21
from the one the maintainer used for MuseColor (`../musicapp/doc/VIDEO.md`, project in `../musicapp/video/`).

Status (2026-11-21): a first cut renders end to end, about 36 s: five captured scenes and an end card with the
GitHub address, a Piper voice, and `demo.strudel` from its drop under all of it, ducked under the voice. The
draft and the final are in `tmp/promo/out/`. The final is an asset of the release v0.3.0:
`https://github.com/alienmind/strdltn/releases/download/v0.3.0/strdltn-promo.mp4`. GitHub serves it as a download,
not as a video that plays in place, so for a post the file is uploaded to the site itself.

Status (2026-11-22): not recorded again. The script is draft 2: the maintainer found the narration robotic (the
sentences, not the voice), so every line was rewritten as speech, and a scene for MIDI knobs was added
(`03b-knobs`). A second, longer video is planned: the walkthrough, about 12 minutes, in `video/walkthrough.md` (now `video/walkthrough.json`),
written so the maintainer can record the voice himself. See "Walkthrough". The capture driver
(`video/scripts/driver.cjs`) has no step for `03b-knobs` yet: it needs a MIDI controller, or the knob's states shown
through the extension's API, as the other scenes are.

## Tools

| Piece | Tool | Notes |
|---|---|---|
| Script and timing | `video/script.json`, one block per scene | The script drives everything else |
| Voice-over | ElevenLabs (`eleven_v4`, the maintainer's voice `vOTTZfWBDafA5FKkGZ5c`, chosen 2026-11-29); Piper (free, offline) stays as `pnpm voice:piper` | One audio file per scene, so a scene can be redone alone |
| Screen capture | The VS Code window driven through the Chrome DevTools Protocol, as `scripts/test-vscode.mjs` does | Repeatable. Run it again when the UI changes |
| Composition | Remotion (video written as React components) | Zooms, captions, transitions, audio mix. It ships its own ffmpeg |
| Music | A song of ours, played by strdltn itself | No licence to clear. See "Sound" |

Nothing here needs a paid service.

## Name and topics

The product is written **[str]dltn Live[code]** in captions, titles and end cards, and said **"Strudelton Livecode"**
by the voice (short form: written [str]dltn, said "Strudelton"). The script holds the written form; the voice script's
`SAY` table makes the spoken one, so the two never get mixed in a script. Codespaces are not part of any video: they
are irrelevant to what the videos show.

## The 0.7.0 video: from editor to DAW (plan)

Asked by the maintainer on 2026-11-30. The next video run uses this storyline in place of the walkthrough's: what 0.7.0
added to turn the IDE into a DAW. The script is `video/strdltn-v0.8.0.json`: draft 1 (2026-12-02, 13 scenes) was
approved on 2026-12-05 with Live's view names; draft 2 (2026-12-05, 14 scenes, below) adds launch quantization to the
Session scene and gives the piano roll with the song scale, the drums and the device chain a scene each, asked by the
maintainer because they had one sentence or none; draft 3 (2026-12-26, 15 scenes) is below.
The song is `examples/12-video.strudel`, written as clips per part and automation curves, so the scenes work on a full
track instead of building one from nothing. Each scene has a `code` field: the lines the zoom shows.

### Draft 3: the take of 0.8.0 (2026-12-26)

Draft 2 was voiced, captured in one take and rendered on 2026-12-05 (`tmp/daw/out/daw.mp4`, 3:33). Watched as one
picture every 14 s, its voice and structure hold, and the picture has these faults:

| Scene | Fault in the take | For draft 3 |
|---|---|---|
| 01, 07 to 12 | Empty gaps under the parts: "Visuals in editor" is off by default since 0.7.0-beta8, so scopes and piano rolls were blank | Done: the capture's profile turns it on |
| 07-drums, 11-faders | "no code line" in `driver.log`: the camera did not reach `$perc:` and the BUILDUP macro at the first try | Done: the zoom scrolls and looks up to three times |
| 05-clip-code | The popup is seen at the top of the song, not at the vocals' clip | To check in the new take; if it stays, scroll the popup to the clip before the zoom |
| 08, 10 | The code of another part is on screen while the voice says "a chain of devices" and "it shows as a lane" | Done: 07, 08 and 09 launch their section in `before` |
| 04, 09, 10 | The voice says "draw a clip", "record a take straight into a clip" and "bend it into a curve"; the steps drag a clip, open the MIDI menu and point at the lane | Done: 04 draws a clip (a double click), 09 plays with L and records with A through `midiInject`, 10 draws a ramp and bends it with Shift |

New in draft 3: scene `11b-live`, an LFO from a fader's menu and L, a part played from a MIDI controller. Its steps and
the new ones of 04, 09 and 10 ran in the take of 2026-12-26 (all 15 scenes, 4:35). 04 stretches the Roll clip, not the drawn one: one
bar at Fit is too narrow to have an edge. 09 exports 16 bars, since the whole song held the window for some 12 s. All 15 scenes are voiced (2026-12-26, 175 s), 01 and 14 with 0.8. Fixed since the take and seen in it: the gain faders follow the hand, and Music Controls say how
many parts follow the song scale ("5 of 5" on this song, beside the scale in 06). Left out on purpose: the standalone
app and the engine page (experimental), the performance work (nothing to see).

To make it, from the root, in this order (the voice first: the capture paces each scene by its length):

1. `pnpm --dir video run voice:daw`: ElevenLabs. Lines that did not change come from the cache in `tmp/daw/voice` and cost
   no credits.
2. Copy `tmp/daw/captures` and `tmp/daw/audio` elsewhere if the old take should be kept: the next step writes over them.
3. `pnpm --dir video run capture:daw`: about 4 minutes, silent, the PC unlocked (it records the screen), a VS Code window of 1920x1200. Read
   `tmp/daw/signals/driver.log` after it: no "no code line", no "step n:" line.
4. `pnpm --dir video run render:daw-draft`, look at every scene against the table above, then `render:daw`.

**The song's material per scene.** Session and Arrangement: every part's clips (`const BASS = {...}` and its
`pickRestart` selector, the snare's `Roll@8`). Piano roll: `const SCALE = "f:phrygian"`, which `$bass`, `$acid`,
`$squelch`, `$pad` and `$fm` follow with `.scale(SCALE)` (the bass and the squelch write their degrees 7 lower, so they
play the octave they played before; measured with upstream: the same notes over all 202 bars), and the bass clip Verse.
Drums: `$perc` in the MELODIC section (bars 106 to 146), `s(stack("rim(3,8)", "{mt ~ ~ ht? ~}%16".palindrome()))` on
the TR-808, which the step sequencer shows as rim forward on 16 steps and mt and ht on 5 of 16, ping-pong. Device chain:
`$roll` in the ACID section (note, s, Amp Envelope with `.decay(.15)`, Low-pass 500 with resonance 6, Distort, orbit,
scope), all plain numbers that a drag can write. Macros: `// @macro 1 BUILDUP` opens the pad's and the rolling hats'
filters (`BUILDUP.range(1, 2)/*macro PAD_OPEN*/`, `BUILDUP.range(1, 1.5)/*macro HATS_OPEN*/`); at 0 the song plays as
written. The snapshot line and the `// @quantize` line are written by their scenes. `$noise`, white noise in the BUILD
whose decay rides a triangle, is a technique from the corpus (`adapted-brucelane-tuto2_switch_angel.strudel`).

Commands, as for the FM-1 video: `pnpm --dir video run voice:daw` (ElevenLabs), `pnpm --dir video run capture:daw`,
`render:daw-draft`, `render:daw`, or `pnpm daw` at the root for capture and render. The capture steps
(`video/scripts/scenes-daw.cjs`) are written from the steps of the script. Where a
step has no reliable hand gesture the scene does the nearest visible one (the Quantization pick and the macro and
snapshot moves go in through the test API while the pointer rests on their controls).

**The idea of every scene.** Do one thing in a visual view (Arrangement, Session, Rack, piano roll, faders), the way a
Live user would, then zoom into the code and show the lines that changed: the code is the song, and the picture and the
code are one thing. The zoom is the payoff of each scene. The voice says what we see, in plain words. It may name the
Strudel idea now and then ("that is an arrange curve", "each clip is a string, picked with pickRestart") and never
explains it: no syntax lessons, no jargon beyond the name.

**Form.** About 2:30 to 3:00. One song made from almost nothing to a full track, so the scenes build on each other.
Captions write [str]dltn Live[code]; the voice says "Strudelton Livecode" ("Name and topics" above). No Codespaces.
Desktop VS Code, dark theme, the central viewport large.

| Scene | On screen (visual) | Zoom into the code | Voice, roughly |
|---|---|---|---|
| 01-hook | The song playing in the Editor view: the code lights up, the Faders move | `$kick` and `$bass` with their highlight | "This is [str]dltn Live[code]... that code is standard Strudel code." |
| 02-four-views | The title bar: Strudel, Text, Arrangement, Session; click through them, Tab between Arrangement and Session | The same lines as before | "One song, four views..." |
| 03-session | Session: QUANT in the transport set to 2 Bars; launch the bass's Drop clip; the countdown runs, the clip lands | `// @quantize 2bars`, `const BASS = {...}` and its `pickRestart` selector | "Set the launch quantization in the transport, as in Live... a countdown shows when it lands" |
| 04-arrangement | Arrangement: drag, stretch and duplicate the snare's Roll clip | The snare's selector string | "The code follows every move of the hand." |
| 05-clip-code | Double click a vocals clip: its code popup; click it, land on the line; Back | The VOCALS entry | "Every clip knows where it lives." |
| 06-piano-roll | Music Controls show the song scale, F phrygian; the bass clip Verse in the piano roll on the scale's rows, Scale lit; draw two notes | `const SCALE = "f:phrygian"`, the Verse string, `.scale(SCALE)` on the parts | "Draw in the piano roll, locked to the song's scale. Set that scale once, in Music Controls, and every part follows it." |
| 07-drums | MELODIC playing; the Rack of `$perc`: the Drum Rack on the TR-808, click the sh pad (a row comes, then goes); the step sequencer: rim forward, mt and ht on 5 of 16, ping-pong | `s(stack("rim(3,8)", "{mt ~ ~ ht? ~}%16".palindrome()))`, `// @drums sh` | "Drums get a Drum Rack... Each row has its own length, rate, direction and swing... Each row is plain Strudel." |
| 08-device-chain | ACID playing; the Rack of `$roll` left to right; turn the resonance, drag the filter node and the decay corner, switch Distort off and on | `.lpf(...)`, `.lpq(...)`, `.decay(...)`, `/* .distort(ROLL_GRIT) */` | "Every part is a chain of devices, like in Live... Switch a device off, and it turns into a comment." |
| 09-midi | MIDI on the Rack of `$bass`: MIDI Keyboard, a scripted melody, a small keyboard in a corner; record into a clip; Render .mid | `.midiin('MIDI Keyboard')`, `"~"/*off "..."*/`, the recorded clip | "Pick a MIDI keyboard on the rack..." |
| 10-automation | Record Automation: ride the vocals' gain; the lane in the Arrangement; bend a segment | `.gain(arrange([...])/*auto VOL*/)` | "...that is an arrange curve. It plays anywhere." |
| 11-faders | Faders: turn BUILDUP (pad and hats open together); store snapshot 1; move two faders; morph back | `// @macro 1 BUILDUP`, `BUILDUP.range(...)`, `// @snapshot 1 ...` | "One knob can drive a whole build-up..." |
| 11b-live | Right-click the bass's gain fader, Modulate (LFO), its popover; then L on the bass strip, on and off | none | "Right click a fader to put an LFO on it. Press L on a part, and your MIDI controller plays it live." |
| 12-code | Help under the pointer, the signature help, a section from the sections menu, Collapse and Expand | The tinted blocks and `// @color` | "And the code itself got friendlier..." |
| 13-learn | The guided tour, two steps; the tutorial game's first stage, Verify | none | "New to Strudel?..." |
| 14-close | The whole window playing; the end card | none | "No hidden files: the code is the song." |

Voice of draft 2: 455 words, about 3:02 at 2.5 words a second, before the zoom holds (estimated, not voiced).

**Capture.** Uses the scripted capture of "Capture pipeline": each scene is a take with real mouse gestures on the
webviews, then a cut to a zoomed crop of the same capture at the changed lines, made in Remotion (a highlight on the
diff, held about 2 s; decided 2026-11-30).

**The MIDI scene without hardware (decided 2026-11-30).** The song names a neutral port, `.midiin('MIDI Keyboard')`; the
engine listens to a port name even when no device has it. The take plays a scripted melody with the test API's
`midiInject('MIDI Keyboard', [0x90, note, velocity])` (and the note offs), so the notes pass the host bridge and the
part's real sound chain: the sound is real. Remotion draws a small piano keyboard in a corner whose keys light from the
same list of notes and times, so the picture matches the sound. Only the keyboard is a mockup.

### Voice and picture of draft 3

The maintainer saw the picture run beside the voice in the video of 2026-12-26. Measured on that take:

| Checked | Result |
|---|---|
| The grab against the clock of the manifest | No offset and no drift: the screen changes 0.10 to 0.20 s after a press on a view's button, at 16 s and at 235 s of the take, in `take.mp4` and in the rendered video. `take.mp4` is 275.13 s, the manifest says 275.07 s; its 43 missing frames keep their times |
| The gestures against the words | This is the fault. A scene's steps started at equal shares of the scene, and a step that ran over pushed the ones after it. "Record a take" was said at 8.3 s of its scene and pressed at 16.5; "export the whole song" at 10.8 and 26.3; "in the code, that is an arrange curve" at 9.6 and 23.6; "set that scale" came 6 s after the scale was shown |
| The captions | Each sentence had a share of the voice by its length, not its real time |

So the gestures are cues now (see "Cues"), the captions use the real times, and the lines of 09 and 10 changed: 09 says
what the count-in, the keys and the export of some bars show, 10 says the ramp that is drawn before it is bent. 06 draws
the notes before it shows the scale, as the voice does.

Tested so far: the times of the words, the cues against a clock of a test, and the composition on the old take, where
the voice after two waits was heard within one frame of its place. Not done yet: a take with these cues (the screen was
locked). The leads in `scenes-daw.cjs` are estimated from the old take's log, so expect to tune some of them.

## Layout

As in MuseColor: a `video/` folder with its own `package.json` (not part of the extension build, the typecheck or
the tests), and every generated file under `tmp/promo/`, which git ignores.

| In git | What |
|---|---|
| `video/script.json` | The promo's scenes: the line, what the screen shows, the steps, what the camera zooms on |
| `video/walkthrough.json` | The walkthrough's scenes, in the same format (see "Script format") |
| `video/video.config.json` | Voice, size, fps, the song and the workspace the capture opens |
| `video/scripts/` | Voice generation and the capture |
| `video/src/` | The Remotion composition, camera moves in `src/camera.ts` |

| Step | Command (from `video/`) | Writes |
|---|---|---|
| Voice | `pnpm voice` (ElevenLabs, promo), `pnpm voice:walkthrough`, `pnpm voices` (lists voices, makes no speech); `pnpm voice:piper` for Piper (needs `pip install piper-tts`, and `voice` set back to its model in the config) | `tmp/promo/voice/<voice>/<scene>.wav` (`tmp/walkthrough/...` for the walkthrough), `durations.json` |
| Capture | `pnpm capture` (promo: song bed and scenes), `node scripts/capture.mjs promo scenes`, `node scripts/capture.mjs promo 05-synths` for one scene; `pnpm capture:walkthrough` | `tmp/<recording>/captures/<scene>/*.jpg`, `captures/manifest.json`, `tmp/walkthrough/audio/*.wav` |
| Song | `node scripts/capture.mjs promo song` (part of `pnpm capture`) | `tmp/promo/song/demo.wav` |
| Preview | `pnpm studio` | |
| Draft | `pnpm render:draft` | `tmp/promo/out/promo-draft.mp4` (960x540) |
| Final | `pnpm render`, `pnpm render:walkthrough` | `tmp/promo/out/promo.mp4`, `tmp/walkthrough/out/walkthrough.mp4` (1920x1080) |
| All of it | `pnpm promo`, `pnpm walkthrough` at the repository root: capture, then render | |

## Capture pipeline

Built on 2026-11-29 for draft 4 of the promo and draft 6 of the walkthrough; the old five-scene driver is gone.

| File | What it does |
|---|---|
| `video/scripts/capture.mjs` | The runner, outside VS Code: starts the capture's VS Code, sizes the real window to 1920x1200 with `SetWindowPos` and lays the page out at the same size (`Emulation.setDeviceMetricsOverride`), hides scrollbars and notification toasts, clicks the audio overlay, records each scene's repaints (a screenshot when the screencast sends nothing for 0.2 s), moves the real pointer, types, and pulls the sound from the engine's test hook. It finds what to click by CSS selector, text or title in any webview or in the workbench, or by a place in the code (`coords` of the hook) |
| `video/scripts/cues.cjs` | A scene's gestures on the words of its voice (see "Cues") |
| `video/scripts/cursor.mjs` | The pointer's paths, after "Cursor" below, seeded by the scene's id |
| `video/scripts/driver.cjs` | Inside VS Code: opens the demo, plays it, puts each scene's stage up through the extension's API and asks the runner for each visible action by a file in the signal folder (`<n>.req`, answered `<n>.res`). After each scene it puts the song's text back and saves it |
| `video/scripts/scenes-promo.cjs`, `scenes-walkthrough.cjs` | The scenes' steps: `before` (off camera), `run` (on camera, `at(s)` waits for second s of the scene), `after` |
| `video/src/Take.tsx` | One captured scene: frames, camera from the logged zoom wishes, the cursor drawn from the logged path (arrow about 24 px, I-beam over code, a ring on each press, a slow drift at rest), captions, the end card |
| `video/src/Promo.tsx`, `video/src/Walkthrough.tsx` | The two compositions |

How it runs:

- The workspace is a fresh copy of `strdltn-template/` in `tmp/<recording>/ws` (its `.strdltn` pack cache kept), so the
  maintainer's songs are never written; Record writes its takes there. The profile is kept in `tmp/video-profile`,
  so packs, firmwares and the hub's pictures stay warm between runs. The window has its own debugging port (9347)
  and the runner ends it by its process id, never another VS Code.
- A scene lasts its voice plus 1.2 s at least; it runs longer when its steps take longer. In a scene with cues the steps
  follow the words ("Cues"). The camera takes boxes
  (a part of VS Code, an element, a box around a line of code) and eases between them in 1.1 s, up to 1.75x.
- Captions sit at the top while the camera frames the lower half of the window or the whole of it (the Faders view
  is at the bottom), and at the bottom otherwise.
- Clicks, hovers, fader and knob drags, the wheel and typing are real input (`Input.dispatchMouseEvent`,
  `Input.insertText`). Drags from the Browser into the editor or onto the Faders view are not: an HTML drag cannot be
  started from DevTools (a press and move on a draggable row would start the OS drag loop), so the pointer moves
  along the same path with no button held, the composition draws it pressed, and the driver drops through the API
  (`browserMessage` `dragItem`/`dragEnd`, `editorMessage` `pointerEnter`), as the integration test does.
- A fader is grabbed at its thumb (worked out from its value): a press elsewhere on the vertical range makes it
  jump there (measured: 0.178 to 1 in the first take).
- The Devices view shows a firmware's copy only from its first note: the scene seeks to the FINAL DROP off camera
  and waits for `api.devices()` before it starts.
- Ctrl+Alt+M (`strdltn.toggleMode`) takes about a second and a half before the native editor shows.
- Record's notification comes when the mp3 is made, up to a few seconds after the second click: the scene waits for it.
- After a drop the Strudel editor can scroll away (seen once, to line 220): the scene glides back with the hook's
  `scrollTo`.

Measured on 2026-11-29 (promo, draft 4): eight captured scenes of 5.5 to 9.1 s and the end card, 66.1 s in all;
the master `promo.mp4` is 84 MB, the web copy 15 MB. The song bed peaked at 0.664 (-3.6 dB) and was scaled to 0.95.
The web copy is the asset `strdltn-promo.mp4` of the release v0.6.0
(`https://github.com/alienmind/strdltn/releases/download/v0.6.0/strdltn-promo.mp4`).

The ffmpeg that Remotion ships has no `select` or `volumedetect` filter and no raw `s16le` output; frames for a
check are taken one at a time with `-ss`, and levels measured from a `pcm_s16le` WAV.

Walkthrough state (2026-11-29, paused by the maintainer before its final capture): the voice is made
(`pnpm voice:walkthrough`, 236.5 s for the 10 scenes, much shorter than the 9 minutes estimated for a human read),
`scenes-walkthrough.cjs` holds all ten scenes, and `Walkthrough.tsx` (title, chapter labels, captions, per-scene
sound ducked under the voice, end card over the last 6 s) is registered in `Root.tsx`. One full capture ran: the
scenes were 11 to 67 s, 5 min 20 s in all, and 3.5 GB of frames before unreferenced repaints were pruned (now done at
the end of each scene). Found in it and fixed in the scripts since, not yet captured again: a click at a place in
the code landed 80 px low (CodeMirror's `coordsAtPos` under the scope widgets; clicks now use the `.cm-line` box);
the scene sound of 07 and 08 had gaps around Ctrl+Alt+M and Record. Not verified: a render of the walkthrough (the
first draft ran out of disk: Remotion copies the whole public folder, 2.3 GB, into %TEMP%, and the disk had 2 GB
free; the workspace copy now sits outside the public folder in `tmp/video-ws/`). The last start of the capture did
not open VS Code (the runner waited for a window that never came, then failed in `attach`); not yet diagnosed.
The maintainer paused the walkthrough to change the capture method after seeing dropped frames and a soft picture
in the showcase, which uses the same screencast.

## Cues

A gesture of a one-take scene is tied to the words it must be on screen with. The scene has a `cues` function in
place of `run`; it gets the driver's `ctx` and returns the list:

```js
const { START, END } = require('./cues.cjs');

const session = {
	id: '03-session',
	cues: (ctx) => [
		[START, () => ctx.zoom({ region: 'editor' }, 0)],
		['Set the launch quantization', async (cue) => {
			await ctx.hover({ css: '.song-quantize select' });
			cue.seen();
		}, { lead: 1 }],
		['launch one', () => ctx.click(drop)],
	],
};
```

A scene with a `run` of its own can call `await cues(ctx, [...])` instead.

| Part | What |
|---|---|
| The text | Words of the scene's `voice`, in the order of the voice. Case and punctuation do not count. `START` is the start of the scene, before the voice; `END` is after its last word |
| `lead` | How many seconds before its words the gesture starts, 0.8 if not given. A press needs about 1.2 (the hand's way and its rest), code brought to the camera 1.9, the Code button and then the code 3.2 |
| `cue.seen()` | Call it when what the words speak of is on screen; `cue.seen(await ctx.click(...))` takes the time of the press. Without it the first press, key or wheel of the gesture counts, else its first rest of the pointer, else its first camera move |
| `cue.until(text, lead)` | Waits, inside a gesture, for later words |
| `wait: false` | The voice does not wait for this one |

When a gesture shows more than 0.35 s after its words, the voice waits: the composition cuts it at the last comma or
full stop before those words and plays the rest later, so the words fall on the gesture and an overrun never moves to the
next one. `captures/manifest.json` has the stretches of each scene's voice (`speech`: from, to, at) and the cues as they
happened (`cues`). A scene lasts until its voice and its gestures are done, so it needs no `extra`.

The word times are in `tmp/<recording>/voice/<voice>/words.json`, which `make_voice_elevenlabs.mjs` writes with
ElevenLabs' forced alignment: per scene its sentences and words as the script writes them, with start and end in the
scene's wav, pauses included, and the quiet moment before each word where the voice can be cut. The times that the speech
request itself can answer (`convertWithTimestamps`) are not used: with `eleven_v4` they were up to 0.6 s late on a word
before a comma or a full stop, against the alignment (measured on four scenes, 2026-12-26).

| Command (from `video/`) | What |
|---|---|
| `pnpm cues <recording>` | The cues of every scene with the second of their words; fails on one that is not in the voice. Before a take |
| `python -I scripts/check_sync.py <recording>` | After a take: how far each cue was from its words, how long the voice waited |
| `python -I scripts/check_silence.py <recording>` | After a take: each stretch of its sound that is silent for more than 1.5 s, with the words there. An example that plays nothing looks right in a picture |
| `python -I scripts/check_sync.py <recording> <video.mp4>` | Also contact sheets in `tmp/<recording>/out/check/`: a frame 0.5 s after the words of each cue, and one at the start of each sentence |

`driver.log` has the same per cue, and a WARNING for words that are not in the voice and for a wait over 2.5 s: that
gesture wants a longer lead or fewer steps.

### A new recording

1. A script in `video/` with a `recording` name of its own, `song` and `scenes` (`scripts/recordings.mjs` finds it).
   `subtitle` and `endSeconds` are for the title and the end card.
2. `node scripts/make_voice_elevenlabs.mjs <recording>`.
3. The scenes in `video/scripts/scenes-<recording>.cjs`, then `pnpm cues <recording>`.
4. `node scripts/capture.mjs <recording>`, or with a list of scene ids after it to tune some of them. A take replaces the
   one before it, a partial one too: copy `captures/` and `audio/` first if it should be kept.
5. `pnpm exec remotion render src/index.ts OneTake ../tmp/<recording>/out/<name>.mp4 --public-dir=../tmp/<recording>`,
   with `--scale=0.5` for a draft. `OneTake` reads the script that the capture left in the folder.

`CAP_EXTENSION=<folder>` makes the capture load the extension from a copy (package.json, dist, media, syntaxes and
language-configuration.json) and not from the repository, whose `dist/` a build empties.

## Recipe

In this order. Each step fixes the input of the next.

1. **Write the script.** One scene per feature: the voice line (under 20 words, 140 to 150 words a minute), what
   the screen shows, what the camera zooms on. Write the line as someone talking, see "Narration".
2. **Generate the voice.** One file per scene. Listen, rewrite what sounds awkward, regenerate only that.
3. **Measure the audio.** The length of each voice file sets the length of its scene, plus about 0.7 s.
4. **Capture.** One capture per scene, sized to the measured length.
5. **Compose.** Captures on the timeline, zoom keyframes, captions, transitions; mix voice and song.
6. **Review a draft** at half size. Fix timing and wording before the final.
7. **Render the final.** Horizontal master first; a vertical cut from the same composition later.

## Capture

The capture differs from MuseColor's: the subject is a VS Code window, not a web page in Chrome. What we already
have in `scripts/test-vscode.mjs` covers most of it:

- A throwaway VS Code with its own profile, the extension from `dist/`, the workspace of the scene (`strdltn-template/`, or a
  copy set up for the video). Settings for a clean window: no welcome tab, no chat, a fixed zoom level, one theme.
- The window size set through DevTools (`Browser.setWindowBounds`). Capture at 1920x1080 or larger, so a zoom up
  to about 1.5x stays sharp.
- Real input through DevTools (`Input.dispatchMouseEvent`, `Input.dispatchKeyEvent`): clicks, typing in the Strudel
  editor, a fader dragged. The test already types into the editor this way.
- The audio overlay clicked with `Runtime.evaluate` and `userGesture: true`, as the test does.
- Record frames, not a video file. `video/scripts/capture.mjs` listens to Chrome's screencast events
  (`Page.startScreencast`) on the VS Code window's target, saves every repaint as a JPEG with its time, and lays
  them on a 30 fps grid, as MuseColor does. Measured: it works, webviews included, about 60 repaints a second while a
  song plays.
- The scenes are set up by `video/scripts/driver.cjs`, which runs inside the capture's VS Code
  (`extensionTestsPath`) and talks to the runner through files. It reverts and closes every song it opened, so the
  template is not written.
- The window asks for 1920x1080, but the screen limits it: on the maintainer's PC the frames were 1440x900 (16:10) in
  the first capture. `Browser.setWindowBounds` does nothing in VS Code's Electron, which is why. The integration test now sets its window
  to 1920x1200 with Windows' `SetWindowPos` (measured: the pictures are 1904x1192 inside the frame) and grows the bottom panel
  until the Faders view needs no scrolling (see "Screenshots" in `doc/ARCHITECTURE.md`); a new capture should do both.
  The composition scales them to cover 16:9 and crops a little top and bottom; zooms stay under 2.1x.
- No mouse pointer shows in a capture: the screencast has none. The first cut needed none (every action went
  through the extension's API). Draft 3 and later show clicks and drags, so the composition draws a cursor along
  the path the driver moved: see "Cursor".
- Wait for the samples and the firmware to load before the first frame. A scene that opens on a loading state is
  unusable.

## Sound

The music is our own: `demo.strudel`, recorded from the engine. The engine's test hook has `record`
(`src/webview/main.ts`): a `ScriptProcessorNode` on superdough's `destinationGain`, the node in front of the
speakers, collects the whole mix, firmwares included, and nothing else of the machine. The window is muted
(`--mute-audio`); the graph still runs. The capture records the whole song (`songSeconds`) once, with nothing else
going on, and pulls the WAV through DevTools in 1 MB base64 chunks. The composition starts it at `songStart`
(90.2 s, the DROP).

Measured on 2026-11-21: the demo's mix peaks at 2.59 times full scale (+8.3 dB). The speakers clip that; the
recorder scales the take so its peak sits at 0.95 before it writes 16 bits, and says the peak it found. The song's
levels came down on 2026-11-21: `.duck("2,3,4,5")` played the kick four times (now `"2:3:4:5"`, see "Faders" in
`doc/ARCHITECTURE.md`), and every fader went to 0.62 of its value. Two takes then peaked at 0.78 and 0.81.

Under the voice the song steps down, as MuseColor's music does: its volume is a function of time, 0.8 in the open
and 0.22 under the voice, with 0.25 s ramps. That is the sidechain, done without audio analysis.

Status (2026-11-29): both scripts rewritten for what the extension does now (draft 3), text only: the promo
`video/script.json` (9 scenes, about 50 s) and the walkthrough `video/walkthrough.json` (10 scenes, about 9
minutes; it was `video/walkthrough.md` until the maintainer asked for it in the promo's format, to automate it the
same way). Draft 6 of the walkthrough, the same day, after the maintainer's notes: plain narration (what each feature is
and does, no jokes or explanations), no Strudel lesson and no song written from scratch; everything is shown on
`demo.strudel`, and the Faders view, the synths and the Browser come first and in detail. New since draft 2: the Welcome screen, drag and drop from the Browser, the Filter popup, track colors, the
strdltn::Visuals tab, FM-1 Synths with Installed and Available, the Devices knob grid, effects on firmware lines,
the Reference with the user manual. Gone: the blue fold buttons and the dashed orange cables of the Faders view, the stage
under the code. The capture driver has no steps for the new scenes yet; the integration test's window (1920x1200,
Browser open in the side bar) is the setup to copy.

## ElevenLabs voice

`video/scripts/make_voice_elevenlabs.mjs` writes what Piper wrote (one WAV per scene and `durations.json` under
`tmp/<recording>/voice/<voice>/`), so the composition did not change. The voice, model, stability, similarity and
the length of a `(pause)` are `elevenlabs` in `video/video.config.json`; `voice` there (`elevenlabs`) names the folder
the composition reads. Each stretch of speech between `(pause)` marks is one request, with the stretches before and
after it as `previousText` and `nextText` (ElevenLabs' request stitching: the scenes sound like one read); a pause is
silence. The audio comes as 24 kHz 16-bit PCM, available on every plan, and the script adds the WAV header itself.
Requests are cached under `voice/<voice>/cache/` by their text, neighbours, voice, model and settings, so a changed
line costs only that line. The key is `ELEVENLABS_API_KEY`, in the git-ignored `.env` at the repository root that
`npx -y @elevenlabs/cli@latest onboard init` wrote on 2026-11-29; the script loads it and never prints it. About 700
characters for the promo and 3,300 for the walkthrough per full pass.

## Holes in a take

The voice of a take waits for what its words speak of (`cues.cjs`). On a busy computer each wait is seconds: the 0.8 video took
398 s for 200 s of voice with another program using a core. `python scripts/tighten.py <recording>` takes whole bars of the song
out where nobody speaks, picture and sound together, so the beat goes on over the cut; never inside a click or a drag. That
take came to 310 s with 17 cuts. It writes `manifest-tight.json` and a new sound beside the recorded ones, and
`node scripts/render_long.mjs daw OneTake <out.mp4> --tight` renders it.

`CAP_PICTURE=devtools` (`repaints.mjs`) only saves the window's pictures during the take, to `.strdltn/tmp/pictures`, and makes
the video after it. Encoding at the same time fell 75 s behind in a 3 minute take at 2560 pixels wide, and ended a long
take with `write UNKNOWN`.

## Slow motion

`CAP_SLOW=4` records with every clock four times slower: the window, its pages, the extension, the driver and the hand
(`scripts/slow.mjs`, `scripts/slow-page.js`). The song's time goes slower with them, so each picture has four times longer to be drawn
and saved, and nothing in the video looks slowed: every time in the manifest is a time of the slowed clock. Measured on the first
31 s of the showcase, with a render running beside it: 80 pictures for each second of video and 0.1 s the longest wait, against 8 and
3 s at the normal clock. A take lasts four times as long.

The sound comes from the same take, at its normal speed and in time with the picture. The page's AudioContext is replaced by an
offline one that is rendered 10.7 ms at a time, as far as the slowed clock is, so it makes every sample however busy the computer
is. Suspending and resuming a real AudioContext was tried first and is wrong: each suspend throws away what the output had
buffered, and the song came out at 134.6 BPM in place of 133 (measured on a whole take). The page has to be born with these clocks, so the
driver opens the song only when they are in place, and the take ends at once when no sound is slowed.

`SIZE=2560x1440` makes the real window as large as the page, on a screen that has the room. Without it the screen shows only a
corner; the recording is whole either way. The window takes no input from the real mouse.

The song's sound can be a second or two shorter than the clock of a long take. The video used to end with that sound, so the
functions video stopped inside its last sentence, under the end card. `length.mjs` now ends it after the last word and the end
card, the card waits for the last word, and the driver records on for it (`outro`).

## One scene again

A long take with one bad scene is not recorded again as a whole. Move its `captures` and `audio` aside, record the scene alone
(`node scripts/capture.mjs functions 09-samples`), move the result to a folder of its own, put the first two back, and run
`python scripts/patch_take.py functions 09-samples <folder>`. The manifest then names both videos (`take.keep`) and the sound is
joined. After that `level_parts.py`, the checks and `render_long.mjs` as always.

## Languages

Every video is made in English and in German, with the same voice id: the voice was cloned from English speech and the model
speaks other languages with it. If the accent is not good enough, the maintainer records German speech for a voice of its own.
`node scripts/voice_sample.mjs de <text file> <out.wav>` makes a short read to judge.

A German version is a recording of its own, `<recording>-de`, because the gestures wait for spoken words. It has the same
song, scenes and gestures (`scripts/scenes.cjs`), and other words:

| What | Where |
|---|---|
| The functions video | `video/functions/de.mjs`: titles, voice, the words of each gesture, how a function's name is said. `functions-build.mjs` writes `strudel-functions-de.json` from it and stops when a part or a word is missing |
| The 0.8 video | `video/strdltn-v0.8.0-de.json`: `gestures` names the recording whose scenes it plays, `cues` gives the German words for each English cue |

`language` of the script goes to ElevenLabs as the language code and picks the words of the end card. The steps are those of the
English video with the other name: `make_voice_elevenlabs.mjs`, `cues.cjs`, `capture.mjs`, the render with the composition
`OneTake`. VS Code and the extension stay in English in the picture. The German functions script is 22261 characters, 13%
longer than the English one.

## Narration

The maintainer found draft 1 robotic: every line was a feature list squeezed into one sentence ("Faders and
sidechain cables write themselves back as code"). Rules for the lines, the promo's and the walkthrough's:

- Spoken, plain English: "you", contractions, one idea per sentence.
- Name the feature and say what it does. Nothing more: no jokes, no opinions, no explaining why a musician wants
  it, no lesson on Strudel (the maintainer, 2026-11-29: drafts 3 to 5 sounded pretentious and over-explained).
- No word that only the docs use: "chain" is "part", "orbit" is left out, "evaluate" is "play".
- Read it aloud before generating the voice. If it trips you, rewrite it.

## Showcase of 0.8

`video/showcase-0.8.0.json` and `scripts/scenes-showcase-080.cjs`: the demo from bar 0 to its end, no voice, a close-up per
section (the TR-909, the step sequencer, the bass and acid racks, the Arrangement, the Faders, the chord keys, the Session,
OBERVAVE). Its scenes start on bars of the song. It is in English only, since nobody speaks in it. The take ends in the
silence after the last bar, before the song starts again:

    CAP_SLOW=4 node scripts/capture.mjs showcase-080
    node scripts/render_long.mjs showcase-080 OneTake ../tmp/showcase-080/out/showcase.mp4

## Showcase

A third video, made on 2026-11-22: `strdltn-template/sea_of_souls.strudel` (the demo without its comments; removed since, the showcase now plays `demo.strudel`) played from start to end in one take, picture and
sound together, no voice. The opening clicks the [str]dltn icon, Songs, the song and Play; then the editor glides to
the parts of each section, the Faders view unfolds, a knob is mapped to the bass's squelch and turned, a DJ filter is typed
in and swept with a knob before the BREAKDOWN, and OBERVAVE plays in the FINAL DROP. Knobs come through loopMIDI.

`pnpm showcase` at the repository root records the take and renders it, in one go (needs loopMIDI with the port
`loopMIDI Port`, and plays the song aloud). `video/scripts/showcase.mjs` (the runner, outside VS Code) and `video/scripts/showcase-driver.cjs` (inside it) make
the take into `tmp/showcase/`; `video/src/Showcase.tsx` puts it together (`pnpm render:showcase`). Published on
2026-11-28: a 1280x720 copy for the web (21 MB, from the 137 MB render, with Remotion's bundled `ffmpeg.exe`:
`-vf scale=1280:-2 -c:v libx264 -preset slow -crf 25 -c:a aac -b:a 160k -movflags +faststart`) is the asset
`strdltn-showcase.mp4` of the release v0.5.0, and `doc/ABOUT.md` plays it in a `<video>` tag with the poster
`doc/screenshot-showcase.png`. GitHub serves release assets as `application/octet-stream` with `attachment`, but
answers range requests, and Chrome plays the address inline (checked on 2026-11-28). A new take replaces the asset
and the poster. Retaken on 2026-11-29 with 0.6.0 (`pnpm showcase`, one runner): 206.8 s at 1920x1200, the song peaked at
0.748 (-2.5 dB); the master is 111 MB, the 1280x800 web copy 18 MB, now the asset `strdltn-showcase.mp4` of the
release v0.6.0, and the poster a 1280x800 frame at 2:30. The full method,
every problem met and its fix are in `tmp/RECORDING.md` (kept out of git, as the maintainer asked). What matters most:
one take, because the knobs change the sound; the page laid out at 1920x1200 and the real window set to that size with `SetWindowPos` (before 2026-11-29 the page was laid out at 1920x1080 in a smaller window, and the Faders view was cut); the Browser back on Controls and the Library once the song plays, not on the search results; Hydra only in the first 4 bars of the DROP (`HYDRA_DARK` in `strdltn-template/sea_of_souls.strudel`, a file removed since); a screenshot when
the screencast sends nothing for 0.2 s; Hydra only in the drops and at half resolution, or the busy parts stutter
(measured: 5 to 13 pictures a second in the BUILD before, 24 to 30 after).

### How the voice says a word

The voice is a clone of the maintainer's own and has a Spanish accent, so some English words come out Spanish. A script can say
how a word is read, with its captions as written:

| In the script | What it does |
|---|---|
| `say` | A word and how it is said: `Lpenv` as "LP env", `LFO` as "Ellefoe". It may be more than one word |
| `alone` | A sentence that is asked for with no text around it, and how it is said if that differs |

Measured on test reads (2026-12-27, `eleven_v4`):

- Hyphens between letters make an acronym slow and the P Spanish: "L-P-env" was "el pay env". "LP env" is not. "LFO"
  took 0.7 s, "Ellefoe" takes 0.47 s.
- "Vibrato" and "Lpenv" were wrong with the text before them as context and right alone. A language code of `en` changed nothing.
- "Strudel" was said with a German "sh" in some sentences. In an English script the voice maker writes "Stroodle".

We found these with a phoneme recognizer (`onnx-community/wav2vec2-lv-60-espeak-cv-ft-ONNX`, with `onnxruntime`), which writes down
the sounds of a sentence. It is right about most vowels and is not proof: listen too.

### The showcase capture since 2026-11-29

The take is the screen itself: ffmpeg's `gdigrab` (Remotion's own `ffmpeg.exe`) records the window's client area,
1920x1200, at a steady 30 fps with x264 `ultrafast` at CRF 16, and the composition plays that file (`take.mp4`)
under its zooms and cursor; the song is still recorded from the engine. The screencast of DevTools before it sent a
picture only when the page repainted: a take had 58 freezes of 133 ms or more (the longest 400 ms) and JPEGs at
quality 70; the screen grab had 4 still stretches of 133 ms or more, at quiet moments of the song. Measured on
2026-11-29. Its condition: the screen unlocked and the take window visible. The runner puts the window on top,
refuses to start on a locked screen (a take recorded black while the session was locked) and warns if it locks
during the take. NVENC fails to open on this machine (`Could not open encoder`); x264 keeps 30 fps. The take opens
on the song with the Library on screen (the driver opens it and folds Contents once the Browser page exists), a
click in the code and Play. The title bar loses its "[Extension Development Host]" text from the first frame
(`UNTITLE`). The v0.6.0 asset `strdltn-showcase.mp4`: 3 min 15 s, 1280x800, 17 MB, from a 98 MB 1920x1200 render.

### The three videos of v0.6.0 (2026-11-29)

All three are assets of the release v0.6.0, captured with the screen grab (`gdigrab`, 30 fps, x264) with the screen
unlocked: `strdltn-showcase.mp4` (3 min 15 s, 1280x800, 17 MB), `strdltn-promo.mp4` (1 min 5 s, 1280x720, 9 MB) and
`strdltn-walkthrough.mp4` (4 min 41 s, 1280x720, 32 MB). Voices from ElevenLabs, kept in `tmp/<recording>/voice/`
with their per-line cache, so a retake of the picture spends no credits. The capture plays a copy of `strdltn-template/` with the
demo's Hydra block commented out (it hid the code); the Visuals scenes start the native editor's stage before they
record, because the stage brings the Faders view forward a few seconds after Play. Known flaws: the per-line scopes in
the editor are flat, because the song's last line `all(x=>x.fft(4).scope(...))` sends every note to analyser 1 (see
the drawer, "Per-chain scopes from the analysers"); in the walkthrough's synths scene the effect typed on the `$fm:`
line was not confirmed (`03 fm line: false` in the driver log). Before the screen grab, the driver had a line break
inside a string (`split('
')`), which crashed it on load and closed VS Code at once: the "VS Code never opened" of
the first attempts.

## Walkthrough

A second video, about 6 minutes: a short intro, then the Faders view, the synths and the Browser in detail, then the
editor, MIDI, the native editor and its visuals, recording, help, and files. Its song is
`strdltn-template/examples/12-video.strudel`, made for it: Sea of Souls (the demo) with the acid techno and the melodic techno
examples as two more sections of one arrangement, so the long video does not sit on one sound. Everything is in F
phrygian at 133 BPM: the acid techno's bass moves from C to F, and the melodic techno's `Dm7 Bbmaj7 F C` becomes
`Fm7 Dbmaj7 Ab Ebm`, the same i VI III VII. The DJ filter (`djf`) sweeps each hand-off over 4 bars. The take plays it
from bar 0 to its last section, the singer's "silence" alone and its echo, and ends there. We tried two songs that
took turns first, crossfading on each switch; they never matched in tempo and the maintainer turned it down
(2026-11-29). The script is
`video/walkthrough.json`, in the promo's format plus a `title` per scene and `notes` for the whole take. It is made
the same way as the promo (one voice file per scene, the capture sized to it); the maintainer may record the voice
himself. Voice notes: read each line twice before recording, change any sentence that trips you, leave a second of
silence at both ends of each file, and say the name however you say it, or not at all (the title and the end card
show it).

### Workspace of a take

Every recording (promo, walkthrough, FM-1, showcase) plays a fresh copy of `strdltn-template/` in `tmp/video-ws/<name>`
(`video/scripts/workspace.mjs`), never `strdltn-template/` itself. In the copy, every file git has is put back as committed:
the maintainer's edits in `strdltn-template/` are performances and work in progress, and they stay there, out of every take. A
file git does not have yet is copied as it is. We added this after the FM-1 take of 2026-11-29 came out silent: an
uncommitted solo and a fader at 0 in example 11 had gone into it. The showcase used to open `strdltn-template/` directly.

### One take

The walkthrough and the FM-1 video are one take (`ONE_TAKE` in `video/scripts/capture.mjs`): one screen grab and one
recording of the engine's sound from the first scene's start to the last one's end, written as
`captures/take/take.mp4` and `audio/take-<n>.wav`, with each scene's start and end in seconds in
`captures/manifest.json`. The composition plays the take whole and lays each voice at its scene's mark; the sound ducks
under every voice. The setup between two scenes is on camera and kept short. The song is never sought between
scenes: the setup starts it at bar 0 and keeps a clock (`songStart`, `songBar()` in `driver.cjs`); the native editor
scene, whose engines start again from bar 0, seeks back to the clock; the last scene waits for the song's last bar.
Where the engine changes (Ctrl+Alt+M), the sound has a gap; the composition fades out and in around it. A scene can
still bring another song to the front (`song` on a scene, `switchSong` in `driver.cjs`): the switch crossfades over
four bars (`CROSSFADE`), the composition fading one into the other, and then the runner stops the old song inside its
own page (`audioCut` with `stopSong`). No recording uses it now.

We changed to this after the walkthrough of v0.6.0 (2026-11-29). Each scene had its own take and its own sound, and
the setups sought the song back to the DROP, so the music reset at every cut. Worse, after the native editor scene
(07) the Strudel editor played the demo again from bar 0. That is its COUNTDOWN: sparse, a riser, no full beat. From
scene 08 on, the beat measured 0.90 s instead of 0.45 s and the level 6 dB lower, which the maintainer heard as the
sound slowing down. Scene 07 now seeks back to the DROP right after the new start.

The take window goes on the second monitor when there is one (`MONITOR` in `capture.mjs`; `MONITOR=1` keeps it on the
main one). The runner's input goes through DevTools, not the real mouse, so the maintainer can work on the main monitor
during a take, as long as nothing covers the take window and the screen stays unlocked.

## Script format

Both scripts (`video/script.json`, `video/walkthrough.json`) are one object: `title`, `language`, `recording`
(`promo` or `walkthrough`), `song`, and `scenes`. A scene has:

| Field | What |
|---|---|
| `id` | Also the name of its voice file and its capture folder |
| `voice` | The narration. `(pause)` marks a beat of music with no voice |
| `screen` | One sentence: what the picture shows |
| `steps` | The actions, in order, as the driver performs them: what is clicked, dragged, typed or hovered, and what should happen |
| `zoom` | Where the camera goes |

The steps are written for a person to read and a driver to follow; the driver turns each into the extension's API
(`browserShow`, `mixerShow`, `mixerSlider`, `api.midiSend`...) or into real input, with the cursor below. Every
scene ends with the song as it began: the steps undo their edits.

## Cursor

Clicks and drags show, so a cursor is drawn, and it must move like a hand, not a robot. The driver moves the real
pointer (`Input.dispatchMouseEvent` `mouseMoved` at about 60 events a second, so hovers and tooltips react) and logs
every point with its time; the composition draws the cursor from that log over the frames. One path generator
serves both, with a seed per scene, so a retake moves the same way.

| Part | Rule |
|---|---|
| Aim | Not the centre of the target: a random point in the middle 40% of its box |
| Duration | Fitts' law: `0.15 s + 0.12 s * log2(1 + distance / target width)`, kept between 0.25 and 1.2 s |
| Path | A cubic curve, its control points pushed sideways by 5 to 15% of the distance, the side chosen at random; never a straight line |
| Speed | Slow start and slow end (minimum jerk: `10t^3 - 15t^4 + 6t^5`), not constant |
| Overshoot | On moves over 300 px: end 4 to 10 px past the aim, then come back in about 120 ms |
| Wobble | Low, slow noise of 1 to 2 px along the path; no fast shaking |
| Click | Rest 120 to 250 ms on the aim, press, hold 60 to 110 ms, release |
| Drag | Press, wait 150 ms, move 1.4 times slower than a plain move, settle 100 ms, release |
| Typing | 70 to 160 ms a key, now and then a pause of about 300 ms; no typos |
| Rest | Between steps the cursor stays, drifting 1 to 3 px over a few seconds; it is parked away from what the camera zooms on |

Drawn: the system arrow at about 24 px for 1080p, a soft shadow, a ring of about 250 ms on each click, the I-beam over
editor text. The camera may follow the cursor a little when it zooms; it never jumps with it.

## FM-1 video

A third short video, about 2 min 10 s (115 s of voice), for FM-1 owners, to post on Reddit. Title "[str]dltn - FM-1 features". Made like the
walkthrough: one take (see "One take"), the ElevenLabs voice, captions, and the promo's end card pointing at
`www.strdltn.com`. The script is `video/fm1.json`, the steps `video/scripts/scenes-fm1.cjs`, the composition
`Fm1` (`video/src/Walkthrough.tsx` without chapter titles). `pnpm fm1` records and renders it into `tmp/fm1/out/fm1.mp4`;
the voice first: `node video/scripts/make_voice_elevenlabs.mjs fm1`. Not recorded yet.

Two songs, both in `strdltn-template/examples/`:

| Song | What it shows |
|---|---|
| `11-fm1-synths.strudel` | Called `11-fm1-acid-techno` until 2026-11-29 (the video does not call it that). The acid techno example (02) with its sawtooth bassline, acid line and pad swapped for OBERVAVE programs (DEEP BASS 55, XMOD GROWL 30, DARK PAD 43), and S1VAVE from The Firmware Hub on a stab. Four parts on four orbits, so four firmware copies and four Devices panels. The drums sit low: at the levels of 02 they peaked at 0 dB and the master at +6.5 dB, and the kick's 80 % duck hid the bassline. Measured with the meters on 2026-11-29 after the change: bassline -7.4 dB, kick -6.9 dB, master -2.6 dB. The song of the whole take |
| `13-fm1-shrub-midi.strudel` | SHRUB on a real FM-1 over desktop MIDI: `midimaps({ 'shrub-midi': ... })`, `.cutoff()` as CC 74 through `.midimap('shrub-midi')`, the first macro as `ccn(16).ccv(...)`. Without an FM-1 only the drums play. Not in the video. The SHRUB midimap is expected to work, not tested on the device |

The scenes, in order: hook (what strdltn is, and that it plays FM-1 synths), the FM-1 Synths category of the Browser,
the Synths Gallery tab (a click on a card auditions it, Screen opens its live screen), the three engines (WASM in the
editor, FWSC as the real firmware emulated or run native, MIDI to the hardware), the bassline in the code (a program
change on camera), the firmware copies in strdltn::Devices, the same parts on strdltn::Faders with the DJ filter,
SHRUB, the experimental flash setting (ticked, its menu entry shown, never run, unticked after), the end card.

SHRUB is shown through its WASM build: the scene installs SHRUB (WASM) from the Browser (it downloads
`https://shrub.audio/sim/shrub_sim.wasm`, 751 KB; curl without a browser User-Agent gets no answer), adds a `$shrub:`
line on orbit 6, and its screen shows in its own Devices panel. Measured 2026-11-29 in a muted test window: it plays at
-4.3 dB at velocity .9, so the line plays at velocity .6 and gain .4. Then the SHRUB (FM-1 Hardware) row shows the CC
map for a real FM-1. No footage of the device is needed. Run Native is not shown: `fm1-live` opens a window outside VS
Code that the grab does not see.

## The functions video

Title: "Learn with [str]dltn Live[code]", subtitle: "A visual introduction to the Strudel language". A tutorial of every Strudel function that changes a sound or a pattern: 15 chapters, 94 parts, about 31 minutes. It
explains the language and the sound behind it, and is not a promo. Each part is one line of one song. The voice says what
its functions do and what each number means, the Rack shows them as devices, and the composition frames the line, enlarges
the devices live from the same picture and lists the names the part stands for.

A part can do something while the voice speaks, so a number is heard and seen as it is named:

| In `script.mjs` | What happens |
|---|---|
| `change: [['words', ['from', 'to']]]` | On those words, the text in the line is edited and the song plays it |
| `turn: ['lpf', 60, 'words']` | On those words, the hand drags that knob up by 60 pixels (down when negative) |
| `listen: 4` | Seconds of music alone after the part (2 when it does not say) |
| `(pause 2)` in the words | Seconds of music alone at that place; the music opens up there |
| `editor: ['words', 'words']` | On the first words the part's piano roll or step sequencer opens over the song, on the others (or at the end of the part) it closes. Its line of code is written large under it, as it changes |
| `with: 'pad'` | Other parts that play along. `BAND` does the same for many parts: the electric piano, the bass and the drums behind an example. A part that explains a sound stays alone where they would hide it |

| File | What |
|---|---|
| `video/functions/script.mjs` | The chapters: per part its code, the functions it stands for (`@Reverb` is all of that device), the cards to point at, the words |
| `video/scripts/functions-build.mjs` | Writes `video/songs/functions.strudel` and `video/strudel-functions.json`. Fails when a function of upstream's reference that the Rack shows is in no part, so a Strudel update cannot leave one out |
| `video/scripts/scenes-functions.cjs` | One take of the song: per part S on its line, its Rack, and a `mark` with the boxes of the line and the cards |
| `video/scripts/level_parts.py` | After the capture: brings every part to one loudness, as a hi-hat alone is 20 dB under a chord. Fails when a part has no sound, which is how a sound name of a pack that is not loaded shows |
| `video/src/Lesson.tsx` | Draws a `mark`: the frames, the large copy, the names |

From `video/`: `node scripts/functions-build.mjs`, `node scripts/make_voice_elevenlabs.mjs functions`,
`CAP_PICTURE=devtools node scripts/capture.mjs functions [scene,scene]`, `python scripts/level_parts.py functions`, then
`node scripts/render_long.mjs functions OneTake ../tmp/functions/out/functions.mp4`. That script renders in pieces of
200 s: Remotion draws about 3 frames a second when it takes them out of a 2560 by 1600 video, and 16 from picture files,
measured on 2026-12-26. A last argument starts again at that piece.

A script can ask for a window of its own with `layout` (`w`, `h`, `zoomLevel`): this one records 2560 by 1600 with VS Code
at zoom 3.47, so the enlarged devices stay sharp.

`CAP_PICTURE` picks where the picture comes from. `screen` grabs the window from the screen, which has to be unlocked with the
window in sight. `devtools` takes the window's own repaints (`video/scripts/repaints.mjs`), so it also works on a locked
screen; it is the default there.

## Recordings

Two takes, made the same way, one after the other.

| | Promo | Walkthrough |
|---|---|---|
| Script | `video/script.json` | `video/walkthrough.json` |
| Length | About 65 s, 9 scenes | About 5 min, 10 scenes, one take |
| Voice | Text to speech (draft) or the maintainer | The maintainer, or text to speech |
| Music | `demo.strudel` from its DROP as a bed, recorded once, ducked under the voice (see "Sound") | The songs' own sound, recorded with the picture in one take (see "One take"): the scenes change it (faders, mutes, effects) |
| Cursor | Yes | Yes |
| Output | 1920x1080 master; a 1280x720 copy for the web; a vertical cut later | 1920x1080 master; a 1280x720 copy for the web |

Setup, the same for both, before the first frame:

1. A copy of `strdltn-template/` as the workspace (the capture writes to songs; the template stays as it is).
2. Warm the caches in a first run: the sample packs, OBERVAVE installed, the hub's pictures loaded. A scene that
   opens on a loading state is unusable.
3. The window at 1920x1200 with `SetWindowPos` and the Browser open in the side bar, as the integration test does
   (`scripts/test-vscode.mjs`, `src/test/m0.ts`). The panel at its default height holds the whole Faders then.
4. A loopback MIDI port (loopMIDI) for the knob scenes, driven with `api.midiSend`.
5. No notifications on screen (`notifications.clearAll` before each scene), no Welcome tab, one theme, zoom level 0.

Order of work: the driver steps for each scene, the cursor generator, the voice, then capture and compose the promo,
then the walkthrough. Review a draft at half size before each final. Publish as for the showcase: the web copy as a
release asset, the poster beside `doc/ABOUT.md`.

## Scenes

The scenes of the promo are `video/script.json`: per scene the voice line, what the screen shows and where the
camera zooms. Every scene shows something that works today (checked against `doc/PENDING-TESTING.md` and the
integration test on 2026-11-29).

## Licences

- **Our song.** `strdltn-template/demo.strudel` is the maintainer's own song. Its samples come from packs with their own
  licences: check those the song uses before publishing.
- **Firmware.** OBERVAVE is GPL-3.0 (zvenson). Showing it running is fine; credit it in the description.
- **Voice.** Each text-to-speech voice has its own terms. Check the exact voice for commercial use.
- **Remotion.** Free for individuals and small teams. Companies above a size limit need a paid licence.
- **VS Code.** The window is VS Code's. Showing it in a video is common practice; we use no Microsoft logo of our own.

## Decisions for the first cut

| Topic | Decision | Why |
|---|---|---|
| Voice | Piper `en_US-ryan-high`, the model MuseColor downloaded (`voiceModels` in the config) | Free and offline. The final engine is the maintainer's choice |
| Name | Written "[str]dltn Live[code]" in captions and cards; spoken "Strudelton Livecode" | The voice script's `SAY` table (video/scripts/make_voice_elevenlabs.mjs) turns the written name into the spoken one |
| Song | `demo.strudel` from its DROP | The maintainer's own song, and the energy is there |
| Scenes | Hook, Browser, Faders, Devices (OBERVAVE from the VIBE FM SDK), files, end card | The features of the README, and the firmwares |
| End card | Logo, "A live coding DAW for Strudel, in VS Code", `github.com/alienmind/strdltn`, the not-official note and the credits | The URL last, as asked |
| Headless Chrome for Remotion | Copied from MuseColor's `node_modules/.remotion` | Its download host did not answer on 2026-11-21 |

## Open points

- Watch the cut and fix timing, camera moves and wording.
- Record the voice of draft 2 and capture `03b-knobs`.
- The walkthrough: voice, capture steps per chapter, composition.
- The demo's levels (it clips by 8.3 dB), then record the song again.
- Final voice engine, and its terms for commercial use.
- A vertical cut.
