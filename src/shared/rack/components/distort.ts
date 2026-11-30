// Distort: superdough's distortion, its volume and its type.
import type { RackComponentSpec } from '../types.ts';

export const distort: RackComponentSpec = {
	method: 'distort',
	cards: [
		{
			kind: 'distort',
			title: 'Distort',
			summary: 'Distort: drives the sound into distortion, with its volume and type.',
			section: 'audio',
			order: 18,
			calls: ['dist', 'distvol', 'disttype'],
			aliases: { distort: 'dist', distortvol: 'distvol', distorttype: 'disttype' },
			add: '.dist(2).distvol(.4)',
		},
	],
};
