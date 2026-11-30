// Delay: the orbit's delay send, by mix, time, feedback and sync.
import type { RackComponentSpec } from '../types.ts';

export const delay: RackComponentSpec = {
	method: 'delay',
	cards: [
		{
			kind: 'delay',
			title: 'Delay',
			summary: 'Delay: echoes of the sound on its orbit, by mix, time, feedback and sync.',
			section: 'send',
			order: 30,
			calls: ['delay', 'delaytime', 'delayfeedback', 'delaysync'],
			aliases: { delayt: 'delaytime', dt: 'delaytime', delayfb: 'delayfeedback', dfb: 'delayfeedback' },
			add: '.delay(.3).delaytime(.25).delayfeedback(.4)',
		},
	],
};
