// The place line of the page: the file, the view it shows, and what is open over that view, with the arrow back. On a phone it
// is the first line; on a large page it is under the tabs.
import { el } from '../ui/dom';
import { backButton, type PlaceStep, placeSteps } from '../ui/placeLine';
import type { Back } from './back';
import type { PhonePart, SongView } from './phone';
import type { Tabs } from './tabs';

const VIEWS: Record<SongView, string> = { session: 'Clips', arrangement: 'Arrange', code: 'Code' };
const PARTS: Record<Exclude<PhonePart, 'song'>, string> = { devices: 'Devices', mixer: 'Faders', visuals: 'Visuals', output: 'Output', browser: 'Browser', files: 'Files' };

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

	/** `files`: the list of the open files, behind the name of the one in front. */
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
		const steps: PlaceStep[] = [
			...(small ? [this.song()] : this.path()),
			...(name ? [{ label: name, ...top }] : []),
			// With the list open over it, a click on it closes the list.
			...(parts?.label ? [{ label: parts.label, title: 'Choose the parts', className: 'place-parts', run: parts.choose, ...top }] : []),
			...over.map(({ title }, index) => ({ label: title, ...(index < over.length - 1 ? { run: () => closeFrom(over, index + 1) } : {}) })),
		];
		// Drawn on every change of a menu or a view: a line that stays keeps its place and its focus.
		const key = JSON.stringify(steps.map(({ label, run }) => [label, !!run]));
		if (key === this.drawn) return;
		this.drawn = key;
		const line = placeSteps(steps);
		this.root.replaceChildren(this.arrow, line);
		line.scrollLeft = line.scrollWidth;
	}

	private song(): PlaceStep {
		return { label: this.tabs.activeTab?.title ?? 'No file', title: 'The open files', className: 'phone-name', run: this.files };
	}

	private path(): PlaceStep[] {
		const { activeTab } = this.tabs;
		return (activeTab?.path?.split('/') ?? (activeTab ? [activeTab.title] : [])).map((label) => ({ label }));
	}
}

/** Closes the layers from `index` up, the last one first. They are read again each time: one can take others along. */
function closeFrom(layers: readonly { close(): void }[], index: number): void {
	for (const layer of layers.slice(index).reverse()) layer.close();
}
