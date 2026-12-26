// A small piano roll of one cycle for the cards that pick or copy notes: the notes as blocks on rows (row 0 at the
// bottom), a beat line every quarter, the notes it starts from faint behind, and for an arpeggio a staircase through
// the steps so the order reads at a glance.
import type { NoteBlock } from '../../shared/rack/notePictures.ts';
import { beginPlot, ghostLine, gridAt, noteBlock, type NoteLook } from '../../ui/plot.ts';

export interface NoteLane {
	blocks: readonly NoteBlock[];
	/** Notes drawn faint behind the blocks: the original of an echo. */
	ghosts?: readonly NoteBlock[];
	rows: number;
	/** A line through the steps, from one block's start to the next. */
	stairs?: boolean;
}

const PAD = 6;
const BEATS = 4;

export function drawNoteLane(canvas: HTMLCanvasElement, lane: NoteLane): void {
	const plot = beginPlot(canvas);
	const { width, height, line, text } = plot;
	const rows = Math.max(1, lane.rows);
	// A single row of notes stays a row, not a wall.
	const rowH = Math.min(26, (height - 2 * PAD) / rows);
	const floor = (height + rowH * rows) / 2;
	const x = (t: number) => PAD + t * (width - 2 * PAD);
	const y = (row: number) => floor - (row + 1) * rowH;
	gridAt(plot, Array.from({ length: BEATS - 1 }, (_, b) => x((b + 1) / BEATS)), Array.from({ length: rows + 1 }, (_, row) => floor - row * rowH));
	const block = (b: NoteBlock, color: string, look: NoteLook) => noteBlock(plot, { x: x(b.begin) + 1, y: y(b.row) + 1, w: x(b.end) - x(b.begin) - 2, h: rowH - 2 }, color, look);
	for (const b of lane.ghosts ?? []) block(b, text, 'faint');
	for (const b of lane.blocks) block(b, line, 'full');
	if (!lane.stairs || lane.blocks.length < 2) return;
	ghostLine(plot, lane.blocks.flatMap((b) => [[x(b.begin), y(b.row) + rowH / 2], [x(b.end), y(b.row) + rowH / 2]] as const), plot.mark);
}
