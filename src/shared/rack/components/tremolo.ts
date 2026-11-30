// Tremolo: superdough's amplitude modulation, its rate or sync, depth, skew, phase and shape.
import type { RackComponentSpec } from '../types.ts';

export const tremolo: RackComponentSpec = {
	method: 'tremolo',
	cards: [
		{
			kind: 'tremolo',
			title: 'Tremolo',
			summary: 'Tremolo: moves the volume up and down, by rate, depth, skew, phase and shape.',
			section: 'audio',
			order: 19,
			calls: ['tremolo', 'tremolosync', 'tremolodepth', 'tremoloskew', 'tremolophase', 'tremoloshape'],
			aliases: { trem: 'tremolo', tremdepth: 'tremolodepth', tremskew: 'tremoloskew', tremphase: 'tremolophase', tremshape: 'tremoloshape' },
			add: '.tremolo(4).tremolodepth(.5)',
		},
	],
};
