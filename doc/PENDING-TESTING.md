# Pending Manual Testing

Live, branch-agnostic checklist of unverified features across branches and merges.
Agents update this file in place as features change - adding new checks, revising or
removing superseded checks, and deleting items once the maintainer confirms they passed -
so the maintainer can batch many features into one manual test pass. Checks are numbered by section (B, M, F, X): report results by that id.

Target: **desktop VS Code, Extension Development Host launched with F5**, workspace `music/`.

## Checks

Everything up to 0.6.0 passed on 2026-11-29.

| # | Do this | Should happen |
|---|---------|---------------|
| F1 | Open `examples/11-fm1-synths.strudel`, Ctrl+Enter | Drums, the OBERVAVE bassline (clearly audible), the XMOD GROWL acid, the pad and a S1VAVE stab play, nothing clips; strdltn::Devices shows four panels; the bassline pumps a little with the kick |
| F2 | With an FM-1 on SHRUB plugged in, open `examples/13-fm1-shrub-midi.strudel`, Ctrl+Enter | SHRUB plays the bass, its filter opens over 8 bars, the first macro moves. Without an FM-1 the drums play and nothing stops the song |
| D1 | With `examples/11-fm1-synths.strudel` playing, fold one OBERVAVE panel in strdltn::Devices with its arrow | The screen and F keys go, the knob grid with its search and group pills stays and still turns the sound; unfold brings the screen back |
| V1 | Open `examples/12-video.strudel`, Ctrl+Enter, and let it play to the end (about 5.5 min), or click the song bar near the end | The demo's sections, then the acid techno and the melodic techno sections in the same key, each hand-off swept by the DJ filter, and at the end the word "silence" alone with its echo |
