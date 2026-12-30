// The keys of the Arrangement for time: the loop brace, the time commands on the bars of all parts, zoom to what is
// picked, the grid, and the ends of the song. The combinations are Live's own. The keys of one clip are in clipEditing.ts.
import { type LoopBrace, songBars } from '../shared/arrangement.ts';
import type { PaneHost } from './state.ts';

/** Grid steps in bars: a clip of a song in clip form lasts whole bars. */
const STEPS = [1, 2, 4, 8, 16];

/** What the keys ask of the timeline. */
export interface TimeView {
	fit(): void;
	showBars(start: number, bars: number): void;
	zoomBack(): void;
	toggleFollow(): void;
	toggleSnap(): void;
	toggleAutomation(): void;
	/** The song's position on the timeline, while it plays. */
	playhead(): number | undefined;
	invalidate(): void;
}

export class TimeKeys {
	/** The bars Ctrl+Shift+C or X took, for Ctrl+Shift+V. */
	private taken: { from: number; to: number; cut: boolean } | undefined;

	constructor(
		private readonly host: PaneHost,
		private readonly view: TimeView,
	) {}

	/** False when the key is none of these. */
	key(event: KeyboardEvent): boolean {
		const ctrl = event.ctrlKey || event.metaKey;
		const name = event.key.toLowerCase();
		if (this.host.state.loopPicked && this.moveLoop(name, ctrl)) return true;
		if (event.shiftKey && (ctrl || event.altKey) && name === 'f') return this.did(() => this.view.toggleFollow());
		if (event.altKey) return false;
		const run = ctrl && event.shiftKey ? this.timeCommand(name) : ctrl ? this.ctrlKey(name) : event.shiftKey ? undefined : this.plainKey(name);
		if (!run) return false;
		run();
		this.view.invalidate();
		return true;
	}

	private did(run: () => void): true {
		run();
		return true;
	}

	private get total(): number {
		return songBars(this.host.state.sections);
	}

	private plainKey(name: string): (() => void) | undefined {
		const { state } = this.host;
		switch (name) {
			case 'z':
				return () => (state.clipPick ? this.view.showBars(state.clipPick.start, state.clipPick.bars) : this.host.say('Pick a clip or some bars to zoom to'));
			case 'x':
				return () => this.view.zoomBack();
			case 'w':
				return () => this.view.fit();
			case 'a':
				return () => this.view.toggleAutomation();
			case 'home':
				return () => this.cursorTo(0);
			case 'end':
				return () => this.cursorTo(this.total);
			case 'escape':
				return state.clipPick || state.loopPicked ? () => this.unpick() : undefined;
			case '0':
				return () => this.host.say('Strudel has no clip that is switched off: Delete takes it out of these bars, F1 to F8 mute a part');
			default:
				return undefined;
		}
	}

	private ctrlKey(name: string): (() => void) | undefined {
		const { state } = this.host;
		switch (name) {
			case 'l':
				return () => this.toggleLoop();
			case 'i':
				return () => this.host.post({ type: 'timeEdit', op: 'silence', from: state.marker?.bar ?? 0, to: state.marker?.bar ?? 0, at: state.marker?.bar ?? 0 });
			case 'a':
				return () => (state.clipPick = this.total ? { lane: state.marker?.lane ?? 0, start: 0, bars: this.total, range: true } : undefined);
			case '1':
				return () => this.gridStep(-1);
			case '2':
				return () => this.gridStep(1);
			case '3':
				return () => this.host.say('The grid here is whole bars. Triplets are in the notes of a clip');
			case '4':
				return () => this.view.toggleSnap();
			default:
				return undefined;
		}
	}

	private timeCommand(name: string): (() => void) | undefined {
		switch (name) {
			case 'c':
			case 'x':
				return () => this.take(name === 'x');
			case 'v':
				return () => this.paste();
			case 'd':
				return () => this.withBars((from, to) => {
					this.host.post({ type: 'timeEdit', op: 'repeat', from, to, at: to });
					this.pickBars(to, to - from);
				});
			case 'delete':
			case 'backspace':
				return () => this.withBars((from, to) => {
					this.host.post({ type: 'timeEdit', op: 'remove', from, to });
					this.unpick();
				});
			case 'l':
				return () => this.loopContents();
			case ' ':
				return () => {
					const at = this.view.playhead();
					if (at !== undefined) this.cursorTo(Math.round(at));
				};
			default:
				return undefined;
		}
	}

	/** The picked bars, which stand for those of all parts. */
	private withBars(run: (from: number, to: number) => void): void {
		const pick = this.host.state.clipPick;
		if (!pick) return this.host.say('Pick some bars first: drag over them, or Shift and the arrows');
		// The places the taken bars were at are others after this.
		this.taken = undefined;
		run(pick.start, pick.start + pick.bars);
	}

	private take(cut: boolean): void {
		this.withBars((from, to) => {
			this.taken = { from, to, cut };
			this.host.say(`Bars ${from + 1} to ${to} of all parts: Ctrl+Shift+V ${cut ? 'moves' : 'puts'} them ${cut ? '' : 'in '}at the cursor`);
		});
	}

	private paste(): void {
		const { marker } = this.host.state;
		const { taken } = this;
		if (!taken || !marker) return this.host.say('Pick some bars, Ctrl+Shift+C or X, then click where they go');
		const { from, to, cut } = taken;
		const bars = to - from;
		this.host.post({ type: 'timeEdit', op: cut ? 'move' : 'repeat', from, to, at: marker.bar });
		// A paste in front of the bars that were taken pushes them on.
		this.taken = cut ? undefined : marker.bar <= from ? { from: from + bars, to: to + bars, cut } : taken;
		this.pickBars(cut && marker.bar >= to ? marker.bar - bars : marker.bar, bars);
	}

	private pickBars(start: number, bars: number): void {
		const { state } = this.host;
		const lane = state.marker?.lane ?? state.clipPick?.lane ?? 0;
		state.clipPick = { lane, start, bars, range: true };
		state.marker = { lane, bar: start };
	}

	private unpick(): void {
		this.host.state.clipPick = undefined;
		this.host.state.loopPicked = false;
	}

	private cursorTo(bar: number): void {
		const { state } = this.host;
		const lane = state.marker?.lane ?? 0;
		state.marker = { lane, bar };
		state.clipPick = undefined;
		this.host.reveal(lane, bar);
	}

	private gridStep(by: 1 | -1): void {
		const { state } = this.host;
		state.step = STEPS[Math.max(0, Math.min(STEPS.length - 1, STEPS.indexOf(state.step) + by))] ?? 1;
		this.host.say(`Grid: ${state.step} bar${state.step === 1 ? '' : 's'} (Ctrl+1 narrower, Ctrl+2 wider, Alt while dragging: 1 bar)`);
	}

	// ---- the loop brace

	private setLoop(loop: LoopBrace): void {
		this.host.state.loop = loop;
		this.host.post({ type: 'loop', loop });
	}

	/** Ctrl+L: the picked bars loop; with nothing new picked the loop goes off or on again. */
	private toggleLoop(): void {
		const { clipPick: pick, loop } = this.host.state;
		if (pick && !(loop?.on && loop.start === pick.start && loop.bars === pick.bars)) return this.setLoop({ start: pick.start, bars: pick.bars, on: true });
		if (loop) return this.setLoop({ ...loop, on: !loop.on });
		if (this.total) this.setLoop({ start: 0, bars: this.total, on: true });
	}

	private loopContents(): void {
		const { loop } = this.host.state;
		if (loop) this.pickBars(loop.start, loop.bars);
		else this.host.say('No loop yet: pick some bars, then Ctrl+L');
	}

	/** The arrows on the picked brace: along the grid, by its own length, and with Ctrl longer, shorter, double and half. */
	private moveLoop(name: string, ctrl: boolean): boolean {
		const { loop, step } = this.host.state;
		const total = this.total;
		if (!loop) return false;
		const { start, bars } = loop;
		const moves: Record<string, [start: number, bars: number]> = ctrl
			? { arrowleft: [start, bars - step], arrowright: [start, bars + step], arrowup: [start, bars * 2], arrowdown: [start, bars / 2] }
			: { arrowleft: [start - step, bars], arrowright: [start + step, bars], arrowup: [start + bars, bars], arrowdown: [start - bars, bars] };
		const move = moves[name];
		if (!move) return false;
		if (Number.isInteger(move[1]) && move[1] >= 1 && move[0] >= 0 && move[0] + move[1] <= total) this.setLoop({ ...loop, start: move[0], bars: move[1] });
		this.view.invalidate();
		return true;
	}
}
