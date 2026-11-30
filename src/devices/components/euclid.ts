// The Euclid cards: one per row of a drum part that is an Euclid rhythm (`bd(3,8)` in the mini-notation, or
// `.euclid(3, 8)`), with its hits, steps and rotation. Expand opens the step sequencer with its Euclid ring.
import type { DrumGeneratorRow } from '../../shared/generator.ts';
import { el } from '../../ui/dom.ts';
import { expandButton, generatorCard } from './generatorCard.ts';
import type { RackComponent, RackContext } from './types.ts';

function euclidCard(row: DrumGeneratorRow, ctx: RackContext): HTMLElement {
	const { node, head } = generatorCard('Euclid', 'euclid', ctx);
	node.dataset.card = `euclid-${row.sound}`;
	expandButton(head, ctx, 'step sequencer and its Euclid ring');
	const ring = row.euclid;
	const body = node.appendChild(el('div', 'euclid-body'));
	body.appendChild(el('span', 'euclid-sound', row.sound));
	if (ring) body.appendChild(el('span', 'euclid-numbers', `${ring.k} hits / ${ring.n} steps${ring.r ? ` / rotate ${ring.r}` : ''}`));
	return node;
}

export const euclid: RackComponent = {
	method: 'euclid',
	claims: [],
	generator: (generator, ctx) => (generator.kind === 'drums' ? generator.rows.flatMap((row) => (row.euclid ? [euclidCard(row, ctx)] : [])) : []),
};
