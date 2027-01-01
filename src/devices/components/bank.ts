// The Drum Rack card of a drum part (`bank`): its drum machine, and a pad per sound of the machine, as Live's Drum Rack.
// A pad has the color of the part while the Sequence has a row for its sound, and lights up as the sound plays. A tap plays it
// (src/extension/padTaps.ts), and the button with the red arrow writes what was tapped last. The
// machine button picks another that has these sounds and writes `.bank("...")`. A pad shows the MIDI note that plays
// it when recording and live: its `// @pads` note, else General MIDI (`padNotes`). In map mode a click maps it (rack.ts).
import type { PadView } from '../../shared/padTaps.ts';
import { type DrumPart, padSounds, withNotes } from '../../shared/rack/drums.ts';
import { playsHit } from '../../shared/rack/hits.ts';
import { oneSound } from '../../shared/rack/sampler.ts';
import { el } from '../../ui/dom.ts';
import { flash } from '../../ui/flash.ts';
import { showMenuUnder } from '../../ui/menu.ts';
import { captureButton, padGrid } from '../../ui/padGrid.ts';
import { callsLine, generatorCard } from './generatorCard.ts';
import { titleHelp } from './help.ts';
import { machineBox } from './machineBox.ts';
import { besideKnobs } from './picture.ts';
import type { RackComponent, RackContext } from './types.ts';

/** The row of a pad in the Sequence, by hand: a right click. */
function padMenu({ sound, used }: PadView, node: HTMLElement, clip: string | undefined, ctx: RackContext): void {
	const label = used ? `Take the row of ${sound} out, with its hits` : `Add a row for ${sound}`;
	showMenuUnder(node.getBoundingClientRect(), [{ label, run: () => ctx.post({ type: 'rackPad', sound, ...(clip ? { clip } : {}) }) }]);
}

function drumRackCard(drums: DrumPart, ctx: RackContext): HTMLElement {
	const { node, head } = generatorCard('Drum Rack', 'drum-rack', ctx);
	node.dataset.card = 'drum-rack';
	const { bank, sounds } = drums.drumRack;
	const { clip, editable } = drums.sequence;
	const button = head.appendChild(el('button', 'tool bank-button', bank ?? 'no drum machine'));
	button.title = sounds.length ? 'Pick another drum machine that has these sounds: writes .bank("...")' : 'The sounds are not read from one string';
	button.disabled = !sounds.length;
	button.addEventListener('click', () => ctx.post({ type: 'rackBank' }));
	head.appendChild(captureButton(() => ctx.post({ type: 'rackCapture', ...(clip ? { clip } : {}) }))).disabled = !editable;
	callsLine(node, bank ? 'bank' : '');
	titleHelp(head, [drums.drumRack.help]);
	const body = node.appendChild(el('div', 'drum-body'));
	const machine = machineBox(bank, ctx);
	if (machine) body.appendChild(machine);
	const pads = body.appendChild(padGrid(withNotes(padSounds(drums), sounds, ctx.view.pads), {
		tap: (sound) => ctx.post({ type: 'rackTap', sound }),
		...(editable ? { menu: (pad, node) => padMenu(pad, node, clip, ctx), hint: 'Right-click: its row in the Sequence. In MIDI map mode: click, then hit a pad of your controller to play it with that pad' } : {}),
	}));
	const sounding = [...pads.querySelectorAll<HTMLElement>('.pad[data-sound]')];
	if (sounding.length) ctx.post({ type: 'rackLoadPads', sounds: sounding.map((node) => node.dataset.sound ?? '') });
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
