# Pending manual testing

The checks only a person can do: sound by ear, real MIDI and FM-1 hardware, looks, a restart, an install. Everything
else is asserted by the integration test (`pnpm test:vscode`, the modules in `src/test/m0/`) or by a unit test; the list
of those is at the end.

This file is live and branch-agnostic: a feature change adds, edits or removes its checks here, and a check the
maintainer reports as passed is deleted. Report results by id, with the Output > strdltn lines when something fails.

The checks are grouped in sessions, so one setup covers many features. **Sessions 1 to 4 are for 0.8.0, in this order.**
Session 5 needs other computers and session 6 is for experiments that are off by default: neither holds the release.

Target of sessions 1 to 4: **desktop VS Code on Windows**, F5 in this repo (`git submodule update --init` once after
pulling), or the `.vsix` of the pull request (its CI run > Artifacts > `strdltn-vsix`) installed in a VS Code of its own.
Workspace: a copy of `strdltn-template`.

## Session 1: listen

Speakers on, no MIDI, no typing except where said. The Faders and the Browser shown.

| # | Do this | Should happen |
|---|---------|---------------|
| 1.1 | Play `examples/12-video.strudel` from the start to the end (about 6 min) and look at the pictures in the code and the Faders meanwhile | No gap, crackle or doubled note; sections follow each other as before, the bass, acid, squelch, pad and OBERVAVE sound right; the meters, scopes, piano rolls and the highlight move with the sound |
| 1.2 | In MELODIC: turn the macro BUILDUP up and back to 0; click LIM on the Master twice | The pad and the rolling hats open together and come back; the limiter is heard on and off |
| 1.3 | QUANT at 4 Bars, Session: click the scene DROP, then a cell of another part; QUANT at 1 Bar, change a hat pattern and press Ctrl+Enter mid-bar; QUANT at None, again | Each waits for its line with a countdown and lands with no beat lost or doubled; with None it is heard at once |
| 1.4 | Stop, wait 10 s, turn a knob of an OBERVAVE Rack, preview a sample, a wavetable and an FM-1 firmware in the Browser, then Play | Each sounds at once without a click, a new preview cuts the last; Play starts at once |
| 1.5 | Record automation (circle in Music Controls) while moving a gain fader for four bars; play that part again | The curve plays back smoothly and the moves land on their beats |
| 1.6 | Open the demo in VS Code's text editor, play it, close the bottom panel for 30 s, open it again | The music never stops or thins out; the stage draws again |
| 1.7 | Record 30 s of the demo (red circle), then Render audio of `examples/01-chords-and-bass.strudel`, and listen to both files | Both sound as heard, without a gap or a click; the render ends with its tail |

## Session 2: hands

A new song, playing, with this text (each part shows another group of Rack pictures):

```js
// @drums oh
setcpm(120/4)
const CUT = slider(800, 100, 4000)
$beat: s("bd*4, ~ sd ~ sd, hh*8").bank("RolandTR909").duck(2)
$bass: note("c2 eb2 g2 bb1").s("sawtooth").lpf(CUT).lpenv(4).lpdecay(.3).dist(3).distvol(.6)
$lead: note("[c3,e3,g3] [d3,f3,a3]").s("supersaw").arp("0 2 1 2").off(1/8, x => x.add(12)).unison(7).attack(.1).sustain(.5).delay(.5).delaytime(.125).room(.4).gain(.4)
$chords: chord("<Am7 Dm7 G7 C^7>").voicing().s("sine").fmi(3).fmh(2).penv(12).pdecay(.2).gain(.3)
$hats: s("hh*8").swingBy(1/3, 4).fast(2).degradeBy(.3).shape(.6).crush(4).gain(.3)
$vox: s("sos-vocals:1").begin(.1).end(.6).loop(1)
```

| # | Do this | Should happen |
|---|---------|---------------|
| 2.1 | Select every part and scroll through the Racks | Every card is readable, nothing is cut off, the pictures move with the sound. Say which look wrong or too small |
| 2.1b | Add `$new: n("0 2 4 7").scale("C:minor").s("wt_digital").wt(.3).warp(.4).rev().echo(3, 1/8, .5).lfo({ c: "lpf", rate: 2 }).lpf(800)`; turn the knobs of `echo`, pick another warp mode and LFO shape, add `euclid` and `degrade` from `+ Add effect` | Each card draws what its call does to the notes and follows the code; each change is heard; nothing stutters while the pictures update. The devices look finished: piano keys wide enough to read, no text cut or on top of other text, in a low panel and in a tall one |
| 2.1e | In the Rack of `$new` press Map on the LFO, click the Q knob of the Filter; press Map again and click the title of another device; press Map and then Escape | What can be moved lights up and the rest steps back; the code gets `c: "lpq"`, then the first knob of the device; Escape changes nothing. You hear the LFO move to the new knob |
| 2.1g | Play, then press the pause button in the title bar of `strdltn::Devices`, and again | Everything inside the devices stands still and the song plays on; the second press brings it back |
| 2.1f | Add `.pan(sine.slow(2))` to `$new` | The dot in the circle of `pan` goes left and right with the dot of its knob |
| 2.1c | Add `$osc: note("c2 g2").s("sawtooth")`, click the wave buttons of its Oscillator; add `$kit: s("bd*4, hh*8").bank("RolandTR909")` and pick other machines from the Drum Rack's button | Each wave is heard and written in the code, with its harmonics under it; the Drum Rack shows the machine (a photo, or a drawing where no free photo exists) with its maker and name |
| 2.1d | Expand on the Sequence card of `$kit`; make the window lower and higher; press 32 steps | The step grid is as high as the panel with the Euclid ring beside it, with dim empty lanes under the last sound, on the same columns |
| 2.2 | Rack of `$bass`: turn Drive, pick Diode, Fold and Chebyshev from the type button of Distort; drag the filter's node; drag the corners of its envelope picture | Each is heard and the curve follows the hand |
| 2.3 | Rack of `$beat`: click cells of the Sequence, drag from bd's first cell to its fifth, right-click hh > Ping-pong, press Expand, set sd to %8 and bd's swing to 20% | You hear bd loop 5 steps against the bar, the hats turn around, the swing; the row tools are easy to reach |
| 2.4 | Piano roll of `$lead` or `$bass` (the notes button in the margin): draw a note, move it, make it longer, delete it, drag a velocity stem, right-click a note three times | Each is heard without a stop and is one Ctrl+Z; the right clicks write `?0.25`, `?`, `?0.75` |
| 2.4b | Visuals in editor on, 12-video playing: scroll the code to `$vocals:`, go to the Arrangement, double click a vocals clip, click in the popup | The popup shows the code without scopes; the song plays on and the page answers (it froze before) |
| 2.5 | Arrangement: double click empty space, drag the clip and its edge, copy it; draw, bend (Shift) and switch off an automation lane | It feels like Live; the code follows each move |
| 2.6 | The title bar's Sections button in `demo.strudel`: pick DROP, from the Strudel editor and from the text editor | The Arrangement shows with DROP's first bar at the left; the music does not jump |
| 2.7 | `s("bd")` with the cursor on `bd`: Ctrl+Alt+H, Down twice, Escape; again, Down, Enter | The sound changes on the next beat; Escape puts it back, Enter keeps it |
| 2.8 | Switch to a light theme with the song playing, then back; drag the panel smaller; drag a cable off the kick's jack and back | Text on track colors stays readable, the meters and scopes follow the theme, the cable ends stay on their jacks |
| 2.9 | Take the guided tour, using Skip and Back once; then stage 1.1 of the tutorial game, once wrong and once right | Each bubble sits next to its target and covers no code; a low buzz on the failure, a fanfare on the pass |

## Session 3: MIDI

A MIDI keyboard or controller plugged in; an FM-1 only for 3.5.

| # | Do this | Should happen |
|---|---------|---------------|
| 3.1 | Play `demo.strudel`, click L on the bass (Rack or Faders), play; click L again | Your playing replaces the bass line and the notes wait in a comment, then come back. Say how late it feels, and again with `strdltn.engine.latency` at `playback` |
| 3.2 | Click A on a drum part, play pads through the count-in and the bar; the same with Rec in a piano roll, and Escape in the middle of the second take | You hear what you play; the hits and notes land where you played them; Escape keeps the notes so far |
| 3.3 | MIDI MAP: map a fader, a Rack knob and two Drum Rack pads; put the cursor on a comment line | Purple CC badges; the knob moves its fader and its strip stays shown; the pads play their sounds with L on |
| 3.4 | In a Rack's MIDI menu pick an output and a channel; render the song as `.mid` and open it in Live | The synth plays the part in time; a track per part at the song's tempo |
| 3.5 | `examples/13-fm1-shrub-midi.strudel` with SHRUB on the FM-1; then Run Native on SHRUB.fwsc in FM-1 Synths | SHRUB plays the bass and its filter opens; the download of fm1-live asks first, passes its checksum and starts |
| 3.6 | Pick your keyboard in REC IN, close VS Code, unplug it, start again, plug it in | REC IN shows All MIDI inputs while unplugged and the port comes back |

## Session 4: restart and install

Do the left column in one go, then close VS Code once and check the right column.

| # | Do this | Should happen |
|---|---------|---------------|
| 4.1 | Fold two Racks and a clip lane, turn LIM on, drag the tutorial's HUD and fold it, save a pattern on OBERVAVE's screen (`examples/07-vibefm1-obervave.strudel`, F5); close VS Code, start it, press Ctrl+Enter in the song at once | All of it is as you left it; the song plays and "click here to enable sound" does not stay over it |
| 4.2 | Browser: right-click a new song > Reveal in File Explorer, Copy path, Delete...; "strdltn: Clear firmware cache" | Each does what it says, the file is in the Recycle Bin; the clear asks first and the firmwares are still listed |
| 4.3 | "strdltn: Clear sample pack cache", play `demo.strudel` to the vocals; play `examples/04-hydra-visuals.strudel` with "Visuals in editor" on | The vocals sound (the pack is fetched again); Hydra draws |
| 4.4 | A new VS Code profile: install the `.vsix`, Welcome tab > Import clean DAW Profile and follow it | The profile is named strdltn, its side bar is in front, the panel has Faders, Devices and Visuals first; "Visuals in editor" and "Code on stage" are off |
| 4.5 | In your own VS Code, over 0.6.1: install, open a song of yours made with 0.6.1, play it | It plays as before and nothing in its text changes until you edit it |

Expected still broken in sessions 1 to 4: the bugs listed under 0.8.1 in `doc/TODO.md`.

## Session 5: other computers

Not needed for 0.8.0.

### Slower Windows PC

`demo-vanilla.strudel`, the Faders shown.

| # | Do this | Should happen |
|---|---------|---------------|
| 5.1 | Play from the start, run "strdltn: Measure audio" with 64 bars and listen; then "strdltn: Performance check" | Two "audio thread:" lines in Output > strdltn; underruns near 0; the bars marked GLITCH are the ones you heard; the check's marks fit what you heard |

### Linux

Slower hardware with Code - OSS. Before LX6 and LX7 note `powerprofilesctl get` and `pw-metadata -n settings | grep force`.

| # | Do this | Should happen |
|---|---------|---------------|
| LX3 | First play in a new window, with the power profile power-saver | One notification: real-time is given, the sound breaks up more easily because the power profile is power-saver and PipeWire plays with a 512-frame buffer; Show details, Copy and Don't ask again. Copy puts the performance check on the clipboard. No second one in the same window |
| LX4 | Show details | The performance check (PC1's dialog) with `[wr] Power profile: power-saver` and `[wr] Sound server` (512 frames), each with its command and undo under it; buttons Copy, Power profile: performance, PipeWire buffer: 1024, strdltn latency: playback, and what each button does under the rows. No root commands (your account has real-time) |
| LX5 | Click Power profile: performance, then Undo in the message that follows | `powerprofilesctl get` says performance, then power-saver again; Output > strdltn has "linux: ran powerprofilesctl set performance" and the undo line |
| LX6 | Show details > PipeWire buffer: 1024; play; close the window without undoing; open it again | `pw-top` shows the graph at 1024; Diagnostics names "changed by strdltn on a click, not undone yet"; the new window asks once to Undo or Keep; Undo sets `clock.force-quantum` back to 0 |
| LX7 | Remove yourself from `realtime` and `audio` for a test user (or log in as another user without them), play, Show details, Copy commands, paste into a text file | `[ko] Audio thread` and `[ko] Main thread` with "Fix now" (`sudo chrt -r -p 8 <tid>`) and "Fix for good (Arch...)"; the text of Copy commands is sh: comment lines with what each does and its undo, then `sudo pacman -S --needed realtime-privileges`, `sudo gpasswd -a "$USER" realtime`, and rtkit's `sudo pacman -S --needed rtkit` |
| LX9 | `strdltn.engine.latency` at interactive, then playback; after each, close the song's tab, open it, play and listen to bars 33-51 | Say whether the stutter changes by ear. Measured on beta7: playback gives fewer glitch bars but more and longer underruns; Chromium's stream asks PipeWire for 512 frames with interactive and balanced, 1024 with playback, 2432 with 0.05 |

### macOS

strdltn does nothing for the audio priority on macOS yet: MAC1 to MAC9 are measurements for that (`scripts/macos-raise.sh`,
`doc/NEW_FEATURES.md` section 21), with VS Code from code.visualstudio.com and `demo-vanilla.strudel` from the start. The load is
one `yes > /dev/null &` per performance core, stopped with `killall yes`.

| # | Do this | Should happen |
|---|---------|---------------|
| IN5 | On a Mac (x64 or arm64) and on a Linux PC with a MIDI device, open `examples/09-midi-out.strudel`, play it, open a Rack's MIDI menu | The ports are listed and the notes go out. On macOS, if nothing is listed, paste the "[midi]" and "[native]" lines of Output > strdltn (the binary is not notarized) |
| MAC1 | With no song playing: `sh macos-raise.sh` | The machine, the VS Code app with "get-task-allow no", its renderers without "PLAYS"; "What --raise would do" says to play a song first |
| MAC2 | Play the song (webview, the default engine) and run `sh macos-raise.sh` again; then `sudo spindump <pid of the renderer that PLAYS> 1 -stdout > spindump.txt` | One renderer "PLAYS" with `Semi-Realtime AudioWorklet thread`, user-interactive (pri 46 or 47), cap 63, and `CrRendererMain`. Paste the output; attach spindump.txt (it has each thread's QoS and darwinbg) |
| MAC3 | While it plays, put another editor tab in front of the song's tab, run `sh macos-raise.sh` | Say whether the playing renderer's role changes from 1 to 4 and whether its cap drops to 28 or 4 (Chromium backgrounding a hidden renderer). Paste the output |
| MAC4 | Start the load, then "strdltn: Measure audio", 64 bars, and listen | Paste the summary line (underruns, dropped slots) and the bars you heard break up. If nothing breaks up, say so: then macOS may not need a helper |
| MAC5 | With the song playing: `sudo sh macos-raise.sh --raise` | Every command printed with its undo, no "Operation not permitted"; "Before" and "After" show the audio and main threads. Expected: their pri does not change (renice does not reach a QoS thread). Paste the output |
| MAC6 | With the load, repeat MAC4 | Paste the summary line and what you heard; compare with MAC4 |
| MAC7 | `sudo sh macos-raise.sh --undo`, then `sh macos-raise.sh` | The nice back to 0, App Nap and Low Power Mode as before MAC5; the state file is gone |
| MAC8 | Set `strdltn.experimental.engineHost` to `browser`, reload the window, play the song (it plays in the engine page); `sh macos-raise.sh`; then with the load, MAC4's measure | The renderer that PLAYS has `Realtime AudioWorklet thread` "real-time", pri 97 or more, marked "top-level page". Paste the output and the summary line; compare with MAC4 |
| MAC9 | On a laptop: unplug the power, turn Low Power Mode on (System Settings > Battery), repeat MAC4 without the load | Paste the summary line: whether Low Power Mode alone makes the song break up |

### Codespace

| # | Do this | Should happen |
|---|---------|---------------|
| IN4 | In a Codespace: open `examples/09-midi-out.strudel`, open a Rack's MIDI menu | No offer or dialog when the song opens; the menu says hardware MIDI needs desktop VS Code |

## Session 6: experiments

Off by default. Not needed for 0.8.0.

### Engine page

Desktop VS Code 1.149 or later, `strdltn.experimental.engineHost` set to `browser`. The integration step `enginePage` asserts
playing, Stop, a song switch, live edits, seek, launches, previews, meters, firmwares, Record and Render.

| # | Do this | Should happen |
|---|---------|---------------|
| 6.1 | Play `demo.strudel` to the FINAL DROP with the Faders and Devices shown; drag a fader, a Rack knob and a mapped MIDI knob; play a part from the keyboard | Sound within 2 s and no stutter; every hand is heard at once; the keys sound once; OBERVAVE plays and its screen moves |
| 6.2 | Move the `strdltn engine` tab to a second screen (Move into New Window), type in the song, play another song | The visuals and the code follow the song in front |
| 6.3 | Record 30 s, then Render, and listen to both files | They sound as heard, without a gap or a click, with the tail |
| 6.4 | Developer: Reload Window while it plays; Play | The music stops with the reload; Play plays in the same tab |

### Sample prefetch

`strdltn.experimental.samplePrefetch` on.

| # | Do this | Should happen |
|---|---------|---------------|
| 6.5 | Play a song in a fresh tab on the slow PC | The first hit of each new sound is there; Output > strdltn has fewer `took too long` lines, and on Stop `sample prefetch: N fetched, ...` |

### Standalone app

`strdltn-standalone-<platform>.zip` of a release, unzipped on a PC without the repo and with no `Documents/strdltn` folder.
How to open an unsigned app is in `README.md`. Linux and macOS have not been started yet.

| # | Do this | Should happen |
|---|---------|---------------|
| 6.6 | Start it, open `demo-vanilla.strudel`, Play; change the tempo with Ctrl+Enter; Stop; play another song | Two windows; sound at once from the stage window, the tempo changes without a gap, Stop is silent at once |
| 6.7 | Close the workbench window; start it again; start it with a folder as the argument | Both windows close and no process is left; the songs are as you left them; the other folder opens |

## Covered by tests

These ids of the earlier list are asserted by `pnpm test:vscode` or by unit tests. A FAIL in the integration test's table
names the id. The checks known to fail are in `scripts/known-failures.mjs`, with what is known about each in `doc/TODO.md`.

A1, A2, A4 to A7, A9 to A12, B1 to B4, B6, B7, B9 to B13, B15, B16, C1 to C6, C8 to C11, C13, C14, D1, F3, F5 to F7,
G6, M5-1, M5-8 to M5-12, N6, P1 to P3, P5 to P14, P20 to P22, Q1 to Q5, R1, R2, R4 to R10, S2, S4 to S8, T1 to T8, T11,
U1 to U3, U5, U7, U9, U10, W2, W4, W6, W9, W13, W16, W17, X1, X3 to X6, X8, X9, X12 to X14, X16 to X22, X24, X28,
X30, X32 to X35, X37 to X41, X43, X44.

Taken off the manual list for 0.8.0, with the check that asserts each: Faders follow the cursor (FADERS-SIGHT), LIM and Render
(F3), one engine per song (CE1), launch quantization (Q1 to Q5), visuals off and on (IS3, ENGINE, `viewDefaults.test.ts`),
Rack folding and expanding (X39, RACKX1), envelope and Sampler corners (RACKC1, RACKD1 to RACKD6), Drum Rack pads (X40, X41),
step rows (STEPS1 to STEPS7), arrange edits (C1, C3, C10), song scale (HC3, S7), faders dragged from 0 and the inline slider
(HC1, HC2), idle audio and the frame rate (PERF), the tour and the game (TOUR1 to TOUR10, T1 to T11), and the groups of the
settings page (`viewDefaults.test.ts`).
