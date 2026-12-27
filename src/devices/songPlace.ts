// Where the song is and whether the devices move: one for the whole Devices view, so every picture runs from the same
// clock. The engine says its place a few times a second (`clock`); between two of them the place runs on by itself.
export class SongPlace {
	/** `strdltn.devices.animations`: off, nothing in the devices moves by itself. */
	animated = true;
	private last?: { cycle: number; cps: number; at: number };

	set(cycle: number, cps: number): void {
		this.last = { cycle, cps, at: performance.now() };
	}

	/** The cycle that plays now; undefined until the engine has said one. */
	now(): number | undefined {
		return this.last && this.last.cycle + ((performance.now() - this.last.at) / 1000) * this.last.cps;
	}

	/** The song stopped: the next one starts from a clock of its own. */
	clear(): void {
		this.last = undefined;
	}
}
