# strdltn shell (spike)

The Code-OSS half of the standalone app (see `standalone/README.md`): the open-source
VSCodium web server (reh-web) runs the Node extension host, and a window shows the web
workbench. We own the top-level page and the browser flags, which desktop VS Code does
not give us. `codeServer.mjs` starts the server and the proxy. The standalone app
(`standalone/app/launch.mjs`, Electron) uses it, and so does `launch.mjs`, which opens
the workbench in the installed Chrome (or Edge) and is kept as a fallback.

## Run in Chrome

    pnpm build
    node standalone/shell/launch.mjs

Options: a folder path (default `strdltn-template/`), `--debug` (DevTools protocol on
port 9340), `--engine` (also opens the engine page `http://127.0.0.1:8801/`, which this
launcher does not start), `--no-window` (server and proxy only). Closing the app window
stops the server. Ctrl+C stops both.

The first run downloads the server (`node standalone/shell/fetch.mjs` does only that).

## What it downloads

`vscodium-reh-web-win32-x64-1.143.17232.tar.gz` (about 96 MB) from
`https://github.com/VSCodium/vscodium/releases/download/1.143.17232/`, checked against
the `.sha256` file published beside it
(`391348e8fcecce9a6a14907d9663d5d0a67726abb2a001a71aaabe2616613489`, checked on
2026-12-04). It is VS Code 1.143 built by VSCodium, MIT, without Microsoft's branding or
telemetry. It comes with its own `node.exe`. Our `engines.vscode` is `^1.95.0`.

Everything lives under `.strdltn/tmp/standalone/` (gitignored):

| Path | What |
|---|---|
| `downloads/` | The archive and its checksum |
| `server-1.143.17232/` | The extracted, trimmed server |
| `extensions/` | One junction to this repo, so `pnpm build` and a window reload are enough |
| `server-data/` | Server state; `data/Machine/settings.json` is written by the launcher |
| `user-data/` | Server-side user data dir |
| `browser-profile/` | The Chrome app window's profile (user settings of the web workbench live here, in IndexedDB) |
| `electron-45.6.1/`, `electron-profile/` | Electron and its profile, for the standalone app (`standalone/app/`) |

## How it is put together

| Port | What |
|---|---|
| `127.0.0.1:8799` | The VSCodium server, `--without-connection-token` |
| `127.0.0.1:8800` | `proxy.mjs`, the address the window opens (`http://localhost:8800/?folder=...`) |

The proxy passes everything through (HTTP and the WebSockets of the extension host)
except the top-level page `/`. There it rewrites the JSON in
`<meta id="vscode-workbench-web-configuration">`. `workbench.js` passes that JSON as
`IWorkbenchConstructionOptions` to `create()`, so the launcher sets, without editing a
file of the server:

- `productConfiguration`: the product name `strdltn` (window title, dialogs) and the
  webview origin;
- `configurationDefaults`: the defaults in `settings.mjs` (no welcome page, no telemetry,
  no workspace trust, no AI features, no recommendations, no minimap...);
- `windowIndicator`: the `strdltn` item at the left of the status bar.

Webviews: VSCodium's `product.json` loads every webview from Microsoft's
`https://{{uuid}}.vscode-cdn.net/...`. The proxy points
`webviewContentExternalBaseUrlTemplate` at `http://{{uuid}}.localhost:8800/...` instead,
and adds `http://*.localhost:8800` to the page's `frame-src`. Chrome resolves every
`*.localhost` name to the loopback, so each webview still gets its own origin, now served
by the local server.

## What was trimmed

`fetch.mjs` keeps 9 of the 94 built-in extensions: `configuration-editing`, `json`,
`json-language-features`, `markdown-basics`, `markdown-language-features`,
`media-preview`, `javascript` (the strudel grammar includes `source.js`),
`theme-defaults`, `theme-seti`. It removes the other 85 and the shared
`extensions/node_modules`, among them git and git-base,
github and both sign-in providers, the JS debugger and its companions, emmet, npm,
typescript-language-features and its `node_modules`, every other language, the extra
themes, terminal-suggest, tunnel-forwarding, prompt-basics, references-view,
merge-conflict. The list of removed names is written to `server-*/trimmed.txt`.
`node standalone/shell/fetch.mjs --force --no-trim` gives the full set back to compare.

Private memory of the Node processes, one reading each, demo.strudel open, after Play
and Stop (measured on 2026-12-04, not a benchmark):

| Process | Full | Trimmed |
|---|---|---|
| server | 90 MB | 79 MB |
| extension host | 179 MB | 112 MB |
| file watcher | 60 MB | 60 MB |
| sum | 329 MB | 251 MB |

The extension host moved between 126 and 195 MB in readings a few seconds apart on the
full set, so the gap is rough. The ptyHost (80 to 90 MB) runs only while a terminal is
open and is left out. The app window's Chrome (13 processes) held 1187 MB private after
the song had played.
