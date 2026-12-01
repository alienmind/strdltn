// A small piano roll of one cycle for the cards that pick or copy notes: the notes as blocks on rows (row 0 at the
// bottom), a beat line every quarter, the notes it starts from faint behind, and for an arpeggio a staircase through
// the steps so the order reads at a glance.
import type { NoteBlock } from '../../shared/rack/notePictures.ts';
import { roundRect } from '../../ui/canvas.ts';
import { beginPlot, polyline } from '../../ui/plot.ts';

export interface NoteLane {
	blocks: readonly NoteBlock[];
	/** Notes drawn faint behind the blocks: the original of an echo. */
	ghosts?: readonly NoteBlock[];
	rows: number;
	/** A line through the steps, from one block's start to the next. */
	stairs?: boolean;
}

const PAD = 3;
const BEATS = 4;

export function drawNoteLane(canvas: HTMLCanvasElement, lane: NoteLane): void {
	const { g, width, height, line, grid, text } = beginPlot(canvas);
	const rows = Math.max(1, lane.rows);
	const rowH = (height - 2 * PAD) / rows;
	const x = (t: number) => PAD + t * (width - 2 * PAD);
	const y = (row: number) => height - PAD - (row + 1) * rowH;
	g.strokeStyle = grid;
	g.lineWidth = 1;
	for (let b = 1; b < BEATS; b++) polyline(g, [[x(b / BEATS), 0], [x(b / BEATS), height]]);
	const block = (b: NoteBlock) => {
		roundRect(g, x(b.begin) + 1, y(b.row) + 1, Math.max(2, x(b.end) - x(b.begin) - 2), Math.max(2, rowH - 2), 2);
		g.fill();
	};
	g.fillStyle = text;
	g.globalAlpha = 0.45;
	for (const b of lane.ghosts ?? []) block(b);
	g.globalAlpha = 0.9;
	g.fillStyle = line;
	for (const b of lane.blocks) block(b);
	g.globalAlpha = 1;
	if (!lane.stairs || lane.blocks.length < 2) return;
	g.strokeStyle = text;
	g.lineWidth = 1;
	polyline(g, lane.blocks.flatMap((b) => [[x(b.begin), y(b.row) + rowH / 2], [x(b.end), y(b.row) + rowH / 2]] as const));
}
