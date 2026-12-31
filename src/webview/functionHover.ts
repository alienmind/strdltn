// Help on the Strudel function under the pointer in the Strudel editor, as VS Code's text editor shows it: the host
// holds upstream's reference and answers a `functionDoc` question with the doc of a name (src/extension/session.ts).
import { type EditorView, hoverTooltip, type Tooltip } from '@codemirror/view';
import type { FunctionDoc } from '../shared/catalog';
import { inStringOrComment, wordAt } from '../shared/functionHelp';
import type { FromWebview, ToWebview } from '../shared/protocol';
import { functionCard } from '../ui/functionCard';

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

	/** The doc of a function by its name or a synonym, from the host. Undefined for a name that is none. */
	ask(name: string): Promise<FunctionDoc | undefined> {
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
	extension(ask: (name: string) => Promise<FunctionDoc | undefined>) {
		return hoverTooltip(async (view: EditorView, pos: number): Promise<Tooltip | null> => {
			const text = view.state.doc.toString();
			const word = wordAt(text, pos);
			if (!word || inStringOrComment(text, word.from)) return null;
			const doc = await ask(word.name);
			// The code may have changed while the host answered: the place of the word is of the text before.
			if (!doc || view.state.doc.toString() !== text) return null;
			return { pos: word.from, end: word.to, above: true, create: () => ({ dom: functionCard(doc, word.name) }) };
		});
	}
}
