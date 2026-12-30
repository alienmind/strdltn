// The Master strip, first and always there: the whole mix as Live's Master track, its meter and peak, and the speaker
// guard. The global sliders (in setcps(), or used by no chain) are its inner sliders, folded and unfolded as a chain's
// own. Dim when no song is shown.
import type { MixerModel, MixerSlider } from '../shared/chains.ts';
import { el } from '../ui/dom.ts';
import { foldButton } from '../ui/fold.ts';
import { backPlate } from './chainStrip.ts';
import { post } from './dom.ts';

export const MASTER = '@master';

/** What the strip takes from the page: its fold state and the page's own fader and meter. */
export interface MasterParts {
	unfolded: Set<string>;
	/** The speaker guard is on. */
	limiter: boolean;
	toggleFold(): void;
	fader(slider: MixerSlider): HTMLElement;
	addMeter(box: HTMLElement, key: string): void;
	/** The strips show their back: nothing to set on Master there. */
	behind: boolean;
}

export function masterStrip(m: MixerModel | undefined, parts: MasterParts): HTMLElement {
	const globals = m?.global ?? [];
	const open = !parts.behind && parts.unfolded.has(MASTER) && globals.length > 0;
	const strip = el('section', `strip panel master${open ? ' open' : ''}${m ? '' : ' disabled'}`);
	strip.appendChild(el('span', 'color-bar'));
	const head = strip.appendChild(el('header'));
	const fold = head.appendChild(foldButton(open));
	fold.disabled = !globals.length;
	fold.title = !globals.length ? 'No global sliders: none in setcps() and none unused' : open ? 'Fold: only the meter' : `Unfold: the ${globals.length} global sliders (in setcps(), or used by no chain)`;
	fold.addEventListener('click', () => parts.toggleFold());
	head.appendChild(el('span', 'name', 'Master')).title = 'The whole mix, as it goes to the speakers';
	if (parts.behind) {
		backPlate(strip, 'out');
		return strip;
	}
	const faders = strip.appendChild(el('div', 'body')).appendChild(el('div', 'faders'));
	const box = faders.appendChild(el('div', 'fader'));
	parts.addMeter(box, 'master');
	box.appendChild(el('span', 'value', 'out'));
	for (const index of open ? globals : []) {
		const slider = m?.sliders[index];
		if (slider) faders.appendChild(parts.fader(slider));
	}
	strip.appendChild(el('div', 'ms')).appendChild(limiterButton(parts.limiter));
	return strip;
}

/** The speaker guard sits on the Master strip, the output it guards; it works with no song shown as well. */
function limiterButton(on: boolean): HTMLElement {
	const button = el('button', `head-btn lim${on ? ' on' : ''}`, 'LIM');
	button.title = on
		? 'Speaker guard ON: a limiter on the output of this machine, not part of the song (strudel.cc and a render do not hear it). Click to turn it off'
		: 'Speaker guard OFF. Click to put a limiter on the output of this machine, so a loud mistake does not hurt the speakers. It is not part of the song: strudel.cc and a render do not hear it';
	button.addEventListener('click', () => post({ type: 'limiter', on: !on }));
	return button;
}
