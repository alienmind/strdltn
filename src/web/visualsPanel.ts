// The Visuals tab of the panel. The full-page canvases of a song (Hydra, and Strudel's own for `all(...)` painters) are
// behind the code. While this tab is in front they are here instead: the same canvases, moved, so nothing draws twice.
import { el } from '../ui/dom';

const CANVASES = '#test-canvas, #hydra-canvas';
const OFF = 'strdltn.visuals.inEditor';

export class VisualsPanel {
	readonly root = el('div', 'visuals');
	private readonly stage = el('div', 'visuals-stage');
	private readonly note = el('div', 'visuals-note');
	private readonly text = el('p');
	private readonly turnOn = el('button', 'plain', 'Turn on visuals');
	private song: HTMLElement | undefined;
	private shown = false;
	private readonly sizes = new ResizeObserver(() => this.fit());
	private fitTimer: ReturnType<typeof setTimeout> | undefined;

	constructor(set: (key: string, value: unknown) => void) {
		this.note.append(this.text, this.turnOn);
		this.root.append(this.stage, this.note);
		this.turnOn.addEventListener('click', () => set(OFF, true));
		this.sizes.observe(this.stage);
		this.setOn(false);
		// Strudel fits its canvas to the whole window 200 ms after the window changed.
		window.addEventListener('resize', () => {
			clearTimeout(this.fitTimer);
			this.fitTimer = setTimeout(() => this.fit(), 250);
		});
	}

	/** The song's page is there: its canvases come now, or when the song asks for them. */
	watch(song: HTMLElement): void {
		if (this.song === song) return;
		this.song = song;
		this.sizes.observe(song);
		new MutationObserver(() => this.move()).observe(song, { childList: true });
		this.move();
	}

	setShown(shown: boolean): void {
		this.shown = shown;
		this.move();
	}

	settings(values: Record<string, unknown>): void {
		this.setOn(values[OFF] === true);
	}

	private setOn(on: boolean): void {
		this.root.classList.toggle('off', !on);
		this.turnOn.hidden = on;
		this.text.textContent = on ? 'A song with visuals (Hydra, or a painter over the whole song such as all(pianoroll)) draws here while it plays.' : 'The visuals of a song are off, so it needs less of the computer.';
	}

	private move(): void {
		if (!this.song) return;
		const [from, to] = this.shown ? [this.song, this.stage] : [this.stage, this.song];
		for (const canvas of from.querySelectorAll(`:scope > :is(${CANVASES})`)) to.prepend(canvas);
		this.fit();
	}

	/** Strudel's canvas is as large as the window by itself; Hydra makes its own as large as the window too, once. */
	private fit(): void {
		const place = this.shown ? this.stage : this.song;
		if (!place) return;
		const [width, height] = [place.clientWidth, place.clientHeight];
		if (!width || !height) return;
		const canvas = place.querySelector<HTMLCanvasElement>(':scope > #test-canvas');
		if (canvas && (canvas.width !== width || canvas.height !== height)) Object.assign(canvas, { width, height });
	}
}
