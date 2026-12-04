// The live BAR.BEAT counter of Music Controls with its four beat LEDs, run from the song's clock on every frame while
// the song plays.
import { type ControlsState, cycleToBarBeat } from '../shared/controls.ts';
import { el } from '../ui/dom.ts';

/** Builds the counter once into `into` and returns how to follow a new state. */
export function createBeatHud(into: HTMLElement): (state: ControlsState) => void {
	const hud = into.appendChild(el('div', 'beat-hud'));
	hud.title = 'Live BAR.BEAT counter synced to Strudel scheduler';
	const text = hud.appendChild(el('span', 'bar-beat tabular', '001.1'));
	const leds = hud.appendChild(el('span', 'beat-dots'));
	const dots = Array.from({ length: 4 }, (_, i) => leds.appendChild(el('i', i === 0 ? 'beat-dot downbeat' : 'beat-dot')));
	let frame = 0;
	let state: ControlsState = { known: false, playing: false };
	const draw = (): void => {
		cancelAnimationFrame(frame);
		const clock = state.clock;
		if (!state.playing || !clock) {
			text.textContent = '001.1';
			hud.classList.remove('active');
			for (const d of dots) d.classList.remove('lit');
			return;
		}
		hud.classList.add('active');
		const elapsed = Math.max(0, (Date.now() - clock.at) / 1000);
		const { bar, beat } = cycleToBarBeat(clock.cycle + elapsed * clock.cps);
		text.textContent = `${String(bar).padStart(3, '0')}.${beat}`;
		dots.forEach((d, i) => d.classList.toggle('lit', i === beat - 1));
		frame = requestAnimationFrame(draw);
	};
	return (next) => {
		state = next;
		draw();
	};
}
