// The Output: what the host logs, as the channel of that name in VS Code.
import { el } from '../ui/dom';
import type { Host } from './host';

/** Lines kept: more would slow the page down in a long session. */
const MOST = 2000;

export function outputView(host: Host): HTMLElement {
	const root = el('pre', 'output');
	host.on('output', ({ lines }) => {
		const atEnd = root.scrollTop + root.clientHeight >= root.scrollHeight - 20;
		root.append(lines);
		while (root.childNodes.length > MOST) root.firstChild?.remove();
		if (atEnd) root.scrollTop = root.scrollHeight;
	});
	return root;
}
