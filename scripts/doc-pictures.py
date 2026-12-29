"""Cuts the pictures of doc/ and doc/manual/ from the screenshots of `pnpm test:vscode`, using the layout the runner
saves beside each one (`<name>.layout.json`). Run after a full test run: `python scripts/doc-pictures.py`. Needs Pillow."""
import json
import sys
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1]
shots = root / '.strdltn' / 'tmp' / 'shots'

# (screenshot, region, targets). Region: full, sidebar, editor, panel.
JOBS = [
    ('doc-overview', 'full', ['doc/screenshot-overview.png', 'doc/manual/doc-overview.png']),
    ('editor', 'editor', ['doc/manual/editor.png']),
    ('hydra', 'full', ['doc/screenshot-hydra.png', 'doc/manual/hydra.png']),
    ('stage', 'full', ['doc/screenshot-stage.png', 'doc/manual/stage.png']),
    ('manual-browser', 'sidebar', ['doc/screenshot-browser.png', 'doc/manual/browser.png']),
    ('manual-reference', 'sidebar', ['doc/manual/reference.png']),
    ('manual-fm1', 'sidebar', ['doc/screenshot-fm1-synths.png', 'doc/manual/fm1-synths.png']),
    ('mixer-unfolded', 'panel', ['doc/screenshot-music.png', 'doc/manual/mixer.png']),
    ('devices', 'panel', ['doc/screenshot-devices.png', 'doc/manual/devices.png']),
]

for name, region, targets in JOBS:
    png = shots / f'{name}.png'
    if not png.exists():
        print(f'missing {png.name}')
        continue
    image = Image.open(png)
    box = None
    if region != 'full':
        layout_file = shots / f'{name}.layout.json'
        layout = json.loads(layout_file.read_text()) if layout_file.exists() else {}
        part = layout.get(region)
        if not part:
            print(f'{name}: no {region} in its layout, skipped')
            continue
        box = (part['x'], part['y'], part['x'] + part['w'], part['y'] + part['h'])
    out = image.crop(box) if box else image
    for target in targets:
        out.save(root / target)
    print(f'{name} -> {", ".join(targets)} {out.size}')
