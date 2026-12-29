// The strip of one chain in the Faders view: its color bar, fold arrow and name, its faders on the meter, its LFOs, the
// M, S, L and A buttons, the scope and the jack. It builds the elements from the model; the page (main.ts) keeps what is
// unfolded, the faders and the cables, and says when to draw.
import type { MixerChain, MixerModel, MixerSlider } from '../shared/chains.ts';
import type { ClockSnapshot } from '../shared/controls.ts';
import { jackHint } from '../shared/fadersView.ts';
import type { LfoInCode } from '../shared/lfo.ts';
import { must } from '../shared/must.ts';
import { el } from '../ui/dom.ts';
import { foldButton } from '../ui/fold.ts';
import type { CableDrag } from './cableDrag.ts';
import { type CableLayer, jack } from './cables.ts';
import type { ColorPopover } from './colorPopover.ts';
import { post } from './dom.ts';
import { blankRows } from './faderParts.ts';
import type { Meters } from './meters.ts';
import { openLfo } from './perform.ts';
import type { PumpScopes } from './scopes.ts';
import type { StripButtons } from './stripButtons.ts';

/** What a strip takes from the page. */
export interface StripPage {
	meters: Meters;
	pumpScopes: PumpScopes;
	cables: CableLayer;
	cableDrag: CableDrag;
	buttons: StripButtons;
	colors: ColorPopover;
	song(): string | undefined;
	lfos(): LfoInCode[];
	clock(): ClockSnapshot | undefined;
	isOpen(name: string): boolean;
	/** Unfolds or folds a strip and draws again. */
	setOpen(name: string, open: boolean): void;
	fader(slider: MixerSlider, chain: number, metered?: boolean): HTMLElement;
}

export class ChainStrip {
	constructor(private readonly page: StripPage) {}

	build(m: MixerModel, chain: MixerChain, index: number, isDucked: boolean): { strip: HTMLElement; out?: Element; input?: Element } {
		const sliders = [chain.gain, ...chain.controls].filter((i) => i !== undefined);
		// With nothing but its gain a strip is folded, whatever was kept: unfolded it was only wider than the others.
		const more = sliders.length > (chain.gain === undefined ? 0 : 1);
		const open = more && this.page.isOpen(chain.name);
		const strip = el('section', `strip panel${open ? ' open' : ''}${chain.muted ? ' muted' : ''}${chain.solo ? ' solo' : ''}`);
		strip.dataset.chain = String(index);
		if (chain.color) strip.style.setProperty('--track-color', chain.color);
		this.head(strip, chain, index, open, more);
		const body = strip.appendChild(el('div', 'body'));
		this.faders(body, m, chain, index, open ? sliders : chain.gain !== undefined ? [chain.gain] : []);
		// The LFOs of the part: a chip each, to change or remove it.
		this.lfos(strip, chain, index);
		strip.appendChild(this.page.buttons.row(chain, index));
		// The chain's scope under its faders. With `._scope()` in the chain it is green and moves
		// while the song plays; without, a gray flat line, and a click adds the `._scope()`, as
		// G does for the gain. A click on a green one takes it out again.
		this.scope(strip, m, chain, index);
		const foot = strip.appendChild(el('footer'));
		const socket = this.jack(foot, m, chain, index, isDucked);
		return { strip, out: socket, input: socket };
	}

	/** The color bar, the fold button and the name of a strip. */
	private head(strip: HTMLElement, chain: MixerChain, index: number, open: boolean, more: boolean): void {
		const colorBar = strip.appendChild(el('button', 'color-bar'));
		colorBar.title = `Track color: ${chain.colorName ?? chain.color ?? 'auto'}${chain.colorExplicit ? '' : ' (auto)'}. Click to change`;
		colorBar.addEventListener('click', (event) => {
			event.stopPropagation();
			this.page.colors.show(colorBar, index, chain);
		});

		const head = strip.appendChild(el('header'));
		const fold = head.appendChild(foldButton(open));
		fold.title = open ? 'Fold: only the gain fader' : 'Unfold: every slider of the chain';
		fold.disabled = !more;
		fold.addEventListener('click', () => {
			this.page.setOpen(chain.name, !open);
		});
		// A bare chain (a song without labels, as most snippets) is the whole song: it takes the file's name.
		const song = this.page.song();
		const name = head.appendChild(el('button', 'name', chain.bare && song ? song.replace(/\.strudel$/, '') : chain.name));
		name.title = chain.bare
			? 'The whole song: it has no labels, so its last expression is what plays. Click to show it in the code'
			: `${chain.label}:  -  click to show it in the code${chain.nameRule !== 'label' ? `\n(named from: ${chain.nameRule})` : ''}`;
		name.addEventListener('click', () => post({ type: 'reveal', chain: index }));
	}

	/** The faders a strip shows: the gain on the chain's meter, and every other slider when it is unfolded. */
	private faders(body: HTMLElement, m: MixerModel, chain: MixerChain, index: number, shown: number[]): void {
		const faders = body.appendChild(el('div', 'faders'));
		const toggleGain = () => post({ type: 'toggle', chain: index, button: 'gain' });
		for (const i of shown) {
			const isGain = i === chain.gain;
			const box = faders.appendChild(this.page.fader(must(m.sliders[i], 'the slider of a fader'), index, isGain));
			// The gain fader sits on the chain's level meter, as in Live's mixer, with no text: its value is over the scope.
			if (isGain) {
				// Blank rows, but a shared gain still says so: two strips on one gain move together.
				box.querySelectorAll(box.classList.contains('shared') ? '.label, .value' : '.label, .detail, .value').forEach((node) => node.classList.add('blank'));
				this.page.meters.add(box, String(index));
				clickToToggle(box.querySelector('input')!, toggleGain, 'Drag to set the gain. Click the triangle to take the gain fader out of the code');
			}
		}
		// No gain fader: the meter still shows the chain, and a dim triangle at the bottom puts one in the code.
		if (chain.gain === undefined) {
			const box = faders.insertBefore(el('div', 'fader off'), faders.firstChild);
			this.page.meters.add(box, String(index));
			const off = box.querySelector('.meter-well')!.appendChild(el('button', 'off-thumb'));
			off.title = 'No gain fader. Click to put one in the code';
			off.addEventListener('click', toggleGain);
			blankRows(box);
		}
	}

	private lfos(strip: HTMLElement, chain: MixerChain, index: number): void {
		const own = this.page.lfos().filter((lfo) => lfo.chain === index);
		if (own.length) {
			const row = strip.appendChild(el('div', 'lfos'));
			for (const lfo of own) {
				const chip = row.appendChild(el('button', 'lfo-chip', `~ ${lfo.call ?? 'lfo'}`));
				chip.title = `${lfo.call ?? 'A value'} follows ${lfo.shape} over ${lfo.period} cycles, ${lfo.min} to ${lfo.max} (in place of ${lfo.source}). Click to change or remove it`;
				chip.addEventListener('click', () => {
					const rect = chip.getBoundingClientRect();
					openLfo({ title: `${lfo.call ?? 'value'} of ${chain.name}`, initial: lfo, existing: lfo.index }, { left: rect.left, bottom: rect.bottom, top: rect.top }, this.page.clock);
				});
			}
		}
	}

	private scope(strip: HTMLElement, m: MixerModel, chain: MixerChain, index: number): void {
		const scopeBox = strip.appendChild(el('div', 'scope-box'));
		const scope = scopeBox.appendChild(el('canvas', `scope${chain.scope ? '' : ' off'}`));
		// The gain's value, over the scope. A fader move updates it, as it updates every output of its slider.
		if (chain.gain !== undefined) {
			const gain = must(m.sliders[chain.gain], 'the gain slider');
			const value = scopeBox.appendChild(el('output', 'scope-value', String(gain.value)));
			value.dataset.slider = String(gain.index);
			value.title = `Gain${gain.constant ? ` (${gain.constant})` : ''}`;
		}
		scope.dataset.chain = String(index);
		scope.title = chain.scope ? 'Scope of the chain (._scope()). Click to take it out of the code' : 'No scope. Click to add ._scope() to the chain';
		scope.addEventListener('click', () => post({ type: 'toggle', chain: index, button: 'scope' }));
		this.page.pumpScopes.add(scope, chain.scope ? chain.label : undefined);
	}

	/** The strip's jack: its duck cables start here, the cables that duck it end here. */
	private jack(foot: HTMLElement, m: MixerModel, chain: MixerChain, index: number, isDucked: boolean): Element {
		// The orbit is said in the jack's tooltip, with what the jack does.
		const orbitText = chain.orbit === undefined ? 'Orbit: not a number we can read here' : `Orbit ${chain.orbit}: room and delay are shared per orbit`;
		// One jack per strip: the cables this chain sends (its duck)
		// start here, and the cables that duck it end here. A drag from a jack where a cable
		// ends pulls that cable off; from a jack with none, or with Alt held, it starts a new one.
		const ducks = chain.ducks ?? [];
		const sends = m.ducks.some((d) => d.from === index && d.to !== undefined);
		const incoming = m.ducks.find((d) => d.to === index);
		const said = [
			orbitText,
			chain.duckUnknown ? 'Ducks: orbits not readable, edit them in the code' : ducks.length ? `Ducks orbits ${ducks.join(', ')}` : '',
			jackHint(this.page.cables.shown, incoming && `${m.chains[incoming.from]?.name} on orbit ${incoming.orbit}`),
		].filter(Boolean);
		const socket = foot.appendChild(jack(sends || isDucked, said.join('.\n')));
		socket.addEventListener('pointerdown', (event) => {
			const pointer = event as PointerEvent;
			if (incoming && !pointer.altKey) this.page.cableDrag.start(pointer, incoming.from, { orbit: incoming.orbit, to: index });
			else this.page.cableDrag.start(pointer, index);
		});
		const empty = m.ducks.filter((d) => d.from === index && d.to === undefined).map((d) => `orbit ${d.orbit} (empty)`);
		if (chain.duckUnknown) empty.push('orbits not readable');
		if (empty.length) foot.appendChild(el('div', 'note', empty.join(', ')));
		return socket;
	}
}

/**
 * A click on the fader's triangle, without moving it, calls `toggle`; a drag still moves the fader. A click elsewhere in
 * the lane moves the value there, as a range input does, so it is not a toggle either.
 */
function clickToToggle(input: HTMLInputElement, toggle: () => void, title: string): void {
	input.title = title;
	let start: { y: number; value: string } | undefined;
	input.addEventListener('pointerdown', (event) => (start = { y: event.clientY, value: input.value }));
	input.addEventListener('pointerup', (event) => {
		if (start && Math.abs(event.clientY - start.y) < 3 && input.value === start.value) toggle();
		start = undefined;
	});
}
