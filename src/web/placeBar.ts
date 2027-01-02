// The place line of the page: the file, the view it shows, and what is open over that view, with the arrow back. On a phone it
// is the first line; on a large page it is under the tabs.
import { el } from '../ui/dom';
import { backButton, type PlaceStep, placeSteps } from '../ui/placeLine';
import type { Back } from './back';
import type { PhonePart, SongView } from './phone';
import type { Tabs } from './tabs';

const VIEWS: Record<SongView, string> = { session: 'Clips', arrangement: 'Arrange', code: 'Code' };
const PARTS: Record<Exclude<PhonePart, 'song'>, string> = { devices: 'Devices', mixer: 'Faders', visuals: 'Visuals', output: 'Output', browser: 'Browser', files: 'Files', waves: 'Waves' };

export interface PlaceShown {
	small: boolean;
	/** What fills a small page. */
	part: PhonePart;
	view: SongView | undefined;
	/** The parts of the song it shows, of a part that shows some of them, and the list to choose others. */
	parts?: { label: string; choose(): void } | undefined;
}

export class PlaceBar {
	readonly root = el('div', 'place');
	private readonly arrow: HTMLElement;
	private drawn = '';
	/** What there is to say about the file in front, behind its name. */
	note: (path: string | undefined) => PlaceStep | undefined = () => undefined;

	/** `files`: shows the list of the open files, behind the name of the one in front. */
	constructor(
		private readonly back: Back,
		private readonly tabs: Tabs,
		private readonly files: () => void,
	) {
		this.arrow = backButton(() => back.up());
		this.root.append(this.arrow);
	}

	draw({ small, part, view, parts }: PlaceShown): void {
		this.arrow.hidden = !this.back.possible;
		const over = this.back.over(small ? part : 'song');
		const name = part === 'song' || !small ? view && VIEWS[view] : PARTS[part];
		const top = over.length ? { run: () => closeFrom(over, 0) } : {};
		const note = this.note(this.tabs.activeTab?.path);
		const steps: PlaceStep[] = [
			...(small ? [this.song()] : this.path()),
			...(note ? [note] : []),
			...(name ? [{ label: name, ...top }] : []),
			// With the list open over it, a click on it closes the list.
			...(parts?.label ? [{ label: parts.label, title: 'Choose the parts', className: 'place-parts', run: parts.choose, ...top }] : []),
			...over.map(({ title }, index) => ({ label: title, ...(index < over.length - 1 ? { run: () => closeFrom(over, index + 1) } : {}) })),
		];
		// Drawn on every change of a menu or a view: a line that stays keeps its place and its focus.
		const key = JSON.stringify([small, this.tabs.all.length, steps.map(({ label, run }) => [label, !!run])]);
		if (key === this.drawn) return;
		this.drawn = key;
		const line = placeSteps(steps);
		const song = line.querySelector<HTMLElement>('.place-file');
		if (song) this.asChoice(song);
		// On a phone it stays in sight while the rest of the line scrolls.
		this.root.replaceChildren(this.arrow, ...(small && song ? [song] : []), line);
		line.scrollLeft = line.scrollWidth;
	}

	private song(label = this.tabs.activeTab?.title ?? 'No file'): PlaceStep {
		return { label, title: 'Choose another open song', className: 'place-file', run: this.files };
	}

	/** The name of the file in front as a list to open: with a sign for that, and how many files are open. */
	private asChoice(song: HTMLElement): void {
		const open = this.tabs.all.length;
		song.replaceChildren(el('span', 'name', song.textContent ?? ''));
		song.setAttribute('aria-haspopup', 'dialog');
		if (open > 1) song.dataset.open = String(open);
	}

	private path(): PlaceStep[] {
		const { activeTab } = this.tabs;
		const names = activeTab?.path?.split('/') ?? (activeTab ? [activeTab.title] : []);
		return names.map((label, index) => (index === names.length - 1 ? this.song(label) : { label }));
	}
}

/** Closes the layers from `index` up, the last one first. They are read again each time: one can take others along. */
function closeFrom(layers: readonly { close(): void }[], index: number): void {
	for (const layer of layers.slice(index).reverse()) layer.close();
}
