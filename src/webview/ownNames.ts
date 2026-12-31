// The song's own names (src/shared/songNames.ts) in the Strudel editor: in the list of completions beside upstream's
// functions, and as the help card of a name.
import { autocompletion, type Completion, type CompletionContext, type CompletionResult, type CompletionSource, snippetCompletion } from '@codemirror/autocomplete';
import type { Extension } from '@codemirror/state';
import * as strudelCodemirror from '@strudel/codemirror';
import type { FunctionDoc } from '../shared/catalog';
import { completionAt } from '../shared/signatureHelp';
import { nameHead, type SongName, songNames } from '../shared/songNames';

type Ask = (name: string) => Promise<FunctionDoc | undefined>;

/** The song's own name first: it hides a function of the same name when the song runs, too. */
export const askWithOwn =
	(text: () => string, ask: Ask): Ask =>
	async (name) =>
		songNames(text()).find((own) => own.name === name) ?? ask(name);

function completion(own: SongName, hasParen: boolean): Completion {
	const info = { label: own.name, detail: nameHead(own).slice(own.name.length), info: own.description, type: own.callable ? 'function' : 'constant', boost: 50 };
	return own.callable && !hasParen ? snippetCompletion(`${own.name}(\${})`, info) : info;
}

function ownSource(context: CompletionContext): CompletionResult | null {
	const text = context.state.doc.toString();
	const at = completionAt(text, context.pos);
	if (!at || at.method || (!at.prefix && !context.explicit)) return null;
	const names = songNames(text).filter((own) => own.name !== at.prefix && own.from !== at.from);
	return names.length ? { from: at.from, options: names.map((own) => completion(own, text[context.pos] === '(')), validFor: /^[\w$]*$/ } : null;
}

/**
 * Upstream's completion takes no source from outside, and two completions in one editor are refused. So its own source is
 * read out of the extension it makes, and ours goes beside it.
 */
export function installOwnNames(): void {
	const { extensions } = strudelCodemirror as unknown as { extensions: Record<string, (on: boolean) => Extension> };
	const upstream = extensions.isAutoCompletionEnabled!;
	extensions.isAutoCompletionEnabled = (on) => {
		if (!on) return upstream(on);
		const parts = [upstream(on)].flat(3) as { value?: { override?: CompletionSource[] } }[];
		const sources = parts.find((part) => part?.value?.override)?.value?.override ?? [];
		return autocompletion({ override: [ownSource, ...sources], closeOnBlur: false });
	};
}
