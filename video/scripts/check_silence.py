"""Finds the silent stretches of a one-take recording: an example that plays nothing while the voice explains it.

    python -I scripts/check_silence.py functions

Prints each stretch of more than 1.5 s below -60 dB with its scene and the last cue before it. The end of a take, after
its last scene, is silent on purpose.
"""
import array
import json
import math
import pathlib
import sys
import wave

STEP = 0.25
LONGEST = 1.5
QUIET = 33  # -60 dB of 16 bits


def scene_at(manifest, at):
    for name, scene in manifest.items():
        if isinstance(scene, dict) and "start" in scene and scene["start"] <= at <= scene.get("end", math.inf):
            cues = [cue["text"] for cue in scene.get("cues", []) if scene["start"] + cue["start"] <= at]
            return f"{name}, {at - scene['start']:.1f} s in, after \"{cues[-1] if cues else '-'}\""
    return "outside a scene"


def quiet_steps(path):
    """Whether each step of the sound is quiet, in order."""
    with wave.open(str(path)) as sound:
        frames = int(sound.getframerate() * STEP)
        while data := sound.readframes(frames):
            samples = array.array("h", data)[::7]
            yield math.sqrt(sum(x * x for x in samples) / len(samples)) < QUIET


def main():
    recording = sys.argv[1]
    folder = pathlib.Path(__file__).resolve().parents[2] / "tmp" / recording
    manifest = json.loads((folder / "captures" / "manifest.json").read_text(encoding="utf8"))
    [part] = manifest["take"]["audio"]
    since, found, at = None, 0, part["offset"]
    for quiet in [*quiet_steps(folder / "audio" / part["file"]), False]:
        if quiet and since is None:
            since = at
        if not quiet and since is not None:
            if at - since > LONGEST:
                found += 1
                print(f"{since:7.1f} s  silent for {at - since:.1f} s  {scene_at(manifest, since)}")
            since = None
        at += STEP
    print(f"{recording}: {found} silent stretches")


main()
