// What a take makes sound by itself: the clicks that count in, and the take once more until the song plays its clip.

/** Short enough to be a click, the first beat of a bar higher. */
const CLICK_SECONDS = 0.03;
const CLICK_LEVEL = 0.35;
const FIRST_HZ = 1600;
const OTHER_HZ = 1100;
/** superdough plays a sample of a part without `.gain` this loud (its default). */
const SONG_LEVEL = 0.8;
/** The whole take starts this much after it is made: a source cannot start in the past. */
const AHEAD = 0.03;

/** A click at each of `times`, on the speakers alone: a recording of the song does not have them. Returns what ends them. */
export function countIn(context: AudioContext, times: readonly { time: number; first: boolean }[]): () => void {
	const level = new GainNode(context, { gain: 1 });
	level.connect(context.destination);
	for (const { time, first } of times) {
		if (time < context.currentTime) continue;
		const tone = new OscillatorNode(context, { frequency: first ? FIRST_HZ : OTHER_HZ });
		const shape = new GainNode(context, { gain: 0 });
		shape.gain.setValueAtTime(CLICK_LEVEL, time);
		shape.gain.exponentialRampToValueAtTime(0.001, time + CLICK_SECONDS);
		tone.connect(shape).connect(level);
		tone.start(time);
		tone.stop(time + CLICK_SECONDS);
	}
	return () => level.disconnect();
}

type Stereo = { left: Float32Array; right: Float32Array };

/**
 * A take that goes on sounding from the bar line it ends at, `start`, for `seconds`. Its last sound comes in after that
 * line, by the delay of the input: so its beginning starts there on time, and the whole take takes over where that is at.
 */
export class TakeAgain {
	private readonly sources = new Set<AudioBufferSourceNode>();
	private head: AudioBufferSourceNode | undefined;
	private readonly context: AudioContext;
	private readonly start: number;
	private readonly seconds: number;
	private readonly level: GainNode;

	constructor(context: AudioContext, output: AudioNode, start: number, seconds: number) {
		this.context = context;
		this.start = start;
		this.seconds = seconds;
		this.level = new GainNode(context, { gain: SONG_LEVEL });
		this.level.connect(output);
	}

	begin(sound: Stereo): void {
		this.head = this.play(sound, this.start);
	}

	/** The take is whole. */
	whole(sound: Stereo): void {
		const from = Math.max(this.start, this.context.currentTime + AHEAD);
		if (from >= this.start + this.seconds) return;
		this.play(sound, from);
		this.head?.stop(from);
	}

	stop(): void {
		for (const source of this.sources) source.stop();
		this.level.disconnect();
	}

	private play({ left, right }: Stereo, from: number): AudioBufferSourceNode {
		const buffer = new AudioBuffer({ length: Math.max(1, left.length), numberOfChannels: 2, sampleRate: this.context.sampleRate });
		buffer.getChannelData(0).set(left);
		buffer.getChannelData(1).set(right);
		const source = new AudioBufferSourceNode(this.context, { buffer });
		source.connect(this.level);
		source.start(from, from - this.start);
		source.stop(this.start + this.seconds);
		source.addEventListener('ended', () => this.sources.delete(source));
		this.sources.add(source);
		return source;
	}
}
