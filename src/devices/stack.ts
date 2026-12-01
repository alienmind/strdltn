// The Racks of the Devices view: one per selected part, one under the other, as tracks of Live show their devices.
// Each Rack sends its messages with its part's chain, so the host writes the right part; the spectrum is asked for
// once for all of them.
import type { FromDevices, RackPageState, RackView } from '../shared/devices.ts';
import { el } from '../ui/dom.ts';
import { type CardFolds, RackPanel } from './rack.ts';

export class RackStack {
	readonly root = el('div', 'racks');
	private readonly panels = new Map<number, RackPanel>();
	private readonly more = el('div', 'racks-more');
	/** The Racks whose page can be seen, by chain: the spectrum is on while one is. */
	private readonly wanting = new Set<number>();
	private spectrumOn = false;
	/** MIDI map mode, for every Rack at once: the host says, Escape ends it. */
	private mapping = false;

	constructor(
		private readonly post: (message: FromDevices) => void,
		private readonly changed: () => void,
		private readonly folds: CardFolds,
	) {
		this.root.hidden = true;
		document.addEventListener('keydown', (event) => event.key === 'Escape' && this.mapping && this.post({ type: 'rackMapMode', on: false }));
	}

	shown(): boolean {
		return !this.root.hidden;
	}

	/** The Racks the host sends, in the order of the song; `more` parts were selected beyond what is drawn. */
	set(views: RackView[], more: number): void {
		for (const [chain, panel] of this.panels) {
			if (views.some((v) => v.chain === chain)) continue;
			panel.set(undefined);
			panel.root.remove();
			this.panels.delete(chain);
			this.wanting.delete(chain);
		}
		for (const view of views) {
			const panel = this.panels.get(view.chain) ?? this.add(view.chain);
			this.root.appendChild(panel.root);
			panel.set(view);
		}
		this.more.textContent = more ? `${more} more part${more > 1 ? 's' : ''} selected: select fewer to see their Racks` : '';
		if (more) this.root.appendChild(this.more);
		else this.more.remove();
		this.root.hidden = !views.length;
		// Several Racks: each one shorter, so they fit on screen together.
		this.root.classList.toggle('multi', views.length > 1);
		this.followSpectrum();
	}

	/** Where the instrument of the part `chain` of `song` goes in its Rack, when that Rack is drawn. */
	slot(song: string, chain: number): HTMLElement | undefined {
		return this.panels.get(chain)?.slot(song);
	}

	spectrum(chain: number, bins: number[], wave?: number[]): void {
		this.panels.get(chain)?.spectrum(bins, wave);
	}

	setMapping(on: boolean): void {
		this.mapping = on;
		for (const panel of this.panels.values()) panel.setMapping(on);
	}

	/** A slider moved somewhere else: every Rack with a knob on it follows. */
	live(slider: number, value: number): void {
		for (const panel of this.panels.values()) panel.live(slider, value);
	}

	/** The page was hidden or shown. */
	visibility(): void {
		for (const panel of this.panels.values()) panel.visibility();
	}

	/** The first Rack's state, for the integration test, and how many are drawn. */
	state(): { rack?: RackPageState; racks: number } {
		const first = this.panels.values().next().value;
		return { ...(first ? { rack: first.state() } : {}), racks: this.panels.size };
	}

	private add(chain: number): RackPanel {
		const panel = new RackPanel((message) => this.fromPanel(chain, message), this.changed, this.folds);
		this.panels.set(chain, panel);
		panel.setMapping(this.mapping);
		return panel;
	}

	private fromPanel(chain: number, message: FromDevices): void {
		if (message.type === 'rackSpectrum') {
			if (message.on) this.wanting.add(chain);
			else this.wanting.delete(chain);
			return this.followSpectrum();
		}
		if (message.type === 'rackKnob' || message.type === 'rackPin' || message.type === 'rackBypass' || message.type === 'rackOrder' || message.type === 'rackAdd' || message.type === 'rackSlope' || message.type === 'rackReveal' || message.type === 'rackExpand' || message.type === 'rackPad' || message.type === 'rackBank' || message.type === 'rackStep' || message.type === 'rackClip') {
			return this.post({ ...message, chain });
		}
		this.post(message);
	}

	private followSpectrum(): void {
		const on = this.wanting.size > 0;
		if (on === this.spectrumOn) return;
		this.spectrumOn = on;
		this.post({ type: 'rackSpectrum', on });
	}
}
