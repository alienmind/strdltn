// A track color on a device with a fixed table of light colors: the entry of the nearest hue. The lights of a pad are far
// brighter and less exact than a screen, so the hue says which part it is and the lightness of the color is not kept.
import type { LightColor } from './model.ts';

/** An entry of a device's table: its color, its index at full light and at low light. */
export interface PaletteEntry {
	hex: string;
	full: number;
	dim: number;
}

/** Hue in degrees and saturation from 0 to 1 of `#rrggbb`. */
export function hueOf(hex: string): { hue: number; saturation: number } {
	const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
	const max = Math.max(r, g, b);
	const span = max - Math.min(r, g, b);
	if (!span) return { hue: 0, saturation: 0 };
	const sector = max === r ? ((g - b) / span + 6) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
	return { hue: sector * 60, saturation: span / max };
}

/** Colors with less saturation than this are shown as white or grey. */
const GREY = 0.12;

/** The index of a color in a table; `off` for no color. */
export function paletteIndex(color: LightColor, table: readonly PaletteEntry[], white: { full: number; dim: number }, off = 0): number {
	if (!color) return off;
	const { hue, saturation } = hueOf(color.hex);
	const pick = (entry: { full: number; dim: number }) => (color.dim ? entry.dim : entry.full);
	if (saturation < GREY) return pick(white);
	const distance = (entry: PaletteEntry) => {
		const away = Math.abs(hueOf(entry.hex).hue - hue);
		return Math.min(away, 360 - away);
	};
	return pick(table.reduce((best, entry) => (distance(entry) < distance(best) ? entry : best)));
}
