// Sampler: where in its sample a sound starts and ends, its loop, its speed, and how it is cut short. As Live's Simpler
// in Classic mode. The page draws the sample's waveform with the handles (src/devices/components/begin.ts).
import type { RackComponentSpec } from '../types.ts';

export const begin: RackComponentSpec = {
	method: 'begin',
	cards: [
		{
			kind: 'begin',
			title: 'Sampler',
			summary: 'Sampler: the part of the sample that plays (begin, end), its loop, its speed, and how it is cut short (clip, cut).',
			section: 'source',
			order: 1,
			calls: ['begin', 'end', 'speed', 'loop', 'loopBegin', 'loopEnd', 'clip', 'cut', 'duration', 'unit'],
			aliases: { loopb: 'loopBegin', loope: 'loopEnd', legato: 'clip', dur: 'duration' },
			add: '.begin(0).end(1)',
		},
	],
};
