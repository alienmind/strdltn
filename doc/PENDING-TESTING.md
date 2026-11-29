# Pending Manual Testing

Live, branch-agnostic checklist of unverified features across branches and merges.
Agents update this file in place as features change - adding new checks, revising or
removing superseded checks, and deleting items once the maintainer confirms they passed -
so the maintainer can batch many features into one manual test pass. Checks are numbered by section (B, M, F, X): report results by that id.

Target: **desktop VS Code, Extension Development Host launched with F5**, workspace `template/`.

## Browser

| # | Area | Do this | Should happen |
|---|---|---|---|
| B1 | Filter popup | Search `bd`, click **Filter** at the end of the color row, pick `Drums: Kick` and Ctrl+click two makers, then close the popup (Esc or a click outside) | The popup lists every tag group over the Browser; after closing, only the three picked tags show as pills under the colors and the button says `Filter (3)`; clicking a pill takes it off; Results has no chip block any more |
| B2 | Drag cancelled | Start dragging a Browser row over the Strudel editor and press Esc before letting go; also drag a row and let go back on the Browser | Nothing is inserted in either case |
| B3 | Welcome from the side bar | Close the Welcome tab, then click the home icon in the title bar of the [str]dltn Live[code] side bar | The Welcome tab opens again |
| B4 | strdltn::Visuals and tab names | Switch `demo.strudel` to the native editor (`Ctrl+Alt+M`) and play it; click the Terminal tab, then back; play a second file from the native editor | The bottom panel tabs read `strdltn::Mixer`, `strdltn::Devices`, `strdltn::Visuals`; the stage shows in `strdltn::Visuals` (no editor split); the song keeps playing while Terminal is in front; the second file takes the Visuals tab over and the first stops |
| B5 | Less on screen | With the side bar at its default width, open the Browser; hover `Sounds` and `Plugins` in the Library; look at the Mixer with every strip folded, then click **Expand all**; make the bottom panel low | Library and Contents are stacked (two columns only past 440 px); the gallery, `+` and `?` buttons show only on hover; the Mixer bar has one **Expand all / Collapse all** button and no blue buttons; dB numbers only on Master; folded strips have no empty rows under the meter; a low panel hides the scopes instead of cutting strips |

## Mixer and Editor

| # | Area | Do this | Should happen |
|---|---|---|---|
| M1 | Unnamed synth strip naming | Add `$: note("c2 eb2 g2 bb2").s("vibefm1:obervave")` (no `$name:` label) to a song and check the Mixer | Strip is named `obervave` (picked from the synth/instrument) instead of `note("...")` |
| M2 | Editor M / S / C line actions and track-color gutter (Strudel and native) | Open `demo.strudel` in the Strudel editor, then switch to the native VS Code editor (`Ctrl+Alt+M`), and test `M`, `S`, and `C` in both | Both editors show a 3px vertical track-color bar along each chain block plus aligned `M`, `S`, `C` badges; active colors match Mixer (amber M `#e5a00d`, vivid blue S `#3794ff`, green C mapped, red C listening) |
| M3 | Track colors & Mixer visual overhaul (`UX-1`) | Open `demo.strudel` and play it; click a strip's top color bar to pick a color (and try `Auto` / `Save Colors`); unfold a strip with sub-controls; check meters, activity LEDs, cables, top toolbar, and Devices header swatch | Strips have distinct top color bars matching editor gutter and Devices swatch; picking a color writes/updates `// @color <name>` in one undo step; unfolded sub-faders use custom recessed tracks with live accent fill; meters show segmented LEDs, floating peak ticks, -6/0 dB hairlines, red clip caps, and wider darker Master strip; activity LEDs pulse with notes; sidechain cables have dark halos, pill labels, and pulse on duck hits; utility buttons sit in a horizontal top toolbar |
| M4 | Mixer fits the panel | Open `demo.strudel`, play, and drag the panel border to make the Mixer lower and taller | Every strip shows its M and S buttons, scope and jack at any height; the meters stretch or shrink to fit; sidechain cables and their `orbit` labels hang fully inside the panel; a very low panel scrolls instead of cutting strips |
| M5 | Cable colors | Play `demo.strudel` and look at the sidechain cables under the Mixer | Each cable is a solid line (not dashed) in the track color of the strip it plugs into, with plugs and `orbit` label in the same color; cables flash brighter on each kick |
| M6 | MIDI example without its devices | Unplug the MPK mini 3 (and have no FM-1), open `examples/09-midi-out.strudel`, click inside the editor and Play; then plug the MPK in, reload and turn knob 1 | Kick, hats, bass and supersaw pad play at their starting levels with nothing connected; with the MPK, each knob takes over its part once turned, and a knob turned fully down stays silent |
| M7 | Glassmorphic unlock, frosted Stage, and inline error toast | Trigger `#unlock` overlay, open Stage with Hydra background, and introduce a syntax error in Strudel editor then click **Jump to error** and fix it | `#unlock` shows a frosted glassmorphic card; Stage dock cards stay legible with blurred dark backdrop; syntax error shows a dismissible bottom toast whose **Jump to error** selects the error line and clears automatically after fixing |

## Unified Plugins > FM-1 Synths and Repositories

| # | Area | Do this | Should happen |
|---|---|---|---|
| F1 | `.fwsc` pictures | Open `Plugins > FM-1 Synths > Available` and scroll to `A22`, `ABYSS`, `Adrift`, `After Images`, `AGTDECK` | Each shows its screen picture, not the `FM-1 .fwsc` placeholder |
| F2 | Unified category, centered preloaded screens, and badges | Open `Library > Plugins > FM-1 Synths` | One unified `FM-1 Synths` category divided into **Installed** and **Available**; screen thumbnails are centered horizontally in every row and Details, and pre-load automatically (including Hub `.fwsc` synths and SHRUB) even before downloading the firmware; rows carry `WASM`, `FWSC`, `EXT`, `MIDI` badges and `Runtime/...` + `Repo/...` chips |
| F3 | Popover, repositories, and batch download | Click `?` on `Plugins` or `FM-1 Synths`, click `+` to open Manage Repositories, and inspect the `Download all (N)` button in the result bar (also try filtering by a chip first) | Popover explains technologies; Manage Repositories lists built-in and custom repos; `Download all (N)` downloads and installs all visible available firmwares in batch with a cancellable progress notification |
| F4 | SHRUB direct download (WASM and FWSC) and regular synth behavior | Check Settings for `shrub`, open Devices, and inspect `SHRUB (WASM)`, `SHRUB` (`FWSC`), and `SHRUB (FM-1 Hardware MIDI)` in `Plugins > FM-1 Synths` | No experimental SHRUB setting and no custom SHRUB panel in Devices; `SHRUB (WASM)` has green `WASM` badge, previews on single click, downloads `shrub_sim.wasm` directly from `shrub.audio` without a browser into `firmware/shrub-wasm/`, plays smoothly as `s("vibefm1:shrub-wasm")` (~1% CPU), and shows its live screen + Master/Cutoff/Macro sliders in Devices; `SHRUB` (`FWSC`) downloads `SHRUB.fwsc` directly without a browser |
| F5 | SHRUB Hardware MIDI drag | Drag `SHRUB (FM-1 Hardware MIDI)` into a song (editor or Mixer) | Inserts `midimaps({ 'shrub-midi': { cutoff: 74, macro1: 16, macro2: 17, macro3: 18, macro4: 19 } })` at the top once, plus `$shrub_midi: note("c2 eb2 g2 bb2").midi('<port>').midimap('shrub-midi').gain(slider(...))` |
| F6 | In-editor `.fwsc` audio stability, overload guard, and cleanup | Play `demo.strudel`, add an `.fwsc` line (try both a light synth like `felucca` and a heavy one like `shrub`), evaluate, then remove the line and re-evaluate | Strudel's other tracks keep playing without getting permanently muted; heavy `.fwsc` synths trip the real-time overload guard cleanly (logging a Run Native hint) instead of stalling the audio thread; removing the `fm1:` line disposes the worklet immediately |
| F7 | Native `fm1-live` download and launch | Click `Run Native` on `SHRUB` or any `.fwsc` synth on Windows (and macOS/Linux if available) | Downloads `fm1-emu-0.5.1-windows-x86_64.zip`, extracts `fm1-live.exe` cleanly (handling backslash zip paths), downloads `SHRUB.fwsc` automatically if not installed, and launches `fm1-live` |
| F8 | Devices SVG rotary knob grid, param search & display bezel (`UX-6` UI) | Play a song using `s("vibefm1:obervave")` (or `s("vibefm1:shrub-wasm")`), inspect the Devices panel: check the dark display bezel, activity LED, F1-F6 soft keys, drag rotary knobs vertically (and with `Shift`), double-click a knob to reset, right-click for Copy `.vp(...)` / Insert slider, and test the param search box + `OSC`/`FLT`/`ENV`/`FX` group tabs | Display sits in a recessed hardware bezel with tactile F1-F6 keys and pulsing header LED; parameters render as a responsive grid of SVG rotary arc knobs tinted with the owning track color; `Shift`+drag gives fine control; double-click resets to default; right-click copies `.vp()` or inserts a slider; search and group pills filter large synths smoothly |

## Experimental FM-1 Hardware Flashing (Use at Your Own Risk)

| # | Area | Do this | Should happen |
|---|---|---|---|
| X1 | Gated off by default | Check a `.fwsc` row in `Plugins > FM-1 Synths` (Details and context menu) and the Command Palette before changing settings | `Flash to FM-1...` button, context menu entry, and `strdltn: Flash .fwsc firmware to M-VAVE FM-1 hardware...` command are hidden while `strdltn.experimental.fm1Flash` is `false` (default) |
| X2 | Enable and flash (optional, requires M-VAVE FM-1 hardware) | Enable `strdltn.experimental.fm1Flash` in Settings, select an `.fwsc` synth, and click `Flash to FM-1...` | Action appears immediately without reload; pauses Strudel MIDI bridge, probes connected FM-1 identity, verifies model compatibility, asks for explicit confirmation, shows live SysEx progress, and resumes MIDI bridge afterward |
