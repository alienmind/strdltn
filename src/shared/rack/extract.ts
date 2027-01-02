// "Make a shared device": neighbouring calls of a part become one function of the song, and the part calls it:
//
//     $bass: note("c2").s("sawtooth").lpf(800).room(.3)
//
//     // @param freq 20..20000 step 1 = 800: Freq of lpf
//     register('dark', (freq, pat) => pat.lpf(freq).room(.3))
//     $bass: note("c2").s("sawtooth").dark(800)
//
// It plays the same before and after: what would not, or what a view reads in the part itself, is refused with the
// reason. See "Shared devices" in doc/ARCHITECTURE.md.
//
// To change the behavior, add a case to extract.test.ts first.
import { type AstNode as Node, parseSong } from '../ast.ts';
import { type Edits, type MixerModel, readChains } from '../chains.ts';
import { isReference, walk } from '../chainWalk.ts';
import { readsOf } from '../functionBody.ts';
import { declareEdits } from '../songFunctions.ts';
import { formatRackValue } from './edits.ts';
import { freeName, isPlainName, nameRefusal } from './functionName.ts';
import { chainPlace } from './place.ts';
import { readRack, type Signatures } from './read.ts';
import { type SpineItem, spineOf } from './spine.ts';
import type { RackParam } from './types.ts';

/** A number of a call that can become an argument of the function. */
export interface ShareNumber {
	/** `Freq of lpf`. */
	label: string;
	/** As the code has it: what the part's call gives. */
	text: string;
	/** A name for the argument, one that nothing in the part's devices has. */
	name: string;
	/** A slider stays in the part, or it would not move the sound: it is always an argument. */
	slider?: true;
}

/** A call of the part, in the order of the code. */
export interface ShareCall {
	/** Its code, on one line. */
	text: string;
	/** The card it is on. */
	card: string;
	/** Why it stays in the part. */
	refused?: string;
	numbers: ShareNumber[];
}

/** What the page needs to ask for a shared device. */
export interface ShareForm {
	calls: ShareCall[];
	/** A name that is free. */
	name: string;
}

export interface ShareRequest {
	/** The first and the last call, by their place in `ShareForm.calls`, and their code as the form had it. */
	first: number;
	last: number;
	texts: string[];
	name: string;
	/** The numbers that become arguments: which of a call's, and the name. */
	args: { call: number; number: number; name: string }[];
}

/** What a part keeps, with the reason: a view reads it there, or it is about this part alone. */
const STAYS: readonly (readonly [why: string, names: string])[] = [
	['is what the part plays', 'note n freq chord pickRestart'],
	['says where the part is in the mixer', 'orbit o duck duckorbit duckdepth duckattack duckonset bus'],
	['sends the part out', 'midi midichan midiport midicmd midiin midin midikeys osc oschost oscport csound csoundm progNum control ccn ccv nrpnn nrpv sysex sysexid sysexdata midibend miditouch'],
	['is about this part', 'p d1 hush log onTrigger onPaint color label markcss'],
	['draws the part', 'drawLine pianoroll punchcard wordfall pitchwheel spiral scope tscope fscope spectrum'],
	['sets a firmware of the part', 'vp'],
];
const REASONS = new Map(STAYS.flatMap(([why, names]) => names.split(' ').map((name) => [name, why] as const)));
/** Calls that count the steps of what is before them. A function gives back a pattern without that count. */
const COUNTS_STEPS = new Set(['pace', 'steps', 'take', 'drop', 'extend', 'expand', 'contract', 'replicate', 'shrink', 'grow', 'tour', 'zip']);
/** A curve or a macro of a part: its lane and its knob find the part by where the mark is (marks.ts). */
const MARK = /\/\*(auto|macro)\b/;

interface ReadCall extends ShareCall {
	from: number;
	to: number;
	/** The control of each of its numbers. */
	spans: RackParam[];
	/** The names its arguments read. */
	reads: ReadonlySet<string>;
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ');

function read(code: string, chain: number, signatures: Signatures): ReadCall[] | { refused: string } {
	const model = readChains(code);
	if ('error' in model) return { refused: 'The code does not parse right now' };
	const place = chain >= 0 ? chainPlace(code, model, chain) : undefined;
	const rack = place && readRack(code, chain, signatures);
	if (!place || !rack) return { refused: 'No such part' };
	const { items } = spineOf(code, place.expression);
	const changing = changingNames(code);
	const taken = new Set(namesIn([place.expression]));
	return items.map((item, i) => {
		const card = rack.cards.find((one) => !one.bypassed && one.calls.some((call) => call.from === item.dot));
		const spans = (card?.params ?? []).filter((param) => isNumberIn(param, item)).sort((a, b) => (a.from ?? 0) - (b.from ?? 0));
		const text = code.slice(item.dot, item.end);
		const refused = refusalOf(item, text, { model, changing, spans, firmware: /\b(vibefm1|fm1):/.test(text) }) ?? (items.slice(i + 1).some((later) => COUNTS_STEPS.has(later.name)) ? 'comes before a call that counts the steps of the pattern' : undefined);
		const numbers = spans.map((param): ShareNumber => ({ label: `${param.label} of ${item.name}`, text: code.slice(param.from, param.to), name: argumentName(param, item.name, taken), ...(param.kind === 'slider' ? { slider: true } : {}) }));
		return { text: oneLine(text), card: card?.id ?? '', ...(refused ? { refused: `.${item.name}() ${refused}` } : {}), numbers, from: item.dot, to: item.end, spans, reads: namesIn(item.args) };
	});
}

const isNumberIn = ({ kind, from, to }: RackParam, item: SpineItem): boolean => (kind === 'literal' || kind === 'slider') && from !== undefined && to !== undefined && from > item.dot && to < item.end;

/** The names of the song that are set again while it is read: a function would read them at another moment. */
function changingNames(code: string): Set<string> {
	const declared = (parseSong(code).body as Node[]).filter((one) => one.type === 'VariableDeclaration' && one.kind !== 'const').flatMap((one) => one.declarations as Node[]);
	return new Set(declared.flatMap((one) => (one.id.type === 'Identifier' ? [one.id.name as string] : [])));
}

/** Every name some code reads: an argument with one of them would hide what is meant there. */
function namesIn(expressions: readonly Node[]): ReadonlySet<string> {
	const names = new Set<string>();
	for (const expression of expressions) walk(expression, [], (node, parents) => void (node.type === 'Identifier' && isReference(node, parents.at(-1)) && names.add(node.name)));
	return names;
}

/** Why a call stays in the part, as the end of a sentence that starts with it. */
function refusalOf(item: SpineItem, text: string, { model, changing, spans, firmware }: { model: MixerModel; changing: ReadonlySet<string>; spans: readonly RackParam[]; firmware: boolean }): string | undefined {
	const why = REASONS.get(item.name) ?? (item.name.startsWith('_') ? 'draws the part' : firmware ? 'plays a firmware, which the Devices find by the part' : undefined);
	if (why) return `${why}, so it stays there`;
	if (MARK.test(text)) return 'holds a recorded curve or a macro of this part';
	if (item.name === 'gain' && spans.some((param) => param.kind === 'slider')) return 'is the fader of this part';
	const constants = new Set(model.sliders.flatMap((slider) => slider.constant ?? []));
	const direct = new Set(spans.flatMap((param) => (param.kind === 'slider' ? [param.slider] : [])));
	const held = model.sliders.some((slider) => slider.from > item.dot && slider.to < item.end && !direct.has(slider.index));
	const named = item.args.some((arg) => readsOf(arg, constants).some((use) => !spans.some((param) => param.from === use.from && param.to === use.to)));
	if (held || named) return 'has a slider inside a longer expression: it would not move the sound from a function';
	const [set] = item.args.flatMap((arg) => readsOf(arg, changing));
	if (set) return `reads ${set.name}, which the song can set again (let): make it a const`;
	return item.args.some(readsSurroundings) ? 'reads what is around it (await, this), which a function does not have' : undefined;
}

function readsSurroundings(arg: Node): boolean {
	let found = false;
	walk(arg, [], (node) => void (/^(AwaitExpression|YieldExpression|ThisExpression|SpreadElement)$/.test(node.type) && (found = true)));
	return found;
}

/** `freq`, `delayFeedback` for a second one: short, and nothing the part's code reads. Adds it to `taken`. */
function argumentName(param: RackParam, call: string, taken: Set<string>): string {
	const words = param.label.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
	const camel = (parts: readonly string[]) => parts.map((word, i) => (i ? word.charAt(0).toUpperCase() + word.slice(1) : word)).join('');
	const short = camel(words);
	const name = freeName([short, camel([call, ...words])].filter((one) => isPlainName(one)), taken);
	taken.add(name);
	return name;
}

/** The calls of a part as the form shows them, or why there is nothing to share. */
export function shareForm(code: string, chain: number, signatures: Signatures = []): ShareForm | { refused: string } {
	const found = read(code, chain, signatures);
	if ('refused' in found) return found;
	if (!found.length) return { refused: 'This part has no devices of its own to share' };
	let n = 1;
	while (nameRefusal(code, `device${n}`, signatures)) n++;
	return { name: `device${n}`, calls: found.map(({ text, card, refused, numbers }) => ({ text, card, ...(refused ? { refused } : {}), numbers })) };
}

/** What is wrong with the arguments asked for, or with their names. */
function argsRefusal(args: readonly { name: string }[], reads: ReadonlySet<string>): string | undefined {
	for (const [i, { name }] of args.entries()) {
		if (!isPlainName(name)) return `"${name}" cannot be the name of an argument: letters and digits, a letter first`;
		if (reads.has(name)) return `The devices use ${name} already: give the argument another name`;
		if (args.findIndex((one) => one.name === name) !== i) return `Two arguments are called ${name}`;
	}
	return undefined;
}

interface Argument {
	name: string;
	number: ShareNumber;
	param: RackParam;
}

/** The arguments of the function: the numbers asked for and every slider, in the order of the code. Undefined when one asked for is not there. */
function argumentsOf(calls: readonly ReadCall[], { first, last, args }: ShareRequest): Argument[] | undefined {
	if (args.some((arg) => arg.call < first || arg.call > last || !calls[arg.call - first]?.numbers[arg.number])) return undefined;
	return calls.flatMap((call, i) =>
		call.numbers.flatMap((number, j) => {
			const asked = args.find((arg) => arg.call === first + i && arg.number === j);
			const param = call.spans[j];
			return param && (asked || number.slider) ? [{ name: asked?.name ?? number.name, number, param }] : [];
		}),
	);
}

/** The code from `from` to `to` with each number that is an argument as its name. */
function bodyText(code: string, from: number, to: number, args: readonly Argument[]): string {
	let text = '';
	let at = from;
	for (const { name, param } of args) {
		text += code.slice(at, param.from) + name;
		at = param.to ?? at;
	}
	return text + code.slice(at, to);
}

/** The function and the call, as one edit: one undo. */
export function shareEdits(code: string, chain: number, request: ShareRequest, signatures: Signatures = []): Edits {
	const { first, last, texts, name } = request;
	const found = read(code, chain, signatures);
	if ('refused' in found) return found;
	const calls = found.slice(first, last + 1);
	const from = calls[0]?.from;
	const to = calls.at(-1)?.to;
	if (from === undefined || to === undefined) return { refused: 'Pick at least one device' };
	const args = argumentsOf(calls, request);
	if (!args || calls.length !== texts.length || calls.some((call, i) => call.text !== texts[i])) return { refused: 'The devices changed meanwhile: try again' };
	const reads = new Set(calls.flatMap((call) => [...call.reads]));
	const refused = calls.find((call) => call.refused)?.refused ?? nameRefusal(code, name, signatures) ?? argsRefusal(args, reads);
	if (refused) return { refused };
	const pattern = freeName(['pat', 'x', 'pattern'], new Set([...reads, ...args.map((arg) => arg.name)]));
	const ranges = args.map((arg) => `// @param ${arg.name} ${rangeText(arg.param)}: ${arg.number.label}\n`).join('');
	const text = `${ranges}register('${name}', (${[...args.map((arg) => arg.name), pattern].join(', ')}) => ${pattern}${bodyText(code, from, to, args)})\n`;
	const declared = declareEdits(code, { name, title: name, args: [], needs: [], text });
	if ('refused' in declared) return declared;
	return { edits: [{ from, to, insert: `.${name}(${args.map((arg) => arg.number.text).join(', ')})` }, ...declared.edits] };
}

function rangeText(param: RackParam): string {
	const step = param.step ? ` step ${param.step}` : '';
	return `${param.min}..${param.max}${step} = ${formatRackValue(param, param.value ?? param.def)}`;
}
