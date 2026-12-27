// The Filter device (UX-8): the part's low-pass, high-pass and band-pass cards and its slope as one device, the band
// knobs on the left and the curve (../curve.ts) on the right, as an EQ Eight of Live. It stands where the first filter
// card would. The curve draws over the part's live spectrum and follows a knob in the hand. A band with an envelope
// (`lpenv`, `hpenv`, `bpenv`) draws it beside its knobs, its corners under the hand as the Amp Envelope's.
import { FILTER_ADSR } from '../../shared/envelope.ts';
import type { FilterSlope } from '../../shared/filterCurve.ts';
import type { RackCard } from '../../shared/rack/types.ts';
import { resolvedCalls } from '../../shared/rack/calls.ts';
import { el } from '../../ui/dom.ts';
import { FilterCurve } from '../curve.ts';
import { envelopeEditor } from './envelopeEditor.ts';
import { callsLine } from './generatorCard.ts';
import { titleHelp } from './help.ts';
import { moverOf, moverWave } from '../../shared/rack/movers.ts';
import { plotBox } from '../../ui/plot.ts';
import { drawWave } from '../../ui/wave.ts';
import { besideKnobs, withValues } from './picture.ts';
import { type RackComponent, type RackContext, songCps } from './types.ts';

const KINDS = ['lpf', 'hpf', 'bpf', 'ftype'];
const ENVELOPE_PREFIX: Record<string, string> = { lpf: 'lp', hpf: 'hp', bpf: 'bp' };

/** A band's envelope beside its knobs, when the code writes its amount (`.lpenv(4)`): without it superdough plays none. */
function bandEnvelope(card: RackCard, node: HTMLElement, ctx: RackContext): void {
	const prefix = ENVELOPE_PREFIX[card.kind];
	const amount = prefix && card.params.find((p) => p.name === `${prefix}env`);
	if (!prefix || !amount || amount.kind === 'missing' || card.bypassed) return;
	const plot = envelopeEditor(card, FILTER_ADSR, ctx, prefix);
	plot.root.classList.add('band-env');
	besideKnobs(node, plot.root);
	ctx.onDispose(() => plot.dispose());
}

/** The LFO of a band's cutoff, when the code writes one of its calls: superdough plays none without. */
function bandLfo(card: RackCard, node: HTMLElement, ctx: RackContext): void {
	const prefix = ENVELOPE_PREFIX[card.kind];
	const mover = (shown: RackCard) => (prefix ? moverOf(shown, prefix, songCps(ctx.view), { depth: 1, offset: -0.5 }) : undefined);
	if (card.bypassed || !mover(card)) return;
	const moved = new Map<string, number>();
	const plot = plotBox('band-lfo', 'The LFO of the cutoff over two seconds: how far it moves it, up and down', (canvas) => {
		const now = mover(withValues(card, moved));
		if (now) drawWave(canvas, { values: moverWave(now, 2, Math.max(97, Math.round(canvas.clientWidth))), range: [-Math.max(1, now.depth), Math.max(1, now.depth)], grid: [0] });
	});
	besideKnobs(node, plot.root);
	ctx.onMove((other, param, value) => {
		if (other.id !== card.id) return;
		moved.set(param.name, value);
		plot.redraw();
	});
	ctx.onDispose(() => plot.dispose());
}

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
	callsLine(node, resolvedCalls(cards.filter((c) => !c.bypassed).flatMap((c) => c.calls)).join(', '));
	titleHelp(head, cards.map((c) => c.help));
	const body = node.appendChild(el('div', 'filter-body'));
	const knobs = body.appendChild(el('div', 'filter-bands'));
	for (const card of cards) {
		// The slope is the pills of the head; its card stands for the ladder's drive and the envelope's center.
		if (card.kind === 'ftype' && !card.bypassed && card.params.every((p) => p.name === 'ftype')) continue;
		const band = knobs.appendChild(ctx.card(card));
		band.classList.add('band', card.kind);
		if (card.kind === 'ftype' && !card.bypassed) band.querySelector('.rack-knob[data-param="ftype"]')?.remove();
		bandEnvelope(card, band, ctx);
		bandLfo(card, band, ctx);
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
