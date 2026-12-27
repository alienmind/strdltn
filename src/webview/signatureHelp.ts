// The signature of the call being typed in the Strudel editor, as VS Code's text editor shows it: `lpf(frequency)` with
// the argument the cursor is in highlighted, that argument's type and description, and what the function does. The
// docs come from the host through FunctionHelp (src/webview/functionHover.ts), which keeps each answer.
import { Prec, StateEffect, StateField, type Extension } from '@codemirror/state';
import { type EditorView, keymap, showTooltip, type Tooltip, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import type { FunctionDoc } from '../shared/catalog';
import { activeParam, type CallAt, callAt, signatureParts } from '../shared/signatureHelp';
import { el } from '../ui/dom';
import './signatureHelp.css';

type Ask = (name: string) => Promise<FunctionDoc | undefined>;

interface Shown {
	call: CallAt;
	doc: FunctionDoc;
}

const show = StateEffect.define<Shown | null>();

const shown = StateField.define<Shown | null>({
	create: () => null,
	update(value, tr) {
		for (const effect of tr.effects) if (effect.is(show)) return effect.value;
		// Until the plugin has looked again, the card stays over the same name.
		if (value && tr.docChanged) return { ...value, call: { ...value.call, from: tr.changes.mapPos(value.call.from) } };
		return value;
	},
	provide: (field) => showTooltip.compute([field], (state) => tooltip(state.field(field))),
});

function tooltip(value: Shown | null): Tooltip | null {
	if (!value) return null;
	return { pos: value.call.from, above: true, strictSide: false, create: () => ({ dom: card(value) }) };
}

/** The card: the call with the current argument in bold, that argument's help, and the function's first line. */
function card({ call, doc }: Shown): HTMLElement {
	const root = el('div', 'fn-help fn-sig');
	const parts = signatureParts(doc);
	const active = activeParam(doc, call.argument);
	const line = root.appendChild(el('code', 'fn-help-call'));
	let at = 0;
	parts.params.forEach((p, i) => {
		line.appendChild(document.createTextNode(parts.label.slice(at, p.from)));
		line.appendChild(el('span', i === active ? 'fn-sig-active' : '', p.name));
		at = p.to;
	});
	line.appendChild(document.createTextNode(parts.label.slice(at)));
	const param = active === undefined ? undefined : parts.params[active];
	if (param) {
		const text = root.appendChild(el('div', 'fn-sig-param'));
		text.appendChild(el('code', '', param.name));
		text.appendChild(document.createTextNode(`${param.type ? ` (${param.type})` : ''}${param.description ? `: ${param.description}` : ''}`));
	}
	const first = doc.description.split('\n')[0];
	if (first) root.appendChild(el('div', 'fn-help-text', first));
	return root;
}

/** Did the transaction type a `(` or a `,`? That opens the card, as in VS Code. */
function typedTrigger(update: ViewUpdate): boolean {
	return update.transactions.some((tr) => {
		if (!tr.isUserEvent('input')) return false;
		let found = false;
		tr.changes.iterChanges((_fromA, _toA, _fromB, _toB, inserted) => {
			if (/[(,]/.test(inserted.toString())) found = true;
		});
		return found;
	});
}

/**
 * Follows the cursor: a typed `(` or `,` in a known call opens the card, and it follows the call the cursor is in until
 * the cursor leaves every call, a click moves it, the editor loses the focus, or Escape.
 */
class SignaturePlugin {
	active = false;
	/** Which look is the latest: an answer to an older one is dropped. */
	private asked = 0;

	constructor(
		private readonly view: EditorView,
		private readonly ask: Ask,
	) {}

	update(update: ViewUpdate): void {
		if (!update.docChanged && !update.selectionSet && !update.focusChanged) return;
		if (typedTrigger(update)) this.active = true;
		if (update.transactions.some((tr) => tr.isUserEvent('select.pointer')) || !update.view.hasFocus) this.active = false;
		this.look();
	}

	/** Ctrl+Shift+Space, as in VS Code: the card of the call the cursor is in, without typing. */
	open(): boolean {
		this.active = true;
		this.look();
		return true;
	}

	private look(): void {
		const state = this.view.state;
		const call = this.active && state.selection.main.empty ? callAt(state.doc.toString(), state.selection.main.head) : undefined;
		if (!call) {
			this.active = false;
			this.set(null);
			return;
		}
		const asked = ++this.asked;
		void this.ask(call.name).then((doc) => {
			if (asked === this.asked) this.set(doc ? { call, doc } : null);
		});
	}

	/** Shows or hides the card. Never inside an update: a dispatch there throws. */
	set(value: Shown | null): void {
		const now = this.view.state.field(shown, false);
		if (!value && !now) return;
		queueMicrotask(() => this.view.dispatch({ effects: show.of(value) }));
	}

	close(): boolean {
		if (!this.view.state.field(shown, false)) return false;
		this.active = false;
		this.asked++;
		this.view.dispatch({ effects: show.of(null) });
		return true;
	}
}

/** The CodeMirror extension. `ask` gives the doc of a name, or undefined. */
export function signatureHelp(ask: Ask): Extension {
	const plugin = ViewPlugin.define((view) => new SignaturePlugin(view, ask));
	return [
		shown,
		plugin,
		Prec.highest(
			keymap.of([
				{
					key: 'Escape',
					// Upstream's completion list closes first, on its own Escape.
					run: (view) => !view.dom.querySelector('.cm-tooltip-autocomplete') && !!view.plugin(plugin)?.close(),
				},
				{ key: 'Mod-Shift-Space', run: (view) => !!view.plugin(plugin)?.open() },
			]),
		),
	];
}
