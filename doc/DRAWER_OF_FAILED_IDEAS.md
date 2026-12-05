# Drawer of failed ideas

Approaches we tried or designed and then dropped, with the reason. Check here before
starting a spike.

Each entry says whether the idea was **tried** (we ran it) or **designed** (we dropped
it on paper).

## HTML drag and drop from the Browser into another view

Tried. Every Browser row set `application/vnd.strdltn.item` and `text/plain` on `dragstart`, and the Strudel editor, the Mixer and a `DocumentDropEditProvider` read them on `drop`. With a real mouse no drop ever arrived (measured 2026-11-29 on VS Code 1.147): Chromium keeps the drag events of a page inside its renderer process, and each webview has its own. A drag made with the DevTools protocol does arrive, so it looked fine in a scripted check. We kept the handlers and added the drop relay ("Drop relay" in ARCHITECTURE.md).

## Sound engine in the extension host

Designed. In Codespaces the extension host runs on a remote machine with no sound card.
The engine has to be in the webview, which runs in the user's browser.

## A local HTTP server for samples

Designed. `@strudel/sampler` or our own server on a port works on desktop. In Codespaces
a forwarded port needs an authenticated request, and a `fetch` from the webview does not
carry that. `asWebviewUri` serves workspace files in both places with no port.

## A database for storage

Designed. The idea was a backend in a web worker with pglite. Strudel's backend only
shares patterns publicly. Everything else it stores is browser storage for settings and
user samples. In [str]dltn Live[code] the workspace files are the storage, so there is nothing for
a database to hold.

## The gugelhupf fork of Strudel

Designed. `m4l-gugelhupf` uses `github.com/alienmind/strudel`, which carries patches
for Max for Live. We use upstream `@strudel/*` from npm, with no fork and no submodule,
so new Strudel releases reach us with a version bump.

## Our own visuals panel

Designed. The first plan was a companion panel beside the native editor that rendered
scopes, piano rolls and sliders with our own code. Every new upstream visual would have
needed work here. Hosting upstream `StrudelMirror` gives all of them for free, in the
editor layout and, through the dock, in the stage layout.

## The whole strudel.cc website in a webview

Designed. `m4l-gugelhupf` overlays the built website REPL with a shim. That brings its
own file handling, settings and layout, which fight with VS Code owning the files. The
packages give the editor and engine without the site.

## Moving widget canvases out of CodeMirror

Tried, in Chrome with `pnpm smoke`. In the stage layout we moved the widget canvases
from the hidden editor to the dock after each evaluation. They ended up back in
`.cm-content` and the dock stayed empty: CodeMirror restores the DOM of its own
decorations. What works is clearing the widget decorations with `updateWidgets(view,
[])` first and then moving the canvases.

## Turning a VST3 binary into wasm

Designed. The idea was to drop a `.vst3` file on the extension and have it converted to
wasm. A VST3 is compiled native code tied to the operating system (its GUI, threads and
file access). There is no practical translator from that binary to wasm. The wasm route
needs the plugin's source, recompiled.

## A skill that decompiles commercial VST3 plugins into WAM

Designed. Two reasons. Technically, a decompiler plus a model can recover a small piece
of DSP such as a filter, but not megabytes of optimized code and a GUI framework, so the
result would be an approximation. Legally, most plugin licenses forbid reverse
engineering, the result is likely a derivative work, and many plugins have copy
protection. We will not build it for plugins we do not hold the rights to. The useful
version is porting open-source plugins from source, see `doc/TODO.md`.

## Starting audio without a click

Tried, in VS Code 1.130 with `pnpm test:vscode`. A play that comes from a VS Code
command has no user gesture inside the webview, and `AudioContext.resume()` never
resolves. We started VS Code with the Chromium switch
`--autoplay-policy=no-user-gesture-required`. VS Code passed it on with a warning and
the result did not change. Even if it had worked, a user cannot be asked to start VS
Code with a switch. The overlay that asks for one click stays.

## Playing before the default sample pack has loaded

Tried. The first version started loading `github:tidalcycles/dirt-samples` and did not
wait, as strudel.cc does. On a slow network the first play logged `sound bd not found`.
The first play now waits for the packs, for at most 6 seconds.

Waiting was not enough either. In one run every pack failed to load and nothing tried
again, so `bd` stayed missing until the window was closed. Each pack now gets three
tries.

## Testing in the installed VS Code by default

Tried. Starting a second instance of the installed VS Code failed with "Code is
currently being updated" while an update was pending. The test runner downloads its own
stable build unless `VSCODE_EXE` is set.

## Passing the .vsix from create to attach through /tmp

Tried, in the first Codespace. `postCreateCommand` built the `.vsix` and copied it to
`/tmp/strdltn.vsix`, and `postAttachCommand` installed from there. On attach the file
did not exist (`ENOENT`). The cause showed up later: `vsce package` asked "Do you want
to continue? [y/N]" because `package.json` had no `repository` field, and nobody answers
a question during create. CI did not ask, so the pipeline passed. `package.json` now has
the field. The install step also builds or downloads the file itself when it is missing,
and keeps it in the home folder.

## Loading a .vsix from a folder through .vscode settings

Designed. The idea was a folder such as `.bin/` whose `.vsix` the editor loads by
itself, set up in `.vscode/`. VS Code has no such setting. `.vscode/extensions.json`
only recommends extensions by Marketplace id. We keep the folder and add an install
step (`pnpm promote`).

## The promoted copy as a local workspace extension

Designed. VS Code 1.89 and later offers an unpacked extension under
`.vscode/extensions/<name>/` for install in that workspace. That is the closest thing
to loading from a folder. We did not use it because it only applies to windows opened on
this repo, and the maintainer also writes music in other folders. We did not test how it
picks up a changed copy.

## Linking the source folder into the VS Code extensions folder

Designed. A link from `~/.vscode/extensions/` to this checkout makes every build live
in the maintainer's editor. That is the opposite of what we want: an agent's half
finished build would break the editor the maintainer is working in.

## WebMIDI in the webview

Tried, in VS Code 1.130 with `pnpm test:vscode`. `navigator.requestMIDIAccess()` in
the webview fails with `SecurityError: Midi has been disabled in this document by
permissions policy`. VS Code builds the frame of a webview and does not allow `midi` in
it. An extension cannot change that. So upstream `.midi()` cannot work inside our
webview, and MIDI devices cannot be listed from there. MIDI needs a bridge outside the
webview, see `doc/TODO.md`.

## Sending MIDI from a plain timer in the extension host

Tried, as part of the MIDI spike. The idea was that the webview posts each note with its
time and the extension host sends it with `setTimeout`. In the host's runtime on Windows
a 20 ms timer fired 10 ms late in the middle and 80 ms late at worst. That is audible. A
bridge needs a better clock, see "MIDI" in `doc/TODO.md`.

## Waiting for a MIDI note with Atomics.wait to the last millisecond

Tried, in spike S5 (2026-11-21). A worker thread slept with `Atomics.wait` until 1 ms
before a note and spun from there. With the loopMIDI port it was exact; with a hardware
port (UMC404HD) and the GS synth the notes came 6 ms late in the middle and 15 ms at the
99th percentile, because the sleep runs on Windows' 15.6 ms timer tick unless something
in the process asked for a finer one. The worker now sleeps to 17 ms before and spins.
The numbers are in "MIDI" in `doc/ARCHITECTURE.md`.

## Copying other people's examples that have no license

Designed. The maintainer's `algorave` repository has songs and helper code by other
people, kept with their names but without a license from them. A name is not a
permission, so we did not copy those files. We copied what has a license (`coastline`
from Strudel's own examples, "Array (Lil Data Edit)" under CC BY-NC-SA) and the
maintainer's own song. For the rest we wrote our own snippets with the same techniques
and put the name in `@credits`.

## One sound per firmware

Tried, in Chrome with the webview bundle. The first plan registered each firmware as its own sound,
`s("vibe:obervave")`. Mini-notation reads the colon as the variation: the sound `vibe`, number `obervave`, and
superdough said "sound vibe not found". We then named each sound `vibe_obervave`, which worked, but every firmware was
a separate sound and the firmware could not be a pattern value. Now there is one instrument, `vibefm1`, and the colon
does what it does for samples: `vibefm1:obervave` picks the firmware.

## FM-1 update packages (`.fwsc`) in vibefm1

Designed, with a fake file to check the message. The idea was to play SHRUB (Xfer's stripped-down Serum for the FM-1)
through `vibefm1` from `https://shrub.audio/editor/firmware/SHRUB.fwsc`. A `.fwsc` is the update package the FM-1's
updater writes to the device: M-VAVE's own firmware ships as `FM-1.fwsc`, and ChoralRoot ships a one-core and a
two-core `.fwsc` for the FM-1's processor. That is native code for the FM-1's chip, not wasm, and only the hub's
converter turns an FM-1 firmware into a VIBE FM `.wasm`, from its source. SHRUB's source is closed ("copyright 2026 Xfer
Inc. All rights reserved"), so nobody but Xfer can make that build. Playing a `.fwsc` would need an emulator of the
FM-1's chip. `firmware()` now says what the file is instead of failing on it as broken wasm. We could not fetch the
SHRUB file from our sandbox to look at its bytes; the claim rests on how the other `.fwsc` files are described.

## midichan as OBERVAVE's tracks

Designed, and wrong. The first hand test said `.midichan("<1 2>")` would switch between OBERVAVE's tracks. Its source
says otherwise: with its MIDI setting on OMNI, the default, every channel plays the selected track. Separate sounds come
from separate orbits.

## A panel with the SHRUB editor

Designed, and dropped as a feature. A mockup exists behind the setting `strdltn.experimental.shrubEditor`, only to see
how it looks. The idea was a webview panel that shows `shrub.audio/editor/`, so patches are made beside the
song. The editor would be a second synth with its own audio: not in our mix, not in time with the song, and with no MIDI
in or out, because a webview, and any frame inside it, may not use WebMIDI. It would be a browser tab inside VS Code,
only useful to edit patches for a real FM-1. The site does allow framing, and it plays in a webview view (spike F3,
measured 2026-11-21, ARCHITECTURE "SHRUB editor panel"). A VIBE FM build of SHRUB
would make the panel unnecessary, see "SHRUB" in `doc/TODO.md`. Later the maintainer asked
for it again, as one panel of the Devices view in `doc/DAW-PLAN.md`. The limits above
still hold; the plan builds it knowing them.

## Named patches after a second colon

Designed, and dropped. `vibefm1:shrub:lead_saw` was asked for. Strudel reads a second colon as gain, as in `bd:3:0.5`:
checked, `vibefm1:shrub:lead_saw` gives `{ s: 'vibefm1', n: 'shrub', gain: 'lead_saw' }`. Using gain as a patch name
would break `.gain()` on the same line. `.progNum(n)` picks a patch by number today. Names need each firmware to say
which name is which program, and the wasm gives a host no such list.

## Room and delay on a firmware through its orbit

Designed, and wrong. The first plan said a firmware on an orbit would get the orbit's `room` and `delay`. In superdough
1.3.0 those are sends that each hap sets up in its own chain, and a firmware has no chain per hap. Only what sits on the
orbit itself reaches it: its filter (`djf`) and ducking. See "Effects on a firmware" in `doc/TODO.md`.

## Starting every firmware of the folder at once

Designed, and dropped. To make a switch of firmware instant, the first plan started every firmware the first time
`vibefm1` played. A running firmware costs CPU even when silent (1.1% of real time for OBERVAVE with a chord, measured).
Now every firmware is only compiled then, which is the slow part of a first load, and runs from its first note.

## An engine of its own for the Sounds view

Designed. The Sounds view was empty until a `.strudel` file was open, because the sound
list lives in an engine and an engine lives in a webview. The idea was a webview that
exists from the start, only to hold an engine for the list and for preview. VS Code has
no hidden webview: a `WebviewPanel` is a visible tab, and a `WebviewView` is only
created once its view is shown. A visible panel that the user did not ask for is worse
than an empty list. We keep the last list in a file and show that, see "Sounds view" in
`doc/ARCHITECTURE.md`. Preview still needs an open file.

## Reading the map of `samples(map, base)` from the text of the song

Designed. A pack loaded by name is found by a regular expression over the text, before
the song plays. The same was the first idea for a map written in the song with a remote
base. The map is code: it can span lines, hold comments, or be a variable built
somewhere else. A regular expression cannot read that, and a parser would only cover the
maps that are literals. The webview asks the host when the song runs instead, with the
real map in hand. The cost is that such samples are not listed before the first play.

## Keeping the squiggle of an error after an edit

Designed. A diagnostic has a fixed range, and VS Code does not move it when the text
changes. We cannot check the code again without playing it. Keeping the diagnostic would
leave a squiggle on text that was not the error any more. Moving it along with the edits
is possible in the webview (CodeMirror maps positions), but only for the Strudel editor,
which shows no squiggle. So an edit removes the diagnostic, and the status bar keeps the
message until the next evaluation.

## Snippet cards in a webview

Tried, released in 0.1.0. The Snippets view was a webview: a click on a row opened a
card under it with the header fields as a table, the code in color and two buttons. The
reason was that a tree row is one line of text. The maintainer found it inconsistent
with the Sounds view above it, and the card pushed the list down inside a narrow side
bar. The view is a tree now. The preview is the hover of a row, which VS Code draws
outside the side bar, and the two actions are the same small buttons a sound has. What
we gave up: the filter box that also searched the description, and our own coloring of
the code (the hover uses the highlighter of the editor instead).

## A mixer with orbit channels and a fader per chain

Designed, in the first version of `doc/DAW-PLAN.md`, and dropped before anything was
built. Every chain was a strip with a fader, every orbit a strip like a return track of
Live, plus a main strip, and cables meant three things: the orbit a chain plays on, the
orbits it ducks, and MIDI. Strudel has no volume per chain outside the pattern, so the
fader had to write a `.postgain()` call into every chain that was mixed, and an orbit
fader had no call in Strudel to be saved in at all. Meters needed taps on superdough's
orbit buses. The maintainer chose a smaller design: the strips are made of the sliders
the song already has, grouped by chain and folded to their gain, and cables only show
sidechains and MIDI, in two colors. Nothing is added to a song that it did not have, and the orbit buses are not
touched.

## Three tree views in the side bar

Built, released in vstrudel, and replaced by the Browser (phase 1 of `doc/DAW-PLAN.md`).
The side bar had a logo view and three trees: Files, Sounds and Snippets. A tree row is
one line of text with an icon file, so it cannot show color labels, tag chips or a search
field of its own; the filter of VS Code (Ctrl+F in a tree) only searches what a row
shows. The logo view had an empty strip under the picture and a second title row, and VS
Code gives a view no way to fit its content or hide its title. Four views also split the
height of the side bar by fixed weights. One webview holds all of it now, laid out like
the browser of Live, so nothing in the side bar is a different kind of view.

## Syncing the whole text with a diff

The first text sync sent the whole text from each side and made the other side equal to
it with the smallest single replacement. Dropped for numbered changes (see "Text sync"
in `doc/ARCHITECTURE.md`). Two changes that crossed undid each other: the webview made
its text equal to a host text without its last keystroke, the host made the document
equal to a webview text without the host's edit, and from then on the two sides stayed
different and each keystroke wrote stale text over the document. On a file with `\r\n`
line endings every keystroke was a diff over the whole file, because the editor holds
`\n`: in the integration test every case on such a file came out corrupted.

## Per-chain scopes from the analysers

The first scopes under the Mixer's faders read each chain's real waveform from the
analyser its `._scope()` creates (`getAnalyzerData('time', id)` of superdough). In
`demo.strudel` they stayed flat: its line `all(x=>x.fft(4).scope(...))` puts `.scope()`
on every chain, `.scope()` without an id analyses into analyser 1, and a note carries one
`analyze` id, so the last one wins and superdough had analyser `1` only (2026-11-21).
upstream's own scopes in the stage were flat for the same reason. A song is free to do
this, so the Mixer cannot count on per-chain analysers. It draws a level from the notes
instead ("Pump meter" in `doc/ARCHITECTURE.md`).

## Music Controls as a side bar view

The maintainer wanted Play, Stop, Record and BPM as a view of their own at the top of the
side bar, `strdltn.controls`, so it could be dragged anywhere. Built and tried on
2026-11-21: the view took half the side bar whenever the Library was folded. VS Code
splits the side bar among the expanded views; `initialSize` only sets proportions the
first time, and a webview view has no API to ask for a height. The controls became one
row at the top of the Library view, which always fits.

## Three views of the Browser

Tried, from 2026-11-21 to 2026-11-25: Library, Reference and Results as three webview views of the side bar, each
folding and moving on its own. The maintainer found Library and Results confusing next to each other and asked for an
accordion: a click in the Library shows Results (now Contents) alone at full height, opening Reference folds the other
two. VS Code cannot do that with views: measured in 1.147, a view of an extension gets only the commands `focus`,
`toggleVisibility` (which takes it out of the side bar), `removeView` and `resetViewLocation`, and `WebviewView.show()`
only opens. Nothing folds a view. So the three became panes of one view, with our own headers and fold rules. Lost: the
panes cannot be dragged apart into other places of VS Code.

## Songs and Snippets as a view of its own

Tried. From 2026-11-20 to 2026-11-22 the side bar had four views: Library (sounds),
Songs and Snippets, Reference and Results, with one filter. The maintainer used it for a
while and did not like it: songs and snippets are what a song is made from, like the
sounds, and a view of their own split one tree in two. Songs and Snippets went back into
the Library as categories, in the order All, Sounds, Drums, Samples, Instruments, Render,
MIDI, Songs, Snippets. Reference and Results stay views of their own, by the maintainer's
choice.

## Writing a knob's value into the code while it turns

Tried on 2026-11-22. The maintainer found the knob's code write (150 ms after the last
move) too slow and asked for 10 to 15 ms, so the number in the code followed the knob every
15 ms. Each write is an edit of the document: the Strudel editor parses it and redraws its
widgets, the edit goes to the extension host and back, and the Mixer reads the song again.
At about 60 writes a second the knob lagged by seconds and moved in jumps. Now the sound
and the slider's handle in the editor follow every message without touching the code, and
the code is written 150 ms after the knob stops.

## Fixing click positions with requestMeasure or estimatedHeight

Clicks in the Strudel editor landed lines below the point (see "Clicks in the Strudel
editor" in `doc/ARCHITECTURE.md`). A `ResizeObserver` on the content that called
`requestMeasure()`, a measure right before the click, and an `estimatedHeight` for
upstream's `BlockWidget` set from outside all left the error as it was. The cause was
inline canvases, fixed with CSS.

## Picking the sound card from the webview

Tried in spike S6 (2026-11-22, VS Code 1.147, muted test window). A browser names its
audio outputs only to a page that may use the microphone, and `AudioContext.setSinkId`
needs one of those ids. The webview asked for the microphone with
`getUserMedia({ audio: true })` and VS Code refused at once (`NotAllowedError: Permission
denied`); the page still saw one output with an empty label and id. So the editor's page
cannot send its sound to another card. Windows' per-app output does it by hand; see
"Sound card" in `doc/TODO.md`.

## Rendering a song offline

Tried on 2026-11-22: Render used upstream's `renderPatternAudio`, which plays the pattern into an
`OfflineAudioContext` at full speed. The demo (100 cycles) never finished: an offline context builds every note's
nodes before it starts, and a worklet node (supersaw, `.dist()`, `pulse`) runs from the moment it is made, so the cost
grew with the square of the length (4 cycles took 2 s, 30 did not finish in 2 minutes). Rendering in chunks of 4
cycles finished in 69 s, but the maintainer heard a file with nothing of the song in it: the riser, silence, a kick, a
bass at 0:27, no voices. Every song on an orbit other than 1 logged "cannot connect to an AudioNode belonging to a
different audio context", so notes went missing, and the offline engine is not the live one: our meters, ducking, the
firmware relay and the shared effects behave differently there. Render now plays the song once through the live engine
with the speakers off and records it ("Render and record" in `doc/ARCHITECTURE.md`): as long as the song, and what it
sounds like.

## Render-ahead playback

Tried on 2026-12-04 (tag `archive/exp/render-ahead` at `d1d759e`, the branch is deleted; setting `strdltn.experimental.renderAhead` `1bar` or `2bars`), the
maintainer's idea: a song without live input is a function of time, so render the next bar or two into buffers with an
OfflineAudioContext and play the buffers, so the machine needs enough CPU on average over the stretch, not at every
render quantum. Built as one offline context per run, suspended at each segment's end and resumed when the next
segment's notes are in (so the graph, rooms and delays run on across segment lines and a splice is only one block of
samples after another), a capture worklet posting 4096-frame blocks to the page, each played by an
`AudioBufferSourceNode` on a whole frame of the page's clock, and a handover at a cycle between the Cyclist and the
renderer (notes before it from one, after it from the other, both ring out). Two traps found on the way, worth knowing
for any offline use of superdough: its node pools (filters, compressors, supersaw and wavetable worklets) hand a node of
one context to a note of another ("cannot connect to an AudioNode belonging to a different audio context": the missing
notes of the chunked render above), worked around by making `WeakRef.deref` read a node of another context as
collected; and a suspend rounded up to the render quantum puts the context's clock past the next segment's first note,
which superdough then drops as "in the past" (every downbeat, 26 notes in 8 bars).

It does not help on the PC it was meant for. Measured on the dev PC pinned to `C0` (2 E-cores), helper off, Faders
shown, 64 bars of `demo-vanilla.strudel` (numbers in `doc/PERFORMANCE.md`, "Render-ahead and sample prefetch"): the
real-time thread stopped underrunning (1-17 underruns against 599-923), but the renderer needed 2.1-2.3 s to render a
1.8 s bar (4.6-5.2 s for 3.6 s at 2 bars), so it fell behind from the start and 53-74% of the blocks arrived after
their time and were played with their start cut off: a far worse sound than the underruns. The total CPU stayed the
same (141-160 against 130-144 of 200); the work only moved from the audio thread to the offline one, and the cores are
full either way. With the governor told when the renderer falls behind (so the visuals step down as they do for
underruns) and a fall back to real time when two segments in a row take more than 90% of their length, it kept up for
the first 22-24 bars and then fell back at the denser bars every time it tried (underruns 441-1384, inside the spread
of real time). So the CPU the song needs is not there on average either: render-ahead can only smooth bursts on a
machine that has the CPU on average (expected, not measured: on such a machine the helper already gives 0-3 underruns). It also costs memory: each
offline context allocates its whole length up front (180 s: about 70 MB), and a suspended context is not freed (3
contexts in a run: 2730-2765 MB against 1972-1990). And in buffer mode the Faders' part meters, the inline scopes and
an edit (1-2 bars late) do not follow the sound. What is left of it: `src/shared/quantize.ts`, the boundary math of
the global launch quantization, built on its own since ("Global launch quantization" in `doc/ARCHITECTURE.md`).

The design it would have followed, kept in case it comes back on a faster machine (none of it built past the tag):

- **Horizon:** with the quantization at None, real time always. With a value, everything up to the next boundary is
  known: render ahead to it and the segment after it. An edit or a launch that comes mid-segment lands on the first
  boundary not rendered yet; a speculative render past it cannot be undone in one offline context (its time only
  moves forward), so the change slips to the following boundary, Live's semantics (it waits), never a glitch.
- **A MIDI keyboard into a part** (`midikeys`, L mode, `.midiin`): layering. The buffers keep playing every other
  part; the keyboard part plays from the real-time engine on top, with no added latency, and is left out of the
  render. Shared orbit rooms and delays sum correctly (they are linear); the master limiter stays after the sum (it is
  on the page's context already). A live part ducked by a rendered kick: the real-time output can call superdough's
  `controller.duck(...)` for the rendered notes that carry `duckorbit` (the Cyclist still sees them), so the live
  orbit pumps too.
- **A knob, slider, fader or mapped CC moved:** the value is immediate in Live, so the song switches from the buffers
  to real time on the first move. A switch is a handover at a cycle (notes before it from one engine, from it on from
  the other, both ring out into superdough's output), so nothing is cut and no crossfade is needed. It cannot be
  earlier than the end of what is rendered without cutting the rendered notes and tails: either "at the end of the
  rendered stretch" (1 to 2 segments: a bar or more at 1 Bar, keeps every tail) or "at once with a few ms crossfade,
  cutting the rendered tails" (not decided). It stays real time while moving and for a quiet period (4 s,
  `CONTROL_QUIET_MS`) after the last move, then renders again from the next boundary. Later: only the parts that read
  that control go live, layered as the keyboard is.
- **Real time for the whole song:** recording, MIDI out from the song, firmware parts. One line in Output on each
  switch; the performance check and the audio report show the mode. The switching rule (quantization, last control
  move, live parts, recording) has tests for the spike's subset on the tag.

## ESLint with typescript-eslint

Planned on 2026-11-30 as the linter for the code standards in `CLAUDE.md`. It cannot run here: typescript-eslint
8.74 reads code through the `typescript` package's JS API and wants TypeScript below 6.1, and this repo builds with
TypeScript 7.0.2, the native compiler, whose package has no JS API (`require('typescript').createSourceFile` is
undefined, measured). We use oxlint (`pnpm lint`), which parses TypeScript itself and has the rules we need:
`no-explicit-any`, `no-empty`, `max-lines-per-function`, `max-lines`. Its rules need no type information; that is
the only thing ESLint would add.

## MIDI devices as strips with cables in the Faders view

Built in 0.7.0 step 5 and dropped on 2026-11-30 in the maintainer's review. A switch `[ ALL | CHAINS | MIDI ]` in the
Faders view's toolbar showed a strip per MIDI port and channel the song plays to, with a note LED, a channel select and
a purple input jack; dragging a part's purple jack onto a strip wrote `.midi('Port').midichan(n)`, and `+ device` added
a strip for a port no part used yet. It worked, but MIDI belongs to the part being made: which port and channel a part
plays is set on that part, in the Devices view's Rack, as in Ableton Live. The Faders view is for levels, and a second
mode there was one more thing to read past. The pure logic (`src/shared/midiRoutes.ts`: `readMidiRoutes`,
`midiRouteEdits`, `unmidiEdits`, `retuneEdits`, `midiDevices`) stays for the Rack's MIDI button.

## Arrangement and Session as bottom-panel views

Tried, shipped on `feature/arrangement` and removed on 2026-11-30. strdltn::Arrangement and strdltn::Session were two
webview views in the bottom panel, fed by `ArrangementView` as a `WebviewViewProvider` and drawn by their own page
(`src/arrangement/main.ts`). Once the song's tab got Arrangement and Session as modes of its central viewport, the same
`ArrangementPanel` showed the same song twice, in two places that both had to be kept in step, with one more pair of
tabs to read past in the panel. The song tab's modes replaced them; the export button for Render .mid moved to the song
tab's title bar in those modes.

## Pictures of the drum machines

Designed, never started. A hover on each drum machine bank in the Browser (134 banks, RolandTR909, LinnDrum...) would
show a drawing of the machine seen from above, all at one size. Photos by others need a license, so it meant our own SVG
drawing per device, and possibly a question to each maker about drawing their product. Dropped by the maintainer on
2026-11-30: a lot of drawing work for a hover that adds little to making music.

## Finding the engine's renderer by one spin of its main thread

Tried on 2026-12-02 for the engine priority (S1). The page spun its main thread for 400 ms and the host raised the
child of VS Code's main process whose CPU time grew most. Three problems, each measured: a 400 ms block of the main
thread is longer than the scheduler's 200 ms lookahead, so the first play of every song dropped notes; with a song
playing the GPU process grows about as much, and the pick failed; on a busy machine (every view shown, typing) a single
spin raised another renderer. Now a Worker spins (its own thread), only renderers are candidates, the growth is
measured against a quiet interval, and a pick must win twice. Also dropped: listing the processes on every state
report to check that the pid still lived. Reports come with every evaluation, and the WMI listing made the song stutter
by itself; the pid is checked with `os.getPriority` instead.

## Mini-notation built with backtick `${}` in a song

Tried on 2026-12-03 while writing the corpus songs `tech-string-mini-*`. Upstream's transpiler (1.2.6) reads a
template literal with an expression as mini-notation before the expression is filled in: `` s(`bd*${n}`) `` fails
with `[mini] parse error`, and `` s(`bd ${k}`) `` plays one event a cycle. Strings built with `+` must be given to
`m(...)` and written in single quotes (a double-quoted string is parsed as mini-notation before the `+` runs, which
also breaks `.p("name")`: it needs `.p('name')`). The corpus keeps the technique with `m('...' + n)`.

## Running fetched code in adapted corpus songs

Dropped on 2026-12-03. MangoMindset's songs start with `eval(await (await fetch(url)).text())` of a helper library
without a licence. An adapted song that keeps the fetch would run unlicensed code at every test run and depend on the
network, so the adapted songs carry a small helper library of our own, inline, instead. The technique stays counted in
`src/test/corpus/INDEX.md` for the original tracks.

## `.mask(arrange([4, "1"], [4, "0"]))` as the first cut

Weighed on 2026-12-03 for the first cut or insert in the Arrangement on a part with no form. It is surgical (one call
at the end of the part) and an `arrange`, but no corpus song writes it. Dropped: the first cut writes either the
arrange over a `const` of the part (the default) or a mask string (setting `strdltn.arrangementStyle`); see "Parts and
clips in other authors' forms" in `doc/ARCHITECTURE.md`.

## Evaluating the song in a Web Worker for the shared engine

Tried (spike E4, 2026-12-03, tag `archive/exp/shared-engine`). Upstream's core evaluates `demo.strudel` without a DOM once
ten kinds of calls are forwarded to the page (`samples`, `firmware`, sliders, scopes, pianorolls, Hydra), and a tick's
query costs about 2 ms. But a worker's message is handled on the page's main thread, and superdough makes its nodes
there: in the engine page playing the demo, a worker clock's messages arrived as late as a main-thread timer (p95 22 ms
against 25, worst 118 against 120; with 8 busy cores 23 against 34, worst 93 against 96). It saves the query time and
nothing on lateness. The page that plays and does not draw is what frees the main thread. A worker only helps with an
engine that runs in an AudioWorklet ("Engine replacement" in `doc/NEW_FEATURES.md`). Numbers in "Engine" in
ARCHITECTURE.md.

## Highlight events sent from the engine to the editor

Designed, dropped for the clock (2026-12-03). Sending the active events of every frame through the host would cost
each editor about 30 points of a core at 60 a second (estimated from the `scopes` stream). The editor evaluates the
same code and takes only the engine's clock, 2.2-2.5 messages a second, and draws within about 7 ms of the engine
(spike E2).

## Upstream's NeoCyclist and clock worker across webviews

Designed, from the code of `@strudel/core` 1.2.6. `neocyclist.mjs` gets its ticks from `clockworker.js` in a
SharedWorker over a `BroadcastChannel`. Both are bound to one origin, and every VS Code webview has an origin of its
own, so two webviews cannot share that clock. It also queries on the main thread, like the Cyclist.

## The 8 bar stress loop as the case for the stutter

Built on 2026-12-03 (`src/test/stress/stress-25-50.strudel`): the two busiest moments of the demo, every part and
visual on, looped. Dropped as the case the same day: on slower hardware beta10 played it with 3 output underruns and no
stutter by ear, while the full demo had 67, at the section changes. The loop holds one load; the stutter comes with the
jumps. The case is `demo-vanilla.strudel` from the start, on a machine pinned to fewer cores (`doc/PERFORMANCE.md`
"Audio thread in a webview").

## Raising the audio thread with PowerShell

Built and measured on 2026-12-03: the extension host ran a PowerShell script (an encoded command that compiled a small
C# helper with `Add-Type`) to name and raise the threads. It worked (603 underruns down to 10 on 4 cores), but took
3-5 s to start, and a locked-down machine may block scripts or flag an encoded command. Replaced by Koffi's
binary in the extension host (`doc/ARCHITECTURE.md` "Audio thread of the engine").

## Koffi built to WebAssembly in the page

Asked on 2026-12-03, not built: compile the foreign function interface to WebAssembly and raise the priority from the
page itself. WebAssembly in a page has no system calls and cannot call a Windows DLL, and the renderer runs in
Chromium's sandbox with a token that may not change thread priorities anyway. A thread priority can only be set from
outside the renderer.

## Raising the engine's whole process (S1)

Built in the 0.7.0 betas as `strdltn.engine.highPriority`: the renderer process of a playing engine at High, found by
its CPU time while the page spun a Worker (PowerShell's process list on Windows). Removed on 2026-12-03: on 4 cores it
took the underruns of the demo from 603 to 382 only, it found the page late (about bar 38), and its search started
PowerShell while the song played. The audio thread and the main thread raised by name do what it was for (603 to 0),
and the setting now switches that on (`doc/ARCHITECTURE.md` "Audio thread of the engine").

## Meters on the audio thread

Designed for engine page stage 4 and asked again on 2026-12-04, not built: the peaks and a decimated scope of each part
taken by a small AudioWorklet on the audio thread, sent to the main thread as numbers at a low rate, one source for the
Faders, the Rack, the inline `._scope()` widgets and the stage, instead of `AnalyserNode` reads on the main thread.
Measured the same day on 2 E-cores with the helper off (`doc/PERFORMANCE.md` "Faders and the visuals that follow the
sound"): the taps, the analyser reads and the 20 messages a second together cost nothing that shows (237-450 underruns
with them, without them and with the Faders hidden alike), and the nine inline scopes' analysers kept but not drawn
cost nothing either. The cost was the drawing (4282-4684 underruns with the Faders drawing). A worklet would also add
JavaScript to the audio thread itself, the one thread that has to keep time. What was built instead is the governor
that slows the drawing when the output underruns (`doc/ARCHITECTURE.md` "Drawing"). For the engine page, where reading
the meters 20 times a second did cost dropped slots (stage 3), the frames went to 10 a second.

## Raising a VS Code renderer's threads on macOS from outside

Ruled out from source on 2026-12-05 for the macOS spike (`scripts/macos-raise.sh`, `doc/NEW_FEATURES.md` section 21),
none of it run on a Mac:

- `thread_policy_set` on the audio thread (time constraint or precedence, what Chromium does for a top-level page):
  needs the renderer's task port, and `task_for_pid` is refused for a target without `get-task-allow`, also to root
  with SIP on. VS Code's renderer helper has only `allow-jit`. Re-signing VS Code or turning SIP off is not something
  we ask of a user.
- `taskpolicy -t 0 -l 0 -p <pid>` (throughput and latency tiers, against timer coalescing): `taskpolicy` takes the
  target's task name port and calls `task_policy_set(TASK_OVERRIDE_QOS_POLICY)`, which accepts a name port only from a
  caller with the private entitlement `com.apple.private.task_policy` (`convert_port_to_task_policy_mig`, XNU
  `osfmk/kern/ipc_tt.c`). Expected to fail on VS Code's renderer, as root too.
- `setpriority(PRIO_DARWIN_ROLE, pid, UI_FOCAL)` on the renderer: returns ENOTSUP unless the target has
  `PROC_FLAG_APPLICATION` (`proc_set_darwin_role`, `bsd/kern/kern_resource.c`), which a helper started by Chromium is
  not expected to have; and Chromium sets the role itself whenever it changes the renderer's priority (`base/process/process_mac.cc`), so a change would not last. The
  script only reads the role.
