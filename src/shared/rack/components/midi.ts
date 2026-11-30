// MIDI out: the port and channel a part's notes go to instead of the speakers (`.midi('Port').midichan(n)`). The
// page also draws the MIDI button of the Rack's head (src/devices/components/midi.ts).
import type { RackComponentSpec } from '../types.ts';

export const midi: RackComponentSpec = {
	method: 'midi',
	cards: [{ kind: 'midi', title: 'MIDI out', summary: 'MIDI out: the notes go to a MIDI port and channel instead of the speakers.', section: 'other', order: 90, calls: ['midi', 'midichan'], aliases: { midiport: 'midi' } }],
};
