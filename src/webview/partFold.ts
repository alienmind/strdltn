// Parts as blocks in the Strudel editor: each part folds from its `$name:` line to its last line, folded to one bar in
// its track color with its name and how many lines it hides, and the lines of a part are tinted in that color. The
// blocks come from src/shared/partBlocks.ts. View state only: nothing is written to the song.
import { codeFolding, foldAll, foldEffect, foldGutter, foldKeymap, foldService, unfoldAll } from '@codemirror/language';
import { type Extension, RangeSetBuilder, type EditorState, StateEffect } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, keymap, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { type PartBlock, partBlocks } from '../shared/partBlocks';
import './partFold.css';

export type PartShading = 'tint' | 'box' | 'off';

/** The blocks are read again this long after the last keystroke: this page schedules the music. */
const PAUSE = 250;
const blocksReadEffect = StateEffect.define<null>();

/** The blocks of the document, read once per version of the text. */
const cache = new WeakMap<EditorState['doc'], PartBlock[]>();
/** The blocks of the last text read: the folds and the tint keep them while typing goes on, until the pause. */
let lastBlocks: PartBlock[] | undefined;
function freshBlocks(state: EditorState): PartBlock[] {
	let blocks = cache.get(state.doc);
	if (!blocks) {
		blocks = partBlocks(state.doc.toString());
		cache.set(state.doc, blocks);
	}
	lastBlocks = blocks;
	return blocks;
}
function blocksOf(state: EditorState): PartBlock[] {
	return cache.get(state.doc) ?? lastBlocks ?? freshBlocks(state);
}

/** The range a part folds: the end of its `$name:` line to the end of its last line. */
function foldRange(state: EditorState, block: PartBlock): { from: number; to: number } | undefined {
	if (block.toLine <= block.headLine) return undefined;
	return { from: state.doc.line(block.headLine + 1).to, to: state.doc.line(block.toLine + 1).to };
}

function placeholder(view: EditorView, onclick: (event: Event) => void, prepared: unknown): HTMLElement {
	const block = prepared as PartBlock | undefined;
	const bar = document.createElement('span');
	bar.className = 'part-fold';
	if (block?.color) bar.style.setProperty('--part-color', block.color);
	bar.textContent = block ? ` ${block.name} - ${block.toLine - block.headLine} lines ` : ' ... ';
	bar.title = 'A folded part. Click to unfold';
	bar.onclick = onclick;
	return bar;
}

function shadingPlugin(shading: PartShading): Extension {
	const build = (view: EditorView): DecorationSet => {
		const builder = new RangeSetBuilder<Decoration>();
		if (shading === 'off') return builder.finish();
		for (const block of blocksOf(view.state)) {
			if (!block.color || block.toLine >= view.state.doc.lines) continue;
			for (let line = block.fromLine; line <= block.toLine; line++) {
				const edge = `${line === block.fromLine ? ' part-first' : ''}${line === block.toLine ? ' part-last' : ''}`;
				const at = view.state.doc.line(line + 1).from;
				builder.add(at, at, Decoration.line({ class: `part-line part-${shading}${edge}`, attributes: { style: `--part-color: ${block.color}` } }));
			}
		}
		return builder.finish();
	};
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			private timer?: ReturnType<typeof setTimeout>;
			constructor(view: EditorView) {
				this.decorations = build(view);
			}
			update(update: ViewUpdate) {
				if (update.docChanged) {
					this.decorations = this.decorations.map(update.changes);
					clearTimeout(this.timer);
					const view = update.view;
					this.timer = setTimeout(() => {
						freshBlocks(view.state);
						view.dispatch({ effects: blocksReadEffect.of(null) });
					}, PAUSE);
				} else if (update.transactions.some((t) => t.effects.some((e) => e.is(blocksReadEffect)))) this.decorations = build(update.view);
			}
			destroy() {
				clearTimeout(this.timer);
			}
		},
		{ decorations: (plugin) => plugin.decorations },
	);
}

/** The extension: folding of parts and their shading. */
export function partBlocksExtension(shading: PartShading): Extension {
	return [
		foldService.of((state, lineStart) => {
			const line = state.doc.lineAt(lineStart).number - 1;
			const block = blocksOf(state).find((b) => b.headLine === line);
			return block ? (foldRange(state, block) ?? null) : null;
		}),
		codeFolding({
			preparePlaceholder: (state, range) => blocksOf(state).find((b) => foldRange(state, b)?.from === range.from),
			placeholderDOM: placeholder,
		}),
		// An arrow in the margin beside each part's first line folds that part alone; Ctrl+Shift+[ and ] do the same at
		// the cursor, as in VS Code.
		foldGutter({ markerDOM: foldArrow }),
		keymap.of(foldKeymap),
		shadingPlugin(shading),
	];
}

function foldArrow(open: boolean): HTMLElement {
	const arrow = document.createElement('span');
	arrow.className = 'part-fold-arrow';
	arrow.textContent = open ? '\u25be' : '\u25b8';
	arrow.title = open ? 'Fold this part' : 'Unfold this part';
	return arrow;
}

/** Collapse or Expand of the title bar: every part folds, or everything unfolds. */
export function foldParts(view: EditorView, fold: boolean): void {
	if (!fold) {
		unfoldAll(view);
		return;
	}
	const effects = freshBlocks(view.state).flatMap((block) => {
		const range = foldRange(view.state, block);
		return range ? [foldEffect.of(range)] : [];
	});
	if (effects.length) view.dispatch({ effects });
	else foldAll(view);
}
