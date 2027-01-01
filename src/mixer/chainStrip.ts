// The strip of one chain in the Faders view: its color bar, fold arrow and name, its faders on the meter, its LFOs, the
// M, S, L and A buttons, the scope and the jack. It builds the elements from the model; the page (main.ts) keeps what is
// unfolded, the faders and the cables, and says when to draw.
import type { MixerChain, MixerModel, MixerSlider } from '../shared/chains.ts';
import { duckHint, jackHint } from '../shared/fadersView.ts';
import type { LfoInCode } from '../shared/lfo.ts';
import { must } from '../shared/must.ts';
import { el } from '../ui/dom.ts';
import { foldButton } from '../ui/fold.ts';
import type { CableDrag } from './cableDrag.ts';
import { type CableLayer, jack } from './cables.ts';
import type { ColorPopover } from './colorPopover.ts';
import { post } from './dom.ts';
import type { Meters } from './meters.ts';
import { openLfo } from '../ui/lfoDrawer.ts';
import type { PumpScopes } from './scopes.ts';
import type { StripButtons } from './stripButtons.ts';
import { type MenuEntry, showMenu } from '../ui/menu.ts';

/** What a strip takes from the page. */
export interface StripPage {
	meters: Meters;
	pumpScopes: PumpScopes;
	cables: CableLayer;
	cableDrag: CableDrag;
	buttons: StripButtons;
	colors: ColorPopover;
	song(): string | undefined;
	/** The gain each chain writes in its code when it has no slider, by chain index (`gainTexts`). */
	gainText(chain: number): string | undefined;
	/** The scopes are shown (`strdltn.faders.scopes`). The jacks are while `cables.shown`. */
	scopesShown(): boolean;
	lfos(): LfoInCode[];
	/** The song's cycle now, while it plays. */
	cycle(): number | undefined;
	isOpen(name: string): boolean;
	/** Unfolds or folds a strip and draws again. */
	setOpen(name: string, open: boolean): void;
	fader(slider: MixerSlider, chain: number, metered?: boolean): HTMLElement;
	/** Move left and Move right, where there is a strip to pass. */
	orderEntries(chain: number): MenuEntry[];
	/** What the fader under a right click adds to the strip's menu. */
	faderEntries(event: MouseEvent): MenuEntry[];
}

export class ChainStrip {
	constructor(private readonly page: StripPage) {}

	build(m: MixerModel, chain: MixerChain, index: number, isDucked: boolean): { strip: HTMLElement; socket?: HTMLElement } {
		const sliders = [chain.gain, ...chain.controls].filter((i) => i !== undefined);
		// With nothing but its gain a strip is folded, whatever was kept: unfolded it was only wider than the others.
		const more = sliders.length > (chain.gain === undefined ? 0 : 1);
		const behind = this.page.cables.shown;
		const open = more && !behind && this.page.isOpen(chain.name);
		const strip = el('section', `strip panel${open ? ' open' : ''}${chain.muted ? ' muted' : ''}${chain.solo ? ' solo' : ''}`);
		strip.dataset.chain = String(index);
		if (chain.color) strip.style.setProperty('--track-color', chain.color);
		this.head(strip, chain, index, open, more);
		strip.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			this.menu(event, strip, chain, index);
		});
		if (behind) return { strip, socket: this.jack(strip, m, chain, index, isDucked) };
		this.duckMark(strip, m, chain, index);
		const body = strip.appendChild(el('div', 'body'));
		this.faders(body, m, chain, index, open ? sliders : chain.gain !== undefined ? [chain.gain] : []);
		// The LFOs of the part: a chip each, to change or remove it.
		this.lfos(strip, chain, index);
		strip.appendChild(this.page.buttons.row(chain, index));
		// The chain's scope under its faders. With `._scope()` in the chain it moves while the song plays; without, a gray
		// flat line, and a click adds the `._scope()`. A click on a moving one takes it out again.
		if (this.page.scopesShown()) this.scope(strip, chain, index);
		return { strip };
	}

	/** Everything a strip can do, in one menu: a small click target alone does not say what it does. */
	private menu(event: MouseEvent, strip: HTMLElement, chain: MixerChain, index: number): void {
		const own = this.page.faderEntries(event);
		const toggle = (button: 'gain' | 'scope') => post({ type: 'toggle', chain: index, button });
		showMenu(event.clientX, event.clientY, [
			...own,
			...(own.length ? ['separator' as const] : []),
			{ label: 'Show in the code', run: () => post({ type: 'reveal', chain: index }) },
			{ label: 'Color...', run: () => this.page.colors.show(strip.querySelector<HTMLElement>('.track-dot') ?? strip, index, chain) },
			{ label: chain.gain === undefined ? 'Put a fader on the gain' : 'Take the gain fader out of the code', run: () => toggle('gain') },
			{ label: chain.scope ? 'Take the scope out of the code' : 'Add a scope to the code', run: () => toggle('scope') },
			...this.page.orderEntries(index),
			{ label: this.page.cables.shown ? 'Back to the faders' : 'Show the sidechain cables', run: () => post({ type: 'turn' }) },
		]);
	}

	/** The color's edge and its dot, the fold button and the name of a strip. */
	private head(strip: HTMLElement, chain: MixerChain, index: number, open: boolean, more: boolean): void {
		strip.appendChild(el('span', 'color-bar'));
		const head = strip.appendChild(el('header'));
		const fold = head.appendChild(foldButton(open));
		fold.title = open ? 'Fold: only the gain fader' : 'Unfold: every slider of the chain';
		fold.disabled = !more;
		fold.addEventListener('click', () => {
			this.page.setOpen(chain.name, !open);
		});
		const dot = head.appendChild(el('button', 'track-dot'));
		dot.title = `Track color: ${chain.colorName ?? chain.color ?? 'auto'}${chain.colorExplicit ? '' : ' (auto)'}. Click to change`;
		dot.setAttribute('aria-label', 'Track color');
		dot.addEventListener('click', (event) => {
			event.stopPropagation();
			this.page.colors.show(dot, index, chain);
		});
		// A bare chain (a song without labels, as most snippets) is the whole song: it takes the file's name.
		const song = this.page.song();
		const name = head.appendChild(el('button', 'name', chain.bare && song ? song.replace(/\.strudel$/, '') : chain.name));
		name.title = chain.bare
			? 'The whole song: it has no labels, so its last expression is what plays. Click to show it in the code'
			: `${chain.label}:  -  click to show it in the code, drag it to move the part${chain.nameRule !== 'label' ? `\n(named from: ${chain.nameRule})` : ''}`;
		name.addEventListener('click', () => post({ type: 'reveal', chain: index }));
	}

	/** A small mark at the name when the part ducks others or is ducked, so a sidechain shows also without its cable. */
	private duckMark(strip: HTMLElement, m: MixerModel, chain: MixerChain, index: number): void {
		const by = m.ducks.filter((duck) => duck.to === index).flatMap((duck) => m.chains[duck.from]?.name ?? []);
		const mark = strip.querySelector('header')!.appendChild(el('button', 'duck-mark'));
		const hint = duckHint(chain.ducks ?? [], [...new Set(by)]);
		mark.classList.toggle('on', !!hint);
		if (hint) mark.title = `${hint}.\nClick to turn the strips around and see the cables`;
		mark.addEventListener('click', () => post({ type: 'turn' }));
	}

	/** The faders a strip shows: the gain on the chain's meter, and every other slider when it is unfolded. */
	private faders(body: HTMLElement, m: MixerModel, chain: MixerChain, index: number, shown: number[]): void {
		const faders = body.appendChild(el('div', 'faders'));
		for (const i of shown) {
			const isGain = i === chain.gain;
			const box = faders.appendChild(this.page.fader(must(m.sliders[i], 'the slider of a fader'), index, isGain));
			// The gain fader sits on the chain's level meter, as in Live's mixer.
			if (isGain) this.page.meters.add(box, String(index));
		}
		if (chain.gain === undefined) faders.insertBefore(this.noFader(index, () => post({ type: 'toggle', chain: index, button: 'gain' })), faders.firstChild);
	}

	/** A part whose gain is no slider: its meter, and the gain as the code has it. A click makes it a slider. */
	private noFader(index: number, add: () => void): HTMLElement {
		const box = el('div', 'fader off');
		this.page.meters.add(box, String(index));
		const written = this.page.gainText(index);
		const button = box.appendChild(el('button', 'value add-gain', written === 'in code' ? '+ fader' : (written ?? '+ gain')));
		button.title = written === undefined ? 'No gain in the code. Click to add a fader for it' : `The gain is ${written === 'in code' ? 'a pattern in the code' : `${written} in the code`}, with no slider. Click to put a fader on it`;
		button.addEventListener('click', add);
		return box;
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
					openLfo({ title: `${lfo.call ?? 'value'} of ${chain.name}`, initial: lfo, apply: (next) => post({ type: 'lfoEdit', index: lfo.index, lfo: next }), remove: () => post({ type: 'lfoEdit', index: lfo.index }) }, { left: rect.left, bottom: rect.bottom, top: rect.top }, this.page.cycle);
				});
			}
		}
	}

	private scope(strip: HTMLElement, chain: MixerChain, index: number): void {
		const scopeBox = strip.appendChild(el('div', 'scope-box'));
		const scope = scopeBox.appendChild(el('canvas', `scope${chain.scope ? '' : ' off'}`));
		scope.dataset.chain = String(index);
		scope.title = chain.scope ? 'Scope of the chain (._scope()). Click to take it out of the code' : 'No scope. Click to add ._scope() to the chain';
		scope.addEventListener('click', () => post({ type: 'toggle', chain: index, button: 'scope' }));
		this.page.pumpScopes.add(scope, chain.scope ? chain.label : undefined);
	}

	/** The back of the strip with its jack: its duck cables start here, the cables that duck it end here. */
	private jack(strip: HTMLElement, m: MixerModel, chain: MixerChain, index: number, isDucked: boolean): HTMLElement {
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
			jackHint(incoming && `${m.chains[incoming.from]?.name} on orbit ${incoming.orbit}`),
		].filter(Boolean);
		const socket = backPlate(strip, String(chain.orbit ?? '?'), jack(sends || isDucked, said.join('.\n')));
		socket.addEventListener('pointerdown', (event) => {
			const pointer = event as PointerEvent;
			if (incoming && !pointer.altKey) this.page.cableDrag.start(pointer, incoming.from, { orbit: incoming.orbit, to: index });
			else this.page.cableDrag.start(pointer, index);
		});
		const empty = m.ducks.filter((d) => d.from === index && d.to === undefined).map((d) => `orbit ${d.orbit} (empty)`);
		if (chain.duckUnknown) empty.push('orbits not readable');
		if (empty.length) socket.after(el('div', 'note', empty.join(', ')));
		return socket;
	}
}

/** The back of a strip: what its part goes out by, and its jack. The cables hang over it. */
export function backPlate<T extends HTMLElement | undefined>(strip: HTMLElement, out: string, socket?: T): T {
	const plate = strip.appendChild(el('footer', 'back-plate'));
	if (socket) plate.append(el('span', 'back-label', 'orbit'), el('span', 'back-orbit', out), socket);
	else plate.append(el('span', 'back-label', out));
	return socket as T;
}
