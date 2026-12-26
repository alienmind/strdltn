"""Brings the parts of a one-take recording to one loudness (doc/VIDEO.md, "The functions video").

    python scripts/level_parts.py <recording>

A hi-hat alone is 20 dB under a chord, and gone under the voice. Each part of the take (`marks` in the manifest) gets one
gain over all of its length, so a change of volume inside a part is heard as it was played. Writes the levelled sound next to
the recorded one and names it in the manifest; it always starts from the recorded one, so it can run again. A part with no sound fails.
Needs numpy.
"""
import json
import os
import sys
import wave

import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TARGET, CEILING, MOST = -20.0, -1.0, 16.0
WINDOW, RAMP = 0.4, 0.05
# How far one sample is from its neighbours to be a click.
CLICK = 0.2


def db(x):
    return 20 * np.log10(max(1e-6, float(x)))


def loudness(sound, rate):
    """RMS in dB of the windows that sound: a clap once a bar is as loud as its claps, not as its rests."""
    size = int(WINDOW * rate)
    windows = [np.sqrt(np.mean(sound[i:i + size] ** 2)) for i in range(0, max(1, len(sound) - size), size)]
    top = max(windows)
    return db(np.sqrt(np.mean([w * w for w in windows if w >= top * 0.1])))


def without_clicks(sound):
    """`warp` starts each note with one wild sample. One sample far from both its neighbours, in a place that is smooth, is drawn over."""
    before, here, after = sound[:-2], sound[1:-1], sound[2:]
    alone = np.abs(here - (before + after) / 2)
    far = (alone > CLICK) & (np.abs(after - before) < alone / 4)
    out, count = sound.copy(), 0
    for i, side in np.argwhere(far):
        around = np.abs(np.diff(np.concatenate([sound[max(0, i - 20):i, side], sound[i + 3:i + 23, side]])))
        if around.size and np.percentile(around, 90) < alone[i, side] / 5:
            out[i + 1, side] = (sound[i, side] + sound[i + 2, side]) / 2
            count += 1
    return out, count


def main(recording):
    folder = os.path.join(ROOT, 'tmp', recording)
    path = os.path.join(folder, 'captures', 'manifest.json')
    with open(path, encoding='utf-8') as f:
        manifest = json.load(f)
    take = manifest['take']
    silent = []
    marks = [m for m in take['marks'] if not m.get('again')]
    for part in take['audio']:
        part.setdefault('recorded', part['file'])
        with wave.open(os.path.join(folder, 'audio', part['recorded'])) as w:
            rate, channels, width, frames = w.getframerate(), w.getnchannels(), w.getsampwidth(), w.getnframes()
            assert width == 2, 'a 16 bit wav'
            sound = np.frombuffer(w.readframes(frames), np.int16).reshape(-1, channels).astype(np.float32) / 32768
        sound, clicks = without_clicks(sound)
        print(f'{clicks} clicks drawn over')
        gains = np.ones(frames, np.float32)
        starts = [max(0, min(frames, int((m['t'] - part['offset']) * rate))) for m in marks] + [frames]
        last = 1.0
        for mark, a, b in zip(marks, starts, starts[1:]):
            if b - a < rate:
                continue
            # The first moments still have the tail of the part before.
            piece = sound[a + rate // 2:b]
            level, peak = loudness(piece, rate), db(np.abs(piece).max())
            if level < -60:
                silent.append(mark['step'])
                continue
            gain = min(TARGET - level, CEILING - peak, MOST)
            print(f"{mark['step']:9} {level:6.1f} dB, peak {peak:6.1f}, gain {gain:+5.1f}")
            now, ramp = 10 ** (gain / 20), int(RAMP * rate)
            gains[a:b] = now
            gains[a:a + ramp] = np.linspace(last, now, ramp)
            last = now
        out = (np.clip(sound * gains[:, None], -1, 1) * 32767).astype(np.int16)
        part['file'] = os.path.splitext(part['recorded'])[0] + '-level.wav'
        with wave.open(os.path.join(folder, 'audio', part['file']), 'wb') as w:
            w.setnchannels(channels)
            w.setsampwidth(2)
            w.setframerate(rate)
            w.writeframes(out.tobytes())
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(manifest, f)
    if silent:
        sys.exit(f"no sound in: {' '.join(silent)}")


if __name__ == '__main__':
    main(sys.argv[1])
