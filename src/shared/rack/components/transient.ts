// The shapers superdough runs before its filters: the transient shaper and the phase vocoder's pitch (`stretch`).
import type { RackComponentSpec } from '../types.ts';

export const transient: RackComponentSpec = {
	method: 'transient',
	cards: [
		{ kind: 'stretch', title: 'Stretch', summary: 'Stretch: moves the pitch of the finished sound by a factor, its length kept.', section: 'audio', order: 7, calls: ['stretch'], add: '.stretch(1.5)' },
		{ kind: 'transient', title: 'Transient', summary: 'Transient: makes the hit of a sound harder or softer, and its tail longer or shorter.', section: 'audio', order: 8, calls: ['transient', 'transsustain'], add: '.transient(.5)' },
	],
};
