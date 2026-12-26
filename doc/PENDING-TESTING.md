# Pending manual testing

The checks only a person can do: sound by ear, real MIDI and FM-1 hardware, look and feel, VS Code behaviour no test
can reach, a restart. Everything else is asserted by the integration test (`pnpm test:vscode`, the modules in
`src/test/m0/`, its pass and fail table at the end of the run) or by a unit test; the list of those is at the end.

This file is live and branch-agnostic: a feature change adds, edits or removes its checks here, and a check the
maintainer reports as passed is deleted. Report results by id, with the Output > strdltn lines when something fails.

Everything is merged into 0.7.0 and in the newest beta. The list has three parts, in the order to run them.

The automated round of v0.7.0-beta7 on Windows (2026-12-04, the installed vsix in a test VS Code 1.149) deleted the
checks it passed. A check still here either failed there (its bug is in `doc/TODO.md`, 0.7.0 item 2), needs ears,
hardware or a judgement of looks, or needs a real restart: the test window keeps its saved state in memory only, and
it refuses modal questions. The numbers are in `doc/PERFORMANCE.md` ("Beta7 on Windows").

- **Part 1, first:** the priority helper on slower hardware, the performance check, the Linux performance helper, the
  audio output buffer and the visuals that give way to the sound on slower hardware, the Faders cables switch, and
  how the extension edits and shows a song.
- **Part 2, next:** sound and timing by ear, MIDI hardware, the tutorial and the tour, the new Rack pictures, the code
  health split.
- **Part 3, experimental:** the engine page in the integrated browser (`strdltn.experimental.engineHost`) and the
  standalone app. Not needed for 0.7.0 to close.

Target: the beta `.vsix` installed in its own VS Code (`strdltn.vsix` of the newest `v0.7.0-beta*` release),
workspace a copy of the template (`strdltn-template`), unless a section names another. "A new song" means a new
`.strudel` file in that workspace, deleted after the check. The audio checks are for the slower test PCs. The same
checks run on desktop VS Code with F5 and the template submodule (`git submodule update --init` once after pulling).

## Part 1: first

### Priority helper on slower hardware

On the **slower test PC**, with the beta .vsix installed in its own VS Code (no repo needed). Song:
`demo-vanilla.strudel` (attached to the beta release), from the start: the stress loop does not reproduce the stutter.
Method and how to report the numbers: "Measuring what is heard" in `doc/PERFORMANCE.md`.

| # | Do this | Should happen |
|---|---------|---------------|
| AT3 | Play `demo-vanilla.strudel` with the Faders shown, run "strdltn: Measure audio", pick 64 bars | Output > strdltn has two "audio thread:" lines, about 1 s after Play: the audio thread now TimeCritical, the main thread now Highest. The table's underruns are near 0, and no stutter by ear at bars 47-51 |
| AT4 | Set `strdltn.engine.highPriority` off, reload the window, repeat AT3 | No "audio thread:" lines; the underruns come back (hundreds on that PC) |
| AT5 | Close VS Code, open it again, tick "Do not show me this again", close and open once more | The Welcome tab opens on the second start, not on the third |
| AM2 | Open the song, show the Faders, Play, run "strdltn: Measure audio" with 32 bars, and listen to it | The bars marked GLITCH are the bars where you heard a stutter (say which bars you heard and which the table marked) |

### Performance check

On **Windows**, the beta .vsix, song `demo-vanilla.strudel`. PC1 to PC3 passed on slower hardware on 2026-12-04 (build
`v0.7.0-beta6-14-g1ea0c6c`); the modal was hard to read there, which is a 0.7.5 item in `doc/TODO.md`.

| # | Do this | Should happen |
|---|---------|---------------|
| PC4 | Pick the Power saver plan (Control Panel > Power Options), run the check | `[wr] Power profile: Power saver (powercfg)` with `powercfg /setactive SCHEME_BALANCED   # undo: powercfg /setactive SCHEME_MAX` under it; run that line in a terminal, check again: `[ok]` |
| PC5 | Play for 2 minutes with the Faders and the stage open, run the check | The Underruns row: `[ok]` at 0, `[wr]` up to 2 a minute, `[ko]` above. Say whether the mark matches what you heard |

### Linux performance helper

On **slower hardware with Linux** (CachyOS, Code OSS), with the next beta's .vsix installed in Code OSS. Song:
`demo-vanilla.strudel`. On beta7 (2026-12-04) a Claude Code session ran LX1 and LX2 on this PC, with the .vsix in
a throwaway profile of Code - OSS 1.138 (Electron 42) and of VS Code 1.149, and LX8 in VS Code 1.149: all passed, and
LX10 is not needed. The
audio thread was SCHED_RR 8 and the main thread SCHED_RR 7 in every run, and `chrt -p` agreed. LX9's `pw-top` numbers
and the 64-bar measurements are in `doc/PERFORMANCE.md` ("Slower hardware, beta7"). Left for the maintainer: the checks
that need the power profile or PipeWire changed, a click in the modal, or another user (LX3-LX7), and LX9 by ear. On
that run the first play showed no notification, as it should with the power profile at performance and the buffer
forced to 1024. Before LX6 and LX7 note `powerprofilesctl get` and `pw-metadata -n settings | grep force`.

| # | Do this | Should happen |
|---|---------|---------------|
| LX3 | First play in a new window, with the power profile power-saver | One notification: real-time is given, the sound breaks up more easily because the power profile is power-saver and PipeWire plays with a 512-frame buffer; Show details, Copy and Don't ask again. Copy puts the performance check on the clipboard. No second one in the same window |
| LX4 | Show details | The performance check (PC1's dialog) with `[wr] Power profile: power-saver` and `[wr] Sound server` (512 frames), each with its command and undo under it; buttons Copy, Power profile: performance, PipeWire buffer: 1024, strdltn latency: playback, and what each button does under the rows. No root commands (your account has real-time) |
| LX5 | Click Power profile: performance, then Undo in the message that follows | `powerprofilesctl get` says performance, then power-saver again; Output > strdltn has "linux: ran powerprofilesctl set performance" and the undo line |
| LX6 | Show details > PipeWire buffer: 1024; play; close the window without undoing; open it again | `pw-top` shows the graph at 1024; Diagnostics names "changed by strdltn on a click, not undone yet"; the new window asks once to Undo or Keep; Undo sets `clock.force-quantum` back to 0 |
| LX7 | Remove yourself from `realtime` and `audio` for a test user (or log in as another user without them), play, Show details, Copy commands, paste into a text file | `[ko] Audio thread` and `[ko] Main thread` with "Fix now" (`sudo chrt -r -p 8 <tid>`) and "Fix for good (Arch...)"; the text of Copy commands is sh: comment lines with what each does and its undo, then `sudo pacman -S --needed realtime-privileges`, `sudo gpasswd -a "$USER" realtime`, and rtkit's `sudo pacman -S --needed rtkit` |
| LX9 | `strdltn.engine.latency` at interactive, then playback; after each, close the song's tab, open it, play and listen to bars 33-51 | Say whether the stutter changes by ear. Measured on beta7: playback gives fewer glitch bars but more and longer underruns; Chromium's stream asks PipeWire for 512 frames with interactive and balanced, 1024 with playback, 2432 with 0.05 |

### Priority helper on macOS

On **the Mac**, in VS Code from code.visualstudio.com with the newest beta's .vsix installed. Song:
`demo-vanilla.strudel` from the start, the Faders shown. The script is `scripts/macos-raise.sh` of this repo (copy it
to the Mac); it needs the Xcode Command Line Tools for thread names (`xcode-select --install`, once). The load in MAC4,
MAC6 and MAC8 is one `yes > /dev/null &` per performance core (the "Cores" line of MAC1), stopped with `killall yes`.
What the script does and why: `doc/NEW_FEATURES.md` section 21.

| # | Do this | Should happen |
|---|---------|---------------|
| MAC1 | With no song playing: `sh macos-raise.sh` | The machine, the VS Code app with "get-task-allow no", its renderers without "PLAYS"; "What --raise would do" says to play a song first |
| MAC2 | Play the song (webview, the default engine) and run `sh macos-raise.sh` again; then `sudo spindump <pid of the renderer that PLAYS> 1 -stdout > spindump.txt` | One renderer "PLAYS" with `Semi-Realtime AudioWorklet thread`, user-interactive (pri 46 or 47), cap 63, and `CrRendererMain`. Paste the output; attach spindump.txt (it has each thread's QoS and darwinbg) |
| MAC3 | While it plays, put another editor tab in front of the song's tab, run `sh macos-raise.sh` | Say whether the playing renderer's role changes from 1 to 4 and whether its cap drops to 28 or 4 (Chromium backgrounding a hidden renderer). Paste the output |
| MAC4 | Start the load, then "strdltn: Measure audio", 64 bars, and listen | Paste the summary line (underruns, dropped slots) and the bars you heard break up. If nothing breaks up, say so: then macOS may not need a helper |
| MAC5 | With the song playing: `sudo sh macos-raise.sh --raise` | Every command printed with its undo, no "Operation not permitted"; "Before" and "After" show the audio and main threads. Expected: their pri does not change (renice does not reach a QoS thread). Paste the output |
| MAC6 | With the load, repeat MAC4 | Paste the summary line and what you heard; compare with MAC4 |
| MAC7 | `sudo sh macos-raise.sh --undo`, then `sh macos-raise.sh` | The nice back to 0, App Nap and Low Power Mode as before MAC5; the state file is gone |
| MAC8 | Set `strdltn.experimental.engineHost` to `browser`, reload the window, play the song (it plays in the engine page); `sh macos-raise.sh`; then with the load, MAC4's measure | The renderer that PLAYS has `Realtime AudioWorklet thread` "real-time", pri 97 or more, marked "top-level page". Paste the output and the summary line; compare with MAC4 |
| MAC9 | On a laptop: unplug the power, turn Low Power Mode on (System Settings > Battery), repeat MAC4 without the load | Paste the summary line: whether Low Power Mode alone makes the song break up |

Expected still broken: strdltn itself does nothing on macOS yet. The performance check says it cannot raise threads
on darwin and Diagnostics has no thread list.

### Audio output buffer

On **Windows**, the beta .vsix, song `demo-vanilla.strudel`. LT1 and LT2 passed on slower hardware with beta7
(2026-12-04, Claude Code session): Diagnostics said "latency hint interactive (playback from the next load of this
page)" after the change, and "latency hint playback, base latency 21 ms" after the tab was opened again. LT4 passed
there too: the engine page's measure report named "playback".

| # | Do this | Should happen |
|---|---------|---------|
| LT3 | With playback, play a MIDI keyboard into a part (`midikeys`) | The notes come clearly later than with interactive; say if balanced is still fine to play along |

### Bugs of 0.7.0 fixed after beta8

Any PC, a new song: `const bass = note("c2 eb2").s("sawtooth").o(3)`, `$kick: s("bd*4").gain(0).duck("3")`,
`$bass: bass.gain(slider(0.8, 0, 1))`.

| # | Do this | Should happen |
|---|---------|---------------|
| BG1 | Faders: press G on kick, then drag both gain faders by the handle, slowly and fast | The handle follows the hand, up is louder; no jump to silence |
| BG2 | Look at the cable of kick in the Faders | It goes to the bass strip; no "orbit 3 (empty)" |
| BG3 | Ctrl+A in the Strudel editor, then drag the inline slider several times, also from its edge | The slider moves or nothing does; the text is never dragged |
| BG4 | Text mode: mute kick with the line above it, then unmute | An amber M in the margin while muted; no grey M, S or C otherwise |
| BG5 | Add `const last = note("c2")` as the last line, play | The error marks that line, not line 1 |

### Visuals off by default

"Visuals in editor" (`strdltn.visuals.inEditor`) and "Code on stage" (`strdltn.stage.showCode`) are off by default,
because on a slow PC their drawing breaks the sound up. Any PC, a fresh profile (no value set for either).

| # | Do this | Should happen |
|---|---------|---------------|
| VD1 | Open `demo.strudel`, play | No scopes, piano rolls, Hydra or highlight in the editor; the two chips under the Browser's search are off |
| VD4 | Same song, still off: look at a part with `._scope()`, then click its box | It says "visuals are off - click to show them"; the click turns the visuals on |
| VD2 | Turn "Visuals in editor" on | The editor draws them at once; after a reload they are still on |
| VD3 | Open the stage, turn "Code on stage" on | The code shows on the stage |

### Visuals that give way to the sound

On **slower hardware with Linux**, the newest beta .vsix, song `demo-vanilla.strudel` opened in the Strudel editor (the
webview), the Faders shown in the panel, `strdltn.engine.highPriority` off (or the raise not working, as found on
2026-12-04). By ear, and with "strdltn: Measure audio", 64 bars. On beta7 (2026-12-04, Claude Code session, song
without its Hydra block) the step-down line of VB1 came in every run in the webview, with the helper on as well (the
underruns never stop there), and VB2's measurement with the helper off gave 58-60 glitch bars of 64 and 1574-1728
underruns (`doc/PERFORMANCE.md`, "Slower hardware, beta7"). What is left is by eye and by ear.

| # | Do this | Should happen |
|---|---------|---------------|
| VB1 | Play from the start, watch Output > strdltn | Within a few seconds of the first crackle one line "the audio output ran short (underruns): the visuals that follow the sound ... draw at 30 frames a second"; the scopes, piano rolls, Hydra and the Faders' meters and pump scopes move in visibly slower steps; the sound plays clean or nearly, about as with the native editor and the panel on Output |
| VB2 | Run "strdltn: Measure audio" during VB1, 64 bars | Underruns and long tasks far below the 30-48 a bar measured with beta6 from bar 20 on; paste the summary line |
| VB3 | Let it play on a fast PC (or with the helper working) for a minute | No such line in Output; the visuals and the Faders move as before |
| VB4 | On the slow PC, after VB1, stop and close everything but the native editor, play | After 20 s with no underrun a line "no underrun for 20 s: the visuals that follow the sound are back at ..." |


### Arrangement and Session

| # | Do this | Should happen |
|---|---------|---------------|
| AR4 | Switch to a light theme with two songs open in Arrangement and Session modes; switch between them | Each tab keeps its own mode and song; text on light track colors stays readable |
| AR5 | Open `demo.strudel` in VS Code's text editor, click the Sections icon in the tab's title bar, pick DROP; then OUTRO from the Strudel editor | The tab switches to the Arrangement with DROP's first bar at the left (through the Strudel editor); playback does not move |
| AR7 | New song `zz-clips.strudel` (`setcpm(120/4)`, `// @length 8`, `$bass: note("c2 eb2 g2 bb2").s("sawtooth")`, `$drums: s("bd*4, hh*8")`), setting `strdltn.arrangementStyle` left at "arrange". In the Arrangement: delete bars 3-4 of the bass (select, Delete); drag the right part two bars right; drag its edge; Ctrl+D on a clip | The delete writes `const bass = note("c2 eb2 g2 bb2").s("sawtooth")` on a line above and `$bass: arrange([2, bass], [2, silence], [4, bass])`, nothing else; each later gesture rewrites only the entries of that arrange, in whole bars; the part is never turned into `const BASS = {...}`. Ctrl+C and Ctrl+V on the plain part are refused with a message. Each is one Ctrl+Z, and the song sounds the same outside the edited bars |

### Clip editors

| # | Do this | Should happen |
|---|---------|---------------|
| CE1 | New song with `$lead: note("c3 e3 g3 b3").s("sawtooth")`, Ctrl+Enter, open its piano roll (the notes button in the margin): click empty space, drag a note, drag its right edge, Delete one, drag a velocity stem, right-click a note three times | Each gesture rewrites the string at once and plays without a stop; one Ctrl+Z per gesture; the stem pales the note; right-clicks show a small triangle and write `?0.25`, `?`, `?0.75` |
| CE4 | New song with `$lead: note("g3 bb3 c4 b3").s("sawtooth")`, open its piano roll, click Scale, pick G, phrygian; Music Controls' Scale row: pick G phrygian, then the button beside it | The rows become degrees with names, the `b3` note is grey with its label, the sound is the same. Music Controls writes `const SCALE = "g:phrygian"`; the button says how many parts follow it ("0 of 1") and offers to make the others follow |

### Rack and Devices

| # | Do this | Should happen |
|---|---------|---------------|
| RK1 | Open `demo.strudel`, select every part, fold the kick, snare and clap Racks with the arrow in their heads; rest the pointer on a long call; click `duckattack(.2)` in kick's row; reload the window | Each folded Rack is one row: arrow, color dot, name, its code with dots in the part's color, cut with "..." at the right; a long call shows as `name(...)` with its code in the tooltip. The click unfolds kick and outlines the Duck card for a moment. After the reload snare and clap are still folded |
| RK2 | New song `zz-dist.strudel` with `$bass: note("c2 eb2 g2 bb1").s("sawtooth").dist(3).distvol(.6)`, Ctrl+Enter, select bass; turn Drive; click the type button in the Distort card's head and pick Diode, then Fold, then Chebyshev; then write `.distort("3:.5:diode")` instead | The curve sits left of the Drive and Volume knobs and gets steeper while Drive turns. The menu lists nine types with a few words each; each pick writes `.disttype("...")` (in place after the first), the curve changes and you hear each type. With the string form the button reads Diode, greyed |
| RK3 | Play `examples/11-fm1-synths.strudel`, select `$kick`; click the dark sd pad, click a cell of its row twice, click the sd pad again; Ctrl+Z; add pads until six or more rows; change the string to `bd:3*4` | The sd pad is heard and lights; the empty sd row keeps the height of the others; after the cell is cleared the row stays. Ctrl+Z brings the row back in one step. Past what fits the grid scrolls with a thin bar. With `bd:3*4` the bd pad is lit, no second bd pad |
| RK5 | Select `$lead` of a new song with `.lpf(800).lpq(4).room(.3)`; drag the filter curve's node, use the wheel on it, double-click it near 100 Hz; rest the pointer on a card title; turn knobs in the Rack, an OBERVAVE panel, a macro and an Euclid ring | The node follows the hand and writes once on release; the wheel changes Q; the double click adds a high-pass. A help card in VS Code's hover colors after half a second. Every knob turns the same way and every menu looks the same |
| RK8 | In `demo.strudel`, drag OBERVAVE from Browser > Plugins > FM-1 Synths onto the `$bass` line in the text editor; listen; Ctrl+Z | `.s("vibefm1:obervave")` is written, bass plays on OBERVAVE; Ctrl+Z puts it back |

### One engine per song

Default engine (`strdltn.experimental.engineHost` = `webview`). OE1 is the maintainer's CE1 run of 2026-12-04 as it
was done.

| # | Do this | Should happen |
|---|---------|---------------|
| OE1 | New song, open it in the **Text** mode, paste `$lead: note("c3 e3 g3 b3").s("sawtooth")`, Ctrl+Enter; switch the tab to **Strudel** mode; open the piano roll (notes button in the margin), move a note, Ctrl+Enter; then Stop (title bar or the key) | The switch stops the stage (strdltn::Visuals shows one line of text). After Ctrl+Enter only the new edit is heard, never the old tune under it. Stop silences everything |

### Browser and files

| # | Do this | Should happen |
|---|---------|---------------|
| BR2 | Right-click a song in Contents: Reveal in Explorer, Reveal in File Explorer, Copy path; then play it and Delete... | Each does what it says; Delete asks first, the song stops, its tab closes, the file is in the Recycle Bin |
| BR5 | Command Palette > "strdltn: Clear firmware cache" | A question with the size; FM-1 Synths still lists the firmwares and their pictures come back |
| ST1 | Click the gear in the Browser's title bar; then open a song and click the gear at the right of its tab's buttons | Both open Settings filtered to strdltn (`@ext:alienmind.strdltn`), grouped as Performance, Editor, Views, Sounds and Samples, Render, Devices and Firmware, MIDI; every setting is in one group |

### New Rack devices

Select the part in strdltn::Devices with the song playing; one new song with these parts is enough.

| # | Do this | Should happen |
|---|---------|---------------|
| RD1 | `$a: note("c3 e3").s("sawtooth").attack(.5).decay(.5).sustain(.5).release(.3)`; drag each corner of the Amp Envelope picture | The envelope left of the knobs; the top corner writes attack, the middle decay and sustain, the end release; you hear it |
| RD6 | Click the expand and collapse buttons (two boxes) in a Rack's head | Every card of that Rack opens or folds; expand also opens a folded Rack |

### Step sequencer rows

New song with `// @drums oh` above `$beat: s("bd*4, ~ sd ~ sd, hh*8").bank("RolandTR909")`, playing, beat selected.

| # | Do this | Should happen |
|---|---------|---------------|
| SQ1 | In the Rack's Sequence drag from bd's first cell to its fifth; listen; right-click hh > Ping-pong, then Forward | `{bd ~ ~ ~ bd}%16`, bd shows 5/16, the playhead loops in its 5 cells and you hear the polyrhythm; Ping-pong splits hh out as `"hh*8".palindrome()` in a `stack(...)`, Forward joins it back |
| SQ2 | Expand on the Sequence: the popup; select sd, press %8; select bd, turn swing to 20%; Reverse a row | An empty oh row shows; sd plays at the slower rate; bd swings (`.swingBy(0.2, 8)`); the row turns around. Say whether the row tools under the ring are easy to reach |

## Part 2: next

### Smoke test of the performance round

The performance work changes how the engine page draws, when it sends meters and spectrum, and when the audio runs.
A break shows as silence, a frozen picture or a view that stops moving. Run these before the other sections. Each
wave of the round adds its rows here when it is built.

| # | Do this | Should happen |
|---|---------|---------------|
| PF1 | Play `demo.strudel` to the drop, press Stop, wait 10 s, press Play (no click in the page) | On Stop the scopes, pianorolls and Hydra keep their last picture. About 5 s later Output > strdltn says `audio suspended while idle`. Play starts the song at once, with sound, and Hydra moves again |
| PF3 | Stop the demo, wait 10 s, then: turn a knob of the OBERVAVE Rack; play a sound preview in the Browser; press Ctrl+Enter in the song | Each sounds at once, without a click. The firmware screen draws while the knob turns |
| PF7 | Open a second song, play both, Stop all, play the demo alone | Both play together; Stop all is silent; the demo plays alone with its visuals |
| PF9 | Native editor: open the demo with VS Code's text editor, play it with the stage in strdltn::Visuals, close the panel for 30 s, open it again | The music never stops or thins out while the panel is closed; the stage draws again when shown |
| PF12 | Play the demo with every view shown while the computer is busy (a big build, a game) | No gaps or crackle in the music |
| PF14 | Select all parts in the code, scroll the column of Racks, then fold a Rack and open it again from its chain row | A Rack scrolled away stands still and moves again a moment after it comes back. Folded it shows only its row; opened, it marks the card |
| PF15 | Hold a Rack knob while typing in another part; scroll the OBERVAVE panel out of sight and back | The knob stays in the hand, no flicker. The screen stops, then goes on |
| PF16 | Faders shown with a song that has a ducker and `._scope()` on a part: play, Stop, click a peak number | The meters move smoothly, peaks update, clipping shows orange; on Stop the bars drop and the scope lines go flat within about 0.5 s; a click sets the peak to -Inf |
| PF17 | Resize the panel, fold and unfold a strip, open and close a group, drag a cable from a jack | The cable ends stay on their jacks; a dragged cable follows the pointer and swings; a duck cable flashes on the hits |
| PF18 | Switch between a dark and a light theme while the demo plays with the Faders shown | The meter ticks and colors and the scope lines follow within about 2 s |
| PF19 | Set `strdltn.visuals.frameRate` to 30, then 15, while the demo plays in the Strudel editor; then back to 60 | The scopes, piano rolls, the highlight and Hydra move at that rate (15 is visibly steppy); the music does not change. The change applies without reopening the song |
| PF20 | Play the demo and `examples/12-video.strudel` and watch the inline scopes, the `_pianoroll()` of `$acid` and the full-page painters through a section change and after a seek with Music Controls | Notes appear where they sound, none missing or doubled at a section change or after the seek; the highlight follows the code as before |
| PF21 | In the Strudel editor, press Enter above an existing part and at once click its M, then its fold arrow (or Ctrl+Shift+[); type a new part `$x: s("bd")` line by line | While typing, the M/S/C icons, the tint and the fold arrows stay on their parts' lines, the new empty line has none; M mutes the right part and the fold takes that part only. About a quarter second after the last key the new part gets its icons, tint and fold arrow |
| PF23 | Record an automation lane, then type in another part of the song with the Arrangement shown | The lane stays drawn and does not flicker while typing; Music Controls keep their state |

### Audio measurement

On the **slower test PC**, with the beta .vsix installed in its own VS Code (no repo needed). Song:
`demo-vanilla.strudel` (attached to the beta release), from the start: the stress loop does not reproduce the stutter.
Method and how to report the numbers: "Measuring what is heard" in `doc/PERFORMANCE.md`.

| # | Do this | Should happen |
|---|---------|---------------|
| AM5 | Run "strdltn: Copy the audio probe for the browser". In upstream Strudel (strudel.cc or its `pnpm dev`) paste the song, open DevTools (F12) > Console, paste (type `allow pasting` if Chrome asks), press Play, type `strdltnAudio.start(32)` | The console prints the same table after about a minute; `copy(strdltnAudio.json())` copies the report. Paste both reports (ours and upstream's) into the issue |

### Music Controls and MIDI mapping

| # | Do this | Should happen |
|---|---------|---------------|
| MC2 | Close every song tab, play a sound preview in the Browser, click Stop in Music Controls | The preview stops |
| MC5 | With a MIDI controller: play `examples/11-fm1-synths.strudel`, click MIDI MAP, click the kick fader, turn a knob; click the same fader again and turn another knob; click a Rack knob, then another Rack knob before turning anything, then turn; click a fader, press Escape, turn a knob | Mapped faders and knobs get a purple outline. First: `.knob(cc)` on the kick line. Second: the fader gets the new CC (not removed). Rack: the second clicked knob gets the CC, no "No knob moved" message. After Escape nothing is written |
| MC6 | With a MIDI keyboard plugged in, pick it in REC IN; close VS Code, unplug it, start again | REC IN lists All MIDI inputs, Computer keyboard and the port while plugged. Unplugged it shows All MIDI inputs, and a recording takes every input; plugged again the port comes back |

### Global launch quantization

The QUANT menu of Music Controls, in the transport's row. Song: a new song, `setcpm(120/4)` (a bar is 2 s) and
`$: s("bd*4, hh*8")`, playing. The integration test (Q1 to Q5) checks the write and the cycles; these are by ear and eye.

| # | Do this | Should happen |
|---|---------|---------------|
| GQ1 | Look at QUANT, then pick 1/4 | It shows 1 Bar for a song without the comment. The pick writes `// @quantize 1/4` after the song's first comment lines, one Ctrl+Z takes it out |
| GQ2 | At 1 Bar: change `hh*8` to `hh*16`, press Ctrl+Enter in the middle of a bar | The old hats play to the end of the bar, the new ones start exactly on the next bar line, no beat lost or doubled. A countdown (`0.3`, `0.2`...) shows beside the bar counter until then, and in the Session's Scenes title |
| GQ3 | Pick None, edit again and press Ctrl+Enter | The change is heard at once, as before, with no countdown |
| GQ4 | Pick 1/4, then make three quick edits with Ctrl+Enter inside one bar | Each edit lands on the next beat; it feels as live as None, no stutter, no doubled or lost notes |
| GQ5 | `examples/12-video.strudel` at 4 Bars (pick it), Session: click a scene, then a cell | Each waits for the next 4-bar line, with the countdown on the scene button, in Music Controls and in the Scenes title, then lands without a cut |
| GQ6 | At 1 Bar, mid-bar: click M on a part in the Faders view, then S in the Arrangement, then turn a Rack knob that rewrites code, then hot-swap a sound | Each is heard at once, as in Live, with no countdown; only Ctrl+Enter and Play of typed code wait |
| GQ7 | Drag the side bar wider than about 330 px | QUANT moves into the table, between BPM and Bars and the block of Undo, Redo, MIDI MAP |

### Arrangement and Session

| # | Do this | Should happen |
|---|---------|---------------|
| AR1 | Open `examples/12-video.strudel`, Ctrl+Enter, listen to the end (about 6 min) | The demo's sections, then the acid techno and the melodic techno parts in the same key, each hand-off swept by the DJ filter, the word "silence" alone at the end. In the BUILD a white-noise hiss rises and breathes four times a bar; in MELODIC two 808 toms tumble back and forth over the rimshots without clashing; bass, acid, squelch, pad and OBERVAVE sound as before (they now follow `const SCALE`) |
| AR2 | While 12-video plays, show the Session (song tab title bar) and click the scene DROP; click a cell of ghost in MELODIC | The scene blinks amber with a bars.beats countdown and the song jumps exactly on the next bar line, no beat cut. The cell blinks, then ghost alone plays its MELODIC part in a loop |
| AR9 | 12-video in MELODIC: put the cursor on `$perc`, then open it in the step sequencer; click the sh pad of its Drum Rack twice; in the Faders turn BUILDUP up and back to 0 | The Drum Rack shows the TR-808 with rim, mt and ht lit; the step sequencer shows rim on 16 steps and mt and ht on 5 of 16 with the ping-pong arrow, and the toms are heard going back and forth; the pad adds a sh row, then takes it away. BUILDUP opens the pad and the rolling hats together and at 0 they sound as before |
| AR8 | Song with `const VOL = slider(.5, 0, 1)` on a part; record automation (circle in Music Controls) while moving VOL for two bars; in its lane: drag a segment, Shift-drag a ramp, draw over empty space, double-click a point, click the LED, press A; toolbar On parts, Hide, Lanes; reload the window | The curve plays back smoothly and the moves land on their beats. Segment drag moves both points; Shift bends the ramp into a curve; drawing adds points where the pointer went; the cursor is up-down over a line. LED switches the curve off and on; A folds the lanes. On parts draws the curve over the part's row; the choice is kept after the reload |

### Clip editors

| # | Do this | Should happen |
|---|---------|---------------|
| CE3 | With a MIDI keyboard: open `$lead`'s piano roll, Rec, play four notes on the beats; Rec again, play two notes, then press Escape in the middle of the bar | Music Controls shows Armed, count-in, recording; the notes appear as played (purple, red outline) and land in the string at the bar's end. Escape writes the notes played so far and "Armed" goes from Music Controls |

### Rack and Devices

| # | Do this | Should happen |
|---|---------|---------------|
| RK4 | Play `examples/11-fm1-synths.strudel`, click an OBERVAVE panel's arrow three times; select `$acid`, turn a firmware knob, press F1 | Knobs only (grid to the panel's edge, labels centered under their knobs), then a slice with the name upright, then open with the screen drawing. In acid's Rack the panel stands after the `s` card; knob and F1 change the sound and the screen |
| RK6 | With MIDI hardware: in a Rack's MIDI menu pick an output and channel 2, play; then pick your keyboard as MIDI in and play | Your synth plays the part's notes. Your keys play through the part's sound; say how late it feels |

### Faders

| # | Do this | Should happen |
|---|---------|---------------|
| FD1 | Play `demo.strudel`, click LIM in the Master strip's footer twice, reload the window | On: amber, the tooltip says the speaker guard is on, the mix is limited (you hear it). Off: gray. The state is kept after the reload |
| FD10 | Play `demo.strudel` from the start, look at Output > strdltn for 20 s | No line `duck target orbit N does not exist`; the pads and the bass pump with the kick as before |
| FD11 | Play `demo.strudel` in the Strudel editor with the Faders shown, click on a comment line, then on the `$bass` line, then on a line inside another part | Comment: the Master strip alone and a line saying to put the cursor in a part. `$bass`: Master and bass, its meter moving. Another part: Master and that part only |
| FD12 | Select from the bass line down over two more parts, then Ctrl+A | Three part strips with the Master, then every strip. The strips change about 0.2 s after the selection rests |
| FD13 | The same as FD11 with the song open in VS Code's text editor (Reopen Editor With > Text Editor) | The strips follow that cursor too |
| FD14 | With one part shown press Expand all in the Faders title bar, then Ctrl+A | The part shown unfolds; the other strips keep the fold they had. Collapse all folds the strips shown back |
| FD15 | Float the Faders (window icon in its title bar), move the cursor between parts | The floating tab follows the cursor the same way |
| FD16 | Guided tour, skip to "Move the fader of the bass", then to "Mute the drums" | The bubble points at the bass fader, then at M of the drums: the tour puts the cursor in that part, so its strip is shown |
| FD17 | Map a knob of your MIDI controller to the bass gain fader (MIDI MAP, click the fader, turn the knob), then put the cursor on a comment line | The bass strip stays shown with the Master, its meter moving; turning the knob moves its fader |

### Tutorial game

| # | Do this | Should happen |
|---|---------|---------------|
| TU1 | Browser > Reference > Tutorial, play 1.1; Verify without changes; write `s("bd")`, Ctrl+Alt+V; on 1.3 click Hardcore and let it run out; click "Sound effects off", Verify wrong code | Two notes when the HUD opens; a low buzz on the failure; a fanfare over the kick on the pass; ticks in the last 5 s and a heartbeat under the last 3; no buzz with the effects off |
| TU2 | Drag the HUD left, fold it, close and reopen the tab; close VS Code and start it again, open Reference > Tutorial | The HUD stays where dropped, folded; the stars, score and streak are kept; "Play the tutorial" on the Welcome tab opens the first stage not passed |

### Browser and files

| # | Do this | Should happen |
|---|---------|---------------|
| BR1 | New song with `$kick: s("bd*4").bank("RolandTR909")`, play, cursor on `bd`, Ctrl+Alt+H, Down twice, Up, Escape; again, Down, Enter | You hear the kick change on the next beat at each press; Escape puts the 909 back; Enter keeps the new one |
| BR4 | Open `examples/07-vibefm1-obervave.strudel`, save a pattern on OBERVAVE's screen (F5, then confirm as its screen asks); close VS Code, start again, play | The saved pattern is still in OBERVAVE |

### Sample packs

| # | Do this | Should happen |
|---|---------|---------------|
| SP1 | Once the template's `fix/sample-pack-base` is on its `main`: "strdltn: Clear sample pack cache", play `demo.strudel` to the vocals; then paste the demo into strudel.cc and play it | The vocals sound in both. Output > strdltn says `cached 13 files` for `github:alienmind/strdltn-template/main/samples` |

### Guided tour

| # | Do this | Should happen |
|---|---------|---------------|
| GT2 | Go through the tour, using Skip and Back once each; on the Rack, Faders, Arrangement and Session steps do what the bubble says | Each bubble sits next to its target and is readable (in a low bottom panel it sits beside the card, without an arrow); Skip writes the code and goes on; Back shows the step again; the title bar steps are docked in the song tab with "Where: ... title bar" |
| GT3 | Open a locked stage of the game from Reference > Tutorial | A message names the tour section that opens it, with a "Start the guided tour" button |
| GT4 | Close VS Code, start it, open `tutorial/tour.strudel` (tour running) and press Ctrl+Enter at once | The song plays and "click here to enable sound" is not over it (if it shows for a moment, it goes by itself) |
| GT5 | On a code step (Tour 2/23) make the edit, wait; then press Play on the bubble; on 6/23 write `s("bd*2 sd", rim(3,8))` and press Play | The edit alone does not pass; Play plays the song and passes the step. On 6/23 the bubble says why it did not pass; Solution writes `$drums: s("bd*2 sd, rim(3,8)")` and Play passes it. Stop on the bubble stops the song |
| GT6 | Walk the code steps with the song tab wide, then narrow it (side bar wide, or the editor split) | The bubble sits right of the code's text and never over a line; with no room it shows in the strdltn Browser (or at the top of the song tab when the Browser is not open) and the line keeps its ring |

### New Rack devices

Select the part in strdltn::Devices with the song playing; one new song with these parts is enough.

| # | Do this | Should happen |
|---|---------|---------------|
| RD3 | `.compressor(-30).compressorRatio(6)`, `s("bd*4").duck(2).duckdepth(.8)`, `.shape(.6).crush(4)`, `chord("<Am7 Dm7 G7 C^7>").voicing()`, `.scale("D:dorian")`, `s("hh*8").degradeBy(.3).every(4, x => x.fast(2))` | A transfer curve with its threshold line; a pump over the steps; an S-curve and stair steps; a small keyboard per chord, root in amber; the scale's notes lit; a bar per hit at 70% and cycles 1 and 5 lit. Say which pictures look wrong or too small |
| RD4 | `$v: s("sos-vocals:1").begin(.1).end(.6).loop(1)`; drag the begin handle; turn End; then a synth part with `.clip(.5)` | The sample's waveform, dim outside begin and end, amber and cyan handles; the drag writes `.begin(...)` on release, the end handle follows the knob; the synth part shows the knobs and says it has no sample to draw. The Library's waveform (pick a sample, trim, zoom, Insert trimmed) works as before |
| RD5 | `note("[c3,e3,g3] [d3,f3,a3]").arp("0 2 1 2").off(1/8, x => x.add(12))`, `s("hh*8").swingBy(1/3, 4).fast(2).struct("t ~ t [t t]")`, `.delay(.5).delaytime(.125).delayfeedback(.6).room(.4).size(3)` | A staircase for arp, faint notes and copies an octave up for off, groove bars, two blocks for fast (turning Factor writes `.fast(n)`), a mask row, decaying delay taps, a reverb tail |
| RD8 | `$f: note("c3 g3").s("sine").fmi(3).fmh(2).penv(12).pdecay(.2)`, `$w: note("c2").s("supersaw").unison(7).detune(.5).spread(.8).pan(.2).orbit(2)`, `$x: s("hh*4").orbit(2)`, `$b: note("c2").s("sawtooth").lpf(400).lpenv(4).lpdecay(.3)` | FM: a bent sine over a dashed one, more bends as Index turns. Pitch Envelope: the envelope shape, hover says 12 semitones. Unison: 7 dots fanned across and up. Pan: a dot left of the middle. Orbit of `$w`: "With x". The Filter of `$b`: an envelope picture beside the low-pass knobs, its corners write `lpattack`..`lprelease`. Say which pictures look wrong or too small |
| RD9 | `setcpm(60/4)` and then `setcpm(180/4)` on a song with `.lpf(sine.range(300, 3000))`, `s("bd*4").duck(2)` and `.delay(.5).delaytime(.5)` | The dot of the signal knob runs three times faster at 180; the Duck's pumps and the Delay's echoes sit on the beats of the song's tempo |

### Live, Arm and pads by MIDI note

With a MIDI controller plugged in, REC IN on it or on All MIDI inputs.

| # | Do this | Should happen |
|---|---------|---------------|
| LA1 | Play `demo.strudel`; click L under M and S of the bass Rack (and look at the bass strip in Faders); play the controller; click L again | `.midiin(...)` is written and the part's notes go into a comment; L lit purple in the Rack and in Faders; your playing replaces the bass line; L again brings the notes back; one Ctrl+Z each |
| LA2 | Stop; click A on a drum part; play pads through the count-in and the bar; press Stop; click A on a second part while the first is armed | Armed, count-in (A blinks red), recording in Music Controls; you hear what you play; the hits are written into the part at the end of the bar; Stop ends it and Armed goes; the second A moves the arm |
| LA3 | MIDI MAP on, click a Drum Rack pad, hit a pad on the controller; a second pad; then play the drum part with L | `// @pads sd=40` (your note) above the part and the pad shows E1; the second adds its own; with L your pads play those sounds |
| LA4 | MIDI MAP on with a song that has `.knob(cc)` sliders; after playing notes into an L part run "strdltn: Diagnostics" | Purple "CC n" badges on the mapped Rack knobs and Faders knob buttons; Diagnostics has a "MIDI in latency" line. Say how late your playing feels |
| LA5 | Play `examples/12-video.strudel` in the VERSE; click L on the bass Rack, play the controller; open the Arrangement; click L again; then turn the bass's Notes card LED off and on | `n("~"/*off "<~@10 Intro@16 ...>".pickRestart(BASS)*/)` is written: no clip of the bass plays, only your keys; the Arrangement still shows the bass's clips; L again (and the LED) puts the selector back as it was and every clip plays; one Ctrl+Z each |

### Hardware

| # | Do this | Should happen |
|---|---------|---------------|
| HW1 | With an FM-1 on SHRUB plugged in, open `examples/13-fm1-shrub-midi.strudel`, Ctrl+Enter | SHRUB plays the bass, its filter opens over 8 bars, the first macro moves |
| HW2 | Render `.mid` of a song from Music Controls (the note button beside Render), open the file in a DAW; render again | Tracks per part at the song's tempo; the second render asks before replacing |

### Install and other environments

| # | Do this | Should happen |
|---|---------|---------------|
| IN1 | In your own VS Code with 0.7.0 installed: Welcome tab > Import clean DAW Profile, then Import Profile..., Ctrl+V, Enter, Create; open the template folder in the new profile | The profile is named strdltn; the strdltn side bar is in front; the panel has Faders, Devices and Visuals first. Check Extensions shows the version you meant (a new profile installs from the Marketplace) |
| IN2 | With a `%APPDATA%\Code\User\globalStorage\alienmind.strdltn\native` folder left by an older version, start the host, open `examples/09-midi-out.strudel` and play it; open a Rack's MIDI menu | No message or dialog about MIDI support; the folder is gone and Output > strdltn says "[native] removed ..."; the ports show in the menu and the notes go out. The command palette has no "Download MIDI support" or "Download the audio helper" |
| IN5 | On a Mac (x64 or arm64) and on a Linux PC with a MIDI device, open `examples/09-midi-out.strudel`, play it, open a Rack's MIDI menu | The ports are listed and the notes go out. On macOS, if nothing is listed, paste the "[midi]" and "[native]" lines of Output > strdltn (the binary is not notarized) |
| IN3 | Delete `firmware\native\v0.5.1` in the same folder, Run Native on SHRUB.fwsc in Plugins > FM-1 Synths | The same kind of modal for fm1-live 0.5.1 (Joakim Eriksson, MIT); Download starts SHRUB in fm1-live |
| IN4 | In a Codespace: open `examples/09-midi-out.strudel`, open a Rack's MIDI menu | No offer or dialog when the song opens; the menu says hardware MIDI needs desktop VS Code |

### Code health split

The Browser's previews, Music Controls, the Faders page and the Strudel editor's page styles were split into smaller
pieces without a change of behavior meant. The integration test covers most of it; these are the parts it does not.

| # | Do this | Should happen |
|---|---------|---------------|
| CH1 | With no song playing, preview in the Browser: a sample (watch its waveform's playhead), a wavetable, sine, pink noise, a supersaw, a VIBE FM firmware and an FM-1 firmware; click another while one plays | Each sounds for one loop and fades; a new one cuts the last without a click; the playhead runs on the sample |
| CH2 | Music Controls: tap BPM four times, drag the BPM number up and down, type 133 and Enter, double click it; Undo, Redo, MIDI MAP, right-click MAPPINGS | The tempo follows as before; the BAR.BEAT counter and its LEDs run while the demo plays |
| CH3 | Faders: drop a Browser sound on the strips; open a strip's color picker, pick a color, press Escape on a second one; drag a duck cable to another strip and off again | A new part appears; the color is written; the cable writes and removes `.duck(...)`, green and red as before |
| CH4 | The Strudel editor: the stage dock over Hydra, the M/S/C buttons, an error toast with Jump to error, the "Enable Audio" overlay after a reload | They look as before |

## Part 3: experimental

### Engine page in the integrated browser

Target: **desktop VS Code 1.149 or later, F5**, setting `strdltn.experimental.engineHost` set to `browser` (user settings). The
integration step `enginePage` covers opening, playing, Stop, a song switch, a live edit, an error and closing the tab,
muted, and a seek, a clip launch, a slider's live value, the limiter, a preview and a scene launch reaching the page,
a firmware running there with its screen, the Faders' meters, a Rack's spectrum, Code on stage showing and lighting
the code, Record, Render, Render .mid, a recording cut by a song switch, and a switch to the text editor and back
while playing; these are by ear and by eye. That step passed all 47 of its checks on slower hardware with beta7 (VS
Code 1.149, audible, 2026-12-04). There, 64 bars of `demo-vanilla.strudel` without Hydra played with 0 underruns and
0-2 glitch bars in every variant, against 33-60 glitch bars in the song's webview (`doc/PERFORMANCE.md`, "Slower hardware,
beta7"). EP23 is answered: Code - OSS 1.138 has the integrated browser; the page opened in it and played, its
`Realtime AudioW` thread at SCHED_RR 8. Expected: the editor's inline `._scope()` and `._spectrum()` widgets show
"audio in the engine page" instead of a picture (the stage's full-page ones move).

| # | Do this | Should happen |
|---|---------|---------------|
| EP1 | Open `examples/02-acid-techno.strudel`, press Play in Music Controls, no click anywhere | A tab `strdltn engine` opens behind the song in the same group, the song stays in front with the focus; sound within about 2 s; the highlight and the bar counter move with the music |
| EP3 | Open `examples/01-chords-and-bass.strudel`, press Play | The first song stops, the second starts from its first bar |
| EP6 | Play a song, run Developer: Reload Window | The music stops with the reload. After it, the restored `strdltn engine` tab says "ready" and Play plays in it (no second tab) |
| EP8 | Play `examples/09-midi-out.strudel` with a MIDI synth on its port | Each note sounds once, in time with the drums of the page (say how far off, if it is) |
| EP9 | Play `demo-vanilla.strudel` with the Faders shown on a slow PC (the one AT3 is for) and listen to bars 33-51 | No stutter. Output > strdltn has no "audio thread:" lines (the helper is not used). Measured on slower hardware with beta7: 0 underruns; by ear still to do |
| EP11 | Play `demo-vanilla.strudel`; in the Session view launch a clip of one part, then a scene; in the Arrangement click a bar of the ruler | The clip starts on the next bar line, in the sound and in the editor's highlight at once; the scene jumps on the next bar; the click moves the music and the bar counter there |
| EP12 | While it plays, drag a fader of the Faders view, turn a Rack knob, and turn a MIDI knob mapped to a slider | The sound follows the hand at once; the number in the code follows after the hand stops |
| EP13 | Play a song with `midin` or `.midiin('...')` and a MIDI keyboard, and one with `.midi()` to a synth | The keys sound once, from the page, with no click; the MIDI notes leave once, in time with the page's drums |
| EP14 | While a song plays, click a sound in the library (preview on), then turn the master limiter on and off (LIM in the Faders) | The preview sounds on the next beat without a click; the limiter is heard on loud songs |
| EP15 | Untick "Visuals in editor" under the search of the library view, then tick it again, with a song with Hydra playing (`examples/12-video.strudel`) | Off: the editor shows the code with no Hydra, no scopes and no highlight, at once, also in `webview` mode; the stage in the `strdltn engine` tab still draws. On again: everything is back. Settings shows `strdltn.visuals.inEditor` change with it |
| EP16 | In a VS Code older than 1.109, or a remote window (SSH, a container), set `strdltn.experimental.engineHost` to `browser` | One notification per window says which case it is and that songs play in their editors; "Open Settings" opens the setting. Songs play as before |
| EP17 | Play `demo.strudel` to the FINAL DROP (or seek there in the Arrangement) | OBERVAVE plays in the drop; the Devices view lists it; its panel in the Rack shows its screen moving; turning one of its knobs changes the sound |
| EP18 | Play `zz-fwbox.strudel` (four firmware parts), then Stop and Play again | Every part sounds; after Stop no firmware drones on; Play starts them in time again |
| EP19 | With a song playing, show the Faders, then the Devices view with a Rack | The Faders' meters move with the sound of each part, with peaks, as in `webview` mode; the Rack's spectrum and scope move. Hide the panel: nothing is lost when it comes back |
| EP20 | Click the `strdltn engine` tab while a song plays; type in the song, move the cursor and select some text; play another song | The code of the song in front is over the visuals in the editor's theme and font; the notes light up with the sound; typing, the cursor and the selection follow within a moment; Ctrl+Enter flashes it, a typo shows its error at the bottom; the other song's code comes when it is in front |
| EP22 | Move the `strdltn engine` tab to a new window (right click, Move into New Window) on a second screen | The code and the visuals play on there; the code follows the song in front of the main window |
| EP24 | Play `demo-vanilla.strudel`, press Record in Music Controls, play 30 s, press Record again | A `.rec-<time>.wav` and `.mp3` appear next to the song and sound as heard, with no gap or click where Record was pressed |
| EP25 | Press Render on `demo-vanilla.strudel` (its full length) and listen to the song meanwhile in another song tab | The notification says it renders; nothing is heard of the render; at the end `demo-vanilla.wav` and `.mp3` sound like the song, every part there, with the tail; the song shows stopped |
| EP29 | Play `demo.strudel` to the FINAL DROP, then play another song, then `demo.strudel` again | The Devices view lists OBERVAVE for demo only while demo plays, and at once after demo takes the page back |

### Sample prefetch

Target: **desktop VS Code, F5**, user setting `strdltn.experimental.samplePrefetch` on. A tryout: the numbers are in
`doc/PERFORMANCE.md` ("Render-ahead and sample prefetch"). The first bars after Play can still miss a sample: the
first look comes with the first bar.

| # | Do this | Should happen |
|---|---------|---------------|
| SP1 | Open a song whose sounds were not played in this tab yet (a fresh tab), play it on the slow PC and listen to the bars where new sounds come in | The first hit of each new sound is there. Output > strdltn has fewer or no `still loading` and `took too long` lines than with the setting off, and on Stop one line `sample prefetch: N fetched, ...`. Measured on slower hardware with beta7: 0 skipped notes, `took too long` 1 a run against 3-13 with it off; the line on Stop was not seen (that run closed the tab right after Stop): check it, and listen |

### Standalone app

Target: **the standalone app**, `pnpm install` then `pnpm standalone` in the repo (first run downloads Electron and the
VSCodium server into `.strdltn/tmp/standalone/`). Two windows open: the workbench `strdltn` and the stage
`strdltn stage`, the extension's own engine page (the stage window shows an error page until the extension has
started, then loads it). What is expected not to work there is listed in `standalone/README.md`.

| # | Do this | Should happen |
|---|---------|---------------|
| SA1 | Open `examples/02-acid-techno.strudel`, press Play in Music Controls (no click anywhere before) | Sound at once, from the stage window's engine; the code highlight and the bar counter move in the editor; the Faders meters stay at -Inf |
| SA2 | While it plays, change `setcpm(132/4)` to `setcpm(140/4)`, Ctrl+Enter; then type a typo, Ctrl+Enter | The tempo changes without a gap; on the typo the error shows in the editor and the song goes on unchanged |
| SA3 | Press Stop; open `examples/01-chords-and-bass.strudel`, press Play | Stop is silent at once; the new song starts from its first bar, the old one is not heard |
| SA4 | Cover the stage window with the workbench, play `examples/03-melodic-techno.strudel` for a few minutes and listen | No crackles, no slowing down |
| SA5 | Close the workbench window | Both windows close; Task Manager shows no `electron.exe` and no `node.exe` of the app left |

### Standalone app download

Target: **the zip of the platform** from the GitHub release (`strdltn-standalone-win32-x64.zip`,
`-linux-x64.zip`, `-darwin-arm64.zip` or `-darwin-x64.zip`), unzipped on a PC without the repo, Node or pnpm, and
no `Documents/strdltn` folder yet. How to open an unsigned app is in `README.md`. Checked on Windows only, driven
through the DevTools protocol and not by ear (`standalone/README.md`, "Packaged app"); Linux and macOS have not been
started.

| # | Do this | Should happen |
|---|---------|---------------|
| SA6 | Windows: run `strdltn.exe` (SmartScreen: More info, Run anyway) | The workbench `strdltn` with the strdltn side bar and the stage window open; `Documentsstrdltn` holds the template songs |
| SA7 | Open `demo-vanilla.strudel`, press Play in Music Controls | Sound from the stage window; the bar counter moves; Stop is silent at once |
| SA8 | Close the workbench window | Both windows close; Task Manager shows no `strdltn.exe` and no `node.exe` of the app left |
| SA9 | Start it again | The same folder opens with the songs as you left them; nothing is copied again |
| SA10 | Linux: `./strdltn` (or `./strdltn --no-sandbox` if it reports the sandbox), then SA7 and SA8 | As on Windows; `~/Documents/strdltn` holds the songs |
| SA11 | macOS: open `strdltn.app` (System Settings > Privacy & Security > Open Anyway, or `xattr -dr com.apple.quarantine strdltn.app`), then SA7 and SA8 | As on Windows; the app is not reported as damaged |
| SA12 | Run it with a folder as the first argument (`strdltn.exe D:music`) | That folder opens instead of `Documents/strdltn` |

## Covered by tests

These ids of the earlier list are asserted by `pnpm test:vscode` or by unit tests; the parts of them that need a
person are folded into the checks above. A FAIL in the integration test's table names the id.

A1, A2, A4 to A7, A9 to A12, B1 to B4, B6, B7, B9 to B13, B15, B16, C1 to C6, C8 to C11, C13, C14, D1, F3, F5 to F7,
G6, M5-1, M5-8 to M5-12, N6, P1 to P3, P5 to P14, P20 to P22, Q1 to Q5, R1, R2, R4 to R10, S2, S4 to S8, T1 to T8, T11,
U1 to U3, U5, U7, U9, U10, W2, W4, W6, W9, W13, W16, W17, X1, X3 to X6, X8, X9, X12 to X14, X16 to X22, X24, X28,
X30, X32 to X35, X37 to X41, X43, X44.
