// MIDI in on a part, as code (doc/ARCHITECTURE.md, "MIDI in the Rack"). Two separate facts, each one visible piece of
// the song:
//
//   register('midiin', (port, pat) => pat)
//   $lead: note("~"/*off "c3 e3 g3 b3"*/).s("sawtooth").lpf(800).midiin('Keystation')
//
// `.midiin('Port')` says the part listens to that input: here the engine plays its notes through the part's chain; on
// strudel.cc the registered function returns the pattern as it is and does nothing. `"~"/*off "..."*/` says the part's own
// notes are off, keeping them in the comment: a silent part with its sound chain whole, which the editors still show
// and edit (clip.ts reads the kept string). A part in clip form keeps its whole selector there,
// `n("~"/*off "<A@4 B@8>".pickRestart(BASS)*/)`, so all its clips go quiet, and the Arrangement and the Session still
// read them (partClips.ts, `litCode`). Choosing an input turns the notes off in the same edit; taking it away turns
// them on again. Upstream's own `midikeys()` (@strudel/midi 1.3.0) opens WebMIDI, which a VS Code webview does not have,
// and is a top-level `await`, not a call on a part.
//
// To change the behavior, add a case to midiIn.test.ts first.
import { chainStatements, type Edits, expressionOf, spineCall } from './chains.ts';
import { type ClipSource, readClipSource } from './clip.ts';
import { readGenerator } from './generator.ts';
import { snippetPlace } from './knob.ts';
import { sortEdits } from './marks.ts';
import { readPads } from './padMap.ts';
import { offSelectorText } from './partClips.ts';

export const MIDIIN_SNIPPET =
	"// [str]dltn: .midiin('Port') lets a MIDI keyboard play the part. Outside strdltn the line below does nothing.\nregister('midiin', (port, pat) => pat)\n";

/**
 * The port of `.midiin('all')`: every MIDI input, as "All MIDI inputs" of REC IN in Music Controls. `.midiin()` with no
 * port is not the form: upstream's `register` makes a call with no argument a silent pattern.
 */
export const ANY_INPUT = 'all';

export const hasMidiInSnippet = (code: string): boolean => /register\(\s*['"]midiin['"]/.test(code);

type Edit = { from: number; to: number; insert: string };

/** The `.midiin(...)` call of part `chain` and its port, when it has one. */
function midiInCall(code: string, chain: number): { port?: string; node?: { start: number; end: number; calleeEnd: number }; end: number } | undefined {
	let statement;
	try {
		statement = chainStatements(code)[chain];
	} catch {
		return undefined;
	}
	if (!statement) return undefined;
	const expression = expressionOf(statement);
	const call = spineCall(expression, ['midiin']);
	if (!call) return { end: expression.end };
	const argument = call.arguments[0];
	const port = argument?.type === 'Literal' && typeof argument.value === 'string' ? argument.value : undefined;
	// The call starts where its object ends: `.midiin(...)` is what goes.
	return { port, node: { start: call.callee.object.end, end: call.end, calleeEnd: call.callee.end }, end: expression.end };
}

/** The input part `chain` listens to, undefined when none. */
export function readMidiIn(code: string, chain: number): string | undefined {
	return midiInCall(code, chain)?.port;
}

const UNCOMMENTABLE = 'The notes hold */ or a quote and cannot go into a comment';

/**
 * The edit that turns the part's own notes off (`"~"/*off "..."*\/`) or on again. A part in clip form keeps its whole
 * selector in the comment (`"~"/*off "<A@4 B@8>".pickRestart(BASS)*\/`), so every clip goes quiet and comes back as it
 * was. Undefined when already so or when the part has no string to keep; a refusal when the text cannot go into a comment.
 */
function generatorEdit(code: string, source: ClipSource, on: boolean): Edit | { refused: string } | undefined {
	if (on === !source.off) return undefined;
	if (source.selectorCall) {
		const selector = code.slice(source.selectorCall.from, source.selectorCall.to);
		if (on && source.off) return { from: source.off.from, to: source.off.to, insert: selector };
		const off = offSelectorText(selector);
		return off ? { from: source.selectorCall.from, to: source.selectorCall.to, insert: off } : { refused: 'The clips selector holds */ and cannot go into a comment' };
	}
	if (!source.literal) return undefined;
	if (source.shared && source.shared.parts > 1) return { refused: `The notes are in ${source.shared.name}, which ${source.shared.parts} parts play` };
	if (on && source.off) return { from: source.off.from, to: source.off.to, insert: `"${source.literal.text}"` };
	if (source.literal.text.includes('*/') || source.literal.text.includes('"')) return { refused: UNCOMMENTABLE };
	return { from: source.literal.from - 1, to: source.literal.to + 1, insert: `"~"/*off "${source.literal.text}"*/` };
}

/** The LED of the generator card: the part's own notes off or on, one edit. */
export function generatorToggleEdits(code: string, chain: number): Edits {
	const source = readClipSource(code, chain);
	if (!source) return { refused: 'No such part' };
	if (!source.literal && !source.selectorCall) return { refused: source.reason ?? 'The part is not one string of notes or sounds' };
	const edit = generatorEdit(code, source, !!source.off);
	if (!edit) return { refused: UNCOMMENTABLE };
	return 'refused' in edit ? edit : { edits: [edit] };
}

/**
 * MIDI in of part `chain` set to `port`, or taken away (undefined). Setting it turns the part's own notes off and writes
 * the `register` line at the top when the song has none; taking it away turns them on again. One edit.
 */
export function midiInEdits(code: string, chain: number, port: string | undefined): Edits {
	const found = midiInCall(code, chain);
	if (!found) return { refused: 'No such part' };
	const edits: Edit[] = [];
	const quoted = port === undefined ? '' : `'${port.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
	if (port === undefined) {
		if (!found.node) return { edits: [] };
		edits.push({ from: found.node.start, to: found.node.end, insert: '' });
	} else if (found.node) edits.push({ from: found.node.calleeEnd, to: found.node.end, insert: `(${quoted})` });
	else edits.push({ from: found.end, to: found.end, insert: `.midiin(${quoted})` });
	// Only when the input comes or goes: notes turned back on by hand stay on when the port changes.
	const source = port === undefined || !found.node ? readClipSource(code, chain) : undefined;
	const generator = source && generatorEdit(code, source, port === undefined);
	if (generator && 'refused' in generator) return generator;
	if (generator) edits.push(generator);
	if (port !== undefined && !hasMidiInSnippet(code)) {
		const at = snippetPlace(code);
		edits.push({ from: at, to: at, insert: MIDIIN_SNIPPET });
	}
	const sorted = sortEdits(edits);
	return sorted ? { edits: sorted } : { refused: 'The edits of MIDI in overlap' };
}

/** The input the L button of a part listens to: REC IN of Music Controls; the computer keyboard plays no part, so all. */
export function livePort(recordInput: string): string {
	return recordInput === 'keys' ? ANY_INPUT : recordInput;
}

/** L of a part: `.midiin` on REC IN's port when the part has none, else taken away (`midiInEdits`). One edit. */
export function liveEdits(code: string, chain: number, recordInput: string): Edits {
	return midiInEdits(code, chain, readMidiIn(code, chain) === undefined ? livePort(recordInput) : undefined);
}

/** The parts that have `.midiin`: their L is lit. Parsed once for the whole song. */
export function liveChains(code: string): number[] {
	let statements;
	try {
		statements = chainStatements(code);
	} catch {
		return [];
	}
	return statements.flatMap((statement, chain) => (spineCall(expressionOf(statement), ['midiin']) ? [chain] : []));
}

/** A part armed for recording that has no `.midiin`: the engine plays the input through it while armed, unwritten. */
export interface MidiMonitor {
	chain: number;
	port: string;
}

/**
 * The transpiled song with each part that has `.midiin('Port')` playing that input (the engine's side; on strudel.cc
 * nothing changes). The transpiler writes a generator's string as `m('<text>', <offset of the literal>)`, so the call is
 * found by the offset that `readClipSource` gives, and the source and its offsets (the ids of the sliders) stay as they
 * are. A part whose own notes are off plays the input alone; one whose notes are on plays both. `keys` is the name of
 * the engine's function that opens the input: `keys(port, call, rows)` resolves to a pattern of the notes played, as
 * the generator `call` would give them, with `rows` the drum sounds a drum part maps the notes to through `pads` (its
 * `// @pads` comment). `monitor`: a part armed for recording plays its input as if it had `.midiin`, its notes on.
 */
export function midiInTranspiled(code: string, output: string, keys: string, monitor?: MidiMonitor): string {
	let chains: number;
	try {
		chains = chainStatements(code).length;
	} catch {
		return output;
	}
	let out = output;
	for (let chain = 0; chain < chains; chain++) {
		const port = readMidiIn(code, chain) ?? (monitor?.chain === chain ? monitor.port : undefined);
		const source = port === undefined ? undefined : readClipSource(code, chain);
		const call = source && generatorCall(source);
		if (port === undefined || !source?.call || !call) continue;
		const drums = source.kind === 'drums';
		const rows = drums ? readDrumSounds(code, chain) : [];
		const pads = drums ? readPads(code, chain) : {};
		const input = `(await ${keys}(${JSON.stringify(port)}, ${JSON.stringify(source.call)}, ${JSON.stringify(rows)}, ${JSON.stringify(pads)}))`;
		out = out.replace(call, (found) => (source.off ? input : `stack(${found}, ${input})`));
	}
	return out;
}

/**
 * The generator call of the part in the transpiled output: `n(m('~', 46))` when its notes are off, `n(m('c2 e2', 46))`
 * for one string, `n(m('<A@2 B>', 46).pickRestart(BASS))` for a part in clip form (the transpiler writes the name of the
 * clips object as it is). Undefined for a part with no such call.
 */
function generatorCall(source: ClipSource): RegExp | undefined {
	const at = source.off?.from ?? source.selectorCall?.from ?? (source.literal ? source.literal.from - 1 : undefined);
	if (!source.call || at === undefined) return undefined;
	const pick = source.selectorCall && !source.off ? String.raw`\.pickRestart\([\w$]+\)` : '';
	return new RegExp(String.raw`\b${source.call}\(m\((['"])(?:\\.|(?!\1).)*\1, ${at}\)${pick}\)`);
}

function readDrumSounds(code: string, chain: number): string[] {
	const generator = readGenerator(code, chain);
	return generator?.kind === 'drums' ? generator.rows.map((row) => row.sound) : [];
}

/**
 * A transpiler that runs `transpile` (upstream's) and then makes the parts with `.midiin('Port')`, and the part
 * `monitor()` names, play their input (midiInTranspiled). A song without either is left as upstream gives it.
 */
export function transpileWithMidiIn<T extends { output: string }>(transpile: (code: string, options?: unknown) => T, keys: string, monitor: () => MidiMonitor | undefined): (code: string, options?: unknown) => T {
	return (code, options) => {
		const result = transpile(code, options);
		const armed = monitor();
		return code.includes('.midiin(') || armed ? { ...result, output: midiInTranspiled(code, result.output, keys, armed) } : result;
	};
}
