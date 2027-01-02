---
title: "[str]dltn Live[code] - User manual"
subtitle: "Version 0.9"
---

![[str]dltn Live[code]](logo.jpg)

# [str]dltn Live[code] - User manual

[str]dltn Live[code] brings [Strudel](https://strudel.cc), the
language for making music with code, into VS Code, with the same editor and sound engine, and
adds a few things on top:

- a searchable library of sounds, snippets, songs, examples and techniques, with your own
  colors and tags, and demo songs to start from;
- a timeline and a grid of clips for the song, a piano roll and a step sequencer for its parts;
- the Faders view, with a strip per part of your song, level meters and sidechain cables;
- a rack of devices for each part, with a knob for every effect in its code;
- MIDI knobs on any slider of your code, with mappings you can list and reset;
- hundreds of synths made for the M-VAVE FM-1, installed with one click, each with its own
  screen, keys and knobs in the Devices tab;
- the visuals of a song in their own tab when you use the native editor;
- recording and rendering to `.wav` and `.mp3`.

> **Your code is the song.** [str]dltn Live[code] respects Strudel code as the one source of
> truth. It only adds comfort on top. Whatever you do on screen, it does by writing ordinary
> Strudel into your song, the same code you could type by hand. Copy a song into strudel.cc
> and it plays there.

What that means for you:

- **Every change is in the code.** A fader, a mute, a note drawn in the piano roll, an effect
  added in the Rack: each one writes the code, and Ctrl+Z takes it back.
- **No hidden files.** Nothing about a song lives beside it. Send someone the `.strudel` file
  and they have all of it.
- **Comments for the rest.** Where Strudel has no word for something, a comment holds it:
  `// @color red` for a part's color, or a line that starts with `// [str]dltn:` to say what
  the next line is for. Strudel skips comments.
- **A few things work only here.** MIDI hardware, the FM-1 synths and knobs on sliders need
  [str]dltn. In strudel.cc they do nothing, and the rest of the song plays as before.
- **Outside the song.** Some things are not part of any song and are kept elsewhere: how the
  views are laid out, the colors and tags of your sounds, downloaded sounds, and the master
  limiter, a guard for your speakers that strudel.cc does not have.

This manual walks through everything you can see and do, one part of the screen at a
time. It does not teach Strudel itself: for that, **Functions** in the Browser holds every
function, and strudel.cc has the workshop.

[str]dltn Live[code] is an independent project. It is not part of Strudel and not endorsed by
its authors.

## Contents

1. Getting started
2. The screen at a glance
3. The code: two editors
4. The Browser
5. The Faders view
6. MIDI knobs on sliders
7. MIDI devices
8. The Devices panel
9. Recording and rendering
10. Your project: samples, snippets, packs
11. Colors and what they mean
12. Keys
13. Settings
14. When something goes wrong
15. The web editor

## 1. Getting started

**Install.** In VS Code, open the Extensions view, search for `strdltn` and press Install. Or download `strdltn.vsix` from the
[latest release](https://github.com/alienmind/strdltn/releases/latest), press `...` in that view and choose "Install from VSIX...".

**Welcome.** The first time the extension starts, a Welcome tab opens with a short tour:
**Play the demo song** opens the song "On My Way to Hell" and plays it, and each card has a **Try it**
button. Tick "Do not show me this again" to keep it closed. It opens by itself only once; the
home button in the title of the [str]dltn side bar brings it back any time.

**First sound.** Make a file called `song.strudel` and type:

```
s("bd sd, hh*4")
```

Click into the code and press **Ctrl+Enter**. The drums play. Change `hh*4` to `hh*8` and
press Ctrl+Enter again: the song changes without stopping. **Ctrl+.** stops it.

The first time, the page may say "Click to enable audio". Browsers start no sound
without a click inside the page; one click is enough.

**Start from a song that comes with it.** The Browser has demos and examples under **Songs** and short pieces under
**Snippets**, whether a folder is open or not. A double click on a song opens a copy of it that has no file yet. It plays
and you can change it as any other. **Ctrl+S**, or the Save button above the code, asks for a name and puts it in your folder;
closing the tab without that throws the copy away. They open without the network too. Their files, and the samples of our own that they
use, are in [strdltn-demos](https://github.com/alienmind/strdltn-demos); the details of a song link to its file. The snippets and the examples are free for any use (CC0). The demos are
CC BY-NC-SA: name the authors, do not sell it, share it alike.

**A folder for your music.** Any folder does. Songs are `.strudel` files, `lib/` holds your own snippets and `samples/`
your own sounds. Without a folder everything plays too, and Save asks where a song goes.

**Learn step by step.** Under **Tutorial** in the Browser, and on the Welcome tab, are two ways in:

- The **guided tour** ("strdltn: Start the guided tour") walks through sounds, rhythm, notes, effects, parts, clips and
  sliders in 23 steps. A bubble points at what to use and goes on when you have done it. Skip writes the code for you.
- The **tutorial game** has 20 short stages in 5 chapters. Each is a song with comments that say what to write.
  **Ctrl+Alt+V** plays it, checks it and says what is still wrong ("I hear 2 kicks per cycle, the stage wants 4").

**A clean music profile.** The extension comes with `strdltn.code-profile`, a VS Code profile
called "strdltn": the extension on, autosave off for songs, and the bottom panel tidied
(Ports, Comments and Debug Console unpinned, Faders, Devices and Visuals first). Import it from the
Welcome tab, or by hand: **Preferences: Open Profiles (UI)** in the Command Palette, the arrow next to
**New Profile**, **Import Profile...**, **Select File...**, pick the file, then **Create** at the bottom of the editor.
Until then nothing is saved. The Welcome button opens that editor and puts the file's address in the clipboard, so
Ctrl+V and Enter replace Select File. To open your
music in it every time, start VS Code with `code --profile "strdltn" <your music folder>`. On
Windows you can also make `.strudel` files open with it: point the file type at
`code --profile "strdltn" "%1"`.

**Panels that step aside.** The strdltn::Faders, strdltn::Devices and strdltn::Visuals tabs
hide while another kind of file is in front and no song plays, and come back with a
`.strudel` file. The setting `strdltn.panels.autoHide` turns this off.

**In GitHub Codespaces, with nothing installed.** Put a `.devcontainer/devcontainer.json` that names the extension
`alienmind.strdltn` in your music repository
([the lines are in the README](https://github.com/alienmind/strdltn#install)), then press Code, Codespaces, "Create
codespace". The sound comes out of your browser. MIDI works on desktop VS Code only.

### What it needs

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

What helps when a song stutters is in section 14, "Song stutters".

### A song is a program

Strudel code is JavaScript, here as on strudel.cc: playing a song runs it. In strdltn a song
runs in a page of its own that reads only its samples, its firmwares and the pack cache, not the rest of your workspace,
but it can use the network. Play songs from people you trust, or read them first. VS Code's Workspace Trust question
covers the folder a song came in.

## 2. The screen at a glance

![demo.strudel playing: the Browser on the left, the Strudel editor with inline visuals in the center, and the Faders view with level meters and sidechain cables below](manual/doc-overview.png)

| Where | What |
|---|---|
| Activity bar, the [str]dltn icon | Opens the side bar with the Browser: sounds, functions, songs and code |
| Editor area | Your `.strudel` files, in the Strudel editor or the native VS Code editor |
| Bottom panel, strdltn::Faders tab | A strip per part of the song in front |
| Bottom panel, strdltn::Devices tab | A panel per firmware synth that plays |
| Bottom panel, strdltn::Visuals tab | The visuals of a song played from the native editor |
| Status bar, right | What the song in front does: playing, stopped, error. A click plays or stops |

On top of every song is one row, **Music Controls**: the three views of the song, Play, Stop, the tempo and the rest (below).

## 3. The code: two editors

A `.strudel` file opens in the **Strudel editor**, the editor of strudel.cc. VS Code's own **Strudel editor**
picker over the code (or **Ctrl+Alt+M**) switches the same file to the **native VS Code editor** and back. The native
editor has no room for Music Controls: its title bar has Play or Stop, and a menu with the views, the sections, Collapse and Expand.
Back and Forward in the views are **Alt+Left** and **Alt+Right**.
Both edit the same file; pick the one that suits the moment.

### Where you are, and the way back

A line says where you are: `Clips > kick / Four` is the clip Four of the part kick, opened from the Clips. On the web it is at the top on a phone and under the tabs on
a computer, and starts with the name of the song; in VS Code it is at the top of an open clip. Click a step to go back to it. The arrow at its left goes one step back: out of what is open, then to
the view before. On the web so does Back of the browser or the phone.

The name of the song in that line says which song you work on, with the number of songs that are open. Click it to go to another one, start a new track or see all your files.

The Devices and the Faders also say which parts they show: `Devices > kick`. Click that name to choose another part, **All parts**, or **Playing now**, which follows the
song from section to section. On a computer the name is at the right of the view's title; in VS Code it is beside the title, and the button with the lines opens the list.

### Music Controls

The row on top of the song. When it is narrow, what does not fit moves into the menu at its right end (the two sliders); the
views, Play, Stop, the counter and the menu always stay. A dot on the menu button says that something in the menu is on.

| Control | Does |
|---|---|
| Clips, Arrange, Code | The three views of the song (section 6). On a phone they are in the bar at the bottom |
| Play (green) | Plays the song. While it plays: takes your changes |
| Stop (red) | Stops the song (and cuts off any running Browser preview immediately) |
| Record (red circle) | Records what you hear (section 9) |
| Record automation (empty red circle) | While the song plays, every move of a slider is written into the song (section 6). The arrow beside it lets a lane play again after you moved its slider by hand |
| Counter | Where the song is: bar and beat, with four lights that blink on the beat. While a launch or an edit waits for the Quantization, a countdown in bars and beats (`0.3`: three beats) |
| BPM | The tempo. Type a number, or drag the box up and down, to write `setcpm(<bpm>/4)` into the song; double click to go back to Strudel's 120. Click the BPM label four times in time to tap a tempo |
| QUANT | The Quantization, as Live's: None, 8 Bars, 4 Bars, 2 Bars, 1 Bar, 1/2, 1/2T, 1/4, 1/4T, 1/8, 1/8T, 1/16, 1/16T, 1/32. A scene or clip launch, a jump to a section and code you evaluate in the playing song (Ctrl+Enter, Play) wait for its next boundary. Mute, Solo, a hot-swap and the edits of the Rack and the clip editors are heard at once, as in Live. 1 Bar when the song does not say; None plays your code at once too. The pick is written into the song as `// @quantize 1/4` |
| Undo / Redo | Walks the song's edit history (typing, fader moves and toggles, cables, inserts, drops) without stealing focus |
| The tools of the view | In the Arrangement: where the curves show, Snap, the clip as a `.mid`, Follow and the zoom |

In the menu:

| Control | Does |
|---|---|
| Bars | The length of the song in bars. Type or step a number and press Enter: the clips of every part and the automation curves end at the new length (or `// @length` is written). Escape puts the number back. Gray when `arrange(...)` in the code sets the length |
| SCALE | The song's scale: a root and a mode. The button after them says how many parts follow it, and makes the others follow |
| REC IN and OVR | How a clip is recorded, for every clip editor: the input (all MIDI inputs, the computer keyboard, or one port; a port that is not plugged in shows and records as all MIDI inputs until it is back) and Overdub (add to the clip instead of replacing it). Arm a part with Rec in its clip editor; the menu then shows "Armed" and the part, and Stop ends the take |
| MIDI MAP | MIDI map mode: click a knob in any Rack of Devices, or a fader in Faders, then move a knob of your MIDI controller (section 6). A control that has a knob gets the new one. Click MIDI MAP again, or press Escape, to end: a knob moved after that maps nothing |
| MAPPINGS | The MIDI mappings of the song: every controller knob and what it moves, with Remove. Right-click: remove them all |
| AUDIO | Renders the whole song to a file (section 9) |
| MIDI FILE | Writes the whole song to a MIDI file next to it, a track a part. One part: Render part .mid in its clip editor |
| Sections, Collapse and Expand all parts, Settings | The list of the song's sections, the folds of the code, and the settings of strdltn |

### The Strudel editor

![The Strudel editor with inline visuals, sliders, active note highlights, and the line-actions gutter](manual/editor.png)

- **Inline visuals.** `._scope()` draws the wave under the line that makes it,
  `._pianoroll()` the notes. They move while the song plays.
- **Sliders in the code.** `slider(0.5, 0, 1)` becomes a small slider inside the line. Drag
  it while the song plays: the sound changes at once, and the number in the code follows
  when you let go. The arguments are the value, the lowest and the highest.
- **Sections.** Sections... in the menu of Music Controls lists the song's sections with their bars; the
  one you pick shows in the Arrangement. The sections are the song's `arrange(...)`, or the places where the parts'
  clips change, named by a comment that lists them: `//   0 COUNTDOWN  1 INTRO  2 VERSE`.
- **Notes light up.** The part of a pattern that is sounding is outlined in the code.
- **Hydra.** `await initHydra()` draws [Hydra](https://hydra.ojack.xyz) visuals behind the
  code, driven by your pattern.
- **Errors.** A missing bracket or quote is underlined a moment after you stop typing. After a play, so is a function or a sound that
  does not exist. Rest the pointer on it to read what is wrong, and often the name you meant.
- **Names of your own.** The completion, the help and the signature also know what your song defines at its top:
  after `const bend = (f, p) => ...`, typing `ben` offers `bend(f, p)`.
- **Track colors.** Every labeled part has a thin color bar beside its lines, the same color
  as its strip in the Faders view.
- **Errors.** A mistake in the code shows a message at the bottom of the editor, and the
  song keeps playing the last version that worked. Common mistakes are said in words, with the line: "Line 2: the ( is not
  closed". **Jump to error** goes to the place; the
  message goes away once the code plays again.
- **Changed since Play.** While the song plays, a dot on Play says that the code has changed and what you hear is the
  version before. Press Play to hear the change. A slider needs no Play, nor does a comment.
- **Line actions (`M` / `S` / `C`).** Left of the line numbers, every labeled chain line has
  **M** (Mute) and **S** (Solo) buttons, and every line with a `slider(...)` has a **C**
  (MIDI Capture) button — each with a hover tooltip (see section 6). Other lines keep empty
  gaps so all three columns stay aligned.
- **Help while typing.** Inside a call's parentheses a card shows the call (`lpf(frequency)`)
  with the argument you are typing in bold, what it takes, and what the function does; Escape
  hides it, Ctrl+Shift+Space brings it back. Typing a name offers the functions that start with it,
  with their help beside the list. The native editor does the same.
- **VS Code's keys.** Ctrl+F finds, Ctrl+H replaces, Ctrl+G goes to a line, Ctrl+D selects
  the next match, Ctrl+Shift+L selects every match. You can change these keys in Keyboard
  Shortcuts, under `strdltn.editor.*`.

![Hydra procedural visuals drawing behind the Strudel code](manual/hydra.png)

### The native editor and the stage

The native editor is plain VS Code: your keys, your extensions, and an
underline under the exact place of an error. Press play there and the **stage**, with the
song's visuals and sliders, each named from your code, plays in the **strdltn::Visuals** tab
of the bottom panel.

![The native VS Code editor with the stage playing in the strdltn::Visuals tab of the bottom panel](manual/stage.png)

How a visual or a slider on the stage gets its name, first rule that fits:

1. the name of the pattern: `$kick: s("bd*4")._scope()` is "kick";
2. the name of a variable: `const drums = s("bd")._scope()` is "drums";
3. the comment above the line: `// Rolling hihat` is "Rolling hihat";
4. the code itself, cut short.

The native editor shows a badge beside the line numbers for what is on: **M** on a muted part, **S** on a soloed one,
**C** on a slider mapped to a MIDI knob. Click **Mute** or **Solo** above a part, or hover the start of its line, or
right click the line number.

The stage plays in the **strdltn::Visuals** tab of the bottom panel, next to the Faders view and Devices tabs. It keeps playing while another tab is in front. Playing another file in the native editor moves the stage to that file.

### Playing and stopping

| Do | What happens |
|---|---|
| Ctrl+Enter, or Play | Plays the song, or updates it while it plays |
| Ctrl+. , or Stop | Stops the song in front. Again: stops a song playing in another tab |
| A click on the status bar item | Plays or stops the song in front |
| "strdltn: Stop all" | Stops every song |

Edits from outside, by git or another editor, show up at once, also while
the song plays.

## 4. The Browser

The [str]dltn icon in the activity bar opens the Browser: every sound, function, song and piece of code, in one list. From the
top it has the search, a line that says where you are, the list, and the sound you picked with its buttons.

![The Browser: the search, the place with its count, the list and the picked sound with Play, the star and Add](manual/browser.png)

**Look around.** The first screen has the places: Favorites, Sounds, Drums, Samples, Plugins, Render (the audio of your songs), MIDI
(your devices), Songs, Snippets, Functions, Tutorial, and the searches you saved. A click walks into one: Drums, then Roland TR-909. A kit has the picture of its machine, larger in the details of its sounds.
The line under the search says where you are (All > Drums > Roland TR-909); a click on a step goes back there. **Alt+Left** and
**Alt+Right**, or the side buttons of the mouse, go back and forward. In a side bar wider than 440 px the places stand in a
tree beside the list, with a line between them you can drag.

**The buttons on top** of the first screen and of Drums are short ways: **Recent** has the sounds you added last, **Find** the usual kinds
(Kick, Snare, Hats, Bass, Pad...), **Kits** the drum machines most used.

**Search.** Type in the field: Ctrl+F in the Browser, Ctrl+Alt+F from anywhere. In a place it searches there first. Every word has to
match a name, a bank, a folder, a description or a tag, and the best match comes first. It knows other words for a sound, and
`#kick` looks only at tags. The line under the field then has the kinds it found with their numbers (Samples 4, Functions 4): a
click shows only those. Esc clears the search.

**Filter.** The button beside the field opens the colors, **Built-in** or **Mine** (what comes with Strudel, or your project and the
packs it loads), and the tags of what the list holds: the kind of sound, the maker of a drum machine, how a synth runs. A click
picks a tag, Ctrl+click adds another of the same group. What you picked stays on screen as pills; a click on a pill takes it off.

**The picked sound** is at the foot: Play, its waveform, the star (Favorites), and one large button, **Add**. For a synth that is not here
yet it says Install, for a song Open. The arrow opens the details: what it is, its code or an example, tags, the seven colors, and
for a sample a large waveform. There the wheel zooms, two handles trim it, Play plays just that part, and **Insert trimmed** types it with
`.begin(...)` and `.end(...)`.

![The Browser with the function lpf picked: its parameters and an example in the details](manual/reference.png)

| Do on a row | What happens |
|---|---|
| Click a sound or a synth | Plays it once, for one cycle, also with no song open. Never types. "Listen on click" in the **...** menu turns it off |
| Enter, double click, or **Add** | Types the code that plays it at the cursor: `s("bd")`, `s("bd").bank("RolandTR909")`, `note("c3").s("sawtooth")`. Inside a string, only the name. With the cursor in no part, the sound becomes a part of its own, `$cowbell: s("cowbell")` |
| Drag into the Strudel editor | Adds a complete `$name:` line with a pattern and a fader. Inside `"..."` only the name; a function such as `lpf` dropped on a chain goes to its end |
| Drag onto the Faders, the Arrangement or the Clips view | Adds a part, or a clip where you drop it |
| Double click a song | Opens it. "Add its code at the cursor" is in its menu |
| Space | Plays or stops the row |
| 1 to 7, 0 | Gives the picked rows a color; takes it off. 1 is the star |
| Right click, or **...** | Everything else: colors, hot-swap, copy, rename (F2), delete, "Edit tags..." |

A drag into the native editor is not possible, because VS Code passes no drop to it. Use Enter there.

While a song plays, a sound you click starts on the next beat. Stop cuts it off at once.

**The ... menu** at the right of the line has the rest: listen on click, save this search (it becomes a place on the first screen), hot-swap,
New track, the **Synths Gallery** (a tab with every synth as a card with its picture), this manual, WebCLAP plugins and firmware
repositories.

Your colors, tags and saved searches are kept in `strdltn.index.json` at the root of your project. Commit it and they travel with
your songs.

## 5. The Faders view

The Faders view tab in the bottom panel shows the song in front, as the Session view of Ableton
Live does: the Master strip and one strip per part of the song. It opens with every part. Then it follows the cursor: with the
cursor in a part you see that part's strip, and with the whole song selected (Ctrl+A) you see all of them again. A cursor
outside the parts (a comment, an empty line) changes nothing.

![The Faders view: Master strip first, strips per chain with level meters, gain faders, inner sliders, M/S, knob buttons, pump meters and orange sidechain cables](manual/mixer.png)

### Where the strips come from

The Faders view reads your code. It never needs the song to play.

- **A strip per chain.** A chain is a line that starts with a label: `$kick:`, `bass:`,
  `$:`. A song without labels shows as one strip named after the file.
- **The gain fader.** The slider inside a chain's `.gain(...)` is the strip's main fader. It
  sits on the strip's level meter, as a small triangle beside the bars.
- **The inner sliders.** Every other slider the chain uses (`.lpf(slider(...))`,
  `.room(DEPTH)`) is an inner slider. The arrow at the top left of a strip unfolds them; the
  label under each says the function it feeds ("lpf", "room") and the name of its constant.
- **Constants.** `const KICK = slider(1, 0, 1)` at the top and `.gain(KICK)` in `$kick:` puts
  that slider on the kick strip. A slider used by two chains shows on both, and their
  faders move together, because they are one slider: the fader says "shared:" and the
  other strip's name. Give each chain its own constant to set them apart.
- **The Master strip.** Always first. Its meter is the whole mix as it reaches the speakers.
  **LIM** under it is a speaker guard: a limiter on what this machine plays, so the mix cannot
  clip at the speakers. It is not part of the song: strudel.cc, Record and Render do not hear it.
  Its inner sliders are the **global** sliders: a slider inside `setcps()`, or inside a line
  such as `all(x => x.djf(DJ))` that acts on the whole song, or a slider nothing uses at
  all. A slider nothing uses is dimmed and says "not used": it changes nothing until a chain
  uses it.
- **The menu of a strip.** Right-click a strip: show it in the code, its color, a gain fader put in or taken out, the scope, the
  sidechain cables, and on a fader an LFO.
- **Track colors.** Each strip has its color on top and as a dot beside its name, the same color as the bar beside its
  lines in the code. A click on the dot picks another color, from the palette or any other, and writes
  `// @color <name>` (or its hex code) above the chain. In the code that color is a square: a click
  on it opens the same colors; **Auto** takes it off. The palette icon in the view's title bar writes the automatic colors
  of every chain into the song.
- **Every change is code.** A fader writes the number in the code; M, S, G and the cables
  write labels and calls. Ctrl+Z in the editor takes any of them back.

### A strip, top to bottom

| Part | Shows, does |
|---|---|
| Arrow and name | Unfold the inner sliders. A click on the name shows the chain in the code. Drag the name onto another strip to change the order of the parts, in the code too; a finger holds it for a moment first. **Move left** and **Move right** are in the right-click menu |
| Dot beside the name | The part ducks another or is ducked; the tooltip says which |
| Stack and bus | On a part made of `stack(...)`: "stack 3" unfolds a strip for each of its patterns, "bus 5" lists the effects on the whole stack |
| Peak number | The loudest moment of the last 3 seconds, in dB below full scale. A dash before any sound. Orange once it went over 0 dB (clipping); a click clears it |
| Meter and gain fader | Two bars, left and right, from 0 down to 60 dB. The triangle in the part's color is the gain fader: drag it, with Shift finely, or turn the wheel over it. A double click sets the default. A right click has the rest |
| Value | The gain. Click it to type a number: Enter sets it, Escape leaves it. On a part whose gain has no slider it shows what the code has (`.29`, "+ fader" for a pattern, "+ gain" for none), and a click puts a fader on it: the chain's own constant if one is named after it and unused (`KICK` for kick), else a `slider(...)` in its `.gain()` |
| Inner faders | One for each other slider, with its label above and its value below. The constant's name is in the tooltip |
| Knob mark | Beside the track when a MIDI knob is mapped, or with the pointer on the fader: maps a MIDI knob to that slider (section 6) |
| M, S | Mute and solo. They write upstream's labels: `_kick:` mutes, `Skick:` solos |
| Scope | Hidden until the pulse button in the title bar shows it. It jumps with the chain's notes while the song plays. Green with `._scope()` in the chain, a grey flat line without; a click adds or removes `._scope()` |
| Back | The button with the two arrows, at the left of the song's name, turns all the strips over: behind each is its orbit and its jack |

### How the numbers are made

- **The meters measure real audio,** after the chain's own gain and effects and before the
  orbit's shared room and delay. They read every 50 ms; a bar falls 24 dB a second.
- **The scope shows notes, not audio:** it jumps on every note with that note's gain
  and decays in about a tenth of a second. That is why it moves even on a quiet chain.
- **A fader changes the sound at once and the code a moment later** (150 ms after you stop),
  like the slider in the code. Moving the slider in the code moves the fader.

### Sidechain cables

A chain with `.duck("2:3")` turns orbits 2 and 3 down each time it hits: the classic
pumping of a kick against a bass. Press the button with the two arrows at the left of the song's name, or the dot beside a strip's name, and the
strips turn over as a rack does. Behind, a cable runs from the kick's jack to
every strip on those orbits, each cable in the color of the strip it plugs into. A cable flashes
when the kick hits.

- **Add one:** drag from a strip's jack onto another strip. The code gets the `.duck()`,
  and the target gets an `.orbit()` of its own if it had none.
- **Remove one:** drag the cable off by its end.
- **Back to the faders:** press **Faders** in the same place. The view always opens on the faders. The ducks work whichever
  side you look at.

### Macros, snapshots and LFOs

- **Macros.** Eight knobs that each turn several sliders at once. They are folded until one is used: click **Macros** above the strips. Press **Assign**, then click the faders a
  macro should turn. In the code a macro is a slider that the others read through `.range()`.
- **Snapshots.** Eight buttons store the value of every slider of the song, as `// @snapshot` lines. A click brings one
  back, and **MORPH** goes from where you are toward it.
- **LFO.** Right-click a fader and pick **Modulate (LFO)**: a wave, its rate and its range take the place of the slider, as
  `sine.slow(4).range(...)`. Drag its numbers up or down or turn the wheel over them, with Shift for fine steps; a click lets you type.

### Playing a part from a controller

**L** beside M and S lets your MIDI controller play the part in place of its notes; nothing is written. **A** arms the part:
what you play is heard, and recorded into it. Desktop VS Code, or the web editor in a browser with MIDI.

### The bar above the strips

In the title bar of the Faders view, as icons (in the tab's title bar when the view floats):

| Button | Does |
|---|---|
| Expand all / Collapse all (a box with + or -, the same icons as the song tab's Expand and Collapse of parts) | Unfolds every strip with all its sliders, or folds every strip back to its gain |
| Palette | Writes the automatic track colors into the song as `// @color` comments. Greyed when every part has one |
| Pulse | Hides or shows the scopes (`strdltn.faders.scopes`) |

The dB numbers of the meters are on the Master strip; the other strips show the same tick marks without numbers.
The strips always fit the height of the panel: in a low panel the meters get shorter, and below
that the strips scroll.

### Placing the Faders view

The window button in the Faders view's title floats it in a window of its own; the dock button,
or closing that window, puts it back. The Faders view comes to the front when a song starts, unless the song tab shows the Arrangement or the Clips view, or the Devices tab is in front.

### The Arrangement and the Clips view

The Arrangement and the Clips view are two modes of the song's own tab: Arrange and Clips in Music Controls, or Ctrl+Alt+A and
Ctrl+Alt+S, switch to them, and Tab goes round the code, the Arrangement and the Clips view. Space plays and stops the song in both. The tools of the Arrangement (automation, snap, follow, zoom) are
in the same row. The Arrangement shows the song on a timeline, a lane per part; the Clips view shows parts as columns. A part can hold
several clips, as a column of Live's Session view does:

    const BASS = { A: "c2 ~ c2 eb2", B: "<f2 ab2> ~ c3 g2" }
    $bass: note("<A@4 A@8 B@8>".pickRestart(BASS)).s("sawtooth")

`A@4` plays clip A for 4 bars, `~@4` is 4 silent bars. A part with one plain string turns into this form on its first
edit: its clip has the name of the part (`Kick` for `$kick`), which the Clips view shows from the start. Each gesture in the Arrangement is one Ctrl+Z:

| Do this | What happens |
|---|---|
| Click in a lane | The cursor, a white line, goes to the nearest bar line. A clip under it is picked. Space plays from the cursor |
| Drag the title of a clip | Moves it; with Ctrl at the drop, a copy. Over the **Clips** button the Clips view comes up: drop it on a scene, and it plays there as long as the scene |
| Drag the edge of a clip | Makes it longer or shorter |
| Drag over a lane, or Shift and a click or an arrow key | Picks bars, or several clips |
| Ctrl+E | Splits the clip at the cursor, or at both ends of the picked bars |
| Ctrl+J | Joins the picked clips into one |
| Ctrl+Shift+J | Crops the clip to its picked bars |
| Ctrl+R | Renames the clip: type, Enter. A clip that plays in other places too keeps its name there: the renamed one is a clip of its own from then on |
| Delete, Ctrl+X, Ctrl+C, Ctrl+V, Ctrl+D | Delete, cut, copy, paste at the cursor, duplicate |
| Arrow keys | Move the cursor by a bar or to the next lane |
| Double click empty space | A new empty clip of one bar |

A clip you move takes its level and its modulation along. For that the part is written as blocks of bars the first time:
`$upper: arrange([8, silence], [8, upper.ribbon(32, 8)])` plays 8 bars of `upper` from its bar 33 on. A voice of a `stack(...)` becomes a part of its own. A line over the
view says so, your old code stays above the part as a comment, and Ctrl+Z takes it all back. In a part with named clips
(`pickRestart`) the calls after the clips, and automation lanes, stay at their bars.

The time commands act on the picked bars in all parts, and move everything behind them, the scenes and the automation too:

| Do this | What happens |
|---|---|
| Ctrl+Shift+D | The bars once more, right after themselves |
| Ctrl+Shift+C or X, a click, Ctrl+Shift+V | The bars again at the cursor, or moved there. Cut bars stay where they are until you paste them |
| Ctrl+Shift+Delete | Takes the bars out and closes the gap |
| Ctrl+I | Puts silent bars in at the cursor |
| Double click a scene's name on the ruler | Picks its bars |

On the ruler a click plays from there, a drag to the side scrolls, and a drag up or down zooms. The thin row on top of it
holds the loop: drag there, or pick bars and press Ctrl+L. The song plays on until it comes to the end of the loop, then
goes around. Drag the loop to move it, or its ends. Click it, and the arrow keys move it; with Ctrl, Left and Right make it
shorter and longer, Up and Down twice and half as long. The loop is no part of the song's code.

With a finger, tap a clip to pick it and drag it anywhere to move it. Double-click a clip to open its window over the
song: its name and Rename, its Length, and the clip as notes, as steps, as the shape of its sample, or as code. Escape closes it.

Right-click a clip for the same actions and for MIDI files:

| Menu | What it does |
|---|---|
| Copy as MIDI file | Puts the clip on the clipboard as a `.mid` file: paste it in a file browser. It works for clips made by code too |
| Paste MIDI file | Puts a `.mid` file you copied in a file browser at that bar. It becomes a clip of the track, or a new track when the track is made by code or plays the other kind (drums, melody). A file with several tracks asks which |
| Export as .mid, Import .mid here | The same with a file dialog |

The `.mid` chip in the toolbar is the picked clip as a file: drag it to a file browser. A clip that does not fit before the end of
the song is cut there. The velocities of a pasted file are not kept.

A song that has all its instruments in one `arrange(...)` shows as one track. When you open or paste one, strdltn asks whether to
split it: each instrument gets a track, with a clip where it plays. It compares every note of both versions first and changes
nothing when one differs. One Ctrl+Z brings the old song back. "strdltn: Split the song into tracks" in the Command Palette does it
at any time. Past the end of the song, when it loops, a pattern longer than its section can start at another place than before.

In the Clips view
a part in this form has a cell per clip: click it to play that clip from the next boundary of the Quantization (the
next bar at 1 Bar; the title of the scenes' column counts down to it), and again to stop it there. Double-click a clip to edit it, and an empty
cell for a new clip, Ctrl+R to rename the clips of the selected cells and no others. Drag a clip to another cell to move it, with Ctrl for a copy. The arrow keys move the selection from cell to cell, Enter plays the selected one, and
Ctrl+X, Ctrl+C, Ctrl+V and Delete cut, copy, paste and delete its clip, and Ctrl+D puts it in the scene below; a right click (a long
press on a phone) offers the same. Ctrl+click selects a cell without playing it. Shift with an arrow key or a click selects several cells, and the keys act on all of them. A cell is one scene: a clip
that plays in several scenes leaves only that one, and a pasted clip is as long as the scene it goes in. When an edit would
move the scenes, they are written into the song as a comment, `// INTRO 4, VERSE 8 = 12 bars`.

A clip that you duplicate or paste is the same clip in several scenes, so an edit of it changes all of them. To change it in one
scene only, right-click it there and pick **Make it a clip of its own**. The clips of a break cut with `.slice(16, "0 3 2 ...")`
are the orders of its slices.

Click a scene's name, at the right, to launch it. It plays again and again until you launch another one, as in Live, so you
can play the song live, scene by scene: the next scene is selected, so Enter launches it. **Back to Arrangement**, which lights beside Undo and Redo, lets the song play on from there, with
every part back in it. While a clip of a scene plays, the scene's button is a square: a click stops every part that plays in that row, and the
others go on. A song that says nowhere how long it is does not stay in a scene.

A scene is edited on its name: Ctrl+R renames it (the name is kept in a comment of the song, such as `// Intro 6 = 6 bars`), Ctrl+D duplicates it, Delete takes it out, a drag or Ctrl+Up and Ctrl+Down
move it, and a right click also has **Length...**. Ctrl+Shift+I makes a new scene of the clips that play now. The
+ and - beside the title Scenes add an empty scene below the selected one, and take the selected one out. The
bars after it move in every part, in the automation and in everything else that lasts the whole song. Code that counts the bars of
the song as a number cannot be moved: a notice says so.

The Devices show the part whose cell or title you clicked last.

**+ Part**, below the scenes, adds a column: **New drum part** or **New melody part** is an empty one, and a double click on a cell puts
a clip in it. **Pick a sound in the Browser...** makes a part of the sound you choose there.

A whole part is edited on its title, at the top of its column. Drag the title to move the part left or right, with Ctrl for a copy.
Click it, then Ctrl+X, Ctrl+C, Ctrl+D and Delete cut, copy, duplicate and delete the part, Ctrl+R renames it, and Ctrl+Left and Ctrl+Right move it. After a
cut or a copy, Ctrl+V on a title or a cell, or **Paste** in the menu of a right click, puts the part in front of that column; beside the
cells it goes last. In the code the part moves with the comments above it. It never goes above a `const` that it reads. A pasted copy gets a name that is free, and clips
of its own; in another song it brings the `const` lines it needs. A voice of a `stack(...)` moves inside its stack, and becomes a part of
its own when you drag it out.

**How long a clip is.** In the Arrangement drag its right edge, or right-click it and pick **Length...**. In the Clips view a clip is as
long as its scene: **Length...** in its menu makes it stop earlier, and the scene's own makes the scene longer.

Songs arranged with `part(...)` lists play as before, but their clips are not
edited here: the toolbar says why.

### The piano roll and the step sequencer

The button beside a melody or drum part, left of its line, opens the part in the clip window, in the place of the view you are in. So does a double
click or a double tap on its clip in the Arrangement or the Clips view, or **Edit the clip** in its menu. The arrow at its left and Escape go
back to that view, and on the web Back or a swipe from the edge. With a finger and the song stopped it opens on the Pads or the Piano, to play; else on the steps or the notes.

- **Piano roll:** draw, move and stretch notes, and set their velocity. Press a key at its left to hear it.
- **Step sequencer:** a row per drum. + under the part's name adds a row for another sound, - takes the selected row out. A click sets or clears a step; a step can have a chance, and a row can be a Euclid ring.
  Four small buttons are beside each name: how many steps the row has before it starts again (rows of different lengths make a polyrhythm), its
  direction (forward, backward, alternate, random), **M** and **S**, for this row alone. The Sequence of the Devices shows them too, **Expand** opens them.
- **Pads**, beside Steps and Code of a drum part: the sounds of the drum machine to play with your fingers, the mouse or the pads of a controller. A tap sounds
  at once. While the part records, it is written. Else nothing is written, but the last bar you tapped is remembered: the **red arrow** adds it to
  the clip, on the grid. Play freely, and keep it only when it was good. It works with the song stopped too, then your first tap is step 1.
- **Piano**, beside Notes and Code of a melody part: a keyboard to play with your fingers or the mouse, as Pads are for drums. Several fingers
  play chords, **Lower** and **Higher** move it. While the part records, what you play is written. Else the **red arrow** writes the last bars you
  played, as many as the clip shows. A key sounds for half a second; the length you held it is what is written.
- **Sound**, over the piano roll and the Piano, picks what the part plays: a synth, a wavetable, the piano or a soundfont.
- **Rec** records your MIDI keyboard, or the computer keyboard from A to K, into the part after a bar of count-in, on the
  grid. REC IN and OVR in Music Controls say from where, and whether it adds or replaces.
- **Render part .mid** writes the part as a MIDI file.

Every edit goes into the part's string as plain mini-notation.

### Automation

Arm **Record Automation**, the empty red circle in Music Controls, and move sliders while the song plays: in the code, on a
fader or with a MIDI knob. When you stop, each move is written into the song as an `arrange()` curve in place of the
slider. It shows as a curve under the parts in the Arrangement, where you can edit it. Move a slider that has a curve by hand
and the curve steps aside until you click **Re-enable**.

## 6. MIDI knobs on sliders

Any slider of your song can follow a knob of a MIDI controller. Desktop VS Code only.

### Mapping a knob

1. Click the **knob button** of a slider: left of its line in either editor, or under its
   fader in the Faders view.
2. The button turns **red and blinks**: it is listening. Turn a knob on your controller
   within 10 seconds.
3. The button turns **green**, and the code gets `.knob(<cc>)` after the slider:

```
const CUTOFF = slider(800, 200, 4000).knob(74)
```

The first time, these two lines go in at the top of the song too:

```
// [str]dltn: .knob(cc) on a slider lets a MIDI knob on that CC move it. Outside strdltn the line below does nothing.
register('knob', (cc, pat) => pat)
```

It defines `knob` so that the song stays plain Strudel: pasted into strudel.cc, it plays at
the slider's value, and the knob does nothing there.

Other ways to map: put the cursor inside a `slider(...)` and press **Ctrl+Alt+K**; double
click a slider in the Strudel editor; right click a line number in the native editor.

### Unmapping

- A click on a **green** knob button takes that knob off its slider.
- **MAPPINGS** in Music Controls lists every mapping of the song: the CC, the line and its
  code, with a Remove button per row. A CC that moves more than one slider is marked. Esc
  closes it. Over VS Code's text editor the list is a quick pick that jumps to the line.
- A right-click on **MAPPINGS** removes them all at once. One Ctrl+Z brings them back.
- Taking off the last knob also takes out the two `register('knob', ...)` lines.
- Both are commands too: "strdltn: MIDI mappings of the song" and "strdltn: Remove every MIDI
  knob mapping from the song". They act on the song Music Controls name.

Mappings live only in the code, as `.knob(...)`. There is no other file: copy the song and
the mappings go with it.

### Pickup: why a knob sometimes waits

A knob takes over its slider only once it **reaches or passes the slider's value**. If the
slider is at 0.8 and your knob sits at 0.2, turning the knob does nothing until it gets to
0.8; from there the slider follows. This keeps the sound from jumping when you touch a knob
that sits somewhere else. If you drag the slider with the mouse, the knob lets go until it
passes the new value.

While a knob waits, its fader in the Faders view shows a **dim second handle** where your knob is:
a dim triangle beside the meter for a gain, a dim dot on the track for the other faders. It
moves with your knob and changes nothing. When it reaches the real handle, it disappears and
the knob takes over. So when a knob seems dead, look at its fader: turn toward the real
handle until the dim one meets it.

### What follows a knob

While you turn: the sound, the slider's handle in the editor, and the fader in the Faders view.
When you stop: the number in the code. Knobs work with the song stopped too; the sound
follows once you play.

## 7. MIDI devices

- **MIDI support comes with the extension.** It is a native module, node-midi with RtMidi (both
  MIT), built for Windows, macOS and Linux on x64 and arm64; there is nothing to download or
  install. On another system (Linux with musl, for example) MIDI stays off and Output > strdltn
  says so. In a Codespace there is no MIDI: it needs desktop VS Code. The licenses are in
  `THIRD-PARTY-NOTICES.txt` in the extension's folder.
- **Play a synth or a drum machine:** `.midi('name')` sends the notes of a pattern to a MIDI
  device, in time with the sound. See the example "MIDI out" in the Browser.
- **Read a controller:** `const cc = await midin('MPK mini 3')`, then `cc(74)` is a pattern
  with the knob's value from 0 to 1. `midikeys()` reads a keyboard.
- **Find your devices:** **MIDI** in the Browser lists them; a click types
  `.midi('name')` or `midin('name')`.
- **See what a controller sends:** "strdltn: Show MIDI messages in the Output (on or off)" writes every
  message in and out to Output > strdltn, for example `CC 74 = 64 (ch 1)`.
- **Timing:** if notes come late on a busy machine, the setting `strdltn.midi.highPriority`
  raises VS Code's priority while MIDI plays. It is off by default because it raises every
  other extension too.

### Launchkey and Push

A Novation Launchkey MK3, a Push 2 or a Push 3 on this computer
plays the song in front. Close Ableton Live first, which uses the same port, or turn the setting
`strdltn.experimental.controlSurfaces` off to leave the device to it. On the web connect MIDI in the status line; Chrome asks for permission.

- **Pads** launch and stop the clips inside the frame drawn in the Clips view. The buttons right of the pads launch scenes. The arrows of
  the device move the frame; on Push, Octave and Page move it by its whole size.
- **Encoders** (Push) and **knobs** (Launchkey) follow the view you used last: the levels of the parts with the Faders, the knobs of the
  picked device with the Devices. On Push, Mix and Device change the view, the buttons over the display pick a device, and Page left and
  right show its next controls. A knob of the Launchkey that a song uses with `.knob(21)` to `.knob(28)` stays with the song.
- **Devices on a Push** work as in Live. The buttons under the display always choose a part, those over it a device. Press the same device again
  to open it: **Page** left and right then shows its other controls, and a press on the same button goes back. The wheel does the same: turn it to pick a device, press it to open, push it left to go back. With **Shift** the wheel moves a pattern effect before or after its neighbor; the other devices have their place in the sound. Hold **Mute** and press a device to switch it
  off or on. Hold **Shift** to turn finely. Hold **Delete** and touch an encoder to set its control back, or press a device to take it out of the part. Hold **Stop Clip** and press a button under
  the display to stop that part; Shift and Stop Clip stops them all. **Mute** and **Solo** are for the part in front, and for another one while you hold them
  and press its button; **Lock** keeps them down. **Delete** by itself empties the clip in front. Hold **Session** or **Note** for a look at the other pads.
- **Drum pads.** Click the title Drum Rack in the Devices: the pads play its sounds. The red arrow of the card keeps what you played. A click elsewhere gives them back to the clips.
- **Drum Rack on a Push.** With the Drum Rack picked the encoders set the row of the sound you played last: how long it is, its rate, direction and swing, and how many hits it spreads over
  how many steps. Opened with the wheel, the wheel and the arrows go from sound to sound.
- **Pads of the drums.** The pads of a Push are the instrument of the part in front until you press **Session**. A new track has a kit of 16 drums on them and only `bd` in its code: another drum is written once you use it.
  The 16 pads at the bottom left are the sounds, the first one at the bottom left. A pad has the color of the part when its sound has steps, a low one when it has none. It is green when it plays, white when its steps are
  above, blue when it is alone and a low white when it is silent. Hold **Mute** or **Solo** and press a pad for that sound, **Delete** to take its steps out, **Select** to see its steps without playing it. Hold **Duplicate**, press a pad
  and then another: the second gets the steps of the first.
- **Add with a Push.** **+** opens a menu on its screen: a drum kit, an instrument, an effect or device for the part in front, a sample or a snippet. Turn the
  wheel or an encoder to move, press the wheel to go in or to choose, push it left to go back. The buttons under the display pick what is over them. A kit or
  an instrument becomes a new part. **Preview** lets you hear a sound before you take it. **Swap** gives the part in front another kit or sound, and stays open so you can try several. With an effect picked it puts another device in its place, and in an open Drum Rack another sample of the sound you picked.
  The FM-1 firmwares you installed are under Instruments, FM-1.
- **Play notes on a Push.** **Note** turns the pads into the notes of the part in front, in the scale of the song, or into its drums with the steps of the last
  one you played above them. The 16 pads at the bottom right are the loop of that sound, two rows of steps each, which is a bar of sixteenths: press one after the end to make it longer, tap one twice or hold one and press another to end it there,
  or hold **Delete** and press one to end it before that pad. A longer loop than 32 steps shows the part you press; the left and right arrows do the same. **Layout** changes those 16 pads to 16 velocities of the sound,
  then to a **Rhythm Generator**, then gives all pads to the drums, and then goes back.
  The Rhythm Generator has four columns for the sound you played last: **Length** in sixteenths, **Density**, how many hits, **Variation**, how they are spread, and **Offset**, how much later it starts. The bottom pad has the low values;
  press a pad again for the next value in it. Evenly spread it is written as an Euclid rhythm, `bd(5,16)`, else as steps you can change.
  On a melody **Layout** goes from the 64 notes to a grid of the clip, a row for each note and a column for each step, and then to 32 notes with the steps of the last one you played above them. Press a step to put the note there or take it out.
  While pads are steps, the buttons right of them set how long a step is, from 1/32 triplets at the top to quarters; the lit one again goes back. The steps follow the song until you pick a page with **Page** or the loop pads.
  Keep a finger on a step and turn an encoder: **Velocity** and **Chance** for a drum, **Length**, **Velocity**, **Chance** and **Nudge** for a note. Nudge starts the note up to a quarter of a step early or half a step late. With fingers on several steps all of them get it.
  Hold **Mute** and press a step to silence it: its pad turns white, and the same again brings it back at full velocity. The first step you put in a song that stands starts it.
  **Octave** moves the notes up and down. **Session** brings the clips back. **Undo** takes back the last change; with Shift it puts it back.
- **Record on a Push.** **Record** starts the song if it stands, and while it is lit what you play goes into the clip, on top of what is there. Press it again and the clip plays on without recording; press it
  once more to add more. Each hit goes to the nearest sixteenth. The step that plays is red while it records.
- **Record a microphone from a Push.** Press **+**, then the button under **Audio** twice. The empty pads of that part are red: press one to record into its scene, or press **Record**, which takes the scene that plays if
  it is empty, else the first empty one. The pad blinks while it records. Press it or Record again to end the take at the next bar line, or let it end by itself. **Fixed Length** sets how many bars. **Undo** during a take drops it.
- **Accent and velocity.** **Accent** is on at the start: every drum is at full velocity, and the code stays as short as `s("bd*4")`. With Accent off the pads play as hard as you hit them, and a softer hit is written in the code:
  `"hh*4".velocity("1 .5 1 .5")`. A short press switches it, held it is on for that long.
- **Repeat.** With **Repeat** lit, a pad that you hold plays again and again: a sixteenth apart, or as the buttons right of the pads say while it is lit, from 1/32 triplets at the top to quarters. The one in use is green. It keeps to the steps of
  the song, and Record takes it in like anything you play. A short press switches Repeat, held it is on for that long.
- **Quantize on a Push.** A short press moves the clip in front to the nearest steps. Hold it and press a pad to do that for one sound or note. While it is held the encoders set the grid, the swing of drums, and the grid
  for Record, which can be off.
- **How clips are launched.** **Setup** shows the settings with an encoder for each: **Launch Mode** (Trigger starts the clip again, Gate plays it while the pad is down, Toggle stops the one that plays, Repeat starts it
  again and again while the pad is down), the launch quantization, whether a launched clip puts its part in front, whether the next scene is selected, whether a scene starts Record, and whether **Tap Tempo** starts the song.
  The same settings are under "Launching and recording" in the settings; the quantization is in the song (`// @quantize 1bar`).
- **Tap Tempo.** Tap it in time to set the tempo. Four taps start a song that stands.
- **Clips from a Push.** **New** makes an empty clip in the part in front and, while the song plays, starts it at the next bar: what you play and put in goes there. **Fixed Length** sets how many bars a new clip has.
  **Duplicate** makes the same clip once more and goes on with it. **Double** makes it twice as long, its drum steps once more.
  **Setup** has **Workflow**: with **Scene**, **Duplicate** puts all that plays into a new scene below and goes on with it, and **New** does the same with an empty clip in the part in front. That way a loop grows into a song, a scene at a time.
  Hold **Delete**, **Duplicate** or **New** and press the button of a scene, at the right of the pads, to take it out, make it once more or put an empty scene below it.
  Hold **Shift** and press the button of a scene, the button of a part under the display, or the pad of a clip: the display shows what you can change. **Name** has lists to pick from, a part has **Color** too, and scenes and parts move one place on or back. **Select** and the button of a scene says its name.
  With the clips on the pads, hold **Delete** and press one to take it out, **Duplicate** and press one and then another to copy it, or **Select** to work on one without playing it. **Capture** lights when you played something that is not written: press it to keep the last bars. **Scale** sets the key and scale of the song, or puts
  every note on the pads (Chromatic).
- **No Push?** The command **strdltn: Virtual Push** opens one in a tab, with its screen. Click its buttons and pads, drag an encoder up or down or turn the mouse wheel over it.
  Right-click a button to keep it held, such as Mute, Shift or Delete, and again to let it go. The setting `strdltn.virtualSurface.skin` changes it to plain buttons with names.
- **Push beside the song, on the web.** The **Push** key in the bar at the left (on a phone: **More**, then **Push**) gives half of the page to a Push: the right half, or the lower one on
  a page held upright. The other half shows one view at a time: **Browser**, **Clips**, **Arrange**, **Code**, **Devices**, **Faders** or **Waves**, the sound of every part in the last seconds. **Full** gives the whole page back to the editor.
  Type in the code and it takes the whole page; Ctrl+Enter, or **Eval** at the top, plays it and brings the Push back. **Push** at the top brings it back without playing.
- **Start with a Push.** [push.strdltn.com](https://push.strdltn.com) is the same page and starts with a Push. **Start** also asks for your MIDI devices, so a real Push is found. Any address of the web version does it
  with `?initView=push` at its end; `clips`, `arrangement`, `code`, `devices`, `faders`, `browser` and `files` work too. On a Push, **Sets** (the first button at the top left) makes a new song or opens one of yours, a demo or an
  example, and **Save** keeps a demo you changed as a song of yours. A browser keeps the songs by address: those of push.strdltn.com are not those of livecode.strdltn.com. To move them use **Download all** in Files.
- **Push's screen** shows the menu, the picked device or the levels. The line under the name of a part is how loud it is now. What a button just
  set, or why it did nothing, stands there in large letters for a moment. In VS Code it needs nothing. On the web it works in Chrome and Edge: click
  "Push screen" in the status line once and pick the device.

## 8. The Devices panel

The **strdltn::Devices** tab of the bottom panel shows the Rack of the part you work on, and the FM-1 synths that play.

### The Rack

The Rack holds the part under the cursor, or the one you clicked in the Faders view, as cards from left to right in the
order of the sound:

1. the **pattern effects** (`.fast()`, `.rev()`, `.euclid()`) in the order of the code. Drag one by its title onto another to change it. Functions your song declares move the same way;
2. the **source**: a synth with its wave, a sample with its waveform, a drum machine with its pads;
3. the **audio effects**, in the order the engine plays them. It is always the same, so these do not move;
4. the **sends**: delay, reverb, DJ filter and duck.

| Do | What happens |
|---|---|
| Tap a pad of the Drum Rack | It sounds. While the part records, it is written; else the red arrow on the card adds the last bar you tapped |
| Right-click a pad | Adds a row for its sound to the Sequence, or takes the row out |
| Turn a knob on a `slider(...)` | The sound changes at once, the number in the code a moment later |
| Turn a knob on a plain number | The code changes when you let go. Right click, **Pin as slider**, makes it a slider |
| Right-click a knob, **Modulate (LFO)** | A wave moves the knob: pick its shape, its rate in cycles and its range. Right-click again to change it or to take it out |
| Click `<>` under a knob, or right-click a knob, **Draw a curve...** | A window with one bar per bar of the song, or per step of a bar. Draw the values with the mouse, with Shift held one level over many bars: a list such as `"<0.12@4 0.18@4>"` is written for you. `<>` shows under every knob that follows such a list |
| Click the power light of a card | The effect is off: its calls go into a `/* comment */`. Again: back on |
| Right-click the title of a card, **Take out of the part** | The effect is gone, its calls too |
| **+ Add effect** | Adds an effect with its default values |
| Drag a node on the filter curve | Left and right is the frequency, up and down the resonance. The curve shows all filters of the part over its live sound |

The rows of the Sequence, here and in the step sequencer, keep one order: kick, rim, snare, clap, hats, then the rest. It does not depend on what you clicked first.

**Shared devices.** A song can have functions of its own, such as `.trancegate(1.5, 45, 1)` or `.acidenv(.5)`. They are devices that every part can use, and they make no sound
until a part does. Choose **Shared** in the list of parts (the name beside Devices) to see them, each with the parts that use it. **+** there writes a ready-made one into the
song, **Add to...** puts it on a part, and the cross takes it out when no part uses it. The **+** of a part lists them first too, and writes all that is needed at once. In the
part it is a card with a knob for each of its numbers. A snippet of your own with a `register(...)` in it is in the same lists. A line over the definition says how far a knob
turns: `// @param seed 0..99 step 1 = 45: which random gate`.

To look inside one, click **shared** on its card in a part, or **Devices** in the list. Its own devices open as one more Rack, which says which parts an edit changes: a knob
there is for all of them. A knob that follows an argument stays still, as each part sets that one on its own card. A function with more than one step inside, as `trancegate`, has no
devices to show: click its name to see the code.

To make one of your own, click the button with the two squares that join, at the top of a Rack. Tap the devices that go together (neighbours in the code), give them a name, and tick the numbers
that each part sets for itself. They become one function in the song, and the part sounds the same. Other parts can take it with **+**. Some things stay in the part, such as its
notes, its fader and its orbit, and the form says why. A slider always stays as a number of the part. One undo takes it all back, and **Put it into the part again**, under **shared**, does so later.

A knob whose value is a pattern shows its code and stays as it is. Which device shows which function is in
[DEVICES.md](https://github.com/alienmind/strdltn/blob/main/doc/DEVICES.md).

### FM-1 synths

Under **Plugins > FM-1 Synths** in the Browser, every FM-1 synth is listed in one unified
category divided into **Installed** and **Available** (the **...** menu has "About FM-1 synths", which explains the kinds, and "Firmware
repositories...", which shows the built-in ones and adds yours). Every
row shows the synth's screen picture and a technology badge, and the Filter narrows the list
by how it runs and by repository. A double click (or **Install** in the details) installs an
Available synth for you, so every project finds it; **Copy into this project** in its menu puts it
into `firmware/` too, and **Uninstall** takes it away. **Download all of these firmwares (N)** in the **...** menu installs every synth the list shows, with
a progress notification you can cancel:

- **`WASM` (VIBE FM `.wasm`):** open-source VIBE FM `.wasm` builds played as
  `s("vibefm1:<id>")` (an installed one, one in `firmware/` or `firmware('https://.../name.wasm')`). `.progNum(55)`
  picks a sound, and `s("vibefm1:<obervave sloop>")` switches per step. Each row shows a
  live screen thumbnail and opens the interactive **Screen** popup without sound.
- **`FWSC` (FM-1 Firmware `.fwsc`):** real unmodified M-VAVE FM-1 hardware firmwares (~280+
  from **The Firmware Hub**, local `.fwsc` files in `firmware/`, plus any custom repository
  URLs in `strdltn.firmware.repositories`). Click **Run Native** to launch `fm1-live`
  natively at 240 MHz JIT on Windows, macOS, or Linux (recommended for SHRUB, using your own
  `SHRUB.fwsc` with persistent flash saves). The extension does not ship `fm1-live`: the first
  click shows a warning with the URL of its GitHub release, and downloads it only if you accept.
  Or emulate lighter `.fwsc` synths directly
  inside Strudel (`s("fm1:<id>")` via `fm1-emu`).
- **`EXT` (External repositories):** external repositories such as `shrub.audio` (listing
  **SHRUB**) link directly to their official download page when clicked.
- **`MIDI` (Hardware MIDI):** built-in profiles (**SHRUB (FM-1 Hardware MIDI)** and
  **M-VAVE FM-1 Stock**) listed under **Installed** to target a real M-VAVE FM-1 over
  desktop MIDI (`.midi('<port>').midimap('<id>')`), with `Editor...` opening web editors
  like `https://shrub.audio/editor/` in your external browser.
- **Experimental hardware flashing (USE AT YOUR OWN RISK):** enabling
  `strdltn.experimental.fm1Flash` (off by default) reveals **Flash to FM-1...** and the
  command **strdltn: Flash .fwsc firmware to M-VAVE FM-1 hardware...** to flash `.fwsc`
  packages onto a connected FM-1 over USB-MIDI SysEx (pausing Strudel's MIDI bridge,
  verifying hardware model, asking for confirmation, and supporting OTA resume). Flashing
  hardware firmware is experimental; the `[str]dltn Live[code]` authors take **no
  responsibility** for bricked, corrupted, or damaged hardware. Use entirely at your own
  risk.

![Plugins > FM-1 Synths in the Browser showing Installed, Hardware (MIDI) with SHRUB, and Available VIBE WASM and FWSC firmwares](manual/fm1-synths.png)

![OBERVAVE playing on two orbits, each with its own live screen, F1-F6 keys and a grid of parameter knobs in the Devices tab](manual/devices.png)

The **Devices** tab shows a panel per firmware that plays, one per orbit:

- the firmware's own **screen**, live;
- its six soft keys **F1 to F6**;
- the mouse wheel over the screen turns its **DATA** knob;
- its **parameters** as a grid of knobs in the color of its part: drag a knob up or down
  (Shift for fine steps), double click to reset it, right click to copy it as `.vp(...)` or to
  insert a slider for it. A search box and group tabs (OSC, FLT, ENV, FX, MIX) find a
  parameter among hundreds.

A knob here changes the sound only; the code changes when you copy it in. Fold a panel with
its arrow, fill the view with it, or take it out into a tab of its own. The header follows the
part's name and color. The window button in the Devices view's title floats the whole view into
an editor tab, which you can drag beside or under the song; the dock button, or closing the tab,
puts it back in the panel. A part that does not play (muted, or another part soloed) has no panel.

**Effects on a firmware line.** `.lpf()`, `.hpf()`, `.pan()`, `.gain()`, `.room()` and
`.delay()` on a `vibefm1` or `fm1` line work as on any other sound, and so does the part's
fader in the Faders view. Two parts that play the same firmware on the same orbit share
these effects; give them their own orbits to set them apart. A `.fwsc` synth that is too
heavy for VS Code stops with a message in Output > strdltn: use **Run Native** for it.

### Plugins on the master (WebCLAP)

**Plugins > WebCLAP** in the Browser lists plugins for the sound of the whole song: CLAP plugins made for the web, one
`.wasm` file each. The search finds them by name, maker and what they do.

| Do | What happens |
|---|---|
| Double click an **Available** plugin, or **Install** | It is downloaded and checked, and strdltn offers to put it on your song |
| Double click an **Installed** one, or **Open** | It goes on the master of your song and its window opens |
| **Uninstall** | It leaves this computer. A song that names it plays without it |
| Open a song with a plugin you do not have | strdltn says so and offers **Install**, when the plugin is in our catalog |
| **+** in Plugins > WebCLAP, or **strdltn: Add a Master Plugin...** | Adds a plugin from a file or an address |

The song keeps its plugins and their settings in a comment at the top (`// @master 1 wclap ...`), which strudel.cc skips.

**DAWCamWeb** records your jam as a video: the screen, your camera in a corner and the sound of the song. Its window opens in
Chrome or Edge, because VS Code gives an extension no camera. strdltn asks before it opens it, and the browser asks before
it turns the camera on.

## 9. Recording and rendering

- **Record** (the red circle in Music Controls) records what you hear, while you play and
  turn knobs, into a `.wav` and an `.mp3` next to the song. Click again, or Stop, to end the
  take. Every take is kept, with the time in its name.
- **Render** (the arrow down) plays the whole song once from the start with the sound off
  and writes `<song>.wav` and `<song>.mp3`. It takes as long as the song; Cancel in its
  notification stops it. The length comes from `// @length <cycles>` in the song's header
  or from its `arrange()`, else 16 cycles (setting `strdltn.render.cycles`).
- Both show under **Render** in the Browser; a click plays one. The MP3's quality is the
  setting `strdltn.render.mp3Bitrate`.

## 10. Your project: samples, snippets, packs

- **Your samples.** Audio files in `samples/` are sounds, with no setup. A folder
  `samples/kick/` becomes `s("kick")`, and `s("kick:1")` is its second file. New files show
  up within seconds.
- **Drop a sample on a song.** Drop an audio file from your computer on a cell of the Clips view, on a lane of the
  Arrangement, on the code of a clip, in its step editor or on the code. It is copied into `samples/`, listed in
  `strudel.json`, and the song gets the code that plays it. On a part of sounds (`s(...)`) it is a clip of that part; on a
  part of notes, or on an empty place, it is a part of its own. A right click (a long press on a phone) has "Add a
  sample...". In the web editor the files are kept in the browser, and Share lists the sounds others will not hear.
- **Import a sample pack.** In the Browser's `...` menu, "Import a sample pack..." takes a folder, several files or a `.zip`; or drop them on the
  Browser (in VS Code hold Shift, or VS Code keeps the drop). It sorts the sounds by their names into kicks, snares, hats, loops and so on, and shows the result before it copies anything. Open a
  category to see its sounds, and **Move** one, or all of them, when the guess is wrong. What it does not recognise is under Other. Give the pack a short name, such as
  `mypack`, and press **Import**: the sounds are in the Browser, the kit is under Drums, and `s("bd sd").bank("mypack")` or `s("mypack_bd:3")`
  plays them. Import into the same name again to add to a pack: sounds it has already are left out. Your own files stay as they are.
- **Record a microphone into a clip.** In the web editor, click **+ Part** in the Clips view and pick **New audio part (microphone)**. Its empty cells have a red dot:
  press one. The browser asks for the microphone once. The scene of that cell starts at the next bar line, and the take with it; a song that stands counts in
  for a bar. At the end the take plays on as a clip, and its file is in `samples/` with your other sounds. The row under the clips sets how long a
  take is, from 1 to 16 bars (never longer than its scene), and which microphone. **Stop** ends a take early at the next bar line, **Cancel** keeps nothing. Undo takes the clip out again.
  - Use headphones, or the microphone hears the song too. You do not hear yourself through strdltn.
  - **Is the take late?** Open the microphone's menu in that row and pick **Measure its delay...** with the speakers on and the microphone near them. You hear a short sound. From then on your takes are moved by that much.
  - **The microphone is only open during a take.** A red sign says so, and a click on it closes it. What you record stays on your device.
  - A take does not follow a later change of the tempo. Add `.fit()` to the part and it does, higher or lower in pitch.
  - In VS Code set `strdltn.experimental.engineHost` to `browser` first: a song's own tab gets no microphone.
- **Sharing a song with its samples.** A `strudel.json` in the samples folder lists them, so
  `samples('github:<you>/<repo>/main/<path>')` loads them from GitHub. The demo does this for
  its vocals, so it plays when pasted into strudel.cc.
- **Sample packs.** `samples('github:user/repo')` or `samples('https://.../strudel.json')`
  load a pack. It is listed in the Browser before you press play, and copied into
  `.strdltn/` in your project so it plays offline. "strdltn: Show sample pack cache size"
  and "strdltn: Clear sample pack cache" manage that copy. A pack that cannot be loaded is a
  warning in the Output, and the song plays on without it.
- **Snippets.** `.strudel` files in `lib/` are the Snippets of the Browser. A snippet
  describes itself at the top:

```
// @title Four on the floor
// @category drums
// @details Kick on every beat, clap on 2 and 4, open hat on the off beat.
// @tags house, techno, 909
// @by alienmind
s("bd*4, ~ cp ~ cp, [~ oh]*4").bank("RolandTR909")
```

  Only the code is inserted. The categories are `drums`, `bass`, `melody`, `chords`,
  `texture`, `effect`, `function`, `song` and `visual`.

## 11. Colors and what they mean

| Color | Where | Means |
|---|---|---|
| Green bars | Faders meters | The level of a chain or of the mix |
| Orange peak number | Faders, above a meter | The level went over 0 dB and clipped. Click to clear |
| Green pump meter | Under M and S | The chain has `._scope()`; grey and flat when it has not |
| Blue faders | Faders, inner sliders | Sliders other than the gain: filters, effects, sends |
| Triangle on a meter | Faders | The gain fader. A chain without one has a button in its place: click it to add one |
| Blue M or S | Faders | The chain is muted or soloed |
| Blue border | Faders, a whole strip | That strip is soloed |
| Dim strip | Faders | The chain is muted, or no song is in front (Master) |
| Orange dashed cable | Faders | A sidechain: the strip at the start ducks the strip at the end |
| Blue `>` and `<` | Faders, left column | Unfold and fold every strip |
| Grey knob | Knob buttons | No knob mapped |
| Red, blinking knob | Knob buttons | Listening: turn a knob now |
| Green knob | Knob buttons | A knob is mapped; the Faders view's button shows its CC |
| Seven colors | Browser | Your collections; their names are yours |
| Red status bar item | Status bar | The code has an error; the song plays what worked last |

## 12. Keys

| Key | Does |
|---|---|
| Ctrl+Enter | Play, or update the playing song |
| Ctrl+. | Stop the song in front; again, stop a song in another tab |
| Ctrl+S | Save. A song that has no file yet asks for a name |
| Ctrl+Alt+A, Ctrl+Alt+S | Show the song as Arrangement, as Clips |
| Alt+Left, Alt+Right | Back and forward between the views of the song |
| Tab | In the Strudel editor: on to the Arrangement, then the Clips view, then back to the code. After Escape, Tab moves to the next button |
| Right click on selected notes | **Notes as numbers** writes `g#4@2 ~` as `68@2 ~`, **Numbers as notes** the other way |
| Right click on a list of values, or on the number of a call such as `.gain(.2)` | **Draw a curve...** opens the same window as `<>` in the Rack. A list in a `const` works too, and changes every part that reads it |
| Ctrl+Alt+H | Hot-swap the sound under the cursor: Up and Down try others in the playing song, Enter keeps, Escape puts it back |
| Ctrl+Alt+V | In a tutorial stage: play it and check it |
| Ctrl+Alt+M | Switch between the Strudel editor and the native editor |
| Ctrl+Alt+F | Put the cursor in the Browser's search |
| Ctrl+Alt+K | Map a MIDI knob to the slider under the cursor |
| Ctrl+F, Ctrl+H, Ctrl+G | Find, replace, go to line, in the Strudel editor |
| Ctrl+D, Ctrl+Shift+L | Select the next match, every match, in the Strudel editor |
| 1 to 7, 0 | In the Browser: color the picked rows, clear |
| Space, Enter | In the Browser: play, add |

On a Mac, Cmd in place of Ctrl.

The Arrangement, the Clips view and the piano roll take the keys of Ableton Live, while the focus is in them:

| Key | In the Arrangement and the Clips view |
|---|---|
| Space, Shift+Space | Play from the cursor or stop; play on from where the song stopped |
| Tab, Shift+Tab or F12 | On to the Clips view, then the code, then the Arrangement; open the clip. After Escape, Tab moves to the next button as everywhere |
| F1 to F8, S | Mute parts 1 to 8; solo the part in hand |
| F10 | Back to Arrangement |
| Ctrl+6, 7, 8, 9, 0 | Quantization 1/16, 1/8, 1/4, 1 Bar, None |
| Ctrl+Alt+B, Ctrl+Alt+M, Ctrl+Alt+3, Ctrl+Alt+4 | Show the Browser, the Faders, the clip, the Devices |
| Ctrl+X, C, V, D, Delete | Cut, copy, paste, duplicate, delete the selected clips or scenes |
| Ctrl+R | Rename the clip or the scene |
| Ctrl+A, Escape | Select all; nothing |

| Key | In the Arrangement |
|---|---|
| Arrow keys, Ctrl with Left and Right | The cursor along the grid and to the next part; to the next edge of a clip. Shift picks the bars it passes |
| Home, End, Ctrl+Shift+Space | The cursor to the start, to the end, to where the song plays |
| Ctrl+E, Ctrl+J, Ctrl+Shift+J | Split, join, crop |
| Ctrl+Shift with X, C, V, D, Delete; Ctrl+I | The same on the bars of all parts; put silence in |
| Ctrl+L, Ctrl+Shift+L | Loop the picked bars, on and off; pick the bars of the loop |
| Ctrl+1, Ctrl+2, Ctrl+4 | Narrower grid, wider grid (1 to 16 bars), grid on and off. Alt while dragging goes by one bar |
| + and -, Z, X, W | Zoom; zoom to what is picked, and back; the whole song |
| A, U | Show or hide the automation; fold its lanes |
| Ctrl+Shift+F or F | Follow the song |

| Key | In the Clips view |
|---|---|
| Arrow keys, Page Up and Down, Home, End | Go to a cell. Shift selects several |
| Ctrl+click | Select a cell without playing it. Shift+click then selects up to another one |
| Enter, Ctrl+Enter | Launch; stop the part |
| Ctrl+I, Ctrl+Shift+I | A new empty scene; a new scene of what plays |
| Ctrl+Shift+M | A new empty clip |
| Ctrl+Up, Ctrl+Down | On a scene: move it |
| Arrow up from the first row | Go to the title of the part. Ctrl+X, C, V, D and Delete act on the whole part there |
| Ctrl+Left, Ctrl+Right | On a title: move the part |

| Key | In the piano roll |
|---|---|
| Arrow keys, Shift+Up and Down | Move the picked notes along the grid and by a semitone; by an octave |
| Shift+Left and Right | Shorter, longer |
| Alt and the arrow keys | Pick the note before or after |
| Ctrl+Up and Down, Ctrl+Alt+Up and Down | Velocity; how often a note plays |
| Ctrl+X, C, V, D, Delete | Cut, copy, paste behind, duplicate, delete |
| Ctrl+E, Ctrl+J, Ctrl+U | Chop into grid steps, join, put on the grid |
| Ctrl+A, Ctrl+Shift+A, Escape | Pick all, the others, none |
| Ctrl+1, Ctrl+2 | Finer grid, wider grid |
| F, Page Up and Down | Fold to the rows with notes; scroll |

In a browser tab F5 mutes part 5 only while the focus is in one of these views. Anywhere else it loads the page again.

## 13. Settings

| Setting | Does |
|---|---|
| `strdltn.editor.theme` | The color theme of the Strudel editor, one of strudel.cc's |
| `strdltn.editor.fontFamily`, `strdltn.editor.fontSize` | Its font. Empty and 0 take your VS Code editor's |
| `strdltn.editor.autocomplete` | The list of names while typing in the Strudel editor. Default on |
| `strdltn.editor.partShading` | How a part's lines are marked in its color: `tint` (a light shade behind them), `box` or `off` |
| `strdltn.browser.folders` | More folders whose songs show under Songs, each as a Place |
| `strdltn.faders.scopes` | The scopes of the Faders view. Default off |
| `strdltn.browser.previewLevel` | How loud a preview of the Browser is, 0 to 1. Default 0.5 |
| `strdltn.devices.animations` | What moves by itself in the devices. Off saves CPU. Default on |
| `strdltn.launch.mode` | What a press on a clip does: `trigger`, `gate`, `toggle` or `repeat`. Default `toggle` |
| `strdltn.launch.selectOnLaunch`, `.selectNextScene`, `.recordOnSceneLaunch`, `.startWithTapTempo` | What else happens with a launch and with four taps on Tap Tempo (section 7, "Launchkey and Push") |
| `strdltn.quantize.to`, `.swing`, `.recording` | The grid and the swing of the Quantize button of a Push, and the grid of Record |
| `strdltn.samplesFolder` | The folder of your samples. Default `samples` |
| `strdltn.libFolder` | The folder of your snippets. Default `lib` |
| `strdltn.firmwareFolder` | The folder of your firmwares. Default `firmware` |
| `strdltn.remoteSamples.cache`, `strdltn.remoteSamples.maxFiles` | Whether packs are copied into the project, and up to how many files |
| `strdltn.render.cycles` | Length of a render when the song has no `@length` |
| `strdltn.render.mp3Bitrate` | Quality of the `.mp3` of Record and Render |
| `strdltn.visuals.frameRate` | Frames a second of a song's visuals (scopes, piano rolls, the highlight, Hydra): 60, 30 or 15. 30 saves about a fifth of the CPU of a song with visuals. Default 60 |
| `strdltn.engine.highPriority` | On Windows (x64 and arm64) and on Linux (as far as your account allows): give a playing song the audio priority a browser tab has, so the sound does not break up when the computer is busy. Default on |
| `strdltn.engine.latency` | The output buffer of a song: `interactive` (smallest, as strudel.cc), `balanced`, `playback` or a number of seconds. Larger is steadier on a slow computer and makes every sound later, which you feel playing a MIDI keyboard. Applies to song tabs opened after the change. Default `balanced` |
| `strdltn.panels.autoHide` | Hide the Faders, Devices and Visuals tabs while other code is in front and no song plays. Default on |
| `strdltn.midi.debug` | Write every MIDI message to the Output |
| `strdltn.midi.highPriority` | Raise VS Code's priority while MIDI plays |
| `strdltn.firmware.repositories` | Custom FM-1 firmware repository URLs shown in `Plugins > FM-1 Synths` |
| `strdltn.experimental.fm1Flash` | Experimental (off by default, USE AT YOUR OWN RISK): enable USB-MIDI SysEx flashing to M-VAVE FM-1 hardware. No responsibility for damaged hardware |

## 14. When something goes wrong

| You see | Try |
|---|---|
| No sound after play | Click once inside the editor: browsers start no sound without a click |
| An error | The status bar turns red and the Problems view says where. The song keeps playing what worked last; fix the line and press Ctrl+Enter |
| A knob does nothing | Turn it all the way down and up once (pickup, section 6). Check that its button is green |
| A dim slider on the Master says "not used" | No chain uses it: the chain probably has its own slider in `.gain(...)` |
| Two strips move together | They share one slider ("shared:" under the fader). Give each its own constant |
| A sample pack is missing | Read the warning in Output > strdltn: offline, or a wrong address |
| MIDI device not found | **MIDI** in the Browser lists the exact names; MIDI is desktop only. If the category is empty, look for a "[native]" or "[midi]" line in Output > strdltn |
| The music stutters | See "Song stutters" below |

### Song stutters

A song breaks up when the computer cannot compute its sound in time. Try these, in this order:

1. **Keep the song's window in sight.** VS Code and Chrome lower the priority of a covered or minimized window.
2. **Use a faster power profile.** On a laptop in a power saving mode the CPU may run at a fifth of its speed: plug it
   in and pick a balanced or performance mode (on Linux `powerprofilesctl set performance`, or your desktop's power
   settings).
3. **On Windows, keep `strdltn.engine.highPriority` on** (the default). The priority helper that comes with the
   extension gives the song's sound the priority a browser tab has.
4. **Run "strdltn: Performance check..."** while the song plays, on any OS. It shows one line per thing that decides
   whether the song keeps up: the build, the OS and kernel, the CPU, the power profile, the priority of the song's
   audio thread and main thread, on Linux the limits and groups that allow it, the sound server and its buffer, the
   engine's output buffer, the underruns so far and the views that draw. Each line starts with a mark: `[ok]` fine,
   `[ko]` failed, `[wr]` a warning, `[in]` for information, `[--]` does not apply here. Under a line that failed
   it says why and what to do, with the command for your computer ready to paste: "fix now" lasts until VS Code
   restarts, "fix for good" gives your account the right (with its undo). strdltn never runs `sudo` itself. **Copy**
   puts the whole check on the clipboard as text, to paste into an issue instead of a screenshot.

   On Linux strdltn raises the song's threads by itself when your account may: members of a group with real-time
   limits (`realtime` on Arch, `audio` on Debian and Ubuntu with JACK's limits file, `pipewire` on Fedora). If your
   account may not, the check lists the commands that allow it ("Copy commands"), then log out and in again. Its
   buttons also set the power profile and PipeWire's buffer for you, on a click, with an undo. A Flatpak VS Code cannot
   raise the song's threads; install VS Code from your distribution or code.visualstudio.com.
5. **Give the sound a larger buffer:** set `strdltn.engine.latency` to `playback` and open the song's tab again. Every
   sound comes later, by the size of the buffer: fine for listening, worse for playing a MIDI keyboard into a part.
6. **Lower the load:** `strdltn.visuals.frameRate` 30, "Visuals in editor" off, or close views you do not need.

If it still stutters, copy the performance check, and while the song plays run "strdltn: Measure audio": it lists the bars with late or dropped notes and
gaps in the sound, names the buffer in use, and copies the report to paste into an issue.

Report problems at [github.com/alienmind/strdltn/issues](https://github.com/alienmind/strdltn/issues),
not to the Strudel project.

## 15. The web editor

The same tool runs as a web page, without VS Code: the Browser, the song tabs, Faders, Devices and Visuals are the ones of
this manual. From the project's source, `pnpm web` builds it and serves it at http://localhost:4190.
The first visit starts with a new track, one kick on every beat; the demos are in Files.

- **The bar at the left** is hidden, so the song has the whole width. Move the mouse to the left edge of the page, or press the [str]dltn key at the top left, and it comes: Browser, Files, the panel below, Layout, Share, Manual
  and Settings. It goes when you leave it. **Keep this bar open** in the Layout list leaves it there.
- **Your files** stay in the browser, on this computer. The **Files** view lists them; take them out one by one or all as a
  `.zip`, and drop files in. Under them are the **Demos and examples** that come with strdltn: one opens as a copy, and Ctrl+S makes it yours. Clearing the browser's data for the page deletes them, so keep a copy.
- **An unsaved song** is still there after a reload. **Ctrl+S** gives it a name and puts it in Files.
- **As an app.** Chrome and Edge can install the page, from **Install** in the status line. It then has a window of its own and
  starts without a network.
- **Without a network.** A sound you have heard once stays on the device. Before a flight, open the song and pick **Keep the sounds of the
  song offline** in the Browser's **...** menu; "Keep these N sounds offline" does the same for a kit or a search of up to 200 sounds.
  The Strudel soundfonts (`gm_...`) stay only once you have heard them. What you write is saved on the device as always.
- **Is it safe there?** The note under **Files** says whether the browser promised to keep your files or may clear them when the disk is
  full, and how much they take. Installing the page as an app helps. A downloaded copy is the only sure one.
- **A new version** comes by itself when you open the page, or while it is in the background and nothing plays. While you work
  the status line says "New version", and a click restarts with it. Your songs are saved first.
- **Which version you have** is at the right of the status line, on a phone behind the dots. A click looks for a newer one and restarts
  with it. While a song plays it only shows "New version", so the sound does not stop.
- **On a phone** one part fills the screen. The bar at the bottom has the Browser (the strdltn logo), the clips, the arrangement, the
  code, the devices and the faders. Music Controls are at the top, under the song's name; the dots beside them have the rest.
- **A track by taps.** On a touch screen you need no keyboard, though one works as on a computer. **+ Part** in the Clips view adds an empty
  part, or opens the Browser: pick a kind or a kit, a sound, then **Add**. A tap on a clip shows its buttons: Edit, its length in bars, Copy, Delete and more. A tap
  on a scene's name shows Name, its length and Duplicate. Hold a clip and drag it to move or copy it. The menu beside Play
  has - and + for the tempo. In the piano roll a tap writes a note, and buttons make it higher, lower, copy or delete it.
- **MIDI** works in browsers with Web MIDI, such as Chrome and Edge: click **MIDI** in the status line once to allow it. Click it again to let all devices go, for example to use a Push in another program. It then stays off until you click it.
- **Share** makes a link that holds the whole song. It opens on [play.strdltn.com](https://play.strdltn.com), a page that only plays.
  **Open in strudel.cc** shows the song there, in a new tab. A song that comes by a link never plays by itself.
- **Sounds that are not in the link.** Your own samples, firmwares and MIDI parts stay with you. Share lists each with the parts and
  lines that use it (a click goes there) and asks what plays instead: a synth, a sound you type, or the part muted. Your song is not
  changed.
- **What we count.** On livecode.strdltn.com, play.strdltn.com and push.strdltn.com, that the page was opened, with
  [GoatCounter](https://www.goatcounter.com/help/privacy) and without cookies. For a song from a link we also count a short code made
  from it, to see how often a track is opened. The song itself is not sent. A copy of the page on another server counts nothing.
- **Only in VS Code:** the native editor and its stage, plugins on the master, Run Native and flashing for the FM-1, copies of
  sample packs in the project, and the performance check.

One tab at a time: a second tab of the page says that the first is open.

**Your songs at GitHub.** A page whose server has a relay to GitHub shows a branch button in the title of **Files**; without one there is no such button.

- **Sign in and clone.** The button leads to GitHub's sign-in, and then to a list of your repositories. Tick the ones this page may use and go back: each has
  **Clone**, which makes it a folder in your files. The yes lasts 12 hours; after that one tap on **Choose repositories...** and your tick open it again.
- **Commit.** The sign at the folder opens its page: the changed files with a tick each, the changed lines behind a file's name, a field for the
  message, **Commit**. **Discard...** puts the ticked files back.
- **Push and pull.** Commits go to GitHub by themselves, or with **Push now** when you take the tick from "Push commits by themselves". **Pull** gets what
  is new there. "2 not pushed" beside the song's name says that commits are only on this device.
- **Without a network** you commit as always. The commits go out once there is a network and the page is open.
- **Changed here and at GitHub.** Different files are put together. When it is the same file, nothing is overwritten: your commits go to a branch of their own, and the
  page says its name. Join the two with a pull request at GitHub.
- **History** lists the commits, with what each changed. **Go back to this commit** makes your files what they were then; the later commits stay.
- **Branches** lists them, changes to one and makes new ones.
- **Take care:** a song is a program. While a repository is open for the page, a song you play can read it and add commits to it. Do not play songs of people you do not
  trust meanwhile, or sign out first.

**The layout.** On a computer or a tablet any view can be beside any other. Drag a view's name to a side of another view, or into its
tabs: the blue area shows where it goes. Drag the line between two views to change their sizes. A double click on a name, or the button
with the two arrows, gives the view the full window; Escape puts it back. The layout button at the left shows and closes views (the
Arrangement and the Clips view can stand beside the code), has ready layouts such as **Code and Clips**, saves yours under a name, and
resets to the default. The browser remembers it. A phone shows one view at a time.

## This manual as a PDF

Every release carries this manual as `strdltn-manual.pdf`; "User manual (PDF)" in the
Browser's **...** menu opens it. From the project's source, `pnpm manual` makes it with Chrome or
Edge.
