// The song's length in bars, as the Bars field of Music Controls sets it. One bar is one cycle, as Music Controls
// count. The length lives in the song itself, in whichever form the song already has:
//
//   - clip form (partClips.ts): every part's selector padded with `~@n` or cut at the new end (`fitRuns`; one shorter
//     than the song was is first written out to the old end, where it looped, `loopRuns`), and every
//     automation curve (`/*auto`, autoCode.ts) held on or cut, since both add up to the song's length;
//   - a list of scenes (scenes.ts): its last scene grows, or the ones behind the new end go;
//   - a `// @length N` header: its number;
//   - neither: a `// @length N` header line after the leading comments (songHeader.ts).
//
// A song arranged with `arrange()` says its length in its bar counts; the field leaves that to the code.
import { songBars } from './arrangement.ts';
import { parseSong } from './ast.ts';
import { fitCurveEdits } from './autoCode.ts';
import type { Edits } from './chains.ts';
import { LENGTH_HEADER, MAX_SONG_LENGTH, parseArrangement } from './controls.ts';
import { sortEdits } from './marks.ts';
import { fitRuns, loopRuns, partForms, writeRuns } from './partClips.ts';
import { sceneListEdit } from './scenes.ts';
import { headerEdits, type TextEdit } from './songHeader.ts';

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
	const sorted = sortEdits([...selectors.edits, ...lengthHeaderEdits(code, bars, selectors.found), ...sceneEdits(code, bars), ...curves.edits]);
	return sorted ? { edits: sorted } : { refused: 'An automation curve overlaps a selector' };
}

/** The list of scenes at `bars`: the last one grows, or the scenes behind the new end go. */
function sceneEdits(code: string, bars: number): TextEdit[] {
	const { sections } = parseArrangement(code);
	const kept = sections.filter((scene) => scene.start < bars).map((scene, i, all) => (i === all.length - 1 ? { ...scene, cycles: bars - scene.start } : scene));
	return kept.length ? sceneListEdit(code, songBars(sections), kept) : [];
}

/** Every part in clip form with its selector fitted to `bars`; `found` says whether the song has any. */
function selectorEdits(code: string, bars: number): { edits: TextEdit[]; found: boolean } {
	const edits: TextEdit[] = [];
	const before = songBars(parseArrangement(code).sections);
	let found = false;
	for (const form of partForms(code)) {
		if (form.form !== 'clips') continue;
		found = true;
		const { selector, runs } = form.clips;
		const insert = writeRuns(fitRuns(loopRuns(runs, before), bars));
		if (insert !== selector.text) edits.push({ from: selector.from, to: selector.to, insert });
	}
	return { edits, found };
}

/** The `// @length` header set to `bars`, or a new one when the song has no other place for its length. */
function lengthHeaderEdits(code: string, bars: number, hasSelectors: boolean): TextEdit[] {
	return headerEdits(code, LENGTH_HEADER, String(bars), `// @length ${bars}`, !hasSelectors);
}
