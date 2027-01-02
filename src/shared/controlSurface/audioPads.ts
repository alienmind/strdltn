// The cells of an audio part under the pads of a control surface, as on a Push: an empty one is red and a press records a
// microphone into it; while that goes on it blinks, and a press ends the take.
import { isFilled, type SessionRow } from '../sessionGrid.ts';
import type { SurfaceSession } from './sessionPads.ts';

const isScene = (row: SessionRow | undefined): boolean => row?.section !== undefined;

/** A press of this cell records into it. */
export const recordsInto = (session: SurfaceSession, column: number, row: number): boolean =>
	!!session.parts[column]?.audio && isScene(session.rows[row]) && !isFilled(session.cells[column]?.[row]);

/** The cell a take is recorded into now. */
export const isTaking = (session: SurfaceSession, column: number, row: number): boolean =>
	session.taking?.column === column && session.taking.section === session.rows[row]?.section;

/**
 * The scene Record takes for the part in `column`: the one that plays when the part has nothing there, else the first one
 * it has nothing in. With a clip in every scene, the one that plays is recorded again.
 */
export function sceneToRecord(session: SurfaceSession, column: number): number | undefined {
	const scenes = session.rows.flatMap(({ section }, row) => (section === undefined ? [] : [{ section, row }]));
	const playing = scenes.find(({ section }) => section === session.scene);
	const empty = scenes.filter(({ row }) => recordsInto(session, column, row));
	return (empty.find((one) => one === playing) ?? empty[0] ?? playing ?? scenes[0])?.section;
}
