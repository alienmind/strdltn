// The Rack of the part in front for the control surfaces: the devices their encoders turn while the Devices view is in
// front, and the Drum Rack their pads play once its title is clicked. It reads what the Devices view shows and writes
// through the Rack as a hand on a knob does. The rules are in src/shared/controlSurface/.
import { type Disposable, disposable, notices, type Song } from '#host';
import type { FromDevices, RackView, ToDevices } from '../shared/devices';
import type { SurfaceRack } from '../shared/controlSurface/controller';
import type { ClipButton, PlainButton } from '../shared/controlSurface/model';
import { type DeviceControl, DevicePicker, type DeviceView, DRUM_RACK } from '../shared/controlSurface/deviceControls';
import { surfacePads, type SurfacePads } from '../shared/controlSurface/drumPads';
import { padOf, rowChanges } from '../shared/controlSurface/drumRows';
import { devicePage, type ScreenFrame, type ScreenView } from '../shared/controlSurface/screen/view';
import { ViewFront, type SurfaceView } from '../shared/controlSurface/viewFront';
import { findKnobs } from '../shared/knob';
import { padSounds } from '../shared/rack/drums';
import { keysInSight, type SurfaceKeys, type SurfaceSteps, surfaceScale } from '../shared/controlSurface/notePads';
import { drumStepControls } from '../shared/controlSurface/stepControls';
import type { HeldStep } from '../shared/controlSurface/stepHold';
import { readSongScale } from '../shared/songScale';
import type { RackChange, RackParam } from '../shared/rack/types';
import { viewMessageProblem } from '../shared/viewMessages';
import { onStrudelSelection } from './editorSelection';
import { SurfaceAudio } from './surfaceAudio';
import { SurfaceClips } from './surfaceClips';
import { SurfaceDrums } from './surfaceDrums';
import { SurfaceMessages } from './surfaceMessages';
import { SurfaceSettingsPages } from './surfaceSettings';
import { SurfaceTake } from './surfaceTake';
import { isSetting, type SettingsPage } from '../shared/controlSurface/settingsPage';
import { gridSteps } from '../shared/noteGrids';
import { type HeldPart, SurfaceHeldStep } from './surfaceHeldStep';
import { choosePart } from './partChoice';
import type { Parts } from './parts';

/** A plain number is written this long after the last turn: one edit for a gesture. */
const SETTLE_MS = 300;
/** For this long the value of a moved control counts more than the one in the code, which follows it. */
const LIVE_MS = 1500;

type Touch = Extract<FromDevices, { type: 'rackTouch' | 'rackPads' }>;

export function isSurfaceTouch(message: FromDevices): message is Touch {
	return message.type === 'rackTouch' || message.type === 'rackPads';
}

export class SurfaceDevices implements SurfaceRack, Disposable {
	readonly clips: SurfaceClips;
	readonly messages = new SurfaceMessages();
	/** Every note on the pads in Note mode, not the scale alone. */
	chromatic = false;
	private readonly picker = new DevicePicker();
	private readonly view = new ViewFront();
	private racks: readonly RackView[] = [];
	/** The part a hand touched last, by name: one of several Racks. */
	private part?: string;
	private noteMode = false;
	private readonly drums: SurfaceDrums;
	readonly take: SurfaceTake;
	readonly audio: SurfaceAudio;
	private readonly pages: SurfaceSettingsPages;
	private readonly held = new SurfaceHeldStep(SETTLE_MS);
	/** The steps of a cycle the pads show. Undefined: those the row or the clip has. */
	private stepRate?: number | undefined;
	/** The part that was added and has no Rack yet. */
	private awaited?: string;
	/** The part whose Drum Rack the pads play. */
	private padsOf?: string;
	private readonly live = new Map<string, { value: number; at: number }>();
	private pending = new Map<string, RackChange>();
	/** As `pending`, of the controls with names. */
	private chosen = new Map<string, { card: string; param: string; value: string }>();
	private pendingChain = 0;
	/** The row of a Drum Rack being turned: its values by the name of the control. */
	private row?: { rack: RackView; sound: string; turned: Map<string, number> };
	private timer?: ReturnType<typeof setTimeout>;
	/** The CCs the song's sliders have (`.knob(cc)`), as of `version`. */
	private knobs?: { document: Song; version: number; ccs: ReadonlySet<number> };
	private readonly ends: Disposable[];

	constructor(private readonly p: Pick<Parts, 'arrangement' | 'audioTakes' | 'clips' | 'controlSurfaces' | 'devices' | 'fadersSight' | 'machine' | 'midi' | 'mixer' | 'mixerPlace' | 'padTaps' | 'partsShown' | 'rack'>) {
		this.clips = new SurfaceClips(p, this.messages);
		this.drums = new SurfaceDrums(p, this.clips, this.messages);
		this.pages = new SurfaceSettingsPages(p);
		this.audio = new SurfaceAudio(p);
		this.take = new SurfaceTake(p, this.clips, this.drums, () => this.pages.recordGrid);
		this.view.sight('faders', p.mixerPlace.visible);
		this.view.sight('devices', p.devices.visible);
		this.ends = [
			p.mixerPlace.onDidChangeVisible((visible) => this.sight('faders', visible)),
			p.devices.place.onDidChangeVisible((visible) => this.sight('devices', visible)),
			onStrudelSelection(() => this.leavePads()),
			disposable(() => clearTimeout(this.timer)),
			this.held,
			this.take,
			this.pages,
		];
	}

	private sight(view: SurfaceView, visible: boolean): void {
		this.view.sight(view, visible);
		if (view === 'devices' && !visible) this.leavePads();
	}

	/** What the Devices view is sent: the cards of the parts shown, and the sliders that move. */
	heard(message: ToDevices): void {
		if (message.type === 'racks') {
			this.racks = message.racks;
			this.arrive();
			if (this.padsOf !== undefined && !this.pads()) this.leavePads();
		} else if (message.type === 'rackLive') this.live.set(`${message.slider}`, { value: message.value, at: Date.now() });
	}

	/** A hand on a card, on the title of the Drum Rack, or beside them. */
	touch(message: Touch): void {
		if (viewMessageProblem('rack', message)) return;
		this.view.touched('devices');
		const rack = this.racks.find((r) => r.chain === message.chain);
		if (rack) this.part = rack.name;
		if (message.type === 'rackPads') return this.play(message.on && rack?.drums ? rack.name : undefined);
		if (message.card !== DRUM_RACK) this.leavePads();
		if (rack && message.card !== undefined) this.pickIn(rack, message.card);
	}

	/** A hand in the Faders view or in the Clips view. */
	touchedElsewhere(view?: SurfaceView): void {
		if (view) this.view.touched(view);
		this.leavePads();
	}

	private pickIn(rack: RackView, card: string): void {
		const view = this.picker.view(rack);
		if (view.devices[view.picked]?.id !== card && view.devices.some((d) => d.id === card)) this.picker.pick(view.key, card);
	}

	private get rack(): RackView | undefined {
		return this.racks.find((r) => r.name === this.part) ?? this.racks[0];
	}

	/** Part `chain` under the encoders, and in the Devices view. The caret stays where it is. */
	select(chain: number): void {
		this.leaveSetup();
		this.leavePads();
		this.picker.close();
		if (this.p.partsShown.mode('devices') === 'chosen' || !this.racks.some((r) => r.chain === chain)) choosePart(this.p, 'devices', chain);
		const rack = this.racks.find((r) => r.chain === chain);
		if (rack) this.part = rack.name;
		this.leavePads();
	}

	/** A part that was just added: in front as soon as its Rack is read, a drum part with its pads under the hand. */
	added(chain: number, name: string): void {
		this.show('devices');
		this.select(chain);
		// The pads of an audio part are its clips: an empty one records.
		if (this.audio.isAudio(chain)) this.setNotes(false);
		this.awaited = name;
		this.arrive();
	}

	/** In Note mode another part can have come under the encoders. */
	private arrive(): void {
		const rack = this.racks.find((r) => r.name === this.awaited);
		if (rack) {
			this.awaited = undefined;
			this.part = rack.name;
			if (rack.drums) this.pick(DRUM_RACK);
		}
		if (this.noteMode) this.leavePads();
		this.loadPads();
	}

	/** What the part under the encoders can still take. */
	get addable(): { chain: number; name: string; addable: RackView['addable'] } | undefined {
		return this.rack && { chain: this.rack.chain, name: this.rack.name, addable: this.rack.addable };
	}

	/** What Swap changes besides the sound of the part: the picked pad of an open Drum Rack, or the picked effect. */
	get swappable(): { pad: string; bank?: string | undefined } | { card: string; title: string } | undefined {
		const view = this.front === 'devices' ? this.shown() : undefined;
		const pad = view?.open ? view.drum?.pads[view.drum.picked] : undefined;
		if (pad) return { pad: pad.sound, bank: this.rack?.drums?.drumRack.bank };
		const device = view?.devices[view.picked];
		return device?.switches ? { card: device.id, title: device.title } : undefined;
	}

	swapPad(sound: string, variation: number): void {
		const rack = this.padRack ?? this.rack;
		if (rack) this.drums.vary(rack, sound, variation);
	}

	/** The new device has the place of the old one, and the encoders. */
	swapCard(card: string, kind: string): void {
		const { rack } = this;
		if (!rack) return;
		this.write();
		void this.p.rack.handle({ type: 'rackAdd', kind, replace: card, chain: rack.chain });
		// A pattern effect is named by its place, the others by their kind.
		this.pick(/^p\d+$/.test(card) ? card : kind);
	}

	/** The part under the encoders. */
	get chain(): number | undefined {
		return this.rack?.chain;
	}

	// ---- the encoders

	get front(): SurfaceView {
		return this.view.now;
	}

	show(view: SurfaceView): void {
		this.leaveSetup();
		this.picker.close();
		this.view.touched(view);
		if (view === 'faders') this.leavePads();
		void (view === 'devices' ? this.p.devices.place : this.p.mixerPlace).reveal();
	}

	get settings(): SettingsPage | undefined {
		return this.pages.page;
	}

	showSettings(page: SettingsPage | undefined): void {
		this.pages.show(page);
	}

	/** Another view was asked for. Quantize has its page for as long as it is held. */
	private leaveSetup(): void {
		if (this.pages.page === 'launch') this.pages.show(undefined);
	}

	/** The bars of the next clip New makes, or of the next take of an audio part. */
	get newBars(): number {
		return (this.audio.isAudio(this.chain) ? this.audio.bars : undefined) ?? this.clips.bars;
	}

	set newBars(bars: number) {
		if (this.audio.isAudio(this.chain)) this.audio.setBars(bars);
		else this.clips.bars = bars;
	}

	quantize(only?: string | number): void {
		const document = this.p.mixer.front();
		if (!document || !this.rack) return;
		const { to, swing } = this.pages.now;
		this.write();
		if (this.rack.drums) this.drums.quantize(this.rack, { to: gridSteps(to), swing, only: typeof only === 'string' ? only : undefined });
		else this.clips.quantize(document, this.rack, gridSteps(to), typeof only === 'number' ? only : undefined);
		this.messages.say(`${only === undefined ? 'the clip' : typeof only === 'string' ? only : 'that note'} is on the nearest ${to}`, 2000);
	}

	devices(): DeviceView | undefined {
		const settings = this.pages.view();
		if (settings) return settings;
		const view = this.front === 'devices' || this.held.on ? this.shown() : undefined;
		return view && this.held.over(view);
	}

	private shown(): DeviceView | undefined {
		const { rack } = this;
		return rack && this.picker.view(rack, (card, param) => this.liveValue(rack, card, param));
	}

	/** What a surface with a screen shows of the picked device. Undefined while the levels are in front. */
	screen(frame: ScreenFrame): ScreenView | undefined {
		const settings = this.pages.view(true);
		if (settings) return devicePage(settings, { cards: [] }, frame);
		if (this.front !== 'devices' && !this.held.on) return undefined;
		const { rack } = this;
		const now = this.shown();
		const view = now && this.held.over(now, true);
		return rack && view ? devicePage(view, rack, frame) : { kind: 'text', title: 'Devices', line: 'Press a button below to see the devices of a part' };
	}

	private liveValue(rack: RackView, card: string, param: Pick<RackParam, 'name' | 'slider'>): number | undefined {
		const heard = this.live.get(param.slider === undefined ? this.place(rack.name, card, param.name) : `${param.slider}`);
		return heard && Date.now() - heard.at < LIVE_MS ? heard.value : undefined;
	}

	private place(part: string, card: string, param: string): string {
		return `${part}/${card}/${param}`;
	}

	pick(id: string): void {
		const view = this.shown();
		if (!view) return;
		this.picker.pick(view.key, id);
		if (id === DRUM_RACK) this.setPads(view.part);
		else this.leavePads();
	}

	open(on: boolean): void {
		const view = this.shown();
		if (!on || !view) return this.picker.close();
		this.picker.open(view);
		if (view.drum) this.setPads(view.part);
	}

	remove(id: string): void {
		this.change({ card: id, remove: true });
	}

	bypass(id: string): void {
		this.change({ card: id });
	}

	move(id: string, by: number): void {
		const { rack } = this;
		const section = rack?.cards.find((card) => card.id === id)?.section;
		const order = rack?.cards.filter((card) => card.movable && card.section === section).map((card) => card.id) ?? [];
		const at = order.indexOf(id);
		const other = order[at + by];
		if (!rack || other === undefined) return;
		this.write();
		[order[at], order[at + by]] = [other, id];
		void this.p.rack.handle({ type: 'rackOrder', order, chain: rack.chain });
		// A card is named by its place, so the moved one has the name of the other now.
		this.pick(other);
	}

	private change(card: { card: string; remove?: boolean }): void {
		const { rack } = this;
		// A turn that waits would be written over the edit.
		this.write();
		if (rack) void this.p.rack.handle({ type: 'rackBypass', ...card, chain: rack.chain });
	}

	bank(page: number): void {
		if (this.settings) return;
		const view = this.shown();
		const device = view?.devices[view.picked];
		if (view && device) this.picker.pick(view.key, device.id, page);
	}

	page(by: 1 | -1): void {
		if (this.settings) return;
		const view = this.shown();
		if (view) this.picker.turn(view, by);
	}

	/** As a knob of the card: a slider moves the sound at once, a plain number is written when the hand rests. */
	setControl(control: DeviceControl, value: number): void {
		if (isSetting(control)) return this.pages.turn(control, value);
		const { rack } = this;
		if (!rack) return;
		if (SurfaceHeldStep.owns(control)) return this.held.turn(control, value);
		const change = { card: control.card, param: control.param, value };
		const at = Date.now();
		if (control.slider !== undefined) {
			this.live.set(`${control.slider}`, { value, at });
			return void this.p.rack.handle({ type: 'rackKnob', changes: [change], phase: 'move', chain: rack.chain });
		}
		const sound = padOf(control.card);
		if (sound !== undefined) return this.turnRow(rack, sound, control, value);
		if (this.pendingChain !== rack.chain) this.write();
		const key = this.place(rack.name, control.card, control.param);
		this.live.set(key, { value, at });
		const name = control.options?.[value];
		if (name === undefined) this.pending.set(key, change);
		else this.chosen.set(key, { card: control.card, param: control.param, value: name });
		this.pendingChain = rack.chain;
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.write(), SETTLE_MS);
	}

	/** How a row of the Sequence plays is in the string of the part: written when the hand rests, as a plain number is. */
	private turnRow(rack: RackView, sound: string, control: DeviceControl, value: number): void {
		if (this.row?.sound !== sound || this.row.rack.chain !== rack.chain) this.write();
		this.row ??= { rack, sound, turned: new Map() };
		this.row.turned.set(control.param, value);
		this.live.set(this.place(rack.name, control.card, control.param), { value, at: Date.now() });
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.write(), SETTLE_MS);
	}

	/** One after the other: each change is worked out from the code the one before left. */
	private async writeRow(): Promise<void> {
		const { row } = this;
		this.row = undefined;
		if (!row) return;
		const rack = this.racks.find((r) => r.chain === row.rack.chain && r.name === row.rack.name);
		if (rack?.drums) for (const change of rowChanges(rack.drums, row.sound, row.turned)) await this.drums.write(rack, change);
	}

	private write(): void {
		clearTimeout(this.timer);
		void this.writeRow();
		const names = [...this.chosen.values()];
		this.chosen = new Map();
		for (const name of names) void this.p.rack.handle({ type: 'rackText', ...name, chain: this.pendingChain });
		if (!this.pending.size) return;
		const changes = [...this.pending.values()];
		this.pending = new Map();
		void this.p.rack.handle({ type: 'rackKnob', changes, phase: 'end', chain: this.pendingChain });
	}

	songHas([, controller = -1]: readonly number[]): boolean {
		if (this.p.machine.mapMode.on || this.p.midi.learning) return true;
		const document = this.p.mixer.front();
		if (!document) return false;
		if (this.knobs?.document !== document || this.knobs.version !== document.version) {
			this.knobs = { document, version: document.version, ccs: new Set(findKnobs(document.text).map((knob) => knob.cc)) };
		}
		return this.knobs.ccs.has(controller);
	}

	// ---- the pads

	private get padRack(): RackView | undefined {
		return this.padsOf === undefined ? undefined : this.racks.find((r) => r.name === this.padsOf);
	}

	pads(): SurfacePads | undefined {
		const rack = this.padRack;
		if (!rack?.drums) return undefined;
		const pads = surfacePads(rack.name, rack.drums, rack.color, this.drums.from(rack));
		const steps = this.noteMode ? this.drums.steps(rack, pads, this.stepRate) : undefined;
		return { ...pads, ...(steps ? { steps: this.inTake(steps) } : {}) };
	}

	/** The step that plays is red while a take runs. */
	private inTake(steps: SurfaceSteps): SurfaceSteps {
		return this.take.on ? { ...steps, recording: true } : steps;
	}

	step(step: number, velocity: number): void {
		const [rack, steps] = [this.padRack, this.pads()?.steps];
		if (!rack || !steps) return;
		this.drums.step(rack, steps, step, velocity);
		if (!steps.hits[step]) this.p.controlSurfaces.start();
	}

	setLength(length: number): void {
		const [rack, steps] = [this.padRack, this.pads()?.steps];
		if (rack && steps) this.drums.setLength(rack, steps, length);
	}

	setGrid(rate: number): void {
		this.stepRate = this.stepRate === rate ? undefined : rate;
	}

	holdStep(held: HeldStep | undefined): boolean {
		return this.held.set(held, held && (held.note === undefined ? this.drumStep() : this.noteStep(held.note)));
	}

	private drumStep(): HeldPart | undefined {
		const [rack, steps] = [this.padRack, this.pads()?.steps];
		if (!rack || !steps) return undefined;
		return {
			title: steps.sound,
			controls: (card, step, turned) => drumStepControls(card, { hit: this.pads()?.steps?.hits[step], velocity: this.pads()?.steps?.velocity?.[step] }, turned),
			write: (step, turned) => this.drums.turnStep(rack, steps, step, turned),
		};
	}

	private noteStep(note: number): HeldPart | undefined {
		const [song, rack] = [this.p.mixer.front(), this.rack];
		return song && rack && this.clips.heldNote(song, rack, note, this.stepRate);
	}

	/** The notes of a part that is no drum part. */
	keys(): SurfaceKeys | undefined {
		const { rack } = this;
		if (!this.noteMode || !rack || rack.drums || this.audio.isAudio(rack.chain)) return undefined;
		const scale = surfaceScale(readSongScale(this.p.mixer.front()?.text ?? '')?.value);
		return { part: rack.name, ...(rack.color ? { color: rack.color } : {}), scale, ...(this.chromatic ? { chromatic: true } : {}) };
	}

	key(note: number, on: boolean, velocity?: number): void {
		const document = this.p.mixer.front();
		if (!document || !this.rack) return;
		this.clips.key(document, this.rack, note, on, velocity);
		if (!on) this.take.released(this.rack);
	}

	keySteps(note: number): SurfaceSteps | undefined {
		const document = this.p.mixer.front();
		const steps = document && this.rack && this.clips.keySteps(document, this.rack, note, this.stepRate);
		return steps && this.inTake(steps);
	}

	keyStep(note: number, step: number, velocity: number): void {
		const document = this.p.mixer.front();
		if (!document || !this.rack) return;
		const there = this.keySteps(note)?.hits[step];
		this.clips.keyStep(document, this.rack, note, step, { velocity, ...(this.stepRate === undefined ? {} : { rate: this.stepRate }) });
		if (!there) this.p.controlSurfaces.start();
	}

	clip(what: ClipButton): void {
		const document = this.p.mixer.front();
		if (!document || !this.rack) return this.messages.say('pick a part first', 3000);
		this.write();
		if (what === 'double' && this.rack.drums) return this.drums.double(this.rack);
		if (what === 'empty') this.messages.say('the clip is empty now, Undo brings it back', 3000);
		if (what === 'empty' && this.rack.drums) return this.drums.empty(this.rack);
		const { launch, clipEdits } = this.p.controlSurfaces;
		if (launch.workflow === 'scene' && (what === 'new' || what === 'duplicate')) return void clipEdits.capture(document, what === 'new' ? this.p.controlSurfaces.selectedPart() : undefined);
		this.clips.press(what, document, this.rack);
	}

	lit(): Partial<Record<PlainButton, boolean>> {
		return { ...this.clips.lit(this.p.mixer.front(), this.rack), scale: this.chromatic };
	}

	get notes(): boolean {
		return this.noteMode;
	}

	setNotes(on: boolean): void {
		this.noteMode = on;
		this.leavePads();
		this.loadPads();
	}

	/** Over the clip while the pads are its part's. On a surface whose keys are an instrument of their own: a take with a count-in. */
	record(): void {
		const document = this.p.mixer.front();
		if (!document || !this.rack) return;
		if (this.audio.on || this.audio.isAudio(this.rack.chain)) return this.audio.toggle(this.rack.chain);
		if (this.noteMode && !this.p.clips.tabOf(document, this.rack.chain)?.recording) this.take.toggle(document, this.rack);
		else this.clips.record(document, this.rack);
	}

	get recording(): boolean {
		const document = this.p.mixer.front();
		return this.take.on || this.audio.on || !!document && !!this.rack && !!this.p.clips.tabOf(document, this.rack.chain)?.recording;
	}

	hit(sound: string, velocity: number): void {
		const document = this.p.mixer.front();
		const rack = this.racks.find((r) => r.name === this.padsOf);
		if (!document || !rack) return;
		this.drums.choose(rack, sound);
		if (!this.take.hit(document, rack, sound, velocity)) this.p.padTaps.tap(document, rack.chain, sound, velocity);
	}

	choosePad(sound: string): void {
		if (this.padRack) this.drums.choose(this.padRack, sound);
	}

	/** The pad under the encoders is the one whose steps show. */
	pickPad(sound: string): void {
		const view = this.shown();
		if (view) this.picker.pickPad(view, sound);
	}

	changePad(sound: string, what: 'row' | 'mute' | 'solo'): void {
		const rack = this.padRack ?? this.rack;
		this.write();
		if (rack) this.drums.changePad(rack, sound, what);
	}

	copyPad(from: string, to: string): void {
		const rack = this.padRack ?? this.rack;
		if (rack) this.drums.copyPad(rack, from, to);
	}

	private play(part: string | undefined): void {
		if (part !== undefined && !this.p.controlSurfaces.connected) {
			return void notices.hint('strdltn: no control surface is connected. Plug in a Push or a Launchkey to play these sounds on its pads. The setting is "strdltn.experimental.controlSurfaces"', 6000);
		}
		this.setPads(part);
	}

	/** The pads go back to the Session, in Note mode to the part in front. */
	leavePads(): void {
		this.setPads(this.noteMode && this.rack?.drums ? this.rack.name : undefined);
	}

	private setPads(part: string | undefined): void {
		if (part === this.padsOf) return;
		this.padsOf = part;
		this.sendPads();
		this.loadPads();
	}

	/** The samples of the pads, before the first tap: the page of the Rack asks for them only while it is in sight. */
	loadPads(): void {
		const song = this.p.mixer.front();
		if (!song || !this.p.controlSurfaces?.connected) return;
		const [rack, keys] = [this.padRack, this.keys()];
		if (rack?.drums) this.p.padTaps.load(song, rack.chain, padSounds(rack.drums));
		else if (keys && this.rack) this.clips.loadKeys(song, this.rack, keysInSight(keys));
	}

	/** The card shows that the surface plays it. Also for a page that comes. */
	sendPads(): void {
		const chain = this.racks.find((r) => r.name === this.padsOf)?.chain;
		this.p.devices.postView({ type: 'rackPads', ...(this.padsOf === undefined || chain === undefined ? {} : { chain }) });
	}

	dispose(): void {
		this.ends.forEach((end) => end.dispose());
	}
}
