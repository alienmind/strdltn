// Help on the Strudel function under the pointer in the Strudel editor, as VS Code's text editor shows it: the host
// holds upstream's reference and answers a `functionDoc` question with the doc of a name (src/extension/session.ts).
import { type EditorView, hoverTooltip, type Tooltip } from '@codemirror/view';
import type { FunctionDoc } from '../shared/catalog';
import { inStringOrComment, signature, wordAt } from '../shared/functionHelp';
import type { FromWebview, ToWebview } from '../shared/protocol';
import { el } from '../ui/dom';
import './functionHover.css';

/** The questions sent and not answered yet, by id. A doc asked once is kept. */
export class FunctionHelp {
	private next = 0;
	private readonly waiting = new Map<number, (doc: FunctionDoc | undefined) => void>();
	private readonly known = new Map<string, FunctionDoc | undefined>();

	constructor(private readonly post: (message: FromWebview) => void) {}

	/** The host's answer. False when the message is something else. */
	message(message: ToWebview): boolean {
		if (message.type !== 'functionDoc') return false;
		this.waiting.get(message.id)?.(message.doc);
		this.waiting.delete(message.id);
		return true;
	}

	private ask(name: string): Promise<FunctionDoc | undefined> {
		if (this.known.has(name)) return Promise.resolve(this.known.get(name));
		const id = ++this.next;
		this.post({ type: 'functionDoc', id, name });
		return new Promise((resolve) => {
			const done = (doc: FunctionDoc | undefined) => {
				this.known.set(name, doc);
				resolve(doc);
			};
			this.waiting.set(id, done);
			// No answer in time (the host is busy or gone): no tooltip, and the question is dropped.
			setTimeout(() => this.waiting.delete(id) && resolve(undefined), 2000);
		});
	}

	/** The CodeMirror extension: a tooltip after the pointer rests on a function's name. */
	extension() {
		return hoverTooltip(async (view: EditorView, pos: number): Promise<Tooltip | null> => {
			const text = view.state.doc.toString();
			const word = wordAt(text, pos);
			if (!word || inStringOrComment(text, word.from)) return null;
			const doc = await this.ask(word.name);
			if (!doc) return null;
			return { pos: word.from, end: word.to, above: true, create: () => ({ dom: card(doc, word.name) }) };
		});
	}
}

function card(doc: FunctionDoc, asked: string): HTMLElement {
	const root = el('div', 'fn-help');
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
	return root;
}
