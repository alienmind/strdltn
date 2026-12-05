---
name: strudel-clips
description: Write a Strudel song as parts with several clips each, the way [str]dltn Live[code]'s Arrangement and Session edit it - an object of named patterns per part and one "<A@4 B@8>".pickRestart(...) selector that says which clip plays for how many bars. Use when the user asks for sections, an intro, a verse, a drop, a breakdown, variations of a part, or a song structure over many bars.
---

# Clips of a part

The songs are `.strudel` files played by the [str]dltn Live[code] extension of VS Code.
Its Arrangement and Session views edit a song's structure in one form, plain Strudel
that also plays on strudel.cc. Write structure that way, so the views can draw and edit it.

## The form

Each part keeps its clips in an object of named strings, and one selector chooses them:

```
// INTRO 4, VERSE 8, DROP 8 = 20 bars
const BASS = { A: "c2 ~ c2 eb2", B: "<f2 ab2> ~ c3 g2" }
const DRUMS = { A: "bd*4", B: "bd*4, ~ sd, hh*8" }

$bass: note("<A@4 A@8 B@8>".pickRestart(BASS)).s("sawtooth").lpf(600)
$drums: s("<~@4 B@16>".pickRestart(DRUMS)).bank("RolandTR909")
```

- A key of the object (`A`, `B`) is a clip: one cell of the Session view.
- A run `A@4` of the selector plays clip A for 4 bars: one clip in the Arrangement.
  `~@4` is 4 bars of silence for that part.
- The runs of every part add up to the same number of bars: the song's length. Count them.
- `pickRestart` starts the clip from its own beginning at every run and loops it while the
  run lasts. A one-bar clip in a run of 8 bars plays 8 times.
- A comment above that lists the sections by index (`//   0 INTRO  1 VERSE  2 DROP`) names
  them in the views, when the song has as many sections as its selectors make.

## Rules

- The selector is one `"<...>"` in double quotes, with runs only: `KEY`, `KEY@n`, `~@n`,
  whole bar counts. Not `"B"` alone, not `arrange(...)`, not a slider: a bare `"B".pickRestart(...)`
  restarts every bar, so only the first bar of a longer clip plays.
- Use `pickRestart`, not `pick` (`pick` enters a long clip in its middle) and not `inhabit`
  or `squeeze` (they change the clip's tempo).
- A key is a letter, then letters and digits, no spaces: `A`, `B2`, `Drop`. A key that
  starts with a digit would pick by index.
- Each clip is one plain string in double quotes, so the piano roll and the step
  sequencer can edit it. Effects and the sound stay on the part, after the selector.
- Two parts may play the same object only when they play the same kind of thing (notes
  or drums).
- Keep the rest of the song as it is. To add a section, add a run to every part's
  selector, with `~@n` for the parts that rest.

## What is not a note

Settings that change by section (a filter sweep, an echo, a gate) are not clips. Write them as
an automation curve in place of the value, with the slider it stands for in a comment:

```
.lpf(arrange([10, "200"], [16, saw.range(200, 300).slow(16)], [78, "600"])/*auto slider(600, 200, 2500)*/)
```

- Each `[bars, value]` holds a value in double quotes for that many bars, or ramps with
  `saw.range(from, to).slow(bars)` (the same number of bars). The bars add up to the song's length.
- The Arrangement shows each curve as an automation lane. It stays on the timeline when clips
  move, as automation does in Live.
- A setting shared by many parts can be one constant: `const BUILD_HPF = arrange(...)/*auto BUILD_SWEEP*/`
  with `const BUILD_SWEEP = slider(...)` declared above it.

A part whose notes are made by code (`n(irand(8).seg(16))`, a `stack`, a function) has no clips.
Bring it in and out with a curve on `.mask(arrange([26, "0"], [16, "1"], ...)/*auto slider(1, 0, 1)*/)`.
The Arrangement shows it as read-only clips.

`demo.strudel` is written this way from start to end: read it as the example.

## Older songs

Some songs arrange with `const BARS = [...]`, a `part(LIST)` helper and lists like `KICK_IN`.
They play as they are; the views show them but do not edit their clips. To make one editable,
rewrite it as above (a clip per variation, a curve per changing setting) and check that it
plays the same.
