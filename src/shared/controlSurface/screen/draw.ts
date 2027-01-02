// Draws what a Push's screen shows (view.ts) and makes the bytes its display takes.
// The format is that of Ableton's "Push 2 MIDI and Display Interface Manual": 960 x 160 pixels of 16 bits, red in the
// low ones, each line filled up to 2048 bytes, and every byte XORed with a pattern of four. A Push 3 takes the same.
import { unzlibSync } from 'fflate';
import { fromBase64 } from '../../bytesJson.ts';
import { LOGO } from './logo.ts';
import { fitText, mixed, Raster } from './raster.ts';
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

const COLUMN = WIDTH / 8;
/** The knobs' arc: from 7:30 to 4:30. */
const START = 135;
const SWEEP = 270;

function drawName(raster: Raster, { text, color, on, off }: ScreenName, left: number): void {
	const fill = !on ? TAB : off ? mixed(BACK, color, 0.35) : color;
	raster.box(left + 3, 2, COLUMN - 6, 24, fill, 4);
	const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => Number.parseInt(fill.slice(i, i + 2), 16));
	const light = 0.3 * r + 0.59 * g + 0.11 * b > 150;
	raster.text(fitText(text, 'small', COLUMN - 14), left + COLUMN / 2, 14, 'small', on ? (light ? '#101216' : TEXT) : off ? FAINT : DIM);
}

function drawCell(raster: Raster, { name, value, color, arc }: ScreenCell, left: number): void {
	const x = left + COLUMN / 2;
	raster.text(fitText(name, 'label', COLUMN - 8), x, 42, 'label', DIM);
	if (arc) {
		const [from, to] = arc.map((share) => START + share * SWEEP) as [number, number];
		raster.arc(x, 85, 24, START, START + SWEEP, 6, TRACK);
		if (to - from > 0.5) raster.arc(x, 85, 24, from, to, 6, color);
		// The needle is at the end that moves: the far one from the arc's start.
		const at = ((arc[0] > 0 && arc[1] <= 0.5 ? from : to) * Math.PI) / 180;
		raster.line(x, 85, x + 16 * Math.cos(at), 85 + 16 * Math.sin(at), 3, TEXT);
	}
	raster.text(fitText(value, 'value', COLUMN - 6), x, arc ? 136 : 90, 'value', arc ? TEXT : FAINT);
}

function drawPage(raster: Raster, page: ScreenPage): void {
	page.names.forEach((name, i) => name && drawName(raster, name, i * COLUMN));
	page.cells.forEach((cell, i) => cell && drawCell(raster, cell, i * COLUMN));
	if (page.curve) {
		const { heights, color } = page.curve;
		const box = { x: CURVE_CELLS * COLUMN + 6, y: 36, width: (8 - CURVE_CELLS) * COLUMN - 16, height: 114 };
		raster.box(box.x, box.y, box.width, box.height, WELL, 4);
		const [top, high] = [box.y + 8, box.height - 8];
		raster.under(box.x, top, box.width, high, heights, mixed(WELL, color, 0.35));
		const at = (i: number): [number, number] => [box.x + (i / (heights.length - 1)) * box.width, top + (1 - (heights[i] ?? 0)) * high];
		for (let i = 1; i < heights.length; i++) raster.line(...at(i - 1), ...at(i), 2.5, color);
	}
	if (page.more?.left) raster.text('<', 5, 85, 'value', DIM);
	if (page.more?.right) raster.text('>', WIDTH - 5, 85, 'value', page.curve ? TEXT : DIM);
}

/** The pixels in the display's 16 bits. */
function pixels(view: ScreenView): Uint8Array {
	if (view.kind === 'logo') return unzlibSync(fromBase64(LOGO));
	const raster = new Raster(WIDTH, HEIGHT);
	raster.box(0, 0, WIDTH, HEIGHT, BACK);
	if (view.kind === 'page') drawPage(raster, view);
	else {
		raster.text(view.title, WIDTH / 2, 66, 'value', TEXT);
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

/** One picture as the display takes it, after `FRAME_HEADER`. */
export function screenFrame(view: ScreenView): Uint8Array {
	const lines = pixels(view);
	const frame = new Uint8Array(HEIGHT * LINE_BYTES);
	for (let y = 0; y < HEIGHT; y++) frame.set(lines.subarray(y * WIDTH * 2, (y + 1) * WIDTH * 2), y * LINE_BYTES);
	for (let i = 0; i < frame.length; i++) frame[i] = frame[i]! ^ MASK[i & 3]!;
	return frame;
}
