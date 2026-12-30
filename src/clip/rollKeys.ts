// The keys of the piano roll, with the combinations of Live's MIDI editor. What they do to the notes is pure and lives in
// src/shared/noteEdit.ts.
import { changePicked, chop, joinNotes, moveNotes, neighbour, pasteNotes, type Picked, quantizeNotes, spanOf } from '../shared/noteEdit.ts';
import { GRIDS, type RollNote } from '../shared/pianoroll.ts';
import { type ClipHost, isArmed } from './state.ts';

/** What the keys need of the roll. */
export interface KeyedRoll {
	picked: Picked;
	/** Grid steps a bar. */
	readonly snap: number;
	readonly cycles: number;
	/** The rows are degrees of a scale: there is no octave of twelve. */
	readonly inScale: boolean;
	readonly velocityWritable: boolean;
	setSnap(snap: number): void;
	toggleFold(): void;
	scrollRows(rows: number): void;
	velocityChanged(): void;
	draw(): void;
	commit(): void;
}

/** A tenth of the MIDI range, as Live steps with Ctrl+Up. */
const LOUDER = 0.08;

export class RollKeys {
	private copied: { notes: RollNote[]; start: number; length: number } | undefined;

	constructor(
		private readonly roll: KeyedRoll,
		private readonly host: ClipHost,
	) {}

	press(event: KeyboardEvent): void {
		const ctrl = event.ctrlKey || event.metaKey;
		const name = event.key.toLowerCase();
		const run = ctrl ? this.ctrlKey(name, event) : event.altKey ? this.altKey(name) : this.plainKey(name, event.shiftKey);
		if (!run) return;
		run();
		event.preventDefault();
		// Else VS Code runs its own command for the same keys.
		event.stopPropagation();
	}

	/** Escape: no note is picked any more. False when none was. */
	unpick(): boolean {
		if (!this.roll.picked.selected.size) return false;
		this.pick([]);
		return true;
	}

	private pick(indices: Iterable<number>): void {
		this.roll.picked = { notes: this.roll.picked.notes, selected: new Set(indices) };
		this.roll.draw();
	}

	private write(next: Picked | undefined): void {
		if (!next || next === this.roll.picked) return;
		this.roll.picked = next;
		this.roll.draw();
		this.roll.commit();
	}

	/** An edit of the picked notes; no key for one when none is picked. */
	private edit(change: (picked: Picked) => Picked | undefined): (() => void) | undefined {
		return this.roll.picked.selected.size ? () => this.write(change(this.roll.picked)) : undefined;
	}

	private each(change: (note: RollNote) => RollNote): (() => void) | undefined {
		return this.edit((picked) => changePicked(picked, change));
	}

	/** What a key does, for a button. */
	act(name: string, ctrl = false): void {
		(ctrl ? this.ctrlKey(name, { shiftKey: false, altKey: false }) : this.plainKey(name, false))?.();
	}

	private plainKey(name: string, shift: boolean): (() => void) | undefined {
		const { roll } = this;
		const step = 1 / roll.snap;
		switch (name) {
			case 'delete':
			case 'backspace':
				return this.edit(({ notes, selected }) => ({ notes: notes.filter((_, i) => !selected.has(i)), selected: new Set() }));
			case 'arrowup':
			case 'arrowdown': {
				const by = (name === 'arrowup' ? 1 : -1) * (shift && !roll.inScale ? 12 : 1);
				return this.each((note) => ({ ...note, pitch: note.pitch + by }));
			}
			case 'arrowleft':
			case 'arrowright': {
				const by = name === 'arrowright' ? step : -step;
				if (shift) return this.each((note) => ({ ...note, length: note.length + by < 1e-9 ? note.length : note.length + by }));
				return this.edit((picked) => moveNotes(picked, by, roll.cycles));
			}
			case 'pageup':
			case 'pagedown':
				return () => roll.scrollRows((name === 'pageup' ? -1 : 1) * (shift ? 1 : 12));
			// While the computer's keys play notes, F is one of them.
			case 'f':
				return isArmed(this.host.state) ? undefined : () => roll.toggleFold();
			default:
				return undefined;
		}
	}

	/** Alt and the arrows: the note before or after the picked one. */
	private altKey(name: string): (() => void) | undefined {
		const by = name === 'arrowright' || name === 'arrowdown' ? 1 : name === 'arrowleft' || name === 'arrowup' ? -1 : undefined;
		if (!by) return undefined;
		return () => {
			const next = neighbour(this.roll.picked, by);
			if (next !== undefined) this.pick([next]);
		};
	}

	private ctrlKey(name: string, { shiftKey, altKey }: Pick<KeyboardEvent, 'shiftKey' | 'altKey'>): (() => void) | undefined {
		const { roll } = this;
		const all = () => roll.picked.notes.map((_, i) => i);
		if (name === 'arrowup' || name === 'arrowdown') return altKey ? this.chance(name === 'arrowup' ? 0.1 : -0.1) : this.louder(name === 'arrowup' ? LOUDER : -LOUDER);
		if (altKey) return undefined;
		if (shiftKey) return name === 'a' ? () => this.pick(all().filter((i) => !roll.picked.selected.has(i))) : undefined;
		switch (name) {
			case 'a':
				return () => this.pick(all());
			case 'c':
				return roll.picked.selected.size ? () => this.copy() : undefined;
			case 'x':
				if (!roll.picked.selected.size) return undefined;
				return () => {
					this.copy();
					// The place is free: a paste puts them back there.
					if (this.copied) this.copied.length = 0;
					this.plainKey('delete', false)?.();
				};
			case 'v':
				return () => this.paste();
			case 'd':
				return this.edit((picked) => {
					const mine = picked.notes.filter((_, i) => picked.selected.has(i));
					return pasteNotes(picked, mine, spanOf(mine, roll.snap).length, roll.cycles) ?? this.full();
				});
			case 'e':
				return this.edit((picked) => chop(picked, roll.snap));
			case 'j':
				return this.edit(joinNotes);
			case 'u':
				return () => this.write(quantizeNotes(roll.picked, roll.snap, roll.cycles));
			case '1':
			case '2':
				return () => roll.setSnap(GRIDS[Math.max(0, Math.min(GRIDS.length - 1, GRIDS.indexOf(roll.snap) + (name === '1' ? 1 : -1)))] ?? roll.snap);
			default:
				return undefined;
		}
	}

	private full(): undefined {
		this.host.readout('no room behind');
		return undefined;
	}

	private copy(): void {
		const { notes, selected } = this.roll.picked;
		const mine = notes.filter((_, i) => selected.has(i)).map((note) => ({ ...note }));
		this.copied = { notes: mine, ...spanOf(mine, this.roll.snap) };
	}

	/** Behind the copied notes, and each time further on. Cut notes come back in their own place first. */
	private paste(): void {
		const { copied, roll } = this;
		if (!copied) return;
		const { selected, notes } = roll.picked;
		const after = selected.size ? spanOf(notes.filter((_, i) => selected.has(i)), roll.snap) : copied;
		const next = pasteNotes(roll.picked, copied.notes, after.start + after.length - copied.start, roll.cycles);
		if (next) this.write(next);
		else this.full();
	}

	private louder(by: number): (() => void) | undefined {
		if (!this.roll.velocityWritable || !this.roll.picked.selected.size) return undefined;
		return () => {
			this.roll.velocityChanged();
			this.each((note) => ({ ...note, velocity: Math.round(Math.max(0.05, Math.min(1, note.velocity + by)) * 100) / 100 }))?.();
		};
	}

	private chance(by: number): (() => void) | undefined {
		return this.each((note) => ({ ...note, chance: Math.round(Math.max(0.1, Math.min(1, note.chance + by)) * 100) / 100 }));
	}
}
