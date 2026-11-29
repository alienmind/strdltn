# Pending Manual Testing

Live, branch-agnostic checklist of unverified features across branches and merges.
Agents update this file in place as features change - adding new checks, revising or
removing superseded checks, and deleting items once the maintainer confirms they passed -
so the maintainer can batch many features into one manual test pass. Checks are numbered by section (A, B, M, F, X): report results by that id.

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
