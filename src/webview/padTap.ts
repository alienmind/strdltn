// A pad played by hand: it sounds at once, not on the next beat as a preview does, and as its part sounds. The note is a
// copy of one that the part plays in this bar (its filter, its room, its gain), with the sound of the pad. The same code
// runs where the song sounds: the song's webview, or the engine page (src/engine/).
import * as strudelWebaudio from '@strudel/webaudio';
import { type TapAsked, tapValue } from '../shared/padSound';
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

/** The sample of the note is decoded: superdough finds it in its cache. Nothing to do for a synth. */
async function decoded(value: Record<string, unknown>): Promise<void> {
	for (const want of samplesWanted([value])) {
		const data = (strudelWebaudio.getSound(want.sound) as { data?: { type?: string; samples?: unknown } } | undefined)?.data;
		if (data?.type === 'sample' && data.samples) await strudelWebaudio.getSampleBuffer(want.value, data.samples);
	}
}

export async function playTap(asked: TapAsked, scheduler: TapScheduler | undefined, log: (message: string) => void): Promise<void> {
	const context: AudioContext = strudelWebaudio.getAudioContext();
	const from = performance.now();
	try {
		const value = tapValue(asked, partNotes(scheduler, asked.part));
		await decoded(value);
		if (performance.now() - from > LATE_MS) return log(`pad: ${asked.sound} was still loading`);
		await strudelWebaudio.superdough(value, context.currentTime + context.baseLatency + AHEAD, SECONDS, scheduler?.cps);
	} catch (error) {
		log(`pad: ${asked.sound}: ${(error as Error).message}`);
	}
}
