<p align="center">
  <img src="doc/logo.jpg" alt="[str]dltn Live[code] - your IDE is your DAW" width="760">
</p>
<!-- SCREENSHOT SPEC: doc/logo.jpg
  Static project logo artwork (dark background, "[str]dltn Live[code]" typography with cyan "[str]" and "[code]").
  Do not recapture; keep existing file.
-->

# [str]dltn Live[code]

**[str]dltn Live[code] (pronounced "Stroo-del-ton") is a VS Code extension for Strudel live coding.
However it is much more than that, as it turns your editor in a DAW on top of Strudel.**

[Strudel](https://strudel.cc) is a language for making music with code. [str]dltn Live[code] embeds
the real Strudel, the same editor and the same sound engine as strudel.cc, and adds
features that you would expect of a DAW, but that play nice with the code on screen.

> **Your code is the song.** [str]dltn respects Strudel code as the one source of truth and only
> adds comfort on top. Every fader, knob, note or effect you touch is written into your song as
> ordinary Strudel, with no hidden files: copy the song into strudel.cc and it plays there.

> **[UNOFFICIAL NOTE]** [str]dltn Live[code] is an independent project. It is neither an
> official project nor a component of Strudel, and it is not endorsed or supported by the
> Strudel authors. It is an independent, AGPL-3.0-or-later derivative work that uses
> Strudel's published packages (`@strudel/*` on npm). For Strudel itself, see
> [strudel.cc](https://strudel.cc) and its source at
> [codeberg.org/uzu/strudel](https://codeberg.org/uzu/strudel). Please report problems with
> this extension [here](https://github.com/alienmind/strdltn/issues), not to the Strudel
> project. Run "strdltn: Diagnostics" from the command palette with the song open and paste
> what it copies into the issue: it names your editor, system and the song's audio state.

You can either use the specialized panels OR keep writing code OR a mix of both. Some of the features (more underway!):

- **Controls**: Play, Stop, Record, Render, Undo, Redo, BPM, Back/Forward Browser history,
  search and color filters in a dedicated top pane that stays visible while you browse.
- **Faders**: a strip per part of the song you play, with faders, level meters, mute, solo,
  sidechain cables you drag, and drag-and-drop from the Browser to add new tracks. Every
  change is plain Strudel code.
- **Arrangement and Session**, two modes of the song's own tab (buttons in its title bar): the song's
  `arrange()` sections on a timeline, a lane per part with a clip where it plays; and the Session, a grid
  that launches a whole section on the next bar, or one
  part alone (it loops that section while the others go on), without changing the code. A part can hold
  several clips, `"<A@4 B@8>".pickRestart(BASS)` over `const BASS = { A: "...", B: "..." }`: draw, move,
  resize, copy, paste, duplicate and delete them in the Arrangement as in Live, and launch any of them from
  its Session cell.
- **Piano roll and step sequencer**: a button beside a melody or drum part (or a double click
  on its clip in the Arrangement, or Expand on its first card in the Rack) opens it in a large popup
  over the song, one part at a time, while the Devices view keeps the part's Rack. Draw, move and stretch notes and set their
  velocity, or toggle steps, set a chance and turn an Euclid ring. Each edit is written back
  into the part's string as plain mini-notation, so the song still plays on strudel.cc.
- **MIDI clips**: Record in the piano roll or step sequencer plays a bar of count-in, then records a MIDI keyboard (or
  the computer keyboard, A to K) into the part, snapped to the grid, replacing or overdubbing.
  Render to `.mid` writes the song or one part as a MIDI file for any DAW. A right-click on a clip in the Arrangement
  copies it as a MIDI file, or pastes one there.
- **Split into tracks**: a song with all its instruments in one `arrange(...)` shows as one track. strdltn offers to
  give each instrument a track with its own clips, and does it only when every note stays the same.
- **Play a part from MIDI**: L beside M and S (in each Rack and on each Faders strip) lets your controller play the
  part in place of its notes, nothing written; A arms the part and records what you play into it, heard as you play.
  In MIDI MAP mode a click on a drum pad and a hit on your controller maps that pad (`// @pads sd=38`).
- **Automation**: arm Record Automation (the empty red circle in Music Controls) and every move
  of a slider while the song plays (in the code, on a fader, on a MIDI knob) is recorded. When you
  stop, it is written into the song as an `arrange()` curve in place of the slider, so it plays
  on strudel.cc too, and it shows as an editable curve under the parts in the Arrangement. Move a
  slider by hand and its curve steps aside (into a comment) until you click Re-enable.
- **LFOs and macros in the Faders view**: right-click a fader for
  Modulate (LFO): pick a wave, its rate and range, and it replaces the slider with
  `sine.slow(4).range(...)`. Eight macro knobs each turn several sliders at once (a macro is a
  slider in the song that the others read through `.range()`), and eight snapshots store every
  slider of the song, as `// @snapshot` lines, to recall or morph toward.
- **Effect rack and filter curve**: the Devices view shows a Rack for the part you clicked in the
  Faders view or put the cursor on: its pattern effects (fast, rev, euclid...) in code order, to
  drag into a new order, then the sound, then its audio effects in the order the engine plays
  them, then delay and reverb. Each card has knobs, a power LED that bypasses it as a
  `/* comment */`, and `+ Add effect` appends one. The filters draw as one curve over the part's
  live spectrum, with a node per filter to drag.
- **Stacks in the Faders view**: a part made of `stack(a, b, c)` is a group strip that unfolds into
  a strip per pattern, each with its own faders and an M and S that write `.hush()`.
- **Browser**: every sound, synth, drum machine, FM-1 firmware, snippet, song and function,
  with one search, colors, tags and drag-to-insert into code or the Faders view. Single-click any
  sound or synth to hear a timed 1-loop preview, even with no song open.
- **Tutorial game**: 20 short stages in 5 chapters, from a first kick to an arrangement. Each
  stage is a `.strudel` file with comments that say what to write; Verify (Ctrl+Alt+V) plays it
  and checks it in the real engine, says what is still wrong ("I hear 2 kicks per cycle, the stage
  wants 4"), and keeps a score with streaks, stars and ranks. Hardcore mode puts a clock on each
  stage. Play it from Reference > Tutorial in the Browser or from the Welcome tab.
- **Guided tour**: "strdltn: Start the guided tour" (or the Welcome tab, or Reference > Tutorial)
  walks through sounds, rhythm, notes, effects, parts, clips and sliders in 23 steps. A bubble
  points at the line of code, the Rack card or the fader to use, and the tour goes on by itself
  when you have done it; Skip writes the code for you. Each section opens a chapter of the game.
- **Your files**: songs, samples, firmwares and snippets are plain files in a folder, so
  they work with git, search and everything else in your editor.

> ### M-VAVE FM-1 Synths (WASM, FWSC, External Repos and Hardware MIDI)
>
> **Got an FM-1, or want its synths in software?** Open **Plugins > FM-1 Synths** in the
> Browser to browse all FM-1 synths in one unified category divided into **Installed** and
> **Available** (hover or click `?` for a technology guide, or click `+` to manage firmware
> repositories). Every row is tagged with its technology badge and filterable with
> `Runtime/...` and `Repo/...` chips:
>
> - **`WASM` (VIBE FM):** open-source builds from [The Firmware Hub](https://thefirmwarehub.com)
>   running inside Strudel's engine (`s("vibefm1:obervave")`) with ~1% CPU, sample-accurate
>   timing, live screen thumbnails, Screen popup, and Devices tab controls (desktop & Codespaces).
> - **`FWSC` (FM-1 Firmware):** real unmodified M-VAVE FM-1 `.fwsc` firmwares (~280+ Hub
>   synths plus custom repository URLs in `strdltn.firmware.repositories`): launch
>   **Run Native** (`fm1-live` 240 MHz JIT on Windows, macOS, Linux - zero dropouts for
>   SHRUB), or emulate lighter `.fwsc` synths in-editor (`s("fm1:<id>")`).
> - **`EXT` (External Repositories):** external synth repositories such as `shrub.audio`
>   (listing **SHRUB**) link directly to their official download page.
> - **`MIDI` (Hardware MIDI):** built-in profiles (**SHRUB**, **M-VAVE FM-1 Stock**) to play
>   a real M-VAVE FM-1 over desktop MIDI with CC maps and `Editor...` links.
>
> **Disclaimer - Experimental FM-1 Hardware Flashing (USE AT YOUR OWN RISK):** direct
> USB-MIDI SysEx flashing (`Flash to FM-1...`) is an experimental feature, **disabled by
> default**, and gated behind the `strdltn.experimental.fm1Flash` setting. Flashing
> firmware to hardware carries inherent risk. The `[str]dltn Live[code]` authors take **no
> responsibility** for bricked, corrupted, or damaged hardware - use entirely at your own
> risk.
>
> See `examples/07-vibefm1-obervave.strudel` and `examples/09-midi-out.strudel`.

![demo.strudel playing: the 4-pane Browser on the left, the Strudel editor with inline visuals in the center, and the Faders view with level meters and sidechain cables below](doc/screenshot-overview.png)
<!-- SCREENSHOT SPEC: doc/screenshot-overview.png
  File: doc/screenshot-overview.png
  Capture: Full VS Code window at 1440x900 (or 2880x1800 downscaled 50% to 1440x900).
  Workspace / Song: strdltn-template/demo.strudel open in the Strudel editor and actively playing.
  UI State:
    - Left side bar: [str]dltn Browser visible with Controls pane open at top (Play lit green, Stop, Record, Render, Undo, Redo, BPM, Back/Forward, search box, preview speaker, 7 color dots, Built-in), Library/Contents showing Drums or Sounds with rows and tag chips, Reference collapsed at bottom.
    - Center: Strudel editor showing demo.strudel with inline scopes/visuals, inline sliders, note outlines active, and knob buttons in the left gutter.
    - Bottom panel: Faders tab active showing Master strip first, then song strips (with bass unfolded to show inner blue faders), active green level meters, pump meters, knob buttons, and orange dashed sidechain ducking cables.
    - Status bar right: "strdltn: playing".
  Must show: All three main regions (4-pane Browser, Strudel editor with live visuals, Faders with meters and cables) clearly legible in one window.
-->

It also runs in **GitHub Codespaces**. That gives a second way to use it: keep each
music project as a repository and open it in a browser from any machine, with nothing
installed. Start from the template repository
[alienmind/strdltn-template](https://github.com/alienmind/strdltn-template): "Use this template", then open it in a
Codespace.

Free and open source, AGPL-3.0-or-later like Strudel.

This project is a fork of my former extension [vstrudel](https://github.com/alienmind/vstrudel)

## Install

**In VS Code:** download `strdltn.vsix` from the
[latest release](https://github.com/alienmind/strdltn/releases/latest). In the
Extensions view press `...` and choose "Install from VSIX...". Then make a file called
`song.strudel`, type `s("bd sd, hh*4")`, click in the code and press Ctrl+Enter.

**In Codespaces:** on GitHub press Code, Codespaces, `...`, "New with options", and
choose the configuration "[str]dltn Live[code] music (released extension)". Open
`demo.strudel`, click in the code and press Ctrl+Enter. The sound comes out of your
browser.

**Standalone app (experimental):** an app of its own, without VS Code, for Windows, Linux and macOS. Download
`strdltn-standalone-<platform>.zip` from the [latest release](https://github.com/alienmind/strdltn/releases/latest)
(`win32-x64`, `linux-x64`, `darwin-arm64` for Apple silicon, `darwin-x64` for Intel Macs), unzip it and run
`strdltn` (`strdltn.exe`, `strdltn.app`). The first start copies the template songs to `Documents/strdltn`
and opens them. The app is not signed, so the system warns the first time: on Windows SmartScreen press "More info",
then "Run anyway"; on macOS open it, then System Settings, Privacy & Security, "Open Anyway" (or run
`xattr -dr com.apple.quarantine strdltn.app` in a terminal); on Linux, if it stops with a message about the sandbox,
start it as `./strdltn --no-sandbox`. The Faders meters and the Rack's scope stay flat there; what works and what does not is in `standalone/README.md`.

## Requirements

**Editor:** VS Code 1.95 or later, on the desktop, in a browser (vscode.dev) or in Codespaces. VSCodium and other
builds of Code - OSS work too (install the `.vsix` as above). The experimental engine page
(`strdltn.experimental.engineHost`) needs a desktop VS Code with the integrated browser, 1.109 or later (only 1.149
was tried); a build without it, a remote window or vscode.dev plays the songs in their editors and says so once.

**Operating system:**

| System | Works | Notes |
|---|---|---|
| Windows 10 or 11, x64 | Yes, the system we test on | MIDI and the audio priority helper are in the extension |
| Windows on ARM (arm64) | Expected | Its binaries are built, not tried on a device |
| macOS, Intel or Apple silicon | Expected | MIDI is in the extension, unsigned like upstream's; the priority helper does not exist for macOS |
| Linux x64 or arm64, glibc | Yes, tried on CachyOS | MIDI needs `libasound.so.2` (ALSA). Real-time priority needs your user in an `audio` or `realtime` group; strdltn says what to do |
| Linux with musl (Alpine) | Partly | No MIDI |
| Codespaces, vscode.dev | Yes | Sound plays in your browser; no MIDI hardware |

**Hardware**, from what we measured with the 64-bar test song and every view open:

| | Minimum | Better |
|---|---|---|
| CPU | 4 cores or threads at full clock | More cores. On 2 slow cores songs stutter without the priority helper |
| Memory | 8 GB | 16 GB. VS Code with a song and every view open uses about 2-2.3 GB |
| Power | A laptop on the performance or balanced power profile | On power saver a laptop can run at a fifth of its speed, and songs break up |

What helps when a song stutters is in the user manual, "Song stutters".

**A song is a program.** Strudel code is JavaScript, here as on strudel.cc: playing a song runs it. In strdltn a song
runs in a page of its own that reads only its samples, its firmwares and the pack cache, not the rest of your workspace,
but it can use the network. Play songs from people you trust, or read them first. VS Code's Workspace Trust question
covers the folder a song came in.

## Features

**Editor**

- The real Strudel editor for `.strudel` files: the upstream packages, not a copy.
- Inline scopes, piano rolls and other visuals under the line that makes them.
- Sliders inside the code that you drag while the song plays.
- The notes that are sounding are outlined in the code.
- Hydra visuals behind the code.
- One button switches a file between the Strudel editor and the native VS Code editor.
- A stage beside the native editor: sliders and visuals, each with a name taken from
  your code.
- Edits from outside (git, another editor) show up at once, while it plays.
- An error in the code is underlined and listed in the Problems view, and the song keeps
  playing what worked last.
- A status bar item says what the song does (playing, stopped, error) and plays or stops
  it with a click.
- Settings for the theme of the editor (the 39 themes of strudel.cc) and its font. By
  default the font and size are those of your VS Code editor.
- Ctrl+. stops the song in front. Press it again to stop a song that plays in another
  tab. "strdltn: Stop all" stops every song.

**Faders and Music Controls**

- Controls pane at the top of the Browser (always reachable, collapsible): Play, Stop,
  Record, Render, song Undo and Redo, and the BPM of the song. Type a BPM to write
  `setcpm(<bpm>/4)`; double click it to go back to Strudel's default, 120.
  Bars sets the song's length: every part's clips and the automation curves end there.
  QUANT is Live's global launch quantization (None, 8 Bars to 1 Bar, 1/2 to 1/32 with the triplets): a scene or
  clip launch, a jump to a section and code you evaluate in the playing song all wait for its next boundary, with a
  countdown beside the bar counter and in the Session; Mute, Solo and the views' own edits are heard at once, as in
  Live. 1 Bar by default; None plays your code at once. The pick is written into
  the song as `// @quantize 1/4`, so it plays the same everywhere.
- Drag any sound, synth, drum or FM-1 firmware from the Browser onto the Faders view strip area
  to append a new playable `$name:` strip at the bottom of the song.
- A mixer in the bottom panel, next to Terminal: one strip per chain of the song in front
  (`$kick:`, `bass:`), side by side as in the Session view of Live.
- A strip shows the slider in the chain's `.gain()` as a fader. Unfold it to see every
  other slider of the chain. A slider assigned to a constant (`const KICK_VOL =
  slider(...)`) shows in the chain that uses the constant.
- M and S on each strip, above its scope. M mutes and S solos the chain, written as
  upstream's own labels (`_kick:`, `Skick:`); a song that plays is updated at once.
- A click on the gain fader's triangle, without dragging it, takes the gain fader out of the
  code; on a chain without one, the dim triangle puts one in (`.gain(slider(1, 0, 1))`). A
  gain that comes from a knob or a pattern keeps working: the fader scales it.
  The gain's value shows in the corner of the strip's scope.
- The jack at the foot of a strip tells its orbit when the mouse is over it.
- Sidechain cables: a chain with `.duck("2:3")` is cabled to the chains on those orbits.
  Drag from the jack at the foot of a strip onto another strip to duck it; pull a cable off
  by its end to stop. The code gets the `.duck()`, and an `.orbit()` of its own for a
  target that had none.
- A fader changes the sound at once and the number in the code a moment later, like the
  slider in the code. Moving the slider in the code moves the fader.
- A pump meter under the faders of each strip: it pumps with the chain's notes while the
  song plays, green when the chain has `._scope()`, a gray flat line when not. A click
  adds or removes `._scope()`.
- A song or snippet without `$:` labels shows as one strip named after the file.
- The Faders view comes to the front when a song starts playing, unless the song tab shows the Arrangement or the Session, or the Devices tab is in front.
- The window button in the Faders view's title floats it in a window of its own. The dock
  button, or closing that window, puts it back in the panel.

- A part made of `stack(...)` shows as a group: the part's strip with its outer gain, and under "3 in stack" a strip
  per pattern of the stack inside the group's border (a nested stack is a group inside it). A pattern's M writes
  `.hush()` at its end, its S hushes the other patterns of the stack; a duck cable lands on the pattern when only
  some patterns play on the ducked orbit.
- A level meter behind each strip's gain fader, as in Live: two bars on a 0 to 60 dB scale, and the highest peak
  above them, orange when it went over 0 dB. A click starts the peak again. A Master strip, first, meters the whole mix; unfold it for the global sliders (in
  `setcps()`, or used by no chain).

**Render and record**

- Record, the red circle in Music Controls: plays the song and records what you hear into a `.wav` and an `.mp3` next to
  it. Click again, or Stop, to end the take. Each take is kept.
- Render audio, the arrow down: plays the whole song once from the start with the sound off, and writes it into
  `<song>.wav` and `<song>.mp3`. It takes as long as the song; a notification shows it, and its Cancel stops it. A
  song says its length with `// @length <cycles>` in its header; without it, 16 cycles (setting
  `strdltn.render.cycles`). Everything you hear is in it, firmwares included; MIDI devices stay quiet meanwhile.
- The MP3's bitrate is the setting `strdltn.render.mp3Bitrate` (320 kbit/s by default).
- Renders and recordings show under Render in the Library. A click plays one.
- Render to MIDI file: the note button beside Render in Music Controls (or "strdltn: Render to MIDI file" in the
  Command Palette, or Render part .mid in the piano roll or step sequencer for one part) asks how many bars and writes `<song>.mid`
  (or `<song>.<part>.mid`): a tempo track and one track per part, notes on channel 1 (or `midichan`), drums as General
  MIDI drum notes on channel 10.
- One clip as a MIDI file: right-click it in the Arrangement. Copy as MIDI file puts a `.mid` on the clipboard, to paste in
  a file browser; Export as .mid asks where to write it; the `.mid` chip in the toolbar is the picked clip, to drag out.
  Paste MIDI file takes a `.mid` copied in a file browser, Import .mid here asks for one. The clipboard needs strdltn on
  your own computer: in a Codespace use Export and Import. On Linux it needs `wl-clipboard` or `xclip`.

**Devices**

- A Devices tab in the bottom panel, next to the Faders view: one panel per firmware that plays
  (`s("vibefm1:obervave")`), with the firmware's own screen, its six soft keys F1 to F6
  and its parameters as sliders. The mouse wheel over the screen turns its DATA knob.
- Fold a panel, fill the view with it, or take it out into a tab of its own.
- The window button in the Devices view's title floats the whole view into an editor tab, to drag beside or under the
  song or the Faders tab. The dock button, or closing the tab, puts it back in the panel.
- The Rack, first in the Devices view: the cards of the part clicked in the Faders view or under the cursor, left to
  right as the sound goes. Pattern FX (`.fast()`, `.rev()`, `.euclid()`, `.echo()`...) in the order of the code; drag
  one onto another to change the order. Then the Source (`note`, `s`, `bank`), the audio FX in the engine's own order
  (filters, vowel, coarse, crush, shape, distort, tremolo, compressor, pan, phaser, postgain) and the sends (delay,
  reverb, DJ filter, duck). Related calls are one card: `.delay(.4).delaytime(.25).delayfeedback(.4)` is a Delay with
  three knobs. Any other call is a card titled by its name, with a knob or a text for each argument as Strudel's own
  reference describes it, so a function a new Strudel adds shows up with its knobs.
- The sound of a part has its own card: a synth is an Oscillator with its wave, its harmonics and a button for each other
  wave; a sample shows its waveform. The Drum Rack shows the machine its sounds come from, such as the Roland TR-909, as a
  small photo or drawing. The photos are from Wikimedia Commons; their authors are in `dist/MACHINE-PHOTOS.txt`.
- A pattern function's card shows what it did to the notes: `.rev()` draws a cable from where each note was to where it
  plays now, `.euclid()` a ring, `.jux()` left and right, `.degrade()` the notes the dice threw out, `.chop()` the cuts
  of the sample. Which device shows which function is in [doc/DEVICES.md](doc/DEVICES.md).
- The synths have devices too: Wavetable with its 22 warp modes, FM with eight operators, Harmonics with a bar per
  partial, Pulse Width, Vibrato, Byte Beat, ZzFX. `.lfo()`, `.env()` and `.bmod()` are modulators that name the control
  they move. A control only SuperDirt reads says so.
- A knob on a `slider(...)` moves the sound at once. A knob on a plain number writes it when you let go; right click
  for Pin as slider. A value that is a pattern or a signal shows its code on the knob and stays as it is. The power LED of a
  card bypasses it by putting its calls in a `/* comment */`, so the song still plays on strudel.cc; one undo
  each. `+ Add effect` appends an effect with its default values.
- The filter cards share one curve from 20 Hz to 20 kHz: the response of the part's low-pass, high-pass and band-pass
  over its live spectrum, dashed where a pattern or an envelope moves the cutoff, and the formants of a `.vowel()`.
  Drag a node (left and right is the frequency, up and down the Q), the wheel on a node for fine Q, a double click
  where there is no filter adds one there; 12dB, 24dB and Ladder write `.ftype(...)`.
- A turned knob changes the sound only. Right click a knob for "Copy `.vp(...)`" or for
  "Insert slider", which writes `const PAD_A_CUTOFF = slider(...)` above the part and
  `.vp("a_cutoff", PAD_A_CUTOFF)` on it, in one undo step.
- `.vp("a_cutoff", 64)` sets a firmware parameter from the code at each note, by its id, its
  name or its number, patterned or on a slider. `.midi("vibefm1:obervave")` sends a part's
  notes and CCs (with its `midimaps`) to the firmware that runs in the song instead of a
  MIDI port.
- What a firmware saves (its patterns, sounds and settings) is kept in
  `.strdltn/firmware-store/<id>/` of the project and given back when it starts again.
- "strdltn: Clear firmware cache" deletes the firmwares, pictures and the fm1-live runner
  downloaded into VS Code's storage, after a confirmation.

![OBERVAVE playing on two orbits, each with its own live screen, F1-F6 keys and parameter sliders in the Devices tab](doc/screenshot-devices.png)
<!-- SCREENSHOT SPEC: doc/screenshot-devices.png
  File: doc/screenshot-devices.png
  Capture: Cropped bottom panel (Devices tab) or full window showing Devices prominently (~1440x420 or half-size crop).
  Workspace / Song: strdltn-template/examples/07-vibefm1-obervave.strudel open and playing.
  UI State:
    - Bottom panel switched to the Devices tab.
    - At least two OBERVAVE device panels side by side (orbit 2 bass and orbit 3 pad, e.g. "56 DEEP BASS" and "44 DARK PAD").
  Must show: Each panel's live 480x320 firmware display, the six soft keys F1 to F6 underneath, parameter sliders on the right, and fold/maximize/pop-out buttons in each panel header.
-->

**Browser**

- A Browser in the side bar, like the browser of Ableton Live, in one view with four panes:
  **Controls** (Music Controls with Undo/Redo, Back/Forward browser history beside the
  search field, preview toggle, seven colors, and Built-in switch), **Library** (Sounds,
  Drums, Samples, Plugins > FM-1 Synths, Render, MIDI, Songs, Snippets), **Contents**
  (renamed **Results** while searching, with tag chips, flat rows and details pane), and
  **Reference** (every function of Strudel). Picking a category folds Library and Reference
  so Contents fills the height below Controls.
- Back and Forward history buttons (`Alt+Left` / `Alt+Right` or mouse side buttons) step
  through previous searches, categories and pane states.
- Hot-swap a sound while the song plays: put the cursor on a sound of `s("...")` or on
  `.bank("...")` and press `Ctrl+Alt+H` (or the Hot-swap button beside the search). The
  Browser lists the sounds of the same kind (every kick, or every bank with a `bd`); Up and
  Down write the next one into the playing song, Enter keeps it, Escape puts the original
  back. The swap is one Undo step of Music Controls, and Escape leaves none.
- **Visuals in editor**, the switch under the search, off by default: off, the Strudel editor of a song draws no Hydra, no
  scopes, no piano rolls and no highlight while it plays, which saves CPU on a slow computer. It is the setting
  `strdltn.visuals.inEditor` and holds after a reload.
- Search by name, bank, folder, description or tag. Every word must match. `#kick`
  looks only at tags.
- Tags come by themselves from the names: Kick, Snare, Hihat... for drums, Bass, Pad,
  Keys... for instruments, the maker of a drum machine, `Runtime/...` for FM-1 synths,
  and where a sound comes from. Click a chip to filter, Ctrl+click to take several of a
  group.
- Put anything in a collection: the tag button on a row, the color dots under the
  selected item, or the keys 1 to 7 (0 clears). Your own tags come from the same button
  ("Edit tags...") or the "Tags..." button. They are kept in `strdltn.index.json` in your
  project, so they travel with it. Tags of a snippet go into its own header.
- Save a search: it becomes a row under Collections.
- Single-click preview works for every sound and synth (samples, drum machines, plain
  waves, soundfonts, `supersaw`, `zzfx`, VIBE `.wasm`, emulated `.fwsc`, and hardware
  MIDI profiles), even with no song open. Each preview plays for 1 loop (of the active
  song, or 120 BPM when no song plays), fades out smoothly over 0.5 s, and disposes
  cleanly; pressing Stop cuts it off at once.
- Drag and drop any row from the Browser into the Strudel editor or native editor to insert
  a complete playable `$name:` line with an example pattern and gain slider (or bare name
  inside `"..."`), drag an effect function (like `lpf` or `room`) onto an existing chain
  line to append it, or drop any instrument onto the Faders view to append a new strip.
- A click on a sound never types. Enter, a double click (not on a snippet, which opens its
  file) or the insert button types the code at the cursor. A bank in the Drums tree has a
  button on hover that types `.bank("...")`.
- A pane at the bottom shows the selected item: its tags, a snippet's description and
  code, a function's parameters and an example, or an FM-1 synth's screen/editor buttons.
- A song can be inserted at the cursor too (its code, without its header), and a function
  has "Insert an example".
- "User manual (PDF)" under the Reference opens the manual of the latest release.
- The list is there as soon as VS Code starts, before you open a song.

![Plugins > FM-1 Synths in the Browser showing Installed, Hardware (MIDI) with SHRUB, and Available VIBE WASM and FWSC firmwares](doc/screenshot-fm1-synths.png)
<!-- SCREENSHOT SPEC: doc/screenshot-fm1-synths.png
  File: doc/screenshot-fm1-synths.png
  Capture: Cropped Browser side bar (~360px wide, full height) showing Plugins > FM-1 Synths.
  Workspace / Song: strdltn-template/ workspace open (at least one installed firmware or default hub catalog loaded).
  UI State:
    - Controls pane open at top.
    - Library folded after clicking Plugins > FM-1 Synths (or showing FM-1 Synths > Installed, Hardware (MIDI), Available).
    - Contents pane showing Runtime chips (Runtime/VIBE WASM, Runtime/FM-1 Emulated, Runtime/Hardware MIDI), FM-1 rows with screen thumbnails and color-coded WASM (green), FWSC (orange) and MIDI (purple) badges, with SHRUB (FM-1 Hardware) selected so the Details pane at the bottom shows CC 74 / CC 16-19 details and the "Editor..." button.
  Must show: Runtime chips, color-coded WASM / FWSC / MIDI badges, screen thumbnails on VIBE rows, and SHRUB details with the Editor button.
-->

**Sounds**

- All the sounds of strudel.cc: drum machines, piano, the VCSL instruments, the General
  MIDI soundfonts, the synths.
- Your own samples: audio files in a `samples/` folder are sounds, with no setup. New
  files appear without a reload.
- Sample packs from GitHub (`samples('github:user/repo')`) or from any address
  (`samples('https://.../strudel.json')`) are listed before you press play, get their
  own group, and are copied into your project so they play offline.
- Commands show how much space the copies take, and delete them.
- Synths from [The Firmware Hub](https://thefirmwarehub.com): browse and install VIBE FM
  (`.wasm`, played as `s("vibefm1:<id>")`) and real FM-1 (`.fwsc`, emulated as
  `s("fm1:<id>")`) firmwares right from **Plugins > FM-1 Synths**, drop local `.wasm` or
  `.fwsc` files into `firmware/`, or load by URL with `firmware('https://.../name.wasm')`.
  Hardware MIDI profiles (**SHRUB**, **FM-1 Stock**) target a real M-VAVE FM-1 over desktop
  MIDI with built-in CC maps. The firmware can change per step
  (`s("vibefm1:<obervave sloop>")`) and `.progNum()` picks its sound. Effects on its line,
  such as `.room()`, do not reach a firmware yet.

**Snippets**

- The `.strudel` files in your `lib/` folder are the Snippets of the Browser, grouped by
  category, with their tags.
- Two buttons on each snippet: one inserts the code at the cursor, one opens the file.
- Snippets describe themselves in comments at the top of the file.

**Projects**

- Songs, samples and snippets are plain files: git, search and folders work as usual.
- The Songs of the Browser are every `.strudel` file of your project, by folder. A click
  opens one.
- Songs are files there too: `+` on Songs (or "strdltn: New Track") makes
  `New Track.strudel` with a starter beat in the picked folder, opens it and lets you type
  its name. F2 or the right-click menu renames a song or a snippet; the menu also has Reveal
  in Explorer, Reveal in File Explorer, Copy path and Delete (to the trash, after a
  question, and a song that plays stops first).
- More folders of songs, outside the project or in it, show as Places under Songs: list them
  in the setting `strdltn.browser.folders`.
- MIDI on desktop: Strudel's `.midi()` plays a synth or a drum machine on a MIDI device,
  in time with the sound, and `midin()` and `midikeys()` read a controller or a keyboard.
  `midimaps()` and `defaultmidimap()` name the CCs. The Library's MIDI category lists your
  devices; a click types `.midi('name')` or `midin('name')`. See `examples/09-midi-out.strudel`.
  To see what a controller sends, run "strdltn: Show MIDI messages in the Output": every
  message in and out shows in Output > strdltn. MIDI support comes with the extension, nothing
  to download: node-midi with RtMidi (both MIT), built for Windows, macOS and Linux on x64 and
  arm64. On another system (Linux with musl, for example) MIDI stays off.
- **Priority helper (Windows).** Inside VS Code a song's sound runs at a lower priority than in a
  browser tab, and breaks up first when the computer is busy. A small helper that comes with the
  extension (strdltn-priority-helper, MIT) gives it the browser's priority back while it plays.
  The licenses of these native parts are in `THIRD-PARTY-NOTICES.txt` in the extension.
- **Line actions (`M` / `S` / `C`)** left of the line numbers in the Strudel editor: click
  `M` to mute a chain, `S` to solo it, or `C` (MIDI Capture) on any `slider(...)` line to
  map a physical MIDI knob, each with hover tooltips. A fourth button on a melody or drum
  part opens its piano roll or step sequencer.
- **Native FM-1 emulation (`fm1-live`):** click **Run Native** on **SHRUB** (with your own
  `SHRUB.fwsc`) or any `.fwsc` firmware to run it natively at 240 MHz JIT on Windows, macOS
  (Apple Silicon), and Linux. The extension does not ship `fm1-live`: the first click
  asks to download it from the fm1-emu GitHub release, with a warning that shows the URL.
- VS Code's keys in the Strudel editor: Ctrl+F finds, Ctrl+H replaces, Ctrl+G goes to a
  line, Ctrl+D selects the next match, Ctrl+Shift+L every match. Change them in Keyboard
  Shortcuts under `strdltn.editor.*`.
- Help while typing, in both editors: the signature of the call you are in with the current
  argument in bold, and the function names to complete, from Strudel's reference.
- A template to start from, with a demo song, examples and a library of snippets.
- Runs in GitHub Codespaces: fork, open, play.

Experimental, off by default: `strdltn.experimental.fm1Flash` enables direct USB-MIDI SysEx
flashing of `.fwsc` firmwares onto M-VAVE FM-1 hardware. Use at your own risk; the authors
take no responsibility for bricked or damaged hardware.

Not there yet: MIDI in Codespaces, sound across a switch of editor, the Marketplace.

## A closer look

### The Strudel editor

`.strudel` files open in the editor of strudel.cc: inline scopes and piano rolls under
the line that makes them, sliders inside the code, and an outline on the notes that are
playing. Hydra visuals work too.

A button in the title bar switches the same file to the native VS Code editor, for
bigger edits with your own keys and extensions. Press play there and a
stage opens in the strdltn::Visuals tab of the bottom panel, next to the Faders view, with the visuals of the song. Each is named from your code:
the name of the pattern (`$kick:`), the name of a variable, the comment above the line,
or the code itself. The sliders are faders in the Faders view.

![The native VS Code editor with the stage below it showing named visuals, and the Faders view in the bottom panel](doc/screenshot-stage.png)
<!-- SCREENSHOT SPEC: doc/screenshot-stage.png
  File: doc/screenshot-stage.png
  Capture: Full VS Code window at 1440x900 (or half-size downscale from 2880x1800).
  Workspace / Song: strdltn-template/demo.strudel (or an example with inline scopes) switched to the native VS Code text editor (Ctrl+Alt+M) and playing.
  UI State:
    - Top editor group: native VS Code editor showing Strudel code with syntax highlighting and knob icons in the gutter left of line numbers.
    - Lower editor group: Stage panel showing live named visuals/scopes (each labeled from its chain or comment).
    - Bottom panel: Faders visible with live meters and strips.
  Must show: Native VS Code editor on top, Stage with named scopes underneath, Faders at the bottom.
-->

[Hydra](https://hydra.ojack.xyz) works as on strudel.cc: call `initHydra()` and the
visuals draw behind your code, driven by your pattern.

![Hydra procedural visuals rendering behind the Strudel editor code](doc/screenshot-hydra.png)
<!-- SCREENSHOT SPEC: doc/screenshot-hydra.png
  File: doc/screenshot-hydra.png
  Capture: Full VS Code window at 1440x900 (or half-size downscale from 2880x1800).
  Workspace / Song: strdltn-template/examples/06-hydra.strudel (or demo.strudel during a Hydra drop) open in the Strudel editor and playing.
  UI State:
    - Strudel editor focused and playing so Hydra canvas renders vivid geometric/shader shapes behind the code text.
    - Code text legible over the Hydra background; active notes outlined.
  Must show: Live Hydra visuals visible behind the Strudel code inside VS Code.
-->

Edits made outside the editor, by git or another editor, show up at once, even while the
song plays.

### The Faders view and Music Controls

![The Faders view: Master strip first, strips per chain with level meters, gain faders, inner sliders, M/S, knob buttons, pump meters and orange sidechain cables](doc/screenshot-music.png)
<!-- SCREENSHOT SPEC: doc/screenshot-music.png
  File: doc/screenshot-music.png
  Capture: Cropped Faders bottom panel (~1440x360).
  Workspace / Song: strdltn-template/demo.strudel playing.
  UI State:
    - Title bar of the Faders view visible (Expand all, palette, plug icons).
    - Master strip first with active stereo green meter and peak dB readout.
    - Chain strips side by side (kick, bass unfolded showing inner blue faders, pad, hats, vocals, etc.), M and S buttons, knob buttons under faders, active green pump meters, jacks at the foot, and orange dashed sidechain cables from kick to ducked strips.
  Must show: Master strip, unfolded inner blue faders, stereo level meters with peak dB, M/S, knob buttons, pump meters, and orange dashed ducking cables.
-->

The bottom panel has a tab called Faders, for the song in front. Each part of the song
(`$kick:`, `bass:`) is a strip with its faders and level meter. M mutes, S solos, a click
on the gain fader's triangle adds or removes it. Drag from the jack at the foot of a strip
onto another strip and the first ducks the second (`.duck()`); pull the cable off to stop.
The Faders follow the cursor, as the Devices view does: the Master strip is always there,
and with the cursor in a part you see that part's strip. Select several parts to see
theirs, or the whole song (Ctrl+A) to see every strip. A strip you do not see is not
drawn, and its part is not metered. Expand all and Collapse all in the title bar
unfold or fold the strips you see. A strip whose fader is mapped to a knob of your MIDI
controller stays shown wherever the cursor is, so you see what the knob moves.
Drop any instrument from the Browser onto the Faders view strip area to append a new strip.
Music Controls (Play, Stop, Record, Render, Undo, Redo, BPM) sit in the top **Controls**
pane of the Browser. Every change is an edit of the song, so Undo takes it back.

### The Browser

<img src="doc/screenshot-browser.png" alt="The 4-pane Browser: Controls at top with Play/Stop/Record/Render/Undo/Redo/BPM, Back/Forward and search, Library tree, Contents with chips and details, and Reference" width="300" align="right">
<!-- SCREENSHOT SPEC: doc/screenshot-browser.png
  File: doc/screenshot-browser.png
  Capture: Cropped Browser side bar (~320-360px wide, ~750-900px tall).
  Workspace / Song: strdltn-template/ workspace open.
  UI State:
    - Four stacked pane headers visible inside the Browser view: Controls (open), Library (showing Sounds, Drums, Samples, Plugins > FM-1 Synths, Render, MIDI, Songs, Snippets), Contents (open with tag chips, sound rows and Details pane at bottom), and Reference (collapsed at bottom).
    - Controls pane clearly shows: Music Controls row (Play, Stop, Record, Render, Undo, Redo, BPM), Back/Forward arrows beside the Search box and speaker preview toggle, and the row of 7 color dots + Built-in toggle button.
  Must show: All four pane headers (Controls, Library, Contents, Reference), Back/Forward and Undo/Redo buttons, colors + Built-in row, and Contents rows with chips.
-->

The [str]dltn Live[code] icon in the activity bar opens the Browser, one view with four
panes: **Controls**, **Library**, **Contents** (called **Results** while searching), and
**Reference**. Controls stays open at the top so transport, history, search and quick
filters remain reachable while Library and Reference auto-fold to give Contents full height.

- **Controls.** Music Controls (Play, Stop, Record, Render, Undo, Redo, BPM), Back and
  Forward history buttons (`Alt+Left` / `Alt+Right`) beside the search field (Ctrl+F /
  Ctrl+Alt+F, Esc clears) and speaker preview toggle, seven color dots (right click to
  rename; 1 to 7 color rows, 0 clears), and the Built-in switch (everything / Built-in /
  Not built-in).
- **Library.** Collections (your saved searches) and the category tree: All, Sounds
  (Synths, Soundfonts, Wavetables), Drums (by bank, with `.bank("...")` on hover), Samples,
  Plugins > FM-1 Synths (Installed, Available), Render, MIDI, Songs,
  Snippets.
- **Contents / Results.** The Filter button next to the colors opens every tag group; the picked tags stay as pills under the colors and narrow the flat list; rows show their group as
  dim text. Arrow keys move, Enter inserts (or opens a song), Space plays, drag and drop
  inserts a playable `$name:` line into code (or appends an effect onto a chain, or adds a
  strip in the Faders view).
- **Reference.** Every function of Strudel with parameters, descriptions and "Insert an
  example", plus "User manual (PDF)" under the list. Tutorial lists the stages of the tutorial
  game by chapter with the stars you won; Play opens one.
- **Details.** At the bottom of Contents: seven color dots, "Tags..." button, tags,
  description, code/parameters, and FM-1 Screen / Editor buttons.

The speaker button beside the search turns single-click preview on or off. Every sound and
synth (samples, drum machines, plain waves, soundfonts, `supersaw`, `zzfx`, VIBE `.wasm`,
emulated `.fwsc`, and hardware MIDI profiles) plays a 1-loop preview with a smooth fade-out
and automatic disposal, with or without an open song. While a song plays, previews start on
the next beat.

Colors, your own tags and saved searches are kept in `strdltn.index.json` at the root of
your project. Commit it and they travel with your songs.

Your own samples need no setup. A folder `samples/kick/` with audio files in it becomes
`s("kick")`, and `s("kick:1")` is its second file. A new folder shows up a few seconds
after you copy it in.

A song can load a pack from GitHub with `samples('github:user/repo')`, or from any
address with `samples('https://.../strudel.json')`. The pack shows up in the Browser
when you open the file, and it is copied into `.strdltn/` in your project, so next time
it plays without the network. That folder ignores itself for git. "strdltn: Show sample
pack cache size" says how much it holds, and "strdltn: Clear sample pack cache" deletes
it.

### Snippets

Put `.strudel` files in a `lib/` folder and they appear under Snippets in the Browser,
grouped by category. Select one to see its description and its code below the list. The
first button on the row inserts the code at the cursor, the second opens the file.

A snippet describes itself in comments at the top:

```
// @title Four on the floor
// @category drums
// @details Kick on every beat, clap on 2 and 4, open hat on the off beat.
// @tags house, techno, 909
// @by alienmind
s("bd*4, ~ cp ~ cp, [~ oh]*4").bank("RolandTR909")
```

A long value goes on over the next lines, indented two spaces after the `//`:

```
// @details Kick on every beat, clap on 2 and 4,
//   open hat on the off beat.
```

Only the code is inserted. The categories are `drums`, `bass`, `melody`, `chords`,
`texture`, `effect`, `function`, `song` and `visual`.

### Errors and the status bar

When the code has an error, the song keeps playing what worked last. The error is
underlined in the native editor, listed in the Problems view, and the status bar item
turns red with the message. The item also says whether the song plays, and a click on it
plays or stops.

If the music stutters, run "strdltn: Performance check" while the song plays: one line per thing that decides it
(power profile, the song's thread priorities, the sound buffer, the underruns so far), each marked `[ok]`, `[ko]`,
`[wr]`, `[in]` or `[--]`, with what to do under a line that failed, and a Copy button for an issue. "strdltn: Measure
audio" lists, bar by bar, the notes that came late or were dropped and the gaps in the sound.

### Settings

The gear in the Browser's title bar, or at the right of a song tab's buttons, opens the settings of strdltn,
grouped as Performance, Editor, Views, Sounds and Samples, Render, Devices and Firmware, and MIDI.

| Setting | Does |
|---|---|
| `strdltn.editor.theme` | The color theme of the Strudel editor, one of the themes of strudel.cc |
| `strdltn.editor.fontFamily`, `strdltn.editor.fontSize` | Its font. Empty and 0 take the font of your VS Code editor |
| `strdltn.editor.autocomplete` | The list of names while typing in the Strudel editor. Default on |
| `strdltn.samplesFolder` | The folder of your own samples. Default `samples` |
| `strdltn.libFolder` | The folder of your snippets. Default `lib` |
| `strdltn.browser.folders` | More folders whose songs show under Songs in the Browser, each as a Place. Relative to the project, or absolute |
| `strdltn.remoteSamples.cache`, `strdltn.remoteSamples.maxFiles` | Whether packs are copied into the project, and up to how many files |
| `strdltn.faders.cables` | Draw the sidechain cables in the Faders view. Off saves the drawing; the ducks keep working. The eye in the view's title bar sets it too. Default on |
| `strdltn.devices.animations` | What moves by itself inside the devices (the song's line, the dots of signals, sweeps, the spectrum). Off saves CPU on a slow computer. The button in the view's title bar sets it too. Default on |
| `strdltn.visuals.frameRate` | Frames a second of a song's visuals (scopes, piano rolls, the highlight, Hydra): 60, 30 or 15. 30 saves about a fifth of the CPU of a song with visuals. Default 60 |
| `strdltn.engine.highPriority` | On Windows (x64 and arm64) and on Linux (as far as your account allows): give a playing song the audio priority a browser tab has, so the sound does not break up when the computer is busy. Default on |
| `strdltn.engine.latency` | The output buffer of a song: `interactive` (smallest, as strudel.cc), `balanced`, `playback` or a number of seconds. Larger is steadier on a slow computer and makes every sound later, which you feel playing a MIDI keyboard. Applies to song tabs opened after the change. Default `balanced` |
| `strdltn.panels.autoHide` | Hide the Faders, Devices and Visuals tabs while other code is in front and no song plays. Default on |
| `strdltn.firmware.repositories` | Custom FM-1 firmware repository URLs shown alongside The Firmware Hub and `shrub.audio` |
| `strdltn.experimental.fm1Flash` | Experimental (off by default, USE AT YOUR OWN RISK): enable USB-MIDI SysEx flashing of `.fwsc` firmwares to M-VAVE FM-1 hardware. No responsibility for damaged hardware |

## Keys

| Key | Does |
|---|---|
| Ctrl+Enter | Play, or update the playing pattern |
| Ctrl+. | Stop the song in front. Again: stop the song that plays in another tab |
| Ctrl+Alt+M | Switch between the Strudel editor and the native editor |
| Ctrl+Alt+H | Hot-swap the sound under the cursor: Up and Down in the Browser, Enter keeps, Esc reverts |
| Ctrl+Alt+V | In a tutorial stage: play it and check it (Verify) |
| F2 | In the Browser, on a song or a snippet: rename its file |

On a Mac use Cmd in place of Ctrl.

The first time you press play from a button or from the native editor, the page may ask
for one click ("Click to enable audio"). Browsers do not start sound without a click.

## The music template

[alienmind/strdltn-template](https://github.com/alienmind/strdltn-template) is a starting point for a music project
(in this repo it is the submodule `strdltn-template/`):

| Folder | Holds |
|---|---|
| `demo.strudel` | A first song |
| `examples/` | Songs to learn from and to play, from a first beat to full tracks |
| `lib/` | Snippets: drums, bass lines, chords, effects, helper functions |
| `samples/` | Your own audio files |
| `reference/` | Every Strudel function and the strudel.cc tutorial as text, to look things up |

## Work on [str]dltn Live[code] itself

You need Node 24 and pnpm.

```
git submodule update --init
pnpm install
pnpm build
```

Then press F5 in VS Code. A second window opens on the `strdltn-template/` folder with the
extension loaded.

| Command | Does |
|---|---|
| `pnpm watch` | Rebuild on every change |
| `pnpm typecheck` | Type check without building |
| `pnpm test:unit` | Run the unit tests, for now the rules that name things in the stage |
| `pnpm smoke` | Serve the editor in a plain browser, muted, to test without VS Code |
| `pnpm test:quick` | The integration test for a small change: silent, about 75 seconds |
| `pnpm test:vscode` | The full integration test inside a real VS Code. Plays sound, about ten minutes |
| `pnpm reference`, `pnpm tutorial` | Write `strdltn-template/reference/` again from upstream |
| `pnpm package` | Build a `.vsix` |
| `pnpm standalone`, `pnpm standalone:package` | Run the experimental standalone app from the repo; zip it for this platform (`standalone/README.md`) |
| `pnpm promote` | Build a release copy into `.bin/` and install it in your own VS Code |

MIDI and the tests: no test needs a MIDI device or a virtual MIDI port such as loopMIDI;
the unit tests only use device names as text. The full integration test plays every
example, and `examples/09-midi-out.strudel` opens an "MPK mini 3" and plays an "M-VAVE
FM-1". Without those two devices the test reports that file as a problem ("not found");
with them, the FM-1 plays along during the test. To measure MIDI timing by hand, we used
loopMIDI (a free virtual port for Windows) and read the notes back from its input.

| Folder | Holds |
|---|---|
| `src/extension/` | The part that runs in VS Code |
| `src/webview/` | The page that hosts the Strudel editor and makes the sound |
| `doc/` | Architecture, open work and dropped ideas |

## Thanks

All of the music making is [Strudel](https://codeberg.org/uzu/strudel), by Felix Roos,
Alex McLean and the Strudel contributors. [str]dltn Live[code] hosts the upstream `@strudel/*`
packages unchanged.

Several snippets use techniques learned from Switch Angel, and her trance gate is in
`lib/function/trancegate.strudel` and on the demo's pad.

## How it is made

[str]dltn Live[code] is developed with the help of [Claude Code](https://claude.com/claude-code). The
architecture, the design, the methodology and the code review are AlienMind's.
