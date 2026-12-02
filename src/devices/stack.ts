// The Racks of the Devices view: one per selected part, one under the other, as tracks of Live show their devices.
// Each Rack sends its messages with its part's chain, so the host writes the right part; the spectrum is asked for
// once for all of them.
import type { FromDevices, RackPageState, RackView } from '../shared/devices.ts';
import { el } from '../ui/dom.ts';
import { perf } from './perf.ts';
import { type CardFolds, RackPanel } from './rack.ts';

/** The messages of a Rack that are not about its part. */
type MachineType = 'rackSpectrum' | 'rackMapMode' | 'rackMidiDownload';
const ABOUT_THE_MACHINE: ReadonlySet<string> = new Set<MachineType>(['rackSpectrum', 'rackMapMode', 'rackMidiDownload']);
type PartMessage = Exclude<Extract<FromDevices, { type: `rack${string}` }>,{ type: MachineType }>;

function aboutAPart(message: FromDevices): message is PartMessage {
	return message.type.startsWith('rack') && !ABOUT_THE_MACHINE.has(message.type);
}

export class RackStack {
	readonly root = el('div', 'racks');
	private readonly panels = new Map<number, RackPanel>();
	/** The Racks whose page can be seen, by chain: the spectrum is on while one is. */
	private readonly wanting = new Set<number>();
	/** The chains last asked for, so an unchanged set sends nothing. */
	private spectrumAsked = '';
	/** MIDI map mode, for every Rack at once: the host says, Escape ends it. */
	private mapping = false;
	/** The chains, the Rack opened last first: past the cap, the oldest open ones are folded. */
	private order: number[] = [];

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

	/** The Racks the host sends, in the order of the song: every part selected. */
	set(views: RackView[]): void {
		for (const [chain, panel] of this.panels) {
			if (views.some((v) => v.chain === chain)) continue;
			panel.set(undefined);
			panel.root.remove();
			this.panels.delete(chain);
			this.wanting.delete(chain);
		}
		this.order = this.order.filter((chain) => views.some((v) => v.chain === chain));
		for (const view of views) if (!this.order.includes(view.chain)) this.order.push(view.chain);
		for (const view of views) if (!this.panels.has(view.chain)) this.add(view.chain);
		this.applyCap(views);
		for (const view of views) {
			const panel = this.panels.get(view.chain) ?? this.add(view.chain);
			panel.set(view);
		}
		// Moved only when the order changed: a node taken out and put back is laid out again.
		const nodes = views.flatMap((view) => this.panels.get(view.chain)?.root ?? []);
		if (nodes.some((node, i) => this.root.children[i] !== node)) this.root.replaceChildren(...nodes);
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

	/** At most `cap=N` (a perf switch) Racks open; the others fold to their chain row. A Rack folded by hand takes no place. */
	private applyCap(views: RackView[]): void {
		const flag = [...perf].find((f) => f.startsWith('cap='));
		const cap = flag ? Number(flag.slice(4)) : Infinity;
		let open = 0;
		for (const chain of this.order) {
			const panel = this.panels.get(chain);
			const view = views.find((v) => v.chain === chain);
			if (!panel || !view) continue;
			const byHand = panel.foldedByHand(view);
			panel.setCapped(!byHand && open >= cap);
			if (!byHand) open++;
		}
	}

	/** A capped Rack opened by the hand: it becomes the newest, and the oldest open one past the cap folds. */
	private promote(chain: number): void {
		this.order = [chain, ...this.order.filter((c) => c !== chain)];
		this.applyCap(this.views());
	}

	private views(): RackView[] {
		return [...this.panels.values()].flatMap((panel) => panel.current() ?? []);
	}

	private add(chain: number): RackPanel {
		const panel = new RackPanel((message) => this.fromPanel(chain, message), this.changed, this.folds, () => this.promote(chain));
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
		// Every message that writes a part names its part. Without the chain the host would write the first Rack's.
		this.post(aboutAPart(message) ? { ...message, chain } : message);
	}

	private followSpectrum(): void {
		const chains = [...this.wanting].sort((a, b) => a - b);
		const asked = chains.join(',');
		if (asked === this.spectrumAsked) return;
		this.spectrumAsked = asked;
		this.post({ type: 'rackSpectrum', on: chains.length > 0, chains });
	}
}
