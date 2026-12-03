# Corpus of other people's songs

## Why

The song model of strdltn (parts as `$name:` lines, clips as `"<A@4 B@8>".pickRestart(OBJ)`, sections from
`arrange()`, automation as `arrange([...])/*auto ...*/`) grew out of the maintainer's own songs. We want to know
whether it holds for how other people write Strudel, including generative music that has no fixed form.

## What the corpus is

- **Where.** `src/test/corpus/`: one `<slug>.strudel` per stored track, and `src/test/corpus/INDEX.md` with every
  track found (stored or not), its source URL, author, licence, a style guess, its length and its techniques.
- **How much.** 292 tracks or pages found on 2026-12-02. 107 stored, 185 listed but not stored (184 tracks and one
  forum thread of about 12 patterns). 291 tracks were read and tagged.
- **Adapted and written tracks (2026-12-03, branch `exp/corpus-model`).** For each of the 184 tracks without a
  licence and the forum thread, an adapted song of our own keeps its techniques with new melodies and rhythms
  (`adapted-<slug>.strudel`, 188 files, `// @credits` the author), and 25 `tech-*.strudel` songs give each technique of
  "Techniques found" at least 3 songs. With the 107 stored tracks the corpus has 320 songs. Listed in `INDEX.md`,
  "Adapted and written for the corpus". The fetch-and-eval of MangoMindset is replaced by an inline helper library; 19
  adapted songs keep the early-Strudel `.piano()` of their originals and are expected to fail.
- **Licence rule.** A file is stored only with a licence that allows redistribution. Stored: MIT 36,
  CC BY-NC-SA 4.0 34, AGPL-3.0 24, CC0-1.0 7, Apache-2.0 4, CC BY-SA 4.0 2. Each file has a header with title, author,
  licence, source URL and date fetched; the code below it is unchanged. Tracks without a licence (eefano's 91 songs,
  MangoMindset, pandamusrex, the share links of the awesome-strudel list, Switch Angel's prebake) are listed with
  their URL and techniques only. Their code was read in `.strdltn/tmp/crawl/` (gitignored) and is not in the repo.
- **Where it came from.** Upstream's own tunes (`website/src/repl/tunes.mjs` and `test/testtunes.mjs` of
  codeberg.org/uzu/strudel), the CC0 example tracks of the Sunset Sequence course, two university live-coding classes
  (CART398, MIT), GitHub repositories found by topic `strudel` and by code search for `.strudel` files, the
  awesome-strudel list (https://github.com/terryds/awesome-strudel) with its share links decoded, and the Strudel
  pattern thread of the Tidal Club forum. Reddit refused automated reads. The full list of sources is at the end of
  `INDEX.md`.
- **Who wrote it.** Mostly people. A few 2026 repositories look machine-made (`gen-*`, `cycletron-*`,
  `vibeduet-*`, the generated scores of rustel and cycletron); they are marked as idioms or form studies and kept
  few, since they show how tools write Strudel, which users will also paste in.

Styles (a guess from titles and sources, all 291 tracks): pop and rock covers 112 (eefano alone 82), live jams and
class experiments 31, upstream demos 18, game music covers 19, jazz and chord studies 17, ambient and generative 11,
breakbeat and dnb 14, classical 13, rock and metal 12, house and dance 9, idioms and form studies 9, trance 6,
acid 4, techno 3, dub 2, other 12.

Length: median 32 lines, 90% under 70 lines, longest 1342 (Switch Angel's function library) and 1179 (a metal cover,
`share-slaughter-of-the-toad`).

## Techniques found

Counts are tracks out of the 291 read, by grep (see `INDEX.md` for the tags and their limits). "Example" is a slug in
`INDEX.md`; a slug that starts with `share-`, `eefano-`, `mango-` or `pandamusrex-` is not stored.

### How a song is split into parts

| Technique | Tracks | Example |
|---|---|---|
| No `$` label: the song is one expression, mostly a top-level `stack(...)` | 148 (111 of them a `stack`) | `up-belldub`, `eefano-pumpupthejam`, `pandamusrex-stranger-things` |
| Anonymous parts `$:` (named by a comment above, if at all) | 129 | `nocturno-108`, `share-megalovania-tzwaan`, `lmorv-class-jam-mar10` |
| Named parts `$name:`, the maintainer's form | 26 | `redred-cortis`, `share-slaughter-of-the-toad` |
| Plain JavaScript labels as parts (`c:`, `sid1:`, `gtr:`) | 24 | `eefano-rhythmofthenight` and 20 more of eefano |
| Muted `_$:` parts kept to switch on live | 11 | `lmorv-class-jam-mar10`, `rennokki-*` |
| Solo label `S$:` | 1 | `lmorv-class-jam-feb24` |
| `.p("name")` | 1 (a function library) | `switchangel-prebake` |
| One part that is the whole song: `$: arrange([8, intro], [16, drop], ...)` with each section a `const` holding a `stack` of instruments | 6 (16 tracks build `const X = stack(...)` blocks) | `course-hardcore`, `course-rise-and-fall` |
| Sections as an object of stacks picked by one selector: `$: "<intro@2 verse@4>".pickRestart({...sections})` | 1 | `rustel-sections` |
| A song spread over one file per part, loaded side by side | 1 set | `studio-afterglow-melody` |
| A function applied to every part: `all(x => x.room(.3))` | 53 | `eefano-*`, `share-boulders` |
| Effects after the closing `)` of a whole-song `stack`: `).cpm(124.5/4).room(0.3)` | 88 | `eefano-pumpupthejam`, `up-amensister` |

### How clips are written

| Technique | Tracks | Example |
|---|---|---|
| strdltn's own form, `note("<A@4 B@8>".pickRestart(OBJ))` | **0** | none |
| A selector picking from an **array** by index: `"<~@8 0@4 1@4 ~@8>".pickRestart([...])` | 46 | `eefano-pumpupthejam`, `share-megalovania-tzwaan` |
| The selector at the head of the chain, not inside `note()`: `$: "<a a b b>".pickRestart({...})` | 4 (plus most of the 46 above) | `cycletron-aabb`, `rustel-sections` |
| Selectors slowed with `/N`: `"<0@32 1@24>/2".pickRestart([...])` | 18 | `eefano-*` |
| Several clips at once in a selector: `"<0@4 [0,1]@12 [0,1,2]@4>"` | 12 | `eefano-pumpupthejam` |
| A custom `pickRestart` registered by the song itself, shadowing upstream's | 29 (eefano's songs register helpers) | `eefano-pumpupthejam` |
| Clips as numbered constants (`k1` to `k19`) placed by a per-part `arrange` of constants, nested: section arranges inside a song arrange | 10 (`const X = arrange(...)`) | `share-slaughter-of-the-toad` |
| A part switched on and off by a mask string over the song: `.mask("<0!3 1 0!12>")` | 24 | `nocturno-108`, `gen-arrangement-mask` |
| Random form: `.mask("x \| ~".slow(16))` | forum thread | `club-pattern-thread` (froos: "mask + random = arrangement for the lazy ones") |
| A whole phrase as one long alternation of a pitch index: `note("<0!2 1 0!3 ...>")` with the notes picked by index | about 8 | `share-home`, `share-mt-moon` |
| Phrases joined with `cat(note(...), note(...))` or `seq("...", "...")` | 28 | `share-feel-good-inc`, `up-swimming` |
| Generated notes: `n(irand(8).seg(16)).scale(...)`, `perlin`, `rand`, `chooseCycles` | most of the 135 with signals | `lmorv-class-jam-feb24`, `up-random-bells` |

### How sections and form are written

| Technique | Tracks | Example |
|---|---|---|
| `arrange()` anywhere | 46 | `course-hardcore` |
| `arrange()` whose bar counts are named constants (`[INTRO, x]` with `const INTRO = 9`, `let sect1 = 4`) | 4 | `share-slaughter-of-the-toad`, `lmorv-class-jam-feb24` |
| `arrange()` nested in `const` sections | 10 | `share-only-for-the-dmg` |
| Mask strings per part as the form (above) | 24 | `nocturno-108` |
| `every`, `when`, `whenmod`, `chunk`, `iter`, `lastOf` | 33 | `up-arpoon` |
| No form at all: a loop that changes by chance or signal, or a jam switched by hand | the 31 jams and most of the 11 generative | `lmorv-frog-soundscape`, `crutchfield-pad-drift` |
| Tempo: `setcpm` / `setcps` / `setCpm` / `setbpm`, `.cpm()` on the stack, or `.slow(1.4)` / `.fast(135/60/2)` on the whole song | 220 have a tempo call | `up-dinofunk`; the `.slow` and `.fast` forms in `club-pattern-thread` |

### Mini-notation

| Construct | Tracks | Read by `src/shared/mini.ts` | Example |
|---|---|---|---|
| `:` in a word (`bd:3`, `2:2:.1`) | 162 | yes in a word; `2:2:.1` passes as one word | `share-megalovania-tzwaan` |
| `< >` and `[ ]` nested | 149 | yes | `up-belldub` |
| `@` inside `< >` (`"<a@3 b>"`, `"<0!8 1!8>"` is fine, the `@` is not) | 115 | **no**, "@ inside < > is not read" | `eefano-*`, `up-amensister` |
| `/` slow (`"<c e>/2"`, `"[...]/4"`) | 106 | **no** | `up-arpoon`, `eefano-*` |
| `\|` random choice | 25 | **no** | `up-belldub`, `mango-*` |
| A pattern as an argument (`*<2 3>`, `(<3 5>,8)`) | 25 | **no** for Euclid; `*` needs a whole number | `cookbook-first-reveal`, `aalokok-w02-04`, `eefano-*` |
| `?` | 23 | yes | `up-arpoon` |
| Euclid `(3,8)` | 20 | yes on a single word | `up-bass-fuge` |
| `{ }` polymeter | 3 | only in the step sequencer | `lmorv-polyrhythm` |
| `..` range | 1 | **no** | `aalokok-w05-03` |
| `-` as a rest, `_` | common | yes | |
| Fractional weights `@2.5`, `@1.5` in selectors | several eefano songs | `parseRuns` wants whole bars | `eefano-*` |
| Mini-notation built from strings: `m('[bd <hh oh>]*' + n)`, backtick strings with `${...}` | forum thread, a few | not a string literal, so no clip | `club-pattern-thread` |

### The sound of a part

| Technique | Tracks | Example |
|---|---|---|
| `.scale()` with `n()` | 126 | `up-giant-steps` |
| `chord()`, `voicing()`, `rootNotes()`, `.arp()` | 96 | `course-rise-and-fall` |
| Signals as control values (`sine.range()`, `perlin`, `saw.slow(8)`) | 135 | `up-bass-fuge` |
| `struct`, `euclid`, `beat` | 99 | `studio-example` |
| Layering with functions as arguments: `jux`, `off`, `superimpose`, `layer(x => ..., x => ...)`, `echoWith` | 67 | `eefano-pumpupthejam` (`.layer(x=>x.s("z_sawtooth")..., x=>x.s("z_square")...)`) |
| `ply`, `chop`, `striate`, `slice`, `splice`, `fit`, `seg`, `rib` | 58 | `lmorv-chopping-breaks` |
| `register(...)` of the song's own functions | 55 | `mango-Retox`, `switchangel-prebake` (31 functions: `acidenv`, `trancegate`, `fill`...) |
| `.apply(fn)` and functions that return patterns (`const lead = notes => note(notes).s(...)`) | 13 `.apply`; 162 use `=>` or `function` | `nocturno-108`, `rustel-sections` |
| Stacked values in one control: `s("supersaw,<...>")`, `fmh("0.99, 1.01")`, `pan("0.2, 0.8")` | 37 | `share-megalovania-tzwaan`, `redred-cortis` |
| Patterned levels: `.gain("0.2 1 1 1 ...")` as a sidechain, `.velocity(...)` | 35 gain strings, 48 velocity | `studio-example` |
| `.orbit()`, `.duck()`, `.duckorbit()` | 32 | `rustel-sections` |
| `slider()` | 51 | `mango-Retox` (`mute(slider(0.32), key)`: a slider used as a keyboard toggle) |
| `.color()` on a pattern | 64 | `eefano-pumpupthejam` |
| `.midi()` | 7 | `schmerz-*`, `brucelane-midi` |

### Samples, visuals, code outside the song

| Technique | Tracks | Example |
|---|---|---|
| `samples(...)` with a map or a URL | 46 | `lmorv-class-jam-mar10` (freesound URLs) |
| `github:` packs | 28 | `lmorv-class-jam-mar10` |
| `.pianoroll()`, `._scope()`, `.punchcard()`, `.spiral()` | 90 | `lmorv-class-jam-mar10` |
| Hydra | 2 (the `hydra` tag also catches the old `.out()`) | `aalokok-w06-03-hydra`, `pandamusrex-trance-crows` |
| Code fetched and run at start: `eval(await (await fetch(url)).text())` | 19 (all MangoMindset) | `mango-Retox` |
| Mouse or keyboard read by the song (`document.onmousemove`, key toggles) | 2 plus MangoMindset's key library | `club-pattern-thread` (yaxu's break slicer) |
| APIs of early Strudel that 1.2.6 no longer has: `.tone()`, `Tone.*`, `.piano()`, `voicings('lefthand')`, `.out()` | 25 | `uptest-caverave-tone`, `up-barry-harris` |
| Csound | 2 | `up-csound-demo`, `up-lounge-sponge` |

## Techniques counted, corpus against template

Counted on 2026-12-03 by `node scripts/corpus-techniques.mjs` over the 295 stored and adapted songs (`corpus`), the 25
songs written for rare techniques (`fillers`, left out of the majority) and the 11 songs of the test workspace
(`template`, the control group). A match on the code with comments taken out, not an evaluation: approximate, as the
tags of `INDEX.md` (the plain-label row also catches object keys at the start of a line).

Songs: corpus 295, fillers 25, template 11.

| Question | Technique | Corpus | Fillers | Template |
|---|---|---|---|---|
| parts | no label: one expression, mostly a top-level stack(...) | 122 | 4 | 1 |
| parts | anonymous `$:` parts | 130 | 10 | 0 |
| parts | named `$name:` parts | 26 | 11 | 10 |
| parts | plain JavaScript labels (`c:`, `drums:`) | 39 | 1 | 0 |
| parts | muted `_$:` parts | 11 | 1 | 0 |
| parts | solo `S$:` | 0 | 2 | 0 |
| parts | `.p("name")` | 1 | 2 | 0 |
| parts | const blocks `const X = stack(...)` | 21 | 4 | 0 |
| clips | strdltn's form, object selector `"<A@4 B@8>".pickRestart({...}|NAME)` | 4 | 5 | 2 |
| clips | array selector `"<0@8 1@4>".pickRestart([...])` | 55 | 2 | 0 |
| clips | selector string as a const shared by parts (`song.pickRestart`) | 25 | 0 | 0 |
| clips | selector slowed with `/N` | 20 | 0 | 0 |
| clips | several clips at once in a selector `[0,1]@n` | 13 | 2 | 0 |
| clips | own `register('pickRestart')` | 1 | 0 | 0 |
| clips | mask string per part `.mask("<0!3 1>")` | 25 | 4 | 0 |
| clips | phrases joined with `cat(...)` / `seq(...)` | 27 | 0 | 0 |
| clips | generated notes (`irand`, `perlin`, `rand`, `chooseCycles`) | 67 | 4 | 4 |
| sections | `arrange()` anywhere | 46 | 2 | 2 |
| sections | `arrange()` with named constants as bar counts | 11 | 2 | 0 |
| sections | `arrange()` nested in a const | 11 | 0 | 2 |
| sections | mask strings per part as the form | 22 | 2 | 0 |
| sections | `every`, `when`, `whenmod`, `chunk`, `iter`, `lastOf`, `firstOf` | 32 | 0 | 2 |
| sections | no form: no arrange, no selector, no mask run | 163 | 11 | 9 |
| effects | `all(x => ...)` on every part | 45 | 0 | 4 |
| effects | effects after the `)` of a whole-song `stack(...)` | 76 | 2 | 0 |
| effects | `.orbit()` / `.duck()` sends | 32 | 0 | 8 |
| effects | layering with functions `jux`, `off`, `superimpose`, `layer`, `echoWith` | 71 | 0 | 3 |
| effects | effects only per part (no `all`, nothing after a stack) | 138 | 22 | 7 |
| mini | `@` inside `< >` | 125 | 7 | 2 |
| mini | `/` slow in mini-notation | 114 | 2 | 0 |
| mini | `|` random choice | 25 | 2 | 0 |
| mini | `..` range | 2 | 2 | 0 |
| mini | `{ }` polymeter | 3 | 0 | 0 |
| mini | Euclid `(3,8)` | 26 | 1 | 4 |
| sound | `.scale()` | 128 | 19 | 6 |
| sound | `chord()` / `voicing()` / `.arp()` | 95 | 1 | 6 |
| sound | signals on controls (`sine.range`, `perlin`, `saw.slow`) | 55 | 9 | 3 |
| sound | `register(...)` of the song's own functions | 53 | 0 | 3 |
| sound | `slider()` | 51 | 0 | 5 |
| sound | `.midi()` | 4 | 0 | 2 |
| samples | `samples(...)` | 48 | 0 | 2 |
| samples | visuals `.pianoroll()` `.scope()` `.punchcard()` `.spiral()` | 77 | 0 | 8 |
| samples | Hydra | 2 | 0 | 2 |
| samples | early-Strudel APIs (`.piano()`, `.tone()`, `Tone.`) | 24 | 0 | 0 |
| samples | Csound | 2 | 0 | 0 |

Majority per question (corpus songs):

- **How a part is named.** Anonymous `$:` parts (130) and no label with one top-level `stack(...)` (122) are about
  even; named `$name:` parts, our form, are 26. So a part is a `$:` line or a stack member, named by a comment.
- **How clips are written.** Most songs write no clips (generated notes, 67). Of the written forms the array selector
  `"<0@8 1@4>".pickRestart([...])` leads (55), often from a selector string shared by parts (25) and slowed with
  `/N` (20). An object of clips picked by a selector, near our form: 4. Phrases with `cat`/`seq`: 27.
- **How sections are written.** Most songs have no form (163). Of the rest `arrange()` leads (46) over mask strings
  per part (22).
- **How effects are grouped.** Most songs keep effects per part (138). Of the shared forms, effects after the `)` of
  a whole-song `stack(...)` lead (76) over `all(...)` (45).

The template uses the minority form on every question: named parts (10 of 11), our object clips, `arrange` sections
and `.orbit()` sends.

## Run results

Measured on 2026-12-03 with `pnpm test:corpus` (3 windows side by side, about 25 s a song), branch `exp/corpus-model`.
"Before" is the model the branch started with (318 of the 331 songs: the run was stopped for agent 2's performance
measurements, the last 13 songs in alphabetical order are missing); "after" is the model of "Parts and clips in other
authors' forms" in `doc/ARCHITECTURE.md`. Passes counted on the songs of both runs; verdict rules in
`src/test/m0/corpusVerdicts.ts`.

| Check | Corpus before | Corpus after (307 songs) | Control before | Control after (11 songs) |
|---|---|---|---|---|
| evaluates | 246 | 246 | 6 | 7 |
| sounds | 227 | 240 | 6 | 7 |
| parts | 185 | 270 | 11 | 11 |
| clips | 39 | 240 | 1 | 10 |
| sections | 257 | 257 | 11 | 11 |
| session | 272 | 272 | 11 | 11 |
| rack | 150 | 150 | 5 | 5 |
| faders | 271 | 271 | 11 | 11 |
| clipEditors | 45 | 45 | 7 | 7 |
| roundTrip | 23 | 34 | 4 | 7 |
| cpu (read at all) | 27 | 53 | 0 | 0 |

- **Edits through the Arrangement:** before, 87 wrote nothing and 23 edits (20 corpus songs, 3 template songs) changed
  text outside the part (a plain part turned into `const X_CLIPS = {...}` above it). After, 277 of 280 corpus edits and 11 of 11
  template edits wrote only inside their part (a selector or a new mask). No edit of any view changed text outside its
  part. One song (`adapted-rennokki-motionless_in_white-another_life-showcase`) reported an error after its edit; the
  edited code evaluates in Node, so the error is expected to be one of the song's samples, not checked.
- **Read-only lanes:** 172 before, none after.
- **What stays partial:** the clip editors (151 parts are still "built by code (stack)": no clip editor opens on a stack
  member or an array clip), the Rack (generic cards; no Rack per member), and edits through the Rack where no card has a
  plain number (134).
- **CPU:** the engine's renderer is found for only some songs within one song's time; the column is a record, not a
  verdict.
- **Proposals** (`src/test/corpus/proposals/`, after only): the five template songs in the majority forms play the same
  events as the originals; the views read them as well as the originals on parts, clips, sections, Session and Faders.
  The stack forms lose the clip editor and some Rack knobs (no clip editor and no Rack per stack member yet).

## What may break, read from the code

Found by reading our code, not by running the corpus. Each line names the code it comes from.

- **Parts.** `findChains` in `src/shared/chains.ts` makes one chain per labeled statement, and with no label one bare
  chain from the last expression. The 148 songs without labels are therefore one part each. The Faders view already
  opens a top-level `stack(...)` as a group with a strip per member ("Stacks" in `doc/ARCHITECTURE.md`); the
  Arrangement, the Session, the Rack and the clip editors work on chains, so they see one lane, one column and one
  Rack. Expected, not tested: a no-label song whose last statement is `all(...)` takes `all(...)` as its part.
- **Clips.** `partForm` in `src/shared/partClips.ts` knows clips only as `"<...>".pickRestart(X)` inside a first call
  `note`, `n`, `s` or `sound`, with `X` an object. No track of the corpus has that form. The 46 array selectors, the
  4 head-of-chain selectors, the `/N` selectors, `[0,1]@12` stacked runs and fractional runs are `other`: generated,
  read-only lanes sampled from the engine.
- **Sections.** `parseArrangement` in `src/shared/controls.ts` reads a bar count only as a number literal, and takes the
  `arrange()` with the most sections anywhere in the code. In `share-slaughter-of-the-toad` the song's arranges use
  `[INTRO, ...]` constants and give no section, so the bar-by-bar drum arrange `kSolo` (11 literal tuples) would become
  the song's sections. Expected, not tested. In the `course-*` songs the sections are found and named by their
  constants (`intro`, `build`, `drop`), but every section is one lane of one part.
- **Mini-notation.** `/` and `@` inside `< >` are refused by `parseMini`, and they are in 106 and 115 tracks. A clip
  of those songs would open read-only even once it is found.
- **Rack.** `readRack` reads the spine of a part. A whole-song `stack(...)` is one Source card, with the effects after
  `)` as the part's chain; what each member does sits inside the Source argument and has no card. Functions passed as
  arguments (`layer(x => ...)`, `sometimesBy(.5, x => ...)`, `apply(groove)`) are one generic card each, and registered
  functions are generic cards in Other.
- **Faders.** A part's gain is `.gain()` on the spine. Patterned gain strings, `velocity` and `all(...)` have no fader.
- **Automation.** Signals on controls (`lpf(sine.range(400, 1600).slow(8))`) are what other authors use where we write
  `arrange([...])/*auto*/` curves. They are not lanes. Expected: the Rack shows them as text.
- **Engine.** 25 tracks use APIs that @strudel 1.2.6 no longer has and will fail to evaluate; 19 fetch and `eval`
  code from GitHub at start; 2 read the mouse.

## Deep test plan for 0.7.0

To run later, after the performance work is merged. Not now.

### Runner

A new script `pnpm test:corpus` (`scripts/test-vscode.mjs --corpus`), not part of `test:vscode`, `test:quick` or
`test:smoke`. It starts the same muted test window as `test:vscode` and runs one step, `corpus`
(`src/test/m0/corpus.ts`), over every `src/test/corpus/*.strudel`, or over the files named in
`STRDLTN_CORPUS_ONLY=<slug,slug>`. It copies each file into the test workspace (`src/test/workspace/corpus/`), so an
edit never touches the stored original, and reverts the copy after each track.

It builds on what exists:

| Piece | Use |
|---|---|
| `src/test/m0/context.ts` (`Ctx`, `EDITOR`), `wait.ts` (`until`, `changes`, `renewed`) | Open the file in the Strudel editor, wait for the engine, no fixed sleeps |
| `src/test/m0/transport.ts`, `idle.ts` | Play and Stop, engine priority, the CPU of the renderer (`enginePriority`, `src/shared/processTimes.ts`) |
| `src/test/m0/arrangement.ts`, `clips.ts`, `clipReading.ts` | Show the Arrangement and the Session, open a clip editor, read its state |
| `src/test/m0/rack.ts`, `rackComponents.ts`, `mixer.ts` | Select a part's Rack, read its cards, show the Faders and their stacks |
| `src/test/m0/gesture.ts`, `docShots.ts` | Gestures with `until`, screenshots into `.strdltn/tmp/shots/corpus/<slug>/` |
| Test API (`src/extension/api.ts`) | `sessions()` (errors, logs, started), `arrangement()`, `arrangementShow(mode)`, `arrangementMessage()`, `clipOpen()`, `clips()`, `clipMessage()`, `rack()`, `rackSelect()`, `rackKnob()`, `rackPage()`, `mixer()`, `mixerShow()`, `mixerStacks()`, `mixerToggle()`, `mixerSlider()`, `controls()`, `enginePriority()`, `revealText()` |

One track takes about 30 s (load, 8 s of play, the views, the edits). 107 tracks are about an hour, so the runner
writes its JSON after each track and can resume with `STRDLTN_CORPUS_FROM=<slug>`.

### Expected values

Each stored file gets a small hand-written expectation beside it, `src/test/corpus/expect/<slug>.json`, written while
reading the track, not from a run: the parts a musician would name (`["kick", "snare", "bass", "lead"]`), whether it has a
form (sections and their bar counts) or is a loop, and whether it is expected to evaluate (no for the 1.2.6-incompatible
ones). Without an expectation file a check reports what it saw and judges nothing but errors.

### Checks per track

| # | Check | How | Pass | Partial | Fail |
|---|---|---|---|---|---|
| 1 | Evaluates | Open, Play; read `sessions()` errors and logs for 8 s | No evaluation error | A warning in the log (missing sample, unknown sound) | Evaluation error. If the expectation says it uses an old API, report "expected" and stop here |
| 2 | Sounds | The meters of the Faders view (`mixer()` levels) over 8 s of play | A level above -60 dBFS on at least one strip | Only some expected parts have level | Silence |
| 3 | Parts | `arrangement()` lanes and `mixer()` chains and `mixerStacks()` members against the expected parts | Every expected part is a lane or a stack member with its own strip | Found as members in the Faders only, or fewer lanes than expected | One lane for a song that has several instruments |
| 4 | Clips | `arrangement()` clips per lane, and which lanes are editable or `generated` | Clips where the part plays, and the expected clip form is editable | Clips drawn but read-only (generated), with the reason | No clip where the part plays |
| 5 | Sections | `arrangement()` sections against the expected form | Same count and bar lengths | Found but named S1, S2..., or lengths off by a pickup bar | Wrong sections (taken from a part's inner `arrange`), or sections for a loop that has none |
| 6 | Session | `arrangementShow('session')`, the grid from the page's `state` report; launch scene 2 and one cell, wait for `jump landed` | Rows match the sections, a launch lands on the bar line | Grid drawn, launch lands, but cells are all "code" | Launch fails or plays silence where the part should play |
| 7 | Rack | `rackSelect()` on every part, `rack()` cards and `rackPage()` | Every call of the spine has a card; registered functions and function arguments shown | Generic cards for known effects, function arguments as text | Rack empty or an error |
| 8 | Faders | `mixerShow()`, one strip per part and per stack member, a gain fader where `.gain()` is written | As expected parts | Group found but members missing | No strip |
| 9 | Clip editors | `clipOpen()` on the first clip of every lane; record editable or the refusal reason from `parseMini` | Opens editable | Opens read-only with a reason (count the reasons) | Throws, or opens editable and writes a wrong string |
| 10 | Round trip | For each view, one gesture: a Rack knob turn (`rackKnob`), a Faders mute (`mixerToggle`), an Arrangement clip move when editable (`arrangementMessage`), a clip editor note toggle (`clipMessage`). After each: the song still evaluates and plays, and the text outside the edited range is byte-identical to the text before (diff of the document) | All four | An edit refused with a reason | The song stops evaluating, or text outside the edit changed |
| 11 | Performance | CPU of the engine's renderer over 10 s of play, from `src/shared/processTimes.ts`, and the engine's `activity: <parts> parts, <bars> bars, <ms> ms` log | Under the budget of `doc/PERFORMANCE.md` for a song of that size | Over the budget by less than half | Over by more, or sampling over 2 s |
| 12 | Visuals | A screenshot of the stage and the editor when the code has `pianoroll`, `scope` or Hydra; `sessions()` logs | Drawn, no error | Drawn with a warning | Error or a blank canvas |

Undo after every gesture (`workbench.action.files.revert` on the copy) so one gesture does not change the next check.

### Report

- `.strdltn/tmp/corpus/<slug>.json` per track: `{ slug, evaluated, error, levels, parts: { expected, lanes, members },
  clips, sections, session, rack: { cards, generic, refused }, faders, clipEditors: [{ part, editable, reason }],
  roundTrip: [{ view, ok, outsideChanged, error }], cpu, sampleMs, shots }` and each check's verdict.
- `.strdltn/tmp/corpus/summary.md`: one row per track with the 12 verdicts (P, p for partial, F, - for not run),
  then per check the count of each verdict, then the refusal reasons of `parseMini` by count, and the generic Rack
  cards by count. The summary is what the maintainer reads; the JSON is for a rerun after a fix.
- The run records, it does not assert, as `test:vscode` does.

## Improvements visible now

Ranked by how many of the 291 tracks they touch. All are design proposals from reading, not results of a run.

1. **Parts from stack members, in every view (148 tracks without labels, 111 of them a top-level `stack`; plus the 6
   block songs).** The Faders view already reads stack members. Give the Arrangement a lane per member (sampled
   alone: query the member's pattern, not the part's), the Session a column per member, the Rack a Rack per member
   (chosen from the Faders group), and name members from the comment on the line above the member, as `$:` parts
   are named. Evidence: `up-*`, `eefano-*`, `pandamusrex-*`, `course-*`. Open point: sampling a member alone needs the
   member's pattern from the engine, which today keeps patterns by label only (`tagChains`).
2. **Read clips in the forms people write (46 array selectors, 18 `/N` selectors, 12 stacked runs, 4 head-of-chain
   selectors; 0 in our form).** Accept in `partForm` and `parseRuns`: an array as the clip list with numeric keys,
   the selector as the head of the chain, `~` and `-` and `-@n` as empty runs, `/N` on the selector (scale the run
   lengths), `!n`, and show `[0,1]@n` as two clips at once (read-only at first). Evidence: `eefano-pumpupthejam`,
   `share-megalovania-tzwaan`, `cycletron-aabb`, `rustel-sections`. Writing back should keep the author's form (array
   stays array), not convert it to ours.
3. **Read `/` and `@` inside `< >` in `parseMini` (106 and 115 tracks).** Both have a plain meaning upstream (`/n` is
   `slow(n)`; `@` inside `< >` stretches that item over more cycles). Without them most clips of other people's
   songs open read-only even after item 2. Evidence: `up-arpoon`, `up-amensister`, `eefano-*`. This is the cheapest
   change with the widest effect, and it has unit tests to follow (`mini.test.ts` against @strudel/mini).
4. **A song bus for `all(...)` and effects after a whole-song stack (53 and 88 tracks).** Show `all(x => ...)` and
   `stack(...).room(.3)` as a master Rack and a master fader, as Live's master track. Evidence: `eefano-*`,
   `share-boulders`, `up-amensister`.
5. **Masks as clips (24 tracks).** `.mask("<0!3 1 0!12>")` is how several authors place a part in the song. Read a
   mask string of 0 and 1 runs as clips of that part, editable by rewriting the mask string. Evidence:
   `nocturno-108`, `gen-arrangement-mask`, `eefano-*`. Our songs use masks too (`doc/ARCHITECTURE.md`, "Sampling").
6. **Sections from named constants and nested arranges (14 tracks).** Resolve identifiers in `arrange()` bar counts
   from top-level `const`/`let` numbers, and prefer the outermost song-level `arrange` (one whose second elements are
   parts or sections) over the one with most tuples. Evidence: `share-slaughter-of-the-toad`, `share-only-for-the-dmg`,
   `lmorv-class-jam-feb24`. This also fixes the wrong sections expected for `share-slaughter-of-the-toad`.
7. **Blocks as the Session (6 course songs, 16 with `const X = stack(...)` blocks, `rustel-sections`).** A song written
   as `$: arrange([8, intro], [16, drop])` with `const intro = stack(kick, hats, lead)` is a Session already: rows are
   blocks, columns are the instruments (`kick`, `hats`), a cell is filled when the block's stack names the instrument.
   Reading that needs only the AST. Evidence: `course-hardcore`, `course-rise-and-fall`, `rustel-sections`.
8. **Signals as automation lanes, read-only (135 tracks with signals on controls).** Draw `sine.range(400, 1600).slow(8)`
   as a curve in the Arrangement under its part, from the code, read-only, so a song with no `/*auto*/` still shows
   its movement. Evidence: `studio-example`, `up-bass-fuge`, `course-rise-and-fall`. A guess at how useful it is.
9. **Function arguments in the Rack (67 layering, 13 `.apply`, 55 `register`).** Show `layer(x => ..., x => ...)` and
   `off(1/8, x => ...)` as a card with nested chains, and a registered function as a card titled by its name with a
   knob per number argument. Evidence: `eefano-pumpupthejam`, `nocturno-108`, `switchangel-prebake`.
10. **Say why a song does not evaluate (25 old-API tracks, 19 fetch-and-eval).** Recognize `.tone(`, `.piano()`,
    `voicings('lefthand')`, `Tone.` in the error and say "written for an older Strudel" in the status bar. Evidence:
    `uptest-caverave-tone`, `up-barry-harris`. Small, but the first thing a new user hits when pasting an old tune.
11. **Live jams (31 tracks).** `_$:` parts switched by hand are the Session's own use: a muted part as a stopped clip,
    the M button as launch. This works today as mute; the open question is whether a launch should write the label.
    Evidence: `lmorv-class-jam-mar10`, `rennokki-*`.

## Decisions of the maintainer

Taken on 2026-12-03. Not built yet.

1. **The corpus stays in the repo, original or adapted.** The CC BY-NC-SA 4.0 tracks stay as they are. A track
   without a licence is not stored as it is: we write an adapted version of our own that keeps its techniques (how it
   splits parts, writes clips, sections, mini-notation, sound, effects) and not its melodies, and the corpus grows
   with them. The header of an adapted file names the techniques and the track it learned them from, as
   `// @credits <name>`.
2. **An edit keeps the author's form.** Our views give an interpretation of the code; they never change it on their
   own. The code changes only when the user acts in one of our tools, and then the edit is surgical: an array stays an
   array, a mask stays a mask, and the rest of the code is left as it was. No part is converted to our object form.
3. **Stack members are parts**, in every view. The effects after a `stack(...)`'s closing `)` are bus effects of
   that stack, not necessarily the master bus: the Faders view shows the stack as a parent box around its members'
   strips, and the box holds those effects. How it looks is to design.
4. **No read-only mode for generative or live-jam songs.** Whether a song is one cannot be told in advance. The views
   render faithfully what the code says: a song with no `arrange` has every part playing for its whole length, and
   with no declared length the Arrangement shows it as endless, the lanes fading out to the right. The first cut or
   insert in the Arrangement puts an `arrange` in place. Decided on 2026-12-03 how: the part moves into a `const` named after it and
   its place becomes an `arrange` over that `const`; a mask at the end of the part is the alternative, chosen with the
   setting `strdltn.arrangementStyle` (built on `exp/corpus-model`).
5. **The template songs are a control group**, kept apart from the corpus, so the report shows the same checks on the
   maintainer's own style.
6. **No Reddit or Discord.** Reddit refused automated reads and Discord needs a login; the corpus does without both.
7. **The demo song may change form.** If the corpus run shows that most songs use another technique than ours (named
   `$name:` parts, clips as `pickRestart`), the maintainer is open to rewriting `demo.strudel` in that technique. Only on
   the evidence of the run, and only by the maintainer's call.
