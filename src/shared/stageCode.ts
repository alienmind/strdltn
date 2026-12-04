// "Code on stage" (`strdltn.stage.showCode`): a read-only copy of the active song's code over the engine page's visuals
// (src/engine/stageCode.ts). The host sends what the copy shows (src/extension/stageCode.ts); this file reads it and holds
// the rules both ends share. Every text and offset uses `\n` line endings, as CodeMirror does.
import { changesFromDiff } from './sync.ts';

export const SHOW_CODE_SETTING = 'stage.showCode';

/** What the stage's copy of the code shows. */
export interface StageCodeView {
	/** `strdltn.stage.showCode`. Off: the page shows no code and keeps nothing of it. */
	show: boolean;
	/** The song's text; empty without an active song. */
	text: string;
	/** The main selection: `anchor` where it began, `head` where the cursor is. */
	anchor: number;
	head: number;
	/** The editor's look: an upstream theme name, the font and its size in px (`strdltn.editor.*`). */
	theme: string;
	fontFamily: string;
	fontSize: number;
	/** The song shown is the one the page plays: its notes light up and its evaluations flash. */
	playing: boolean;
	/** The error of the song's last evaluation, shown as the editor shows it. */
	error?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const num = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** A view from the host, checked; offsets are clamped to the text. Undefined for anything that is not one. */
export function readStageCode(value: unknown): StageCodeView | undefined {
	if (!isRecord(value)) return undefined;
	const { show, text, anchor, head, theme, fontFamily, fontSize, playing, error } = value;
	const ok = typeof show === 'boolean' && typeof text === 'string' && num(anchor) && num(head) && typeof theme === 'string' && typeof fontFamily === 'string' && num(fontSize) && typeof playing === 'boolean';
	if (!ok || (error !== undefined && typeof error !== 'string')) return undefined;
	const clamp = (offset: number) => Math.max(0, Math.min(text.length, Math.round(offset)));
	return { show, text, anchor: clamp(anchor), head: clamp(head), theme, fontFamily, fontSize, playing, ...(error ? { error } : {}) };
}

/**
 * The mini-notation locations of an evaluation (offsets in `evaluated`) on the text the stage shows now, which may have
 * been typed on since: each range moves with the text around it, and a range whose text was replaced is dropped.
 */
export function mapLocations(locations: readonly (readonly [number, number])[], evaluated: string, shown: string): [number, number][] {
	if (evaluated === shown) return locations.map(([from, to]) => [from, to]);
	const changes = changesFromDiff(evaluated, shown);
	const mapped: [number, number][] = [];
	for (const [from, to] of locations) {
		if (from < 0 || to > evaluated.length || from >= to) continue;
		const a = changes.mapPos(from, 1);
		const b = changes.mapPos(to, -1);
		if (b - a === to - from && shown.slice(a, b) === evaluated.slice(from, to)) mapped.push([a, b]);
	}
	return mapped;
}

/** The code's size on the stage, a factor of the editor's font size: Ctrl and the wheel, `+` and `-`. */
export const CODE_SCALE = { min: 0.4, max: 4, step: 1.1 } as const;

/** One step bigger (`direction` > 0) or smaller, kept in range. */
export function scaleStep(scale: number, direction: number): number {
	const next = direction > 0 ? scale * CODE_SCALE.step : scale / CODE_SCALE.step;
	return Math.round(Math.max(CODE_SCALE.min, Math.min(CODE_SCALE.max, next)) * 1000) / 1000;
}
