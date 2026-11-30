// Phaser: superdough's phaser, by rate, depth, center and sweep.
import type { RackComponentSpec } from '../types.ts';

export const phaser: RackComponentSpec = {
	method: 'phaser',
	cards: [
		{
			kind: 'phaser',
			title: 'Phaser',
			summary: 'Phaser: a sweeping notch filter, by rate, depth, center and sweep.',
			section: 'audio',
			order: 22,
			calls: ['phaser', 'phaserdepth', 'phasercenter', 'phasersweep'],
			aliases: { phaserrate: 'phaser', ph: 'phaser', phd: 'phaserdepth', phasdp: 'phaserdepth', phc: 'phasercenter', phs: 'phasersweep' },
			add: '.phaser(2).phaserdepth(.5)',
		},
	],
};
