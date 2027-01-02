// Record on a Push: while it is on and the song plays, what the hand plays on the pads goes into the clip, which plays on. Nothing
// in the clip is replaced and the take has no length: it ends with a second press, or with the song. Hits and notes go to the
// nearest step of the record grid.
import type { Song } from '#host';
import type { RackView } from '../shared/devices';
import { onGrid, type PlayedHit } from '../shared/rack/playedHits';
import type { Parts } from './parts';
import type { SurfaceClips } from './surfaceClips';
import type { SurfaceDrums } from './surfaceDrums';

/** What was played is written in lots: each edit evaluates the song. */
const WRITE_MS = 250;
/** After the moment of a hit that was moved later, so it is not heard twice. */
const PAST_MS = 40;

interface Waiting extends PlayedHit {
	rack: RackView;
	/** Its step has passed. */
	due: number;
}

export class SurfaceTake {
	/** The song it records. */
	private song?: Song | undefined;
	/** It was heard: until then `not playing` is a song that still starts. */
	private ran = false;
	private hits: Waiting[] = [];
	private timer?: ReturnType<typeof setTimeout> | undefined;
	private keys?: RackView | undefined;

	constructor(
		private readonly p: Pick<Parts, 'clips' | 'controlSurfaces' | 'padTaps'>,
		private readonly clips: SurfaceClips,
		private readonly drums: SurfaceDrums,
		/** Steps of a cycle. */
		private readonly grid: () => number,
	) {}

	get on(): boolean {
		return !!this.song;
	}

	/** Starts the song when it stands. `rack`: the part in front, whose earlier notes are not of this take. */
	toggle(song: Song, rack: RackView): void {
		if (this.song) return this.end();
		this.song = song;
		this.ran = !!this.p.clips.heard(song, Date.now());
		if (!rack.drums) this.clips.forget(song, rack);
		this.p.controlSurfaces.start();
	}

	/** The take ends with its song. */
	playing(song: Song, on: boolean): void {
		if (song !== this.song) return;
		if (on) this.ran = true;
		else if (this.ran) this.end();
	}

	private end(): void {
		this.write(true);
		this.song = undefined;
	}

	/** A pad. False: nothing records, or the song is not heard yet. */
	hit(song: Song, rack: RackView, sound: string, velocity: number): boolean {
		const at = Date.now();
		const heard = song === this.song ? this.p.clips.heard(song, at) : undefined;
		if (!heard) return false;
		this.p.padTaps.strike(song, rack.chain, sound, velocity);
		const played = heard.cycle - (this.drums.from(rack) ?? 0);
		const cycle = onGrid(played, this.grid());
		this.hits.push({ rack, sound, cycle, velocity, due: at + ((cycle - played) / heard.cps) * 1000 + PAST_MS });
		this.later();
		return true;
	}

	/** A key of a melody was let go: its note is known now. */
	released(rack: RackView): void {
		if (!this.song) return;
		this.keys = rack;
		this.later();
	}

	private later(): void {
		this.timer ??= setTimeout(() => this.write(), WRITE_MS);
	}

	private write(all = false): void {
		clearTimeout(this.timer);
		this.timer = undefined;
		const now = Date.now();
		const ready = this.hits.filter(({ due }) => all || due <= now);
		this.hits = this.hits.filter((hit) => !ready.includes(hit));
		for (const chain of new Set(ready.map(({ rack }) => rack.chain))) {
			const mine = ready.filter(({ rack }) => rack.chain === chain);
			const [first] = mine;
			if (first) this.drums.play(first.rack, mine.map(({ sound, cycle, velocity = 1 }) => ({ sound, cycle, velocity })), this.grid());
		}
		if (this.keys && this.song) this.clips.keep(this.song, this.keys, this.grid());
		this.keys = undefined;
		if (this.hits.length) this.later();
	}

	dispose(): void {
		clearTimeout(this.timer);
	}
}
