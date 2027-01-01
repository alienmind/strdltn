// What the Back of a phone goes back through: each view and each thing opened over one is a step, and an entry in the
// browser's history. Pure: src/web/back.ts gives it the real history.
//
// A step can also go by its own button (the cross of a dialog). The browser takes an entry away only by going back, which
// comes later, so that waits (`settle`): an entry nobody took back is used again by the next step.

/** The browser's history, of which an entry knows its depth. */
export interface Entries {
	push(depth: number): void;
	/** Goes `by` entries; the browser then says where it is (`arrived`). */
	go(by: number): void;
	/** `settle` is due soon. */
	later(): void;
}

/** Undoes a step. False: there was nothing left to undo, so the step before it goes too. */
export type Undo = () => boolean | void;

export class BackStack {
	private readonly steps: { undo: Undo }[] = [];
	private going = false;
	private readonly entries: Entries;
	private depth: number;

	/** `depth`: of the entry the page is at, after a reload more than 0. */
	constructor(entries: Entries, depth = 0) {
		this.entries = entries;
		this.depth = depth;
		if (depth) entries.later();
	}

	get size(): number {
		return this.steps.length;
	}

	/** A view or a dialog opened. The function it gives back says that it went by itself. */
	add(undo: Undo): () => void {
		const step = { undo };
		this.steps.push(step);
		// The browser lets a page add an entry only soon after a tap, so now and not in `settle`.
		if (!this.going) this.fill();
		return () => {
			const at = this.steps.indexOf(step);
			if (at < 0) return;
			this.steps.splice(at, 1);
			this.entries.later();
		};
	}

	/** The browser is at an entry of this depth: the user went back, or we did. */
	arrived(depth: number): void {
		this.depth = depth;
		if (this.going) this.going = false;
		else {
			let undone = true;
			while (this.steps.length > depth || (!undone && this.steps.length)) undone = this.steps.pop()?.undo() !== false;
		}
		this.fill();
		if (this.depth > this.steps.length) this.entries.later();
	}

	/** The page got an entry that is no step: an address with a song was typed. It goes as the others nobody took back. */
	stray(): void {
		this.depth++;
		this.entries.later();
	}

	/** One step back by a button of the page: the browser's entry of it goes later. */
	undo(): void {
		let undone = false;
		while (!undone && this.steps.length) undone = this.steps.pop()?.undo() !== false;
		this.entries.later();
	}

	/** Takes back the entries of steps that went by themselves. */
	settle(): void {
		const spare = this.depth - this.steps.length;
		if (this.going || spare <= 0) return;
		this.going = true;
		this.entries.go(-spare);
	}

	private fill(): void {
		while (this.depth < this.steps.length) this.entries.push(++this.depth);
	}
}
