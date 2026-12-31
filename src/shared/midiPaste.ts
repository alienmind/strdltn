// An instrument of a .mid file put into a song: as a clip of the part it was dropped on when that part has clips of one
// string and plays the same kind of notes, else as a new part of its own at the end of the parts.
import { chainStatements, readChains } from './chains.ts';
import { clipKinds } from './clip.ts';
import { clipGesture } from './clipEdit.ts';
import { clipText, type MidiInstrument } from './midiClip.ts';
import { firstClip, partForm, writeRuns } from './partClips.ts';

/** The sound of a new melody part: an oscillator of the engine, so it needs no sample pack. */
const NEW_SOUND = 'triangle';

export interface PastedMidi {
	code: string;
	/** The new part's name, when the notes did not go into the part asked for. */
	part?: string;
	/** Bars of the instrument that did not fit before the end of the song. */
	cut: number;
}

/**
 * The song with `instrument` at bar `to`, in part `chain` when it can take it. `total` is the song's length in bars: a
 * clip never makes the song longer, so what runs past the end is cut.
 */
export function pasteInstrument(code: string, chain: number | undefined, to: number, instrument: MidiInstrument, total: number): PastedMidi | { refused: string } {
	if (!Number.isInteger(total) || total < 1) return { refused: 'the song is not a whole number of bars long' };
	if (!Number.isInteger(to) || to < 0 || to >= total) return { refused: `bar ${to + 1} is not in the song` };
	if (!instrument.notes.length) return { refused: `${instrument.name} has no notes` };
	const bars = Math.min(instrument.bars, total - to);
	const cut = instrument.bars - bars;
	const text = clipText(instrument, instrument.from, bars);
	if (chain !== undefined && partForm(code, chain).form !== 'other' && clipKinds(code)[chain] === instrument.kind) {
		const pasted = clipGesture(code, chain, { op: 'paste', to }, total, { text, bars, kind: instrument.kind });
		if (!('refused' in pasted)) return { code: pasted.code, cut };
	}
	return newPart(code, instrument, text, { to, bars, total, cut });
}

function newPart(code: string, instrument: MidiInstrument, text: string, at: { to: number; bars: number; total: number; cut: number }): PastedMidi | { refused: string } {
	const model = readChains(code);
	if ('error' in model) return { refused: 'the code does not parse right now' };
	const part = partNameFor(instrument.name, model.chains.map((c) => c.name));
	const key = firstClip(part);
	const selector = writeRuns([{ bars: at.to }, { key, bars: at.bars }, { bars: at.total - at.to - at.bars }]);
	const call = instrument.kind === 'drums' ? 's' : 'note';
	const sound = instrument.kind === 'drums' ? '' : `.s("${NEW_SOUND}")`;
	const line = `$${part}: ${call}("${selector}".pickRestart({ ${key}: "${text}" }))${sound}`;
	const end = chainStatements(code).at(-1)?.end ?? code.trimEnd().length;
	// After the rest of the last part's line, so a comment there stays with its part.
	const newline = code.indexOf('\n', end);
	const cut = newline < 0 ? code.length : newline;
	return { code: `${code.slice(0, cut)}${cut ? '\n' : ''}${line}${code.slice(cut)}`, part, cut: at.cut };
}

/** A track's name as a part's: `Bass 1` -> `bass1`; `midi` for a name with no letter; a number after a name in use. */
function partNameFor(name: string, taken: readonly string[]): string {
	const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '').replace(/^\d+/, '') || 'midi';
	const used = new Set(taken.map((t) => t.toLowerCase()));
	for (let i = 1; ; i++) {
		const candidate = i > 1 ? `${base}${i}` : base;
		if (!used.has(candidate)) return candidate;
	}
}
