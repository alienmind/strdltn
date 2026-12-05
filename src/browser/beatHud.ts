// The live BAR.BEAT counter of Music Controls with its four beat LEDs, run from the song's clock on every frame while
// the song plays, and the countdown of a launch or an edit that waits for the song's launch quantization (`lands` of
// the clock, src/shared/quantize.ts).
import { type ControlsState, cycleToBarBeat } from '../shared/controls.ts';
import { countdownLabel } from '../shared/quantize.ts';
import { el } from '../ui/dom.ts';

/** Builds the counter once into `into` and returns how to follow a new state. */
export function createBeatHud(into: HTMLElement): (state: ControlsState) => void {
	const hud = into.appendChild(el('div', 'beat-hud'));
	hud.title = 'Live BAR.BEAT counter synced to Strudel scheduler';
	const text = hud.appendChild(el('span', 'bar-beat tabular', '001.1'));
	const leds = hud.appendChild(el('span', 'beat-dots'));
	const dots = Array.from({ length: 4 }, (_, i) => leds.appendChild(el('i', i === 0 ? 'beat-dot downbeat' : 'beat-dot')));
	const count = hud.appendChild(el('span', 'quant-count tabular'));
	count.title = "Bars and beats until the launch or the edit that waits lands, on the song's Quantization";
	let frame = 0;
	let state: ControlsState = { known: false, playing: false };
	const draw = (): void => {
		cancelAnimationFrame(frame);
		const clock = state.clock;
		if (!state.playing || !clock) {
			text.textContent = '001.1';
			count.textContent = '';
			hud.classList.remove('active');
			for (const d of dots) d.classList.remove('lit');
			return;
		}
		hud.classList.add('active');
		const elapsed = Math.max(0, (Date.now() - clock.at) / 1000);
		const cycle = clock.cycle + elapsed * clock.cps;
		const { bar, beat } = cycleToBarBeat(cycle);
		const left = clock.lands === undefined ? 0 : clock.lands - cycle;
		count.textContent = left > 0 ? countdownLabel(left) : '';
		text.textContent = `${String(bar).padStart(3, '0')}.${beat}`;
		dots.forEach((d, i) => d.classList.toggle('lit', i === beat - 1));
		frame = requestAnimationFrame(draw);
	};
	return (next) => {
		state = next;
		draw();
	};
}
