// The page as a Push and nothing else, for a tablet: the virtual Push over the whole page, full screen, with the editor behind it.
// Its buttons open and save songs, so nothing else is needed. Upright it has the code of the song over it.
// At push.strdltn.com, or with ?push at the end of any address of the editor, the page starts as one. The Push button of the
// editor's own page makes it one for a while, with the song that is open.
import { el } from '../ui/dom';
import { isTouch } from '../ui/touch';

const STEPS: readonly [button: string, what: string][] = [
	['Sets', 'the first button at the top left: a new song, yours, and the demos'],
	['+', 'a drum kit, an instrument, or an effect for the part in front'],
	['Note', 'the pads play the part, with the steps of a drum above them'],
	['Play', 'at the bottom left'],
];

const logo = () => Object.assign(el('img', 'push-only-logo'), { src: 'media/logo.png', alt: '[str]dltn Live[code]' });

export interface PushOnlyHost {
	/** Puts the page of the songs in an element of this one, or back in its tab. */
	lend(to: HTMLElement | undefined): void;
	/** The tab of the last song comes to the front. */
	showSong(): void;
	/** The Push came over the editor or went. */
	changed(on: boolean): void;
}

export class PushOnly {
	private readonly root = el('div', 'push-only');
	private readonly place = this.root.appendChild(el('div', 'push-only-place'));
	private readonly corner = this.root.appendChild(el('div', 'push-only-corner'));
	private readonly back = el('button', 'push-only-back', 'Push');
	private awake: WakeLockSentinel | undefined;
	/** The code of the song, over the Push on an upright screen. */
	private readonly code = this.root.appendChild(el('div', 'push-only-code'));
	private readonly upright = window.matchMedia('(max-aspect-ratio: 1)');

	/** `always`: the page is a Push from the start, and the editor has a button back to it. */
	constructor(private readonly host: PushOnlyHost, private readonly always: boolean) {
		const full = this.corner.appendChild(el('button', undefined, 'Full screen'));
		full.hidden = !document.documentElement.requestFullscreen;
		full.addEventListener('click', () => this.fill());
		const editor = this.corner.appendChild(el('button', undefined, 'Editor'));
		editor.title = 'The code and all the other views of the same song';
		editor.addEventListener('click', () => this.set(false));
		this.back.addEventListener('click', () => this.set(true));
		document.addEventListener('fullscreenchange', () => this.root.classList.toggle('full', !!document.fullscreenElement));
		// The browser lets the lock go when the page is out of sight.
		document.addEventListener('visibilitychange', () => this.awake && !document.hidden && void this.stayAwake());
		this.upright.addEventListener('change', () => this.arrange());
		document.body.append(this.root, this.back);
		this.back.hidden = true;
		if (always) this.welcome();
		else this.root.hidden = true;
	}

	/** The view of the Push belongs here, and not in its tab. */
	get active(): boolean {
		return this.always || !this.root.hidden;
	}

	/** Over the editor, by a click: a touch screen is filled, as its browser leaves little room for the pads. */
	open(): void {
		this.set(true);
		if (isTouch()) this.fill();
	}

	/** The view of the Push, once the host has made it. */
	show(root: HTMLElement): void {
		this.place.replaceChildren(root);
	}

	/** Puts the code where it belongs: after a turn of the screen, and when the page of the songs is there. */
	arrange(): void {
		const upright = this.upright.matches;
		this.root.classList.toggle('upright', upright);
		this.host.lend(upright && !this.root.hidden ? this.code : undefined);
	}

	private set(on: boolean): void {
		this.root.hidden = !on;
		this.back.hidden = on || !this.always;
		this.arrange();
		// The tab in front is that of the Push itself, and its view is here.
		if (!on) this.host.showSong();
		if (!on && document.fullscreenElement) void document.exitFullscreen();
		if (on) void this.stayAwake();
		else this.sleep();
		this.host.changed(on);
	}

	/** Full screen and sound both wait for a tap, so the page starts with one. */
	private welcome(): void {
		const cover = this.root.appendChild(el('div', 'push-only-welcome'));
		const box = cover.appendChild(el('div'));
		box.append(logo(), el('p', undefined, 'Make a track on a virtual Push. What you play is written as Strudel code.'));
		const list = box.appendChild(el('dl'));
		for (const [button, what] of STEPS) list.append(el('dt', undefined, button), el('dd', undefined, what));
		const start = box.appendChild(el('button', 'push-only-start', 'Start'));
		start.addEventListener('click', () => {
			cover.remove();
			this.fill();
			void this.stayAwake();
		});
		box.append(el('p', 'push-only-note', 'Your songs stay in this browser. Push is a trademark of Ableton AG. This page is not made by Ableton.'));
	}

	private fill(): void {
		// Without it the page still works, in the window of the browser.
		document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch((error: unknown) => console.warn('no full screen:', error));
	}

	private sleep(): void {
		void this.awake?.release();
		this.awake = undefined;
	}

	/** A screen that goes dark in the middle of a song stops the hand. */
	private async stayAwake(): Promise<void> {
		try {
			this.awake = await navigator.wakeLock?.request('screen');
		} catch (error) {
			console.warn('the screen may go dark:', error);
		}
	}
}
