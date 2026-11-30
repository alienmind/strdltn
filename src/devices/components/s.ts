// The sound of a part (`s`, `sound`). A drum part's string is its Sequence card: folded it shows the mini-notation,
// unfolded a step grid of it, one row per sound, a click on a cell writes the string as the step sequencer does, and an
// Euclid row shows its ring (the wheel on the ring changes its hits). A part in clip form shows the clip playing, with
// a tab per clip. Expand opens the full step sequencer. A melody's `s` card stays its sound; one that names a firmware
// (`.s("vibefm1:<id>")`, any text with `fm1:`) gets the place of the firmware's panel right after it.
import type { DrumPart, SequenceChange, SequenceRow } from '../../shared/rack/drums.ts';
import { el, svgEl } from '../../ui/dom.ts';
import { callsLine, expandButton, generatorCard } from './generatorCard.ts';
import { titleHelp } from './help.ts';
import type { RackComponent, RackContext } from './types.ts';

type Sequence = DrumPart['sequence'];

function clipTabs(head: HTMLElement, sequence: Sequence, ctx: RackContext): void {
	if (!sequence.clips?.length) return;
	const tabs = head.appendChild(el('span', 'seq-clips'));
	for (const clip of sequence.clips) {
		const tab = tabs.appendChild(el('button', `pg-pill${clip === sequence.clip ? ' on' : ''}`, clip));
		tab.title = clip === sequence.clip ? `Clip ${clip}. Click to follow the clip playing again` : `Show clip ${clip}`;
		tab.addEventListener('click', () => ctx.post({ type: 'rackClip', ...(clip === sequence.clip ? {} : { clip }) }));
	}
}

/** The ring of an Euclid row: its steps around a circle, the hits filled. The wheel adds or takes a hit. */
function ring(row: SequenceRow, index: number, sequence: Sequence, send: (change: SequenceChange) => void): SVGSVGElement {
	const { k, n, r } = row.euclid!;
	const svg = svgEl('svg', { class: 'seq-ring', viewBox: '0 0 16 16' });
	const every = sequence.steps / n;
	for (let i = 0; i < n; i++) {
		const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
		const on = (row.hits[i * every] ?? 0) > 0;
		svg.appendChild(svgEl('circle', { cx: 8 + Math.cos(angle) * 6, cy: 8 + Math.sin(angle) * 6, r: 1.8, class: on ? 'on' : '' }));
	}
	const title = svgEl('title');
	title.textContent = `${row.sound}(${k},${n}${r ? `,${r}` : ''}): ${k} hits over ${n} steps${sequence.editable ? '. Wheel: one hit more or less' : ''}`;
	svg.appendChild(title);
	if (sequence.editable) {
		svg.addEventListener('wheel', (event) => {
			event.preventDefault();
			const next = Math.max(0, Math.min(n, k + (event.deltaY < 0 ? 1 : -1)));
			if (next !== k) send({ row: index, euclid: { k: next, n, r } });
		}, { passive: false });
	}
	return svg;
}

function grid(sequence: Sequence, ctx: RackContext): HTMLElement {
	const box = el('div', 'seq-grid');
	box.style.gridTemplateRows = `repeat(${sequence.rows.length}, 1fr)`;
	const send = (change: SequenceChange) => ctx.post({ type: 'rackStep', change, ...(sequence.clip ? { clip: sequence.clip } : {}) });
	sequence.rows.forEach((row, index) => {
		const line = box.appendChild(el('div', 'seq-row'));
		const name = line.appendChild(el('span', 'seq-sound', row.sound));
		if (row.euclid) name.appendChild(ring(row, index, sequence, send));
		const cells = line.appendChild(el('div', 'seq-cells'));
		cells.style.gridTemplateColumns = `repeat(${sequence.steps}, 1fr)`;
		row.hits.forEach((hit, step) => {
			const cell = cells.appendChild(el('button', `seq-cell${hit > 0 ? ' on' : ''}${step % 4 === 0 ? ' beat' : ''}`));
			if (hit > 0 && hit < 1) cell.style.opacity = String(0.35 + hit * 0.65);
			cell.disabled = !sequence.editable;
			cell.title = `${row.sound}, step ${step + 1}${hit > 0 && hit < 1 ? `, plays ${Math.round(hit * 100)}% of the time` : ''}`;
			cell.addEventListener('click', () => send({ row: index, step }));
		});
	});
	return box;
}

function sequenceCard(drums: DrumPart, ctx: RackContext): HTMLElement {
	const sequence = drums.sequence;
	const { node, head } = generatorCard('Sequence', 'sequence', ctx, sequence);
	node.dataset.card = 'sequence';
	clipTabs(head, sequence, ctx);
	expandButton(head, ctx, 'step sequencer');
	callsLine(node, [sequence.call]);
	titleHelp(head, [sequence.help]);
	// The folded card shows the string itself (devices.css).
	const text = node.appendChild(el('div', 'seq-text', sequence.text ?? ''));
	text.title = sequence.text ?? '';
	if (sequence.rows.length) node.appendChild(grid(sequence, ctx));
	if (sequence.reason) node.appendChild(el('span', 'card-note', `Read-only: ${sequence.reason}`));
	return node;
}

export const s: RackComponent = {
	method: 's',
	claims: ['s', 'sound'],
	draw(card, ctx) {
		const node = ctx.card(card);
		if (card.params.some((p) => /fm1:/i.test(p.text ?? ''))) ctx.instrumentAfter(node);
		return [node];
	},
	lead: (ctx) => (ctx.view.drums ? [sequenceCard(ctx.view.drums, ctx)] : []),
};
