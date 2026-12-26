# CLAUDE.md - working rules for agents in this repo

@AGENTS.md

This file is enough to start work in a new session. The first part, "Handover", is
about this project and is kept current. Everything after it is house rules that would
fit any project.

## Handover

### What this is

[str]dltn Live[code] is a VS Code extension that turns the editor into a Strudel IDE for `.strudel`
files. It hosts the upstream Strudel packages (`@strudel/*` from npm, source at
`codeberg.org/uzu/strudel`) in a webview and adds a Browser in the style of Ableton
Live (sounds, snippets, songs, functions, with tags and search), a stage, and a cache
for remote sample packs. It runs on desktop VS Code and in GitHub
Codespaces.

This repo is a fork of `github.com/alienmind/vstrudel`. We forked it because the scope
grew beyond a VS Code extension.

| Where | What |
|---|---|
| `github.com/alienmind/strdltn` | This repo |
| `README.md` | What a user gets, with the full feature list |
| `doc/ARCHITECTURE.md` | How every shipped part works, and every fact we measured about VS Code |
| `doc/TODO.md` | Concise live pointer list of remaining work, open spikes, and decisions waiting for the maintainer |
| `doc/NEW_FEATURES.md` | Detailed pending architecture and designs for UNBUILT features only (shrinks as TODO items land) |
| `doc/PENDING-TESTING.md` | Live, branch-agnostic checklist of features waiting for the maintainer's batched manual test run |
| `doc/PERFORMANCE.md` | What a playing song costs in CPU and memory, measured, and the ranked list of changes that lower it, with the experiment branches |
| `doc/DRAWER_OF_FAILED_IDEAS.md` | What we tried or designed and dropped, with the reason. Read it before a spike |
| `doc/VIDEO.md` | How to make the promo video: script, voice, scripted capture of a VS Code window, Remotion |

### State

Read `doc/TODO.md` from the top. "Now" says which branch holds the work, what is released and
what is next. Then one section per release (what goes in it), "Later", "Decisions waiting for the
maintainer", "Open questions" with the spikes, and the known gaps. Background for the items is under
"Details" at the end.

### How to work here

| Command | Use |
|---|---|
| `pnpm build`, `pnpm typecheck`, `pnpm lint` | After every change. `pnpm lint` (oxlint, `.oxlintrc.json`) fails on `any`, an empty block or a correctness error, and warns on a function over 60 lines or a file over 600: a warning in a file you touch is yours to fix |
| `pnpm test:unit` | Fast. After every change |
| `pnpm test:smoke` | The integration test's smoke suite: one step per area (the editor, Music Controls, the Faders buttons, the Arrangement and Session, the clip editors, the tour, the Rack), without the long parts. About 2 minutes (95 s of steps, measured on 2026-12-01). During the work, after a change that a unit test cannot see |
| `pnpm test:quick` | Every step of the integration test without the long parts (the pack downloads, the play of every template file, Hydra). About 9 minutes (estimated from the full run's step times, not measured). When a change reaches areas outside the smoke suite |
| `pnpm test:lanes "a,b" c` | Named steps in windows side by side, a lane per argument (two windows at a time). The quickest way to check the steps a change touches |
| `pnpm test:vscode` | The real test. It starts a VS Code window, plays every file of its own copy of the template (`src/test/workspace/`), and prints what happened as JSON and a pass and fail table of its checks. About 14 minutes (787 s of steps, measured on 2026-12-01). Once, before a pull request is opened or finished, or before a beta. Set `VSCODE_EXE` to the installed `Code.exe` to skip a download |
| `pnpm promote` | Installs a build into the maintainer's own VS Code. Only on request |
| `pnpm reference`, `pnpm tutorial` | Write `strdltn-template/reference/` again from upstream. After a Strudel update |

When the full integration test runs: only when a pull request is about to be opened or
finished for the maintainer to merge, or before a beta, as the last check, and then once.
Not after each change: it takes too long. During the work, `pnpm typecheck` and
`pnpm test:unit` are the checks, and `pnpm test:smoke` when a change is in the UI or the
engine. The maintainer asked for this on 2026-11-21, and for the smoke suite on 2026-12-01.

What to know about the real test:

- It is silent: the window starts with Chromium's `--mute-audio` (the engine runs as always).
  `pnpm test:vscode --audible` plays it on the speakers; say so before such a run.
- `STRDLTN_TEST_ONLY=<step,step>` runs named steps alone (names in `src/test/m0.ts`); the end
  of a run prints the seconds each step took. The smoke suite is the list `SMOKE` there.
- A step waits for what it needs with `until`, `changes` or `renewed` (`src/test/m0/wait.ts`)
  or a gesture's `until`, not with a fixed `sleep`. A fixed wait is only for what nothing
  reports (a measurement over time, a check that nothing happens, a picture), short, with a
  comment that says why.
- Do not build while it runs. A build empties `dist/`, and the test window loads from
  there.
- It writes screenshots to `.strdltn/tmp/shots/`. Look at them: they are how we see the UI.
- It records, it does not assert. Read the JSON.
- `demo.strudel` is the maintainer's own song and the subject of the test. Do not replace it
  with another one. The test plays the copy in `src/test/workspace/`; the template keeps its own.

### Code standards

The maintainer asked on 2026-11-30 for more professional code, starting from the Uncle Bob
skills (`github.com/robert-hoffmann/uncle-bob`, MIT, copied unchanged at commit `3185d18`
into `.agents/skills/`, license in `.agents/skills/LICENSE.uncle-bob`). Load them for
work on the extension:

| Skill | Load it when |
|---|---|
| `.agents/skills/ub-quality/SKILL.md` | Any change or review of code. Read its `references/design-patterns.md` (KISS, DRY, YAGNI, single responsibility, separation of concerns) and the refactoring part of `references/documentation-structure-refactoring.md` |
| `.agents/skills/ub-ts/SKILL.md` | TypeScript types, `tsconfig.json`, data that crosses a boundary (a webview message, a JSON file) |
| `.agents/skills/ub-css/SKILL.md` | Any `.css` file |

Where a skill and this file disagree, this file wins. The known disagreements:

- **No separator-column alignment.** `ub-quality` wants `key : value` in one column. This
  code base is `key: value` with tabs, in all of its 90000 lines. Keep the style of the file. Do not
  realign.
- **No fold regions and no `===` section banners.** A file that needs them is too long:
  split it.
- **Writing.** The "Writing" rules below (plain ASCII, plain language, comments say why,
  one-line commit messages) win over the skills' rules for documents and answers. The
  skills' "notes" in an answer (environment note, version note...) are not wanted.
- **Planning.** `doc/TODO.md` and `doc/NEW_FEATURES.md` are the plan. Do not create
  `.ub-workflows/`. `ub-workflow` and `ub-governance` are not installed.
- **Tokens.** Our token source is `src/shared/tokens.css` and `src/shared/colors.ts`, not a
  DTCG JSON file.

Rules of our own, from the review of 0.8.0 (`doc/NEW_FEATURES.md` section 13, "Review"):

- **Look for the existing piece first.** Before writing a helper, a knob, a popover, a
  canvas routine or a color, search `src/shared/` and `src/ui/`. A second copy of something
  that exists is a defect, also when it is three lines long.
- **Logic goes in `src/shared/` as pure functions with a unit test beside it.** A page
  (`src/<view>/main.ts`) draws and sends what the hand does. A host class
  (`src/extension/<view>.ts`) reads the document and writes edits. Neither parses code.
- **Size limits for new and touched code:** a function of at most about 60 lines, a file of
  at most about 600. A file already over the limit does not grow: take a piece out first.
  `activate()` in `src/extension/extension.ts` gets no new inline code, only a call.
- **No module-level `let` state in a new page.** A class or a factory function that owns its
  state, so the same piece can be mounted twice and in another view.
- **No `any` in new code** outside the calls into `@strudel/*`, which has no types. Data
  from a webview message or a JSON file is `unknown` until it is checked.
- **No color literals in a view.** A color is a token in `src/shared/tokens.css` or a track
  color from `src/shared/colors.ts`.
- **No silent `catch`.** A caught error is logged to the output channel or the comment says
  why it is safe to drop.

### Standing instructions from the maintainer

- **Golden rule: the code is the song.** Every feature produces standard Strudel code that
  plays on strudel.cc, and the code is the only source of truth for the song. Use Strudel's
  own primitives (`arrange`, `slider`, signals, `.range`) before inventing a format. When
  something has no Strudel form, it goes in a comment in the song (`// @color`, `/*lfo X*/`),
  never in a side file. View state (folds, zoom, which tab) may live outside the song.

- **Releases are the maintainer's call.** Do not change the version, tag, publish or
  promote unless told to. Collect work on a feature branch.
- **Commit and push on the feature branch without asking.** `main` gets the work through
  a pull request that the maintainer merges.
- **One feature branch at a time.** When a feature branch is already in use, add to it.
  Do not open a second branch or a worktree for a side task, not even for docs.
- **Several agent sessions may share this folder.** Look at `git status` and the last
  commits before you write. Commit only the files you changed, by name, and leave the
  uncommitted changes of another session alone.
- **Strudel comes from upstream npm, pinned.** No fork, no submodule, no patches.
- **Our name is [str]dltn Live[code], short `strdltn`.** The docs and the Marketplace name say
  [str]dltn Live[code]. Every label inside VS Code (the side bar, the panel tabs, commands, settings) and every id use
  `strdltn` (extension id
  `alienmind.strdltn`, publisher `alienmind` on the Marketplace). "Strudel" is only used for the language and for the
  upstream editor.
- **This project and vstrudel must not collide.** The maintainer still runs vstrudel in
  their own VS Code. Never reuse an id, command, setting, view or file name of vstrudel.
- **Other people's work.** A file by somebody else goes in only with a license that
  allows it. A technique learned from somebody is written again as our own code, and the
  snippet says `// @credits <name>`, the name and nothing else.
- **Docs are part of the work.** `doc/TODO.md`, `doc/NEW_FEATURES.md`, `doc/PENDING-TESTING.md`,
  `doc/ARCHITECTURE.md` and the drawer are updated in the same change, by the rules below.
- **Shrink `doc/NEW_FEATURES.md` when a TODO item ships.** `doc/TODO.md` is the concise pointer
  list and `doc/NEW_FEATURES.md` holds detailed specs for pending, unbuilt features only. When
  you complete a TODO element: delete it from `doc/TODO.md`, remove its planned section from
  `doc/NEW_FEATURES.md` so the file shrinks as features land, and consolidate the implemented
  design and architecture details into `doc/ARCHITECTURE.md`.
- **Keep `doc/PENDING-TESTING.md` live and branch-agnostic.** Every feature change or
  behavioral tweak updates `doc/PENDING-TESTING.md` in place (adding new checks, revising
  or merging superseded ones, and removing items once verified) without tying entries to a
  branch name, so the file carries cleanly across merges and the maintainer can batch many
  feature branches into a single manual test pass.
- **Stay harness-agnostic.** Canonical AI assistant rules live in `AGENTS.md` and `CLAUDE.md`
  (and `strdltn-template/AGENTS.md` + `strdltn-template/.agents/skills/` for music projects). Any
  harness-specific file (`GEMINI.md`, `.github/copilot-instructions.md`,
  `.github/instructions/*.instructions.md`, `.claude/skills/*`) must stay a thin `@`
  reference with no duplicated rules.

### What VS Code does that is easy to forget

These cost time once. The details are in `doc/ARCHITECTURE.md`.

- A webview starts no sound without a click inside it. A command is not a click.
- A webview may not use MIDI.
- Installing the same version again leaves the old side bar title and icon in a running
  window. `pnpm promote` gives a build that is not a release its own version.
- CodeMirror takes the canvases of inline widgets and puts them back when moved. The
  stage clears its decorations first.
- `vsce package` asks a question in a terminal when `package.json` has no `repository`.
- pnpm 11 reads build permissions from `pnpm-workspace.yaml`, not from `package.json`.

## House rules

The rest of this file is not about this project.

## Tooling

Use the package manager, runtime version and language version the repo already declares
(`packageManager` in `package.json`, `.nvmrc`). Do not add a second package manager or a
lockfile from another one.

Third-party code comes from its upstream release with pinned versions. No patches to
`node_modules`. If upstream behavior has to change, wrap it from outside or send the fix
upstream.

## Work in progress stays out of the maintainer's own tools

Some projects are a tool the maintainer also uses while working on it: an editor
extension, a command line tool. Then two copies exist, the work in progress and the
promoted copy the maintainer runs every day, and they must not mix.

- Build and test the work in progress only, in the isolated host the project provides.
- Never install, replace or reload the maintainer's copy as a side effect of other work.
- Promote as the last step of a release the maintainer approved: versioned, tagged and
  pushed. Then say that it was promoted and what the maintainer has to restart.
- The maintainer decides when there is a release. Do not change the version, tag or
  publish because a piece of work is finished. Collect the work and wait to be told.

The commands and the release steps of this project are under "Release" in
`doc/ARCHITECTURE.md`.

## Asking for a manual test

Some things cannot be proven from the terminal. Keep the running list of everything waiting
for manual verification in `doc/PENDING-TESTING.md` rather than repeating overlapping test
tables after every change:

- On every feature change, update `doc/PENDING-TESTING.md` in place: add new checks, update
  or merge checks whose behavior changed, and remove checks for removed features.
- Once the maintainer reports test results, delete the checks that passed and keep only
  failures or newly added work.
- When presenting a test checklist to the maintainer, make it SCHEMATIC:

1. Name the EXACT target - the app, the platform and how to launch it. Not "the app".
2. A table, and little else: check number, what to do, what should happen.
3. One line on what is expected to still be broken at this stop.
4. Ask for the result by check NUMBER, plus the log or console output when something
   fails.

Do NOT re-explain how the host application works. Example of the whole thing:

> Test on **desktop, launched with F5**.
>
> | # | Do this | Should happen |
> |---|---------|---------------|
> | 1 | Open the demo file, press Ctrl+Enter | Sound plays |
> | 2 | Save, close and reopen the file | The content comes back |
>
> Expected still broken: sound stops when the tab is hidden.

## Scratch work goes in `.strdltn/tmp/`

Anything exploratory - a standalone spike, a scratch harness, a dump you are reading
once - goes under `.strdltn/tmp/`, which is gitignored. Not the repo root.

A spike that answered its question is DELETED once the answer is written down (in
`doc/ARCHITECTURE.md` or `doc/DRAWER_OF_FAILED_IDEAS.md`). The finding is what has
value; the scaffolding that produced it is noise.

## Writing

**The goal is text that reads as though a person wrote it after doing the work.** Not
text that reads as though it was generated from a diff.

### Punctuation

Plain ASCII in documentation, commit messages and code comments. No em dashes, en
dashes, middle dots or typographic ellipses - use `-`, `...`, `,`. Signal-flow arrows
(`->`) and glyphs standing for real UI buttons are fine.

### Plain language

Every `.md` file here is written in plain language: short sentences and everyday words.
Keep every fact, name, number, link and file path. Say the thing once, in the shortest
words that are still exact.

**A heading says what the section is about. Nothing else.** No mood, no promise, no
"the one thing that", no "and why", no "up front", no "honestly". If a heading needs a
comma to hold two ideas, it is two sections or one shorter heading.

| Wrong | Right |
|---|---|
| "The things that will bite" | "Common mistakes" |
| "The verdict, up front" | "Verdict" |
| "What ports, and why it is more than it looks" | "What ports" |

Start sentences with the subject.

### No riddles

A title is not a puzzle to be solved by reading the section.

- Say what the thing IS before you say anything clever about it.
- A maintenance release says "maintenance".
- Name the feature, not the insight behind it.
- No teasing. Nothing that only makes sense after reading the thing it labels.

This applies to release names, headings, the first sentence of a section, and PR titles.

**Keep every technical word that is a name.** API names, function names and file names
are what the thing is called. A reader who cannot search for them cannot use the
document. Simplify the sentence around them.

**Facts and numbers do not get softened.** Plain language means fewer, simpler words,
not saying less.

### Say why, not only what

Every entry says what it is FOR. What changed is in the diff. Why it was worth doing is
not.

- Lead with the reason where the reason is the point.
- Write as the team. "We" is correct.
- Ordinary verbs are fine. "Fixed the installer" needs no improving.
- Say it as honestly as you know it. If a change is an investigation aid and not a fix,
  say so. Do not promote a lead into a conclusion.
- One dense paragraph beats two tidy ones.
- Cut error codes and internal proof unless the reader would search for them.

### Known and assumed are different

A doc states whether a claim was measured or is only expected. "Measured on version X"
and "expected, not tested" are both fine. An untested claim written as a fact is not.

### Comments

Comments say what the code cannot: the constraint, the trap, the thing that was measured
and cost a day. Not what the next line does. They may be as long as the mechanism needs.
State the point and stop.

No history in comments: no dates, no "the maintainer asked", no "decided on", no "step N of
the redesign", no "until X it was Y". A comment explains the code as it is. Who decided
what and when goes in the docs (`doc/TODO.md`, `doc/ARCHITECTURE.md`, the drawer) and in
git history.

### Commit messages

ONE LINE. `type: what changed`, stated plainly. No body. No scope suffix by default.

    feat: open external links in default browser
    fix: keep the cursor when switching editor mode
    docs: record the autoplay test result
    chore: bump dependencies

Everything you were about to put in the body already has a home: the constraint goes in
a comment at that line, the measurement in `doc/ARCHITECTURE.md`, the dead end in the
drawer of failed ideas, the remaining work in `doc/TODO.md`.

## Recording what was learned

Keep these files current as part of the work, not after it.

`doc/TODO.md` is the live pointer list: what is in flight, the open questions, open spikes,
and pointers to pending designs. Finished work is DELETED from it rather than kept as a
done-list - git history is the record of what shipped.

`doc/NEW_FEATURES.md` holds the detailed pending architecture and designs for unbuilt features
referenced by `doc/TODO.md`. When a TODO item is completed, delete its design from
`doc/NEW_FEATURES.md` so the file shrinks, and consolidate the real implemented architecture
and details into `doc/ARCHITECTURE.md`.

`doc/PENDING-TESTING.md` is the live manual test checklist. Any feature change updates it
in place (adding, editing, or removing superseded checks) so the maintainer can batch
features and run one consolidated test pass. Delete items once the maintainer confirms they
passed.

`doc/DRAWER_OF_FAILED_IDEAS.md` is for approaches that were tried or designed and then
dropped, WITH the reason. A failure recorded there is worth as much as a feature - it
stops the same spike being run twice.

`doc/ARCHITECTURE.md` is how things are built: the parts, the protocols between them,
and every fact we measured about the platform. Implementation detail goes here.

`README.md` is for a user: what the project does and how to use it. No implementation
detail.

`doc/ABOUT.md` is the public page of the project, with the images that sit beside it in
`doc/`. It is written for somebody who has never seen the project. When a release changes
what a user can do, update it.
