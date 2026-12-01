// A setting of this machine, not of a song, that several views show: the speaker guard, MIDI map mode, overdub, the
// input a recording takes. Setting it to what it is already tells nobody, so a view that echoes the state back does not
// start a loop.

export class Setting<T> {
	private current: T;
	private readonly keep?: (value: T) => void;
	private readonly listeners: Array<(value: T) => void> = [];

	/** `keep` stores the new value, for a setting that outlives a restart. */
	constructor(value: T, keep?: (value: T) => void) {
		this.current = value;
		this.keep = keep;
	}

	get value(): T {
		return this.current;
	}

	onChange(listener: (value: T) => void): void {
		this.listeners.push(listener);
	}

	set(value: T): void {
		if (value === this.current) return;
		this.current = value;
		this.keep?.(value);
		for (const listener of this.listeners) listener(value);
	}
}

/** An on/off setting. */
export class Switch extends Setting<boolean> {
	get on(): boolean {
		return this.value;
	}
}
