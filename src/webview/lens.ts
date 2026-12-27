// The pictures of the Rack's pattern functions, asked of the engine: the part's chain taken apart
// (src/shared/rack/lensCode.ts) is evaluated here beside the song, and each pattern queried for its notes. Nothing of it
// is played or written.
//
// Only for the text this page has evaluated: the code the user is typing has not been run by them yet, and running it
// here could stop the sound (`ply(100000)`). The time a question may take is bounded for the same reason: the page
// that answers is the one that schedules the notes.
import * as strudelCore from '@strudel/core';
import { transpiler } from '@strudel/transpiler';
import { audible, pitchOf } from '../shared/arrangement';
import type { FromWebview, ToWebview } from '../shared/protocol';
import type { LensHap } from '../shared/rack/lens';

/** What this file uses of a pattern. The package ships no types. */
interface Hap {
	whole?: { begin: unknown; end: unknown };
	part: { begin: unknown; end: unknown };
	value: unknown;
	context?: { locations?: { start?: number }[] };
	hasOnset(): boolean;
}
interface Pat {
	queryArc(from: number, to: number, controls?: Record<string, unknown>): Hap[];
}
const core = strudelCore as unknown as {
	evaluate(code: string, transpile: unknown): Promise<{ pattern?: { patterns: unknown[]; errors: Record<number, string>; controls: Record<number, unknown> } }>;
	reify(value: unknown): Pat;
};

const CYCLES = 8;
/** Values a cycle of a pattern without notes of its own (a signal) is read at. */
const SAMPLES = 32;
const MOST_HAPS = 600;
/** How long one question may keep the page. */
const BUDGET_MS = 60;
/** How far into a song that starts silent the first notes are looked for. */
const SEARCH = 128;

const isPattern = (value: unknown): value is Pat => !!value && typeof (value as Pat).queryArc === 'function';
const number = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
const round = (n: number) => Math.round(n * 1e5) / 1e5;

const SAID = new Set(['note', 'n', 's', 'freq', 'gain', 'velocity', 'pan', 'begin', 'end']);
/** The controls a hap's own fields do not say, as one text to compare: `speed(2)` changes the sound and not the note. */
function rest(value: Record<string, unknown>): string | undefined {
	const more = Object.entries(value).filter(([name, v]) => !SAID.has(name) && (typeof v === 'number' || typeof v === 'string'));
	return more.length ? more.map(([name, v]) => `${name}=${String(v)}`).sort().join(' ').slice(0, 200) : undefined;
}

function lensHap(hap: Hap, base: number): LensHap {
	const span = hap.whole ?? hap.part;
	const value = hap.value !== null && typeof hap.value === 'object' ? (hap.value as Record<string, unknown>) : {};
	const plain = number(hap.value);
	const name = typeof hap.value === 'object' ? (value.note ?? value.n ?? value.s ?? value.freq ?? '') : hap.value;
	const sound = value.s !== undefined && value.note === undefined && value.n !== undefined ? `${String(value.s)}:${String(value.n)}` : String(name);
	const level = value.gain === undefined && value.velocity === undefined ? undefined : (number(value.gain) ?? 1) * (number(value.velocity) ?? 1);
	const pitch = pitchOf(value) ?? pitchOf({ note: hap.value });
	const fields: Partial<LensHap> = { n: pitch, v: plain, pan: number(value.pan), g: level, from: number(value.begin), to: number(value.end), at: hap.context?.locations?.flatMap((l) => l.start ?? []), x: rest(value) };
	const said = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as Partial<LensHap>;
	return { b: round(Number(span.begin) - base), e: round(Number(span.end) - base), l: sound, ...said };
}

/** The first of the windows of `CYCLES` from cycle `start` on in which the pattern plays anything; the first of all when none does. */
function firstSounding(pattern: Pat, start: number, until: number): number {
	for (let from = start; from < start + SEARCH && performance.now() < until; from += CYCLES) if (pattern.queryArc(from, from + CYCLES).some((hap) => audible(hap.value))) return from;
	return start;
}

/** The notes of `pattern` from cycle `base` on, a cycle at a time, as many as the time and the count allow. */
function hapsOf(pattern: Pat, base: number, cps: number, until: number): LensHap[] {
	const haps: LensHap[] = [];
	for (let c = base; c < base + CYCLES && haps.length < MOST_HAPS && performance.now() < until; c++) {
		const found = pattern.queryArc(c, c + 1, { _cps: cps });
		if (found.length && found.every((hap) => !hap.whole)) {
			// A signal has a value everywhere and no note: read it at even steps.
			for (let i = 0; i < SAMPLES; i++) for (const hap of pattern.queryArc(c + i / SAMPLES, c + (i + 1) / SAMPLES)) haps.push(lensHap(hap, base));
		} else for (const hap of found) if (hap.whole && hap.hasOnset() && audible(hap.value)) haps.push(lensHap(hap, base));
	}
	return haps;
}

/** The text without the numbers of its sliders: a fader moves them live, with no evaluation. */
const withoutSliders = (code: string) => code.replace(/\bslider\(\s*-?[\d.]+/g, 'slider(');

export class LensEngine {
	private evaluated?: string;

	/** The song's text was evaluated and its patterns play. */
	songEvaluated(code: string): void {
		this.evaluated = withoutSliders(code);
	}

	async answer(message: Extract<ToWebview, { type: 'lensQuery' }>, cps: number): Promise<Extract<FromWebview, { type: 'lensHaps' }>> {
		const { id } = message;
		if (this.evaluated === undefined || this.evaluated !== withoutSliders(message.source)) return { type: 'lensHaps', id, waiting: true };
		try {
			const { pattern: found } = await core.evaluate(message.code, transpiler);
			if (!found) return { type: 'lensHaps', id };
			const until = performance.now() + BUDGET_MS;
			const last = found.patterns.at(-1);
			const base = isPattern(last) ? firstSounding(last, message.from ?? 0, until) : 0;
			const haps = found.patterns.map((pattern, i) => (message.steps.some((s) => s === i || s === i + 1) && isPattern(pattern) ? hapsOf(pattern, base, cps, until) : []));
			const controls = Object.fromEntries(Object.entries(found.controls).map(([index, value]) => [index, hapsOf(core.reify(value), base, cps, until)]));
			return { type: 'lensHaps', id, haps, controls, errors: found.errors, base, cycles: CYCLES };
		} catch (error) {
			// The part does not run apart from its song (it reads something the song makes on the way): no picture.
			return { type: 'lensHaps', id, error: String((error as Error)?.message ?? error) };
		}
	}
}
