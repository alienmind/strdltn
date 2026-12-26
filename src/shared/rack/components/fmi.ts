// FM: superdough's frequency modulation of the first operator, its index and ratio, its wave and its envelope. As
// Live's Operator with two operators; the page draws the carrier bent by the modulator (src/devices/components/fmi.ts).
import { FIRST_ALIASES, OPERATOR_ALIASES, OPERATOR_CALLS } from '../operators.ts';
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
			aliases: { fm: 'fmi', ...FIRST_ALIASES },
			add: '.fmi(2).fmh(1)',
		},
		{
			kind: 'fmops',
			title: 'FM Operators',
			summary: 'FM Operators: operators 2 to 8 (fmi2, fmh2, their waves and envelopes), each into the one before it, and the matrix (fmi31 sends 3 into 1).',
			section: 'source',
			order: 2,
			calls: OPERATOR_CALLS,
			aliases: OPERATOR_ALIASES,
			add: '.fmi2(1).fmh2(2)',
			shown: 0,
		},
	],
};
