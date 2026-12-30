// The Notes card: what a melody part plays (`note(...)`, `n(...)`), as small bars in the track color, highest at the
// top. Expand, or a double click on the picture, opens the part's piano roll.
import type { Generator } from '../../shared/generator.ts';
import { beginPlot, faded, gridAt, label, noteBlock, plotBox } from '../../ui/plot.ts';
import { expandButton, generatorCard } from './generatorCard.ts';
import type { RackComponent, RackContext } from './types.ts';

const PAD = 6;
const BLACK_KEYS: ReadonlySet<number> = new Set([1, 3, 6, 8, 10]);

type Melody = Extract<Generator, { kind: 'melody' }>;

function notesCard(generator: Melody, ctx: RackContext): HTMLElement {
	const { node, head } = generatorCard('Notes', 'notes', ctx, generator);
	node.dataset.card = 'notes';
	expandButton(head, ctx, 'piano roll');
	const title = generator.editable ? `${generator.notes.length} notes over ${generator.cycles} bar${generator.cycles > 1 ? 's' : ''}${generator.from ? `, from bar ${generator.from + 1}` : ''}. Expand to edit` : 'Built by code: Expand shows what it plays';
	const plot = plotBox('notes-box', title, (canvas) => drawNotes(canvas, generator));
	plot.canvas.classList.add('notes-picture');
	plot.canvas.addEventListener('dblclick', () => ctx.post({ type: 'rackExpand' }));
	ctx.onDispose(() => plot.dispose());
	node.appendChild(plot.root);
	return node;
}

function drawNotes(canvas: HTMLCanvasElement, generator: Melody): void {
	const plot = beginPlot(canvas);
	const { g, width, height } = plot;
	const pitches = generator.notes.map((n) => n.pitch);
	if (!pitches.length) return void label(plot, generator.editable ? 'no notes' : 'notes made by code', width / 2, height / 2, { align: 'center', base: 'middle', size: 10 });
	const lo = Math.min(...pitches);
	const span = Math.max(12, Math.max(...pitches) - lo + 1);
	const rowH = (height - 2 * PAD) / span;
	const top = (pitch: number) => height - PAD - (pitch - lo + 1) * rowH;
	// The rows of the black keys, shaded as in the piano roll.
	g.fillStyle = faded(plot.grid, 0.4);
	for (let i = 0; i < span; i++) if (BLACK_KEYS.has((((lo + i) % 12) + 12) % 12)) g.fillRect(0, top(lo + i), width, rowH);
	const x = (t: number) => PAD + (t / generator.cycles) * (width - 2 * PAD);
	gridAt(plot, Array.from({ length: generator.cycles * 4 - 1 }, (_, i) => x((i + 1) / 4)));
	for (const n of generator.notes) noteBlock(plot, { x: x(n.start), y: top(n.pitch), w: x(n.start + n.length) - x(n.start) - 1.5, h: Math.max(4, rowH - 1) }, plot.line);
}

export const note: RackComponent = {
	method: 'note',
	claims: [],
	lead: (ctx) => (ctx.view.generator?.kind === 'melody' ? [notesCard(ctx.view.generator, ctx)] : []),
};
