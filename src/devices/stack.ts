// The Racks of the Devices view: one per selected part, one under the other, as tracks of Live show their devices.
// Each Rack sends its messages with its part's chain, so the host writes the right part; the spectrum is asked for
// once for all of them.
import type { FromDevices, LensCards, RackPageState, RackView, SharedView } from '../shared/devices.ts';
import type { PartHit } from '../shared/rack/hits.ts';
import type { ShareForm } from '../shared/rack/extract.ts';
import { chainsKey } from '../shared/rack/sight.ts';
import { isBodyChain } from '../shared/songFunctions.ts';
import { el } from '../ui/dom.ts';
import { type CardFolds, RackPanel } from './rack.ts';
import { SharedPanel } from './shared.ts';
import { openShareForm } from './shareForm.ts';
import { SongPlace } from './songPlace.ts';

/** The messages of a Rack that are not about its part. */
type MachineType = 'rackSpectrum' | 'rackMapMode';
const ABOUT_THE_MACHINE: ReadonlySet<string> = new Set<MachineType>(['rackSpectrum', 'rackMapMode']);
type PartMessage = Exclude<Extract<FromDevices, { type: `rack${string}` }>,{ type: MachineType }>;

function aboutAPart(message: FromDevices): message is PartMessage {
	return message.type.startsWith('rack') && !ABOUT_THE_MACHINE.has(message.type);
}

export class RackStack {
	readonly root = el('div', 'racks');
	private readonly panels = new Map<number, RackPanel>();
	/** The Racks in sight, by chain: only their parts' spectrum and wave are asked for. */
	private readonly wanting = new Set<number>();
	/** The chains asked for last (`chainsKey`), so the same set is not sent again. */
	private spectrumAsked = '';
	/** MIDI map mode, for every Rack at once: the host says, Escape ends it. */
	private mapping = false;
	/** The part whose Drum Rack the pads of a control surface play. */
	private pads?: number;
	private readonly place = new SongPlace();
	private readonly shared: SharedPanel;
	/** Tells the open form what became of it. */
	private sharing?: (refused: string | undefined) => void;

	constructor(
		private readonly post: (message: FromDevices) => void,
		private readonly changed: () => void,
		private readonly folds: CardFolds,
	) {
		this.shared = new SharedPanel(post);
		this.root.hidden = true;
		document.addEventListener('keydown', (event) => {
			if (event.key !== 'Escape') return;
			if (this.mapping) this.post({ type: 'rackMapMode', on: false });
			if (this.pads !== undefined) this.post({ type: 'rackPads', on: false });
		});
		// Beside every Rack: a Rack says itself which of its cards the hand is on.
		document.addEventListener('pointerdown', (event) => !(event.target as Element).closest('.panel.rack') && this.post({ type: 'rackTouch' }), true);
	}

	shown(): boolean {
		return !this.root.hidden;
	}

	/** The Racks the host sends, in the order of the song: every part selected, then the functions of the song, then those that are open. */
	set(parts: RackView[], shared?: SharedView, bodies: RackView[] = []): void {
		const views = [...parts, ...bodies];
		this.shared.set(shared);
		if (!views.some((view) => view.playing)) this.place.clear();
		for (const [chain, panel] of this.panels) {
			if (views.some((v) => v.chain === chain)) continue;
			panel.dispose();
			this.panels.delete(chain);
			this.wanting.delete(chain);
		}
		const fresh = bodies.find((view) => !this.panels.has(view.chain));
		const rootOf = (view: RackView) => {
			const panel = this.panels.get(view.chain) ?? this.add(view.chain);
			panel.set(view);
			return panel.root;
		};
		const nodes = [...parts.map(rootOf), ...(shared ? [this.shared.root] : []), ...bodies.map(rootOf)];
		// Put back only when the order changed: a node taken out and put back is laid out again.
		if (nodes.length !== this.root.children.length || nodes.some((node, i) => this.root.children[i] !== node)) this.root.replaceChildren(...nodes);
		this.root.hidden = !nodes.length;
		// Several Racks: each one shorter, so they fit on screen together.
		this.root.classList.toggle('multi', nodes.length > 1);
		this.followSpectrum();
		// Opened by a hand that is on a card further up.
		if (fresh) this.panels.get(fresh.chain)?.root.scrollIntoView({ block: 'nearest' });
	}

	/** The form of "Make a shared device", at the button of its Rack. */
	shareForm(chain: number, form: ShareForm, card: string | undefined): void {
		const panel = this.panels.get(chain);
		if (panel) this.sharing = openShareForm(panel.shareAnchor, form, card, (request) => this.post({ type: 'rackShare', request, chain }));
	}

	/** The host made the shared device, or says why not. */
	shareResult(refused: string | undefined): void {
		this.sharing?.(refused);
	}

	/** Where the instrument of the part `chain` of `song` goes in its Rack, when that Rack is drawn. */
	slot(song: string, chain: number): HTMLElement | undefined {
		return this.panels.get(chain)?.slot(song);
	}

	spectrum(chain: number, bins: number[], wave?: number[]): void {
		this.panels.get(chain)?.spectrum(bins, wave);
	}

	hits(chain: number, hits: PartHit[]): void {
		this.panels.get(chain)?.hits(hits);
	}

	/** What the calls of a part did, for the pictures of its cards. */
	lens(chain: number, cards: LensCards, waiting: boolean): void {
		this.panels.get(chain)?.lens(cards, waiting);
	}

	/** Where the song is: every picture that moves runs from it. */
	clock(cycle: number, cps: number): void {
		this.place.set(cycle, cps);
	}

	/** The animations in the devices on or off, for every Rack. */
	setAnimated(on: boolean): void {
		if (on === this.place.animated) return;
		this.place.animated = on;
		for (const panel of this.panels.values()) panel.animate();
	}

	setMapping(on: boolean): void {
		this.mapping = on;
		for (const panel of this.panels.values()) panel.setMapping(on);
	}

	/** The pads of a control surface play the Drum Rack of the part `chain`, or none. */
	setPads(chain: number | undefined): void {
		this.pads = chain;
		for (const [at, panel] of this.panels) panel.setPads(at === chain);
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
		const parts = [...this.panels].filter(([chain]) => !isBodyChain(chain));
		const first = parts[0]?.[1];
		return { ...(first ? { rack: first.state() } : {}), racks: parts.length };
	}

	private add(chain: number): RackPanel {
		const panel = new RackPanel((message) => this.fromPanel(chain, message), this.changed, this.folds, this.place);
		this.panels.set(chain, panel);
		panel.setMapping(this.mapping);
		panel.setPads(chain === this.pads);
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
		const asked = chainsKey(this.wanting);
		if (asked === this.spectrumAsked) return;
		this.spectrumAsked = asked;
		this.post({ type: 'rackSpectrum', on: this.wanting.size > 0, chains: [...this.wanting] });
	}
}
