// The BPM of Music Controls: Tap Tempo on the BPM label, a vertical drag on the number (as in Live), typing a number,
// and a double click back to Strudel's default. The number is updated in place, never rebuilt, so a drag or typing is
// not interrupted by the clock's ticks.
import { type ControlsState, DEFAULT_BPM, type FromControls, tapTempoBpm } from '../shared/controls.ts';
import { el } from '../ui/dom.ts';
import { addNudges } from '../ui/nudge.ts';

/** How far a drag moves before it is a drag and not a click into the number, in pixels. */
const DRAG_START = 4;

const within = (bpm: number): number => Math.max(30, Math.min(300, bpm));

class BpmControl {
	readonly input = el('input');
	private readonly tap: HTMLButtonElement;
	private taps: number[] = [];
	private dragging = false;

	constructor(
		into: HTMLElement,
		private readonly post: (message: FromControls) => void,
		private readonly state: () => ControlsState,
	) {
		const nudged = into.appendChild(el('div', 'nudged'));
		const box = nudged.appendChild(el('div', 'bpm'));
		this.tap = box.appendChild(el('button', 'tap-btn', 'BPM'));
		this.tap.title = 'Tap 4 times for Tap Tempo';
		this.tap.addEventListener('click', () => this.tapped());
		const bpm = box.appendChild(this.input);
		bpm.inputMode = 'decimal';
		bpm.size = 5;
		bpm.addEventListener('pointerdown', (event) => this.drag(event));
		bpm.addEventListener('keydown', (event) => {
			if (event.key === 'Enter') bpm.blur();
			if (event.key === 'Escape') {
				bpm.value = '';
				bpm.blur();
			}
		});
		bpm.addEventListener('change', () => this.typed());
		bpm.addEventListener('blur', () => this.show());
		addNudges(nudged, 'Tempo', {
			now: () => (bpm.disabled ? undefined : (state().tempo?.bpm ?? DEFAULT_BPM)),
			next: (value, by) => within(Math.round(value) + by),
			show: (value) => (bpm.value = String(value)),
			send: (value) => post({ type: 'tempo', bpm: value }),
		});
		bpm.addEventListener('dblclick', () => {
			bpm.blur();
			if (this.state().tempo) post({ type: 'tempo' });
		});
	}

	/** Tap Tempo: four clicks on the BPM label a beat apart. A pause of 2.5 s starts again. */
	private tapped(): void {
		const now = performance.now();
		const last = this.taps.at(-1);
		if (last !== undefined && now - last > 2500) this.taps = [];
		this.taps.push(now);
		this.tap.classList.add('tap-flash');
		setTimeout(() => this.tap.classList.remove('tap-flash'), 120);
		const computed = tapTempoBpm(this.taps);
		if (computed !== undefined && this.state().known) this.post({ type: 'tempo', bpm: computed });
	}

	private typed(): void {
		const value = Number(this.input.value.replace(',', '.'));
		const tempo = this.state().tempo;
		const now = tempo ? tempo.bpm : DEFAULT_BPM;
		if (Number.isFinite(value) && value > 0 && value !== now) this.post({ type: 'tempo', bpm: value });
		else this.show();
	}

	/** A vertical drag on the number, up faster; Shift for tenths. A press without a drag still types and double clicks. */
	private drag(event: PointerEvent): void {
		const bpm = this.input;
		if (event.button !== 0 || bpm.disabled) return;
		const startY = event.clientY;
		const startBpm = this.state().tempo?.bpm ?? DEFAULT_BPM;
		let current = startBpm;
		let moved = false;
		const move = (e: PointerEvent) => {
			const dy = startY - e.clientY;
			if (!moved && Math.abs(dy) < DRAG_START) return;
			if (!moved) {
				moved = true;
				this.dragging = true;
				bpm.blur();
				bpm.setPointerCapture(event.pointerId);
				document.body.style.cursor = 'ns-resize';
			}
			const step = e.shiftKey ? 0.1 : 1;
			const next = within(Math.round((startBpm + (dy / 3) * step) * 10) / 10);
			if (next === current) return;
			current = next;
			bpm.value = String(next);
		};
		const end = () => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', end);
			window.removeEventListener('pointercancel', end);
			document.body.style.cursor = '';
			if (!moved) return;
			this.dragging = false;
			if (current !== startBpm) this.post({ type: 'tempo', bpm: current });
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', end);
		window.addEventListener('pointercancel', end);
	}

	show(): void {
		if (this.dragging) return;
		const { tempo, known } = this.state();
		const bpm = this.input;
		bpm.classList.toggle('default', !tempo);
		bpm.disabled = !known || (!!tempo && tempo.bpm === undefined);
		bpm.title = !tempo
			? `Strudel's default, ${DEFAULT_BPM}. Drag up/down, type a number, or tap BPM 4 times`
			: tempo.bpm === undefined
				? 'The song sets its tempo with something that is not a plain number. Change it in the code'
				: 'Drag up/down or type and press Enter to write setcpm(<bpm>/4). Double click: back to default';
		if (document.activeElement !== bpm) bpm.value = String(tempo ? (tempo.bpm ?? '?') : DEFAULT_BPM);
	}
}

/** Builds the BPM box once into `into`; the function shows the tempo of the state shown now (`state`). */
export function createBpmControl(into: HTMLElement, post: (message: FromControls) => void, state: () => ControlsState): () => void {
	const control = new BpmControl(into, post, state);
	return () => control.show();
}
