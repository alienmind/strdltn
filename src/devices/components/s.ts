// The sound of a part (`s`, `sound`). A drum part's string is its Sequence card: folded it shows the mini-notation,
// unfolded a step grid of it, one row per sound (and per sound of `// @drums` with no hit yet), all of one height. A
// click on a cell writes the string as the step sequencer does, a drag across a row's cells sets where it ends, a
// right-click on its name its rate, direction, swing and reverse (stepRows.ts), and an Euclid row shows its ring (the
// wheel on the ring changes its hits). A part in clip form shows the clip playing, with a tab per clip. Expand opens the full step sequencer. A melody's `s` card stays its sound; one that names a firmware
// (`.s("vibefm1:<id>")`, any text with `fm1:`) gets the place of the firmware's panel right after it.
import type { DrumPart, SequenceChange, SequenceRow } from '../../shared/rack/drums.ts';
import { hitStep, stepAt } from '../../shared/rack/hits.ts';
import { lengthLabel, RATES, ROW_DIRS, rowBadge, rowDir, SWINGS } from '../../shared/stepRows.ts';
import { el, svgEl } from '../../ui/dom.ts';
import { flash } from '../../ui/flash.ts';
import { showMenu } from '../../ui/menu.ts';
import { rowGestures } from '../../ui/stepDrag.ts';
import { callsLine, expandButton, generatorCard } from './generatorCard.ts';
import { titleHelp } from './help.ts';
import { soundCard } from './soundCard.ts';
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

/** Right-click on a row's name: its rate, direction, swing, reverse, and back to the grid's length. */
function rowMenu(event: MouseEvent, row: SequenceRow, index: number, steps: number, send: (change: SequenceChange) => void): void {
	event.preventDefault();
	const rate = row.rate ?? steps;
	const mark = (on: boolean, label: string) => `${on ? '\u2713 ' : ''}${label}`;
	const swing = row.swing?.by ?? 0;
	showMenu(event.clientX, event.clientY, [
		{ heading: `${row.sound}: ${row.hits.length} steps at ${rate} a cycle` },
		{ label: 'Reverse', run: () => send({ row: index, reverse: true }) },
		{ label: `Length ${steps}, as the grid`, run: () => send({ row: index, length: steps }), disabled: row.hits.length === steps },
		{ heading: 'Rate' },
		...[...new Set([...RATES, steps])].sort((a, b) => a - b).map((n) => ({ label: mark(n === rate, `${n} steps a cycle`), run: () => send({ row: index, rate: n }) })),
		{ heading: 'Direction' },
		...ROW_DIRS.map((d) => ({ label: mark(d.dir === row.dir, d.name), run: () => send({ row: index, dir: d.dir ?? 'forward' }) })),
		{ heading: 'Swing' },
		...SWINGS.filter((_, i) => i % 2 === 0).map((by) => ({ label: mark(Math.abs(by - swing) < 0.01, by ? `${Math.round(by * 100)}%` : 'Off'), run: () => send({ row: index, swing: by }) })),
	]);
}

/** The row's length, direction, M and S as the step sequencer's buttons show them. They are changed there. */
function marks(row: SequenceRow, steps: number): HTMLElement {
	const box = el('span', 'seq-marks');
	box.title = `${row.hits.length} steps, ${rowDir(row).name.toLowerCase()}${row.muted ? ', muted' : row.soloed ? ', solo' : ''}. Expand to change them`;
	box.append(
		el('span', `seq-mark${row.rate ? ' on' : ''}`, lengthLabel(row, steps)),
		el('span', `seq-mark${row.dir ? ' on' : ''}`, rowDir(row).glyph),
		el('span', `seq-mark mute${row.muted ? ' on' : ''}`, 'M'),
		el('span', `seq-mark solo${row.soloed ? ' on' : ''}`, 'S'),
	);
	return box;
}

/** One row: its name (with its menu and its ring), its marks, and its cells, a click a step and a drag its end. */
function gridRow(box: HTMLElement, row: SequenceRow, index: number, sequence: Sequence, columns: number, act: { send(change: SequenceChange): void; hold(): void }): void {
	const { send } = act;
	const line = box.appendChild(el('div', `seq-row${row.muted ? ' muted' : ''}`));
	const name = line.appendChild(el('span', 'seq-sound', row.sound));
	const short = rowBadge(row, sequence.steps);
	name.title = `${row.sound}${short ? ` (${short})` : ''}${sequence.editable ? '. Right-click: rate, direction, swing, reverse. Drag across the cells: where the row ends' : ''}`;
	if (sequence.editable) name.addEventListener('contextmenu', (event) => rowMenu(event, row, index, sequence.steps, send));
	if (row.euclid) name.appendChild(ring(row, index, sequence, send));
	line.appendChild(marks(row, sequence.steps));
	const cells = line.appendChild(el('div', 'seq-cells'));
	cells.style.gridTemplateColumns = `repeat(${columns}, 1fr)`;
	const buttons = Array.from({ length: columns }, (_, step) => {
		const hit = row.hits[step] ?? 0;
		const beyond = step >= row.hits.length;
		const cell = cells.appendChild(el('button', `seq-cell${hit > 0 ? ' on' : ''}${step % 4 === 0 ? ' beat' : ''}${beyond ? ' beyond' : ''}`));
		if (hit > 0 && hit < 1) cell.style.opacity = String(0.35 + hit * 0.65);
		cell.disabled = !sequence.editable;
		cell.dataset.step = String(step);
		cell.title = `${row.sound}, step ${step + 1}${beyond ? ', past the end of the row' : hit > 0 && hit < 1 ? `, plays ${Math.round(hit * 100)}% of the time` : ''}`;
		return cell;
	});
	rowGestures(cells, buttons, row.hits.length, { hold: act.hold, step: (step) => send({ row: index, step }), length: (length) => send({ row: index, length }) });
}

/** The step of each row where the song is now, outlined while it plays. */
function playhead(box: HTMLElement, rows: Element[], sequence: Sequence, ctx: RackContext): void {
	const lit: (Element | undefined)[] = [];
	ctx.onMotion(box, (cycle) =>
		sequence.rows.forEach((row, index) => {
			const cell = rows[index]?.children[stepAt(row, sequence.steps, cycle) ?? -1];
			if (cell === lit[index]) return;
			lit[index]?.classList.remove('now');
			cell?.classList.add('now');
			lit[index] = cell;
		}),
	);
}

function grid(sequence: Sequence, ctx: RackContext): HTMLElement {
	const box = el('div', 'seq-grid');
	const send = (change: SequenceChange) => ctx.post({ type: 'rackStep', change, ...(sequence.clip ? { clip: sequence.clip } : {}) });
	// A row longer than the grid widens every row, so the columns stay one under the other.
	const columns = Math.max(sequence.steps, ...sequence.rows.map((row) => row.hits.length));
	sequence.rows.forEach((row, index) => gridRow(box, row, index, sequence, columns, { send, hold: () => ctx.hold() }));
	const cells = [...box.querySelectorAll('.seq-cells')];
	ctx.onHit((hit) =>
		sequence.rows.forEach((row, index) => {
			const cell = cells[index]?.children[hitStep(row, sequence.steps, hit) ?? -1];
			if (cell) flash(cell);
		}),
	);
	playhead(box, cells, sequence, ctx);
	return box;
}

function sequenceCard(drums: DrumPart, ctx: RackContext): HTMLElement {
	const sequence = drums.sequence;
	const { node, head } = generatorCard('Sequence', 'sequence', ctx, sequence);
	node.dataset.card = 'sequence';
	clipTabs(head, sequence, ctx);
	expandButton(head, ctx, 'step sequencer');
	callsLine(node, sequence.call);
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
		const node = soundCard(card, card.params[0]?.text, ctx);
		if (card.params.some((p) => /fm1:/i.test(p.text ?? ''))) ctx.instrumentAfter(node);
		return [node];
	},
	lead: (ctx) => (ctx.view.drums ? [sequenceCard(ctx.view.drums, ctx)] : []),
};
