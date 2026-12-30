// The hand on one row of a step grid, as in the step sequencer and the Rack's Sequence card: a click on a cell is that
// step, a drag across the cells sets the row's last step (Live's per-lane Steps). While the drag goes, the cells past
// the end under the pointer are marked `beyond`, as they are drawn once the row is that long.
//
// The pointer is captured by the row, so the browser sends the click of a drag to the row and not to a cell: the step
// is taken from pointerup. A click from the keyboard (detail 0) has no pointer and comes to the cell.

export interface RowActs {
	/** The hand is on the row: a redraw now would take the cells away before the button is let go. */
	hold?(): void;
	step(step: number): void;
	length(length: number): void;
}

/** `cells` of `row`, of which the first `length` are the row's steps. */
export function rowGestures(row: HTMLElement, cells: readonly HTMLElement[], length: number, act: RowActs): void {
	let from: number | undefined;
	let to = 0;
	// A narrow grid breaks a row over several lines.
	const at = (x: number, y: number) => {
		const boxes = cells.map((cell) => cell.getBoundingClientRect());
		const line = boxes.find((box) => y < box.bottom) ?? boxes.at(-1);
		const i = boxes.findIndex((box) => box.top === line?.top && x < box.right);
		return i < 0 ? boxes.findLastIndex((box) => box.top === line?.top) : i;
	};
	const mark = (end: number) => cells.forEach((cell, i) => cell.classList.toggle('beyond', i > end));
	row.addEventListener('pointerdown', (event) => {
		const i = cells.findIndex((cell) => cell.contains(event.target as Node));
		if (event.button !== 0 || i < 0 || (cells[i] as HTMLButtonElement).disabled) return;
		from = to = i;
		act.hold?.();
		row.setPointerCapture(event.pointerId);
	});
	row.addEventListener('pointermove', (event) => {
		if (from === undefined) return;
		const i = at(event.clientX, event.clientY);
		if (i === to) return;
		to = i;
		mark(i);
	});
	const end = (done: boolean) => {
		if (from === undefined) return;
		const start = from;
		from = undefined;
		if (!done) return mark(length - 1);
		if (start !== to || start >= length) act.length(to + 1);
		else act.step(start);
	};
	row.addEventListener('pointerup', () => end(true));
	row.addEventListener('pointercancel', () => end(false));
	cells.forEach((cell, i) =>
		cell.addEventListener('click', (event) => {
			if (event.detail !== 0) return;
			if (i >= length) act.length(i + 1);
			else act.step(i);
		}),
	);
}
