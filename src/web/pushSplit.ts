// The page in two halves: a virtual Push in one, and one view of the editor in the other, as on a phone (phone.ts). Upright the Push
// is below, where the hands are, and on a wide page at the right. Who types in the code gets the whole page for it, until the
// code is played. push.strdltn.com and ?initView=push start like this; the Push key of the bar at the left makes it from the editor.
import { el } from '../ui/dom';
import { isTouch } from '../ui/touch';

const STEPS: readonly [button: string, what: string][] = [
	['+', 'a drum kit, an instrument, or an effect for the part in front'],
	['Note', 'the pads play the part, with the steps of a drum above them'],
	['Play', 'at the bottom left'],
	['Sets', 'the first button at the top left: a new song, yours, and the demos'],
];
const SPLIT = 'push-split';
const TYPING = 'push-typing';
const EDITS: readonly string[] = ['Enter', 'Backspace', 'Delete', 'Tab'];

const logo = () => Object.assign(el('img', 'push-logo'), { src: 'media/logo.png', alt: '[str]dltn Live[code]' });

export interface PushSplitHost {
	/** The Push came beside the editor, or went. */
	changed(on: boolean): void;
	/** The tap on Start: what a browser allows only after one. */
	started(): void;
}

export const canFill = (): boolean => !!document.documentElement.requestFullscreen;

export function fillScreen(): void {
	// Without it the page still works, in the window of the browser.
	document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch((error: unknown) => console.warn('no full screen:', error));
}

export class PushSplit {
	private readonly half = el('section', 'push-half');
	private readonly place = this.half.appendChild(el('div', 'push-place'));
	private awake: WakeLockSentinel | undefined;

	constructor(private readonly host: PushSplitHost) {
		this.half.setAttribute('aria-label', 'Push');
		document.body.append(this.half);
		// The browser lets the lock go when the page is out of sight.
		document.addEventListener('visibilitychange', () => this.awake && !document.hidden && void this.stayAwake());
		document.addEventListener('keydown', (event) => this.key(event), { capture: true });
		// The keyboard of a touch screen has no keys to tell apart.
		document.addEventListener('beforeinput', (event) => inCode(event) && this.type(true), { capture: true });
	}

	get on(): boolean {
		return document.body.classList.contains(SPLIT);
	}

	/** By a click: a touch screen is filled, as its browser leaves little room for the pads. */
	open(): void {
		this.set(true);
		void this.stayAwake();
		if (isTouch()) fillScreen();
	}

	close(): void {
		this.set(false);
		this.sleep();
		if (document.fullscreenElement) void document.exitFullscreen();
	}

	/** The view of the Push, once the host has made it. */
	show(root: HTMLElement): void {
		this.place.replaceChildren(root);
	}

	/** The code has the whole page, or the Push is back beside it. */
	type(on: boolean): void {
		document.body.classList.toggle(TYPING, on && this.on);
	}

	/** From the start of the page. Full screen, sound and MIDI wait for a tap, so the page starts with one. */
	welcome(): void {
		this.set(true);
		const cover = document.body.appendChild(el('div', 'push-welcome'));
		const box = cover.appendChild(el('div'));
		box.append(logo(), el('p', undefined, 'Make a track on a virtual Push, or on your own one. What you play is written as Strudel code.'));
		const list = box.appendChild(el('dl'));
		for (const [button, what] of STEPS) list.append(el('dt', undefined, button), el('dd', undefined, what));
		const start = box.appendChild(el('button', 'push-start', 'Start'));
		start.addEventListener('click', () => {
			cover.remove();
			if (isTouch()) fillScreen();
			void this.stayAwake();
			this.host.started();
		});
		box.append(el('p', 'push-note', 'Your songs stay in this browser. Push is a trademark of Ableton AG. This page is not made by Ableton.'));
	}

	private set(on: boolean): void {
		document.body.classList.toggle(SPLIT, on);
		this.type(false);
		this.host.changed(on);
	}

	private key(event: KeyboardEvent): void {
		if (!this.on) return;
		const command = event.ctrlKey || event.metaKey || event.altKey;
		// The same keys play the code, in the page of the song.
		if (event.key === 'Enter' && command) this.type(false);
		else if (!command && inCode(event) && (event.key.length === 1 || EDITS.includes(event.key))) this.type(true);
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

const inCode = ({ target }: Event): boolean => target instanceof Element && !!target.closest('.cm-content');
