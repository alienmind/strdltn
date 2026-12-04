// FM: superdough's frequency modulation of the first operator, its index and ratio, its wave and its envelope. As
// Live's Operator with two operators; the page draws the carrier bent by the modulator (src/devices/components/fmi.ts).
import type { RackComponentSpec } from '../types.ts';

export const fmi: RackComponentSpec = {
	method: 'fmi',
	cards: [
		{
			kind: 'fmi',
			title: 'FM',
			summary: 'FM: a modulator bends the pitch of the sound (fmi, the index) at a ratio of its frequency (fmh), with its own wave and envelope.',
			section: 'source',
			order: 2,
			calls: ['fmi', 'fmh', 'fmwave', 'fmenv', 'fmattack', 'fmdecay', 'fmsustain', 'fmrelease'],
			aliases: { fm: 'fmi' },
			add: '.fmi(2).fmh(1)',
		},
	],
};
