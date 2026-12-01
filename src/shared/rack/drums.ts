// The first two cards of a drum part's Rack. `s("~ cp").bank("RolandTR909")` says "this rhythm of these sounds on this
// drum machine", so its `s` (or `sound`) and `bank` calls are not two text boxes but a pair: a Sequence card (the
// string as an inline step grid, one row per sound, an Euclid row with its ring) and a Drum Rack card (the machine and
// a pad per sound). The grid reads and writes with the step sequencer's own model (steps.ts); a part in clip form shows
// one clip, the one asked for or the one playing (drumScene.ts). A row the string does not play yet is listed in
// `// @drums bd sd hh` above the part: the Sequence shows it from the first click on its pad, before it has a hit. See
// "Drum parts" under "Rack" in doc/ARCHITECTURE.md.
//
// To change the behavior, add a case to drums.test.ts first.
import { type Edits, readChains } from '../chains.ts';
import { type ClipSource, readClipSource } from '../clip.ts';
import { drumBase } from '../gmDrums.ts';
import { findTagComment, tagCommentEdit } from '../tagComment.ts';
import { drumEdits, type Drums, readDrums, ringOf, setEuclid, toggleStep } from '../steps.ts';
import { callsHelp } from './help.ts';
import type { FunctionDoc } from '../catalog.ts';
import type { CardHelp, Rack } from './types.ts';

export interface SequenceRow {
	sound: string;
	/** One value a step: 0 off, else the chance it plays. */
	hits: number[];
	/** The row is an Euclid rhythm: `bd(3,8,2)` or a ring set by hand. */
	euclid?: { k: number; n: number; r: number };
}

export interface DrumPart {
	sequence: {
		/** The call whose string the grid is: `s` or `sound`. */
		call: string;
		/** The string as written, for the folded card. */
		text?: string;
		steps: number;
		rows: SequenceRow[];
		editable: boolean;
		/** Why the grid is read-only: a part built by code, a string that changes from cycle to cycle. */
		reason?: string;
		/** A part in clip form: the clip shown, and every clip of the part. */
		clip?: string;
		clips?: string[];
		/** The part's own notes are off, kept in a comment. */
		off?: boolean;
		help?: CardHelp;
	};
	/** `sounds`: the rows of the Sequence. `kit`: every sound of the drum machine, from the sound list. */
	drumRack: { bank?: string; sounds: string[]; kit?: string[]; help?: CardHelp };
	/** The ids of the chain's cards the pair stands for: the `s` (or `sound`) and `bank` cards. */
	claims: string[];
}

const SOUND_CALLS = ['s', 'sound'];

/** The Sequence and Drum Rack of part `rack` when it is a drum part; `clip` picks a clip of a part in clip form. */
export function readDrumPart(code: string, rack: Rack, clip?: string): DrumPart | undefined {
	const source = readClipSource(code, rack.chain, clip);
	if (source?.kind !== 'drums') return undefined;
	const claims = rack.cards.filter((c) => c.section === 'source' && !c.bypassed && (SOUND_CALLS.includes(c.kind) || c.kind === 'bank' || (c.id === 'source' && SOUND_CALLS.includes(c.title)))).map((c) => c.id);
	const drums = withListed(readDrums(source), listedDrums(code, rack.chain));
	const base = {
		call: source.call ?? 's',
		...(source.literal ? { text: source.literal.text } : {}),
		...(source.clip ? { clip: source.clip, clips: source.clips ?? [] } : {}),
		...(source.off ? { off: true } : {}),
	};
	if ('error' in drums) {
		return { sequence: { ...base, steps: 16, rows: [], editable: false, reason: drums.error }, drumRack: { ...(source.bank ? { bank: source.bank } : {}), sounds: [] }, claims };
	}
	const rows = drums.rows.map((row, i): SequenceRow => {
		const ring = ringOf(drums, i);
		return { sound: row.sound, hits: row.hits, ...(ring.euclid ? { euclid: { k: ring.k, n: ring.n, r: ring.r } } : {}) };
	});
	return {
		sequence: { ...base, steps: drums.steps, rows, editable: true },
		drumRack: { ...(source.bank ? { bank: source.bank } : {}), sounds: rows.map((r) => r.sound) },
		claims,
	};
}

/** The Sequence has a row for pad `pad`: `bd:3` and `BD` are rows of the pad `bd`, as a pad click takes them out. */
export function padInUse(sounds: readonly string[], pad: string): boolean {
	const base = drumBase(pad);
	return sounds.some((s) => drumBase(s) === base);
}

/** A cell or a ring of the Sequence, or a pad of the Drum Rack: `pad` turns the sound's row on or off. */
export type SequenceChange = { row: number; step: number } | { row: number; euclid: { k: number; n: number; r: number } } | { pad: string };

/** A cell clicked (on or off) or a ring turned in the Sequence card: the step sequencer's edit of the part's string. */
export function sequenceEdits(code: string, chain: number, clip: string | undefined, change: SequenceChange): Edits {
	const source = readClipSource(code, chain, clip);
	if (source?.kind !== 'drums') return { refused: 'The part plays no drums' };
	const listed = listedDrums(code, chain);
	const drums = withListed(readDrums(source), listed);
	if ('error' in drums) return { refused: drums.error };
	if ('pad' in change) return padEdits(code, chain, source, drums, change.pad);
	if (!drums.rows[change.row]) return { refused: 'No such row' };
	const next: Drums = 'step' in change ? toggleStep(drums, change.row, change.step) : setEuclid(drums, change.row, change.euclid.k, change.euclid.n, change.euclid.r);
	return withEmptyList(code, listed.from, next, drumEdits(code, source, next));
}

/**
 * The string edit plus `// @drums` set to the rows without a hit: the string drops a row whose last hit goes, so the
 * list is what keeps it in the grid. A row that gets its first hit leaves the list; the list goes when it is empty. One
 * edit list, so the comment and the string are one undo.
 */
function withEmptyList(code: string, from: number, drums: Drums, string: Edits): Edits {
	if ('refused' in string || from < 0) return string;
	const empty = [...new Set(drums.rows.filter((r) => !r.hits.some((h) => h > 0)).map((r) => r.sound))];
	const comment = tagCommentEdit(code, from, 'drums', empty.length ? empty.join(' ') : undefined);
	return { edits: [...(comment ? [comment] : []), ...string.edits] };
}

const SOUND_WORD = /^[\w.:#-]+$/;

/** The sounds of `// @drums` above part `chain`, and where the part starts. */
function listedDrums(code: string, chain: number): { sounds: string[]; from: number } {
	const model = readChains(code);
	const from = 'error' in model ? undefined : model.chains[chain]?.from;
	if (from === undefined) return { sounds: [], from: -1 };
	const found = findTagComment(code, from, 'drums');
	return { sounds: found ? found.value.split(/\s+/).filter((s) => SOUND_WORD.test(s)) : [], from };
}

/** The rows of the string, then an empty row for each listed sound the string does not play: the string keeps its order. */
function withListed(drums: Drums | { error: string }, listed: { sounds: string[] }): Drums | { error: string } {
	if ('error' in drums) return drums;
	const have = new Set(drums.rows.map((r) => drumBase(r.sound)));
	const extra = [...new Set(listed.sounds)].filter((s) => !have.has(drumBase(s))).map((sound) => ({ sound, hits: new Array<number>(drums.steps).fill(0) }));
	return extra.length ? { ...drums, rows: [...drums.rows, ...extra] } : drums;
}

/**
 * A pad clicked: a sound without a row gets one, listed in `// @drums` so it shows before its first hit; a sound with a
 * row loses it, its hits taken out of the string and its name out of the list. The pad `bd` is the row `bd:3` or `BD`
 * too (`drumBase`): the pads are named from the sound list, the string as the hand wrote it.
 */
function padEdits(code: string, chain: number, source: ClipSource, drums: Drums, sound: string): Edits {
	if (!SOUND_WORD.test(sound)) return { refused: `Not a sound name: ${sound}` };
	const { from } = listedDrums(code, chain);
	if (from < 0) return { refused: 'No such part' };
	const on = padInUse(drums.rows.map((r) => r.sound), sound);
	const next = { ...drums, rows: on ? drums.rows.filter((r) => !padInUse([r.sound], sound)) : [...drums.rows, { sound, hits: new Array<number>(drums.steps).fill(0) }] };
	return withEmptyList(code, from, next, on ? drumEdits(code, source, next) : { edits: [] });
}

/** The help over the Sequence and Drum Rack titles: what each does, and the reference of `s` (or `sound`) and `bank`. */
export function withDrumHelp(drums: DrumPart, docsOf: readonly FunctionDoc[]): DrumPart {
	const sequence = callsHelp([drums.sequence.call], docsOf, (name) => name, 'Sequence: the rhythm of the part, one row per sound and one cell per step of its string. A click on a cell writes the string.');
	const drumRack = callsHelp(['bank'], docsOf, (name) => name, 'Drum Rack: the drum machine the sounds come from, and a pad per sound. A pad plays its sound.');
	return { ...drums, sequence: { ...drums.sequence, help: sequence }, drumRack: { ...drums.drumRack, help: drumRack } };
}
