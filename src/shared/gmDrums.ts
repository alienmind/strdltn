// General MIDI drum notes (channel 10) for the drum names of upstream's banks. Render to .mid writes a drum hit as its
// note; a recording into the step sequencer finds a row by it. Its own file, without imports, so the clip page does
// not bundle the code parser for it.

export const GM_DRUMS: Record<string, number> = {
	bd: 36,
	kick: 36,
	sd: 38,
	snare: 38,
	cp: 39,
	clap: 39,
	rim: 37,
	rs: 37,
	hh: 42,
	ch: 42,
	hat: 42,
	hihat: 42,
	oh: 46,
	lt: 45,
	mt: 47,
	tom: 47,
	ht: 50,
	cr: 49,
	rd: 51,
	cb: 56,
	tamb: 54,
	sh: 70,
	shaker: 70,
	perc: 75,
};

/** A drum sound we have no GM note for (`misc`, `fx`, `brk`): High Wood Block, short and easy to spot in a DAW. */
export const GM_DRUM_DEFAULT = 76;

/** `tr909_bd:3` -> `bd`: the drum word without the bank in front and the sample number after. */
export function drumBase(sound: string): string {
	const base = sound.split(':')[0].toLowerCase();
	return base.split('_').pop() ?? base;
}
