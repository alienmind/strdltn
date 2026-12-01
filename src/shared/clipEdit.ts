// The editing of a part's clips (partClips.ts) from the Arrangement and the Session, as Live edits clips: draw, move,
// resize, delete, copy and paste, duplicate, add and rename. Each gesture returns the whole new code, so the host writes
// it as one edit and one undo step (`singleEdit`). A part that is one plain string, `note("c2 eb2")`, is turned into
// clip form by its first gesture, in the same edit: its string becomes clip A, played for the whole song.
import { type AstNode as Node, parseSong } from './ast.ts';
import { chainStatements, expressionOf } from './chains.ts';
import { clipKinds, type TextEdit } from './clip.ts';
import { CLIP_KEY, fitRuns, nextKey, overwrite, parseRuns, type PartClips, partForm, placeRuns, type Run, runAt, selectorsPicking, writeRuns } from './partClips.ts';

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
	/** Ctrl+V: the clip copied from `from` (this part or another) at bar `to`. */
	| { op: 'paste'; to: number; from: { chain: number; start: number; bars: number } }
	/** A new clip with no run yet, empty or with `text`. */
	| { op: 'add'; text?: string }
	| { op: 'rename'; key: string; to: string };

/** The song after a gesture, and the clip it made or acted on; or why it was not done. */
export type ClipEditResult = { code: string; key?: string } | { refused: string };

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
function clipsName(code: string, part: string): string {
	let base = part.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
	if (!/^[A-Z_]/.test(base)) base = `P_${base}`;
	const used = (name: string) => new RegExp(`\\b${name}\\b`).test(code);
	if (!used(base)) return base;
	for (let i = 1; ; i++) {
		const name = `${base}_CLIPS${i > 1 ? i : ''}`;
		if (!used(name)) return name;
	}
}

/**
 * Part `chain`, one plain string, in clip form: `const BASS = { A: "c2 eb2" }` above the part and its string replaced
 * by `"<A@total>".pickRestart(BASS)`, which plays the same for the song's `total` bars.
 */
export function toClipForm(code: string, chain: number, total: number): ClipEditResult {
	const form = partForm(code, chain);
	if (form.form === 'clips') return { code };
	if (form.form === 'other') return { refused: form.reason };
	const name = clipsName(code, form.name);
	const quote = code[form.literal.from - 1] === '`' ? '`' : '"';
	return {
		code: apply(code, [
			{ from: form.insertAt, to: form.insertAt, insert: `const ${name} = { A: ${quote}${form.literal.text}${quote} }\n` },
			{ from: form.arg.from, to: form.arg.to, insert: `"${writeRuns([{ key: 'A', bars: Math.max(1, total) }])}".pickRestart(${name})` },
		]),
		key: 'A',
	};
}

/** The song after `gesture` on part `chain`, whose selector must last `total` bars (the song's length). */
export function clipGesture(code: string, chain: number, gesture: ClipGesture, total: number): ClipEditResult {
	const converted = toClipForm(code, chain, total);
	if ('refused' in converted) return converted;
	const form = partForm(converted.code, chain);
	if (form.form !== 'clips') return { refused: form.form === 'other' ? form.reason : 'the part could not be put in clip form' };
	if (gesture.op === 'rename') return rename(converted.code, form.clips, gesture.key, gesture.to);
	if (gesture.op === 'add') return addClip(converted.code, form.clips, gesture.text ?? '~');
	if (gesture.op === 'draw') {
		const added = addClip(converted.code, form.clips, '~');
		if ('refused' in added || !added.key) return added;
		return withRuns(added.code, chain, total, (runs) => overwrite(runs, gesture.start, Math.max(1, gesture.bars), added.key, total), added.key);
	}
	if (gesture.op === 'paste') return paste(converted.code, form.clips, gesture, total);
	const key = runAt(placeRuns(fitRuns(form.clips.runs, total)), gesture.start)?.key;
	if (gesture.op === 'delete') return withRuns(converted.code, chain, total, (runs) => overwrite(runs, gesture.start, gesture.bars, undefined, total));
	if (!key) return { refused: 'there is no clip at that bar' };
	return withRuns(converted.code, chain, total, (runs) => moved(runs, gesture, key, total), key);
}

function moved(runs: Run[], gesture: Extract<ClipGesture, { op: 'move' | 'resize' | 'duplicate' }>, key: string, total: number): Run[] {
	if (gesture.op === 'duplicate') return overwrite(runs, gesture.start + gesture.bars, gesture.bars, key, total);
	const cleared = gesture.op === 'move' && gesture.copy ? runs : overwrite(runs, gesture.start, gesture.bars, undefined, total);
	if (gesture.op === 'move') return overwrite(cleared, gesture.to, gesture.bars, key, total);
	return overwrite(cleared, gesture.newStart, Math.max(1, gesture.newBars), key, total);
}

/** The code with part `chain`'s selector written from `change(runs)`. */
function withRuns(code: string, chain: number, total: number, change: (runs: Run[]) => Run[], key?: string): ClipEditResult {
	const form = partForm(code, chain);
	if (form.form !== 'clips') return { refused: form.form === 'other' ? form.reason : 'the part is not in clip form' };
	const runs = fitRuns(form.clips.runs, total);
	const { from, to } = form.clips.selector;
	return { code: apply(code, [{ from, to, insert: writeRuns(change(runs)) }]), ...(key ? { key } : {}) };
}

function addClip(code: string, clips: PartClips, text: string): ClipEditResult {
	const key = nextKey(clips.clips.map((clip) => clip.key));
	const { at, before, after } = clips.add;
	// A clip of several lines came from a backtick string: a double-quoted string cannot hold a line break.
	const quoted = text.includes('\n') ? `\`${text}\`` : `"${text.replace(/"/g, "'")}"`;
	return { code: apply(code, [{ from: at, to: at, insert: `${before}${key}: ${quoted}${after}` }]), key };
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

/** The text of the clip that plays at bar `start` of part `chain`: a clip's string, or a plain part's string. */
function sourceClip(code: string, chain: number, start: number): { key?: string; text: string } | { refused: string } {
	const form = partForm(code, chain);
	if (form.form === 'other') return { refused: `the copied part cannot be read: ${form.reason}` };
	if (form.form === 'plain') return { text: form.literal.text };
	const key = runAt(form.clips.runs, start)?.key;
	const entry = form.clips.clips.find((clip) => clip.key === key);
	if (!key || !entry?.literal) return { refused: 'the copied clip is gone or is not a plain string' };
	return { key, text: entry.literal.text };
}

function paste(code: string, clips: PartClips, gesture: Extract<ClipGesture, { op: 'paste' }>, total: number): ClipEditResult {
	const source = sourceClip(code, gesture.from.chain, gesture.from.start);
	if ('refused' in source) return source;
	const bars = Math.max(1, gesture.from.bars);
	const own = gesture.from.chain === clips.chain ? clips.clips.find((clip) => clip.key === source.key && clip.literal?.text === source.text) : undefined;
	if (own) return withRuns(code, clips.chain, total, (runs) => overwrite(runs, gesture.to, bars, own.key, total), own.key);
	const kinds = clipKinds(code);
	const from = kinds[gesture.from.chain];
	const into = kinds[clips.chain];
	if (from && into && from !== into) return { refused: `a ${from} clip does not go into a ${into} part` };
	const same = clips.clips.find((clip) => clip.literal?.text === source.text);
	if (same) return withRuns(code, clips.chain, total, (runs) => overwrite(runs, gesture.to, bars, same.key, total), same.key);
	const added = addClip(code, clips, source.text);
	if ('refused' in added || !added.key) return added;
	return withRuns(added.code, clips.chain, total, (runs) => overwrite(runs, gesture.to, bars, added.key, total), added.key);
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
