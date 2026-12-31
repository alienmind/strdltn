"""Makes the small photos of the drum machines on the Drum Rack card (src/ui/machines/) from photos of Wikimedia
Commons: cuts the machine out of its background, tones a bright case down for the dark card, and shrinks it. Also writes photos.ts beside them and
the list of authors and licenses in CREDITS.txt.

    python scripts/machine-photos.py <folder with the downloads> <found.json>

`found.json` holds, per bank, the list of files found with their title, author, license and page; the downloads are
`<bank>-<n>.img`. PHOTOS says which of them we use.
"""
import json
import pathlib
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageStat

# bank: (download, cut). A cut is the outline of the machine, as shares of the photo; or how far a color may be from the
# corner's to be the background.
FULL = ((0, 0), (1, 0), (1, 1), (0, 1))
PHOTOS = {
	'AkaiMPC60': ('AkaiMPC60-0', 28),
	'AlesisSR16': ('AlesisSR16-0', ((.085, .163), (.655, .163), (.683, .20), (.683, .72), (.665, .762), (.08, .762), (.063, .72), (.063, .20))),
	'CasioSK1': ('CasioSK1-0', ((0, .19), (.07, .205), (.42, .325), (.68, .385), (.895, .465), (.885, 1), (.44, 1), (0, .79))),
	'CasioVL1': ('CasioVL1-0', 28),
	'DoepferMS404': ('DoepferMS404-0', ((.009, .387), (.988, .385), (.988, .613), (.009, .613))),
	'EmuDrumulator': ('EmuDrumulator-0', 0),
	'EmuModular': ('EmuModular-0', ((.02, .20), (.95, .20), (.95, .72), (.02, .72))),
	'KorgM1': ('KorgM1-0', 0),
	'KorgMinipops': ('KorgMinipops-1', ((.275, .145), (.72, .145), (.855, .46), (.922, .80), (.92, .89), (.75, .90), (.745, .92), (.12, .92), (.118, .885), (.03, .87), (.105, .465))),
	'KorgPoly800': ('KorgPoly800-0', 28),
	'Linn9000': ('Linn9000-0', 24),
	'LinnDrum': ('LinnDrum-0', 24),
	'LinnLM1': ('LinnLM1-0', ((.205, .018), (.80, .018), (.945, .40), (.99, .965), (.98, .98), (.015, .98), (.012, .965), (.055, .40))),
	'LinnLM2': ('LinnDrum-0', 24),
	'MPC1000': ('MPC1000-1', ((.03, .05), (.97, .05), (.97, .97), (.03, .97))),
	'MoogConcertMateMG1': ('MoogConcertMateMG1-0', ((.03, .03), (.97, .03), (.972, .45), (.985, .46), (.985, .925), (.03, .915))),
	'OberheimDMX': ('OberheimDMX-0', ((.09, .045), (.89, .06), (.968, .955), (.02, .95))),
	'RolandCompurhythm8000': ('RolandCompurhythm8000-0', ((.055, .13), (.96, .13), (.982, .84), (.97, .865), (.035, .865), (.022, .84))),
	'RolandJD990': ('RolandJD990-0', FULL),
	'RolandMC202': ('RolandMC202-0', FULL),
	'RolandMC303': ('RolandMC303-0', 24),
	'RolandMT32': ('RolandMT32-0', ((.364, .206), (.962, .335), (.945, .48), (.805, .873), (.062, .567), (.085, .405))),
	'RolandR8': ('RolandR8-0', 4),
	'RolandS50': ('RolandS50-0', ((.03, .07), (.975, .07), (.978, .88), (.03, .88))),
	'RolandSystem100': ('RolandSystem100-0', ((.127, .176), (.86, .178), (.86, .40), (.924, .653), (.90, .675), (.10, .675), (.08, .655), (.125, .375))),
	'RolandTR505': ('RolandTR505-0', ((.061, .168), (.944, .170), (.941, .840), (.064, .832))),
	'RolandTR606': ('RolandTR606-0', ((.008, 0), (.99, 0), (.985, .93), (.975, .975), (.02, .975), (.008, .93))),
	'RolandTR707': ('RolandTR707-0', ((.02, .04), (.978, .035), (.955, .972), (.022, .955))),
	'RolandTR727': ('RolandTR727-0', ((.150, .098), (.812, .108), (.873, .725), (.089, .735))),
	'RolandTR808': ('RolandTR808-0', 28),
	'RolandTR909': ('RolandTR909-0', ((.03, 0), (.975, 0), (.985, .94), (.015, .94))),
	'SergeModular': ('SergeModular-0', ((.25, .08), (.80, .07), (.885, .25), (.89, .50), (.27, .60), (.24, .30))),
	'YamahaRY30': ('YamahaRY30-0', ((.08, .036), (.93, .036), (.948, .06), (.984, .93), (.965, .965), (.035, .965), (.018, .93), (.062, .06))),
}
# The author, where the page's field holds a sentence instead of a name.
AUTHORS = {'AkaiMPC60': 'Kimi95', 'KorgPoly800': 'Fataltourist'}
# Twice the size of the picture on the card, for a high-density screen.
SIZE = (360, 220)
QUALITY = 72
OUT = pathlib.Path('src/ui/machines')
CLEAR = (255, 0, 255)
# The mean brightness of a machine on the dark card, at most, and the least a photo is dimmed to.
BRIGHT, DIMMEST = 118, .6
# Corners of an outline are rounded by this share of the photo's width.
ROUND = .012


def outline(size, points) -> Image.Image:
	"""The mask of an outline, with round corners and smooth edges."""
	big = 4
	w, h = size[0] * big, size[1] * big
	# With air around the photo, so a machine that fills it has corners too.
	air = round(4 * ROUND * w)
	mask = Image.new('L', (w + 2 * air, h + 2 * air), 0)
	ImageDraw.Draw(mask).polygon([(air + x * w, air + y * h) for x, y in points], fill=255)
	# A blur and a threshold take the points off the corners.
	soft = mask.filter(ImageFilter.GaussianBlur(ROUND * w)).point(lambda v: 255 if v > 127 else 0)
	return soft.crop((air, air, air + w, air + h)).resize(size, Image.LANCZOS)


def around(photo: Image.Image, tolerance: int) -> Image.Image:
	"""The mask of a machine on a plain background: what a fill from the corners does not reach, less its pale rim."""
	plain = photo.convert('RGB')
	for corner in ((0, 0), (photo.width - 1, 0), (0, photo.height - 1), (photo.width - 1, photo.height - 1)):
		ImageDraw.floodfill(plain, corner, CLEAR, thresh=tolerance * 3)
	mask = Image.new('L', photo.size, 255)
	mask.putdata([0 if pixel == CLEAR else 255 for pixel in plain.getdata()])
	return mask.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(.8))


def cut(source: pathlib.Path, how) -> Image.Image:
	photo = Image.open(source).convert('RGBA')
	own = photo.getchannel('A')
	mask = own if how == 0 else around(photo, how) if isinstance(how, int) else outline(photo.size, how)
	bright = ImageStat.Stat(photo.convert('L'), mask.point(lambda v: 255 if v > 127 else 0)).mean[0]
	dim = max(DIMMEST, min(1, BRIGHT / bright))
	photo = photo.convert('RGB').point(lambda v: round(v * dim)).convert('RGBA')
	photo.putalpha(mask)
	photo = photo.crop(mask.getbbox())
	photo.thumbnail(SIZE, Image.LANCZOS)
	return photo


def main(downloads: pathlib.Path, found: dict) -> None:
	OUT.mkdir(parents=True, exist_ok=True)
	lines = []
	credits = []
	for bank, (name, how) in PHOTOS.items():
		source, number = name.rsplit('-', 1)
		if not (downloads / f'{name}.img').exists():
			print('no download for', bank)
			continue
		about = found[source][int(number)]
		cut(downloads / f'{name}.img', how).save(OUT / f'{bank}.webp', quality=QUALITY, method=6)
		author = AUTHORS.get(bank, ' '.join(about['artist'].split())).encode('ascii', 'ignore').decode().strip() or 'unknown author'
		credit = f"{author}, {about['lic']}, Wikimedia Commons".replace("'", '')
		lines.append((bank, credit))
		credits.append(f"{bank}.webp: {about['title'][5:]}\n  by {author}, {about['lic']}{' (' + about['licurl'] + ')' if about['licurl'] else ''}\n  {about['page']}")
	code = ['// Who took the small photos of the machines, all from Wikimedia Commons; the photos are in photos.css. Written by', '// scripts/machine-photos.py; the pages and licenses are in CREDITS.txt.']
	code += ['export const PHOTO_CREDITS: Readonly<Record<string, string>> = {'] + [f"\t{bank}: '{credit}'," for bank, credit in lines] + ['};', '']
	(OUT / 'photos.ts').write_text('\n'.join(code), encoding='ascii', newline='\n')
	styles = ['/* The small photos of the machines, files beside the CSS of the views. Written by scripts/machine-photos.py. */']
	styles += [f".machine-photo[data-photo='{bank}'] {{ background-image: url(./{bank}.webp); }}" for bank, _ in lines] + ['']
	(OUT / 'photos.css').write_text('\n'.join(styles), encoding='ascii', newline='\n')
	head = ['Photos of drum machines and synths, src/ui/machines/*.webp', '', 'All from Wikimedia Commons (commons.wikimedia.org). Each was cut out of its background, the bright ones were', 'made darker, and all were made small. A changed photo keeps the license of its original.', '']
	(OUT / 'CREDITS.txt').write_text('\n'.join(head + credits) + '\n', encoding='ascii', errors='ignore', newline='\n')
	print(len(lines), 'photos,', sum(f.stat().st_size for f in OUT.glob('*.webp')) // 1024, 'KB')


if __name__ == '__main__':
	main(pathlib.Path(sys.argv[1]), json.loads(pathlib.Path(sys.argv[2]).read_text(encoding='utf-8')))
