// A clip as MIDI: the notes a part plays over some bars as a .mid file, and the tracks of a .mid file as the string of a
// clip. The menu of a clip in the Arrangement uses it to copy, paste, export and import. See "MIDI clips" in
// doc/ARCHITECTURE.md.
import type { ClipKind } from './clip.ts';
import { GM_DRUMS } from './gmDrums.ts';
import { type MidiNote, noteEvents, partName, type RenderHap, hapToNote } from './midiRender.ts';
import { type RollNote, writeMelody } from './pianoroll.ts';
import { type ReadTrack, readSmf, type SmfTrack, tempo, timeSignature, trackName, writeSmf } from './smf.ts';
import { drumsOnGrid, writeDrums } from './steps.ts';

/** The loudest note of a clip whose velocities come from the part's gain. */
const LOUDEST = 100;
/** The grids a note's time may snap to, in steps a bar: straight ones and triplets, the coarsest that fits is taken. */
const GRIDS = [4, 8, 12, 16, 24, 32, 48];
/** How far a note may be from its grid, in bars: a 64th note is 0.0156. */
const TOLERANCE = 0.004;

/** One instrument of a .mid file, its notes in bars from the start of the file. */
export interface MidiInstrument {
	name: string;
	kind: ClipKind;
	notes: MidiNote[];
	/** From the first bar with a note to the last, whole bars. */
	from: number;
	bars: number;
}

/**
 * The notes that start in bars `start` to `start + bars`, counted from the clip's first bar. A part that sets no
 * velocity has its gain as one, which is its place in the mix: a quiet pad would be 13 of 127. Those are raised together
 * until the loudest is `LOUDEST`.
 */
export function clipNotes(haps: readonly RenderHap[], start: number, bars: number): MidiNote[] {
	const inside = haps.filter((hap) => hap.begin >= start - 1e-9 && hap.begin < start + bars - 1e-9);
	const notes = inside.flatMap((hap) => {
		const note = hapToNote(hap);
		return note ? [{ ...note, start: Math.max(0, note.start - start), end: Math.min(bars, note.end - start) }] : [];
	});
	const played = inside.some((hap) => typeof hap.value === 'object' && hap.value !== null && hap.value.velocity !== undefined);
	const peak = Math.max(0, ...notes.map((note) => note.velocity));
	if (played || !peak) return notes;
	return notes.map((note) => ({ ...note, velocity: Math.max(1, Math.round((note.velocity / peak) * LOUDEST)) }));
}

/** The .mid file of one clip, which starts on its first bar. */
export function clipFile(name: string, cps: number, bars: number, notes: MidiNote[]): Uint8Array {
	const head: SmfTrack = { events: [{ tick: 0, bytes: tempo((cps > 0 ? cps : 0.5) * 240) }, { tick: 0, bytes: timeSignature(4, 4) }] };
	return writeSmf([head, { events: [{ tick: 0, bytes: trackName(name) }, ...noteEvents(notes, bars)] }]);
}

/** `song.strudel`, `$pad`, bar 38 -> `song.pad.bar39.mid`. Bars are counted from 1 in the name, as the ruler shows them. */
export function clipFileName(song: string, chain: string, start: number): string {
	const safe = (text: string) => text.replace(/[^\w.-]+/g, '_');
	return `${safe(song.replace(/\.strudel$/i, '')) || 'song'}.${safe(partName(chain))}.bar${start + 1}.mid`;
}

/** The instruments of a .mid file: one per track and channel that has notes. Throws on a file that is not one. */
export function midiInstruments(bytes: Uint8Array): MidiInstrument[] {
	const file = readSmf(bytes);
	if (file.ppq & 0x8000 || !file.ppq) throw new Error('its times are in seconds (SMPTE), not in beats');
	const perBar = barTicks(file.tracks, file.ppq);
	return file.tracks.flatMap((track, index) => {
		const notes = trackNotes(track, perBar);
		const channels = [...new Set(notes.map((note) => note.channel))].sort((a, b) => a - b);
		return channels.map((channel) => {
			const own = notes.filter((note) => note.channel === channel);
			const from = Math.floor(Math.min(...own.map((note) => note.start)) + TOLERANCE);
			const last = Math.max(...own.map((note) => Math.max(note.start + TOLERANCE, note.end - TOLERANCE)));
			const name = track.name?.trim() || `track ${index + 1}`;
			return { name: channels.length > 1 ? `${name} ch ${channel}` : name, kind: channel === 10 ? ('drums' as const) : ('melody' as const), notes: own, from, bars: Math.max(1, Math.ceil(last) - from) };
		});
	});
}

/** The ticks of one bar, from the file's first time signature (4/4 without one). */
function barTicks(tracks: readonly ReadTrack[], ppq: number): number {
	for (const track of tracks) {
		const event = track.events.find((e) => e.bytes[0] === 0xff && e.bytes[1] === 0x58);
		const [, , numerator, power] = event?.bytes ?? [];
		if (numerator && power !== undefined) return (ppq * 4 * numerator) / 2 ** power;
	}
	return ppq * 4;
}

function trackNotes(track: ReadTrack, perBar: number): MidiNote[] {
	const open = new Map<string, MidiNote[]>();
	const notes: MidiNote[] = [];
	const end = (track.events.at(-1)?.tick ?? 0) / perBar;
	for (const { tick, bytes } of track.events) {
		const [status = 0, pitch = 0, velocity = 0] = bytes;
		const type = status & 0xf0;
		if (type !== 0x90 && type !== 0x80) continue;
		const channel = (status & 0x0f) + 1;
		const key = `${channel}:${pitch}`;
		if (type === 0x90 && velocity > 0) {
			// A note without an end holds to the end of its track.
			const note = { start: tick / perBar, end, pitch, velocity, channel };
			notes.push(note);
			open.set(key, [...(open.get(key) ?? []), note]);
		} else {
			const note = open.get(key)?.shift();
			if (note) note.end = tick / perBar;
		}
	}
	return notes;
}

/** `bars` bars of an instrument as the string of a clip, from its bar `from` on. */
export function clipText(instrument: Pick<MidiInstrument, 'kind' | 'notes'>, from: number, bars: number): string {
	const notes = instrument.notes.filter((note) => note.start >= from - TOLERANCE && note.start < from + bars - TOLERANCE).map((note) => ({ ...note, start: Math.max(0, note.start - from), end: note.end - from }));
	return instrument.kind === 'drums' ? drumText(notes, bars) : melodyText(notes, bars);
}

function melodyText(notes: MidiNote[], bars: number): string {
	const grid = gridOf(notes.flatMap((note) => [note.start, note.end])) ?? gridOf(notes.map((note) => note.start)) ?? 48;
	const snapped = notes.flatMap((note): RollNote[] => {
		const start = Math.round(note.start * grid) / grid;
		if (start >= bars) return [];
		const length = Math.max(1, Math.round((note.end - start) * grid)) / grid;
		return [{ start, length, pitch: note.pitch, velocity: 1, chance: 1 }];
	});
	return writeMelody(snapped, bars, 'names', false).notes;
}

function drumText(notes: MidiNote[], bars: number): string {
	const grid = gridOf(notes.map((note) => note.start)) ?? 48;
	const hits = notes.map((note) => ({ at: Math.round(note.start * grid), value: drumName(note.pitch) }));
	const cycles = Array.from({ length: bars }, (_, bar) => {
		const list = hits.filter((hit) => Math.floor(hit.at / grid) === bar).map((hit) => ({ begin: (hit.at % grid) / grid, value: hit.value, chance: 1 }));
		const drums = drumsOnGrid(list);
		return 'error' in drums ? '~' : writeDrums({ ...drums, merged: false });
	});
	const [first = '~'] = cycles;
	if (cycles.every((cycle) => cycle === first)) return first;
	return `<${cycles.map((cycle) => (/[\s,]/.test(cycle) ? `[${cycle}]` : cycle)).join(' ')}>`;
}

/** The drum word of a General MIDI drum note: the nearest one we have a word for, so no hit is lost. */
function drumName(pitch: number): string {
	const words = Object.entries(GM_DRUMS);
	return words.reduce((best, word) => (Math.abs(word[1] - pitch) < Math.abs(best[1] - pitch) ? word : best), words[0] ?? ['bd', 36])[0];
}

/** The coarsest grid all times fall on. */
function gridOf(times: readonly number[]): number | undefined {
	return GRIDS.find((grid) => times.every((time) => Math.abs(time * grid - Math.round(time * grid)) <= TOLERANCE * grid));
}
