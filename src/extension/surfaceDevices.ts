// The Rack of the part in front for the control surfaces: the devices their encoders turn while the Devices view is in
// front, and the Drum Rack their pads play once its title is clicked. It reads what the Devices view shows and writes
// through the Rack as a hand on a knob does. The rules are in src/shared/controlSurface/.
import { type Disposable, disposable, notices, type Song } from '#host';
import type { FromDevices, RackView, ToDevices } from '../shared/devices';
import type { SurfaceRack } from '../shared/controlSurface/controller';
import type { ClipButton, PlainButton } from '../shared/controlSurface/model';
import { type DeviceControl, DevicePicker, type DeviceView, DRUM_RACK } from '../shared/controlSurface/deviceControls';
import { surfacePads, type SurfacePads } from '../shared/controlSurface/drumPads';
import { padChange, padOf, rowChanges } from '../shared/controlSurface/drumRows';
import { devicePage, type ScreenFrame, type ScreenView } from '../shared/controlSurface/screen/view';
import { ViewFront, type SurfaceView } from '../shared/controlSurface/viewFront';
import { findKnobs } from '../shared/knob';
import { type SurfaceKeys, type SurfaceSteps, surfaceScale } from '../shared/controlSurface/notePads';
import { drumBase } from '../shared/gmDrums';
import { readSongScale } from '../shared/songScale';
import type { SequenceChange } from '../shared/rack/drums';
import type { RackChange, RackParam } from '../shared/rack/types';
import { viewMessageProblem } from '../shared/viewMessages';
import { onStrudelSelection } from './editorSelection';
import { SurfaceClips } from './surfaceClips';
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

/** The row of the Sequence that plays `sound`; -1: none yet. */
const rowOf = ({ drums }: RackView, sound: string): number => drums?.sequence.rows.findIndex((one) => drumBase(one.sound) === drumBase(sound)) ?? -1;

export class SurfaceDevices implements SurfaceRack, Disposable {
	readonly clips: SurfaceClips;
	/** Every note on the pads in Note mode, not the scale alone. */
	chromatic = false;
	private readonly picker = new DevicePicker();
	private readonly view = new ViewFront();
	private racks: readonly RackView[] = [];
	/** The part a hand touched last, by name: one of several Racks. */
	private part?: string;
	private noteMode = false;
	/** The pad played last: its steps are over the Drum Rack. */
	private played?: { part: string; sound: string };
	/** One step after the other: each is worked out from the code the one before left. */
	private stepping: Promise<void> = Promise.resolve();
	/** The part that was added and has no Rack yet. */
	private awaited?: string;
	/** The part whose Drum Rack the pads play. */
	private padsOf?: string;
	private readonly live = new Map<string, { value: number; at: number }>();
	private pending = new Map<string, RackChange>();
	private pendingChain = 0;
	/** The row of a Drum Rack being turned: its values by the name of the control. */
	private row?: { rack: RackView; sound: string; turned: Map<string, number> };
	private timer?: ReturnType<typeof setTimeout>;
	/** The CCs the song's sliders have (`.knob(cc)`), as of `version`. */
	private knobs?: { document: Song; version: number; ccs: ReadonlySet<number> };
	private readonly ends: Disposable[];

	constructor(private readonly p: Pick<Parts, 'arrangement' | 'clips' | 'controlSurfaces' | 'devices' | 'fadersSight' | 'machine' | 'midi' | 'mixer' | 'mixerPlace' | 'padTaps' | 'partsShown' | 'rack'>) {
		this.clips = new SurfaceClips(p);
		this.view.sight('faders', p.mixerPlace.visible);
		this.view.sight('devices', p.devices.visible);
		this.ends = [
			p.mixerPlace.onDidChangeVisible((visible) => this.sight('faders', visible)),
			p.devices.place.onDidChangeVisible((visible) => this.sight('devices', visible)),
			onStrudelSelection(() => this.leavePads()),
			disposable(() => clearTimeout(this.timer)),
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
	}

	/** What the part under the encoders can still take. */
	get addable(): { chain: number; name: string; addable: RackView['addable'] } | undefined {
		return this.rack && { chain: this.rack.chain, name: this.rack.name, addable: this.rack.addable };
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
		this.picker.close();
		this.view.touched(view);
		if (view === 'faders') this.leavePads();
		void (view === 'devices' ? this.p.devices.place : this.p.mixerPlace).reveal();
	}

	devices(): DeviceView | undefined {
		return this.front === 'devices' ? this.shown() : undefined;
	}

	private shown(): DeviceView | undefined {
		const { rack } = this;
		return rack && this.picker.view(rack, (card, param) => this.liveValue(rack, card, param));
	}

	/** What a surface with a screen shows of the picked device. Undefined while the levels are in front. */
	screen(frame: ScreenFrame): ScreenView | undefined {
		if (this.front !== 'devices') return undefined;
		const { rack } = this;
		const view = this.shown();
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

	private change(card: { card: string; remove?: boolean }): void {
		const { rack } = this;
		// A turn that waits would be written over the edit.
		this.write();
		if (rack) void this.p.rack.handle({ type: 'rackBypass', ...card, chain: rack.chain });
	}

	bank(page: number): void {
		const view = this.shown();
		const device = view?.devices[view.picked];
		if (view && device) this.picker.pick(view.key, device.id, page);
	}

	page(by: 1 | -1): void {
		const view = this.shown();
		if (view) this.picker.turn(view, by);
	}

	/** As a knob of the card: a slider moves the sound at once, a plain number is written when the hand rests. */
	setControl(control: DeviceControl, value: number): void {
		const { rack } = this;
		if (!rack) return;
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
		this.pending.set(key, change);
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
		if (rack?.drums) for (const change of rowChanges(rack.drums, row.sound, row.turned)) await this.sequence(rack, change);
	}

	private async sequence(rack: RackView, change: SequenceChange): Promise<void> {
		const clip = rack.drums?.sequence.clip;
		await this.p.rack.handle({ type: 'rackStep', change, chain: rack.chain, ...(clip ? { clip } : {}) });
	}

	private write(): void {
		clearTimeout(this.timer);
		void this.writeRow();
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
		const pads = surfacePads(rack.name, rack.drums, rack.color);
		const steps = this.noteMode ? this.steps(rack, pads) : undefined;
		return { ...pads, ...(steps ? { steps } : {}) };
	}

	/** Until a pad is played: the first sound that has a row. */
	private steps({ drums, name, chain }: RackView, { pads }: SurfacePads): SurfaceSteps | undefined {
		const sound = this.played?.part === name ? this.played.sound : (pads.find(({ used }) => used) ?? pads[0])?.sound;
		if (!drums?.sequence.editable || sound === undefined) return undefined;
		const row = drums.sequence.rows.find((one) => drumBase(one.sound) === drumBase(sound));
		const song = this.p.mixer.front();
		const from = song && this.clips.launched(song, chain)?.from;
		return { sound, hits: row?.hits ?? [], rate: row?.rate ?? drums.sequence.steps, ...(from === undefined ? {} : { from }) };
	}

	/** A sound with no row yet gets one first. */
	step(step: number): void {
		const rack = this.padRack;
		const sound = this.pads()?.steps?.sound;
		if (rack && sound !== undefined) this.stepping = this.stepping.then(() => this.toggle(rack, sound, step));
	}

	setLength(length: number): void {
		const rack = this.padRack;
		const steps = this.pads()?.steps;
		if (!rack || !steps) return;
		if (!steps.hits.some((hit) => hit > 0)) return void notices.hint(`strdltn: put a step for ${steps.sound} first, then set how long its loop is`, 4000);
		this.stepping = this.stepping.then(async () => {
			const now = this.racks.find((r) => r.chain === rack.chain && r.name === rack.name);
			const row = now ? rowOf(now, steps.sound) : -1;
			if (now && row >= 0) await this.sequence(now, { row, length });
		});
	}

	private async toggle({ chain, name }: RackView, sound: string, step: number): Promise<void> {
		const now = () => this.racks.find((r) => r.chain === chain && r.name === name);
		const before = now();
		const comes = !!before && rowOf(before, sound) < 0;
		if (comes) await this.sequence(before, { pad: sound });
		const rack = now();
		const row = rack ? rowOf(rack, sound) : -1;
		if (rack && row >= 0) await this.sequence(rack, { row, step });
		const song = this.p.mixer.front();
		const length = comes && song && rack ? this.clips.rowLength(song, rack) : undefined;
		const after = now();
		if (after && length !== undefined) await this.sequence(after, { row: rowOf(after, sound), length });
	}

	/** The notes of a part that is no drum part. */
	keys(): SurfaceKeys | undefined {
		const { rack } = this;
		if (!this.noteMode || !rack || rack.drums) return undefined;
		const scale = surfaceScale(readSongScale(this.p.mixer.front()?.text ?? '')?.value);
		return { part: rack.name, ...(rack.color ? { color: rack.color } : {}), scale, ...(this.chromatic ? { chromatic: true } : {}) };
	}

	key(note: number, on: boolean): void {
		const document = this.p.mixer.front();
		if (document && this.rack) this.clips.key(document, this.rack, note, on);
	}

	keySteps(note: number): SurfaceSteps | undefined {
		const document = this.p.mixer.front();
		return document && this.rack && this.clips.keySteps(document, this.rack, note);
	}

	keyStep(note: number, step: number): void {
		const document = this.p.mixer.front();
		if (document && this.rack) this.clips.keyStep(document, this.rack, note, step);
	}

	clip(what: ClipButton): void {
		const document = this.p.mixer.front();
		if (!document || !this.rack) return void notices.hint('strdltn: pick a part first', 3000);
		this.write();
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
	}

	record(): void {
		const document = this.p.mixer.front();
		if (document && this.rack) this.clips.record(document, this.rack);
	}

	get recording(): boolean {
		const document = this.p.mixer.front();
		return !!document && !!this.rack && !!this.p.clips.tabOf(document, this.rack.chain)?.recording;
	}

	hit(sound: string): void {
		const document = this.p.mixer.front();
		const rack = this.racks.find((r) => r.name === this.padsOf);
		if (!document || !rack) return;
		this.played = { part: rack.name, sound };
		this.p.padTaps.tap(document, rack.chain, sound);
	}

	pickPad(sound: string): void {
		const view = this.shown();
		if (view) this.picker.pickPad(view, sound);
	}

	changePad(sound: string, what: 'row' | 'mute'): void {
		const { rack } = this;
		const change = rack?.drums && padChange(rack.drums, sound, what);
		this.write();
		if (rack && change) void this.sequence(rack, change);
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
