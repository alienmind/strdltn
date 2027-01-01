// A pad played by hand: it sounds at once, not on the next beat as a preview does, and as its part sounds. The note is a
// copy of one that the part plays in this bar (its filter, its room, its gain), with the sound of the pad. The same code
// runs where the song sounds: the song's webview, or the engine page (src/engine/).
import * as strudelWebaudio from '@strudel/webaudio';
import { type PadLoad, trackPadLoad } from '../shared/padLoading';
import { type PadsAsked, type TapAsked, tapValue } from '../shared/padSound';
import { samplesWanted } from '../shared/samplePrefetch';
import { CHAIN_KEY } from './partTags';

export interface TapScheduler {
	started?: boolean;
	cps?: number;
	now?(): number;
	pattern?: { queryArc(begin: number, end: number, controls: { _cps: number }): unknown[] };
}

/** superdough drops a note that is late when its turn comes: this much ahead of the audio clock, on top of its block. */
const AHEAD = 0.01;
/** A sample that took longer to load is heard too late to belong to the tap. */
const LATE_MS = 1000;
/** A pad has no length: a sample plays to its end, a synth this long. */
const SECONDS = 0.25;

/** The notes of part `label` in the bar that plays, or in the first bar of a song that is stopped. */
function partNotes(scheduler: TapScheduler | undefined, label: string): unknown[] {
	if (!scheduler?.pattern) return [];
	const bar = scheduler.started ? Math.floor(scheduler.now?.() ?? 0) : 0;
	const haps = scheduler.pattern.queryArc(bar, bar + 1, { _cps: scheduler.cps ?? 0.5 });
	return haps.map((hap) => (hap as { value?: unknown }).value).filter((value) => (value as Record<string, unknown> | undefined)?.[CHAIN_KEY] === label);
}

/**
 * Fails when the file cannot be had. superdough keeps a download that failed and never asks again, so it gets only files
 * that are there: then a second tap is a second try. The browser keeps the file for superdough's own request.
 */
async function reach(url: string): Promise<void> {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	await response.arrayBuffer();
}

/** The sample of the note is decoded: superdough finds it in its cache. Nothing to do for a synth. False: the sound is not known (yet). */
async function decoded(value: Record<string, unknown>): Promise<boolean> {
	let known = true;
	for (const want of samplesWanted([value])) {
		const sound = strudelWebaudio.getSound(want.sound) as { data?: { type?: string; samples?: unknown } } | undefined;
		known &&= !!sound;
		if (sound?.data?.type !== 'sample' || !sound.data.samples) continue;
		const url = (strudelWebaudio.getSampleInfo(want.value, sound.data.samples) as { url?: string }).url?.replace('#', '%23');
		if (url && !strudelWebaudio.getLoadedBuffer(url)) await reach(url);
		await strudelWebaudio.getSampleBuffer(want.value, sound.data.samples);
	}
	return known;
}

export interface PadPlayerDeps {
	scheduler(): TapScheduler | undefined;
	log(message: string): void;
	/** Samples are on their way, or did not come. */
	loading(load: PadLoad): void;
}

export class PadPlayer {
	/** The pads whose samples this page has: a Rack asks again each time it is drawn. */
	private readonly loaded = new Set<string>();
	/** The pads that load now. Their notice says so: a tap in between brings no second one. */
	private loads = 0;

	constructor(private readonly deps: PadPlayerDeps) {}

	/** All at once: a hand may go to any of them first. A tap in between waits for the same download, not for a second one. */
	async load({ part, sounds, bank }: PadsAsked): Promise<void> {
		const key = JSON.stringify([part, bank, sounds]);
		if (this.loaded.has(key)) return;
		this.loaded.add(key);
		const notes = partNotes(this.deps.scheduler(), part);
		this.loads++;
		const known = await this.track(bank ?? 'the drum sounds', sounds, sounds.map((sound) => decoded(tapValue({ part, sound, bank }, notes))));
		this.loads--;
		// A sound the engine did not know yet is asked for again with the next drawing. One that failed is tried again by its tap.
		if (known.includes(false)) this.loaded.delete(key);
	}

	async tap(asked: TapAsked): Promise<void> {
		const context: AudioContext = strudelWebaudio.getAudioContext();
		const scheduler = this.deps.scheduler();
		const from = performance.now();
		try {
			const value = tapValue(asked, partNotes(scheduler, asked.part));
			const sample = decoded(value);
			if (this.loads) await sample;
			else if ((await this.track(asked.sound, [asked.sound], [sample]))[0] === undefined) return;
			if (performance.now() - from > LATE_MS) return this.deps.log(`pad: ${asked.sound} was still loading`);
			await strudelWebaudio.superdough(value, context.currentTime + context.baseLatency + AHEAD, SECONDS, scheduler?.cps);
		} catch (error) {
			this.deps.log(`pad: ${asked.sound}: ${(error as Error).message}`);
		}
	}

	private track(what: string, sounds: string[], loads: Promise<boolean>[]): Promise<(boolean | undefined)[]> {
		loads.forEach((load, i) => load.catch((error: unknown) => this.deps.log(`pad: ${sounds[i]}: ${(error as Error).message}`)));
		return trackPadLoad({ id: crypto.randomUUID(), what, sounds }, loads, (load) => this.deps.loading(load));
	}
}
