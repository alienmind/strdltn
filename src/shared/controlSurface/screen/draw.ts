// Draws what a Push's screen shows (view.ts) and makes the bytes its display takes.
// The format is that of Ableton's "Push 2 MIDI and Display Interface Manual": 960 x 160 pixels of 16 bits, red in the
// low ones, each line filled up to 2048 bytes, and every byte XORed with a pattern of four. A Push 3 takes the same.
import { unzlibSync } from 'fflate';
import { fromBase64 } from '../../bytesJson.ts';
import { LOGO } from './logo.ts';
import type { LetterSize } from './letters.ts';
import { fitText, mixed, Raster, rgb, textWidth } from './raster.ts';
import { CURVE_CELLS, type ScreenCell, type ScreenName, type ScreenPage, type ScreenView } from './view.ts';

export const WIDTH = 960;
export const HEIGHT = 160;
const LINE_BYTES = 2048;
const MASK = [0xe7, 0xf3, 0xe7, 0xff] as const;
/** What goes before every picture. */
export const FRAME_HEADER = new Uint8Array([0xff, 0xcc, 0xaa, 0x88, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

const BACK = '#08090c';
const WELL = '#14161c';
const TEXT = '#ffffff';
const DIM = '#aab0bd';
const FAINT = '#5b616e';
/** The words in brackets of our name, as in the logo. */
const BRACKETS = '#43afcd';

const COLUMN = WIDTH / 8;
/** The knobs' arc: from 7:30 to 4:30. */
const START = 135;
const SWEEP = 270;

/** The height of a name over or under the controls. */
const NAME = 22;
const LOWER = 132;
/** The line with the level of a part, under its name. */
const LEVEL = { top: 156, height: 3, width: COLUMN - 12 };
/** In a cell, from the top: what it is, its value, and the middle of the arc; the middle of a value without an arc. */
const LABEL = 39;
const VALUE = 65;
const ARC = 107;
const MIDDLE = 78;

/** The color of a part as letters on black: the dark ones would not be read. */
const letters = (color: string) => mixed(color, TEXT, 0.3);

function isLight(hex: string): boolean {
	const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
	return 0.3 * r + 0.59 * g + 0.11 * b > 150;
}

/** The first of `sizes` that `text` fits in. */
const sizeFor = (text: string, width: number, ...sizes: LetterSize[]): LetterSize => sizes.find((size) => textWidth(text, size) <= width) ?? sizes.at(-1)!;

/** The picked one is a field of its color. */
function drawName(raster: Raster, { text, color, on, off }: ScreenName, left: number, top: number): void {
	const fill = off ? mixed(BACK, color, 0.35) : color;
	if (on) raster.box(left + 3, top, COLUMN - 6, NAME, fill, 3);
	raster.text(fitText(text, 'small', COLUMN - 14), left + COLUMN / 2, top + NAME / 2, 'small', on ? (isLight(fill) ? BACK : TEXT) : off ? FAINT : letters(color));
}

/** A tab: with a thin line under it while it is not the picked one. */
function drawTab(raster: Raster, name: ScreenName, left: number): void {
	drawName(raster, name, left, 1);
	if (!name.on) raster.box(left + 6, NAME + 1, COLUMN - 12, 1, mixed(BACK, name.color, 0.5));
}

/** The chosen name and the next ones, as a list. */
function drawChoice(raster: Raster, { value, color }: ScreenCell, next: readonly string[], x: number): void {
	raster.text(fitText(value, 'value', COLUMN - 8), x, VALUE, 'value', letters(color));
	next.forEach((name, i) => raster.text(fitText(name, 'label', COLUMN - 8), x, VALUE + 25 + i * 21, 'label', FAINT));
}

/** A word with a sign: filled while it is on. */
function drawSwitch(raster: Raster, { value, color, on }: ScreenCell, x: number): void {
	const left = x - (textWidth(value, 'value') + 20) / 2;
	raster.box(left, MIDDLE - 6, 12, 12, on ? color : FAINT, 6);
	if (!on) raster.box(left + 2, MIDDLE - 4, 8, 8, BACK, 4);
	raster.text(value, left + 20, MIDDLE, 'value', on ? letters(color) : FAINT, 'left');
}

function drawArc(raster: Raster, color: string, arc: readonly [number, number], x: number): void {
	const [from, to] = [START + arc[0] * SWEEP, START + arc[1] * SWEEP];
	raster.arc(x, ARC, 18, START, START + SWEEP, 4, mixed(BACK, color, 0.3));
	if (to - from > 0.5) raster.arc(x, ARC, 18, from, to, 4, color);
	// The mark is at the end that moves: the far one from the arc's start.
	const at = ((arc[0] > 0 && arc[1] <= 0.5 ? from : to) * Math.PI) / 180;
	raster.line(x + 9 * Math.cos(at), ARC + 9 * Math.sin(at), x + 18 * Math.cos(at), ARC + 18 * Math.sin(at), 3, TEXT);
}

function drawCell(raster: Raster, cell: ScreenCell, left: number): void {
	const x = left + COLUMN / 2;
	const { name, value, color, arc, held } = cell;
	raster.text(fitText(name, 'label', COLUMN - 8), x, LABEL, 'label', held ? TEXT : mixed(BACK, letters(color), 0.7));
	if (cell.next) return drawChoice(raster, cell, cell.next, x);
	if (cell.on !== undefined) return drawSwitch(raster, cell, x);
	const size = arc ? sizeFor(value, COLUMN - 4, 'large', 'value', 'label') : sizeFor(value, COLUMN - 8, 'value', 'label');
	raster.text(fitText(value, size, COLUMN - 6), x, arc ? VALUE : MIDDLE, size, arc ? (held ? TEXT : letters(color)) : FAINT);
	if (arc) drawArc(raster, color, arc, x);
}

function drawCurve(raster: Raster, { heights, color }: NonNullable<ScreenPage['curve']>): void {
	const box = { x: CURVE_CELLS * COLUMN + 6, y: 30, width: (8 - CURVE_CELLS) * COLUMN - 16, height: 96 };
	raster.box(box.x, box.y, box.width, box.height, WELL, 4);
	const [top, high] = [box.y + 8, box.height - 8];
	raster.under(box.x, top, box.width, high, heights, mixed(WELL, color, 0.35));
	const at = (i: number): [number, number] => [box.x + (i / (heights.length - 1)) * box.width, top + (1 - (heights[i] ?? 0)) * high];
	for (let i = 1; i < heights.length; i++) raster.line(...at(i - 1), ...at(i), 2.5, color);
}

/** What is between the names: a message, the marked entry of a menu, or the controls. */
function drawMiddle(raster: Raster, page: ScreenPage): void {
	const { message, big, hint } = page;
	if (message) {
		const size = sizeFor(message, WIDTH - 40, 'large', 'value', 'label');
		return raster.text(fitText(message, size, WIDTH - 40), 20, MIDDLE, size, TEXT, 'left');
	}
	if (hint) raster.text(fitText(hint, 'label', WIDTH - 40), WIDTH / 2, MIDDLE, 'label', DIM);
	if (big) {
		const size = sizeFor(big.title, WIDTH - 80, 'large', 'value');
		raster.text(fitText(big.title, size, WIDTH - 80), WIDTH / 2, MIDDLE - 14, size, TEXT);
		raster.text(fitText(big.line, 'label', WIDTH - 80), WIDTH / 2, MIDDLE + 18, 'label', DIM);
	}
	page.cells.forEach((cell, i) => cell && drawCell(raster, cell, i * COLUMN));
	if (page.curve) drawCurve(raster, page.curve);
	if (page.more?.left) raster.text('<', 5, MIDDLE, 'value', DIM);
	if (page.more?.right) raster.text('>', WIDTH - 5, MIDDLE, 'value', page.curve ? TEXT : DIM);
}

function drawPage(raster: Raster, page: ScreenPage): void {
	page.names.forEach((name, i) => name && drawTab(raster, name, i * COLUMN));
	page.lower.forEach((name, i) => name && drawName(raster, name, i * COLUMN, LOWER));
	if (page.title) raster.text(fitText(page.title, 'label', COLUMN * 6), WIDTH / 2, 1 + NAME / 2, 'label', TEXT);
	drawMiddle(raster, page);
}

/** A line in the middle, with its words in brackets in the color of the logo. */
function drawTitle(raster: Raster, title: string, middle: number): void {
	let left = (WIDTH - textWidth(title, 'value')) / 2;
	for (const piece of title.split(/(\[[^\]]*\])/)) {
		raster.text(piece, left, middle, 'value', piece.startsWith('[') ? BRACKETS : TEXT, 'left');
		left += textWidth(piece, 'value');
	}
}

/** A color in the display's 16 bits. */
const packed = (r: number, g: number, b: number) => ((b >> 3) << 11) | ((g >> 2) << 5) | (r >> 3);

function put(out: Uint8Array, at: number, value: number): void {
	out[at * 2] = value & 255;
	out[at * 2 + 1] = value >> 8;
}

/** The picture without the levels. */
function pixels(view: ScreenView): Uint8Array {
	if (view.kind === 'logo') return unzlibSync(fromBase64(LOGO));
	const raster = new Raster(WIDTH, HEIGHT);
	raster.box(0, 0, WIDTH, HEIGHT, BACK);
	if (view.kind === 'page') drawPage(raster, view);
	else {
		drawTitle(raster, view.title, 66);
		raster.text(fitText(view.line, 'label', WIDTH - 40), WIDTH / 2, 98, 'label', DIM);
	}
	const out = new Uint8Array(WIDTH * HEIGHT * 2);
	for (let i = 0; i < WIDTH * HEIGHT; i++) put(out, i, packed(raster.px[i * 3]!, raster.px[i * 3 + 1]!, raster.px[i * 3 + 2]!));
	return out;
}

function paintLevels(out: Uint8Array, { lower, levels }: ScreenPage): void {
	levels?.forEach((level, column) => {
		const name = lower[column];
		if (!name) return;
		const [dark, bright] = [mixed(BACK, name.color, 0.25), name.off ? FAINT : name.color].map((hex) => packed(...rgb(hex))) as [number, number];
		for (let x = 0; x < LEVEL.width; x++) {
			const value = x < level * LEVEL.width ? bright : dark;
			for (let y = 0; y < LEVEL.height; y++) put(out, (LEVEL.top + y) * WIDTH + column * COLUMN + 6 + x, value);
		}
	});
}

/** Lines of the picture, from one to before another. */
type Lines = readonly [from: number, to: number];

/**
 * Draws one picture after the other. The levels move 20 times a second and a picture takes some milliseconds, so while nothing
 * else changed only their lines are done again.
 */
export class ScreenPainter {
	private drawn?: { key: string; px: Uint8Array };
	private readonly rgba = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255);
	private readonly usb = new Uint8Array(HEIGHT * LINE_BYTES);
	/** The picture each of the two has, but for its levels. */
	private readonly has: { rgba?: string; usb?: string } = {};

	/** The lines that are not those of the last picture in `into`. */
	private draw(view: ScreenView, into: 'rgba' | 'usb'): { px: Uint8Array; lines: Lines } {
		const page = view.kind === 'page' ? view : undefined;
		const key = JSON.stringify(page?.levels ? { ...page, levels: [] } : view);
		if (this.drawn?.key !== key) this.drawn = { key, px: pixels(view) };
		const { px } = this.drawn;
		if (page) paintLevels(px, page);
		const same = this.has[into] === key;
		this.has[into] = key;
		return { px, lines: same ? [LEVEL.top, LEVEL.top + LEVEL.height] : [0, HEIGHT] };
	}

	/** For a page: red, green, blue and opaque, with the few shades the display has. The next call changes it. */
	image(view: ScreenView): Uint8ClampedArray<ArrayBuffer> {
		const { px, lines } = this.draw(view, 'rgba');
		for (let i = lines[0] * WIDTH; i < lines[1] * WIDTH; i++) {
			const value = (px[i * 2] ?? 0) | ((px[i * 2 + 1] ?? 0) << 8);
			this.rgba[i * 4] = ((value & 31) * 255) / 31;
			this.rgba[i * 4 + 1] = (((value >> 5) & 63) * 255) / 63;
			this.rgba[i * 4 + 2] = ((value >> 11) * 255) / 31;
		}
		return this.rgba;
	}

	/** As the display takes it, after `FRAME_HEADER`. A copy: the last one can still be on its way. */
	frame(view: ScreenView): Uint8Array {
		const { px, lines } = this.draw(view, 'usb');
		for (let y = lines[0]; y < lines[1]; y++) {
			const start = y * LINE_BYTES;
			this.usb.fill(0, start, start + LINE_BYTES);
			this.usb.set(px.subarray(y * WIDTH * 2, (y + 1) * WIDTH * 2), start);
			for (let i = start; i < start + LINE_BYTES; i++) this.usb[i] = this.usb[i]! ^ MASK[i & 3]!;
		}
		return this.usb.slice();
	}
}
