// The song's scale: one constant at the top of the song, `const SCALE = "g:phrygian"`, that parts follow with
// `.scale(SCALE)`. Plain Strudel, so it plays on strudel.cc; changing the constant moves every part that follows it,
// and a part with its own literal scale or with note names stays where it is. Music Controls read and write it, and
// the piano roll's scale lock offers it. See "Scale lock" in doc/ARCHITECTURE.md.
import type { ClipSource, TextEdit } from './clip.ts';
import { readScale } from './pianoroll.ts';

/** The name of the constant. */
export const SONG_SCALE = 'SCALE';

/** The roots the scale menus offer, spelled as keys usually are. */
export const SCALE_ROOTS = ['c', 'c#', 'd', 'eb', 'e', 'f', 'f#', 'g', 'ab', 'a', 'bb', 'b'];

/** Parts' scales that do not follow the song's: one name, and how many `.scale("...")` calls have it. */
export interface OwnScale {
	name: string;
	count: number;
}

/** What Music Controls show: the song's scale, how many `.scale(SCALE)` calls follow it, and the literal scales that could. */
export interface SongScaleView {
	value?: string;
	following: number;
	own: OwnScale[];
}

const CONSTANT = /^const\s+SCALE\s*=\s*(["'`])([^"'`\n]*)\1/m;
const LITERAL = /\.scale\(\s*(["'`])([^"'`\n]*)\1\s*\)/g;

/** `const SCALE = "g:phrygian"` at the start of a line: its value and where the value is (inside the quotes). */
export function readSongScale(code: string): { value: string; from: number; to: number } | undefined {
	const match = CONSTANT.exec(code);
	if (!match) return undefined;
	const [whole, , value = ''] = match;
	const from = match.index + whole.length - 1 - value.length;
	return { value, from, to: from + value.length };
}

/** Writes the song's scale: the constant's value, or a new constant before the first line of code. */
export function songScaleEdits(code: string, value: string): { edits: TextEdit[] } {
	const current = readSongScale(code);
	if (current) return { edits: [{ from: current.from, to: current.to, insert: value }] };
	const at = firstCodeLine(code);
	return { edits: [{ from: at, to: at, insert: `const ${SONG_SCALE} = "${value}"\n` }] };
}

/** The offset of the first line that is not blank, a `//` comment or inside a `/* *\/` comment at the top. */
function firstCodeLine(code: string): number {
	let at = 0;
	let inBlock = false;
	for (const line of code.split('\n')) {
		const text = line.trim();
		if (inBlock) inBlock = !text.includes('*/');
		else if (text.startsWith('/*')) inBlock = !text.includes('*/');
		else if (text && !text.startsWith('//')) return at;
		at += line.length + 1;
	}
	return Math.min(at, code.length);
}

const FOLLOWS = /\.scale\(\s*SCALE\s*\)/g;

/** Two scale names play the same notes: `G3:phrygian` and `g:phrygian` do (octave 3 is the default). */
function sameScale(a: string, b: string): boolean {
	const x = readScale(a);
	const y = readScale(b);
	if (!x || !y) return a.trim().toLowerCase() === b.trim().toLowerCase();
	return x.root === y.root && x.steps.join() === y.steps.join();
}

/** Not after a `//` on its line. */
function inCode(code: string, at: number): boolean {
	return !code.slice(code.lastIndexOf('\n', at) + 1, at).includes('//');
}

/**
 * Every `.scale("...")` with a literal name that could be `.scale(SCALE)`: the span of the quoted argument and the name.
 * Not a pattern of scales, and not one in an octave of its own: the constant has none, so the part would jump.
 */
function scaleLiterals(code: string): { from: number; to: number; name: string }[] {
	const out: { from: number; to: number; name: string }[] = [];
	for (const match of code.matchAll(LITERAL)) {
		if (!inCode(code, match.index)) continue;
		const [whole, quote = '', name = ''] = match;
		if (!readScale(name) || !sameScale(name, scaleValue(scaleParts(name).root, scaleParts(name).mode))) continue;
		const from = match.index + whole.indexOf(quote);
		out.push({ from, to: from + name.length + 2, name });
	}
	return out;
}

/** `.scale(SCALE)` in place of the literal scales that equal `only`, or of every one, as one edit. */
export function followSongScaleEdits(code: string, only?: string): { edits: TextEdit[] } | { refused: string } {
	if (!readSongScale(code)) return { refused: `the song has no ${SONG_SCALE} constant` };
	const spans = scaleLiterals(code).filter((l) => only === undefined || sameScale(l.name, only));
	if (!spans.length) return { refused: 'no part has a scale of its own that can follow the song scale' };
	return { edits: spans.map(({ from, to }) => ({ from, to, insert: SONG_SCALE })).sort((a, b) => b.from - a.from) };
}

export function songScaleView(code: string): SongScaleView {
	const song = readSongScale(code);
	const own: OwnScale[] = [];
	for (const { name } of song ? scaleLiterals(code) : []) {
		const same = own.find((o) => sameScale(o.name, name));
		if (same) same.count++;
		else own.push({ name, count: 1 });
	}
	const following = [...code.matchAll(FOLLOWS)].filter((m) => inCode(code, m.index)).length;
	return { ...(song ? { value: song.value } : {}), following, own };
}

/** A part written `.scale(SCALE)` reads the song's scale, so the piano roll shows its notes and records into it. */
export function withSongScale(code: string, source: ClipSource): ClipSource {
	const song = source.scaleCall?.arg === SONG_SCALE ? readSongScale(code) : undefined;
	if (!song || /[\s<[{*]/.test(song.value)) return source;
	return { ...source, scale: song.value, scalePattern: undefined };
}

/** `C2:minor:pentatonic` -> root `c` and mode `minor pentatonic`: what the two selects of Music Controls show. */
export function scaleParts(value: string): { root: string; mode: string } {
	const [tonic = '', ...mode] = value.trim().split(/[:\s]+/);
	return { root: tonic.replace(/-?\d+$/, '').toLowerCase(), mode: mode.join(' ').toLowerCase() };
}

/** A root and a mode as a name upstream reads: `f#:harmonic:minor` (a space would make it two steps of a pattern). */
export function scaleValue(root: string, mode: string): string {
	return `${root}:${mode.trim().replace(/\s+/g, ':')}`;
}

/** `bb3:major` -> `Bb major`. */
export function scaleLabel(value: string): string {
	const { root, mode } = scaleParts(value);
	return `${root.charAt(0).toUpperCase()}${root.slice(1)} ${mode}`;
}
