// The Session under a control surface's pads: what each cell does now, and so the light of its pad. As on Ableton's
// Push: a clip shows in its part's color, the one that plays pulses, the one that waits for its bar blinks green, an
// empty slot is dark. The pulse is made here, in time with the song, so no device needs a MIDI clock for it.
import type { ClipLaunchView } from '../clipLaunch.ts';
import { type ColumnState, columnState } from '../sessionColumn.ts';
import type { SessionCell } from '../sessionGrid.ts';
import { isTaking, recordsInto } from './audioPads.ts';
import type { LightColor, LightTarget, MoveDirection } from './model.ts';
import { moveRing, type Ring } from './ring.ts';

export interface SurfaceSession {
	/** Names the song: in another one the pickup of every fader starts again. */
	key: string;
	playing: boolean;
	/** The song's position in cycles, while it plays. */
	position?: number;
	/** Its tempo in cycles a second. */
	cps?: number;
	/** The parts, as the columns of the Session. */
	parts: { name: string; color?: string; muted: boolean; /** A microphone can be recorded into its empty cells. */ audio?: boolean }[];
	/** The rows: the scene of each (its section's index and label), or clips that no scene plays. */
	rows: { label: string; section?: number }[];
	/** The cells by column, then row. */
	cells: SessionCell[][];
	/** The row of the scene that plays, -1 for none, and the one that waits. */
	scene: number;
	queuedScene?: number;
	/** The parts launched by hand and the row each was launched from, by column. */
	launches: ReadonlyMap<number, ClipLaunchView>;
	launchRows: ReadonlyMap<number, number>;
	/** The cell a microphone is recorded into now. */
	taking?: { column: number; section: number };
}

export type PadState = 'empty' | 'records' | 'taking' | 'code' | 'idle' | 'playing' | 'queued' | 'stopping';

export const GREEN = '#00ff00';
const RED = '#ff0000';
const WHITE = '#ffffff';
/** A part without a color. */
const PLAIN = '#ffffff';
/** Beats in a cycle, and in a second while the song stands. */
const BEATS = 4;

export function columnNow(session: SurfaceSession, column: number): ColumnState {
	return columnState(session.cells[column] ?? [], {
		scene: session.scene,
		position: session.position,
		...(session.queuedScene === undefined ? {} : { queuedScene: session.queuedScene }),
		...(session.launches.has(column) ? { own: session.launches.get(column)! } : {}),
		...(session.launchRows.has(column) ? { ownRow: session.launchRows.get(column)! } : {}),
	});
}

/** What the cell of `row` does in a column that is in `state`. */
export function padState(cell: SessionCell | undefined, row: number, state: ColumnState): PadState {
	if (!cell || cell.kind === 'empty' || (cell.kind === 'section' && !cell.filled)) return 'empty';
	if (state.queued === row && state.playing !== row) return 'queued';
	if (state.playing === row) return state.queued === -2 ? 'stopping' : 'playing';
	return cell.kind === 'code' ? 'code' : 'idle';
}

/** The part of a beat that lights blink in: on for the first half. `per`: blinks in a beat. */
const on = (beat: number, per: number) => ((beat * per) % 1 + 1) % 1 < 0.5;

export function padColor(state: PadState, part: { color?: string; muted: boolean }, beat: number): LightColor {
	const hex = part.color ?? PLAIN;
	switch (state) {
		case 'empty':
			return undefined;
		case 'records':
			return { hex: RED, dim: true };
		case 'taking':
			return { hex: RED, ...(on(beat, 2) ? {} : { dim: true }) };
		case 'code':
			return { hex, dim: true };
		case 'idle':
			return { hex, ...(part.muted ? { dim: true } : {}) };
		case 'playing':
			return { hex, ...(on(beat, 1) ? {} : { dim: true }) };
		case 'queued':
			return on(beat, 2) ? { hex: GREEN } : { hex, dim: true };
		case 'stopping':
			return on(beat, 2) ? { hex } : undefined;
	}
}

export interface Light {
	target: LightTarget;
	color: LightColor;
}

/** The beat the lights blink on: the song's, or a steady one of 120 a minute while it stands. */
export function beatOf(session: SurfaceSession, seconds: number): number {
	return session.position === undefined ? seconds * 2 : session.position * BEATS;
}

/** Every light of a surface whose pads hold `ring`. */
export function surfaceLights(session: SurfaceSession, ring: Ring, beat: number): Light[] {
	const lights: Light[] = [];
	for (let c = 0; c < ring.columns; c++) {
		const column = ring.column + c;
		const part = session.parts[column];
		const state = columnNow(session, column);
		for (let r = 0; r < ring.rows; r++) {
			const row = ring.row + r;
			const audio = isTaking(session, column, row) ? 'taking' : recordsInto(session, column, row) ? 'records' : undefined;
			const color = part && padColor(audio ?? padState(session.cells[column]?.[row], row, state), part, beat);
			lights.push({ target: { kind: 'pad', column: c, row: r }, color });
		}
		// The stop button of a part is lit while there is something to stop.
		const stop: LightColor = !part || state.playing < 0 ? undefined : state.queued === -2 && !on(beat, 2) ? undefined : { hex: WHITE, dim: true };
		lights.push({ target: { kind: 'stopColumn', column: c }, color: stop });
	}
	for (let r = 0; r < ring.rows; r++) lights.push({ target: { kind: 'scene', row: r }, color: sceneColor(session, ring.row + r, beat) });
	const size = { columns: session.parts.length, rows: session.rows.length };
	const arrows: [MoveDirection, number, number][] = [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]];
	for (const [direction, columns, rows] of arrows) {
		lights.push({ target: { kind: 'move', direction }, color: moveRing(ring, { columns, rows }, size) === ring ? undefined : { hex: WHITE, dim: true } });
	}
	lights.push({ target: { kind: 'play' }, color: { hex: GREEN, ...(session.playing ? {} : { dim: true }) } });
	return lights;
}

function sceneColor(session: SurfaceSession, row: number, beat: number): LightColor {
	if (session.rows[row]?.section === undefined) return undefined;
	if (session.queuedScene === row) return on(beat, 2) ? { hex: GREEN } : undefined;
	return session.scene === row && !session.launches.size ? { hex: GREEN } : { hex: GREEN, dim: true };
}
