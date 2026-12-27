// The guided tour's bubble, drawn in whatever page holds its target: an arrow to the element (a selector) or to a
// place in the code (an offset the page turns into a point), the step's sentence and what to watch, and Back, Skip,
// Solution, Play and Stop. The host (src/extension/tour.ts) says what to show; the page only draws and sends the buttons
// back. A page imports this module once to have the bubble.
import type { FromTourPage, ToTourPage, TourButton, TourCallout } from '../shared/tour.ts';
import { el, vscodeApi } from './dom.ts';
import './callout.css';

/** A point of the page for an offset of the code, from the page's editor. */
export type LocateOffset = (offset: number) => { left: number; top: number; bottom: number } | null | undefined;
/** The right edge of the code's text on screen, 0 when no code shows: the bubble never covers the code. */
export type CodeRight = () => number;

interface Box {
	left: number;
	top: number;
	width: number;
	height: number;
}

const GAP = 10;
const MARGIN = 8;

/** One bubble per page. It follows its target while the page scrolls or draws again, as Racks and strips are redrawn often. */
class Callout {
	private readonly bubble = el('div', 'tour-callout');
	private readonly arrow = el('div', 'tour-arrow');
	private readonly ring = el('div', 'tour-ring');
	private callout: TourCallout | null = null;
	private timer: ReturnType<typeof setInterval> | undefined;
	private reported = '';
	/** The step whose target was scrolled into sight: once, so the user can scroll away again. */
	private scrolled = '';
	locate: LocateOffset | undefined;
	codeRight: CodeRight | undefined;

	constructor(private readonly post: (message: FromTourPage) => void) {
		this.bubble.setAttribute('role', 'dialog');
		this.bubble.appendChild(this.arrow);
	}

	show(callout: TourCallout | null): void {
		this.callout = callout;
		this.reported = '';
		clearInterval(this.timer);
		if (!callout) return void this.remove();
		this.fill(callout);
		this.place();
		this.timer = setInterval(() => this.place(), 300);
	}

	private remove(): void {
		this.bubble.remove();
		this.ring.remove();
	}

	private fill(callout: TourCallout): void {
		this.bubble.replaceChildren(this.arrow);
		this.bubble.classList.toggle('met', !!callout.met);
		const head = this.bubble.appendChild(el('div', 'tour-head'));
		head.appendChild(el('span', 'tour-count', `Tour ${callout.number}/${callout.count} - ${callout.section}`));
		const stop = head.appendChild(el('button', 'tour-stop', 'x'));
		stop.title = 'Stop the tour. strdltn: Start the guided tour goes on from here.';
		stop.addEventListener('click', () => this.post({ type: 'tourAction', action: 'stop' }));
		this.bubble.appendChild(el('p', 'tour-say', callout.met ? 'Done.' : callout.say));
		if (!callout.met) this.bubble.appendChild(el('p', 'tour-watch', `Watch: ${callout.watch}`));
		if (callout.code && !callout.met) this.bubble.appendChild(el('p', 'tour-watch', 'Then press Play (or Ctrl+Enter): the step passes when the code runs and sounds.'));
		if (callout.note && !callout.met) this.bubble.appendChild(el('p', 'tour-note', callout.note));
		if (callout.docked && callout.where && !callout.met) this.bubble.appendChild(el('p', 'tour-where', `Where: ${callout.where}`));
		const buttons = this.bubble.appendChild(el('div', 'tour-buttons'));
		this.button(buttons, 'play', 'Play', 'Play the song, as Ctrl+Enter does. On a code step this checks it.');
		this.button(buttons, 'halt', 'Stop', 'Stop the song.');
		buttons.appendChild(el('span', 'tour-grow'));
		this.button(buttons, 'back', 'Back', 'The step before.').disabled = !callout.canBack;
		if (callout.solution) this.button(buttons, 'solution', 'Solution', `Write the whole line: ${callout.solution}`);
		this.button(buttons, 'skip', 'Skip', 'Go on without doing it. A step that asks for code writes it for you.');
	}

	private button(row: HTMLElement, action: TourButton, label: string, title: string): HTMLButtonElement {
		const button = row.appendChild(el('button', `tour-${action}`, label));
		button.title = title;
		button.addEventListener('click', () => this.post({ type: 'tourAction', action }));
		return button;
	}

	/** The target's box now: the offset's line, or the first visible element of the selector. */
	private target(callout: TourCallout): Box | undefined {
		if (callout.docked) return undefined;
		if (callout.offset !== undefined && this.locate) {
			const at = this.locate(callout.offset);
			return at ? { left: at.left, top: at.top, width: 24, height: Math.max(1, at.bottom - at.top) } : undefined;
		}
		if (!callout.selector) return undefined;
		for (const node of document.querySelectorAll<HTMLElement>(callout.selector)) {
			let r = node.getBoundingClientRect();
			if (!(r.width > 0 && r.height > 0) || this.bubble.contains(node)) continue;
			// A card past the end of a Rack that scrolls sideways is brought into sight once, as the bubble cannot point there.
			if (this.scrolled !== callout.step && (r.right > innerWidth || r.left < 0 || r.bottom > innerHeight || r.top < 0)) {
				this.scrolled = callout.step;
				node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
				r = node.getBoundingClientRect();
			}
			return { left: r.left, top: r.top, width: r.width, height: r.height };
		}
		return undefined;
	}

	private place(): void {
		const callout = this.callout;
		if (!callout) return;
		const box = this.target(callout);
		if (!box && !callout.docked) {
			this.report(callout, false);
			return void this.remove();
		}
		if (!this.bubble.isConnected) document.body.append(this.ring, this.bubble);
		const code = this.codeRight?.() ?? 0;
		// A bubble that can only sit on its target would hide what it asks to click (a Rack card in a low panel), and one
		// in the editor must not cover the code: the page says it did not place it, the host docks it elsewhere (the
		// song's tab, or the Browser for the code), and this page keeps the ring.
		// Measured shown: a hidden bubble has no size. Nothing is painted between this and the line that hides it again.
		this.bubble.hidden = false;
		this.bubble.classList.toggle('docked', !box);
		const placeable = box ? (code ? this.besideCode(box, code) : this.fits(box)) : !code || this.dockedBesideCode(code);
		this.report(callout, placeable && !callout.ringOnly);
		this.bubble.hidden = !placeable || !!callout.ringOnly;
		this.ring.hidden = !box;
		if (box) Object.assign(this.ring.style, { left: `${box.left - 3}px`, top: `${box.top - 3}px`, width: `${box.width + 6}px`, height: `${box.height + 6}px` });
		if (this.bubble.hidden) return;
		if (!box) return code ? this.placeAt(innerWidth - this.bubble.offsetWidth - MARGIN, MARGIN) : this.dock();
		if (code) return this.placeAt(Math.max(code, box.left + box.width) + GAP, box.top);
		const width = this.bubble.offsetWidth;
		const height = this.bubble.offsetHeight;
		// Under the target when it fits, else over it, else beside it: a panel is often lower than a fader or a Rack card
		// and the bubble, and Back and Skip must stay in sight.
		const roomBelow = innerHeight - MARGIN - (box.top + box.height + GAP);
		const roomAbove = box.top - GAP - MARGIN;
		if (roomBelow < height && roomAbove < height) return this.beside(box, width, height);
		const below = roomBelow >= height;
		const top = below ? box.top + box.height + GAP : box.top - GAP - height;
		const middle = box.left + Math.min(box.width, 240) / 2;
		const left = Math.min(Math.max(MARGIN, middle - width / 2), Math.max(MARGIN, innerWidth - width - MARGIN));
		Object.assign(this.bubble.style, { left: `${left}px`, top: `${top}px` });
		this.arrow.hidden = false;
		this.arrow.className = `tour-arrow ${below ? 'up' : 'down'}`;
		this.arrow.style.left = `${Math.min(Math.max(12, middle - left), width - 12)}px`;
	}

	/** Right of the code's text at the height of the target, inside the page. */
	private besideCode(box: Box, code: number): boolean {
		return Math.max(code, box.left + box.width) + GAP + this.bubble.offsetWidth <= innerWidth - MARGIN;
	}

	/** Docked at the top right of the page, right of the code's text. */
	private dockedBesideCode(code: number): boolean {
		return innerWidth - MARGIN - this.bubble.offsetWidth >= code + GAP;
	}

	/** At this point, kept inside the page, without an arrow: the ring shows the target. */
	private placeAt(left: number, top: number): void {
		const y = Math.min(Math.max(MARGIN, top), Math.max(MARGIN, innerHeight - this.bubble.offsetHeight - MARGIN));
		Object.assign(this.bubble.style, { left: `${left}px`, top: `${y}px` });
		this.arrow.hidden = true;
	}

	/** Under, over, right of or left of the target, without covering it. */
	private fits(box: Box): boolean {
		const width = this.bubble.offsetWidth;
		const height = this.bubble.offsetHeight;
		const under = innerHeight - MARGIN - (box.top + box.height + GAP) >= height;
		const over = box.top - GAP - MARGIN >= height;
		const right = box.left + box.width + GAP + width <= innerWidth - MARGIN;
		const left = box.left - GAP - width >= MARGIN;
		return under || over || right || left;
	}

	/** Right of the target when it fits, else left of it, at the height of its top, inside the page. No arrow: the ring shows it. */
	private beside(box: Box, width: number, height: number): void {
		const right = box.left + box.width + GAP;
		const left = right + width <= innerWidth - MARGIN ? right : Math.max(MARGIN, box.left - GAP - width);
		const top = Math.min(Math.max(MARGIN, box.top), Math.max(MARGIN, innerHeight - height - MARGIN));
		Object.assign(this.bubble.style, { left: `${left}px`, top: `${top}px` });
		this.arrow.hidden = true;
	}

	private dock(): void {
		this.arrow.hidden = true;
		Object.assign(this.bubble.style, { left: `${Math.max(MARGIN, (innerWidth - this.bubble.offsetWidth) / 2)}px`, top: `${MARGIN}px` });
	}

	/** The host learns once per step whether this page found the target, so it can dock the bubble elsewhere. */
	private report(callout: TourCallout, found: boolean): void {
		const key = `${callout.step}:${found}:${!!callout.docked}`;
		if (key === this.reported) return;
		this.reported = key;
		this.post({ type: 'tourShown', step: callout.step, found, docked: !!callout.docked });
	}
}

/**
 * The page's one bubble. Importing this module is what puts it in a page: it listens for `tourCallout` from the host,
 * and the page's own message handler skips that type as it skips any type it does not know.
 */
const callout = new Callout((message) => vscodeApi<FromTourPage>().postMessage(message));
window.addEventListener('message', (event: MessageEvent<unknown>) => {
	const data = event.data as Partial<ToTourPage> | null;
	if (data?.type === 'tourCallout') callout.show(data.callout ?? null);
});

/** In a page with an editor: how an offset of the code becomes a point, for a step that points at a line, and where the code's text ends. */
export function locateCallout(locate: LocateOffset, codeRight?: CodeRight): void {
	callout.locate = locate;
	callout.codeRight = codeRight;
}
