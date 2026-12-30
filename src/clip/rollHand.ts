// The piano roll under a finger: what the keyboard does for it on a computer, as buttons of the toolbar, and a drag on the
// keys at the left that scrolls to other octaves.
import { isTouch } from '../ui/touch.ts';
import type { RollKeys } from './rollKeys.ts';
import { toolButton } from './state.ts';

/** Rows high enough for a finger. */
export const ROW_TOUCH = 18;

export interface HandledRoll {
	readonly keys: RollKeys;
	readonly picked: { selected: ReadonlySet<number> };
	scrollRows(rows: number): void;
}

/** None with a mouse. */
export function handTools(roll: HandledRoll): HTMLElement[] {
	if (!isTouch()) return [];
	const none = !roll.picked.selected.size;
	return [
		toolButton('Delete', 'Delete the picked notes', false, () => roll.keys.act('delete'), none),
		toolButton('Duplicate', 'The picked notes again after themselves', false, () => roll.keys.act('d', true), none),
		toolButton('Lower', 'Show an octave lower', false, () => roll.scrollRows(12)),
		toolButton('Higher', 'Show an octave higher', false, () => roll.scrollRows(-12)),
	];
}

/** A drag that began on the keys: rows go with the pointer. */
export class KeysDrag {
	private from: number | undefined;

	constructor(private readonly roll: HandledRoll) {}

	start(y: number): void {
		this.from = y;
	}

	/** False when no drag goes on. */
	move(y: number, rowHeight: number): boolean {
		if (this.from === undefined) return false;
		const rows = Math.trunc((this.from - y) / rowHeight);
		if (rows) {
			this.from -= rows * rowHeight;
			this.roll.scrollRows(rows);
		}
		return true;
	}

	end(): void {
		this.from = undefined;
	}
}
