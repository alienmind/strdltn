// The Map button of the modulators (LFO, Envelope, Bus Mod), as the one of Live's LFO: a press lights every knob and
// device of the Rack that can be moved, and the next click on one of them maps the modulator to it. Escape, Map again
// or a click beside them leaves it as it was. What can be moved is mapTargets.ts; the host writes the code.
import type { FromDevices, RackView } from '../shared/devices.ts';
import { deviceTarget, mapTarget } from '../shared/rack/mapTargets.ts';
import { isModulator } from '../shared/rack/modulators.ts';
import type { RackCard } from '../shared/rack/types.ts';
import { el } from '../ui/dom.ts';

/** The button for the head of a modulator's card. */
export function mapButton(card: RackCard): HTMLElement {
	const button = el('button', 'pg-pill mod-map', 'Map');
	button.dataset.map = card.id;
	button.title = `Map: click it, then the knob or the device this ${card.title} should move${card.target ? ` (now ${card.target})` : ''}`;
	return button;
}

export class ModMap {
	/** The modulator that waits for its target. */
	private from?: string;

	constructor(
		private readonly root: HTMLElement,
		private readonly view: () => RackView | undefined,
		private readonly post: (message: FromDevices) => void,
	) {
		// Taken before the knobs see it, so a press on a target turns and folds nothing.
		for (const type of ['pointerdown', 'dblclick'] as const) root.addEventListener(type, (event) => this.from && !this.button(event) && this.take(event), true);
		root.addEventListener('click', (event) => this.click(event), true);
		root.addEventListener('keydown', (event) => event.key === 'Escape' && this.stop());
	}

	/** The Rack is drawn anew, or the hand let it be. */
	stop(): void {
		this.from = undefined;
		this.root.classList.remove('mod-mapping');
		for (const node of this.root.querySelectorAll('.map-target, .map-device, .mod-map.on')) node.classList.remove('map-target', 'map-device', 'on');
	}

	private take(event: Event): void {
		event.preventDefault();
		event.stopPropagation();
	}

	private button(event: Event): HTMLElement | undefined {
		return (event.target as HTMLElement).closest<HTMLElement>('.mod-map') ?? undefined;
	}

	private click(event: Event): void {
		const button = this.button(event);
		const from = this.from;
		if (!button && !from) return;
		this.take(event);
		this.stop();
		if (button) {
			if (button.dataset.map !== from) this.start(button);
			return;
		}
		const target = this.targetAt(event.target as HTMLElement);
		if (from && target) this.post({ type: 'rackModMap', card: from, control: target });
	}

	private start(button: HTMLElement): void {
		this.from = button.dataset.map;
		button.classList.add('on');
		// The button has the focus, so Escape reaches the Rack.
		button.focus();
		this.root.classList.add('mod-mapping');
		for (const node of this.root.querySelectorAll<HTMLElement>('.rack-card')) if (this.targetAt(node)) node.classList.add('map-device');
		for (const node of this.root.querySelectorAll<HTMLElement>('.rack-knob[data-param]')) if (this.knobTarget(node)) node.classList.add('map-target');
	}

	/** The card a node is in; a device drawn from several cards (Filter) is its first. */
	private cardAt(node: HTMLElement): RackCard | undefined {
		const at = node.closest<HTMLElement>('[data-card]');
		const id = at?.dataset.card;
		const cards = this.view()?.cards ?? [];
		const inner = () => [...(at?.querySelectorAll<HTMLElement>('[data-card]') ?? [])].map((n) => cards.find((c) => c.id === n.dataset.card)).find((c) => c && deviceTarget(c));
		const card = cards.find((c) => c.id === id) ?? inner();
		return card && !isModulator(card.kind) ? card : undefined;
	}

	private knobTarget(knob: HTMLElement): string | undefined {
		const card = this.cardAt(knob);
		const param = card?.params.find((p) => p.name === knob.dataset.param);
		return card && param && mapTarget(card, param);
	}

	private targetAt(node: HTMLElement): string | undefined {
		const knob = node.closest<HTMLElement>('.rack-knob[data-param]');
		if (knob) return this.knobTarget(knob);
		const card = this.cardAt(node);
		return card && deviceTarget(card);
	}
}
