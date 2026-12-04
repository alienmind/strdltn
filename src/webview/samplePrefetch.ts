// Pre-fetch of the samples a playing song is about to use (a tryout, doc/PERFORMANCE.md "Sample prefetch"): once a
// bar, and after an evaluation, the next bars of the song are queried and the samples not decoded yet are fetched and
// decoded, one at a time in idle time, so decoding happens before a sample's first hit and not on it. Render-ahead
// loads the samples of the segment it is about to render with the same `load`, and waits for them.
//
// It goes through superdough's own loader (`getSampleBuffer`), so a sample it loads is the one the note finds in
// superdough's cache.
import * as strudelWebaudio from '@strudel/webaudio';
import { samplesWanted } from '../shared/samplePrefetch';

/** Bars ahead of what is heard that are looked at. */
const AHEAD_BARS = 4;
/** How often the pump looks whether a new bar began. */
const LOOK_MS = 250;

interface Scheduler {
	started?: boolean;
	cps: number;
	now(): number;
	pattern?: { queryArc(begin: number, end: number, controls?: unknown): { value: unknown; hasOnset(): boolean }[] };
}

interface SampleSound {
	data?: { type?: string; samples?: unknown };
}

export interface SamplePrefetchDeps {
	scheduler(): Scheduler | undefined;
}

export class SamplePrefetch {
	private timer: ReturnType<typeof setInterval> | undefined;
	private lastBar = -1;
	/** Samples whose load failed: not tried again (a missing file fails every time). */
	private readonly failedUrls = new Set<string>();
	/** `strdltn.experimental.samplePrefetch`. Off: only render-ahead's own loads run. */
	enabled = false;
	/** For the report: samples fetched here, how many failed, and superdough's lines of notes lost to loading. */
	readonly stats = { fetched: 0, failed: 0, stillLoading: 0, tookTooLong: 0, errors: [] as string[] };

	constructor(private readonly deps: SamplePrefetchDeps) {
		document.addEventListener('strudel.log', (event) => {
			const message = String((event as CustomEvent<{ message?: unknown }>).detail?.message ?? '');
			if (message.includes('skip hap: still loading')) this.stats.stillLoading++;
			if (message.includes('took too long')) this.stats.tookTooLong++;
		});
	}

	/** The song started or stopped: the bar watch runs while it plays. */
	transport(started: boolean): void {
		clearInterval(this.timer);
		this.timer = undefined;
		this.lastBar = -1;
		if (started) this.timer = setInterval(() => this.look(), LOOK_MS);
	}

	/** An evaluation: the next look loads for the new code at once. */
	evaluated(): void {
		this.lastBar = -1;
	}

	/** Loads the samples of these notes' values that superdough has not decoded yet. `idle`: one at a time, in idle time. */
	async load(values: readonly unknown[], idle = false): Promise<void> {
		for (const want of samplesWanted(values)) {
			const sound = strudelWebaudio.getSound(want.sound) as SampleSound | undefined;
			const bank = sound?.data?.type === 'sample' ? sound.data.samples : undefined;
			if (!bank) continue;
			const { url } = strudelWebaudio.getSampleInfo(want.value, bank) as { url?: string };
			if (!url || this.failedUrls.has(url) || strudelWebaudio.getLoadedBuffer(url.replace('#', '%23'))) continue;
			if (idle) await idleMoment();
			this.stats.fetched++;
			try {
				await strudelWebaudio.getSampleBuffer(want.value, bank);
			} catch (error) {
				// The note fails the same way when it plays, and superdough logs it then; the report keeps the first few.
				this.failedUrls.add(url);
				if (this.stats.failed++ < 3) this.stats.errors.push(`${url}: ${String((error as Error)?.message ?? error)}`);
			}
		}
	}

	describe(): string {
		return `prefetch ${this.enabled ? 'on' : 'off'}: ${this.stats.fetched} fetched, ${this.stats.failed} failed, ${this.stats.stillLoading} "still loading", ${this.stats.tookTooLong} "took too long"${this.stats.errors.map((line) => ` | ${line}`).join('')}`;
	}

	private look(): void {
		const scheduler = this.deps.scheduler();
		if (!scheduler?.started || !scheduler.pattern || !this.enabled) return;
		const bar = Math.floor(scheduler.now());
		if (bar === this.lastBar) return;
		// After the first look only the bar that came into the window is new: a query of 4 bars of a dense song costs
		// main-thread time every bar (measured: more long tasks with the 4-bar query each bar).
		const from = this.lastBar >= 0 && bar === this.lastBar + 1 ? bar + AHEAD_BARS - 1 : bar;
		this.lastBar = bar;
		const pattern = scheduler.pattern;
		void idleMoment().then(() => {
			const haps = pattern.queryArc(from, bar + AHEAD_BARS, { _cps: scheduler.cps }).filter((hap) => hap.hasOnset());
			return this.load(
				haps.map((hap) => hap.value),
				true,
			);
		});
	}
}

/** Resolves in the page's next idle moment, or after a short timeout when it has none. */
function idleMoment(): Promise<void> {
	return new Promise((resolve) => {
		if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), { timeout: 500 });
		else setTimeout(resolve, 0);
	});
}
