// One frame of upstream's Drawer (@strudel/draw 1.2.6, draw.mjs: the Framer callback of the Drawer that StrudelMirror
// makes), with the pattern queried a quarter cycle ahead (AheadQuery) instead of on every frame. The Drawer's own
// frame closure cannot be reached, so its steps are written again here: the haps of the last slice join those still
// within the draw time on the left, the active ones are highlighted in the code, and the painters of `.onPaint` draw.
import { type AheadHap, AheadQuery } from '../shared/drawFrame';

/** How far back a frame queries at most: upstream's limit, for a page whose frames were throttled. */
const MAX_GAP = 0.1;

type DrawerHap = AheadHap & { endClipped: number; isActive(time: number): boolean };

export interface DrawerState {
	scheduler?: { now(): number; pattern: { queryArc(begin: number, end: number): DrawerHap[] } };
	drawTime: [number, number];
	lastFrame: number | null;
	visibleHaps: DrawerHap[];
	painters: unknown[];
}

/** The parts of StrudelMirror the Drawer's callback calls. */
export interface DrawerMirror {
	drawer: DrawerState;
	highlight(haps: DrawerHap[], time: number): void;
	onDraw(haps: DrawerHap[], time: number, painters: unknown[]): void;
}

/** The Drawer's frame for `mirror`, to run on our frame loop in place of upstream's. */
export function drawerFrame(mirror: DrawerMirror): () => void {
	const query = new AheadQuery<DrawerHap>();
	return () => {
		const drawer = mirror.drawer;
		const scheduler = drawer.scheduler;
		if (!scheduler) return;
		const lookbehind = Math.abs(drawer.drawTime[0]);
		const lookahead = drawer.drawTime[1];
		const phase = scheduler.now() + lookahead;
		if (drawer.lastFrame === null) {
			drawer.lastFrame = phase;
			return;
		}
		const pattern = scheduler.pattern;
		const haps = query.take(pattern, (begin, end) => pattern.queryArc(begin, end), Math.max(drawer.lastFrame, phase - MAX_GAP), phase);
		drawer.lastFrame = phase;
		drawer.visibleHaps = (drawer.visibleHaps ?? []).filter((hap) => hap.whole && hap.endClipped >= phase - lookbehind - lookahead).concat(haps);
		const time = phase - lookahead;
		mirror.highlight(
			drawer.visibleHaps.filter((hap) => hap.isActive(time)),
			time,
		);
		mirror.onDraw(drawer.visibleHaps, time, drawer.painters);
	};
}
