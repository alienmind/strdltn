// The editing of a part's clips (partClips.ts) from the Arrangement and the Session, as Live edits clips: draw, move,
// resize, delete, copy and paste, duplicate, add and rename. Each gesture returns the whole new code, so the host writes
// it as one edit and one undo step (`singleEdit`). A part that is one plain string, `note("c2 eb2")`, is turned into
// clip form by its first gesture, in the same edit: its string becomes a clip named after the part, played for the whole song.
import { type AstNode as Node, parseSong } from './ast.ts';
import { spine } from './callSpine.ts';
import { chainStatements, expressionOf } from './chains.ts';
import { type ClipKind, clipKinds, type TextEdit } from './clip.ts';
import { clipBars, joinBars, plays } from './clipBars.ts';
import { parseArrangement } from './controls.ts';
import { follow } from './follow.ts';
import { lcm, parseMini, period } from './mini.ts';
import { CLIP_KEY, type ClipEntry, firstClip, fitRuns, loopRuns, nextKey, overwrite, parseRuns, type PartClips, partForm, placeRuns, type Run, runAt, selectorsPicking, writeRuns } from './partClips.ts';

/** A gesture on the clips of one part. Bars count from 0, the song's first bar. */
export type ClipGesture =
	/** Double click on an empty place: a new empty clip there. */
	| { op: 'draw'; start: number; bars: number }
	| { op: 'delete'; start: number; bars: number }
	/** A drag: the clip moves to bar `to`, or (Ctrl) a copy goes there. */
	| { op: 'move'; start: number; bars: number; to: number; copy?: boolean }
	/** A drag of an edge: the clip covers `newStart` to `newStart + newBars` now. */
	| { op: 'resize'; start: number; bars: number; newStart: number; newBars: number }
	/** Ctrl+D: the same clip again right after it. */
	| { op: 'duplicate'; start: number; bars: number }
	/** Delete in the Session: the clip leaves these bars (one scene), and the song when no bar plays it any more. */
	| { op: 'clear'; key: string; start?: number; bars?: number }
	/** Ctrl+C, and Ctrl+X before its delete: the host keeps the clip at these bars, or clip `key` (`copyClip`). It writes nothing. */
	| { op: 'copy'; start: number; bars: number; key?: string }
	/** Ctrl+V: the clip the host keeps at bar `to`, for `bars` bars (as long as it was, without); without `to`, with no run yet. */
	| { op: 'paste'; to?: number; bars?: number }
	/** A new clip with no run yet, empty or with `text`. */
	| { op: 'add'; text?: string; /** `text` is code, as of `CopiedClip`. */ code?: true }
	/** `start`: a bar the clip plays, for a part whose clips have no names of their own yet. */
	/** With `start` and `bars`, the name is for these bars only: the clip that plays elsewhere too keeps its name there. */
	| { op: 'rename'; key: string; to: string; start?: number; bars?: number }
	/** The clip at these bars is played elsewhere too: here it becomes a clip of its own, the same until it is edited. */
	| { op: 'own'; start: number; bars: number }
	/** Ctrl+E: the clip that plays at bar `at` becomes two, cut there. */
	| { op: 'split'; at: number }
	/** Ctrl+J: the clips from `start` on, side by side for `bars` bars, become one. */
	| { op: 'join'; start: number; bars: number }
	/** A clip dropped on a scene: again from bar `to` on, for `newBars` bars. */
	| { op: 'place'; start: number; bars: number; to: number; newBars: number };

/**
 * A clip as Ctrl+C took it: its text and length, so a paste still works after the bars it came from changed (Ctrl+X
 * empties them). `chain` and `key` say where it came from in the same song, so a paste there reuses the key.
 */
export interface CopiedClip {
	chain?: number;
	key?: string;
	text: string;
	/** `text` is code, `stack("bd*4", "hh*8".rev())`, not the inside of a string. */
	code?: true;
	bars: number;
	kind?: ClipKind;
}

/** The song after a gesture, and the clip it made or acted on; or why it was not done. */
export type ClipEditResult = { code: string; key?: string; /** The part is written in another form now: said to the user. */ notice?: string } | { refused: string };

/** One edit that turns `before` into `after`: the text between their common start and their common end. */
export function singleEdit(before: string, after: string): TextEdit {
	let start = 0;
	const max = Math.min(before.length, after.length);
	while (start < max && before[start] === after[start]) start++;
	let end = 0;
	while (end < max - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
	return { from: start, to: before.length - end, insert: after.slice(start, after.length - end) };
}

function apply(code: string, edits: TextEdit[]): string {
	let out = code;
	for (const edit of [...edits].sort((a, b) => b.from - a.from)) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
	return out;
}

/** A name for a part's clips that the song does not use yet: `BASS`, else `BASS_CLIPS`, `BASS_CLIPS2`... */
export function clipsName(code: string, part: string): string {
	let base = part.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
	if (!/^[A-Z_]/.test(base)) base = `P_${base}`;
	const used = (name: string) => new RegExp(`\\b${name}\\b`).test(code);
	if (!used(base)) return base;
	for (let i = 1; ; i++) {
		const name = `${base}_CLIPS${i > 1 ? i : ''}`;
		if (!used(name)) return name;
	}
}

/** Calls after the string that play its bars at another speed or place, so a clip would not be heard at the bars it is drawn on. */
const TIME_CALLS = new Set(['slow', 'sparse', 'fast', 'density', 'hurry', 'early', 'late', 'cpm', 'ribbon', 'rib', 'compress', 'zoom', 'fastGap', 'fastgap']);

/** The call of part `chain` that moves its string in time, or undefined. */
function timeCall(code: string, chain: number): string | undefined {
	const statement: Node | undefined = chainStatements(code)[chain];
	const calls = statement ? spine(follow(parseSong(code), expressionOf(statement))) : undefined;
	return calls?.find((call) => TIME_CALLS.has(call.name))?.name;
}

/**
 * The bars a plain string's first run takes. A song that says its length starts again there. One with no length goes on, so
 * the run lasts until the string and the bars shown start together again: a shorter one would restart a string of 3 bars
 * after 32.
 */
function firstRunBars(code: string, text: string, total: number): number {
	if (parseArrangement(code).sections.length) return total;
	const node = parseMini(text);
	return 'error' in node ? total : lcm(total, period(node));
}

/**
 * Part `chain`, one plain string, in clip form: `const BASS = { Bass: "c2 eb2" }` above the part and its string replaced
 * by `"<Bass@total>".pickRestart(BASS)`, which plays the same for the song's `total` bars.
 */
export function toClipForm(code: string, chain: number, total: number): ClipEditResult {
	const form = partForm(code, chain);
	if (form.form === 'clips') return { code };
	if (form.form === 'other') return { refused: form.reason };
	const moved = timeCall(code, chain);
	if (moved) return { refused: `.${moved}() after the string plays its bars at another time: put it inside the string first` };
	const name = clipsName(code, form.name);
	const key = firstClip(form.name);
	const quote = code[form.literal.from - 1] === '`' ? '`' : '"';
	return {
		code: apply(code, [
			{ from: form.insertAt, to: form.insertAt, insert: `const ${name} = { ${key}: ${quote}${form.literal.text}${quote} }\n` },
			{ from: form.arg.from, to: form.arg.to, insert: `"${writeRuns([{ key, bars: Math.max(1, firstRunBars(code, form.literal.text, total)) }])}".pickRestart(${name})` },
		]),
		key,
	};
}

/**
 * The song after `gesture` on part `chain`, whose selector must last `total` bars (the song's length). `clipboard`: the
 * clip a paste puts in.
 */
export function clipGesture(code: string, chain: number, gesture: ClipGesture, total: number, clipboard?: CopiedClip): ClipEditResult {
	const problem = gestureProblem(gesture, total, clipboard);
	if (problem) return { refused: problem };
	if (gesture.op === 'copy') return { code };
	const converted = toClipForm(code, chain, total);
	if ('refused' in converted) return converted;
	const form = partForm(converted.code, chain);
	if (form.form !== 'clips') return { refused: form.form === 'other' ? form.reason : 'the part could not be put in clip form' };
	// The first conversion of a song with no length may write a run longer than the bars shown: none of it is cut off.
	if (converted.code !== code) total = Math.max(total, form.clips.total);
	if (gesture.op === 'rename') return renameAt(converted.code, form.clips, { ...gesture, key: converted.key ?? gesture.key }, total);
	if (gesture.op === 'add') return addClip(converted.code, form.clips, gesture.text ?? '~', undefined, gesture.code);
	if (gesture.op === 'draw') {
		const added = addClip(converted.code, form.clips, '~');
		if ('refused' in added || !added.key) return added;
		return withRuns(added.code, chain, total, (runs) => overwrite(runs, gesture.start, gesture.bars, added.key, total), added.key);
	}
	if (gesture.op === 'paste') return clipboard ? paste(converted.code, form.clips, gesture, clipboard, total) : { refused: 'no clip is copied' };
	if (gesture.op === 'split') return split(converted.code, form.clips, gesture.at, total);
	if (gesture.op === 'join') return join(converted.code, form.clips, gesture, total);
	if (gesture.op === 'clear') return clear(converted.code, form.clips, gesture, total);
	const key = runAt(placeRuns(fitRuns(loopRuns(form.clips.runs, total), total)), gesture.start)?.key;
	if (gesture.op === 'delete') return withRuns(converted.code, chain, total, (runs) => overwrite(runs, gesture.start, gesture.bars, undefined, total));
	if (!key) return { refused: 'there is no clip at that bar' };
	if (gesture.op === 'own') return ownClip(converted.code, form.clips, gesture, key, total);
	return withRuns(converted.code, chain, total, (runs) => moved(runs, gesture, key, total), key);
}

function moved(runs: Run[], gesture: Extract<ClipGesture, { op: 'move' | 'resize' | 'duplicate' | 'place' }>, key: string, total: number): Run[] {
	if (gesture.op === 'place') return overwrite(runs, gesture.to, gesture.newBars, key, total);
	if (gesture.op === 'duplicate') return overwrite(runs, gesture.start + gesture.bars, gesture.bars, key, total);
	const cleared = gesture.op === 'move' && gesture.copy ? runs : overwrite(runs, gesture.start, gesture.bars, undefined, total);
	if (gesture.op === 'move') return overwrite(cleared, gesture.to, gesture.bars, key, total);
	return overwrite(cleared, gesture.newStart, gesture.newBars, key, total);
}

/** The code with part `chain`'s selector written from `change(runs)`. A selector shorter than the song is written out to its end first, so the other bars play the same. */
function withRuns(code: string, chain: number, total: number, change: (runs: Run[]) => Run[], key?: string): ClipEditResult {
	const form = partForm(code, chain);
	if (form.form !== 'clips') return { refused: form.form === 'other' ? form.reason : 'the part is not in clip form' };
	const runs = fitRuns(loopRuns(form.clips.runs, total), total);
	const { from, to } = form.clips.selector;
	return { code: apply(code, [{ from, to, insert: writeRuns(change(runs)) }]), ...(key ? { key } : {}) };
}

/** Clip `key` once more under another name, played at these bars in its place: an edit of it leaves the other places as they are. */
function ownClip(code: string, clips: PartClips, { start, bars }: Extract<ClipGesture, { op: 'own' }>, key: string, total: number): ClipEditResult {
	const value = clipText(code, clips.clips.find((clip) => clip.key === key));
	if (!value) return { refused: `clip ${key} is not one plain string: copy it in the code` };
	if (!playsElsewhere(clips, key, { start, bars }, total)) return { refused: `clip ${key} plays only here: edit it, nothing else changes` };
	let number = 2;
	while (clips.clips.some((clip) => clip.key === `${key}${number}`)) number++;
	const added = addClip(code, clips, value.text, `${key}${number}`, value.code);
	return 'refused' in added ? added : withRuns(added.code, clips.chain, total, (runs) => overwrite(runs, start, bars, added.key, total), added.key);
}

/** What clip `entry` holds: the text of its string, or its code when it is strings with calls after them. */
export function clipText(code: string, entry: ClipEntry | undefined): Pick<CopiedClip, 'text' | 'code'> | undefined {
	if (entry?.literal) return { text: entry.literal.text };
	return entry?.strings && { text: code.slice(entry.strings.from, entry.strings.to), code: true };
}

/** Another name for clip `key`, at bars `start` to `start + bars` only when it plays elsewhere too: there it is a clip of its own then. */
function renameAt(code: string, clips: PartClips, { key: shown, to, start, bars }: Extract<ClipGesture, { op: 'rename' }>, total: number): ClipEditResult {
	// The view may still show the name from before the last edit: the clip that plays at these bars is the one meant.
	const key = (start === undefined ? undefined : runAt(placeRuns(fitRuns(loopRuns(clips.runs, total), total)), start)?.key) ?? shown;
	if (to === key) return { code, key };
	if (!CLIP_KEY.test(to)) return { refused: 'a clip name is a letter, then letters and digits (no spaces)' };
	if (start === undefined || bars === undefined) return rename(code, clips, key, to);
	const entryOf = (name: string) => clips.clips.find((clip) => clip.key === name);
	const value = clipText(code, entryOf(key));
	const named = clipText(code, entryOf(to));
	// The next of several cells that get the same name: the clip the first one made is theirs too.
	const same = !!value && !!named && named.text === value.text && !named.code === !value.code;
	if (entryOf(to) && !same) return { refused: `the part has another clip ${to} already` };
	if (!value || (!named && !playsElsewhere(clips, key, { start, bars }, total))) return rename(code, clips, key, to);
	const added = named ? { code, key: to } : addClip(code, clips, value.text, to, value.code);
	if ('refused' in added) return added;
	const placed = withRuns(added.code, clips.chain, total, (runs) => overwrite(runs, start, bars, to, total), to);
	if ('refused' in placed) return placed;
	const form = partForm(placed.code, clips.chain);
	const left = form.form === 'clips' ? clear(placed.code, form.clips, { op: 'clear', key }, total) : placed;
	return 'refused' in left ? left : { code: left.code, key: to };
}

/** Clip `key` plays at bars outside `start` to `start + bars` too. */
function playsElsewhere(clips: PartClips, key: string, { start, bars }: { start: number; bars: number }, total: number): boolean {
	return placeRuns(fitRuns(loopRuns(clips.runs, total), total)).some((run) => run.key === key && (run.start < start || run.start + run.bars > start + bars));
}

/** A new clip of the part, named `name` when that name is free: `text` is its string, or its code with `isCode`. */
function addClip(code: string, clips: PartClips, text: string, name?: string, isCode = false): ClipEditResult {
	const taken = clips.clips.map((clip) => clip.key);
	const key = name !== undefined && !taken.includes(name) ? name : nextKey(taken);
	const { at, before, after } = clips.add;
	// A clip of several lines came from a backtick string: a double-quoted string cannot hold a line break.
	const quoted = isCode ? text : text.includes('\n') ? `\`${text}\`` : `"${text.replace(/"/g, "'")}"`;
	const lines = clipLines(code, clips, `${key}: ${quoted}`);
	return { code: apply(code, lines ?? [{ from: at, to: at, insert: `${before}${key}: ${quoted}${after}` }]), key };
}

/** Longer than this, the clips of a part are read one to a line. */
const LIST_WIDTH = 100;

/** The edits that write a one-line list of clips with `entry` behind them as a line for each; undefined while it fits in one. */
function clipLines(code: string, clips: PartClips, entry: string): TextEdit[] | undefined {
	const { at } = clips.add;
	const [first] = clips.clips;
	const start = code.lastIndexOf('\n', at - 1) + 1;
	const width = (code.indexOf('\n', at) + 1 || code.length + 1) - 1 - start + entry.length + 2;
	if (!clips.name || !first || first.keyFrom < start || width <= LIST_WIDTH) return undefined;
	const spaces = (from: number) => /^[ \t]*/.exec(code.slice(from))?.[0].length ?? 0;
	const breaks = clips.clips.map(({ keyFrom }) => ({ from: code.slice(0, keyFrom).trimEnd().length, to: keyFrom, insert: '\n  ' }));
	return [...breaks, { from: at, to: at + spaces(at), insert: `,\n  ${entry}\n` }];
}

/** Clip `key` out of its bars, and out of the part's object when no selector that picks from it plays it any more. */
function clear(code: string, clips: PartClips, { key, start, bars }: Extract<ClipGesture, { op: 'clear' }>, total: number): ClipEditResult {
	const cleared = start === undefined || bars === undefined ? { code } : withRuns(code, clips.chain, total, (runs) => overwrite(runs, start, bars, undefined, total));
	if ('refused' in cleared) return cleared;
	const form = partForm(cleared.code, clips.chain);
	const entry = form.form === 'clips' ? form.clips.clips.find((clip) => clip.key === key) : undefined;
	const end = entry?.literal ? entry.literal.to + 1 : entry?.strings?.to;
	if (form.form !== 'clips' || !entry || end === undefined) return cleared;
	const selectors = form.clips.name ? selectorsPicking(cleared.code, form.clips.name) : [form.clips.selector];
	if (selectors.some(({ text }) => parseRuns(text)?.some((run) => run.key === key) ?? true)) return cleared;
	return { code: withoutEntry(cleared.code, entry.keyFrom, end) };
}

/** The code without the entry of an object at `from` to `to`, and without the comma and the empty line it would leave. */
function withoutEntry(code: string, from: number, to: number): string {
	const after = /^\s*,(?:[ \t]*\r?\n)?[ \t]*/.exec(code.slice(to));
	if (after) return code.slice(0, from) + code.slice(to + after[0].length);
	const before = /,\s*$/.exec(code.slice(0, from));
	return code.slice(0, before ? before.index : from) + code.slice(to);
}

function rename(code: string, clips: PartClips, key: string, to: string): ClipEditResult {
	const entry = clips.clips.find((clip) => clip.key === key);
	if (!entry) return { refused: `the part has no clip ${key}` };
	if (to === key) return { code };
	if (!CLIP_KEY.test(to)) return { refused: 'a clip name is a letter, then letters and digits (no spaces)' };
	if (clips.clips.some((clip) => clip.key === to)) return { refused: `the part has a clip ${to} already` };
	// Every part that picks from the same object follows the new name, or it would pick a key that is gone and be silent.
	const selectors = clips.name ? selectorsPicking(code, clips.name) : [clips.selector];
	const renamed = (run: Run): Run => (run.key === key ? { key: to, bars: run.bars } : run.key ? { key: run.key, bars: run.bars } : { bars: run.bars });
	const edits = selectors.flatMap((selector) => {
		const runs = parseRuns(selector.text);
		return runs ? [{ from: selector.from, to: selector.to, insert: writeRuns(runs.map(renamed)) }] : [];
	});
	return { code: apply(code, [{ from: entry.keyFrom, to: entry.keyTo, insert: to }, ...edits]), key: to };
}

/**
 * The clip that plays at bars `start` to `start + bars` of part `chain`, or its clip `wanted`, for the clipboard: a clip's
 * string, or a plain part's string.
 */
export function copyClip(code: string, chain: number, start: number, bars: number, wanted?: string): CopiedClip | { refused: string } {
	const form = partForm(code, chain);
	if (form.form === 'other') return { refused: `the part cannot be copied: ${form.reason}` };
	const kind = clipKinds(code)[chain];
	const base = { chain, bars, ...(kind ? { kind } : {}) };
	if (form.form === 'plain') return { ...base, text: form.literal.text };
	const key = wanted ?? runAt(form.clips.runs, start % Math.max(1, form.clips.total))?.key;
	const value = clipText(code, form.clips.clips.find((clip) => clip.key === key));
	return key && value ? { ...base, key, ...value } : { refused: 'there is no clip of one plain string at that bar' };
}

/** The clip of the part that plays `bars`, or a new one that does. */
function clipPlaying(code: string, chain: number, bars: string[]): ClipEditResult {
	const form = partForm(code, chain);
	if (form.form !== 'clips') return { refused: 'the part is not in clip form' };
	const found = form.clips.clips.find((clip) => plays(clipBars(clip.literal?.text ?? '') ?? [], bars));
	return found ? { code, key: found.key } : addClip(code, form.clips, joinBars(bars));
}

/** What the runs of a part play in bars `start` to `start + bars`, or the clip whose string cannot be taken apart. */
function barsOf(clips: PartClips, runs: readonly Run[], start: number, bars: number): string[] | { refused: string } {
	const out: string[] = [];
	for (const run of placeRuns(runs)) {
		const text = clips.clips.find((clip) => clip.key === run.key)?.literal?.text;
		const steps = run.key === undefined ? ['~'] : text === undefined ? undefined : clipBars(text);
		for (let bar = Math.max(start, run.start); bar < Math.min(start + bars, run.start + run.bars); bar++) {
			if (!steps) return { refused: `clip ${run.key} plays several bars in a way that cannot be cut: edit it in the code` };
			out.push(steps[(bar - run.start) % steps.length] ?? '~');
		}
	}
	return out;
}

/** The clip at bar `at` as two. `pickRestart` starts a clip again in each run, so a second half that would start inside its clip gets a clip of its own. */
function split(code: string, clips: PartClips, at: number, total: number): ClipEditResult {
	const runs = fitRuns(loopRuns(clips.runs, total), total);
	const run = placeRuns(runs).find(({ key, start, bars }) => key && at > start && at < start + bars);
	if (!run) return { refused: 'there is no clip to split at that bar' };
	const end = run.start + run.bars;
	const steps = clipBars(clips.clips.find((clip) => clip.key === run.key)?.literal?.text ?? '<');
	if (!steps) return { refused: `clip ${run.key} plays several bars in a way that cannot be cut: edit it in the code` };
	const turn = (at - run.start) % steps.length;
	const second = clipPlaying(code, clips.chain, [...steps.slice(turn), ...steps.slice(0, turn)]);
	if ('refused' in second) return second;
	const { key } = second;
	return withRuns(second.code, clips.chain, total, (list) => overwrite(list, at, end - at, key, total), key);
}

/** The clips from `start` on as one: the clip that plays the same, else a new one with the bars of each in it. */
function join(code: string, clips: PartClips, { start, bars }: Extract<ClipGesture, { op: 'join' }>, total: number): ClipEditResult {
	const runs = fitRuns(loopRuns(clips.runs, total), total);
	const inside = placeRuns(runs).filter((run) => run.key && run.start < start + bars && run.start + run.bars > start);
	if (inside.length < 2) return { refused: 'select two or more clips that are side by side, then join them' };
	const all = barsOf(clips, runs, start, bars);
	if ('refused' in all) return all;
	const one = clipPlaying(code, clips.chain, all);
	if ('refused' in one) return one;
	const { key } = one;
	return withRuns(one.code, clips.chain, total, (list) => overwrite(list, start, bars, key, total), key);
}

function paste(code: string, clips: PartClips, { to, bars = 0 }: Extract<ClipGesture, { op: 'paste' }>, clip: CopiedClip, total: number): ClipEditResult {
	const put = (into: string, key: string) => (to === undefined ? { code: into, key } : withRuns(into, clips.chain, total, (runs) => overwrite(runs, to, bars || clip.bars, key, total), key));
	const holds = (entry: ClipEntry) => {
		const value = clipText(code, entry);
		return value?.text === clip.text && !value.code === !clip.code;
	};
	const own = to !== undefined && clip.chain === clips.chain ? clips.clips.find((entry) => entry.key === clip.key && holds(entry)) : undefined;
	if (own) return put(code, own.key);
	const into = clipKinds(code)[clips.chain];
	if (clip.kind && into && clip.kind !== into) return { refused: `a ${clip.kind} clip does not go into a ${into} part` };
	const same = clips.clips.find(holds);
	if (same && to !== undefined) return put(code, same.key);
	const added = addClip(code, clips, clip.text, clip.key, clip.code);
	if ('refused' in added || !added.key) return added;
	return put(added.code, added.key);
}

const whole = (n: number) => Number.isInteger(n);

/**
 * Why a gesture from a page cannot be written, or undefined. A page sends bars it measured from pixels: a zoom of 0 gives
 * NaN, a section of 8.5 bars a half bar, and a fractional run is one `parseRuns` refuses, so the part could not be edited
 * again. Every bar count is whole, the clip acted on starts inside the song, and a clip lands only where it fits whole: a
 * run cut by the song's end would lose the clip's tail without a word.
 */
export function gestureProblem(gesture: ClipGesture, total: number, clipboard?: CopiedClip): string | undefined {
	if (!whole(total) || total < 1) return 'the song is not a whole number of bars long';
	const at = (start: number, bars: number) => (whole(start) && whole(bars) && start >= 0 && start < total && bars >= 1 ? undefined : `there is no clip of whole bars at bar ${start}`);
	const fits = (start: number, bars: number) => (whole(start) && whole(bars) && start >= 0 && bars >= 1 && start + bars <= total ? undefined : `a clip of ${bars} bars does not fit at bar ${start} of a song of ${total} bars`);
	switch (gesture.op) {
		case 'add':
		case 'rename':
			return undefined;
		case 'clear':
			return gesture.start === undefined ? undefined : at(gesture.start, gesture.bars ?? 0);
		case 'paste':
			if (!clipboard) return 'no clip is copied';
			return gesture.to === undefined ? undefined : fits(gesture.to, gesture.bars ?? clipboard.bars);
		case 'draw':
			return fits(gesture.start, gesture.bars);
		case 'move':
			return at(gesture.start, gesture.bars) ?? fits(gesture.to, gesture.bars);
		case 'resize':
			return at(gesture.start, gesture.bars) ?? fits(gesture.newStart, gesture.newBars);
		case 'duplicate':
			return at(gesture.start, gesture.bars) ?? fits(gesture.start + gesture.bars, gesture.bars);
		case 'split':
			return at(gesture.at, 1);
		case 'place':
			return at(gesture.start, gesture.bars) ?? fits(gesture.to, gesture.newBars);
		case 'delete':
		case 'join':
		case 'own':
		case 'copy':
			return at(gesture.start, gesture.bars);
	}
}

/**
 * The code that plays clip `key` of part `chain` alone and for long, for a launch from the Session of a clip with no run
 * in the selector: the song's declarations, then the part with its selector replaced by `"<KEY@1024>"`. The engine
 * evaluates it next to the song; the document is not written.
 */
export function soloClipCode(code: string, chain: number, key: string): string | undefined {
	const form = partForm(code, chain);
	if (form.form !== 'clips' || !form.clips.clips.some((clip) => clip.key === key)) return undefined;
	let program: Node;
	let statement: Node | undefined;
	try {
		program = parseSong(code);
		statement = chainStatements(code)[chain];
	} catch {
		return undefined;
	}
	if (!statement) return undefined;
	const expression = expressionOf(statement);
	const declarations = (program.body as Node[]).filter((s) => /Declaration$/.test(s.type)).map((s) => code.slice(s.start, s.end));
	const { from, to } = form.clips.selector;
	const part = `${code.slice(expression.start, from)}<${key}@1024>${code.slice(to, expression.end)}`;
	return `${declarations.join('\n')}\n${part}\n`;
}
