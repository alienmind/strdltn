// The Notes card: what a melody part plays (`note(...)`, `n(...)`), as small bars in the track color, highest at the
// top. Expand, or a double click on the picture, opens the part's piano roll.
import type { Generator } from '../../shared/generator.ts';
import { cssContext, fitCanvas } from '../../ui/canvas.ts';
import { el } from '../../ui/dom.ts';
import { expandButton, generatorCard } from './generatorCard.ts';
import type { RackComponent, RackContext } from './types.ts';

type Melody = Extract<Generator, { kind: 'melody' }>;

function notesCard(generator: Melody, ctx: RackContext): HTMLElement {
	const { node, head } = generatorCard('Notes', 'notes', ctx, generator);
	node.dataset.card = 'notes';
	expandButton(head, ctx, 'piano roll');
	const box = node.appendChild(el('div', 'notes-box'));
	const canvas = box.appendChild(el('canvas', 'notes-picture'));
	canvas.title = generator.editable ? `${generator.notes.length} notes over ${generator.cycles} bar${generator.cycles > 1 ? 's' : ''}. Expand to edit` : 'Built by code: Expand shows what it plays';
	canvas.addEventListener('dblclick', () => ctx.post({ type: 'rackExpand' }));
	requestAnimationFrame(() => drawNotes(canvas, generator));
	return node;
}

function drawNotes(canvas: HTMLCanvasElement, generator: Melody): void {
	const width = Math.max(1, canvas.clientWidth);
	const height = Math.max(1, canvas.clientHeight);
	fitCanvas(canvas, width, height);
	const g = cssContext(canvas);
	g.clearRect(0, 0, width, height);
	const pitches = generator.notes.map((n) => n.pitch);
	if (!pitches.length) return;
	const lo = Math.min(...pitches);
	const span = Math.max(12, Math.max(...pitches) - lo + 1);
	const rowH = height / span;
	g.fillStyle = getComputedStyle(canvas).color;
	for (const n of generator.notes) {
		const x = (n.start / generator.cycles) * width;
		const y = height - (n.pitch - lo + 1) * rowH;
		g.fillRect(x + 0.5, y, Math.max(2, (n.length / generator.cycles) * width - 1), Math.max(2, rowH - 1));
	}
}

export const note: RackComponent = {
	method: 'note',
	claims: [],
	lead: (ctx) => (ctx.view.generator?.kind === 'melody' ? [notesCard(ctx.view.generator, ctx)] : []),
};
