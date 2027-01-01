// Music Controls: Play, Stop, Record, Render, Beat-Synced Transport HUD, Arrangement bar,
// Tap Tempo, BPM drag, and MIDI map mode. Both sides import this file.
import { type AstNode as AnyNode, parseSong } from './ast.ts';
import { isPartArrange } from './arrangeCut.ts';
import { isReference, walk } from './chainWalk.ts';
import type { Quantize } from './quantize.ts';
import type { SongScaleView } from './songScale.ts';
import { selectorBounds } from './partClips.ts';
import { listedScenes, writeScenes } from './scenes.ts';

/** `renderMidi`: the whole song to a .mid file next to it. */
export const TRANSPORT_ACTIONS = ['play', 'stop', 'record', 'render', 'renderMidi', 'undo', 'redo'] as const;
export type TransportAction = (typeof TRANSPORT_ACTIONS)[number];

/** A page's transport action is checked: the host runs one it has no engine for as the command `strdltn.<action>`. */
export function isTransportAction(value: unknown): value is TransportAction {
	return (TRANSPORT_ACTIONS as readonly unknown[]).includes(value);
}

/** Strudel's tempo when a song sets none: 0.5 cycles a second (cyclist.mjs of @strudel/core 1.2.6), 4 beats a cycle. */
export const DEFAULT_BPM = 120;

export interface ArrangementSection {
	label: string;
	start: number;
	cycles: number;
}

export interface ClockSnapshot {
	/** Scheduler cycle (`scheduler.now()`). */
	cycle: number;
	/** Cycles per second (`scheduler.cps`). */
	cps: number;
	/** Wall-clock timestamp (`Date.now()`) when this snapshot was sampled. */
	at: number;
	/** The cycle a change that waits for the song's launch quantization lands on: the countdown counts to it. */
	lands?: number;
}

export interface ControlsState {
	/** The file name of the song, or undefined before any song was in front. */
	song?: string;
	/** True once the song's code has been read: before, there is nothing to set a tempo on. */
	known: boolean;
	/** The song's `setcpm()` or `setcps()`; undefined when it has none (Strudel's default plays). `bpm` undefined: not a plain number. */
	tempo?: { bpm?: number };
	playing: boolean;
	/** True when the active song has a parse or evaluation error. */
	error?: boolean;
	/** Record is on: what plays goes to a .wav and .mp3 next to the song. */
	recording?: boolean;
	/** A render of the whole song is being made, offline. */
	rendering?: boolean;
	/** Whether the active song has edits to undo or redo. */
	canUndo?: boolean;
	canRedo?: boolean;
	/** Live scheduler clock snapshot for 60fps BAR / BEAT interpolation while playing. */
	clock?: ClockSnapshot;
	/** Total cycle length from `arrange(...)` or `// @length <N>`. */
	lengthCycles?: number;
	/** Why the Bars field cannot set the length: the song's `arrange()` says it. Undefined when the field may write it. */
	lengthFixed?: string;
	/** MIDI map mode is on: a click on a knob of a Rack or a fader maps it to a knob of a MIDI controller. */
	midiMap?: boolean;
	/** A recording into a clip adds to what is there instead of replacing it. */
	overdub?: boolean;
	/** The input a recording into a clip takes: `all`, `keys` (the computer keyboard) or a port's name; and the ports. */
	recordInput?: string;
	recordInputs?: string[];
	/** A clip armed for recording, and how far: `$bass: count-in`. */
	armed?: string;
	/** Record Automation is armed; a lane of the song was turned off by a move by hand (Re-enable lights). */
	automation?: { armed: boolean; overridden: boolean };
	/** The song's scale, `const SCALE = "..."`, and how many literal scales equal it. */
	scale?: SongScaleView;
	/** The song's launch quantization, `// @quantize` (1 Bar without it). */
	quantize?: Quantize;
}

export type FromControls =
	/** Play, Stop, Record (on and off), Render, Undo, Redo. */
	| { type: 'transport'; action: TransportAction }
	/** The BPM box: a number writes `setcpm(<bpm>/4)`, none (a double click) takes it out. */
	| { type: 'tempo'; bpm?: number }
	| MachineControl
	/** Record Automation on or off; Re-enable Automation of the song in front. */
	| { type: 'automation'; action: 'record' | 'reenable' }
	/** The scale control: `set` writes `const SCALE = "<value>"`; `follow` writes `.scale(SCALE)` for each literal scale, or for those equal to `only`. */
	| { type: 'songScale'; action: 'set'; value: string }
	| { type: 'songScale'; action: 'follow'; only?: string }
	/** The Bars field: the song made `bars` long (songLength.ts). */
	| { type: 'length'; bars: number }
	/** The Quantization menu: `// @quantize <value>` written (src/shared/quantize.ts). */
	| { type: 'quantize'; value: Quantize };

/** `// @length 96`, the header line that gives a song without `arrange()` its length in bars. */
export const LENGTH_HEADER = /^\s*\/\/\s*@length\s+(\d+(?:\.\d+)?)\s*$/m;

/** The longest song the Bars field writes, so a slip of the keyboard does not write a selector of a million bars. */
export const MAX_SONG_LENGTH = 9999;

/** What the Bars field says when the song's `arrange()` sets the length. */
export const ARRANGED_LENGTH = 'The length is set by the arrangement in the code (arrange() and its bar counts): change it there';

/** Converts a 0-based cycle number into 1-based `{ bar, beat }` (4 beats per cycle). */
export function cycleToBarBeat(cycle: number): { bar: number; beat: number } {
	const safe = Number.isFinite(cycle) && cycle >= 0 ? cycle : 0;
	const bar = Math.floor(safe) + 1;
	const frac = safe - Math.floor(safe);
	const beat = Math.min(4, Math.floor(frac * 4) + 1);
	return { bar, beat };
}

/**
 * Computes BPM from recent tap timestamps (ms). Resets if the gap between consecutive taps
 * exceeds 2.5 s. Returns a rounded BPM in `[30, 300]` once at least 4 taps are recorded.
 */
export function tapTempoBpm(taps: number[]): number | undefined {
	if (taps.length < 4) return undefined;
	const recent = taps.slice(-8);
	const intervals: number[] = [];
	const [first = 0, ...rest] = recent;
	let previous = first;
	for (const tap of rest) {
		const dt = tap - previous;
		previous = tap;
		if (dt <= 0 || dt > 2500) return undefined;
		intervals.push(dt);
	}
	if (intervals.length < 3) return undefined;
	const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length;
	const bpm = Math.round((60_000 / avg) * 10) / 10;
	return Math.max(30, Math.min(300, bpm));
}

/** The sections of one `arrange(...)` call: its `[cycles, part]` tuples, or the bar counts of a list spread into it. */
function arrangeSections(code: string, node: AnyNode, numberLists: Map<string, { values: number[]; at: number }>): ArrangementSection[] {
	const found: ArrangementSection[] = [];
	let cursor = 0;
	const spread = spreadBars(node, numberLists);
	if (spread) {
		const names = sectionNames(code, spread.at);
		spread.values.forEach((cycles, i) => {
			if (!Number.isFinite(cycles) || cycles <= 0) return;
			found.push({ label: names[i] ?? `S${found.length + 1}`, start: cursor, cycles });
			cursor += cycles;
		});
	}
	for (const arg of spread ? [] : (node.arguments ?? [])) {
		if (arg?.type !== 'ArrayExpression' || !arg.elements?.length) continue;
		const first = arg.elements[0];
		const cycles = first?.type === 'Literal' && typeof first.value === 'number' ? first.value : undefined;
		if (!cycles || !Number.isFinite(cycles) || cycles <= 0) continue;
		found.push({ label: tupleLabel(code, arg, `S${found.length + 1}`), start: cursor, cycles });
		cursor += cycles;
	}
	return found;
}

/**
 * The name of a `[cycles, part]` tuple. A comment right after the tuple names it (`[8, intro], // Intro`), only with
 * nothing but a comma and spaces between: `arrange([8, a], [16, b]) // song` names no section, and a `//` inside a
 * later string is no comment. Else the part's name or string, else `fallback`.
 */
function tupleLabel(code: string, arg: AnyNode, fallback: string): string {
	const second = arg.elements[1];
	const lineEnd = code.indexOf('\n', arg.end);
	const tail = code.slice(arg.end, lineEnd < 0 ? code.length : lineEnd);
	const comment = /^[\s,]*\/\/\s*(.+?)\r?$/.exec(tail)?.[1]?.trim();
	if (comment) return comment.slice(0, 18);
	if (second?.type === 'Identifier') return second.name;
	if (second?.type === 'Literal' && typeof second.value === 'string') return second.value.slice(0, 16);
	return fallback;
}

/**
 * Extracts total length and clickable sections from `arrange([cycles, part], ...)` and/or
 * `// @length <cycles>` in a Strudel song.
 */
export function parseArrangement(code: string): { lengthCycles?: number; sections: ArrangementSection[]; lengthFixed?: string } {
	const lengthMatch = LENGTH_HEADER.exec(code);
	const headerLength = lengthMatch ? Number(lengthMatch[1]) : undefined;
	const validHeader = headerLength !== undefined && Number.isFinite(headerLength) && headerLength > 0 ? headerLength : undefined;

	let best: ArrangementSection[] = [];
	let partLength: number | undefined;
	try {
		const program = parseSong(code);
		// Top-level lists of plain numbers by name: `const BARS = [10, 16, 16, 8]`, the bar counts our songs spread
		// into `arrange(...BARS.map((bars, i) => [bars, ...]))` (music/demo.strudel).
		const numberLists = new Map<string, { values: number[]; at: number }>();
		for (const statement of program.body ?? []) {
			if (statement.type !== 'VariableDeclaration') continue;
			for (const declarator of statement.declarations ?? []) {
				const values = numberList(declarator.init);
				if (declarator.id?.type === 'Identifier' && values) numberLists.set(declarator.id.name, { values, at: statement.start });
			}
		}
		({ sections: best, partLength } = songSectionsOf(code, program.body ?? [], numberLists));
	} catch {
		// Unparseable while typing; fall back to header length below.
	}

	if (best.length) {
		const total = songLength(best);
		return { lengthCycles: validHeader ?? total, sections: renamed(best, listedScenes(code, total)), lengthFixed: ARRANGED_LENGTH };
	}
	const named = validHeader ? (listedScenes(code, validHeader) ?? typedScenes(code)) : undefined;
	if (named) return { lengthCycles: songLength(named), sections: named };
	if (validHeader) return { lengthCycles: validHeader, sections: [{ label: `${validHeader} bars`, start: 0, cycles: validHeader }] };
	const fromSelectors = selectorSections(code);
	if (fromSelectors.length) return { lengthCycles: songLength(fromSelectors), sections: fromSelectors };
	return partLength ? { lengthCycles: partLength, sections: [{ label: `${partLength} bars`, start: 0, cycles: partLength }], lengthFixed: ARRANGED_LENGTH } : { sections: [] };
}

/**
 * `after`, an edit of `before`, with the scenes `before` had: when the edit moved the bars where the selectors change,
 * the scenes are listed in a comment, where the next edits leave them.
 */
export function keepScenes(before: string, after: string): string {
	const { sections } = parseArrangement(before);
	const found = selectorBounds(after);
	if (!sections.length || !found) return after;
	const same = (list: ArrangementSection[]) => list.length === sections.length && list.every((s, i) => s.label === sections[i]?.label && s.start === sections[i]?.start);
	if (same(parseArrangement(after).sections)) return after;
	const listed = writeScenes(after, sections, found.at);
	return same(parseArrangement(listed).sections) ? listed : after;
}

/** The sections of an `arrange()` under the names a comment lists for the same bars: a scene renamed by hand. The code there has no place for a name. */
const renamed = (sections: ArrangementSection[], listed: ArrangementSection[] | undefined) =>
	listed?.length === sections.length && listed.every(({ cycles }, i) => cycles === sections[i]?.cycles) ? sections.map((section, i) => ({ ...section, label: listed[i]?.label ?? section.label })) : sections;

const songLength = (sections: ArrangementSection[]) => sections.reduce((sum, s) => sum + s.cycles, 0);

/**
 * The sections of the `arrange()` that is the song's form. One that the song plays itself (`$: arrange(...)`, or as its
 * last line) wins over one nested in a `const`; among equals, the one with the most sections. Left for last: an
 * `arrange()` of one part (`partLocal`). Skipped: one in a list of values (a filter sweep in a list, as `PAD_CUTOFF` in
 * demo-sea-of-souls.strudel: the Transport bar showed the song as three sections called 300, S2 and 2400), and an
 * automation curve.
 */
function songSectionsOf(code: string, statements: AnyNode[], numberLists: Map<string, { values: number[]; at: number }>): { sections: ArrangementSection[]; partLength?: number } {
	const local = partLocal(statements);
	const own: ArrangementSection[][] = [];
	let best: ArrangementSection[] = [];
	let bestDirect = false;
	const look = (node: AnyNode, parents: AnyNode[], statement: AnyNode) => {
		if (node.type !== 'CallExpression' || node.callee?.type !== 'Identifier' || node.callee.name !== 'arrange') return;
		if (parents.some((parent) => parent.type === 'ArrayExpression')) return;
		// An `arrange()` marked `/*auto` is an automation curve (autoCode.ts), not the song's sections.
		if (/^\s*\/\*auto /.test(code.slice(node.end, node.end + 12))) return;
		const direct = playedBy(statement)?.start === node.start;
		// An `arrange` that places one part in time (arrangeCut.ts) is that part's form, not the song's sections, unless
		// the song plays it itself: `$: arrange([176, mix], [6, silence])` is the whole song.
		if ((!direct || local.has(statement)) && isPartArrange(code, node)) return;
		const found = arrangeSections(code, node, numberLists);
		if (!found.length) return;
		if (local.has(statement)) return void own.push(found);
		if (direct !== bestDirect ? direct : found.length > best.length) [best, bestDirect] = [found, direct];
	};
	for (const statement of statements) walk(statement, [], (node, parents) => look(node, parents, statement));
	if (best.length) return { sections: best };
	const found = partSections(own);
	// Two parts with a filter that moves over the song say how long it is. Its scenes are the ones it lists.
	return listedOf(code) ? { sections: [], partLength: songLength(found.sections) || found.partLength } : found;
}

/** The scenes of a list longer or shorter than the header still says: one typed by hand. The clips, where there are any, agree with it. */
function typedScenes(code: string): ArrangementSection[] | undefined {
	const found = selectorBounds(code);
	return found ? listedOf(code, found) : listedScenes(code);
}

/** The scenes a comment of the song lists, when they are as long as its selectors. */
function listedOf(code: string, found = selectorBounds(code)): ArrangementSection[] | undefined {
	return found && listedScenes(code, found.bounds.at(-1) ?? 0);
}

/** What a statement plays: a part's expression, or the line a song without labels ends with. */
const playedBy = (statement: AnyNode): AnyNode | undefined => (statement.type === 'LabeledStatement' ? statement.body?.expression : statement.type === 'ExpressionStatement' ? statement.expression : undefined);

/**
 * The song's sections from the `arrange()`s of its parts, when it has no other. Two parts arranged over the same bars
 * are the usual way to write a song's form without a common `arrange()`: the one with the most sections says it. One
 * part's alone says how long the song is, when nothing else does, and nothing about the other parts.
 */
function partSections(own: ArrangementSection[][]): { sections: ArrangementSection[]; partLength?: number } {
	const bars = Math.max(0, ...own.map(songLength));
	const longest = own.filter((sections) => songLength(sections) === bars).sort((a, b) => b.length - a.length);
	return longest[0] && longest.length > 1 ? { sections: longest[0] } : { sections: [], ...(bars ? { partLength: bars } : {}) };
}

/** `$:`, also muted (`_$`) or soloed (`S$`): a part with no name. */
const ANONYMOUS = /^_*S?\$_*$/;

/**
 * The top-level statements whose `arrange()` belongs to one part and not to the song: in a song of several `$name:`
 * parts, each named part (an `arrange` there places that part's patterns in time, as the break of demo.strudel does),
 * and a `const` that only one of them reads, itself or through another `const`. A song with one `$` statement, or an
 * anonymous `$:`, has its sections there.
 */
function partLocal(statements: AnyNode[]): Set<AnyNode> {
	const parts = statements.filter((st) => st.type === 'LabeledStatement' && st.body?.type === 'ExpressionStatement');
	if (parts.length < 2) return new Set();
	const named = parts.filter((st) => !ANONYMOUS.test(st.label.name));
	const local = new Set<AnyNode>(named);
	const reads = new Map(statements.map((st) => [st, namesRead(st)]));
	const readers = (statement: AnyNode, seen: Set<AnyNode>): Set<AnyNode> => {
		for (const { id } of statement.declarations as AnyNode[]) {
			for (const st of statements) {
				if (seen.has(st) || st === statement || id?.type !== 'Identifier' || !reads.get(st)?.has(id.name)) continue;
				seen.add(st);
				if (st.type === 'VariableDeclaration') readers(st, seen);
			}
		}
		return seen;
	};
	for (const statement of statements) {
		if (statement.type !== 'VariableDeclaration') continue;
		const users = [...readers(statement, new Set())].filter((st) => st.type !== 'VariableDeclaration');
		if (users.length === 1 && named.includes(users[0])) local.add(statement);
	}
	return local;
}

/** The variables a statement reads. */
function namesRead(statement: AnyNode): Set<string> {
	const names = new Set<string>();
	walk(statement, [], (node, parents) => {
		if (node.type === 'Identifier' && isReference(node, parents.at(-1))) names.add(node.name);
	});
	return names;
}

/**
 * A song whose parts hold several clips each (`"<A@4 B@8>".pickRestart(BASS)`, src/shared/partClips.ts) and no
 * `arrange()`: the scenes a comment lists with their bars (scenes.ts), else a section from each bar where a selector
 * changes run to the next, named from a comment list as above.
 */
function selectorSections(code: string): ArrangementSection[] {
	const found = selectorBounds(code);
	if (!found) return [];
	const listed = listedOf(code, found);
	if (listed) return listed;
	const names = sectionNames(code, found.at);
	const useNames = names.length === found.bounds.length;
	let start = 0;
	return found.bounds.map((end, i) => {
		const name = useNames ? names[i] : undefined;
		const section = { label: name ?? `S${i + 1}`, start, cycles: end - start };
		start = end;
		return section;
	});
}

/** `[10, 16, 8]`: the numbers of a list of plain positive numbers, or undefined. */
function numberList(node: AnyNode): number[] | undefined {
	if (node?.type !== 'ArrayExpression' || !node.elements?.length) return undefined;
	const values: number[] = [];
	for (const element of node.elements) {
		if (element?.type !== 'Literal' || typeof element.value !== 'number') return undefined;
		values.push(element.value);
	}
	return values;
}

/**
 * `arrange(...BARS.map(...))` or `arrange(...[8, 16].map(...))`: the bar counts of each section, and where the list is
 * written (its section names are in a comment above it). The callback is not read: our songs give each section its
 * own entry of every part's list, and the section is what the bar count says.
 */
function spreadBars(call: AnyNode, lists: Map<string, { values: number[]; at: number }>): { values: number[]; at: number } | undefined {
	const args = call.arguments ?? [];
	if (args.length !== 1 || args[0]?.type !== 'SpreadElement') return undefined;
	const mapped = args[0].argument;
	if (mapped?.type !== 'CallExpression' || mapped.callee?.type !== 'MemberExpression' || mapped.callee.property?.name !== 'map') return undefined;
	const source = mapped.callee.object;
	if (source?.type === 'Identifier') return lists.get(source.name);
	const values = numberList(source);
	return values && { values, at: call.start };
}

/** `0 INTRO`, `8 FINAL DROP`: an index, then a name in capitals of one or more words, ended by the next index or the line. */
const NAME_ENTRY = /(?:^|\s)(\d{1,3})\s+([A-Z][A-Z0-9_-]*(?: [A-Z][A-Z0-9_-]*)*)(?=\s+\d|\s*$)/g;

/**
 * Section names from a comment that lists them by index, as our songs do above their bar counts:
 *
 *     //   0 COUNTDOWN  1 INTRO  2 VERSE  3 BUILD  4 DROP  5 ACID  6 BREAKDOWN  7 MELODIC
 *     //   8 FINAL DROP  9 OUTRO  10 SILENCE  11 END
 *
 * A run of `//` lines is one list. The list taken is the last one before `before` (the bar counts) whose indices run
 * 0, 1, 2... (or 1, 2, 3...) with at least two names; the first such list after it otherwise. Prose in capitals after a
 * number ("4 DROP closes") is not a name: a name ends at the next index or the end of the line.
 */
export function sectionNames(code: string, before: number): string[] {
	const lists: { names: string[]; end: number }[] = [];
	let entries: [number, string][] = [];
	let end = 0;
	const close = () => {
		const first = entries[0]?.[0];
		if (entries.length >= 2 && first !== undefined) {
			if ((first === 0 || first === 1) &&entries.every(([index], i) => index === first + i)) lists.push({ names: entries.map(([, name]) => name), end });
		}
		entries = [];
	};
	let offset = 0;
	for (const line of code.split('\n')) {
		// `.` does not match the `\r` of a file with Windows line endings, which would hide every comment.
		const comment = /^\s*\/\/(.*?)\r?$/.exec(line)?.[1];
		if (comment === undefined) close();
		else {
			for (const match of comment.matchAll(NAME_ENTRY)) entries.push([Number(match[1]), match[2] ?? '']);
			end = offset;
		}
		offset += line.length + 1;
	}
	close();
	const above = lists.filter((list) => list.end < before).at(-1);
	return (above ?? lists.find((list) => list.end >= before))?.names ?? [];
}

/** The settings of this machine in Music Controls, not of the song: the extension takes them before the song does. */
export type MachineControl =
	/** The MAP button: MIDI map mode on or off; its menu: the list of mappings, or remove them all. */
	| { type: 'midiMap'; on: boolean }
	| { type: 'midiMapMenu'; action: 'list' | 'clear' }
	/** Overdub, and the input a recording into a clip takes. */
	| { type: 'overdub'; on: boolean }
	| { type: 'recordInput'; input: string };

const MACHINE_TYPES: readonly string[] = ['midiMap', 'midiMapMenu', 'overdub', 'recordInput'];

/**
 * The input a recording takes: the one chosen, or `all` while the chosen port is not plugged in, so a recording
 * still hears every input and REC IN shows what it does. The choice is kept and comes back with the port.
 */
export function recordInputOf(chosen: string, inputs: readonly string[]): string {
	return chosen === 'all' || chosen === 'keys' || inputs.includes(chosen) ? chosen : 'all';
}

export function isMachineControl(message: FromControls): message is MachineControl {
	return MACHINE_TYPES.includes(message.type);
}
