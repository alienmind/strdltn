# Performance: CPU, memory and stutters

What strdltn costs while a song plays, where the cost comes from, and the list of changes that lower it,
ranked. Measured on 2026-12-02 on the branch `feature/arrangement` (build `v0.7.0-beta1-7-ga834674`), with
the released 0.6.1 and stock strudel.cc measured beside it. The changes are being built in waves on
`feature/arrangement`, each measured on top of the ones before ("Built, measured in combination"); what is not
built yet exists as an experiment on a local branch (see "Branches").

The order of importance, set by the maintainer: first no stutters in the music, then CPU, then memory.

## Summary

Status on 2026-12-04, after the work of 2026-12-02 to 2026-12-04. The sections below hold every number.

**The cause of the stutters.** A VS Code webview is an iframe, and Chromium gives the audio thread of an iframe a
display priority instead of real time. On 4 cores that gave about 600 underruns in 64 bars of `demo-vanilla.strudel`,
on 2 cores 3780; the same song in a top-level page gave 5. Drawing, meters and our wrappers add load, but they were not
the cause ("Audio thread in a webview").

**Applied, in 0.8.0:**

| Change | Effect, measured |
|---|---|
| Priority helper on Windows (`strdltn.engine.highPriority`, default on): raises the audio thread to TimeCritical and the page's main thread to Highest | 4 cores: about 600 underruns -> 0. 2 cores: 0-10 underruns, 3-20 dropped slots |
| Scheduler tick every 25 ms (S3) | Back on top of the helper: 0 underruns, 3-12 dropped slots on 2 cores |
| Drawing only what is seen and only while it plays: no drawing under the Arrangement and Session, stop on Stop, streams only to views in sight, Rack and Faders draw what is in sight, frame-rate setting, shared pattern queries, canvas sizes (C1-C10) | Song tab 188 -> 159 points of a core, Arrangement 201 -> 101, stopped 67 -> 3 |
| Firmware pictures reach the views at most every 2 s | Removed 25-40 points of VS Code's main process in the first minutes of a fresh profile |
| "Visuals in editor" switch (`strdltn.visuals.inEditor`) | Off: about 112% CPU against 170% on 2 cores with the engine page |
| Linux performance helper: raises both threads within the user's limits, proposes the power profile and a larger PipeWire buffer | Slower hardware, beta7: raises the audio thread to SCHED_RR 8 and the main thread to SCHED_RR 7. 64 bars with the Faders: 45-53 glitch bars and about 1200 underruns, against 58-60 and 1574-1728 with it off. It helps, it does not fix that PC ("Slower hardware, beta7") |
| Output buffer setting (`strdltn.engine.latency`, default `interactive`) | On Windows no hint helped a starved audio thread. On slower hardware `playback` gave fewer glitch bars (33-38 against 45-53) but twice the underruns and four times the time lost to them |
| The visuals and meters that follow the sound step down on output underruns in the song's webview too, the Faders with them; the Faders' LEDs without transitions; cables can be hidden | 2 E-cores, helper off, Faders shown: 4282-4684 underruns -> 817-1820, CPU 164-181 -> 132-148 ("Faders and the visuals that follow the sound") |
| Experimental engine page in VS Code's integrated browser (`strdltn.experimental.engineHost`) | Real-time audio thread with no helper. 2 cores: 0 underruns, 18 dropped slots with meters, 1-7 without. Slower hardware, beta7: 0 underruns and 0-2 glitch bars of 64 in every variant, against 33-60 in the song's webview |

**Tried and discarded**, with the reason:

| Idea | Why not |
|---|---|
| Raising the renderer's process class from outside | Worse: 307-517 underruns |
| PowerShell or a C program to raise priority | Not runnable on a locked-down PC; replaced by a Node addon in the extension |
| Highlight throttling, one shared animation frame, meters at 10 Hz in the webview, Hydra upload every other frame | Within the noise |
| Pixel ratio 1 for the whole page | Blurry widgets; the invisible part kept as C8 |
| A cap on open Racks, the Faders page dropped while hidden (M1, M2) | 25-50 MB, within the noise |
| A scheduler clock in a Web Worker | Notes still wait for the main thread (spike E4) |
| Catching up late scheduler ticks in the engine page | Turned dropped slots into skipped notes |
| WebMIDI inside VS Code | Refused in a webview and in the integrated browser |
| Swap in GPU memory, as proposed for an 8 GB NUC | Intel graphics share system RAM and have no CUDA; swap breaks audio anyway |

**Beta7 measured on Windows (2026-12-04):** on 2 E-cores the webview with the helper underran once in 64 bars and
dropped no slots (about 900 underruns without the helper); the engine page never underran but dropped 13-37 slots, for
about 10 points of a core less and 150-250 MB more. Unpinned both are clean ("Beta7 on Windows: webview against the
engine page").

**Where it stands.** Fine on 4 cores or more with the helper. On 2 slow cores it plays with a few dropped slots. Below
that, as on slower hardware, the limit is CPU time: strudel.cc breaks there too. Memory is about 2-2.3 GB for VS
Code with a song and every view, most of it VS Code's.

**Next:** the governor watching dropped slots too (for the engine page), the engine page as the default in 0.9.0, the
engine replacement with every voice in one worklet (0.10.0), and the two requests to upstream (scheduler options, a
sample cache that can be freed).

## Machines that reported problems

What is known of each machine where a song broke up, so a fix can be judged against the machines that need it.

| Machine | Reported by | Hardware | Software | What happened |
|---|---|---|---|---|
| Intel NUC | The user who first reported the stutters | 8 GB RAM; CPU and OS not reported. A NUC has Intel integrated graphics, no NVIDIA GPU | Not reported | Songs stutter; the user names the 8 GB as the limit |
| Slower hardware with Windows | The maintainer | Not recorded here | Windows, no scripts allowed, only an installed `.vsix` | Stutters at bars 47-51 of `demo-vanilla.strudel`; target of the audio helper (checks AT1-AT6) |
| Linux laptop | The maintainer, 2026-12-04 | i7-8550U (4 cores, 8 threads, 15 W), 15 GB RAM, UHD 620 | CachyOS, kernel `cachyos-rt-bore`, PipeWire 1.6, Code OSS 1.138 on electron42 | Collapses a few bars in, also on strudel.cc; the power profile, raised threads and a bigger PipeWire buffer each helped, by ear (`doc/TODO.md`, "The audio helper on Linux and macOS") |

The machine most numbers here come from is the maintainer's development PC: Intel Core Ultra 7 258V (cores 0-3
performance, 4-7 efficient; "2 E-cores" is the mask `C0`), Windows 11, sound through a Behringer UMC404HD USB
interface whose driver also offers ASIO. Chromium does not use ASIO: it plays through the Windows audio engine in
shared mode (WASAPI), so the ASIO buffer setting does not reach it, and the AudioContext reported 10 ms base and
40-48 ms output latency there. The slow Linux laptop plays through its internal Intel sound card with PipeWire.
`playbackStats` counts the underruns of Chromium's own renderer, which is where the measured breaks are on both
machines (PipeWire showed no errors for the Linux stream), so the sound card should not change those numbers
(expected). A glitch inside a USB device or its driver would be heard and not counted.

On memory for the NUC: VS Code with a song playing and every view open took about 2.0-2.3 GB here, the strudel.cc
tab about 430 MB. 8 GB holds that with room, as long as the rest of the machine leaves it. Swap is the danger: a page
of the audio thread or the scheduler that has to come back from disk breaks the music, so on that machine the
fix is less memory in use, not faster swap. The user's idea of swap in GPU memory compressed with CUDA does not fit
it: CUDA needs an NVIDIA GPU, and on Intel graphics the GPU's memory is the same system RAM, so it adds no space.
The working form of the idea exists already: compressed swap in RAM (zram or zswap on Linux, memory compression on
Windows 10 and 11). Expected, not measured on that machine; its CPU is the first thing to learn.

## How it was measured

- Machine: Intel Core Ultra 7 258V, 8 logical cores, 31.5 GB, Windows 11. VS Code 1.148.0 (Electron 43.8.10,
  Chrome 150). Window 1920x1200 physical pixels at display scale 2.
- Song: `src/test/workspace/demo.strudel`, played from the FINAL DROP (cycle 74): most parts, the OBERVAVE
  firmware, Hydra with `feedStrudel`, 9 inline scopes, 3 inline pianorolls.
- Every number is the median of 3 launches of a fresh VS Code, a 20 s window each, unless a run count is
  given. "CPU" is percent of one core, summed over all processes of that VS Code (100 = one core busy).
  Memory is private bytes.
- The harness is `.strdltn/tmp/perf/` on the maintainer's disk (gitignored, not in the repo): `measure.mjs`
  starts VS Code as the integration test does, reads CPU time per process from the OS and counters from each
  page through DevTools. `README.md` there explains it, `BASELINE.md` has the full baseline tables.
- Noise: several experiments were measured on the same machine during the same hours, one at a time behind a
  lock, but builds and other agents ran in between. The machine was 200-490% busy in most windows. A
  difference under about 10% of a value means nothing. Each experiment was compared with a base run made in
  the same hours, and those base runs agree with the first baseline within 3%.
- A fault of the harness, found during the work: Chromium's `--mute-audio` makes a HIDDEN engine page count as
  silent. Its timers then run once a second and its process gets the Windows priority class Idle, so the
  scheduler skips about 80% of the song. Visible pages are not affected. Numbers for hidden engine pages in
  this file come from runs without `--mute-audio`, muted at the Windows mixer instead. The integration test
  has the same flag: its hidden-stage steps do not play the whole song.

## Built, measured in combination

Each wave is measured with the same fixed set, one measurement at a time on a machine left alone, unmuted (the
window muted at the Windows mixer, so hidden pages are not throttled), the full demo seeked to the final drop, 3
runs per scenario, medians with min-max. VS Code 1.149. `w0` is `feature/arrangement` before the waves, with only
the stutter probe added; it replaces the study's baseline. The harness is `.strdltn/tmp/perf/waves/` (`measure-wave.sh`,
`table.mjs`). A difference under 10% is noise.

| Wave | What | Built |
|---|---|---|
| w0 | The stutter probe on the test hook | 2026-12-02 |
| w1 | C1 no drawing under the Arrangement and the Session, C2 Stop stops everything, C3 streams only to a view in sight, C10 meter taps only while read | 2026-12-02 |
| w2 | S1 the engine's renderer at High priority (setting `strdltn.engine.highPriority`, default on, off after the listening round), S3 the scheduler woken every 25 ms | 2026-12-03 |
| w3 | C6 the Rack draws only what is in sight (dots, spectrum at 10 a second, firmware screens), a folded Rack builds only its head, a Rack with the same cards keeps its drawing; C7 the Faders draw meters, cables and scopes only on change | 2026-12-03 |
| w4a | C4 a frame-rate cap for painters, highlight and Hydra (setting `strdltn.visuals.frameRate`, 60, 30 or 15, default 60), C8 the full-page canvas at pixel ratio 1 | 2026-12-03 |
| w4b | C5 painters and highlight query the pattern a quarter cycle ahead (`AheadQuery`), not on every frame | 2026-12-03 |
| w5 | C9 one acorn tree and one chain model per song text; the Arrangement, the Rack and Devices read an edit only while shown; automation lanes, gutter icons and part blocks read after a pause in typing | 2026-12-03 |

Total CPU, percent of one core:

| Scenario | w0 | w1 | w2 | w3 | w4a | w4b | w5 |
|---|---|---|---|---|---|---|---|
| Song tab | 187 (186-192) | 158 (158-159) | 159 (154-159) | 159 (153-166) | 142 (141-143) | 103 (102-110) | 105 (103-107) |
| Faders shown | 228 (219-233) | 222 (220-222) | 230 (209-232) | 188 (187-191) | 181 (179-182) | 139 (139-139) | 134 (125-137) |
| ... the Faders page | 36 | 34 | 37 | 20 | 21 | 20 | 20 |
| Rack, 1 part | 210 (205-213) | 168 (159-176) | 168 (159-176) | 156 (142-156) | 148 (145-154) | 107 (105-113) | 105 (102-111) |
| Rack, all 11 parts | 300 (293-305) | 325 (298-338) | 344 (280-353) | 156 (155-199) | 151 (145-153) | 125 (116-156) | 127 (107-147) |
| Rack, all parts, stopped | 154 | 8 | 30 (9-30) | 6 (5-9) | 5 (4-7) | 6 (3-7) | 7 (4-9) |
| Rack, all parts, typing | 114 | 41 | 55 (43-63) | 24 (23-27) | 24 (24-26) | 25 (24-26) | 15 (14-17) |
| Arrangement | 194 (190-202) | 77 (76-83) | 79 (76-89) | 85 (80-90) | 77 (74-81) | 82 (76-87) | 75 (74-81) |
| Session | 209 (206-209) | 90 (89-92) | 93 (90-94) | 97 (92-99) | 97 (92-101) | 91 (90-105) | 94 (89-104) |
| Stage (native editor) | 178 (177-191) | 149 (146-191) | 145 (144-147) | 147 (144-150) | 136 (131-141) | 99 (91-102) | 95 (92-101) |
| Everything shown | 251 (238-253) | 234 (228-236) | 239 (228-246) | 194 (183-202) | 195 (185-201) | 146 (143-164) | 159 (148-172) |
| Views opened, then hidden | 206 (199-209) | 158 (151-159) | 163 (159-163) | 160 (155-163) | 137 (135-143) | 102 (91-113) | 101 (98-102) |
| Stopped after a play | 68 (64-94) | 3 (3-3) | 3 (2-3) | 3 (2-3) | 3 (3-3) | 3 (3-4) | 3 (3-3) |
| Typing, stopped | 45 (38-46) | 25 (25-28) | 28 (27-32) | 25 (23-27) | 25 (24-26) | 23 (23-25) | 14 (14-16) |
| Typing, playing | 269 (265-273) | 262 (261-264) | 270 (252-272) | 219 (216-225) | 214 (211-220) | 170 (170-172) | 165 (155-169) |
| Vanilla demo, visible / hidden / stopped (strudel.cc: 128 / 36 / 14.5) | 196 / 85 / 70 | 153 / 50 / 3 | 157 / 54 / 2 | 149 / 52 / 2 | 139 / 52 / 3 | 104 / 54 / 3 | 101 / 51 / 3 |
| Memory MB, song tab / everything | 1955 / 2270 | 1851 / 2206 | 1842 / 2207 | 1834 / 2179 | 1790 / 2219 | 1779 / 2231 | 1809 / 2207 |

Stutters, the stutter set (everything shown, typing 5 edits a second, the first window dropped as warm-up):

| | w0 | w1 | w2, S1 on (2 launches) | w2, S1 off (2 launches) | w3, S1 on / off | w4a | w4b | w5 |
|---|---|---|---|---|---|---|---|---|
| Dropped slots, no load, 3 windows | 12, 21, 8; worst gap 658 ms; 8 underruns | 0, 0, 0; worst 200 ms; 0 | 0, 0, 0 and 0, 0, 0; worst 142 ms; 0 | 9, 20, 12 and 7, 6, 5; worst 789 ms; 36 | 0, 0, 0; worst 180 ms / 4, 3, 5; 429 ms; 19 underruns | 0, 0, 0; worst 158 ms; 0 | 0, 0, 0; worst 133 ms; 0 | 0, 0, 0; worst 110 ms; 0 |
| Dropped slots, 8 busy cores, 3 windows | 78, 19, 113; worst gap 9.1 s; 1 underrun | 5, 2, 2; worst 426 ms; 0 | 0, 0, 0 and 0, 0, 0; worst 142 ms; 0 | 41-77 a window, about 40 slots played in 25 s; worst 7.8 s | 0, 0, 0; worst 170 ms / 106, 92, 68; worst 10.4 s | 0, 0, 0; worst 196 ms; 0 | 0, 0, 0; worst 157 ms; 0 | 0, 0, 0; worst 104 ms; 0 |

What held: Stop now costs 3 (was 68; strudel.cc stopped 14.5), the Arrangement and the Session lost 60%, the
song tab 15%, hidden views 23%, the Rack stopped and typing 95% and 64%, and the stutter set no longer drops a slot
on an unloaded machine. Not changed: everything shown and typing while playing (all views read their streams
there), the Faders on screen (C7 is for that). The Rack with all 11 parts reads 325 against 300, within the spread of
both: no change, and C6 is for that. The machine was 156-486% busy in the main sets (the maintainer's own VS Code
and other sessions ran), so single scenarios are noisy.

Wave 2: no CPU change, as expected (S1 and S3 do not lower the load, they protect the sound); the Rack with all
parts, stopped (30, range 9-30) and typing (55) read higher than w1 inside a wide spread, to look at again in w3.
The stutter set under load is not stable from one launch to the next: the page either keeps up (about 780 slots a
window) or nearly stops (about 40), and w0 stopped where w1 kept up. So S1 was measured on and off in 2 launches each
of the same build: on, no slot dropped in any of the 14 windows and the worst gap 142 ms; off, the page stopped under
load in both launches. A first version of S1 listed the processes on every state report and made the song stutter
by itself, and its detection once raised the wrong renderer; both are fixed (`doc/DRAWER_OF_FAILED_IDEAS.md`).

Wave 3 held what the study promised for the two views: the Rack with all 11 parts 344 -> 156 (the study: 372 -> 186),
stopped 30 -> 6, typing 55 -> 24; the Faders on screen 230 -> 188 and the Faders page 37 -> 20 (the study: 224 -> 178,
page 19); everything shown 239 -> 194; typing while playing 270 -> 219. The Rack of one part, playing, 168 -> 156.
The song tab, the Arrangement and the stage do not change (no Rack or Faders shown there); the Arrangement and the
Session read 6-8% above w2, inside the noise. The stutter set again dropped no slot with S1 on and stopped under load
with it off.

Wave 4, at the default of 60 frames a second: C5 is the largest single gain of the round. The song tab 142 -> 103,
the stage 136 -> 99, everything shown 195 -> 146, typing while playing 214 -> 170, the Faders on screen 181 -> 139, the
Rack of one part 148 -> 107, hidden views 137 -> 102, the vanilla demo 139 -> 104 (strudel.cc: 128). C4 and C8 alone
(w4a at 60) took 5-15% off the song tab, the stage and hidden views, near the noise; their part is the pixel ratio,
since at 60 the cap does nothing. The Arrangement and the Session do not draw (C1) and do not change. C5 changes no
picture we could see in the doc screenshot; the check against seeks and section changes is PF20 in
`doc/PENDING-TESTING.md`. No slot was dropped in the stutter set with or without load.

The frame-rate setting at 30 (`STRDLTN_PERF_SETTINGS`, sets `main30` and `vanilla30`), total CPU:

| Scenario | w4a at 60 | w4a at 30 | w4b at 60 | w4b at 30 |
|---|---|---|---|---|
| Song tab | 142 | 116 (111-120) | 103 | 94 (93-111) |
| Stage | 136 | 117 (106-118) | 99 | 96 (91-101) |
| Everything shown | 195 | 166 (156-182) | 146 | 147 (143-149) |
| Typing, playing | 214 | 196 (194-200) | 170 | 169 (159-180) |
| Vanilla demo, visible | 139 | 113 (103-158) | 104 | 93 (92-125) |

With C5 the cap at 30 saves 0-11 points: most of a frame's cost was the queries, and those no longer grow with the
frame rate. The setting stays for slow machines and for Hydra, which draws every frame it is given.

Wave 5 is for typing: typing with the song stopped 23 -> 14, and with the Rack of all parts open 25 -> 15. Typing
while playing (170 -> 165) and the other scenarios do not change beyond the noise; everything shown reads 159
against 146, inside the spread of both runs (143-164 and 148-172). No slot was dropped in the stutter set.

### Listening round on slower hardware

On 2026-12-03 the maintainer played demo-vanilla.strudel with the song tab and the Faders shown on a second, slower
PC, one build per wave (releases v0.7.0-beta1 to beta8, each with the same song). By ear, up to the first stutter:
0.6.1 stutters at about bar 30; the 0.8.0 features before the waves (w0) play to bar 25 with slower Faders graphs;
from w1 on every build stutters at bar 25, w3 worst, w4 better, w5 as w1. Upstream Strudel (the source of
`@strudel/repl` 1.3.0, run with `pnpm dev` in a browser) played the same song clean past bar 40 on that PC.

So the song fits the machine and the stutter is what VS Code and our views add on top. The harness measured the
opposite for the waves (fewer dropped slots, less CPU) because it counted scheduler slots and CPU on a fast PC, not
what is heard. Taken from it: S1 off by default and S3 removed (`doc/DRAWER_OF_FAILED_IDEAS.md`). C1, C5 and C7
stay: they carry the largest measured CPU gains, and nothing heard points at them alone. The next harness measures
note lateness at the audio output and underruns, against upstream in the same Chromium, on slower hardware, with the
8 bar loop `src/test/stress/stress-25-50.strudel`.

The stress loop did not reproduce it: beta10 played it on slower hardware with 3 output underruns (30 ms) and no stutter
by ear, while the full demo on the same build had 67 underruns, clustered where sections change (bars 16, 25, 49-51).
The loop runs at one load all the time; the stutter comes with the jumps. The loop is kept for functional checks only.

### Audio thread in a webview

Found on 2026-12-03 by bisecting with the audio probe on the fast PC (Core Ultra 7 258V, 8 cores). One song,
`demo-vanilla.strudel`, never edited, 64 bars from the start, every run audible on the speakers. The fast PC plays it
clean, so the processes were pinned to fewer cores (`start /affinity`) until a difference showed. Underruns are the
output underruns of `AudioContext.playbackStats`; dropped slots are scheduler slots that came too late.

| Run | Cores | Underruns (time) | Dropped slots | Notes not started | Long tasks |
|---|---|---|---|---|---|
| strudel.cc, top-level Chrome tab | 8 | 0-2 (0-20 ms), 3 runs | 0 | 0-5 | 0 |
| strdltn, Faders shown | 8 | 1-3 (10-26 ms), 3 runs | 0 | 0-6 | 0-6 |
| strudel.cc, top-level tab | 2 | 5 (49 ms) | 25 | 10 | 69 |
| strudel.cc inside an iframe, same Chrome | 2 | 415 (4.2 s), bars 45-51 the worst | 26 | 7 | 11 |
| strdltn | 2 | 3780 (39 s), every bar | 1011 | 294 | 561 |
| strdltn | 4 | 603 (6.0 s) | 221 | 61 | 287 |
| strdltn, process at High (`strdltn.engine.highPriority`) | 4 | 382 (3.9 s) | 279 | 103 | 287 |
| strdltn, audio thread raised | 4 | 4 (40 ms) | 252 | 74 | 289 |
| strdltn, audio and main thread raised (PowerShell) | 4 | 10 (98 ms), 7 of them in bars 6-8 | 17 | 15 | 34 |
| strdltn, audio and main thread raised (the audio helper, as shipped) | 4 | 0 | 0 | 13 | 22 |

"Notes not started" are superdough's skips. In the last row they are one every second bar in bars 6-26: the first
play of each vocal phrase while its file still loads, as on strudel.cc (0-5 there, with the files already cached).

What it says:

- The cost is not our page: strudel.cc itself breaks up the same way once it is framed. Chromium gives the audio thread
  real-time priority only in a top-level page (`doc/ARCHITECTURE.md` "Audio thread of the engine"). Read per thread:
  strudel.cc's audio thread at TimeCritical (15) in a tab, AboveNormal (9) in an iframe and in our webview.
- CPU is not the gap: over 60 s at 8 cores, strudel.cc took 131% of a core (page 107, GPU 22) and strdltn 165% (the
  engine page 81, GPU 46, the workbench and other views 38). Memory: about 0.9 GB against 1.95 GB, as before.
- Raising the whole process (`strdltn.engine.highPriority`) helps little: it found the page only at about bar 38, and
  the drop at bars 48-49 still had 51 underruns after. Raising the threads themselves removes the underruns; the main
  thread as well removes the dropped slots, which come from the scheduler starving behind the other pages.
- The last row runs inside the extension host, 1 s after Play, so even the first bars are covered. The PowerShell
  version (one row up) needed 3-5 s to start, and a locked-down machine may block it; it was not shipped.
- Not measured yet: slower hardware with the helper, macOS and Linux.

### Engine page in the integrated browser

The other way to a real-time audio thread (`strdltn.experimental.engineHost` = `browser`, "Engine page" in
`doc/ARCHITECTURE.md`). Stage 1, measured on 2026-12-04: on 2 E-cores 0 underruns in 3 runs but 302-355 dropped slots
and 219-280 skipped notes, where the webview with the helper had 0 underruns and 3 dropped slots in the same hour;
unpinned 0 of everything. The page also costs about 400 MB more.

Stage 2 looked for the cause, measured the same day: VS Code 1.149.0 from `.vscode-test/`, Core Ultra 7 258V, VS Code
pinned to `C0` (`0xC0`, 2 E-cores) with `start /affinity`, the audio step of the integration test as the gauge (64 bars
of `.strdltn/demo-vanilla.strudel`, the Faders shown). CPU is percent of one core and private MB of every process of
that VS Code, a 15 s window about 60 s after the window opened (after the settle, below, 60 s after it), read by a
sampler that is not pinned. Per thread: `GetThreadDescription` on the same two samples.

How it was measured, and two things that made the numbers wrong:

- Not with `--mute-audio`: Chromium then swaps the output for a fake one, and the scheduler, which runs on the audio
  clock, dropped 1839 slots in 64 bars (about 32 of 36 a bar), at 128 percent of CPU. The runs below were muted at the
  Windows mixer instead (each audio session of the test VS Code at volume 0 and muted, by a scratch script that looks
  every 20 ms), which leaves the device and its clock as they are, like the "unmuted and muted at the Windows mixer" runs
  of spike E1. Nothing was played on the speakers.
- A test window starts with a fresh profile, and in its first minutes the extension downloads the firmware hub's
  pictures. Each picture made the Browser post its whole list (about 2000 rows) to its page: VS Code's main process took
  25-40 percent of a core and the workbench renderer about 30 for the whole song in `browser` mode (found by profiling
  the main process, the workbench and the extension host). That was the "main process at 40 percent, not explained" of
  stage 1. With a wait of 90 s before Play (`STRDLTN_AUDIO_WAIT=90`) it is gone. The pictures now reach the views at
  most every 2 s (`src/extension/previews.ts`). Why the downloads lasted longer in `browser` mode than in `webview`
  mode (where the main process was at 2-3 percent after 60 s) was not found.

| Run | Underruns | Dropped slots | Skipped notes | Note lead p50 ms | CPU % | Private MB |
|---|---|---|---|---|---|---|
| Stage 1, no settle | 0 | 362 | 168 | 258 | 192 | 2845 |
| Silent webview follows the page's clock, no settle | 0, 0, 0 | 557, 616, 647 | 252, 282, 263 | 223-234 | 175-193 | 2641-2874 |
| The same, "Visuals in editor" off, no settle | 0 | 366 | 163 | 242 | 181 | 2727 |
| Stage 1, settled | 0, 0 | 22, 42 | 17, 21 | 286-292 | 148, 176 | 2222, 2287 |
| Silent webview follows the page's clock, settled | 0, 0 | 31, 74 | 2, 27 | 279-291 | 157, 145 | 2245, 2309 |
| + catch-up of late ticks (0.5 s), settled | 0 | 9 | 93 | 286 | 163 | 2288 |
| + lead of 0.1 s, settled | 0 | 1 | 0 | 394 | 155 | 2294 |
| + lead 0.1 s and catch-up 0.5 s, settled | 0, 0 | 0, 0 | 0, 1 | 394, 400 | 168, 169 | 2287, 2339 |
| + lead 0.1 s and catch-up 0.5 s, no settle | 0 | 264 | 997 | 302 | 179 | 2622 |
| `webview` with the helper (reference), settled | 3 | 2 | 9 | 287 | 182 | 2122 |
| `webview` with the helper, no settle | 0, 0 | 12, 15 | 10, 10 | 283-291 | 182, 187 | 2052, 2113 |

What it says:

- The fresh profile's downloads were most of the gap. Settled, stage 1 already dropped 22-42 slots, not 300.
- The silent webview following the page's clock (no scheduler of its own) gained nothing measurable on 2 cores; the
  page's main thread was at 8-16 percent either way. It stays: it is what makes a launch land on the same bar in the
  sound and in the editor, and MIDI leave once.
- The lead is what helped: the page's scheduler runs 0.1 s ahead of the audio clock (`src/engine/pageClock.ts`), so each
  note is queued 0.1 s earlier (lead p50 290 -> 394 ms) and an edit is heard 0.1 s later. Why it also removes the dropped
  slots is not understood: by the code of zyklus a slot is dropped when its tick comes after its time, whatever the
  lead.
- The catch-up (late ticks run again at earlier times) turned dropped slots into notes that came too late and were
  skipped, and under the downloads it made it worse (997 skipped). Dropped.
- "Visuals in editor" off: one run, inside the spread of the others (the demo has no Hydra; its painters are light).

At the end of stage 2, same session, settled, the build with the lead as its default:

| Run | Cores | Underruns | Dropped slots | Skipped notes | CPU % | Private MB |
|---|---|---|---|---|---|---|
| `browser` | `C0` | 0, 0, 0 | 16, 10, 5 | 4, 1, 0 | 171, 170, 169 | 2302, 2223, 2312 |
| `browser`, "Visuals in editor" off | `C0` | 0 | 0 | 0 | 112 | 2162 |
| `browser` | all | 0 | 16 | 3 | 186 | 2323 |
| `webview` with the helper (reference) | `C0` | 4 | 18 | 9 | 189 | 2102 |

On 2 E-cores the page now does as well as the webview with the helper: no underrun where the reference had 4, fewer
skipped notes, dropped slots in the same range, about 20 points of a core less, and about 150 MB more. "Visuals in
editor" off saves about 58 points of a core on this song (the highlight and the painters of the song tab) and dropped
nothing. Unpinned the page dropped 16 slots in one run, where stage 1 had 0: one run, not explained (the machine was
in use).

Stage 3, measured on 2026-12-04 the same way (settled 90 s, Faders shown, muted at the Windows mixer, `start /affinity`),
with the firmwares, the meters, the spectrum and Code on stage in the page. Now the page reads the Faders' meters: in
stage 2 the silent webview's meters had no audio and nobody read real ones. The CPU and memory window was 150 to 165 s
after the extension host started, by a sampler that is not pinned; the first two runs have no sample (the sampler's
filter missed the processes).

| Run | Cores | Underruns | Dropped slots | Skipped notes | CPU % | Private MB |
|---|---|---|---|---|---|---|
| `browser`, meters 20 a second | `C0` | 0, 0, 0, 0 | 37, 71, 95, 46 | 6, 2, 2, 2 | -, -, 189, 188 | -, -, 2388, 2348 |
| `browser`, meters 10 a second (`?meters=100`) | `C0` | 0, 0 | 18, 18 | 2, 1 | 186, 189 | 2399, 2379 |
| `browser`, no meters (`?meters=0`) | `C0` | 0, 0 | 7, 1 | 0, 1 | 165, 167 | 2290, 2321 |
| `browser`, meters 20 a second, `demo.strudel` | `C0` | 0 | 24 | 1 | 192 | 2383 |
| `browser`, meters 20 a second | all | 0, 0 | 0, 0 | 0, 0 | -, 179 | 2341, 2293 |
| `webview` with the helper (reference) | `C0` | 1 | 2 | 8 | 192 | 2137 |

What it says:

- The meters moved the cost onto the page. With no meters the page is where stage 2 left it (1-7 dropped, 165 against
  169-171). Reading them 20 times a second took the 2 cores to full (188-189) and dropped 37-95 slots; 10 a second
  dropped 18. The page's scheduler runs on its main thread at Normal priority, where each frame reads two analysers
  per part and sends a POST; the webview with the helper does the same work on a main thread raised to Highest. The
  page now sends the Faders' frames 10 times a second (`METER_MS` in `src/engine/pageAudio.ts`), a guess between a
  smooth meter and the scheduler; the webview keeps 20.
- One POST a frame is cheap: in a Node spike, 20 reports a second cost the server 0.6 points of a core and the client
  2.7. The frame rate counts, not the transport, so no batching and no stream.
- No underrun on the page in 11 runs; skipped notes stayed at 0-6, below the reference's 8.
- `demo.strudel`, with OBERVAVE running in the page: 24 dropped, 1 skipped, no underrun, at 20 meters a second.
- Unpinned: nothing dropped.
- Memory: 2.29-2.40 GB, about 50-80 MB above stage 2 (the firmware, the meters, `@strudel/codemirror` for Code on
  stage) and 200-250 MB above the webview.
- With the Faders hidden (`STRDLTN_AUDIO_FADERS=0`) the gauge's audio step did not finish in its 240 s, twice; not
  looked into.

Stage 4, measured on 2026-12-04 the same way (VS Code 1.149.0 from `.vscode-test/`, Core Ultra 7 258V, 64 bars of
`demo-vanilla.strudel`, Faders shown, settled 90 s, muted at the Windows mixer, never `--mute-audio`, `start
/affinity C0`). The build of `feature/engine-page-stage4` with Record, Render, the mode switch and the governor that
also counts dropped slots; `?drops=0` (`STRDLTN_ENGINE_QUERY`) is the same build with the governor on underruns
only, as before. CPU is percent of one core over the measured bars by a sampler every 3 s that is not pinned; MB is
private bytes of every process of that VS Code. Other agents worked on the machine in the same hour.

| Run | Cores | Underruns | Dropped slots | Skipped | Long tasks (max ms) | CPU % (renderers, GPU) | Private MB | Stage fps at the end |
|---|---|---|---|---|---|---|---|---|
| `browser`, governor on underruns only (`drops=0`) | `C0` | 0, 0 | 69, 138 | 1, 2 | 273 (436), 321 (370) | 165, 160 (117/114, 44/43) | 2355, 2314 | 30, 30 |
| `browser`, governor on underruns and dropped slots | `C0` | 0, 0 | 24, 18 | 1, 1 | 184 (380), 179 (260) | 159, 158 (115/114, 41/41) | 2312, 2329 | 5, 5 (lowered 3 times) |
| `browser`, the same | all | 0 | 0 | 0 | 0 | 134 (92, 40) | 2332 | 30 (lowered once) |
| `webview` with the helper (reference) | `C0` | 18 | 3 | 2 | 75 (205) | 172 (116, 54) | 2001 | - |

What it says:

- Why it went up from stage 3's 18 to 34-45: in the runs above, the governor that watched only underruns never moved
  in the page (fps 30 to the end, 0 underruns), so the meters were read at the full 10 a second all song, and on a
  machine shared with other agents that dropped 69 and 138 slots. Nothing in the page reads more than in stage 3; the
  spread between hours and the load of the machine are the likely rest, not proven.
- Counting dropped slots brings the governor in: it steps the stage and the Faders' meters down to 5 frames a second
  (a meter frame every 600 ms) within the first bars, and the page dropped 24 and 18 slots, stage 3's level, with 1
  skipped note each and no underrun. The long tasks fall from about 300 to 180 a run. The meters move in visibly
  slower steps on 2 E-cores; unpinned the governor stepped down once and came back to 30.
- The webview with the helper dropped fewer slots (3) but underran 18 times; the page never underran in 5 runs.
- Memory: the page uses about 310-350 MB more than the webview (2312-2355 against 2001).
- Record and Render cost nothing while they are off; a take's parts are read in a few ms each (1 MB, 262144 frames),
  not measured inside a song.

### Beta7 on Windows: webview against the engine page

The automated test round of v0.7.0-beta7, measured on 2026-12-04 on the dev PC (Core Ultra 7 258V, Windows 11). The
release's `strdltn.vsix` installed in VS Code 1.149.0 from `.vscode-test/` with its own `--user-data-dir` and
`--extensions-dir` (Diagnostics: `build v0.7.0-beta7, production`), workspace a copy of the test template. Song
`demo-vanilla.strudel` of the release, 64 bars from the start through `strdltn: Measure audio`, the song tab on the
code, the Faders in the panel or the panel closed. Settled 90 s before Play. Muted at the Windows mixer, never
`--mute-audio`. `C0` is `start /affinity C0` (2 E-cores), "all" is unpinned. CPU is percent of one core over the
measured bars and private MB of every process of that VS Code, by a sampler every 3 s that is not pinned. Two runs per
row, one launch at a time, the runs of a phase interleaved; the machine had no other test window open, but Ableton Live
was open the whole round. Whether it changed anything (its audio driver, its CPU) was not measured. Phase 1 is the
default (`strdltn.experimental.engineHost` = `webview`), phase 2 the engine page (`browser`); the helper
(`strdltn.engine.highPriority`) was set at each launch, and in `browser` mode it has nothing to raise.

| Cores | Faders | Helper | Host | Underruns | Dropped slots | Skipped | Long tasks | CPU % | Private MB |
|---|---|---|---|---|---|---|---|---|---|
| `C0` | shown | on | webview | 1, 1 | 0, 0 | 3, 3 | 37, 56 | 167, 168 | 1857, 1881 |
| `C0` | shown | on | page | 0, 0 | 28, 28 | 1, 1 | 200, 182 | 156, 156 | 2030, 2033 |
| `C0` | shown | off | webview | 930, 899 | 5, 3 | 0, 0 | 129, 126 | 134, 134 | 1835, 1832 |
| `C0` | shown | off | page | 0, 0 | 24, 23 | 6, 1 | 231, 191 | 155, 159 | 1918, 2016 |
| `C0` | hidden | on | webview | 1, 1 | 0, 0 | 5, 5 | 28, 12 | 162, 159 | 1795, 1770 |
| `C0` | hidden | on | page | 0, 0 | 14, 13 | 0, 0 | 176, 143 | 155, 158 | 2018, 2013 |
| `C0` | hidden | off | webview | 431, 812 | 17, 1 | 0, 2 | 79, 104 | 113, 121 | 1811, 1726 |
| `C0` | hidden | off | page | 0, 0 | 19, 37 | 1, 1 | 224, 221 | 157, 155 | 2018, 2049 |
| all | shown | on | webview | 0, 0 | 0, 0 | 0, 1 | 0, 0 | 132, 132 | 1852, 1848 |
| all | shown | on | page | 0, 0 | 0, 0 | 0, 1 | 0, 0 | 116, 119 | 1901, 1981 |
| all | shown | off | webview | 0, 0 | 0, 0 | 0, 0 | 0, 0 | 136, 139 | 1864, 1823 |
| all | shown | off | page | 0, 0 | 0, 0 | 0, 0 | 0, 0 | 116, 116 | 1928, 1951 |
| all | hidden | on | webview | 0, 1 | 0, 0 | 0, 0 | 0, 0 | 113, 110 | 1765, 1796 |
| all | hidden | on | page | 0, 0 | 0, 0 | 0, 0 | 0, 0 | 115, 117 | 2047, 2011 |
| all | hidden | off | webview | 0, 1 | 0, 0 | 0, 1 | 1, 0 | 114, 107 | 1755, 1799 |
| all | hidden | off | page | 0, 0 | 0, 0 | 0, 0 | 0, 0 | 118, 119 | 1901, 2037 |

Per process on `C0` with the Faders shown and the helper on: the webview's renderer that plays took 93-95 points, GPU
42-44; the engine page's renderer 72-74, GPU 31-32, the song tab's silent webview about 30.

What it says:

- The helper still carries the webview: on 2 E-cores about 900 underruns with the Faders shown and 430-810 hidden turn
  into 1. It costs CPU, 30-45 points more, because the raised threads get their work done instead of losing it.
- The engine page never underran: 0 in all 16 runs, with or without the helper, which it does not use. On `C0` it
  dropped 13-37 slots with 0-6 skipped notes and 143-231 long tasks, where the webview with the helper dropped none.
  The governor stepped the page's visuals down in every `C0` run.
- Hiding the Faders changed little in either host. In `browser` mode the gauge finished every run with the Faders
  hidden, which stage 3 could not.
- Unpinned, both hosts played clean; the page took 115-119 points against the webview's 107-139.
- Memory: the page used about 150-250 MB more (1901-2049 against 1726-1881).
- Against stage 4, same PC and method: the webview with the helper underran once a run instead of 18, and the page's
  dropped slots were in the same range (13-37 against 18-24). The machine had no other agent's window this time.
- The underrun count of the performance check covers the whole play, not the measured bars: on `C0` with the helper,
  1 underrun in the 64 bars became 8 and 42 by the time the performance check and Diagnostics had run right after the
  measurement, in two of four runs. And one performance check run at once after the measurement had no answer from
  the page yet ("not reported (no playbackStats)", base latency `?`); Diagnostics a few seconds later had both.

### The dropped changes measured again with the helper

Asked on 2026-12-03: with the cause found, do the changes dropped in the listening round help after all? Every CPU
wave (C1-C10) had stayed in; only S1 and S3 were taken out, and the memory changes M1 and M2 were never built. Same
song and harness as above, the helper on, 64 bars a run, private bytes of every process sampled every 5 s.

| Variant | Runs | Underruns | Dropped slots | Memory, total |
|---|---|---|---|---|
| Helper, 2 cores | 4 | 0, 1, 10, 0 | 20, 5, 11, 14 | 2040-2075 MB |
| Helper and S3, 2 cores | 4 | 0, 0, 0, 0 | 3, 12, 7, 12 | 2066-2093 MB |
| Helper, 8 cores, Faders shown | 2 | 0, 1 | 0, 0 | 2063-2088 MB, 4 renderers |
| Every view opened, then hidden, 8 cores | 2 | 1, 1 | 0, 0 | 1928, 1948 MB, 3 renderers |
| The same with the Faders, Browser and Gallery not kept while hidden (M1, M2) | 2 | 0, 0 | 0, 0 | 1915, 1903 MB, 2 renderers |

- S3 is back: no underrun in 4 runs and fewer dropped slots, at no CPU we could see (the 2 cores are full either way).
  The gain is small against the spread.
- S1 is gone: the setting `strdltn.engine.highPriority` now switches the helper (drawer, "Raising the engine's whole
  process").
- M1 and M2 save about 30-50 MB, inside the spread of the total, and lose the state of a view each time it hides. Not
  built.
- Where the memory is, playing, 8 cores, Faders shown: the song page 463 MB, of which 31 MB is JavaScript heap, the rest
  Chromium (strudel.cc's tab is about the same size in Chrome); the GPU process 420; the workbench 269; the extension
  host 206, of which 54 MB heap; VS Code's other Node services 383; the Faders and Browser pages about 70 each; the rest
  180. The samples of the demo decode to under 1 MB. What is ours above VS Code and Strudel is about 150 MB of views and
  some of the extension host. Getting under 1 GB still means leaving VS Code ("Our own build of Code-OSS" in
  `doc/TODO.md`).

The round stopped here (the maintainer, 2026-12-03). Not built: the "Show" buttons per view and a cap on open Racks
(see "Ideas of the maintainer"); the shared engine (S5) left the round (now planned for 0.10.0, `doc/TODO.md`). From `w0` to `w5`: the song tab
187 -> 105, everything shown 251 -> 159, typing while playing 269 -> 165, stopped 68 -> 3, the vanilla demo 196 ->
101 (strudel.cc: 128), and no dropped slot with 8 busy cores (w0: 19-113 a window).

### Faders and the visuals that follow the sound

Slower hardware with Linux (beta6, 2026-12-04, the thread raise not working there): with the Faders shown, 0 late
notes and 0 dropped slots but 30-48 output underruns a bar from bar 20 on and a long task of 56-114 ms in nearly every
bar; with the panel on Output it played clean, and the Strudel editor (the webview, 9 inline `._scope()`, 3
`._pianoroll()`, Hydra) was as bad as the Faders. Measured here the same day to find which part costs: VS Code 1.149.0
from `.vscode-test/`, pinned to `C0` (2 E-cores), muted at the Windows mixer, settled 90 s, 64 bars of
`demo-vanilla.strudel` in the Strudel editor, the webview engine, the priority helper OFF (the condition of the slow
PC), the gauge of "Engine page in the integrated browser" (`STRDLTN_AUDIO_*`). CPU is percent of one core (200 is both
cores full) over the playing part, by a sampler every 3 s that is not pinned; MB is private bytes of every process.
The switches were test-only (`STRDLTN_FADERS_GAUGE`, a `data-gauge` on the pages' body) and were taken out again; the
song variants are copies of the song with the calls removed.

What the Faders show while a song plays, from the code:

| Stage | Where | Rate | Cost, measured |
|---|---|---|---|
| Tap: each note's last node also feeds its part's meter (a `Proxy` of the orbit per note, one `connect`) | engine main thread | per note | with the read and the send below: no difference (`notap` against `nodraw`) |
| Meter per part and the master: gain (2 channels) -> splitter -> 2 `AnalyserNode` of 2048 | audio thread | every 128 samples | the same |
| `peaks()`: `getFloatTimeDomainData` of 2048 on each analyser and the largest absolute sample | engine main thread | 20 a second (webview), 10 (page) | the same |
| `scopes` message (one entry per part: level and peak) | engine -> workbench -> extension host -> workbench -> Faders | 20 a second | the same (`nosend`) |
| Meters: one canvas per strip, two bars with segment lines, redrawn when the picture changes; peak numbers | Faders page, GPU | up to 20 a second | about half of the Faders' cost |
| Pump scopes: one canvas per strip (48 points, gradient fill), redrawn on every level | Faders page, GPU | 20 a second | about half of the Faders' cost |
| Activity LEDs: class and opacity per strip per frame, with a CSS transition of 60-80 ms | Faders page | 20 a second, the transitions at the display's rate | inside the meters' share (not measured alone) |
| Duck cable pulse: a class with a `drop-shadow` filter and a transition, per kick | Faders page, GPU | per kick | small (`nocables`) |

| Run (helper off, `C0`) | Underruns | Dropped slots | Skipped | Long tasks (max ms) | CPU total | Engine | Faders | GPU | Workbench | MB |
|---|---|---|---|---|---|---|---|---|---|---|
| Faders shown | 4684, 4282 | 329, 175 | 56, 30 | 407 (608), 474 (514) | 164, 181 | 80, 80 | 16, 17 | 47, 63 | 9, 8 | 2164, 2104 |
| Faders hidden | 351, 220 | 5, 17 | 3, 10 | 64 (196), 76 (293) | 164, 167 | 104, 105 | - | 36, 36 | 11, 11 | 2053, 2029 |
| (a) the page draws nothing, frames still sent | 364, 450 | 2, 19 | 2, 2 | 67 (151), 122 (261) | 165, 165 | 101, 99 | 1, 1 | 38, 37 | 12, 12 | 2099, 2056 |
| (b) no pump scopes | 1080, 2427 | 21, 71 | 6, 0 | 248 (217), 300 (438) | 181, 179 | 88, 89 | 18, 17 | 52, 50 | 10, 9 | 2163, 2130 |
| (c) no cable pulse | 3510, 1321 | 34, 25 | 4, 5 | 291 (249), 221 (252) | 180, 178 | 84, 91 | 15, 15 | 59, 47 | 10, 10 | 2121, 2099 |
| (d) no tap, no frames | 254, 237 | 5, 2 | 3, 0 | 51 (178), 41 (145) | 159, 160 | 101, 101 | 0, 1 | 40, 40 | 7, 7 | 2130, 2030 |
| (e) tap and read, frames not sent | 348, 196 | 3, 2 | 0, 2 | 77 (220), 39 (172) | 164, 164 | 98, 107 | 1, 1 | 48, 39 | 7, 7 | 2084, 2053 |
| Faders shown, helper on | step timed out, 0 | -, 1 | -, 5 | -, 130 (189) | 184, 186 | 99, 90 | 12, 13 | 54, 63 | 9, 9 | 2225, 2180 |

The Strudel editor's own visuals, the same way with the Faders hidden (song variants):

| Song (Faders hidden, helper off) | Underruns | Dropped | Skipped | Long tasks (max ms) | CPU total | Engine | GPU | MB |
|---|---|---|---|---|---|---|---|---|
| Every visual (the row "Faders hidden" above) | 351, 220 | 5, 17 | 3, 10 | 64 (196), 76 (293) | 164, 167 | 104, 105 | 36, 36 | 2053, 2029 |
| No `._scope()` (9 inline scopes) | 301, 316 | 8, 6 | 0, 0 | 60 (191), 80 (166) | 165, 163 | 104, 104 | 35, 32 | 2023, 2024 |
| `._scope()` -> `.analyze()`: the analysers stay, nothing draws them | 354, 440 | 5, 0 | 3, 6 | 58 (229), 49 (185) | 164, 167 | 103, 106 | 32, 33 | 1986, 2041 |
| No `._pianoroll()` (3) | 317, 138 | 9, 2 | 3, 0 | 63 (267), 32 (214) | 167, 161 | 102, 108 | 34, 35 | 2027, 1972 |
| No Hydra | 1311, 1772 | 1, 1 | 1, 4 | 41 (155), 49 (131) | 159, 160 | 98, 100 | 36, 35 | 1959, 1908 |
| No `all(x=>x.fft(4).scope(...))` | 1963, 1243 | 8, 5 | 9, 7 | 115 (169), 98 (236) | 176, 175 | 90, 93 | 64, 66 | 2019, 2035 |
| No visual at all | 311, 317 | 0, 0 | 2, 0 | 3 (131), 3 (75) | 110, 109 | 66, 65 | 17, 17 | 1873, 1863 |

What it says:

- The Faders' cost is their drawing, all of it in the Faders page and the GPU process: with the page drawing nothing
  (a) the song plays as with the Faders hidden (364-450 underruns against 220-351), and with the drawing 4282-4684.
  The taps, the analyser reads and the 20 messages a second through four processes cost nothing that shows: (d) and
  (e) are inside the spread of "hidden". So a meter on the audio thread (an AudioWorklet per part instead of the
  analysers, the idea of engine page stage 4) would not have helped here; not built (drawer, "Meters on the audio
  thread").
- The pump scopes are about half of it, the meters, LEDs and peak numbers most of the rest, the cable pulse little. The
  single runs spread widely (1080-2427, 1321-3510), so the split is a guess within that.
- The cores are full either way (164-181 of 200). What decides is who gets them: with the Faders drawing, the engine
  page got 80 points of a core, hidden 104. The audio thread at a normal priority loses its turn to the drawing of
  another process. With the helper the audio thread wins: 0 underruns with the Faders shown, at the same CPU.
- On this PC the Strudel editor's visuals cost CPU (55 points: 165 against 110 with none) but not underruns (311-317
  with none, 220-351 with all). The inline scopes' analysers cost nothing measurable either (`.analyze()` against no
  scope). Taking out Hydra alone or the full-page scope alone made it worse (1243-1963), twice each; why is not known
  (with no full-page scope the GPU process rose from 36 to 64). The slower hardware with Linux, where the editor's visuals hurt as
  much as the Faders, draws through another GPU stack; not measured there.
- The long tasks of the maintainer's report come with the Faders: 407-474 a run with them, 64-76 hidden, 3 with no
  visual at all.

So the fix gives way to the sound instead of guessing a frame rate per view: `SoundGovernor`
(`doc/ARCHITECTURE.md`, "Drawing"), which the engine page already had for its stage, now also runs in the song's
webview and slows the meters and spectra with the pictures, and the Faders draw only when a frame comes. The LEDs lost
their transition (they changed 20 times a second, each change animated at the display's rate). The cables can be
hidden (`strdltn.faders.cables`); what they cost alone was not separable here: without their pulse, 1321-3510
underruns against 4282-4684, inside the spread of the other variants.

After the fix, the same way (build `23fd6d3`, before the cables toggle, with the gauge switches put back and `nogov` to keep the governor off):

| Run (`C0`) | Underruns | Dropped slots | Skipped | Long tasks (max ms) | CPU total | Engine | Faders | GPU | Workbench | MB |
|---|---|---|---|---|---|---|---|---|---|---|
| Faders shown, helper off | 817, 1820 | 6, 59 | 1, 24 | 104 (287), 243 (484) | 132, 148 | 74, 77 | 7, 7 | 31, 45 | 8, 8 | 2034, 2124 |
| The same without the governor (only the LEDs changed) | 1517, 1990 | 33, 29 | 2, 4 | 210 (269), 252 (424) | 177, 176 | 92, 93 | 13, 12 | 46, 46 | 11, 10 | 2096, 2179 |
| ... and the pump scopes without round corners and shadow | 1371 | 32 | 5 | 190 (438) | 176 | 91 | 12 | 48 | 11 | 2172 |
| ... and no gain value over the scopes | 6880 | 184 | 13 | 325 (766) | 179 | 84 | 14 | 57 | 9 | 2150 |
| Faders hidden, helper off | 302 | 11 | 1 | 72 (304) | 113 | 73 | - | 20 | 7 | 1971 |
| Faders shown, helper on | 0, 3 | 10, 0 | 3, 1 | 83 (331), 47 (139) | 187, 172 | 95, 91 | 9, 5 | 63, 50 | 10, 11 | 2207, 2106 |
| Engine page (`strdltn.experimental.engineHost` browser), Faders shown | 0, 0 | 45, 34 | 1, 1 | 397 (292), 287 (339) | 181, 175 | 71, 71 | - | 49, 40 | 4, 4 | 2540, 2419 |

What it says:

- With the Faders shown and no raise, the underruns went from 4282-4684 to 817-1820 and the CPU from 164-181 to
  132-148; the long tasks from 407-474 to 104-243. Not yet "as hidden" (220-351): with the governor at its lowest the
  Faders page still took 7 points of a core where the page drawing nothing took 1, and the underruns came in every bar
  instead of in bursts. Why is not known; a guess is that the governor does not stay at its lowest step. Hidden, the
  governor took the editor's visuals down to the CPU of a song without visuals (113 against 110) with the same
  underruns as before (302).
- The LEDs alone (no governor) gave 1517-1990, but one run of the same build with one more switch gave 6880: the runs
  without the governor spread too widely to credit the LEDs with a number.
- With the helper nothing changes (0-3 underruns, 0-10 dropped slots, as 0-1 before). The engine page, where the
  output does not underrun, is untouched by the governor: 34-45 dropped slots at 10 meter frames a second, against
  18 and 18 in stage 3; the governor watched underruns only, and the page's trouble is dropped
  slots. It now counts them too: 24 and 18 (stage 4, "Engine page in the integrated browser").
- The view looks the same until the output underruns; then the Faders' meters and pump scopes and the editor's visuals
  move in visibly slower steps, down to 5 pictures a second and a meter frame every 600 ms, and one line in Output says
  so.

### Render-ahead and sample prefetch

A spike of 2026-12-04, kept as the tag `archive/exp/render-ahead` (`d1d759e`, from `1ea0c6c`): render-ahead (dropped;
the drawer, "Render-ahead playback", for how it works and why) and a prefetch of the samples of the next bars
(`strdltn.experimental.samplePrefetch`, `src/webview/samplePrefetch.ts`, in the extension, off by default; one line in
Output when the song stops counts what it fetched). Measured the way of "Faders and the visuals
that follow the sound": VS Code 1.149.0 from `.vscode-test/`, pinned to `C0`, muted at the Windows mixer, settled 90 s,
64 bars of `demo-vanilla.strudel`, the webview engine, Faders shown, the priority helper off. CPU is percent of one
core over the measured bars by a sampler every 3 s (not pinned); "engine" is the busiest renderer process, where the
offline rendering runs too (its own thread). "Render" is the wall time to render one segment (1 bar is 1.80 s, 2 bars
3.61 s); "late" is the blocks of 85 ms that reached the page after their time and were played with their start cut off.
The audio probe does not see the late blocks: its "glitch bars" count only underruns, skipped notes and dropped slots.

| Run | Underruns | Dropped slots | Long tasks (max ms) | CPU total | Engine | GPU | MB | Render ms p50 / p95 | Blocks late |
|---|---|---|---|---|---|---|---|---|---|
| Real time | 923, 599 | 12, 6 | 148 (274), 121 (287) | 144, 130 | 71, 70 | 50, 37 | 1990, 1972 | - | - |
| Render-ahead 1 bar | 11, 8 | 69, 24 | 176 (259), 154 (222) | 141, 142 | 72, 70 | 42, 42 | 2187, 2210 | 2273 / 3323, 2125 / 3281 | 574 of 1085, 599 of 1106 |
| Render-ahead 2 bars | 17, 1 | 23, 81 | 132 (207), 164 (515) | 141, 160 | 76, 79 | 40, 49 | 2189, 2167 | 4623 / 9041, 5155 / 13729 | 523 of 906, 568 of 768 |
| 1 bar, governor told, falls back | 441, 1384 | 20, 87 | 182 (229), 256 (478) | 138, 146 | 76, 72 | 37, 50 | 2735, 2765 | 1029 / 2885, 1136 / 3158 | 9 of 715, 85 of 719 |
| 2 bars, governor told, falls back | 495 | 34 | 159 (255) | 141 | 79 | 38 | 2730 | 3167 / 7815 | 283 of 739 |
| Real time, sample prefetch | 1557, 533 | 65, 35 | 256 (400), 198 (388) | 146, 133 | 75, 77 | 49, 35 | 2004, 1982 | - | - |

What it says:

- The renderer does not keep up on 2 E-cores with the Faders shown: a bar took 1.18-1.26 times its own length to
  render (p50), so from the start more than half the blocks came late. The real-time thread had almost nothing left to
  do (1-17 underruns), but the sound was worse. Unpinned, on all 8 cores, a bar rendered in 222-253 ms (p50 of 8-bar
  functional runs): the offline work is not more expensive than the live one, the cores are full either way (CPU total
  the same in every row).
- Told to the governor, the visuals stepped down and the renderer kept up for the first 22-24 bars (render p50 1.0-1.1 s
  a bar); at the denser bars it fell behind again and went back to real time (bars 25, 45, 65, with a retry 30 s
  later each). Underruns then fall within the real-time spread.
- Memory: each offline context costs its full length at once (180 s, about 70 MB), and a context that is let go while
  suspended is not freed: three runs of render-ahead in one song took the page to 2730-2765 MB.
- Edit to sound: an edit is heard from the first segment rendered after it, 1 to 2 segments later (1.8-3.6 s at 1 bar,
  3.6-7.2 s at 2 bars, at 133 bpm). Derived from the design, not measured.
- Splices: the joins are sample-exact by construction (one continuous render cut into blocks, each block played on
  the frame after the last one's); the unit tests check the placement and that joining the blocks of a decaying tone
  makes no step. Not listened to.
- The sample prefetch: superdough's lines of notes lost to loading in the whole run went from 4 and 4 "still loading",
  10 and 7 "took too long" to 2 and 2, 4 and 5, with every page fresh (no sample decoded in it before the play; the
  test profile has the packs on disk). Underruns and long tasks within the spread of real time (one run each way
  higher). The remaining misses are notes in the first bars, before the first look. `demo-vanilla.strudel` loads its
  vocals from `.../samples` without a closing `/`, so every vocal sample is fetched from `.../samplessos-vocals/...`
  and fails to decode, in every row of this table: the vocals were silent in all these runs.

### Slower hardware, beta7

Measured on 2026-12-04 on the Linux laptop of "Machines that reported problems" (i7-8550U, CachyOS
`7.3.7-2-cachyos-rt-bore-lto`, PipeWire, user in `realtime` and `audio`), by a Claude Code session, the machine
otherwise in normal use. The beta7 `.vsix` (`v0.7.0-beta7`, the same commit as `feature/arrangement` c15c4a1) ran in
the VS Code the test harness downloads (1.149.0, Electron 43.8.13, Chromium 150), not in the maintainer's Code - OSS
1.138. Power profile `performance` and PipeWire `clock.force-quantum` 1024 during every run, as the maintainer had
set them. Window audible (no `--mute-audio`), and started with `--disable-renderer-backgrounding=1
--disable-backgrounding-occluded-windows=1` (see "SCHED_IDLE renderers" below).

Song: `demo-vanilla.strudel` of the release with its Hydra block commented out (lines 243-257, `initHydra` to
`.out()`): with Hydra the PC is too slow for the runs to tell anything apart. 64 bars of `strdltn: Measure audio`
from the start of the song, 2 runs per row, one VS Code at a time. Base: Faders shown, `strdltn.engine.highPriority`
on, `strdltn.engine.latency` interactive, `strdltn.experimental.samplePrefetch` off. Each other row changes one of
them. Phase 1 is the song's webview (`strdltn.experimental.engineHost` webview), phase 2 the engine page (`browser`).
The two numbers of a cell are the two runs.

| Row | Webview: glitch bars | Webview: underruns (ms lost) | Webview: skipped | Page: glitch bars | Page: underruns | Page: skipped |
|---|---|---|---|---|---|---|
| Base | 53, 45 | 1200, 1192 (12.8 s, 12.7 s) | 6, 2 | 1, 0 | 0, 0 | 1, 0 |
| Faders hidden | 39, 48 | 1460, 1003 (15.6 s, 10.7 s) | 0, 10 | no report (see below) | | |
| Helper off | 60, 58 | 1728, 1574 (18.4 s, 16.8 s) | 7, 2 | 0, 0 | 0, 0 | 0, 0 |
| Latency `playback` | 38, 33 | 2425, 2529 (51.7 s, 54.0 s) | 8, 2 | 0, 2 | 0, 0 | 0, 1 |
| Sample prefetch on | 41, 44 | 1153, 1283 (12.3 s, 13.7 s) | 0, 0 | 0, 2 | 0, 0 | 0, 2 |

Other numbers of the same runs: in the webview 204-256 long tasks and a lead 5th percentile of 207-246 ms, in the
page 15-44 long tasks and 367-372 ms. No run dropped more than one scheduler slot. In the webview every run logged the
step down of the visuals ("draw at 30 frames a second"); in the page the step down came once and went back after 20 s.
In the webview "took too long" came 3-13 times a run with prefetch off and once with it on (the page logs only its
warnings to the output channel, so its counts are not comparable).

What it says:

- **The engine page is the fix on this PC.** No underrun in 8 runs, 0-2 glitch bars of 64, with the page's main
  thread not raised. The song's webview loses 11-54 s of sound in 2 minutes in every variant.
- **The Linux helper works and helps, but not enough.** It raised both threads in every run (Output, Diagnostics and
  `chrt -p` agree: audio thread SCHED_RR 8, main thread SCHED_RR 7), and takes about a quarter off the underruns and
  10 glitch bars. The renderer's other threads (the compositor, the reverb's convolver threads created before the
  raise) stay where Chromium put them; convolver threads created after the raise inherit SCHED_RR 7.
- **`playback` is not the answer for the webview here.** Fewer glitch bars, but each underrun is longer: twice the
  count and four times the time lost. In the page it changes nothing.
- **Prefetch does what it should:** 0 skipped notes in both runs, and "took too long" from 3-13 to 1.
- **Hiding the Faders** takes about 5 glitch bars off in the webview (43.5 against 49 on average, within the
  spread of two runs); the underruns stay in the same range.

What Chromium's stream asks of PipeWire for each `strdltn.engine.latency` (LX9, `pw-top` while the song plays, the
graph forced to 1024): interactive 512 frames, base latency 11 ms; balanced 512 frames, 10 ms; playback 1024 frames,
21 ms; `0.05` 2432 frames, 51 ms. So `playback` asks PipeWire for a 1024 buffer by itself, which answers the open
question in `doc/TODO.md` ("Linux performance helper, after its first test"): with `playback` the forced quantum is not
needed to get 1024 for this stream.

**SCHED_IDLE renderers.** In about half of the runs every thread of the test VS Code's renderers was SCHED_IDLE
(`ps` class `IDL`, `/proc/<pid>/stat` policy 5, nice 0), from the start of the window to its end; in the others they
were SCHED_OTHER. The shell that started VS Code was SCHED_OTHER. The two Chromium switches above did not change it,
the session was not locked, and the `ananicy-cpp` rules of CachyOS give `code` nice -4 and no policy (its IDLE types
would also set nice 14 or 16). Cause not found. With the helper the two threads that matter are raised either way, and
the runs with and without IDLE fall in the same range (Faders hidden: 39 with IDLE, 48 without). The page plays clean
with its main thread at SCHED_IDLE. The performance check then calls that thread "Normal", which is wrong. A probe in
Code - OSS 1.138 (Electron 42, throwaway profile) found the song's renderer at SCHED_IDLE too before the raise, so it is
not only the downloaded VS Code; the renderers of the maintainer's own Code - OSS window were SCHED_OTHER when looked at.
The same probe answered EP23: Code - OSS 1.138 has the integrated browser, and the engine page played there with its
`Realtime AudioW` thread at SCHED_RR 8 and no underrun.

**Measure audio did not answer in browser mode with the Faders hidden.** Both runs ended at the step's 9 minute
limit. A run of 8 bars repeated it: when the command reaches the page before the page has started the song (the
panel closed right after Play, so nothing delays it), the page never answers and Output says `audio measurement
failed: the page did not answer` after the timeout. With 2 s between Play and the command, it measured. A user who
runs "Measure audio" with no song playing in browser mode (it presses Play itself) would meet the same.

**Recommendation.** On this PC the engine page is the fix and the song's webview is not: no setting of ours brings the
webview near the page (0 underruns against 11-54 s of sound lost in about two minutes). The page also had more
headroom: a lead of about 370 ms against 207-246 ms, and a tenth of the long tasks. This rests on counters, not on
listening, on one machine, two runs a row, with Hydra off. We suggest moving the engine page as the default forward,
at least on Linux, once three things are done: EP9 by ear on this PC, one measured run with Hydra on (the stage draws
Hydra in the page's own renderer, so it may take some of that margin), and EP31 fixed (Measure audio that reaches the
page before it plays). EP30's wrong "Normal" row does not block it.

**The full song in Code - OSS, 2026-12-05.** The maintainer heard the engine page break up badly in Code - OSS 1.138
with `demo-vanilla.strudel` with Hydra and the vocals on, while Output reported no underrun after the first seconds.
That sound went to a Bluetooth device (`bluez_output...`, 96 kHz, quantum 1024, PipeWire ERR 7 in about 40 s, output
latency 264 ms), which no counter of ours sees. Two runs of ours with the same song in Code - OSS (throwaway profile,
same output) disagree with each other: 64 bars with 0 underruns, 0 skipped notes and 0 dropped slots while the page's
renderer was SCHED_OTHER; 5569 underruns in 3:02 of sound, with the scheduler falling behind real time, while it was
SCHED_IDLE. In VS Code 1.149 with Hydra off, a SCHED_IDLE page still played clean. Our guess, not proven: Hydra on the
stage and a SCHED_IDLE renderer together starve the page. The recommendation above holds only once this is
understood; the maintainer's listen through the laptop's own speakers is the next check.

**By ear, the laptop's speakers, 2026-12-05.** The maintainer listened to the whole of `demo-vanilla.strudel` in
Code - OSS 1.138 (promoted dev build of `d347fe8`), Hydra and the per-part scopes commented out (template `3354a3c`),
"Visuals in editor" off, "Code on stage" off, the power profile on performance, PipeWire quantum 1024. We set the
priorities by hand with `chrt` between runs and read the threads with `top`.

| Run | Setup | By ear | Audio thread CPU |
|---|---|---|---|
| A | Song webview, helper on (audio RR 8, main RR 7), Faders hidden | Clean, one short hiccup at bar 50 | 50-63% |
| F | A with the Faders shown | One brief break at bar 50, "by far the best" | 51-75% |
| B | Engine page, its main thread at normal priority | Small hiccups here and there, and at bars 48-49 | 46-68% |
| B+ | B with the page's main thread raised to RR 7 by hand | Small hiccups at bars 48-51 | not read |

This turns the recommendation above around for this PC: the song's webview with the helper sounds best, and the
engine page is not better. The counters of the earlier runs (0 underruns in the page) did not match the ear in either
direction. What made the sound break up in the runs before was the drawing: Hydra (the page took 150-212% CPU with it
on the stage, and commenting it out and pressing Ctrl+Enter does not stop its canvas) and the editor's inline visuals.
The Faders and the host were not the cause. So "Visuals in editor" and "Code on stage" are off by default from now on,
and `demo-vanilla.strudel` ships without Hydra and the per-part scopes. Two defects found on the way: in browser mode
the helper leaves the song's webview raised (main RR 7, audio RR 8, reverb RR 7) after the engine page takes over, so it
competes with the page; and that webview keeps a running, silent audio thread and its reverb threads. "Reload Window"
does not replace the page's or the webview's renderer process, so a priority set by hand stays until VS Code restarts.

## Measuring what is heard

The method from 2026-12-03 on, after the listening round above. The numbers come from the slow PC where the stutter
is heard, not from the dev PC, and our extension is gauged against upstream Strudel with the same probe in the same
Chromium family. How the probe works and what each number means: "Audio probe" in `doc/ARCHITECTURE.md`.

- **Song:** `src/test/stress/stress-25-50.strudel`, the 8 bar loop of bars 25 and 50 with every part and visual on.
  32 bars a run (4 loops), after one warm-up bar.
- **In strdltn:** install the .vsix, open the song, show the Faders as the maintainer plays (song tab on the code,
  Faders in the panel), press Play, run `strdltn: Measure audio`, pick 32 bars, keep the hands off until it ends. The
  report goes to Output > strdltn, the clipboard and `.strdltn/strdltn-audio-<time>.json`.
- **In upstream:** `strdltn: Copy the audio probe for the browser`, open upstream's page (strudel.cc, or a `pnpm dev`
  of upstream), paste the song, open DevTools (F12) > Console, paste the probe (Chrome asks to type `allow pasting`
  the first time), press Play, then `strdltnAudio.start(32)`. `copy(strdltnAudio.json())` puts the report on the
  clipboard.
- **Runs:** ABAB (strdltn, upstream, strdltn, upstream...), at least 3 runs each, the machine otherwise idle. Report
  the median and the spread (lowest to highest) of each number.
- **Main number:** glitch bars of 32 (a bar with a late, skipped or slot-dropped note, or an output underrun). Then
  skipped notes, the 5th percentile of the lead, output underruns and peak load where the browser has them. The
  scheduler slots dropped and the long tasks stay as secondary numbers: they explain a glitch, they are not one.
- **Not a measurement:** the integration test step `audio` runs the command for 8 bars on the dev PC with the
  window muted. It checks that the report comes back filled; its numbers are not compared.

What one functional run showed (dev PC, test window, 8 bars just after the first play, the sample pack still
loading, so not a result): no late starts at all, 9 notes skipped by superdough and 19 slots dropped in 5 glitch bars,
lead 5th percentile 127 ms. This matches superdough 1.3.0, which drops a note whose time has passed rather than start
it late: on our engine a stutter shows as `skipped` and `slots`, and a shrinking lead is the warning before it.

## Shared engine

The prototype of `DAW-6` (tag `archive/exp/shared-engine` at `c3cb44f`, not merged, `strdltn.experimental.sharedEngine`,
"Engine" in ARCHITECTURE.md), measured on 2026-12-03 with the wave set (`main` and the stutter set, 3 runs each,
unmuted and muted at the Windows mixer, dev PC), the setting off and on, one after the other on a machine left alone.
`eng-off` is the branch with the setting off; `eng-on` the setting on with the hidden stage drawing its visuals;
`eng-on2` with the stage's visuals paused while a Strudel editor draws the song. VS Code 1.149. A difference under 10%
is noise; the machine was 165-471% busy in these sets.

Measured with the engine priority S1 on, as `w5` was. S1 is off by default since the listening round, so these numbers
need measuring again before they are compared with a build of today.

| Scenario | w5 | eng-off | eng-on | eng-on2 |
|---|---|---|---|---|
| Song tab | 105 (103-107) | 102 (100-102) | 142 (141-148) | 148 (144-150) |
| Faders shown | 134 (125-137) | 139 (132-149) | 157 (153-193) | 159 (156-159) |
| Rack, 1 part | 105 (102-111) | 109 (107-111) | 119 (112-123) | 123 (118-164) |
| Arrangement | 75 (74-81) | 78 (74-82) | 91 (89-134) | 103 (92-105) |
| Session | 94 (89-104) | 104 (92-104) | 116 (108-140) | 117 (111-117) |
| Stage (native editor) | 95 (92-101) | 96 (90-99) | 103 (103-104) | 98 (95-102) |
| Everything shown | 159 (148-172) | 158 (145-163) | 201 (169-216) | 171 (168-179) |
| Views opened, then hidden | 101 (98-102) | 103 (102-110) | 117 (114-119) | 109 (107-120) |
| Stopped after a play | 3 | 3 (2-3) | 3 (3-4) | 2 (2-3) |
| Typing, stopped | 14 (14-16) | 16 (15-16) | 17 (14-18) | 16 (16-20) |
| Typing, playing | 165 (155-169) | 172 (152-174) | 231 (223-237) | 225 (220-231) |
| Memory MB, song tab / everything | 1809 / 2207 | 1787 / 2202 | 2035 / 2302 | 2042 / 2277 |
| Dropped slots, no load, 3 windows (the page that plays) | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 7, 0, 0; 9 underruns in the first |
| Dropped slots, 8 busy cores, 3 windows | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 | 0, 0, 0 |

Per page, `eng-off` against `eng-on2`, song tab: the Strudel editor that plays and draws 72; with the shared engine the
mirror that draws 28 and the hidden stage that plays 89. With the Faders, everything shown or the views hidden the stage
reads 52-55; with the song tab alone and while typing 89-98. Why the hidden stage costs 35 points more in those two
layouts is not known (not profiled).

- The setting off changes nothing: `eng-off` is `w5` within the noise.
- The shared engine costs CPU, it does not save it: +46 points with the song tab alone, +53 while typing, +12-20
  elsewhere, and about 250 MB more (two engine pages instead of one). The song is evaluated twice and plays in a second
  renderer.
- It did not lower the dropped slots, because with S1 on the song tab already dropped none with 8 busy cores. With S1
  off this may differ: not measured.
- So the shared engine is for the music not stopping on a switch and one click per window, and its cost has to come
  down before it is on by default: find the extra cost of the hidden stage, and let the mirror skip what only an
  engine needs.

## Baseline of 0.8.0

| Scenario | Total CPU | Engine page | GPU | Workbench | Ext host | Faders | Devices | Total MB | Engine MB |
|---|---|---|---|---|---|---|---|---|---|
| Idle, song open, never played | 6 | 0 | 0 | 2 | 2 | - | - | 1233 | 60 |
| Playing, song tab only | 188 | 138 | 30 | 4 | 4 | 10 (hidden) | - | 2070 | 516 |
| Playing, Faders shown | 221 | 132 | 47 | 5 | 5 | 29 | - | 2310 | 512 |
| Playing, Rack shown, 1 part | 202 | 129 | 34 | 13 | 5 | 11 (hidden) | 8 | 2103 | 524 |
| Playing, Rack shown, all 11 parts | 372 | 149 | 51 | 37 | 20 | - | 92 | 2621 | - |
| Playing, Arrangement | 194 | 141 | 32 | 6 | 3 | 12 (hidden) | - | 2056 | 514 |
| Playing, Session | 207 | 147 | 39 | 5 | 3 | 11 (hidden) | - | 2068 | 522 |
| Playing, native editor, stage in the panel | 173 | 122 | 30 | 5 | 3 | 11 (hidden) | - | 1977 | 480 |
| Playing, native editor, stage hidden (unmuted, vanilla demo, no seek) | 49 | 24 | 6 | - | - | - | - | 1850 | 302 |
| Playing, everything shown | 248 | 126 | 51 | 13 | 6 | 26 | 8 | 2290 | 531 |
| Playing, views opened then hidden | 203 | 139 | 28 | 13 | 5 | 13 (hidden) | - | 2215 | 518 |
| Stopped after a play | 67 | 33 | 17 | 6 | 3 | 0 | 3 | 2162 | 418 |
| Typing, stopped | 49 | 10 | 6 | 10 | 9 | 0 | 4 | 1709 | 105 |
| Typing, playing | 254 | 132 | 53 | 18 | 9 | 27 | 10 | 2360 | 516 |

Each webview is a renderer process of its own (measured in every run). The Faders column has a value where the
Faders are not on screen because the first play reveals strdltn::Faders, and the page is kept from then on.

## Where the cost comes from

1. **Drawing in the engine page while the song plays: about 100 points of a core.** The engine page takes 138
   with its visuals and 24-52 hidden, where it only makes sound. Its main thread is 77-91% busy. The profile:
   Hydra's `texSubImage2D` (the copy of the Strudel canvas into a texture, every frame) 19-21%, and pattern
   queries (`queryArc`, Fraction arithmetic) made by every painter on every frame: 872 `requestAnimationFrame`
   callbacks a second at 62 frames a second, 14 loops per frame. Our own code is under 1% of the profile.
2. **Stop does not stop: 67 against 6 idle.** After Stop the `all(...)` painters and Hydra keep drawing at 62
   frames a second, the spectrum keeps flowing, the AudioContext keeps running.
3. **Streams to pages nobody sees: 17-42 points.** The engine posts meters (`scopes`, 20/s) and spectrum
   (20/s per Rack) whether a view shows them or not. A hidden Faders page costs 10-15, the workbench 6-13 for
   passing the messages on, the GPU process about 8. The workbench costs about 5 points per 100 messages a
   second, whatever their size.
4. **The Faders page on screen: 28-34 points and 20 more of GPU.** It redraws meters, cables and scopes on
   every frame.
5. **The Rack with many parts: +157 points and +457 MB for all 11 parts against one.** A firmware screen that
   is scrolled out of sight still gets its frames (2.5 MB a second through three processes), every Rack gets
   20 spectrum messages a second also when it is out of sight or the song is stopped, and every Rack is built
   in full.
6. **Audio: 36 points on strudel.cc at the final drop, 45-48 here.** That is the page hidden, sound only.
   The AudioWorklet thread is 26-39 of it, the reverb threads 7-8. About 5 of our extra points are our meter
   nodes (C10); the rest is not in our code.
7. **Typing: about +9 points.** The extension host is at 6-10 while typing. The host parses the song several
   times per edit, and the Browser gets its whole catalog (1 MB) again and again at the start.
8. **Memory: 2.0-2.4 GB in all.** VS Code with one empty window is 1.2 GB of that. The engine page is 480-530
   MB while playing; strudel.cc's page is 428 MB with the same song, so this is upstream's (decoded samples
   are only 2.5-5 MB of it). Each view page is 50-70 MB.

## The same song on strudel.cc and on 0.6.1

The demo without the firmware (`.strdltn/tmp/perf/vanilla/demo-vanilla.strudel`: no MIDI, superdough and
samples only, the same visuals) on strudel.cc in Chrome 158 and in 0.8.0, both seeked to cycle 74. "Gated" is
0.8.0 with change C3 below. Full reports: `.strdltn/tmp/perf/STRUDELCC.md`, `V061.md`,
`experiments/engine-gap.md`.

| At cycle 74 | strudel.cc | strdltn 0.8.0 | 0.8.0 gated |
|---|---|---|---|
| Playing, visible, total | 128 | 194 | 150 |
| ... the page that plays | 104 | 136 | 129 |
| ... GPU | 20 | 32 | 18 |
| ... everything else | 0 | 27 | 5 |
| Playing, page hidden, total | 36 | 81 | 52 |
| ... the page that plays | 36 | 48 | 45 |
| Playing, the song without its visuals, visible | 63 | 92 | - |
| Stopped, 30 s after Stop (no seek) | 14.5 | 69 | - |
| Idle, never played | 16 | 7 | - |
| Memory of the page, playing (no seek) | 428 MB | 408 MB | - |
| Memory of all processes, playing (no seek) | 0.8 GB | 1.8 GB | - |

0.6.1 has no seek, so it was compared with 0.8.0 from the start of the song (13 scenarios, 3 runs each):

| No seek | 0.6.1 | 0.8.0 |
|---|---|---|
| Playing, song tab only | 136 (101-153) | 132 |
| Playing, drawing page hidden | 35 | 33 |
| Stopped after a play | 61 | 69 |
| Hidden Faders page while playing | 8 | 7 |
| Typing, stopped | 15 | 42 |
| Playing, everything shown: workbench | 7 | 12 |

What this says:

- The floor is strudel.cc: 128 with this song's visuals, 63 without, 36 for the sound alone. The visuals of the
  song cost about 65 points on strudel.cc itself.
- 0.6.1 and 0.8.0 cost the same while playing; both lockfiles pin the same `@strudel/*` versions. The first
  complaint came from a user of 0.6.1: the views of 0.8.0 are not the cause. What that user feels is the
  drawing in the engine page, Stop that does not stop, and the Faders. One thing is worse in 0.8.0: typing
  while stopped (15 -> 42), because the spectrum flows to the Devices page also when nothing plays.
- The Strudel code view against VS Code's native editor: 188 against 173 on the full demo. The code view is
  not the problem.
- What is ours: 66 points while playing (27 around the engine, 12 of GPU, about 30 in the engine page) and 55
  after Stop. C3 removes the 27 and the GPU part. C2 removes the 55.
- The 25 points left in the engine page (129 against 104) are not in our code: with the clip launcher wrap,
  the label copy and the meter nodes switched off, the visible number does not move (130), and the hidden one
  drops from 46 to 40. Not separated: `@strudel/core` 1.2.6 from npm against the newer build strudel.cc
  serves, or Chrome 150 in Electron against Chrome 158. To measure again after the next Strudel release.
- Memory: about 1 GB more than strudel.cc, all of it VS Code. The engine page is the same size on both.

## Stutters

Measured with a hook in the engine page (branch `perf/audio-memory`): how late each scheduler tick is, the
slots the scheduler drops (`skip query: too late`, one slot is 50 ms of every part), output underruns from
`AudioContext.playbackStats`, long tasks. Full report: `.strdltn/tmp/perf/experiments/audio-memory.md`.

| Scenario | Engine main thread | Tick late p95 / worst | Slots dropped | Underruns |
|---|---|---|---|---|
| Hidden stage, sound only (2 runs) | 12-14% | 12 / 59-246 ms | 0-2 | 0 |
| Song tab (5 runs) | 77-91% | 13-24 / 41-410 ms | 0 (0-8) | 0 (0-22) |
| Everything shown (3 runs) | 65-77% | 16 / 48-158 ms | 0 (0-1) | 0 |
| Typing while playing (3 runs) | 70-72% | 17 / 45-74 ms | 0 | 0 |

Under a load made on purpose (8 busy cores, the song tab playing, typing), two windows each:

| Variant | Slots dropped | Audio render capacity used |
|---|---|---|
| As it is (priority class Normal) | 5 and 2 | 47-51% |
| Engine renderer at High (`os.setPriority` from the extension host) | 0 and 0 | 27% |
| Tick every 25 ms instead of 100 ms | Not fewer | Each note 35-60 ms earlier in the queue |
| The hidden stage, which only plays | 0 | - |

- Upstream's scheduler (`Cyclist` in `@strudel/core`) runs on the main thread of the page that also draws. It
  ticks every 100 ms. A tick more than about 100 ms late drops a slot. Its latency of 0.1 s is fixed; `repl`
  does not pass it on.
- With an idle machine nothing drops. The stutters are single events under load: stalls of 300-470 ms, with no
  single long task over 101 ms in the page. So it is several heavy frames in a row, or the renderer waiting
  for a core. Typing and evaluation never dropped a slot.
- The cause is the drawing in the song tab together with machine load. The cures are less drawing on that
  thread, and priority for that process.
- The AudioWorklet thread runs at Chromium's "semi-realtime" priority, one step above normal, not real-time.
- A hidden engine page whose output is silent is throttled to one tick a second and the priority class Idle
  (measured with a silent song). The demo's 4 silent bars did not trigger it; its reverb tails keep the page
  audible. Measured on the tag `archive/exp/shared-engine`: a song with 15 s of true silence in a hidden stage was throttled (10-20
  scheduler ticks in 30 s, 93-205 slots dropped). S4 below is the cure; any shared engine needs it, because its page
  is always hidden.
- VS Code's `argv.json` cannot pass Chromium switches that turn throttling off (read in the source of 1.148).
- Audio CPU of the hidden stage at the final drop: AudioWorklet thread 26-39, main thread 13-17, reverb
  threads 7-8. The OBERVAVE firmware is 0.4-0.5 of that, the meters 2-3 at most.
- Memory of the engine page (Chromium's memory dump, 460 MB private): 236 MB is Blink's buffer partition,
  which grows with the music and is not freed after Stop; decoded samples are 1.4-4.2 MB. Who owns the 236 MB
  needs native heap profiling. strudel.cc's page is the same size.

## Changes, ranked

Gain is in points of a core unless it says otherwise. Effort: S is under a day, M is days, L is a week or
more. "Measured" means the experiment branch was measured against a base run of the same hours.

### For stutters

Built: S1 and S3 (wave 2, see "Built, measured in combination"). After the listening round S1 was turned off and S3
removed; with the audio helper S3 is back and S1 is replaced by the helper ("The dropped changes measured again with
the helper").

| # | Change | Gain | Effort | State |
|---|---|---|---|---|
| S2 | Less drawing on the engine's main thread: C1, C4, C5 below | Main thread 77-91% busy -> room for the scheduler | - | CPU measured; dropped slots with these changes not measured |
| S4 | Keep a hidden engine audible to Chromium during silence | No 1 Hz throttling after a silent passage: a hidden stage with 15 s of silence dropped 93 and 205 slots in 30 s without it, 0 with it (one stall in a first window, see "Engine" in ARCHITECTURE.md) | S | A 10 Hz tone at -66 dBFS while playing; built on the tag `archive/exp/shared-engine` only, not merged |
| S5 | The shared engine (`DAW-6`, 0.10.0): the page that plays does not draw | The hidden stage dropped nothing under the load that made the song tab drop 2-5 | L | Prototype on the tag `archive/exp/shared-engine`. Measured with S1 on ("Shared engine" above): no fewer drops, and +12-53 points |

A scheduler in a Worker does not help against a busy main thread: Web Audio nodes can only be created on the main
thread, so the notes wait for it anyway. Measured in spike E4: a worker clock's messages arrived as late as a
main-thread timer (p95 22 against 25 ms). A scheduler driven from the AudioWorklet needs an engine in the worklet
(0.10.0, "Engine replacement" in `doc/NEW_FEATURES.md`). Meters
off: 2-3 points of render capacity, not worth it.

### For CPU

Built: C1, C2, C3 and C10 (wave 1), C6 and C7 (wave 3), C4, C5 and C8 (wave 4); see "Built, measured in combination".

The engine-page changes together (`ed-best`: C1, C4 at 30, C5, pixel ratio 1 for the whole page), measured:
song tab 186 -> 113, stage 167 -> 101, Arrangement 201 -> 104, Session 212 -> 114, GPU process 26-30 -> 18.
The floor with no visuals drawn at all is 86 and 93, so the combination is within about 15-25 points of it.
The base for the stage is 167 (a control run from the same worktree); the first base run of the stage from
the main checkout read 199 under load and is not used.

Dropped, with the reason:

- Highlight only on change, at 20 Hz, off, or off in the stage: within 4 points of the control. The highlight
  costs nothing we can measure.
- One shared animation frame for all painters, alone: 186 -> 188. The cost is the pattern queries, not the
  number of callbacks (870 a second down to 62 saves nothing).
- Hydra's texture upload every other frame: 186 -> 180. C4 covers it.
- Pixel ratio 1 for the whole engine page: song tab 186 -> 140 (noisy), stage 167 -> 157, but the inline
  widgets get blurry. C8 takes the part that cannot be seen.
- Meters at 10 Hz instead of 20: 227 -> 213, inside the noise, and the meters look choppy.
- The Browser catalog throttled at the start (`perf/host-parse` step 5): 145 against 148, no effect.
- The clip launcher wrap and the label copy on every note: 0 points (see the strudel.cc section).
- The Strudel code view replaced by the native editor: 15 points, and the stage has the same drawing cost.
- A setting "do not reveal the Faders on play": after C3 a hidden Faders page costs no CPU and about 40 MB.
- A cap on open Racks for speed: after C6 it adds nothing in CPU (196 against 186) and saves about 25 MB.
- MIDI off: idle 5.8 -> 5.2.

### For memory

| # | Change | Gain | Effort | State |
|---|---|---|---|---|
| M1 | Faders page not kept while hidden (`perf/gate-streams`, step 4) | About 40 MB, no CPU change, no delay seen on show (112-120 ms both ways) | S | Measured. Loses scroll position, an open LFO drawer, the knob-learn mark. Not built: with M2, 30-50 MB in all, inside the noise (2026-12-03) |
| M2 | The same for the Browser and the Gallery | About 50 MB each. Costs 1 MB of items posted on every show | S | Measured with M1, see M1 |
| M3 | Rack in sight (C6) | 440 MB with all parts selected | - | With C6 |
| M4 | One panel that mounts one view at a time | 50-120 MB, no CPU | L | Not worth it, see "Ideas of the maintainer" |

The large numbers are not ours: 1.2 GB is VS Code, 400-500 MB is the Strudel page on any host. A sample cache
that can be freed would give 1-4 MB. The only way under 1 GB is strdltn outside VS Code (`doc/TODO.md`,
"Later").

## Ideas of the maintainer

1. **Cables optional, with a toggle.** Built on `perf/faders-draw`: an eye button "Show" in the Faders toolbar
   with Cables, Pump scopes, Level meters, stored in `globalState` (`strdltn.mixer.show`). Cables are most of
   the Faders cost today (224 -> 188 with cables hidden). After C7 hiding all three saves about 4 points of
   the page, so the toggle is a matter of taste more than of CPU.
2. **Scopes behind a monitor button, and one place for show and hide in every view.** Proposal: the same eye
   button "Show" at the same place in the toolbar of every view (Faders, Devices, Visuals, Arrangement), each
   with its own list, each stored per view. A feature that is off runs no timer and gets no messages. The
   frame-rate setting of C4 belongs in the Visuals one.
3. **Rack animations.** Signal dots at 20 fps, spectrum at 10 Hz, firmware screen: all only in sight (C6).
   After that nothing is left to save with a toggle.
4. **A maximum of open Racks.** `cap=N` on `perf/rack`: at most N Racks open, the rest folded to their chain
   row; opening one folds the one opened longest ago. Measured: no CPU gain on top of C6, about 25 MB and
   fewer nodes (6994 -> 4071). Worth having only if the maintainer wants it for the look. A production
   version opens the part under the cursor first.
5. **One panel for all views, and a second copy.** Each view is 50-70 MB; one page for all saves 50-120 MB and
   no CPU, because a hidden view draws nothing already and its streams are gone with C3. The stage cannot be
   unmounted (it is the engine for the native editor). Module-level state blocks mounting a view twice
   (`src/mixer/main.ts` 16 `let`, `src/webview/main.ts` 40). A second copy can only be a WebviewPanel; "Dock
   and float" already moves a view to a tab or a window. Verdict: not for performance.
6. **The shared engine (0.10.0).** It helps stutters (S5), not CPU: the drawing still has to happen
   somewhere. S1 gives the same protection today for a fraction of the work. Two findings for its design: a
   hidden silent engine is throttled (S4), and highlight events sent through the host at 60 a second would
   cost each editor about 30 points (estimated from the 10-13 of the `scopes` stream at 21 a second). Its
   prototype was measured since: +12-53 points ("Shared engine" above).
7. **Code view against native editor.** Not the culprit (15 points).
8. **0.6.1.** Same as 0.8.0 while playing (see the tables above).
9. **OS priorities.** Possible for the process (S1), not for a single thread, and not through `argv.json`.
10. **A trimmed VS Code in the browser, or a page of our own.** Noted in `doc/TODO.md` under "Later" with the
    MIDI interface it needs. Only a page of our own gets under VS Code's 1 GB and 17-25 points.

## Upstream

Changes that would help every user of strudel.cc and remove a wrapper of ours. Ordered by what we measured.

| Change in `codeberg.org/uzu/strudel` | Why it helps strudel.cc | What it removes here | Size |
|---|---|---|---|
| Painters share one pattern query per time chunk instead of one per painter per frame (`Pattern.draw` in `@strudel/draw`) | The demo's visuals cost 60 points on strudel.cc; our experiment took 46 off | The replacement of `Pattern.prototype.draw` (C5) | M |
| `cleanupDraw` stops every draw loop on Stop, also the ones from `all(...)` | Their Stop already stops them on the site's build; the npm build we pin does not. To check against main first | The call in C2 | S |
| A handle to pause Hydra's loop (`@strudel/hydra`), and `feedStrudel` uploads only when the canvas changed | `texSubImage2D` is 19% of the main thread on strudel.cc | The rAF gate of C2 | S |
| Scheduler options: tick period and lookahead passed through `repl`; the worker clock (`neocyclist.mjs`, `clockworker.js` are in `@strudel/core` 1.2.6) as an option | Fewer dropped slots on any busy page | S3's timer replacement | S-M |
| A seek on the scheduler, a per-pattern output tap for meters, a slider value API, sound-map events in batches, errors with a code position, TypeScript types | Tooling for every host of Strudel | Our wrappers for each | M each |
| A sample cache that can be freed | Page memory 430 MB on strudel.cc | Nothing yet | M |

Is it worth the maintainer's time: yes for the first three. They are small, measured, and the numbers from
strudel.cc itself make the case. Send them one at a time, each with its before and after from the vanilla
demo. The rest are larger design talks; open an issue first.

### The list read again on 2026-12-04

After the measurements of 2026-12-03 and 2026-12-04 the order changes.

- The stutter was the priority of the audio thread in an iframe ("Audio thread in a webview"). No change to
  Strudel cures that; the engine page and the audio helper do.
- What is left on 2 cores is the scheduler: with the engine in a page, the sound had 0 underruns and the scheduler
  dropped 302-355 slots in 64 bars, because `Cyclist` ticks on a main thread that waits for a core. So the scheduler
  row is now the first one: the tick and the lookahead as options of `repl`, and the worker clock. Until then we wrap
  it from outside (stage 2 of the engine page).
- The drawing rows no longer decide whether a song stutters. They still lower the CPU of strudel.cc and of our editor
  with "Visuals in editor" on.
- The sample cache row is the only way down for memory: 430 MB on strudel.cc, about 400 MB in our engine page.
- The tooling row (seek, a slider value API, an output tap for meters) is worth more than before: the engine page
  needs each of them a second time, and we carry a wrapper for each.
- A scheduler that runs on the audio thread would end dropped slots for good. That is the engine replacement of
  0.10.0 (`doc/NEW_FEATURES.md` section 17), not a patch.
- We do not patch `node_modules` and do not fork Strudel ("Tooling" in `CLAUDE.md`). Upstream takes no code, issue
  or pull request written by an LLM, so each of these is the maintainer's to write; we bring the numbers.

A native engine (Rust or C in WebAssembly) is noted in `doc/TODO.md` under "Later". The first step is a spike
of upstream's `supradough` (already in `node_modules`, unused), which renders in the worklet.

## Suggested order

1. C2 (Stop), C3 (streams), C1 (no drawing under the Arrangement and Session): small, measured, nothing
   visible changes. Stopped 67 -> 3; song tab 188 -> 159; Arrangement 201 -> 101.
2. S1 (priority) and S3 (tick): the stutter fixes that need no redesign.
3. C6 (Rack in sight) and C7 (Faders drawing): the two views that cost most when shown.
4. C4 (frame-rate setting) and C8. Then C5 after a look at the pictures, also as the first upstream PR.
5. C9 and C10 as code hygiene.

Measured for the engine page alone: 186 -> 113 with its changes together. Expected, not measured: about 90
with C3 on top, against 128 for the same visuals on strudel.cc at full frame rate.

## Branches

Based on `a834674`. The branches are deleted; each is kept as the tag `archive/<branch>` on GitHub (for example
`archive/perf/rack`), and `archive/perf/rack-attr` holds the switches of the Rack attribution run. To work on one
again: `git worktree add <folder> archive/perf/<name>`. A worktree that links its `node_modules` to the main
checkout needs the link removed with `cmd /c rmdir <path>` before `git worktree remove`, or the main
`node_modules` is emptied.

| Branch | Holds | Report in `.strdltn/tmp/perf/experiments/` |
|---|---|---|
| `perf/stop-idle` | C2: `src/webview/frameGate.ts`, `src/webview/idleAudio.ts` | `stop-idle.md` |
| `perf/gate-streams` | C3 (5a02471, 0b893e7, b8bd53f), M1 (d1aaed3) | `gate-streams.md` |
| `perf/faders-draw` | C7 and the Show menu | `faders-draw.md`; results `fd-*.json` |
| `perf/rack` | C6, and the cap as a switch (`STRDLTN_RACK_FLAGS`) | `rack.md`; results `rack-fix.json` |
| `perf/engine-draw` | C1, C4, C5, C8 as build switches (`STRDLTN_PERF`, `src/webview/drawPerf.ts`) | none; results `ed-*.json` |
| `perf/host-parse` | C9. Drop `3223484` (a counter for the harness) and step 5 (`6515b3d`); `0e58a9e` is not measured | none; results `hp-*.json` |
| `perf/audio-memory` | The stutter hook, S1 and S3 as switches (`STRDLTN_PERF_FLAGS`) | `audio-memory.md` |
| `exp/render-ahead` | Render-ahead (dropped, see the drawer) and the sample prefetch (taken into the extension, off by default), as experimental settings | none; logs in `.strdltn/tmp/ra/` of the `extras` worktree |
| `perf/engine-gap` | C10 and the switches for our layers around patterns (`src/webview/gapPerf.ts`), on top of `perf/gate-streams` | `engine-gap.md` |

The experiments are proofs, not production code: switches, module-level state and `main.ts` over its size
limit. A production version of each follows the code standards in `CLAUDE.md`. The integration test reads
meters and spectrum in steps where the view may be hidden after C3 (`src/test/m0/docShots.ts:24`,
`clips.ts:135`, `rack.ts:59-64`): those steps need the view shown first.
