<p align="center">
  <img src="doc/logo.jpg" alt="[str]dltn Live[code] - your code is your DAW" width="760">
</p>

# [str]dltn Live[code]

**Write music as code. See it and play it as a DAW.**

[Strudel](https://strudel.cc) is a language for making music with code. strdltn puts the real Strudel in an editor and adds
faders, devices, clips, a piano roll and a sound browser around it.

**[Website](https://www.strdltn.com)** | **[In your browser](https://livecode.strdltn.com)** |
**[VS Code extension](https://marketplace.visualstudio.com/items?itemName=alienmind.strdltn)** |
**[Manual](doc/USERMANUAL.md)** | **[Videos](https://www.youtube.com/@AlienMindzZz)**

> **The code is the song.** Every knob, fader and clip you touch is written into your song as normal Strudel code. No hidden
> files: copy the song to strudel.cc and it plays there.

![A song that plays: the code above, with a piano roll in it, and the devices of the bass below](doc/screenshot-showcase.png)

## Watch it

Click a picture to open the video on YouTube.

| A whole song, played from its code | What the tool does (0.8) | Strudel, function by function |
|---|---|---|
| [![Sea of Souls, played in strdltn](https://img.youtube.com/vi/j3DoGGZGwxE/maxresdefault.jpg)](https://www.youtube.com/watch?v=j3DoGGZGwxE) | [![A tour of strdltn 0.8.0](https://img.youtube.com/vi/NCgtRf0yFSE/maxresdefault.jpg)](https://www.youtube.com/watch?v=NCgtRf0yFSE) | [![Strudel, function by function](https://img.youtube.com/vi/2VwtYzMTNH8/maxresdefault.jpg)](https://www.youtube.com/watch?v=2VwtYzMTNH8) |

## Two ways to use it

| | VS Code extension | Web page |
|---|---|---|
| Runs on | Windows, macOS, Linux, and GitHub Codespaces | A computer, a tablet or a phone. Installs as an app from Chrome or Edge |
| Your songs are | Files in your folder, ready for git | In the browser's storage. Download them, or share a song as a link |
| Only here | The native VS Code editor, plugins on the master, FM-1 firmware at full speed | A layout you arrange by dragging, one that fits a phone |

## What you can do

- **Code** with the Strudel editor: sliders, scopes and piano rolls between the lines.
- **Mix** in the Faders: volume, mute, solo, meters, sidechain cables, macros, snapshots and LFOs.
- **Shape the sound** in the Devices: a card with knobs for every Strudel function, and filters and envelopes you drag.
- **Launch clips** and scenes in the Clips view, or lay the song out on the timeline of the Arrangement. Copy, paste and duplicate
  with the usual keys.
- **Edit a clip** in one window: piano roll, drum steps, the shape of a sample, or its code.
- **Find sounds** in the Browser: samples, drum machines, synths, songs and snippets, with one search. Click to hear, drag to use.
- **Use your own samples:** drop an audio file on a clip, the timeline or the code, record a microphone into a clip, or import a whole pack, sorted into kicks, snares, hats and loops.
- **Play with MIDI:** map knobs and record a keyboard. Launch clips from a Launchkey or a Push, which shows your song
  on its screen.
- **Record** what you hear, render the song to WAV, MP3 or MIDI, and record knob moves as automation.
- **Play FM-1 synths** from [The Firmware Hub](https://thefirmwarehub.com), with their own screens and buttons.
- **Learn** with a guided tour and a game of 20 stages that listens to your code.

![The Clips view: a column of clips for each part, and the scenes at the right](doc/screenshot-session.png)

## Install

**VS Code:** search for `strdltn` in the Extensions view and press Install. Or take the `.vsix` from the
[releases](https://github.com/alienmind/strdltn/releases) and choose "Install from VSIX..." there. The betas are only in the releases.

**Browser:** open [livecode.strdltn.com](https://livecode.strdltn.com). To run it yourself, see [CONTRIBUTING.md](CONTRIBUTING.md) (`pnpm web`).

**First sound:** make a file called `song.strudel`, type `s("bd sd, hh*4")`, click in the code and press Ctrl+Enter. Ctrl+. stops it.

**GitHub Codespaces:** put this in your repository as `.devcontainer/devcontainer.json`, then press Code, Codespaces, "Create
codespace". MIDI does not work there.

```json
{
	"image": "mcr.microsoft.com/devcontainers/base:ubuntu",
	"customizations": { "vscode": { "extensions": ["alienmind.strdltn"] } }
}
```

What your computer needs is in the [manual](doc/USERMANUAL.md#what-it-needs).

## Good to know

- **A song is a program.** Playing it runs its code, as on strudel.cc. Play songs from people you trust, or read them first.
- **Flashing an FM-1** from strdltn is an experiment and off by default. Use it at your own risk: we take no responsibility for
  damaged hardware.
- **Something is wrong?** Run "strdltn: Diagnostics" with the song open and paste what it copies into an
  [issue](https://github.com/alienmind/strdltn/issues). Please do not report it to the Strudel project.

## License and thanks

Free and open source, [AGPL-3.0-or-later](LICENSE) like Strudel. The snippets and examples are CC0, the demo songs CC BY-NC-SA 4.0
([details](content/LICENSE.md)). The songs and their samples are in [strdltn-demos](https://github.com/alienmind/strdltn-demos). strdltn is a fork of [vstrudel](https://github.com/alienmind/vstrudel).

**This is an independent project.** It is not part of Strudel, and the Strudel authors do not endorse or support it.

The music making is all [Strudel](https://codeberg.org/uzu/strudel), by Felix Roos, Alex McLean and the Strudel contributors. We use
its `@strudel/*` packages unchanged. Several snippets use techniques learned from Switch Angel, and her trance gate is in the snippet
"trancegate" and in the demo Sea of Souls.
