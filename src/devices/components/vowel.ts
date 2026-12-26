// The Vowel card: a mouth that says the vowel, opened by its first formant and spread by its second, over the five
// formants as peaks across the frequencies. The vowel is picked from the menu; a pattern of vowels shows each one faint.
import { formantCurve, mouth, type VowelName, vowelsOf } from '../../shared/rack/vowels.ts';
import { area, beginPlot, faded, ghostLine, glowLine, gridAt } from '../../ui/plot.ts';
import { pictureCard } from './picture.ts';
import type { RackComponent } from './types.ts';

const TITLE = 'The mouth that says the vowel, and its formants: the frequencies it lets through, 200 Hz to 4 kHz';

function drawMouth(canvas: HTMLCanvasElement, vowels: readonly VowelName[]): void {
	const plot = beginPlot(canvas);
	const { g, width, height, mark } = plot;
	const first = vowels[0];
	if (!first) return;
	const middle = height / 2;
	const field = Math.min(middle * 1.9, width * 0.42);
	gridAt(plot, [field, ...[0.25, 0.5, 0.75].map((q) => field + q * (width - field))]);
	for (const [i, vowel] of [...vowels].entries()) {
		const points = formantCurve(vowel).map((v, k, all) => [field + (k / (all.length - 1)) * (width - field), height - 3 - v * (height - 10)] as const);
		if (i) {
			ghostLine(plot, points, plot.line);
			continue;
		}
		area(plot, points, height);
		glowLine(plot, points);
	}
	const { open, wide } = mouth(first);
	const oval = (w: number, h: number) => {
		g.beginPath();
		g.ellipse(field / 2, middle, w, h, 0, 0, 2 * Math.PI);
	};
	const size = field / 2;
	const [w, h] = [size * (0.32 + 0.42 * wide), size * (0.1 + 0.55 * open)];
	g.fillStyle = faded(mark, 0.14);
	oval(w, h);
	g.fill();
	// The lips: a soft wide stroke under a thin one.
	for (const [color, thick] of [[faded(mark, 0.25), 9], [mark, 3]] as const) {
		g.strokeStyle = color;
		g.lineWidth = thick;
		oval(w + 2, h + 2);
		g.stroke();
	}
}

export const vowel: RackComponent = {
	method: 'vowel',
	claims: ['vowel'],
	draw: (card, ctx) => [pictureCard(card, ctx, 'vowel', TITLE, (canvas, shown) => drawMouth(canvas, vowelsOf(shown.params.find((p) => p.name === 'vowel')?.text))).node],
};
