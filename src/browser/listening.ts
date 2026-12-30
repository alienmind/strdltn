// What the Browser plays: the row that is heard now, the trims of the waveform, and the short wait before a row reached
// with the arrow keys is played.
import type { PreviewPlan } from '../shared/preview.ts';
import type { FromBrowser } from '../shared/browser.ts';
import { firstVariation } from '../shared/preview.ts';
import { must } from '../shared/must.ts';
import { type ItemRow, type Row, rowKey, variationOf } from './app.ts';
import { playPreview, stopPreview } from './preview.ts';
import type { TrimRange } from './waveform.ts';

/** A held arrow key passes rows without a sound. */
const ARROW_MS = 120;
/** How long a row shows as playing when nobody says how long it is. */
const UNKNOWN_MS = 2200;

/** The file of a sound, or of one of its variations. */
export function sampleOf({ item }: ItemRow, index?: number): string | undefined {
	const urls = item.urls;
	if (item.kind !== 'sound' || !urls?.length) return undefined;
	const at = index ?? firstVariation(urls);
	return must(urls[((at % urls.length) + urls.length) % urls.length], 'the sample url');
}

export class Listening {
	/** The row that is heard. */
	key: string | undefined;
	private readonly trims = new Map<string, TrimRange>();
	private ends: ReturnType<typeof setTimeout> | undefined;
	private waiting: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly options: { post(message: FromBrowser): void; changed(): void }) {}

	trimOf = (key: string): TrimRange => this.trims.get(key) ?? { begin: 0, end: 1 };
	setTrim = (key: string, trim: TrimRange): void => void this.trims.set(key, trim);

	play(row: Row): void {
		clearTimeout(this.waiting);
		if (row.type === 'place' || !row.item.sound) return;
		const key = rowKey(row);
		this.mark(key);
		const trim = this.trims.get(key);
		const url = sampleOf(row, variationOf(row));
		if (url && trim && (trim.begin > 0.005 || trim.end < 0.995)) return this.run({ kind: 'sample', url, ...trim });
		this.options.post({ type: 'play', id: row.item.id, index: variationOf(row) });
	}

	/** Play, or stop when this row is heard. */
	toggle(row: Row): void {
		if (this.key === rowKey(row)) this.stop();
		else this.play(row);
	}

	/** Plays when the hand rests on the row. */
	soon(row: Row): void {
		clearTimeout(this.waiting);
		this.waiting = setTimeout(() => this.play(row), ARROW_MS);
	}

	/** The host made a plan of what was asked. */
	run(plan: PreviewPlan): void {
		if (plan.duration) this.mark(this.key, Math.ceil((plan.duration + 0.5) * 1000));
		void playPreview(plan, (text) => this.options.post({ type: 'log', message: text }));
	}

	stop(): void {
		clearTimeout(this.waiting);
		this.mark(undefined);
		stopPreview();
	}

	private mark(key: string | undefined, ms = UNKNOWN_MS): void {
		clearTimeout(this.ends);
		this.key = key;
		if (key) this.ends = setTimeout(() => this.mark(undefined), ms);
		this.options.changed();
	}
}
