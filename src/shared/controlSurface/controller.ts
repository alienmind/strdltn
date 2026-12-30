// One connected control surface: what its controls do to the song, its ring, and the lights it shows. The song is behind
// `SurfaceHost`, the MIDI behind `send` and `receive`, so this runs in the extension host and in a page alike.
import { type CellPress, pressCell } from '../sessionGrid.ts';
import { type Level, LevelControls, type LevelMove } from './levels.ts';
import type { SurfaceAction, SurfaceProfile } from './model.ts';
import { clampRing, moveRing, newRing, type Ring } from './ring.ts';
import { beatOf, columnNow, type Light, surfaceLights, type SurfaceSession } from './sessionPads.ts';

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
}

const number = (value: number) => value.toFixed(2);

export class SurfaceController {
	private ringNow: Ring;
	private shift = false;
	private readonly levels = new LevelControls();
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
		const lights = session ? surfaceLights(session, this.ringNow, beatOf(session, this.now())) : [];
		const messages = lights.flatMap((light) => this.changed(light));
		messages.push(...this.screen(session));
		if (messages.length) this.send(messages);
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
		if (this.profile.forSong?.(bytes)) return false;
		const action = this.profile.read(bytes);
		if (action) this.act(action);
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
			case 'encoder':
				return this.level(session, action);
		}
	}

	private pad(session: SurfaceSession, column: number, row: number): void {
		const part = session.parts[column];
		if (!part || row >= session.rows.length) return;
		const press = pressCell(session.cells[column]?.[row], row, session.launches.get(column), session.launchRows.get(column));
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
		const text = this.profile.levelText?.(index, name, value);
		if (text) this.send(text);
	}

	/** Lights off and the surface given back. The messages, for a caller that has to send them itself when it ends. */
	farewell(): number[][] {
		const dark = [...this.lit.keys()].flatMap((place) => this.profile.light(JSON.parse(place) as Light['target'], undefined));
		return [...dark, ...this.profile.leave];
	}
}
