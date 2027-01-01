// The functions a song declares with `register('name', (amount, pat) => ...)`, as devices: each is there for every part
// and makes no sound until a part calls it ("Shared devices" in doc/ARCHITECTURE.md). Also the functions that wait in the
// library: snippets with a `register`, of ours and of the user. A comment line over the definition says what a knob turns
// between, `// @param seed 0..99 step 1 = 45: which random gate`, so the range travels with the song.
import { type AstNode as Node, parseSong, parseSongWithComments } from './ast.ts';
import type { FunctionDoc } from './catalog.ts';
import { walk } from './chainWalk.ts';
import { chainStatements, type Edits, expressionOf, readChains } from './chains.ts';
import { snippetPlace } from './knob.ts';

type DocParam = NonNullable<FunctionDoc['params']>[number];

/** A function of the song. Positions are of the code it was read from. */
export interface DeclaredFunction {
	name: string;
	/** Its arguments, without the pattern it works on. */
	args: DocParam[];
	/** The statement with the `@param` lines over it. */
	from: number;
	to: number;
	/** Who calls it: parts by their name, and other functions and constants of the song. */
	users: string[];
}

/** A function of the library, ready to be written into a song. */
export interface ReadyFunction {
	name: string;
	title: string;
	args: DocParam[];
	/** The definition with its `@param` lines, and the constants of its file it needs. */
	text: string;
	/** The constants and helpers in `text`: a song that has one of these names already cannot take it. */
	needs: string[];
}

/** A snippet as the Browser's list has it. */
export interface LibraryFile {
	label: string;
	code?: string;
	fields?: { name: string; value: string }[];
}

/** The `file` of a signature made here: the Rack's + lists them under a heading of their own. */
export const SONG_FUNCTIONS = 'song';
export const READY_FUNCTIONS = 'ready';
/** What + sends for a function, `acid()`, so it is never taken for a control of the same name. */
export const functionKind = (name: string): string => `${name}()`;

/** Lines strdltn writes for MIDI: no device, they do nothing to the sound. */
const OURS = new Set(['knob', 'midiin']);
const NUMBER = String.raw`-?(?:\d+\.?\d*|\.\d+)`;
const PARAM = new RegExp(String.raw`^(\w+)\s+(${NUMBER})\.\.(${NUMBER})(?:\s+step\s+(${NUMBER}))?(?:\s*=\s*(${NUMBER}))?(?:\s*:\s*(.*))?$`);
const PARAM_LINE = /^\s*\/\/\s*@param\s+(.*?)\s*$/;

function paramOf(line: string): DocParam | undefined {
	const [, name, min, max, step, def, description = ''] = PARAM.exec(line.trim()) ?? [];
	if (!name) return undefined;
	const range = { min: Number(min), max: Number(max), def: Number(def ?? min), ...(step ? { step: Number(step) } : {}) };
	return { name, type: 'number', description, range };
}

const callsRegister = (node: Node): boolean => node?.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'register';

/** The `register(...)` a statement is or keeps in a constant. */
function registerOf(statement: Node): Node | undefined {
	if (statement.type === 'ExpressionStatement') return callsRegister(statement.expression) ? statement.expression : undefined;
	if (statement.type !== 'VariableDeclaration') return undefined;
	return (statement.declarations as Node[]).map((one) => one.init as Node).find(callsRegister);
}

/** The names a call registers: one, or a list of names for one function. */
function namesOf(call: Node): string[] {
	const first = call.arguments[0] as Node | undefined;
	const nodes: Node[] = first?.type === 'ArrayExpression' ? first.elements : [first];
	return nodes.flatMap((node) => (node?.type === 'Literal' && typeof node.value === 'string' ? [node.value] : []));
}

/** The names of the arguments before the last one, which is the pattern. */
function argNames(call: Node): string[] {
	const params = (call.arguments[1]?.params ?? []) as Node[];
	return params.slice(0, -1).map((param, i) => (param.type === 'AssignmentPattern' ? param.left.name : param.name) ?? `arg ${i + 1}`);
}

const lineStart = (code: string, at: number) => code.lastIndexOf('\n', at - 1) + 1;

/** The `@param` lines right over the line of `at`: where they start, and what they say. */
function paramLines(code: string, at: number): { from: number; params: DocParam[] } {
	let from = lineStart(code, at);
	const params: DocParam[] = [];
	while (from > 0) {
		const before = lineStart(code, from - 1);
		const said = PARAM_LINE.exec(code.slice(before, from - 1));
		if (!said) break;
		const param = paramOf(said[1] ?? '');
		if (param) params.unshift(param);
		from = before;
	}
	return { from, params };
}

const argsOf = (call: Node, params: readonly DocParam[]): DocParam[] => argNames(call).map((name) => params.find((param) => param.name === name) ?? { name, type: '', description: '' });

/** The names `node` uses, as a variable or as a method. */
function usedNames(node: Node): Set<string> {
	const used = new Set<string>();
	walk(node, [], (one) => void (one.type === 'Identifier' && used.add(one.name)));
	return used;
}

/** The names a statement declares at the top of the code. */
function declaredNames(statement: Node): string[] {
	if (statement.type === 'FunctionDeclaration') return [statement.id.name];
	return statement.type === 'VariableDeclaration' ? (statement.declarations as Node[]).flatMap((one) => (one.id.type === 'Identifier' ? [one.id.name as string] : [])) : [];
}

/** The statements of the code, or none while it does not parse. */
function statementsOf(code: string): Node[] {
	try {
		return parseSong(code).body;
	} catch {
		// Half typed: the caller shows nothing for a moment.
		return [];
	}
}

/** Every statement of the song with who it is for a reader (a part, a function, a constant), and the names it uses. */
function usersOf(code: string, statements: Node[]): { statement: Node; who: string; uses(name: string): boolean }[] {
	const model = readChains(code);
	const parts = new Map('error' in model ? [] : chainStatements(code).map((statement, i) => [statement, model.chains[i]?.name] as const));
	const comments = parseSongWithComments(code).comments.filter((comment) => comment.type === 'Block');
	return statements.map((statement, i) => {
		const part = parts.get(statement);
		const call = registerOf(statement);
		const names = usedNames(statement);
		const end = statements[i + 1]?.start ?? code.length;
		// A device switched off is a call in a comment of its part: switched on again, it needs the function.
		const off = parts.has(statement) ? comments.filter((comment) => comment.start >= statement.start && comment.end <= end).map((comment) => comment.value).join('\n') : '';
		const who = part || (call ? functionKind(namesOf(call)[0] ?? '') : declaredNames(statement)[0]) || 'the song';
		return { statement, who, uses: (name) => names.has(name) || new RegExp(String.raw`\.${name}\(`).test(off) };
	});
}

/** The functions of a song, in the order of the code. None while it does not parse. */
export function declaredFunctions(code: string): DeclaredFunction[] {
	if (!/\bregister\(/.test(code)) return [];
	const statements = statementsOf(code);
	const users = statements.length ? usersOf(code, statements) : [];
	return statements.flatMap((statement) => {
		const call = registerOf(statement);
		const names = call ? namesOf(call) : [];
		const [name] = names;
		if (!call || !name || OURS.has(name)) return [];
		const { from, params } = paramLines(code, statement.start);
		const who = users.filter((one) => one.statement !== statement && names.some((each) => one.uses(each))).map((one) => one.who);
		return [{ name, args: argsOf(call, params), from, to: statement.end, users: [...new Set(who)] }];
	});
}

/** What `statement` needs of the other statements of its file, in their order: a constant may need another. */
function needed(statement: Node, others: Node[]): Node[] {
	const found = new Set<Node>();
	const look = (node: Node) => {
		const used = usedNames(node);
		for (const other of others) {
			if (other === statement || found.has(other) || !declaredNames(other).some((name) => used.has(name))) continue;
			found.add(other);
			look(other);
		}
	};
	look(statement);
	return others.filter((other) => found.has(other));
}

/** The functions of a snippet file. Its demo line at the end is not part of them. */
export function readyFunctions({ label, code = '', fields = [] }: LibraryFile): ReadyFunction[] {
	if (!/\bregister\(/.test(code)) return [];
	const statements = statementsOf(code);
	const head = fields.filter((field) => field.name === 'param').map((field) => field.value);
	const found = statements.flatMap((statement) => {
		const call = registerOf(statement);
		const [name] = call ? namesOf(call) : [];
		return call && name && !OURS.has(name) ? [{ statement, call, name }] : [];
	});
	return found.map(({ statement, call, name }) => {
		const { params } = paramLines(code, statement.start);
		const needs = needed(statement, statements);
		const args = argsOf(call, [...params, ...head.flatMap((line) => paramOf(line) ?? [])]);
		const lines = [...needs.map((one) => code.slice(one.start, one.end)), ...args.flatMap((arg) => paramText(arg) ?? []), code.slice(statement.start, statement.end)];
		return { name, title: found.length === 1 && label ? label : functionKind(name), args, text: `${lines.join('\n')}\n`, needs: needs.flatMap(declaredNames) };
	});
}

function paramText({ name, description, range }: DocParam): string | undefined {
	if (!range) return undefined;
	const step = range.step ? ` step ${range.step}` : '';
	return `// @param ${name} ${range.min}..${range.max}${step} = ${range.def}${description ? `: ${description}` : ''}`;
}

/** The functions as the reference describes its own, so a card names its knobs and the + lists them. */
export function functionSignatures(functions: readonly { name: string; args: DocParam[]; title?: string }[], file: string): (FunctionDoc & { title: string })[] {
	return functions.map(({ name, args, title = functionKind(name) }) => ({ name, title, description: title, params: args, file }));
}

/** Where a definition goes: after those the song starts with, so it is known before a part calls it. */
function definitionPlace(code: string): number {
	const first = chainStatements(code)[0]?.start ?? code.length;
	const last = statementsOf(code).filter((statement) => statement.end <= first && registerOf(statement)).at(-1);
	if (!last) return snippetPlace(code);
	const end = code.indexOf('\n', last.end);
	return end < 0 ? last.end : end + 1;
}

/** The definition of a library function, written into the song. Nothing calls it yet. */
export function declareEdits(code: string, { name, text, needs }: ReadyFunction): Edits {
	const model = readChains(code);
	if ('error' in model) return { refused: 'The code does not parse right now' };
	if (declaredFunctions(code).some((one) => one.name === name)) return { refused: `${name}() is in the song already` };
	const taken = new Set(statementsOf(code).flatMap(declaredNames));
	const clash = needs.find((one) => taken.has(one));
	if (clash) return { refused: `The song has a ${clash} of its own, which ${name}() needs too` };
	const at = definitionPlace(code);
	const onNewLine = at > 0 && code[at - 1] !== '\n';
	return { edits: [{ from: at, to: at, insert: `${onNewLine ? '\n' : ''}${text}` }] };
}

/** `.acid(4)` at the end of a part, with the definition when the song has none: one undo. */
export function callEdits(code: string, chain: number, name: string, ready: readonly ReadyFunction[]): Edits {
	const own = declaredFunctions(code).find((one) => one.name === name);
	const library = ready.find((one) => one.name === name);
	const statement = 'error' in readChains(code) ? undefined : chainStatements(code)[chain];
	if (!statement) return { refused: 'No such part' };
	const from = own ?? library;
	if (!from) return { refused: `${name}() is not in the song or the library` };
	const declared: Edits = own || !library ? { edits: [] } : declareEdits(code, library);
	if ('refused' in declared) return declared;
	const at = expressionOf(statement).end;
	// 1 where nothing says a range: an argument cannot be left out.
	const values = from.args.map((arg) => String(arg.range?.def ?? 1).replace(/^(-?)0\./, '$1.'));
	return { edits: [...declared.edits, { from: at, to: at, insert: `.${name}(${values.join(', ')})` }] };
}

/** Takes a function out of the song, unless something calls it. */
export function removeEdits(code: string, name: string): Edits {
	const found = declaredFunctions(code).find((one) => one.name === name);
	if (!found) return { refused: `${name}() is not in the song` };
	if (found.users.length) return { refused: `${found.users.join(', ')} ${found.users.length > 1 ? 'use' : 'uses'} ${name}(): take it out there first` };
	const rest = /^[ \t]*\n/.exec(code.slice(found.to));
	return { edits: [{ from: found.from, to: found.to + (rest?.[0].length ?? 0), insert: '' }] };
}
