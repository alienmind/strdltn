// Edits of whole scenes, as Live's Session has them: a scene again right after itself, a scene taken out, a scene longer or
// shorter. And the same on any bars, as the time commands of Live's Arrangement: again, elsewhere, taken out, silence put in. A song has no scenes of its own: they are the bars its parts agree on. So an edit moves the bars after the scene
// in everything that is as long as the song: the selectors and masks of the parts, the `arrange()` calls, the automation
// curves, other `<...>` strings that last the whole song (a gain by scene), `// @length` and the list of scenes. A pattern
// shorter than the song goes on looping and is left alone.
import { snippetPlace } from './knob.ts';
import { type AstNode as Node, parseSong } from './ast.ts';
import { retimeCurves, type Stretch } from './autoCode.ts';
import { miniOf } from './callSpine.ts';
import { walk } from './chainWalk.ts';
import { type ArrangementSection, LENGTH_HEADER, parseArrangement } from './controls.ts';
import { sortEdits } from './marks.ts';
import { litCode, selectorBounds } from './partClips.ts';
import { songSelectors } from './partRuns.ts';
import { fitSelector, mergeRuns, parseSelector, placeSelector, repeatRuns, resized, type Selector, type SelectorRun, writeSelector } from './runSelector.ts';
import { sceneListEdit, scenesComment, writeScenes } from './scenes.ts';
import { headerEdits, type TextEdit } from './songHeader.ts';

export type SceneEdit =
	/** Scenes `first` to `last` once more, right after them; or taken out. */
	| { op: 'duplicate'; first: number; last: number }
	| { op: 'delete'; first: number; last: number }
	/** A new scene of `bars` bars right after scene `first`, in which every part in clip form is silent. */
	| { op: 'insert'; first: number; bars: number }
	/** Scene `first` made `bars` long: longer, what plays at its end goes on; shorter, its end is cut. */
	| { op: 'length'; first: number; bars: number };

/** The same on bars of all parts, whatever scenes they are in. */
export type TimeEdit =
	/** Bars `from` to `to` once more, in front of bar `at`. */
	| { op: 'repeat'; from: number; to: number; at: number }
	/** Those bars taken out, and put in front of bar `at`. */
	| { op: 'move'; from: number; to: number; at: number }
	| { op: 'remove'; from: number; to: number }
	/** `bars` silent bars in front of bar `at`. */
	| { op: 'silence'; at: number; bars: number };

/** `counted`: how often the code still says the old length as a plain number (`t % 176`), which no edit can follow. */
export type SceneEditResult = { code: string; counted: number } | { refused: string };

/** The bars of the scenes a song without any gets. */
const FIRST_SCENE = 4;

/** The new time line, as stretches of the old one. */
interface Retime {
	op: SceneEdit['op'];
	/** The bars that are repeated, taken out, or (`from` equal to `to`) where silent bars come in or the last one is held on. */
	from: number;
	to: number;
	total: number;
	after: number;
	/** Where a repeat goes; right after itself without it. */
	at?: number;
	/** What a silent bar is in the string: `0` in a mask, else a rest. */
	silence?: string;
}

function retimeOf(edit: SceneEdit, sections: readonly ArrangementSection[]): Retime | { refused: string } {
	const first = sections[edit.first];
	const last = sections[edit.op === 'duplicate' || edit.op === 'delete' ? edit.last : edit.first];
	const total = sections.reduce((sum, section) => sum + section.cycles, 0);
	if (!first || !last || edit.first < 0) return { refused: 'the song has no such scene' };
	if (!sections.every(({ start, cycles }) => Number.isInteger(start) && Number.isInteger(cycles))) return { refused: 'the scenes are not whole bars long' };
	const end = last.start + last.cycles;
	if (edit.op === 'duplicate') return { op: 'duplicate', from: first.start, to: end, total, after: total + end - first.start };
	if (edit.op === 'delete') return end - first.start === total ? { refused: 'a song keeps one scene' } : { op: 'delete', from: first.start, to: end, total, after: total - end + first.start };
	if (!Number.isInteger(edit.bars) || edit.bars < 1) return { refused: 'a scene is a whole number of bars long' };
	if (edit.op === 'insert') return { op: 'insert', from: end, to: end, total, after: total + edit.bars };
	const cut = first.start + edit.bars;
	return edit.bars < first.cycles ? { op: 'delete', from: cut, to: end, total, after: total - end + cut } : { op: 'length', from: end, to: end, total, after: total + cut - end };
}

const stretches = ({ op, from, to, total, after, at = to }: Retime): Stretch[] => {
	if (op === 'duplicate') return [{ from: 0, to: at }, { from, to }, { from: at, to: total }];
	if (op === 'delete') return [{ from: 0, to: from }, { from: to, to: total }];
	return [{ from: 0, to: from }, { hold: after - total }, { from, to: total }];
};

/** `S4`: the first number no scene of the song has. */
function newLabel(sections: readonly ArrangementSection[]): string {
	const taken = new Set(sections.map(({ label }) => label));
	let number = sections.length + 1;
	while (taken.has(`S${number}`)) number++;
	return `S${number}`;
}

function sectionsAfter(edit: SceneEdit, sections: readonly ArrangementSection[]): ArrangementSection[] {
	const list = sections.map((section) => ({ ...section }));
	if (edit.op === 'length') list[edit.first]!.cycles = edit.bars;
	else if (edit.op === 'delete') list.splice(edit.first, edit.last - edit.first + 1);
	else if (edit.op === 'insert') list.splice(edit.first + 1, 0, { label: newLabel(list), start: 0, cycles: edit.bars });
	else list.splice(edit.last + 1, 0, ...list.slice(edit.first, edit.last + 1).map((section) => ({ ...section })));
	let start = 0;
	for (const section of list) {
		section.start = start;
		start += section.cycles;
	}
	return list;
}

/** The runs of bars `from` to `to`, cut at both ends. */
function slice(runs: readonly SelectorRun[], from: number, to: number): SelectorRun[] {
	return placeSelector(runs).flatMap(({ start, ...run }) => {
		const bars = Math.min(to, start + run.bars) - Math.max(from, start);
		return bars > 1e-9 ? [bars === run.bars ? run : resized(run, bars)] : [];
	});
}

/** `runs`, as long as the song, on the new time line. A run that goes on over the edited bars stays one run, so its clip does not start again. */
function retimed(runs: readonly SelectorRun[], { op, from, to, total, after, at: target = to, silence }: Retime): SelectorRun[] {
	if (op === 'duplicate' && target !== to) return [...slice(runs, 0, target), ...slice(runs, from, to), ...slice(runs, target, total)];
	if (op === 'insert') return [...slice(runs, 0, from), { ...(silence === undefined ? {} : { key: silence }), bars: after - total, style: '@' }, ...slice(runs, from, total)];
	const at = op === 'length' ? from - 1 : from;
	const index = placeSelector(runs).findIndex((run) => run.start <= at && run.start + run.bars >= Math.max(to, at + 1) && (op === 'length' || run.bars > to - from));
	// A clip cut at its start or at its end by a removal is one run too, only shorter.
	if (index >= 0) return runs.map((run, i) => (i === index ? resized(run, run.bars + after - total) : run));
	if (op === 'duplicate') return [...slice(runs, 0, to), ...slice(runs, from, to), ...slice(runs, to, total)];
	return [...slice(runs, 0, from), ...slice(runs, to, total)];
}

const samePlay = (a: readonly SelectorRun[], b: readonly SelectorRun[]) => {
	const plain = (runs: readonly SelectorRun[]) => JSON.stringify(mergeRuns(runs).map(({ key, bars, style }) => [key, Math.round(bars * 1000), style === '!']));
	return plain(a) === plain(b);
};

/** The runs on the new time line, or undefined when looping on plays the same. */
function changedRuns(runs: readonly SelectorRun[], retime: Retime): SelectorRun[] | undefined {
	const length = runs.reduce((sum, run) => sum + run.bars, 0);
	const next = retimed(repeatRuns(runs, retime.total), retime);
	const loops = length < retime.total && samePlay(next, repeatRuns(runs, retime.after));
	return loops ? undefined : next;
}

function selectorEdit(selector: Selector, at: { from: number; to: number }, retime: Retime): TextEdit[] {
	const next = changedRuns(selector.runs, retime);
	return next ? [{ ...at, insert: writeSelector(selector, fitSelector(mergeRuns(next), retime.after)) }] : [];
}

/** The entries of an `arrange()` with bar counts, each with the text after it, which may name it. */
function arrangeEdit(code: string, node: Node, retime: Retime): TextEdit[] {
	const args: Node[] = node.arguments ?? [];
	const runs: SelectorRun[] = [];
	for (const [index, arg] of args.entries()) {
		const bars = arg?.type === 'ArrayExpression' && arg.elements?.length === 2 ? arg.elements[0] : undefined;
		if (bars?.type !== 'Literal' || typeof bars.value !== 'number' || !(bars.value > 0)) return [];
		runs.push({ key: String(index), bars: bars.value, style: '@' });
	}
	const next = runs.length ? changedRuns(runs, retime) : undefined;
	if (!next) return [];
	const text = next.map((run, i) => {
		if (run.key === undefined) return `[${run.bars}, silence]${i === next.length - 1 ? '' : ', '}`;
		const index = Number(run.key);
		const [bars, part] = args[index].elements;
		const following = args[index + 1];
		const gap = i === next.length - 1 ? '' : following ? code.slice(args[index].end, following.start) : ', ';
		return `${code.slice(args[index].start, bars.start)}${run.bars}${code.slice(bars.end, part.start)}${code.slice(part.start, args[index].end)}${gap}`;
	});
	return [{ from: args[0].start, to: args.at(-1).end, insert: text.join('') }];
}

/** Calls whose number is a time in bars. The number of any other call, as `.penv(12)`, sets the sound. */
const BAR_CALLS = new Set(['slow', 'fast', 'early', 'late', 'ribbon', 'rib', 'linger', 'inside', 'outside', 'every', 'firstOf', 'lastOf', 'iter', 'chunk', 'compress', 'zoom']);

function countsBars(parent: Node | undefined): boolean {
	if (parent?.type !== 'CallExpression') return true;
	return BAR_CALLS.has(parent.callee?.property?.name ?? parent.callee?.name);
}

/** The edits of the parts' strings and calls, and the plain numbers that are the song's length. */
function partEdits(code: string, retime: Retime): { edits: TextEdit[]; counted: number } {
	const program: Node = parseSong(code);
	const selectors = new Map(songSelectors(code).map(({ from, mask }) => [from, mask]));
	const edits: TextEdit[] = [];
	const lists: Node[] = [];
	let counted = 0;
	walk(program, [], (node: Node, parents: Node[]) => {
		const inside = parents.some(({ type }) => type === 'ArrayExpression' || type === 'ObjectExpression');
		if (node.type === 'CallExpression' && node.callee?.type === 'Identifier' && node.callee.name === 'arrange' && !inside && !/^\s*\/\*auto /.test(code.slice(node.end, node.end + 12))) {
			lists.push(node);
			edits.push(...arrangeEdit(code, node, retime));
		}
		if (node.type === 'Literal' && node.value === retime.total && retime.total > 1 && countsBars(parents.at(-1))) counted++;
		const literal = node.type === 'Literal' || node.type === 'TemplateLiteral' ? miniOf(code, node) : undefined;
		const selector = literal && parseSelector(literal.text);
		if (!literal || !selector) return;
		const wholeSong = !inside && Math.abs(selector.runs.reduce((sum, run) => sum + run.bars, 0) - retime.total) < 1e-9;
		if (selectors.has(literal.from)) edits.push(...selectorEdit(selector, literal, selectors.get(literal.from) ? { ...retime, silence: '0' } : retime));
		// A value that follows the song, as a gain by scene, goes on in a new scene: it is no clip that could be silent.
		else if (wholeSong) edits.push(...selectorEdit(selector, literal, retime.op === 'insert' ? { ...retime, op: 'length' } : retime));
	});
	// An `arrange` inside another's entry is written with it.
	const outer = edits.filter((edit) => !edits.some((other) => other !== edit && other.from <= edit.from && edit.to <= other.to));
	return { edits: outer.map(({ from, to, insert }) => ({ from, to, insert })), counted };
}

const sameScenes = (a: readonly ArrangementSection[], b: readonly ArrangementSection[]) => a.length === b.length && a.every((one, i) => one.start === b[i]?.start && one.cycles === b[i]?.cycles && one.label === b[i]?.label);

/** Bars `from` to `to` of the scenes, a scene cut there in part. */
function cutScenes(sections: readonly ArrangementSection[], from: number, to: number): (ArrangementSection & { of: number; part: boolean })[] {
	return sections.flatMap((section, of) => {
		const cycles = Math.min(to, section.start + section.cycles) - Math.max(from, section.start);
		return cycles > 0 ? [{ ...section, cycles, of, part: cycles < section.cycles }] : [];
	});
}

/** The scenes after bars of them were put in or taken out: what is left of one scene side by side is one scene. */
function scenesAfter(edit: Exclude<TimeEdit, { op: 'move' }>, sections: readonly ArrangementSection[], total: number): ArrangementSection[] {
	const cut = (from: number, to: number) => cutScenes(sections, from, to);
	const silent = edit.op === 'silence' ? [{ label: newLabel(sections), start: 0, cycles: edit.bars, of: sections.findIndex(({ start, cycles }) => start < edit.at && edit.at < start + cycles), part: true }] : [];
	const pieces = edit.op === 'remove' ? [...cut(0, edit.from), ...cut(edit.to, total)] : [...cut(0, edit.at), ...(edit.op === 'repeat' ? cut(edit.from, edit.to) : silent), ...cut(edit.at, total)];
	const out: ArrangementSection[] = [];
	let last: (typeof pieces)[number] | undefined;
	let start = 0;
	for (const piece of pieces) {
		const before = out.at(-1);
		if (before && last && last.of === piece.of && (last.part || piece.part)) before.cycles += piece.cycles;
		else out.push({ label: piece.label, start, cycles: piece.cycles });
		start += piece.cycles;
		last = piece;
	}
	return out;
}

/** The song after a time command, or why it was not done. */
export function timeEdit(song: string, edit: TimeEdit): SceneEditResult {
	const { sections } = parseArrangement(song);
	const total = sections.reduce((sum, section) => sum + section.cycles, 0);
	const [from, to] = edit.op === 'silence' ? [edit.at, edit.at] : [edit.from, edit.to];
	const at = edit.op === 'remove' ? from : edit.at;
	const whole = [from, to, at, ...(edit.op === 'silence' ? [edit.bars] : [])].every(Number.isInteger);
	if (!whole || from < 0 || to > total || at < 0 || at > total || (edit.op === 'silence' ? edit.bars < 1 : to <= from)) return { refused: total ? 'the song has no such bars' : 'the song says nowhere how long it is' };
	if (edit.op === 'move') {
		if (at >= from && at <= to) return { code: song, counted: 0 };
		const copied = timeEdit(song, { ...edit, op: 'repeat' });
		const shift = at <= from ? to - from : 0;
		return 'refused' in copied ? copied : timeEdit(copied.code, { op: 'remove', from: from + shift, to: to + shift });
	}
	if (edit.op === 'remove' && to - from === total) return { refused: 'a song keeps one bar' };
	const change = edit.op === 'silence' ? edit.bars : edit.op === 'remove' ? from - to : to - from;
	const op = ({ silence: 'insert', remove: 'delete', repeat: 'duplicate' } as const)[edit.op];
	return write(song, { op, from, to, total, after: total + change, at }, scenesAfter(edit, sections, total));
}

/** The song after `edit`, or why its scenes cannot be edited. */
export function sceneEdit(song: string, edit: SceneEdit): SceneEditResult {
	const { sections } = parseArrangement(song);
	if (!sections.length && edit.op === 'length') return firstScenes(song, [{ label: 'S1', cycles: edit.bars }]);
	if (!sections.length && edit.op !== 'delete') return firstScenes(song);
	const retime = retimeOf(edit, sections);
	if ('refused' in retime) return retime;
	return write(song, retime, sectionsAfter(edit, sections));
}

const TWO_SCENES = [{ label: 'S1', cycles: FIRST_SCENE }, { label: 'S2', cycles: FIRST_SCENE }];

/** A song that only loops has no scenes: its loop becomes the first one. A new or a second one starts out the same. */
function firstScenes(song: string, scenes: readonly { label: string; cycles: number }[] = TWO_SCENES): SceneEditResult {
	if (!scenes.every(({ cycles }) => Number.isInteger(cycles) && cycles >= 1)) return { refused: 'a scene is a whole number of bars long' };
	let bars = 0;
	const wanted = scenes.map((scene) => ({ ...scene, start: (bars += scene.cycles) - scene.cycles }));
	const length = String(bars);
	const [header] = headerEdits(song, LENGTH_HEADER, length, `// @length ${length}\n${scenesComment(wanted)}`);
	const code = header ? song.slice(0, header.from) + header.insert + song.slice(header.to) : song;
	return sameScenes(parseArrangement(code).sections, wanted) ? { code, counted: 0 } : { refused: 'the scenes of this song are made by code: change them there' };
}

/** Under the comments that open the file, unless they stand right on a part: then they are its tags, and the first line is the place. */
function underHeader(song: string): number {
	const at = snippetPlace(song);
	return /^\r?\n/.test(song.slice(at)) ? at : 0;
}

/** Scene `index` under another name; the list of scenes is where a song keeps them. */
export function renameScene(song: string, index: number, label: string): SceneEditResult {
	const { sections } = parseArrangement(song);
	if (!sections.length) return firstScenes(song, [{ label, cycles: FIRST_SCENE }]);
	const wanted = sections.map((section, i) => (i === index ? { ...section, label } : section));
	const total = sections.reduce((sum, section) => sum + section.cycles, 0);
	const [edit] = sceneListEdit(song, total, wanted);
	const code = edit ? song.slice(0, edit.from) + edit.insert + song.slice(edit.to) : writeScenes(song, wanted, selectorBounds(litCode(song))?.at ?? underHeader(song));
	return sameScenes(parseArrangement(code).sections, wanted) ? { code, counted: 0 } : { refused: 'a scene is named with letters and digits, a capital first, and only in a song whose parts are in clips' };
}

function write(song: string, retime: Retime, wanted: readonly ArrangementSection[]): SceneEditResult {
	if (retime.after === retime.total) return { code: song, counted: 0 };
	const code = litCode(song);
	const parts = partEdits(code, retime);
	const curves = retimeCurves(code, retime.total, retime.after, stretches(retime));
	const sorted = sortEdits([...parts.edits, ...curves, ...headerEdits(code, LENGTH_HEADER, String(retime.after), '', false), ...sceneListEdit(code, retime.total, wanted)]);
	if (!sorted) return { refused: 'an automation curve overlaps a selector' };
	const after = [...sorted].sort((a, b) => b.from - a.from).reduce((text, { from, to, insert }) => text.slice(0, from) + insert + text.slice(to), song);
	if (sameScenes(parseArrangement(after).sections, wanted)) return { code: after, counted: parts.counted };
	// One `arrange()` names its sections itself, a new one too.
	const bars = (sections: readonly ArrangementSection[]) => sections.map(({ cycles }) => cycles).join();
	if (retime.op === 'insert' && bars(parseArrangement(after).sections) === bars(wanted)) return { code: after, counted: parts.counted };
	const listed = writeScenes(after, wanted, selectorBounds(after)?.at ?? 0);
	if (sameScenes(parseArrangement(listed).sections, wanted)) return { code: listed, counted: parts.counted };
	return { refused: 'the scenes of this song are made by code: change them there' };
}
