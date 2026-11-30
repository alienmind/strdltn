// The Drum Rack card of a drum part (`bank`): its drum machine, and a pad per sound its Sequence plays, as Live's Drum
// Rack. The machine button picks another that has these sounds and writes `.bank("...")`; a click on a pad plays the
// sound once, and the pad shows the General MIDI note that plays it when recording.
import { drumBase, GM_DRUM_DEFAULT, GM_DRUMS } from '../../shared/gmDrums.ts';
import type { DrumPart } from '../../shared/rack/drums.ts';
import { el } from '../../ui/dom.ts';
import { callsLine, generatorCard } from './generatorCard.ts';
import { titleHelp } from './help.ts';
import type { RackComponent, RackContext } from './types.ts';

/** Pads of the Drum Rack card: 4 by 4, as Live shows one page of its Drum Rack. */
const PADS = 16;
const PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** Live's name of a drum note: MIDI 36 is C1. */
function padNote(midi: number): string {
	return `${PITCH_CLASSES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 2}`;
}

function pad(sound: string | undefined, ctx: RackContext): HTMLElement {
	const node = el('button', `pad${sound ? '' : ' empty'}`);
	if (!sound) {
		node.disabled = true;
		return node;
	}
	const note = GM_DRUMS[drumBase(sound)] ?? GM_DRUM_DEFAULT;
	node.appendChild(el('span', 'pad-sound', sound));
	node.appendChild(el('span', 'pad-note', padNote(note)));
	node.title = `${sound}: click to hear it. A MIDI note ${note} (${padNote(note)}) plays it when recording`;
	node.addEventListener('click', () => ctx.post({ type: 'rackPad', sound }));
	return node;
}

function drumRackCard(drums: DrumPart, ctx: RackContext): HTMLElement {
	const { node, head } = generatorCard('Drum Rack', 'drum-rack', ctx);
	node.dataset.card = 'drum-rack';
	const { bank, sounds } = drums.drumRack;
	const button = head.appendChild(el('button', 'tool bank-button', bank ?? 'no drum machine'));
	button.title = sounds.length ? 'Pick another drum machine that has these sounds: writes .bank("...")' : 'The sounds are not read from one string';
	button.disabled = !sounds.length;
	button.addEventListener('click', () => ctx.post({ type: 'rackBank' }));
	callsLine(node, bank ? ['bank'] : []);
	titleHelp(head, [drums.drumRack.help]);
	const pads = node.appendChild(el('div', 'pads'));
	// Bottom-up, four to a row, as Live lays out its pads: the first sound at the bottom left.
	for (let row = 3; row >= 0; row--) for (let column = 0; column < 4; column++) pads.appendChild(pad(sounds[row * 4 + column], ctx));
	if (sounds.length > PADS) node.title = `${sounds.length - PADS} more sounds than pads: Expand the Sequence to see them all`;
	return node;
}

export const bank: RackComponent = {
	method: 'bank',
	// A drum part's `bank` card, which the model hands over in `view.drums.claims`.
	claims: ['bank'],
	lead: (ctx) => (ctx.view.drums ? [drumRackCard(ctx.view.drums, ctx)] : []),
};
