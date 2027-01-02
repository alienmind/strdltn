// A small picture drawn in memory, without a canvas: Node has none, and the screen of a Push is drawn in a thread of
// Node as in a page. Every shape is drawn by how much of each pixel it covers, so its edges are smooth.
import { unzlibSync } from 'fflate';
import { fromBase64 } from '../../bytesJson.ts';
import { LETTERS, type LetterSize } from './letters.ts';

type Rgb = readonly [number, number, number];

const colors = new Map<string, Rgb>();

export function rgb(hex: string): Rgb {
	let color = colors.get(hex);
	if (!color) {
		const value = Number.parseInt(hex.slice(1), 16);
		colors.set(hex, (color = [value >> 16, (value >> 8) & 255, value & 255]));
	}
	return color;
}

/** `hex` with `share` (0 to 1) of `over` in it. */
export function mixed(hex: string, over: string, share: number): string {
	const [a, b] = [rgb(hex), rgb(over)];
	return `#${a.map((v, i) => Math.round(v + ((b[i] ?? 0) - v) * share).toString(16).padStart(2, '0')).join('')}`;
}

const letterPixels = new Map<LetterSize, Uint8Array>();

function pixelsOf(size: LetterSize): Uint8Array {
	let pixels = letterPixels.get(size);
	if (!pixels) letterPixels.set(size, (pixels = unzlibSync(fromBase64(LETTERS[size].packed))));
	return pixels;
}

/** The place of a character in the letters, a question mark for one they do not have. */
function letterIndex(char: string): number {
	const at = char.charCodeAt(0) - 32;
	return char.length === 1 && at >= 0 && at < 95 ? at : '?'.charCodeAt(0) - 32;
}

export function textWidth(text: string, size: LetterSize): number {
	return [...text].reduce((sum, char) => sum + (LETTERS[size].widths[letterIndex(char)] ?? 0), 0);
}

/** `text` cut to `width` pixels, with dots where something was cut. */
export function fitText(text: string, size: LetterSize, width: number): string {
	if (textWidth(text, size) <= width) return text;
	const chars = [...text];
	while (chars.length && textWidth(`${chars.join('')}..`, size) > width) chars.pop();
	return `${chars.join('').trimEnd()}..`;
}

export class Raster {
	readonly width: number;
	readonly height: number;
	/** Red, green and blue of each pixel, row by row. */
	readonly px: Uint8Array;

	constructor(width: number, height: number) {
		this.width = width;
		this.height = height;
		this.px = new Uint8Array(width * height * 3);
	}

	/** `cover`: how much of the pixel the color takes, 0 to 1. */
	private dot(x: number, y: number, color: Rgb, cover: number): void {
		if (cover <= 0 || x < 0 || y < 0 || x >= this.width || y >= this.height) return;
		const at = (y * this.width + x) * 3;
		const share = Math.min(1, cover);
		for (let i = 0; i < 3; i++) this.px[at + i] = Math.round(this.px[at + i]! + (color[i]! - this.px[at + i]!) * share);
	}

	/** Every pixel of a box, with the cover `of` says for its middle. */
	private shade(box: readonly [x0: number, y0: number, x1: number, y1: number], hex: string, of: (x: number, y: number) => number): void {
		const color = rgb(hex);
		const [x0, y0] = [Math.max(0, Math.floor(box[0])), Math.max(0, Math.floor(box[1]))];
		const [x1, y1] = [Math.min(this.width, Math.ceil(box[2])), Math.min(this.height, Math.ceil(box[3]))];
		for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.dot(x, y, color, of(x + 0.5, y + 0.5));
	}

	/** A box with round corners. */
	box(x: number, y: number, width: number, height: number, hex: string, radius = 0): void {
		const [cx, cy, hw, hh] = [x + width / 2, y + height / 2, width / 2 - radius, height / 2 - radius];
		this.shade([x, y, x + width, y + height], hex, (px, py) => {
			const [dx, dy] = [Math.max(0, Math.abs(px - cx) - hw), Math.max(0, Math.abs(py - cy) - hh)];
			return radius ? radius + 0.5 - Math.hypot(dx, dy) : 1;
		});
	}

	line(x0: number, y0: number, x1: number, y1: number, thick: number, hex: string): void {
		const [dx, dy, r] = [x1 - x0, y1 - y0, thick / 2];
		const length = dx * dx + dy * dy;
		this.shade([Math.min(x0, x1) - r - 1, Math.min(y0, y1) - r - 1, Math.max(x0, x1) + r + 1, Math.max(y0, y1) + r + 1], hex, (px, py) => {
			const t = length ? Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / length)) : 0;
			return r + 0.5 - Math.hypot(px - x0 - t * dx, py - y0 - t * dy);
		});
	}

	/** A piece of a ring, from one angle to a larger one, in degrees to the right from the east, as the knobs' arcs. */
	arc(cx: number, cy: number, radius: number, from: number, to: number, thick: number, hex: string): void {
		const reach = radius + thick / 2 + 1;
		this.shade([cx - reach, cy - reach, cx + reach, cy + reach], hex, (px, py) => {
			const [dx, dy] = [px - cx, py - cy];
			const angle = ((((Math.atan2(dy, dx) * 180) / Math.PI - from) % 360) + 360) % 360;
			return angle <= to - from ? thick / 2 + 0.5 - Math.abs(Math.hypot(dx, dy) - radius) : 0;
		});
	}

	/** The area under a curve: `heights` (0 to 1) evenly over the width of the box. */
	under(x: number, y: number, width: number, height: number, heights: readonly number[], hex: string): void {
		const last = heights.length - 1;
		this.shade([x, y, x + width, y + height], hex, (px, py) => {
			const at = Math.max(0, Math.min(last, ((px - x) / width) * last));
			const [a, b] = [heights[Math.floor(at)] ?? 0, heights[Math.ceil(at)] ?? 0];
			return py + 0.5 - (y + height - (a + (b - a) * (at % 1)) * height);
		});
	}

	/** One line of text, centered on `x` or starting there. */
	text(text: string, x: number, middle: number, size: LetterSize, hex: string, align: 'center' | 'left' = 'center'): void {
		const { widths, height, middle: capital } = LETTERS[size];
		const pixels = pixelsOf(size);
		const color = rgb(hex);
		const top = Math.round(middle - capital);
		let left = Math.round(align === 'center' ? x - textWidth(text, size) / 2 : x);
		for (const char of text) {
			const index = letterIndex(char);
			const width = widths[index] ?? 0;
			const from = widths.slice(0, index).reduce((sum, w) => sum + w, 0) * height;
			for (let at = 0; at < width * height; at++) {
				const pair = pixels[(from + at) >> 1] ?? 0;
				this.dot(left + (at % width), top + Math.floor(at / width), color, ((from + at) % 2 ? pair & 15 : pair >> 4) / 15);
			}
			left += width;
		}
	}
}
