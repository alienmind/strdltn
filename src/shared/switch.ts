// An on/off setting of this machine, not of a song, that several views show: the speaker guard and MIDI map mode.
// Setting it to what it is already tells nobody, so a view that echoes the state back does not start a loop.

export class Switch {
	private value: boolean;
	private readonly keep?: (on: boolean) => void;
	private readonly listeners: Array<(on: boolean) => void> = [];

	/** `keep` stores the new state, for a switch that outlives a restart. */
	constructor(value: boolean, keep?: (on: boolean) => void) {
		this.value = value;
		this.keep = keep;
	}

	get on(): boolean {
		return this.value;
	}

	onChange(listener: (on: boolean) => void): void {
		this.listeners.push(listener);
	}

	set(on: boolean): void {
		if (on === this.value) return;
		this.value = on;
		this.keep?.(on);
		for (const listener of this.listeners) listener(on);
	}
}
