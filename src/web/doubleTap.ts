// Two quick taps are a double click. A browser sends `dblclick` for a finger only sometimes: not when the first tap
// changed the page, and on an iPhone not for every element. So the page counts the taps itself, and the browser's own one
// is taken away. The second click says that it is one (`detail`), as that of a mouse does.
import { DOUBLE_MS } from '../ui/touch';

/** Two taps further apart than this are at two things. */
const NEAR = 24;
/** Where two taps select a word. */
const TEXT = '.cm-content, input, textarea, select, .plain-text, .markdown';

export function doubleTaps(root: HTMLElement): void {
	let last: { at: number; x: number; y: number } | undefined;
	/** A finger went down since the last click: the click that a label passes on has none. */
	let down = false;
	let made = -Infinity;
	root.addEventListener('pointerdown', (event) => (down ||= event.pointerType === 'touch'), true);
	root.addEventListener(
		'click',
		(event) => {
			const target = event.target as Element;
			if (!event.isTrusted || !down || target.closest(TEXT)) return;
			down = false;
			const { clientX: x, clientY: y } = event;
			const twice = !!last && event.timeStamp - last.at < DOUBLE_MS && Math.hypot(x - last.x, y - last.y) < NEAR;
			last = twice ? undefined : { at: event.timeStamp, x, y };
			if (!twice) return;
			event.preventDefault();
			event.stopPropagation();
			made = event.timeStamp;
			const given = { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: 2, pointerType: 'touch' };
			target.dispatchEvent(new PointerEvent('click', given));
			target.dispatchEvent(new PointerEvent('dblclick', given));
		},
		true,
	);
	root.addEventListener('dblclick', (event) => event.isTrusted && event.timeStamp - made < DOUBLE_MS && event.stopPropagation(), true);
}
