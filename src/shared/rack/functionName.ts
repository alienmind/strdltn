// Names for the functions a song declares and for their arguments. `register` puts a function beside upstream's own under
// its name, so a name upstream has would change what it does in every part.
import { chainStatements } from '../chains.ts';
import { parseSong, type AstNode as Node } from '../ast.ts';
import { declaredFunctions } from '../songFunctions.ts';
import { PATTERN_FX } from './calls.ts';
import { standingOf } from './coverage.ts';
import type { Signature } from './types.ts';

/** Words JavaScript keeps, in a script and in strict code. */
const WORDS = new Set(
	('arguments await break case catch class const continue debugger default delete do else enum eval export extends false finally for function if implements import in instanceof interface let new ' +
		'null package private protected public return static super switch this throw true try typeof undefined var void while with yield NaN Infinity').split(' '),
);
/** What upstream's `Pattern` has and its reference does not say. */
const UNDOCUMENTED = new Set(
	('query steps ap bind join outerJoin innerJoin trigJoin resetJoin restartJoin squeezeJoin polyJoin stepJoin stepBind bindWhole outerBind innerBind trigBind resetBind restartBind squeezeBind polyBind ' +
		'asNumber collect union uni set keep keepif add sub mul div mod pow log2 band bor bxor blshift brshift lt gt lte gte eq eqt ne net and or func tag mini tokenize draw play tap ' +
		'setSteps withSteps hasSteps withState withQuerySpanMaybe onTrigger mix squeezeout poly compressspan focusspan analyze fft hold fadeTime fadeOutTime fadeInTime gate gat activeLabel ' +
		'degree mtranspose ctranspose harmonic stepsPerOctave octaveR semitone freeze frameRate frames hours minutes seconds songPtr uid val cps zzfx midimap ctlNum polyTouch modulate timeline speak').split(' '),
);

export const isPlainName = (name: string): boolean => /^[A-Za-z][A-Za-z0-9]*$/.test(name) && !WORDS.has(name) && !(name in Object.prototype);

/** The first of `wanted` that is not taken, else the first with a number after it. */
export function freeName(wanted: readonly string[], taken: ReadonlySet<string>): string {
	const free = wanted.find((name) => !taken.has(name));
	if (free) return free;
	const base = wanted[0] ?? 'value';
	let n = 2;
	while (taken.has(`${base}${n}`)) n++;
	return `${base}${n}`;
}

/** Why a function of the song cannot be called `name`. */
export function nameRefusal(code: string, name: string, signatures: readonly Signature[]): string | undefined {
	if (!isPlainName(name)) return `"${name}" cannot be a name: letters and digits, a letter first`;
	if (declaredFunctions(code).some((one) => one.name === name) || topNames(code).has(name)) return `The song has a ${name} already`;
	const known = signatures.some((one) => !['song', 'ready'].includes(one.file ?? '') && (one.name === name || one.synonyms?.includes(name)));
	if (known || PATTERN_FX.has(name) || UNDOCUMENTED.has(name) || standingOf({ name })) return `${name} is a function of Strudel: pick another name`;
	return undefined;
}

/** The constants and functions of the song, and every name it registers. */
function topNames(code: string): Set<string> {
	const names = new Set<string>();
	const parts = new Set(chainStatements(code));
	for (const statement of parseSong(code).body as Node[]) {
		if (parts.has(statement)) continue;
		if (statement.type === 'FunctionDeclaration') names.add(statement.id.name);
		if (statement.type === 'VariableDeclaration') for (const one of statement.declarations as Node[]) if (one.id.type === 'Identifier') names.add(one.id.name);
		const call = statement.type === 'ExpressionStatement' ? statement.expression : undefined;
		if (call?.type === 'CallExpression' && call.callee.name === 'register') for (const node of [call.arguments[0], ...((call.arguments[0]?.elements ?? []) as Node[])]) if (typeof node?.value === 'string') names.add(node.value);
	}
	return names;
}
