// Experiment: switches that size the cost of drawing while a song plays. Read once from the build
// (STRDLTN_PERF in the environment of `node scripts/build.mjs`), comma separated `key=value`:
//
//   fps=30        all draw consumers (painters, highlight, Hydra) at most 30 frames a second
//   clock=1       one shared animation frame for every painter and the highlight (implied by the others)
//   chunk=0.25    painters and highlight query the pattern this many cycles ahead, once per chunk, not per frame
//   hl=change     highlight dispatches only when the set of active haps changed; hl=20 at most 20 Hz; hl=off never
//   hlstage=1     no highlight in stage mode (the code is not shown)
//   dpr=1         window.devicePixelRatio seen as 1 by the whole page (widget canvases, the Strudel canvas)
//   tcdpr=1       only the full-page Strudel canvas (#test-canvas, Hydra's s0 with feedStrudel) at this pixel ratio
//   feed=half     Hydra uploads the Strudel canvas every other render
//   visuals=off   no painters, no highlight, no Hydra render (audio only)
//   pause=1       painters, highlight and Hydra stop while the code view is hidden (Arrangement or Session shown)
//
// Upstream is not patched: Pattern.prototype.draw is replaced on the prototype, the Drawer's Framer is driven by our
// clock, mirror.highlight is wrapped on the instance, Hydra is paced through its own `fps` global.
import * as strudelCore from '@strudel/core';

declare const __STRDLTN_PERF__: string;

function readFlags(text: string): Map<string, string> {
	const flags = new Map<string, string>();
	for (const pair of text.split(',')) {
		const [key, value = '1'] = pair.split('=').map((s) => s.trim());
		if (key) flags.set(key, value);
	}
	return flags;
}

const flags = readFlags(typeof __STRDLTN_PERF__ === 'string' ? __STRDLTN_PERF__ : '');
const num = (key: string): number => Number(flags.get(key) ?? 0) || 0;

export const perf = {
	text: typeof __STRDLTN_PERF__ === 'string' ? __STRDLTN_PERF__ : '',
	fps: num('fps'),
	chunk: num('chunk'),
	highlight: flags.get('hl') ?? '',
	highlightStage: flags.has('hlstage'),
	dpr: num('dpr'),
	testCanvasDpr: num('tcdpr'),
	feedHalf: flags.get('feed') === 'half',
	visualsOff: flags.get('visuals') === 'off',
	pause: flags.has('pause'),
};
const useClock = flags.has('clock') || perf.fps > 0 || perf.chunk > 0 || perf.visualsOff || perf.pause;

if (perf.dpr > 0) Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => perf.dpr });

interface Hap {
	whole?: { begin: { valueOf(): number } };
	context?: { locations?: { start: number; end: number }[] };
	hasOnset(): boolean;
	isInNearPast(margin: number, time: number): boolean;
	isInFuture(time: number): boolean;
}
interface Pat {
	queryArc(begin: number, end: number, controls?: unknown): Hap[];
}
type DrawFn = (haps: Hap[], time: number, target: number, pattern: Pat) => void;

const core = strudelCore as unknown as {
	Pattern: { prototype: Record<string, unknown> };
	getTime(): number;
};

// The shared clock: one requestAnimationFrame per display frame for every job, capped, paused while the code is hidden.
const jobs = new Map<string, (ts: number) => void>();
let frame = 0;
let lastRun = 0;
let codeHidden: () => boolean = () => false;
let hydraPaced = false;

function paused(): boolean {
	return perf.visualsOff || (perf.pause && codeHidden());
}

function paceHydra(): void {
	// hydra-synth reads the global `fps` each tick and renders (and uploads its sources) only that often.
	const want = paused() ? 1e-6 : perf.fps;
	if (!want && !hydraPaced) return;
	(globalThis as { fps?: number }).fps = want || undefined;
	hydraPaced = !!want;
}

function loop(ts: number): void {
	frame = 0;
	if (!jobs.size) return;
	frame = requestAnimationFrame(loop);
	paceHydra();
	if (paused()) return;
	if (perf.fps && ts - lastRun < 1000 / perf.fps - 2) return;
	lastRun = ts;
	for (const job of [...jobs.values()]) {
		try {
			job(ts);
		} catch (error) {
			// A painter that throws is upstream's to report; upstream's own loop dies on it, ours keeps the others.
			console.warn('draw error', error);
		}
	}
}

function addJob(id: string, job: (ts: number) => void): void {
	jobs.set(id, job);
	if (!frame) frame = requestAnimationFrame(loop);
}

/** Ends every painter loop (a stop or an evaluation; upstream's cleanupDraw cannot see ours). The highlight stays. */
export function stopPainters(): void {
	for (const id of [...jobs.keys()]) if (id !== 'drawer') jobs.delete(id);
}

/** Onset haps of `pattern` in [begin, end), fetched `chunk` cycles ahead and handed out as time reaches them. */
class AheadQuery {
	private ahead: Hap[] = [];
	private fetched = -Infinity;
	private source: Pat | undefined;
	private lastEnd = -Infinity;

	take(pattern: Pat, begin: number, end: number, controls?: unknown): Hap[] {
		if (!perf.chunk) return pattern.queryArc(begin, end, controls).filter((h) => h.hasOnset());
		// A new pattern, a jump forward past what was fetched, or time going back (a seek): start over.
		const back = end < this.lastEnd - 1e-6;
		this.lastEnd = end;
		if (pattern !== this.source || begin > this.fetched || back) {
			this.source = pattern;
			this.ahead = [];
			this.fetched = begin;
		}
		if (end > this.fetched) {
			const to = end + perf.chunk;
			this.ahead = this.ahead.concat(pattern.queryArc(this.fetched, to, controls).filter((h) => h.hasOnset()));
			this.fetched = to;
		}
		const due: Hap[] = [];
		const rest: Hap[] = [];
		for (const hap of this.ahead) (Number(hap.whole?.begin.valueOf() ?? 0) < end ? due : rest).push(hap);
		this.ahead = rest;
		return due.filter((h) => Number(h.whole?.begin.valueOf() ?? 0) >= begin);
	}
}

const memory = new Map<string, Hap[]>();

/** Upstream's Pattern.prototype.draw (@strudel/draw 1.2.6 draw.mjs), on our clock and with the ahead query. */
function installDraw(): void {
	core.Pattern.prototype.draw = function (this: Pat, fn: DrawFn, options: { id?: unknown; lookbehind?: number; lookahead?: number }) {
		if (typeof window === 'undefined' || perf.visualsOff) return this;
		const id = String(options?.id ?? 1);
		const lookahead = options?.lookahead ?? 0;
		const lookbehind = Math.abs(options?.lookbehind ?? 0);
		const start = Math.max(core.getTime(), 0);
		jobs.delete(`draw:${id}`);
		let haps = (memory.get(id) ?? []).filter((h) => !h.isInFuture(start));
		haps = haps.concat(this.queryArc(start, start + lookahead).filter((h) => h.hasOnset()));
		memory.set(id, haps);
		const query = new AheadQuery();
		let last: number | undefined;
		addJob(`draw:${id}`, () => {
			const now = core.getTime();
			const t = now + lookahead;
			let kept = (memory.get(id) ?? []).filter((h) => h.isInNearPast(lookbehind, now));
			kept = kept.concat(query.take(this, Math.max(last ?? t, t - 1 / 10), t));
			memory.set(id, kept);
			last = t;
			fn(kept, now, t, this);
		});
		return this;
	};
}

interface Drawer {
	scheduler?: { now(): number; pattern: Pat };
	drawTime: [number, number];
	lastFrame: number | null;
	visibleHaps: (Hap & { endClipped: number })[];
	painters: unknown[];
	framer: { onFrame(ts: number): void; onError(error: unknown): void; start(): void; stop(): void };
}
interface Mirror {
	drawer: Drawer;
	highlight(haps: Hap[], time: number): void;
}

/** Upstream's Drawer frame (draw.mjs), with the ahead query. */
function drawerFrame(drawer: Drawer, onDraw: (haps: Hap[], time: number) => void): (ts: number) => void {
	const query = new AheadQuery();
	return () => {
		if (!drawer.scheduler) return;
		const lookbehind = Math.abs(drawer.drawTime[0]);
		const lookahead = drawer.drawTime[1];
		const phase = drawer.scheduler.now() + lookahead;
		if (drawer.lastFrame === null) {
			drawer.lastFrame = phase;
			return;
		}
		const haps = query.take(drawer.scheduler.pattern, Math.max(drawer.lastFrame, phase - 1 / 10), phase) as Drawer['visibleHaps'];
		drawer.lastFrame = phase;
		drawer.visibleHaps = (drawer.visibleHaps || []).filter((h) => h.whole && h.endClipped >= phase - lookbehind - lookahead).concat(haps);
		onDraw(drawer.visibleHaps, phase - lookahead);
	};
}

/** The key of what the highlight shows: the active haps by onset and source location. */
function highlightKey(haps: Hap[]): string {
	let key = '';
	for (const hap of haps) {
		const locations = hap.context?.locations;
		if (!locations?.length || !hap.whole) continue;
		key += `${Number(hap.whole.begin.valueOf())}`;
		for (const { start, end } of locations) key += `:${start}-${end}`;
		key += ';';
	}
	return key;
}

function wrapHighlight(mirror: Mirror, isStage: () => boolean): void {
	const original = mirror.highlight.bind(mirror);
	const hz = Number(perf.highlight) || 0;
	let lastKey: string | undefined;
	let lastAt = 0;
	mirror.highlight = (haps, time) => {
		const off = perf.visualsOff || perf.highlight === 'off' || (perf.highlightStage && isStage());
		if (off) {
			if (lastKey !== '') original([], time);
			lastKey = '';
			return;
		}
		if (hz) {
			const now = performance.now();
			if (now - lastAt < 1000 / hz - 2) return;
			lastAt = now;
		}
		if (perf.highlight === 'change') {
			const key = highlightKey(haps);
			if (key === lastKey) return;
			lastKey = key;
		}
		original(haps, time);
	};
}

/** Puts the switches in place on a new StrudelMirror. Called once, right after it is made. */
export function installDrawPerf(mirror: Mirror, options: { isStage(): boolean; codeHidden(): boolean }): void {
	codeHidden = options.codeHidden;
	if (perf.highlight || perf.highlightStage || perf.visualsOff) wrapHighlight(mirror, options.isStage);
	if (!useClock) return;
	installDraw();
	const drawer = mirror.drawer;
	const framer = drawer.framer;
	const upstreamFrame = framer.onFrame.bind(framer);
	const frameFn = perf.chunk
		? drawerFrame(drawer, (haps, time) => {
				// The callback StrudelMirror gave the Drawer (codemirror.mjs): highlight the active haps, then the painters.
				const current = haps.filter((h) => (h as unknown as { isActive(t: number): boolean }).isActive(time));
				mirror.highlight(current, time);
				(mirror as unknown as { onDraw(h: Hap[], t: number, p: unknown[]): void }).onDraw(haps, time, drawer.painters);
			})
		: upstreamFrame;
	framer.start = () => {
		if (perf.visualsOff) return;
		addJob('drawer', (ts) => {
			try {
				frameFn(ts);
			} catch (error) {
				framer.onError(error);
			}
		});
	};
	framer.stop = () => {
		jobs.delete('drawer');
	};
}

/** Wraps upstream's initHydra for the song's scope: paces the feed of the Strudel canvas. */
export function wrapInitHydra(initHydra: (options?: unknown) => Promise<unknown>): (options?: unknown) => Promise<unknown> {
	return async (options) => {
		const hydra = await initHydra(options);
		const s0 = (globalThis as { s0?: { tick(time: number): void; strdltnPaced?: boolean } }).s0;
		if (perf.feedHalf && s0 && !s0.strdltnPaced) {
			const tick = s0.tick.bind(s0);
			let n = 0;
			s0.tick = (time) => {
				if (n++ % 2 === 0) tick(time);
			};
			s0.strdltnPaced = true;
		}
		paceHydra();
		return hydra;
	};
}

/** The full-page Strudel canvas at our pixel ratio, made before upstream's getDrawContext makes it at the device's. */
export function prepareTestCanvas(): void {
	if (!perf.testCanvasDpr || document.getElementById('test-canvas')) return;
	const ratio = perf.testCanvasDpr;
	const canvas = document.createElement('canvas');
	canvas.id = 'test-canvas';
	const fit = () => {
		canvas.width = Math.round(window.innerWidth * ratio);
		canvas.height = Math.round(window.innerHeight * ratio);
	};
	fit();
	canvas.style.cssText = 'pointer-events:none;width:100%;height:100%;position:fixed;top:0;left:0';
	document.body.prepend(canvas);
	let timeout: ReturnType<typeof setTimeout> | undefined;
	window.addEventListener('resize', () => {
		clearTimeout(timeout);
		timeout = setTimeout(fit, 200);
	});
}
