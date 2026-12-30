// The sizes of the page's parts: the lines between them are dragged, and what was set is kept for the next visit. On a
// phone the parts do not fit beside each other: one of them fills the page, and every visit starts with the song.
const KEY = 'strdltn.layout';

interface Sizes {
	side: number;
	panel: number;
	sideShown: boolean;
	panelShown: boolean;
}

/** Where only one part fits: a phone, held either way. */
const SMALL = '(max-width: 760px), (max-height: 480px)';

const FIRST: Sizes = { side: 420, panel: 300, sideShown: true, panelShown: true };

export class Layout {
	private readonly window = matchMedia(SMALL);
	/** The part that fills a small page. */
	private filled: 'song' | 'side' | 'panel' = 'song';
	private readonly sizes: Sizes = { ...FIRST, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Sizes>) };

	constructor(
		private readonly shell: HTMLElement,
		sideLine: HTMLElement,
		panelLine: HTMLElement,
		private readonly changed: () => void,
	) {
		this.drag(sideLine, ({ clientX }) => {
			this.sizes.side = Math.min(Math.max(240, clientX - shell.querySelector('.rail')!.clientWidth), innerWidth * 0.7);
		});
		this.drag(panelLine, ({ clientY }) => {
			this.sizes.panel = Math.min(Math.max(90, shell.querySelector('.middle')!.getBoundingClientRect().bottom - clientY), innerHeight * 0.8);
		});
		this.window.addEventListener('change', () => {
			this.filled = 'song';
			this.apply();
		});
		this.apply();
	}

	get small(): boolean {
		return this.window.matches;
	}

	get sideShown(): boolean {
		return this.small ? this.filled === 'side' : this.sizes.sideShown;
	}

	get panelShown(): boolean {
		return this.small ? this.filled === 'panel' : this.sizes.panelShown;
	}

	showSide(shown: boolean): void {
		if (this.small) this.fill(shown ? 'side' : 'song');
		else this.set({ sideShown: shown });
	}

	showPanel(shown: boolean): void {
		if (this.small) this.fill(shown ? 'panel' : 'song');
		else this.set({ panelShown: shown });
	}

	/** What fills a small page. */
	get part(): 'song' | 'side' | 'panel' {
		return this.filled;
	}

	/** The song is in sight: on a small page it takes the place of what is over it. */
	showSong(): void {
		if (this.small) this.fill('song');
	}

	private fill(part: 'song' | 'side' | 'panel'): void {
		this.filled = part;
		this.apply();
	}

	private set(part: Partial<Sizes>): void {
		Object.assign(this.sizes, part);
		this.apply();
		this.keep();
	}

	private keep(): void {
		localStorage.setItem(KEY, JSON.stringify(this.sizes));
	}

	private apply(): void {
		const { side, panel } = this.sizes;
		this.shell.style.setProperty('--side', `${side}px`);
		this.shell.style.setProperty('--panel', `${panel}px`);
		this.shell.classList.toggle('small', this.small);
		this.shell.classList.toggle('no-side', !this.sideShown);
		this.shell.classList.toggle('no-panel', !this.panelShown);
		this.changed();
	}

	private drag(line: HTMLElement, move: (event: PointerEvent) => void): void {
		line.addEventListener('pointerdown', (event) => {
			event.preventDefault();
			line.setPointerCapture(event.pointerId);
			const moved = (one: PointerEvent) => {
				move(one);
				this.apply();
			};
			line.addEventListener('pointermove', moved);
			line.addEventListener(
				'lostpointercapture',
				() => {
					line.removeEventListener('pointermove', moved);
					this.keep();
				},
				{ once: true },
			);
		});
	}
}
