// The line between the tree and the list of a wide Browser: a drag sizes the two, a double click puts it back.
import { el } from '../ui/dom.ts';

const DEFAULT = 0.42;
const clamp = (ratio: number): number => Math.max(0.25, Math.min(0.65, ratio));

export class Splitter {
	readonly root = el('div', 'col-splitter');
	/** The share of the left column. */
	ratio: number;

	constructor(
		private readonly left: HTMLElement,
		saved: number | undefined,
		private readonly done: () => void,
	) {
		this.ratio = clamp(typeof saved === 'number' ? saved : DEFAULT);
		this.root.title = 'Drag to size the columns. Double click: as it was';
		this.root.addEventListener('pointerdown', (event) => this.drag(event));
		this.root.addEventListener('dblclick', () => {
			this.set(DEFAULT);
			this.done();
		});
		this.set(this.ratio);
	}

	private set(ratio: number): void {
		this.ratio = clamp(ratio);
		this.left.style.width = `${Math.round(this.ratio * 1000) / 10}%`;
	}

	private drag(event: PointerEvent): void {
		if (event.button !== 0) return;
		event.preventDefault();
		const { root, left } = this;
		root.setPointerCapture(event.pointerId);
		root.classList.add('dragging');
		const startX = event.clientX;
		const startWidth = left.getBoundingClientRect().width;
		const total = root.parentElement?.getBoundingClientRect().width || 1;
		const stop = new AbortController();
		const { signal } = stop;
		const end = () => {
			stop.abort();
			root.classList.remove('dragging');
			this.done();
		};
		root.addEventListener('pointermove', ({ clientX }) => this.set((startWidth + clientX - startX) / total), { signal });
		root.addEventListener('pointerup', end, { signal });
		root.addEventListener('pointercancel', end, { signal });
	}
}
