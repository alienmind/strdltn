// The Amp Envelope: the envelope and level superdough applies to the sound at its source.
import type { RackComponentSpec } from '../types.ts';

export const adsr: RackComponentSpec = {
	method: 'adsr',
	cards: [
		{
			kind: 'adsr',
			title: 'Amp Envelope',
			summary: 'Amp Envelope: how each note rises, holds and fades (attack, decay, sustain, release), and its level.',
			section: 'source',
			order: 1,
			calls: ['attack', 'decay', 'sustain', 'release', 'gain', 'velocity', 'adsr', 'ad', 'ds', 'ar'],
			aliases: { att: 'attack', dec: 'decay', sus: 'sustain', rel: 'release', vel: 'velocity' },
			add: '.attack(.01).release(.2)',
			// The four envelope knobs always: a call not written shows its default and is written when turned.
			shown: 4,
		},
	],
};
