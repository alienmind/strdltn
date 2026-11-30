// Compressor: superdough's dynamics compressor, by threshold, ratio, knee, attack and release.
import type { RackComponentSpec } from '../types.ts';

export const compressor: RackComponentSpec = {
	method: 'compressor',
	cards: [
		{
			kind: 'compressor',
			title: 'Compressor',
			section: 'audio',
			order: 20,
			calls: ['compressor', 'compressorRatio', 'compressorKnee', 'compressorAttack', 'compressorRelease'],
			add: '.compressor(-20).compressorRatio(4)',
		},
	],
};
