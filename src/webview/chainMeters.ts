// The Faders' meters show each part's real audio, as Live's do. superdough plays a note through its own nodes and
// ends with `orbit.connectToOutput(post)`, where `post` is that note's last node, after its own effects and before
// the orbit's shared ones. superdough gets the orbit with `getOrbit` before its first await, so while the output runs
// a note the note's part is known (`current`): the controller's getOrbit is wrapped to hand back the orbit with a
// connectToOutput that also feeds the part's meter. Nothing in the song changes, unlike a per-part `analyze`, which a
// song's own `.scope()` takes over. Parts on one orbit get meters of their own; the orbit's shared room and delay are
// not in them. Firmwares are metered where their node joins the orbit (`input`).
//
// A note is tapped only while something reads its part: the Faders' meters (`metering`, of the parts whose strips are
// shown) or the Rack's spectrum. Every tapped note adds a connection the audio thread renders for as long as the note
// rings, and every metered part is two analysers read on each frame.
import { flatSpectrum, spectrumBins } from '../shared/filterCurve';
import { scopeWave } from '../shared/scope';

interface Meter {
	context: BaseAudioContext;
	input: GainNode;
	left: AnalyserNode;
	right: AnalyserNode;
}

interface Orbit {
	connectToOutput(node: AudioNode): void;
}

interface Controller {
	getOrbit(orbit: number, channels?: number): Orbit;
	strdltnMeters?: boolean;
}

export type Peaks = Map<string, [number | null, number | null]>;

function makeMeter(context: BaseAudioContext): Meter {
	const input = context.createGain();
	// A note without pan is mono; mixed up to two channels, it shows on both bars, not on the left alone (measured:
	// the right bar of a plain sawtooth read silence).
	input.channelCount = 2;
	input.channelCountMode = 'explicit';
	input.channelInterpretation = 'speakers';
	const split = context.createChannelSplitter(2);
	const left = context.createAnalyser();
	const right = context.createAnalyser();
	left.fftSize = right.fftSize = 2048;
	input.connect(split);
	split.connect(left, 0);
	split.connect(right, 1);
	return { context, input, left, right };
}

export class ChainMeters {
	/** The part of the note superdough is being given right now, or undefined. */
	current: string | undefined;
	/** The Faders show this song's meters: the whole mix and the parts of `parts` are tapped and read. */
	metering = false;
	/** The parts whose strips the Faders show; undefined: every part. */
	private parts?: ReadonlySet<string>;
	private readonly meters = new Map<string, Meter>();
	private master: Meter | undefined;
	private masterTap: AudioNode | undefined;
	private spectrumParts: string[] = [];
	private readonly buffer = new Float32Array(2048);
	private readonly left = new Uint8Array(1024);
	private readonly right = new Uint8Array(1024);

	constructor(
		private readonly audio: () => BaseAudioContext,
		private readonly controller: () => Controller | undefined,
		/** The node the whole mix comes out of (masterTap.ts). */
		private readonly tap: () => AudioNode | undefined,
	) {}

	/** The parts whose spectrum the Rack reads. */
	setSpectrumParts(parts: string[]): void {
		this.spectrumParts = parts;
	}

	/**
	 * The meters are read of the whole mix and of `parts` (every part when undefined), or not any more: then the master
	 * tap leaves the graph. Part taps end with their notes.
	 */
	setMetering(on: boolean, parts?: string[]): void {
		this.metering = on;
		this.parts = parts && new Set(parts);
		if (!on && this.master && this.masterTap) {
			this.masterTap.disconnect(this.master.input);
			this.master = undefined;
			this.masterTap = undefined;
		}
	}

	/** Wraps getOrbit of superdough's controller, once per controller. Call while a note is handed over. */
	wrapOrbits(): void {
		const controller = this.controller();
		if (!controller || controller.strdltnMeters) return;
		controller.strdltnMeters = true;
		const getOrbit = controller.getOrbit.bind(controller);
		controller.getOrbit = (orbitNumber: number, channels?: number) => {
			const orbit = getOrbit(orbitNumber, channels);
			const part = this.current;
			if (part === undefined || !this.read(part)) return orbit;
			return new Proxy(orbit, {
				get: (target, prop) => {
					if (prop === 'connectToOutput')
						return (node: AudioNode) => {
							target.connectToOutput(node);
							const meter = this.meterOf(part);
							if (meter) node.connect(meter.input);
						};
					const value: unknown = Reflect.get(target, prop, target);
					return typeof value === 'function' ? value.bind(target) : value;
				},
			});
		};
	}

	/** For the firmware host: the input of a part's meter, where a firmware's node joins in too. */
	input(part: string): AudioNode | undefined {
		return this.meterOf(part)?.input;
	}

	/** Each part's peak of the last 2048 samples (about 43 ms) in dBFS, and the whole mix's as `@master`. */
	peaks(): Peaks {
		const out: Peaks = new Map();
		const context = this.audio();
		for (const [part, meter] of this.meters) if (meter.context === context && this.metered(part)) out.set(part, [this.peakOf(meter.left), this.peakOf(meter.right)]);
		const tap = this.tap();
		if (tap && !(context instanceof OfflineAudioContext)) {
			if (!this.master || this.master.context !== context) {
				this.master = makeMeter(context);
				this.masterTap = tap;
				tap.connect(this.master.input);
			}
			out.set('@master', [this.peakOf(this.master.left), this.peakOf(this.master.right)]);
		}
		return out;
	}

	/**
	 * A part's spectrum for the Rack's filter curve: the louder of its two analysers per bin (fftSize 2048, so 1024
	 * bins) in 64 log bands, and 128 points of the left analyser's wave for the scope card. Flat when nothing plays.
	 */
	spectrum(part: string): { bins: number[]; wave?: number[] } {
		const context = this.audio();
		const meter = this.meters.get(part);
		if (!meter || meter.context !== context) return { bins: flatSpectrum() };
		meter.left.getFloatTimeDomainData(this.buffer);
		const wave = scopeWave(this.buffer);
		meter.left.getByteFrequencyData(this.left);
		meter.right.getByteFrequencyData(this.right);
		this.left.forEach((value, i) => (this.left[i] = Math.max(value, this.right[i] ?? 0)));
		return { bins: spectrumBins(this.left, context.sampleRate), wave };
	}

	/** The Faders read this part's meter: its strip is shown. */
	metered(part: string): boolean {
		return this.metering && (!this.parts || this.parts.has(part));
	}

	private read(part: string): boolean {
		return this.metered(part) || this.spectrumParts.includes(part);
	}

	/** The meter of a part in the current AudioContext. A render makes a new context, so meters follow it. */
	private meterOf(part: string): Meter | undefined {
		const context = this.audio();
		if (context instanceof OfflineAudioContext) return undefined;
		let meter = this.meters.get(part);
		if (!meter || meter.context !== context) this.meters.set(part, (meter = makeMeter(context)));
		return meter;
	}

	private peakOf(analyser: AnalyserNode): number | null {
		analyser.getFloatTimeDomainData(this.buffer);
		let peak = 0;
		for (const sample of this.buffer) peak = Math.max(peak, Math.abs(sample));
		return peak > 1e-6 ? Math.round(2000 * Math.log10(peak)) / 100 : null;
	}
}
