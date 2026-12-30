// A long press of a finger is the right click of the page: every menu of the views opens on `contextmenu`. Android sends
// one itself, an iPhone does not, so one is made there. The click that ends the press is taken away, else the button
// under the finger would act too, and so is the double click of a press that comes soon after a tap.
const HOLD_MS = 550;
/** Further than this the finger drags or scrolls. */
const STILL = 10;
/** Where a long press selects text. */
const TEXT = '.cm-content, input, textarea, .plain-text, .markdown';

export function longPressMenus(root: HTMLElement): void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let from: { x: number; y: number } | undefined;
	let menuShown = false;
	/** The finger that is down, or was last, opened a menu. */
	let pressed = false;
	const stop = () => {
		clearTimeout(timer);
		from = undefined;
	};
	root.addEventListener(
		'pointerdown',
		(event) => {
			stop();
			menuShown = pressed = false;
			const target = event.target as Element;
			if (event.pointerType !== 'touch' || !event.isPrimary || target.closest(TEXT)) return;
			const { clientX, clientY } = event;
			from = { x: clientX, y: clientY };
			timer = setTimeout(() => {
				if (!menuShown) target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY, button: 2 }));
			}, HOLD_MS);
		},
		true,
	);
	root.addEventListener('pointermove', ({ clientX, clientY }) => from && Math.hypot(clientX - from.x, clientY - from.y) > STILL && stop(), true);
	for (const type of ['pointerup', 'pointercancel'] as const) root.addEventListener(type, stop, true);
	root.addEventListener('contextmenu', (event) => {
		// Only a menu of ours, which prevents the browser's, takes the click.
		if (event.defaultPrevented) menuShown = pressed = true;
	});
	root.addEventListener(
		'click',
		(event) => {
			if (!menuShown || !(event as PointerEvent).pointerType || (event as PointerEvent).pointerType !== 'touch') return;
			menuShown = false;
			event.preventDefault();
			event.stopPropagation();
		},
		true,
	);
	root.addEventListener('dblclick', (event) => pressed && event.stopPropagation(), true);
}
