// "Code on stage" (`strdltn.stage.showCode`): a read-only copy of the active song's code over the stage's visuals, made
// by upstream's own `initEditor` (@strudel/codemirror), so it has the editor's language, theme, highlight and flash.
// The host sends the text, the selection and the look (src/extension/stageCode.ts); the notes light up from this page's
// own haps on its own clock, so they match the sound. Ctrl and the wheel, or `+` and `-`, size the code; `c` hides it
// (the host writes the setting and sends the view back).
import { EditorSelection, EditorState, StateEffect } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import * as strudelCodemirror from '@strudel/codemirror';
import { mapLocations, scaleStep, type StageCodeView } from '../shared/stageCode';
import { changesFromDiff } from '../shared/sync';

const SCALE_KEY = 'strdltn.stageCode.scale';

export interface StageCodeHooks {
	/** The key that hides or shows the code: the host writes `strdltn.stage.showCode`. */
	toggle(on: boolean): void;
}

type Locations = [number, number][];

export class StageCode {
	private view: StageCodeView | undefined;
	private editor: EditorView | undefined;
	private readonly error: HTMLElement;
	private scale = readScale();
	/** Frames that lit notes, and evaluations that marked the code: for the state the page reports. */
	private lit = 0;
	private marked = 0;
	/** The page's last evaluation that went well, with the transpiler's mini-notation locations. */
	private evaluation: { code: string; locations: Locations } | undefined;

	constructor(
		private readonly root: HTMLElement,
		private readonly hooks: StageCodeHooks,
	) {
		this.error = document.createElement('div');
		this.error.className = 'code-error';
		this.error.hidden = true;
		root.after(this.error);
		document.addEventListener('keydown', (event) => this.key(event));
		document.addEventListener('wheel', (event) => this.wheel(event), { passive: false });
	}

	/** What the host says the code shows now. */
	show(view: StageCodeView): void {
		const wasPlaying = this.view?.playing;
		this.view = view;
		this.root.hidden = !view.show;
		this.error.hidden = !view.show || !view.error;
		this.error.textContent = view.error ?? '';
		if (!view.show) return this.close();
		const editor = this.open();
		this.look(editor, view);
		const changes = changesFromDiff(editor.state.doc.toString(), view.text);
		const selection = EditorSelection.single(view.anchor, view.head);
		editor.dispatch({ changes, selection, effects: EditorView.scrollIntoView(view.head, { y: 'nearest', yMargin: 48 }) });
		if (!changes.empty || wasPlaying !== view.playing) this.mark(editor);
	}

	/** The page evaluated `code`: its notes are marked where their text is now, and the code flashes. */
	evaluated(code: string, locations: Locations): void {
		this.evaluation = { code, locations };
		const editor = this.editor;
		if (!editor || !this.view?.playing) return;
		this.mark(editor);
		strudelCodemirror.flash(editor);
	}

	/**
	 * The marks of the last evaluation on the text shown now, mapped again from the evaluated code on every change: the
	 * text may come before or after the evaluation that matches it.
	 */
	private mark(editor: EditorView): void {
		const evaluation = this.evaluation;
		const marks = evaluation && this.view?.playing ? mapLocations(evaluation.locations, evaluation.code, editor.state.doc.toString()) : [];
		strudelCodemirror.updateMiniLocations(editor, marks);
		this.marked = marks.length;
	}

	/** The notes that sound at `time`, on the Drawer's frame. */
	highlight(haps: unknown[], time: number): void {
		if (!this.editor || !this.view?.playing) return;
		strudelCodemirror.highlightMiniLocations(this.editor, time, haps);
		if (haps.length) this.lit++;
	}

	/** What the copy shows, for the page's state. */
	get state(): { shown: boolean; length: number; head: number; theme?: string; fontSize: string; marks: number; lit: number; outlined: number } {
		const editor = this.editor;
		// Upstream draws a lit note as an outline in the mark's style attribute.
		const outlined = this.root.querySelectorAll('.cm-content [style*="outline"]').length;
		return { shown: !!editor && !this.root.hidden, length: editor?.state.doc.length ?? 0, head: editor?.state.selection.main.head ?? 0, theme: this.root.dataset.theme, fontSize: this.root.style.fontSize, marks: this.marked, lit: this.lit, outlined };
	}

	private open(): EditorView {
		if (this.editor) return this.editor;
		const editor: EditorView = strudelCodemirror.initEditor({ initialCode: '', root: this.root, onChange: () => undefined });
		editor.dispatch({ effects: StateEffect.appendConfig.of([EditorState.readOnly.of(true), EditorView.editable.of(false)]) });
		this.editor = editor;
		return editor;
	}

	private close(): void {
		this.editor?.destroy();
		this.editor = undefined;
	}

	/** The editor's theme and font, the size times the stage's own scale. */
	private look(editor: EditorView, view: StageCodeView): void {
		const theme = view.theme in strudelCodemirror.themes ? view.theme : 'strudelTheme';
		if (this.root.dataset.theme !== theme) {
			this.root.dataset.theme = theme;
			editor.dispatch({ effects: strudelCodemirror.compartments.theme.reconfigure(strudelCodemirror.extensions.theme(theme)) });
			strudelCodemirror.activateTheme(theme);
		}
		this.root.style.fontFamily = view.fontFamily;
		this.root.style.fontSize = `${Math.round(view.fontSize * this.scale * 10) / 10}px`;
	}

	private resize(direction: number): void {
		this.scale = scaleStep(this.scale, direction);
		try {
			localStorage.setItem(SCALE_KEY, String(this.scale));
		} catch {
			// No storage in this page: the size holds until it reloads.
		}
		if (this.editor && this.view) this.look(this.editor, this.view);
	}

	private key(event: KeyboardEvent): void {
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		if (event.key === 'c' || event.key === 'C') return this.hooks.toggle(!this.view?.show);
		if (!this.view?.show) return;
		if (event.key === '+' || event.key === '=') this.resize(1);
		else if (event.key === '-') this.resize(-1);
	}

	private wheel(event: WheelEvent): void {
		if (!event.ctrlKey || !this.view?.show) return;
		// The browser would zoom the whole page.
		event.preventDefault();
		this.resize(event.deltaY < 0 ? 1 : -1);
	}
}

function readScale(): number {
	try {
		const value = Number(localStorage.getItem(SCALE_KEY));
		return value > 0 ? value : 1;
	} catch {
		// No storage in this page: the code starts at the editor's size.
		return 1;
	}
}
