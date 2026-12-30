// The Harmonics card, as the partials of Live's Operator: a bar for each harmonic, drawn by dragging across them, and
// the wave they add up to. A list written as code (`partials([1, 0, .5])`) is the hand's; a pattern of lists shows its
// text only.
import { MOST_PARTIALS, partialsWave, readList, withLevel, writeList } from '../../shared/rack/partials.ts';
import { soundOf } from '../../shared/rack/envelopeCard.ts';
import type { RackCard } from '../../shared/rack/types.ts';
import { drawNote } from '../../ui/lensPlots.ts';
import { beginPlot, faded, gridAt, label, noteBlock, plotBox } from '../../ui/plot.ts';
import { holdTouch } from '../../ui/touch.ts';
import { drawWave } from '../../ui/wave.ts';
import { besideKnobs } from './picture.ts';
import type { RackComponent, RackContext } from './types.ts';

/** Bars shown at least: a list of three leaves room to draw more. */
const FEWEST = 16;
/** The room under the bars for the number of each fourth harmonic. */
const FOOT = 13;
const TITLE = 'The level of each harmonic, the first at the left. Drag across the bars to draw them: written as partials([...]) when you let go';

function drawBars(canvas: HTMLCanvasElement, levels: readonly number[], count: number): void {
	const plot = beginPlot(canvas);
	const { width, height } = plot;
	const w = width / count;
	const floor = height - FOOT;
	gridAt(plot, [], [0.25, 0.5, 0.75].map((q) => 2 + q * (floor - 2)));
	for (let i = 0; i < count; i++) {
		const tall = (levels[i] ?? 0) * (floor - 2);
		plot.g.fillStyle = faded(plot.grid, 0.5);
		plot.g.fillRect(i * w + 1.5, 2, w - 3, floor - 2);
		if (tall > 0) noteBlock(plot, { x: i * w + 1.5, y: floor - tall, w: w - 3, h: tall }, plot.line);
		if (i === 0 || (i + 1) % 4 === 0) label(plot, String(i + 1), (i + 0.5) * w, height - 2, { align: 'center', base: 'bottom', size: 8 });
	}
}

/** The bars under the hand: a press or a drag sets the level of the bar at the pointer. */
function drawable(canvas: HTMLCanvasElement, act: { set(index: number, level: number): void; hold(): void; done(): void }, count: number): void {
	const put = (event: PointerEvent) => {
		const box = canvas.getBoundingClientRect();
		const index = Math.floor(((event.clientX - box.left) / box.width) * count);
		act.set(Math.min(count - 1, Math.max(0, index)), Math.min(1, Math.max(0, 1 - (event.clientY - box.top - 2) / (box.height - FOOT - 2))));
	};
	canvas.style.cursor = 'crosshair';
	holdTouch(canvas, () => true);
	canvas.addEventListener('pointerdown', (event) => {
		if (event.button !== 0) return;
		event.preventDefault();
		canvas.setPointerCapture(event.pointerId);
		act.hold();
		put(event);
	});
	canvas.addEventListener('pointermove', (event) => canvas.hasPointerCapture(event.pointerId) && put(event));
	canvas.addEventListener('pointerup', () => act.done());
}

function harmonics(card: RackCard, ctx: RackContext): HTMLElement {
	const node = ctx.card(card);
	node.classList.add('partials-device');
	const textOf = (name: string) => card.params.find((p) => p.name === name)?.text;
	const written = readList(textOf('partials'));
	let levels = written ?? [];
	const phases = readList(textOf('phases')) ?? [];
	const wave = (soundOf(ctx.view.cards) ?? '"user"').replace(/^["'`]/, '');
	const count = Math.min(MOST_PARTIALS, Math.max(FEWEST, levels.length));
	const bars = plotBox('partials-box', written ? TITLE : 'The harmonics follow a pattern: edit it in the code', (canvas) => (written ? drawBars(canvas, levels, count) : drawNote(canvas, 'a pattern of harmonics')));
	const sum = plotBox('partials-wave', 'One turn of the wave the harmonics add up to', (canvas) => drawWave(canvas, { values: levels.length ? partialsWave(levels, phases, wave) : [0, 0], range: [-1.1, 1.1], grid: [0] }));
	if (written && !card.bypassed) {
		drawable(
			bars.canvas,
			{
				hold: () => ctx.hold(),
				set: (index, level) => {
					levels = withLevel(levels, index, level);
					bars.redraw();
					sum.redraw();
				},
				done: () => ctx.post({ type: 'rackText', card: card.id, param: 'partials', value: writeList(levels), raw: true }),
			},
			count,
		);
	}
	besideKnobs(node, bars.root);
	bars.root.after(sum.root);
	for (const plot of [bars, sum]) ctx.onDispose(() => plot.dispose());
	return node;
}

export const partials: RackComponent = { method: 'partials', claims: ['partials'], draw: (card, ctx) => [harmonics(card, ctx)] };
