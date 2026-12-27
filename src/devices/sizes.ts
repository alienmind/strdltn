// Gives each device of a Rack its size, S, M or L (src/shared/rack/deviceSize.ts), from the width its content takes. It is
// measured, not listed per device: the knobs stand in one row or in two by the height of the view, and a header may be the
// widest part. The picture of a device takes the room its size leaves (rack.css).
import { type DeviceSize, DEVICE_WIDTHS, deviceSize } from '../shared/rack/deviceSize.ts';

const CLASSES = (Object.keys(DEVICE_WIDTHS) as DeviceSize[]).map((size) => `size-${size}`);

export class DeviceSizes {
	private height = 0;
	private readonly observer = new ResizeObserver(() => {
		// The width changes with the sizes themselves; only the height changes the rows of knobs.
		if (this.body.clientHeight !== this.height) this.fit();
	});

	constructor(private readonly body: HTMLElement) {
		for (const [size, width] of Object.entries(DEVICE_WIDTHS)) body.style.setProperty(`--device-${size}`, `${width}px`);
		this.observer.observe(body);
	}

	/** Every device to its size. A Rack not on the page yet has no widths: the observer comes back when it has. */
	fit(): void {
		this.height = this.body.clientHeight;
		if (!this.height) return;
		const cards = [...this.body.querySelectorAll<HTMLElement>('.rack-row > .rack-card')];
		// A folded card is measured open, so it has its size when it unfolds.
		const folded = cards.filter((card) => card.classList.contains('collapsed'));
		for (const card of cards) card.classList.remove(...CLASSES, 'collapsed');
		const widths = cards.map((card) => card.offsetWidth);
		cards.forEach((card, i) => {
			const size = deviceSize(widths[i] ?? 0);
			if (size) card.classList.add(`size-${size}`);
		});
		for (const card of folded) card.classList.add('collapsed');
	}

	dispose(): void {
		this.observer.disconnect();
	}
}
