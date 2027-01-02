// What a hand plays in the clip window: the pads of a drum part, the keys of a melody part, the red arrow that keeps what was
// played, and the sound the keys play. The pads are padTaps.ts, which other views play too; the keys are kept here.
// See "Keys played by hand" in doc/ARCHITECTURE.md.
import { notices, type Song } from '#host';
import { laneKey } from '../shared/arrangement';
import type { CatalogItem } from '../shared/catalog';
import { readChains } from '../shared/chains';
import type { ClipSource, TextEdit } from '../shared/clip';
import type { ClipModel, FromClip } from '../shared/clipView';
import { type KeyTap, playedNotes, released } from '../shared/keyTaps';
import { KEY_VELOCITY } from '../shared/midiRecord';
import { isPlainSound, melodySounds, partSoundEdits, readPartSound } from '../shared/partSound';
import type { RollNote } from '../shared/pianoroll';
import { rackCps } from '../shared/rack/songFacts';
import type { ClipRecorder } from './clipRecorder';
import type { ClipTab } from './clipTab';
import { engineLabel } from './clips';
import type { PadTaps } from './padTaps';

/** More than the fastest hands play in the bars a clip shows. */
const KEPT = 512;

const OF_HAND = ['tap', 'loadPads', 'note', 'loadKeys', 'capture', 'pickSound'] as const;
type HandMessage = Extract<FromClip, { type: (typeof OF_HAND)[number] }>;

export const isOfHand = (message: FromClip): message is HandMessage => (OF_HAND as readonly string[]).includes(message.type);

export interface ClipHandHost {
	readonly recorder: ClipRecorder;
	pads(): PadTaps;
	catalog(): readonly CatalogItem[];
	find(tab: ClipTab, text: string): { chain: number; source: ClipSource } | undefined;
	cyclesOf(tab: ClipTab, source: ClipSource): number;
	/** The song's cycle heard at `at`, and its cycles a second. Undefined while it is stopped. */
	heard(document: Song, at: number): { cycle: number; cps: number } | undefined;
	/** Writes edits of the text as it is when their turn comes. */
	edit(tab: ClipTab, make: (text: string) => { edits: TextEdit[] } | { refused: string }): Promise<unknown>;
	/** The keys have something to write, or have nothing any more. */
	changed(document: Song): void;
}

export class ClipHand {
	private readonly played = new WeakMap<Song, Map<string, KeyTap[]>>();
	private changing: Promise<unknown> = Promise.resolve();

	constructor(private readonly host: ClipHandHost) {}

	async handle(tab: ClipTab, message: HandMessage): Promise<void> {
		const found = this.host.find(tab, tab.document.text);
		if (!found) return;
		const { chain, source } = found;
		const pads = this.host.pads();
		switch (message.type) {
			case 'tap':
				return pads.tap(tab.document, chain, message.sound);
			case 'loadPads':
				return pads.load(tab.document, chain, message.sounds);
			case 'note':
				return this.note(tab, chain, source, message);
			case 'loadKeys':
				return pads.loadKeys(tab.document, { part: this.label(tab.document, chain), sounds: [this.soundOf(tab.document, source)], notes: message.pitches });
			case 'capture':
				if (source.kind === 'drums') return pads.capture(tab.document, chain, tab.clip, tab.steps);
				return this.capture(tab, source, message.snap ?? 16);
			case 'pickSound':
				return this.pickSound(tab, source);
		}
	}

	/** What the clip's model says of the hand. */
	facts(tab: ClipTab, source: ClipSource, text: string): Pick<ClipModel, 'sound' | 'tapped'> {
		const { name, reason } = readPartSound(text, source);
		return { sound: { ...(name ? { name } : {}), ...(reason ? { fixed: reason } : {}) }, tapped: this.tapsOf(tab).length > 0 };
	}

	/** The notes of the clip, for the steps of one of them on a control surface. */
	notesAt(tab: ClipTab, pitch: number): { notes: RollNote[]; pitch: number; cycles: number } | undefined {
		const now = this.host.recorder.notesOf(tab, pitch);
		return 'error' in now ? undefined : now;
	}

	/** One after the other: each is worked out from the code the one before left. */
	changeNotes(tab: ClipTab, pitch: number, change: (notes: RollNote[], row: number) => RollNote[]): Promise<string | undefined> {
		const done = this.changing.then(() => this.host.recorder.changeNotes(tab, pitch, change));
		this.changing = done;
		return done;
	}

	/** Keys of the part were played that are not written. */
	waiting(document: Song, chain: number): boolean {
		return !!this.played.get(document)?.get(laneKey(this.label(document, chain)))?.length;
	}

	private label(document: Song, chain: number): string {
		const model = readChains(document.text);
		return 'error' in model ? '' : engineLabel(model.chains, chain);
	}

	/** Nothing for a pattern of sounds: then the engine takes the one a note of the part has. */
	private soundOf(document: Song, source: ClipSource): string {
		const { name, reason } = readPartSound(document.text, source);
		return isPlainSound(name) ? name : name || reason ? '' : 'triangle';
	}

	private tapsOf(tab: ClipTab): KeyTap[] {
		return this.played.get(tab.document)?.get(laneKey(tab.label)) ?? [];
	}

	private keep(tab: ClipTab, taps: KeyTap[]): void {
		const before = this.tapsOf(tab).length;
		const parts = this.played.get(tab.document) ?? new Map<string, KeyTap[]>();
		this.played.set(tab.document, parts);
		parts.set(laneKey(tab.label), taps.slice(-KEPT));
		if (!before !== !taps.length) this.host.changed(tab.document);
	}

	/** A key of the part, heard and not kept. */
	sound(document: Song, chain: number, source: ClipSource, note: number, velocity?: number): void {
		this.host.pads().play(document, { part: this.label(document, chain), sound: this.soundOf(document, source), note, ...(velocity === undefined ? {} : { velocity }) });
	}

	private note(tab: ClipTab, chain: number, source: ClipSource, { pitch, on, velocity, heard: only }: Extract<HandMessage, { type: 'note' }>): void {
		const at = Date.now();
		if (on) this.sound(tab.document, chain, source, pitch, velocity);
		const hard = velocity === undefined ? undefined : Math.round(velocity * 127);
		if (only) return;
		if (tab.recording) return this.host.recorder.take(tab, pitch, on ? (hard ?? KEY_VELOCITY) : 0, on, at);
		const cycle = this.host.heard(tab.document, at)?.cycle;
		const taps = this.tapsOf(tab);
		if (on) this.keep(tab, [...taps, { pitch, at, ...(hard === undefined ? {} : { velocity: hard }), ...(cycle === undefined ? {} : { cycle }) }]);
		else if (taps.length) this.keep(tab, released(taps, pitch, at, cycle));
	}

	forget(tab: ClipTab): void {
		this.keep(tab, []);
	}

	/** The notes that were let go go into the clip, one lot after the other. Those still held wait. Gives back why they did not. */
	keepPlayed(tab: ClipTab, snap: number): Promise<string | undefined> {
		const done = this.changing.then(async () => {
			const found = this.host.find(tab, tab.document.text);
			const cps = this.host.heard(tab.document, Date.now())?.cps;
			const taps = this.tapsOf(tab).filter(({ off, cycle }) => off !== undefined && cycle !== undefined);
			if (!found || cps === undefined || !taps.length) return undefined;
			this.keep(tab, this.tapsOf(tab).filter((tap) => !taps.includes(tap)));
			return this.host.recorder.addPlayed(tab, playedNotes(taps, { from: tab.from, cycles: this.host.cyclesOf(tab, found.source), snap, cps }));
		});
		this.changing = done;
		return done;
	}

	/** The last bars played go into the clip, as one edit. */
	private async capture(tab: ClipTab, source: ClipSource, snap: number): Promise<void> {
		const { document } = tab;
		const taps = this.tapsOf(tab);
		if (!taps.length) return void notices.hint('strdltn: nothing played yet. Play the keys, then click here to keep it', 5000);
		const model = readChains(document.text);
		const cps = rackCps('error' in model ? undefined : model.tempo, this.host.heard(document, Date.now())?.cps);
		const notes = playedNotes(taps, { from: tab.from, cycles: this.host.cyclesOf(tab, source), snap, cps });
		const problem = await this.host.recorder.addPlayed(tab, notes);
		if (problem) return void notices.hint(`strdltn: not written: ${problem}`, 5000);
		this.keep(tab, []);
		void notices.hint(`strdltn: ${notes.length} note${notes.length === 1 ? '' : 's'} written to ${source.name}`, 4000);
	}

	private async pickSound(tab: ClipTab, source: ClipSource): Promise<void> {
		const { name, reason } = readPartSound(tab.document.text, source);
		if (reason) return void notices.hint(`strdltn: ${reason}`, 5000);
		const sounds = melodySounds(this.host.catalog());
		if (!sounds.length) return void notices.hint('strdltn: the sounds are still loading', 3000);
		const choices = sounds.map(({ sound = '', group }) => ({ label: sound, description: sound === name ? `${group}, now` : group }));
		const picked = await notices.pick(choices, { title: `Sound of ${source.name}`, hint: 'Synths, wavetables, the piano and soundfonts' });
		if (!picked || picked.label === name) return;
		await this.host.edit(tab, (text) => {
			const found = this.host.find(tab, text);
			return found ? partSoundEdits(readPartSound(text, found.source), picked.label) : { refused: 'the part is gone from the code' };
		});
	}
}
