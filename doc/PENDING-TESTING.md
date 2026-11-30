# Pending Manual Testing

Live, branch-agnostic checklist of unverified features across branches and merges.
Agents update this file in place as features change - adding new checks, revising or
removing superseded checks, and deleting items once the maintainer confirms they passed -
so the maintainer can batch many features into one manual test pass. Checks are numbered by section (A, B, M, M5-, F, P, R, U, X): report results by that id.

Target: **desktop VS Code, Extension Development Host launched with F5**, workspace `music/`.

## Checks

Everything up to 0.6.0 passed on 2026-11-29.

| # | Do this | Should happen |
|---|---------|---------------|
| F1 | Open `examples/11-fm1-synths.strudel`, Ctrl+Enter | Drums, the OBERVAVE bassline (clearly audible), the XMOD GROWL acid, the pad and a S1VAVE stab play, nothing clips; strdltn::Devices shows four panels; the bassline pumps a little with the kick |
| F2 | With an FM-1 on SHRUB plugged in, open `examples/13-fm1-shrub-midi.strudel`, Ctrl+Enter | SHRUB plays the bass, its filter opens over 8 bars, the first macro moves. Without an FM-1 the drums play and nothing stops the song |
| D1 | With `examples/11-fm1-synths.strudel` playing, fold one OBERVAVE panel in strdltn::Devices with its arrow | The screen and F keys go, the knob grid with its search and group pills stays and still turns the sound; unfold brings the screen back |
| V1 | Open `examples/12-video.strudel`, Ctrl+Enter, and let it play to the end (about 6 min), or click the song bar near the end | The demo's sections, then the acid techno and the melodic techno sections in the same key, each hand-off swept by the DJ filter, and at the end the word "silence" alone with its echo |
| A1 | Open `examples/12-video.strudel`, Ctrl+Enter, click the strdltn::Arrangement tab | A ruler with 12 sections COUNTDOWN to END, one lane per part in its track color, clips where each part plays (kick from INTRO, roll and squelch only in ACID, perc and mbass only in MELODIC); the green playhead moves |
| A2 | In the Arrangement, click a bar number in the ruler, then a section block (for example DROP) | The song plays from that bar, then from the start of DROP; the bar.beat readout in the toolbar follows |
| A3 | Ctrl+wheel over the lanes, then wheel and Shift+wheel, then Fit; drag in the overview strip at the bottom | Zooms around the pointer, scrolls up and down and sideways, Fit shows the whole song; the overview drag scrolls. With Follow on, the view pages along with the playhead |
| A4 | Click M, then S, on a lane header | The label in the code gets `_` or `S` as with the Faders view, the part is heard muted or alone at once, its clips dim (M) |
| A5 | Click Session in the toolbar (or the layout button in the view's title) | A grid: parts as columns, sections as rows, filled cells in the track colors; the section that plays has a green bar on its scene button and progress bars in its cells |
| A6 | While playing, click the scene button of DROP | It blinks amber with a bars.beats countdown, then the song jumps to DROP exactly on the next bar line (no cut beat) and DROP turns green |
| A7 | Stop, then click a scene button | The song starts and goes straight to that section |
| A8 | Switch to another song tab, then back; switch the theme to a light one | The view follows the song in front and keeps its mode; text on light track colors stays readable |
| P1 | New song `zz.strudel` with `$lead: note("c3 e3 g3 b3").s("sawtooth")` and `$drums: s("bd*4, ~ sd ~ sd")`, open it in the Strudel editor | A fourth button after M / S / C on both part lines: three little notes on `$lead`, a pad grid on `$drums`; no button on a line like `$pad: s("sawtooth")` |
| P2 | Ctrl+Enter, then click the notes button of `$lead` | A tab `strdltn::Clip $lead` opens beside the song: keys on the left, one bar, the four notes in the part's color, a velocity stem under each, the green playhead moving |
| P3 | In the piano roll, click an empty place, drag a note up and right, drag the right edge of a note, select one and press Delete | Each gesture rewrites the `note("...")` string at once (a held note as `c3@2`, a note on top of another as a second line after `,`), the song plays the change without a stop, and one Ctrl+Z in the song undoes one gesture |
| P4 | Drag a velocity stem down, then add a note | `.velocity("...")` appears after `note(...)` and stays in step with the notes; the note gets paler |
| P5 | Change Bars to 2 and add a note in bar 2 | The string becomes `<[...] [...]>` and bar 2 plays every other cycle |
| P6 | Right-click a note | A small triangle on the note; the string gets `?` (then `?0.25`, `?0.75` on the next clicks) |
| P7 | Open the clip of `$n: n("0 2 4").scale("C:minor")` | Rows are scale degrees with their note names (`2 eb3`); editing writes degrees (`0 ~ 2 4`) |
| P8 | Open the clip of a part built by code, for example `note(irand(12).add(48))` | The tab says why it is read-only and shows the notes the engine plays (after one Ctrl+Enter); clicks change nothing |
| P9 | Click the pad grid button of `$drums` | A step sequencer: rows `bd` and `sd`, 16 steps with the beats marked, the playing step outlined in green, and a ring of the selected row on the right |
| P10 | Click a few steps, right-click a step, change Steps to 8 and back | The string changes at once (for example `bd*4, ~ ~ sd ~ ~ ~ sd sd`), a right-clicked step is hatched and written `sd?0.25`; 8 steps keep what fits |
| P11 | Select `bd`, turn the ring's knobs (drag, wheel or arrows): hits, steps, rotate | The ring redraws, the row's steps follow, the string gets `bd(3,8,2)`, and the Euclid pill lights; a click on one of its steps after that writes plain steps again |
| P12 | In strdltn::Arrangement, double-click a clip of a part with notes or drums | Its clip tab opens on that clip's first bar |
| P13 | Put the cursor in a part and run "strdltn: Open Clip Editor ... at the cursor"; in the native editor, right-click a line number of a part | The clip tab of that part opens (the line-number menu has "Open Clip Editor of this part") |
| R1 | Open `zz.strudel` of P1 (`setcps(0.5)` at the top), click the export button in the title of strdltn::Faders, pick 4 bars | `zz.mid` appears next to the song; a toast says 3 tracks, the notes and 120 BPM; Output > strdltn has a `midi file:` line |
| R2 | Open `zz.mid` in a DAW or a MIDI file viewer | A tempo track at 120 BPM in 4/4, a track `lead` with four notes a bar (c3 e3 g3 b3) on channel 1, a track `drums` with kick 36 and snare 38 on channel 10 |
| R3 | Run R1 again | A modal asks to replace `zz.mid`; Cancel keeps the old file |
| R4 | In the clip tab of `$lead`, click Render .mid | The same quick pick; `zz.lead.mid` holds one track besides the tempo |
| R5 | Mute `$drums` (M), render the song again from the Arrangement view's title button | The file has no drums track |
| R6 | In the clip tab of `$lead`, with the song stopped, click Rec | The song starts, the button says Armed, the status counts the beats down to the bar, then `count-in 4 3 2 1`, then `rec` with a percentage, the bar of the tab turns red |
| R7 | During R6, play four notes on a MIDI keyboard (or press A, D, G, K with the tab focused) on the beats | The notes appear in purple with a red outline as they are played; at the end of the bar the string becomes them (`c4 e4 g4 c5` for A D G K), and the song plays them at once |
| R8 | Turn Overdub on, Rec again, play one note between two others | The old notes stay and the new one is added |
| R9 | In the clip tab of `$drums`, Rec, then press A (kick) and W (snare) or hit pads that send 36 and 38 | The heard steps are outlined; at the end the rows `bd` and `sd` hold exactly the hits played (replace) |
| R10 | Rec, then click Stop during the count-in; Rec, then stop the song in the middle of the recording | The first writes nothing and says so; the second writes what was played so far |
| U1 | New song `zz-auto.strudel`: `setcps(0.5)`, `const VOL = slider(0.5, 0, 1)`, `$drums: s("bd*4, hh*8").gain(VOL)`. Open it in the Strudel editor, Ctrl+Enter, then click the empty red circle in Music Controls (or run "strdltn: Record automation") | The circle lights red and stays lit (it does not blink like Record) |
| U2 | While it plays, drag the VOL fader in strdltn::Faders up and down for two bars, then click the circle again | `zz-auto.arrangement.json` appears beside the song: `"VOL"` with a few dozen `[cycle, value]` lines, one per line, and `"on": true`. Output > strdltn says `automation: ... recorded VOL (n moves -> m points)` |
| U3 | Keep playing (or seek with the song bar back to where you started) and do not touch anything | The drums get louder and softer as you moved them, the VOL fader and the slider in the code move by themselves, and the number in the code does not change (no edit, the tab does not turn dirty) |
| U4 | Do U2 again with the inline slider in the code, then with a MIDI knob (`slider(0.5, 0, 1).knob(1)`) | Both are recorded the same way; only the range of bars you recorded over is replaced, the rest of the curve stays |
| U5 | Open strdltn::Arrangement | Under the parts, a lane VOL in the drums color: the curve with a light fill, small round breakpoints, the range 0 and 1 at the left, a red LED |
| U6 | In the VOL lane: click empty space; drag a point (with Snap on it lands on beats or bars); Shift-drag a point; double-click a point; select one and press Delete | A point is added; it moves and snaps; Shift moves it finely in value only; the double click and Delete remove it. The JSON file changes once per gesture (on mouse-up) and the sound follows |
| U7 | While the lane plays, drag the VOL fader by hand | The lane's LED goes grey, its curve turns dashed, the fader stays where you put it; Re-enable in the Arrangement toolbar and the circular arrow next to the circle in Music Controls light up. Click either: the lane plays again |
| U8 | Click the LED of the lane; press A in the Arrangement; click the arrow of the lane head | The LED switches the lane off and on; A folds or shows every lane; the arrow folds one lane to a thin strip |
| U9 | Rename `VOL` to `LOUD` in the code | The lane shows `VOL` in grey italics ("not a slider of this song") and does not play; the file keeps it |
| U10 | Edit `zz-auto.arrangement.json` by hand (change a value) and save it | The lane in the Arrangement redraws with the new value and plays it |
| M5-1 | New song `zz-m5.strudel`: `setcps(0.5)`, `const VOL = slider(0.5, 0, 1)`, `const CUT = slider(1200, 200, 4000)`, `$drums: s("bd*4, hh*8").gain(VOL)`, `$synth: note("c3 e3 g3 b3").s("sawtooth").lpf(CUT).midi('<your MIDI output>').midichan(2)`. Open it in the Strudel editor, Ctrl+Enter, look at strdltn::Faders | The toolbar starts with `ALL | CHAINS | MIDI`, CHAINS lit; under the toolbar a bar of 8 macro knobs, Map, 8 snapshot slots and Morph |
| M5-2 | Click MIDI | The parts shrink to their name and a purple jack, the Master and faders go; at the right a strip for your output, channel 2, with `synth` on it and a purple cable labelled `ch 2` from synth's jack; the strip's LED flashes with each note and your synth plays them |
| M5-3 | Click ALL, then CHAINS, then reload the window | ALL shows the full strips with the MIDI strips after a purple line; CHAINS hides the MIDI jacks and strips; after the reload the view you left is back |
| M5-4 | In MIDI, drag the purple jack of `drums` onto the device strip | The `$drums` line ends with `.midi('<port>').midichan(2)`, a second cable is drawn, the drums go to the synth; one Ctrl+Z in the song takes it back |
| M5-5 | Click `+ device`, pick your output and channel 3, Add; drag the jack of `drums` onto the new strip, then drag it off onto empty space | The new strip is dashed with Remove until a part uses it; the drop changes the line to `.midichan(3)`; the drag off takes `.midi(...)` and `.midichan(...)` out, the strip stays (dashed) |
| M5-6 | Change the channel select of the synth's strip to 5 | `$synth` gets `.midichan(5)` and the strip moves to channel 5 |
| M5-7 | Open a Codespace (or any remote window) with a song that has `.midi(...)`, click MIDI | A note in the device area says hardware MIDI needs desktop VS Code; the strips of the code are still drawn |
| M5-8 | In CHAINS, unfold synth, right-click the CUT fader, "Modulate (LFO)..." | A popover: 7 wave pills, Rate 4, Min 200, Max 4000, the code `sine.slow(4).range(200, 4000)`, and a curve with a green playhead moving while the song plays |
| M5-9 | Pick saw, Rate 2, Min 300, Max 3000, Apply | The `$synth` line reads `.lpf(saw.slow(2).range(300, 3000)/*lfo CUT*/)`, the filter sweeps, a chip `~ lpf` sits above M and S of synth, `CUT` shows as not used; click the chip, Remove LFO: the line is `.lpf(CUT)` again |
| M5-10 | Right-click Macro 1 > Map faders..., click the VOL fader of drums and the CUT fader of synth, press Escape; right-click Macro 1 > Edit mappings, Invert CUT, name it BUILDUP | The two faders get a red outline and `M1` while mapping; the popover shows VOL 0 to 1 and CUT 4000 to 200 after Invert; the knob is named BUILDUP |
| M5-11 | Drag BUILDUP up and down (Shift for fine), with Record Automation armed for one pass | VOL goes up while CUT goes down, the faders and the inline sliders follow, the numbers in the code change; lanes VOL and CUT appear in the Arrangement |
| M5-12 | Click snapshot 1 (empty), move VOL and CUT by hand, click snapshot 1 again, move them again, drag Morph to 50%; close and reopen VS Code | Slot 1 turns green on store; the click jumps the sliders back; Morph puts each halfway between where they were and slot 1; after the reopen `strdltn.index.json` holds `songs` > `zz-m5.strudel` and the macro and slot are back |
