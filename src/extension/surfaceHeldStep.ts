// The step a finger is on, under the encoders of a control surface. What they turn is written when the hand rests, as the other
// plain numbers are, and at the latest when the finger leaves the step.
import type { DeviceControl, DeviceView } from '../shared/controlSurface/deviceControls';
import type { HeldStep } from '../shared/controlSurface/stepHold';
import type { Turned } from '../shared/controlSurface/stepControls';

/** A tap on a step leaves the screen as it is. */
const SHOW_MS = 200;

export interface HeldPart {
	/** The name of the sound or of the note. */
	title: string;
	controls(card: string, step: number, turned: Turned): DeviceControl[];
	write(step: number, turned: Turned): void;
}

interface Hold {
	held: HeldStep;
	part: HeldPart;
	at: number;
	/** All that was turned, and whether some of it is not written. */
	turned: Map<string, number>;
	waits: boolean;
}

const CARD = 'step/';

export class SurfaceHeldStep {
	private hold?: Hold | undefined;
	private timer?: ReturnType<typeof setTimeout>;

	constructor(private readonly settle: number) {}

	/** True: the encoders turned the step that is let go. */
	set(held: HeldStep | undefined, part: HeldPart | undefined): boolean {
		const turned = !!this.hold?.turned.size;
		this.write();
		this.hold = held && part ? { held, part, at: Date.now(), turned: new Map(), waits: false } : undefined;
		return turned;
	}

	static owns({ card }: DeviceControl): boolean {
		return card.startsWith(CARD);
	}

	turn({ param }: DeviceControl, value: number): void {
		if (!this.hold) return;
		this.hold.turned.set(param, value);
		this.hold.waits = true;
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.write(), this.settle);
	}

	private write(): void {
		clearTimeout(this.timer);
		const { hold } = this;
		if (!hold?.waits) return;
		hold.waits = false;
		hold.part.write(hold.held.step, new Map(hold.turned));
	}

	get on(): boolean {
		return !!this.hold;
	}

	/** The view of the device with the controls of the step in place of its own. `screen`: only once the finger stays. */
	over(view: DeviceView, screen = false): DeviceView {
		const { hold } = this;
		if (!hold || (screen && !hold.turned.size && Date.now() - hold.at < SHOW_MS)) return view;
		const { card: _card, ...rest } = view;
		const { step, note } = hold.held;
		return { ...rest, open: true, page: 0, pages: 1, banks: [''], step: `${hold.part.title}, step ${step + 1}`, controls: hold.part.controls(`${CARD}${step}/${note ?? ''}`, step, hold.turned) };
	}

	dispose(): void {
		clearTimeout(this.timer);
	}
}
