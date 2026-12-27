// The Orbit card: the orbit's knob, and which other parts of the song play on the same orbit (and so share its delay,
// reverb and ducking), as Live's return tracks show what is sent to them.
import { el } from '../../ui/dom.ts';
import type { RackComponent } from './types.ts';

export const orbit: RackComponent = {
	method: 'orbit',
	claims: ['orbit'],
	draw: (card, ctx) => {
		const node = ctx.card(card);
		const peers = ctx.view.orbitPeers ?? [];
		const line = node.appendChild(el('div', 'orbit-peers', peers.length ? `With ${peers.join(', ')}` : 'Alone on it'));
		line.title = peers.length ? 'These parts play on the same orbit: they share its delay and reverb, and a duck of the orbit ducks them all' : 'No other part plays on this orbit';
		return [node];
	},
};
