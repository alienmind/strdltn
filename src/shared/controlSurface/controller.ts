// One connected control surface: what its controls do to the song, its ring, and the lights it shows. The song is behind
// `SurfaceHost`, the MIDI behind `send` and `receive`, so this runs in the extension host and in a page alike.
import { type CellPress, pressCell } from '../sessionGrid.ts';
import { ControlTurns, type DeviceControl, deviceRow, type DeviceView, PAGE } from './deviceControls.ts';
import { drumLights, drumPadAt, type SurfacePads } from './drumPads.ts';
import { type Level, LevelControls, type LevelMove } from './levels.ts';
import type { SurfaceAction, SurfaceProfile } from './model.ts';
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
	page(by: 1 | -1): void;
	setControl(control: DeviceControl, value: number): void;
	/** The song has a use of its own for this message of a pot, or MIDI learn waits for one. */
	songHas(bytes: readonly number[]): boolean;
	/** The pads of the Drum Rack while the surface plays them. */
	pads(): SurfacePads | undefined;
	hit(sound: string): void;
}

export interface SurfaceHost {
	/** The song in front, as the Session shows it now. Undefined without one. */
	session(): SurfaceSession | undefined;
	launchScene(section: number): void;
	/** A part loops a section or a clip from the next boundary, or stops there. `row`: the cell that was pressed. */
	launchPart(column: number, press: Exclude<CellPress, 'code' | 'empty'>, row: number): void;
	transport(action: 'play' | 'stop'): void;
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
	/** A hand is on the surface. */
	touched?(): void;
}

const number = (value: number) => value.toFixed(2);
/** How long the pad of a Drum Rack is white after a hit, in seconds. */
const HIT = 0.12;
const WHITE = '#ffffff';

export class SurfaceController {
	private ringNow: Ring;
	private shift = false;
	private readonly levels = new LevelControls();
	private readonly turns = new ControlTurns();
	/** When each pad of the Drum Rack was hit last. */
	private readonly hits = new Map<number, number>();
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
		const lights = session ? [...this.withPads(surfaceLights(session, this.ringNow, beatOf(session, this.now()))), ...this.rackLights()] : [];
		const messages = lights.flatMap((light) => this.changed(light));
		messages.push(...this.screen(session));
		if (messages.length) this.send(messages);
	}

	/** While the pads are a Drum Rack's, its lights in place of the Session's. */
	private withPads(lights: Light[]): Light[] {
		const pads = this.host.rack?.pads();
		if (!pads) return lights;
		const now = this.now();
		return [...lights.filter((light) => light.target.kind !== 'pad'), ...drumLights(pads, this.profile, (pad) => now - (this.hits.get(pad) ?? -HIT) < HIT)];
	}

	/** The buttons of the devices and the views: only an encoder surface has them. */
	private rackLights(): Light[] {
		const { rack } = this.host;
		if (!rack || this.profile.levels !== 'encoders') return [];
		const view = rack.devices();
		const first = view ? deviceRow(view) : 0;
		const lights: Light[] = Array.from({ length: PAGE }, (_, index) => {
			const device = view?.devices[first + index];
			return { target: { kind: 'device', index }, color: device && { hex: view?.color ?? WHITE, ...(first + index === view?.picked ? {} : { dim: true }) } };
		});
		for (const by of [-1, 1] as const) {
			const more = view && (by < 0 ? view.page > 0 || view.picked > 0 : view.page < view.pages - 1 || view.picked < view.devices.length - 1);
			lights.push({ target: { kind: 'page', by }, color: more || !view ? { hex: WHITE, dim: true } : undefined });
		}
		for (const name of ['devices', 'faders'] as const) lights.push({ target: { kind: 'view', view: name }, color: { hex: WHITE, ...(rack.front === name ? {} : { dim: true }) } });
		return lights;
	}

	private keepRing(session: SurfaceSession): void {
		const ring = clampRing(this.ringNow, { columns: session.parts.length, rows: session.rows.length });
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
		if (action.type === 'shown') return this.repaint();
		const session = this.host.session();
		if (!session) return this.host.say('open a song first');
		switch (action.type) {
			case 'pad':
				if (this.drumPad(action.column, action.row)) return;
				return this.pad(session, this.ringNow.column + action.column, this.ringNow.row + action.row);
			case 'scene':
				return this.scene(session, this.ringNow.row + action.row);
			case 'stopColumn':
				return this.stopPart(session, this.ringNow.column + action.column);
			case 'stopAll':
				if (this.shift) session.parts.forEach((_, column) => columnNow(session, column).playing >= 0 && this.stopPart(session, column));
				return;
			case 'move':
				return this.move(session, action);
			case 'transport':
				return this.host.transport(action.action === 'toggle' ? (session.playing ? 'stop' : 'play') : action.action);
			case 'fader':
				return this.level(session, action);
			case 'encoder':
				return this.control(action) ? undefined : this.level(session, action);
			case 'pot':
				return void this.control(action);
			case 'device':
				return this.pickDevice(action.index);
			case 'page':
				if (this.host.rack?.devices()) return this.host.rack.page(action.by);
				return this.move(session, { type: 'move', columns: action.by, rows: 0, whole: true });
			case 'view':
				return this.host.rack?.show(action.view);
		}
	}

	/** True while the pads are a Drum Rack's: then a pad plays its sound, or nothing. */
	private drumPad(column: number, row: number): boolean {
		const { rack } = this.host;
		const pads = rack?.pads();
		if (!rack || !pads) return false;
		const at = drumPadAt(column, row, this.profile);
		const pad = at === undefined ? undefined : pads.pads[at];
		if (pad) {
			rack.hit(pad.sound);
			this.hits.set(at!, this.now());
			this.refresh();
		}
		return true;
	}

	private pickDevice(index: number): void {
		const view = this.host.rack?.devices();
		const device = view?.devices[deviceRow(view) + index];
		if (device) this.host.rack?.pick(device.id);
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
