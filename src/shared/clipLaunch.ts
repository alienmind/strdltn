// Launching one clip of the Session grid, as Live does: one part leaves the song and loops one section from the next
// bar line, or stops there, while the other parts go on. This is performance state, as automation playback is: the code
// is not written. The engine keeps, per part, a timeline of segments and answers each query of the part's pattern
// from it (src/webview/main.ts, `launchable`). The time arithmetic is here, without Strudel, so it can be tested.

export type ClipMode = { kind: 'song' } | { kind: 'stop' } | { kind: 'loop'; start: number; length: number };

/** From cycle `from` on (until the next segment), the part plays as `mode` says. */
export interface ClipSegment {
	from: number;
	mode: ClipMode;
}

/** A stretch of a query: silent when `offset` is undefined, else the part's pattern played `offset` cycles early. */
export interface ClipPiece {
	begin: number;
	end: number;
	offset?: number;
}

/**
 * The pieces of the query from `begin` to `end` for a part with `segments` (sorted by `from`). Before the first
 * segment, and in a `song` segment, the part plays as the song (offset 0). In a `loop` segment, cycle `t` plays what
 * the song plays at `start + ((t - from) mod length)`: one piece per pass of the loop.
 */
export function clipPieces(segments: readonly ClipSegment[], begin: number, end: number): ClipPiece[] {
	const pieces: ClipPiece[] = [];
	const first = segments[0];
	if (!first || begin < first.from) pieces.push({ begin, end: Math.min(end, first?.from ?? end), offset: 0 });
	segments.forEach((segment, i) => {
		const from = Math.max(begin, segment.from);
		const to = Math.min(end, segments[i + 1]?.from ?? Infinity);
		if (from >= to) return;
		const mode = segment.mode;
		if (mode.kind === 'song') pieces.push({ begin: from, end: to, offset: 0 });
		else if (mode.kind === 'stop') pieces.push({ begin: from, end: to });
		else pieces.push(...loopPieces(segment.from, mode, from, to));
	});
	return pieces;
}

function loopPieces(start: number, mode: Extract<ClipMode, { kind: 'loop' }>, from: number, to: number): ClipPiece[] {
	const out: ClipPiece[] = [];
	const length = Math.max(1e-9, mode.length);
	let pass = Math.floor((from - start) / length + 1e-9);
	let at = from;
	while (at < to) {
		const passEnd = Math.min(to, start + (pass + 1) * length);
		out.push({ begin: at, end: passEnd, offset: mode.start - start - pass * length });
		at = passEnd;
		pass++;
	}
	return out;
}

/** The part's segments with a new one from `at`: later ones are dropped, and so are those no query will reach. */
export function launchSegment(segments: readonly ClipSegment[], at: number, mode: ClipMode, now: number): ClipSegment[] {
	const kept = segments.filter((s) => s.from < at);
	// The last segment that started before now still decides what plays now: keep it and what follows.
	const current = kept.findLastIndex((s) => s.from <= now);
	return [...kept.slice(Math.max(0, current)), { from: at, mode }];
}

/** A part's last launch, as the Session grid shows it: from cycle `at`, section `section` loops, or (none) it stops. */
export interface ClipLaunchView {
	chain: string;
	at: number;
	section?: number;
}

/** What a part does at cycle `t`: the mode of the segment that holds it, `song` before any. */
export function modeAt(segments: readonly ClipSegment[], t: number): ClipMode {
	const segment = segments.findLast((s) => s.from <= t);
	return segment ? segment.mode : { kind: 'song' };
}
