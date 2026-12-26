"""Makes the small photos of the drum machines on the Drum Rack card (src/devices/machines/) from photos of Wikimedia
Commons: crops each to the machine, takes a plain background away, and shrinks it. Also writes photos.ts beside them and
the list of authors and licenses in CREDITS.txt.

    python scripts/machine-photos.py <folder with the downloads> <found.json>

`found.json` holds, per bank, the list of files found with their title, author, license and page; the downloads are
`<bank>-<n>.img`. PHOTOS says which of them we use.
"""
import json
import pathlib
import sys

from PIL import Image, ImageDraw

# bank: (download, crop as left, top, right, bottom in shares of the photo, how far a color may be from the corner's to
# be the background, 0 to keep the background)
WHOLE = (0, 0, 1, 1)
PHOTOS = {
	'AkaiMPC60': ('AkaiMPC60-0', WHOLE, 28),
	'AlesisHR16': ('AlesisHR16-0', (.51, .02, .99, .97), 0),
	'AlesisSR16': ('AlesisSR16-0', (.05, .14, .70, .80), 0),
	'CasioSK1': ('CasioSK1-0', (0, .33, .98, 1), 0),
	'CasioVL1': ('CasioVL1-0', WHOLE, 28),
	'DoepferMS404': ('DoepferMS404-0', (0, .18, 1, .74), 0),
	'EmuDrumulator': ('EmuDrumulator-0', WHOLE, 0),
	'EmuModular': ('EmuModular-0', (.02, .20, .95, .72), 0),
	'KorgM1': ('KorgM1-0', WHOLE, 0),
	'KorgMinipops': ('KorgMinipops-1', (.03, .09, .97, .97), 0),
	'KorgPoly800': ('KorgPoly800-0', WHOLE, 28),
	'Linn9000': ('Linn9000-0', WHOLE, 24),
	'LinnDrum': ('LinnDrum-0', WHOLE, 24),
	'LinnLM1': ('LinnLM1-0', WHOLE, 28),
	'LinnLM2': ('LinnDrum-0', WHOLE, 24),
	'MPC1000': ('MPC1000-1', (.03, .05, .97, .97), 0),
	'MoogConcertMateMG1': ('MoogConcertMateMG1-0', WHOLE, 0),
	'OberheimDMX': ('OberheimDMX-0', (.06, .06, .97, .98), 0),
	'RhythmAce': ('RhythmAce-0', (.16, .27, .95, .80), 0),
	'RolandCompurhythm8000': ('RolandCompurhythm8000-0', WHOLE, 0),
	'RolandJD990': ('RolandJD990-0', WHOLE, 0),
	'RolandMC202': ('RolandMC202-0', WHOLE, 0),
	'RolandMC303': ('RolandMC303-0', WHOLE, 24),
	'RolandMT32': ('RolandMT32-0', WHOLE, 24),
	'RolandR8': ('RolandR8-0', WHOLE, 4),
	'RolandS50': ('RolandS50-0', (0, .1, 1, .95), 0),
	'RolandSystem100': ('RolandSystem100-0', (.02, .12, .98, .76), 0),
	'RolandTR505': ('RolandTR505-0', (.05, .12, .96, .86), 0),
	'RolandTR606': ('RolandTR606-0', WHOLE, 0),
	'RolandTR707': ('RolandTR707-0', (.02, .06, .98, .96), 0),
	'RolandTR727': ('RolandTR727-0', (.075, .10, .775, .73), 0),
	'RolandTR808': ('RolandTR808-0', WHOLE, 28),
	'RolandTR909': ('RolandTR909-0', (.012, .01, .99, .95), 0),
	'SergeModular': ('SergeModular-0', (.2, .03, .95, .5), 0),
	'YamahaRY30': ('YamahaRY30-0', WHOLE, 0),
}
# The author, where the page's field holds a sentence instead of a name.
AUTHORS = {'AkaiMPC60': 'Kimi95', 'KorgPoly800': 'Fataltourist'}
# Twice the size of the picture on the card, for a high-density screen.
SIZE = (360, 220)
QUALITY = 72
OUT = pathlib.Path('src/devices/machines')
CLEAR = (255, 0, 255)


def cut(source: pathlib.Path, crop, tolerance: int) -> Image.Image:
	photo = Image.open(source).convert('RGBA')
	w, h = photo.size
	photo = photo.crop((round(crop[0] * w), round(crop[1] * h), round(crop[2] * w), round(crop[3] * h)))
	if tolerance:
		# The background is what a fill from the corners reaches.
		plain = photo.convert('RGB')
		for corner in ((0, 0), (photo.width - 1, 0), (0, photo.height - 1), (photo.width - 1, photo.height - 1)):
			ImageDraw.floodfill(plain, corner, CLEAR, thresh=tolerance * 3)
		mask = Image.new('L', photo.size, 255)
		mask.putdata([0 if pixel == CLEAR else 255 for pixel in plain.getdata()])
		photo.putalpha(mask)
	photo = photo.crop(photo.getchannel('A').getbbox())
	photo.thumbnail(SIZE, Image.LANCZOS)
	return photo


def main(downloads: pathlib.Path, found: dict) -> None:
	OUT.mkdir(parents=True, exist_ok=True)
	lines = []
	credits = []
	for bank, (name, crop, tolerance) in PHOTOS.items():
		source, number = name.rsplit('-', 1)
		if not (downloads / f'{name}.img').exists():
			print('no download for', bank)
			continue
		about = found[source][int(number)]
		cut(downloads / f'{name}.img', crop, tolerance).save(OUT / f'{bank}.webp', quality=QUALITY, method=6)
		author = AUTHORS.get(bank, ' '.join(about['artist'].split())).encode('ascii', 'ignore').decode().strip() or 'unknown author'
		credit = f"{author}, {about['lic']}, Wikimedia Commons".replace("'", '')
		lines.append((bank, credit))
		credits.append(f"{bank}.webp: {about['title'][5:]}\n  by {author}, {about['lic']}{' (' + about['licurl'] + ')' if about['licurl'] else ''}\n  {about['page']}")
	code = ['// The small photos of the machines, from Wikimedia Commons, with who took them. Written by scripts/machine-photos.py;', '// the pages and licenses are in CREDITS.txt.']
	code += [f"import {bank} from './{bank}.webp';" for bank, _ in lines]
	code += ['', 'export const MACHINE_PHOTOS: Readonly<Record<string, { readonly file: string; readonly credit: string }>> = {']
	code += [f"\t{bank}: {{ file: {bank}, credit: '{credit}' }}," for bank, credit in lines] + ['};', '']
	(OUT / 'photos.ts').write_text('\n'.join(code), encoding='ascii', newline='\n')
	head = ['Photos of drum machines and synths, src/devices/machines/*.webp', '', 'All from Wikimedia Commons (commons.wikimedia.org). Each was cropped to the machine, some had a plain background', 'taken away, and all were made small. A changed photo keeps the license of its original.', '']
	(OUT / 'CREDITS.txt').write_text('\n'.join(head + credits) + '\n', encoding='ascii', errors='ignore', newline='\n')
	print(len(lines), 'photos,', sum(f.stat().st_size for f in OUT.glob('*.webp')) // 1024, 'KB')


if __name__ == '__main__':
	main(pathlib.Path(sys.argv[1]), json.loads(pathlib.Path(sys.argv[2]).read_text(encoding='utf-8')))
