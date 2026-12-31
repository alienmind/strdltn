// The scroll bars of the page show only while the pointer is near one, as Live's do. Their room is always kept (theme.css),
// so nothing moves when one comes or goes. A style sheet alone can only tell when the pointer is on the bar itself.

/** How near to its bar the pointer has to be, in pixels, the bar itself included. */
const NEAR = 26;

interface Edge {
	overflow: string;
	/** How much there is to scroll. */
	hidden: number;
	/** From the pointer to the edge the bar is on. */
	away: number;
}

const scrolls = ({ overflow, hidden, away }: Edge): boolean => hidden > 0 && away >= 0 && away < NEAR && (overflow === 'auto' || overflow === 'scroll');

function isNearBar(element: Element, x: number, y: number): boolean {
	const right = element.scrollHeight - element.clientHeight;
	const bottom = element.scrollWidth - element.clientWidth;
	if (right <= 0 && bottom <= 0) return false;
	const box = element.getBoundingClientRect();
	const style = getComputedStyle(element);
	return scrolls({ overflow: style.overflowY, hidden: right, away: box.right - x }) || scrolls({ overflow: style.overflowX, hidden: bottom, away: box.bottom - y });
}

export function showBarsNearPointer(): void {
	let shown: Element | undefined;
	let last: PointerEvent | undefined;
	const show = (next: Element | undefined) => {
		if (next === shown) return;
		shown?.classList.remove('near-bar');
		next?.classList.add('near-bar');
		shown = next;
	};
	const look = () => {
		const event = last;
		last = undefined;
		if (!event) return;
		let at = event.target instanceof Element ? event.target : null;
		while (at && !isNearBar(at, event.clientX, event.clientY)) at = at.parentElement;
		show(at ?? undefined);
	};
	document.addEventListener('pointermove', (event) => {
		// A held button drags something, maybe the bar: it stays as it is. A finger scrolls on the content itself.
		if (event.buttons || event.pointerType === 'touch') return;
		if (!last) requestAnimationFrame(look);
		last = event;
	}, { passive: true });
	document.documentElement.addEventListener('pointerleave', () => show(undefined));
}
