// The pitch of a ZzFX sound over its length, as superdough 1.3.0's zzfx_fork.mjs moves it: a slide in 500 Hz a second,
// a slide of the slide, and one jump. It says most of what such a sound is, so the ZzFX card draws it.
// @credits Strudel (superdough), Frank Force (ZzFX)

export interface ZzfxPitch {
	slide: number;
	deltaSlide: number;
	/** In Hz, once, after `jumpTime` seconds. */
	jump: number;
	jumpTime: number;
}

/** The pitch in Hz at `points` even steps of `seconds`, from `hz`. Under 0 the wave runs backwards: the same pitch. */
export function zzfxPitch({ slide, deltaSlide, jump, jumpTime }: ZzfxPitch, hz: number, seconds: number, points: number): number[] {
	return Array.from({ length: points }, (_, i) => {
		const t = (i / (points - 1)) * seconds;
		return Math.abs(hz + 500 * slide * t + 250 * deltaSlide * t * t + (jump && t > jumpTime ? jump : 0));
	});
}
