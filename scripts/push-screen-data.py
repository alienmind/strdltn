"""Makes the letters and the logo that a Push shows on its screen (src/shared/controlSurface/screen/), as text modules:
the screen is drawn without a canvas, in a thread of Node and in a page alike.

    python scripts/push-screen-data.py

letters.ts: the plain ASCII of our font (src/ui/fonts) in the sizes the screen uses, 4 bits of light per pixel.
logo.ts: the logo of doc/logo.jpg over the track colors, 960 x 160 pixels in the screen's own 16 bits, packed.
"""
import base64
import pathlib
import zlib

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'src/shared/controlSurface/screen'
WIDTH, HEIGHT = 960, 160
CHARS = ''.join(chr(c) for c in range(32, 127))
SIZES = {'small': (14, 'SemiBold'), 'label': (16, 'Regular'), 'value': (20, 'SemiBold'), 'large': (26, 'Regular')}
TRACKS = ['#f76b15', '#ffb224', '#e5484d', '#d6409f', '#46a758', '#12a594', '#0091ff', '#6e56cf']


def letters(size, weight):
	font = ImageFont.truetype(str(ROOT / f'src/ui/fonts/Inter-{weight}.ttf'), size)
	ascent, descent = font.getmetrics()
	height = ascent + descent
	widths, bits = [], []
	for char in CHARS:
		advance = max(1, round(font.getlength(char)))
		cell = Image.new('L', (advance, height))
		ImageDraw.Draw(cell).text((0, 0), char, font=font, fill=255)
		widths.append(advance)
		bits += [round(v * 15 / 255) for v in cell.tobytes()]
	if len(bits) % 2:
		bits.append(0)
	packed = bytes(bits[i] << 4 | bits[i + 1] for i in range(0, len(bits), 2))
	# The middle of a capital letter, where a line of text is centered.
	top, bottom = font.getbbox('H')[1], font.getbbox('H')[3]
	return height, (top + bottom) / 2, widths, base64.b64encode(zlib.compress(packed, 9)).decode()


def logo():
	art = Image.open(ROOT / 'doc/logo.jpg').convert('RGB')
	k = art.width / 2576
	art = art.crop([int(v * k) for v in (350, 575, 2250, 940)])
	high = 146
	art = art.resize((round(art.width * high / art.height), high), Image.LANCZOS)
	screen = Image.new('RGB', (WIDTH, HEIGHT))
	screen.paste(art, ((WIDTH - art.width) // 2, 2))
	draw = ImageDraw.Draw(screen)
	for i, color in enumerate(TRACKS):
		draw.rectangle([i * 120 + 2, 154, i * 120 + 117, 159], fill=color)
	raw = bytearray()
	data = screen.tobytes()
	for i in range(0, len(data), 3):
		r, g, b = data[i], data[i + 1], data[i + 2]
		v = (b >> 3) << 11 | (g >> 2) << 5 | r >> 3
		raw += bytes((v & 255, v >> 8))
	return base64.b64encode(zlib.compress(bytes(raw), 9)).decode()


OUT.mkdir(parents=True, exist_ok=True)
lines = ['// Made by scripts/push-screen-data.py from the font Inter (src/ui/fonts). Not to be changed by hand.', '',
	'/** Plain ASCII from the space on: the width of each letter, and its pixels by row, 4 bits each, packed with zlib. */',
	'export interface Letters {', '\theight: number;', '\t/** The middle of a capital, from the top. */', '\tmiddle: number;', '\twidths: readonly number[];', '\tpacked: string;', '}', '',
	"export type LetterSize = 'small' | 'label' | 'value' | 'large';", '', 'export const LETTERS: Record<LetterSize, Letters> = {']
for name, (size, weight) in SIZES.items():
	height, middle, widths, packed = letters(size, weight)
	lines += [f'\t{name}: {{', f'\t\theight: {height},', f'\t\tmiddle: {middle},', f'\t\twidths: {widths},', f"\t\tpacked: '{packed}',", '\t},']
lines += ['};', '']
(OUT / 'letters.ts').write_text('\n'.join(lines), encoding='ascii', newline='\n')
(OUT / 'logo.ts').write_text("// Made by scripts/push-screen-data.py from doc/logo.jpg. Not to be changed by hand.\n\n/** The whole screen in its 16 bits per pixel, packed with zlib. */\nexport const LOGO =\n\t'" + logo() + "';\n", encoding='ascii', newline='\n')
