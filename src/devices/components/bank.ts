// The Drum Rack card of a drum part (`bank`): its drum machine, and a pad per sound of the machine, as Live's Drum Rack.
// A pad has the color of the part while the Sequence has a row for its sound, and lights up as the sound plays; a click turns the row on (the sound is heard) or off. The
// machine button picks another that has these sounds and writes `.bank("...")`. A pad shows the MIDI note that plays
// it when recording and live: its `// @pads` note, else General MIDI (`padNotes`). In map mode a click maps it (rack.ts).
import { padNotes } from '../../shared/gmDrums.ts';
import { type DrumPart, padInUse } from '../../shared/rack/drums.ts';
import { playsHit } from '../../shared/rack/hits.ts';
import { oneSound } from '../../shared/rack/sampler.ts';
import { el } from '../../ui/dom.ts';
import { flash } from '../../ui/flash.ts';
import { callsLine, generatorCard } from './generatorCard.ts';
import { titleHelp } from './help.ts';
import { machineBox } from './machineBox.ts';
import { besideKnobs } from './picture.ts';
import type { RackComponent, RackContext } from './types.ts';

/** Pads of the Drum Rack card: 4 by 4, as Live shows one page of its Drum Rack. */
const PADS = 16;
const PITCH_CLASSES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** Live's name of a drum note: MIDI 36 is C1. */
function padNote(midi: number): string {
	return `${PITCH_CLASSES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 2}`;
}

function pad(sound: string | undefined, note: number | undefined, drums: DrumPart, ctx: RackContext): HTMLElement {
	const on = !!sound && padInUse(drums.drumRack.sounds, sound);
	const node = el('button', `pad${sound ? '' : ' empty'}${on ? ' on' : ''}`);
	if (!sound) {
		node.disabled = true;
		return node;
	}
	node.dataset.sound = sound;
	node.appendChild(el('span', 'pad-sound', sound));
	node.appendChild(el('span', 'pad-note', note === undefined ? '-' : padNote(note)));
	const action = !drums.sequence.editable ? 'click to hear it' : on ? 'click to take its row out of the Sequence, with its hits' : 'click to add its row to the Sequence';
	const played = note === undefined ? 'No MIDI note plays it' : `MIDI note ${note} (${padNote(note)}) plays it when recording and live`;
	node.title = `${sound}: ${action}. ${played}. In MIDI map mode: click, then hit a pad of your controller to play it with that pad`;
	const clip = drums.sequence.clip;
	node.addEventListener('click', () => ctx.post({ type: 'rackPad', sound, ...(clip ? { clip } : {}) }));
	return node;
}

/**
 * The pads: the sounds of the machine, then the Sequence's sounds it has not; every sound in use keeps a pad. A row
 * `bd:3` is played by the kit's `bd` pad, so it gets no second pad.
 */
function padSounds(drums: DrumPart): string[] {
	const { sounds, kit = [] } = drums.drumRack;
	const all = [...new Set([...kit, ...sounds.filter((s) => !padInUse(kit, s))])];
	if (all.length <= PADS) return all;
	const used = all.filter((s) => padInUse(sounds, s));
	const spare = all.filter((s) => !used.includes(s)).slice(0, Math.max(0, PADS - used.length));
	return all.filter((s) => used.includes(s) || spare.includes(s)).slice(0, PADS);
}

function drumRackCard(drums: DrumPart, ctx: RackContext): HTMLElement {
	const { node, head } = generatorCard('Drum Rack', 'drum-rack', ctx);
	node.dataset.card = 'drum-rack';
	const { bank, sounds } = drums.drumRack;
	const shown = padSounds(drums);
	const notes = padNotes(shown, ctx.view.pads);
	const button = head.appendChild(el('button', 'tool bank-button', bank ?? 'no drum machine'));
	button.title = sounds.length ? 'Pick another drum machine that has these sounds: writes .bank("...")' : 'The sounds are not read from one string';
	button.disabled = !sounds.length;
	button.addEventListener('click', () => ctx.post({ type: 'rackBank' }));
	callsLine(node, bank ? 'bank' : '');
	titleHelp(head, [drums.drumRack.help]);
	const body = node.appendChild(el('div', 'drum-body'));
	const machine = machineBox(bank, ctx);
	if (machine) body.appendChild(machine);
	const pads = body.appendChild(el('div', 'pads'));
	// Bottom-up, four to a row, as Live lays out its pads: the first sound at the bottom left.
	for (let row = 3; row >= 0; row--) for (let column = 0; column < 4; column++) pads.appendChild(pad(shown[row * 4 + column], notes[row * 4 + column], drums, ctx));
	const sounding = [...pads.querySelectorAll<HTMLElement>('.pad[data-sound]')];
	ctx.onHit((hit) => sounding.forEach((node) => playsHit(node.dataset.sound ?? '', hit) && flash(node)));
	return node;
}

export const bank: RackComponent = {
	method: 'bank',
	// A drum part's `bank` card, which the model hands over in `view.drums.claims`.
	claims: ['bank'],
	draw(card, ctx) {
		const node = ctx.card(card);
		const machine = machineBox(oneSound(card.params[0]?.text ?? '')?.name, ctx);
		if (machine) besideKnobs(node, machine);
		return [node];
	},
	lead: (ctx) => (ctx.view.drums ? [drumRackCard(ctx.view.drums, ctx)] : []),
};
