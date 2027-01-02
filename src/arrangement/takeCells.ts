// The cells of the Session a take of a microphone can be recorded into, and the one that is recorded now.
import type { FromArrangement } from '../shared/arrangement.ts';
import type { TakeView } from '../shared/audioTake.ts';
import type { CellPlace } from '../shared/sessionBlock.ts';
import { isFilled, type SessionCell, type SessionRow } from '../shared/sessionGrid.ts';

/** What the takes need of the grid. */
export interface TakenGrid {
	readonly root: HTMLElement;
	readonly song: { lanes: { audio?: boolean }[] };
	readonly rows: SessionRow[];
	cellAt(place: CellPlace): SessionCell | undefined;
	button(place: CellPlace): HTMLElement | undefined;
}

export class TakeCells {
	private now: TakeView['now'];
	private readonly grid: TakenGrid;
	private readonly post: (message: FromArrangement) => void;

	constructor(grid: TakenGrid, post: (message: FromArrangement) => void) {
		this.grid = grid;
		this.post = post;
	}

	/** An empty cell of an audio part, in the row of a scene: a press records into it. */
	at(place: CellPlace): boolean {
		return !!this.grid.song.lanes[place.column]?.audio && this.grid.rows[place.row]?.section !== undefined && !isFilled(this.grid.cellAt(place));
	}

	/** A take into a cell. While one goes on, its end. */
	record({ row, column }: CellPlace): void {
		const section = this.grid.rows[row]?.section;
		if (section !== undefined) this.post({ type: 'take', ask: this.now ? { do: 'stop' } : { do: 'record', chain: column, section } });
	}

	/** Marks the cell of the take that runs, again after each drawing. */
	show(now = this.now): void {
		this.now = now;
		this.grid.root.querySelector('.taking')?.classList.remove('taking');
		const row = this.grid.rows.findIndex(({ section }) => section !== undefined && section === now?.section);
		if (now && row >= 0) this.grid.button({ row, column: now.chain })?.classList.add('taking');
	}

	/** No take runs. */
	clear(): void {
		this.now = undefined;
		this.show();
	}
}
