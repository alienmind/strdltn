// The crossfader of `xfade`, as on a DJ mixer: the two patterns as a circled 1 and 2, each in its color, between them a
// segment for each place the fader stands at, in a blend of the two by how loud each side is, and under them the fader.
import { fadeOf, hapAt, type LensData, type LensHap } from '../shared/rack/lens.ts';
import { roundRect } from './canvas.ts';
import { brackets, dot, faded, label, type Plot } from './plot.ts';

const DISC = 11;
const EDGE = 8;

function disc(plot: Plot, x: number, y: number, name: string, color: string, loud: number): void {
	dot(plot.g, x, y, DISC + 3, faded(color, 0.3 * loud));
	dot(plot.g, x, y, DISC, faded(color, 0.25 + 0.75 * loud), color);
	label(plot, name, x, y + 0.5, { align: 'center', base: 'middle', bold: true, size: 13, color: plot.well });
}

const placeOf = (hap: LensHap | undefined) => hap?.v ?? Number(hap?.l ?? 0);

/** The segments of the pattern's places, in their order, each as wide as it lasts. */
function segments(plot: Plot, data: LensData, box: { x: number; y: number; w: number; h: number }, now: LensHap | undefined): void {
	const { g } = plot;
	for (const hap of data.control ?? []) {
		const left = box.x + (hap.b / data.cycles) * box.w;
		const w = ((Math.min(hap.e, data.cycles) - hap.b) / data.cycles) * box.w - 2;
		const { share } = fadeOf(placeOf(hap));
		const strong = !now || hap === now ? 1 : 0.4;
		const segment = { x: left + 1, y: box.y, w: Math.max(2, w), h: box.h };
		// One color over the other mixes them: the right one covers as much as it is heard.
		for (const [color, part] of [[plot.line, 1], [plot.mark, share]] as const) {
			g.fillStyle = faded(color, part * strong);
			roundRect(g, segment.x, segment.y, segment.w, segment.h, 4);
			g.fill();
		}
		if (hap === now) brackets(plot, { x: segment.x - 1, y: segment.y - 3, w: segment.w + 2, h: segment.h + 6 }, plot.ink);
		if (w > 14) label(plot, hap.l, segment.x + segment.w / 2, segment.y + segment.h / 2 + 0.5, { align: 'center', base: 'middle', bold: true, size: 10, color: strong < 1 ? plot.ink : plot.well, most: segment.w - 4 });
	}
}

function fader(plot: Plot, x: number, y: number, w: number, place: number): void {
	const { g } = plot;
	const track = g.createLinearGradient(x, 0, x + w, 0);
	track.addColorStop(0, plot.line);
	track.addColorStop(1, plot.mark);
	g.fillStyle = track;
	roundRect(g, x, y - 2, w, 4, 2);
	g.fill();
	for (let i = 0; i <= 10; i++) {
		g.fillStyle = faded(plot.text, i % 5 ? 0.4 : 0.9);
		g.fillRect(Math.round(x + (i / 10) * w), y + 13, 1, i % 5 ? 3 : 6);
	}
	const at = x + Math.min(1, Math.max(0, place)) * w;
	const cap = g.createLinearGradient(at - 9, 0, at + 9, 0);
	cap.addColorStop(0, plot.key);
	cap.addColorStop(1, faded(plot.key, 0.72));
	g.fillStyle = cap;
	roundRect(g, at - 9, y - 10, 18, 20, 3);
	g.fill();
	g.fillStyle = plot.blackKey;
	g.fillRect(at - 0.75, y - 10, 1.5, 20);
}

/** `at`: how far the song is into the cycles shown; the first place of the fader with none. */
export function drawFade(plot: Plot, data: LensData, at?: number): void {
	const { width, height } = plot;
	const now = at === undefined ? undefined : hapAt(data.control ?? [], at);
	const place = placeOf(now ?? data.control?.[0]);
	const { left, right } = fadeOf(place);
	const row = height * 0.34;
	const inner = { x: EDGE + 2 * DISC + 8, w: width - 2 * (EDGE + 2 * DISC + 8) };
	disc(plot, EDGE + DISC, row, '1', plot.line, left);
	disc(plot, width - EDGE - DISC, row, '2', plot.mark, right);
	segments(plot, data, { x: inner.x, y: row - 13, w: inner.w, h: 26 }, now);
	fader(plot, inner.x, height * 0.72, inner.w, place);
}
