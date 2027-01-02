// The pads of a drum part, played by hand in the Devices view, in the clip window or on a control surface. A tap sounds at
// once. A take armed on the part records it; else it is remembered here, and `capture` writes the last bar of what was
// tapped into the part. What counts as that bar is in src/shared/padTaps.ts.
import { notices, type Song } from '#host';
import { laneKey } from '../shared/arrangement';
import { readChains } from '../shared/chains';
import { readClipSource } from '../shared/clip';
import type { PadsAsked, TapAsked } from '../shared/padSound';
import { addHits, type PadTap, tappedHits } from '../shared/padTaps';
import { drumPartEdits, readPartDrums } from '../shared/rack/drums';
import { rackCps } from '../shared/rack/songFacts';
import { setSteps } from '../shared/steps';
import { engineLabel } from './clips';

/** More than a bar of the fastest hands. */
const KEPT = 256;

export interface PadTapsHost {
	/** The song's engine plays the sound now. False: none is ready. */
	sound(document: Song, asked: TapAsked): boolean;
	/** The song's engine gets the samples of these pads. Without an engine yet the first tap of each loads its own. */
	load(document: Song, asked: PadsAsked): void;
	/** The song's cycle heard at `at`, and its cycles a second. Undefined while it is stopped. */
	heard(document: Song, at: number): { cycle: number; cps: number } | undefined;
	/** The take armed on the part takes the tap. False: none is armed there. */
	record(document: Song, chain: number, sound: string, at: number): boolean;
	evaluate(document: Song): void;
	/** A part has taps to write, or has none any more. */
	changed(document: Song): void;
}

export class PadTaps {
	private readonly taps = new WeakMap<Song, Map<string, PadTap[]>>();

	constructor(private readonly host: PadTapsHost) {}

	tap(document: Song, chain: number, sound: string, velocity?: number): void {
		const at = Date.now();
		const part = this.strike(document, chain, sound, velocity);
		if (!part) return;
		if (this.host.record(document, chain, sound, at)) return;
		const songTaps = this.taps.get(document) ?? new Map<string, PadTap[]>();
		this.taps.set(document, songTaps);
		const before = songTaps.get(part.key) ?? [];
		const cycle = this.host.heard(document, at)?.cycle;
		songTaps.set(part.key, [...before, { sound, at, ...(velocity === undefined ? {} : { velocity }), ...(cycle === undefined ? {} : { cycle }) }].slice(-KEPT));
		if (!before.length) this.host.changed(document);
	}

	/** A pad that is heard and not remembered. */
	strike(document: Song, chain: number, sound: string, velocity?: number): ReturnType<PadTaps['part']> {
		const part = this.part(document, chain);
		const bank = readClipSource(document.text, chain)?.bank;
		if (part) this.play(document, { part: part.label, sound, ...(bank ? { bank } : {}), ...(velocity === undefined ? {} : { velocity }) });
		return part;
	}

	/** Only the sound: of a pad, or of a key of a melody part. */
	play(document: Song, asked: TapAsked): void {
		if (!this.host.sound(document, asked)) void notices.hint('strdltn: the song is still loading', 3000);
	}

	/** The pads of a part are on screen. */
	load(document: Song, chain: number, sounds: string[]): void {
		const part = this.part(document, chain);
		const bank = readClipSource(document.text, chain)?.bank;
		if (part && sounds.length) this.host.load(document, { part: part.label, sounds, ...(bank ? { bank } : {}) });
	}

	/** So are the keys of a melody part. */
	loadKeys(document: Song, asked: PadsAsked): void {
		this.host.load(document, asked);
	}

	/** The part has taps that are not written. */
	waiting(document: Song, chain: number): boolean {
		const part = this.part(document, chain);
		return !!part && !!this.taps.get(document)?.get(part.key)?.length;
	}

	/** The last bar tapped goes into the part, or into clip `clip` of it, as one edit. `steps`: the grid the hand sees. */
	async capture(document: Song, chain: number, clip?: string, steps?: number): Promise<void> {
		const part = this.part(document, chain);
		const taps = (part && this.taps.get(document)?.get(part.key)) ?? [];
		if (!part || !taps.length) return void notices.hint('strdltn: nothing tapped yet. Tap the pads, then click here to keep it', 5000);
		const text = document.text;
		const source = readClipSource(text, chain, clip);
		const read = source?.kind === 'drums' ? readPartDrums(text, source) : { error: 'this part plays no drums' };
		if (!source || 'error' in read) return void notices.hint(`strdltn: not written: ${'error' in read ? read.error : 'the part is gone'}`, 5000);
		const drums = steps && steps > read.steps ? setSteps(read, steps) : read;
		const hits = tappedHits(taps, { steps: drums.steps, cps: part.cps });
		const edits = drumPartEdits(text, source, addHits(drums, hits));
		if ('refused' in edits) return void notices.hint(`strdltn: not written: ${edits.refused}`, 5000);
		if (edits.edits.length && !(await document.edit(edits.edits))) return void notices.hint('strdltn: not written: the song did not take the edit', 5000);
		this.taps.get(document)?.delete(part.key);
		this.host.evaluate(document);
		this.host.changed(document);
		void notices.hint(`strdltn: ${hits.length} hit${hits.length === 1 ? '' : 's'} written to ${part.name}`, 4000);
	}

	/** The part as its taps are kept: a mute or a solo changes its label and not its key. */
	private part(document: Song, chain: number): { key: string; label: string; name: string; cps: number } | undefined {
		const model = readChains(document.text);
		const part = 'error' in model ? undefined : model.chains[chain];
		if ('error' in model || !part) return undefined;
		return { key: part.label ? laneKey(part.label) : part.name, label: engineLabel(model.chains, chain), name: part.name, cps: rackCps(model.tempo, this.host.heard(document, Date.now())?.cps) };
	}
}
