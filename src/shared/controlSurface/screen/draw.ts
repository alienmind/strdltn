// Draws what a Push's screen shows (view.ts) and makes the bytes its display takes.
// The format is that of Ableton's "Push 2 MIDI and Display Interface Manual": 960 x 160 pixels of 16 bits, red in the
// low ones, each line filled up to 2048 bytes, and every byte XORed with a pattern of four. A Push 3 takes the same.
import { unzlibSync } from 'fflate';
import { fromBase64 } from '../../bytesJson.ts';
import { LOGO } from './logo.ts';
import { fitText, mixed, Raster, textWidth } from './raster.ts';
import { CURVE_CELLS, type ScreenCell, type ScreenName, type ScreenPage, type ScreenView } from './view.ts';

export const WIDTH = 960;
export const HEIGHT = 160;
const LINE_BYTES = 2048;
const MASK = [0xe7, 0xf3, 0xe7, 0xff] as const;
/** What goes before every picture. */
export const FRAME_HEADER = new Uint8Array([0xff, 0xcc, 0xaa, 0x88, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

const BACK = '#08090c';
const WELL = '#14161c';
const TAB = '#1b1e26';
const TRACK = '#343945';
const TEXT = '#ffffff';
const DIM = '#aab0bd';
const FAINT = '#6a7180';
/** The words in brackets of our name, as in the logo. */
const BRACKETS = '#43afcd';

const COLUMN = WIDTH / 8;
/** The knobs' arc: from 7:30 to 4:30. */
const START = 135;
const SWEEP = 270;

/** The top of the names over the controls and of those under them, and the middle of the knobs. */
const UPPER = 2;
const LOWER = 134;
const KNOB = 74;

function drawName(raster: Raster, { text, color, on, off }: ScreenName, left: number, top: number): void {
	const fill = !on ? TAB : off ? mixed(BACK, color, 0.35) : color;
	raster.box(left + 3, top, COLUMN - 6, 24, fill, 4);
	const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => Number.parseInt(fill.slice(i, i + 2), 16));
	const light = 0.3 * r + 0.59 * g + 0.11 * b > 150;
	raster.text(fitText(text, 'small', COLUMN - 14), left + COLUMN / 2, top + 12, 'small', on ? (light ? '#101216' : TEXT) : off ? FAINT : DIM);
}

function drawCell(raster: Raster, { name, value, color, arc, held }: ScreenCell, left: number): void {
	const x = left + COLUMN / 2;
	if (held) raster.box(left + 3, 29, COLUMN - 6, 102, WELL, 4);
	raster.text(fitText(name, 'label', COLUMN - 8), x, 39, 'label', held ? TEXT : DIM);
	if (arc) {
		const [from, to] = arc.map((share) => START + share * SWEEP) as [number, number];
		raster.arc(x, KNOB, 22, START, START + SWEEP, 6, TRACK);
		if (to - from > 0.5) raster.arc(x, KNOB, 22, from, to, 6, color);
		// The needle is at the end that moves: the far one from the arc's start.
		const at = ((arc[0] > 0 && arc[1] <= 0.5 ? from : to) * Math.PI) / 180;
		raster.line(x, KNOB, x + 15 * Math.cos(at), KNOB + 15 * Math.sin(at), 3, TEXT);
	}
	raster.text(fitText(value, 'value', COLUMN - 6), x, arc ? 116 : 80, 'value', arc ? TEXT : FAINT);
}

function drawPage(raster: Raster, page: ScreenPage): void {
	page.names.forEach((name, i) => name && drawName(raster, name, i * COLUMN, UPPER));
	page.lower.forEach((name, i) => name && drawName(raster, name, i * COLUMN, LOWER));
	if (page.title) raster.text(fitText(page.title, 'label', COLUMN * 6), WIDTH / 2, UPPER + 12, 'label', TEXT);
	if (page.hint) raster.text(fitText(page.hint, 'label', WIDTH - 40), WIDTH / 2, KNOB, 'label', DIM);
	if (page.big) {
		raster.text(fitText(page.big.title, 'value', WIDTH - 80), WIDTH / 2, KNOB - 12, 'value', TEXT);
		raster.text(fitText(page.big.line, 'label', WIDTH - 80), WIDTH / 2, KNOB + 18, 'label', DIM);
	}
	page.cells.forEach((cell, i) => cell && drawCell(raster, cell, i * COLUMN));
	if (page.curve) {
		const { heights, color } = page.curve;
		const box = { x: CURVE_CELLS * COLUMN + 6, y: 32, width: (8 - CURVE_CELLS) * COLUMN - 16, height: 96 };
		raster.box(box.x, box.y, box.width, box.height, WELL, 4);
		const [top, high] = [box.y + 8, box.height - 8];
		raster.under(box.x, top, box.width, high, heights, mixed(WELL, color, 0.35));
		const at = (i: number): [number, number] => [box.x + (i / (heights.length - 1)) * box.width, top + (1 - (heights[i] ?? 0)) * high];
		for (let i = 1; i < heights.length; i++) raster.line(...at(i - 1), ...at(i), 2.5, color);
	}
	if (page.more?.left) raster.text('<', 5, KNOB, 'value', DIM);
	if (page.more?.right) raster.text('>', WIDTH - 5, KNOB, 'value', page.curve ? TEXT : DIM);
}

/** A line in the middle, with its words in brackets in the color of the logo. */
function drawTitle(raster: Raster, title: string, middle: number): void {
	let left = (WIDTH - textWidth(title, 'value')) / 2;
	for (const piece of title.split(/(\[[^\]]*\])/)) {
		raster.text(piece, left, middle, 'value', piece.startsWith('[') ? BRACKETS : TEXT, 'left');
		left += textWidth(piece, 'value');
	}
}

/** The pixels in the display's 16 bits. */
function pixels(view: ScreenView): Uint8Array {
	if (view.kind === 'logo') return unzlibSync(fromBase64(LOGO));
	const raster = new Raster(WIDTH, HEIGHT);
	raster.box(0, 0, WIDTH, HEIGHT, BACK);
	if (view.kind === 'page') drawPage(raster, view);
	else {
		drawTitle(raster, view.title, 66);
		raster.text(view.line, WIDTH / 2, 98, 'label', DIM);
	}
	const out = new Uint8Array(WIDTH * HEIGHT * 2);
	for (let i = 0; i < WIDTH * HEIGHT; i++) {
		const [r, g, b] = [raster.px[i * 3]!, raster.px[i * 3 + 1]!, raster.px[i * 3 + 2]!];
		const value = ((b >> 3) << 11) | ((g >> 2) << 5) | (r >> 3);
		out[i * 2] = value & 255;
		out[i * 2 + 1] = value >> 8;
	}
	return out;
}

/** The same picture for a page: red, green, blue and opaque, with the few shades the display has. */
export function screenImage(view: ScreenView): Uint8ClampedArray<ArrayBuffer> {
	const from = pixels(view);
	const out = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
	for (let i = 0; i < WIDTH * HEIGHT; i++) {
		const value = (from[i * 2] ?? 0) | ((from[i * 2 + 1] ?? 0) << 8);
		out[i * 4] = ((value & 31) * 255) / 31;
		out[i * 4 + 1] = (((value >> 5) & 63) * 255) / 63;
		out[i * 4 + 2] = ((value >> 11) * 255) / 31;
		out[i * 4 + 3] = 255;
	}
	return out;
}

/** One picture as the display takes it, after `FRAME_HEADER`. */
export function screenFrame(view: ScreenView): Uint8Array {
	const lines = pixels(view);
	const frame = new Uint8Array(HEIGHT * LINE_BYTES);
	for (let y = 0; y < HEIGHT; y++) frame.set(lines.subarray(y * WIDTH * 2, (y + 1) * WIDTH * 2), y * LINE_BYTES);
	for (let i = 0; i < frame.length; i++) frame[i] = frame[i]! ^ MASK[i & 3]!;
	return frame;
}
