// An input of the computer that can be recorded, and the blocks of one take of it put together. What opens an input in a
// browser is src/webview/soundInput.ts.
import { type InputSound, MAX_TAKE_SECONDS } from './takeCut.ts';
import { joinFrames, peakOf } from './wav.ts';

/** Why an input did not open: the user said no, there is none, or what the browser said. */
export type InputProblem = { problem: 'refused' | 'none' | 'failed'; message: string };

/** An input that is open. Its sound goes to no speaker. */
export interface SoundInput {
	/** Its name for the user. */
	name: string;
	/** Seconds from a sound being scheduled to the same sound being back from the input, as the browser estimates it. */
	delay(): number;
	/** Starts a take. `heard` gets the loudest sample of each block, 1 is full scale. */
	record(heard?: (peak: number) => void): InputRecording;
	/** Lets the input go: the browser takes its sign away. A take that runs ends with what it has. */
	close(): void;
}

export interface InputRecording {
	/** What is in so far. The take goes on. */
	soFar(): InputSound;
	/** Ends the take once the sound up to `time`, on the clock of the audio context, is in. */
	end(time: number): Promise<InputSound>;
	/** Ends it and keeps nothing. */
	drop(): void;
}

/** A piece of a take. `frame` is the frame of the audio context it starts at. */
export interface SoundBlock {
	frame: number;
	left: Float32Array;
	right: Float32Array;
}

/** The blocks of a take as they come in, up to `MAX_TAKE_SECONDS`. */
export class TakeBlocks {
	private readonly left: Float32Array[] = [];
	private readonly right: Float32Array[] = [];
	private first: number | undefined;
	private frames = 0;
	private wanted = Infinity;
	private over = false;
	private done: ((sound: InputSound) => void) | undefined;
	private readonly rate: number;
	private readonly heard: ((peak: number) => void) | undefined;

	constructor(rate: number, heard?: (peak: number) => void) {
		this.rate = rate;
		this.heard = heard;
	}

	add({ frame, left, right }: SoundBlock): void {
		if (this.over) return;
		this.first ??= frame;
		this.left.push(left);
		this.right.push(right);
		this.frames += left.length;
		this.over = this.frames >= MAX_TAKE_SECONDS * this.rate;
		this.heard?.(peakOf([left, right]));
		this.settle();
	}

	/** What is in now. */
	get sound(): InputSound {
		return { rate: this.rate, start: (this.first ?? 0) / this.rate, left: joinFrames(this.left), right: joinFrames(this.right) };
	}

	/** The take once the sound up to `time` is in, or its longest length is. */
	until(time: number): Promise<InputSound> {
		this.wanted = Math.ceil(time * this.rate);
		return new Promise((done) => {
			this.done = done;
			this.settle();
		});
	}

	/** No more blocks come: whoever waits gets what is there. */
	finish(): void {
		this.over = true;
		this.settle();
	}

	private settle(): void {
		const reached = (this.first ?? -Infinity) + this.frames;
		if (!this.done || (reached < this.wanted && !this.over)) return;
		this.done(this.sound);
		this.done = undefined;
	}
}
