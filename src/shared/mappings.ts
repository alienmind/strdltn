// The MIDI mappings of a song as rows (MAPPINGS in Music Controls), and the slider a row names. A row is named by its CC
// and line, not by an offset: a Remove changes the text, so an offset from when the rows were read points elsewhere.
import { readChains } from './chains.ts';
import type { MappingRow } from './protocol.ts';

/** The sliders of a song that a knob moves, with the CC, the line and the code. `text` has `\n` line ends. */
export function mappingRows(text: string): MappingRow[] {
	return mappingSliders(text).map(({ cc, line, code }) => ({ cc, line, code }));
}

/** Where the number of the slider starts that a row with this CC and line names in `text` now; undefined when it is gone. */
export function mappingFrom(text: string, cc: number, line: number): number | undefined {
	return mappingSliders(text).find((s) => s.cc === cc && s.line === line)?.from;
}

function mappingSliders(text: string): (MappingRow & { from: number })[] {
	const model = readChains(text);
	if ('error' in model) return [];
	return model.sliders.flatMap((s) => (s.knob === undefined ? [] : [{ from: s.from, cc: s.knob, line: s.line ?? 0, code: s.code ?? '' }]));
}
