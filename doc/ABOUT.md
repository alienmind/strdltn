---
title: "[str]dltn Live[code]"
---

# [str]dltn Live[code]

**Write music as code, and see it as a DAW.** [str]dltn Live[code] is a free VS Code extension for
[Strudel](https://strudel.cc), the language for making music with code. Open a `.strudel` file and your
editor gets devices, a mixer, clips and a timeline. Every one of them is a view of your code.

<video controls preload="metadata" playsinline poster="screenshot-showcase.png" width="100%" src="https://github.com/alienmind/strdltn/releases/download/v0.8.0/strdltn-showcase.mp4">
  <a href="https://github.com/alienmind/strdltn/releases/download/v0.8.0/strdltn-showcase.mp4">Watch the showcase (MP4)</a>
</video>
<!-- VIDEO SPEC: the showcase of 0.8 (doc/VIDEO.md, "Showcase of 0.8"), an asset of the release v0.8.0. The address plays inline in
  a <video> tag. The poster is a frame of the same take.
-->

[Download the latest release](https://github.com/alienmind/strdltn/releases/latest) | [User manual (PDF)](https://github.com/alienmind/strdltn/releases/latest/download/strdltn-manual.pdf) | [Source on GitHub](https://github.com/alienmind/strdltn)

## Code becomes devices

![A line of Strudel code with a kick drum above, and below it the same line as devices: a TR-909 with its pads, the step sequence, the envelope and the sidechain](screenshot-rack.png)
<!-- SCREENSHOT SPEC: doc/screenshot-rack.png
  The whole window at 2560x1440 with VS Code's zoom level 2.6, demo.strudel playing in its INTRO, the cursor's part $kick in the
  Devices view. A frame of the showcase take (video/scripts/scenes-showcase-080.cjs, 02-kick). The four device-*.png below it are cards
  cut out of the same take.
-->

Each function in a line is a device, from left to right, the way the sound goes. Turn a knob and the number in the
code changes. Change the number and the knob turns. More than 300 functions of Strudel have a device or a
picture of what they do to the notes.

| | |
|---|---|
| ![A Roland TR-909 with its pads, the kick's pad lit](device-drums.png) | ![An oscillator with a supersaw, its harmonics and the other waves to pick](device-oscillator.png) |
| **Drum machines** by their name, a pad for each sound. | **Oscillators** that show the wave and its harmonics. |
| ![Two filters as one curve over the live spectrum of the sound](device-filter.png) | ![A piano with the notes of the scale lit](device-keys.png) |
| **Filters** as a curve you drag, over the live spectrum. | **Scales and chords** on the keys. |

## The code is the song

There is no project format and no hidden file. Every fader, note and clip you touch is written into your song as
ordinary Strudel. Copy the song into strudel.cc and it plays there.

## From code to DAW

![The Arrangement with a lane per part and its clips, over the Faders with a strip per part and their level meters](screenshot-arrangement.png)
<!-- SCREENSHOT SPEC: doc/screenshot-arrangement.png
  The whole window, demo.strudel playing in its DROP: the Arrangement fitted to the window, and the Faders with every part's strip.
  A frame of the showcase take (07-drop).
-->

- **Arrangement**: the song on a timeline, a lane per part. Draw, move, stretch and copy its clips.
- **Session**: a grid of the same clips. Launch one, or a whole scene, on the next bar.
- **Piano roll and step sequencer**: open any clip and edit its notes, or record a MIDI keyboard into it.
- **Faders**: a mixer strip per part, with level meters, mute, solo and sidechain cables you drag.
- **Automation, LFOs and macros**: ride a fader while the song plays, and the move is in the code.
- **Browser**: every sound, drum machine, synth, snippet and song, with a preview on a click.

![A step sequencer with the song's drums, a row each, beside a Euclid ring](screenshot-steps.png)
<!-- SCREENSHOT SPEC: doc/screenshot-steps.png
  The clip editor over the song, $kick open in the INTRO. A frame of the showcase take (03-steps), cut to the popup.
-->

![The Session: a column per part and a row per section, with the clips that play lit](screenshot-session.png)
<!-- SCREENSHOT SPEC: doc/screenshot-session.png
  The Session view of demo.strudel in its FINAL DROP. A frame of the showcase take (09-session), cut to the editor.
-->

## Learn Strudel

- **[Learn with [str]dltn Live[code]](https://github.com/alienmind/strdltn/releases/download/v0.8.0/strdltn-strudel-tutorial.mp4)**, a
  visual introduction to the Strudel language: every function that changes a pattern or a sound, what its numbers mean and
  why it sounds that way.
  [Auf Deutsch](https://github.com/alienmind/strdltn/releases/download/v0.8.0/strdltn-strudel-tutorial-de.mp4)
- **[From editor to DAW](https://github.com/alienmind/strdltn/releases/download/v0.8.0/strdltn-video.mp4)**, what is in
  version 0.8 in five minutes.
  [Auf Deutsch](https://github.com/alienmind/strdltn/releases/download/v0.8.0/strdltn-video-de.mp4)
- **A guided tour** in the editor, 23 steps from a first sound to a song.
- **A tutorial game**, 20 stages that listen to what your code plays.

## Install

1. Download `strdltn.vsix` from the [latest release](https://github.com/alienmind/strdltn/releases/latest).
2. In VS Code open the Extensions view, press `...` at the top, and choose **Install from VSIX...**
3. Make a file called `song.strudel`, type `s("bd sd, hh*4")`, click in the code and press **Ctrl+Enter**
   (Cmd+Enter on a Mac). Ctrl+. stops it.

It also runs in GitHub Codespaces, with nothing to install: on
[the template's page](https://github.com/alienmind/strdltn-template) press **Use this template** and open the new
repository in a Codespace. MIDI devices need VS Code on your computer.

## FM-1 synths

![OBERVAVE, a firmware of the M-VAVE FM-1, playing in a song with its live screen and its knobs](device-fm1.png)
<!-- SCREENSHOT SPEC: doc/device-fm1.png
  The Rack of $fm in demo.strudel's FINAL DROP. A frame of the showcase take (10-synth), cut to the Devices view.
-->

Play the synths of the M-VAVE FM-1 without the hardware: open firmwares run inside the song with their own screens, and a
real FM-1 plays over MIDI. The [user manual](https://github.com/alienmind/strdltn/releases/latest/download/strdltn-manual.pdf)
has the details.

## Good to know

- A browser starts no sound without a click, so the page may ask for one the first time.
- The default sounds are downloaded when a song uses them. Offline, the synths, your own samples and packs you
  already played still work.
- What the extension does not do yet is in the [README](https://github.com/alienmind/strdltn#readme).

## Thanks

All of the music making is [Strudel](https://codeberg.org/uzu/strudel), by Felix Roos, Alex McLean and the Strudel
contributors. This is an independent project, not an official part of Strudel and not endorsed by its authors.
Free and open source, AGPL-3.0-or-later, like Strudel.

Several snippets use techniques learned from Switch Angel and from the Art Haus live coding workshop, and the trance gate of
Switch Angel is a snippet of its own. This project is a fork of [vstrudel](https://github.com/alienmind/vstrudel).
