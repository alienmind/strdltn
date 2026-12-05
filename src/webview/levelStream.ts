// The two streams the engine page sends about the sound, each only while the song plays and a view reads it:
// - levels: each part's pump level and meter peaks about 20 times a second, for a Faders view that shows this song;
// - spectrum: the spectrum and wave of the parts of the Racks in sight 10 times a second, for a Devices view in sight.
// The host says what is read (`meters`, `spectrum`); when nothing is, no timer runs for it.
import { hitOf, type PendingHit, stepLevels } from '../shared/meterLevels';
import type { ScopeFrame } from '../shared/protocol';
import { flatSpectrum } from '../shared/filterCurve';
import { Pace } from '../shared/pace';
import type { ChainMeters } from './chainMeters';

const FRAME_MS = 50;
/** The filter curve's bars and the scope card: 10 pictures a second read as live, and each frame crosses four processes. */
const SPECTRUM_MS = 100;

export interface LevelStreamDeps {
	meters: ChainMeters;
	playing(): boolean;
	/** The audio clock, s. */
	now(): number;
	post(scopes: ScopeFrame[]): void;
	/** On every frame while the song plays, read or not: the master limiter and the clock follow the song. */
	tick(): void;
	/** Milliseconds between frames; 50 when not given. */
	frameMs?: number;
}

export class LevelStream {
	private pending: PendingHit[] = [];
	private readonly levels = new Map<string, number>();
	private timer: ReturnType<typeof setInterval> | undefined;
	private last = 0;
	private readonly pace = new Pace();

	constructor(
		private readonly deps: LevelStreamDeps,
		private readonly chainKey: string,
	) {}

	/** A Faders view shows this song, or no longer does; `parts`: the labels of the strips it shows, undefined for every part. */
	setMetering(on: boolean, parts?: string[]): void {
		this.deps.meters.setMetering(on, parts);
		if (!on) this.clear();
		// A part whose strip went away keeps no level: its last one is not sent again.
		else for (const part of this.levels.keys()) if (!this.deps.meters.metered(part)) this.levels.delete(part);
	}

	/** The frames are read and sent `factor` times less often; 1 is every frame. */
	slow(factor: number): void {
		this.pace.set(factor);
	}

	/** A note on its way to superdough: its part's level jumps by its gain when it sounds. */
	hit(value: unknown, at: number): void {
		if (this.deps.meters.metering) {
			const hit = hitOf(value, this.chainKey, at);
			if (hit && this.deps.meters.metered(hit.chain)) this.pending.push(hit);
		}
		this.update();
	}

	/** Starts the frames while the song plays, ends them when it stops. */
	update(): void {
		if (!this.deps.playing()) {
			clearInterval(this.timer);
			this.timer = undefined;
			this.clear();
			return;
		}
		this.timer ??= setInterval(() => this.frame(), this.deps.frameMs ?? FRAME_MS);
	}

	private frame(): void {
		if (!this.deps.playing()) return this.update();
		this.deps.tick();
		if (!this.deps.meters.metering || !this.pace.due()) return;
		const now = this.deps.now();
		this.pending = stepLevels(this.levels, this.pending, now, this.last);
		this.last = now;
		const peaks = this.deps.meters.peaks();
		const parts = new Set([...this.levels.keys(), ...peaks.keys()]);
		this.deps.post(
			[...parts].map((chain) => {
				const peak = peaks.get(chain);
				return { chain, level: Math.round((this.levels.get(chain) ?? 0) * 1000) / 1000, ...(peak ? { peak } : {}) };
			}),
		);
	}

	private clear(): void {
		this.pending = [];
		this.levels.clear();
		this.last = 0;
	}
}

export interface SpectrumStreamDeps {
	meters: ChainMeters;
	playing(): boolean;
	post(part: string, frame: { bins: number[]; wave?: number[] }): void;
}

export class SpectrumStream {
	private parts: string[] = [];
	private timer: ReturnType<typeof setInterval> | undefined;
	private readonly pace = new Pace();

	constructor(private readonly deps: SpectrumStreamDeps) {}

	/** The frames are read and sent `factor` times less often; 1 is every frame. */
	slow(factor: number): void {
		this.pace.set(factor);
	}

	/** The parts of the Racks in sight; none when the Devices view is hidden. */
	set(parts: string[]): void {
		this.parts = parts;
		this.deps.meters.setSpectrumParts(parts);
		this.update();
	}

	/** Frames while the song plays and a part is read; on a stop, one flat frame per part so the Rack goes quiet. */
	update(): void {
		const run = this.parts.length > 0 && this.deps.playing();
		if (run) {
			this.timer ??= setInterval(() => {
				if (!this.pace.due()) return;
				for (const part of this.parts) this.deps.post(part, this.deps.meters.spectrum(part));
			}, SPECTRUM_MS);
			return;
		}
		if (this.timer === undefined) return;
		clearInterval(this.timer);
		this.timer = undefined;
		for (const part of this.parts) this.deps.post(part, { bins: flatSpectrum() });
	}
}
