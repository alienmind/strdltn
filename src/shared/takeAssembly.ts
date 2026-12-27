// A take of the engine page (Record, Render) on its way to the extension host: the page sends its 16-bit samples as
// raw POST bodies of about 1 MB, in order (`POST take?take=<n>&part=<i>`), then one POST with what the file is
// (`done=1&kind=&frames=&rate=&peak=&seconds=`), and the server puts the WAV together here. Raw bytes, not base64
// JSON: a render of 5 minutes is 58 MB of samples, which as base64 would be 77 MB of text through JSON.parse.
// No `vscode` import and only erasable TypeScript: the engine server runs it in Node as it is.
import { wavHeader } from './wav.ts';

export type TakeKind = 'record' | 'render';

/** What the file of a finished take is: its kind, length and rate, the loudest sample (1 is full scale), and its seconds. */
export interface TakeInfo {
	kind: TakeKind;
	frames: number;
	rate: number;
	peak: number;
	seconds: number;
}

/** A take as it reaches the host: the file, or why there is none. */
export type TakeResult = ({ ok: true; wav: Uint8Array } & Omit<TakeInfo, 'frames' | 'rate'>) | { ok: false; kind: TakeKind; error: string };

/** The longest take the server keeps: 512 MB of samples is about 46 minutes at 48 kHz. */
export const MAX_TAKE_BYTES = 512 * 1024 * 1024;
/** The largest part the page sends: 262144 frames of 4 bytes, and some room. */
export const MAX_PART_BYTES = 2 * 1024 * 1024;

const KINDS = new Set(['record', 'render']);

/** The part number of a `take` POST, or undefined. */
export function readTakePart(query: URLSearchParams): { take: number; part: number } | undefined {
	const take = Number(query.get('take'));
	const part = Number(query.get('part'));
	return Number.isInteger(take) && take > 0 && Number.isInteger(part) && part >= 0 && query.has('part') ? { take, part } : undefined;
}

/** What the last POST of a take says the file is, checked; undefined for anything else. */
export function readTakeInfo(query: URLSearchParams): ({ take: number } & TakeInfo) | undefined {
	const take = Number(query.get('take'));
	const kind = query.get('kind') ?? '';
	const n = (name: string) => Number(query.get(name));
	const info = { kind: kind as TakeKind, frames: n('frames'), rate: n('rate'), peak: n('peak'), seconds: n('seconds') };
	const counts = Number.isInteger(info.frames) && info.frames >= 0 && Number.isInteger(info.rate) && info.rate > 0;
	const measures = Number.isFinite(info.peak) && info.peak >= 0 && Number.isFinite(info.seconds) && info.seconds >= 0;
	return query.get('done') === '1' && Number.isInteger(take) && take > 0 && KINDS.has(kind) && counts && measures ? { take, ...info } : undefined;
}

interface Pending {
	parts: Uint8Array[];
	bytes: number;
}

/** The parts of the takes on their way, by take number. One page sends one take at a time; a few are kept apart. */
export class TakeAssembly {
	private readonly pending = new Map<number, Pending>();

	/** A part of a take; the reason when it is refused (out of order, too large), which drops the take. */
	add(take: number, part: number, bytes: Uint8Array): string | undefined {
		const pending = this.pending.get(take) ?? { parts: [], bytes: 0 };
		const why = part !== pending.parts.length ? `part ${part} came where ${pending.parts.length} was due` : pending.bytes + bytes.length > MAX_TAKE_BYTES ? 'the take is longer than the server keeps' : undefined;
		if (why) {
			this.pending.delete(take);
			return why;
		}
		pending.parts.push(bytes);
		pending.bytes += bytes.length;
		this.pending.set(take, pending);
		return undefined;
	}

	/** The take's WAV once its last POST came: every frame it says it has must have arrived. */
	finish(take: number, info: TakeInfo): TakeResult {
		const pending = this.pending.get(take) ?? { parts: [], bytes: 0 };
		this.pending.delete(take);
		if (pending.bytes !== info.frames * 4) return { ok: false, kind: info.kind, error: `the take came with ${pending.bytes / 4} of its ${info.frames} frames` };
		if (!info.frames) return { ok: false, kind: info.kind, error: `the ${info.kind} made no audio` };
		const wav = new Uint8Array(44 + pending.bytes);
		wav.set(wavHeader(info.frames, info.rate));
		let at = 44;
		for (const part of pending.parts) {
			wav.set(part, at);
			at += part.length;
		}
		return { ok: true, kind: info.kind, wav, peak: info.peak, seconds: info.seconds };
	}

	/** The takes still on their way. */
	get open(): number {
		return this.pending.size;
	}
}
