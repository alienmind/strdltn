// The Vowel card: a mouth that says the vowel, opened by its first formant and spread by its second, over the five
// formants as peaks across the frequencies. The vowel is picked from the menu; a pattern of vowels shows each one faint.
import { formantCurve, mouth, type VowelName, vowelsOf } from '../../shared/rack/vowels.ts';
import { beginPlot, fillUnder, polyline } from '../../ui/plot.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

const TITLE = 'The mouth that says the vowel, and its formants: the frequencies it lets through, 200 Hz to 4 kHz';

function drawMouth(canvas: HTMLCanvasElement, vowels: readonly VowelName[]): void {
	const { g, width, height, line, grid, mark } = beginPlot(canvas);
	const first = vowels[0];
	if (!first) return;
	const middle = height / 2;
	const field = middle * 1.9;
	for (const [i, vowel] of [...vowels].entries()) {
		const points = formantCurve(vowel).map((v, k, all) => [field + (k / (all.length - 1)) * (width - field), height - 3 - v * (height - 10)] as const);
		g.fillStyle = g.strokeStyle = line;
		g.globalAlpha = i ? 0.3 : 0.2;
		if (!i) fillUnder(g, points, height);
		g.globalAlpha = i ? 0.35 : 1;
		g.lineWidth = i ? 1 : 2;
		polyline(g, points);
	}
	g.globalAlpha = 1;
	const { open, wide } = mouth(first);
	const oval = (w: number, h: number) => {
		g.beginPath();
		g.ellipse(field / 2, middle, w, h, 0, 0, 2 * Math.PI);
	};
	const [w, h] = [middle * (0.32 + 0.42 * wide), middle * (0.1 + 0.55 * open)];
	g.fillStyle = grid;
	oval(w, h);
	g.fill();
	g.strokeStyle = mark;
	g.lineWidth = 5;
	oval(w + 2, h + 2);
	g.stroke();
}

export const vowel: RackComponent = {
	method: 'vowel',
	claims: ['vowel'],
	draw: (card, ctx) => [pictureCard(card, ctx, 'vowel', TITLE, (canvas, shown) => drawMouth(canvas, vowelsOf(shown.params.find((p) => p.name === 'vowel')?.text))).node],
};
