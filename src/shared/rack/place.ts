// Where the chain of a Rack is in the song: a part, or the body of a function the song declares (`bodyChain` of
// songFunctions.ts). Everything else of the Rack reads and writes a chain without asking which of the two it is.
import { type AstNode as Node, parseSong } from '../ast.ts';
import { chainStatements, expressionOf, type MixerModel } from '../chains.ts';
import type { FunctionBody } from '../functionBody.ts';
import { bodyAt, type DeclaredFunction, functionKind, isBodyChain } from '../songFunctions.ts';

export interface ChainPlace {
	name: string;
	label: string;
	color?: string;
	expression: Node;
	/** Where the comments that hold its switched off devices can be. */
	from: number;
	to: number;
	/** The function, when the chain is its body. */
	declared?: DeclaredFunction & { body: FunctionBody };
}

export function chainPlace(code: string, model: MixerModel, chain: number): ChainPlace | undefined {
	if (isBodyChain(chain)) {
		const declared = bodyAt(code, chain);
		if (!declared) return undefined;
		const { expression, from, to } = declared.body;
		return { name: functionKind(declared.name), label: '', expression, from, to, declared };
	}
	const part = model.chains[chain];
	const statement = chainStatements(code)[chain];
	if (!part || !statement) return undefined;
	const next = (parseSong(code).body as Node[]).find((one) => one.start >= statement.end);
	return { name: part.name, label: part.label, ...(part.color ? { color: part.color } : {}), expression: expressionOf(statement), from: statement.start, to: next?.start ?? code.length };
}
