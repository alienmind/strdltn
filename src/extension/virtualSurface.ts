// The virtual Push: a tab with a control surface drawn on it (src/surface/). It is plugged into the control surfaces as a device is, so
// what its buttons do and what its display shows is theirs.
import { actions, type Disposable, type PageTab, settings, views } from '#host';
import type { SimulatedPush } from '../shared/controlSurface/simulator';
import type { WavePart, WavePeaks } from '../shared/surfaceWaves';
import type { ScreenView } from '../shared/controlSurface/screen/view';
import { type FromVirtualSurface, isSkin, type Skin, type ToVirtualSurface, virtualSurfaceProblem } from '../shared/virtualSurface';
import { setPage } from './surface';
import { LOGO_MS } from './surfaceScreen';

const SETTING = 'strdltn.virtualSurface.skin';
/** As often as a device gets its lights. */
const LOOK_MS = 50;

export interface VirtualSurfaceHost {
	/** Plugs the device in, or takes it out. */
	plug(on: boolean): SimulatedPush | undefined;
	hand(messages: number[][]): void;
	view(): ScreenView;
	/** The parts of the song in front, for their waves. */
	parts(): WavePart[];
	/** The waves came into sight or went. */
	waves(): void;
	pick(column: number): void;
}

export class VirtualSurface implements Disposable {
	private tab?: PageTab;
	private device?: SimulatedPush;
	private timer?: ReturnType<typeof setInterval>;
	private waves = false;
	/** Our logo is on the display when it comes, as on a real one, until a hand touches it. */
	private logoUntil = 0;
	/** What the page has, as JSON: only a change is sent. */
	private readonly sent = new Map<ToVirtualSurface['type'], string>();
	private readonly ends: Disposable[];

	constructor(private readonly host: VirtualSurfaceHost) {
		this.ends = [
			actions.register('strdltn.virtualSurface', () => this.show()),
			settings.onChange((touches) => {
				if (touches(SETTING)) this.look();
			}),
		];
	}

	show(): void {
		if (this.tab) return this.tab.reveal();
		const tab = views.tab({ kind: 'strdltn.virtualSurface', title: 'strdltn::Virtual Push', beside: true, keep: true });
		this.tab = tab;
		this.device = this.host.plug(true);
		this.logoUntil = Date.now() + LOGO_MS;
		tab.page.hear((message: FromVirtualSurface) => this.heard(message));
		tab.onClose(() => this.closed());
		setPage(tab.page, { name: 'surface' });
		this.timer = setInterval(() => this.look(), LOOK_MS);
	}

	private closed(): void {
		clearInterval(this.timer);
		this.tab = undefined;
		this.device = undefined;
		this.waves = false;
		this.sent.clear();
		this.host.plug(false);
	}

	private heard(message: FromVirtualSurface): void {
		if (virtualSurfaceProblem(message)) return;
		if (message.type === 'hand') {
			this.logoUntil = 0;
			return this.host.hand(message.messages);
		}
		if (message.type === 'waves') {
			this.waves = message.on;
			return this.host.waves();
		}
		if (message.type === 'pick') return this.host.pick(message.column);
		this.sent.clear();
		this.look();
	}

	private get skin(): Skin {
		const skin = settings.get<string>(SETTING, 'push');
		return isSkin(skin) ? skin : 'push';
	}

	private look(): void {
		if (!this.device || !this.tab) return;
		this.post({ type: 'skin', skin: this.skin });
		this.post({ type: 'lights', lights: { pads: this.device.pads(), buttons: [...this.device.lights] } });
		this.post({ type: 'screen', view: Date.now() < this.logoUntil ? { kind: 'logo' } : this.host.view() });
		if (this.waves) this.post({ type: 'parts', parts: this.host.parts() });
	}

	/** The page shows the waves of the parts, and needs their peaks. */
	get wantsPeaks(): boolean {
		return this.waves;
	}

	/** What is heard of each part now, about 20 times a second. */
	peaks(peaks: WavePeaks): void {
		void this.tab?.page.post({ type: 'peaks', peaks } satisfies ToVirtualSurface);
	}

	private post(message: ToVirtualSurface): void {
		const text = JSON.stringify(message);
		if (this.sent.get(message.type) === text) return;
		this.sent.set(message.type, text);
		void this.tab?.page.post(message);
	}

	dispose(): void {
		this.ends.forEach((end) => end.dispose());
		this.tab?.close();
	}
}
