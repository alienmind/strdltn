// The first cards of a Rack: what the part plays, before how it sounds. A melody has a Notes card with a small picture
// of its notes; a drum part has a Drum Rack card (its drum machine and a pad per sound, as Live's Drum Rack) and an
// Euclid card per row that is an Euclid rhythm. Expand opens the part's piano roll or step sequencer over the view.
import type { DrumGeneratorRow, Generator } from '../shared/generator.ts';
import { drumBase, GM_DRUM_DEFAULT, GM_DRUMS } from '../shared/gmDrums.ts';
import { cssContext, fitCanvas } from '../ui/canvas.ts';
import { el } from '../ui/dom.ts';

export interface GeneratorHandlers {
	expand(): void;
	pad(sound: string): void;
	bank(): void;
	/** The LED: the part's own notes off (kept in a comment) or on. */
	power(): void;
}

/** Pads of the Drum Rack card: 4 by 4, as Live shows one page of its Drum Rack. */
const PADS = 16;
const PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** Live's name of a drum note: MIDI 36 is C1. */
function padNote(midi: number): string {
	return `${PITCH_CLASSES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 2}`;
}

function card(title: string, className: string, generator?: Generator, handlers?: GeneratorHandlers): { node: HTMLElement; head: HTMLElement } {
	const off = !!generator?.off;
	const node = el('div', `rack-card generator ${className}${off ? ' bypassed' : ''}`);
	const head = node.appendChild(el('div', 'card-head'));
	if (generator?.editable && handlers) {
		const power = head.appendChild(el('button', `power${off ? '' : ' on'}`));
		power.title = off
			? 'Off: the part plays none of its own notes, they wait in a comment ("~"/*off "..."*/). Click to play them again'
			: 'On. Click to turn the part\'s own notes off: they wait in a comment, the sound stays for a keyboard';
		power.addEventListener('click', () => handlers.power());
	}
	head.appendChild(el('span', 'title', title));
	return { node, head };
}

function expandButton(head: HTMLElement, handlers: GeneratorHandlers, what: string): void {
	head.appendChild(el('span', 'gap'));
	const button = head.appendChild(el('button', 'tool card-expand', 'Expand'));
	button.title = `Open the ${what} over the view`;
	button.addEventListener('click', () => handlers.expand());
}

/** The generator cards of a part, in the order they stand in the Rack. */
export function generatorCards(generator: Generator, handlers: GeneratorHandlers): HTMLElement[] {
	if (generator.kind === 'melody') return [notesCard(generator, handlers)];
	return [...generator.rows.flatMap((row) => (row.euclid ? [euclidCard(row, handlers)] : [])), drumRackCard(generator, handlers)];
}

function notesCard(generator: Extract<Generator, { kind: 'melody' }>, handlers: GeneratorHandlers): HTMLElement {
	const { node, head } = card('Notes', 'notes', generator, handlers);
	node.dataset.card = 'notes';
	expandButton(head, handlers, 'piano roll');
	const box = node.appendChild(el('div', 'notes-box'));
	const canvas = box.appendChild(el('canvas', 'notes-picture'));
	canvas.title = generator.editable ? `${generator.notes.length} notes over ${generator.cycles} bar${generator.cycles > 1 ? 's' : ''}. Expand to edit` : 'Built by code: Expand shows what it plays';
	canvas.addEventListener('dblclick', () => handlers.expand());
	requestAnimationFrame(() => drawNotes(canvas, generator));
	return node;
}

/** The notes as small bars in the track color, highest at the top. */
function drawNotes(canvas: HTMLCanvasElement, generator: Extract<Generator, { kind: 'melody' }>): void {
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

function drumRackCard(generator: Extract<Generator, { kind: 'drums' }>, handlers: GeneratorHandlers): HTMLElement {
	const { node, head } = card('Drum Rack', 'drum-rack', generator, handlers);
	node.dataset.card = 'drum-rack';
	const bank = head.appendChild(el('button', 'tool bank-button', generator.bank ?? 'no drum machine'));
	bank.title = generator.editable ? 'Pick another drum machine that has these sounds: writes .bank("...")' : 'The part is built by code';
	bank.disabled = !generator.editable;
	bank.addEventListener('click', () => handlers.bank());
	expandButton(head, handlers, 'step sequencer');
	const pads = node.appendChild(el('div', 'pads'));
	// Bottom-up, four to a row, as Live lays out its pads: the first sound at the bottom left.
	for (let row = 3; row >= 0; row--) {
		for (let column = 0; column < 4; column++) {
			const index = row * 4 + column;
			pads.appendChild(pad(generator.rows[index], index < PADS ? handlers : undefined));
		}
	}
	return node;
}

function pad(row: DrumGeneratorRow | undefined, handlers: GeneratorHandlers | undefined): HTMLElement {
	const node = el('button', `pad${row ? '' : ' empty'}`);
	if (!row || !handlers) {
		node.disabled = true;
		return node;
	}
	const note = GM_DRUMS[drumBase(row.sound)] ?? GM_DRUM_DEFAULT;
	node.appendChild(el('span', 'pad-sound', row.sound));
	node.appendChild(el('span', 'pad-note', padNote(note)));
	node.title = `${row.sound}: click to hear it. A MIDI note ${note} (${padNote(note)}) plays it when recording`;
	node.addEventListener('click', () => handlers.pad(row.sound));
	return node;
}

function euclidCard(row: DrumGeneratorRow, handlers: GeneratorHandlers): HTMLElement {
	const { node, head } = card('Euclid', 'euclid');
	node.dataset.card = `euclid-${row.sound}`;
	expandButton(head, handlers, 'step sequencer and its Euclid ring');
	const ring = row.euclid;
	const body = node.appendChild(el('div', 'euclid-body'));
	body.appendChild(el('span', 'euclid-sound', row.sound));
	if (ring) body.appendChild(el('span', 'euclid-numbers', `${ring.k} hits / ${ring.n} steps${ring.r ? ` / rotate ${ring.r}` : ''}`));
	return node;
}
