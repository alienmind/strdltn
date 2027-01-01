// The piano roll under a finger: what the keyboard does for it on a computer, as buttons of the toolbar. And the keys
// at the left, which are heard.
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

/**
 * A press on the keys at the left: the key is heard. A mouse that moves on plays the other keys it comes to, a finger takes
 * the rows with it, as there is no wheel to scroll them.
 */
export class KeysDrag {
	private from: number | undefined;
	/** The row of the key that is down. */
	pressed: number | undefined;

	constructor(
		private readonly roll: HandledRoll,
		private readonly hear: (row: number, on: boolean) => void,
	) {}

	start(y: number, row: number | undefined): void {
		this.from = y;
		this.press(row);
	}

	/** False when no drag goes on. `rowAt`: the row under the pointer. */
	move(y: number, rowHeight: number, rowAt: () => number | undefined): boolean {
		if (this.from === undefined) return false;
		if (!isTouch()) {
			this.press(rowAt());
			return true;
		}
		const rows = Math.trunc((this.from - y) / rowHeight);
		if (rows) {
			this.press(undefined);
			this.from -= rows * rowHeight;
			this.roll.scrollRows(rows);
		}
		return true;
	}

	end(): void {
		this.from = undefined;
		this.press(undefined);
	}

	private press(row: number | undefined): void {
		const before = this.pressed;
		if (row === before) return;
		this.pressed = row;
		if (before !== undefined) this.hear(before, false);
		if (row !== undefined) this.hear(row, true);
	}
}
