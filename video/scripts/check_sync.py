"""Checks a one-take video against its voice (doc/VIDEO.md, "Cues").

    python -I scripts/check_sync.py <recording> [video.mp4]

Prints, for each cue of the take, how far what it shows was from its words, how long the voice waited and how long the
gesture took. With a video, writes contact sheets to tmp/<recording>/out/check/: one frame 0.5 s after the words of each
cue, and one at the start of each sentence. Needs Pillow for the sheets.
"""
import glob
import io
import json
import os
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FAR = 0.5
COLUMNS, ROWS, WIDTH = 3, 5, 640


def load(*parts):
    with open(os.path.join(ROOT, *parts), encoding='utf-8') as f:
        return json.load(f)


def heard(second, speech):
    """The second of the scene where a second of its voice is heard."""
    stretch = [s for s in speech if s['from'] <= second][-1]
    return stretch['at'] + second - stretch['from']


def table(scenes):
    far = 0
    for name, scene in scenes:
        length = scene['end'] - scene['start']
        print(f"{name}  {length:.1f} s, voice waited {sum(c['waited'] for c in scene['cues']):.1f} s")
        for cue in scene['cues']:
            lag = cue.get('lag')
            far += lag is not None and abs(lag) > FAR
            mark = '  <-- far' if lag is not None and abs(lag) > FAR else ''
            shown = '      ' if lag is None else f'{lag:+6.2f}'
            print(f"  {shown} s  waited {cue['waited']:4.1f}  took {cue['end'] - cue['start']:4.1f}  {cue['text']}{mark}")
    print(f'{far} cues more than {FAR} s from their words')


def sheets(video, wanted, out, prefix):
    from PIL import Image, ImageDraw, ImageFont

    ffmpeg = glob.glob(os.path.join(ROOT, 'video', 'node_modules', '.pnpm', '@remotion+compositor-*', 'node_modules', '@remotion', 'compositor-*', 'ffmpeg*'))[0]
    font = ImageFont.load_default(16)
    pages = [wanted[i:i + COLUMNS * ROWS] for i in range(0, len(wanted), COLUMNS * ROWS)]
    for number, page in enumerate(pages, 1):
        sheet = None
        for i, (second, label) in enumerate(page):
            jpeg = subprocess.run([ffmpeg, '-v', 'error', '-ss', f'{second:.3f}', '-i', video, '-frames:v', '1', '-vf', f'scale={WIDTH}:-2', '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '3', '-'], capture_output=True).stdout
            if not jpeg:
                print(f'no frame at {second:.1f} s ({label})')
                continue
            picture = Image.open(io.BytesIO(jpeg)).convert('RGB')
            height = picture.height + 22
            sheet = sheet or Image.new('RGB', (COLUMNS * WIDTH, ROWS * height))
            at = (i % COLUMNS * WIDTH, i // COLUMNS * height)
            sheet.paste(picture, (at[0], at[1] + 22))
            ImageDraw.Draw(sheet).text((at[0] + 4, at[1] + 2), f'{second:.1f}  {label}'[:74], fill=(255, 220, 60), font=font)
        if sheet:
            file = os.path.join(out, f'{prefix}-{number}.jpg')
            sheet.save(file, quality=88)
            print(file)


def main():
    recording = sys.argv[1]
    manifest = load('tmp', recording, 'captures', 'manifest.json')
    voice = load('video', 'video.config.json')['voice']
    words = load('tmp', recording, 'voice', voice, 'words.json')
    scenes = sorted(((k, v) for k, v in manifest.items() if 'cues' in v), key=lambda s: s[1]['start'])
    table(scenes)
    if len(sys.argv) < 3:
        return
    out = os.path.join(ROOT, 'tmp', recording, 'out', 'check')
    os.makedirs(out, exist_ok=True)
    cues = [(s['start'] + c['said'] + 0.5, f"{name}: {c['text']}") for name, s in scenes for c in s['cues'] if 'said' in c]
    sentences = [(s['start'] + heard(x['start'], s['speech']), x['text']) for name, s in scenes for x in words[name]['sentences']]
    sheets(sys.argv[2], cues, out, 'cues')
    sheets(sys.argv[2], sentences, out, 'sentences')


main()
