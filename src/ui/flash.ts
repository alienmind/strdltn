// A light that goes on at once and fades: a pad or a step that sounds. The light is the element's `::after`, with its color in
// CSS and no opacity of its own; only the opacity moves, which costs the page no layout and no paint.
const FADE_MS = 260;

export function flash(node: Element): void {
	node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-out', pseudoElement: '::after' });
}
