// Where the sound goes besides its orbit: an audio bus that a `bmod` elsewhere listens to, the dry level, the outputs
// of the audio interface.
import type { RackComponentSpec } from '../types.ts';

export const bus: RackComponentSpec = {
	method: 'bus',
	cards: [
		{ kind: 'bus', title: 'Bus', summary: 'Bus: sends the sound to an audio bus (bus) at a level (busgain), where .bmod({ bus }) of another part listens.', section: 'send', order: 33, calls: ['bus', 'busgain'], aliases: { bgain: 'busgain' }, add: '.bus(1)' },
		{ kind: 'dry', title: 'Dry', summary: 'Dry: how much of the sound goes straight out, beside its reverb, delay and bus.', section: 'send', order: 35, calls: ['dry'], add: '.dry(.5)' },
		{ kind: 'channels', title: 'Outputs', summary: 'Outputs: the channels of the audio interface the orbit plays on.', section: 'send', order: 36, calls: ['channels'], aliases: { ch: 'channels' }, add: '.channels("1:2")' },
	],
};
