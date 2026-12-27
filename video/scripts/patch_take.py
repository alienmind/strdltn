"""Puts one scene, recorded again, into a one-take recording (doc/VIDEO.md, "One scene again").

    python scripts/patch_take.py <recording> <scene> <folder>

`folder` holds the `captures` and `audio` of a take with that scene alone. The picture is not joined: the manifest's `keep`
says which frames come from which video, as scripts/render_long.mjs reads it. The sound is joined into
audio/take-0-patched.wav. The take as recorded stays, its manifest as captures/manifest-recorded.json.
"""
import json
import os
import shutil
import sys
import wave

import numpy as np

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
FPS = 30
CROSSFADE = 0.02


def read(path):
    with open(path, encoding='utf8') as f:
        return json.load(f)


def sound_of(path):
    with wave.open(path) as f:
        params = f.getparams()
        assert params.sampwidth == 2, 'a 16 bit wav'
        return params, np.frombuffer(f.readframes(params.nframes), np.int16).reshape(-1, params.nchannels).astype(np.float32)


def spliced(old, new, at, to, first, last, rate):
    """`old` with its samples `at` to `to` replaced by `first` to `last` of `new`, each edge faded over."""
    fade = int(CROSSFADE * rate)
    into = np.sin(np.linspace(0, np.pi / 2, fade))[:, None]
    head = old[at:at + fade] * into[::-1] + new[first:first + fade] * into
    tail = new[last - fade:last] * into[::-1] + old[to - fade:to] * into
    return np.concatenate([old[:at], head, new[first + fade:last - fade], tail, old[to:]])


def moved(events, by):
    return [{**e, 't': round(e['t'] + by, 4)} for e in events]


def last_word(recording, scene, taken):
    """When the last word of the scene ends in its take. Its voice goes on after it: a line may end with a pause."""
    voice = read(os.path.join(ROOT, 'video', 'video.config.json'))['voice']
    end = read(os.path.join(ROOT, 'tmp', recording, 'voice', voice, 'words.json'))[scene]['sentences'][-1]['end']
    part = next(s for s in taken['speech'] if s['from'] < end <= s['to'])
    return taken['start'] + part['at'] + end - part['from']


def main(recording, scene, folder):
    captures, audio = (os.path.join(ROOT, 'tmp', recording, name) for name in ('captures', 'audio'))
    recorded = os.path.join(captures, 'manifest-recorded.json')
    if not os.path.exists(recorded):
        shutil.copy(os.path.join(captures, 'manifest.json'), recorded)
    old, new = read(recorded), read(os.path.join(folder, 'captures', 'manifest.json'))
    names = sorted(name for name in old if name != 'take')
    after = names[names.index(scene) + 1:]
    # Whole frames, so the picture and the sound are cut at the same moment.
    frame = lambda t: round(t * FPS)
    a, b = frame(old[scene]['start']), frame(old[after[0]]['start'])

    [part], [fresh] = old['take']['audio'], new['take']['audio']
    params, before = sound_of(os.path.join(audio, part['file']))
    others, replacement = sound_of(os.path.join(folder, 'audio', fresh['file']))
    # The sound of a take starts a moment after its picture and ends before it: the scene is what has both.
    p, q = max(frame(new[scene]['start']), int(fresh['offset'] * FPS) + 1), min(frame(new[scene]['end']), int((fresh['offset'] + len(replacement) / others.framerate) * FPS))
    assert q / FPS > last_word(recording, scene, new[scene]), 'the sound of the new take ends before its last word'
    enter, later = (a - p) / FPS, (q - p - b + a) / FPS
    assert (params.framerate, params.nchannels) == (others.framerate, others.nchannels), 'the two takes have the same kind of sound'
    at = lambda f, of: round((f / FPS - of['offset']) * params.framerate)
    joined = spliced(before, replacement, at(a, part), at(b, part), at(p, fresh), at(q, fresh), params.framerate)
    with wave.open(os.path.join(audio, 'take-0-patched.wav'), 'wb') as f:
        f.setparams(params)
        f.writeframes(np.clip(joined, -32768, 32767).astype(np.int16).tobytes())

    video = f'patch-{scene}.mp4'
    shutil.copy(os.path.join(folder, 'captures', 'take', new['take']['video']), os.path.join(captures, 'take', video))
    out = {name: old[name] for name in names if name < scene}
    out[scene] = {**new[scene], 'start': round(new[scene]['start'] + enter, 4), 'end': round(q / FPS + enter, 4)}
    for name in after:
        out[name] = {**old[name], 'start': round(old[name]['start'] + later, 4), 'end': round(old[name]['end'] + later, 4)}
    take = old['take']
    count = len(take['frames'])
    keep = [[0, a], [p, q, video], [b, count]]
    inside = lambda events: [e for e in events if p <= e['t'] * FPS < q]
    for key in ('cursor', 'zoom', 'marks'):
        take[key] = [*[e for e in take[key] if e['t'] * FPS < a], *moved(inside(new['take'][key]), enter), *moved([e for e in take[key] if e['t'] * FPS >= b], later)]
    total = sum(r[1] - r[0] for r in keep)
    take.update(keep=keep, frames=[''] * total, seconds=round(total / FPS, 2), audio=[{**part, 'file': 'take-0-patched.wav', 'seconds': round(len(joined) / params.framerate, 3)}])
    out['take'] = take
    with open(os.path.join(captures, 'manifest.json'), 'w', encoding='utf8') as f:
        json.dump(out, f)
    print(f'{recording}: {scene} at {a / FPS:.1f} s, {(b - a) / FPS:.1f} -> {(q - p) / FPS:.1f} s; the take is {total / FPS:.1f} s, its sound {len(joined) / params.framerate:.1f} s')


if __name__ == '__main__':
    main(*sys.argv[1:4])
