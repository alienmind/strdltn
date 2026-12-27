// Parts as blocks in the Strudel editor: each part folds from its `$name:` line to its last line, folded to one bar in
// its track color with its name and how many lines it hides, and the lines of a part are tinted in that color. The
// blocks come from src/shared/partBlocks.ts, read again after a pause in typing (`PausedRead`): meanwhile the tint
// moves with the text and the folds keep the blocks of the last reading. View state only: nothing is written to the
// song.
import { codeFolding, foldAll, foldEffect, foldGutter, foldKeymap, foldService, unfoldAll } from '@codemirror/language';
import { type Extension, RangeSetBuilder, type EditorState, type Text } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, keymap, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { type PartBlock, partBlocks } from '../shared/partBlocks';
import { PausedRead } from './pausedRead';
import './partFold.css';

export type PartShading = 'tint' | 'box' | 'off';

/** The blocks are read again this long after the last keystroke. */
const PAUSE = 250;

/** The range a part folds in the text it was read from: the end of its `$name:` line to the end of its last line. */
function foldRange(doc: Text, block: PartBlock): { from: number; to: number } | undefined {
	if (block.toLine <= block.headLine || block.toLine >= doc.lines) return undefined;
	return { from: doc.line(block.headLine + 1).to, to: doc.line(block.toLine + 1).to };
}

/**
 * The range a part of the last reading folds in the text now, through the edits made since. Text typed at the end of
 * the head line stays outside, a line added after the part is not taken in. None when an end was deleted.
 */
function foldRangeNow(blocks: PausedRead<PartBlock[]>, state: EditorState, block: PartBlock): { from: number; to: number } | undefined {
	const range = foldRange(blocks.base(state), block);
	if (!range) return undefined;
	const from = blocks.toNow(state, range.from, 1);
	const to = blocks.toNow(state, range.to, -1);
	return from === undefined || to === undefined || to <= from ? undefined : { from, to };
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

function shadingPlugin(shading: PartShading, blocks: PausedRead<PartBlock[]>): Extension {
	const build = (view: EditorView): DecorationSet => {
		const builder = new RangeSetBuilder<Decoration>();
		if (shading === 'off') return builder.finish();
		// Built only when the text is the one read: at the start and on a reading after the pause.
		for (const block of blocks.value(view.state)) {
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
			constructor(view: EditorView) {
				this.decorations = build(view);
			}
			update(update: ViewUpdate) {
				// While typing the tint moves with the text; the reading after the pause draws it anew.
				if (blocks.isRead(update)) this.decorations = build(update.view);
				else if (update.docChanged) this.decorations = this.decorations.map(update.changes);
			}
		},
		{ decorations: (plugin) => plugin.decorations },
	);
}

/** The extension: folding of parts and their shading. */
export function partBlocksExtension(shading: PartShading): Extension {
	const blocks = new PausedRead(partBlocks, PAUSE);
	return [
		blocks.extension,
		foldService.of((state, lineStart) => {
			// The line this one was at the last reading: a line typed since, or a head line moved by Enter, is looked up
			// where it was read.
			const line = blocks.readLine(state, lineStart);
			const block = line === undefined ? undefined : blocks.value(state).find((b) => b.headLine === line);
			return block ? (foldRangeNow(blocks, state, block) ?? null) : null;
		}),
		codeFolding({
			preparePlaceholder: (state, range) => blocks.value(state).find((b) => foldRangeNow(blocks, state, b)?.from === range.from),
			placeholderDOM: placeholder,
		}),
		// An arrow in the margin beside each part's first line folds that part alone; Ctrl+Shift+[ and ] do the same at
		// the cursor, as in VS Code. The arrows are drawn again when a reading after a pause comes.
		foldGutter({ markerDOM: foldArrow, foldingChanged: (update) => blocks.isRead(update) }),
		keymap.of(foldKeymap),
		shadingPlugin(shading, blocks),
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
	// A gesture: the blocks of the text as it is now, not of the last reading.
	const effects = partBlocks(view.state.doc.toString()).flatMap((block) => {
		const range = foldRange(view.state.doc, block);
		return range ? [foldEffect.of(range)] : [];
	});
	if (effects.length) view.dispatch({ effects });
	else foldAll(view);
}
