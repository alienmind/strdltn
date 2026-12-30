// The frames of the connected control surfaces in the Session grid, as Live draws around the clips a surface controls.
import type { RingView } from '../shared/controlSurface/ring.ts';
import { el } from '../ui/dom.ts';

/** How many ring colors arrangement.css has. */
const COLORS = 3;

export class RingFrames {
	private rings: RingView[] = [];

	set(rings: RingView[], grid: HTMLElement, columns: number, rows: number): void {
		const before = this.rings;
		this.rings = rings;
		const frames = this.draw(grid, columns, rows);
		rings.forEach((ring, i) => {
			const old = before[i];
			if (old && (old.column !== ring.column || old.row !== ring.row)) frames[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		});
	}

	/** Puts the frames over a grid of `columns` parts and `rows` rows, whose first row is the titles. */
	draw(grid: HTMLElement, columns: number, rows: number): (HTMLElement | undefined)[] {
		grid.querySelectorAll(':scope > .ring').forEach((old) => old.remove());
		return this.rings.map((ring) => {
			const width = Math.min(ring.columns, columns - ring.column);
			const height = Math.min(ring.rows, rows - ring.row);
			if (width <= 0 || height <= 0) return undefined;
			const frame = grid.appendChild(el('div', `ring color-${ring.color % COLORS}`));
			frame.style.gridArea = `${ring.row + 2} / ${ring.column + 1} / span ${height} / span ${width}`;
			frame.appendChild(el('span', 'name', ring.name));
			return frame;
		});
	}
}
