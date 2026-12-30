// The hand on the ruler of the Arrangement, as in Live: a click plays from there (from its start on a scene), a drag along the time scrolls, a drag up
// or down zooms. The thin row on top of the ruler is the loop brace's: a drag on it draws a loop, moves it or pulls an end.
import { type LoopBrace, songBars } from '../shared/arrangement.ts';
import type { PaneHost } from './state.ts';
import { HIT, LOOP, NUMBERS } from './timeline.ts';

export interface RulerView {
	scrollBy(dx: number, dy: number): void;
	zoomBy(factor: number, anchor: number): void;
	invalidate(): void;
}

type Hold = { x: number; y: number; moved: boolean } & ({ kind: 'time'; from: number } | { kind: 'move' | 'start' | 'end' | 'draw'; loop: LoopBrace });

/** Pixels up or down that double the zoom. */
const DOUBLES = 60;

export class RulerHand {
	private hold: Hold | undefined;

	constructor(
		private readonly host: PaneHost,
		private readonly view: RulerView,
	) {}

	get dragging(): boolean {
		return this.hold !== undefined;
	}

	private barAt(x: number): number {
		const { zoom, scrollX } = this.host.state;
		return zoom ? (x + scrollX) / zoom : 0;
	}

	private get total(): number {
		return songBars(this.host.state.sections);
	}

	/** A press on the ruler, `y` from its top. */
	start(x: number, y: number): void {
		const { state } = this.host;
		const at = { x, y, moved: false };
		if (y >= LOOP || !state.zoom) {
			this.hold = { ...at, kind: 'time', from: x };
			return;
		}
		const { loop } = state;
		const [left, right] = loop ? [loop.start * state.zoom - state.scrollX, (loop.start + loop.bars) * state.zoom - state.scrollX] : [NaN, NaN];
		const kind = Math.abs(x - left) <= HIT ? 'start' : Math.abs(x - right) <= HIT ? 'end' : x > left && x < right ? 'move' : 'draw';
		state.loopPicked = kind !== 'draw';
		this.hold = { ...at, kind, loop: loop && kind !== 'draw' ? { ...loop } : { start: Math.max(0, Math.min(this.total, this.snap(this.barAt(x)))), bars: 0, on: true } };
		this.view.invalidate();
	}

	move(x: number, y: number): void {
		const { hold } = this;
		if (!hold || (!hold.moved && Math.hypot(x - hold.x, y - hold.y) < 4)) return;
		hold.moved = true;
		if (hold.kind === 'time') {
			const [dx, dy] = [x - hold.x, y - hold.y];
			if (Math.abs(dy) > Math.abs(dx)) this.view.zoomBy(2 ** (dy / DOUBLES), hold.from);
			else this.view.scrollBy(-dx, 0);
			Object.assign(hold, { x, y });
			return;
		}
		this.host.state.loop = this.pulled(hold, x);
		this.view.invalidate();
	}

	private snap(bar: number): number {
		const { step, snap } = this.host.state;
		const grid = snap ? step : 1;
		return Math.round(bar / grid) * grid;
	}

	private pulled({ kind, loop, x: x0 }: Exclude<Hold, { kind: 'time' }>, x: number): LoopBrace {
		const total = this.total;
		const at = Math.max(0, Math.min(total, this.snap(this.barAt(x))));
		const end = loop.start + loop.bars;
		if (kind === 'move') return { ...loop, start: Math.max(0, Math.min(total - loop.bars, loop.start + this.snap(this.barAt(x) - this.barAt(x0)))) };
		// The end that stays: the other one, or where the drag began.
		const fixed = kind === 'start' ? end : loop.start;
		return { ...loop, start: Math.min(fixed, at), bars: Math.max(1, Math.abs(at - fixed)) };
	}

	/** The end of a press: a click plays from there, a pulled brace goes to the host. */
	end(): void {
		const { hold } = this;
		this.hold = undefined;
		if (!hold) return;
		const { loop } = this.host.state;
		if (hold.kind !== 'time') {
			if (hold.moved && loop) this.host.post({ type: 'loop', loop: { ...loop, on: true } });
			return;
		}
		if (hold.moved) return;
		const at = this.barAt(hold.x);
		const scene = hold.y < NUMBERS ? undefined : this.host.state.sections.find(({ start, cycles }) => at >= start && at < start + cycles);
		const bar = scene?.start ?? Math.floor(at);
		if (bar >= 0 && bar < this.total) this.host.post({ type: 'seek', cycle: bar });
	}
}
