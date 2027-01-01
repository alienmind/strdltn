// One connected control surface: what its controls do to the song, its ring, and the lights it shows. The song is behind
// `SurfaceHost`, the MIDI behind `send` and `receive`, so this runs in the extension host and in a page alike.
import { type CellPress, pressCell } from '../sessionGrid.ts';
import { ControlTurns, type DeviceControl, deviceRow, type DeviceView } from './deviceControls.ts';
import { deviceLights } from './deviceLights.ts';
import type { SurfacePads } from './drumPads.ts';
import { type Level, LevelControls, type LevelMove } from './levels.ts';
import { padsOn } from './drumRows.ts';
import { NoteHand } from './noteHand.ts';
import type { SurfaceKeys, SurfaceSteps } from './notePads.ts';
import type { MenuHand } from './menuHand.ts';
import type { ClipButton, HoldKey, PlainButton, SurfaceAction, SurfaceProfile } from './model.ts';
import { clampRing, moveRing, newRing, type Ring } from './ring.ts';
import { beatOf, columnNow, type Light, surfaceLights, type SurfaceSession } from './sessionPads.ts';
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
	/** The picked device gets the display to itself, or gives it back. */
	open(on: boolean): void;
	/** Switches a device on or off. */
	bypass(id: string): void;
	/** Takes a device out of the part. */
	remove?(id: string): void;
	bank(page: number): void;
	page(by: 1 | -1): void;
	setControl(control: DeviceControl, value: number): void;
	/** The song has a use of its own for this message of a pot, or MIDI learn waits for one. */
	songHas(bytes: readonly number[]): boolean;
	/** The pads of the Drum Rack while the surface plays them. */
	pads(): SurfacePads | undefined;
	hit(sound: string): void;
	/** Note mode: the pads are the part's, whatever else a hand does, until the Session has them back. */
	readonly notes?: boolean;
	setNotes?(on: boolean): void;
	/** The notes of the part in Note mode. */
	keys?(): SurfaceKeys | undefined;
	key?(note: number, on: boolean): void;
	/** A step of the sound of `pads().steps`, on or off. */
	step?(step: number): void;
	/** How many steps the row of that sound has. */
	setLength?(length: number): void;
	/** The steps of a note of `keys()` in the clip the hand is on, and one of them on or off. */
	keySteps?(note: number): SurfaceSteps | undefined;
	keyStep?(note: number, step: number): void;
	clip?(what: ClipButton): void;
	/** The buttons of the clips and the scale that are lit. */
	lit?(): Partial<Record<PlainButton, boolean>>;
	/** Arms the part, or ends its take. */
	record?(): void;
	readonly recording?: boolean;
	/** The encoders of the open Drum Rack turn the row of this pad. */
	pickPad(sound: string): void;
	/** Gives a pad a row in the Sequence or takes it out, or switches its row off and on. */
	changePad(sound: string, what: 'row' | 'mute'): void;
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
	/** The ring moved. */
	ringMoved(): void;
	/** Undefined where there is no Rack: the encoders are the levels'. */
	readonly rack?: SurfaceRack;
	/** The menu of the + button. Undefined where nothing can be added. */
	readonly menu?: MenuHand;
	/** A hand is on the surface. */
	touched?(): void;
	/** Shows the devices of the part in `column`. Without it a surface's lower buttons stop the parts. */
	selectPart?(column: number): void;
	/** The column of the part whose devices show. */
	selectedPart?(): number | undefined;
	/** A finger is on an encoder: the screen marks its control. */
	finger?(index: number, on: boolean): void;
}

const number = (value: number) => value.toFixed(2);
/** What a turn counts while Shift is held. */
const FINE = 0.1;

/** The first column of the frame with `column` in it, moved no further than it has to. */
const inFrame = ({ column: first, columns }: Ring, column: number): number => Math.min(Math.max(first, column - columns + 1), column);

export class SurfaceController {
	private ringNow: Ring;
	private shift = false;
	private readonly held = new Set<HoldKey>();
	private readonly levels = new LevelControls();
	private readonly turns = new ControlTurns();
	private readonly notes: NoteHand;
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
		this.notes = new NoteHand(profile, now);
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
		if (session) this.keepRing(session);
		const lights = session ? this.withMenu(this.withRack(session, this.withPads(session, surfaceLights(session, this.ringNow, beatOf(session, this.now()))))) : this.withMenu([]);
		const messages = lights.flatMap((light) => this.changed(light));
		messages.push(...this.screen(session));
		if (messages.length) this.send(messages);
	}

	/** While the pads are a part's, its lights in place of the Session's. */
	private withPads({ position }: SurfaceSession, lights: Light[]): Light[] {
		const pads = this.host.rack && this.notes.lights(this.host.rack, position);
		return pads ? [...lights.filter((light) => light.target.kind !== 'pad'), ...pads] : lights;
	}

	/** The plain buttons, and the lights of the menu around the display while it is open. */
	private withMenu(lights: Light[]): Light[] {
		const { menu, rack } = this.host;
		if (!menu || this.profile.levels !== 'encoders') return lights;
		const on: Partial<Record<PlainButton, boolean>> = { notes: !!rack?.notes, session: !rack?.notes, record: !!rack?.recording, layout: this.notes.changed, ...rack?.lit?.() };
		if (menu.open) on[menu.open.which] = true;
		const buttons = (['add', 'swap', 'sets', 'save', 'undo', 'notes', 'session', 'record', 'layout', 'scale', 'length', 'new', 'duplicate', 'capture'] as const).map((name): Light => ({ target: { kind: 'button', name }, color: { hex: name === 'record' ? '#ff0000' : '#ffffff', dim: !on[name] } }));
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
		if (action.type === 'hold' && !action.on) return void this.held.delete(action.key);
		if (action.type === 'shown') return this.repaint();
		const session = this.host.session();
		// Before the song is asked for: Sets opens one.
		if (this.host.menu?.act(action)) return this.refresh();
		if (!session) return this.host.say('open a song first');
		switch (action.type) {
			case 'pad':
			case 'release':
			case 'pads':
			case 'record':
			case 'clip':
			case 'layout':
				return this.part(session, action);
			case 'scene':
				return this.scene(session, this.ringNow.row + action.row);
			case 'stopColumn':
				return this.stopPart(session, this.ringNow.column + action.column);
			case 'stopAll':
				return this.shift ? this.stopAll(session) : undefined;
			case 'move':
				// Octave up and down.
				if (action.whole && action.rows && this.notes.shiftOctave(this.host.rack, -action.rows)) return this.refresh();
				if (action.columns && this.notes.turnPage(this.host.rack, action.columns)) return this.refresh();
				return this.move(session, action);
			case 'transport':
				return this.host.transport(action.action === 'toggle' ? (session.playing ? 'stop' : 'play') : action.action);
			case 'undo':
				return this.host.transport(this.shift ? 'redo' : 'undo');
			case 'save':
				return this.host.transport('save');
			case 'fader':
				return this.level(session, action);
			case 'encoder':
				return this.turn(session, this.shift ? { ...action, turn: action.turn * FINE } : action);
			case 'pot':
				return void this.control(action);
			case 'device':
				return this.upper(action.index);
			case 'lower':
				return this.lower(session, action.index);
			case 'hold':
				return this.hold(session, action);
			case 'touch':
				return this.finger(action);
			case 'page':
				if (this.host.rack?.devices()) return this.host.rack.page(action.by);
				return this.move(session, { type: 'move', columns: action.by, rows: 0, whole: true });
			case 'view':
				return this.host.rack?.show(action.view);
		}
	}

	/** What a hand does with the part in front: its pads, its clips and its take. */
	private part(session: SurfaceSession, action: Extract<SurfaceAction, { type: 'pad' | 'release' | 'pads' | 'record' | 'clip' | 'layout' }>): void {
		const { rack } = this.host;
		switch (action.type) {
			case 'pad':
				if (rack && this.notes.press(rack, action.column, action.row, this.held.has('delete'))) return this.refresh();
				return this.pad(session, this.ringNow.column + action.column, this.ringNow.row + action.row);
			case 'release':
				return this.notes.release(rack, action.column, action.row);
			case 'pads':
				return rack?.setNotes?.(action.mode === 'notes');
			case 'record':
				return rack?.record?.();
			case 'clip':
				return rack?.clip?.(action.what);
			case 'layout':
				return this.notes.changeLayout(rack) ? this.refresh() : this.host.say('press Note first: Layout is for its pads');
		}
	}

	private turn(session: SurfaceSession, action: Extract<SurfaceAction, { type: 'encoder' }>): void {
		if (!this.control(action)) this.level(session, action);
	}

	/** A device: picks it, opens the one that is picked, switches it with Mute, or takes it out with Delete. Over an open one the first is the way back. */
	private upper(index: number): void {
		const { rack } = this.host;
		const view = rack?.devices();
		if (!rack || !view) return;
		if (view.open) return index ? undefined : rack.open(false);
		const at = deviceRow(view) + index;
		const device = view.devices[at];
		if (!device) return;
		if (this.held.has('mute')) return device.switches ? rack.bypass(device.id) : this.host.say(`${device.title} cannot be switched off`);
		if (this.held.has('delete')) return device.switches ? rack.remove?.(device.id) : this.host.say(`${device.title} cannot be taken out of the part`);
		if (at === view.picked) return rack.open(true);
		rack.pick(device.id);
	}

	/** A part, its stop with Stop Clip, a page of the open device, or a pad of the open Drum Rack. */
	private lower(session: SurfaceSession, index: number): void {
		const { rack } = this.host;
		const column = this.ringNow.column + index;
		if (this.held.has('stop') || !this.host.selectPart) return this.stopPart(session, column);
		const view = rack?.devices();
		if (view?.open && view.drum) return this.pickPad(view, view.drum, index);
		if (view?.open) return index < view.pages ? rack?.bank(index) : undefined;
		if (session.parts[column]) this.host.selectPart(column);
	}

	/** Picks a pad; once more gives it a row. With Delete its row goes, with Mute it is switched off or on. */
	private pickPad(view: DeviceView, drum: NonNullable<DeviceView['drum']>, index: number): void {
		const { rack } = this.host;
		const pad = padsOn(drum, view.page)[index];
		if (!rack || !pad) return;
		if (this.held.has('mute')) return pad.used ? rack.changePad(pad.sound, 'mute') : this.host.say(`${pad.sound} does not play in this part`);
		if (this.held.has('delete')) return pad.used ? rack.changePad(pad.sound, 'row') : undefined;
		if (drum.pads[drum.picked] === pad && !pad.used) return rack.changePad(pad.sound, 'row');
		rack.pickPad(pad.sound);
	}

	private hold(session: SurfaceSession, { key }: Extract<SurfaceAction, { type: 'hold' }>): void {
		this.held.add(key);
		if (key === 'stop' && this.shift) this.stopAll(session);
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

	private pad(session: SurfaceSession, column: number, row: number): void {
		const part = session.parts[column];
		if (!part || row >= session.rows.length) return;
		const press = pressCell(session.cells[column]?.[row], row, session.playing ? columnNow(session, column) : undefined);
		if (press === 'code') return this.host.say(`${part.name} is made by code: its clips cannot be launched`);
		// As in Live, an empty slot stops its part.
		if (press === 'empty' || press === 'stop') return this.stopPart(session, column, row);
		this.host.launchPart(column, press, row);
	}

	private stopAll(session: SurfaceSession): void {
		session.parts.forEach((_, column) => columnNow(session, column).playing >= 0 && this.stopPart(session, column));
	}

	private stopPart(session: SurfaceSession, column: number, row = 0): void {
		if (session.playing && session.parts[column]) this.host.launchPart(column, 'stop', row);
	}

	private scene(session: SurfaceSession, row: number): void {
		const section = session.rows[row]?.section;
		if (section !== undefined) this.host.launchScene(section);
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
		const dark = [...this.lit.keys()].flatMap((place) => this.profile.light(JSON.parse(place) as Light['target'], undefined));
		return [...dark, ...this.profile.leave];
	}
}
