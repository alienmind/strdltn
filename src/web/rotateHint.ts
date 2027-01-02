// The picture of a phone that turns: held upright, the clips and the timeline have little width. It comes once per
// visit, goes by itself or with a tap, and never again on a phone that was turned.
import { el } from '../ui/dom';

const KEY = 'strdltn.turned';
const SHOWN_MS = 6000;

export class RotateHint {
	private readonly node = el('button', 'rotate-hint');
	private readonly upright = matchMedia('(orientation: portrait) and (pointer: coarse)');
	private offered = false;
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly shell: HTMLElement) {
		this.node.append(el('span', 'rotate-phone'), el('span', undefined, 'Turn your phone sideways to see more of the song'));
		this.node.hidden = true;
		this.node.addEventListener('click', () => this.close());
		shell.append(this.node);
		this.upright.addEventListener('change', ({ matches }) => {
			// The keyboard of a phone makes the page wider than high too, so a turn is what the screen says.
			if (matches || !screen.orientation?.type.startsWith('landscape')) return;
			localStorage.setItem(KEY, '1');
			this.close();
		});
	}

	offer(): void {
		// Half of a tablet is as narrow, and no turn makes it wider.
		if (this.shell.classList.contains('split')) return;
		if (this.offered || !this.upright.matches || localStorage.getItem(KEY)) return;
		this.offered = true;
		this.node.hidden = false;
		this.timer = setTimeout(() => this.close(), SHOWN_MS);
	}

	close(): void {
		clearTimeout(this.timer);
		this.node.hidden = true;
	}
}
