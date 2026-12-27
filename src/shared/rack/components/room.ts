// Reverb: the orbit's reverb send, by mix, size, fade, low-pass, dim and impulse response.
import type { RackComponentSpec } from '../types.ts';

export const room: RackComponentSpec = {
	method: 'room',
	cards: [
		{
			kind: 'room',
			title: 'Reverb',
			summary: 'Reverb: the room the orbit plays in, by mix, size, fade, low-pass, dim and impulse response.',
			section: 'send',
			order: 31,
			calls: ['room', 'size', 'roomfade', 'roomlp', 'roomdim', 'ir', 'irspeed', 'irbegin'],
			aliases: { roomsize: 'size', sz: 'size', rsize: 'size', rfade: 'roomfade', rlp: 'roomlp', rdim: 'roomdim', iresponse: 'ir' },
			add: '.room(.3).size(2)',
		},
	],
};
