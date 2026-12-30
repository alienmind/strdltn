// The sizes of the page's parts: the lines between them are dragged, and what was set is kept for the next visit.
const KEY = 'strdltn.layout';

interface Sizes {
	side: number;
	panel: number;
	sideShown: boolean;
	panelShown: boolean;
}

const FIRST: Sizes = { side: 420, panel: 300, sideShown: true, panelShown: true };

export class Layout {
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
		this.apply();
	}

	get sideShown(): boolean {
		return this.sizes.sideShown;
	}

	get panelShown(): boolean {
		return this.sizes.panelShown;
	}

	showSide(shown: boolean): void {
		this.set({ sideShown: shown });
	}

	showPanel(shown: boolean): void {
		this.set({ panelShown: shown });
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
		const { side, panel, sideShown, panelShown } = this.sizes;
		this.shell.style.setProperty('--side', `${side}px`);
		this.shell.style.setProperty('--panel', `${panel}px`);
		this.shell.classList.toggle('no-side', !sideShown);
		this.shell.classList.toggle('no-panel', !panelShown);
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
