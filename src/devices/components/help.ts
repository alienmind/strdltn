// The help over a Rack card's title: what the card does, from upstream's reference (src/shared/rack/help.ts builds it
// in the host). A line on the device, then each function's help as the Strudel editor's hover shows it, then the calls
// the reference does not know.
import type { CardHelp } from '../../shared/rack/types.ts';
import { el } from '../../ui/dom.ts';
import { fillFunction } from '../../ui/functionCard.ts';
import { helpRoot, hoverHelp } from '../../ui/hoverHelp.ts';

function helpCard(helps: readonly (CardHelp | undefined)[]): HTMLElement | undefined {
	const parts = helps.filter((h): h is CardHelp => !!h && (!!h.summary || h.docs.length > 0 || h.unknown.length > 0));
	if (!parts.length) return undefined;
	const root = helpRoot();
	let first = true;
	const separate = () => {
		if (!first) root.appendChild(el('div', 'fn-help-sep'));
		first = false;
	};
	for (const help of parts) {
		if (help.summary) {
			separate();
			root.appendChild(el('div', 'fn-help-summary', help.summary));
		}
		for (const { doc, asked } of help.docs) {
			separate();
			fillFunction(root, doc, asked);
		}
		for (const call of help.unknown) {
			separate();
			root.appendChild(el('code', 'fn-help-call', call));
			root.appendChild(el('div', 'fn-help-unknown', `No reference for ${call.replace(/\(.*$/s, '')}`));
		}
	}
	return root;
}

/** The help of `helps` over a card's title (not its knobs, which keep their own tooltips). */
export function titleHelp(head: HTMLElement, helps: readonly (CardHelp | undefined)[]): void {
	const title = head.querySelector<HTMLElement>(':scope > .title');
	if (title) hoverHelp(title, () => helpCard(helps));
}
