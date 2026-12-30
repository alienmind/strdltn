// The Arrangement's gestures on a part whose runs are written in another author's form (partRuns.ts, arrangeCut.ts),
// and on a part that says nowhere when it plays. Each gesture rewrites only the selector string or the entries of the
// part's `arrange`. A part with no form gets one on its first cut: an `arrange` over a `const` of the part, or a
// `.mask("<...>")` at its end, as the setting `strdltn.arrangementStyle` says. Bars count from 0.
import { arrangeForm, type ArrangeForm, constName, type ArrangementStyle, markVaries, moveIntoArrange, writeArrange } from './arrangeCut.ts';
import type { AstNode as Node } from './ast.ts';
import type { ClipEditResult, ClipGesture } from './clipEdit.ts';
import { CLIP_KEY, commentsAbove } from './partClips.ts';
import { maskOn, partRuns, type PartRuns } from './partRuns.ts';
import { fitSelector, joinRuns, majorityStyle, overwriteRuns, parseSelector, placeSelector, repeatRuns, type SelectorRun, selectorBars, splitRuns, writeSelector } from './runSelector.ts';
import { steady } from './steady.ts';

/**
 * A part in the code: its expression (a part's whole chain, or one member of its stack), and, for a first cut in the
 * arrange form, where its top-level statement starts and the name the part has in the views.
 */
export interface PartSpan {
	expression: Node;
	statement?: number;
	name?: string;
	/**
	 * The clips the views show for a part with no form in time: where it is heard. Its first cut starts from them, so a
	 * part that is silent for its first 32 bars is not taken for one that plays there.
	 */
	shown?: readonly { start: number; bars: number }[];
}

function replace(code: string, from: number, to: number, insert: string): string {
	return code.slice(0, from) + insert + code.slice(to);
}

/** The run at bar `bar`, with where it starts. */
function runAt(runs: readonly SelectorRun[], bar: number): (SelectorRun & { start: number }) | undefined {
	return placeSelector(runs).find((run) => bar >= run.start && bar < run.start + run.bars);
}

/** What a gesture does to the runs, for a part whose `silent` key is a rest or a mask's off value. */
function changed(runs: SelectorRun[], gesture: ClipGesture, total: number, silent: string | undefined, drawKey: string): SelectorRun[] | string {
	const style = majorityStyle(runs);
	const put = (list: SelectorRun[], start: number, bars: number, key: string | undefined, s: SelectorRun['style'] = style, like?: Pick<SelectorRun, 'offset' | 'varies'>) => overwriteRuns(list, start, bars, key, total, s, like);
	switch (gesture.op) {
		case 'split':
			return splitRuns(runs, gesture.at) ?? 'there is no clip to split at that bar';
		case 'join':
			return joinRuns(runs, gesture.start, gesture.bars);
		case 'delete':
			return put(runs, gesture.start, gesture.bars, silent);
		case 'draw':
			return put(runs, gesture.start, gesture.bars, drawKey);
	}
	if (gesture.op !== 'move' && gesture.op !== 'resize' && gesture.op !== 'duplicate' && gesture.op !== 'place') return `${gesture.op} is not offered for a part in this form yet: edit it in the code`;
	const run = runAt(runs, gesture.start);
	if (!run || run.key === silent) return 'there is no clip at that bar';
	const { key, offset, varies } = run;
	const from = { ...(offset === undefined ? {} : { offset }), ...(varies ? { varies } : {}) };
	if (gesture.op === 'duplicate') return put(runs, gesture.start + gesture.bars, gesture.bars, key, run.style, from);
	if (gesture.op === 'place') return put(runs, gesture.to, gesture.newBars, key, run.style, from);
	const cleared = gesture.op === 'move' && gesture.copy ? runs : put(runs, gesture.start, gesture.bars, silent);
	if (gesture.op === 'move') return put(cleared, gesture.to, gesture.bars, key, run.style, from);
	// The left edge uncovers what the part plays there, as in Live; before the part's first bar there is nothing.
	const moved = gesture.newStart - gesture.start;
	const cut = varies && moved ? { ...from, offset: Math.max(0, (offset ?? 0) + moved) } : from;
	return put(cleared, gesture.newStart, gesture.newBars, key, run.style, cut);
}

/**
 * The song after `gesture` on a part in another author's form. The runs are first repeated to the song's `total` bars
 * when the selector is shorter, so what plays before and after the edited bars stays the same; a selector longer than
 * the song keeps its tail.
 */
export function runFormGesture(code: string, form: PartRuns, gesture: ClipGesture, total: number): ClipEditResult {
	const length = Math.max(total, selectorBars(form.parsed));
	const runs = repeatRuns(form.parsed.runs, length);
	const silent = form.kind === 'mask' ? form.off : undefined;
	const drawKey = form.kind === 'mask' ? (form.on ?? '1') : (runs.find((r) => r.key !== undefined)?.key ?? form.keys[0] ?? '0');
	const next = changed(runs, gesture, length, silent, drawKey);
	if (typeof next === 'string') return { refused: next };
	const text = writeSelector(form.parsed, next);
	if (text === form.selector.text) return { code };
	return { code: replace(code, form.selector.from, form.selector.to, text) };
}

/**
 * The first cut or insert on a part that says nowhere when it plays: it plays for the whole song, `total` bars, so the
 * gesture is written as a mask of 1 and 0 runs at the end of the part, which loops with the song's length.
 */
export function firstCutGesture(code: string, part: PartSpan, gesture: ClipGesture, total: number): ClipEditResult {
	if (gesture.op === 'split') return { refused: 'a part cut by masks cannot be split: strdltn.arrangementStyle "arrange" can' };
	const selector = parseSelector(`<1@${total}>`);
	if (!selector) return { refused: 'the song has no length' };
	if (gesture.op === 'draw') return { code };
	const next = changed([{ key: '1', bars: total, style: '@' }], gesture, total, '0', '1');
	if (typeof next === 'string') return { refused: next };
	const runs = fitSelector(next, total);
	if (runs.every((r) => r.key === '1')) return { code };
	const end = part.expression.end;
	return { code: replace(code, end, end, `.mask("${writeSelector(selector, runs)}")`) };
}

/** The song after `gesture` on a part placed by an `arrange` of its own: its entries rewritten, nothing else. */
export function arrangeFormGesture(code: string, form: ArrangeForm, gesture: ClipGesture, total: number): ClipEditResult {
	const length = Math.max(total, form.runs.reduce((sum, run) => sum + run.bars, 0));
	const runs = markVaries(code, repeatRuns(form.runs, length));
	const next = changed(runs, gesture, length, undefined, runs.find((r) => r.key !== undefined)?.key ?? form.keys[0] ?? 'silence');
	if (typeof next === 'string') return { refused: next };
	const text = writeArrange(form, next.map((run) => ({ ...run, style: '@' })));
	if (text === code.slice(form.from, form.to)) return { code };
	return { code: replace(code, form.from, form.to, text) };
}

/**
 * The first cut or insert on a part that says nowhere when it plays, in the arrange form: the part moves into a
 * `const` named after it, and its place becomes `arrange([4, bass], [4, silence], [24, bass])` over the song's
 * `total` bars. The clips the views show are its first entries.
 */
export function firstCutArrange(code: string, part: PartSpan, gesture: ClipGesture, total: number): ClipEditResult {
	if (part.statement === undefined) return { refused: 'the part is not found in the code' };
	if (gesture.op === 'draw') return { code };
	const varies = !steady(part.expression);
	const next = changed(shownRuns(part.shown, total, varies), gesture, total, undefined, '1');
	if (typeof next === 'string') return { refused: next };
	const runs = fitSelector(next, total);
	if (gesture.op !== 'split' && !varies && runs.every((r) => r.key === '1')) return { code };
	return { code: intoArrange(code, part, part.statement, runs) };
}

function intoArrange(code: string, part: PartSpan, statement: number, runs: readonly SelectorRun[]): string {
	return moveIntoArrange(code, part.expression, statement, commentsAbove(code, statement), constName(code, part.name ?? 'part'), runs);
}

/** A part that says nowhere when it plays, placed by an `arrange` with the clips shown for it. It plays the same. */
export function placeInTime(code: string, part: PartSpan, total: number): string {
	return part.statement === undefined ? code : intoArrange(code, part, part.statement, shownRuns(part.shown, total, !steady(part.expression)));
}

/** The runs of a part with no form in time: the clips shown for it, or the whole song. */
function shownRuns(shown: PartSpan['shown'], total: number, varies: boolean): SelectorRun[] {
	const clip = (start: number, bars: number): SelectorRun => ({ key: '1', bars, style: '@', ...(varies ? { varies, offset: start } : {}) });
	const whole = shown?.length ? shown.filter(({ start, bars }) => Number.isInteger(start) && Number.isInteger(bars) && start + bars <= total) : [];
	if (!whole.length) return [clip(0, total)];
	const runs: SelectorRun[] = [];
	let at = 0;
	for (const { start, bars } of whole) {
		if (start < at) continue;
		if (start > at) runs.push({ bars: start - at, style: '@' });
		runs.push(clip(start, bars));
		at = start + bars;
	}
	return fitSelector(runs, total);
}

/**
 * The clip at bar `start` with a name of its own: `const VERSE = upper.ribbon(32, 76)` above the part, and `VERSE` in its
 * entry. Every entry that has the clip's old name gets the new one.
 */
function renameEntry(code: string, part: PartSpan, form: ArrangeForm, start: number, to: string): ClipEditResult {
	const entry = runAt(form.runs, start);
	if (!entry?.key || part.statement === undefined) return { refused: 'there is no clip at that bar' };
	if (entry.key === to) return { code };
	if (!CLIP_KEY.test(to)) return { refused: 'a clip name is a letter, then letters and digits (no spaces)' };
	if (constName(code, to) !== to) return { refused: `the song uses the name ${to} already` };
	const eol = code.includes('\r\n') ? '\r\n' : '\n';
	const at = commentsAbove(code, part.statement);
	const same = (run: SelectorRun) => run.key === entry.key && run.offset === entry.offset && run.bars === entry.bars;
	const played = writeArrange({ gap: '' }, [entry]).replace(/^\[[\d.]+, |\]$/g, '');
	const entries = writeArrange(form, form.runs.map((run) => (same(run) ? { key: to, bars: run.bars, style: run.style } : run)));
	return { code: `${code.slice(0, at)}const ${to} = ${played}${eol}${code.slice(at, form.from)}${entries}${code.slice(form.to)}`, key: to };
}

/** The gesture on part `part`: in its own form when it has one, else as its first cut in the form `style` asks. */
export function partRunGesture(code: string, part: PartSpan, gesture: ClipGesture, total: number, style: ArrangementStyle = 'arrange'): ClipEditResult {
	const form = partRuns(code, part.expression);
	if (form) return runFormGesture(code, form, gesture, total);
	const arranged = arrangeForm(code, part.expression);
	if (arranged && gesture.op === 'rename') return renameEntry(code, part, arranged, gesture.start ?? 0, gesture.to);
	if (arranged) return arrangeFormGesture(code, arranged, gesture, total);
	// A mask says when a part is heard and not which of its bars: a part that is not the same in every bar cannot be moved by one.
	return style === 'arrange' || (gesture.op !== 'delete' && !steady(part.expression)) ? firstCutArrange(code, part, gesture, total) : firstCutGesture(code, part, gesture, total);
}

/** The clips a part's runs draw: every run that plays a clip (a key; for a mask, an on value). */
export function playingRuns(form: PartRuns, total: number): { key: string; start: number; bars: number }[] {
	const runs = placeSelector(repeatRuns(form.parsed.runs, Math.max(total, selectorBars(form.parsed))));
	return runs.flatMap((run) => {
		if (run.key === undefined || (form.kind === 'mask' && !maskOn(form, run.key))) return [];
		return [{ key: run.key, start: run.start, bars: run.bars }];
	});
}
