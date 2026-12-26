// Cards whose arguments are code: `.FX(...)`, the part's own chain of effects, as one box per effect with an arrow
// between, in the order the sound goes through them; and `.K(...)`, a Kabelsalat patch, as the chain of its modules.
import { patchModules } from '../../shared/rack/patch.ts';
import type { RackCard } from '../../shared/rack/types.ts';
import { el } from '../../ui/dom.ts';
import type { RackComponent, RackContext } from './types.ts';

function chain(card: RackCard, ctx: RackContext, boxes: readonly { name: string; full: string }[]): HTMLElement {
	const node = ctx.card({ ...card, params: [] });
	const row = el('div', 'fx-chain');
	boxes.forEach(({ name, full }, i) => {
		if (i) row.appendChild(el('span', 'rack-arrow', '\u2192'));
		const box = row.appendChild(el('span', 'fx-box'));
		for (const call of name.split(/\.(?=[a-z_]\w*\()/i).slice(0, 4)) {
			const [, title = call, value] = /^(\w+)\((.*)\)$/s.exec(call) ?? [];
			box.appendChild(el('b', '', title));
			if (value) box.appendChild(el('span', '', value));
		}
		box.title = full;
	});
	const knobs = node.querySelector('.card-knobs');
	knobs?.replaceChildren(row);
	return node;
}

export const FX: RackComponent = {
	method: 'FX',
	claims: ['FX', 'K', 'worklet'],
	draw: (card, ctx) => {
		const texts = card.params.map((p) => p.text ?? '');
		const boxes = card.kind === 'FX' ? texts.map((text) => ({ name: text.replace(/\s+/g, ''), full: text })) : texts.flatMap(patchModules);
		return [chain(card, ctx, boxes)];
	},
};
