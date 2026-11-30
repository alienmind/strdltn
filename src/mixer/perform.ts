// The Macro bar of the Faders view (8 macro knobs, 8 snapshot slots and Morph) and the LFO
// drawer. The host keeps the macros and snapshots and moves the sliders; this page draws
// them and sends what the hands do. See "Macros and snapshots" and "LFO drawer" under
// "Mixer" in doc/ARCHITECTURE.md.
import type { ClockSnapshot } from '../shared/controls.ts';
import { LFO_SHAPES, type Lfo, lfoExpression, lfoValue } from '../shared/lfoShape.ts';
import type { SongPerformance } from '../shared/macros.ts';
import { el } from '../ui/dom.ts';
import { closeMenu, place, post, showMenu } from './dom.ts';

const SVG = 'http://www.w3.org/2000/svg';

/** The arc of a knob from the 7 o'clock end, 270 degrees in all, as the knobs of the Devices view. */
function arc(r: number, share: number): string {
	const start = (135 * Math.PI) / 180;
	const end = start + (270 * Math.PI * Math.max(0.0001, Math.min(1, share))) / 180;
	const x0 = r * Math.cos(start);
	const y0 = r * Math.sin(start);
	const x1 = r * Math.cos(end);
	const y1 = r * Math.sin(end);
	return `M ${x0} ${y0} A ${r} ${r} 0 ${end - start > Math.PI ? 1 : 0} 1 ${x1} ${y1}`;
}

function knobSvg(): { svg: SVGSVGElement; set(share: number): void } {
	const svg = document.createElementNS(SVG, 'svg');
	svg.setAttribute('viewBox', '-16 -16 32 32');
	svg.setAttribute('width', '30');
	svg.setAttribute('height', '30');
	const track = svg.appendChild(document.createElementNS(SVG, 'path'));
	track.classList.add('knob-track');
	track.setAttribute('d', arc(12, 1));
	const value = svg.appendChild(document.createElementNS(SVG, 'path'));
	value.classList.add('knob-arc');
	const cap = svg.appendChild(document.createElementNS(SVG, 'circle'));
	cap.classList.add('knob-cap');
	cap.setAttribute('r', '8');
	const mark = svg.appendChild(document.createElementNS(SVG, 'line'));
	mark.classList.add('knob-mark');
	return {
		svg,
		set(share: number) {
			value.setAttribute('d', arc(12, share));
			const angle = ((135 + 270 * share) * Math.PI) / 180;
			mark.setAttribute('x1', String(Math.cos(angle) * 3));
			mark.setAttribute('y1', String(Math.sin(angle) * 3));
			mark.setAttribute('x2', String(Math.cos(angle) * 7.5));
			mark.setAttribute('y2', String(Math.sin(angle) * 7.5));
		},
	};
}

/** What the Macro bar needs from the rest of the page. */
export interface MacroHost {
	/** The scrolling strips area: in Map mode a click on a fader there maps its slider. */
	strips: HTMLElement;
	/** Map mode changed: the faders show which sliders the chosen macro moves. */
	changed(): void;
}

export class MacroBar {
	readonly root = el('div', 'macro-bar');
	private performance?: SongPerformance;
	private keys: string[] = [];
	/** The macro Map mode adds sliders to, or undefined when Map mode is off. */
	mapping?: number;
	/** The snapshot Morph goes toward. */
	private target = 0;
	private morphAmount = 0;
	/** A knob or the morph control is held: a new state from the host waits, so the control is not drawn away. */
	private held = false;
	private later = false;
	private popover?: HTMLElement;

	constructor(private readonly host: MacroHost) {
		// In Map mode a click on a fader adds its slider to the macro, and does not move it.
		host.strips.addEventListener(
			'pointerdown',
			(event) => {
				if (this.mapping === undefined || event.button !== 0) return;
				const input = (event.target as Element).closest('.fader')?.querySelector<HTMLInputElement>('input[data-slider]');
				if (!input) return;
				event.preventDefault();
				event.stopPropagation();
				post({ type: 'macroMap', macro: this.mapping, slider: Number(input.dataset.slider) });
			},
			true,
		);
		host.strips.addEventListener(
			'contextmenu',
			(event) => {
				if (this.mapping === undefined) return;
				const input = (event.target as Element).closest('.fader')?.querySelector<HTMLInputElement>('input[data-slider]');
				const key = input && this.keys[Number(input.dataset.slider)];
				if (!key || !this.performance?.macros[this.mapping].mappings.some((m) => m.key === key)) return;
				event.preventDefault();
				event.stopPropagation();
				this.editMappings(this.mapping, { left: event.clientX, bottom: event.clientY }, key);
			},
			true,
		);
		window.addEventListener('pointerup', () => {
			if (!this.held) return;
			this.held = false;
			if (this.later) {
				this.later = false;
				this.draw();
			}
		});
		document.addEventListener('keydown', (event) => {
			if (event.key !== 'Escape') return;
			this.closePopover();
			if (this.mapping !== undefined) this.setMapping(undefined);
		});
		document.addEventListener('pointerdown', (event) => {
			if (this.popover && !this.popover.contains(event.target as Node)) this.closePopover();
		});
	}

	set(performance: SongPerformance, keys: string[], morph?: { slot: number; amount: number }): void {
		this.performance = performance;
		this.keys = keys;
		if (morph) {
			this.target = morph.slot;
			this.morphAmount = morph.amount;
		}
		if (this.held) this.later = true;
		else this.draw();
		this.host.changed();
	}

	/** For the page's report. */
	counts(): { macros: number; macrosMapped: number; snapshots: number; snapshotsFilled: number } {
		return {
			macros: this.root.querySelectorAll('.macro').length,
			macrosMapped: this.performance?.macros.filter((m) => m.mappings.length).length ?? 0,
			snapshots: this.root.querySelectorAll('.slot').length,
			snapshotsFilled: this.performance?.snapshots.filter(Boolean).length ?? 0,
		};
	}

	/** In Map mode, every fader can be clicked, and the ones of the chosen macro carry its number. */
	decorate(strips: HTMLElement): void {
		const mapped = new Map<string, number>();
		if (this.mapping !== undefined) for (const m of this.performance?.macros[this.mapping]?.mappings ?? []) mapped.set(m.key, this.mapping);
		strips.classList.toggle('mapping', this.mapping !== undefined);
		for (const box of strips.querySelectorAll<HTMLElement>('.fader')) {
			const input = box.querySelector<HTMLInputElement>('input[data-slider]');
			const key = input ? this.keys[Number(input.dataset.slider)] : undefined;
			box.classList.toggle('mappable', this.mapping !== undefined && !!key);
			box.classList.toggle('mapped', !!key && mapped.has(key));
			box.querySelector(':scope > .map-badge')?.remove();
			if (key && mapped.has(key)) box.appendChild(el('span', 'map-badge', `M${this.mapping! + 1}`)).title = 'Moved by this macro. Click to take it off, right-click to set its range';
		}
	}

	private setMapping(macro: number | undefined): void {
		this.mapping = macro;
		this.draw();
		this.host.changed();
	}

	private closePopover(): void {
		this.popover?.remove();
		this.popover = undefined;
	}

	private draw(): void {
		const perf = this.performance;
		this.root.replaceChildren();
		if (!perf) return;
		const macros = this.root.appendChild(el('div', 'macros'));
		perf.macros.forEach((macro, i) => macros.appendChild(this.macroKnob(macro, i)));
		const map = this.root.appendChild(el('button', `tool map${this.mapping !== undefined ? ' on' : ''}`, this.mapping !== undefined ? `Mapping M${this.mapping + 1}` : 'Map'));
		map.title =
			this.mapping !== undefined
				? 'Click faders to add them to this macro, click again to take them off. Click here or press Escape to end'
				: 'Map: choose a macro, then click the faders it should move';
		map.addEventListener('click', () => this.setMapping(this.mapping === undefined ? 0 : undefined));

		const slots = this.root.appendChild(el('div', 'slots'));
		slots.appendChild(el('span', 'bar-label', 'Snapshots'));
		perf.snapshots.forEach((snapshot, i) => {
			const slot = slots.appendChild(el('button', `slot${snapshot ? ' filled' : ''}${i === this.target ? ' target' : ''}`, String(i + 1)));
			slot.title = snapshot
				? `Snapshot ${i + 1}: ${Object.keys(snapshot.values).length} sliders. Click to recall, right-click to store again or clear`
				: `Empty. Click to store every slider of the song here`;
			slot.addEventListener('click', () => {
				this.target = i;
				this.morphAmount = 0;
				post({ type: 'snapshot', slot: i, action: snapshot ? 'recall' : 'store' });
			});
			slot.addEventListener('contextmenu', (event) => {
				event.preventDefault();
				showMenu(event.clientX, event.clientY, [
					{ label: 'Store here', run: () => post({ type: 'snapshot', slot: i, action: 'store' }) },
					{ label: 'Recall', run: () => post({ type: 'snapshot', slot: i, action: 'recall' }), disabled: !snapshot },
					{
						label: 'Morph toward it',
						run: () => {
							this.target = i;
							this.morphAmount = 0;
							this.draw();
						},
						disabled: !snapshot,
					},
					{ label: 'Clear', run: () => post({ type: 'snapshot', slot: i, action: 'clear' }), disabled: !snapshot },
				]);
			});
		});
		const morph = this.root.appendChild(el('label', 'morph'));
		morph.appendChild(el('span', 'bar-label', 'Morph'));
		const range = morph.appendChild(el('input'));
		range.type = 'range';
		range.min = '0';
		range.max = '100';
		range.value = String(Math.round(this.morphAmount * 100));
		const target = perf.snapshots[this.target];
		range.disabled = !target;
		const out = morph.appendChild(el('output', 'tabular', `${range.value}%`));
		morph.title = target ? `From the sliders as they are toward snapshot ${this.target + 1}` : 'Store a snapshot first, then morph toward it';
		range.addEventListener('pointerdown', () => (this.held = true));
		range.addEventListener('input', () => {
			this.morphAmount = Number(range.value) / 100;
			out.textContent = `${range.value}%`;
			post({ type: 'morph', slot: this.target, amount: this.morphAmount });
		});
	}

	private macroKnob(macro: SongPerformance['macros'][number], i: number): HTMLElement {
		const box = el('div', `macro${macro.mappings.length ? ' used' : ''}${this.mapping === i ? ' chosen' : ''}`);
		box.dataset.macro = String(i);
		const knob = knobSvg();
		knob.set(macro.value);
		box.appendChild(knob.svg);
		box.appendChild(el('span', 'macro-name', macro.name));
		box.appendChild(el('span', 'macro-value tabular', macro.mappings.length ? `${Math.round(macro.value * 100)}` : '-'));
		box.title = macro.mappings.length
			? `${macro.name}: moves ${macro.mappings.map((m) => m.key).join(', ')}. Drag up or down (Shift: fine). Right-click to edit`
			: `${macro.name}: no slider yet. Click Map, then click faders`;
		let drag: { y: number; value: number; moved: boolean } | undefined;
		let frame = 0;
		let next = macro.value;
		box.addEventListener('pointerdown', (event) => {
			if (event.button !== 0) return;
			if (this.mapping !== undefined) return this.setMapping(i);
			box.setPointerCapture(event.pointerId);
			drag = { y: event.clientY, value: macro.value, moved: false };
			this.held = true;
		});
		box.addEventListener('pointermove', (event) => {
			if (!drag) return;
			const dy = drag.y - event.clientY;
			if (Math.abs(dy) > 2) drag.moved = true;
			next = Math.max(0, Math.min(1, drag.value + dy / (event.shiftKey ? 1500 : 150)));
			macro.value = next;
			knob.set(next);
			box.querySelector('.macro-value')!.textContent = macro.mappings.length ? `${Math.round(next * 100)}` : '-';
			if (!frame)
				frame = requestAnimationFrame(() => {
					frame = 0;
					post({ type: 'macro', macro: i, value: next });
				});
		});
		box.addEventListener('pointerup', () => (drag = undefined));
		box.addEventListener('dblclick', () => post({ type: 'macro', macro: i, value: 0 }));
		box.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			showMenu(event.clientX, event.clientY, [
				{ label: 'Map faders...', run: () => this.setMapping(i) },
				{ label: 'Edit mappings and name...', run: () => this.editMappings(i, { left: event.clientX, bottom: event.clientY }) },
				{
					label: 'Clear mappings',
					run: () => {
						for (const m of macro.mappings) post({ type: 'macroEdit', macro: i, key: m.key, remove: true });
					},
					disabled: !macro.mappings.length,
				},
			]);
		});
		return box;
	}

	/** The mappings of a macro: each slider's range (min above max turns it the other way), and its name. */
	private editMappings(i: number, at: { left: number; bottom: number }, focus?: string): void {
		closeMenu();
		this.closePopover();
		const macro = this.performance?.macros[i];
		if (!macro) return;
		const pop = document.body.appendChild(el('div', 'popover macro-edit'));
		this.popover = pop;
		const head = pop.appendChild(el('div', 'pop-head'));
		const name = head.appendChild(el('input', 'pop-name'));
		name.value = macro.name;
		name.title = 'The name of the macro';
		name.addEventListener('change', () => post({ type: 'macroEdit', macro: i, name: name.value }));
		if (!macro.mappings.length) pop.appendChild(el('div', 'note', 'No slider yet. Choose Map, then click faders.'));
		const table = pop.appendChild(el('table', 'mapping-table'));
		if (macro.mappings.length) {
			const header = table.appendChild(el('tr'));
			for (const text of ['Slider', 'At 0', 'At 100', '', '']) header.appendChild(el('th', '', text));
		}
		for (const mapping of macro.mappings) {
			const row = table.appendChild(el('tr', mapping.key === focus ? 'focus' : ''));
			row.appendChild(el('td', 'key', mapping.key));
			const input = (value: number, which: 'min' | 'max') => {
				const field = row.appendChild(el('td')).appendChild(el('input', 'num'));
				field.type = 'number';
				field.step = 'any';
				field.value = String(value);
				field.addEventListener('change', () => post({ type: 'macroEdit', macro: i, key: mapping.key, [which]: Number(field.value) }));
				return field;
			};
			const lo = input(mapping.min, 'min');
			const hi = input(mapping.max, 'max');
			const invert = row.appendChild(el('td')).appendChild(el('button', 'small', 'Invert'));
			invert.title = 'Swap the two ends: the macro turns this slider the other way';
			invert.addEventListener('click', () => {
				[lo.value, hi.value] = [hi.value, lo.value];
				post({ type: 'macroEdit', macro: i, key: mapping.key, min: Number(lo.value), max: Number(hi.value) });
			});
			const remove = row.appendChild(el('td')).appendChild(el('button', 'small', 'Remove'));
			remove.addEventListener('click', () => {
				post({ type: 'macroEdit', macro: i, key: mapping.key, remove: true });
				row.remove();
			});
		}
		place(pop, at);
	}
}

// ---- LFO drawer ---------------------------------------------------------------------------

let drawer: HTMLElement | undefined;
let drawerFrame = 0;

export function closeLfo(): void {
	cancelAnimationFrame(drawerFrame);
	drawer?.remove();
	drawer = undefined;
}

document.addEventListener('pointerdown', (event) => {
	if (drawer && !drawer.contains(event.target as Node) && !(event.target as Element).closest?.('.menu')) closeLfo();
});
document.addEventListener('keydown', (event) => event.key === 'Escape' && closeLfo());

/** The song's cycle now, from the last clock of the engine; undefined while it does not play. */
export type ClockReader = () => ClockSnapshot | undefined;

export interface LfoTarget {
	/** "gain of drums". */
	title: string;
	initial: Lfo;
	/** Apply a new LFO to a slider... */
	slider?: number;
	chain?: number;
	/** ...or edit LFO number `existing` of the song. */
	existing?: number;
}

/**
 * "Modulate (LFO)...": the wave, its rate in cycles and its range, with the curve of one
 * turn and a playhead on the song's clock. Apply writes it in place of the slider.
 */
export function openLfo(target: LfoTarget, at: { left: number; bottom: number; top?: number }, clock: ClockReader): void {
	closeMenu();
	closeLfo();
	const lfo: Lfo = { ...target.initial };
	const pop = document.body.appendChild(el('div', 'popover lfo'));
	drawer = pop;
	pop.appendChild(el('div', 'pop-title', `LFO on ${target.title}`));
	const shapes = pop.appendChild(el('div', 'shapes'));
	const shapeButtons = LFO_SHAPES.map((shape) => {
		const button = shapes.appendChild(el('button', 'pill', shape));
		button.addEventListener('click', () => {
			lfo.shape = shape;
			update();
		});
		return button;
	});
	const fields = pop.appendChild(el('div', 'lfo-fields'));
	const field = (label: string, value: number, title: string, set: (n: number) => void, min?: number) => {
		const wrap = fields.appendChild(el('label', 'lfo-field'));
		wrap.appendChild(el('span', '', label));
		const input = wrap.appendChild(el('input', 'num'));
		input.type = 'number';
		input.step = 'any';
		if (min !== undefined) input.min = String(min);
		input.value = String(value);
		wrap.title = title;
		input.addEventListener('input', () => {
			const n = Number(input.value);
			if (Number.isFinite(n) && (min === undefined || n >= min)) {
				set(n);
				update();
			}
		});
		return input;
	};
	field('Rate', lfo.period, 'Cycles for one turn of the wave: 4 is .slow(4), 0.25 is .fast(4)', (n) => n > 0 && (lfo.period = n), 0.0625);
	field('Min', lfo.min, 'The lowest value', (n) => (lfo.min = n));
	field('Max', lfo.max, 'The highest value', (n) => (lfo.max = n));
	const canvas = pop.appendChild(el('canvas', 'lfo-preview'));
	const code = pop.appendChild(el('code', 'lfo-code'));
	const actions = pop.appendChild(el('div', 'pop-actions'));
	if (target.existing !== undefined) {
		const remove = actions.appendChild(el('button', 'tool', 'Remove LFO'));
		remove.title = 'Put the slider back';
		remove.addEventListener('click', () => {
			post({ type: 'lfoEdit', index: target.existing! });
			closeLfo();
		});
	}
	actions.appendChild(el('span', 'spacer'));
	const cancel = actions.appendChild(el('button', 'tool', 'Cancel'));
	cancel.addEventListener('click', closeLfo);
	const apply = actions.appendChild(el('button', 'tool accent', 'Apply'));
	apply.addEventListener('click', () => {
		if (target.existing !== undefined) post({ type: 'lfoEdit', index: target.existing, lfo: { ...lfo } });
		else if (target.slider !== undefined) post({ type: 'lfo', slider: target.slider, chain: target.chain, lfo: { ...lfo } });
		closeLfo();
	});
	function update(): void {
		shapeButtons.forEach((button, i) => button.classList.toggle('on', LFO_SHAPES[i] === lfo.shape));
		code.textContent = lfoExpression(lfo);
	}
	function frame(): void {
		if (!drawer) return;
		drawPreview(canvas, lfo, clock());
		drawerFrame = requestAnimationFrame(frame);
	}
	update();
	place(pop, at);
	frame();
}

/** One turn of the wave (at least one cycle), its range at the left, and where the song is in it. */
function drawPreview(canvas: HTMLCanvasElement, lfo: Lfo, clock: ClockSnapshot | undefined): void {
	const dpr = devicePixelRatio;
	const width = (canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr)));
	const height = (canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr)));
	const g = canvas.getContext('2d')!;
	g.clearRect(0, 0, width, height);
	const style = getComputedStyle(canvas);
	const span = Math.max(1, lfo.period);
	const now = clock ? clock.cycle + ((Date.now() - clock.at) / 1000) * clock.cps : undefined;
	const start = now === undefined ? 0 : Math.floor(now / span) * span;
	const lo = Math.min(lfo.min, lfo.max);
	const hi = Math.max(lfo.min, lfo.max);
	const pad = 6 * dpr;
	const y = (v: number) => (hi === lo ? height / 2 : height - pad - ((v - lo) / (hi - lo)) * (height - 2 * pad));
	// The cycles as faint lines.
	g.fillStyle = 'rgba(128, 128, 128, .25)';
	for (let c = 1; c < span; c++) g.fillRect(Math.round((c / span) * width), 0, Math.max(1, dpr), height);
	g.strokeStyle = style.color;
	g.lineWidth = 1.5 * dpr;
	g.beginPath();
	const steps = Math.max(64, Math.round(width / dpr));
	for (let i = 0; i <= steps; i++) {
		const cycle = start + (i / steps) * span;
		const px = (i / steps) * width;
		const py = y(lfoValue(lfo, cycle));
		if (i) g.lineTo(px, py);
		else g.moveTo(px, py);
	}
	g.stroke();
	if (now !== undefined) {
		const px = ((now - start) / span) * width;
		g.fillStyle = style.getPropertyValue('--playhead').trim() || style.color;
		g.fillRect(Math.round(px), 0, Math.max(1, Math.round(dpr)), height);
		g.beginPath();
		g.arc(px, y(lfoValue(lfo, now)), 3 * dpr, 0, Math.PI * 2);
		g.fill();
	}
}
