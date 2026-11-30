// The sound of a part. A drum part gets a Drum Rack card: its drum machine and a pad per sound, as Live's Drum Rack;
// a click on a pad plays the sound, the machine button picks another `.bank()`. An `s` card that names a firmware
// (`.s("vibefm1:<id>")`, any text with `fm1:`) gets the place of the firmware's panel right after it.
import type { DrumGeneratorRow, Generator } from '../../shared/generator.ts';
import { drumBase, GM_DRUM_DEFAULT, GM_DRUMS } from '../../shared/gmDrums.ts';
import { el } from '../../ui/dom.ts';
import { expandButton, generatorCard } from './generatorCard.ts';
import type { RackComponent, RackContext } from './types.ts';

/** Pads of the Drum Rack card: 4 by 4, as Live shows one page of its Drum Rack. */
const PADS = 16;
const PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** Live's name of a drum note: MIDI 36 is C1. */
function padNote(midi: number): string {
	return `${PITCH_CLASSES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 2}`;
}

function drumRackCard(generator: Extract<Generator, { kind: 'drums' }>, ctx: RackContext): HTMLElement {
	const { node, head } = generatorCard('Drum Rack', 'drum-rack', ctx, generator);
	node.dataset.card = 'drum-rack';
	const bank = head.appendChild(el('button', 'tool bank-button', generator.bank ?? 'no drum machine'));
	bank.title = generator.editable ? 'Pick another drum machine that has these sounds: writes .bank("...")' : 'The part is built by code';
	bank.disabled = !generator.editable;
	bank.addEventListener('click', () => ctx.post({ type: 'rackBank' }));
	expandButton(head, ctx, 'step sequencer');
	const pads = node.appendChild(el('div', 'pads'));
	// Bottom-up, four to a row, as Live lays out its pads: the first sound at the bottom left.
	for (let row = 3; row >= 0; row--) {
		for (let column = 0; column < 4; column++) {
			const index = row * 4 + column;
			pads.appendChild(pad(generator.rows[index], index < PADS ? ctx : undefined));
		}
	}
	return node;
}

function pad(row: DrumGeneratorRow | undefined, ctx: RackContext | undefined): HTMLElement {
	const node = el('button', `pad${row ? '' : ' empty'}`);
	if (!row || !ctx) {
		node.disabled = true;
		return node;
	}
	const note = GM_DRUMS[drumBase(row.sound)] ?? GM_DRUM_DEFAULT;
	node.appendChild(el('span', 'pad-sound', row.sound));
	node.appendChild(el('span', 'pad-note', padNote(note)));
	node.title = `${row.sound}: click to hear it. A MIDI note ${note} (${padNote(note)}) plays it when recording`;
	node.addEventListener('click', () => ctx.post({ type: 'rackPad', sound: row.sound }));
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
	generator: (generator, ctx) => (generator.kind === 'drums' ? [drumRackCard(generator, ctx)] : []),
};
