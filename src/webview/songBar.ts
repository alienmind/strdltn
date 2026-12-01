// The song bar at the top of the Strudel editor: the sections of the song (`arrange(...)` or `// @length`), each as wide
// as its bars, the playhead, and the section playing lit. A click shows the section in the Arrangement (the host
// switches the view); playback does not move. It reads this page's own code and scheduler. The Arrangement and the
// Session have their own ruler: the bar shows only with the code (songBar.css).
import { type ArrangementSection, parseArrangement } from '../shared/controls';
import { el } from '../ui/dom';
import './songBar.css';

export interface SongBarSource {
	code(): string;
	/** The song's cycle now, or undefined while it does not play. */
	now(): number | undefined;
	/** A section clicked: the Arrangement at its first bar. */
	show(bar: number): void;
}

/** How long after the last edit the sections are read again: a half typed `arrange(` is not worth parsing. */
const PAUSE = 300;

export class SongBar {
	readonly root = el('div', 'song-bar');
	private readonly progress = this.root.appendChild(el('div', 'song-bar-progress'));
	private readonly sections = this.root.appendChild(el('div', 'song-bar-sections'));
	private length = 0;
	private segments: { node: HTMLElement; section: ArrangementSection }[] = [];
	private key = '';
	private timer?: ReturnType<typeof setTimeout>;

	constructor(private readonly source: SongBarSource) {
		this.root.hidden = true;
		this.root.addEventListener('click', (event) => {
			const node = (event.target as HTMLElement).closest('.song-bar-seg');
			const section = this.segments.find((s) => s.node === node)?.section;
			if (section) source.show(section.start);
		});
		this.tick();
	}

	/** The code changed: the sections are read again after a pause. */
	changed(): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.read(), PAUSE);
	}

	read(): void {
		const { lengthCycles = 0, sections } = parseArrangement(this.source.code());
		this.length = lengthCycles;
		this.root.hidden = !(lengthCycles > 0 && sections.length > 0);
		const key = `${lengthCycles}:${sections.map((s) => `${s.label}@${s.start}+${s.cycles}`).join('|')}`;
		if (key === this.key) return;
		this.key = key;
		this.segments = sections.map((section) => {
			const node = el('span', 'song-bar-seg', section.label);
			node.style.flex = String(section.cycles);
			node.title = `${section.label}: bars ${section.start + 1}-${section.start + section.cycles} (${section.cycles} bars). Click to see it in the Arrangement`;
			return { node, section };
		});
		this.sections.replaceChildren(...this.segments.map((s) => s.node));
	}

	/** Every frame while the song plays, the playhead and the section lit; a slow check while it does not. */
	private tick(): void {
		const now = this.source.now();
		if (now === undefined || this.length <= 0 || this.root.hidden) {
			this.progress.style.width = '0%';
			for (const { node } of this.segments) node.classList.remove('now');
			setTimeout(() => this.tick(), 250);
			return;
		}
		const at = ((now % this.length) + this.length) % this.length;
		this.progress.style.width = `${(at / this.length) * 100}%`;
		for (const { node, section } of this.segments) node.classList.toggle('now', at >= section.start && at < section.start + section.cycles);
		requestAnimationFrame(() => this.tick());
	}
}
