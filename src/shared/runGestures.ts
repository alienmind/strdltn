// The Arrangement's gestures on a part whose runs are written in another author's form (partRuns.ts, arrangeCut.ts),
// and on a part that says nowhere when it plays. Each gesture rewrites only the selector string or the entries of the
// part's `arrange`. A part with no form gets one on its first cut: an `arrange` over a `const` of the part, or a
// `.mask("<...>")` at its end, as the setting `strdltn.arrangementStyle` says. Bars count from 0.
import { arrangeForm, type ArrangeForm, constName, type ArrangementStyle, moveIntoArrange, writeArrange } from './arrangeCut.ts';
import type { AstNode as Node } from './ast.ts';
import type { ClipEditResult, ClipGesture } from './clipEdit.ts';
import { commentsAbove } from './partClips.ts';
import { maskOn, partRuns, type PartRuns } from './partRuns.ts';
import { fitSelector, majorityStyle, overwriteRuns, parseSelector, placeSelector, repeatRuns, type SelectorRun, selectorBars, writeSelector } from './runSelector.ts';

/**
 * A part in the code: its expression (a part's whole chain, or one member of its stack), and, for a first cut in the
 * arrange form, where its top-level statement starts and the name the part has in the views.
 */
export interface PartSpan {
	expression: Node;
	statement?: number;
	name?: string;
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
	const put = (list: SelectorRun[], start: number, bars: number, key: string | undefined, s: SelectorRun['style'] = style) => overwriteRuns(list, start, bars, key, total, s);
	switch (gesture.op) {
		case 'delete':
			return put(runs, gesture.start, gesture.bars, silent);
		case 'draw':
			return put(runs, gesture.start, gesture.bars, drawKey);
	}
	if (gesture.op !== 'move' && gesture.op !== 'resize' && gesture.op !== 'duplicate') return `${gesture.op} is not offered for a part in this form yet: edit it in the code`;
	const run = runAt(runs, gesture.start);
	if (!run || run.key === silent) return 'there is no clip at that bar';
	const key = run.key;
	if (gesture.op === 'duplicate') return put(runs, gesture.start + gesture.bars, gesture.bars, key, run.style);
	const cleared = gesture.op === 'move' && gesture.copy ? runs : put(runs, gesture.start, gesture.bars, silent);
	if (gesture.op === 'move') return put(cleared, gesture.to, gesture.bars, key, run.style);
	return put(cleared, gesture.newStart, gesture.newBars, key, run.style);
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
	const runs = repeatRuns(form.runs, length);
	const next = changed(runs, gesture, length, undefined, runs.find((r) => r.key !== undefined)?.key ?? form.keys[0] ?? 'silence');
	if (typeof next === 'string') return { refused: next };
	const text = writeArrange(form, next.map((run) => ({ ...run, style: '@' })));
	if (text === code.slice(form.from, form.to)) return { code };
	return { code: replace(code, form.from, form.to, text) };
}

/**
 * The first cut or insert on a part that says nowhere when it plays, in the arrange form: the part moves into a
 * `const` named after it, and its place becomes `arrange([4, bass], [4, silence], [24, bass])` over the song's
 * `total` bars.
 */
export function firstCutArrange(code: string, part: PartSpan, gesture: ClipGesture, total: number): ClipEditResult {
	if (part.statement === undefined) return { refused: 'the part is not found in the code' };
	if (gesture.op === 'draw') return { code };
	const next = changed([{ key: '1', bars: total, style: '@' }], gesture, total, undefined, '1');
	if (typeof next === 'string') return { refused: next };
	const runs = fitSelector(next, total);
	if (runs.every((r) => r.key === '1')) return { code };
	const name = constName(code, part.name ?? 'part');
	return { code: moveIntoArrange(code, part.expression, part.statement, commentsAbove(code, part.statement), name, runs) };
}

/** The gesture on part `part`: in its own form when it has one, else as its first cut in the form `style` asks. */
export function partRunGesture(code: string, part: PartSpan, gesture: ClipGesture, total: number, style: ArrangementStyle = 'arrange'): ClipEditResult {
	const form = partRuns(code, part.expression);
	if (form) return runFormGesture(code, form, gesture, total);
	const arranged = arrangeForm(code, part.expression);
	if (arranged) return arrangeFormGesture(code, arranged, gesture, total);
	return style === 'arrange' ? firstCutArrange(code, part, gesture, total) : firstCutGesture(code, part, gesture, total);
}

/** The clips a part's runs draw: every run that plays a clip (a key; for a mask, an on value). */
export function playingRuns(form: PartRuns, total: number): { key: string; start: number; bars: number }[] {
	const runs = placeSelector(repeatRuns(form.parsed.runs, Math.max(total, selectorBars(form.parsed))));
	return runs.flatMap((run) => {
		if (run.key === undefined || (form.kind === 'mask' && !maskOn(form, run.key))) return [];
		return [{ key: run.key, start: run.start, bars: run.bars }];
	});
}
