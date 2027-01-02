// The file of a microphone's take from the engine page (src/engine/) to the extension host: a few MB for each channel of
// reports that takes 4 MB at a time, so it goes in numbered parts, which may overtake each other.
import type { FromTake } from './audioTake.ts';
import { readBytes } from './bytesJson.ts';
import { isFields, isPositive } from './messageCheck.ts';

/** In base64 a part stays well under the 4 MB of a report. */
const PART_BYTES = 1 << 20;
/** A take is at most 180 seconds of 16-bit stereo (takeCut.ts): about 69 MB at 192 kHz, the fastest input there is. */
const MAX_PARTS = 72;

export interface TakePart {
	index: number;
	count: number;
	bytes: Uint8Array;
	seconds: number;
	bars: number;
}

export type TakeFile = Omit<Extract<FromTake, { do: 'taken' }>, 'do'>;

export function takeParts({ wav, seconds, bars }: TakeFile, size = PART_BYTES): TakePart[] {
	const count = Math.max(1, Math.ceil(wav.length / size));
	return Array.from({ length: count }, (_, index) => ({ index, count, seconds, bars, bytes: wav.subarray(index * size, (index + 1) * size) }));
}

/** A part as it came over the wire, its bytes in base64. */
export function readTakePart(value: unknown): TakePart | undefined {
	if (!isFields(value)) return undefined;
	const { index, count, seconds, bars } = value;
	const bytes = value.bytes instanceof Uint8Array ? value.bytes : readBytes(value.bytes);
	if (typeof index !== 'number' || typeof count !== 'number' || !bytes) return undefined;
	if (!isPositive(seconds) || !isPositive(bars)) return undefined;
	return Number.isInteger(index) && Number.isInteger(count) && index >= 0 && index < count && count <= MAX_PARTS ? { index, count, bytes, seconds: Number(seconds), bars: Number(bars) } : undefined;
}

/** Puts the parts of one file together. */
export class TakeJoin {
	private parts: (Uint8Array | undefined)[] = [];

	/** The whole file with its last part, whichever that is. */
	add({ index, count, bytes, seconds, bars }: TakePart): TakeFile | undefined {
		if (this.parts.length !== count) this.parts = Array.from({ length: count }, () => undefined);
		this.parts[index] = bytes;
		const all = this.parts.filter((part) => part !== undefined);
		if (all.length < count) return undefined;
		this.drop();
		const wav = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
		let at = 0;
		for (const part of all) {
			wav.set(part, at);
			at += part.length;
		}
		return { wav, seconds, bars };
	}

	drop(): void {
		this.parts = [];
	}
}
