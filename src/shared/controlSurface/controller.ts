// One connected control surface: what its controls do to the song, its ring, and the lights it shows. The song is behind
// `SurfaceHost`, the MIDI behind `send` and `receive`, so this runs in the extension host and in a page alike.
import type { CellPress } from '../sessionGrid.ts';
import { type ClipEdits, ClipPads } from './clipPads.ts';
import { ControlTurns, type DeviceControl, type DeviceView } from './deviceControls.ts';
import { DeviceHand } from './deviceHand.ts';
import { deviceLights } from './deviceLights.ts';
import type { SurfacePads } from './drumPads.ts';
import { type Level, LevelControls, type LevelMove } from './levels.ts';
import { NoteHand } from './noteHand.ts';
import { everyPad, type SurfaceKeys, type SurfaceSteps } from './notePads.ts';
import type { LaunchSettings } from '../launchSettings.ts';
import { PadLaunches } from './padLaunches.ts';
import type { SettingsPage } from './settingsPage.ts';
import type { MenuHand } from './menuHand.ts';
import type { HeldStep } from './stepHold.ts';
import { STEP_RATES, stepName } from './stepPages.ts';
import type { ClipButton, HoldKey, PlainButton, SurfaceAction, SurfaceProfile } from './model.ts';
import type { RowRhythm } from '../rack/drums.ts';
import { PadRepeat, type RepeatClock } from './padRepeat.ts';
import { PadLook, QuickHolds } from './quickHolds.ts';
import { clampRing, moveRing, newRing, type Ring } from './ring.ts';
import { beatOf, columnNow, GREEN, type Light, surfaceLights, type SurfaceSession } from './sessionPads.ts';
import type { SurfaceView } from './viewFront.ts';

/** The Rack of the part in front, for a surface's encoders and pads. */
export interface SurfaceRack {
	/** The view the encoders follow. */
	readonly front: SurfaceView;
	/** Brings a view to the front. */
	show(view: SurfaceView): void;
	/** The devices of the part while the encoders are theirs, undefined while they are the levels'. */
	devices(): DeviceView | undefined;
	pick(id: string): void;
	/** The wheel and Page go through the picked device, or from device to device again. */
	open(on: boolean): void;
	/** Switches a device on or off. */
	bypass(id: string): void;
	/** Takes a device out of the part. */
	remove?(id: string): void;
	/** A device that can move changes places with the one before or after it. */
	move?(id: string, by: number): void;
	bank(page: number): void;
	page(by: 1 | -1): void;
	setControl(control: DeviceControl, value: number): void;
	/** The song has a use of its own for this message of a pot, or MIDI learn waits for one. */
	songHas(bytes: readonly number[]): boolean;
	/** The pads of the Drum Rack while the surface plays them. */
	pads(): SurfacePads | undefined;
	/** `velocity`: 0 to 1, here and below. */
	hit(sound: string, velocity: number): void;
	/** Note mode: the pads are the part's, whatever else a hand does, until the Session has them back. */
	readonly notes?: boolean;
	setNotes?(on: boolean): void;
	/** The notes of the part in Note mode. */
	keys?(): SurfaceKeys | undefined;
	key?(note: number, on: boolean, velocity?: number): void;
	/** A step of the sound of `pads().steps`, on or off. */
	step?(step: number, velocity: number): void;
	/** How many steps the row of that sound has. */
	setLength?(length: number): void;
	/** That row with the steps of a rhythm; `text` is what was set. */
	setRhythm?(rhythm: RowRhythm, text: string): void;
	/** The steps of a note of `keys()` in the clip the hand is on, and one of them on or off. */
	keySteps?(note: number): SurfaceSteps | undefined;
	keyStep?(note: number, step: number, velocity: number): void;
	/** The encoders are on a step while a finger is on it; undefined: on the device again. True: they were turned. */
	holdStep?(held: readonly HeldStep[]): boolean;
	/** How many steps of a cycle the pads show; the one that is set once more goes back to the row's own. */
	setGrid?(rate: number): void;
	clip?(what: ClipButton): void;
	/** The buttons of the clips and the scale that are lit. */
	lit?(): Partial<Record<PlainButton, boolean>>;
	/** Arms the part, or ends its take. */
	record?(): void;
	readonly recording?: boolean;
	/** The encoders on the Drum Rack turn the row of this pad. */
	pickPad(sound: string): void;
	/** Gives a pad a row in the Sequence or takes it out, switches its row off and on, or the others. */
	changePad(sound: string, what: 'row' | 'mute' | 'solo'): void;
	/** The settings on the display, with an encoder for each; undefined: the devices or the levels again. */
	showSettings?(page: SettingsPage | undefined): void;
	readonly settings?: SettingsPage | undefined;
	/** The clip on the nearest steps, or one sound or note of it. */
	quantize?(only?: string | number): void;
	/** The steps of a pad for another one. */
	copyPad?(from: string, to: string): void;
	/** The steps of this pad in sight, without a sound. */
	choosePad?(sound: string): void;
}

export interface SurfaceHost {
	/** The song in front, as the Session shows it now. Undefined without one. */
	session(): SurfaceSession | undefined;
	launchScene(section: number): void;
	/** A part loops a section or a clip from the next boundary, or stops there. `row`: the cell that was pressed. */
	launchPart(column: number, press: Exclude<CellPress, 'code' | 'empty'>, row: number): void;
	transport(action: 'play' | 'stop' | 'undo' | 'redo' | 'save'): void;
	level(column: number): Level;
	setLevel(column: number, value: number): void;
	/** Where a fader is that waits for its level, for the Faders view; undefined once it has it. */
	waiting(column: number, value: number | undefined): void;
	/** Tells the user why a control did nothing. */
	say(text: string): void;
	/** What the hand just set, on a display for a moment. */
	flash?(text: string): void;
	/** The ring moved. */
	ringMoved(): void;
	/** Undefined where there is no Rack: the encoders are the levels'. */
	readonly rack?: SurfaceRack;
	/** The menu of the + button. Undefined where nothing can be added. */
	readonly menu?: MenuHand;
	/** The clips of the Session under a held button. Undefined where they cannot be edited. */
	readonly clipEdits?: ClipEdits;
	/** A hand is on the surface. */
	touched?(): void;
	/** Shows the devices of the part in `column`. Without it a surface's lower buttons stop the parts. */
	selectPart?(column: number): void;
	/** The column of the part whose devices show. */
	selectedPart?(): number | undefined;
	/** Mutes or solos a part, or takes that back. */
	switchPart?(column: number, button: 'mute' | 'solo'): void;
	/** How clips are launched; undefined: as a click in the Clips view does by default. */
	readonly launch?: LaunchSettings;
	tapTempo?(): void;
	/** A finger is on an encoder: the screen marks its control. */
	finger?(index: number, on: boolean): void;
}

/** 120 BPM, for a song whose tempo is not known. */
const STANDING_CPS = 0.5;
const number = (value: number) => value.toFixed(2);
/** What a turn counts while Shift is held. */
const FINE = 0.1;
/** A press of Quantize shorter than this, in seconds, is not for its settings. */
const QUICK = 0.5;

/** A hand that lets go. */
const isOff = (action: SurfaceAction): boolean => action.type === 'release' || (action.type === 'touch' && !action.on) || (action.type === 'pads' && !!action.off) || ((action.type === 'accent' || action.type === 'repeat') && !action.on);

/** The first column of the frame with `column` in it, moved no further than it has to. */
const inFrame = ({ column: first, columns }: Ring, column: number): number => Math.min(Math.max(first, column - columns + 1), column);

export class SurfaceController {
	private ringNow: Ring;
	private shift = false;
	private readonly holds: QuickHolds;
	private readonly look: PadLook;
	private readonly levels = new LevelControls();
	private readonly turns = new ControlTurns();
	private readonly notes: NoteHand;
	private readonly devices: DeviceHand;
	private readonly clips = new ClipPads();
	private readonly launches: PadLaunches;
	/** Quantize went down, and nothing was done with it yet. */
	private quantizing?: number | undefined;
	/** The part that was selected last. */
	private followed?: number | undefined;
	/** What each light shows, by its place: only a change is sent. */
	private readonly lit = new Map<string, string>();
	private shownText = '';
	private readonly profile: SurfaceProfile;
	private readonly send: (messages: number[][]) => void;
	private readonly host: SurfaceHost;
	private readonly now: () => number;

	/** `now`: seconds, for the lights that blink while the song stands. */
	constructor(profile: SurfaceProfile, send: (messages: number[][]) => void, host: SurfaceHost, now: () => number = () => Date.now() / 1000) {
		this.profile = profile;
		this.send = send;
		this.host = host;
		this.now = now;
		this.ringNow = newRing(profile);
		this.holds = new QuickHolds(now);
		this.look = new PadLook(now);
		this.notes = new NoteHand(profile, now, new PadRepeat(() => this.clock()));
		this.devices = new DeviceHand(host, this.held);
		this.launches = new PadLaunches(host, profile.levels === 'encoders');
	}

	/** Note mode is of the surfaces that have a button for it: on another one the clips would be out of reach. */
	private get hasNotes(): boolean {
		return this.profile.levels === 'encoders' || !this.host.rack?.notes;
	}

	private get held(): ReadonlySet<HoldKey> {
		return this.holds.held;
	}

	private clock(): RepeatClock {
		const session = this.host.session();
		return { position: session?.position, cps: session?.cps ?? STANDING_CPS };
	}

	get ring(): Ring {
		return this.ringNow;
	}

	/** Takes the surface over and lights it. */
	start(): void {
		this.send([...this.profile.enter]);
		this.repaint();
	}

	/** Sends every light again: after the device showed something else on its pads. */
	repaint(): void {
		this.lit.clear();
		this.shownText = '';
		this.refresh();
	}

	/** Brings the lights and the screen up to date with the song. Called often: it sends only what changed. */
	refresh(): void {
		const session = this.host.session();
		if (session) {
			this.keepRing(session);
			this.launches.repeat(session);
		}
		const lights = session ? this.withMenu(this.withRack(session, this.withPads(session, surfaceLights(session, this.ringNow, beatOf(session, this.now()))))) : this.withMenu([]);
		const messages = lights.flatMap((light) => this.changed(light));
		messages.push(...this.screen(session));
		if (messages.length) this.send(messages);
	}

	/** While the pads are a part's, its lights in place of the Session's. */
	private withPads({ position }: SurfaceSession, lights: Light[]): Light[] {
		const { rack } = this.host;
		const pads = this.hasNotes && rack ? this.notes.lights(rack, position) : undefined;
		// A part with nothing to play: a pad that launches a clip there would surprise the hand.
		if (!pads) return this.hasNotes && rack?.notes ? [...lights.filter(({ target }) => target.kind !== 'pad'), ...everyPad(this.profile, () => undefined)] : lights;
		const rate = this.repeats ? this.notes.repeat.rate : rack?.setGrid && this.notes.rate(rack);
		const beside = rate === undefined ? undefined : STEP_RATES.map((one, row): Light => ({ target: { kind: 'scene', row }, color: { hex: this.repeats && one === rate ? GREEN : '#ffffff', ...(one === rate ? {} : { dim: true }) } }));
		return [...lights.filter(({ target }) => target.kind !== 'pad' && (!beside || target.kind !== 'scene')), ...(beside ?? []), ...pads];
	}

	/** The plain buttons, and the lights of the menu around the display while it is open. */
	private withMenu(lights: Light[]): Light[] {
		const { menu, rack } = this.host;
		if (!menu || this.profile.levels !== 'encoders') return lights;
		const on: Partial<Record<PlainButton, boolean>> = { notes: !!rack?.notes, session: !rack?.notes, record: !!rack?.recording, layout: this.notes.changed, accent: this.notes.force.accent, repeat: this.notes.repeat.on, setup: rack?.settings === 'launch', lock: this.holds.isLocked, ...rack?.lit?.() };
		if (menu.open) on[menu.open.which] = true;
		const buttons = (['add', 'swap', 'sets', 'save', 'undo', 'notes', 'session', 'record', 'layout', 'accent', 'repeat', 'setup', 'tempo', 'scale', 'length', 'double', 'capture', 'lock'] as const).map((name): Light => ({ target: { kind: 'button', name }, color: { hex: name === 'record' ? '#ff0000' : '#ffffff', dim: !on[name] } }));
		const own = menu.lights();
		return [...(own.length ? lights.filter(({ target }) => target.kind !== 'device' && target.kind !== 'lower') : lights), ...own, ...buttons];
	}

	/** An encoder surface has the buttons around the display in place of a stop button for each part. */
	private withRack(session: SurfaceSession, lights: Light[]): Light[] {
		const { rack } = this.host;
		if (!rack || this.profile.levels !== 'encoders' || !this.host.selectPart) return lights;
		const shown = { view: rack.devices(), front: rack.front, session, column: this.ringNow.column, selected: this.host.selectedPart?.(), held: this.held };
		return [...lights.filter(({ target }) => target.kind !== 'stopColumn'), ...deviceLights(shown, lights)];
	}

	/** The frame keeps to the song, and goes to the part whose devices show when that is another one. */
	private keepRing(session: SurfaceSession): void {
		const size = { columns: session.parts.length, rows: session.rows.length };
		const selected = this.host.selectedPart?.();
		let ring = clampRing(this.ringNow, size);
		if (selected !== undefined && selected !== this.followed) ring = clampRing({ ...ring, column: inFrame(ring, selected) }, size);
		this.followed = selected;
		if (ring === this.ringNow) return;
		this.ringNow = ring;
		this.host.ringMoved();
	}

	private changed(light: Light): number[][] {
		const place = JSON.stringify(light.target);
		const messages = this.profile.light(light.target, light.color);
		// By the bytes, not the color: two colors can be one entry of the device's table.
		const bytes = JSON.stringify(messages);
		if (this.lit.get(place) === bytes) return [];
		this.lit.set(place, bytes);
		return messages;
	}

	private screen(session: SurfaceSession | undefined): number[][] {
		if (!this.profile.screen) return [];
		const { column, row, columns, rows } = this.ringNow;
		const last = Math.min(session?.parts.length ?? 0, column + columns);
		const names = session?.rows.slice(row, row + rows).map((r) => r.label) ?? [];
		const lines: [string, string] = session ? [`Parts ${column + 1}-${last}`, names.join(' / ')] : ['strdltn', 'no song'];
		if (lines.join('\n') === this.shownText) return [];
		this.shownText = lines.join('\n');
		return this.profile.screen(lines);
	}

	/** A message of the device. False: it is not for the surface but for the song. */
	receive(bytes: readonly number[]): boolean {
		const action = this.profile.read(bytes);
		if (this.profile.forSong?.(bytes)) {
			const { rack } = this.host;
			if (action?.type !== 'pot' || !rack?.devices() || rack.songHas(bytes)) return false;
		}
		if (action) {
			if (action.type !== 'shown') this.host.touched?.();
			this.act(action);
		}
		return true;
	}

	private act(action: SurfaceAction): void {
		if (action.type === 'shift') {
			this.shift = action.on;
			return;
		}
		if (action.type === 'hold' && !action.on) return this.letGo(action.key);
		if (action.type === 'shown') return this.repaint();
		const off = isOff(action);
		if (!off && action.type !== 'hold') this.holds.use();
		const session = this.host.session();
		// Before the song is asked for: Sets opens one.
		if (this.host.menu?.act(action)) return this.refresh();
		if (!session) return off ? undefined : this.host.say('open a song first');
		this.onSong(session, action);
	}

	private onSong(session: SurfaceSession, action: Exclude<SurfaceAction, { type: 'shift' | 'shown' }>): void {
		switch (action.type) {
			case 'pad':
			case 'release':
			case 'pads':
			case 'record':
			case 'clip':
			case 'lock':
			case 'layout':
			case 'accent':
			case 'repeat':
			case 'setup':
			case 'tap':
				return this.part(session, action);
			case 'scene':
				return this.beside(session, action.row);
			case 'stopColumn':
				return this.stopPart(session, this.ringNow.column + action.column);
			case 'stopAll':
				return this.shift ? this.stopAll(session) : undefined;
			case 'move':
				return this.ofHand(action) ? this.refresh() : this.move(session, action);
			case 'transport':
			case 'undo':
			case 'save':
				return this.song(session, action);
			case 'fader':
				return this.level(session, action);
			case 'encoder':
				return this.turn(session, this.shift ? { ...action, turn: action.turn * FINE } : action);
			case 'pot':
				return void this.control(action);
			case 'device':
				return this.devices.upper(action.index);
			case 'jog':
				return this.devices.wheel(action.by, this.shift);
			case 'enter':
				return this.devices.enter();
			case 'back':
				return this.devices.back();
			case 'lower':
				return this.lower(session, action.index);
			case 'hold':
				return this.hold(session, action);
			case 'touch':
				return this.finger(action);
			case 'page':
				if (this.notes.turnPage(this.host.rack, action.by)) return this.refresh();
				if (this.host.rack?.devices()) return this.host.rack.page(action.by);
				return this.move(session, { type: 'move', columns: action.by, rows: 0, whole: true });
			case 'view':
				return this.host.rack?.show(action.view);
		}
	}

	/** An arrow for what the hand is on: the octave, the devices or the steps. False: it is for the frame. */
	private ofHand({ columns, rows, whole }: Extract<SurfaceAction, { type: 'move' }>): boolean {
		const { rack } = this.host;
		if (whole && rows && this.notes.shiftOctave(rack, -rows)) {
			this.flash(rack && this.notes.range(rack));
			return true;
		}
		if (!whole && this.devices.arrow({ columns, rows })) return true;
		return !!columns && this.notes.turnPage(rack, columns);
	}

	private song(session: SurfaceSession, action: Extract<SurfaceAction, { type: 'transport' | 'undo' | 'save' }>): void {
		if (action.type === 'undo') return this.host.transport(this.shift ? 'redo' : 'undo');
		if (action.type === 'save') return this.host.transport('save');
		this.host.transport(action.action === 'toggle' ? (session.playing ? 'stop' : 'play') : action.action);
	}

	/** What a hand does with the part in front: its pads, its clips and its take. */
	private part(session: SurfaceSession, action: Extract<SurfaceAction, { type: 'pad' | 'release' | 'pads' | 'record' | 'clip' | 'lock' | 'layout' | 'accent' | 'repeat' | 'setup' | 'tap' }>): void {
		const { rack } = this.host;
		switch (action.type) {
			case 'setup':
				rack?.showSettings?.(rack.settings ? undefined : 'launch');
				return this.refresh();
			case 'tap':
				return this.host.tapTempo?.();
			case 'pad':
				if (this.held.has('quantize')) this.quantizing = undefined;
				if (rack && this.hasNotes && this.notes.press(rack, action, this.held)) {
					this.clips.use();
					return this.refresh();
				}
				if (this.hasNotes && rack?.notes) return this.host.say('this part has no notes or drums for the pads. Press Session for the clips');
				return this.pad(session, action);
			case 'release':
				this.launches.release(action);
				return this.notes.release(rack, action.column, action.row);
			case 'pads':
				return this.showPads(action);
			case 'lock':
				return this.holds.lock() ? this.refresh() : this.host.say('hold Mute or Solo, then press Lock to keep it down');
			case 'record':
				return rack?.record?.();
			case 'clip':
				return rack?.clip?.(action.what);
			case 'accent':
				this.accent(action.on);
				return this.refresh();
			case 'repeat':
				this.notes.repeat.button(action.on);
				return this.refresh();
			case 'layout':
				if (!this.notes.changeLayout(rack)) return this.host.say('press Note first: Layout is for its pads');
				this.flash(this.notes.layoutName);
				return this.refresh();
		}
	}

	private showPads({ mode, off }: Extract<SurfaceAction, { type: 'pads' }>): void {
		const { rack } = this.host;
		if (!off) this.look.press(mode, rack?.notes ? 'notes' : 'session');
		const next = off ? this.look.release(mode) : mode;
		if (next) rack?.setNotes?.(next === 'notes');
	}

	private flash(text: string | undefined): void {
		if (text) this.host.flash?.(text);
	}

	private accent(down: boolean): void {
		const { force } = this.notes;
		const before = force.accent;
		force.button(down);
		if (force.accent !== before) this.flash(force.accent ? 'Accent: every hit at full velocity' : 'Accent off: as hard as the pads are hit');
	}

	private turn(session: SurfaceSession, action: Extract<SurfaceAction, { type: 'encoder' }>): void {
		this.quantizing = undefined;
		if (!this.control(action)) this.level(session, action);
	}

	/** A part, or its stop with Stop Clip. */
	private lower(session: SurfaceSession, index: number): void {
		const column = this.ringNow.column + index;
		if (this.held.has('stop') || !this.host.selectPart) return this.stopPart(session, column);
		if (!session.parts[column]) return;
		const button = this.held.has('mute') ? 'mute' : this.held.has('solo') ? 'solo' : undefined;
		if (button) this.host.switchPart?.(column, button);
		else this.host.selectPart(column);
	}

	private hold(session: SurfaceSession, { key }: Extract<SurfaceAction, { type: 'hold' }>): void {
		this.holds.press(key);
		if (key === 'duplicate') this.clips.begin();
		if (key === 'quantize') {
			this.quantizing = this.now();
			this.host.rack?.showSettings?.('quantize');
		}
		if (key === 'stop' && this.shift) this.stopAll(session);
	}

	/** Duplicate by itself is the clip in front once more: known when it is let go. */
	private letGo(key: HoldKey): void {
		if (this.holds.release(key)) this.alone(key);
		if (key === 'quantize') return this.endQuantize();
		if (key !== 'duplicate') return;
		this.notes.endCopy();
		if (this.clips.end()) this.host.rack?.clip?.('duplicate');
	}

	/** Pressed with nothing else: for the part in front. */
	private alone(key: HoldKey): void {
		if (key === 'new') return this.host.rack?.clip?.('new');
		const column = this.host.selectedPart?.();
		if (column === undefined) return;
		if (key === 'mute' || key === 'solo') this.host.switchPart?.(column, key);
		else if (key === 'delete') this.host.rack?.clip?.('empty');
	}

	/** A press that did nothing else puts the clip on its grid. */
	private endQuantize(): void {
		const { rack } = this.host;
		rack?.showSettings?.(undefined);
		if (this.quantizing !== undefined && this.now() - this.quantizing < QUICK) rack?.quantize?.();
		this.quantizing = undefined;
	}

	/** The buttons beside the pads are for the rate of Repeat. */
	private get repeats(): boolean {
		return this.notes.repeat.on && this.hasNotes && !!this.host.rack?.notes && this.profile.rows >= STEP_RATES.length;
	}

	/** The button beside a row of pads: how long a step is while the pads show steps, else the scene. */
	private beside(session: SurfaceSession, row: number): void {
		const { rack } = this.host;
		const rate = STEP_RATES[row];
		if (rate !== undefined && this.repeats) {
			this.notes.repeat.rate = rate;
			this.flash(`Repeat: ${stepName(rate)}`);
			return this.refresh();
		}
		if (rack?.setGrid && rate !== undefined && this.notes.rate(rack) !== undefined) {
			rack.setGrid(rate);
			this.flash(`Steps: ${stepName(rate)}`);
			return this.refresh();
		}
		const scene = this.ringNow.row + row;
		if (this.host.clipEdits && scene < session.rows.length && this.clips.scene(this.host.clipEdits, this.held, scene)) return;
		this.launches.scene(session, scene);
	}

	/** A finger on an encoder marks its control; with Delete it sets the control back. */
	private finger({ index, on }: Extract<SurfaceAction, { type: 'touch' }>): void {
		this.host.finger?.(index, on);
		const { rack } = this.host;
		const control = on && this.held.has('delete') ? rack?.devices()?.controls[index] : undefined;
		if (!rack || !control) return;
		if (control.fixed) this.host.say(`${control.label}: ${control.fixed}`);
		else if (control.value !== control.def) rack.setControl(control, control.def);
	}

	/** An encoder or a pot on a control of the picked device. False while the levels are in front. */
	private control(action: Extract<SurfaceAction, { type: 'encoder' | 'pot' }>): boolean {
		const { rack } = this.host;
		const view = rack?.devices();
		if (!rack || !view) return false;
		const control = view.controls[action.index];
		if (!control) return true;
		const key = `${view.key}/${control.card}/${control.param}`;
		const move = action.type === 'pot' ? this.turns.pot(action.index, action.position, key, control) : this.turns.encoder(action.index, action.turn, key, control);
		if (control.fixed) this.host.say(`${control.label}: ${control.fixed}`);
		else if (move && 'write' in move) rack.setControl(control, move.write);
		const now = rack.devices()?.controls[action.index] ?? control;
		const text = this.profile.levelText?.('pot', action.index, control.label, move && 'waiting' in move ? `waits: ${now.text}` : now.text);
		if (text) this.send(text);
		return true;
	}

	private pad(session: SurfaceSession, pad: { column: number; row: number }): void {
		const [column, row] = [this.ringNow.column + pad.column, this.ringNow.row + pad.row];
		if (!session.parts[column] || row >= session.rows.length) return;
		if (this.host.clipEdits && this.clips.press(this.host.clipEdits, this.held, { column, row })) return;
		this.launches.press(session, pad, { column, row });
	}

	private stopAll(session: SurfaceSession): void {
		session.parts.forEach((_, column) => columnNow(session, column).playing >= 0 && this.stopPart(session, column));
	}

	private stopPart(session: SurfaceSession, column: number, row = 0): void {
		this.launches.stop(session, { column, row });
	}

	private move(session: SurfaceSession, move: Extract<SurfaceAction, { type: 'move' }>): void {
		const ring = moveRing(this.ringNow, { ...move, whole: !!move.whole || this.shift }, { columns: session.parts.length, rows: session.rows.length });
		if (ring === this.ringNow) return;
		this.ringNow = ring;
		this.host.ringMoved();
		this.refresh();
	}

	private level(session: SurfaceSession, action: Extract<SurfaceAction, { type: 'fader' | 'encoder' }>): void {
		const column = this.ringNow.column + action.index;
		const part = session.parts[column];
		if (!part) return;
		const level = this.host.level(column);
		const key = `${session.key}/${column}`;
		const move = action.type === 'fader' ? this.levels.fader(action.index, action.position, key, level) : this.levels.encoder(action.index, action.turn, key, level);
		if (move && 'write' in move) this.host.setLevel(column, move.write);
		if (action.type === 'fader') this.host.waiting(column, move && 'waiting' in move ? move.waiting : undefined);
		this.levelText(action.index, part.name, level, move);
	}

	private levelText(index: number, name: string, level: Level, move: LevelMove): void {
		if (level.kind === 'none') this.host.say(`${name}: ${level.reason}`);
		const value = level.kind === 'none' ? 'no fader' : !move ? number(level.value) : 'write' in move ? number(move.write) : `${number(move.waiting)} -> ${number(move.for)}`;
		const text = this.profile.levelText?.('fader', index, name, value);
		if (text) this.send(text);
	}

	/** Lights off and the surface given back. The messages, for a caller that has to send them itself when it ends. */
	farewell(): number[][] {
		this.notes.repeat.clear();
		const dark = [...this.lit.keys()].flatMap((place) => this.profile.light(JSON.parse(place) as Light['target'], undefined));
		return [...dark, ...this.profile.leave];
	}
}
