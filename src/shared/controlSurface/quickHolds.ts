// Buttons of a Push that mean one thing by themselves and another while they are held. Mute, Solo and Delete are for the part in
// front when nothing else is pressed with them, and Lock keeps Mute or Solo down. Note and Session held are a look at the other
// pads, which are back when the button is let go.
import type { HoldKey } from './model.ts';

/** A press shorter than this, in seconds, is a press; a longer one is held. */
const QUICK = 0.5;

const LOCKS = ['mute', 'solo'] as const;

export class QuickHolds {
	/** The buttons that are down, and those Lock keeps down. */
	readonly held = new Set<HoldKey>();
	private readonly locked = new Set<HoldKey>();
	/** The button that went down last, until something is pressed with it. */
	private alone?: { key: HoldKey; at: number } | undefined;
	private readonly now: () => number;

	constructor(now: () => number) {
		this.now = now;
	}

	press(key: HoldKey): void {
		this.held.add(key);
		// A press of a locked button is what ends the lock: it is not one of its own.
		this.alone = this.locked.delete(key) ? undefined : { key, at: this.now() };
	}

	/** Something was done while the buttons are down. */
	use(): void {
		this.alone = undefined;
	}

	/** True: it was pressed by itself. */
	release(key: HoldKey): boolean {
		if (this.locked.has(key)) return false;
		this.held.delete(key);
		const tapped = this.alone?.key === key && this.now() - this.alone.at < QUICK;
		this.use();
		return tapped;
	}

	/** Keeps Mute or Solo down, or lets go of what is kept. False: neither was there. */
	lock(): boolean {
		const kept = [...this.locked];
		this.locked.clear();
		kept.forEach((key) => this.held.delete(key));
		const down = kept.length ? [] : LOCKS.filter((key) => this.held.has(key));
		down.forEach((key) => this.locked.add(key));
		this.use();
		return kept.length + down.length > 0;
	}

	get isLocked(): boolean {
		return this.locked.size > 0;
	}
}

type Pads = 'notes' | 'session';

export class PadLook {
	private from?: { mode: Pads; before: Pads; at: number } | undefined;
	private readonly now: () => number;

	constructor(now: () => number) {
		this.now = now;
	}

	press(mode: Pads, before: Pads): void {
		this.from = { mode, before, at: this.now() };
	}

	/** What the pads go back to after a look; undefined: they stay. */
	release(mode: Pads): Pads | undefined {
		const { from } = this;
		this.from = undefined;
		return from?.mode === mode && from.before !== mode && this.now() - from.at >= QUICK ? from.before : undefined;
	}
}
