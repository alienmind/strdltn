// A reading of the editor's text that follows typing with a pause: the text is read once, and then again only when
// the keystrokes (or edits from the host) stop for `pause` ms. This page schedules the music, so a parse of the whole
// song on every keystroke is time taken from the scheduler. Between two readings the state keeps the changes made
// since the last one, so a reader maps a place of the text now to the text that was read (`readLine`) and back
// (`toNow`): what is drawn from an older reading stays on its lines. A new reading comes with a transaction of its own,
// which the views that draw from it watch for (`isRead`).
import { ChangeSet, type EditorState, type Extension, MapMode, StateEffect, StateField, type Text } from '@codemirror/state';
import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';

/** The text of the last reading, and the changes from it to the text now. */
interface Since {
	base: Text;
	changes: ChangeSet;
}

export class PausedRead<T> {
	private readonly effect = StateEffect.define<null>();
	private readonly field: StateField<Since>;
	private readonly read: (text: string) => T;
	private last?: { doc: Text; value: T };
	/** The field, and a plugin that starts the wait after each edit. */
	readonly extension: Extension;

	constructor(read: (text: string) => T, pause: number) {
		this.read = read;
		const effect = this.effect;
		this.field = StateField.define<Since>({
			create: (state) => ({ base: state.doc, changes: ChangeSet.empty(state.doc.length) }),
			update: (since, tr) => {
				if (tr.effects.some((e) => e.is(effect))) return { base: tr.state.doc, changes: ChangeSet.empty(tr.state.doc.length) };
				return tr.docChanged ? { base: since.base, changes: since.changes.compose(tr.changes) } : since;
			},
		});
		this.extension = [
			this.field,
			ViewPlugin.fromClass(
				class {
					private timer?: ReturnType<typeof setTimeout>;
					private readonly view: EditorView;
					constructor(view: EditorView) {
						this.view = view;
					}
					update(update: ViewUpdate) {
						if (!update.docChanged) return;
						clearTimeout(this.timer);
						this.timer = setTimeout(() => this.view.dispatch({ effects: effect.of(null) }), pause);
					}
					destroy() {
						clearTimeout(this.timer);
					}
				},
			),
		];
	}

	/** The last reading. */
	value(state: EditorState): T {
		const base = this.base(state);
		if (this.last?.doc !== base) this.last = { doc: base, value: this.read(base.toString()) };
		return this.last.value;
	}

	/** The text the last reading was made of. */
	base(state: EditorState): Text {
		return state.field(this.field).base;
	}

	/**
	 * The line of the last reading (0-based) that the line at `pos` was then: both of its ends map back to the ends of
	 * that line. None for a line typed since, or either half of a line split by Enter. Both ends, because Enter at the
	 * start of a line maps the new empty line and the moved one to the same place.
	 */
	readLine(state: EditorState, pos: number): number | undefined {
		const { base, changes } = state.field(this.field);
		const now = state.doc.lineAt(pos);
		const back = changes.invertedDesc;
		const from = back.mapPos(now.from, 1, MapMode.TrackDel);
		const to = back.mapPos(now.to, -1, MapMode.TrackDel);
		if (from === null || to === null) return undefined;
		const line = base.lineAt(from);
		return line.from === from && line.to === to ? line.number - 1 : undefined;
	}

	/** A place of the text that was read, in the text now. None when it was deleted since. */
	toNow(state: EditorState, pos: number, assoc: 1 | -1 = 1): number | undefined {
		return state.field(this.field).changes.mapPos(pos, assoc, MapMode.TrackDel) ?? undefined;
	}

	/** The effect of a reading: the text now becomes the text read. The plugin sends it after the pause. */
	readNow(): StateEffect<null> {
		return this.effect.of(null);
	}

	/** True for the update of a reading after a pause: what is drawn from it draws again. */
	isRead(update: ViewUpdate): boolean {
		return update.transactions.some((t) => t.effects.some((e) => e.is(this.effect)));
	}
}
