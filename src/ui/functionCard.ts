// The help card of a Strudel function, as VS Code's hover shows it: the call with its parameters, its other names, what
// it does, each parameter with its type, and the example of upstream's reference. Shown by the Strudel editor's hover
// and by the Rack's cards.
import type { FunctionDoc } from '../shared/catalog.ts';
import { signature } from '../shared/functionHelp.ts';
import { el } from './dom.ts';
import './functionCard.css';

/** The help of `doc`, asked for by `asked` (a synonym shows the function's own name under Also). */
export function functionCard(doc: FunctionDoc, asked: string): HTMLElement {
	const root = el('div', 'fn-help');
	fillFunction(root, doc, asked);
	return root;
}

/** The parts of one function's help, appended to `root`. */
export function fillFunction(root: HTMLElement, doc: FunctionDoc, asked: string): void {
	root.appendChild(el('code', 'fn-help-call', signature(doc)));
	const also = [...(asked !== doc.name ? [doc.name] : []), ...(doc.synonyms ?? []).filter((s) => s !== asked)];
	if (also.length) root.appendChild(el('div', 'fn-help-also', `Also: ${also.join(', ')}`));
	if (doc.description) root.appendChild(el('div', 'fn-help-text', doc.description));
	const params = (doc.params ?? []).filter((p) => p.name);
	if (params.length) {
		const list = root.appendChild(el('ul', 'fn-help-params'));
		for (const p of params) {
			const item = list.appendChild(el('li'));
			item.appendChild(el('code', '', p.name));
			item.appendChild(document.createTextNode(`${p.type ? ` (${p.type})` : ''}${p.description ? `: ${p.description}` : ''}`));
		}
	}
	if (doc.example) {
		root.appendChild(el('div', 'fn-help-label', 'Example'));
		root.appendChild(el('pre', 'fn-help-example', doc.example));
	}
}
