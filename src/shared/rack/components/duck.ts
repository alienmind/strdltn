// Duck: the orbits this part ducks, and how deep, how fast and when. Not bypassable: a duck is a cable between parts.
import type { RackComponentSpec } from '../types.ts';

export const duck: RackComponentSpec = {
	method: 'duck',
	cards: [
		{
			kind: 'duck',
			title: 'Duck',
			summary: 'Duck: turns other orbits down while this part plays (a sidechain), by depth, attack and onset.',
			section: 'send',
			order: 33,
			calls: ['duck', 'duckdepth', 'duckattack', 'duckonset'],
			aliases: { duckorbit: 'duck', duckatt: 'duckattack', duckons: 'duckonset' },
			bypassable: false,
		},
	],
};
