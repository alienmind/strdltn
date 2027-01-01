// A finger on a step. A press puts one in at once; one that is there goes out when the finger leaves it, unless the finger
// stayed or an encoder was turned meanwhile: then it was there to edit the step, as on a Push.

/** A finger that stays longer than this, in seconds, did not come to take the step out. */
const LONG = 0.5;

export interface HeldStep {
	step: number;
	/** The note it is of, on a melody. */
	note?: number;
}

export interface StepEdits {
	toggle(held: HeldStep): void;
	/** The encoders are on this step; undefined: on the device again. True: they were turned. */
	hold(held: HeldStep | undefined): boolean;
}

export class StepHold {
	private down?: { pad: string; held: HeldStep; there: boolean; at: number };
	private readonly now: () => number;

	constructor(now: () => number) {
		this.now = now;
	}

	press(pad: string, held: HeldStep, there: boolean, edits: StepEdits): void {
		this.down = { pad, held, there, at: this.now() };
		if (!there) edits.toggle(held);
		edits.hold(held);
	}

	release(pad: string, edits: StepEdits): void {
		const { down } = this;
		if (down?.pad !== pad) return;
		this.down = undefined;
		const turned = edits.hold(undefined);
		if (down.there && !turned && this.now() - down.at < LONG) edits.toggle(down.held);
	}
}
