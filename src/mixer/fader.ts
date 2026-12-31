// One fader of a strip: the peak of a metered one or the name of the slider, the track, the value, and the mark of its MIDI
// knob. The hand that moves it is in faderHand.ts.
import type { MixerModel, MixerSlider } from '../shared/chains.ts';
import { KNOWN } from '../shared/rack/ranges.ts';
import { el } from '../ui/dom.ts';
import { openLfo } from '../ui/lfoDrawer.ts';
import { type MenuEntry, showMenu } from '../ui/menu.ts';
import { formatValue } from './bus.ts';
import { post } from './dom.ts';
import { attachFaderHand } from './faderHand.ts';
import { faderInput, showValue, typeValue } from './faderParts.ts';

const KNOB = '<svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8.5" r="5.5" fill="var(--knob-fill)" stroke="currentColor" stroke-width="1.5"/><path d="M8 8.5 5 5" stroke="var(--knob-mark)" stroke-width="1.5" stroke-linecap="round"/></svg>';

/** What the faders take from the page. */
export interface FaderPage {
	strips: HTMLElement;
	model(): MixerModel | undefined;
	/** The slider waiting for a CC, by where its number starts. */
	learning(): number | undefined;
	/** The song's cycle now, while it plays. */
	cycle(): number | undefined;
	/** A fader is held, or a value typed: the strips are not drawn meanwhile. */
	hold(on: boolean): void;
	typing(on: boolean): void;
}

export class Faders {
	/** What a right click on a fader offers beside the menu of its strip. */
	private readonly entries = new WeakMap<Element, (event: MouseEvent) => MenuEntry[]>();

	constructor(private readonly page: FaderPage) {}

	entriesAt(event: MouseEvent): MenuEntry[] {
		const box = (event.target as Element).closest('.fader');
		return (box && this.entries.get(box)?.(event)) ?? [];
	}

	/**
	 * `chain`: the strip it is drawn in. A slider that other strips use too says so in its tooltip and by its color, and one
	 * that nothing uses is dimmed: without that, both look like bugs.
	 */
	build(slider: MixerSlider, chain?: number, metered = false): HTMLElement {
		const model = this.page.model();
		const others = (slider.chains ?? []).filter((c) => c !== chain).map((c) => model?.chains[c]?.name).filter(Boolean);
		const part = chain === undefined ? undefined : model?.chains[chain]?.name;
		const name = `${slider.label}${part ? ` of ${part}` : ''}`;
		const box = el('div', `fader${slider.unused ? ' unused' : ''}${others.length ? ' shared' : ''}`);
		box.appendChild(el('span', 'top', slider.label));
		const input = faderInput(slider);
		input.setAttribute('aria-label', name);
		box.appendChild(metered ? input : subWell(input));
		showValue(input, slider, slider.value);
		box.title = title(slider, others as string[]);
		box.append(this.value(slider, input), this.knobButton(slider));
		this.entries.set(box, (event) => [{ label: 'Modulate (LFO)...', run: () => this.modulate(slider, chain, name, event) }]);
		box.addEventListener('contextmenu', (event) => {
			// The strip of a part has a menu of its own, with these on top.
			if (box.closest('.strip[data-chain]')) return;
			event.preventDefault();
			showMenu(event.clientX, event.clientY, this.entriesAt(event));
		});
		attachFaderHand(box, input, { range: { min: slider.min, max: slider.max, step: Number(input.step) }, def: KNOWN[slider.label]?.[0]?.def, hold: (on) => this.page.hold(on) });
		input.addEventListener('input', () => this.moved(slider, input));
		return box;
	}

	private value(slider: MixerSlider, input: HTMLInputElement): HTMLElement {
		const output = el('output', 'value', String(slider.value));
		output.dataset.slider = String(slider.index);
		output.title = 'Click to type a value';
		typeValue(output, input, (on) => {
			// The slider may have moved in the song while the number was typed.
			if (!on) output.textContent = formatValue(Number(input.value), slider);
			this.page.typing(on);
		});
		return output;
	}

	/** A slider used by two chains has a fader in each strip. They are one slider. */
	private moved(slider: MixerSlider, input: HTMLInputElement): void {
		const num = Number(input.value);
		const value = formatValue(num, slider);
		for (const one of this.page.strips.querySelectorAll<HTMLInputElement>(`input[data-slider="${slider.index}"]`)) {
			if (one !== input) one.value = input.value;
			showValue(one, slider, num);
		}
		for (const out of this.page.strips.querySelectorAll(`output[data-slider="${slider.index}"]`)) out.textContent = value;
		post({ type: 'slider', index: slider.index, value });
	}

	/** The drawer writes the LFO in place of the slider, where this part uses it. */
	private modulate(slider: MixerSlider, chain: number | undefined, title: string, event: MouseEvent): void {
		openLfo(
			{ title, initial: { shape: 'sine', period: 4, min: slider.min, max: slider.max }, apply: (lfo) => post({ type: 'lfo', slider: slider.index, chain, lfo }) },
			{ left: event.clientX, bottom: event.clientY },
			this.page.cycle,
		);
	}

	/**
	 * MIDI learn for a slider, as the knob button left of its line in the code. The host
	 * puts `.knob(cc)` on the slider call wherever it is written, a constant included.
	 */
	private knobButton(slider: MixerSlider): HTMLElement {
		const knob = el('button', `knob${slider.from === this.page.learning() ? ' learning' : slider.knob === undefined ? '' : ' on'}`);
		knob.dataset.from = String(slider.from);
		knob.innerHTML = KNOB;
		if (slider.knob !== undefined) knob.appendChild(el('span', 'cc', String(slider.knob)));
		knob.title = slider.knob === undefined ? 'Click, then turn a knob on your MIDI controller: it moves this fader' : `Knob on CC ${slider.knob}. Click to take it off`;
		knob.addEventListener('click', () => post({ type: 'knob', index: slider.index, toggle: true }));
		return knob;
	}
}

/** The track of a fader that stands on no meter. */
function subWell(input: HTMLInputElement): HTMLElement {
	const well = el('div', 'sub-well');
	well.appendChild(el('div', 'sub-track')).appendChild(el('div', 'sub-fill'));
	well.append(el('div', 'sub-cap'), input);
	return well;
}

function title(slider: MixerSlider, others: readonly string[]): string {
	if (slider.unused) return `${slider.constant ?? slider.label}: no chain uses it, so it changes nothing. Use it in a chain, or take it out of the code`;
	const text = `${slider.label}${slider.constant ? ` (${slider.constant})` : ''}: from ${slider.min} to ${slider.max}. Drag it, with Shift finely; a double click sets the default. The sound changes at once and the number in the code after a moment.`;
	return others.length ? `${text}\nThe same slider as on ${others.join(', ')}: they move together, and a knob maps both. Give each its own slider to set them apart.` : text;
}
