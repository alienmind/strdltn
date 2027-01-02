// What a part plays, as the first cards of its Rack show it: the notes of a melody, or the sounds, steps and Euclid
// rhythms of a drum part, with its drum machine. Read from the code, as the clip editor reads it (clip.ts, pianoroll.ts,
// steps.ts), and written back the same way.
import { machineOf } from './rack/machines.ts';
import type { CatalogItem } from './catalog.ts';
import { chainStatements, type Edits, expressionOf, spineCall } from './chains.ts';
import { type ClipSource, readClipSource } from './clip.ts';
import { follow } from './follow.ts';
import { parseSong } from './ast.ts';
import { readMelody } from './pianoroll.ts';
import { GM_DRUM_DEFAULT, GM_DRUMS } from './gmDrums.ts';
import { readDrums, ringOf } from './steps.ts';

export interface DrumGeneratorRow {
	sound: string;
	/** One value a step, 0 to 1 (a chance below 1). */
	hits: number[];
	/** The row is an Euclid rhythm, `bd(3,8,2)`. */
	euclid?: { k: number; n: number; r: number };
}

/** `off`: the part's own notes are off, kept in a comment (`"~"/*off "..."*\/`); the card shows them dim. */
export type Generator =
	/** `from`: the first bar drawn, when the part starts with rests. */
	| { kind: 'melody'; editable: boolean; off?: boolean; from?: number; cycles: number; notes: { start: number; length: number; pitch: number }[] }
	| { kind: 'drums'; editable: boolean; off?: boolean; bank?: string; steps: number; rows: DrumGeneratorRow[] };

/** Cycles of notes the Notes card draws at most. */
const CARD_CYCLES = 4;

/** The first cycle of a melody with a note in it: a part that comes in at bar 10 would draw an empty card from bar 1. */
function firstBar(source: ClipSource, period: number): number {
	const whole = readMelody(source, period, 0);
	if ('error' in whole || !whole.notes.length) return 0;
	return Math.floor(Math.min(...whole.notes.map((n) => n.start)) + 1e-9);
}

/** What part `chain` plays, when it plays notes or drums a card can show. */
export function readGenerator(code: string, chain: number): Generator | undefined {
	const source = readClipSource(code, chain);
	if (!source) return undefined;
	const off = source.off ? { off: true } : {};
	if (source.kind === 'melody') {
		const probe = readMelody(source, 1, 0);
		const cycles = 'error' in probe ? 1 : Math.min(CARD_CYCLES, probe.period);
		const from = 'error' in probe || cycles === probe.period ? 0 : firstBar(source, probe.period);
		const melody = readMelody(source, cycles, from);
		if ('error' in melody) return { kind: 'melody', editable: false, cycles, notes: [], ...off };
		return { kind: 'melody', editable: true, ...off, ...(from ? { from } : {}), cycles, notes: melody.notes.map((n) => ({ start: n.start, length: n.length, pitch: n.pitch })) };
	}
	const drums = readDrums(source);
	const bank = source.bank ? { bank: source.bank } : {};
	if ('error' in drums) return { kind: 'drums', editable: false, steps: 16, rows: [], ...bank, ...off };
	const rows = drums.rows.map((row, i): DrumGeneratorRow => {
		const ring = ringOf(drums, i);
		return { sound: row.sound, hits: row.hits, ...(ring.euclid ? { euclid: { k: ring.k, n: ring.n, r: ring.r } } : {}) };
	});
	return { kind: 'drums', editable: true, steps: drums.steps, rows, ...bank, ...off };
}

/** `.bank("<name>")` of part `chain` set to `bank`: in place when the part has one, else at its end. */
export function bankEdits(code: string, chain: number, bank: string): Edits {
	let statement;
	try {
		statement = chainStatements(code)[chain];
	} catch {
		return { refused: 'The code does not parse right now' };
	}
	if (!statement) return { refused: 'No such part' };
	const expression = expressionOf(statement);
	const quoted = JSON.stringify(bank);
	const call = spineCall(follow(parseSong(code), expression), ['bank']);
	if (!call) return { edits: [{ from: expression.end, to: expression.end, insert: `.bank(${quoted})` }] };
	const argument = call.arguments[0];
	if (argument?.type !== 'Literal' || typeof argument.value !== 'string') return { refused: 'The .bank() of this part is not a plain name' };
	return { edits: [{ from: argument.start, to: argument.end, insert: quoted }] };
}

/** The drums Strudel plays with no `.bank()`: 16, the pads of a Drum Rack. By name, as its sound list may not be here yet. */
const STRUDEL_KIT = ['bd', 'brk', 'cb', 'cp', 'cr', 'hh', 'ht', 'lt', 'misc', 'mt', 'oh', 'rd', 'rim', 'sd', 'sh', 'tb'];

/**
 * Every sound of drum machine `bank` in the sound list, or with no bank Strudel's own drums: the pads of the Drum Rack. In
 * General MIDI order, kick first; a sound with no GM note after them, by name.
 */
export function drumKit(items: readonly CatalogItem[], bank: string | undefined): string[] {
	const kit = new Set<string>(bank === undefined ? STRUDEL_KIT : []);
	// The sound list names a bank in lower case (`rolandtr909_bd`); Strudel finds it in any case.
	// A short name (`tr909`) is the same machine, which is listed by its full one.
	const names = bank === undefined ? [] : [bank, machineOf(bank)?.bank ?? bank].map((name) => name.toLowerCase());
	for (const item of items) {
		if (item.kind !== 'sound') continue;
		if (names.includes(item.bank?.toLowerCase() ?? '')) kit.add(item.label.toLowerCase());
	}
	const note = (sound: string) => GM_DRUMS[sound] ?? GM_DRUM_DEFAULT;
	return [...kit].sort((a, b) => note(a) - note(b) || a.localeCompare(b));
}

/** The drum machines of the sound list that have every one of `sounds` (`bd`, `hh`), in name order. */
export function drumMachinesWith(items: readonly CatalogItem[], sounds: readonly string[]): string[] {
	const wanted = new Set(sounds.map((s) => s.toLowerCase().replace(/:\d+$/, '')));
	const byBank = new Map<string, Set<string>>();
	for (const item of items) {
		if (item.kind !== 'sound' || !item.bank) continue;
		const have = byBank.get(item.bank) ?? new Set<string>();
		have.add(item.label.toLowerCase());
		byBank.set(item.bank, have);
	}
	return [...byBank].filter(([, have]) => [...wanted].every((s) => have.has(s))).map(([bank]) => bank).sort((a, b) => a.localeCompare(b));
}
