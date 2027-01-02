// Fingers on steps. A press puts one in at once; one that is there goes out when the finger leaves it, unless the finger
// stayed or an encoder was turned meanwhile: then it was there to edit the step, as on a Push. Several fingers edit theirs together.

/** A finger that stays longer than this, in seconds, did not come to take the step out. */
const LONG = 0.5;

export interface HeldStep {
	step: number;
	/** The note it is of, on a melody. */
	note?: number;
}

export interface StepEdits {
	toggle(held: HeldStep): void;
	/** The encoders are on these steps, the last one pressed at the end; none: on the device again. True: they were turned on the steps before. */
	hold(held: readonly HeldStep[]): boolean;
}

interface Finger {
	held: HeldStep;
	there: boolean;
	at: number;
	/** An encoder was turned while the finger was there. */
	turned: boolean;
}

export class StepHold {
	/** By pad, in the order they were pressed. */
	private readonly down = new Map<string, Finger>();
	private readonly now: () => number;

	constructor(now: () => number) {
		this.now = now;
	}

	press(pad: string, held: HeldStep, there: boolean, edits: StepEdits): void {
		if (!there) edits.toggle(held);
		const before = [...this.down.values()];
		this.down.set(pad, { held, there, at: this.now(), turned: false });
		this.tell(before, edits);
	}

	release(pad: string, edits: StepEdits): void {
		const finger = this.down.get(pad);
		if (!finger) return;
		const before = [...this.down.values()];
		this.down.delete(pad);
		this.tell(before, edits);
		if (finger.there && !finger.turned && this.now() - finger.at < LONG) edits.toggle(finger.held);
	}

	private tell(before: readonly Finger[], edits: StepEdits): void {
		if (edits.hold([...this.down.values()].map(({ held }) => held))) for (const finger of before) finger.turned = true;
	}
}
