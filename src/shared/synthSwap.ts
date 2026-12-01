// An FM-1 synth dropped on a melody part: it plays that part in place of the synth the part had. The part's own
// `.s("...")` (or `.sound`) gets the firmware's sound name, and a part with none gets one at its end; its notes, effects
// and the rest of the line stay. A drum part is not a melody: the drop makes a new part as before.
//
// To change the behavior, add a case to synthSwap.test.ts first.
import { chainStatements, expressionOf, readChains, spineCall } from './chains.ts';
import { clipKinds } from './clip.ts';

export interface SwapEdit {
	from: number;
	to: number;
	insert: string;
}

/** The part whose statement covers the line of `offset`, as an index of the song's parts. */
export function partAtLine(code: string, offset: number): number | undefined {
	const model = readChains(code);
	if ('error' in model) return undefined;
	const lineStart = code.lastIndexOf('\n', offset - 1) + 1;
	const lineEnd = code.indexOf('\n', offset) < 0 ? code.length : code.indexOf('\n', offset);
	const index = model.chains.findIndex((c) => c.from <= lineEnd && c.to >= lineStart);
	return index < 0 ? undefined : index;
}

/** The edit that makes melody part `chain` play `sound` (`vibefm1:obervave`), or undefined when it is no melody. */
export function synthSwapEdit(code: string, chain: number, sound: string): SwapEdit | undefined {
	if (clipKinds(code)[chain] !== 'melody') return undefined;
	let statement;
	try {
		statement = chainStatements(code)[chain];
	} catch {
		return undefined;
	}
	if (!statement) return undefined;
	const expression = expressionOf(statement);
	const quoted = JSON.stringify(sound);
	const call = spineCall(expression, ['s', 'sound']);
	const argument = call?.arguments?.[0];
	if (argument) return { from: argument.start, to: argument.end, insert: quoted };
	return { from: expression.end, to: expression.end, insert: `.s(${quoted})` };
}
