// A part's block in the code: from the comment lines just above `$name:` (they say what the part is, and hold its
// `// @color`) to the last line of its statement. Both editors fold a part as one block and tint its lines in the part's
// color. View state only: nothing is written to the song.
//
// To change the behavior, add a case to partBlocks.test.ts first.
import { readChains } from './chains.ts';

export interface PartBlock {
	chain: number;
	name: string;
	color?: string;
	/** Lines, 0-based, first and last included. */
	fromLine: number;
	toLine: number;
	/** The line of `$name:`: a fold keeps it in view and hides the lines after it. */
	headLine: number;
}

/** The blocks of the song's parts, in the order of the code. Empty when the code does not parse. */
export function partBlocks(code: string): PartBlock[] {
	const model = readChains(code);
	if ('error' in model) return [];
	const starts: number[] = [0];
	for (let i = 0; i < code.length; i++) if (code[i] === '\n') starts.push(i + 1);
	const lineOf = (offset: number) => {
		let low = 0;
		let high = starts.length - 1;
		while (low < high) {
			const mid = (low + high + 1) >> 1;
			if ((starts[mid] ?? Infinity) <= offset) low = mid;
			else high = mid - 1;
		}
		return low;
	};
	const lines = code.split('\n');
	let floor = 0;
	return model.chains.map((chain, index) => {
		const headLine = lineOf(chain.from);
		const toLine = lineOf(Math.max(chain.from, chain.to - 1));
		let fromLine = headLine;
		// Comment lines right above, not a blank line and not past the block before.
		while (fromLine - 1 >= floor && /^\s*\/\//.test(lines[fromLine - 1] ?? '')) fromLine--;
		floor = toLine + 1;
		return { chain: index, name: chain.name, ...(chain.color ? { color: chain.color } : {}), fromLine, toLine, headLine };
	});
}
