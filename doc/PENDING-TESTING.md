# Pending manual testing

The checks only a person can do: sound by ear, real MIDI and FM-1 hardware, look and feel, VS Code behaviour no test
can reach, a restart. Everything else is asserted by the integration test (`pnpm test:vscode`, the modules in
`src/test/m0/`, its pass and fail table at the end of the run) or by a unit test; the list of those is at the end.

This file is live and branch-agnostic: a feature change adds, edits or removes its checks here, and a check the
maintainer reports as passed is deleted. Report results by id, with the Output > strdltn lines when something fails.

Everything is merged into 0.7.0 and in the newest beta. The list has three parts, in the order to run them.

- **Part 1, first:** the priority helper on the slower PC, the performance check, the Linux performance helper, the
  audio output buffer and the visuals that give way to the sound on the slow Linux PC, the Faders cables switch, and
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

### Priority helper on the slower PC

On the **slower test PC**, with the beta .vsix installed in its own VS Code (no repo needed). Song:
`demo-vanilla.strudel` (attached to the beta release), from the start: the stress loop does not reproduce the stutter.
Method and how to report the numbers: "Measuring what is heard" in `doc/PERFORMANCE.md`.

| # | Do this | Should happen |
|---|---------|---------------|
| AT2 | Play `demo.strudel`, then look at Output > strdltn | No line "[native] this build has no ... binary"; about 1 s after Play two "audio thread:" lines (AT3). If the corporate PC blocks the helper, the line "audio thread: the thread helper did not load (...)": say what it says |
| AT3 | Play `demo-vanilla.strudel` with the Faders shown, run "strdltn: Measure audio", pick 64 bars | Output > strdltn has two "audio thread:" lines, about 1 s after Play: the audio thread now TimeCritical, the main thread now Highest. The table's underruns are near 0, and no stutter by ear at bars 47-51 |
| AT4 | Set `strdltn.engine.highPriority` off, reload the window, repeat AT3 | No "audio thread:" lines; the underruns come back (hundreds on that PC) |
| AT5 | Close VS Code, open it again, tick "Do not show me this again", close and open once more | The Welcome tab opens on the second start, not on the third |
| AT6 | On Windows, play `demo.strudel`, wait 5 s, run "strdltn: Diagnostics" | The report ends with "engine threads (process N):", the first line the `Semi-Realtime AudioWorklet thread` at TimeCritical "raised by strdltn", `CrRendererMain` at Highest raised, the other threads "not read", no warning line; the "midi:" line says "available". Paste the block if a thread is missing or not raised |
| AM1 | Open the song, show the Faders in the panel, press Play, run "strdltn: Measure audio", pick 32 bars, do not touch anything until it ends (about a minute) | A notification says it measures until the end; then Output > strdltn shows the table (one line per bar, GLITCH on the bad ones) and says where the JSON was saved; the JSON is on the clipboard |
| AM2 | Compare AM1 with your ear | The bars marked GLITCH are the bars where you heard a stutter (say which bars you heard and which the table marked) |

### Performance check

On **Windows**, the beta .vsix, song `demo-vanilla.strudel`. PC1 to PC3 passed on the slow Linux PC on 2026-12-04 (build
`v0.7.0-beta6-14-g1ea0c6c`); the modal was hard to read there, which is a 0.7.5 item in `doc/TODO.md`.

| # | Do this | Should happen |
|---|---------|---------------|
| PC4 | Pick the Power saver plan (Control Panel > Power Options), run the check | `[wr] Power profile: Power saver (powercfg)` with `powercfg /setactive SCHEME_BALANCED   # undo: powercfg /setactive SCHEME_MAX` under it; run that line in a terminal, check again: `[ok]` |
| PC5 | Play for 2 minutes with the Faders and the stage open, run the check | The Underruns row: `[ok]` at 0, `[wr]` up to 2 a minute, `[ko]` above. Say whether the mark matches what you heard |

### Linux performance helper

On the **slow Linux PC** (CachyOS, Code OSS), with the next beta's .vsix installed in Code OSS. Song:
`demo-vanilla.strudel`. Beta6 found no renderer on this PC; the fix (renderers told by their parent chain, the
cmdline read as Chromium's one-string title) is unit-tested with this PC's process tree. On build
`v0.7.0-beta6-14-g1ea0c6c` (2026-12-04) LX1, LX2 and LX3 failed: the scan saw 0 processes ("scanned 0 processes of this
user"); a fix is in work. From the next build these checks are run on that PC by a Claude Code session with VS Code,
not by hand. Before LX6 and LX7 note `powerprofilesctl get` and `pw-metadata -n settings | grep force`.

| # | Do this | Should happen |
|---|---------|---------------|
| LX1 | Play the song, wait 5 s, run "strdltn: Diagnostics" | "engine threads (process N):" lists the renderer with `Semi-Realtime A` at `SCHED_RR 8` and the main thread (the process's own name, tid = pid) at `SCHED_RR 7`, both "raised by strdltn" (with two songs playing, one block per renderer); then "performance check:" with `[ok] Kernel` (rt), `[ok] Audio thread: SCHED_RR 8`, `[ok] Main thread: SCHED_RR 7`, `[ok] RLIMIT_RTPRIO: 98`, `[ok] RLIMIT_NICE` (nice down to -11), `[ok] Groups` (realtime), the power profile and PipeWire's buffer. Paste the block if a line is wrong |
| LX2 | Same play: Output > strdltn | Two lines "audio thread: the audio thread T of process P was nice 0 (or what Chromium set), is SCHED_RR 8 now" and the main thread "is SCHED_RR 7 now"; in a terminal `chrt -p T` says SCHED_RR priority 8 |
| LX3 | First play in a new window, with the power profile power-saver | One notification: real-time is given, the sound breaks up more easily because the power profile is power-saver and PipeWire plays with a 512-frame buffer; Show details, Copy and Don't ask again. Copy puts the performance check on the clipboard. No second one in the same window |
| LX4 | Show details | The performance check (PC1's dialog) with `[wr] Power profile: power-saver` and `[wr] Sound server` (512 frames), each with its command and undo under it; buttons Copy, Power profile: performance, PipeWire buffer: 1024, strdltn latency: playback, and what each button does under the rows. No root commands (your account has real-time) |
| LX5 | Click Power profile: performance, then Undo in the message that follows | `powerprofilesctl get` says performance, then power-saver again; Output > strdltn has "linux: ran powerprofilesctl set performance" and the undo line |
| LX6 | Show details > PipeWire buffer: 1024; play; close the window without undoing; open it again | `pw-top` shows the graph at 1024; Diagnostics names "changed by strdltn on a click, not undone yet"; the new window asks once to Undo or Keep; Undo sets `clock.force-quantum` back to 0 |
| LX7 | Remove yourself from `realtime` and `audio` for a test user (or log in as another user without them), play, Show details, Copy commands, paste into a text file | `[ko] Audio thread` and `[ko] Main thread` with "Fix now" (`sudo chrt -r -p 8 <tid>`) and "Fix for good (Arch...)"; the text of Copy commands is sh: comment lines with what each does and its undo, then `sudo pacman -S --needed realtime-privileges`, `sudo gpasswd -a "$USER" realtime`, and rtkit's `sudo pacman -S --needed rtkit` |
| LX8 | Open the Welcome tab (strdltn: Open Welcome Screen) after a song played | "Optional setup" with a row "Linux performance: raised" ("ready" before any song) and its sentence, Details... opens the performance check; no other row (no downloads), and no "priority helper" or "TimeCritical" words anywhere on Linux |
| LX9 | `strdltn.engine.latency` at interactive, balanced, playback, then 0.05; after each, close the song's tab, open it, play, run "strdltn: Measure audio" with 64 bars | The report's "audio:" line names the latency hint and its base and output latency; say the numbers and whether the stutter changes by ear; `pw-top` shows Chrome's stream size for each |
| LX10 | Only if LX1 fails: Output > strdltn and Diagnostics | Output has "audio thread: 0 of 1 playing songs have a raised audio thread after 6 looks; scanned N processes of this user: R with --type=renderer, M of this VS Code (main process P), A of them with an audio thread ...; extension host /usr/lib/electron42/electron; /proc listed L entries, D pids, C cmdlines (K kernel threads), S statuses, U with own uid 1000, V ended during the walk, E read errors". D, S and U must not be 0; when a step came back empty the line says `first empty step: ...` before the counts: paste it. Diagnostics has the same scan under "engine threads" and `[ko] Audio thread: not found` with the `sudo sh -c '...'` one-liner whose `case` names `/usr/lib/electron42/electron`; run it and play: it prints "raised renderer ...". Paste the check (Copy) with `ps -o pid,ppid,args` of the renderers |

### Audio output buffer

On **Windows**, the beta .vsix, song `demo-vanilla.strudel`.

| # | Do this | Should happen |
|---|---------|---------|
| LT1 | Leave `strdltn.engine.latency` at its default, play, run "strdltn: Diagnostics" | The song's line says "latency hint interactive, base latency 10 ms, output latency ..." |
| LT2 | Set it to playback, play the open song again, run Diagnostics | Still the old hint, with "(playback from the next load of this page)"; close and open the tab, play: "latency hint playback" |
| LT3 | With playback, play a MIDI keyboard into a part (`midikeys`) | The notes come clearly later than with interactive; say if balanced is still fine to play along |
| LT4 | Set `strdltn.experimental.engineHost` to browser, latency playback, close the engine tab, play | The engine page's measure report ("strdltn: Measure audio") names "latency hint playback" |

### Visuals that give way to the sound

On the **slow Linux PC**, the newest beta .vsix, song `demo-vanilla.strudel` opened in the Strudel editor (the
webview), the Faders shown in the panel, `strdltn.engine.highPriority` off (or the raise not working, as found on
2026-12-04). By ear, and with "strdltn: Measure audio", 64 bars.

| # | Do this | Should happen |
|---|---------|---------------|
| VB1 | Play from the start, watch Output > strdltn | Within a few seconds of the first crackle one line "the audio output ran short (underruns): the visuals that follow the sound ... draw at 30 frames a second"; the scopes, piano rolls, Hydra and the Faders' meters and pump scopes move in visibly slower steps; the sound plays clean or nearly, about as with the native editor and the panel on Output |
| VB2 | Run "strdltn: Measure audio" during VB1, 64 bars | Underruns and long tasks far below the 30-48 a bar measured with beta6 from bar 20 on; paste the summary line |
| VB3 | Let it play on a fast PC (or with the helper working) for a minute | No such line in Output; the visuals and the Faders move as before |
| VB4 | On the slow PC, after VB1, stop and close everything but the native editor, play | After 20 s with no underrun a line "no underrun for 20 s: the visuals that follow the sound are back at ..." |
| VB5 | Faders shown, song playing on any PC | The activity LEDs in the strip heads still light with the notes, without the short fade they had |


### Arrangement and Session

| # | Do this | Should happen |
|---|---------|---------------|
| AR3 | In the Arrangement: Ctrl+wheel over the lanes, wheel, Shift+wheel, Fit, drag in the overview strip; turn Follow on while playing | Zooms around the pointer, scrolls, Fit shows the whole song, the overview drag scrolls; with Follow the view pages with the playhead |
| AR4 | Switch to a light theme with two songs open in Arrangement and Session modes; switch between them | Each tab keeps its own mode and song; text on light track colors stays readable |
| AR5 | Open `demo.strudel` in VS Code's text editor, click the Sections icon in the tab's title bar, pick DROP; then OUTRO from the Strudel editor | The tab switches to the Arrangement with DROP's first bar at the left (through the Strudel editor); playback does not move |
| AR6 | In the Arrangement press Tab, Ctrl+Alt+S, Ctrl+Alt+A; double-click a kick clip of `demo.strudel`, click Edit notes; double-click it again and press Escape; then Alt+Left and Alt+Right | Tab swaps Arrangement and Session, the keys show each. The double click opens a popup with the part's code highlighted, line numbers and Edit notes; Edit notes opens the step sequencer on that clip; Escape closes the popup; Back and Forward walk the history. Say if any key does something else on your machine |
| AR7 | New song `zz-clips.strudel` (`setcpm(120/4)`, `// @length 8`, `$bass: note("c2 eb2 g2 bb2").s("sawtooth")`, `$drums: s("bd*4, hh*8")`), setting `strdltn.arrangementStyle` left at "arrange". In the Arrangement: delete bars 3-4 of the bass (select, Delete); drag the right part two bars right; drag its edge; Ctrl+D on a clip | The delete writes `const bass = note("c2 eb2 g2 bb2").s("sawtooth")` on a line above and `$bass: arrange([2, bass], [2, silence], [4, bass])`, nothing else; each later gesture rewrites only the entries of that arrange, in whole bars; the part is never turned into `const BASS = {...}`. Ctrl+C and Ctrl+V on the plain part are refused with a message. Each is one Ctrl+Z, and the song sounds the same outside the edited bars |
| AR9 | New song: `stack(` / `  // kick` / `  s("bd*4"),` / `  // hats` / `  s("hh*8"),` / `).room(.3)` (no labels). Show the Arrangement and the Session | Two lanes and two Session columns named kick and hats, each one clip over the whole view (one section "Endless", 32 bars), the right quarter of the timeline fading out. M on the kick lane writes `.hush()` after `s("bd*4")` |
| AR10 | In AR9: delete bars 5-8 of kick; then drag the second kick clip one bar left | `const kick = s("bd*4")` goes above the `stack(`, the member becomes `arrange([4, kick], [4, silence], [24, kick])`, and the `// kick` comment stays above it; the song is now 32 bars with sections from it and no longer fades. The drag rewrites only the entries |
| AR11 | Corpus song `src/test/corpus/adapted-eefano-acertainbuzz.strudel` (copy it into the template): show the Arrangement, delete the first clip of the first lane | The shared `const song = "<...>/4"` changes (with its `/4`); both parts that pick by it move together; the array of clips is untouched |
| AR12 | Set `strdltn.arrangementStyle` to "mask" in the settings and repeat the first step of AR7 on a fresh copy of the song | The bass line gets `.mask("<1@2 0@2 1@4>")` at its end instead and nothing else changes; a drag rewrites only that mask string. Back to "arrange" for the other checks |

### Clip editors

| # | Do this | Should happen |
|---|---------|---------------|
| CE1 | New song with `$lead: note("c3 e3 g3 b3").s("sawtooth")`, Ctrl+Enter, open its piano roll (the notes button in the margin): click empty space, drag a note, drag its right edge, Delete one, drag a velocity stem, right-click a note three times | Each gesture rewrites the string at once and plays without a stop; one Ctrl+Z per gesture; the stem pales the note; right-clicks show a small triangle and write `?0.25`, `?`, `?0.75` |
| CE2 | Open the piano roll, then: click the code around it; open it and switch the tab to Session and back | The click outside closes it; a mode switch leaves it open |
| CE4 | New song with `$lead: note("g3 bb3 c4 b3").s("sawtooth")`, open its piano roll, click Scale, pick G, phrygian; Music Controls' Scale row: pick G phrygian, then `...` | The rows become degrees with names, the `b3` note is grey with its label, the sound is the same. Music Controls writes `const SCALE = "g:phrygian"`; `...` offers to make every scale follow it |
| CE5 | Open `demo.strudel`, play, open the step sequencer of `$kick` (Expand on its Drum Rack), click Follow | Groups `$kick`, `$snare`, `$clap`, `$hh`, `$hhr` in their colors, kick tinted; the clip tabs light Main, Build, Out as the song moves |

### Rack and Devices

| # | Do this | Should happen |
|---|---------|---------------|
| RK1 | Open `demo.strudel`, select every part, fold the kick, snare and clap Racks with the arrow in their heads; rest the pointer on a long call; click `duckattack(.2)` in kick's row; reload the window | Each folded Rack is one row: arrow, color dot, name, its code with dots in the part's color, cut with "..." at the right; a long call shows as `name(...)` with its code in the tooltip. The click unfolds kick and outlines the Duck card for a moment. After the reload snare and clap are still folded |
| RK2 | New song `zz-dist.strudel` with `$bass: note("c2 eb2 g2 bb1").s("sawtooth").dist(3).distvol(.6)`, Ctrl+Enter, select bass; turn Drive; click the type button in the Distort card's head and pick Diode, then Fold, then Chebyshev; then write `.distort("3:.5:diode")` instead | The curve sits left of the Drive and Volume knobs and gets steeper while Drive turns. The menu lists nine types with a few words each; each pick writes `.disttype("...")` (in place after the first), the curve changes and you hear each type. With the string form the button reads Diode, greyed |
| RK3 | Play `examples/11-fm1-synths.strudel`, select `$kick`; click the dark sd pad, click a cell of its row twice, click the sd pad again; Ctrl+Z; add pads until six or more rows; change the string to `bd:3*4` | The sd pad is heard and lights; the empty sd row keeps the height of the others; after the cell is cleared the row stays. Ctrl+Z brings the row back in one step. Past what fits the grid scrolls with a thin bar. With `bd:3*4` the bd pad is lit, no second bd pad |
| RK5 | Select `$lead` of a new song with `.lpf(800).lpq(4).room(.3)`; drag the filter curve's node, use the wheel on it, double-click it near 100 Hz; rest the pointer on a card title; turn knobs in the Rack, an OBERVAVE panel, a macro and an Euclid ring | The node follows the hand and writes once on release; the wheel changes Q; the double click adds a high-pass. A help card in VS Code's hover colors after half a second. Every knob turns the same way and every menu looks the same |
| RK7 | Float strdltn::Devices (window icon), drag its tab beside the song, click a clip's Expand in it, close the tab | It works as in the panel; Expand opens the clip editor over the song; closing the tab puts it back in the panel |
| RK8 | In `demo.strudel`, drag OBERVAVE from Browser > Plugins > FM-1 Synths onto the `$bass` line in the text editor; listen; Ctrl+Z | `.s("vibefm1:obervave")` is written, bass plays on OBERVAVE; Ctrl+Z puts it back |
| RK9 | Select `$kick` and `$bass` of `demo.strudel`; click M left of the kick Rack, S left of the bass Rack, then each again; then select every part and look at the right edge | Square M and S like the Rack head buttons, amber and blue when on, the Faders view shows the same. The Racks' scroll bar is at the very right with a small margin |

### Faders

| # | Do this | Should happen |
|---|---------|---------------|
| FD2 | In the Faders view: click Assign in the macro bar; right-click a fader, Modulate (LFO)...; store snapshot 1 | Assign reads Assigning M1 while on. The LFO popover's playhead moves with the song. The stored slot turns green |
| FD9 | Open AR9's song, show the Faders, unfold the stack group | The group strip shows "Bus room .3" under its fold button; the member strips are inside the group box |

### Editors

| # | Do this | Should happen |
|---|---------|---------------|
| ED1 | Look at the part tints in both editors in a dark and a light theme; set `strdltn.editor.partShading` to `box`, then `off` | The comments stay readable over the tint; box draws a bar in the text editor; off removes it |
| ED2 | Look at the M, S and clip buttons in the Strudel editor's margin | A small space between the color bar and M, and between the buttons |
| ED3 | In the Strudel editor rest the pointer on `lpf`; type `.lpf(`, then `800, `; type `.ro` | The hover card; the signature card with `frequency` bold, then nothing bold; the completion list with a help card beside it, in VS Code's colors |
| ED4 | Click a part's fold arrow in the Strudel editor's margin; Ctrl+Shift+[ and Ctrl+Shift+] in a part; Collapse all and Expand all in both editors | A part folds to a bar in its color with its name and line count, and opens again |

### One engine per song

Default engine (`strdltn.experimental.engineHost` = `webview`). OE1 is the maintainer's CE1 run of 2026-12-04 as it
was done.

| # | Do this | Should happen |
|---|---------|---------------|
| OE1 | New song, open it in the **Text** mode, paste `$lead: note("c3 e3 g3 b3").s("sawtooth")`, Ctrl+Enter; switch the tab to **Strudel** mode; open the piano roll (notes button in the margin), move a note, Ctrl+Enter; then Stop (title bar or the key) | The switch stops the stage (strdltn::Visuals shows one line of text). After Ctrl+Enter only the new edit is heard, never the old tune under it. Stop silences everything |
| OE2 | Play a song in Text mode; close its tab (and every other tab of that song) | The sound stops; Output > strdltn has `[engines] ...: its last tab closed, the stage stops` |
| OE3 | Open a song in the Strudel editor in one group and the same song as Text in another group (drag the tab, reopen with "Reopen Editor With..."); Ctrl+Enter in one, then Ctrl+Enter in the other | Only the last one played is heard; Output > strdltn has `[engines] ...: plays in the ... now, so it stops in the ...` |
| OE4 | Play two different songs in two tabs; press Stop in Music Controls | Both stop |
| OE5 | In Text mode look at a melody part and a drum part of `demo.strudel`; click Mute, Solo, then Piano roll / Step sequencer above a part | A CodeLens line above each part's first line: Mute, Solo and the clip editor. Mute and Solo write the label as the M and S buttons do; the clip editor switches the tab to the Strudel editor and opens the popup there |

### Browser and files

| # | Do this | Should happen |
|---|---------|---------------|
| BR2 | Right-click a song in Contents: Reveal in Explorer, Reveal in File Explorer, Copy path; then play it and Delete... | Each does what it says; Delete asks first, the song stops, its tab closes, the file is in the Recycle Bin |
| BR3 | Add `"strdltn.browser.folders": ["<a folder with a .strudel file>"]` to the workspace settings, add a new song there, then remove the setting | A group with the folder's name under Songs; the new song shows by itself; removing the setting takes the group away |
| BR5 | Command Palette > "strdltn: Clear firmware cache" | A question with the size; FM-1 Synths still lists the firmwares and their pictures come back |

### New Rack devices

Select the part in strdltn::Devices with the song playing; one new song with these parts is enough.

| # | Do this | Should happen |
|---|---------|---------------|
| RD1 | `$a: note("c3 e3").s("sawtooth").attack(.5).decay(.5).sustain(.5).release(.3)`; drag each corner of the Amp Envelope picture | The envelope left of the knobs; the top corner writes attack, the middle decay and sustain, the end release; you hear it |
| RD2 | `.lpf(sine.slow(4).range(300, 3000)).gain(perlin.range(.3, .7))` on a part | Those knobs are not dimmed: a band on the arc and a dot moving while it plays, labels `~ sine/4` and `~ perlin` |
| RD6 | Click the expand and collapse buttons (two boxes) in a Rack's head | Every card of that Rack opens or folds; expand also opens a folded Rack |
| RD7 | `examples/11-fm1-synths.strudel` with its pad muted (`_$pad`), play, select pad; unmute it | A dashed box "OBERVAVE / pad / not active: the part is muted" after the `s` card; unmuted, the OBERVAVE panel takes its place |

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
| PF2 | While the demo plays, switch the song tab to the Arrangement, then the Session, then back to the code | The music goes on without a gap. Back on the code, the highlight, the scopes and Hydra move at once, at the place the song is |
| PF3 | Stop the demo, wait 10 s, then: turn a knob of the OBERVAVE Rack; play a sound preview in the Browser; press Ctrl+Enter in the song | Each sounds at once, without a click. The firmware screen draws while the knob turns |
| PF4 | Play the demo with the Faders in the panel; close the panel for a few seconds, open it again; float the Faders into a tab, switch tabs away and back | The meters move again within a moment of every show. Pump levels, LFO playheads and the clock readout follow the song |
| PF5 | Show the Rack of `$acid` while the demo plays, scroll the Devices view, press Stop, play again | The filter curve and the scope card move while it plays; on Stop they go flat at once; on Play they move again |
| PF6 | Stop the demo, wait 10 s, Record for 5 s, then Render 4 cycles | Both make a file with sound; nothing waits for a click |
| PF7 | Open a second song, play both, Stop all, play the demo alone | Both play together; Stop all is silent; the demo plays alone with its visuals |
| PF8 | Play `examples/04-hydra-visuals.strudel`, Stop, Play | Hydra freezes on Stop and moves again on Play |
| PF9 | Native editor: open the demo with VS Code's text editor, play it with the stage in strdltn::Visuals, close the panel for 30 s, open it again | The music never stops or thins out while the panel is closed; the stage draws again when shown |
| PF12 | Play the demo with every view shown while the computer is busy (a big build, a game) | No gaps or crackle in the music |
| PF13 | Devices docked in a short bottom panel (about 156 px), play the demo, show the Rack of a part with a `sine.range` knob and a filter | The dots move, the spectrum and the scope card move, a firmware screen in the Rack in sight draws |
| PF14 | Select all parts in the code, scroll the column of Racks, then fold a Rack and open it again from its chain row | A Rack scrolled away stands still and moves again a moment after it comes back. Folded it shows only its row; opened, it marks the card |
| PF15 | Hold a Rack knob while typing in another part; scroll the OBERVAVE panel out of sight and back | The knob stays in the hand, no flicker. The screen stops, then goes on |
| PF16 | Faders shown with a song that has a ducker and `._scope()` on a part: play, Stop, click a peak number | The meters move smoothly, peaks update, clipping shows orange; on Stop the bars drop and the scope lines go flat within about 0.5 s; a click sets the peak to -Inf |
| PF17 | Resize the panel, fold and unfold a strip, open and close a group, drag a cable from a jack | The cable ends stay on their jacks; a dragged cable follows the pointer and swings; a duck cable flashes on the hits |
| PF18 | Switch between a dark and a light theme while the demo plays with the Faders shown | The meter ticks and colors and the scope lines follow within about 2 s |
| PF19 | Set `strdltn.visuals.frameRate` to 30, then 15, while the demo plays in the Strudel editor; then back to 60 | The scopes, piano rolls, the highlight and Hydra move at that rate (15 is visibly steppy); the music does not change. The change applies without reopening the song |
| PF20 | Play the demo and `examples/12-video.strudel` and watch the inline scopes, the `_pianoroll()` of `$acid` and the full-page painters through a section change and after a seek with Music Controls | Notes appear where they sound, none missing or doubled at a section change or after the seek; the highlight follows the code as before |
| PF21 | In the Strudel editor, press Enter above an existing part and at once click its M, then its fold arrow (or Ctrl+Shift+[); type a new part `$x: s("bd")` line by line | While typing, the M/S/C icons, the tint and the fold arrows stay on their parts' lines, the new empty line has none; M mutes the right part and the fold takes that part only. About a quarter second after the last key the new part gets its icons, tint and fold arrow |
| PF22 | Hide the panel with the Devices view, keep the song tab on the code, type in a part; then show the Devices view, and switch the song tab to the Arrangement | The Rack and the Arrangement show the edit at once: the new part or the changed call is there |
| PF23 | Record an automation lane, then type in another part of the song with the Arrangement shown | The lane stays drawn and does not flicker while typing; Music Controls keep their state |

### Audio measurement

On the **slower test PC**, with the beta .vsix installed in its own VS Code (no repo needed). Song:
`demo-vanilla.strudel` (attached to the beta release), from the start: the stress loop does not reproduce the stutter.
Method and how to report the numbers: "Measuring what is heard" in `doc/PERFORMANCE.md`.

| # | Do this | Should happen |
|---|---------|---------------|
| AM3 | Run "strdltn: Measure audio" with no song playing and a `.strudel` file in front | The song starts and is measured; with no song open a warning says to open one |
| AM4 | Press Cancel on the notification half way | The table comes back with the whole bars so far and says STOPPED EARLY |
| AM5 | Run "strdltn: Copy the audio probe for the browser". In upstream Strudel (strudel.cc or its `pnpm dev`) paste the song, open DevTools (F12) > Console, paste (type `allow pasting` if Chrome asks), press Play, type `strdltnAudio.start(32)` | The console prints the same table after about a minute; `copy(strdltnAudio.json())` copies the report. Paste both reports (ours and upstream's) into the issue |

### Music Controls and MIDI mapping

| # | Do this | Should happen |
|---|---------|---------------|
| MC2 | Close every song tab, play a sound preview in the Browser, click Stop in Music Controls | The preview stops |
| MC5 | With a MIDI controller: play `examples/11-fm1-synths.strudel`, click MIDI MAP, click the kick fader, turn a knob; click the same fader again and turn another knob; click a Rack knob, then another Rack knob before turning anything, then turn; click a fader, press Escape, turn a knob | Mapped faders and knobs get a purple outline. First: `.knob(cc)` on the kick line. Second: the fader gets the new CC (not removed). Rack: the second clicked knob gets the CC, no "No knob moved" message. After Escape nothing is written |
| MC7 | Open `examples/11-fm1-synths.strudel`, open the clip editor of `$bassline`, click Rec, play a few notes after the count-in, then click Stop in Music Controls; wait 3 s | The notes are written into the part and the song stays stopped |
| MC6 | With a MIDI keyboard plugged in, pick it in REC IN; close VS Code, unplug it, start again | REC IN lists All MIDI inputs, Computer keyboard and the port while plugged. Unplugged it shows All MIDI inputs, and a recording takes every input; plugged again the port comes back |

### Arrangement and Session

| # | Do this | Should happen |
|---|---------|---------------|
| AR1 | Open `examples/12-video.strudel`, Ctrl+Enter, listen to the end (about 6 min) | The demo's sections, then the acid techno and the melodic techno parts in the same key, each hand-off swept by the DJ filter, the word "silence" alone at the end |
| AR2 | While 12-video plays, show the Session (song tab title bar) and click the scene DROP; click a cell of perc in MELODIC | The scene blinks amber with a bars.beats countdown and the song jumps exactly on the next bar line, no beat cut. The cell blinks, then perc alone plays its MELODIC part in a loop |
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
| GT1 | Welcome tab: click "Start the guided tour" (or the palette: "strdltn: Start the guided tour"); follow the first section; in Browser > Reference > Tutorial look at the chapters | `tutorial/tour.strudel` opens with a bubble "Tour 1/23 - Sounds" pointing at `$drums`; Ctrl+Enter shows "Done." in green and the next step; finishing Sounds opens chapter 1 of the game with a toast, chapters 2 to 5 read locked |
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
while playing; these are by ear and by eye. Expected: the editor's inline `._scope()` and `._spectrum()` widgets show
"audio in the engine page" instead of a picture (the stage's full-page ones move).

| # | Do this | Should happen |
|---|---------|---------------|
| EP1 | Open `examples/02-acid-techno.strudel`, press Play in Music Controls, no click anywhere | A tab `strdltn engine` opens behind the song in the same group, the song stays in front with the focus; sound within about 2 s; the highlight and the bar counter move with the music |
| EP2 | While it plays, set `setcpm(132/4)` to `setcpm(140/4)`, Ctrl+Enter; then a typo, Ctrl+Enter | The tempo changes without a gap; on the typo the error shows in the editor and the music goes on |
| EP3 | Open `examples/01-chords-and-bass.strudel`, press Play | The first song stops, the second starts from its first bar |
| EP4 | Click the `strdltn engine` tab, look, go back to the song; open a file from the Explorer with one click | The page is black with Hydra or the painters while a song plays, and a status line at the bottom left. The page tab stays open (it is not a preview tab) |
| EP5 | Close the `strdltn engine` tab while a song plays, then press Play | The music stops when the tab closes and the song shows stopped; Play opens the page again and plays |
| EP6 | Play a song, run Developer: Reload Window | The music stops with the reload. After it, the restored `strdltn engine` tab says "ready" and Play plays in it (no second tab) |
| EP7 | Open a second VS Code window on another folder with the same setting; play a song in each | Each window opens its own page and plays its own song; Stop in one stops only that one |
| EP8 | Play `examples/09-midi-out.strudel` with a MIDI synth on its port | Each note sounds once, in time with the drums of the page (say how far off, if it is) |
| EP9 | Play `demo-vanilla.strudel` with the Faders shown on a slow PC (the one AT3 is for) and listen to bars 33-51 | No stutter. Output > strdltn has no "audio thread:" lines (the helper is not used) |
| EP10 | Set the setting back to `webview` while a song plays | The song stops; Play plays in the song tab as before |
| EP11 | Play `demo-vanilla.strudel`; in the Session view launch a clip of one part, then a scene; in the Arrangement click a bar of the ruler | The clip starts on the next bar line, in the sound and in the editor's highlight at once; the scene jumps on the next bar; the click moves the music and the bar counter there |
| EP12 | While it plays, drag a fader of the Faders view, turn a Rack knob, and turn a MIDI knob mapped to a slider | The sound follows the hand at once; the number in the code follows after the hand stops |
| EP13 | Play a song with `midin` or `.midiin('...')` and a MIDI keyboard, and one with `.midi()` to a synth | The keys sound once, from the page, with no click; the MIDI notes leave once, in time with the page's drums |
| EP14 | While a song plays, click a sound in the library (preview on), then turn the master limiter on and off (LIM in the Faders) | The preview sounds on the next beat without a click; the limiter is heard on loud songs |
| EP15 | Untick "Visuals in editor" under the search of the library view, then tick it again, with a song with Hydra playing (`examples/12-video.strudel`) | Off: the editor shows the code with no Hydra, no scopes and no highlight, at once, also in `webview` mode; the stage in the `strdltn engine` tab still draws. On again: everything is back. Settings shows `strdltn.visuals.inEditor` change with it |
| EP16 | In a VS Code older than 1.109, or a remote window (SSH, a container), set `strdltn.experimental.engineHost` to `browser` | One notification per window says which case it is and that songs play in their editors; "Open Settings" opens the setting. Songs play as before |
| EP23 | Code - OSS 1.138 on the Linux PC: set `strdltn.experimental.engineHost` to `browser`, open `examples/02-acid-techno.strudel`, press Play | Either the `strdltn engine` tab opens and plays (say so: the build has the integrated browser), or one notification says the build has no integrated browser (no "update" advice) or that the browser did not open the page, and the song plays in its editor after one more Play. Paste the `engine` lines of Output > strdltn |
| EP17 | Play `demo.strudel` to the FINAL DROP (or seek there in the Arrangement) | OBERVAVE plays in the drop; the Devices view lists it; its panel in the Rack shows its screen moving; turning one of its knobs changes the sound |
| EP18 | Play `zz-fwbox.strudel` (four firmware parts), then Stop and Play again | Every part sounds; after Stop no firmware drones on; Play starts them in time again |
| EP19 | With a song playing, show the Faders, then the Devices view with a Rack | The Faders' meters move with the sound of each part, with peaks, as in `webview` mode; the Rack's spectrum and scope move. Hide the panel: nothing is lost when it comes back |
| EP20 | Click the `strdltn engine` tab while a song plays; type in the song, move the cursor and select some text; play another song | The code of the song in front is over the visuals in the editor's theme and font; the notes light up with the sound; typing, the cursor and the selection follow within a moment; Ctrl+Enter flashes it, a typo shows its error at the bottom; the other song's code comes when it is in front |
| EP21 | On the stage: Ctrl and the wheel, `+` and `-`, then `c`; untick and tick "Code on stage" in the library view | The code grows and shrinks and keeps its size after a reload of the page; `c` hides it and the chip goes off (and `strdltn.stage.showCode` in Settings); the chip shows it again |
| EP22 | Move the `strdltn engine` tab to a new window (right click, Move into New Window) on a second screen | The code and the visuals play on there; the code follows the song in front of the main window |
| EP24 | Play `demo-vanilla.strudel`, press Record in Music Controls, play 30 s, press Record again | A `.rec-<time>.wav` and `.mp3` appear next to the song and sound as heard, with no gap or click where Record was pressed |
| EP25 | Press Render on `demo-vanilla.strudel` (its full length) and listen to the song meanwhile in another song tab | The notification says it renders; nothing is heard of the render; at the end `demo-vanilla.wav` and `.mp3` sound like the song, every part there, with the tail; the song shows stopped |
| EP26 | Start Record on one song, then press Play on another song | The first take ends there and its `.rec-...wav` is next to the first song; the second song plays |
| EP27 | Run Render to .mid on a song in browser mode | The `.mid` is written as in `webview` mode |
| EP28 | While a song plays, click the toggle between the Strudel editor and the text editor (title bar), twice | The music does not stop or jump back; the highlight and the bar counter go on from where they were |
| EP29 | Play `demo.strudel` to the FINAL DROP, then play another song, then `demo.strudel` again | The Devices view lists OBERVAVE for demo only while demo plays, and at once after demo takes the page back |
| EP30 | While a song plays in the page, run `strdltn: Performance check` | Audio thread `[ok]` Realtime AudioWorklet thread with its priority, in the engine page; Main thread `[in]` Normal; Engine output buffer and Underruns with numbers from the page |

### Sample prefetch

Target: **desktop VS Code, F5**, user setting `strdltn.experimental.samplePrefetch` on. A tryout: the numbers are in
`doc/PERFORMANCE.md` ("Render-ahead and sample prefetch"). The first bars after Play can still miss a sample: the
first look comes with the first bar.

| # | Do this | Should happen |
|---|---------|---------------|
| SP1 | Open a song whose sounds were not played in this tab yet (a fresh tab), play it on the slow PC and listen to the bars where new sounds come in | The first hit of each new sound is there. Output > strdltn has fewer or no `still loading` and `took too long` lines than with the setting off, and on Stop one line `sample prefetch: N fetched, ...` |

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

## Covered by tests

These ids of the earlier list are asserted by `pnpm test:vscode` or by unit tests; the parts of them that need a
person are folded into the checks above. A FAIL in the integration test's table names the id.

A1, A2, A4 to A7, A9 to A12, B1 to B4, B6, B7, B9 to B13, B15, B16, C1 to C6, C8 to C11, C13, C14, D1, F3, F5 to F7,
G6, M5-1, M5-8 to M5-12, N6, P1 to P3, P5 to P14, P20 to P22, R1, R2, R4 to R10, S2, S4 to S8, T1 to T8, T11,
U1 to U3, U5, U7, U9, U10, W2, W4, W6, W9, W13, W16, W17, X1, X3 to X6, X8, X9, X12 to X14, X16 to X22, X24, X28,
X30, X32 to X35, X37 to X41, X43, X44.
