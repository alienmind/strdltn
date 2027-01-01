// Sliders on knobs: `slider(800, 200, 4000).knob(74)` lets CC 74 of any MIDI input move
// that slider, as a drag does ("Sliders on knobs" in doc/ARCHITECTURE.md). The song stays standard
// Strudel: it defines `knob` itself with the snippet below, which does nothing to the
// sound, so it plays on strudel.cc too, without knobs. Here the page reads the bindings
// from the code and moves the slider. Both sides of the rules are in this file, with
// tests in knob.test.ts.
import { numberOf, walk } from './chains.ts';
import { type AstNode as Node, parseSong } from './ast.ts';

/** A slider with a knob on it, as written in the code. */
export interface KnobBinding {
	/** Where the slider's first argument, the number, starts. The transpiler's id is `slider_<from>`. */
	from: number;
	cc: number;
	min: number;
	max: number;
	step?: number;
}

/**
 * The snippet that goes in once, at the top, the first time a knob is mapped. `knob` returns
 * the pattern as it is: on strudel.cc the song plays with the slider's value, and here the
 * page moves the slider. No `midin()`: upstream's takes the first input and throws when
 * there is none, so a song with it fails on a machine without a controller.
 */
export const KNOB_SNIPPET =
	"// [str]dltn: .knob(cc) on a slider lets a MIDI knob on that CC move it. Outside strdltn the line below does nothing.\nregister('knob', (cc, pat) => pat)\n";

/** The snippet as earlier versions wrote it: still recognised, so taking the knobs out of an older song removes it too. */
const OLDER_SNIPPETS = ["// .knob(cc) after a slider: in [str]dltn a MIDI knob on that CC moves the slider. Elsewhere it does nothing.\nregister('knob', (cc, pat) => pat)\n"];

export const hasKnobSnippet = (code: string): boolean => /register\(\s*['"]knob['"]/.test(code);

function program(code: string): Node | undefined {
	try {
		return parseSong(code);
	} catch {
		return undefined;
	}
}

const isSlider = (node: Node): boolean =>
	node?.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'slider' && node.arguments.length > 0;

/** The call `<slider>.knob(<n>)` around a slider call, if there is one. */
function knobCallOf(slider: Node, parents: Node[]): Node | undefined {
	const member = parents[parents.length - 1];
	const call = parents[parents.length - 2];
	if (member?.type !== 'MemberExpression' || member.object !== slider || member.computed || member.property.name !== 'knob') return undefined;
	return call?.type === 'CallExpression' && call.callee === member ? call : undefined;
}

/** Every `slider(...).knob(n)` of the code. Empty when the code does not parse (half typed). */
export function findKnobs(code: string): KnobBinding[] {
	const root = program(code);
	if (!root) return [];
	const found: KnobBinding[] = [];
	walk(root, [], (node, parents) => {
		if (!isSlider(node)) return;
		const call = knobCallOf(node, parents);
		const cc = call && numberOf(call.arguments[0]);
		if (cc === undefined || !Number.isInteger(cc) || cc < 0 || cc > 127) return;
		const [value, min, max, step] = node.arguments;
		found.push({ from: value.start, cc, min: numberOf(min) ?? 0, max: numberOf(max) ?? 1, step: numberOf(step) });
	});
	return found;
}

/**
 * The edits that map CC `cc` to the slider whose number starts at `from`: `.knob(cc)` after
 * the slider's call, or the number in a `.knob(...)` that is there already, and the snippet
 * at the top when the song has none. Positions are of the code as given. Undefined when
 * no slider starts there.
 */
export function knobEdits(code: string, from: number, cc: number): { from: number; to: number; insert: string }[] | undefined {
	const root = program(code);
	if (!root) return undefined;
	let edit: { from: number; to: number; insert: string } | undefined;
	walk(root, [], (node, parents) => {
		if (edit || !isSlider(node) || node.arguments[0].start !== from) return;
		const call = knobCallOf(node, parents);
		const old = call?.arguments[0];
		edit = old ? { from: old.start, to: old.end, insert: String(cc) } : { from: node.end, to: node.end, insert: `.knob(${cc})` };
	});
	if (!edit) return undefined;
	if (!hasKnobSnippet(code)) return [{ from: snippetPlace(code), to: snippetPlace(code), insert: KNOB_SNIPPET }, edit];
	// A song written by an earlier version gets the snippet as it is written now, in the same edit.
	const older = OLDER_SNIPPETS.map((text) => ({ text, at: code.indexOf(text) })).find((o) => o.at >= 0);
	return older ? [{ from: older.at, to: older.at + older.text.length, insert: KNOB_SNIPPET }, edit] : [edit];
}

/** After the comments that open the file (the header), so `// @title` and the like stay first. An `@param` line belongs to the function under it. */
export function snippetPlace(code: string): number {
	let at = 0;
	for (const line of code.split('\n')) {
		if (!/^\s*\/\/(?!\s*@param\b)/.test(line)) break;
		at += line.length + 1;
	}
	return Math.min(at, code.length);
}

/** What a knob remembers between two of its messages. */
export interface Pickup {
	/** The knob's last position, in the slider's units. */
	knob?: number;
	/** True once the knob has caught the slider. Then it moves it. */
	engaged: boolean;
	/** The value the knob wrote last. A slider that has another value was moved by something else. */
	written?: number;
	/**
	 * The last values the knob wrote. The slider's value reaches the page through the same
	 * queue as the next CCs, so during a fast turn the page reads a value the knob wrote a
	 * few steps ago. Measured: without this the knob took the slider and let
	 * go of it four steps later, as if a drag had moved it.
	 */
	recent?: number[];
}

/**
 * One message of a knob. `slider` is the slider's value now, `position` the knob's, 0 to 1.
 * Pickup: the knob takes over only once it reaches or
 * passes the slider's value, so touching a knob that sits elsewhere does not make the sound
 * jump. A slider moved by a drag, a fader or an edit drops the knob again until it catches
 * up once more. Returns the new state and the value to write, if any.
 */
export function pickup(state: Pickup, binding: Pick<KnobBinding, 'min' | 'max' | 'step'>, slider: number, position: number): { state: Pickup; write?: number } {
	const value = binding.min + position * (binding.max - binding.min);
	const near = Math.abs(binding.max - binding.min) / 127;
	const ours = [state.written, ...(state.recent ?? [])].some((v) => v !== undefined && Math.abs(slider - v) <= near / 2);
	let engaged = state.engaged && ours;
	if (!engaged) {
		const crossed = state.knob !== undefined && (state.knob - slider) * (value - slider) <= 0;
		engaged = crossed || Math.abs(value - slider) <= near / 2;
	}
	if (!engaged) return { state: { knob: value, engaged: false } };
	const write = snap(value, binding);
	return { state: { knob: value, engaged: true, written: write, recent: [write, ...(state.recent ?? [])].slice(0, 32) }, write };
}

/** Rounded to the slider's step, or to a thousandth of its range as the Mixer's fader does. */
export function snap(value: number, binding: Pick<KnobBinding, 'min' | 'max' | 'step'>): number {
	const step = binding.step ?? (binding.max - binding.min) / 1000;
	const decimals = step > 0 ? Math.max(0, Math.min(6, Math.ceil(-Math.log10(step)))) : 3;
	const stepped = binding.step ? binding.min + Math.round((value - binding.min) / binding.step) * binding.step : value;
	return Number(stepped.toFixed(decimals));
}

/**
 * The text of `.knob(n)` after a slider, from its dot to its closing parenthesis. From the dot and not from the
 * slider's end: in `(slider(800, 200, 4000)).knob(74)` the slider ends before the parenthesis that closes the group.
 */
function knobCallEdit(code: string, call: Node): { from: number; to: number; insert: string } {
	return { from: code.lastIndexOf('.', call.callee.property.start), to: call.end, insert: '' };
}

/** The snippet in the code, as it is written now or by an earlier version, as edits that take it out. */
function snippetRemoveEdits(code: string): { from: number; to: number; insert: string }[] {
	return [KNOB_SNIPPET, ...OLDER_SNIPPETS].flatMap((text) => {
		const at = code.indexOf(text);
		return at >= 0 ? [{ from: at, to: at + text.length, insert: '' }] : [];
	});
}

/**
 * The edits that take the knob off the slider whose number starts at `from`: a second click on a filled knob button,
 * or Remove in the MIDI mappings. Undefined when that slider has no knob. The snippet goes too when no other slider
 * has a knob, as when every knob is removed.
 */
export function unmapKnobEdits(code: string, from: number): { from: number; to: number; insert: string }[] | undefined {
	const root = program(code);
	if (!root) return undefined;
	let edit: { from: number; to: number; insert: string } | undefined;
	let knobs = 0;
	walk(root, [], (node, parents) => {
		if (!isSlider(node)) return;
		const call = knobCallOf(node, parents);
		if (!call) return;
		knobs++;
		if (node.arguments[0].start === from) edit = knobCallEdit(code, call);
	});
	if (!edit) return undefined;
	return knobs > 1 ? [edit] : [edit, ...snippetRemoveEdits(code)].sort((a, b) => a.from - b.from);
}

/**
 * The edits that take every knob out of the song: each `.knob(cc)` on a slider, and the
 * snippet that defines `knob`. Empty when there is none. Positions are of the code as given.
 */
export function removeKnobEdits(code: string): { from: number; to: number; insert: string }[] {
	const root = program(code);
	if (!root) return [];
	const edits: { from: number; to: number; insert: string }[] = [];
	walk(root, [], (node, parents) => {
		if (!isSlider(node)) return;
		const call = knobCallOf(node, parents);
		if (call) edits.push(knobCallEdit(code, call));
	});
	return [...edits, ...snippetRemoveEdits(code)].sort((a, b) => a.from - b.from);
}

/** The slider whose call holds `position` (the cursor), by where its number starts. */
export function sliderAt(code: string, position: number): number | undefined {
	const root = program(code);
	if (!root) return undefined;
	let found: number | undefined;
	walk(root, [], (node) => {
		if (isSlider(node) && node.start <= position && position <= node.end) found = node.arguments[0].start;
	});
	return found;
}
