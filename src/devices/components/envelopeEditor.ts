// The envelope picture of a card with its corners under the hand: a corner dragged writes the stages it moves as the
// knobs would (`rackKnob`, `move` for a slider on each step, `end` for all on release), and a knob in the hand moves
// the picture. The Amp Envelope card uses it; a filter band's envelope can too (`prefix` `lp`).
import type { Adsr } from '../../shared/envelope.ts';
import { envelopeCorners, nearestCorner } from '../../shared/envelope.ts';
import { cardEnvelope, type CardEnvelope, envelopeChanges } from '../../shared/rack/envelopeCard.ts';
import type { RackCard, RackChange } from '../../shared/rack/types.ts';
import { drawEnvelope, envelopeAt, envelopePixels } from '../../ui/envelope.ts';
import { plotBox, type PlotBox } from '../../ui/plot.ts';
import type { RackContext } from './types.ts';

/** How near a corner the hand must press, in pixels. */
const REACH = 10;

/** `card` with the values a hand moved, as if the code wrote them. */
function withValues(card: RackCard, values: ReadonlyMap<string, number>): RackCard {
	if (!values.size) return card;
	return { ...card, params: card.params.map((p) => (values.has(p.name) ? { ...p, value: values.get(p.name), kind: p.kind === 'missing' ? 'literal' : p.kind } : p)) };
}

/** The corners the hand may take: a corner whose stages are all on a pattern or a signal is not. */
function handlesOf({ free }: CardEnvelope): number[] {
	return [1, 2, 3, 4].filter((i) => (i === 1 ? free.attack : i === 2 ? free.decay || free.sustain : i === 3 ? free.sustain : free.release));
}

class EnvelopeEditor {
	readonly plot: PlotBox;
	/** The values the hand or a knob moved since the card was drawn. */
	private readonly moved = new Map<string, number>();
	private hot = -1;
	private held = -1;

	constructor(
		private readonly card: RackCard,
		private readonly defaults: Adsr,
		private readonly ctx: RackContext,
		private readonly prefix: string,
	) {
		this.plot = plotBox('env-box', 'The envelope of each note: drag a corner to change attack, decay and sustain, or release. A knob in the hand moves it too', (canvas) => {
			const envelope = this.envelope();
			drawEnvelope(canvas, { corners: envelopeCorners(envelope.adsr, envelope.scale), handles: handlesOf(envelope), hot: this.held >= 0 ? this.held : this.hot });
		});
		const { canvas } = this.plot;
		canvas.addEventListener('pointerdown', (event) => this.press(event));
		canvas.addEventListener('pointermove', (event) => (this.held < 0 ? this.hover(event) : this.drag(event)));
		canvas.addEventListener('pointerup', () => this.release());
		canvas.addEventListener('pointercancel', () => this.release());
		ctx.onMove((other, param, value) => {
			if (other.id !== card.id || !param.name.startsWith(prefix)) return;
			this.moved.set(param.name, value);
			this.plot.redraw();
		});
		ctx.onDispose(this.plot.dispose);
	}

	private envelope(): CardEnvelope {
		return cardEnvelope(withValues(this.card, this.moved), this.defaults, this.prefix);
	}

	private local(event: PointerEvent): [number, number] {
		const box = this.plot.canvas.getBoundingClientRect();
		return [event.clientX - box.left, event.clientY - box.top];
	}

	private cornerAt(event: PointerEvent): number {
		const envelope = this.envelope();
		const { clientWidth, clientHeight } = this.plot.canvas;
		const found = nearestCorner(envelopePixels(envelopeCorners(envelope.adsr, envelope.scale), clientWidth, clientHeight), ...this.local(event), REACH);
		return handlesOf(envelope).includes(found) ? found : -1;
	}

	private send(changes: RackChange[], phase: 'move' | 'end'): void {
		if (changes.length) this.ctx.post({ type: 'rackKnob', changes, phase });
	}

	private press(event: PointerEvent): void {
		const corner = this.cornerAt(event);
		if (corner < 0 || event.button !== 0) return;
		event.preventDefault();
		this.plot.canvas.setPointerCapture(event.pointerId);
		this.held = corner;
		this.ctx.hold();
		this.plot.redraw();
	}

	private hover(event: PointerEvent): void {
		const hot = this.cornerAt(event);
		this.plot.canvas.style.cursor = hot >= 0 ? 'grab' : '';
		if (hot === this.hot) return;
		this.hot = hot;
		this.plot.redraw();
	}

	private drag(event: PointerEvent): void {
		const { clientWidth, clientHeight } = this.plot.canvas;
		const [x, level] = envelopeAt(...this.local(event), clientWidth, clientHeight);
		const changes = envelopeChanges(this.card, this.envelope(), this.held, x, level, this.prefix);
		for (const change of changes) this.moved.set(change.param, change.value);
		// A slider moves the sound at once, as its knob does; a plain number is written when the hand lets go.
		this.send(
			changes.filter((c) => this.card.params.find((p) => p.name === c.param)?.kind === 'slider'),
			'move',
		);
		this.plot.redraw();
	}

	private release(): void {
		if (this.held < 0) return;
		this.held = -1;
		this.send(
			[...this.moved].map(([param, value]) => ({ card: this.card.id, param, value })),
			'end',
		);
		this.plot.redraw();
	}
}

/** The envelope picture of `card`, its corners under the hand. */
export function envelopeEditor(card: RackCard, defaults: Adsr, ctx: RackContext, prefix = ''): HTMLElement {
	return new EnvelopeEditor(card, defaults, ctx, prefix).plot.root;
}
