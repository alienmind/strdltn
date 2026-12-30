// A selector string as other people write it: one `< >` alternation of steps, each a clip key, an index, a rest or a
// 0/1 of a mask, with `@n` (one step held n cycles) or `!n` (the step n times), and the whole slowed with `/N` or
// sped up with `*N`:
//
//     "<~@8 0@4 1@4 ~@8>".pickRestart([...])     "<0@6 1@6>/4".pickRestart([...])     .mask("<0!3 1 0!12>")
//
// It reads such a string as runs in bars, and writes runs back in the author's style: a run keeps `@` or `!` as it was
// written, a rest keeps `~` or `-`, `/N` stays, and the spaces and line breaks between the steps stay where they were.
// `!` and `@` differ for `pickRestart`: `A!3` starts clip A again at every bar, `A@3` plays it once over three bars, so
// the style of a run is part of what it plays. See "Clips of a part" in doc/ARCHITECTURE.md.

/** One run of the selector, in bars. `key` is the step's text (`0`, `A`, `[0,1]`, `1`); none for a rest. */
export interface SelectorRun {
	key?: string;
	bars: number;
	/** How the run was written: `@n`, `!n`, or a bare step (one step, or `@`/`!` would be added when it grows). */
	style: '@' | '!' | 'bare';
	/** Which bar of its part the run starts with, where the form can say so (arrangeCut.ts). */
	offset?: number;
	/** The part changes from bar to bar: a run cut in two goes on in its second half. */
	varies?: boolean;
}

/** `run` without its first `bars` bars. */
function later(run: SelectorRun, bars: number): SelectorRun {
	return run.varies ? { ...run, offset: (run.offset ?? 0) + bars } : run;
}

export interface Selector {
	runs: SelectorRun[];
	/** Cycles per step: 4 for `/4`, 0.5 for `*2`, else 1. */
	scale: number;
	/** The rest character the author uses. */
	rest: '~' | '-';
	/** The text before each step, inside `< >` (spaces and line breaks), and after the last step. */
	gaps: string[];
	/** What follows the `>`: `/4`, `*2` or nothing. */
	suffix: string;
}

const STEP = /^(~|-|\[[^\]]*\]|[A-Za-z0-9_#.]+)(?:([@!])(\d+(?:\.\d+)?))?$/;

/** The selector as runs, or undefined when it is not one `< >` alternation of plain steps. */
export function parseSelector(text: string): Selector | undefined {
	const match = /^(\s*)<([^<>]*)>\s*((?:[/*]\s*\d+(?:\.\d+)?)?)\s*$/.exec(text);
	if (!match) return undefined;
	const [, , body = '', suffix = ''] = match;
	const factor = /^([/*])\s*(\d+(?:\.\d+)?)$/.exec(suffix);
	const scale = factor ? (factor[1] === '/' ? Number(factor[2]) : 1 / Number(factor[2])) : 1;
	if (!(scale > 0)) return undefined;
	const pieces = body.split(/(\s+)/);
	const runs: SelectorRun[] = [];
	const gaps: string[] = [];
	let gap = '';
	for (const piece of pieces) {
		if (!piece) continue;
		if (/^\s+$/.test(piece)) {
			gap += piece;
			continue;
		}
		const step = STEP.exec(piece);
		if (!step) return undefined;
		const [, word = '', mark, count] = step;
		const n = count === undefined ? 1 : Number(count);
		if (!(n > 0)) return undefined;
		gaps.push(gap);
		gap = '';
		const rest = word === '~' || word === '-';
		runs.push({ ...(rest ? {} : { key: word }), bars: n * scale, style: mark === '@' ? '@' : mark === '!' ? '!' : 'bare' });
	}
	if (!runs.length) return undefined;
	gaps.push(gap);
	const dashes = body.split(/\s+/).filter((w) => w.startsWith('-')).length;
	const tildes = body.split(/\s+/).filter((w) => w.startsWith('~')).length;
	return { runs, scale, rest: dashes > tildes ? '-' : '~', gaps, suffix: suffix.replace(/\s+/g, '') };
}

/** The bars of all runs. */
export function selectorBars(selector: Selector): number {
	return selector.runs.reduce((sum, run) => sum + run.bars, 0);
}

/** The style a new run takes: the one most runs of the selector were written with, `@` when none says. */
export function majorityStyle(runs: readonly SelectorRun[]): '@' | '!' {
	const bang = runs.filter((r) => r.style === '!').length;
	const at = runs.filter((r) => r.style === '@').length;
	return bang > at ? '!' : '@';
}

function stepText(run: SelectorRun, selector: Selector): string {
	const word = run.key ?? selector.rest;
	const n = run.bars / selector.scale;
	const count = Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000);
	if (n === 1) return word;
	return `${word}${run.style === '!' ? '!' : '@'}${count}`;
}

/** The selector text for `runs`, in the style of `selector`: its gaps, its rest, its `/N`. */
export function writeSelector(selector: Selector, runs: readonly SelectorRun[]): string {
	const steps = runs.map((run) => stepText(run, selector));
	const gaps = selector.gaps;
	const inner = steps.map((step, i) => `${i === 0 ? (gaps[0] ?? '') : (gaps[i] ?? ' ') || ' '}${step}`).join('');
	return `<${inner}${gaps.at(-1) ?? ''}>${selector.suffix}`;
}

/** Runs with their start bar. */
export function placeSelector(runs: readonly SelectorRun[]): (SelectorRun & { start: number })[] {
	let start = 0;
	return runs.map((run) => {
		const placed = { ...run, start };
		start += run.bars;
		return placed;
	});
}

/**
 * Neighbouring rests become one rest, and neighbouring `X!n` runs of one key one `X!m`: both play the same merged. Two
 * held runs of one key stay two, as `pickRestart` starts the clip again where the second begins. A run of no bars goes.
 */
export function mergeRuns(runs: readonly SelectorRun[]): SelectorRun[] {
	const out: SelectorRun[] = [];
	for (const run of runs) {
		if (run.bars <= 1e-9) continue;
		const last = out.at(-1);
		const rests = last && last.key === undefined && run.key === undefined;
		const bangs = last && last.key === run.key && last.style === '!' && run.style === '!';
		if (last && (rests || bangs)) {
			last.bars += run.bars;
			if (last.style === 'bare') last.style = '@';
		} else out.push({ ...run });
	}
	return out;
}

/**
 * Bars `start` to `start + bars` set to `key` (a rest when none), over what was there, within `total` bars: a run cut
 * keeps its key and style on both sides. A new run takes `style`, and starts where `like` does.
 */
export function overwriteRuns(runs: readonly SelectorRun[], start: number, bars: number, key: string | undefined, total: number, style: SelectorRun['style'], like?: Pick<SelectorRun, 'offset' | 'varies'>): SelectorRun[] {
	const from = Math.max(0, Math.min(total, start));
	const to = Math.max(from, Math.min(total, start + bars));
	const out: SelectorRun[] = [];
	const placed = placeSelector(fitSelector(runs, total));
	let put = false;
	const place = () => {
		if (!put && to > from) out.push({ ...(key === undefined ? {} : { key, ...like }), bars: to - from, style: to - from === 1 ? 'bare' : style });
		put = true;
	};
	for (const run of placed) {
		const end = run.start + run.bars;
		const { start: _s, ...plain } = run;
		if (end <= from) out.push(plain);
		else if (run.start >= to) {
			place();
			out.push(plain);
		} else {
			if (run.start < from) out.push(resized(plain, from - run.start));
			place();
			if (end > to) out.push(resized(later(plain, to - run.start), end - to));
		}
	}
	place();
	return mergeRuns(out);
}

export function resized(run: SelectorRun, bars: number): SelectorRun {
	return { ...run, bars, style: run.style === 'bare' && bars !== 1 ? '@' : run.style };
}

/** The run at bar `at` cut in two there, or undefined when a run starts there already or none plays. */
export function splitRuns(runs: readonly SelectorRun[], at: number): SelectorRun[] | undefined {
	const index = placeSelector(runs).findIndex((run) => run.key !== undefined && at > run.start && at < run.start + run.bars);
	const run = runs[index];
	if (!run) return undefined;
	const left = at - (placeSelector(runs)[index]?.start ?? 0);
	return [...runs.slice(0, index), resized(run, left), resized(later(run, left), run.bars - left), ...runs.slice(index + 1)];
}

/** The runs from bar `start` to `start + bars` as one, or why they cannot be one: they must play one after the other what one run plays. */
export function joinRuns(runs: readonly SelectorRun[], start: number, bars: number): SelectorRun[] | string {
	const placed = placeSelector(runs);
	const inside = placed.filter((run) => run.start >= start && run.start + run.bars <= start + bars);
	const [first] = inside;
	if (inside.length < 2 || !first || inside.reduce((sum, run) => sum + run.bars, 0) !== bars) return 'select two or more clips that are side by side, then join them';
	if (inside.some((run) => run.key !== first.key)) return 'the clips play different things or have a gap between them: only clips that go on from each other can be joined here';
	const goesOn = inside.every((run) => !run.varies || (run.offset ?? 0) - (first.offset ?? 0) === run.start - first.start);
	if (!goesOn) return 'the second clip does not go on where the first one ends, so one clip cannot play both';
	const { start: _start, ...plain } = first;
	const at = placed.indexOf(first);
	return [...runs.slice(0, at), resized(plain, bars), ...runs.slice(at + inside.length)];
}

/** The runs cut, or padded with a rest, to `total` bars. */
export function fitSelector(runs: readonly SelectorRun[], total: number): SelectorRun[] {
	const out: SelectorRun[] = [];
	let at = 0;
	for (const run of runs) {
		if (at >= total) break;
		const bars = Math.min(run.bars, total - at);
		out.push(bars === run.bars ? { ...run } : resized(run, bars));
		at += bars;
	}
	if (at < total) out.push({ bars: total - at, style: total - at === 1 ? 'bare' : '@' });
	return out;
}

/**
 * The runs repeated until they last `total` bars, so a selector shorter than the song plays the same after an edit as
 * before it (a `< >` loops). Cut at `total`.
 */
export function repeatRuns(runs: readonly SelectorRun[], total: number): SelectorRun[] {
	const length = runs.reduce((sum, run) => sum + run.bars, 0);
	if (length <= 0 || length >= total) return fitSelector(runs, total);
	const out: SelectorRun[] = [];
	for (let at = 0; at < total; at += length) out.push(...runs.map((run) => ({ ...run })));
	return fitSelector(out, total);
}
