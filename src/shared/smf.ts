// Standard MIDI Files: a writer for format 1 and a small reader, both pure. The writer is what "Render to .mid"
// saves; the reader is for the tests (unit and integration), which parse the bytes back. Every channel event is written
// with its status byte (no running status), so a file is easy to check by eye in a hex dump. See "MIDI files" in
// doc/ARCHITECTURE.md.

/** Ticks per quarter note of the files we write. 480 is what most DAWs write. */
export const PPQ = 480;

/** One event of a track: its time in ticks from the start, and its bytes without the delta time. */
export interface SmfEvent {
	tick: number;
	/** A channel message (`0x90, 60, 100`) or a meta event (`0xff, type, ...length, ...data`). */
	bytes: number[];
}

export interface SmfTrack {
	events: SmfEvent[];
}

/** A number as a MIDI variable-length quantity: 7 bits a byte, the high bit set on every byte but the last. */
export function vlq(value: number): number[] {
	let n = Math.max(0, Math.floor(value));
	if (n > 0x0fffffff) throw new Error(`too large for a variable-length quantity: ${value}`);
	const out = [n & 0x7f];
	n >>= 7;
	while (n > 0) {
		out.unshift((n & 0x7f) | 0x80);
		n >>= 7;
	}
	return out;
}

/** Reads a variable-length quantity at `at`; returns the value and the offset after it. */
export function readVlq(bytes: Uint8Array, at: number): { value: number; next: number } {
	let value = 0;
	for (let i = 0; i < 4; i++) {
		const b = bytes[at + i];
		if (b === undefined) throw new Error('the file ends inside a variable-length quantity');
		value = (value << 7) | (b & 0x7f);
		if (!(b & 0x80)) return { value, next: at + i + 1 };
	}
	throw new Error('a variable-length quantity longer than 4 bytes');
}

function meta(type: number, data: number[]): number[] {
	return [0xff, type, ...vlq(data.length), ...data];
}

/** FF 03: the name of a track. */
export function trackName(name: string): number[] {
	return meta(0x03, [...new TextEncoder().encode(name)]);
}

/** FF 51: microseconds per quarter note, from beats per minute. */
export function tempo(bpm: number): number[] {
	const us = Math.max(1, Math.min(0xffffff, Math.round(60_000_000 / bpm)));
	return meta(0x51, [(us >> 16) & 0xff, (us >> 8) & 0xff, us & 0xff]);
}

/** FF 58: a time signature; `4/4` with 24 clocks a click and 8 thirty-seconds a quarter, as DAWs write it. */
export function timeSignature(numerator = 4, denominator = 4): number[] {
	return meta(0x58, [numerator, Math.round(Math.log2(denominator)), 24, 8]);
}

/**
 * The order of events on the same tick: meta events first (a name, a tempo), then note offs, then everything else. A
 * note that ends where the next one of the same pitch starts is then turned off before it is turned on again.
 */
function rank(bytes: number[]): number {
	const [status = 0, , velocity] = bytes;
	if (status === 0xff) return 0;
	const kind = status & 0xf0;
	if (kind === 0x80 || (kind === 0x90 && velocity === 0)) return 1;
	return 2;
}

function trackBytes(track: SmfTrack): number[] {
	const events = track.events.map((e, i) => ({ ...e, i })).sort((a, b) => a.tick - b.tick || rank(a.bytes) - rank(b.bytes) || a.i - b.i);
	const out: number[] = [];
	let tick = 0;
	for (const event of events) {
		if (event.bytes[0] === 0xff && event.bytes[1] === 0x2f) continue;
		const at = Math.max(tick, Math.round(event.tick));
		out.push(...vlq(at - tick), ...event.bytes);
		tick = at;
	}
	// FF 2F 00, the end of the track, on the last event's tick.
	out.push(0, 0xff, 0x2f, 0);
	return out;
}

const u32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const u16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** A format 1 file: `MThd` with the track count and the ticks per quarter, then one `MTrk` per track. */
export function writeSmf(tracks: SmfTrack[], ppq = PPQ): Uint8Array {
	const out: number[] = [...ascii('MThd'), ...u32(6), ...u16(1), ...u16(tracks.length), ...u16(ppq)];
	for (const track of tracks) {
		const body = trackBytes(track);
		out.push(...ascii('MTrk'), ...u32(body.length), ...body);
	}
	return Uint8Array.from(out);
}

export interface ReadTrack {
	name?: string;
	events: SmfEvent[];
	/** Note ons with a velocity above 0. */
	noteOns: number;
}

/** Parses a Standard MIDI File, running status and SysEx included. Throws on a file that is not one. */
export function readSmf(bytes: Uint8Array): { format: number; ppq: number; tracks: ReadTrack[] } {
	const text = (at: number) => String.fromCharCode(...bytes.slice(at, at + 4));
	// A read past the end is 0, as a shift of `undefined` would give: the length checks below then report the file.
	const byte = (at: number) => bytes[at] ?? 0;
	const n32 = (at: number) => ((byte(at) << 24) | (byte(at + 1) << 16) | (byte(at + 2) << 8) | byte(at + 3)) >>> 0;
	const n16 = (at: number) => (byte(at) << 8) | byte(at + 1);
	if (text(0) !== 'MThd') throw new Error('no MThd header');
	const headerLength = n32(4);
	const format = n16(8);
	const count = n16(10);
	const ppq = n16(12);
	let at = 8 + headerLength;
	const tracks: ReadTrack[] = [];
	for (let t = 0; t < count; t++) {
		if (text(at) !== 'MTrk') throw new Error(`track ${t + 1}: no MTrk header`);
		const length = n32(at + 4);
		const end = at + 8 + length;
		if (end > bytes.length) throw new Error(`track ${t + 1}: longer than the file`);
		tracks.push(readTrack(bytes, at + 8, end, t + 1));
		at = end;
	}
	return { format, ppq, tracks };
}

/** One track, from after its MTrk header to `end`. `number` counts from 1, for the errors. */
function readTrack(bytes: Uint8Array, start: number, end: number, number: number): ReadTrack {
	let p = start;
	let tick = 0;
	let status = 0;
	const track: ReadTrack = { events: [], noteOns: 0 };
	let ended = false;
	while (p < end) {
		const delta = readVlq(bytes, p);
		tick += delta.value;
		p = delta.next;
		let first = bytes[p] ?? 0;
		if (first === 0xff) {
			const type = bytes[p + 1] ?? 0;
			const len = readVlq(bytes, p + 2);
			const data = [...bytes.slice(len.next, len.next + len.value)];
			track.events.push({ tick, bytes: [0xff, type, ...data] });
			if (type === 0x03) track.name = new TextDecoder().decode(Uint8Array.from(data));
			p = len.next + len.value;
			if (type === 0x2f) {
				ended = true;
				break;
			}
			continue;
		}
		if (first === 0xf0 || first === 0xf7) {
			const len = readVlq(bytes, p + 1);
			track.events.push({ tick, bytes: [first, ...bytes.slice(len.next, len.next + len.value)] });
			p = len.next + len.value;
			continue;
		}
		if (first & 0x80) {
			status = first;
			p++;
		} else if (!status) throw new Error(`track ${number}: a data byte without a status`);
		first = status;
		const size = (first & 0xf0) === 0xc0 || (first & 0xf0) === 0xd0 ? 1 : 2;
		const data = [...bytes.slice(p, p + size)];
		p += size;
		track.events.push({ tick, bytes: [first, ...data] });
		if ((first & 0xf0) === 0x90 && (data[1] ?? 0) > 0) track.noteOns++;
	}
	if (!ended) throw new Error(`track ${number}: no end-of-track event`);
	return track;
}
