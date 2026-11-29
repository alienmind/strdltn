# Pending Manual Testing

Live, branch-agnostic checklist of unverified features across branches and merges.
Agents update this file in place as features change - adding new checks, revising or
removing superseded checks, and deleting items once the maintainer confirms they passed -
so the maintainer can batch many features into one manual test pass. Checks are numbered by section (B, M, F, X): report results by that id.

Target: **desktop VS Code, Extension Development Host launched with F5**, workspace `template/`.

## Checks

| # | Area | Do this | Should happen |
|---|---|---|---|
| B1 | strdltn::Faders name | Look at the bottom panel and the Command Palette (`Faders`) | The panel tab reads `strdltn::Faders` (was `strdltn::Mixer`); the float and dock commands say "Faders view"; the Welcome card reads "Faders, Track Colors & Sidechain Cables"; a layout made with the old name keeps the panel where it was |
| B2 | Panels that step aside (`UX-12`) | With no song playing, open a `.md` or `.ts` file; then open a `.strudel` file; play it and open the `.md` again; then turn off `strdltn.panels.autoHide` | Faders, Devices and Visuals tabs disappear on the other file, come back with the song, stay while it plays, and always show with the setting off |
| B3 | Clean profile import | Welcome tab > the profile card's button (or Profiles: Import Profile... with `music/strdltn.code-profile`) | A "Strudel" profile is offered for import; in it Ports, Comments and Debug Console are unpinned and Faders and Devices come first |
