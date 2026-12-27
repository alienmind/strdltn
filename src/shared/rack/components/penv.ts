// Pitch Envelope: superdough's envelope of the pitch, in semitones, with its stages, curve and anchor. As Operator's
// pitch envelope or an 808's tuning sweep; the page draws it (src/devices/components/penv.ts).
import type { RackComponentSpec } from '../types.ts';

export const penv: RackComponentSpec = {
	method: 'penv',
	cards: [
		{
			kind: 'penv',
			title: 'Pitch Envelope',
			summary: 'Pitch Envelope: how far the pitch moves in semitones (penv) over the attack, decay and release, its curve and anchor.',
			section: 'source',
			order: 3,
			calls: ['penv', 'pattack', 'pdecay', 'psustain', 'prelease', 'pcurve', 'panchor'],
			aliases: { patt: 'pattack', pdec: 'pdecay', psus: 'psustain', prel: 'prelease' },
			add: '.penv(12).pdecay(.2)',
		},
	],
};
