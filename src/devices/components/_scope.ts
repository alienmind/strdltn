// The scope card: the part's own `._scope()` (or `.scope()`, `.tscope()`) drawn as its live wave form (../scope.ts).
// A Rack whose part has none ends on an Output card with the same wave.
import { isScopeCall } from '../../shared/scope.ts';
import { el } from '../../ui/dom.ts';
import { ScopeView } from '../scope.ts';
import type { RackComponent, RackContext } from './types.ts';

function scopeBox(node: HTMLElement, ctx: RackContext): void {
	const scope = new ScopeView();
	node.classList.add('output');
	node.appendChild(scope.root);
	ctx.onSpectrum((_bins, wave) => scope.setWave(wave));
	ctx.onDispose(() => scope.dispose());
	ctx.onReport(() => ({ scopeFrames: scope.frames }));
}

/** The last card of a Rack whose part has no scope call. */
export function outputCard(ctx: RackContext): HTMLElement {
	const node = el('div', 'rack-card');
	node.dataset.card = 'output';
	node.appendChild(el('div', 'card-head')).appendChild(el('span', 'title', 'Output'));
	scopeBox(node, ctx);
	return node;
}

export const _scope: RackComponent = {
	method: '_scope',
	claims: ['_scope', 'scope', 'tscope', '_tscope'],
	draw(card, ctx) {
		// One wave per Rack: a second scope call is a plain card.
		const first = ctx.view.cards.find((c) => isScopeCall(c.kind));
		const node = ctx.card(card);
		if (first !== card) return [node];
		node.querySelector('.card-knobs')?.remove();
		scopeBox(node, ctx);
		return [node];
	},
};
