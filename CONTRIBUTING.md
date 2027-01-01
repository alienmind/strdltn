# Contributing

Bug reports and ideas are welcome as [issues](https://github.com/alienmind/strdltn/issues). For a bug, say your system,
the version of VS Code and of the extension, and add the song if you can. "strdltn: Performance check" and the
output channel `strdltn` help too.

For a larger change, open an issue first, so we can agree on it before you spend time on it.

## Build and test

You need Node (the version in `.nvmrc`) and pnpm.

    git clone https://github.com/alienmind/strdltn.git
    cd strdltn
    pnpm install
    pnpm build

F5 in VS Code opens a second window with the extension. The snippets it ships are in `content/snippets/`, and what you
send for them goes out under CC0 (`content/LICENSE.md`). The demos and examples are in
[strdltn-demos](https://github.com/alienmind/strdltn-demos); `pnpm songs` brings its songs here, into `content/songs.json`.

| Command | What it does |
|---|---|
| `pnpm typecheck`, `pnpm lint`, `pnpm test:unit` | Fast checks. Run them before a pull request |
| `pnpm web` | Builds the web editor and serves it on http://localhost:4190 |
| `pnpm test:lanes rack,rackMore` | Named steps of the integration test in a real VS Code window, to work on one that fails |

The end-to-end tests run on GitHub for every pull request: the whole integration test in VS Code windows, and the web editor in
Chrome (`.github/workflows/e2e.yml`). You do not need to run them on your computer.

How everything works is in [doc/ARCHITECTURE.md](doc/ARCHITECTURE.md).

## Rules for code

- **The code is the song.** Every feature writes standard Strudel code that also plays on strudel.cc. What has no Strudel
  form goes in a comment of the song, never in a file beside it.
- Logic goes in `src/shared/` as pure functions with a unit test. A page draws, and the extension host reads and
  writes the document.
- Look in `src/shared/` and `src/ui/` before you write a helper: it may exist.
- Colors come from `src/shared/tokens.css` and `src/shared/colors.ts`.
- Strudel comes from npm with pinned versions, without patches.

## License

The project is AGPL-3.0-or-later, and so is what you contribute. A song or a sample by somebody else needs a license
that allows it, and a credit.
