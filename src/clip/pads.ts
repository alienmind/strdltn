// The pads of the part's Drum Rack in the clip window, large enough to play them with the fingers. What is tapped is
// recorded while the part is armed (Rec), else it waits for the button with the red arrow.
import { rowOfPad } from '../shared/padTaps.ts';
import { playedStep } from '../shared/stepRows.ts';
import { el } from '../ui/dom.ts';
import { flash } from '../ui/flash.ts';
import { padGrid } from '../ui/padGrid.ts';
import { type ClipHost, clipCycles } from './state.ts';

/** Steps of 64ths, as the step sequencer's playhead counts them. */
const TICKS = 64;

export class PadsView {
	readonly root = el('div', 'pads-view');
	private drawn = '';
	private lastTick = -1;

	constructor(private readonly host: ClipHost) {}

	/** Drawn again only when the pads changed: one that is pressed stays under its finger. */
	draw(): void {
		const { pads = [], bank, label } = this.host.state.model ?? {};
		const key = JSON.stringify([label, bank, pads]);
		if (key === this.drawn) return;
		this.drawn = key;
		this.root.replaceChildren(padGrid(pads, { tap: (sound) => this.host.post({ type: 'tap', sound }) }));
		if (pads.length) this.host.post({ type: 'loadPads', sounds: pads.map((pad) => pad.sound) });
	}

	/** The pads of the hits that play now light up. */
	tick(): void {
		const { model } = this.host.state;
		const cycles = clipCycles(this.host.state);
		const tick = cycles === undefined ? -1 : Math.floor(cycles * TICKS + 1e-9);
		const before = this.lastTick;
		this.lastTick = tick;
		const { drums } = model ?? {};
		if (!drums || tick < 0 || tick === before) return;
		const nodes = [...this.root.querySelectorAll<HTMLElement>('.pad[data-sound]')];
		const names = nodes.map((node) => node.dataset.sound ?? '');
		for (const row of drums.rows) {
			const step = playedStep(row, drums.steps, tick / TICKS);
			// The first tick of a step: a long step lights once.
			if (row.muted || step === undefined || !row.hits[step] || playedStep(row, drums.steps, (tick - 1) / TICKS) === step) continue;
			const node = nodes[rowOfPad(names, row.sound)];
			if (node) flash(node);
		}
	}
}
