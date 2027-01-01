// The clip under the hand at a control surface: the one it made, the one it launched, or the one that plays. New, Duplicate and
// Capture of a Push write it, the keys play into it and a take records it. What they write is in
// src/shared/controlSurface/clipButtons.ts.
import { notices, settings, type Song } from '#host';
import type { ArrangementStyle } from '../shared/arrangeCut';
import { addedClip, clipOfPart, emptyClip, launchedCycle } from '../shared/controlSurface/clipButtons';
import type { ClipButton, PlainButton } from '../shared/controlSurface/model';
import { NOTE_STEPS, noteSteps, toggleNote } from '../shared/controlSurface/noteSteps';
import type { SurfaceSteps } from '../shared/controlSurface/notePads';
import type { RackView } from '../shared/devices';
import { songParts } from '../shared/songParts';
import { MAX_LENGTH } from '../shared/stepRows';
import type { ClipSpot } from './handTab';
import type { Parts } from './parts';

type HandPart = Pick<RackView, 'chain' | 'name' | 'drums'>;

const placeOf = (song: Song, part: string) => `${song.key}#${part}`;

export class SurfaceClips {
	/** Of a new clip, in bars. */
	bars = 1;
	/** The clip a button made, by song and part, until another one is launched. */
	private readonly chosen = new Map<string, string>();
	/** How long the rows of a new drum clip are, in bars. */
	private readonly rowBars = new Map<string, number>();
	private read?: { song: Song; key: string; steps: SurfaceSteps | undefined };

	constructor(private readonly p: Pick<Parts, 'arrangement' | 'clips' | 'mixer' | 'padTaps' | 'rack'>) {}

	private columnOf(song: Song, chain: number): number {
		return songParts(song.text).findIndex((part) => part.chain === chain);
	}

	/** The clip of a part that plays because a hand launched it. */
	launched(song: Song, chain: number): ClipSpot | undefined {
		if (song !== this.p.mixer.front()) return undefined;
		const session = this.p.arrangement.session();
		const column = this.columnOf(song, chain);
		const launch = session?.launches.get(column);
		if (launch?.clip === undefined) return undefined;
		return { clip: launch.clip, from: launch.at, at: launchedCycle(song.text, chain, launch.clip, session?.launchRows.get(column)) };
	}

	/** The clip the hand is on. Undefined: none of its own, so the one that plays. */
	spot(song: Song, { chain, name }: HandPart): ClipSpot | undefined {
		const launched = this.launched(song, chain);
		const clip = this.chosen.get(placeOf(song, name));
		return clip === undefined || clip === launched?.clip ? launched : { clip, from: 0, at: 0 };
	}

	/** Another clip was launched, or the whole song: what plays is the clip of the hand again. */
	release(part?: string): void {
		const song = this.p.mixer.front();
		for (const place of [...this.chosen.keys()]) {
			if (!song || (part !== undefined && place !== placeOf(song, part))) continue;
			this.chosen.delete(place);
			const chain = songParts(song.text).find(({ name }) => placeOf(song, name) === place)?.chain;
			if (chain !== undefined) void this.p.rack.handle({ type: 'rackClip', chain });
		}
	}

	press(what: ClipButton, song: Song, part: HandPart): void {
		if (what === 'capture') return void this.capture(song, part);
		void this.add(what, song, part);
	}

	private async add(what: 'new' | 'duplicate', song: Song, part: HandPart): Promise<void> {
		const column = this.columnOf(song, part.chain);
		if (songParts(song.text)[column]?.member !== undefined) return this.say('a member of a stack has no clips of its own');
		const style = settings.get<ArrangementStyle>('strdltn.arrangementStyle', 'arrange') === 'mask' ? 'mask' : 'arrange';
		const kind = part.drums ? 'drums' : 'melody';
		const source = this.clipNow(song, part);
		let key: string | undefined;
		await this.p.arrangement.writer.edit(song, what, (text) => {
			const clip = what === 'new' ? { text: emptyClip(kind, this.bars) } : clipOfPart(text, part.chain, source);
			if ('refused' in clip) return clip;
			const added = addedClip(text, column, clip, style);
			if (!('refused' in added)) key = added.key;
			return added;
		});
		if (key === undefined) return;
		this.chosen.set(placeOf(song, part.name), key);
		if (what === 'new' && kind === 'drums' && this.bars > 1) this.rowBars.set(`${placeOf(song, part.name)}#${key}`, this.bars);
		await this.p.rack.handle({ type: 'rackClip', clip: key, chain: part.chain });
		if (this.p.arrangement.session()?.playing) this.p.arrangement.receive({ type: 'launchClip', chain: column, clip: key });
		else this.say(`clip ${key} is ready. Its pad in the Session plays it`);
	}

	private clipNow(song: Song, part: HandPart): string | undefined {
		return this.spot(song, part)?.clip ?? part.drums?.sequence.clip ?? this.p.clips.playingClip(song, part.chain);
	}

	/** The steps a new row of a clip gets; undefined: a bar, as the Sequence makes it. */
	rowLength(song: Song, { name, drums }: HandPart): number | undefined {
		const bars = this.rowBars.get(`${placeOf(song, name)}#${drums?.sequence.clip}`);
		return bars && drums ? Math.min(MAX_LENGTH, bars * drums.sequence.steps) : undefined;
	}

	// ---- what was played

	key(song: Song, part: HandPart, pitch: number, on: boolean): void {
		const tab = this.p.clips.handTab(song, part.chain, this.spot(song, part));
		if (tab) void this.p.clips.hand.handle(tab, { type: 'note', pitch, on });
	}

	record(song: Song, part: HandPart): void {
		this.p.clips.armPart(song, part.chain, this.spot(song, part));
	}

	private async capture(song: Song, part: HandPart): Promise<void> {
		const { chain, drums } = part;
		if (drums) return this.p.padTaps.capture(song, chain, drums.sequence.clip);
		const tab = this.p.clips.handTab(song, chain, this.spot(song, part));
		if (tab) await this.p.clips.hand.handle(tab, { type: 'capture' });
	}

	/** The notes of one pitch in the clip of the hand, as steps. Read again when the code or the clip is another. */
	keySteps(song: Song, part: HandPart, pitch: number): SurfaceSteps | undefined {
		const spot = this.spot(song, part);
		const key = [song.version, part.chain, pitch, spot?.clip, spot?.from].join('/');
		if (this.read?.song === song && this.read.key === key) return this.read.steps;
		const tab = this.p.clips.handTab(song, part.chain, spot);
		const notes = tab && this.p.clips.hand.notesAt(tab, pitch);
		const steps = notes && { sound: `${pitch}`, hits: noteSteps(notes.notes, notes.pitch, notes.cycles), rate: NOTE_STEPS, ...(spot ? { from: spot.from - spot.at } : {}) };
		this.read = { song, key, steps };
		return steps;
	}

	keyStep(song: Song, part: HandPart, pitch: number, step: number): void {
		const tab = this.p.clips.handTab(song, part.chain, this.spot(song, part));
		if (tab) void this.p.clips.hand.changeNotes(tab, pitch, (notes, row) => toggleNote(notes, row, step)).then((problem) => problem && this.say(problem));
	}

	lit(song: Song | undefined, part: HandPart | undefined): Partial<Record<PlainButton, boolean>> {
		const taps = song && part && (part.drums ? this.p.padTaps.waiting(song, part.chain) : this.p.clips.hand.waiting(song, part.chain));
		return { length: this.bars > 1, capture: !!taps };
	}

	private say(text: string): void {
		void notices.hint(`strdltn: ${text}`, 5000);
	}
}
