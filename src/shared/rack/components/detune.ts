// Unison: the voices of a supersaw (and a wavetable), how many, how far apart in pitch and how wide in stereo. As the
// unison of Serum or Live's Wavetable; the page draws the voices as a fan (src/devices/components/detune.ts).
import type { RackComponentSpec } from '../types.ts';

export const detune: RackComponentSpec = {
	method: 'detune',
	cards: [
		{
			kind: 'detune',
			title: 'Unison',
			summary: 'Unison: the voices of a supersaw, how many (unison), how far apart in pitch (detune) and how wide in stereo (spread).',
			section: 'source',
			order: 2,
			calls: ['detune', 'unison', 'spread'],
			aliases: { det: 'detune' },
			add: '.unison(5).detune(.2)',
		},
	],
};
