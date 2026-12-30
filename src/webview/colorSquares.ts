// A `// @color` line in the code shows its color as a square, and a click on it opens the picker. A hex code hides behind
// its square and comes back while the cursor is on it, so it can still be typed; a palette name stays beside the square.
// Only the drawing changes: the comment in the song is the same text.
import { type Extension, RangeSetBuilder } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';
import { colorInLine, resolveTrackColor } from '../shared/colors';
import { colorPicker } from '../ui/colorPicker';
import { el } from '../ui/dom';
import { closePopover, openPopover, placeUnder } from '../ui/popover';

/** The color value that starts at `at` now. None when the text changed under the open picker. */
function valueAt(view: EditorView, at: number): { from: number; to: number; raw: string } | undefined {
	if (at > view.state.doc.length) return undefined;
	const line = view.state.doc.lineAt(at);
	const found = colorInLine(line.text);
	return found && line.from + found.from === at ? { from: at, to: line.from + found.to, raw: found.raw } : undefined;
}

function openPicker(view: EditorView, square: HTMLElement): void {
	const at = view.posAtDOM(square);
	const value = valueAt(view, at);
	if (!value) return;
	const pop = el('div', 'color-popover');
	const pick = (color: string, done: boolean) => {
		const now = valueAt(view, at);
		const next = resolveTrackColor(color);
		const insert = next?.name ?? next?.hex;
		if (now && insert && insert !== now.raw) view.dispatch({ changes: { from: now.from, to: now.to, insert }, userEvent: 'input.color' });
		if (done || !now) closePopover();
	};
	pop.appendChild(colorPicker({ color: value.raw, pick }));
	openPopover(pop);
	placeUnder(pop, square.getBoundingClientRect());
}

class Square extends WidgetType {
	constructor(private readonly hex: string, private readonly raw: string) {
		super();
	}
	eq(other: Square): boolean {
		return other.raw === this.raw;
	}
	toDOM(view: EditorView): HTMLElement {
		const square = el('span', 'color-square');
		square.style.setProperty('--swatch', this.hex);
		square.title = `${this.raw} - click to pick a color`;
		square.setAttribute('role', 'button');
		square.setAttribute('aria-label', `Color ${this.raw}`);
		// The press must not move the cursor to the line: that would bring the hex code back.
		square.addEventListener('mousedown', (event) => event.preventDefault());
		square.addEventListener('click', () => openPicker(view, square));
		return square;
	}
	ignoreEvent(): boolean {
		return true;
	}
}

function squares(view: EditorView): DecorationSet {
	const builder = new RangeSetBuilder<Decoration>();
	const { doc, selection } = view.state;
	let next = 0;
	for (const range of view.visibleRanges) {
		for (let at = Math.max(next, range.from); at <= range.to; at = next) {
			const line = doc.lineAt(at);
			next = line.to + 1;
			const found = colorInLine(line.text);
			if (!found) continue;
			const [from, to] = [line.from + found.from, line.from + found.to];
			const widget = new Square(found.hex, found.raw);
			const typing = view.hasFocus && selection.ranges.some((r) => r.from <= to && r.to >= from);
			if (found.raw.startsWith('#') && !typing) builder.add(from, to, Decoration.replace({ widget }));
			else builder.add(from, from, Decoration.widget({ widget, side: -1 }));
		}
	}
	return builder.finish();
}

export const colorSquares = (): Extension =>
	ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			constructor(view: EditorView) {
				this.decorations = squares(view);
			}
			update(update: ViewUpdate) {
				if (update.docChanged || update.viewportChanged || update.selectionSet || update.focusChanged) this.decorations = squares(update.view);
			}
		},
		{ decorations: (plugin) => plugin.decorations },
	);
