// The first two cards of a drum part's Rack. `s("~ cp").bank("RolandTR909")` says "this rhythm of these sounds on this
// drum machine", so its `s` (or `sound`) and `bank` calls are not two text boxes but a pair: a Sequence card (the
// string as an inline step grid, one row per sound, an Euclid row with its ring) and a Drum Rack card (the machine and
// a pad per sound). The grid reads and writes with the step sequencer's own model (steps.ts); a part in clip form shows
// one clip, the one asked for or the one playing (drumScene.ts). See "Drum parts" under "Rack" in doc/ARCHITECTURE.md.
//
// To change the behavior, add a case to drums.test.ts first.
import type { Edits } from '../chains.ts';
import { readClipSource } from '../clip.ts';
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
	drumRack: { bank?: string; sounds: string[]; help?: CardHelp };
	/** The ids of the chain's cards the pair stands for: the `s` (or `sound`) and `bank` cards. */
	claims: string[];
}

const SOUND_CALLS = ['s', 'sound'];

/** The Sequence and Drum Rack of part `rack` when it is a drum part; `clip` picks a clip of a part in clip form. */
export function readDrumPart(code: string, rack: Rack, clip?: string): DrumPart | undefined {
	const source = readClipSource(code, rack.chain, clip);
	if (source?.kind !== 'drums') return undefined;
	const claims = rack.cards.filter((c) => c.section === 'source' && !c.bypassed && (SOUND_CALLS.includes(c.kind) || c.kind === 'bank' || (c.id === 'source' && SOUND_CALLS.includes(c.title)))).map((c) => c.id);
	const drums = readDrums(source);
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

export type SequenceChange = { row: number; step: number } | { row: number; euclid: { k: number; n: number; r: number } };

/** A cell clicked (on or off) or a ring turned in the Sequence card: the step sequencer's edit of the part's string. */
export function sequenceEdits(code: string, chain: number, clip: string | undefined, change: SequenceChange): Edits {
	const source = readClipSource(code, chain, clip);
	if (source?.kind !== 'drums') return { refused: 'The part plays no drums' };
	const drums = readDrums(source);
	if ('error' in drums) return { refused: drums.error };
	if (!drums.rows[change.row]) return { refused: 'No such row' };
	const next: Drums = 'step' in change ? toggleStep(drums, change.row, change.step) : setEuclid(drums, change.row, change.euclid.k, change.euclid.n, change.euclid.r);
	return drumEdits(code, source, next);
}

/** The help over the Sequence and Drum Rack titles: what each does, and the reference of `s` (or `sound`) and `bank`. */
export function withDrumHelp(drums: DrumPart, docsOf: readonly FunctionDoc[]): DrumPart {
	const sequence = callsHelp([drums.sequence.call], docsOf, (name) => name, 'Sequence: the rhythm of the part, one row per sound and one cell per step of its string. A click on a cell writes the string.');
	const drumRack = callsHelp(['bank'], docsOf, (name) => name, 'Drum Rack: the drum machine the sounds come from, and a pad per sound. A pad plays its sound.');
	return { ...drums, sequence: { ...drums.sequence, help: sequence }, drumRack: { ...drums.drumRack, help: drumRack } };
}
