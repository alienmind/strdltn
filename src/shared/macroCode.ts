// Macro knobs and slider snapshots of the Faders view, kept in the song (macros.ts has the model the page draws):
//
//   // @snapshot 1 VOL=0.5 bass.lpf=1200
//   // @macro 1 BUILDUP
//   const BUILDUP = slider(0, 0, 1)
//   $bass: note("c2").lpf(BUILDUP.range(200, 4000)/*macro slider(800, 200, 4000)*/)
//
// A macro is a slider constant under a `// @macro <slot> <NAME>` line. Each slider it moves is written where it was as
// `NAME.range(min, max)`, with what it replaced in a comment after it, the in-place mark of the LFO drawer (marks.ts),
// so removing the mapping puts the slider back. Turning the knob is moving that slider: the engine does the rest, and
// the song plays on strudel.cc with the macro as one more slider. A snapshot is a comment line of slider values by name
// (`sliderKeys`); a name with a space is quoted.
//
// To change the behavior, add a case to macroCode.test.ts first.
import { type AstNode as Node, parseSong } from './ast.ts';
import { type Edits, isReference, type MixerModel, readChains, walk } from './chains.ts';
import { type Macro, MACRO_COUNT, SNAPSHOT_COUNT, type Snapshot, type SongPerformance } from './macros.ts';
import { markKeys, type Placed, placeMarks, sliderSiteEdits, sortEdits } from './marks.ts';
import { must } from './must.ts';

const NUMBER = String.raw`\s*(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*`;
const HEADER = /^[ \t]*\/\/[ \t]*@macro[ \t]+(\d+)[ \t]+([A-Za-z_$][\w$]*)[ \t]*$/gm;
const SNAPSHOT = /^[ \t]*\/\/[ \t]*@snapshot[ \t]+(\d+)(.*)$/gm;
const MARK = new RegExp(String.raw`\b([A-Za-z_$][\w$]*)\.range\(${NUMBER},${NUMBER}\)\/\*macro ([\s\S]*?)\*\/`, 'g');

const round = (n: number) => Math.round(n * 1e4) / 1e4 || 0;

export interface MacroHeader {
	slot: number;
	name: string;
	/** The `// @macro` line, its line break included. */
	from: number;
	to: number;
}

export interface MacroMark extends Placed {
	macro: string;
	min: number;
	max: number;
	source: string;
	key: string;
}

export function readMacroHeaders(code: string): MacroHeader[] {
	const out: MacroHeader[] = [];
	for (const match of code.matchAll(HEADER)) {
		const [all, number, name = ''] = match;
		const slot = Number(number) - 1;
		if (slot < 0 || slot >= MACRO_COUNT || out.some((h) => h.slot === slot)) continue;
		const end = match.index! + all.length;
		out.push({ slot, name, from: match.index!, to: code[end] === '\n' ? end + 1 : end });
	}
	return out;
}

/** Every `NAME.range(min, max)/*macro ...*\/` of the song whose NAME is a macro, in the order of the code. */
export function readMacroMarks(code: string, names: readonly string[]): MacroMark[] {
	const found: Omit<MacroMark, 'key'>[] = [];
	for (const match of code.matchAll(MARK)) {
		const [all, macro = '', min, max, source = ''] = match;
		if (!names.includes(macro)) continue;
		found.push({ from: match.index!, to: match.index! + all.length, macro, min: Number(min), max: Number(max), source: source.trim() });
	}
	const placed = placeMarks(code, found);
	const model = readChains(code);
	const keys = markKeys(code, placed, 'error' in model ? undefined : model);
	return placed.map((mark, i) => ({ ...mark, key: must(keys[i], 'the key of a mark') }));
}

/** `VOL=0.5 "slider 3"=1` -> values by name. */
export function parseSnapshotValues(text: string): Record<string, number> {
	const values: Record<string, number> = {};
	for (const match of text.matchAll(/("([^"]*)"|[^\s="]+)=(\S+)/g)) {
		const [, word = '', quoted, number] = match;
		const value = Number(number);
		if (Number.isFinite(value)) values[quoted ?? word] = value;
	}
	return values;
}

export function snapshotLine(slot: number, values: Record<string, number>): string {
	const pairs = Object.entries(values)
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([key, value]) => `${/[\s="]/.test(key) ? `"${key.replace(/"/g, '')}"` : key}=${round(value)}`);
	return `// @snapshot ${slot + 1} ${pairs.join(' ')}`.trimEnd();
}

function readSnapshotLines(code: string): { slot: number; from: number; to: number; values: Record<string, number> }[] {
	const out: { slot: number; from: number; to: number; values: Record<string, number> }[] = [];
	for (const match of code.matchAll(SNAPSHOT)) {
		const slot = Number(match[1]) - 1;
		if (slot < 0 || slot >= SNAPSHOT_COUNT || out.some((s) => s.slot === slot)) continue;
		const end = match.index! + match[0].length;
		out.push({ slot, from: match.index!, to: code[end] === '\n' ? end + 1 : end, values: parseSnapshotValues(match[2] ?? '') });
	}
	return out;
}

/** The macros and snapshots of the song, as the Faders view draws them. */
export function readPerformanceCode(code: string, model?: MixerModel): SongPerformance {
	const headers = readMacroHeaders(code);
	const marks = readMacroMarks(
		code,
		headers.map((h) => h.name),
	);
	const macros: Macro[] = Array.from({ length: MACRO_COUNT }, (_, i) => ({ name: `Macro ${i + 1}`, value: 0, mappings: [] }));
	for (const header of headers) {
		const slider = model?.sliders.find((s) => s.constant === header.name);
		const span = slider ? slider.max - slider.min : 0;
		macros[header.slot] = {
			name: header.name,
			value: slider && span ? Math.max(0, Math.min(1, (slider.value - slider.min) / span)) : 0,
			mappings: marks.filter((m) => m.macro === header.name).map((m) => ({ key: m.key, min: m.min, max: m.max })),
		};
	}
	const snapshots: (Snapshot | null)[] = Array.from({ length: SNAPSHOT_COUNT }, () => null);
	for (const line of readSnapshotLines(code)) if (Object.keys(line.values).length) snapshots[line.slot] = { values: line.values };
	return { macros, snapshots };
}

/** The start of the line where a new header line goes: above the first statement, below any header already there. */
function headerPlace(code: string, program: Node): number {
	const first = (program.body as Node[])[0];
	const at = first ? first.start : code.length;
	return code.lastIndexOf('\n', at - 1) + 1;
}

/** A name a constant can have: upper case, words joined by `_`, not starting with a digit. */
export function macroName(text: string): string {
	const name = text
		.trim()
		.replace(/[^A-Za-z0-9]+/g, '_')
		.replace(/^_+|_+$/g, '')
		.toUpperCase();
	return !name ? '' : /^\d/.test(name) ? `M_${name}` : name;
}

/** Every name the code declares or reads, so a new macro does not take one. */
function namesInUse(program: Node): Set<string> {
	const names = new Set<string>();
	walk(program, [], (node) => {
		if (node.type === 'Identifier') names.add(node.name);
	});
	return names;
}

function freeName(base: string, used: Set<string>): string {
	if (!used.has(base)) return base;
	for (let i = 2; ; i++) if (!used.has(`${base}_${i}`)) return `${base}_${i}`;
}

type Edit = { from: number; to: number; insert: string };

/** The macro of `slot`, made when the song has none there yet: its header and constant, and its name. */
function ensureMacro(code: string, slot: number, wanted?: string): { name: string; edits: Edit[] } | { refused: string } {
	const header = readMacroHeaders(code).find((h) => h.slot === slot);
	if (header) return { name: header.name, edits: [] };
	let program: Node;
	try {
		program = parseSong(code);
	} catch {
		return { refused: 'The code does not parse right now' };
	}
	const name = freeName(macroName(wanted ?? '') || `MACRO_${slot + 1}`, namesInUse(program));
	// Below the last macro's constant, so the macros stay together; else above the first statement.
	const names = new Set(readMacroHeaders(code).map((h) => h.name));
	const last = (program.body as Node[]).filter((st) => st.type === 'VariableDeclaration' && st.declarations.some((d: Node) => names.has(d.id?.name))).at(-1);
	const end = last ? code.indexOf('\n', last.end) : -1;
	const at = last ? (end < 0 ? code.length : end + 1) : headerPlace(code, program);
	const lead = last && end < 0 ? '\n' : '';
	return { name, edits: [{ from: at, to: at, insert: `${lead}// @macro ${slot + 1} ${name}\nconst ${name} = slider(0, 0, 1)\n` }] };
}

/** Map mode: slider `slider` (its index in `readChains`) is moved by the macro of `slot`, over its whole range. */
export function macroMapEdits(code: string, slot: number, slider: number): Edits {
	const model = readChains(code);
	if ('error' in model) return { refused: 'The code does not parse right now' };
	const target = model.sliders[slider];
	if (!target) return { refused: 'No such slider' };
	const macro = ensureMacro(code, slot);
	if ('refused' in macro) return macro;
	if (target.constant === macro.name) return { refused: 'A macro cannot move itself' };
	const site = sliderSiteEdits(code, slider, (source) => `${macro.name}.range(${round(target.min)}, ${round(target.max)})/*macro ${source}*/`);
	if ('refused' in site) return site;
	const edits = sortEdits([...macro.edits, ...site.edits]);
	return edits ? { edits } : { refused: 'The slider is where the macro would be declared' };
}

/** A mapping's range, or the mapping out (`remove`): the slider goes back where it was. */
export function macroMappingEdits(code: string, slot: number, key: string, change: { min?: number; max?: number; remove?: boolean }): Edits {
	const header = readMacroHeaders(code).find((h) => h.slot === slot);
	if (!header) return { refused: 'No such macro' };
	const marks = readMacroMarks(code, [header.name]).filter((m) => m.key === key);
	if (!marks.length) return { refused: `${header.name} does not move ${key}` };
	const edits = marks.map((mark) => {
		if (change.remove) return { from: mark.from, to: mark.to, insert: mark.source };
		const min = Number.isFinite(change.min) ? change.min! : mark.min;
		const max = Number.isFinite(change.max) ? change.max! : mark.max;
		return { from: mark.from, to: mark.to, insert: `${mark.macro}.range(${round(min)}, ${round(max)})/*macro ${mark.source}*/` };
	});
	return { edits: sortEdits(edits)! };
}

/** A new name for the macro of `slot`: its header, its constant and every use. On an empty slot, the macro is made. */
export function macroRenameEdits(code: string, slot: number, wanted: string): Edits {
	const header = readMacroHeaders(code).find((h) => h.slot === slot);
	if (!header) {
		const made = ensureMacro(code, slot, wanted);
		return 'refused' in made ? made : { edits: made.edits };
	}
	let program: Node;
	try {
		program = parseSong(code);
	} catch {
		return { refused: 'The code does not parse right now' };
	}
	const used = namesInUse(program);
	used.delete(header.name);
	const base = macroName(wanted);
	if (!base || base === header.name) return { edits: [] };
	const name = freeName(base, used);
	const edits: Edit[] = [{ from: header.from, to: header.to, insert: `// @macro ${slot + 1} ${name}\n` }];
	walk(program, [], (node, parents) => {
		const parent = parents[parents.length - 1];
		const declared = parent?.type === 'VariableDeclarator' && parent.id === node;
		if (node.type === 'Identifier' && node.name === header.name && (declared || isReference(node, parent))) edits.push({ from: node.start, to: node.end, insert: name });
	});
	const sorted = sortEdits(edits);
	return sorted ? { edits: sorted } : { refused: 'The rename overlaps itself' };
}

/** Stores `values` in snapshot `slot`, or clears it (null). */
export function snapshotEdits(code: string, slot: number, values: Record<string, number> | null): Edits {
	const line = readSnapshotLines(code).find((s) => s.slot === slot);
	if (!values) return { edits: line ? [{ from: line.from, to: line.to, insert: '' }] : [] };
	const text = `${snapshotLine(slot, values)}\n`;
	if (line) return { edits: [{ from: line.from, to: line.to, insert: text }] };
	const lines = readSnapshotLines(code);
	// In slot order among the others, else above the macros and the first statement.
	const after = lines.filter((s) => s.slot < slot).at(-1);
	const before = lines.find((s) => s.slot > slot);
	let at: number;
	if (after) at = after.to;
	else if (before) at = before.from;
	else {
		let program: Node;
		try {
			program = parseSong(code);
		} catch {
			return { refused: 'The code does not parse right now' };
		}
		const headers = readMacroHeaders(code);
		at = Math.min(headerPlace(code, program), ...headers.map((h) => h.from));
	}
	return { edits: [{ from: at, to: at, insert: text }] };
}

/** The value a macro's slider takes for the knob at `amount` (0 to 1). Undefined when the song has no such slider. */
export function macroSliderValue(model: Pick<MixerModel, 'sliders'>, name: string, amount: number): { index: number; value: number } | undefined {
	const index = model.sliders.findIndex((s) => s.constant === name);
	const slider = model.sliders[index];
	if (!slider) return undefined;
	return { index, value: round(slider.min + (slider.max - slider.min) * Math.max(0, Math.min(1, amount))) };
}
