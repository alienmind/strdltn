// How hard the pads play. Accent plays everything at full velocity, which the code does not say, so it is on until a hand
// wants the touch of the pads in the song. The 16 velocities of a Push are pads that set it for the steps.
import { writtenVelocity } from '../stepVelocity.ts';
import type { LightColor } from './model.ts';

/** A button held longer than this, in seconds, is back where it was when it is let go. */
const LATCH = 0.5;
const LEVELS = 16;
const FULL = 1;
const WHITE = '#ffffff';

/** Of velocity pad `pad`, counted from the softest at the bottom left. */
export const velocityOf = (pad: number): number => writtenVelocity((pad + 1) / LEVELS);

export class PadForce {
	accent = true;
	/** The velocity pad picked last. */
	private picked = LEVELS - 1;
	private pressed?: number;
	private readonly now: () => number;

	constructor(now: () => number) {
		this.now = now;
	}

	/** The Accent button: a quick press switches it, a long one only while it lasts. */
	button(on: boolean): void {
		if (on) this.pressed = this.now();
		else if (this.pressed === undefined || this.now() - this.pressed < LATCH) return;
		this.accent = !this.accent;
	}

	/** `touch`: as the pad was hit, 0 to 1. */
	of(touch = FULL): number {
		return this.accent ? FULL : writtenVelocity(touch);
	}

	/** Of a step: that of the picked pad while the 16 velocities are out. */
	ofStep(touch: number | undefined, out: boolean): number {
		return this.of(out ? velocityOf(this.picked) : touch);
	}

	pick(pad: number): number {
		this.picked = pad;
		return velocityOf(pad);
	}

	light(pad: number, color: string = WHITE): LightColor {
		return pad === this.picked ? { hex: WHITE } : { hex: color, dim: true };
	}
}
