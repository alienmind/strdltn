// Control surfaces on the song in front: pads launch and stop through the same calls as a click in the Clips view, faders
// move the gains as a drag in the Faders view does. On unless `strdltn.experimental.controlSurfaces` is off. What a device's
// messages mean and what its lights show is in src/shared/controlSurface/.
import { actions, desk, type Disposable, settings, type Song } from '#host';
import type { SurfaceHost } from '../shared/controlSurface/controller';
import type { SurfaceRack } from '../shared/controlSurface/surfaceRack';
import { PAGE } from '../shared/controlSurface/deviceControls';
import type { Level } from '../shared/controlSurface/levels';
import type { MenuHand } from '../shared/controlSurface/menuHand';
import type { SurfaceMidi } from '../shared/controlSurface/midiPort';
import { PartMeters } from '../shared/controlSurface/partMeters';
import type { RingView } from '../shared/controlSurface/ring';
import type { SurfaceSession } from '../shared/controlSurface/sessionPads';
import { SimulatedLaunchkey, SimulatedMidi, SimulatedPush, type SimulatedSurface } from '../shared/controlSurface/simulator';
import { type PartLevel, type SongLevels, songLevels } from '../shared/controlSurface/songSession';
import { Surfaces } from '../shared/controlSurface/surfaces';
import { menuPage } from '../shared/controlSurface/screen/menuPage';
import { withMessage } from '../shared/controlSurface/screen/message';
import { levelsPage, type ScreenView } from '../shared/controlSurface/screen/view';
import { sliderText } from '../shared/macros';
import { tapTempoBpm } from '../shared/controls';
import type { LaunchSettings } from '../shared/launchSettings';
import type { ScopeFrame } from '../shared/protocol';
import type { CellPress } from '../shared/sessionGrid';
import type { WavePart } from '../shared/surfaceWaves';
import { LAUNCH_SECTION, launchSettings } from './launchSettings';
import { followMeters } from './meterFollow';
import type { Parts } from './parts';
import { BridgeSurfaceMidi } from './surfaceMidi';
import { surfaceMenu } from './surfaceMenu';
import { type NamePlace, SurfaceNames } from './surfaceNames';
import { VirtualSurface } from './virtualSurface';
import { SurfaceSessionEdits } from './surfaceSession';
import { SurfaceScreen } from './surfaceScreen';

const SETTING = 'experimental.controlSurfaces';

const loudest = ([left, right]: NonNullable<ScopeFrame['peak']>): number | null => (left === null ? right : right === null ? left : Math.max(left, right));
/** For this long a moved slider's live value counts more than its number in the code, which is written after the move. */
const LIVE_MS = 1000;
/** The longest wait for the engine to know a slider that was just written. */
const EVALUATE_MS = 2000;

/** The taps of eight slow beats. */
const TAPS_MS = 16_000;

const isPush = (name: string) => name.startsWith('Push');

/** What the integration test does with a simulated device in place of the hardware. */
export interface SurfaceApi {
	/** Plugs a simulated device in and connects it, whatever the setting says. Undefined takes it out again. */
	surfaceSimulate(kind: 'launchkey' | 'push' | undefined): SimulatedSurface | undefined;
	/** Messages as the hand on the simulated device sends them. */
	surfaceHand(messages: number[][]): void;
	/** The connected surfaces, their frames in the Session, and the level each column has. */
	surfaceState(): {
		names: string[];
		rings: RingView[];
		levels: (Level | undefined)[];
		session?: { playing: boolean; scene: number; launched: number[] };
		/** The device and the controls the encoders have, while they are not the levels'. */
		device?: { part: string; title?: string; controls: { label: string; value: number }[] };
		/** The pads are the part's, not the clips. */
		notes: boolean;
		/** The sounds of the pads while they are a Drum Rack's. */
		pads?: string[];
		screen: ScreenView;
	};
}

interface Simulated<Device extends SimulatedSurface = SimulatedSurface> {
	midi: SimulatedMidi;
	device: Device;
	surfaces: Surfaces;
}

export class ControlSurfaces implements SurfaceHost, Disposable {
	private surfaces?: Surfaces;
	/** The integration test's device, and the one drawn on a page. */
	private simulated?: Simulated;
	private drawn?: Simulated<SimulatedPush>;
	private readonly virtual: VirtualSurface;
	private read?: { document: Song; version: number; levels: SongLevels };
	private readonly recent = new Map<number, { value: number; at: number }>();
	/** Parts whose slider is being written, with the last value their fader sent meanwhile. */
	private readonly creating = new Map<number, number>();
	private readonly evaluations = new Set<(document: Song) => void>();
	private readonly listening: Disposable;
	private readonly screen: SurfaceScreen;
	/** The encoders with a finger on them. */
	private readonly fingers = new Set<number>();
	/** The column selected last: two can be members of one part. */
	private column?: number;
	private readonly meters = new PartMeters();
	private hasPush = false;
	private taps: number[] = [];

	/** The menu of the + and the Swap button: one for all surfaces, as the devices are. */
	readonly menu: MenuHand;
	readonly clipEdits: SurfaceSessionEdits;
	private readonly naming: SurfaceNames;

	constructor(private readonly p: Pick<Parts, 'arrangement' | 'browser' | 'mixer' | 'midi' | 'output' | 'rack' | 'sessions' | 'surfaceDevices'>) {
		this.menu = surfaceMenu(p, (text) => this.say(text));
		this.clipEdits = new SurfaceSessionEdits(p, { select: (column, clip) => this.selectClip(column, clip), say: (text) => this.say(text), launchScene: (section) => this.launchScene(section) });
		this.naming = new SurfaceNames(p, this.menu, (text) => this.say(text));
		this.screen = new SurfaceScreen(() => this.screenView(), p.output);
		this.virtual = new VirtualSurface({
			plug: (on) => this.draw(on),
			hand: (messages) => this.drawn?.midi.hand(this.drawn.device, messages),
			view: () => this.screenView(),
			parts: () => this.waveParts(),
			waves: () => followMeters(this.p as Parts),
			pick: (column) => this.selectPart(column),
		});
		this.listening = settings.onChange((touches) => {
			if (touches(`strdltn.${SETTING}`)) this.follow();
			if (touches(LAUNCH_SECTION)) this.ringMoved();
		});
		this.follow();
	}

	/** Connects or lets go as the setting says. In a remote window the devices are at another computer. */
	private follow(): void {
		const on = settings.get<boolean>(`strdltn.${SETTING}`, true) && !desk.about.remote;
		if (on === !!this.surfaces) return;
		this.surfaces?.dispose();
		this.surfaces = on ? this.connect(new BridgeSurfaceMidi(this.p.midi), (names) => {
			// A finger on a device that is pulled out never lets go.
			this.fingers.clear();
			this.screen.follow(names.some(isPush));
		}) : undefined;
		if (!on) this.screen.follow(false);
		this.ringMoved();
	}

	private connect(midi: SurfaceMidi, changed?: (names: string[]) => void): Surfaces {
		const told = (names: string[]) => {
			changed?.(names);
			this.followPush();
		};
		return new Surfaces({ midi, host: this, changed: told, log: (message) => this.p.output.line(`control surface: ${message}`) });
	}

	/** As on the device by itself, the pads of a Push are the instrument of the part until Session is pressed. */
	private followPush(): void {
		const push = this.names.some(isPush);
		if (push === this.hasPush) return;
		this.hasPush = push;
		this.p.surfaceDevices?.setNotes(push);
	}

	get rack(): SurfaceRack {
		return this.p.surfaceDevices;
	}

	get connected(): boolean {
		return this.names.length > 0;
	}

	private get all(): Surfaces[] {
		return [this.surfaces, this.drawn?.surfaces, this.simulated?.surfaces].filter((one) => one !== undefined);
	}

	private get names(): string[] {
		return this.all.flatMap((surfaces) => surfaces.names);
	}

	/** The page of the virtual Push shows what is heard of every part. */
	get drawsPeaks(): boolean {
		return this.virtual.wantsPeaks;
	}

	private waveParts(): WavePart[] {
		const picked = this.selectedPart();
		return (this.session()?.parts ?? []).map(({ name, color, muted }, column) => ({ name, muted, picked: column === picked, ...(color ? { color } : {}) }));
	}

	/** The peaks of the engine, by the labels of the parts. */
	scopes(document: Song, frames: readonly ScopeFrame[]): void {
		if (!this.hasPush || document !== this.p.mixer.front()) return;
		const heard = new Map(frames.map(({ chain, peak }) => [chain, peak ? loudest(peak) : null]));
		const peaks = (this.session()?.parts ?? []).map((_, column) => heard.get(this.label(column) ?? ''));
		this.meters.feed(peaks, Date.now());
		if (this.virtual.wantsPeaks) this.virtual.peaks({ parts: peaks.map((peak) => peak ?? null), master: heard.get('@master') ?? null });
	}

	/** What the engine calls the part. */
	private label(column: number): string | undefined {
		const chain = this.part(column)?.part.chain;
		return chain === undefined ? undefined : this.p.mixer.labels()[chain];
	}

	/** The columns of the parts on the display of a Push. */
	private get inFrame(): number[] {
		const { column } = this.rings().find(({ name }) => isPush(name)) ?? { column: 0 };
		return Array.from({ length: PAGE }, (_, i) => column + i);
	}

	/** The engine's names of the parts whose level a Push shows. */
	get metered(): string[] {
		return this.hasPush ? this.inFrame.flatMap((column) => this.label(column) ?? []) : [];
	}

	/** What the screen of a Push shows. */
	private screenView(): ScreenView {
		return withMessage(this.pageView(), this.p.surfaceDevices.messages.shown);
	}

	private pageView(): ScreenView {
		const { screen } = this.p.surfaceDevices.audio;
		if (screen) return screen;
		if (this.menu.open) return menuPage(this.menu.open);
		const session = this.session();
		if (!session) return { kind: 'text', title: '[str]dltn Live[code]', line: 'Press Sets to open a song' };
		const ring = this.rings().find(({ name }) => isPush(name)) ?? { column: 0 };
		const frame = { session, ring, selected: this.selectedPart(), fingers: this.fingers };
		const view = this.p.surfaceDevices.screen(frame) ?? levelsPage(frame, (column) => this.level(column));
		return view.kind === 'page' ? { ...view, levels: this.meters.levels(this.inFrame, Date.now()) } : view;
	}

	selectPart(column: number): void {
		const chain = this.part(column)?.part.chain;
		if (chain === undefined) return;
		this.column = column;
		this.p.surfaceDevices.select(chain);
	}

	switchPart(column: number, button: 'mute' | 'solo'): void {
		const part = this.part(column)?.part;
		if (!part) return;
		void (part.member === undefined ? this.p.mixer.toggle(part.chain, button) : this.p.mixer.toggleMember(part.member, button));
	}

	private selectClip(column: number, clip: string | undefined): void {
		this.selectPart(column);
		const [song, part] = [this.p.mixer.front(), this.part(column)?.part];
		if (song && part && clip !== undefined) this.p.surfaceDevices.clips.choose(song, { chain: part.chain, name: part.name }, clip);
	}

	name(place: NamePlace): void {
		this.naming.open(place);
	}

	selectedPart(): number | undefined {
		const { chain } = this.p.surfaceDevices;
		if (chain === undefined) return undefined;
		const levels = this.levels();
		const has = (column: number) => levels?.of(column)?.part.chain === chain;
		if (this.column !== undefined && has(this.column)) return this.column;
		const found = this.session()?.parts.findIndex((_, column) => has(column)) ?? -1;
		return found < 0 ? undefined : found;
	}

	finger(index: number, on: boolean): void {
		if (on) this.fingers.add(index);
		else this.fingers.delete(index);
	}

	/** The devices show on a surface, so they have to be up to date also while their view is hidden. */
	get showsDevices(): boolean {
		return this.connected && (this.rack.front === 'devices' || !!this.rack.notes);
	}

	touched(): void {
		this.screen.touched();
	}

	private rings(): RingView[] {
		return this.all.flatMap((surfaces) => surfaces.rings()).map((ring, color) => ({ ...ring, color }));
	}

	session(): SurfaceSession | undefined {
		return this.p.arrangement.session();
	}

	get launch(): LaunchSettings {
		return launchSettings();
	}

	launchScene(section: number): void {
		this.p.surfaceDevices.clips.release();
		this.p.arrangement.receive({ type: 'launch', section });
		if (this.launch.recordOnSceneLaunch && !this.p.surfaceDevices.take.on) this.p.surfaceDevices.record();
	}

	launchPart(column: number, press: Exclude<CellPress, 'code' | 'empty'>, row: number): void {
		this.p.surfaceDevices.clips.release(this.part(column)?.part.name);
		this.p.arrangement.receive({ type: 'launchClip', chain: column, row, ...(press === 'stop' ? {} : press) });
	}

	recordPart(column: number, section: number): void {
		this.selectPart(column);
		this.p.surfaceDevices.audio.press(column, section);
	}

	/** From the fourth tap on. */
	tapTempo(): void {
		const now = Date.now();
		this.taps = [...this.taps.filter((at) => now - at < TAPS_MS), now];
		const bpm = tapTempoBpm(this.taps);
		if (bpm === undefined) return;
		this.p.mixer.control({ type: 'tempo', bpm: Math.round(bpm) });
		this.flash(`Tempo: ${Math.round(bpm)} BPM`);
		if (this.launch.startWithTapTempo) this.start();
	}

	/** As on a Push, the first step put in while the song stands starts it. */
	start(): void {
		if (!this.session()?.playing) this.transport('play');
	}

	transport(action: 'play' | 'stop' | 'undo' | 'redo' | 'save'): void {
		if (action === 'undo' && this.p.surfaceDevices.audio.cancel()) return;
		if (action === 'save') return void actions.run('strdltn.surface.save', this.p.mixer.front()?.place);
		this.p.mixer.control({ type: 'transport', action });
	}

	private levels(): SongLevels | undefined {
		const document = this.p.mixer.front();
		if (!document) return undefined;
		if (this.read?.document !== document) this.recent.clear();
		if (this.read?.document !== document || this.read.version !== document.version) this.read = { document, version: document.version, levels: songLevels(document.text) };
		return this.read.levels;
	}

	private part(column: number): PartLevel | undefined {
		return this.levels()?.of(column, (slider) => {
			const live = this.recent.get(slider);
			return live && Date.now() - live.at < LIVE_MS ? live.value : undefined;
		});
	}

	level(column: number): Level {
		const level = this.part(column)?.level ?? { kind: 'none', reason: 'the code does not parse right now' };
		// While the slider is written the fader goes on from its own last value, not from the number still in the code.
		const sent = this.creating.get(column);
		return sent === undefined || level.kind === 'none' ? level : { ...level, value: sent };
	}

	setLevel(column: number, value: number): void {
		if (this.creating.has(column)) return void this.creating.set(column, value);
		const found = this.part(column);
		if (!found) return;
		if (!found.slider) return void this.giveSlider(column, found.part.chain, value);
		this.recent.set(found.slider.index, { value, at: Date.now() });
		this.p.mixer.moveSlider(found.slider.index, sliderText(value, found.slider));
	}

	/** The first move of a part without a slider writes one, as G of its strip does: one undo step. */
	private async giveSlider(column: number, chain: number, value: number): Promise<void> {
		const document = this.p.mixer.front();
		if (!document) return;
		this.creating.set(column, value);
		// The engine moves only the sliders of its last evaluation.
		const known = this.p.sessions.isPlaying(document) ? this.evaluation(document) : undefined;
		await this.p.mixer.toggle(chain, 'gain');
		await known;
		const last = this.creating.get(column)!;
		this.creating.delete(column);
		if (this.p.mixer.front() === document && this.part(column)?.slider) this.setLevel(column, last);
		else this.p.output.line(`control surface: part ${column + 1} got no slider in its gain`);
	}

	private evaluation(document: Song): Promise<void> {
		return new Promise((resolve) => {
			const done = () => {
				this.evaluations.delete(heard);
				clearTimeout(late);
				resolve();
			};
			const heard = (evaluated: Song) => evaluated === document && done();
			const late = setTimeout(done, EVALUATE_MS);
			this.evaluations.add(heard);
		});
	}

	evaluated(document: Song): void {
		this.evaluations.forEach((heard) => heard(document));
	}

	/** A slider moved, whoever moved it: a fader that is elsewhere has to pick it up again. */
	sliderLive(document: Song, from: number, value: number): void {
		if (!this.rings().length || document !== this.p.mixer.front()) return;
		const index = this.levels()?.sliderAt(from);
		if (index !== undefined) this.recent.set(index, { value, at: Date.now() });
	}

	waiting(column: number, value: number | undefined): void {
		const document = this.p.mixer.front();
		const slider = this.part(column)?.slider;
		if (document && slider) this.p.mixer.knobGhost(document, slider.from, value);
	}

	say(text: string): void {
		this.p.surfaceDevices.messages.say(text);
	}

	flash(text: string): void {
		this.p.surfaceDevices.messages.flash(text);
	}

	ringMoved(): void {
		followMeters(this.p as Parts);
		this.p.arrangement.setRings(this.rings());
	}

	private simulate(kind: 'launchkey' | 'push' | undefined): SimulatedSurface | undefined {
		this.simulated?.surfaces.dispose();
		this.simulated = undefined;
		this.followPush();
		this.ringMoved();
		if (!kind) return undefined;
		this.simulated = this.plug(kind === 'push' ? new SimulatedPush() : new SimulatedLaunchkey());
		return this.simulated.device;
	}

	private plug<Device extends SimulatedSurface>(device: Device): Simulated<Device> {
		const midi = new SimulatedMidi();
		const surfaces = this.connect(midi);
		midi.plug(device);
		return { midi, device, surfaces };
	}

	/** The device of the virtual Push comes or goes. */
	private draw(on: boolean): SimulatedPush | undefined {
		this.drawn?.surfaces.dispose();
		this.drawn = undefined;
		this.followPush();
		this.drawn = on ? this.plug(new SimulatedPush()) : undefined;
		this.fingers.clear();
		this.ringMoved();
		// The tab is known to be open or closed after this turn.
		queueMicrotask(() => followMeters(this.p as Parts));
		return this.drawn?.device;
	}

	private rackState(): Pick<ReturnType<SurfaceApi['surfaceState']>, 'device' | 'pads'> {
		const view = this.rack.devices();
		const pads = this.rack.pads()?.pads.flatMap((pad) => (pad ? [pad.sound] : []));
		const title = view?.devices[view.picked]?.title;
		return {
			...(view ? { device: { part: view.part, ...(title ? { title } : {}), controls: view.controls.map(({ label, value }) => ({ label, value })) } } : {}),
			...(pads ? { pads } : {}),
		};
	}

	api(): SurfaceApi {
		return {
			surfaceSimulate: (kind) => this.simulate(kind),
			surfaceHand: (messages) => this.simulated?.midi.hand(this.simulated.device, messages),
			surfaceState: () => {
				const session = this.session();
				return {
					names: this.names,
					rings: this.rings(),
					levels: (session?.parts ?? []).map((_, column) => this.part(column)?.level),
					...this.rackState(),
					notes: !!this.rack.notes,
					screen: this.screenView(),
					...(session ? { session: { playing: session.playing, scene: session.scene, launched: [...session.launches.keys()] } } : {}),
				};
			},
		};
	}

	dispose(): void {
		this.listening.dispose();
		this.screen.dispose();
		this.surfaces?.dispose();
		this.simulated?.surfaces.dispose();
		this.virtual.dispose();
	}
}
