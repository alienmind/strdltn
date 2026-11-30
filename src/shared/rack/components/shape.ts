// Shape: superdough's waveshaper and its volume.
import type { RackComponentSpec } from '../types.ts';

export const shape: RackComponentSpec = {
	method: 'shape',
	cards: [{ kind: 'shape', title: 'Shape', summary: 'Shape: a waveshaper that adds harmonics, and its volume.', section: 'audio', order: 17, calls: ['shape', 'shapevol'], aliases: { sh: 'shape' }, add: '.shape(.4)' }],
};
