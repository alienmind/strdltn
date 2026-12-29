// The meters of a song's engine: each part's pump level and peaks for a Faders view (`scopes`, about 20 a second) and
// the spectrum of the parts a Rack in sight shows (`spectrum`, 10 a second), each only while a view reads it. The same in
// the song's webview and in the engine page (src/engine/); a silent webview, whose song sounds in the engine page, reads
// none: its notes make no sound, and the page sends the frames.
import * as strudelWebaudio from '@strudel/webaudio';
import type { ScopeFrame } from '../shared/protocol';
import { masterTap } from './masterTap';
import { ChainMeters } from './chainMeters';
import type { PartHit } from '../shared/rack/hits';
import { HitStream } from './hitStream';
import { LevelStream, SpectrumStream } from './levelStream';
import { CHAIN_KEY } from './partTags';

export interface SongMetersDeps {
	playing(): boolean;
	scopes(scopes: ScopeFrame[]): void;
	spectrum(chain: string, frame: { bins: number[]; wave?: number[] }): void;
	/** The notes of a part a Rack in sight shows, as they go to the audio. */
	hits(chain: string, hits: PartHit[]): void;
	/** On every frame while the song plays, read or not. */
	tick(): void;
	/** This page makes the song's sound. */
	here(): boolean;
	/** Milliseconds between the Faders' frames; 50 when not given, 0 reads no meters at all. */
	frameMs?: number;
}

type Output = (hap: { value?: Record<string, unknown>; whole?: { begin?: unknown } } | undefined, deadline: number, duration: number, cps: number, t: number) => unknown;

export class SongMeters {
	private readonly chains: ChainMeters;
	private readonly levels: LevelStream;
	private readonly spectra: SpectrumStream;
	private readonly notes: HitStream;
	private metersWanted = false;
	/** The parts whose strips the Faders show; undefined: every part. */
	private meterParts?: string[];
	private spectrumWanted: string[] = [];

	constructor(private readonly deps: SongMetersDeps) {
		this.chains = new ChainMeters(
			() => strudelWebaudio.getAudioContext(),
			() => strudelWebaudio.getSuperdoughAudioController(),
			masterTap,
		);
		this.levels = new LevelStream({ meters: this.chains, playing: deps.playing, now: () => strudelWebaudio.getAudioContext().currentTime, post: deps.scopes, tick: deps.tick, frameMs: deps.frameMs || undefined }, CHAIN_KEY);
		this.spectra = new SpectrumStream({ meters: this.chains, playing: deps.playing, post: deps.spectrum });
		this.notes = new HitStream(deps.hits);
	}

	/** A Faders view in sight shows this song, or no longer does; `parts`: the labels of the strips it shows. */
	wantMeters(on: boolean, parts?: string[]): void {
		this.metersWanted = on;
		this.meterParts = parts;
		this.apply();
	}

	/** The parts whose spectrum the Racks in sight show; none stops it. */
	wantSpectrum(parts: string[]): void {
		this.spectrumWanted = parts;
		this.apply();
	}

	/** What is read follows whether this page makes the sound: called again when that changes. */
	apply(): void {
		const here = this.deps.here();
		this.levels.setMetering(this.metersWanted && here && this.deps.frameMs !== 0, this.meterParts);
		this.spectra.set(here ? this.spectrumWanted : []);
		this.notes.set(here ? this.spectrumWanted : []);
	}

	/** The meters and spectra are read `factor` times less often while the sound is short of time; 1 is the normal pace. */
	slow(factor: number): void {
		this.levels.slow(factor);
		this.spectra.slow(factor);
	}

	/** The song started or stopped: the frames start or end. */
	update(): void {
		this.levels.update();
		this.spectra.update();
	}

	/** The input of the meter of the part a note comes from, where a firmware's node joins in. */
	input(value: unknown): AudioNode | undefined {
		const chain = (value as Record<string, unknown> | undefined)?.[CHAIN_KEY];
		return chain === undefined ? undefined : this.chains.input(String(chain));
	}

	/**
	 * The engine's output with the meters on the way: the pump meter counts every note, and superdough reaches getOrbit
	 * before its first await, so while `play` runs the note's part is known there (see chainMeters.ts).
	 */
	output(play: Output): Output {
		return (hap, deadline, duration, cps, t) => {
			this.levels.hit(hap?.value, t);
			this.chains.wrapOrbits();
			this.chains.current = String(hap?.value?.[CHAIN_KEY] ?? '');
			const audio = strudelWebaudio.getAudioContext();
			this.notes.add(this.chains.current, hap?.value, Number(hap?.whole?.begin), t - audio.currentTime + (audio.outputLatency || 0));
			try {
				return play(hap, deadline, duration, cps, t);
			} finally {
				this.chains.current = undefined;
			}
		};
	}
}
