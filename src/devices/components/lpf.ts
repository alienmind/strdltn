// The Filter device (UX-8): the part's low-pass, high-pass and band-pass cards and its slope as one device, the band
// knobs on the left and the curve (../curve.ts) on the right, as an EQ Eight of Live. It stands where the first filter
// card would. The curve draws over the part's live spectrum and follows a knob in the hand.
import type { FilterSlope } from '../../shared/filterCurve.ts';
import type { RackCard } from '../../shared/rack/types.ts';
import { resolvedCalls } from '../../shared/rack/calls.ts';
import { el } from '../../ui/dom.ts';
import { FilterCurve } from '../curve.ts';
import { callsLine } from './generatorCard.ts';
import { titleHelp } from './help.ts';
import type { RackComponent, RackContext } from './types.ts';

const KINDS = ['lpf', 'hpf', 'bpf', 'ftype'];

const SLOPES: [FilterSlope, string][] = [
	['12db', '12dB'],
	['24db', '24dB'],
	['ladder', 'Ladder'],
];

function slopePills(head: HTMLElement, ctx: RackContext): void {
	const slope = ctx.view.filter?.slope ?? '12db';
	const pills = head.appendChild(el('span', 'slope-pills'));
	for (const [value, label] of SLOPES) {
		const pill = pills.appendChild(el('button', `pg-pill${slope === value ? ' on' : ''}`, label));
		pill.title = value === 'ladder' ? ".ftype('ladder'): superdough's ladder worklet. The curve of a ladder is an approximation" : `.ftype('${value}')`;
		pill.addEventListener('click', () => ctx.post({ type: 'rackSlope', slope: value }));
	}
}

function filterDevice(cards: RackCard[], ctx: RackContext): HTMLElement {
	const node = el('div', 'rack-card filter-device');
	node.dataset.card = 'filter';
	const head = node.appendChild(el('div', 'card-head'));
	head.appendChild(el('span', 'title', 'Filter'));
	slopePills(head, ctx);
	// One line for the device: the band cards inside do not repeat it (devices.css).
	callsLine(node, resolvedCalls(cards.filter((c) => !c.bypassed).flatMap((c) => c.calls)));
	titleHelp(head, cards.map((c) => c.help));
	const body = node.appendChild(el('div', 'filter-body'));
	const knobs = body.appendChild(el('div', 'filter-bands'));
	for (const card of cards) {
		if (card.kind === 'ftype' && !card.bypassed) continue;
		knobs.appendChild(ctx.card(card)).classList.add('band', card.kind);
	}
	const filter = ctx.view.filter;
	const spec = filter && { ...filter, bands: filter.bands.map((b) => ({ ...b })) };
	const curve = new FilterCurve(cards, spec, { post: (message) => ctx.post(message), hold: () => ctx.hold(), wheel: (change) => ctx.wheel(change) });
	body.appendChild(curve.root);
	ctx.onMove((card, param, value) => curve.moveBand(card, param, value));
	ctx.onSpectrum((bins) => curve.setBins(bins));
	ctx.onDispose(() => curve.dispose());
	ctx.onReport(() => {
		const state = curve.state();
		return { ...(state ? { curve: state } : {}), spectrumNonzero: curve.loudBins };
	});
	return node;
}

export const lpf: RackComponent = {
	method: 'lpf',
	claims: KINDS,
	draw(card, ctx) {
		const cards = ctx.view.cards.filter((c) => KINDS.includes(c.kind));
		return cards[0] === card ? [filterDevice(cards, ctx)] : [];
	},
};
