"""Takes the holes out of a one-take recording (doc/VIDEO.md, "Holes in a take").

    python scripts/tighten.py <recording>

The voice of a take waits for what its words speak of, and a busy computer makes those waits seconds long. Where nobody
speaks, whole bars of the song are taken out of the picture and the sound, so the beat goes on over the cut. Writes
captures/manifest-tight.json and audio/<name>-tight.wav; the take stays as recorded. scripts/render_long.mjs --tight
renders the result.
"""
import json
import os
import re
import sys
import wave

import numpy as np

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
FPS = 30
# Seconds a hole keeps after the words before it, and before the words after it: what they speak of is seen first.
AFTER, BEFORE = 0.3, 0.9
CROSSFADE = 0.02


def bar_of(song):
    """Seconds of a bar, from the song's setCps(133/60/4) or setcpm(120/4)."""
    call, numbers = re.search(r'^\s*set(cps|cpm)\(([\d./]+)\)', open(song, encoding='utf8').read(), re.M | re.I).groups()
    value, *by = [float(n) for n in numbers.split('/')]
    for n in by:
        value /= n
    return 1 / value if call.lower() == 'cps' else 60 / value


def spoken(manifest):
    """The stretches of the voice, in seconds of the take."""
    scenes = [s for name, s in manifest.items() if name != 'take' and s.get('speech')]
    return sorted((s['start'] + p['at'], s['start'] + p['at'] + p['to'] - p['from']) for s in scenes for p in s['speech'])


def holds(cursor):
    """When the button was held, a little longer each way: a cut never falls into a click or a drag."""
    downs = [p['t'] for p in cursor if p['kind'] == 'down']
    ups = [p['t'] for p in cursor if p['kind'] == 'up']
    return [(d - 0.4, min((u for u in ups if u > d), default=d) + 0.4) for d in downs]


def cuts_of(take, voice, bar):
    """The seconds to take out: in each hole as many bars as fit, where the hand does the least."""
    moves = np.array([p['t'] for p in take['cursor']] or [0.0])
    held = holds(take['cursor'])
    found = []
    for (_, a), (b, _) in zip(voice, voice[1:]):
        first, last = a + AFTER, b - BEFORE
        for bars in range(int((last - first) / bar), 0, -1):
            length = bars * bar
            starts = [s for s in np.arange(first, last - length + 0.001, 0.05) if not any(d < s + length and u > s for d, u in held)]
            if starts:
                start = min(starts, key=lambda s: ((moves > s) & (moves < s + length)).sum())
                found.append((float(start), float(start + length)))
                break
    return found


def shifted(cuts):
    """A second of the take as a second of the tightened one; inside a cut, the second of the cut."""
    return lambda t: round(t - sum(min(max(t - a, 0), b - a) for a, b in cuts), 4)


def tight_sound(path, out, cuts, offset):
    with wave.open(path) as f:
        params = f.getparams()
        sound = np.frombuffer(f.readframes(params.nframes), np.int16).reshape(-1, params.nchannels).astype(np.float32)
    rate, fade = params.framerate, int(CROSSFADE * params.framerate)
    into = np.sin(np.linspace(0, np.pi / 2, fade))[:, None]
    pieces, at = [], 0
    for a, b in cuts:
        cut, on = (round((t - offset) * rate) for t in (a, b))
        pieces.append(sound[at:cut])
        # The sound before the cut runs on under the first moment of the sound after it.
        pieces.append(sound[cut:cut + fade] * into[::-1] + sound[on:on + fade] * into)
        at = on + fade
    pieces.append(sound[at:])
    joined = np.clip(np.concatenate(pieces), -32768, 32767).astype(np.int16)
    with wave.open(out, 'wb') as f:
        f.setparams(params)
        f.writeframes(joined.tobytes())
    return len(joined) / rate


def kept_frames(count, cuts):
    """The frames of the take that stay, as [from, to) ranges that follow the cuts without adding up their rounding."""
    edges = [0, *(round(t * FPS) for cut in cuts for t in cut), count]
    return [[a, b] for a, b in zip(edges[::2], edges[1::2]) if b > a]


def main(recording):
    folder = os.path.join(ROOT, 'tmp', recording)
    captures = os.path.join(folder, 'captures')
    manifest = json.load(open(os.path.join(captures, 'manifest.json'), encoding='utf8'))
    script = json.load(open(os.path.join(folder, 'script.json'), encoding='utf8'))
    bar = bar_of(os.path.join(ROOT, 'strdltn-template', *script['song'].split('/')))
    take = manifest['take']
    [audio] = take['audio']
    cuts = cuts_of(take, spoken(manifest), bar)
    to = shifted(cuts)
    name = audio['file'].replace('.wav', '-tight.wav')
    seconds = tight_sound(os.path.join(folder, 'audio', audio['file']), os.path.join(folder, 'audio', name), cuts, audio['offset'])
    for scene in (s for key, s in manifest.items() if key != 'take' and 'start' in s):
        start = scene['start']
        scene.update(start=to(start), **({'end': to(scene['end'])} if 'end' in scene else {}))
        for part in scene.get('speech', []):
            part['at'] = round(to(start + part['at']) - scene['start'], 4)
        scene.pop('cues', None)
    for key in ('cursor', 'zoom', 'marks'):
        # Of what the hand did inside a cut, only where it ended.
        inside = [any(a < e['t'] < b for a, b in cuts) for e in take[key]]
        take[key] = [{**e, 't': to(e['t'])} for i, e in enumerate(take[key]) if key != 'cursor' or not inside[i] or not (i + 1 < len(inside) and inside[i + 1])]
    take['keep'] = kept_frames(len(take['frames']), cuts)
    count = sum(b - a for a, b in take['keep'])
    take.update(seconds=round(count / FPS, 2), frames=[''] * count, audio=[{**audio, 'file': name, 'seconds': round(seconds, 2)}])
    json.dump(manifest, open(os.path.join(captures, 'manifest-tight.json'), 'w', encoding='utf8'))
    print(f'{recording}: {len(cuts)} cuts, {sum(b - a for a, b in cuts):.1f} s out in bars of {bar:.3f} s; the sound {audio["seconds"]:.1f} -> {seconds:.1f} s')


if __name__ == '__main__':
    main(sys.argv[1])
