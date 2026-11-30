// The Amp Envelope: the envelope and level superdough applies to the sound at its source.
import type { RackComponentSpec } from '../types.ts';

export const adsr: RackComponentSpec = {
	method: 'adsr',
	cards: [
		{
			kind: 'adsr',
			title: 'Amp Envelope',
			section: 'source',
			order: 1,
			calls: ['attack', 'decay', 'sustain', 'release', 'gain', 'velocity'],
			aliases: { att: 'attack', dec: 'decay', sus: 'sustain', rel: 'release', vel: 'velocity' },
			add: '.attack(.01).release(.2)',
		},
	],
};
