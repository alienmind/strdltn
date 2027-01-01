// Writes what the Arrangement and the Session do to clips and scenes into the song: each gesture, block of cells or scene
// is one edit (one undo step), one after the other, and the song is evaluated again if it plays.
import { type Log, notices, settings, type Song } from '#host';
import type { FromArrangement, Lane } from '../shared/arrangement';
import { laneKey } from '../shared/arrangement';
import type { ArrangementStyle } from '../shared/arrangeCut';
import { type ClipGesture, type CopiedClip, singleEdit } from '../shared/clipEdit';
import { keepScenes, MAX_SONG_LENGTH, parseArrangement } from '../shared/controls';
import { addEmptyPart } from '../shared/emptyPart';
import { CLIP_KEY } from '../shared/partClips';
import { copyPart, type CopiedPart, moveChain, movePart, type PartEdit, pastePart, removePart, renamePart } from '../shared/partMove';
import { blockGestures, partCopy, partGesture } from '../shared/partGesture';
import { renameScene, type SceneEdit, sceneEdit, type SceneEditResult, type TimeEdit, timeEdit } from '../shared/sceneEdit';
import type { BlockGesture } from '../shared/sessionBlock';
import { applyEdits } from './textEdits';

export interface ClipWriterActions {
	lanes(song: Song): Lane[];
	evaluate(song: Song): void;
	/** Says something on the page of the song, without a question. */
	notice(song: Song, text: string): void;
	/** The columns are in another order: which column of before each is now. */
	columns(song: Song, order: readonly (number | undefined)[]): void;
}

/** The slot of a clip that was copied alone. */
const ALONE = '';

const isBars = (max: number) => (value: string) => (/^\d+$/.test(value.trim()) && Number(value) >= 1 && Number(value) <= max ? undefined : `A whole number of bars, 1 to ${max}`);

export class ClipWriter {
	/** The clips of the last Ctrl+C or Ctrl+X, and the song they came from. */
	private board?: { uri: string; clips: Map<string, CopiedClip> };
	/** The part of the last cut or copy of a column; a copy of clips takes its place. */
	private partBoard?: CopiedPart;
	private last: Promise<void> = Promise.resolve();

	constructor(
		private readonly output: Log,
		private readonly actions: ClipWriterActions,
	) {}

	/**
	 * A gesture on the clips of a part, after those before it: a held Ctrl+D sends the next one before the last edit is in
	 * the text. In the same order a cut copies its clip before it deletes it. `name`: the part the page showed there.
	 */
	gesture(song: Song, chain: number, gesture: ClipGesture, name?: string, scenes?: boolean): Promise<void> {
		return this.queue(`${gesture.op} on part ${chain}`, async () => {
			const text = song.text;
			if (!this.isStill(song, chain, name)) return;
			if (gesture.op === 'copy') return this.copy(song, chain, gesture);
			if (gesture.op === 'paste' && this.partBoard) return this.writePart(song, 'paste', pastePart(text, this.partBoard, chain));
			const result = partGesture(text, chain, gesture, this.style, this.pasted(song).get(ALONE), this.shown(song, chain), scenes);
			this.output.line(`arrangement: ${gesture.op} on part ${chain}: ${'refused' in result ? result.refused : 'written'}`);
			if ('refused' in result) {
				this.actions.notice(song, `Not done: ${result.refused}`);
				return void (await applyEdits(song, result));
			}
			await this.write(song, scenes ? keepScenes(text, result.code) : result.code);
			if (result.notice) this.actions.notice(song, result.notice);
		});
	}

	/** Several cells of the Session. `keep`: what they copy is there for a later paste. */
	block(song: Song, gestures: BlockGesture[], keep = false): Promise<void> {
		return this.queue(`${gestures.length} gestures`, async () => {
			if (!gestures.every(({ chain, part }) => this.isStill(song, chain, part))) return;
			const { code, board, refused, changed } = blockGestures(song.text, gestures, this.style, this.pasted(song), (chain) => this.shown(song, chain));
			// The first clip is also there for a paste of one clip.
			if (keep) this.partBoard = undefined;
			if (keep) this.board = { uri: song.key, clips: new Map([[ALONE, [...board.values()][0]!] as const, ...board].filter(([, clip]) => clip)) };
			if (refused.length) void notices.hint(`strdltn: some cells were left as they are: ${refused.join('; ')}`, 6000);
			await this.write(song, code);
			if (changed.length) this.actions.notice(song, changed.join('. '));
		});
	}

	/** The whole part of a column, moved, cut, copied, put in, again, taken out, or a new one. */
	part(song: Song, { op, column, before = column, part, name = '', kind = 'drums' }: Extract<FromArrangement, { type: 'partEdit' }>): Promise<void> {
		return this.queue(`${op} of part ${column}`, async () => {
			const text = song.text;
			if (op !== 'paste' && !this.isStill(song, column, part)) return;
			if (op === 'new') return this.writePart(song, op, addEmptyPart(text, kind));
			if (op === 'move') return this.writePart(song, op, movePart(text, column, before));
			if (op === 'delete') return this.writePart(song, op, removePart(text, column));
			if (op === 'rename') return this.writePart(song, op, renamePart(text, column, name));
			if (op === 'paste') return this.writePart(song, op, this.partBoard ? pastePart(text, this.partBoard, before) : { refused: 'no part was copied: click the title of a column, then Ctrl+C' });
			const copied = copyPart(text, column);
			if ('refused' in copied) return this.writePart(song, op, copied);
			if (op === 'duplicate') return this.writePart(song, op, pastePart(text, copied, before));
			this.partBoard = copied;
			if (op === 'cut') return this.writePart(song, op, removePart(text, column));
		});
	}

	/** A strip of the Faders moved in front of strip `before`. That view has no line for a notice. */
	strip(song: Song, label: string, from: number, before: number): Promise<void> {
		return this.queue(`move of ${label}`, async () => {
			const result = moveChain(song.text, label, from, before);
			if ('refused' in result) void notices.hint(`strdltn: not moved: ${result.refused}`, 5000);
			await this.writePart(song, 'move', result);
		});
	}

	/** A part a control surface adds, or the one it gives another sound. */
	edit(song: Song, op: string, make: (text: string) => PartEdit): Promise<void> {
		return this.queue(op, () => this.writePart(song, op, make(song.text)));
	}

	private async writePart(song: Song, op: string, result: PartEdit): Promise<void> {
		this.output.line(`arrangement: ${op} of a part: ${'refused' in result ? result.refused : 'written'}`);
		if ('refused' in result) return this.actions.notice(song, `Not done: ${result.refused}`);
		this.actions.columns(song, result.order);
		await this.write(song, result.code);
	}

	/** Whole scenes: again, taken out, or as long as the user says. */
	async scenes(song: Song, message: Extract<FromArrangement, { type: 'sceneEdit' }>): Promise<void> {
		const { op, first, last, bars } = message;
		const { sections } = parseArrangement(song.text);
		const length = op === 'length' ? (bars ?? (await this.askBars(`Length of ${sections[first]?.label ?? 'the scene'} in bars`, sections[first]?.cycles ?? 4, MAX_SONG_LENGTH))) : 0;
		if (length === undefined) return;
		return this.moveBars(song, `${op} of scene ${first + 1}`, (text) => {
			if (op === 'rename') return renameScene(text, first, message.label ?? '');
			if (op !== 'move') return sceneEdit(text, op === 'length' ? { op, first, bars: length } : op === 'insert' ? { op, first, bars: bars ?? 4 } : ({ op, first, last } satisfies SceneEdit));
			const scenes = parseArrangement(text).sections;
			const [from, end] = [scenes[first], scenes[last]];
			return from && end ? timeEdit(text, { op, from: from.start, to: end.start + end.cycles, at: message.at ?? 0 }) : { refused: 'the song has no such scene' };
		});
	}

	/** A time command of the Arrangement, on the bars of all parts. */
	async time(song: Song, { op, from, to, at = from, bars }: Extract<FromArrangement, { type: 'timeEdit' }>): Promise<void> {
		const silent = op === 'silence' ? (bars ?? (await this.askBars('Silent bars to put in', 4, MAX_SONG_LENGTH))) : 0;
		if (silent === undefined) return;
		const edit: TimeEdit = op === 'silence' ? { op, at, bars: silent } : op === 'remove' ? { op, from, to } : { op, from, to, at };
		return this.moveBars(song, `${op} of bars`, (text) => timeEdit(text, edit));
	}

	/** An edit after which the bars of the song are others. */
	private moveBars(song: Song, what: string, edit: (text: string) => SceneEditResult): Promise<void> {
		return this.queue(what, async () => {
			const result = edit(song.text);
			if ('refused' in result) return void notices.tell(`strdltn: ${result.refused}.`);
			if (result.counted) void notices.tell('strdltn: the code also counts the old length of the song as a number. If something is out of step now, change it there.');
			await this.write(song, result.code);
		});
	}

	/** How long the clip at bar `start` plays, asked. */
	async length(song: Song, { chain, part, start, bars, max, scenes }: Extract<FromArrangement, { type: 'clipLength' }>): Promise<void> {
		const wanted = await this.askBars(`Length of the clip in bars, 1 to ${max}`, bars, max);
		if (wanted !== undefined && wanted !== bars) await this.gesture(song, chain, { op: 'resize', start, bars, newStart: start, newBars: wanted }, part, scenes);
	}

	/** Rename... in the clip's window: its new name, asked in an input box. */
	async rename(song: Song, chain: number, key: string): Promise<void> {
		const name = await notices.line({ title: `Rename clip ${key}`, value: key, problem: (value) => (CLIP_KEY.test(value) ? undefined : 'A letter, then letters and digits, no spaces') });
		if (name && name !== key) await this.gesture(song, chain, { op: 'rename', key, to: name });
	}

	private async askBars(title: string, now: number, max: number): Promise<number | undefined> {
		const answer = await notices.line({ title, value: String(now), problem: isBars(max), quick: ['1', '2', '4', '8', '16', '32'].filter((bars) => Number(bars) <= max) });
		return answer ? Number(answer) : undefined;
	}

	/** The clips the views show for a part. */
	private shown(song: Song, chain: number): Lane['clips'] | undefined {
		return this.actions.lanes(song)[chain]?.clips;
	}

	private get style(): ArrangementStyle {
		return settings.get<ArrangementStyle>('strdltn.arrangementStyle', 'arrange') === 'mask' ? 'mask' : 'arrange';
	}

	/** Whether part `chain` is still the one the page showed. */
	private isStill(song: Song, chain: number, name: string | undefined): boolean {
		if (name === undefined) return true;
		const now = this.actions.lanes(song)[chain]?.chain;
		if (laneKey(now ?? '') === laneKey(name)) return true;
		this.output.line(`arrangement: dropped: part ${chain} is now ${now}, the page showed ${name}`);
		return false;
	}

	private queue(what: string, run: () => Promise<void> | void): Promise<void> {
		this.last = this.last.then(run).catch((error: Error) => this.output.line(`arrangement: ${what}: ${error.message}`));
		return this.last;
	}

	private async write(song: Song, code: string): Promise<void> {
		if (code !== song.text && (await applyEdits(song, { edits: [singleEdit(song.text, code)] }))) this.actions.evaluate(song);
	}

	private copy(song: Song, chain: number, gesture: Extract<ClipGesture, { op: 'copy' }>): void {
		const clip = partCopy(song.text, chain, gesture);
		// A copy that failed empties the clipboard: a paste then says so, rather than putting in an older clip.
		this.partBoard = undefined;
		this.board = 'refused' in clip ? undefined : { uri: song.key, clips: new Map([[ALONE, clip]]) };
		this.output.line(`arrangement: copy on part ${chain}: ${'refused' in clip ? clip.refused : `${clip.bars} bars`}`);
		if ('refused' in clip) void notices.hint(`strdltn: ${clip.refused}`, 5000);
	}

	/** The copied clips for a paste into `song`: from another song they are only text, their part and key mean nothing here. */
	private pasted(song: Song): Map<string, CopiedClip> {
		if (!this.board || this.board.uri === song.key) return this.board?.clips ?? new Map();
		return new Map([...this.board.clips].map(([slot, { chain: _chain, key: _key, ...text }]) => [slot, text]));
	}
}
