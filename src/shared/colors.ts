// Track colors (`// @color <name>` or `// @color #rrggbb`) shared across Mixer, Editor gutter, and Devices.
// Colors stay fixed across light/dark/high-contrast themes so tracks are recognized at a glance.
import { must } from './must.ts';
import { findTagComment, tagCommentEdit, tagLine } from './tagComment.ts';

export interface TrackColor {
	name: string;
	hex: string;
}

/** Curated Ableton-inspired 14-color track palette. */
export const TRACK_PALETTE: readonly TrackColor[] = [
	{ name: 'coral', hex: '#ff6b6b' },
	{ name: 'orange', hex: '#f08c2e' },
	{ name: 'amber', hex: '#e5a00d' },
	{ name: 'yellow', hex: '#d8c036' },
	{ name: 'lime', hex: '#8bc34a' },
	{ name: 'green', hex: '#3fb950' },
	{ name: 'teal', hex: '#2ec4b6' },
	{ name: 'cyan', hex: '#39c5cf' },
	{ name: 'sky', hex: '#3794ff' },
	{ name: 'blue', hex: '#5c7cfa' },
	{ name: 'indigo', hex: '#846cf0' },
	{ name: 'purple', hex: '#b180d7' },
	{ name: 'magenta', hex: '#e056b0' },
	{ name: 'rose', hex: '#f27298' },
] as const;

const BY_NAME = new Map<string, string>(TRACK_PALETTE.map((c) => [c.name, c.hex]));
const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Resolves a palette name (case-insensitive) or `#rrggbb` / `#rgb` value to its hex color. */
export function resolveTrackColor(raw: string | undefined): { name?: string; hex: string } | undefined {
	if (!raw) return undefined;
	const clean = raw.trim().toLowerCase();
	const named = BY_NAME.get(clean);
	if (named) return { name: clean, hex: named };
	if (HEX_RE.test(clean)) {
		const hex =
			clean.length === 4
				? `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`
				: clean;
		const matched = TRACK_PALETTE.find((c) => c.hex.toLowerCase() === hex);
		return { name: matched?.name, hex };
	}
	return undefined;
}

/** Returns the first palette color whose hex is not in `usedHexes` (or cycles when all 14 are used). */
export function nextUnusedColor(usedHexes: Iterable<string>, fallbackIndex = 0): TrackColor {
	const used = new Set([...usedHexes].map((h) => h.toLowerCase()));
	const free = TRACK_PALETTE.find((c) => !used.has(c.hex.toLowerCase()));
	return free ?? must(TRACK_PALETTE[fallbackIndex % TRACK_PALETTE.length], `palette color ${fallbackIndex}`);
}

export interface ColorCommentMatch {
	raw: string;
	name?: string;
	hex: string;
	/** Start offset of the `// @color ...` line in `\n`-normalized `code`. */
	lineFrom: number;
	/** End offset of the line (excluding the trailing `\n`). */
	lineTo: number;
}

/**
 * Finds a `// @color <value>` comment linked to the chain starting at `statementStart`.
 * Other `//` comment lines may sit between them; an empty line or code line breaks the link.
 */
export function findColorComment(code: string, statementStart: number): ColorCommentMatch | undefined {
	const found = findTagComment(code, statementStart, 'color', (value) => !!resolveTrackColor(value));
	const resolved = found && resolveTrackColor(found.value);
	return found && resolved ? { raw: found.value, ...resolved, lineFrom: found.lineFrom, lineTo: found.lineTo } : undefined;
}

const COLOR_LINE = tagLine('color');

/** The color value of one line of code, when the line is a `// @color <value>`, and where the value is in it. */
export function colorInLine(line: string): { raw: string; hex: string; from: number; to: number } | undefined {
	const place = COLOR_LINE.exec(line)?.indices?.[1];
	if (!place) return undefined;
	const raw = line.slice(...place);
	const hex = resolveTrackColor(raw)?.hex;
	return hex ? { raw, hex, from: place[0], to: place[1] } : undefined;
}

/**
 * Computes the single edit that sets, updates, or removes `// @color <value>` directly above the chain
 * starting at `statementStart` in `\n`-normalized `code`.
 */
export function buildColorEdit(
	code: string,
	statementStart: number,
	color: string | undefined,
): { from: number; to: number; insert: string } | undefined {
	const existing = findColorComment(code, statementStart);
	const found = existing && { value: existing.raw, lineFrom: existing.lineFrom, lineTo: existing.lineTo };
	if (!color) return tagCommentEdit(code, statementStart, 'color', undefined, found);
	const resolved = resolveTrackColor(color);
	return resolved ? tagCommentEdit(code, statementStart, 'color', resolved.name ?? resolved.hex, found) : undefined;
}

/**
 * A computed CSS color as red, green, blue (0 to 255) and alpha (0 to 1): `#rrggbb`, `rgb(...)`, `rgba(...)`, or
 * `color(srgb r g b)`, which is what the browser gives for a computed `color-mix()`. Anything else reads as grey.
 */
export function parseCssColor(color: string): [number, number, number, number] {
	const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
	if (hex) return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16), 1];
	const numbers = (color.match(/[\d.]+/g) ?? []).map(Number);
	if (color.startsWith('color(')) {
		const [r = 0.5, g = 0.5, b = 0.5, a = 1] = numbers;
		return [r * 255, g * 255, b * 255, a];
	}
	const [r = 128, g = 128, b = 128, a = 1] = numbers;
	return [r, g, b, a];
}

/** Hue in degrees (0 to 360), saturation and value from 0 to 1. */
export interface Hsv {
	h: number;
	s: number;
	v: number;
}

export function toHsv(color: string): Hsv {
	const [r, g, b] = parseCssColor(color);
	const max = Math.max(r, g, b);
	const range = max - Math.min(r, g, b);
	let h = 0;
	if (range && max === r) h = ((g - b) / range + 6) % 6;
	else if (range && max === g) h = (b - r) / range + 2;
	else if (range) h = (r - g) / range + 4;
	return { h: h * 60, s: max ? range / max : 0, v: max / 255 };
}

/** `#rrggbb` of a hue, saturation and value. */
export function fromHsv({ h, s, v }: Hsv): string {
	const channel = (n: number) => {
		const k = (n + h / 60) % 6;
		return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))));
	};
	return `#${[5, 3, 1].map((n) => channel(n).toString(16).padStart(2, '0')).join('')}`;
}

/** `a` laid over `b` by `amount` (0 to 1), as `color-mix(in srgb, a amount, b)`. A canvas cannot use `color-mix` itself. */
export function mixColors(a: string, b: string, amount: number): string {
	const x = parseCssColor(a);
	const y = parseCssColor(b);
	const channel = (i: 0 | 1 | 2) => Math.round(x[i] * amount + y[i] * (1 - amount));
	return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
}

/**
 * True for a track color near amber (red to yellow): the devices mark what changes in amber, so such a part needs the
 * other mark color to tell the two apart.
 */
export function nearAmber(color: string): boolean {
	const [r, g, b] = parseCssColor(color);
	const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
	if (max - min < 24 || r !== max || g < b) return false;
	return (g - b) / (max - min) > 0.2;
}
