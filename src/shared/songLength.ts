// The song's length in bars, as the Bars field of Music Controls sets it. One bar is one cycle, as Music Controls
// count. The length lives in the song itself, in whichever form the song already has:
//
//   - clip form (partClips.ts): every part's selector padded with `~@n` or cut at the new end (`fitRuns`), and every
//     automation curve (`/*auto`, autoCode.ts) held on or cut, since both add up to the song's length;
//   - a `// @length N` header: its number;
//   - neither: a `// @length N` header line after the leading comments.
//
// A song arranged with `arrange()` says its length in its bar counts; the field leaves that to the code.
import { parseSong } from './ast.ts';
import { fitCurveEdits } from './autoCode.ts';
import type { Edits } from './chains.ts';
import { LENGTH_HEADER, MAX_SONG_LENGTH, parseArrangement } from './controls.ts';
import { sortEdits } from './marks.ts';
import { fitRuns, partForms, writeRuns } from './partClips.ts';

type TextEdit = { from: number; to: number; insert: string };

/** The edits that make the song `bars` long, as one undo step; or why the field cannot. */
export function songLengthEdits(code: string, bars: number): Edits {
	if (!Number.isInteger(bars) || bars < 1 || bars > MAX_SONG_LENGTH) return { refused: `A song is 1 to ${MAX_SONG_LENGTH} bars long` };
	try {
		parseSong(code);
	} catch {
		return { refused: 'The code does not parse right now' };
	}
	const fixed = parseArrangement(code).lengthFixed;
	if (fixed) return { refused: fixed };
	const selectors = selectorEdits(code, bars);
	const curves = fitCurveEdits(code, bars);
	if ('refused' in curves) return curves;
	const sorted = sortEdits([...selectors.edits, ...headerEdits(code, bars, selectors.found), ...curves.edits]);
	return sorted ? { edits: sorted } : { refused: 'An automation curve overlaps a selector' };
}

/** Every part in clip form with its selector fitted to `bars`; `found` says whether the song has any. */
function selectorEdits(code: string, bars: number): { edits: TextEdit[]; found: boolean } {
	const edits: TextEdit[] = [];
	let found = false;
	for (const form of partForms(code)) {
		if (form.form !== 'clips') continue;
		found = true;
		const { selector, runs } = form.clips;
		const insert = writeRuns(fitRuns(runs, bars));
		if (insert !== selector.text) edits.push({ from: selector.from, to: selector.to, insert });
	}
	return { edits, found };
}

/** The `// @length` header set to `bars`, or a new one when the song has no other place for its length. */
function headerEdits(code: string, bars: number, hasSelectors: boolean): TextEdit[] {
	const match = LENGTH_HEADER.exec(code);
	if (match) {
		const [whole, written = ''] = match;
		const from = match.index + whole.indexOf(written);
		return written === String(bars) ? [] : [{ from, to: from + written.length, insert: String(bars) }];
	}
	if (hasSelectors) return [];
	const at = afterLeadingComments(code);
	const line = `// @length ${bars}`;
	return [{ from: at, to: at, insert: at === code.length && code.length && !code.endsWith('\n') ? `\n${line}` : `${line}\n` }];
}

/** The offset after the `//` lines the song starts with (its title, author, notes): 0 when it starts with code. */
function afterLeadingComments(code: string): number {
	let at = 0;
	while (at < code.length) {
		const end = code.indexOf('\n', at);
		if (!/^\s*\/\//.test(code.slice(at, end < 0 ? code.length : end))) break;
		if (end < 0) return code.length;
		at = end + 1;
	}
	return at;
}
